from datetime import datetime, timezone
import hashlib
import json
from typing import Any, Literal, Optional
import uuid

from fastapi import HTTPException
from langgraph.graph import END, START, StateGraph
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, init_db
from app.models.ai_investigation import AiInvestigationModel
from app.schemas.ais import AisFetchResponse, CorrelationResult
from app.schemas.ai_investigation import (
    AgentFinding,
    AgentTimelineStep,
    AiInvestigationListResponse,
    AiInvestigationRequest,
    AiInvestigationResult,
    AiInvestigationSummaryResponse,
)
from app.schemas.anomaly import AnomalyRecord
from app.schemas.sar_processing import RadarTargetCandidate, SarProcessingJob
from app.schemas.satellite import SatelliteObservation
from app.services.ais_storage import list_ais_batches, list_correlations, load_ais_batch, load_correlation
from app.services.anomaly_service import get_anomaly_detail, list_anomalies
from app.services.investigation_agents import (
    InvestigationGraphState,
    ais_investigation_agent,
    behaviour_analysis_agent,
    evidence_verification_agent,
    geospatial_analysis_agent,
    investigation_report_agent,
    sar_analysis_agent,
)
from app.services.llm_provider_service import resolve_llm_provider_status
from app.services.sar_storage import load_detections, load_job


def _build_investigation_graph():
    """Compile the Phase 7 LangGraph multi-agent state workflow."""
    graph = StateGraph(InvestigationGraphState)
    graph.add_node("sar_analysis", sar_analysis_agent)
    graph.add_node("ais_investigation", ais_investigation_agent)
    graph.add_node("behaviour_analysis", behaviour_analysis_agent)
    graph.add_node("geospatial_analysis", geospatial_analysis_agent)
    graph.add_node("evidence_verification", evidence_verification_agent)
    graph.add_node("investigation_report", investigation_report_agent)

    graph.add_edge(START, "sar_analysis")
    graph.add_edge("sar_analysis", "ais_investigation")
    graph.add_edge("ais_investigation", "behaviour_analysis")
    graph.add_edge("behaviour_analysis", "geospatial_analysis")
    graph.add_edge("geospatial_analysis", "evidence_verification")
    graph.add_edge("evidence_verification", "investigation_report")
    graph.add_edge("investigation_report", END)
    return graph.compile()


_INVESTIGATION_GRAPH = _build_investigation_graph()


def _get_session() -> Session:
    init_db()
    if SessionLocal is None:
        raise RuntimeError("Database session factory is unavailable.")
    return SessionLocal()


