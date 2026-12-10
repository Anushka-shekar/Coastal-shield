from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import math
from typing import Any, Optional

from app.schemas.ais import AisFetchResponse, AisVesselReport, CorrelationResult
from app.schemas.anomaly import (
    AnomalyCategory,
    AnomalyDetectionParameters,
    CategoryEvaluationOutcome,
    ConfidenceLevel,
    SeverityLevel,
)
from app.services.ais_correlation_service import haversine_km

ANOMALY_RULE_VERSION = "v1.0.0-deterministic"


def _parse_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _is_valid_coord(lat: Any, lon: Any) -> bool:
    try:
        la = float(lat)
        lo = float(lon)
    except (TypeError, ValueError):
        return False
    return math.isfinite(la) and math.isfinite(lo) and -90.0 <= la <= 90.0 and -180.0 <= lo <= 180.0


def _bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlon = math.radians(lon2 - lon1)
    y = math.sin(dlon) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlon)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def _angle_diff_deg(a: float, b: float) -> float:
    d = abs(a - b) % 360.0
    return 360.0 - d if d > 180.0 else d


def _point_to_segment_km(
    plat: float, plon: float, alat: float, alon: float, blat: float, blon: float
) -> float:
    """Approximate cross-track distance (km) from point P to segment AB using local equirectangular projection."""
    cos_lat = math.cos(math.radians((alat + blat) / 2.0))
    px = (plon - alon) * 111.32 * cos_lat
    py = (plat - alat) * 110.574
    bx = (blon - alon) * 111.32 * cos_lat
    by = (blat - alat) * 110.574
    seg_len2 = bx * bx + by * by
    if seg_len2 < 1e-12:
        return haversine_km(plat, plon, alat, alon)
    t = max(0.0, min(1.0, (px * bx + py * by) / seg_len2))
    proj_x = t * bx
    proj_y = t * by
    return math.hypot(px - proj_x, py - proj_y)


def _is_moored_or_anchored(nav_status: Optional[str]) -> bool:
    if not nav_status:
        return False
    norm = nav_status.strip().lower()
    return any(tok in norm for tok in ("anchor", "moored", "1", "5")) and norm in {
        "1",
        "5",
        "at anchor",
        "anchored",
        "moored",
    } or ("at anchor" in norm or "moored" in norm)


