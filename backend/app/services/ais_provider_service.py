from abc import ABC, abstractmethod
import asyncio
from datetime import datetime, timezone
import json
import math
from typing import Any, Optional
import uuid

from fastapi import HTTPException
import httpx

from app.core.config import get_settings
from app.schemas.ais import (
    AisDataQualitySummary,
    AisFetchRequest,
    AisFetchResponse,
    AisProviderStatus,
    AisProvidersResponse,
    AisVesselReport,
)
from app.services.ais_storage import save_ais_batch

NAV_STATUS_MAP: dict[int, str] = {
    0: "Under way using engine",
    1: "At anchor",
    2: "Not under command",
    3: "Restricted manoeuvrability",
    4: "Constrained by draught",
    5: "Moored",
    6: "Aground",
    7: "Engaged in fishing",
    8: "Under way sailing",
    15: "Not defined",
}


def map_ship_type(code: Optional[int]) -> Optional[str]:
    if code is None:
        return None
    if code == 30:
        return "Fishing"
    if code in (31, 32, 52):
        return "Towing / Tug"
    if code == 35:
        return "Military Ops"
    if code in (36, 37):
        return "Sailing / Pleasure"
    if code == 50:
        return "Pilot Vessel"
    if code == 51:
        return "Search and Rescue"
    if 60 <= code <= 69:
        return "Passenger Vessel"
    if 70 <= code <= 79:
        return "Cargo Vessel"
    if 80 <= code <= 89:
        return "Tanker"
    return f"AIS Type {code}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_optional_dt(raw: Optional[str], field_name: str) -> Optional[datetime]:
    if not raw or not raw.strip():
        return None
    cleaned = raw.strip()
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid {field_name} '{raw}'. Expected ISO-8601 UTC timestamp.",
        ) from exc


def _validate_bbox(west: float, south: float, east: float, north: float) -> None:
    if not (math.isfinite(west) and math.isfinite(east) and -180.0 <= west <= 180.0 and -180.0 <= east <= 180.0):
        raise HTTPException(status_code=422, detail="Longitudes must be finite values in [-180, 180].")
    if not (math.isfinite(south) and math.isfinite(north) and -90.0 <= south <= 90.0 and -90.0 <= north <= 90.0):
        raise HTTPException(status_code=422, detail="Latitudes must be finite values in [-90, 90].")
    if west == east:
        raise HTTPException(status_code=422, detail="'west' and 'east' longitudes cannot be equal.")
    if south >= north:
        raise HTTPException(status_code=422, detail="'south' latitude must be strictly less than 'north'.")


def _lon_intervals(bbox: list[float]) -> list[tuple[float, float]]:
    w, _, e, _ = bbox
    if w <= e:
        return [(w, e)]
    return [(w, 180.0), (-180.0, e)]


def bboxes_intersect(box_a: list[float], box_b: list[float]) -> bool:
    if len(box_a) != 4 or len(box_b) != 4:
        return False
    _, sa, _, na = box_a
    _, sb, _, nb = box_b
    if na < sb or nb < sa:
        return False
    for wa, ea in _lon_intervals(box_a):
        for wb, eb in _lon_intervals(box_b):
            if not (ea < wb or eb < wa):
                return True
    return False


def _in_bbox(lat: float, lon: float, west: float, south: float, east: float, north: float) -> bool:
    if not (south <= lat <= north):
        return False
    if west <= east:
        return west <= lon <= east
    return lon >= west or lon <= east


def _is_valid_wgs84(lat: Any, lon: Any) -> bool:
    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return False
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return False
    return (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0)


def deduplicate_ais_reports(reports: list[AisVesselReport]) -> tuple[list[AisVesselReport], int]:
    by_mmsi: dict[str, list[AisVesselReport]] = {}
    for rep in reports:
        by_mmsi.setdefault(rep.mmsi, []).append(rep)

    deduped: list[AisVesselReport] = []
    for _, items in by_mmsi.items():
        items.sort(key=lambda r: r.ais_timestamp, reverse=True)
        newest = items[0].model_copy(update={"duplicate_count": len(items)})
        for older in items[1:]:
            if not newest.vessel_name and older.vessel_name:
                newest.vessel_name = older.vessel_name
            if not newest.vessel_type and older.vessel_type:
                newest.vessel_type = older.vessel_type
            if not newest.imo and older.imo:
                newest.imo = older.imo
            if not newest.call_sign and older.call_sign:
                newest.call_sign = older.call_sign
        deduped.append(newest)

    collapsed = max(0, len(reports) - len(deduped))
    return deduped, collapsed