def _make_dedup_key(
    *,
    trigger_type: str,
    anomaly_id: Optional[str],
    correlation_id: Optional[str],
    mmsi: Optional[str],
    sar_job_id: Optional[str],
    sar_detection_id: Optional[str],
    is_test_data: bool,
) -> str:
    raw = "|".join(
        [
            trigger_type,
            anomaly_id or "",
            correlation_id or "",
            mmsi or "",
            sar_job_id or "",
            sar_detection_id or "",
            "TEST" if is_test_data else "PROD",
        ]
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def _row_to_result(row: AiInvestigationModel) -> AiInvestigationResult:
    return AiInvestigationResult(
        investigation_id=row.investigation_id,
        dedup_key=row.dedup_key,
        trigger_type=row.trigger_type,  # type: ignore[arg-type]
        related_anomaly_id=row.related_anomaly_id,
        related_sar_job_id=row.related_sar_job_id,
        related_scene_id=row.related_scene_id,
        related_correlation_id=row.related_correlation_id,
        related_sar_detection_ids=json.loads(row.related_sar_detection_ids_json),
        mmsi=row.mmsi,
        vessel_name=row.vessel_name,
        latitude=row.latitude,
        longitude=row.longitude,
        created_at=row.created_at,
        updated_at=row.updated_at,
        investigation_count=row.investigation_count,
        status=row.status,  # type: ignore[arg-type]
        requires_review=row.requires_review,
        overall_confidence=row.overall_confidence,  # type: ignore[arg-type]
        confidence_rationale=row.confidence_rationale,
        llm_provider_used=row.llm_provider_used,
        llm_status=row.llm_status,  # type: ignore[arg-type]
        llm_note=row.llm_note,
        agent_timeline=[
            AgentTimelineStep.model_validate(s) for s in json.loads(row.agent_timeline_json)
        ],
        agent_findings=[
            AgentFinding.model_validate(f) for f in json.loads(row.agent_findings_json)
        ],
        verified_observations=json.loads(row.verified_observations_json),
        unverified_claims=json.loads(row.unverified_claims_json),
        missing_evidence=json.loads(row.missing_evidence_json),
        contradictory_evidence=json.loads(row.contradictory_evidence_json),
        final_explanation=row.final_explanation,
        recommended_next_steps=json.loads(row.recommended_next_steps_json),
        satellite_references=json.loads(row.satellite_references_json),
        ais_references=json.loads(row.ais_references_json),
        is_test_data=row.is_test_data,
    )


def _resolve_inputs(request: AiInvestigationRequest) -> dict[str, Any]:
    primary_anomaly: Optional[AnomalyRecord] = None
    related_anomalies: list[AnomalyRecord] = []
    sar_job: Optional[SarProcessingJob] = None
    sar_detections: list[RadarTargetCandidate] = []
    target_detection_ids: list[str] = []
    correlation: Optional[CorrelationResult] = None
    ais_batches_map: dict[str, AisFetchResponse] = {}
    mmsi = request.mmsi.strip() if request.mmsi and request.mmsi.strip() else None
    sar_job_id = request.sar_job_id.strip() if request.sar_job_id and request.sar_job_id.strip() else None
    sar_det_id = (
        request.sar_detection_id.strip()
        if request.sar_detection_id and request.sar_detection_id.strip()
        else None
    )
    coords: Optional[tuple[float, float]] = None

    if request.anomaly_id and request.anomaly_id.strip():
        trigger_type: Literal["ANOMALY", "VESSEL_MMSI", "SAR_DETECTION", "SAR_AIS_CASE"] = "ANOMALY"
        primary_anomaly = get_anomaly_detail(request.anomaly_id.strip())
        coords = (primary_anomaly.latitude, primary_anomaly.longitude)
        if primary_anomaly.mmsi and not mmsi:
            mmsi = primary_anomaly.mmsi
        if primary_anomaly.sar_job_id and not sar_job_id:
            sar_job_id = primary_anomaly.sar_job_id
        if primary_anomaly.sar_detection_id:
            sar_det_id = primary_anomaly.sar_detection_id
            target_detection_ids.append(primary_anomaly.sar_detection_id)
        if primary_anomaly.correlation_id:
            correlation = load_correlation(primary_anomaly.correlation_id)
        if primary_anomaly.ais_batch_id:
            b = load_ais_batch(primary_anomaly.ais_batch_id)
            if b is not None:
                ais_batches_map[b.batch_id] = b
    elif request.correlation_id and request.correlation_id.strip():
        trigger_type = "SAR_AIS_CASE"
        correlation = load_correlation(request.correlation_id.strip())
        if correlation is None:
            raise HTTPException(
                status_code=404,
                detail=f"Correlation case '{request.correlation_id.strip()}' not found.",
            )
        if not sar_job_id:
            sar_job_id = correlation.sar_job_id
        if correlation.ais_batch_id:
            b = load_ais_batch(correlation.ais_batch_id)
            if b is not None:
                ais_batches_map[b.batch_id] = b
        priority_targets = [
            t
            for t in correlation.targets
            if t.status in ("UNMATCHED_WITH_AIS_COVERAGE", "AMBIGUOUS", "MATCHED")
        ]
        if priority_targets:
            target_detection_ids.extend([t.detection_id for t in priority_targets[:5]])
            coords = (priority_targets[0].sar_latitude, priority_targets[0].sar_longitude)
            if not mmsi and priority_targets[0].matched_mmsi:
                mmsi = priority_targets[0].matched_mmsi
        elif len(correlation.scene_bbox) == 4:
            coords = (
                (correlation.scene_bbox[1] + correlation.scene_bbox[3]) / 2.0,
                (correlation.scene_bbox[0] + correlation.scene_bbox[2]) / 2.0,
            )
    elif sar_det_id:
        trigger_type = "SAR_DETECTION"
        target_detection_ids.append(sar_det_id)
    elif mmsi:
        trigger_type = "VESSEL_MMSI"
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide anomaly_id, correlation_id, mmsi, or sar_detection_id (with sar_job_id) to start an investigation.",
        )

    if sar_job_id:
        sar_job = load_job(sar_job_id)
        if sar_job is not None:
            sar_detections = load_detections(sar_job_id)
            if coords is None and sar_det_id:
                hit = next((d for d in sar_detections if d.detection_id == sar_det_id), None)
                if hit:
                    coords = (hit.latitude, hit.longitude)
            if correlation is None:
                for c in list_correlations():
                    if c.sar_job_id == sar_job_id:
                        correlation = c
                        break

    if mmsi:
        related_anomalies = list_anomalies(mmsi=mmsi, include_test_data=False, limit=25).anomalies
        for b in list_ais_batches():
            if b.status not in ("ok", "stale_data"):
                continue
            if any(str(v.mmsi) == mmsi for v in b.vessels):
                ais_batches_map[b.batch_id] = b
                if coords is None:
                    v = next(v for v in b.vessels if str(v.mmsi) == mmsi)
                    coords = (v.latitude, v.longitude)
    elif sar_job_id:
        related_anomalies = list_anomalies(sar_job_id=sar_job_id, include_test_data=False, limit=25).anomalies

    if correlation and correlation.ais_batch_id and correlation.ais_batch_id not in ais_batches_map:
        b = load_ais_batch(correlation.ais_batch_id)
        if b is not None:
            ais_batches_map[b.batch_id] = b

    if sar_job and not ais_batches_map:
        # Link matching regional AIS batches if available for geospatial traffic context
        for b in list_ais_batches()[:5]:
            if b.status == "ok":
                ais_batches_map[b.batch_id] = b

    batches = sorted(ais_batches_map.values(), key=lambda b: b.retrieved_at)
    return {
        "trigger_type": trigger_type,
        "primary_anomaly": primary_anomaly,
        "related_anomalies": related_anomalies,
        "sar_job": sar_job,
        "sar_detections": sar_detections,
        "target_detection_ids": target_detection_ids,
        "correlation": correlation,
        "ais_batches": batches,
        "target_mmsi": mmsi,
        "target_coords": coords,
        "sar_job_id": sar_job_id,
        "sar_det_id": sar_det_id,
    }


