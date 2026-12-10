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
from app.services.ais_provider_service import (
    PROVIDER_COVERAGE_BBOX,
    bboxes_intersect,
    check_provider_coverage,
    deduplicate_ais_reports,
    fetch_ais_positions,
)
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
    `dt_hours = (t_sar - t_ais) / 3600` (positive projects forward, negative backward).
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
    return (
        math.isfinite(lat)
        and math.isfinite(lon)
        and (-90.0 <= lat <= 90.0)
        and (-180.0 <= lon <= 180.0)
    )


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
    provider_coverage_bbox: Optional[list[float]] = None,
    coverage_compatible: bool = True,
) -> CorrelationResult:
    """
    Pure, deterministic SAR-to-AIS correlation engine validating geographic coverage,
    AIS data quality/staleness, Haversine offsets, temporal delta, and conditional SOG/COG projection.
    """
    correlation_id = (
        f"CORR-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
    )
    cov_bbox = provider_coverage_bbox or PROVIDER_COVERAGE_BBOX.get(
        ais_provider, [-180.0, -90.0, 180.0, 90.0]
    )
    sar_dt = _parse_iso_utc(scene_acquired_at)

    # Validate coordinates and deduplicate MMSI reports before temporal/spatial filtering
    valid_ais_raw = [
        v for v in ais_vessels_raw if _valid_coord(v.latitude, v.longitude)
    ]
    ais_vessels, _ = deduplicate_ais_reports(valid_ais_raw)

    in_window_ais: list[tuple[AisVesselReport, float]] = []
    stale_vs_sar = 0
    if sar_dt is not None:
        for v in ais_vessels:
            v_dt = _parse_iso_utc(v.ais_timestamp)
            if v_dt is None:
                continue
            dt_min = (sar_dt - v_dt).total_seconds() / 60.0
            if abs(dt_min) <= params.max_time_diff_minutes:
                in_window_ais.append((v, dt_min))
            else:
                stale_vs_sar += 1

    correlated_targets: list[CorrelatedSarTarget] = []
    matched_cnt = 0
    unmatched_cov_cnt = 0
    ambiguous_cnt = 0
    insufficient_cnt = 0
    cov_mismatch_cnt = 0
    ais_unavail_cnt = 0

    evaluation_outcome = "EVALUATED"
    unsuccessful_reason: Optional[str] = None

    if not coverage_compatible or provider_status == "coverage_mismatch":
        evaluation_outcome = "PROVIDER_COVERAGE_MISMATCH"
        unsuccessful_reason = provider_note or (
            f"AIS provider '{ais_provider}' coverage {cov_bbox} does not overlap SAR scene bounds {scene_bbox}."
        )
    elif provider_status in ("provider_not_configured", "error", "empty"):
        evaluation_outcome = "AIS_DATA_UNAVAILABLE"
        unsuccessful_reason = provider_note or (
            f"AIS provider '{ais_provider}' is unavailable, unconfigured, or returned 0 vessels."
        )
    elif provider_status == "stale_data":
        evaluation_outcome = "INSUFFICIENT_DATA"
        unsuccessful_reason = provider_note or (
            f"All AIS transmissions from '{ais_provider}' exceeded staleness threshold."
        )
    elif len(ais_vessels) == 0:
        evaluation_outcome = "AIS_DATA_UNAVAILABLE"
        unsuccessful_reason = provider_note or (
            f"Provider '{ais_provider}' returned 0 AIS vessel reports inside the scene region."
        )
    elif len(in_window_ais) == 0:
        evaluation_outcome = "INSUFFICIENT_DATA"
        unsuccessful_reason = (
            f"Retrieved {len(ais_vessels)} AIS vessel(s) from '{ais_provider}', but all {stale_vs_sar} fell "
            f"outside ±{params.max_time_diff_minutes:.0f} min of SAR acquisition ({scene_acquired_at})."
        )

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

        if evaluation_outcome == "PROVIDER_COVERAGE_MISMATCH":
            cov_mismatch_cnt += 1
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
                    status="PROVIDER_COVERAGE_MISMATCH",
                    explanation=unsuccessful_reason or "AIS provider does not cover the SAR scene region.",
                    limitation_note=(
                        "Target could not be evaluated because the selected AIS provider does not cover this geographic region. "
                        "It is NOT classified as an unmatched or dark vessel."
                    ),
                )
            )
            continue

        if evaluation_outcome == "AIS_DATA_UNAVAILABLE":
            ais_unavail_cnt += 1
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
                    status="AIS_DATA_UNAVAILABLE",
                    explanation=unsuccessful_reason or "AIS data unavailable for correlation.",
                    limitation_note=(
                        "Target could not be evaluated because AIS telemetry could not be retrieved. "
                        "Configure provider credentials or use a regional provider with coverage."
                    ),
                )
            )
            continue

        if evaluation_outcome == "INSUFFICIENT_DATA":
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
                    explanation=unsuccessful_reason or "Insufficient overlapping AIS timestamps.",
                    limitation_note=(
                        "Contemporaneous AIS records within the configured time window are absent; "
                        "stale AIS snapshots from a different time cannot classify a target as unmatched."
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
            proj_applied = False

            if not params.use_dead_reckoning:
                proj_note = "Disabled by parameters"
            elif vessel.speed_knots is None or vessel.course_deg is None:
                proj_note = "Skipped: missing SOG or COG"
            elif vessel.speed_knots < 0.2:
                proj_note = "Skipped: vessel stationary (SOG < 0.2 kn)"
            elif vessel.speed_knots > 45.0:
                proj_note = f"Skipped: implausible SOG ({vessel.speed_knots:.1f} kn > 45 kn)"
            elif abs(dt_min) > 180.0:
                proj_note = f"Skipped: |Δt| ({abs(dt_min):.1f} min) exceeds 180 min projection limit"
            else:
                proj_lat, proj_lon, est_move = project_vessel_position(
                    vessel.latitude,
                    vessel.longitude,
                    vessel.speed_knots,
                    vessel.course_deg,
                    dt_hours=(dt_min / 60.0),
                )
                proj_d = haversine_km(det.latitude, det.longitude, proj_lat, proj_lon)
                proj_applied = True
                proj_note = (
                    f"Projected {dt_min:+.1f} min along {vessel.course_deg:.0f}° at {vessel.speed_knots:.1f} kn "
                    f"({est_move:.2f} km)"
                )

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
                projection_applied=proj_applied,
                projection_note=proj_note,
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
            unmatched_cov_cnt += 1
            nearest_note = (
                f" Nearest valid AIS vessel in window was MMSI {nearest_out.mmsi}"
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
                    status="UNMATCHED_WITH_AIS_COVERAGE",
                    distance_km=nearest_out.effective_distance_km if nearest_out else None,
                    time_diff_minutes=nearest_out.time_diff_minutes if nearest_out else None,
                    confidence_score=None,
                    explanation=(
                        f"Evaluated against {len(in_window_ais)} contemporaneous AIS vessel(s) from '{ais_provider}' "
                        f"inside region coverage: 0 within {params.max_distance_km:.1f} km & ±{params.max_time_diff_minutes:.0f} min."
                        + nearest_note
                    ),
                    candidate_matches=[nearest_out] if nearest_out else [],
                    limitation_note=(
                        "No AIS match found within coverage bounds; does not confirm illegal activity or AIS tampering "
                        "(coastal clutter, fixed structures, non-AIS vessels, or intermittent broadcasts may account for target)."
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
                        f"(MMSI {top.mmsi} score {top.combined_score:.3f} at {top.effective_distance_km:.2f} km vs "
                        f"MMSI {second.mmsi} score {second.combined_score:.3f} at {second.effective_distance_km:.2f} km; "
                        f"gap < {params.ambiguous_score_gap:.2f})."
                    ),
                    candidate_matches=plausible[:5],
                    limitation_note=(
                        "Multiple vessels in proximity yield indistinguishable spatial-temporal scores."
                    ),
                )
            )
        else:
            matched_cnt += 1
            top = plausible[0]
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
                        f"raw {top.raw_distance_km:.2f} km, eff {top.effective_distance_km:.2f} km, "
                        f"Δt {top.time_diff_minutes:+.1f} min, score = 0.70×{top.spatial_score:.2f} + "
                        f"0.30×{top.temporal_score:.2f} = {top.combined_score:.3f}. ({top.projection_note})"
                    ),
                    candidate_matches=plausible[:5],
                    limitation_note=(
                        "Probabilistic spatial-temporal correlation only; SAR Doppler azimuth shift of fast ships is not corrected."
                    ),
                )
            )

    summary = CorrelationSummary(
        total_sar_detections=len(detections),
        matched=matched_cnt,
        unmatched_with_ais_coverage=unmatched_cov_cnt,
        ambiguous=ambiguous_cnt,
        insufficient_data=insufficient_cnt,
        provider_coverage_mismatch=cov_mismatch_cnt,
        ais_data_unavailable=ais_unavail_cnt,
        total_ais_vessels_considered=len(ais_vessels),
        ais_vessels_within_time_window=len(in_window_ais),
        stale_ais_vessels_excluded=stale_vs_sar,
    )

    return CorrelationResult(
        correlation_id=correlation_id,
        sar_job_id=sar_job_id,
        scene_id=scene_id,
        scene_acquired_at=scene_acquired_at,
        scene_bbox=scene_bbox,
        ais_batch_id=ais_batch_id,
        ais_provider=ais_provider,
        provider_coverage_bbox=cov_bbox,
        coverage_compatible=coverage_compatible,
        evaluation_outcome=evaluation_outcome,
        unsuccessful_reason=unsuccessful_reason,
        created_at=datetime.now(timezone.utc).isoformat(),
        parameters=params,
        scoring_formula="confidence = 0.70 * max(0, 1 - d_eff / max_distance_km) + 0.30 * max(0, 1 - |dt_min| / max_time_diff_minutes)",
        summary=summary,
        targets=correlated_targets,
        ais_vessels=ais_vessels,
        limitations=[
            "Live AIS streams (Digitraffic / AISStream) report current vessel broadcasts rather than historical archives for past satellite passes.",
            "Linear dead-reckoning assumes constant SOG/COG over Δt and is skipped if kinematics are missing, stationary, >45 kn, or |Δt|>180 min.",
            "Targets in regions outside provider bounds are marked PROVIDER_COVERAGE_MISMATCH and never reported as unmatched vessels.",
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

    scene_bbox = [w, s, e, n]
    pad = request.bbox_padding_deg
    fetch_bbox = [
        max(-180.0, round(w - pad, 5)),
        max(-90.0, round(s - pad, 5)),
        min(180.0, round(e + pad, 5)),
        min(90.0, round(n + pad, 5)),
    ]

    ais_vessels: list[AisVesselReport] = []
    ais_batch_id = request.ais_batch_id
    provider_used: str = request.provider
    provider_status = "ok"
    provider_note: Optional[str] = None
    coverage_ok = True
    cov_bbox = PROVIDER_COVERAGE_BBOX.get(request.provider, [-180.0, -90.0, 180.0, 90.0])

    if ais_batch_id:
        batch = load_ais_batch(ais_batch_id)
        if batch is None:
            raise HTTPException(
                status_code=404,
                detail=f"Stored AIS batch '{ais_batch_id}' not found.",
            )
        provider_used = batch.provider
        cov_bbox = batch.provider_coverage_bbox or PROVIDER_COVERAGE_BBOX.get(provider_used, [-180.0, -90.0, 180.0, 90.0])
        # Never allow an AIS batch from another region to silently correlate against this SAR scene!
        if not bboxes_intersect(scene_bbox, batch.bbox):
            coverage_ok = False
            provider_status = "coverage_mismatch"
            provider_note = (
                f"Region mismatch: AIS batch '{ais_batch_id}' covers {batch.bbox} while SAR scene spans {scene_bbox}. "
                "Do not substitute AIS data from another geographic region."
            )
        else:
            ais_vessels = batch.vessels
            provider_status = batch.status
            provider_note = batch.error_detail or batch.limitations_note
    else:
        coverage_ok, cov_bbox, cov_msg = check_provider_coverage(request.provider, scene_bbox)
        if not coverage_ok:
            provider_status = "coverage_mismatch"
            provider_note = cov_msg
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
            cov_bbox = batch.provider_coverage_bbox or cov_bbox
            provider_status = batch.status
            provider_note = batch.error_detail
            if batch.status == "coverage_mismatch":
                coverage_ok = False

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
        scene_bbox=scene_bbox,
        detections=detections,
        ais_vessels_raw=ais_vessels,
        ais_provider=provider_used,
        params=params,
        ais_batch_id=ais_batch_id,
        provider_status=provider_status,
        provider_note=provider_note,
        provider_coverage_bbox=cov_bbox,
        coverage_compatible=coverage_ok,
    )
    save_correlation(result)
    return result