def _summarize_freshness(
    vessels: list[AisVesselReport], stale_excluded: int, stale_threshold_min: float
) -> tuple[Optional[str], str]:
    if vessels:
        latest = max(vessels, key=lambda v: v.ais_timestamp)
        age = latest.age_minutes_at_fetch
        if age is not None:
            return (
                latest.ais_timestamp,
                f"Fresh live telemetry (latest ping {age:.1f} min old; {stale_excluded} stale > {stale_threshold_min:.0f}m excluded)",
            )
        return latest.ais_timestamp, "Live telemetry retrieved"
    if stale_excluded > 0:
        return None, f"Stale data only ({stale_excluded} reports exceeded {stale_threshold_min:.0f} min age limit)"
    return None, "No observations reported in target bounding box"


class BaseAisProviderAdapter(ABC):
    """Modular adapter contract for regional or global legitimate AIS providers."""

    provider_id: str
    provider_name: str
    coverage_description: str
    coverage_bbox: list[float]
    is_global: bool
    requires_api_key: bool
    temporal_mode: str
    limitations: list[str]
    env_vars_required: list[str]
    deprecated_notice: Optional[str] = None

    def is_configured(self) -> bool:
        return True

    def get_status(self) -> AisProviderStatus:
        configured = self.is_configured()
        status_label: Any = (
            "deprecated"
            if self.deprecated_notice and not configured
            else ("ready" if configured else "provider_not_configured")
        )
        return AisProviderStatus(
            provider_id=self.provider_id,
            name=self.provider_name,
            configured=configured,
            requires_api_key=self.requires_api_key,
            status=status_label,
            coverage=self.coverage_description,
            coverage_bbox=self.coverage_bbox,
            is_global=self.is_global,
            temporal_mode=self.temporal_mode,
            deprecated_notice=self.deprecated_notice,
            limitations=self.limitations,
            env_vars_required=self.env_vars_required,
        )

    @abstractmethod
    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        raise NotImplementedError


