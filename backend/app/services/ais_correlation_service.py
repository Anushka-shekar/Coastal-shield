from datetime import datetime, timezone
import math
from typing import Optional
import uuid

from fastapi import HTTPException

from app.schemas.ais import (
    AisFetchRequest,
    AisVesselReport,
    CandidateAisMatch,
    CorrelatedSarTarget,
    CorrelationParameters,
    CorrelationRequest,
    CorrelationResult,
    CorrelationSummary,
)
from app.schemas.sar_processing import RadarTargetCandidate
from app.services.ais_provider_service import deduplicate_ais_reports, fetch_ais_positions
from app.services.ais_storage import load_ais_batch, save_correlation
from app.services.sar_storage import load_detections, load_job
from app.services.satellite_service import get_sentinel1_observation

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * (math.sin(dlam / 2.0) ** 2)
    )
    return 2.0 * EARTH_RADIUS_KM * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def project_vessel_position(
    lat_deg: float,
    lon_deg: float,
    speed_knots: float,
    course_deg: float,
    dt_hours: float,
) -> tuple[float, float, float]:
    """
    Spherical-earth dead-reckoning projection from `t_ais` to `t_sar`.
    `dt_hours = (t_sar - t_ais) / 3600` (positive projects forward, negative projects backward).
    """
    displacement_km = speed_knots * 1.852 * abs(dt_hours)
    if displacement_km < 1e-6:
        return lat_deg, lon_deg, 0.0

    bearing_deg = course_deg if dt_hours >= 0 else (course_deg + 180.0) % 360.0
    bearing = math.radians(bearing_deg)
    ang_dist = displacement_km / EARTH_RADIUS_KM

    phi1 = math.radians(lat_deg)
    lam1 = math.radians(lon_deg)

    phi2 = math.asin(
        math.sin(phi1) * math.cos(ang_dist)
        + math.cos(phi1) * math.sin(ang_dist) * math.cos(bearing)
    )
    lam2 = lam1 + math.atan2(
        math.sin(bearing) * math.sin(ang_dist) * math.cos(phi1),
        math.cos(ang_dist) - math.sin(phi1) * math.sin(phi2),
    )

    proj_lat = math.degrees(phi2)
    proj_lon = ((math.degrees(lam2) + 180.0) % 360.0) - 180.0
    return round(proj_lat, 6), round(proj_lon, 6), round(displacement_km, 3)


def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _valid_coord(lat: float, lon: float) -> bool:
    return math.isfinite(lat) and math.isfinite(lon) and (-90.0 <= lat <= 90.0) and (-180.0 <= lon <= 180.0)