def execute_investigation_pipeline(
    *,
    trigger_type: Literal["ANOMALY", "VESSEL_MMSI", "SAR_DETECTION", "SAR_AIS_CASE"],
    primary_anomaly: Optional[AnomalyRecord] = None,
    related_anomalies: Optional[list[AnomalyRecord]] = None,
    sar_job: Optional[SarProcessingJob] = None,
    sar_detections: Optional[list[RadarTargetCandidate]] = None,
    target_detection_ids: Optional[list[str]] = None,
    satellite_observation: Optional[SatelliteObservation] = None,
    correlation: Optional[CorrelationResult] = None,
    ais_batches: Optional[list[AisFetchResponse]] = None,
    target_mmsi: Optional[str] = None,
    target_coords: Optional[tuple[float, float]] = None,
    simulated_conflicts: Optional[list[str]] = None,
    force_reinvestigate: bool = False,
    is_test_data: bool = False,
) -> AiInvestigationResult:
    """
    Execute the compiled LangGraph 6-agent pipeline and persist/deduplicate the investigation result.
    Supports `is_test_data=True` so clearly labelled test fixtures never mix with operational records.
    """
    sar_job_id = sar_job.job_id if sar_job else (primary_anomaly.sar_job_id if primary_anomaly else None)
    corr_id = correlation.correlation_id if correlation else (primary_anomaly.correlation_id if primary_anomaly else None)
    det_id = (target_detection_ids[0] if target_detection_ids else None) or (
        primary_anomaly.sar_detection_id if primary_anomaly else None
    )
    anom_id = primary_anomaly.anomaly_id if primary_anomaly else None
    dedup_key = _make_dedup_key(
        trigger_type=trigger_type,
        anomaly_id=anom_id,
        correlation_id=corr_id if trigger_type == "SAR_AIS_CASE" else None,
        mmsi=target_mmsi,
        sar_job_id=sar_job_id,
        sar_detection_id=det_id,
        is_test_data=is_test_data,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    db = _get_session()
    try:
        if not force_reinvestigate:
            existing = (
                db.query(AiInvestigationModel)
                .filter(AiInvestigationModel.dedup_key == dedup_key)
                .first()
            )
            if existing is not None:
                existing.updated_at = now_iso
                existing.investigation_count = int(existing.investigation_count) + 1
                db.commit()
                db.refresh(existing)
                return _row_to_result(existing)

        initial_state: InvestigationGraphState = {
            "trigger_type": trigger_type,
            "primary_anomaly": primary_anomaly,
            "related_anomalies": related_anomalies or [],
            "sar_job": sar_job,
            "sar_detections": sar_detections or [],
            "target_detection_ids": target_detection_ids or [],
            "satellite_observation": satellite_observation,
            "correlation": correlation,
            "ais_batches": ais_batches or [],
            "target_mmsi": target_mmsi,
            "target_coords": target_coords,
            "simulated_conflicts": simulated_conflicts or [],
            "workflow_status": "CREATED",
            "agent_timeline": [],
            "agent_findings": [],
            "satellite_references": [],
            "ais_references": [],
        }

        final_state = _INVESTIGATION_GRAPH.invoke(initial_state)

        vessel_name: Optional[str] = primary_anomaly.vessel_name if primary_anomaly else None
        if not vessel_name and final_state.get("ais_references"):
            vessel_name = final_state["ais_references"][-1].get("vessel_name")

        lat_val = target_coords[0] if target_coords else None
        lon_val = target_coords[1] if target_coords else None

        inv_id = f"INV-AI-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        row = AiInvestigationModel(
            investigation_id=inv_id,
            dedup_key=dedup_key if not force_reinvestigate else f"{dedup_key}-{uuid.uuid4().hex[:6]}",
            trigger_type=trigger_type,
            related_anomaly_id=anom_id,
            related_sar_job_id=sar_job_id,
            related_scene_id=(sar_job.scene_id if sar_job else (primary_anomaly.scene_id if primary_anomaly else None)),
            related_correlation_id=(correlation.correlation_id if correlation else (primary_anomaly.correlation_id if primary_anomaly else None)),
            related_sar_detection_ids_json=json.dumps(target_detection_ids or ([det_id] if det_id else [])),
            mmsi=target_mmsi,
            vessel_name=vessel_name,
            latitude=lat_val,
            longitude=lon_val,
            created_at=now_iso,
            updated_at=now_iso,
            investigation_count=1,
            status=final_state.get("final_status", "COMPLETED"),
            requires_review=bool(final_state.get("requires_review", True)),
            overall_confidence=final_state.get("overall_confidence", "LOW"),
            confidence_rationale=final_state.get("confidence_rationale", ""),
            llm_provider_used=final_state.get("llm_provider_used", "deterministic-fallback"),
            llm_status=final_state.get("llm_status", "unavailable_fallback"),
            llm_note=final_state.get("llm_note", ""),
            agent_timeline_json=json.dumps([s.model_dump() for s in final_state.get("agent_timeline", [])]),
            agent_findings_json=json.dumps([f.model_dump() for f in final_state.get("agent_findings", [])]),
            verified_observations_json=json.dumps(final_state.get("verified_observations", [])),
            unverified_claims_json=json.dumps(final_state.get("unverified_claims", [])),
            missing_evidence_json=json.dumps(final_state.get("missing_evidence", [])),
            contradictory_evidence_json=json.dumps(final_state.get("contradictory_evidence", [])),
            final_explanation=final_state.get("final_explanation", ""),
            recommended_next_steps_json=json.dumps(final_state.get("recommended_next_steps", [])),
            satellite_references_json=json.dumps(final_state.get("satellite_references", [])),
            ais_references_json=json.dumps(final_state.get("ais_references", [])),
            is_test_data=is_test_data,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return _row_to_result(row)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def run_ai_investigation(request: AiInvestigationRequest) -> AiInvestigationResult:
    resolved = _resolve_inputs(request)
    return execute_investigation_pipeline(
        trigger_type=resolved["trigger_type"],
        primary_anomaly=resolved["primary_anomaly"],
        related_anomalies=resolved["related_anomalies"],
        sar_job=resolved["sar_job"],
        sar_detections=resolved["sar_detections"],
        target_detection_ids=resolved["target_detection_ids"],
        correlation=resolved["correlation"],
        ais_batches=resolved["ais_batches"],
        target_mmsi=resolved["target_mmsi"],
        target_coords=resolved["target_coords"],
        force_reinvestigate=request.force_reinvestigate,
        is_test_data=False,
    )


def list_ai_investigations(
    *,
    status: Optional[str] = None,
    requires_review: Optional[bool] = None,
    mmsi: Optional[str] = None,
    search: Optional[str] = None,
    include_test_data: bool = False,
    limit: int = 100,
) -> AiInvestigationListResponse:
    db = _get_session()
    try:
        q = db.query(AiInvestigationModel)
        if not include_test_data:
            q = q.filter(AiInvestigationModel.is_test_data.is_(False))
        if status and status != "ALL":
            q = q.filter(AiInvestigationModel.status == status)
        if requires_review is not None:
            q = q.filter(AiInvestigationModel.requires_review.is_(requires_review))
        if mmsi:
            q = q.filter(AiInvestigationModel.mmsi == mmsi)
        if search and search.strip():
            term = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    AiInvestigationModel.investigation_id.ilike(term),
                    AiInvestigationModel.related_anomaly_id.ilike(term),
                    AiInvestigationModel.mmsi.ilike(term),
                    AiInvestigationModel.vessel_name.ilike(term),
                    AiInvestigationModel.related_sar_job_id.ilike(term),
                )
            )
        rows = (
            q.order_by(desc(AiInvestigationModel.updated_at))
            .limit(max(1, min(limit, 500)))
            .all()
        )
        items = [_row_to_result(r) for r in rows]
        return AiInvestigationListResponse(investigations=items, total=len(items))
    finally:
        db.close()


