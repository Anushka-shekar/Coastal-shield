from pathlib import Path
import time
from typing import Any, Callable, Optional
from urllib.parse import quote, urlparse

import httpx

from app.core.config import get_settings
from app.schemas.sar_processing import FailureReason
from app.schemas.satellite import SatelliteObservation
from app.services.sar_storage import get_scene_dir

TIFF_MAGIC_HEADERS = (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")


class GrdRetrievalError(Exception):
    """Raised when actual Sentinel-1 GRD measurement data cannot be retrieved."""

    def __init__(
        self,
        message: str,
        auth_required: bool = False,
        failure_reason: FailureReason = "download_failure",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.auth_required = auth_required
        self.failure_reason = failure_reason


class _CdseTokenManager:
    """Thread-safe / coroutine-safe OAuth2 token cache with refresh handling."""

    def __init__(self) -> None:
        self._access_token: Optional[str] = None
        self._refresh_token: Optional[str] = None
        self._expires_at: float = 0.0

    def invalidate(self) -> None:
        self._access_token = None
        self._expires_at = 0.0

    async def get_token(self, force_refresh: bool = False) -> tuple[str, str]:
        """Return `(access_token, auth_note)`. Never logs secrets or raw credentials."""
        settings = get_settings()
        if not (settings.cdse_username and settings.cdse_password):
            raise GrdRetrievalError(
                "CDSE OAuth2 credentials (CDSE_USERNAME and CDSE_PASSWORD) are not configured in backend/.env.",
                auth_required=True,
                failure_reason="missing_credentials",
            )

        now = time.monotonic()
        if not force_refresh and self._access_token and now < (self._expires_at - 30.0):
            return self._access_token, "CDSE OAuth2 cached Bearer token valid"

        # Try refresh_token grant if cached refresh token is available
        if self._refresh_token and (force_refresh or now >= self._expires_at - 30.0):
            refreshed = await self._request_token(
                {
                    "grant_type": "refresh_token",
                    "refresh_token": self._refresh_token,
                    "client_id": settings.cdse_client_id or "cdse-public",
                }
            )
            if refreshed is not None:
                return refreshed, "CDSE OAuth2 token refreshed"

        # Fall back to password grant
        payload: dict[str, str] = {
            "grant_type": "password",
            "username": settings.cdse_username,
            "password": settings.cdse_password,
            "client_id": settings.cdse_client_id or "cdse-public",
        }
        if settings.cdse_client_secret:
            payload["client_secret"] = settings.cdse_client_secret

        token = await self._request_token(payload, strict=True)
        assert token is not None
        return token, "CDSE OAuth2 Bearer token issued"

    async def _request_token(
        self, data: dict[str, str], strict: bool = False
    ) -> Optional[str]:
        settings = get_settings()
        try:
            async with httpx.AsyncClient(
                timeout=settings.cdse_request_timeout_seconds
            ) as client:
                resp = await client.post(
                    settings.cdse_token_url,
                    data=data,
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )
                if resp.status_code == 401 or resp.status_code == 400:
                    if not strict:
                        self._refresh_token = None
                        return None
                    raise GrdRetrievalError(
                        f"CDSE OAuth2 authentication failed (HTTP {resp.status_code}). Verify CDSE_USERNAME and CDSE_PASSWORD in backend/.env.",
                        auth_required=True,
                        failure_reason="invalid_credentials",
                    )
                if resp.status_code == 403:
                    raise GrdRetrievalError(
                        "CDSE OAuth2 access denied (HTTP 403). Verify account download permissions.",
                        auth_required=True,
                        failure_reason="access_denied",
                    )
                resp.raise_for_status()
                body = resp.json()
                access = body.get("access_token")
                if not access:
                    raise GrdRetrievalError(
                        "CDSE identity endpoint did not return an access_token.",
                        auth_required=True,
                        failure_reason="invalid_credentials",
                    )
                expires_in = float(body.get("expires_in") or 600.0)
                self._access_token = str(access)
                if body.get("refresh_token"):
                    self._refresh_token = str(body["refresh_token"])
                self._expires_at = time.monotonic() + max(expires_in, 60.0)
                return self._access_token
        except GrdRetrievalError:
            raise
        except httpx.HTTPError as exc:
            if not strict:
                return None
            raise GrdRetrievalError(
                f"Failed to contact CDSE identity provider: {exc}",
                failure_reason="download_failure",
            ) from exc


_TOKEN_MANAGER = _CdseTokenManager()


def inspect_credential_state() -> dict[str, Any]:
    """Safely report which credential modes exist without exposing secret values."""
    settings = get_settings()
    has_oauth = bool(settings.cdse_username.strip() and settings.cdse_password.strip())
    has_s3 = bool(
        settings.cdse_s3_access_key.strip() and settings.cdse_s3_secret_key.strip()
    )
    return {
        "has_oauth": has_oauth,
        "has_s3": has_s3,
        "allow_open_archive_fallback": bool(settings.allow_open_archive_fallback),
    }


def _verify_tiff_integrity(file_path: Path) -> None:
    if not file_path.exists() or file_path.stat().st_size < 1024:
        raise GrdRetrievalError(
            f"Retrieved measurement file '{file_path.name}' is missing or too small to be a valid GeoTIFF.",
            failure_reason="invalid_raster",
        )
    with file_path.open("rb") as fh:
        magic = fh.read(4)
    if magic not in TIFF_MAGIC_HEADERS:
        file_path.unlink(missing_ok=True)
        raise GrdRetrievalError(
            f"Downloaded file '{file_path.name}' is not a valid GeoTIFF (unexpected header {magic!r}; possibly an HTML auth redirect).",
            failure_reason="invalid_raster",
        )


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
            f"-{pol_lower}-" in p.name.lower()
            or f"_{pol_lower}" in p.name.lower()
            or p.name.lower().startswith(f"{pol_lower}_")
            or p.name.lower() in (f"{pol_lower}.tif", f"{pol_lower}.tiff", "measurement.tif", "measurement.tiff")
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
    pol_upper = polarization.upper()
    pol_key = polarization.lower()

    available_pols = [p.upper() for p in observation.polarizations if p]
    if available_pols and pol_upper not in available_pols:
        raise GrdRetrievalError(
            f"Requested {pol_upper} band is unavailable for '{observation.id}'. "
            f"Available polarizations: {', '.join(available_pols)}. Select an available polarization instead.",
            failure_reason="unsupported_polarization",
        )

    for asset in observation.assets:
        if asset.key.lower() == pol_key:
            href = asset.href
            parsed = urlparse(href)
            parts = [p for p in parsed.path.split("/") if p]
            safe_name = next((p for p in parts if p.endswith(".SAFE")), None)
            filename = parts[-1] if parts else None
            if not filename or not filename.lower().endswith((".tif", ".tiff")):
                raise GrdRetrievalError(
                    f"STAC asset '{asset.key}' for '{observation.id}' does not point to a GeoTIFF measurement file ({href}).",
                    failure_reason="cog_asset_unavailable",
                )
            return href, safe_name, filename

    if observation.polarizations:
        raise GrdRetrievalError(
            f"Requested {pol_upper} COG asset is missing from '{observation.id}' (listed polarizations: {', '.join(available_pols)}).",
            failure_reason="cog_asset_unavailable",
        )
    raise GrdRetrievalError(
        f"Polarization band '{pol_upper}' is not listed among STAC assets for '{observation.id}'.",
        failure_reason="unsupported_polarization",
    )


async def _resolve_product_uuid(
    observation: SatelliteObservation, safe_name: Optional[str]
) -> Optional[str]:
    direct = _extract_odata_product_uuid(observation)
    if direct:
        return direct
    settings = get_settings()
    candidate_name = safe_name or f"{observation.id}.SAFE"
    filter_expr = quote(f"Name eq '{candidate_name}'", safe="=' ")
    lookup_url = f"{settings.cdse_odata_download_url.rstrip('/')}/Products?$filter={filter_expr}&$top=1"
    try:
        async with httpx.AsyncClient(
            timeout=settings.cdse_request_timeout_seconds, follow_redirects=True
        ) as client:
            resp = await client.get(lookup_url)
            if resp.status_code == 200:
                items = resp.json().get("value", [])
                if items and items[0].get("Id"):
                    return str(items[0]["Id"])
    except httpx.HTTPError:
        return None
    return None


async def _download_via_cdse_odata(
    observation: SatelliteObservation,
    polarization: str,
    safe_name: Optional[str],
    filename: str,
    scene_dir: Path,
    progress_callback: Optional[Callable[[str], None]],
) -> tuple[Path, str]:
    settings = get_settings()
    product_uuid = await _resolve_product_uuid(observation, safe_name)
    if not product_uuid or not safe_name:
        raise GrdRetrievalError(
            f"Unable to resolve CDSE OData product UUID or SAFE directory for '{observation.id}'.",
            failure_reason="product_unavailable",
        )

    node_url = (
        f"{settings.cdse_odata_download_url.rstrip('/')}/Products({product_uuid})"
        f"/Nodes({safe_name})/Nodes(measurement)/Nodes({filename})/$value"
    )
    target_path = scene_dir / filename
    temp_path = scene_dir / f"{filename}.part"

    for attempt in range(2):
        token, _ = await _TOKEN_MANAGER.get_token(force_refresh=(attempt == 1))
        if progress_callback:
            progress_callback(f"Streaming {polarization} COG GeoTIFF from CDSE OData...")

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
                    if resp.status_code == 401:
                        if attempt == 0:
                            _TOKEN_MANAGER.invalidate()
                            continue
                        raise GrdRetrievalError(
                            "CDSE bearer token expired or rejected (HTTP 401) during OData download.",
                            auth_required=True,
                            failure_reason="expired_token",
                        )
                    if resp.status_code == 403:
                        raise GrdRetrievalError(
                            "CDSE OData download forbidden (HTTP 403). Verify account Sentinel-1 access permissions.",
                            auth_required=True,
                            failure_reason="access_denied",
                        )
                    if resp.status_code == 404:
                        raise GrdRetrievalError(
                            f"Measurement file '{filename}' was not found on CDSE OData (HTTP 404).",
                            failure_reason="product_unavailable",
                        )
                    resp.raise_for_status()

                    total_bytes = int(resp.headers.get("Content-Length") or 0)
                    downloaded = 0
                    with temp_path.open("wb") as fh:
                        async for chunk in resp.aiter_bytes(chunk_size=1024 * 512):
                            fh.write(chunk)
                            downloaded += len(chunk)
                            if (
                                progress_callback
                                and total_bytes > 0
                                and downloaded % (10 * 1024 * 1024) < 524288
                            ):
                                pct = round((downloaded / total_bytes) * 100, 1)
                                progress_callback(
                                    f"Downloaded {downloaded // (1024 * 1024)} MB / {total_bytes // (1024 * 1024)} MB ({pct}%)"
                                )

            if total_bytes > 0 and temp_path.stat().st_size != total_bytes:
                temp_path.unlink(missing_ok=True)
                raise GrdRetrievalError(
                    f"Incomplete CDSE download for '{filename}': expected {total_bytes} bytes, received {downloaded}.",
                    failure_reason="download_failure",
                )

            _verify_tiff_integrity(temp_path)
            temp_path.replace(target_path)
            return target_path, "cdse_odata_cog_download"
        except GrdRetrievalError:
            temp_path.unlink(missing_ok=True)
            raise
        except httpx.HTTPError as exc:
            temp_path.unlink(missing_ok=True)
            raise GrdRetrievalError(
                f"CDSE OData measurement download failed for {filename}: {exc}",
                failure_reason="download_failure",
            ) from exc

    raise GrdRetrievalError(
        "CDSE OData token refresh failed after retry.",
        auth_required=True,
        failure_reason="expired_token",
    )


def _save_overview_cog(
    vsi_path: str,
    target_path: Path,
    max_dim: int,
    env_opts: Optional[dict[str, str]] = None,
) -> None:
    import rasterio
    from rasterio.control import GroundControlPoint
    from rasterio.enums import Resampling

    ctx = rasterio.Env(**env_opts) if env_opts else rasterio.Env()
    with ctx:
        with rasterio.open(vsi_path) as src:
            scale = max(src.width, src.height) / float(max_dim)
            scale = max(scale, 1.0)
            out_h = max(1, int(round(src.height / scale)))
            out_w = max(1, int(round(src.width / scale)))
            data = src.read(1, out_shape=(out_h, out_w), resampling=Resampling.average)

            gcps, gcp_crs = src.get_gcps()
            scale_x = src.width / float(out_w)
            scale_y = src.height / float(out_h)

            profile = src.profile.copy()
            profile.update(
                driver="GTiff",
                width=out_w,
                height=out_h,
                count=1,
                compress="deflate",
                tiled=True,
            )
            if src.crs is not None:
                profile["transform"] = src.transform * rasterio.Affine.scale(scale_x, scale_y)

            temp_path = target_path.with_suffix(".tiff.part")
            with rasterio.open(temp_path, "w", **profile) as dst:
                dst.write(data, 1)
                if src.crs is None and gcps and gcp_crs is not None:
                    scaled_gcps = [
                        GroundControlPoint(
                            row=g.row / scale_y,
                            col=g.col / scale_x,
                            x=g.x,
                            y=g.y,
                            z=g.z,
                        )
                        for g in gcps
                    ]
                    dst.gcps = (scaled_gcps, gcp_crs)

            _verify_tiff_integrity(temp_path)
            temp_path.replace(target_path)


async def _retrieve_via_open_archive_mirror(
    observation: SatelliteObservation,
    polarization: str,
    scene_dir: Path,
    progress_callback: Optional[Callable[[str], None]],
) -> Optional[tuple[Path, str]]:
    """
    When CDSE credentials are absent, query Microsoft Planetary Computer's public
    open-access ESA Copernicus Sentinel-1 GRD COG mirror by matching acquisition
    timestamp and bounding box. Never hides invalid CDSE credentials.
    """
    settings = get_settings()
    if not observation.bbox or len(observation.bbox) != 4:
        return None

    # Extract timestamp stem e.g. '20261208T052825_20261208T052850' from scene ID
    parts = observation.id.split("_")
    ts_sig = f"{parts[4]}_{parts[5]}" if len(parts) >= 6 else ""

    if progress_callback:
        progress_callback(
            f"Querying public ESA Sentinel-1 GRD COG mirror for {polarization} measurement..."
        )

    try:
        async with httpx.AsyncClient(timeout=settings.cdse_request_timeout_seconds) as client:
            resp = await client.post(
                f"{settings.planetary_computer_stac_url.rstrip('/')}/search",
                json={
                    "collections": ["sentinel-1-grd"],
                    "bbox": observation.bbox,
                    "datetime": f"{observation.acquired_at}/.."
                    if not observation.end_datetime
                    else f"{observation.start_datetime or observation.acquired_at}/{observation.end_datetime}",
                    "limit": 8,
                },
            )
            if resp.status_code != 200:
                return None

            features = resp.json().get("features", [])
            matched = None
            for feat in features:
                fid = str(feat.get("id", ""))
                if ts_sig and ts_sig in fid:
                    matched = feat
                    break
            if matched is None:
                return None

            pol_key = polarization.lower()
            assets = matched.get("assets", {})
            asset_obj = assets.get(pol_key)
            if not asset_obj or not asset_obj.get("href"):
                avail = [k.upper() for k in ("vv", "vh") if k in assets]
                raise GrdRetrievalError(
                    f"Requested {polarization.upper()} band is unavailable on the Sentinel-1 COG mirror "
                    f"(available bands: {', '.join(avail) or 'None'}).",
                    failure_reason="unsupported_polarization"
                    if avail
                    else "cog_asset_unavailable",
                )

            sas_resp = await client.get(settings.planetary_computer_sas_url)
            if sas_resp.status_code != 200:
                return None
            token = sas_resp.json().get("token")
            if not token:
                return None

            signed_href = f"{asset_obj['href']}?{token}"
    except GrdRetrievalError:
        raise
    except httpx.HTTPError:
        return None

    target_name = f"{observation.id.lower()}-{pol_key}-cog.tiff"
    target_path = scene_dir / target_name
    if progress_callback:
        progress_callback(
            f"Streaming {polarization} COG overview ({settings.sar_max_overview_dim}px) from public Sentinel-1 archive..."
        )

    import asyncio

    try:
        await asyncio.to_thread(
            _save_overview_cog,
            f"/vsicurl/{signed_href}",
            target_path,
            settings.sar_max_overview_dim,
            None,
        )
        return target_path, "planetary_computer_public_s1_grd_cog"
    except Exception as exc:
        target_path.with_suffix(".tiff.part").unlink(missing_ok=True)
        raise GrdRetrievalError(
            f"Public Sentinel-1 COG read failed for {observation.id}: {exc}",
            failure_reason="download_failure",
        ) from exc


async def retrieve_grd_measurement(
    observation: SatelliteObservation,
    polarization: str,
    progress_callback: Optional[Callable[[str], None]] = None,
) -> tuple[Path, str]:
    """
    Retrieve an actual Sentinel-1 GRD measurement GeoTIFF for `observation` and `polarization`.
    """
    scene_dir = get_scene_dir(observation.id)

    # Validate polarization exists in STAC metadata before download
    s3_href, safe_name, filename = _extract_measurement_asset(observation, polarization)

    cached = _find_local_measurement(scene_dir, polarization)
    if cached is not None and cached.stat().st_size > 0:
        _verify_tiff_integrity(cached)
        if progress_callback:
            progress_callback(f"Using cached GRD measurement file: {cached.name}")
        return cached, "local_cache_geotiff"

    creds = inspect_credential_state()
    has_oauth = creds["has_oauth"]
    has_s3 = creds["has_s3"]
    settings = get_settings()

    if has_oauth:
        return await _download_via_cdse_odata(
            observation=observation,
            polarization=polarization,
            safe_name=safe_name,
            filename=filename or f"{polarization.lower()}_measurement.tiff",
            scene_dir=scene_dir,
            progress_callback=progress_callback,
        )

    if has_s3:
        import asyncio

        parsed = urlparse(s3_href)
        if not parsed.netloc or not parsed.path:
            raise GrdRetrievalError(
                f"Invalid S3 COG URI for '{observation.id}': {s3_href}",
                failure_reason="cog_asset_unavailable",
            )
        vsis3_path = f"/vsis3/{parsed.netloc}{parsed.path}"
        target_path = scene_dir / (filename or f"{polarization.lower()}_cog_overview.tiff")
        endpoint_host = settings.cdse_s3_endpoint.replace("https://", "").replace("http://", "")

        if progress_callback:
            progress_callback(f"Reading {polarization} COG overview from CDSE S3...")

        try:
            await asyncio.to_thread(
                _save_overview_cog,
                vsis3_path,
                target_path,
                settings.sar_max_overview_dim,
                {
                    "AWS_S3_ENDPOINT": endpoint_host,
                    "AWS_ACCESS_KEY_ID": settings.cdse_s3_access_key,
                    "AWS_SECRET_ACCESS_KEY": settings.cdse_s3_secret_key,
                    "AWS_VIRTUAL_HOSTING": "FALSE",
                },
            )
            return target_path, "cdse_s3_cog_overview"
        except Exception as exc:
            err_str = str(exc)
            reason: FailureReason = "download_failure"
            auth_req = False
            if "403" in err_str or "AccessDenied" in err_str or "InvalidAccessKeyId" in err_str:
                reason = "invalid_credentials" if "InvalidAccessKeyId" in err_str else "access_denied"
                auth_req = True
            elif "404" in err_str or "NoSuchKey" in err_str:
                reason = "cog_asset_unavailable"
            raise GrdRetrievalError(
                f"CDSE S3 COG retrieval failed for {filename}: {exc}",
                auth_required=auth_req,
                failure_reason=reason,
            ) from exc

    # Neither OAuth2 nor S3 credentials configured: optionally use public ESA Sentinel-1 COG mirror
    if creds["allow_open_archive_fallback"]:
        mirrored = await _retrieve_via_open_archive_mirror(
            observation=observation,
            polarization=polarization,
            scene_dir=scene_dir,
            progress_callback=progress_callback,
        )
        if mirrored is not None:
            return mirrored

    raise GrdRetrievalError(
        "Actual Sentinel-1 GRD measurement retrieval requires CDSE credentials "
        "(set CDSE_USERNAME & CDSE_PASSWORD, or CDSE_S3_ACCESS_KEY & CDSE_S3_SECRET_KEY in backend/.env), "
        f"or a downloaded {polarization} GeoTIFF placed in '{scene_dir}'. "
        "Quicklook preview PNGs are never substituted for GRD measurement data.",
        auth_required=True,
        failure_reason="missing_credentials",
    )