def make_dedup_key(
    category: AnomalyCategory,
    sar_job_id: Optional[str],
    sar_detection_id: Optional[str],
    mmsi: Optional[str],
    secondary_mmsi: Optional[str],
    first_observed_at: str,
    last_observed_at: str,
    is_test_data: bool,
) -> str:
    payload = "|".join(
        [
            ANOMALY_RULE_VERSION,
            category,
            sar_job_id or "",
            sar_detection_id or "",
            mmsi or "",
            secondary_mmsi or "",
            first_observed_at,
            last_observed_at,
            "TEST" if is_test_data else "PROD",
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]


def derive_confidence(
    strong_criteria_met: int,
    total_criteria: int,
    rationale_parts: list[str],
) -> tuple[ConfidenceLevel, str]:
    """
    Transparently map verifiable evidence quality factors (temporal resolution,
    spatial coverage, data completeness) to LOW / MEDIUM / HIGH confidence.
    Kept strictly separate from operational severity.
    """
    ratio = strong_criteria_met / max(1, total_criteria)
    if ratio >= 0.75 and strong_criteria_met >= 3:
        level: ConfidenceLevel = "HIGH"
    elif ratio >= 0.45 and strong_criteria_met >= 2:
        level = "MEDIUM"
    else:
        level = "LOW"
    rationale = (
        f"Confidence={level} ({strong_criteria_met}/{total_criteria} data-quality criteria satisfied): "
        + "; ".join(rationale_parts)
    )
    return level, rationale


@dataclass
class TrackPoint:
    mmsi: str
    vessel_name: Optional[str]
    vessel_type: Optional[str]
    nav_status: Optional[str]
    latitude: float
    longitude: float
    speed_knots: Optional[float]
    course_deg: Optional[float]
    timestamp: datetime
    timestamp_iso: str
    batch_id: str
    provider: str
    retrieved_at: Optional[datetime]


@dataclass
class AssembledTracks:
    tracks_by_mmsi: dict[str, list[TrackPoint]] = field(default_factory=dict)
    batch_meta: list[dict[str, Any]] = field(default_factory=list)
    total_raw_points: int = 0
    valid_points: int = 0
    invalid_coord_count: int = 0
    invalid_timestamp_count: int = 0
    stale_point_count: int = 0
    duplicate_points_dropped: int = 0
    providers_used: list[str] = field(default_factory=list)


def assemble_ais_tracks(
    batches: list[AisFetchResponse],
    max_ais_age_minutes: float,
    reference_time: Optional[datetime] = None,
) -> AssembledTracks:
    """
    Validate coordinates and timestamps across AIS batches, drop stale or corrupt records,
    and organize chronological tracks per MMSI.
    """
    assembled = AssembledTracks()
    seen_keys: set[tuple[str, str]] = set()
    providers: set[str] = set()

    for batch in batches:
        batch_ret = _parse_utc(batch.retrieved_at)
        ref_dt = reference_time or batch_ret or datetime.now(timezone.utc)
        valid_in_batch = 0
        batch_times: list[datetime] = []

        if batch.provider_name:
            providers.add(batch.provider_name)

        for v in batch.vessels:
            assembled.total_raw_points += 1
            if not _is_valid_coord(v.latitude, v.longitude):
                assembled.invalid_coord_count += 1
                continue
            obs_dt = _parse_utc(v.ais_timestamp)
            if obs_dt is None:
                assembled.invalid_timestamp_count += 1
                continue

            age_min = abs((ref_dt - obs_dt).total_seconds()) / 60.0
            if age_min > max_ais_age_minutes:
                assembled.stale_point_count += 1
                continue

            key = (str(v.mmsi), obs_dt.isoformat())
            if key in seen_keys:
                assembled.duplicate_points_dropped += 1
                continue
            seen_keys.add(key)

            pt = TrackPoint(
                mmsi=str(v.mmsi),
                vessel_name=v.vessel_name,
                vessel_type=v.vessel_type,
                nav_status=v.nav_status,
                latitude=float(v.latitude),
                longitude=float(v.longitude),
                speed_knots=float(v.speed_knots) if v.speed_knots is not None else None,
                course_deg=float(v.course_deg) if v.course_deg is not None else None,
                timestamp=obs_dt,
                timestamp_iso=obs_dt.isoformat(),
                batch_id=batch.batch_id,
                provider=batch.provider_name or batch.provider,
                retrieved_at=batch_ret,
            )
            assembled.tracks_by_mmsi.setdefault(pt.mmsi, []).append(pt)
            assembled.valid_points += 1
            valid_in_batch += 1
            batch_times.append(obs_dt)

        assembled.batch_meta.append(
            {
                "batch_id": batch.batch_id,
                "provider": batch.provider,
                "provider_name": batch.provider_name,
                "retrieved_at": batch.retrieved_at,
                "valid_points": valid_in_batch,
                "min_obs_at": min(batch_times) if batch_times else None,
                "max_obs_at": max(batch_times) if batch_times else None,
            }
        )

    for mmsi in assembled.tracks_by_mmsi:
        assembled.tracks_by_mmsi[mmsi].sort(key=lambda p: p.timestamp)

    assembled.providers_used = sorted(providers)
    return assembled


@dataclass
class DetectedAnomalyCandidate:
    category: AnomalyCategory
    mmsi: Optional[str]
    secondary_mmsi: Optional[str]
    vessel_name: Optional[str]
    sar_job_id: Optional[str]
    scene_id: Optional[str]
    sar_detection_id: Optional[str]
    correlation_id: Optional[str]
    ais_batch_id: Optional[str]
    latitude: float
    longitude: float
    first_observed_at: str
    last_observed_at: str
    severity: SeverityLevel
    confidence_level: ConfidenceLevel
    confidence_rationale: str
    rule_name: str
    threshold_used: dict[str, Any]
    evidence: dict[str, Any]
    data_source: str
    data_freshness: str
    explanation: str


def evaluate_dark_vessels(
    correlation: Optional[CorrelationResult],
    params: AnomalyDetectionParameters,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "DARK_VESSEL_CANDIDATE"
    req_desc = (
        "Phase 4 SAR detections paired with a Phase 5 SAR-AIS correlation inside compatible "
        "AIS provider coverage with fresh non-stale AIS observations."
    )
    if correlation is None:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="No SAR-AIS correlation result was provided or resolved for this analysis.",
            data_requirement=req_desc,
        )
    if not correlation.coverage_compatible or correlation.evaluation_outcome == "PROVIDER_COVERAGE_MISMATCH":
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason=(
                correlation.unsuccessful_reason
                or f"AIS provider '{correlation.ais_provider}' does not cover SAR scene bounds."
            ),
            data_requirement=req_desc,
        )
    if correlation.evaluation_outcome == "AIS_DATA_UNAVAILABLE":
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason=correlation.unsuccessful_reason or "No valid AIS vessel positions were available inside the scene window.",
            data_requirement=req_desc,
        )
    if correlation.summary.ais_vessels_within_time_window == 0:
        if correlation.summary.stale_ais_vessels_excluded > 0:
            return [], CategoryEvaluationOutcome(
                category=cat,
                evaluation_status="STALE_DATA",
                reason=(
                    f"All {correlation.summary.stale_ais_vessels_excluded} retrieved AIS reports were stale "
                    "relative to the SAR acquisition timestamp; cannot evaluate dark vessel candidates."
                ),
                data_requirement=req_desc,
            )
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="Zero AIS vessels fell within the correlation time window.",
            data_requirement=req_desc,
        )

    unmatched = [t for t in correlation.targets if t.status == "UNMATCHED_WITH_AIS_COVERAGE"]
    findings: list[DetectedAnomalyCandidate] = []
    skipped_low_snr = 0

    ais_density = correlation.summary.ais_vessels_within_time_window
    stale_cnt = correlation.summary.stale_ais_vessels_excluded
    freshness_str = (
        f"{ais_density} fresh AIS vessels in window ({stale_cnt} stale excluded) vs SAR scene {correlation.scene_acquired_at}"
    )

    for t in unmatched:
        if t.snr_sigma < params.dark_vessel_min_snr_sigma or t.estimated_area_m2 < params.dark_vessel_min_area_m2:
            skipped_low_snr += 1
            continue

        # Severity reflects potential operational scale (target backscatter area & SNR)
        if t.estimated_area_m2 >= 1500.0 or t.snr_sigma >= 12.0:
            severity: SeverityLevel = "HIGH"
        elif t.estimated_area_m2 >= 500.0 or t.snr_sigma >= 8.5:
            severity = "MEDIUM"
        else:
            severity = "LOW"

        # Confidence reflects AIS coverage density, freshness, and SAR SNR quality
        criteria_met = 1  # coverage_compatible already True
        rationale_parts = [f"provider '{correlation.ais_provider}' overlaps SAR scene"]
        if ais_density >= 15:
            criteria_met += 1
            rationale_parts.append(f"dense regional AIS sample ({ais_density} vessels)")
        else:
            rationale_parts.append(f"sparse AIS sample ({ais_density} vessels)")
        if stale_cnt <= ais_density * 0.25:
            criteria_met += 1
            rationale_parts.append("low stale-record ratio")
        else:
            rationale_parts.append(f"elevated stale AIS count ({stale_cnt})")
        if t.snr_sigma >= 9.0:
            criteria_met += 1
            rationale_parts.append(f"strong SAR SNR ({t.snr_sigma:.1f} sigma)")
        else:
            rationale_parts.append(f"moderate SAR SNR ({t.snr_sigma:.1f} sigma)")

        conf, conf_rationale = derive_confidence(criteria_met, 4, rationale_parts)
        explanation = (
            f"A strong Sentinel-1 SAR radar target candidate ({t.detection_id}, {t.estimated_area_m2:.0f} m², "
            f"{t.snr_sigma:.1f} sigma) had no plausible AIS match within the configured spatial/temporal thresholds, "
            f"even though {correlation.ais_provider} covers this region with {ais_density} valid AIS vessels nearby. "
            "This may indicate a non-transmitting vessel, class-B signal attenuation, or coastal/sea clutter; "
            "it is a dark vessel candidate requiring corroboration rather than proof of illicit activity."
        )
        findings.append(
            DetectedAnomalyCandidate(
                category=cat,
                mmsi=None,
                secondary_mmsi=None,
                vessel_name=None,
                sar_job_id=correlation.sar_job_id,
                scene_id=correlation.scene_id,
                sar_detection_id=t.detection_id,
                correlation_id=correlation.correlation_id,
                ais_batch_id=correlation.ais_batch_id,
                latitude=t.sar_latitude,
                longitude=t.sar_longitude,
                first_observed_at=t.sar_acquired_at,
                last_observed_at=t.sar_acquired_at,
                severity=severity,
                confidence_level=conf,
                confidence_rationale=conf_rationale,
                rule_name="SAR Unmatched Strong Target With Verified AIS Coverage",
                threshold_used={
                    "min_snr_sigma": params.dark_vessel_min_snr_sigma,
                    "min_area_m2": params.dark_vessel_min_area_m2,
                    "correlation_max_dist_km": correlation.parameters.max_distance_km,
                    "correlation_max_time_min": correlation.parameters.max_time_diff_minutes,
                },
                evidence={
                    "snr_sigma": t.snr_sigma,
                    "peak_backscatter_db": t.peak_backscatter_db,
                    "estimated_area_m2": t.estimated_area_m2,
                    "ais_vessels_within_time_window": ais_density,
                    "nearest_rejected_candidates": [
                        {
                            "mmsi": cm.mmsi,
                            "effective_distance_km": cm.effective_distance_km,
                            "time_diff_minutes": cm.time_diff_minutes,
                        }
                        for cm in t.candidate_matches[:2]
                    ],
                },
                data_source=f"CDSE Sentinel-1 ({correlation.scene_id}) + {correlation.ais_provider}",
                data_freshness=freshness_str,
                explanation=explanation,
            )
        )

    if findings:
        return findings, CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="ANOMALY_DETECTED",
            anomalies_found=len(findings),
            evaluated_records=len(unmatched),
            reason=(
                f"Identified {len(findings)} dark vessel candidate(s) above SNR>={params.dark_vessel_min_snr_sigma} "
                f"and area>={params.dark_vessel_min_area_m2} m² (excluded {skipped_low_snr} weak/small unmatched signatures)."
            ),
            data_requirement=req_desc,
        )
    return [], CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="NO_ANOMALY_DETECTED",
        anomalies_found=0,
        evaluated_records=len(unmatched),
        reason=(
            f"Evaluated {len(unmatched)} unmatched SAR target(s) within covered AIS zone; none met the dark vessel candidate "
            f"radar floor (SNR>={params.dark_vessel_min_snr_sigma}, area>={params.dark_vessel_min_area_m2} m²; skipped {skipped_low_snr} minor signatures)."
        ),
        data_requirement=req_desc,
    )