class DigitrafficAisAdapter(BaseAisProviderAdapter):
    provider_id = "digitraffic"
    provider_name = "Digitraffic Finland Marine AIS (Open REST)"
    coverage_description = "Baltic Sea, Gulf of Finland & Gulf of Bothnia (14.0°E–31.5°E, 55.5°N–66.5°N)"
    coverage_bbox = [14.0, 55.5, 31.5, 66.5]
    is_global = False
    requires_api_key = False
    temporal_mode = "Live terrestrial/coastal AIS snapshot (CC-BY-4.0 Fintraffic; no historical archive)"
    limitations = [
        "Geographic coverage limited to Baltic Sea / Finnish waters (14.0°E–31.5°E, 55.5°N–66.5°N).",
        "Returns current live vessel positions only; cannot serve historical SAR acquisition timestamps or non-European oceans.",
    ]
    env_vars_required = []

    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        settings = get_settings()
        base = settings.digitraffic_ais_base_url.rstrip("/")
        headers = {
            "Digitraffic-User": settings.digitraffic_user_agent,
            "Accept": "application/json",
        }
        batch_id = f"AIS-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        fetch_dt = datetime.now(timezone.utc)
        retrieved_at = fetch_dt.isoformat()

        try:
            async with httpx.AsyncClient(timeout=20.0, headers=headers) as client:
                loc_resp, ves_resp = await asyncio.gather(
                    client.get(f"{base}/locations"),
                    client.get(f"{base}/vessels"),
                )
                loc_resp.raise_for_status()
                ves_resp.raise_for_status()
                loc_data = loc_resp.json()
                ves_list = ves_resp.json()
        except httpx.HTTPError as exc:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"Digitraffic AIS request failed: {exc}",
                limitations_note=self.limitations[0],
            )

        meta_by_mmsi: dict[str, dict[str, Any]] = {}
        if isinstance(ves_list, list):
            for v in ves_list:
                if isinstance(v, dict) and v.get("mmsi") is not None:
                    meta_by_mmsi[str(v["mmsi"])] = v

        raw_in_bbox = 0
        invalid_coords = 0
        invalid_ts = 0
        stale_excluded = 0
        valid_reports: list[AisVesselReport] = []

        for feat in loc_data.get("features", []):
            geom = feat.get("geometry") or {}
            coords = geom.get("coordinates") or []
            props = feat.get("properties") or {}
            if len(coords) < 2:
                continue

            lon, lat = coords[0], coords[1]
            if not _is_valid_wgs84(lat, lon):
                invalid_coords += 1
                continue

            lat_f, lon_f = float(lat), float(lon)
            if not _in_bbox(lat_f, lon_f, req.west, req.south, req.east, req.north):
                continue

            raw_in_bbox += 1
            mmsi = str(props.get("mmsi") or feat.get("mmsi") or "").strip()
            if not mmsi:
                continue

            ext_ms = props.get("timestampExternal")
            if not isinstance(ext_ms, (int, float)) or ext_ms <= 1_000_000_000_000:
                invalid_ts += 1
                continue

            ais_dt = datetime.fromtimestamp(float(ext_ms) / 1000.0, tz=timezone.utc)
            age_min = (fetch_dt - ais_dt).total_seconds() / 60.0
            if age_min < -5.0:
                invalid_ts += 1
                continue
            if age_min > req.max_ais_age_minutes:
                stale_excluded += 1
                continue

            if start_dt and ais_dt < start_dt:
                continue
            if end_dt and ais_dt > end_dt:
                continue

            meta = meta_by_mmsi.get(mmsi, {})
            raw_heading = props.get("heading")
            heading_val = (
                float(raw_heading)
                if isinstance(raw_heading, (int, float)) and 0 <= raw_heading < 360
                else None
            )
            raw_cog = props.get("cog")
            cog_val = (
                float(raw_cog)
                if isinstance(raw_cog, (int, float)) and 0 <= raw_cog < 360
                else None
            )
            raw_sog = props.get("sog")
            sog_val = (
                round(float(raw_sog), 2)
                if isinstance(raw_sog, (int, float)) and 0 <= raw_sog < 102.2
                else None
            )

            nav_code = props.get("navStat")
            nav_str = (
                NAV_STATUS_MAP.get(int(nav_code), f"Code {nav_code}")
                if isinstance(nav_code, int)
                else None
            )
            imo_raw = meta.get("imo")
            imo_str = str(imo_raw) if imo_raw and int(imo_raw) > 0 else None

            valid_reports.append(
                AisVesselReport(
                    mmsi=mmsi,
                    vessel_name=(str(meta["name"]).strip() or None) if meta.get("name") else None,
                    vessel_type=map_ship_type(
                        meta.get("shipType") if isinstance(meta.get("shipType"), int) else None
                    ),
                    imo=imo_str,
                    call_sign=(
                        (str(meta["callSign"]).strip() or None)
                        if meta.get("callSign")
                        else None
                    ),
                    latitude=round(lat_f, 6),
                    longitude=round(lon_f, 6),
                    speed_knots=sog_val,
                    course_deg=cog_val,
                    heading_deg=heading_val,
                    nav_status=nav_str,
                    ais_timestamp=ais_dt.isoformat(),
                    provider=self.provider_id,
                    retrieved_at=retrieved_at,
                    age_minutes_at_fetch=round(age_min, 1),
                )
            )

        deduped, collapsed = deduplicate_ais_reports(valid_reports)
        latest_ts, freshness = _summarize_freshness(
            deduped, stale_excluded, req.max_ais_age_minutes
        )
        quality = AisDataQualitySummary(
            total_raw_reports=raw_in_bbox,
            valid_unique_vessels=len(deduped),
            duplicate_reports_collapsed=collapsed,
            stale_reports_excluded=stale_excluded,
            invalid_coord_reports=invalid_coords,
            invalid_timestamp_reports=invalid_ts,
            stale_threshold_minutes=req.max_ais_age_minutes,
        )

        fetch_status: Any = "ok"
        err_msg: Optional[str] = None
        if len(deduped) == 0 and stale_excluded > 0:
            fetch_status = "stale_data"
            err_msg = (
                f"Retrieved {stale_excluded} AIS transmission(s) in bounding box, "
                f"but all exceeded freshness threshold ({req.max_ais_age_minutes:.0f} min)."
            )
        elif len(deduped) == 0:
            fetch_status = "empty"
            err_msg = "Digitraffic returned 0 live vessels inside this sub-box."

        batch = AisFetchResponse(
            batch_id=batch_id,
            provider=self.provider_id,
            provider_name=self.provider_name,
            provider_coverage_bbox=self.coverage_bbox,
            status=fetch_status,
            bbox=[req.west, req.south, req.east, req.north],
            start_time=req.start_time,
            end_time=req.end_time,
            retrieved_at=retrieved_at,
            latest_observation_timestamp=latest_ts,
            freshness_summary=freshness,
            total_raw_reports=raw_in_bbox,
            deduplicated_vessels=len(deduped),
            data_quality=quality,
            vessels=deduped,
            error_detail=err_msg,
            limitations_note=freshness,
        )
        save_ais_batch(batch)
        return batch