def get_ai_investigation_detail(investigation_id: str) -> AiInvestigationResult:
    db = _get_session()
    try:
        row = (
            db.query(AiInvestigationModel)
            .filter(AiInvestigationModel.investigation_id == investigation_id)
            .first()
        )
        if row is None:
            raise HTTPException(
                status_code=404,
                detail=f"AI Investigation '{investigation_id}' not found.",
            )
        return _row_to_result(row)
    finally:
        db.close()


def get_ai_investigation_summary(include_test_data: bool = False) -> AiInvestigationSummaryResponse:
    db = _get_session()
    try:
        q = db.query(AiInvestigationModel)
        if not include_test_data:
            q = q.filter(AiInvestigationModel.is_test_data.is_(False))
        rows = q.order_by(desc(AiInvestigationModel.updated_at)).all()

        active_states = {"CREATED", "IN_PROGRESS", "EVIDENCE_COLLECTION", "VERIFICATION"}
        active_cnt = sum(1 for r in rows if r.status in active_states)
        completed_cnt = sum(1 for r in rows if r.status == "COMPLETED")
        insuff_cnt = sum(1 for r in rows if r.status == "INSUFFICIENT_EVIDENCE")
        review_cnt = sum(1 for r in rows if r.requires_review)

        return AiInvestigationSummaryResponse(
            total_investigations=len(rows),
            active_investigations=active_cnt,
            completed_investigations=completed_cnt,
            requiring_review_count=review_cnt,
            insufficient_evidence_count=insuff_cnt,
            llm_status=resolve_llm_provider_status(),
            recent_investigations=[_row_to_result(r) for r in rows[:15]],
        )
    finally:
        db.close()
