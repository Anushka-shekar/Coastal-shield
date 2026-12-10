from datetime import datetime, timezone
import json
from typing import Optional
import uuid

from fastapi import HTTPException
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, init_db
from app.models.anomaly import AnomalyAnalysisRunModel, AnomalyRecordModel
from app.schemas.ais import AisFetchResponse, CorrelationResult
from app.schemas.anomaly import (
    AnomalyAnalysisRequest,
    AnomalyAnalysisResponse,
    AnomalyAnalysisRunSummary,
    AnomalyCategory,
    AnomalyDetectionParameters,
    AnomalyListResponse,
    AnomalyRecord,
    AnomalySummaryStats,
    CategoryCountItem,
    CategoryEvaluationOutcome,
    EvaluationStatus,
    SeverityLevel,
)
from app.services.ais_provider_service import bboxes_intersect
from app.services.ais_storage import list_ais_batches, list_correlations, load_ais_batch, load_correlation
from app.services.anomaly_rules import (
    ANOMALY_RULE_VERSION,
    DetectedAnomalyCandidate,
    assemble_ais_tracks,
    evaluate_ais_gaps,
    evaluate_dark_vessels,
    evaluate_loitering,
    evaluate_possible_rendezvous,
    evaluate_route_deviation,
    evaluate_sar_ais_inconsistency,
    evaluate_speed_anomalies,
    evaluate_unusual_stops,
    make_dedup_key,
)
from app.services.sar_storage import load_job

ALL_ANOMALY_CATEGORIES: tuple[AnomalyCategory, ...] = (
    "AIS_GAP",
    "DARK_VESSEL_CANDIDATE",
    "ROUTE_DEVIATION",
    "SPEED_ANOMALY",
    "LOITERING",
    "UNUSUAL_STOP",
    "SAR_AIS_INCONSISTENCY",
    "POSSIBLE_RENDEZVOUS",
)


def _get_session() -> Session:
    init_db()
    if SessionLocal is None:
        raise RuntimeError("Database session factory is unavailable.")
    return SessionLocal()


def _row_to_record(row: AnomalyRecordModel) -> AnomalyRecord:
    return AnomalyRecord(
        anomaly_id=row.anomaly_id,
        dedup_key=row.dedup_key,
        category=row.category,  # type: ignore[arg-type]
        mmsi=row.mmsi,
        secondary_mmsi=row.secondary_mmsi,
        vessel_name=row.vessel_name,
        sar_job_id=row.sar_job_id,
        scene_id=row.scene_id,
        sar_detection_id=row.sar_detection_id,
        correlation_id=row.correlation_id,
        ais_batch_id=row.ais_batch_id,
        latitude=row.latitude,
        longitude=row.longitude,
        first_observed_at=row.first_observed_at,
        last_observed_at=row.last_observed_at,
        detected_at=row.detected_at,
        last_analyzed_at=row.last_analyzed_at,
        analysis_count=row.analysis_count,
        severity=row.severity,  # type: ignore[arg-type]
        confidence_level=row.confidence_level,  # type: ignore[arg-type]
        confidence_rationale=row.confidence_rationale,
        evaluation_status=row.evaluation_status,  # type: ignore[arg-type]
        rule_name=row.rule_name,
        rule_version=row.rule_version,
        threshold_used=json.loads(row.threshold_used_json),
        evidence=json.loads(row.evidence_json),
        data_source=row.data_source,
        data_freshness=row.data_freshness,
        explanation=row.explanation,
        run_id=row.run_id,
        is_test_data=row.is_test_data,
    )


