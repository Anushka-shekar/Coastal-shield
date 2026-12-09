from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import numpy as np
from PIL import Image
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import GCPTransformer, from_gcps
from rasterio.warp import transform as warp_transform
from rasterio.warp import transform_bounds
from scipy.ndimage import binary_dilation, label

from app.core.config import get_settings
from app.schemas.sar_processing import SarRasterMetadata


@dataclass
class PreprocessedSarData:
    dn_overview: np.ndarray
    db_image: np.ndarray
    valid_mask: np.ndarray
    land_mask: np.ndarray
    scaled_transform: rasterio.Affine
    src_crs: Any
    metadata: SarRasterMetadata
    gcp_transformer: Optional[GCPTransformer] = None
    scale_x: float = 1.0
    scale_y: float = 1.0


def _normalize_to_uint8(arr: np.ndarray, valid: np.ndarray, low_pct: float = 2.0, high_pct: float = 98.5) -> np.ndarray:
    out = np.zeros(arr.shape, dtype=np.uint8)
    if not np.any(valid):
        return out
    vals = arr[valid]
    lo = float(np.percentile(vals, low_pct))
    hi = float(np.percentile(vals, high_pct))
    if hi <= lo:
        hi = lo + 1e-6
    scaled = np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
    out[valid] = (scaled[valid] * 255.0).astype(np.uint8)
    return out