def evaluate_sar_ais_inconsistency(
    correlation: Optional[CorrelationResult],
    params: AnomalyDetectionParameters,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "SAR_AIS_INCONSISTENCY"
    req_desc = "Correlated MATCHED or AMBIGUOUS SAR-AIS pairs from Phase 5 correlation."
    if correlation is None:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="No SAR-AIS correlation result available.",
            data_requirement=req_desc,
        )
    if not correlation.coverage_compatible or correlation.evaluation_outcome == "PROVIDER_COVERAGE_MISMATCH":
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason=correlation.unsuccessful_reason or "AIS provider does not cover the SAR scene.",
            data_requirement=req_desc,
        )
    candidates = [t for t in correlation.targets if t.status in ("MATCHED", "AMBIGUOUS")]
    if not candidates:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="No MATCHED or AMBIGUOUS SAR-AIS pairs were produced in this correlation.",
            data_requirement=req_desc,
        )

    findings: list[DetectedAnomalyCandidate] = []
    for t in candidates:
        top = t.candidate_matches[0] if t.candidate_matches else None
        if top is None:
            continue
        eff_dist = top.effective_distance_km
        dt_min = top.time_diff_minutes
        sog = top.speed_knots

        conflict_reasons: list[str] = []
        severity: SeverityLevel = "LOW"

        if t.status == "AMBIGUOUS":
            conflict_reasons.append(
                f"Ambiguous tie across {len(t.candidate_matches)} nearby AIS vessels (top two MMSI scores within threshold gap)"
            )
            severity = "MEDIUM"
        if eff_dist >= params.inconsistency_residual_km:
            conflict_reasons.append(
                f"Large residual spatial offset ({eff_dist:.2f} km >= {params.inconsistency_residual_km:.1f} km threshold)"
            )
            severity = "MEDIUM"
        if sog is not None and sog <= 1.0 and eff_dist >= 2.0 and dt_min <= 45.0:
            conflict_reasons.append(
                f"AIS reports near-stationary SOG ({sog:.1f} kn) yet SAR position differs by {eff_dist:.2f} km over {dt_min:.1f} min"
            )
            severity = "HIGH"

        if not conflict_reasons:
            continue

        criteria_met = 1  # matched SAR+AIS pair exists
        rationale = [f"SAR target {t.detection_id} paired with MMSI {top.mmsi}"]
        if dt_min <= 45.0:
            criteria_met += 1
            rationale.append(f"small time offset ({dt_min:.1f} min)")
        else:
            rationale.append(f"wide time offset ({dt_min:.1f} min)")
        if top.projection_applied:
            criteria_met += 1
            rationale.append("SOG/COG dead-reckoning applied")
        else:
            rationale.append("dead-reckoning unavailable (missing SOG/COG)")
        if len(conflict_reasons) >= 2 or severity == "HIGH":
            criteria_met += 1
            rationale.append("multiple kinematic/spatial indicators triggered")

        conf, conf_rationale = derive_confidence(criteria_met, 4, rationale)
        first_ts = min(t.sar_acquired_at, top.ais_timestamp)
        last_ts = max(t.sar_acquired_at, top.ais_timestamp)

        findings.append(
            DetectedAnomalyCandidate(
                category=cat,
                mmsi=top.mmsi,
                secondary_mmsi=t.candidate_matches[1].mmsi if len(t.candidate_matches) > 1 and t.status == "AMBIGUOUS" else None,
                vessel_name=top.vessel_name,
                sar_job_id=correlation.sar_job_id,
                scene_id=correlation.scene_id,
                sar_detection_id=t.detection_id,
                correlation_id=correlation.correlation_id,
                ais_batch_id=correlation.ais_batch_id,
                latitude=t.sar_latitude,
                longitude=t.sar_longitude,
                first_observed_at=first_ts,
                last_observed_at=last_ts,
                severity=severity,
                confidence_level=conf,
                confidence_rationale=conf_rationale,
                rule_name="SAR-AIS Kinematic & Spatial Consistency Check",
                threshold_used={
                    "inconsistency_residual_km": params.inconsistency_residual_km,
                    "stationary_sog_max_kn": 1.0,
                    "stationary_offset_km": 2.0,
                },
                evidence={
                    "correlation_status": t.status,
                    "effective_distance_km": eff_dist,
                    "raw_distance_km": top.raw_distance_km,
                    "time_diff_minutes": dt_min,
                    "ais_speed_knots": sog,
                    "ais_course_deg": top.course_deg,
                    "projection_applied": top.projection_applied,
                    "sar_estimated_area_m2": t.estimated_area_m2,
                    "conflict_reasons": conflict_reasons,
                },
                data_source=f"CDSE Sentinel-1 ({correlation.scene_id}) + {correlation.ais_provider}",
                data_freshness=f"SAR vs AIS dt={dt_min:.1f} min",
                explanation=(
                    f"An inconsistency was flagged between Sentinel-1 detection {t.detection_id} and AIS report "
                    f"for MMSI {top.mmsi} ({top.vessel_name or 'unnamed'}): {'; '.join(conflict_reasons)}. "
                    "This may result from GPS drift, unmodeled vessel maneuvering between timestamps, or an incorrect candidate association."
                ),
            )
        )

    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=len(candidates),
        reason=(
            f"Detected {len(findings)} SAR-AIS inconsistency case(s) across {len(candidates)} matched/ambiguous pairs."
            if findings
            else f"All {len(candidates)} matched/ambiguous SAR-AIS pair(s) stayed within kinematic and residual spatial tolerances."
        ),
        data_requirement=req_desc,
    )


