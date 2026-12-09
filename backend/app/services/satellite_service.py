from datetime import date, datetime
import time
from typing import Any, Optional

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.schemas.satellite import (
    SatelliteAssetInfo,
    SatelliteHealthResponse,
    SatelliteObservation,
    SatelliteSearchQuery,
    SatelliteSearchResponse,
)

PREVIEW_ASSET_KEYS = ("thumbnail", "quicklook", "rendered_preview", "preview")


class SatelliteServiceError(Exception):
    """Domain error raised when CDSE STAC integration fails."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _parse_iso_date(raw: Optional[str], field_name: str) -> Optional[date]:
    if not raw or not raw.strip():
        return None
    cleaned = raw.strip()
    try:
        if "T" in cleaned:
            return datetime.fromisoformat(cleaned.replace("Z", "+00:00")).date()
        return date.fromisoformat(cleaned)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid {field_name} '{raw}'. Expected YYYY-MM-DD or ISO-8601 date.",
        ) from exc


def validate_bbox_and_dates(
    west: float,
    south: float,
    east: float,
    north: float,
    start_date: Optional[str],
    end_date: Optional[str],
) -> tuple[list[float], Optional[str], Optional[str], Optional[str]]:
    if not (-180.0 <= west <= 180.0 and -180.0 <= east <= 180.0):
        raise HTTPException(
            status_code=422,
            detail="Longitude bounds (west, east) must be between -180 and 180.",
        )
    if not (-90.0 <= south <= 90.0 and -90.0 <= north <= 90.0):
        raise HTTPException(
            status_code=422,
            detail="Latitude bounds (south, north) must be between -90 and 90.",
        )
    if west >= east:
        raise HTTPException(
            status_code=422,
            detail="Invalid bounding box: 'west' longitude must be strictly less than 'east' longitude.",
        )
    if south >= north:
        raise HTTPException(
            status_code=422,
            detail="Invalid bounding box: 'south' latitude must be strictly less than 'north' latitude.",
        )

    parsed_start = _parse_iso_date(start_date, "start_date")
    parsed_end = _parse_iso_date(end_date, "end_date")
    if parsed_start and parsed_end and parsed_start > parsed_end:
        raise HTTPException(
            status_code=422,
            detail="Invalid date range: 'start_date' must be on or before 'end_date'.",
        )

    stac_datetime: Optional[str] = None
    if parsed_start and parsed_end:
        stac_datetime = (
            f"{parsed_start.isoformat()}T00:00:00Z/{parsed_end.isoformat()}T23:59:59Z"
        )
    elif parsed_start:
        stac_datetime = f"{parsed_start.isoformat()}T00:00:00Z/.."
    elif parsed_end:
        stac_datetime = f"../{parsed_end.isoformat()}T23:59:59Z"

    return (
        [round(west, 6), round(south, 6), round(east, 6), round(north, 6)],
        parsed_start.isoformat() if parsed_start else None,
        parsed_end.isoformat() if parsed_end else None,
        stac_datetime,
    )


def _format_mission_name(platform: str) -> str:
    normalized = platform.strip().lower()
    if normalized.startswith("sentinel-1") and len(normalized) > len("sentinel-1"):
        suffix = normalized.replace("sentinel-1", "").upper()
        return f"Sentinel-1{suffix}"
    if normalized == "sentinel-1":
        return "Sentinel-1"
    return platform or "Sentinel-1"


def _classify_asset_access(key: str, asset: dict[str, Any]) -> tuple[bool, str]:
    href = str(asset.get("href", ""))
    roles = [str(r).lower() for r in asset.get("roles", [])]

    if key in PREVIEW_ASSET_KEYS or "thumbnail" in roles:
        if href.startswith("https://") or href.startswith("http://"):
            return False, "Public preview quicklook accessible via HTTPS without OAuth token."
    if href.startswith("s3://"):
        return True, "CDSE S3 credentials required for direct object storage download."
    if "download.dataspace.copernicus.eu" in href or "odata/v1/Products" in href:
        return True, "CDSE OpenID Connect (OAuth2) Bearer token required for full product download."
    return True, "Authentication may be required depending on asset endpoint policy."


def _map_stac_item(item: dict[str, Any], api_prefix: str) -> SatelliteObservation:
    props = item.get("properties") or {}
    raw_assets = item.get("assets") or {}

    assets: list[SatelliteAssetInfo] = []
    source_thumbnail_url: Optional[str] = None

    for key, raw_asset in raw_assets.items():
        if not isinstance(raw_asset, dict):
            continue
        href = str(raw_asset.get("href", ""))
        requires_auth, access_note = _classify_asset_access(key, raw_asset)
        if (
            source_thumbnail_url is None
            and key in PREVIEW_ASSET_KEYS
            and (href.startswith("https://") or href.startswith("http://"))
        ):
            source_thumbnail_url = href

        assets.append(
            SatelliteAssetInfo(
                key=key,
                title=str(raw_asset.get("title") or key),
                media_type=raw_asset.get("type"),
                roles=[str(r) for r in raw_asset.get("roles", [])],
                href=href,
                requires_auth=requires_auth,
                access_note=access_note,
            )
        )

    item_id = str(item.get("id", ""))
    platform = str(props.get("platform") or "sentinel-1")
    constellation = str(props.get("constellation") or "sentinel-1")
    preview_available = bool(source_thumbnail_url)

    return SatelliteObservation(
        id=item_id,
        collection=str(item.get("collection") or "sentinel-1-grd"),
        mission=_format_mission_name(platform),
        platform=platform,
        constellation=constellation,
        product_type=props.get("product:type"),
        processing_level=props.get("processing:level"),
        instrument_mode=props.get("sar:instrument_mode"),
        polarizations=[str(p) for p in props.get("sar:polarizations", [])],
        orbit_state=props.get("sat:orbit_state"),
        relative_orbit=props.get("sat:relative_orbit"),
        acquired_at=str(props.get("datetime") or props.get("start_datetime") or ""),
        start_datetime=props.get("start_datetime"),
        end_datetime=props.get("end_datetime"),
        bbox=[float(v) for v in item.get("bbox", [])],
        geometry=item.get("geometry"),
        preview_available=preview_available,
        preview_url=(
            f"{api_prefix}/satellite/observations/{item_id}/preview"
            if preview_available
            else None
        ),
        source_thumbnail_url=source_thumbnail_url,
        preview_attribution=(
            "Copernicus Sentinel-1 GRD Quicklook · Contains modified Copernicus Sentinel data"
            if preview_available
            else "No accessible quicklook preview asset listed in STAC item."
        ),
        assets=assets,
    )


def _has_oauth_credentials() -> bool:
    settings = get_settings()
    return bool(
        (settings.cdse_username and settings.cdse_password)
        or settings.cdse_client_secret
        or (settings.cdse_s3_access_key and settings.cdse_s3_secret_key)
    )


async def check_satellite_health() -> SatelliteHealthResponse:
    settings = get_settings()
    base_url = settings.cdse_stac_base_url.rstrip("/")
    collection_url = f"{base_url}/collections/{settings.cdse_stac_collection}"

    auth_requirements = {
        "catalogue_search": "Open (no authentication required for CDSE STAC v1 discovery)",
        "quicklook_preview": "Open for items with public HTTPS thumbnail assets",
        "full_product_download": "CDSE OAuth2 / OpenID Connect Bearer token or S3 credentials required",
    }

    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(
            timeout=settings.cdse_request_timeout_seconds
        ) as client:
            resp = await client.get(collection_url, headers={"Accept": "application/json"})
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            resp.raise_for_status()
            payload = resp.json()

        temporal_intervals = (
            payload.get("extent", {}).get("temporal", {}).get("interval", [])
        )
        extent = temporal_intervals[0] if temporal_intervals else []

        return SatelliteHealthResponse(
            status="ok",
            provider="Copernicus Data Space Ecosystem (CDSE)",
            stac_base_url=base_url,
            collection=settings.cdse_stac_collection,
            collection_title=payload.get("title"),
            reachable=True,
            latency_ms=latency_ms,
            temporal_extent=[str(v) if v is not None else None for v in extent],
            oauth_credentials_configured=_has_oauth_credentials(),
            authentication_requirements=auth_requirements,
        )
    except httpx.TimeoutException as exc:
        return SatelliteHealthResponse(
            status="degraded",
            provider="Copernicus Data Space Ecosystem (CDSE)",
            stac_base_url=base_url,
            collection=settings.cdse_stac_collection,
            reachable=False,
            oauth_credentials_configured=_has_oauth_credentials(),
            authentication_requirements=auth_requirements,
            error_detail=f"CDSE STAC API timed out: {exc}",
        )
    except httpx.HTTPError as exc:
        return SatelliteHealthResponse(
            status="degraded",
            provider="Copernicus Data Space Ecosystem (CDSE)",
            stac_base_url=base_url,
            collection=settings.cdse_stac_collection,
            reachable=False,
            oauth_credentials_configured=_has_oauth_credentials(),
            authentication_requirements=auth_requirements,
            error_detail=f"CDSE STAC API request error: {exc}",
        )


async def search_sentinel1_observations(
    west: float,
    south: float,
    east: float,
    north: float,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: int = 12,
) -> SatelliteSearchResponse:
    bbox, norm_start, norm_end, stac_datetime = validate_bbox_and_dates(
        west, south, east, north, start_date, end_date
    )

    settings = get_settings()
    base_url = settings.cdse_stac_base_url.rstrip("/")
    search_url = f"{base_url}/search"

    body: dict[str, Any] = {
        "collections": [settings.cdse_stac_collection],
        "bbox": bbox,
        "limit": limit,
    }
    if stac_datetime:
        body["datetime"] = stac_datetime

    try:
        async with httpx.AsyncClient(
            timeout=settings.cdse_request_timeout_seconds
        ) as client:
            resp = await client.post(
                search_url,
                json=body,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
            )
            resp.raise_for_status()
            payload = resp.json()
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Copernicus CDSE STAC search timed out: {exc}",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Copernicus CDSE STAC search returned HTTP {exc.response.status_code}: {exc.response.text[:250]}",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Unable to reach Copernicus CDSE STAC API: {exc}",
        ) from exc

    features = payload.get("features") or []
    observations = [
        _map_stac_item(feat, settings.api_prefix)
        for feat in features
        if isinstance(feat, dict)
    ]

    return SatelliteSearchResponse(
        source="Copernicus Data Space Ecosystem (CDSE) STAC API v1",
        collection=settings.cdse_stac_collection,
        is_live_catalogue=True,
        query=SatelliteSearchQuery(
            bbox=bbox,
            start_date=norm_start,
            end_date=norm_end,
            limit=limit,
        ),
        total_returned=len(observations),
        observations=observations,
        auth_note=(
            "Metadata discovery and quicklook previews are fetched live from CDSE STAC. "
            "Full Sentinel-1 GRD GeoTIFF/SAFE downloads require CDSE OAuth2 or S3 credentials."
        ),
    )


async def get_sentinel1_observation(observation_id: str) -> SatelliteObservation:
    cleaned_id = observation_id.strip()
    if not cleaned_id:
        raise HTTPException(status_code=422, detail="Observation ID must not be empty.")

    settings = get_settings()
    base_url = settings.cdse_stac_base_url.rstrip("/")
    item_url = f"{base_url}/collections/{settings.cdse_stac_collection}/items/{cleaned_id}"

    try:
        async with httpx.AsyncClient(
            timeout=settings.cdse_request_timeout_seconds
        ) as client:
            resp = await client.get(item_url, headers={"Accept": "application/json"})
            if resp.status_code == 404:
                raise HTTPException(
                    status_code=404,
                    detail=f"Sentinel-1 observation '{cleaned_id}' was not found in CDSE STAC.",
                )
            if resp.status_code == 400:
                raise HTTPException(
                    status_code=404,
                    detail=f"Sentinel-1 observation '{cleaned_id}' is invalid or not found in CDSE STAC ({resp.text[:200]}).",
                )
            resp.raise_for_status()
            item = resp.json()
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Timed out retrieving observation '{cleaned_id}' from CDSE STAC.",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"CDSE STAC returned HTTP {exc.response.status_code} for '{cleaned_id}'.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Unable to reach CDSE STAC API for '{cleaned_id}': {exc}",
        ) from exc

    return _map_stac_item(item, settings.api_prefix)


async def fetch_observation_preview(observation_id: str) -> tuple[bytes, str]:
    observation = await get_sentinel1_observation(observation_id)
    if not observation.source_thumbnail_url:
        raise HTTPException(
            status_code=404,
            detail=f"No accessible preview thumbnail exists for observation '{observation_id}'.",
        )

    settings = get_settings()
    try:
        async with httpx.AsyncClient(
            timeout=settings.cdse_request_timeout_seconds,
            follow_redirects=True,
        ) as client:
            resp = await client.get(observation.source_thumbnail_url)
            if resp.status_code in (401, 403):
                raise HTTPException(
                    status_code=403,
                    detail="CDSE preview asset requires authentication and cannot be displayed anonymously.",
                )
            if resp.status_code == 404:
                raise HTTPException(
                    status_code=404,
                    detail=f"Preview asset for '{observation_id}' was not found on CDSE storage.",
                )
            resp.raise_for_status()
            content = resp.content
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Timed out downloading quicklook preview for '{observation_id}': {exc}",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to retrieve quicklook preview from CDSE: {exc}",
        ) from exc

    if content.startswith(b"\x89PNG"):
        media_type = "image/png"
    elif content.startswith(b"\xff\xd8\xff"):
        media_type = "image/jpeg"
    else:
        raise HTTPException(
            status_code=502,
            detail="Upstream preview response did not return a valid PNG or JPEG image.",
        )

    return content, media_type