class BarentsWatchAisAdapter(BaseAisProviderAdapter):
    provider_id = "barentswatch"
    provider_name = "BarentsWatch Norwegian Coastal Live AIS (OAuth2 REST)"
    coverage_description = "Norwegian Economic Zone, Barents Sea & Svalbard (2.0°E–38.0°E, 56.0°N–82.0°N)"
    coverage_bbox = [2.0, 56.0, 38.0, 82.0]
    is_global = False
    requires_api_key = True
    temporal_mode = "Live institutional AIS snapshot (NLOD; excludes <15m fishing & <45m leisure craft)"
    limitations = [
        "Regional coverage limited to Norway / Barents Sea / Arctic waters.",
        "Requires free BarentsWatch developer client credentials (BARENTSWATCH_CLIENT_ID & BARENTSWATCH_CLIENT_SECRET).",
    ]
    env_vars_required = ["BARENTSWATCH_CLIENT_ID", "BARENTSWATCH_CLIENT_SECRET"]

    def is_configured(self) -> bool:
        s = get_settings()
        return bool(s.barentswatch_client_id.strip() and s.barentswatch_client_secret.strip())

    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        settings = get_settings()
        batch_id = f"AIS-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        fetch_dt = datetime.now(timezone.utc)
        retrieved_at = fetch_dt.isoformat()

        if not self.is_configured():
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="provider_not_configured",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=(
                    "BarentsWatch AIS requires free developer credentials: set BARENTSWATCH_CLIENT_ID "
                    "and BARENTSWATCH_CLIENT_SECRET in backend/.env."
                ),
                suggested_alternatives=[
                    "Select Digitraffic Finland for open unauthenticated Baltic Sea / Gulf of Finland AIS."
                ],
                limitations_note=self.limitations[0],
            )

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                tok_resp = await client.post(
                    settings.barentswatch_token_url,
                    data={
                        "client_id": settings.barentswatch_client_id,
                        "client_secret": settings.barentswatch_client_secret,
                        "scope": "ais",
                        "grant_type": "client_credentials",
                    },
                )
                tok_resp.raise_for_status()
                token = tok_resp.json().get("access_token")
                if not token:
                    raise RuntimeError("BarentsWatch token response missing access_token")

                ais_resp = await client.get(
                    settings.barentswatch_ais_url,
                    headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
                )
                ais_resp.raise_for_status()
                items = ais_resp.json()
        except Exception as exc:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"BarentsWatch AIS request failed: {exc}",
                limitations_note=self.limitations[0],
            )

        raw_in_bbox = 0
        invalid_coords = 0
        invalid_ts = 0
        stale_excluded = 0
        valid_reports: list[AisVesselReport] = []

        for row in items if isinstance(items, list) else []:
            lat = row.get("latitude")
            lon = row.get("longitude")
            if not _is_valid_wgs84(lat, lon):
                invalid_coords += 1
                continue
            lat_f, lon_f = float(lat), float(lon)
            if not _in_bbox(lat_f, lon_f, req.west, req.south, req.east, req.north):
                continue

            raw_in_bbox += 1
            mmsi = str(row.get("mmsi") or "").strip()
            ts_raw = row.get("msgtime")
            if not mmsi or not ts_raw:
                invalid_ts += 1
                continue
            try:
                ais_dt = datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00"))
                if ais_dt.tzinfo is None:
                    ais_dt = ais_dt.replace(tzinfo=timezone.utc)
            except ValueError:
                invalid_ts += 1
                continue

            age_min = (fetch_dt - ais_dt).total_seconds() / 60.0
            if age_min < -5.0:
                invalid_ts += 1
                continue
            if age_min > req.max_ais_age_minutes:
                stale_excluded += 1
                continue

            if start_dt and ais_dt < start_dt:
                continue
            if end_dt and ais_dt > end_dt:
                continue

            sog = row.get("speedOverGround")
            cog = row.get("courseOverGround")
            hdg = row.get("trueHeading")
            valid_reports.append(
                AisVesselReport(
                    mmsi=mmsi,
                    vessel_name=(str(row["name"]).strip() or None) if row.get("name") else None,
                    vessel_type=map_ship_type(row.get("shipType") if isinstance(row.get("shipType"), int) else None),
                    imo=str(row["imo"]) if row.get("imo") else None,
                    call_sign=row.get("callsign"),
                    latitude=round(lat_f, 6),
                    longitude=round(lon_f, 6),
                    speed_knots=round(float(sog), 2) if isinstance(sog, (int, float)) and 0 <= sog < 102.2 else None,
                    course_deg=float(cog) if isinstance(cog, (int, float)) and 0 <= cog < 360 else None,
                    heading_deg=float(hdg) if isinstance(hdg, (int, float)) and 0 <= hdg < 360 else None,
                    ais_timestamp=ais_dt.isoformat(),
                    provider=self.provider_id,
                    retrieved_at=retrieved_at,
                    age_minutes_at_fetch=round(age_min, 1),
                )
            )

        deduped, collapsed = deduplicate_ais_reports(valid_reports)
        latest_ts, freshness = _summarize_freshness(deduped, stale_excluded, req.max_ais_age_minutes)
        quality = AisDataQualitySummary(
            total_raw_reports=raw_in_bbox,
            valid_unique_vessels=len(deduped),
            duplicate_reports_collapsed=collapsed,
            stale_reports_excluded=stale_excluded,
            invalid_coord_reports=invalid_coords,
            invalid_timestamp_reports=invalid_ts,
            stale_threshold_minutes=req.max_ais_age_minutes,
        )
        fetch_status: Any = "ok"
        if len(deduped) == 0 and stale_excluded > 0:
            fetch_status = "stale_data"
        elif len(deduped) == 0:
            fetch_status = "empty"

        batch = AisFetchResponse(
            batch_id=batch_id,
            provider=self.provider_id,
            provider_name=self.provider_name,
            provider_coverage_bbox=self.coverage_bbox,
            status=fetch_status,
            bbox=[req.west, req.south, req.east, req.north],
            start_time=req.start_time,
            end_time=req.end_time,
            retrieved_at=retrieved_at,
            latest_observation_timestamp=latest_ts,
            freshness_summary=freshness,
            total_raw_reports=raw_in_bbox,
            deduplicated_vessels=len(deduped),
            data_quality=quality,
            vessels=deduped,
            error_detail="No fresh vessels found in BarentsWatch response." if fetch_status != "ok" else None,
            limitations_note=freshness,
        )
        save_ais_batch(batch)
        return batch