def _row_to_run_summary(row: AnomalyAnalysisRunModel) -> AnomalyAnalysisRunSummary:
    outcomes_raw = json.loads(row.category_outcomes_json)
    return AnomalyAnalysisRunSummary(
        run_id=row.run_id,
        created_at=row.created_at,
        rule_version=row.rule_version,
        sar_job_id=row.sar_job_id,
        scene_id=row.scene_id,
        correlation_id=row.correlation_id,
        ais_batch_ids=json.loads(row.ais_batch_ids_json),
        provider=row.provider,
        evaluation_status=row.evaluation_status,  # type: ignore[arg-type]
        total_anomalies_detected=row.total_anomalies_detected,
        new_anomalies_stored=row.new_anomalies_stored,
        duplicate_anomalies_skipped=row.duplicate_anomalies_skipped,
        summary_text=row.summary_text,
        category_outcomes=[CategoryEvaluationOutcome.model_validate(o) for o in outcomes_raw],
        parameters=AnomalyDetectionParameters.model_validate_json(row.parameters_json),
        is_test_data=row.is_test_data,
    )


def _resolve_analysis_inputs(
    request: AnomalyAnalysisRequest,
) -> tuple[
    Optional[str],
    Optional[str],
    Optional[CorrelationResult],
    list[AisFetchResponse],
    Optional[list[float]],
]:
    sar_job_id = request.sar_job_id
    scene_id: Optional[str] = None
    target_bbox: Optional[list[float]] = None

    if sar_job_id:
        job = load_job(sar_job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"SAR job '{sar_job_id}' not found.")
        scene_id = job.scene_id
        if job.raster_metadata and len(job.raster_metadata.bounds_wgs84) == 4:
            target_bbox = list(job.raster_metadata.bounds_wgs84)

    correlation: Optional[CorrelationResult] = None
    if request.correlation_id:
        correlation = load_correlation(request.correlation_id)
        if correlation is None:
            raise HTTPException(
                status_code=404,
                detail=f"Correlation result '{request.correlation_id}' not found.",
            )
        if not sar_job_id:
            sar_job_id = correlation.sar_job_id
            scene_id = correlation.scene_id
        if target_bbox is None and len(correlation.scene_bbox) == 4:
            target_bbox = list(correlation.scene_bbox)
    elif sar_job_id:
        for c in list_correlations():
            if c.sar_job_id == sar_job_id:
                correlation = c
                if target_bbox is None and len(c.scene_bbox) == 4:
                    target_bbox = list(c.scene_bbox)
                break

    batches_by_id: dict[str, AisFetchResponse] = {}
    for bid in request.ais_batch_ids:
        b = load_ais_batch(bid)
        if b is None:
            raise HTTPException(status_code=404, detail=f"AIS batch '{bid}' not found.")
        batches_by_id[b.batch_id] = b
        if target_bbox is None and len(b.bbox) == 4:
            target_bbox = list(b.bbox)

    if correlation and correlation.ais_batch_id and correlation.ais_batch_id not in batches_by_id:
        linked_b = load_ais_batch(correlation.ais_batch_id)
        if linked_b is not None:
            batches_by_id[linked_b.batch_id] = linked_b

    if request.include_stored_ais_history:
        for b in list_ais_batches():
            if b.batch_id in batches_by_id:
                continue
            if b.status not in ("ok", "stale_data"):
                continue
            if target_bbox and len(b.bbox) == 4 and not bboxes_intersect(target_bbox, b.bbox):
                continue
            if not target_bbox and len(batches_by_id) >= 5:
                continue
            batches_by_id[b.batch_id] = b

    batches = sorted(batches_by_id.values(), key=lambda x: x.retrieved_at)
    return sar_job_id, scene_id, correlation, batches, target_bbox