def preprocess_sar_raster(
    raster_path: Path,
    polarization: str,
    retrieval_method: str,
    output_dir: Path,
    land_mask_enabled: bool = True,
) -> PreprocessedSarData:
    """
    Read a Sentinel-1 GRD GeoTIFF raster, perform radiometric dB conversion,
    mask invalid pixels and large contiguous land returns, and export original &
    processed PNG visualizations.
    """
    settings = get_settings()
    output_dir.mkdir(parents=True, exist_ok=True)

    with rasterio.open(raster_path) as src:
        gcps, gcp_crs = src.get_gcps()
        has_gcps = bool(gcps and len(gcps) >= 3 and gcp_crs is not None)
        if src.crs is None and not has_gcps:
            raise ValueError(
                f"Raster '{raster_path.name}' lacks both CRS and GCPs and cannot be georeferenced."
            )

        max_dim = max(src.width, src.height)
        scale = max(1.0, max_dim / float(settings.sar_max_overview_dim))
        out_w = max(1, int(round(src.width / scale)))
        out_h = max(1, int(round(src.height / scale)))

        dn_raw = src.read(
            1,
            out_shape=(out_h, out_w),
            resampling=Resampling.average,
        ).astype(np.float32)

        scale_x = src.width / float(out_w)
        scale_y = src.height / float(out_h)

        if src.crs is not None:
            src_crs = src.crs
            crs_str = str(src.crs)
            scaled_transform = src.transform * rasterio.Affine.scale(scale_x, scale_y)
            gcp_transformer = None
            bounds_wgs84 = [
                round(float(v), 6)
                for v in transform_bounds(src.crs, "EPSG:4326", *src.bounds)
            ]
        else:
            src_crs = gcp_crs
            crs_str = f"{gcp_crs} ({len(gcps)} GCPs)"
            scaled_gcps = [
                rasterio.control.GroundControlPoint(
                    row=g.row / scale_y,
                    col=g.col / scale_x,
                    x=g.x,
                    y=g.y,
                    z=g.z,
                )
                for g in gcps
            ]
            scaled_transform = from_gcps(scaled_gcps)
            gcp_transformer = GCPTransformer(gcps)
            gxs = [g.x for g in gcps]
            gys = [g.y for g in gcps]
            if str(gcp_crs).upper() != "EPSG:4326":
                gxs, gys = warp_transform(gcp_crs, "EPSG:4326", gxs, gys)
            bounds_wgs84 = [
                round(float(min(gxs)), 6),
                round(float(min(gys)), 6),
                round(float(max(gxs)), 6),
                round(float(max(gys)), 6),
            ]

        nodata_val = float(src.nodata) if src.nodata is not None else None

        # Estimate approximate ground pixel spacing in meters
        lon_span = abs(bounds_wgs84[2] - bounds_wgs84[0])
        lat_mid = 0.5 * (bounds_wgs84[1] + bounds_wgs84[3])
        meters_per_deg_lon = 111_320.0 * max(0.1, float(np.cos(np.deg2rad(lat_mid))))
        approx_spacing_m = round((lon_span * meters_per_deg_lon) / float(out_w), 2)

        full_width = src.width
        full_height = src.height

    # Invalid / zero / nodata pixel mask
    valid_mask = np.isfinite(dn_raw) & (dn_raw > 0.0)
    if nodata_val is not None:
        valid_mask &= dn_raw != nodata_val

    # Radiometric conversion: Sentinel-1 Level-1 GRD amplitude DN -> relative intensity (DN^2) -> dB
    intensity = np.square(np.maximum(dn_raw, 0.0), dtype=np.float32)
    db_image = np.full(dn_raw.shape, -40.0, dtype=np.float32)
    if np.any(valid_mask):
        db_image[valid_mask] = 10.0 * np.log10(intensity[valid_mask] + 1e-6)

    # Conservative land / coastal-clutter mask: large contiguous bright regions above local sea median
    land_mask = np.zeros(dn_raw.shape, dtype=bool)
    if land_mask_enabled and np.any(valid_mask):
        sea_median = float(np.median(db_image[valid_mask]))
        sea_mad = float(np.median(np.abs(db_image[valid_mask] - sea_median)))
        clutter_sigma = max(1.4826 * sea_mad, 1.5)
        bright_regions = valid_mask & (db_image > (sea_median + 2.2 * clutter_sigma))
        labeled, num_features = label(bright_regions)
        if num_features > 0:
            counts = np.bincount(labeled.ravel())
            # Only treat large extended masses (>= 1800 overview pixels) as land/urban backscatter
            large_labels = np.where(counts >= 1800)[0]
            large_labels = large_labels[large_labels > 0]
            if len(large_labels) > 0:
                land_mask = np.isin(labeled, large_labels)
                land_mask = binary_dilation(land_mask, iterations=2)

    # Render original grayscale PNG (raw DN linear stretch)
    orig_u8 = _normalize_to_uint8(dn_raw, valid_mask, 1.0, 99.0)
    Image.fromarray(orig_u8, mode="L").save(output_dir / "original.png")

    # Render processed visualization PNG (dB stretch + navy tint on masked land/nodata)
    proc_u8 = _normalize_to_uint8(db_image, valid_mask & (~land_mask), 2.0, 99.2)
    rgb = np.stack([proc_u8, proc_u8, proc_u8], axis=-1)
    # Subtle cyan-tinted sea contrast
    rgb[:, :, 0] = (rgb[:, :, 0].astype(np.float32) * 0.88).astype(np.uint8)
    rgb[:, :, 2] = np.minimum(255, (rgb[:, :, 2].astype(np.float32) * 1.08)).astype(np.uint8)
    # Masked land / invalid regions shaded deep navy-teal so operator sees what was excluded
    if np.any(land_mask):
        rgb[land_mask] = np.array([18, 42, 66], dtype=np.uint8)
    rgb[~valid_mask] = np.array([6, 13, 24], dtype=np.uint8)
    Image.fromarray(rgb, mode="RGB").save(output_dir / "processed.png")

    metadata = SarRasterMetadata(
        filename=raster_path.name,
        polarization=polarization.upper(),
        crs=crs_str,
        width=full_width,
        height=full_height,
        overview_width=out_w,
        overview_height=out_h,
        approx_pixel_spacing_m=approx_spacing_m,
        bounds_wgs84=bounds_wgs84,
        nodata_value=nodata_val,
        radiometric_calibration=(
            f"{polarization.upper()} GRD amplitude DN -> relative intensity (DN^2) dB"
        ),
        retrieval_method=retrieval_method,
        bytes_on_disk=raster_path.stat().st_size,
    )

    return PreprocessedSarData(
        dn_overview=dn_raw,
        db_image=db_image,
        valid_mask=valid_mask,
        land_mask=land_mask,
        scaled_transform=scaled_transform,
        src_crs=src_crs,
        metadata=metadata,
        gcp_transformer=gcp_transformer,
        scale_x=scale_x,
        scale_y=scale_y,
    )