class GlobalCommercialAisAdapter(BaseAisProviderAdapter):
    """
    Vendor-agnostic adapter contract for commercial/satellite AIS providers
    (e.g., Spire Maritime, MarineTraffic, VesselFinder, or Global Fishing Watch)
    offering global bounding-box & historical timestamped queries.
    """

    provider_id = "global_ais_gateway"
    provider_name = "Global AIS Partner Gateway (Commercial / Satellite AIS Adapter)"
    coverage_description = "Global worldwide maritime domain (-180°..180° lon, -90°..90° lat) when partner API is configured"
    coverage_bbox = [-180.0, -90.0, 180.0, 90.0]
    is_global = True
    requires_api_key = True
    temporal_mode = "Supports global live or historical bounding-box queries via configured partner REST API"
    limitations = [
        "No free unauthenticated global real-time/historical satellite AIS API exists; requires a commercial or research subscription.",
        "Configure GLOBAL_AIS_API_URL and GLOBAL_AIS_API_KEY in backend/.env to connect your global AIS feed.",
    ]
    env_vars_required = ["GLOBAL_AIS_API_URL", "GLOBAL_AIS_API_KEY"]

    def is_configured(self) -> bool:
        s = get_settings()
        return bool(s.global_ais_api_url.strip() and s.global_ais_api_key.strip())

    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        settings = get_settings()
        batch_id = f"AIS-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        fetch_dt = datetime.now(timezone.utc)
        retrieved_at = fetch_dt.isoformat()

        if not self.is_configured():
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="provider_not_configured",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=(
                    "Global AIS Partner Gateway is not configured: global SAR scenes (such as Indian Ocean, "
                    "Strait of Malacca, or Mediterranean) require a global commercial/satellite AIS subscription "
                    "(set GLOBAL_AIS_API_URL and GLOBAL_AIS_API_KEY in backend/.env)."
                ),
                suggested_alternatives=[
                    "Connect a commercial global AIS endpoint (e.g., Spire Maritime, MarineTraffic, or VesselFinder) in backend/.env.",
                    "Or test live unauthenticated correlation using Digitraffic Finland with a Baltic Sea SAR scene.",
                ],
                limitations_note=self.limitations[0],
            )

        # Generic GeoJSON/JSON query contract against user-configured global endpoint
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.get(
                    settings.global_ais_api_url.strip(),
                    params={
                        "west": req.west,
                        "south": req.south,
                        "east": req.east,
                        "north": req.north,
                        **({"start_time": req.start_time} if req.start_time else {}),
                        **({"end_time": req.end_time} if req.end_time else {}),
                    },
                    headers={
                        "Authorization": f"Bearer {settings.global_ais_api_key.strip()}",
                        "Accept": "application/json",
                    },
                )
                resp.raise_for_status()
                payload = resp.json()
        except Exception as exc:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"Configured Global AIS endpoint failed: {exc}",
                limitations_note=self.limitations[0],
            )

        raw_list = payload.get("features", payload.get("vessels", [])) if isinstance(payload, dict) else []
        valid_reports: list[AisVesselReport] = []
        invalid_coords = 0
        invalid_ts = 0
        stale_excluded = 0

        for item in raw_list:
            props = item.get("properties", item) if isinstance(item, dict) else {}
            coords = (item.get("geometry") or {}).get("coordinates", []) if isinstance(item, dict) else []
            lon = coords[0] if len(coords) >= 2 else props.get("longitude")
            lat = coords[1] if len(coords) >= 2 else props.get("latitude")
            if not _is_valid_wgs84(lat, lon):
                invalid_coords += 1
                continue
            lat_f, lon_f = float(lat), float(lon)
            if not _in_bbox(lat_f, lon_f, req.west, req.south, req.east, req.north):
                continue
            mmsi = str(props.get("mmsi") or "").strip()
            ts_raw = props.get("ais_timestamp") or props.get("timestamp")
            if not mmsi or not ts_raw:
                invalid_ts += 1
                continue
            try:
                ais_dt = datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00"))
                if ais_dt.tzinfo is None:
                    ais_dt = ais_dt.replace(tzinfo=timezone.utc)
            except ValueError:
                invalid_ts += 1
                continue
            age_min = (fetch_dt - ais_dt).total_seconds() / 60.0
            if age_min > req.max_ais_age_minutes and not start_dt:
                stale_excluded += 1
                continue
            valid_reports.append(
                AisVesselReport(
                    mmsi=mmsi,
                    vessel_name=props.get("vessel_name") or props.get("name"),
                    vessel_type=props.get("vessel_type"),
                    latitude=round(lat_f, 6),
                    longitude=round(lon_f, 6),
                    speed_knots=props.get("speed_knots") or props.get("sog"),
                    course_deg=props.get("course_deg") or props.get("cog"),
                    heading_deg=props.get("heading_deg") or props.get("heading"),
                    ais_timestamp=ais_dt.isoformat(),
                    provider=self.provider_id,
                    retrieved_at=retrieved_at,
                    age_minutes_at_fetch=round(age_min, 1),
                )
            )

        deduped, collapsed = deduplicate_ais_reports(valid_reports)
        latest_ts, freshness = _summarize_freshness(deduped, stale_excluded, req.max_ais_age_minutes)
        quality = AisDataQualitySummary(
            total_raw_reports=len(raw_list),
            valid_unique_vessels=len(deduped),
            duplicate_reports_collapsed=collapsed,
            stale_reports_excluded=stale_excluded,
            invalid_coord_reports=invalid_coords,
            invalid_timestamp_reports=invalid_ts,
            stale_threshold_minutes=req.max_ais_age_minutes,
        )
        fetch_status: Any = "ok" if len(deduped) > 0 else ("stale_data" if stale_excluded > 0 else "empty")
        batch = AisFetchResponse(
            batch_id=batch_id,
            provider=self.provider_id,
            provider_name=self.provider_name,
            provider_coverage_bbox=self.coverage_bbox,
            status=fetch_status,
            bbox=[req.west, req.south, req.east, req.north],
            start_time=req.start_time,
            end_time=req.end_time,
            retrieved_at=retrieved_at,
            latest_observation_timestamp=latest_ts,
            freshness_summary=freshness,
            total_raw_reports=len(raw_list),
            deduplicated_vessels=len(deduped),
            data_quality=quality,
            vessels=deduped,
            error_detail="Partner endpoint returned 0 vessels in bounding box." if fetch_status != "ok" else None,
            limitations_note=freshness,
        )
        save_ais_batch(batch)
        return batch


