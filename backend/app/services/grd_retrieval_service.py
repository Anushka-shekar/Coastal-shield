from pathlib import Path
from typing import Callable, Optional
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings
from app.schemas.satellite import SatelliteObservation
from app.services.sar_storage import get_scene_dir


class GrdRetrievalError(Exception):
    """Raised when actual Sentinel-1 GRD measurement data cannot be retrieved."""

    def __init__(self, message: str, auth_required: bool = False) -> None:
        super().__init__(message)
        self.message = message
        self.auth_required = auth_required


def _find_local_measurement(scene_dir: Path, polarization: str) -> Optional[Path]:
    pol_lower = polarization.lower()
    if not scene_dir.exists():
        return None
    candidates = sorted(
        p
        for p in scene_dir.iterdir()
        if p.is_file()
        and p.suffix.lower() in (".tif", ".tiff")
        and (
            pol_lower in p.name.lower()
            or p.name.lower() in ("measurement.tif", "measurement.tiff")
        )
    )
    return candidates[0] if candidates else None


def _extract_odata_product_uuid(observation: SatelliteObservation) -> Optional[str]:
    for asset in observation.assets:
        if "Products(" in asset.href:
            start = asset.href.find("Products(") + len("Products(")
            end = asset.href.find(")", start)
            if end > start:
                return asset.href[start:end]
    return None


def _extract_measurement_asset(
    observation: SatelliteObservation, polarization: str
) -> tuple[str, Optional[str], Optional[str]]:
    pol_key = polarization.lower()
    for asset in observation.assets:
        if asset.key.lower() == pol_key:
            href = asset.href
            # Example: s3://eodata/Sentinel-1/.../<SAFE_NAME>/measurement/<file.tiff>
            parsed = urlparse(href)
            parts = [p for p in parsed.path.split("/") if p]
            safe_name = next((p for p in parts if p.endswith(".SAFE")), None)
            filename = parts[-1] if parts else None
            return href, safe_name, filename
    raise GrdRetrievalError(
        f"Polarization band '{polarization}' is not listed among STAC assets for '{observation.id}'."
    )