def correlate_detections_with_ais(
    sar_job_id: str,
    scene_id: str,
    scene_acquired_at: str,
    scene_bbox: list[float],
    detections: list[RadarTargetCandidate],
    ais_vessels_raw: list[AisVesselReport],
    ais_provider: str,
    params: CorrelationParameters,
    ais_batch_id: Optional[str] = None,
    provider_status: str = "ok",
    provider_note: Optional[str] = None,
) -> CorrelationResult:
    """
    Pure, deterministic SAR-to-AIS correlation engine suitable for both production API
    and controlled unit testing.
    """
    correlation_id = (
        f"CORR-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
    )
    sar_dt = _parse_iso_utc(scene_acquired_at)

    # Deduplicate any duplicate MMSI transmissions before scoring
    valid_ais_raw = [
        v for v in ais_vessels_raw if _valid_coord(v.latitude, v.longitude)
    ]
    ais_vessels, _ = deduplicate_ais_reports(valid_ais_raw)

    # Check how many valid AIS reports actually fall inside the temporal threshold window
    in_window_ais: list[tuple[AisVesselReport, float]] = []
    if sar_dt is not None:
        for v in ais_vessels:
            v_dt = _parse_iso_utc(v.ais_timestamp)
            if v_dt is None:
                continue
            dt_min = (sar_dt - v_dt).total_seconds() / 60.0
            if abs(dt_min) <= params.max_time_diff_minutes:
                in_window_ais.append((v, dt_min))

    correlated_targets: list[CorrelatedSarTarget] = []
    matched_cnt = 0
    unmatched_cnt = 0
    ambiguous_cnt = 0
    insufficient_cnt = 0

    for det in detections:
        if not _valid_coord(det.latitude, det.longitude) or sar_dt is None:
            insufficient_cnt += 1
            correlated_targets.append(
                CorrelatedSarTarget(
                    detection_id=det.detection_id,
                    scene_id=scene_id,
                    sar_latitude=det.latitude,
                    sar_longitude=det.longitude,
                    sar_acquired_at=scene_acquired_at,
                    peak_backscatter_db=det.peak_backscatter_db,
                    snr_sigma=det.snr_sigma,
                    estimated_area_m2=det.estimated_area_m2,
                    status="INSUFFICIENT_DATA",
                    explanation="SAR detection lacks valid WGS84 coordinates or acquisition timestamp.",
                    limitation_note="Correlation skipped due to incomplete SAR metadata.",
                )
            )
            continue

        if provider_status != "ok" or len(ais_vessels) == 0 or len(in_window_ais) == 0:
            insufficient_cnt += 1
            if provider_status != "ok" and provider_note:
                reason = provider_note
            elif len(ais_vessels) == 0:
                reason = (
                    f"No AIS vessel positions available from '{ais_provider}' within the scene bounding box."
                )
            else:
                reason = (
                    f"Retrieved {len(ais_vessels)} live AIS vessel(s) from '{ais_provider}', "
                    f"but 0 fell within ±{params.max_time_diff_minutes:.0f} min of SAR acquisition ({scene_acquired_at})."
                )
            correlated_targets.append(
                CorrelatedSarTarget(
                    detection_id=det.detection_id,
                    scene_id=scene_id,
                    sar_latitude=det.latitude,
                    sar_longitude=det.longitude,
                    sar_acquired_at=scene_acquired_at,
                    peak_backscatter_db=det.peak_backscatter_db,
                    snr_sigma=det.snr_sigma,
                    estimated_area_m2=det.estimated_area_m2,
                    status="INSUFFICIENT_DATA",
                    explanation=reason,
                    limitation_note=(
                        "Insufficient overlapping AIS coverage — unmatched status is NOT inferred without contemporaneous AIS."
                    ),
                )
            )
            continue

        plausible: list[CandidateAisMatch] = []
        nearest_out: Optional[CandidateAisMatch] = None

        for vessel, dt_min in in_window_ais:
            raw_d = haversine_km(det.latitude, det.longitude, vessel.latitude, vessel.longitude)
            proj_lat: Optional[float] = None
            proj_lon: Optional[float] = None
            proj_d: Optional[float] = None
            est_move: Optional[float] = None

            if (
                params.use_dead_reckoning
                and vessel.speed_knots is not None
                and vessel.course_deg is not None
                and 0.2 <= vessel.speed_knots <= 45.0
                and abs(dt_min) <= 180.0
            ):
                proj_lat, proj_lon, est_move = project_vessel_position(
                    vessel.latitude,
                    vessel.longitude,
                    vessel.speed_knots,
                    vessel.course_deg,
                    dt_hours=(dt_min / 60.0),
                )
                proj_d = haversine_km(det.latitude, det.longitude, proj_lat, proj_lon)

            eff_d = min(raw_d, proj_d) if proj_d is not None else raw_d

            s_spatial = max(0.0, 1.0 - (eff_d / params.max_distance_km))
            s_temporal = max(0.0, 1.0 - (abs(dt_min) / params.max_time_diff_minutes))
            combined = round(0.70 * s_spatial + 0.30 * s_temporal, 3)

            cand = CandidateAisMatch(
                mmsi=vessel.mmsi,
                vessel_name=vessel.vessel_name,
                vessel_type=vessel.vessel_type,
                ais_latitude=vessel.latitude,
                ais_longitude=vessel.longitude,
                projected_latitude=proj_lat,
                projected_longitude=proj_lon,
                ais_timestamp=vessel.ais_timestamp,
                raw_distance_km=round(raw_d, 3),
                projected_distance_km=round(proj_d, 3) if proj_d is not None else None,
                effective_distance_km=round(eff_d, 3),
                time_diff_minutes=round(dt_min, 2),
                estimated_movement_km=est_move,
                speed_knots=vessel.speed_knots,
                course_deg=vessel.course_deg,
                spatial_score=round(s_spatial, 3),
                temporal_score=round(s_temporal, 3),
                combined_score=combined,
            )

            if nearest_out is None or cand.effective_distance_km < nearest_out.effective_distance_km:
                nearest_out = cand

            if eff_d <= params.max_distance_km:
                plausible.append(cand)

        plausible.sort(key=lambda c: (-c.combined_score, c.effective_distance_km))

        if len(plausible) == 0:
            unmatched_cnt += 1
            nearest_note = (
                f" Nearest AIS vessel inside time window was MMSI {nearest_out.mmsi}"
                f"{' (' + nearest_out.vessel_name + ')' if nearest_out.vessel_name else ''}"
                f" at {nearest_out.effective_distance_km:.2f} km (threshold {params.max_distance_km:.1f} km)."
                if nearest_out
                else ""
            )
            correlated_targets.append(
                CorrelatedSarTarget(
                    detection_id=det.detection_id,
                    scene_id=scene_id,
                    sar_latitude=det.latitude,
                    sar_longitude=det.longitude,
                    sar_acquired_at=scene_acquired_at,
                    peak_backscatter_db=det.peak_backscatter_db,
                    snr_sigma=det.snr_sigma,
                    estimated_area_m2=det.estimated_area_m2,
                    status="UNMATCHED",
                    distance_km=nearest_out.effective_distance_km if nearest_out else None,
                    time_diff_minutes=nearest_out.time_diff_minutes if nearest_out else None,
                    confidence_score=None,
                    explanation=(
                        f"No AIS transmission within {params.max_distance_km:.1f} km and ±{params.max_time_diff_minutes:.0f} min."
                        + nearest_note
                    ),
                    candidate_matches=[nearest_out] if nearest_out else [],
                    limitation_note=(
                        "An unmatched radar return does not prove illegal activity or AIS tampering; "
                        "SAR clutter, coastal structures, non-AIS small craft, or AIS coverage gaps can produce unmatched returns."
                    ),
                )
            )
        elif (
            len(plausible) >= 2
            and (plausible[0].combined_score - plausible[1].combined_score) < params.ambiguous_score_gap
        ):
            ambiguous_cnt += 1
            top = plausible[0]
            second = plausible[1]
            correlated_targets.append(
                CorrelatedSarTarget(
                    detection_id=det.detection_id,
                    scene_id=scene_id,
                    sar_latitude=det.latitude,
                    sar_longitude=det.longitude,
                    sar_acquired_at=scene_acquired_at,
                    peak_backscatter_db=det.peak_backscatter_db,
                    snr_sigma=det.snr_sigma,
                    estimated_area_m2=det.estimated_area_m2,
                    status="AMBIGUOUS",
                    matched_mmsi=top.mmsi,
                    matched_vessel_name=top.vessel_name,
                    matched_vessel_type=top.vessel_type,
                    distance_km=top.raw_distance_km,
                    projected_distance_km=top.projected_distance_km,
                    time_diff_minutes=top.time_diff_minutes,
                    estimated_movement_km=top.estimated_movement_km,
                    confidence_score=top.combined_score,
                    explanation=(
                        f"{len(plausible)} plausible AIS vessels within {params.max_distance_km:.1f} km "
                        f"(top: MMSI {top.mmsi} score {top.combined_score:.3f} at {top.effective_distance_km:.2f} km vs "
                        f"MMSI {second.mmsi} score {second.combined_score:.3f} at {second.effective_distance_km:.2f} km; "
                        f"gap < {params.ambiguous_score_gap:.2f})."
                    ),
                    candidate_matches=plausible[:5],
                    limitation_note=(
                        "Dense maritime traffic or coarse spatial/temporal offsets prevent unique vessel attribution without higher-resolution imagery."
                    ),
                )
            )
        else:
            matched_cnt += 1
            top = plausible[0]
            move_note = (
                f" Dead-reckoning projected {top.estimated_movement_km:.2f} km to {top.projected_distance_km:.2f} km offset."
                if top.projected_distance_km is not None and top.estimated_movement_km is not None
                else ""
            )
            correlated_targets.append(
                CorrelatedSarTarget(
                    detection_id=det.detection_id,
                    scene_id=scene_id,
                    sar_latitude=det.latitude,
                    sar_longitude=det.longitude,
                    sar_acquired_at=scene_acquired_at,
                    peak_backscatter_db=det.peak_backscatter_db,
                    snr_sigma=det.snr_sigma,
                    estimated_area_m2=det.estimated_area_m2,
                    status="MATCHED",
                    matched_mmsi=top.mmsi,
                    matched_vessel_name=top.vessel_name,
                    matched_vessel_type=top.vessel_type,
                    distance_km=top.raw_distance_km,
                    projected_distance_km=top.projected_distance_km,
                    time_diff_minutes=top.time_diff_minutes,
                    estimated_movement_km=top.estimated_movement_km,
                    confidence_score=top.combined_score,
                    explanation=(
                        f"Matched MMSI {top.mmsi}"
                        f"{' (' + top.vessel_name + ')' if top.vessel_name else ''}: "
                        f"raw offset {top.raw_distance_km:.2f} km, time diff {top.time_diff_minutes:+.1f} min, "
                        f"spatial {top.spatial_score:.2f} + temporal {top.temporal_score:.2f}.{move_note}"
                    ),
                    candidate_matches=plausible[:5],
                    limitation_note=(
                        "Probabilistic spatial-temporal correlation only; azimuth-shift of fast moving ships in SAR imagery is not corrected."
                    ),
                )
            )

    summary = CorrelationSummary(
        total_sar_detections=len(detections),
        matched=matched_cnt,
        unmatched=unmatched_cnt,
        ambiguous=ambiguous_cnt,
        insufficient_data=insufficient_cnt,
        total_ais_vessels_considered=len(ais_vessels),
        ais_vessels_within_time_window=len(in_window_ais),
    )

    return CorrelationResult(
        correlation_id=correlation_id,
        sar_job_id=sar_job_id,
        scene_id=scene_id,
        scene_acquired_at=scene_acquired_at,
        scene_bbox=scene_bbox,
        ais_batch_id=ais_batch_id,
        ais_provider=ais_provider,
        created_at=datetime.now(timezone.utc).isoformat(),
        parameters=params,
        scoring_formula="confidence = 0.70 * max(0, 1 - d_eff / max_distance_km) + 0.30 * max(0, 1 - |dt_min| / max_time_diff_minutes)",
        summary=summary,
        targets=correlated_targets,
        ais_vessels=ais_vessels,
        limitations=[
            "Live AIS streams (Digitraffic / AISStream) report current vessel broadcasts rather than historical archives for past satellite scenes.",
            "Linear dead-reckoning assumes constant speed/course over Δt and does not model vessel maneuvers or SAR Doppler azimuth displacement.",
            "Unmatched CFAR candidates may represent bright coastal clutter, offshore structures, non-AIS vessels, or AIS time-window mismatches.",
        ],
    )