class AisStreamLegacyAdapter(BaseAisProviderAdapter):
    provider_id = "aisstream"
    provider_name = "AISStream.io WebSocket (Deprecated — Shutting Down Dec 31, 2026)"
    coverage_description = "Global WebSocket stream (only usable with existing legacy keys before Dec 31, 2026)"
    coverage_bbox = [-180.0, -90.0, 180.0, 90.0]
    is_global = True
    requires_api_key = True
    temporal_mode = "Legacy live WebSocket stream (deprecated; new key creation disabled)"
    deprecated_notice = (
        "AISStream.io has announced service shutdown on December 31, 2026 and disabled new API key creation. "
        "Use Global AIS Partner Gateway for long-term global coverage or Digitraffic Finland for live Baltic Sea data."
    )
    limitations = [
        "Service scheduled for permanent shutdown on December 31, 2026; new key registration disabled.",
        "Streams live transmissions only; no historical playback.",
    ]
    env_vars_required = ["AISSTREAM_API_KEY"]

    def is_configured(self) -> bool:
        return bool(get_settings().aisstream_api_key.strip())

    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        settings = get_settings()
        batch_id = f"AIS-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        fetch_dt = datetime.now(timezone.utc)
        retrieved_at = fetch_dt.isoformat()
        api_key = settings.aisstream_api_key.strip()

        if not api_key:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="provider_not_configured",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=self.deprecated_notice,
                suggested_alternatives=[
                    "Use Global AIS Partner Gateway with a commercial AIS provider (GLOBAL_AIS_API_URL + GLOBAL_AIS_API_KEY).",
                    "Or select Digitraffic Finland with a Baltic Sea SAR scene for open live AIS verification.",
                ],
                limitations_note=self.deprecated_notice or "",
            )

        try:
            import websockets

            boxes = (
                [[[req.north, req.west], [req.south, 180.0]], [[req.north, -180.0], [req.south, req.east]]]
                if req.west > req.east
                else [[[req.north, req.west], [req.south, req.east]]]
            )
            subscribe_msg = {
                "APIKey": api_key,
                "BoundingBoxes": boxes,
                "FilterMessageTypes": ["PositionReport", "StandardClassBPositionReport", "ShipStaticData"],
            }
            raw_count = 0
            invalid_coords = 0
            invalid_ts = 0
            stale_excluded = 0
            valid_reports: list[AisVesselReport] = []
            static_cache: dict[str, dict[str, Any]] = {}
            deadline = asyncio.get_running_loop().time() + req.sample_seconds

            async with websockets.connect(settings.aisstream_ws_url, open_timeout=10.0) as ws:
                await ws.send(json.dumps(subscribe_msg))
                while True:
                    remaining = deadline - asyncio.get_running_loop().time()
                    if remaining <= 0:
                        break
                    try:
                        raw_msg = await asyncio.wait_for(ws.recv(), timeout=min(remaining, 2.0))
                    except asyncio.TimeoutError:
                        continue
                    msg = json.loads(raw_msg)
                    if isinstance(msg, dict) and msg.get("error"):
                        raise RuntimeError(str(msg["error"]))
                    msg_type = msg.get("MessageType")
                    meta = msg.get("MetaData") or {}
                    mmsi = str(meta.get("MMSI") or "").strip()
                    if not mmsi:
                        continue
                    if msg_type == "ShipStaticData":
                        sd = (msg.get("Message") or {}).get("ShipStaticData") or {}
                        static_cache[mmsi] = {
                            "name": sd.get("Name") or meta.get("ShipName"),
                            "type": map_ship_type(sd.get("Type") if isinstance(sd.get("Type"), int) else None),
                            "imo": str(sd["ImoNumber"]) if sd.get("ImoNumber") else None,
                            "call_sign": sd.get("CallSign"),
                        }
                        continue
                    body = msg.get("Message") or {}
                    pos = body.get("PositionReport") or body.get("StandardClassBPositionReport") or {}
                    lat = pos.get("Latitude", meta.get("latitude"))
                    lon = pos.get("Longitude", meta.get("longitude"))
                    if not _is_valid_wgs84(lat, lon):
                        invalid_coords += 1
                        continue
                    raw_count += 1
                    ts_raw = meta.get("time_utc")
                    if not ts_raw:
                        invalid_ts += 1
                        continue
                    try:
                        ais_dt = datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00"))
                        if ais_dt.tzinfo is None:
                            ais_dt = ais_dt.replace(tzinfo=timezone.utc)
                    except ValueError:
                        invalid_ts += 1
                        continue
                    age_min = (fetch_dt - ais_dt).total_seconds() / 60.0
                    if age_min > req.max_ais_age_minutes:
                        stale_excluded += 1
                        continue
                    st = static_cache.get(mmsi, {})
                    raw_hdg = pos.get("TrueHeading")
                    raw_cog = pos.get("Cog")
                    raw_sog = pos.get("Sog")
                    valid_reports.append(
                        AisVesselReport(
                            mmsi=mmsi,
                            vessel_name=(str(meta.get("ShipName") or st.get("name") or "").strip() or None),
                            vessel_type=st.get("type"),
                            imo=st.get("imo"),
                            call_sign=st.get("call_sign"),
                            latitude=round(float(lat), 6),
                            longitude=round(float(lon), 6),
                            speed_knots=round(float(raw_sog), 2) if isinstance(raw_sog, (int, float)) and 0 <= raw_sog < 102.2 else None,
                            course_deg=float(raw_cog) if isinstance(raw_cog, (int, float)) and 0 <= raw_cog < 360 else None,
                            heading_deg=float(raw_hdg) if isinstance(raw_hdg, (int, float)) and 0 <= raw_hdg < 360 else None,
                            ais_timestamp=ais_dt.isoformat(),
                            provider=self.provider_id,
                            retrieved_at=retrieved_at,
                            age_minutes_at_fetch=round(age_min, 1),
                        )
                    )

            deduped, collapsed = deduplicate_ais_reports(valid_reports)
            latest_ts, freshness = _summarize_freshness(deduped, stale_excluded, req.max_ais_age_minutes)
            quality = AisDataQualitySummary(
                total_raw_reports=raw_count,
                valid_unique_vessels=len(deduped),
                duplicate_reports_collapsed=collapsed,
                stale_reports_excluded=stale_excluded,
                invalid_coord_reports=invalid_coords,
                invalid_timestamp_reports=invalid_ts,
                stale_threshold_minutes=req.max_ais_age_minutes,
            )
            fetch_status: Any = "ok" if len(deduped) > 0 else ("stale_data" if stale_excluded > 0 else "empty")
            batch = AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status=fetch_status,
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                latest_observation_timestamp=latest_ts,
                freshness_summary=freshness,
                total_raw_reports=raw_count,
                deduplicated_vessels=len(deduped),
                data_quality=quality,
                vessels=deduped,
                limitations_note=self.deprecated_notice or "",
            )
            save_ais_batch(batch)
            return batch
        except Exception as exc:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=self.coverage_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"Legacy AISStream connection failed: {exc}",
                limitations_note=self.deprecated_notice or "",
            )