async def _obtain_cdse_access_token() -> str:
    settings = get_settings()
    if not (settings.cdse_username and settings.cdse_password):
        raise GrdRetrievalError(
            "CDSE OAuth2 credentials (CDSE_USERNAME / CDSE_PASSWORD) are not configured.",
            auth_required=True,
        )

    data = {
        "grant_type": "password",
        "username": settings.cdse_username,
        "password": settings.cdse_password,
        "client_id": settings.cdse_client_id or "cdse-public",
    }
    if settings.cdse_client_secret:
        data["client_secret"] = settings.cdse_client_secret

    try:
        async with httpx.AsyncClient(timeout=settings.cdse_request_timeout_seconds) as client:
            resp = await client.post(
                settings.cdse_token_url,
                data=data,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            if resp.status_code in (400, 401, 403):
                raise GrdRetrievalError(
                    f"CDSE OAuth2 authentication rejected ({resp.status_code}). Check CDSE_USERNAME / CDSE_PASSWORD in backend/.env.",
                    auth_required=True,
                )
            resp.raise_for_status()
            token = resp.json().get("access_token")
            if not token:
                raise GrdRetrievalError(
                    "CDSE token endpoint did not return an access_token.",
                    auth_required=True,
                )
            return str(token)
    except GrdRetrievalError:
        raise
    except httpx.HTTPError as exc:
        raise GrdRetrievalError(f"Failed to contact CDSE identity provider: {exc}") from exc


async def retrieve_grd_measurement(
    observation: SatelliteObservation,
    polarization: str,
    progress_callback: Optional[Callable[[str], None]] = None,
) -> tuple[Path, str]:
    """
    Retrieve an actual Sentinel-1 GRD measurement GeoTIFF for `observation` and `polarization`.

    Checks local cache in SATELLITE_DATA_DIR first, then downloads the single requested
    COG measurement file via CDSE OData Nodes using OAuth2, or fails transparently
    if credentials are missing.
    """
    scene_dir = get_scene_dir(observation.id)
    cached = _find_local_measurement(scene_dir, polarization)
    if cached is not None and cached.stat().st_size > 0:
        if progress_callback:
            progress_callback(f"Using cached GRD measurement file: {cached.name}")
        return cached, "local_cache_geotiff"

    settings = get_settings()
    s3_href, safe_name, filename = _extract_measurement_asset(observation, polarization)
    product_uuid = _extract_odata_product_uuid(observation)

    has_oauth = bool(settings.cdse_username and settings.cdse_password)
    has_s3 = bool(settings.cdse_s3_access_key and settings.cdse_s3_secret_key)

    if not has_oauth and not has_s3:
        raise GrdRetrievalError(
            "Actual Sentinel-1 GRD measurement retrieval requires CDSE credentials "
            "(set CDSE_USERNAME & CDSE_PASSWORD, or CDSE_S3_ACCESS_KEY & CDSE_S3_SECRET_KEY in backend/.env), "
            f"or a downloaded {polarization} GeoTIFF placed in '{scene_dir}'. "
            "Quicklook preview PNGs are never substituted for GRD measurement data.",
            auth_required=True,
        )

    if has_oauth and product_uuid and safe_name and filename:
        token = await _obtain_cdse_access_token()
        node_url = (
            f"{settings.cdse_odata_download_url.rstrip('/')}/Products({product_uuid})"
            f"/Nodes({safe_name})/Nodes(measurement)/Nodes({filename})/$value"
        )
        target_path = scene_dir / filename
        temp_path = scene_dir / f"{filename}.part"

        if progress_callback:
            progress_callback(f"Streaming {polarization} COG GeoTIFF from CDSE OData Nodes...")

        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(120.0, connect=settings.cdse_request_timeout_seconds),
                follow_redirects=True,
            ) as client:
                async with client.stream(
                    "GET",
                    node_url,
                    headers={"Authorization": f"Bearer {token}"},
                ) as resp:
                    if resp.status_code in (401, 403):
                        raise GrdRetrievalError(
                            f"CDSE OData download denied ({resp.status_code}). Verify account permissions.",
                            auth_required=True,
                        )
                    resp.raise_for_status()
                    total_bytes = int(resp.headers.get("Content-Length") or 0)
                    downloaded = 0
                    with temp_path.open("wb") as fh:
                        async for chunk in resp.aiter_bytes(chunk_size=1024 * 512):
                            fh.write(chunk)
                            downloaded += len(chunk)
                            if progress_callback and total_bytes > 0 and downloaded % (10 * 1024 * 1024) < 524288:
                                pct = round((downloaded / total_bytes) * 100, 1)
                                progress_callback(
                                    f"Downloaded {downloaded // (1024 * 1024)} MB / {total_bytes // (1024 * 1024)} MB ({pct}%)"
                                )
            temp_path.replace(target_path)
            return target_path, "cdse_odata_cog_download"
        except GrdRetrievalError:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
            raise
        except httpx.HTTPError as exc:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
            raise GrdRetrievalError(
                f"CDSE OData measurement download failed for {filename}: {exc}"
            ) from exc

    if has_s3:
        # Read decimated COG overview directly via Rasterio /vsis3/ and save GeoTIFF subset
        try:
            import rasterio
            from rasterio.enums import Resampling

            parsed = urlparse(s3_href)
            vsis3_path = f"/vsis3/{parsed.netloc}{parsed.path}"
            target_path = scene_dir / (filename or f"{polarization.lower()}_cog_overview.tiff")
            endpoint_host = settings.cdse_s3_endpoint.replace("https://", "").replace("http://", "")

            if progress_callback:
                progress_callback(f"Reading {polarization} COG overview from CDSE S3...")

            with rasterio.Env(
                AWS_S3_ENDPOINT=endpoint_host,
                AWS_ACCESS_KEY_ID=settings.cdse_s3_access_key,
                AWS_SECRET_ACCESS_KEY=settings.cdse_s3_secret_key,
                AWS_VIRTUAL_HOSTING="FALSE",
            ):
                with rasterio.open(vsis3_path) as src:
                    scale = max(src.width, src.height) / settings.sar_max_overview_dim
                    scale = max(scale, 1.0)
                    out_h = max(1, int(round(src.height / scale)))
                    out_w = max(1, int(round(src.width / scale)))
                    data = src.read(1, out_shape=(out_h, out_w), resampling=Resampling.bilinear)
                    new_transform = src.transform * src.transform.scale(
                        src.width / out_w, src.height / out_h
                    )
                    profile = src.profile.copy()
                    profile.update(
                        driver="GTiff",
                        width=out_w,
                        height=out_h,
                        transform=new_transform,
                        count=1,
                        compress="deflate",
                    )
                    with rasterio.open(target_path, "w", **profile) as dst:
                        dst.write(data, 1)
            return target_path, "cdse_s3_cog_overview"
        except Exception as exc:
            raise GrdRetrievalError(
                f"CDSE S3 COG retrieval failed for {s3_href}: {exc}"
            ) from exc

    raise GrdRetrievalError(
        "Unable to resolve CDSE OData measurement node or S3 asset path for this scene."
    )
