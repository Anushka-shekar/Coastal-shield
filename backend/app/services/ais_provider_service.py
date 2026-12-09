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

PROVIDER_COVERAGE_BBOX: dict[str, list[float]] = {
    "aisstream": [-180.0, -90.0, 180.0, 90.0],
    "digitraffic": [14.0, 55.5, 31.5, 66.5],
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
    """Determine if two [west, south, east, north] WGS84 boxes overlap geographically."""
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


def check_provider_coverage(provider_id: str, bbox: list[float]) -> tuple[bool, list[float], str]:
    cov_bbox = PROVIDER_COVERAGE_BBOX.get(provider_id, [-180.0, -90.0, 180.0, 90.0])
    overlaps = bboxes_intersect(bbox, cov_bbox)
    if overlaps:
        return True, cov_bbox, f"Target region intersects {provider_id} coverage bounds {cov_bbox}."
    return (
        False,
        cov_bbox,
        (
            f"Provider coverage mismatch: '{provider_id}' only supports geographic bounds "
            f"[{cov_bbox[0]:.1f}°..{cov_bbox[2]:.1f}° lon, {cov_bbox[1]:.1f}°..{cov_bbox[3]:.1f}° lat], "
            f"which do not cover requested bounds [{bbox[0]:.2f}°..{bbox[2]:.2f}° lon, {bbox[1]:.2f}°..{bbox[3]:.2f}° lat]. "
            "Configure a global provider (AISStream.io with AISSTREAM_API_KEY) or select a regional SAR scene within Baltic coverage."
        ),
    )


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
    # Reject AIS sentinel "unavailable" coordinates (91.0 lat / 181.0 lon)
    return (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0)


def deduplicate_ais_reports(reports: list[AisVesselReport]) -> tuple[list[AisVesselReport], int]:
    """Keep the most recent valid transmission per MMSI and return (deduped, duplicates_collapsed)."""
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


def get_ais_providers_status() -> AisProvidersResponse:
    settings = get_settings()
    aisstream_configured = bool(settings.aisstream_api_key.strip())

    providers = [
        AisProviderStatus(
            provider_id="aisstream",
            name="AISStream.io Global Live Stream (WebSocket)",
            configured=aisstream_configured,
            requires_api_key=True,
            status="ready" if aisstream_configured else "provider_not_configured",
            coverage="Global worldwide maritime domain (-180°..180° lon, -90°..90° lat)",
            coverage_bbox=PROVIDER_COVERAGE_BBOX["aisstream"],
            is_global=True,
            temporal_mode="Live streaming snapshot (collects real-time transmissions over a sampling window)",
            limitations=[
                "Requires free AISSTREAM_API_KEY in backend/.env.",
                "Streams real-time positions only; historical timestamps prior to connection cannot be replayed.",
            ],
            env_vars_required=["AISSTREAM_API_KEY"],
        ),
        AisProviderStatus(
            provider_id="digitraffic",
            name="Digitraffic Finland Marine AIS (Open REST API)",
            configured=True,
            requires_api_key=False,
            status="ready",
            coverage="Baltic Sea, Gulf of Finland & Gulf of Bothnia (14.0°E–31.5°E, 55.5°N–66.5°N)",
            coverage_bbox=PROVIDER_COVERAGE_BBOX["digitraffic"],
            is_global=False,
            temporal_mode="Live terrestrial/coastal snapshot (no historical playback)",
            limitations=[
                "Regional coverage strictly limited to Baltic Sea / Finnish waters (14.0°E–31.5°E, 55.5°N–66.5°N).",
                "Cannot supply AIS coverage for Arabian Sea, Mediterranean, Strait of Malacca, or other oceans.",
                "Live snapshot feed (CC-BY-4.0 Fintraffic); does not serve historical archives for older satellite passes.",
            ],
            env_vars_required=[],
        ),
    ]

    return AisProvidersResponse(
        default_provider=settings.ais_default_provider,
        providers=providers,
    )


class BaseAisProvider:
    provider_id: str
    provider_name: str

    async def fetch(
        self,
        req: AisFetchRequest,
        start_dt: Optional[datetime],
        end_dt: Optional[datetime],
    ) -> AisFetchResponse:
        raise NotImplementedError


class DigitrafficAisProvider(BaseAisProvider):
    provider_id = "digitraffic"
    provider_name = "Digitraffic Finland Marine AIS (Open REST)"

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
        cov_bbox = PROVIDER_COVERAGE_BBOX[self.provider_id]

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
                provider_coverage_bbox=cov_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"Digitraffic AIS request failed: {exc}",
                limitations_note="Live Baltic Sea terrestrial AIS snapshot (CC-BY-4.0).",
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

            lon = coords[0]
            lat = coords[1]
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
            # Reject unreasonably future (>5m) or stale (>max_ais_age_minutes) broadcasts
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
        quality = AisDataQualitySummary(
            total_raw_reports=raw_in_bbox,
            valid_unique_vessels=len(deduped),
            duplicate_reports_collapsed=collapsed,
            stale_reports_excluded=stale_excluded,
            invalid_coord_reports=invalid_coords,
            invalid_timestamp_reports=invalid_ts,
            stale_threshold_minutes=req.max_ais_age_minutes,
        )
        batch = AisFetchResponse(
            batch_id=batch_id,
            provider=self.provider_id,
            provider_name=self.provider_name,
            provider_coverage_bbox=cov_bbox,
            status="ok",
            bbox=[req.west, req.south, req.east, req.north],
            start_time=req.start_time,
            end_time=req.end_time,
            retrieved_at=retrieved_at,
            total_raw_reports=raw_in_bbox,
            deduplicated_vessels=len(deduped),
            data_quality=quality,
            vessels=deduped,
            limitations_note=(
                f"Live Digitraffic Baltic Sea snapshot (14.0°E–31.5°E, 55.5°N–66.5°N). "
                f"Stale broadcasts > {req.max_ais_age_minutes:.0f} min excluded ({stale_excluded} excluded)."
            ),
        )
        save_ais_batch(batch)
        return batch


class AisStreamProvider(BaseAisProvider):
    provider_id = "aisstream"
    provider_name = "AISStream.io Global Live Stream"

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
        cov_bbox = PROVIDER_COVERAGE_BBOX[self.provider_id]
        api_key = settings.aisstream_api_key.strip()

        if not api_key:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=cov_bbox,
                status="provider_not_configured",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=(
                    "AISStream.io is not configured: set AISSTREAM_API_KEY in backend/.env "
                    "(free registration at aisstream.io), or use Digitraffic for Baltic Sea regions."
                ),
                limitations_note="Global live AIS WebSocket stream requires AISSTREAM_API_KEY.",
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
                "FilterMessageTypes": [
                    "PositionReport",
                    "StandardClassBPositionReport",
                    "ShipStaticData",
                ],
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
                            "type": map_ship_type(
                                sd.get("Type") if isinstance(sd.get("Type"), int) else None
                            ),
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

                    st = static_cache.get(mmsi, {})
                    raw_hdg = pos.get("TrueHeading")
                    hdg = (
                        float(raw_hdg)
                        if isinstance(raw_hdg, (int, float)) and 0 <= raw_hdg < 360
                        else None
                    )
                    raw_cog = pos.get("Cog")
                    cog = (
                        float(raw_cog)
                        if isinstance(raw_cog, (int, float)) and 0 <= raw_cog < 360
                        else None
                    )
                    raw_sog = pos.get("Sog")
                    sog = (
                        round(float(raw_sog), 2)
                        if isinstance(raw_sog, (int, float)) and 0 <= raw_sog < 102.2
                        else None
                    )
                    nav_code = pos.get("NavigationalStatus")

                    valid_reports.append(
                        AisVesselReport(
                            mmsi=mmsi,
                            vessel_name=(
                                str(meta.get("ShipName") or st.get("name") or "").strip() or None
                            ),
                            vessel_type=st.get("type"),
                            imo=st.get("imo"),
                            call_sign=st.get("call_sign"),
                            latitude=round(float(lat), 6),
                            longitude=round(float(lon), 6),
                            speed_knots=sog,
                            course_deg=cog,
                            heading_deg=hdg,
                            nav_status=(
                                NAV_STATUS_MAP.get(int(nav_code))
                                if isinstance(nav_code, int)
                                else None
                            ),
                            ais_timestamp=ais_dt.isoformat(),
                            provider=self.provider_id,
                            retrieved_at=retrieved_at,
                            age_minutes_at_fetch=round(age_min, 1),
                        )
                    )

            deduped, collapsed = deduplicate_ais_reports(valid_reports)
            quality = AisDataQualitySummary(
                total_raw_reports=raw_count,
                valid_unique_vessels=len(deduped),
                duplicate_reports_collapsed=collapsed,
                stale_reports_excluded=stale_excluded,
                invalid_coord_reports=invalid_coords,
                invalid_timestamp_reports=invalid_ts,
                stale_threshold_minutes=req.max_ais_age_minutes,
            )
            batch = AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=cov_bbox,
                status="ok",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=raw_count,
                deduplicated_vessels=len(deduped),
                data_quality=quality,
                vessels=deduped,
                limitations_note=f"Live AISStream global WebSocket sample ({req.sample_seconds}s).",
            )
            save_ais_batch(batch)
            return batch
        except Exception as exc:
            return AisFetchResponse(
                batch_id=batch_id,
                provider=self.provider_id,
                provider_name=self.provider_name,
                provider_coverage_bbox=cov_bbox,
                status="error",
                bbox=[req.west, req.south, req.east, req.north],
                start_time=req.start_time,
                end_time=req.end_time,
                retrieved_at=retrieved_at,
                total_raw_reports=0,
                deduplicated_vessels=0,
                vessels=[],
                error_detail=f"AISStream connection failed: {exc}",
                limitations_note="Live global AIS WebSocket stream.",
            )