PROVIDER_REGISTRY: dict[str, BaseAisProviderAdapter] = {
    "digitraffic": DigitrafficAisAdapter(),
    "barentswatch": BarentsWatchAisAdapter(),
    "global_ais_gateway": GlobalCommercialAisAdapter(),
    "aisstream": AisStreamLegacyAdapter(),
}

PROVIDER_COVERAGE_BBOX: dict[str, list[float]] = {
    pid: adapter.coverage_bbox for pid, adapter in PROVIDER_REGISTRY.items()
}


def check_provider_coverage(provider_id: str, bbox: list[float]) -> tuple[bool, list[float], str]:
    adapter = PROVIDER_REGISTRY.get(provider_id)
    cov_bbox = adapter.coverage_bbox if adapter else [-180.0, -90.0, 180.0, 90.0]
    overlaps = bboxes_intersect(bbox, cov_bbox)
    if overlaps:
        return True, cov_bbox, f"Target region intersects {provider_id} coverage bounds {cov_bbox}."
    return (
        False,
        cov_bbox,
        (
            f"Provider coverage mismatch: '{adapter.provider_name if adapter else provider_id}' only covers "
            f"[{cov_bbox[0]:.1f}°..{cov_bbox[2]:.1f}° lon, {cov_bbox[1]:.1f}°..{cov_bbox[3]:.1f}° lat], "
            f"which excludes [{bbox[0]:.2f}°..{bbox[2]:.2f}° lon, {bbox[1]:.2f}°..{bbox[3]:.2f}° lat]."
        ),
    )