def evaluate_ais_gaps(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "AIS_GAP"
    req_desc = (
        "Consecutive valid timestamped AIS observations per MMSI plus proof of ongoing provider reception "
        "during the intervening interval (to separate vessel transmission gaps from monitoring collection pauses)."
    )
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )
    if tracks.total_raw_points == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="No AIS observations available to evaluate reporting gaps.",
            data_requirement=req_desc,
        )
    if tracks.valid_points == 0 and tracks.stale_point_count > 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="STALE_DATA",
            reason=f"All {tracks.stale_point_count} AIS observations were stale (> {params.max_ais_age_minutes} min).",
            data_requirement=req_desc,
        )

    multi_pt_tracks = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= 2}
    if not multi_pt_tracks:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason=(
                "Only single-snapshot AIS observations exist per vessel. Multi-timestamp historical AIS tracks "
                "are required to evaluate AIS transmission gaps."
            ),
            data_requirement=req_desc,
        )

    # Identify all valid observation times and batch fetch timestamps to separate genuine AIS gaps from monitoring pauses
    all_obs_times = sorted(pt.timestamp for pts in tracks.tracks_by_mmsi.values() for pt in pts)
    batch_fetch_times = [
        dt
        for bm in tracks.batch_meta
        if bm.get("valid_points", 0) > 0
        for dt in [_parse_utc(bm.get("retrieved_at"))]
        if dt is not None
    ]
    findings: list[DetectedAnomalyCandidate] = []
    unverifiable_gaps = 0

    for mmsi, pts in multi_pt_tracks.items():
        for i in range(len(pts) - 1):
            p1, p2 = pts[i], pts[i + 1]
            gap_min = (p2.timestamp - p1.timestamp).total_seconds() / 60.0
            if gap_min < params.ais_gap_minutes:
                continue

            # Require either an active intermediate monitoring batch inside (p1+10m, p2-10m)
            # OR peer points inside a single continuous track dataset.
            has_intermediate_batch = any(
                (bt - p1.timestamp).total_seconds() > 600
                and (p2.timestamp - bt).total_seconds() > 600
                for bt in batch_fetch_times
            )
            active_peers_in_gap = sum(
                1
                for other_mmsi, other_pts in tracks.tracks_by_mmsi.items()
                if other_mmsi != mmsi
                for op in other_pts
                if (op.timestamp - p1.timestamp).total_seconds() > 600
                and (p2.timestamp - op.timestamp).total_seconds() > 600
            )
            if (len(tracks.batch_meta) >= 2 and not has_intermediate_batch) or active_peers_in_gap == 0:
                # Gap corresponds to an unmonitored pause between manual snapshots, not active vessel silence
                unverifiable_gaps += 1
                continue

            dist_km = haversine_km(p1.latitude, p1.longitude, p2.latitude, p2.longitude)
            severity: SeverityLevel = (
                "HIGH" if gap_min >= 720.0 or dist_km >= 20.0 else "MEDIUM" if gap_min >= 180.0 else "LOW"
            )

            criteria_met = 2  # valid consecutive timestamps >= threshold
            rationale = [
                f"consecutive valid timestamps separated by {gap_min:.0f} min",
                f"spatial displacement {dist_km:.2f} km across interval",
            ]
            if active_peers_in_gap >= 3:
                criteria_met += 1
                rationale.append(f"{active_peers_in_gap} peer AIS reports received in region during same gap window")
            else:
                rationale.append("limited concurrent peer reception during interval")
            if p1.speed_knots is not None and p2.speed_knots is not None:
                criteria_met += 1
                rationale.append("SOG recorded before and after gap")

            conf, conf_rationale = derive_confidence(criteria_met, 4, rationale)
            findings.append(
                DetectedAnomalyCandidate(
                    category=cat,
                    mmsi=mmsi,
                    secondary_mmsi=None,
                    vessel_name=p2.vessel_name or p1.vessel_name,
                    sar_job_id=None,
                    scene_id=None,
                    sar_detection_id=None,
                    correlation_id=None,
                    ais_batch_id=p2.batch_id,
                    latitude=p2.latitude,
                    longitude=p2.longitude,
                    first_observed_at=p1.timestamp_iso,
                    last_observed_at=p2.timestamp_iso,
                    severity=severity,
                    confidence_level=conf,
                    confidence_rationale=conf_rationale,
                    rule_name="Consecutive AIS Reporting Gap With Active Regional Coverage",
                    threshold_used={"ais_gap_minutes": params.ais_gap_minutes},
                    evidence={
                        "gap_minutes": round(gap_min, 1),
                        "displacement_km": round(dist_km, 2),
                        "active_peer_reports_during_gap": active_peers_in_gap,
                        "prior_position": [p1.latitude, p1.longitude],
                        "next_position": [p2.latitude, p2.longitude],
                    },
                    data_source=", ".join(tracks.providers_used) or p2.provider,
                    data_freshness=f"{len(all_obs_times)} AIS timestamps evaluated (age limit {params.max_ais_age_minutes:.0f}m)",
                    explanation=(
                        f"An AIS observation gap of {gap_min:.0f} minutes ({gap_min / 60.0:.1f} hours) was identified "
                        f"for vessel MMSI {mmsi} ({p2.vessel_name or 'unnamed'}) across {dist_km:.1f} km while peer vessels "
                        "continued transmitting in the area. This may indicate a transmission interruption, terrestrial "
                        "receiver shadow, or transponder deactivation. Further evidence is required to determine the cause."
                    ),
                )
            )

    if findings:
        return findings, CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="ANOMALY_DETECTED",
            anomalies_found=len(findings),
            evaluated_records=len(multi_pt_tracks),
            reason=f"Detected {len(findings)} AIS reporting gap(s) >= {params.ais_gap_minutes:.0f} min across {len(multi_pt_tracks)} tracked vessel(s).",
            data_requirement=req_desc,
        )
    if unverifiable_gaps > 0 and len(findings) == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            evaluated_records=len(multi_pt_tracks),
            reason=(
                f"Skipped {unverifiable_gaps} inter-snapshot interval(s) where no intermediate AIS polling existed "
                "between manual batches; continuous multi-timestamp track sampling is required to avoid false gap alarms."
            ),
            data_requirement=req_desc,
        )
    return [], CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="NO_ANOMALY_DETECTED",
        evaluated_records=len(multi_pt_tracks),
        reason=f"Evaluated {len(multi_pt_tracks)} multi-point AIS track(s); no gaps exceeded {params.ais_gap_minutes:.0f} min.",
        data_requirement=req_desc,
    )