PROVIDER_REGISTRY: dict[str, BaseAisProvider] = {
    "digitraffic": DigitrafficAisProvider(),
    "aisstream": AisStreamProvider(),
}


async def fetch_ais_positions(req: AisFetchRequest) -> AisFetchResponse:
    _validate_bbox(req.west, req.south, req.east, req.north)
    start_dt = _parse_optional_dt(req.start_time, "start_time")
    end_dt = _parse_optional_dt(req.end_time, "end_time")
    if start_dt and end_dt and start_dt > end_dt:
        raise HTTPException(status_code=422, detail="'start_time' must be <= 'end_time'.")

    provider = PROVIDER_REGISTRY.get(req.provider)
    if provider is None:
        raise HTTPException(status_code=422, detail=f"Unsupported AIS provider '{req.provider}'.")

    # Enforce regional provider coverage check BEFORE making external requests
    req_bbox = [req.west, req.south, req.east, req.north]
    covered, cov_bbox, cov_msg = check_provider_coverage(req.provider, req_bbox)
    if not covered:
        return AisFetchResponse(
            batch_id=f"AIS-MISMATCH-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}",
            provider=req.provider,
            provider_name=provider.provider_name,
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
            limitations_note=f"Supported geographic bounds: {cov_bbox}.",
        )

    return await provider.fetch(req, start_dt, end_dt)