def get_ais_providers_status() -> AisProvidersResponse:
    settings = get_settings()
    return AisProvidersResponse(
        default_provider=settings.ais_default_provider,
        providers=[adapter.get_status() for adapter in PROVIDER_REGISTRY.values()],
    )


async def fetch_ais_positions(req: AisFetchRequest) -> AisFetchResponse:
    _validate_bbox(req.west, req.south, req.east, req.north)
    start_dt = _parse_optional_dt(req.start_time, "start_time")
    end_dt = _parse_optional_dt(req.end_time, "end_time")
    if start_dt and end_dt and start_dt > end_dt:
        raise HTTPException(status_code=422, detail="'start_time' must be <= 'end_time'.")

    adapter = PROVIDER_REGISTRY.get(req.provider)
    if adapter is None:
        raise HTTPException(status_code=422, detail=f"Unsupported AIS provider '{req.provider}'.")

    req_bbox = [req.west, req.south, req.east, req.north]
    covered, cov_bbox, cov_msg = check_provider_coverage(req.provider, req_bbox)
    if not covered:
        suggestions = [
            "Select a Baltic Sea Sentinel-1 SAR scene (covered by open Digitraffic Finland [14.0°..31.5°E, 55.5°..66.5°N]).",
            "Or configure a global commercial/partner AIS feed (GLOBAL_AIS_API_URL + GLOBAL_AIS_API_KEY in backend/.env) using Global AIS Partner Gateway.",
        ]
        return AisFetchResponse(
            batch_id=f"AIS-MISMATCH-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}",
            provider=req.provider,
            provider_name=adapter.provider_name,
            provider_coverage_bbox=cov_bbox,
            status="coverage_mismatch",
            bbox=req_bbox,
            start_time=req.start_time,
            end_time=req.end_time,
            retrieved_at=_now_iso(),
            total_raw_reports=0,
            deduplicated_vessels=0,
            vessels=[],
            error_detail=cov_msg,
            suggested_alternatives=suggestions,
            limitations_note=f"Supported geographic bounds: {cov_bbox}.",
        )

    return await adapter.fetch(req, start_dt, end_dt)