def evaluate_speed_anomalies(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "SPEED_ANOMALY"
    req_desc = "Consecutive valid AIS positions (>=2 timestamps per vessel) with valid delta-t and coordinates."
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )
    multi = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= 2}
    if not multi:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="At least two consecutive AIS observations per vessel are required to evaluate speed changes.",
            data_requirement=req_desc,
        )

    findings: list[DetectedAnomalyCandidate] = []
    evaluated_pairs = 0
    for mmsi, pts in multi.items():
        for i in range(len(pts) - 1):
            p1, p2 = pts[i], pts[i + 1]
            dt_min = (p2.timestamp - p1.timestamp).total_seconds() / 60.0
            if dt_min < 2.0:
                continue
            evaluated_pairs += 1
            dist_km = haversine_km(p1.latitude, p1.longitude, p2.latitude, p2.longitude)
            implied_kn = (dist_km / (dt_min / 60.0)) / 1.852
            sog1, sog2 = p1.speed_knots, p2.speed_knots
            sog_jump = abs(sog2 - sog1) if (sog1 is not None and sog2 is not None) else None
            avg_sog = ((sog1 + sog2) / 2.0) if (sog1 is not None and sog2 is not None) else (sog2 if sog2 is not None else sog1)
            implied_vs_sog = abs(implied_kn - avg_sog) if avg_sog is not None else None

            reasons: list[str] = []
            severity: SeverityLevel = "LOW"

            if implied_kn > params.max_plausible_speed_knots:
                reasons.append(f"implied position speed {implied_kn:.1f} kn exceeds {params.max_plausible_speed_knots:.0f} kn limit")
                severity = "HIGH"
            if sog2 is not None and sog2 > params.max_plausible_speed_knots:
                reasons.append(f"reported SOG {sog2:.1f} kn exceeds {params.max_plausible_speed_knots:.0f} kn limit")
                severity = "HIGH"
            if sog_jump is not None and sog_jump >= params.speed_jump_knots and dt_min <= 90.0:
                reasons.append(f"sudden SOG change of {sog_jump:.1f} kn in {dt_min:.1f} min")
                severity = "HIGH" if sog_jump >= 25.0 else "MEDIUM"
            if implied_vs_sog is not None and implied_vs_sog >= params.speed_jump_knots and dt_min <= 180.0:
                reasons.append(
                    f"position-implied speed ({implied_kn:.1f} kn) mismatches reported SOG ({avg_sog:.1f} kn) by {implied_vs_sog:.1f} kn"
                )
                severity = "HIGH" if implied_vs_sog >= 25.0 else max(severity, "MEDIUM", key=lambda x: ["LOW", "MEDIUM", "HIGH"].index(x))

            if not reasons:
                continue

            criteria_met = 2  # valid consecutive coordinates & delta-t >= 2 min
            rationale = [f"valid segment delta-t={dt_min:.1f} min ({dist_km:.2f} km)"]
            if sog1 is not None and sog2 is not None:
                criteria_met += 1
                rationale.append(f"SOG available on both endpoints ({sog1:.1f} -> {sog2:.1f} kn)")
            else:
                rationale.append("partial SOG metadata")
            if p2.vessel_type:
                criteria_met += 1
                rationale.append(f"vessel type '{p2.vessel_type}' recorded")
            conf, conf_rationale = derive_confidence(criteria_met, 4, rationale)

            findings.append(
                DetectedAnomalyCandidate(
                    category=cat,
                    mmsi=mmsi,
                    secondary_mmsi=None,
                    vessel_name=p2.vessel_name or p1.vessel_name,
                    sar_job_id=None,
                    scene_id=None,
                    sar_detection_id=None,
                    correlation_id=None,
                    ais_batch_id=p2.batch_id,
                    latitude=p2.latitude,
                    longitude=p2.longitude,
                    first_observed_at=p1.timestamp_iso,
                    last_observed_at=p2.timestamp_iso,
                    severity=severity,
                    confidence_level=conf,
                    confidence_rationale=conf_rationale,
                    rule_name="AIS Kinematic Speed Envelope & Consistency Check",
                    threshold_used={
                        "max_plausible_speed_knots": params.max_plausible_speed_knots,
                        "speed_jump_knots": params.speed_jump_knots,
                    },
                    evidence={
                        "dt_minutes": round(dt_min, 2),
                        "displacement_km": round(dist_km, 2),
                        "implied_speed_knots": round(implied_kn, 2),
                        "sog_start_knots": sog1,
                        "sog_end_knots": sog2,
                        "vessel_type": p2.vessel_type,
                        "triggers": reasons,
                    },
                    data_source=", ".join(tracks.providers_used) or p2.provider,
                    data_freshness=f"Consecutive AIS segment ({dt_min:.1f} min interval)",
                    explanation=(
                        f"An unusual speed pattern was detected for MMSI {mmsi} ({p2.vessel_name or 'unnamed'}): "
                        f"{'; '.join(reasons)}. Possible causes include AIS GPS position jump, sensor noise, "
                        "spoofing/corruption, or rapid vessel acceleration."
                    ),
                )
            )

    if evaluated_pairs == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="Consecutive timestamps were too close (< 2 min) to evaluate reliable speed deltas.",
            data_requirement=req_desc,
        )
    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=evaluated_pairs,
        reason=(
            f"Detected {len(findings)} speed anomaly segment(s) across {evaluated_pairs} track pair(s)."
            if findings
            else f"All {evaluated_pairs} consecutive track segments stayed within speed change and plausibility limits."
        ),
        data_requirement=req_desc,
    )