async def run_sar_ais_correlation(request: CorrelationRequest) -> CorrelationResult:
    job = load_job(request.sar_job_id)
    if job is None:
        raise HTTPException(
            status_code=404,
            detail=f"SAR processing job '{request.sar_job_id}' not found.",
        )
    if job.status != "completed":
        raise HTTPException(
            status_code=400,
            detail=f"SAR job '{request.sar_job_id}' is '{job.status}'. Only completed SAR jobs can be correlated.",
        )

    detections = load_detections(request.sar_job_id)
    if len(detections) == 0:
        raise HTTPException(
            status_code=422,
            detail=f"SAR job '{request.sar_job_id}' contains 0 CFAR detections to correlate.",
        )

    scene_acquired_at = job.scene_acquired_at
    if not scene_acquired_at:
        obs = await get_sentinel1_observation(job.scene_id)
        scene_acquired_at = obs.acquired_at

    if job.raster_metadata and len(job.raster_metadata.bounds_wgs84) == 4:
        w, s, e, n = job.raster_metadata.bounds_wgs84
    else:
        lats = [d.latitude for d in detections]
        lons = [d.longitude for d in detections]
        w, s, e, n = min(lons), min(lats), max(lons), max(lats)

    pad = request.bbox_padding_deg
    fetch_bbox = [
        max(-180.0, round(w - pad, 5)),
        max(-90.0, round(s - pad, 5)),
        min(180.0, round(e + pad, 5)),
        min(90.0, round(n + pad, 5)),
    ]

    ais_vessels = []
    ais_batch_id = request.ais_batch_id
    provider_used: str = request.provider
    provider_status = "ok"
    provider_note: Optional[str] = None

    if ais_batch_id:
        batch = load_ais_batch(ais_batch_id)
        if batch is None:
            raise HTTPException(
                status_code=404,
                detail=f"Stored AIS batch '{ais_batch_id}' not found.",
            )
        ais_vessels = batch.vessels
        provider_used = batch.provider
        provider_status = batch.status
        provider_note = batch.error_detail or batch.limitations_note
    else:
        batch = await fetch_ais_positions(
            AisFetchRequest(
                provider=request.provider,
                west=fetch_bbox[0],
                south=fetch_bbox[1],
                east=fetch_bbox[2],
                north=fetch_bbox[3],
            )
        )
        ais_batch_id = batch.batch_id
        ais_vessels = batch.vessels
        provider_used = batch.provider
        provider_status = batch.status
        provider_note = batch.error_detail

    params = CorrelationParameters(
        max_distance_km=request.max_distance_km,
        max_time_diff_minutes=request.max_time_diff_minutes,
        ambiguous_score_gap=request.ambiguous_score_gap,
        use_dead_reckoning=request.use_dead_reckoning,
        bbox_padding_deg=request.bbox_padding_deg,
    )

    result = correlate_detections_with_ais(
        sar_job_id=job.job_id,
        scene_id=job.scene_id,
        scene_acquired_at=scene_acquired_at,
        scene_bbox=[w, s, e, n],
        detections=detections,
        ais_vessels_raw=ais_vessels,
        ais_provider=provider_used,
        params=params,
        ais_batch_id=ais_batch_id,
        provider_status=provider_status,
        provider_note=provider_note,
    )
    save_correlation(result)
    return result
