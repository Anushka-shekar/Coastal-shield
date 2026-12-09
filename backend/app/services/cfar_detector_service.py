from datetime import datetime, timezone
from typing import Any, Optional

import numpy as np
from rasterio.transform import xy
from rasterio.warp import transform as warp_transform
from scipy.ndimage import binary_dilation, label, uniform_filter
from shapely.geometry import Point, shape

from app.schemas.sar_processing import RadarTargetCandidate, SarProcessingRequest
from app.services.sar_preprocessing_service import PreprocessedSarData


def detect_cfar_candidates(
    preprocessed: PreprocessedSarData,
    request: SarProcessingRequest,
    scene_geometry: Optional[dict[str, Any]] = None,
) -> tuple[list[RadarTargetCandidate], dict[str, Any]]:
    """
    Execute 2D Cell-Averaging CFAR (CA-CFAR) on preprocessed SAR dB imagery,
    group adjacent hits into candidate objects, and georeference them to EPSG:4326.
    """
    db = preprocessed.db_image
    dn = preprocessed.dn_overview
    water_valid = preprocessed.valid_mask & (~preprocessed.land_mask)

    guard_r = request.guard_radius
    train_r = max(request.training_radius, guard_r + 2)

    outer_size = 2 * train_r + 1
    guard_size = 2 * guard_r + 1

    valid_f = water_valid.astype(np.float64)
    db_clean = np.where(water_valid, db.astype(np.float64), 0.0)
    db_sq = np.where(water_valid, np.square(db.astype(np.float64)), 0.0)

    # Sum over outer square and inner guard square via uniform_filter * area
    outer_area = float(outer_size * outer_size)
    guard_area = float(guard_size * guard_size)

    cnt_outer = uniform_filter(valid_f, size=outer_size, mode="nearest") * outer_area
    cnt_guard = uniform_filter(valid_f, size=guard_size, mode="nearest") * guard_area
    ring_cnt = np.maximum(cnt_outer - cnt_guard, 0.0)

    sum_outer = uniform_filter(db_clean, size=outer_size, mode="nearest") * outer_area
    sum_guard = uniform_filter(db_clean, size=guard_size, mode="nearest") * guard_area
    ring_sum = sum_outer - sum_guard

    sq_outer = uniform_filter(db_sq, size=outer_size, mode="nearest") * outer_area
    sq_guard = uniform_filter(db_sq, size=guard_size, mode="nearest") * guard_area
    ring_sq = sq_outer - sq_guard

    sufficient_bg = ring_cnt >= 25.0
    mu_bg = np.zeros_like(db_clean)
    sigma_bg = np.ones_like(db_clean)

    mu_bg[sufficient_bg] = ring_sum[sufficient_bg] / ring_cnt[sufficient_bg]
    var_bg = np.zeros_like(db_clean)
    var_bg[sufficient_bg] = np.maximum(
        (ring_sq[sufficient_bg] / ring_cnt[sufficient_bg]) - np.square(mu_bg[sufficient_bg]),
        0.25,
    )
    sigma_bg[sufficient_bg] = np.sqrt(var_bg[sufficient_bg])

    # Avoid edge artifacts around raster border and land mask boundary
    h, w = db.shape
    border_mask = np.ones((h, w), dtype=bool)
    margin = max(guard_r + 2, 4)
    if h > 2 * margin and w > 2 * margin:
        border_mask[:margin, :] = False
        border_mask[-margin:, :] = False
        border_mask[:, :margin] = False
        border_mask[:, -margin:] = False

    land_buffer = (
        binary_dilation(preprocessed.land_mask, iterations=2)
        if np.any(preprocessed.land_mask)
        else np.zeros((h, w), dtype=bool)
    )

    candidate_mask = (
        water_valid
        & sufficient_bg
        & border_mask
        & (~land_buffer)
        & (db.astype(np.float64) > (mu_bg + request.threshold_sigma * sigma_bg))
    )

    # 8-connected object grouping
    structure = np.ones((3, 3), dtype=int)
    labeled, num_components = label(candidate_mask, structure=structure)

    footprint_geom = shape(scene_geometry) if scene_geometry else None
    processed_at = datetime.now(timezone.utc).isoformat()
    pixel_area_m2 = preprocessed.metadata.approx_pixel_spacing_m ** 2

    detections: list[RadarTargetCandidate] = []
    geojson_features: list[dict[str, Any]] = []

    det_counter = 0
    for comp_id in range(1, num_components + 1):
        ys, xs = np.where(labeled == comp_id)
        pixel_count = int(len(xs))
        if pixel_count < request.min_target_pixels or pixel_count > request.max_target_pixels:
            continue

        min_col, max_col = int(xs.min()), int(xs.max())
        min_row, max_row = int(ys.min()), int(ys.max())

        # Intensity-weighted centroid in overview pixel space
        weights = np.maximum(dn[ys, xs].astype(np.float64), 1e-6)
        weight_sum = float(weights.sum())
        centroid_col = float((xs * weights).sum() / weight_sum)
        centroid_row = float((ys * weights).sum() / weight_sum)

        # Georeference centroid and bbox corners to source CRS then WGS84
        if preprocessed.gcp_transformer is not None:
            sx, sy = preprocessed.scale_x, preprocessed.scale_y
            xs_src, ys_src = preprocessed.gcp_transformer.xy(
                [centroid_row * sy, float(min_row) * sy, float(max_row) * sy],
                [centroid_col * sx, float(min_col) * sx, float(max_col) * sx],
            )
            cx_src, x_tl, x_br = float(xs_src[0]), float(xs_src[1]), float(xs_src[2])
            cy_src, y_tl, y_br = float(ys_src[0]), float(ys_src[1]), float(ys_src[2])
        else:
            cx_src, cy_src = xy(preprocessed.scaled_transform, centroid_row, centroid_col)
            x_tl, y_tl = xy(preprocessed.scaled_transform, float(min_row), float(min_col), offset="ul")
            x_br, y_br = xy(preprocessed.scaled_transform, float(max_row), float(max_col), offset="lr")

        if str(preprocessed.src_crs).upper() == "EPSG:4326":
            lons = [cx_src, x_tl, x_br]
            lats = [cy_src, y_tl, y_br]
        else:
            lons, lats = warp_transform(
                preprocessed.src_crs,
                "EPSG:4326",
                [cx_src, x_tl, x_br],
                [cy_src, y_tl, y_br],
            )

        lon = round(float(lons[0]), 6)
        lat = round(float(lats[0]), 6)
        if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
            continue

        west = round(float(min(lons[1], lons[2])), 6)
        east = round(float(max(lons[1], lons[2])), 6)
        south = round(float(min(lats[1], lats[2])), 6)
        north = round(float(max(lats[1], lats[2])), 6)

        inside_footprint = True
        if footprint_geom is not None:
            inside_footprint = bool(
                footprint_geom.contains(Point(lon, lat))
                or footprint_geom.buffer(0.02).contains(Point(lon, lat))
            )

        det_counter += 1
        det_id = f"DET-{det_counter:03d}"

        peak_dn = float(dn[ys, xs].max())
        mean_dn = float(dn[ys, xs].mean())
        peak_db = float(db[ys, xs].max())
        clutter_db = float(mu_bg[int(round(centroid_row)), int(round(centroid_col))])
        clutter_sigma = float(sigma_bg[int(round(centroid_row)), int(round(centroid_col))])
        snr_sigma = round((peak_db - clutter_db) / max(clutter_sigma, 1e-3), 2)

        params_snapshot = {
            "threshold_sigma": request.threshold_sigma,
            "guard_radius": guard_r,
            "training_radius": train_r,
            "min_target_pixels": request.min_target_pixels,
            "max_target_pixels": request.max_target_pixels,
            "land_mask_enabled": request.land_mask_enabled,
        }

        candidate = RadarTargetCandidate(
            detection_id=det_id,
            scene_id=request.scene_id,
            polarization=request.polarization,
            pixel_x=round(centroid_col, 2),
            pixel_y=round(centroid_row, 2),
            pixel_bbox=[min_col, min_row, max_col, max_row],
            overview_dimensions=[w, h],
            latitude=lat,
            longitude=lon,
            geo_bbox=[west, south, east, north],
            inside_scene_footprint=inside_footprint,
            pixel_area=pixel_count,
            estimated_area_m2=round(pixel_count * pixel_area_m2, 1),
            peak_intensity_linear=round(peak_dn, 2),
            mean_intensity_linear=round(mean_dn, 2),
            peak_backscatter_db=round(peak_db, 2),
            local_clutter_mean_db=round(clutter_db, 2),
            snr_sigma=snr_sigma,
            parameters=params_snapshot,
            processed_at=processed_at,
        )
        detections.append(candidate)

        geojson_features.append(
            {
                "type": "Feature",
                "id": det_id,
                "geometry": {
                    "type": "Point",
                    "coordinates": [lon, lat],
                },
                "properties": {
                    "detection_id": det_id,
                    "scene_id": request.scene_id,
                    "classification_label": candidate.classification_label,
                    "polarization": request.polarization,
                    "pixel_area": pixel_count,
                    "estimated_area_m2": candidate.estimated_area_m2,
                    "peak_backscatter_db": candidate.peak_backscatter_db,
                    "snr_sigma": snr_sigma,
                    "geo_bbox": candidate.geo_bbox,
                    "inside_scene_footprint": inside_footprint,
                    "algorithm": "2D CA-CFAR",
                    "processed_at": processed_at,
                },
            }
        )

    # Sort strongest radar targets first
    detections.sort(key=lambda d: d.snr_sigma, reverse=True)

    geojson = {
        "type": "FeatureCollection",
        "name": f"{request.scene_id}_cfar_candidates",
        "properties": {
            "scene_id": request.scene_id,
            "polarization": request.polarization,
            "algorithm": "2D CA-CFAR",
            "processed_at": processed_at,
            "detections_count": len(detections),
            "disclaimer": "Unconfirmed radar target candidates only. Not AIS-correlated or confirmed ship identities.",
        },
        "features": geojson_features,
    }

    return detections, geojson