def evaluate_loitering(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "LOITERING"
    req_desc = "Continuous AIS track (>= 3 observations spanning >= loitering_min_hours) per vessel."
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )
    eligible = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= 3}
    if not eligible:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="Loitering evaluation requires >= 3 sequential AIS observations per vessel.",
            data_requirement=req_desc,
        )

    findings: list[DetectedAnomalyCandidate] = []
    span_eligible = 0
    for mmsi, pts in eligible.items():
        duration_h = (pts[-1].timestamp - pts[0].timestamp).total_seconds() / 3600.0
        max_step_h = max(
            (pts[idx + 1].timestamp - pts[idx].timestamp).total_seconds() / 3600.0
            for idx in range(len(pts) - 1)
        )
        if duration_h < params.loitering_min_hours or max_step_h > 3.5:
            continue
        span_eligible += 1
        c_lat = sum(p.latitude for p in pts) / len(pts)
        c_lon = sum(p.longitude for p in pts) / len(pts)
        max_radius_km = max(haversine_km(c_lat, c_lon, p.latitude, p.longitude) for p in pts)
        sogs = [p.speed_knots for p in pts if p.speed_knots is not None]
        max_sog = max(sogs) if sogs else None
        if any(_is_moored_or_anchored(p.nav_status) for p in pts):
            continue
        if max_radius_km <= params.loitering_max_radius_km and (max_sog is None or 0.3 <= max_sog <= 5.0):
            severity: SeverityLevel = "MEDIUM" if duration_h >= params.loitering_min_hours * 2 else "LOW"
            criteria = 2
            rationale = [
                f"{len(pts)} consecutive AIS points spanning {duration_h:.1f} h",
                f"contained within {max_radius_km:.2f} km centroid radius",
            ]
            if len(pts) >= 5:
                criteria += 1
                rationale.append("high track sampling count (>=5)")
            if any(p.nav_status for p in pts):
                criteria += 1
                rationale.append("navigational status confirmed not moored/anchored")
            conf, conf_rationale = derive_confidence(criteria, 4, rationale)

            findings.append(
                DetectedAnomalyCandidate(
                    category=cat,
                    mmsi=mmsi,
                    secondary_mmsi=None,
                    vessel_name=pts[-1].vessel_name,
                    sar_job_id=None,
                    scene_id=None,
                    sar_detection_id=None,
                    correlation_id=None,
                    ais_batch_id=pts[-1].batch_id,
                    latitude=c_lat,
                    longitude=c_lon,
                    first_observed_at=pts[0].timestamp_iso,
                    last_observed_at=pts[-1].timestamp_iso,
                    severity=severity,
                    confidence_level=conf,
                    confidence_rationale=conf_rationale,
                    rule_name="Prolonged Confined-Area Loitering Detection",
                    threshold_used={
                        "loitering_max_radius_km": params.loitering_max_radius_km,
                        "loitering_min_hours": params.loitering_min_hours,
                    },
                    evidence={
                        "point_count": len(pts),
                        "duration_hours": round(duration_h, 2),
                        "max_radius_km": round(max_radius_km, 3),
                        "max_reported_sog_knots": max_sog,
                    },
                    data_source=", ".join(tracks.providers_used) or pts[-1].provider,
                    data_freshness=f"Track spanning {duration_h:.1f} h",
                    explanation=(
                        f"Vessel MMSI {mmsi} ({pts[-1].vessel_name or 'unnamed'}) remained within a {max_radius_km:.2f} km "
                        f"radius for {duration_h:.1f} hours across {len(pts)} AIS observations without a moored/anchored status. "
                        "This may reflect waiting for pilotage, fishing/survey operations, or offshore loitering."
                    ),
                )
            )

    if span_eligible == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason=f"Available multi-point tracks did not span the minimum {params.loitering_min_hours:.1f} h window.",
            data_requirement=req_desc,
        )
    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=span_eligible,
        reason=(
            f"Detected {len(findings)} loitering track(s) across {span_eligible} vessel(s)."
            if findings
            else f"Evaluated {span_eligible} extended track(s); none remained confined within {params.loitering_max_radius_km} km while underway."
        ),
        data_requirement=req_desc,
    )


def evaluate_unusual_stops(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "UNUSUAL_STOP"
    req_desc = "Sequential AIS track (>= 3 timestamps per vessel) showing prior transit speed transitioning to stationary."
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )
    eligible = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= 3}
    if not eligible:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="At least 3 sequential AIS timestamps per vessel are needed to distinguish an unexpected stop from normal movement.",
            data_requirement=req_desc,
        )

    findings: list[DetectedAnomalyCandidate] = []
    for mmsi, pts in eligible.items():
        # Must observe a prior moving phase (SOG >= 5.0 kn) before stopping (SOG <= 0.8 kn)
        saw_moving_idx: Optional[int] = None
        for idx, p in enumerate(pts):
            if p.speed_knots is not None and p.speed_knots >= 5.0:
                saw_moving_idx = idx
                break
        if saw_moving_idx is None or saw_moving_idx >= len(pts) - 2:
            continue

        stop_pts = [p for p in pts[saw_moving_idx + 1 :] if p.speed_knots is not None and p.speed_knots <= 0.8]
        if len(stop_pts) < 2:
            continue
        if any(_is_moored_or_anchored(p.nav_status) for p in stop_pts):
            continue
        stop_min = (stop_pts[-1].timestamp - stop_pts[0].timestamp).total_seconds() / 60.0
        drift_km = haversine_km(
            stop_pts[0].latitude, stop_pts[0].longitude, stop_pts[-1].latitude, stop_pts[-1].longitude
        )
        if stop_min >= params.unusual_stop_min_minutes and drift_km <= 0.5:
            severity: SeverityLevel = "MEDIUM" if stop_min >= params.unusual_stop_min_minutes * 2 else "LOW"
            criteria = 2
            rationale = [
                f"prior transit speed {pts[saw_moving_idx].speed_knots:.1f} kn followed by stationary window ({stop_min:.0f} min)",
                f"spatial drift {drift_km:.2f} km <= 0.5 km",
            ]
            if any(p.nav_status for p in stop_pts):
                criteria += 1
                rationale.append("nav status not reported as anchored/moored")
            conf, conf_rationale = derive_confidence(criteria, 3, rationale)

            findings.append(
                DetectedAnomalyCandidate(
                    category=cat,
                    mmsi=mmsi,
                    secondary_mmsi=None,
                    vessel_name=stop_pts[-1].vessel_name,
                    sar_job_id=None,
                    scene_id=None,
                    sar_detection_id=None,
                    correlation_id=None,
                    ais_batch_id=stop_pts[-1].batch_id,
                    latitude=stop_pts[0].latitude,
                    longitude=stop_pts[0].longitude,
                    first_observed_at=pts[saw_moving_idx].timestamp_iso,
                    last_observed_at=stop_pts[-1].timestamp_iso,
                    severity=severity,
                    confidence_level=conf,
                    confidence_rationale=conf_rationale,
                    rule_name="Transit-to-Stop Kinematic Transition Rule",
                    threshold_used={
                        "prior_min_sog_knots": 5.0,
                        "stop_max_sog_knots": 0.8,
                        "unusual_stop_min_minutes": params.unusual_stop_min_minutes,
                    },
                    evidence={
                        "prior_transit_sog_kn": pts[saw_moving_idx].speed_knots,
                        "stop_duration_minutes": round(stop_min, 1),
                        "drift_km": round(drift_km, 3),
                        "stop_points_count": len(stop_pts),
                    },
                    data_source=", ".join(tracks.providers_used) or stop_pts[-1].provider,
                    data_freshness=f"Observed across {len(pts)} timestamps",
                    explanation=(
                        f"Vessel MMSI {mmsi} ({stop_pts[-1].vessel_name or 'unnamed'}) slowed from "
                        f"{pts[saw_moving_idx].speed_knots:.1f} kn to stationary (<= 0.8 kn) for {stop_min:.0f} minutes "
                        "without reporting an anchored or moored status. Without berth/port context, this could indicate "
                        "machinery failure, drift waiting, or offshore stopover."
                    ),
                )
            )

    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=len(eligible),
        reason=(
            f"Detected {len(findings)} unexpected transit-to-stop event(s) across {len(eligible)} multi-point track(s)."
            if findings
            else f"Evaluated {len(eligible)} sequential track(s); no non-moored unexpected stops matched threshold."
        ),
        data_requirement=req_desc,
    )