def execute_anomaly_pipeline(
    *,
    sar_job_id: Optional[str],
    scene_id: Optional[str],
    correlation: Optional[CorrelationResult],
    batches: list[AisFetchResponse],
    expected_route_waypoints: list[list[float]],
    params: AnomalyDetectionParameters,
    is_test_data: bool = False,
) -> AnomalyAnalysisResponse:
    """
    Core deterministic execution & SQLAlchemy persistence helper.
    Separated cleanly so automated test fixtures can run against synthetic inputs
    with `is_test_data=True` without polluting production records.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    run_id = f"RUN-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"

    coverage_mismatch = bool(
        correlation
        and (
            not correlation.coverage_compatible
            or correlation.evaluation_outcome == "PROVIDER_COVERAGE_MISMATCH"
        )
    )

    tracks = assemble_ais_tracks(
        batches=batches,
        max_ais_age_minutes=params.max_ais_age_minutes,
        reference_time=None,
    )

    c1, o1 = evaluate_dark_vessels(correlation, params)
    c2, o2 = evaluate_sar_ais_inconsistency(correlation, params)
    c3, o3 = evaluate_ais_gaps(tracks, params, coverage_mismatch=coverage_mismatch)
    c4, o4 = evaluate_speed_anomalies(tracks, params, coverage_mismatch=coverage_mismatch)
    c5, o5 = evaluate_loitering(tracks, params, coverage_mismatch=coverage_mismatch)
    c6, o6 = evaluate_unusual_stops(tracks, params, coverage_mismatch=coverage_mismatch)
    c7, o7 = evaluate_route_deviation(
        tracks,
        params,
        expected_route_waypoints=expected_route_waypoints,
        coverage_mismatch=coverage_mismatch,
    )
    c8, o8 = evaluate_possible_rendezvous(tracks, params, coverage_mismatch=coverage_mismatch)

    all_candidates: list[DetectedAnomalyCandidate] = [*c1, *c2, *c3, *c4, *c5, *c6, *c7, *c8]
    outcomes = [o1, o2, o3, o4, o5, o6, o7, o8]

    # Attach SAR/correlation context uniformly when an anomaly came from AIS track rules run alongside a job
    for cand in all_candidates:
        if cand.sar_job_id is None and sar_job_id is not None:
            cand.sar_job_id = sar_job_id
        if cand.scene_id is None and scene_id is not None:
            cand.scene_id = scene_id
        if cand.correlation_id is None and correlation is not None:
            cand.correlation_id = correlation.correlation_id

    statuses = {o.evaluation_status for o in outcomes}
    if all_candidates:
        overall_status: EvaluationStatus = "ANOMALY_DETECTED"
    elif "PROVIDER_COVERAGE_MISMATCH" in statuses:
        overall_status = "PROVIDER_COVERAGE_MISMATCH"
    elif "STALE_DATA" in statuses and "NO_ANOMALY_DETECTED" not in statuses:
        overall_status = "STALE_DATA"
    elif "NO_ANOMALY_DETECTED" in statuses:
        overall_status = "NO_ANOMALY_DETECTED"
    else:
        overall_status = "INSUFFICIENT_DATA"

    summary_text = (
        f"Evaluated 8 anomaly categories ({ANOMALY_RULE_VERSION}): "
        f"{len(all_candidates)} anomaly record(s) triggered; overall status={overall_status}."
    )

    provider_name: Optional[str] = correlation.ais_provider if correlation else (
        batches[0].provider if batches else None
    )

    new_count = 0
    dup_count = 0
    persisted_records: list[AnomalyRecord] = []

    db = _get_session()
    try:
        run_row = AnomalyAnalysisRunModel(
            run_id=run_id,
            created_at=now_iso,
            rule_version=ANOMALY_RULE_VERSION,
            sar_job_id=sar_job_id,
            scene_id=scene_id,
            correlation_id=correlation.correlation_id if correlation else None,
            ais_batch_ids_json=json.dumps([b.batch_id for b in batches]),
            provider=provider_name,
            evaluation_status=overall_status,
            parameters_json=params.model_dump_json(),
            category_outcomes_json=json.dumps([o.model_dump() for o in outcomes]),
            total_anomalies_detected=len(all_candidates),
            new_anomalies_stored=0,
            duplicate_anomalies_skipped=0,
            summary_text=summary_text,
            is_test_data=is_test_data,
        )
        db.add(run_row)
        db.flush()

        for cand in all_candidates:
            dkey = make_dedup_key(
                category=cand.category,
                sar_job_id=cand.sar_job_id,
                sar_detection_id=cand.sar_detection_id,
                mmsi=cand.mmsi,
                secondary_mmsi=cand.secondary_mmsi,
                first_observed_at=cand.first_observed_at,
                last_observed_at=cand.last_observed_at,
                is_test_data=is_test_data,
            )
            existing = (
                db.query(AnomalyRecordModel)
                .filter(AnomalyRecordModel.dedup_key == dkey)
                .first()
            )
            if existing is not None:
                existing.last_analyzed_at = now_iso
                existing.analysis_count = int(existing.analysis_count) + 1
                existing.last_run_id = run_id
                dup_count += 1
                persisted_records.append(_row_to_record(existing))
                continue

            anom_id = f"ANOM-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
            row = AnomalyRecordModel(
                anomaly_id=anom_id,
                dedup_key=dkey,
                category=cand.category,
                mmsi=cand.mmsi,
                secondary_mmsi=cand.secondary_mmsi,
                vessel_name=cand.vessel_name,
                sar_job_id=cand.sar_job_id,
                scene_id=cand.scene_id,
                sar_detection_id=cand.sar_detection_id,
                correlation_id=cand.correlation_id,
                ais_batch_id=cand.ais_batch_id,
                latitude=cand.latitude,
                longitude=cand.longitude,
                first_observed_at=cand.first_observed_at,
                last_observed_at=cand.last_observed_at,
                detected_at=now_iso,
                last_analyzed_at=now_iso,
                analysis_count=1,
                severity=cand.severity,
                confidence_level=cand.confidence_level,
                confidence_rationale=cand.confidence_rationale,
                evaluation_status="ANOMALY_DETECTED",
                rule_name=cand.rule_name,
                rule_version=ANOMALY_RULE_VERSION,
                threshold_used_json=json.dumps(cand.threshold_used),
                evidence_json=json.dumps(cand.evidence),
                data_source=cand.data_source,
                data_freshness=cand.data_freshness,
                explanation=cand.explanation,
                run_id=run_id,
                last_run_id=run_id,
                is_test_data=is_test_data,
            )
            db.add(row)
            db.flush()
            new_count += 1
            persisted_records.append(_row_to_record(row))

        run_row.new_anomalies_stored = new_count
        run_row.duplicate_anomalies_skipped = dup_count
        db.commit()
        db.refresh(run_row)
        run_summary = _row_to_run_summary(run_row)
        return AnomalyAnalysisResponse(run=run_summary, anomalies=persisted_records)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def run_anomaly_analysis(request: AnomalyAnalysisRequest) -> AnomalyAnalysisResponse:
    """Run deterministic Phase 6 anomaly detection on persisted SAR, AIS, and Correlation records."""
    sar_job_id, scene_id, correlation, batches, _ = _resolve_analysis_inputs(request)
    if not sar_job_id and not correlation and not batches:
        raise HTTPException(
            status_code=400,
            detail="Provide at least a sar_job_id, correlation_id, or ais_batch_ids to analyze.",
        )
    return execute_anomaly_pipeline(
        sar_job_id=sar_job_id,
        scene_id=scene_id,
        correlation=correlation,
        batches=batches,
        expected_route_waypoints=request.expected_route_waypoints,
        params=request.parameters,
        is_test_data=False,
    )


def list_anomalies(
    *,
    category: Optional[AnomalyCategory] = None,
    severity: Optional[SeverityLevel] = None,
    evaluation_status: Optional[EvaluationStatus] = None,
    sar_job_id: Optional[str] = None,
    mmsi: Optional[str] = None,
    search: Optional[str] = None,
    include_test_data: bool = False,
    limit: int = 250,
) -> AnomalyListResponse:
    db = _get_session()
    try:
        q = db.query(AnomalyRecordModel)
        if not include_test_data:
            q = q.filter(AnomalyRecordModel.is_test_data.is_(False))
        if category:
            q = q.filter(AnomalyRecordModel.category == category)
        if severity:
            q = q.filter(AnomalyRecordModel.severity == severity)
        if evaluation_status:
            q = q.filter(AnomalyRecordModel.evaluation_status == evaluation_status)
        if sar_job_id:
            q = q.filter(AnomalyRecordModel.sar_job_id == sar_job_id)
        if mmsi:
            q = q.filter(
                or_(
                    AnomalyRecordModel.mmsi == mmsi,
                    AnomalyRecordModel.secondary_mmsi == mmsi,
                )
            )
        if search and search.strip():
            term = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    AnomalyRecordModel.anomaly_id.ilike(term),
                    AnomalyRecordModel.mmsi.ilike(term),
                    AnomalyRecordModel.secondary_mmsi.ilike(term),
                    AnomalyRecordModel.vessel_name.ilike(term),
                    AnomalyRecordModel.sar_detection_id.ilike(term),
                    AnomalyRecordModel.sar_job_id.ilike(term),
                )
            )
        rows = (
            q.order_by(desc(AnomalyRecordModel.detected_at))
            .limit(max(1, min(limit, 1000)))
            .all()
        )
        items = [_row_to_record(r) for r in rows]
        return AnomalyListResponse(
            anomalies=items,
            total=len(items),
            filtered_by={
                "category": category,
                "severity": severity,
                "evaluation_status": evaluation_status,
                "sar_job_id": sar_job_id,
                "mmsi": mmsi,
                "search": search,
            },
        )
    finally:
        db.close()


def get_anomaly_detail(anomaly_id: str) -> AnomalyRecord:
    db = _get_session()
    try:
        row = (
            db.query(AnomalyRecordModel)
            .filter(AnomalyRecordModel.anomaly_id == anomaly_id)
            .first()
        )
        if row is None:
            raise HTTPException(status_code=404, detail=f"Anomaly '{anomaly_id}' not found.")
        return _row_to_record(row)
    finally:
        db.close()


def list_anomaly_runs(
    *,
    sar_job_id: Optional[str] = None,
    include_test_data: bool = False,
    limit: int = 50,
) -> list[AnomalyAnalysisRunSummary]:
    db = _get_session()
    try:
        q = db.query(AnomalyAnalysisRunModel)
        if not include_test_data:
            q = q.filter(AnomalyAnalysisRunModel.is_test_data.is_(False))
        if sar_job_id:
            q = q.filter(AnomalyAnalysisRunModel.sar_job_id == sar_job_id)
        rows = (
            q.order_by(desc(AnomalyAnalysisRunModel.created_at))
            .limit(max(1, min(limit, 200)))
            .all()
        )
        return [_row_to_run_summary(r) for r in rows]
    finally:
        db.close()


def get_anomaly_summary(include_test_data: bool = False) -> AnomalySummaryStats:
    db = _get_session()
    try:
        aq = db.query(AnomalyRecordModel)
        rq = db.query(AnomalyAnalysisRunModel)
        if not include_test_data:
            aq = aq.filter(AnomalyRecordModel.is_test_data.is_(False))
            rq = rq.filter(AnomalyAnalysisRunModel.is_test_data.is_(False))

        all_rows = aq.order_by(desc(AnomalyRecordModel.detected_at)).all()
        runs = rq.order_by(desc(AnomalyAnalysisRunModel.created_at)).all()

        cat_counts: dict[AnomalyCategory, int] = {c: 0 for c in ALL_ANOMALY_CATEGORIES}
        status_counts: dict[str, int] = {}
        high_c = med_c = low_c = 0
        for r in all_rows:
            if r.category in cat_counts:
                cat_counts[r.category] += 1  # type: ignore[index]
            status_counts[r.evaluation_status] = status_counts.get(r.evaluation_status, 0) + 1
            if r.severity == "HIGH":
                high_c += 1
            elif r.severity == "MEDIUM":
                med_c += 1
            else:
                low_c += 1

        return AnomalySummaryStats(
            total_anomalies=len(all_rows),
            high_severity_count=high_c,
            medium_severity_count=med_c,
            low_severity_count=low_c,
            total_analysis_runs=len(runs),
            latest_run_at=runs[0].created_at if runs else None,
            by_category=[CategoryCountItem(category=c, count=cat_counts[c]) for c in ALL_ANOMALY_CATEGORIES],
            by_evaluation_status=status_counts,
            recent_anomalies=[_row_to_record(r) for r in all_rows[:12]],
        )
    finally:
        db.close()