def evaluate_route_deviation(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    expected_route_waypoints: list[list[float]],
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "ROUTE_DEVIATION"
    req_desc = (
        "Either explicit expected_route_waypoints ([lon, lat] >= 2 pts) OR >= 4 sequential AIS track observations "
        "per vessel establishing a baseline heading (>= 3 km prior transit). No synthetic baseline is invented."
    )
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )

    has_waypoints = len(expected_route_waypoints) >= 2
    eligible = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= (1 if has_waypoints else 4)}
    if not eligible:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason=(
                "No expected route waypoints were supplied and no vessel has >= 4 consecutive AIS track points "
                "to establish a historical course baseline."
            ),
            data_requirement=req_desc,
        )

    findings: list[DetectedAnomalyCandidate] = []
    evaluated_cnt = 0

    for mmsi, pts in eligible.items():
        if has_waypoints:
            evaluated_cnt += 1
            for p in pts:
                min_xtd = min(
                    _point_to_segment_km(
                        p.latitude,
                        p.longitude,
                        expected_route_waypoints[i][1],
                        expected_route_waypoints[i][0],
                        expected_route_waypoints[i + 1][1],
                        expected_route_waypoints[i + 1][0],
                    )
                    for i in range(len(expected_route_waypoints) - 1)
                )
                if min_xtd >= params.route_deviation_min_km:
                    conf, conf_rationale = derive_confidence(
                        3,
                        3,
                        [
                            "explicit reference route geometry provided",
                            f"cross-track offset {min_xtd:.2f} km",
                            "valid AIS coordinates",
                        ],
                    )
                    findings.append(
                        DetectedAnomalyCandidate(
                            category=cat,
                            mmsi=mmsi,
                            secondary_mmsi=None,
                            vessel_name=p.vessel_name,
                            sar_job_id=None,
                            scene_id=None,
                            sar_detection_id=None,
                            correlation_id=None,
                            ais_batch_id=p.batch_id,
                            latitude=p.latitude,
                            longitude=p.longitude,
                            first_observed_at=pts[0].timestamp_iso,
                            last_observed_at=p.timestamp_iso,
                            severity="HIGH" if min_xtd >= params.route_deviation_min_km * 3 else "MEDIUM",
                            confidence_level=conf,
                            confidence_rationale=conf_rationale,
                            rule_name="Expected Corridor Cross-Track Deviation Rule",
                            threshold_used={"route_deviation_min_km": params.route_deviation_min_km},
                            evidence={"cross_track_km": round(min_xtd, 2), "waypoints_count": len(expected_route_waypoints)},
                            data_source=", ".join(tracks.providers_used) or p.provider,
                            data_freshness=f"Evaluated against {len(expected_route_waypoints)} route waypoints",
                            explanation=(
                                f"Vessel MMSI {mmsi} deviated {min_xtd:.2f} km from the supplied reference route corridor. "
                                "Could reflect weather routing, traffic separation avoidance, or intentional diversion."
                            ),
                        )
                    )
                    break
        else:
            # Historical track baseline from first len-2 segments vs latest segment
            prior_dist = haversine_km(pts[0].latitude, pts[0].longitude, pts[-2].latitude, pts[-2].longitude)
            latest_dist = haversine_km(pts[-2].latitude, pts[-2].longitude, pts[-1].latitude, pts[-1].longitude)
            if prior_dist < 3.0 or latest_dist < params.route_deviation_min_km:
                continue
            evaluated_cnt += 1
            base_brg = _bearing_deg(pts[0].latitude, pts[0].longitude, pts[-2].latitude, pts[-2].longitude)
            new_brg = _bearing_deg(pts[-2].latitude, pts[-2].longitude, pts[-1].latitude, pts[-1].longitude)
            turn_deg = _angle_diff_deg(base_brg, new_brg)
            if turn_deg >= params.route_deviation_deg:
                conf, conf_rationale = derive_confidence(
                    3,
                    4,
                    [
                        f"{len(pts)-1} prior track segments established {base_brg:.0f} deg baseline over {prior_dist:.1f} km",
                        f"abrupt course shift to {new_brg:.0f} deg ({turn_deg:.0f} deg change)",
                        f"latest segment distance {latest_dist:.1f} km",
                    ],
                )
                findings.append(
                    DetectedAnomalyCandidate(
                        category=cat,
                        mmsi=mmsi,
                        secondary_mmsi=None,
                        vessel_name=pts[-1].vessel_name,
                        sar_job_id=None,
                        scene_id=None,
                        sar_detection_id=None,
                        correlation_id=None,
                        ais_batch_id=pts[-1].batch_id,
                        latitude=pts[-1].latitude,
                        longitude=pts[-1].longitude,
                        first_observed_at=pts[0].timestamp_iso,
                        last_observed_at=pts[-1].timestamp_iso,
                        severity="MEDIUM" if turn_deg >= params.route_deviation_deg else "LOW",
                        confidence_level=conf,
                        confidence_rationale=conf_rationale,
                        rule_name="Observed Track Baseline Course Deviation Rule",
                        threshold_used={
                            "route_deviation_deg": params.route_deviation_deg,
                            "route_deviation_min_km": params.route_deviation_min_km,
                        },
                        evidence={
                            "baseline_bearing_deg": round(base_brg, 1),
                            "latest_bearing_deg": round(new_brg, 1),
                            "course_change_deg": round(turn_deg, 1),
                            "latest_leg_km": round(latest_dist, 2),
                        },
                        data_source=", ".join(tracks.providers_used) or pts[-1].provider,
                        data_freshness=f"Computed across {len(pts)} historical AIS positions",
                        explanation=(
                            f"Vessel MMSI {mmsi} altered course by {turn_deg:.0f}° (from baseline {base_brg:.0f}° "
                            f"to {new_brg:.0f}°) over a {latest_dist:.1f} km leg. This deviation is computed relative to "
                            "its prior observed track rather than an assumed shipping lane."
                        ),
                    )
                )

    if evaluated_cnt == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="Available multi-point tracks did not cover enough transit distance (>= 3 km baseline + leg) to establish a reliable course baseline.",
            data_requirement=req_desc,
        )
    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=evaluated_cnt,
        reason=(
            f"Detected {len(findings)} route deviation event(s) across {evaluated_cnt} baseline track(s)."
            if findings
            else f"Evaluated {evaluated_cnt} baseline track(s); no abrupt course or corridor deviations exceeded thresholds."
        ),
        data_requirement=req_desc,
    )


def evaluate_possible_rendezvous(
    tracks: AssembledTracks,
    params: AnomalyDetectionParameters,
    coverage_mismatch: bool = False,
) -> tuple[list[DetectedAnomalyCandidate], CategoryEvaluationOutcome]:
    cat: AnomalyCategory = "POSSIBLE_RENDEZVOUS"
    req_desc = (
        "Concurrent multi-timestamp AIS tracks for >= 2 vessels remaining within rendezvous_max_distance_km "
        "across >= rendezvous_min_minutes. Never inferred from a single snapshot."
    )
    if coverage_mismatch:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="PROVIDER_COVERAGE_MISMATCH",
            reason="Selected AIS provider does not cover the target region.",
            data_requirement=req_desc,
        )
    multi = {m: pts for m, pts in tracks.tracks_by_mmsi.items() if len(pts) >= 2}
    if len(multi) < 2:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason=(
                "At least two vessels with multi-timestamp AIS tracks are required to evaluate sustained "
                "close-proximity rendezvous (single-snapshot proximity is never classified as rendezvous)."
            ),
            data_requirement=req_desc,
        )

    mmsis = sorted(multi.keys())
    findings: list[DetectedAnomalyCandidate] = []
    evaluated_pairs = 0

    for i in range(len(mmsis)):
        pts_a = multi[mmsis[i]]
        for j in range(i + 1, len(mmsis)):
            pts_b = multi[mmsis[j]]
            # Pair near-simultaneous observations (within 15 min)
            matched_times: list[tuple[TrackPoint, TrackPoint, float]] = []
            for pa in pts_a:
                best_pb: Optional[TrackPoint] = None
                best_dt = 900.0
                for pb in pts_b:
                    dt_s = abs((pa.timestamp - pb.timestamp).total_seconds())
                    if dt_s <= 900.0 and dt_s < best_dt:
                        best_dt = dt_s
                        best_pb = pb
                if best_pb is not None:
                    d_km = haversine_km(pa.latitude, pa.longitude, best_pb.latitude, best_pb.longitude)
                    matched_times.append((pa, best_pb, d_km))

            if len(matched_times) < 2:
                continue
            evaluated_pairs += 1
            close_obs = [m for m in matched_times if m[2] <= params.rendezvous_max_distance_km]
            if len(close_obs) < 2:
                continue
            duration_min = (close_obs[-1][0].timestamp - close_obs[0][0].timestamp).total_seconds() / 60.0
            max_gap_min = max(
                (close_obs[k + 1][0].timestamp - close_obs[k][0].timestamp).total_seconds() / 60.0
                for k in range(len(close_obs) - 1)
            )
            if duration_min < params.rendezvous_min_minutes or max_gap_min > 180.0:
                continue

            # Exclude moored vessels or completely stationary pier-side zero-knot pairs
            if any(_is_moored_or_anchored(m[0].nav_status) or _is_moored_or_anchored(m[1].nav_status) for m in close_obs):
                continue

            speeds = [
                s
                for m in close_obs
                for s in (m[0].speed_knots, m[1].speed_knots)
                if s is not None
            ]
            if speeds and (max(speeds) > params.rendezvous_max_speed_knots or max(speeds) <= 0.1):
                continue

            min_dist = min(m[2] for m in close_obs)
            severity: SeverityLevel = "HIGH" if duration_min >= params.rendezvous_min_minutes * 2 and min_dist <= 0.4 else "MEDIUM"
            criteria = 3
            rationale = [
                f"{len(close_obs)} synchronized AIS pairs within {params.rendezvous_max_distance_km} km",
                f"sustained over {duration_min:.0f} min",
                "both vessels below max rendezvous speed",
            ]
            conf, conf_rationale = derive_confidence(criteria, 3, rationale)
            first_pa, first_pb, _ = close_obs[0]
            last_pa, last_pb, _ = close_obs[-1]

            findings.append(
                DetectedAnomalyCandidate(
                    category=cat,
                    mmsi=first_pa.mmsi,
                    secondary_mmsi=first_pb.mmsi,
                    vessel_name=f"{first_pa.vessel_name or first_pa.mmsi} & {first_pb.vessel_name or first_pb.mmsi}",
                    sar_job_id=None,
                    scene_id=None,
                    sar_detection_id=None,
                    correlation_id=None,
                    ais_batch_id=last_pa.batch_id,
                    latitude=(last_pa.latitude + last_pb.latitude) / 2.0,
                    longitude=(last_pa.longitude + last_pb.longitude) / 2.0,
                    first_observed_at=first_pa.timestamp_iso,
                    last_observed_at=last_pa.timestamp_iso,
                    severity=severity,
                    confidence_level=conf,
                    confidence_rationale=conf_rationale,
                    rule_name="Sustained Multi-Timestamp Dual-Vessel Proximity Rule",
                    threshold_used={
                        "rendezvous_max_distance_km": params.rendezvous_max_distance_km,
                        "rendezvous_min_minutes": params.rendezvous_min_minutes,
                        "rendezvous_max_speed_knots": params.rendezvous_max_speed_knots,
                    },
                    evidence={
                        "primary_mmsi": first_pa.mmsi,
                        "secondary_mmsi": first_pb.mmsi,
                        "min_distance_km": round(min_dist, 3),
                        "sustained_minutes": round(duration_min, 1),
                        "synchronized_pair_count": len(close_obs),
                    },
                    data_source=", ".join(tracks.providers_used) or first_pa.provider,
                    data_freshness=f"Synchronized dual-vessel track across {duration_min:.0f} min",
                    explanation=(
                        f"Vessels MMSI {first_pa.mmsi} and {first_pb.mmsi} remained within {min_dist:.2f}–"
                        f"{params.rendezvous_max_distance_km:.2f} km of each other for {duration_min:.0f} minutes at slow speed. "
                        "While consistent with a possible at-sea transfer or tug/bunker operation, vessel roles and port context "
                        "should be verified before drawing conclusions."
                    ),
                )
            )

    if evaluated_pairs == 0:
        return [], CategoryEvaluationOutcome(
            category=cat,
            evaluation_status="INSUFFICIENT_DATA",
            reason="No vessel pairs shared concurrent multi-timestamp AIS tracks across the same interval.",
            data_requirement=req_desc,
        )
    return findings, CategoryEvaluationOutcome(
        category=cat,
        evaluation_status="ANOMALY_DETECTED" if findings else "NO_ANOMALY_DETECTED",
        anomalies_found=len(findings),
        evaluated_records=evaluated_pairs,
        reason=(
            f"Detected {len(findings)} sustained rendezvous pair(s) across {evaluated_pairs} concurrent vessel pair(s)."
            if findings
            else f"Evaluated {evaluated_pairs} concurrent multi-timestamp pair(s); none met sustained proximity threshold."
        ),
        data_requirement=req_desc,
    )
