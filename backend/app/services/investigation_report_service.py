from datetime import datetime, timezone
import json
import textwrap
from typing import Any, Optional
import uuid

from fastapi import HTTPException
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, init_db
from app.core.security import record_audit_log
from app.models.investigation_report import InvestigationReportModel
from app.schemas.investigation_report import (
    InvestigationReportGenerateRequest,
    InvestigationReportListResponse,
    InvestigationReportRecord,
)
from app.services.ai_investigation_orchestrator import get_ai_investigation_detail
from app.services.ais_storage import load_correlation
from app.services.anomaly_service import get_anomaly_detail
from app.services.sar_storage import load_detections, load_job


def _get_session() -> Session:
    init_db()
    if SessionLocal is None:
        raise RuntimeError("Database session factory is unavailable.")
    return SessionLocal()


def _row_to_report(row: InvestigationReportModel) -> InvestigationReportRecord:
    payload = json.loads(row.report_payload_json)
    payload["report_id"] = row.report_id
    payload["revision"] = row.revision
    payload["generated_at"] = row.generated_at
    payload["is_test_data"] = row.is_test_data
    return InvestigationReportRecord.model_validate(payload)


def generate_investigation_report(
    request: InvestigationReportGenerateRequest,
    *,
    is_test_data: bool = False,
) -> InvestigationReportRecord:
    """Assemble and persist a verifiable Phase 8 Investigation Report from Phase 4-7 evidence."""
    inv = get_ai_investigation_detail(request.investigation_id.strip())
    now_iso = datetime.now(timezone.utc).isoformat()

    db = _get_session()
    try:
        existing = (
            db.query(InvestigationReportModel)
            .filter(InvestigationReportModel.investigation_id == inv.investigation_id)
            .first()
        )
        if existing is not None and not request.force_regenerate:
            return _row_to_report(existing)

        anomaly = None
        if inv.related_anomaly_id:
            try:
                anomaly = get_anomaly_detail(inv.related_anomaly_id)
            except HTTPException:
                anomaly = None

        sar_job = load_job(inv.related_sar_job_id) if inv.related_sar_job_id else None
        sar_dets = load_detections(inv.related_sar_job_id) if inv.related_sar_job_id else []
        focused_dets = (
            [d for d in sar_dets if d.detection_id in set(inv.related_sar_detection_ids)]
            if inv.related_sar_detection_ids
            else sar_dets[:5]
        )
        corr = load_correlation(inv.related_correlation_id) if inv.related_correlation_id else None

        latest_ais = inv.ais_references[-1] if inv.ais_references else None
        vessel_info: dict[str, Any] = {
            "mmsi": inv.mmsi or "Not available",
            "vessel_name": inv.vessel_name or "Not available",
            "latest_ais_latitude": latest_ais.get("latitude") if latest_ais else "Not available",
            "latest_ais_longitude": latest_ais.get("longitude") if latest_ais else "Not available",
            "latest_sog_knots": latest_ais.get("speed_knots") if latest_ais else "Not available",
            "latest_cog_deg": latest_ais.get("course_deg") if latest_ais else "Not available",
            "latest_ais_timestamp": latest_ais.get("ais_timestamp") if latest_ais else "Not available",
            "ais_observations_count": len(inv.ais_references),
        }

        sar_details: dict[str, Any] = (
            {
                "sar_job_id": sar_job.job_id,
                "scene_id": sar_job.scene_id,
                "polarization": sar_job.polarization,
                "scene_acquired_at": sar_job.scene_acquired_at,
                "bounds_wgs84": sar_job.raster_metadata.bounds_wgs84 if sar_job.raster_metadata else None,
                "total_detections_in_scene": sar_job.detections_count,
                "focused_targets": [
                    {
                        "detection_id": d.detection_id,
                        "latitude": d.latitude,
                        "longitude": d.longitude,
                        "snr_sigma": d.snr_sigma,
                        "peak_backscatter_db": d.peak_backscatter_db,
                        "estimated_area_m2": d.estimated_area_m2,
                    }
                    for d in focused_dets
                ],
            }
            if sar_job
            else {
                "status": "No Sentinel-1 SAR processing job linked to this investigation.",
            }
        )

        ais_corr_details: dict[str, Any] = {
            "correlation_id": corr.correlation_id if corr else None,
            "ais_provider": corr.ais_provider if corr else (latest_ais.get("provider") if latest_ais else "None"),
            "coverage_compatible": corr.coverage_compatible if corr else None,
            "evaluation_outcome": corr.evaluation_outcome if corr else "No correlation linked",
            "ais_vessels_within_window": corr.summary.ais_vessels_within_time_window if corr else len(inv.ais_references),
            "stale_ais_excluded": corr.summary.stale_ais_vessels_excluded if corr else 0,
            "ais_references": inv.ais_references[:6],
        }

        limitations = [
            "Verified facts reflect sensor/API state at capture time; hypotheses remain unverified until corroborated by external maritime authorities.",
        ]
        if inv.llm_status != "used":
            limitations.append(inv.llm_note)
        if inv.missing_evidence:
            limitations.append(f"{len(inv.missing_evidence)} evidence gap(s) limit certainty.")

        report_id = (
            existing.report_id
            if existing is not None
            else f"RPT-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        )
        revision = (int(existing.revision) + 1) if existing is not None else 1

        record = InvestigationReportRecord(
            report_id=report_id,
            investigation_id=inv.investigation_id,
            related_anomaly_id=inv.related_anomaly_id,
            related_sar_job_id=inv.related_sar_job_id,
            related_scene_id=inv.related_scene_id,
            related_correlation_id=inv.related_correlation_id,
            mmsi=inv.mmsi,
            vessel_name=inv.vessel_name,
            vessel_info=vessel_info,
            sar_details=sar_details,
            ais_and_correlation_details=ais_corr_details,
            anomaly_category=anomaly.category if anomaly else inv.trigger_type,
            anomaly_severity=anomaly.severity if anomaly else ("HIGH" if inv.requires_review else "MEDIUM"),
            anomaly_rule_name=anomaly.rule_name if anomaly else None,
            anomaly_detected_at=anomaly.detected_at if anomaly else None,
            agent_findings=inv.agent_findings,
            verified_evidence=inv.verified_observations,
            unverified_hypotheses=inv.unverified_claims,
            missing_or_conflicting_evidence={
                "missing_evidence": inv.missing_evidence,
                "contradictory_evidence": inv.contradictory_evidence,
            },
            investigation_status=inv.status,
            investigation_confidence=inv.overall_confidence,
            confidence_rationale=inv.confidence_rationale,
            limitations=limitations,
            final_findings=inv.final_explanation,
            recommended_next_steps=inv.recommended_next_steps,
            llm_provider_used=inv.llm_provider_used,
            llm_status=inv.llm_status,
            investigation_timestamp=inv.updated_at,
            generated_at=now_iso,
            revision=revision,
            is_test_data=is_test_data or inv.is_test_data,
        )

        if existing is not None:
            existing.revision = revision
            existing.generated_at = now_iso
            existing.investigation_status = record.investigation_status
            existing.investigation_confidence = record.investigation_confidence
            existing.report_payload_json = record.model_dump_json()
            db.commit()
            db.refresh(existing)
        else:
            row = InvestigationReportModel(
                report_id=report_id,
                investigation_id=record.investigation_id,
                related_anomaly_id=record.related_anomaly_id,
                mmsi=record.mmsi,
                vessel_name=record.vessel_name,
                anomaly_category=record.anomaly_category,
                anomaly_severity=record.anomaly_severity,
                investigation_status=record.investigation_status,
                investigation_confidence=record.investigation_confidence,
                investigation_timestamp=record.investigation_timestamp,
                generated_at=now_iso,
                revision=1,
                report_payload_json=record.model_dump_json(),
                is_test_data=record.is_test_data,
            )
            db.add(row)
            db.commit()

        record_audit_log(
            action="GENERATE_REPORT",
            resource=report_id,
            outcome="SUCCESS",
            detail=f"Generated report rev {revision} for investigation {inv.investigation_id}",
            is_test_data=record.is_test_data,
        )
        return record
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def list_investigation_reports(
    *,
    investigation_id: Optional[str] = None,
    mmsi: Optional[str] = None,
    search: Optional[str] = None,
    include_test_data: bool = False,
    limit: int = 100,
) -> InvestigationReportListResponse:
    db = _get_session()
    try:
        q = db.query(InvestigationReportModel)
        if not include_test_data:
            q = q.filter(InvestigationReportModel.is_test_data.is_(False))
        if investigation_id and investigation_id.strip():
            q = q.filter(InvestigationReportModel.investigation_id == investigation_id.strip())
        if mmsi and mmsi.strip():
            q = q.filter(InvestigationReportModel.mmsi == mmsi.strip())
        if search and search.strip():
            term = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    InvestigationReportModel.report_id.ilike(term),
                    InvestigationReportModel.investigation_id.ilike(term),
                    InvestigationReportModel.related_anomaly_id.ilike(term),
                    InvestigationReportModel.mmsi.ilike(term),
                    InvestigationReportModel.vessel_name.ilike(term),
                    InvestigationReportModel.anomaly_category.ilike(term),
                )
            )
        rows = (
            q.order_by(desc(InvestigationReportModel.generated_at))
            .limit(max(1, min(limit, 500)))
            .all()
        )
        items = [_row_to_report(r) for r in rows]
        return InvestigationReportListResponse(reports=items, total=len(items))
    finally:
        db.close()


def get_investigation_report_detail(report_id: str) -> InvestigationReportRecord:
    db = _get_session()
    try:
        row = (
            db.query(InvestigationReportModel)
            .filter(InvestigationReportModel.report_id == report_id)
            .first()
        )
        if row is None:
            raise HTTPException(
                status_code=404, detail=f"Investigation report '{report_id}' not found."
            )
        return _row_to_report(row)
    finally:
        db.close()


def _pdf_escape(text_val: str) -> str:
    safe = text_val.encode("latin-1", "replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def render_report_pdf_bytes(report: InvestigationReportRecord) -> bytes:
    """
    Generate a clean, multi-page PDF 1.4 document using built-in PDF Helvetica fonts
    with zero extra binary dependencies.
    """
    lines: list[str] = [
        f"COASTALSHIELD AI - MARITIME INTELLIGENCE INVESTIGATION REPORT ({report.report_id})",
        f"Generated UTC: {report.generated_at} | Revision: {report.revision}",
        f"Investigation ID: {report.investigation_id} | Status: {report.investigation_status}",
        f"Related Anomaly: {report.related_anomaly_id or 'None'} | Category: {report.anomaly_category} | Severity: {report.anomaly_severity}",
        f"Confidence: {report.investigation_confidence} ({report.confidence_rationale})",
        "-" * 88,
        "1. VESSEL INFORMATION",
        f"  MMSI: {report.vessel_info.get('mmsi')} | Name: {report.vessel_info.get('vessel_name')}",
        f"  Latest AIS Pos: ({report.vessel_info.get('latest_ais_latitude')}, {report.vessel_info.get('latest_ais_longitude')}) | SOG: {report.vessel_info.get('latest_sog_knots')} kn | COG: {report.vessel_info.get('latest_cog_deg')} deg",
        f"  Latest AIS Timestamp: {report.vessel_info.get('latest_ais_timestamp')}",
        "2. SATELLITE SAR & AIS CORRELATION CONTEXT",
        f"  SAR Job / Scene: {report.related_sar_job_id or 'None'} / {report.related_scene_id or 'None'}",
        f"  Correlation ID: {report.related_correlation_id or 'None'} | Provider: {report.ais_and_correlation_details.get('ais_provider')} | Outcome: {report.ais_and_correlation_details.get('evaluation_outcome')}",
        "3. FINAL FINDINGS & EXPLANATION",
    ]
    for para in report.final_findings.splitlines():
        lines.extend(textwrap.wrap(para or " ", width=92) or [""])

    lines.append("4. VERIFIED OBSERVATIONS (FACTS)")
    for obs in report.verified_evidence[:14]:
        lines.extend(textwrap.wrap(f"  * {obs}", width=92))

    lines.append("5. UNVERIFIED HYPOTHESES (NOT PROVEN VIOLATIONS)")
    for hyp in report.unverified_hypotheses[:6]:
        lines.extend(textwrap.wrap(f"  * {hyp}", width=92))

    lines.append("6. MISSING OR CONTRADICTORY EVIDENCE")
    for m in report.missing_or_conflicting_evidence.get("missing_evidence", [])[:8]:
        lines.extend(textwrap.wrap(f"  [MISSING] {m}", width=92))
    for c in report.missing_or_conflicting_evidence.get("contradictory_evidence", [])[:8]:
        lines.extend(textwrap.wrap(f"  [CONFLICT] {c}", width=92))

    lines.append("7. AI AGENT SUMMARIES")
    for ag in report.agent_findings:
        lines.extend(textwrap.wrap(f"  - {ag.agent_name} [{ag.status}]: {ag.summary}", width=92))

    lines.append("8. RECOMMENDED NEXT STEPS & LIMITATIONS")
    for step in report.recommended_next_steps:
        lines.extend(textwrap.wrap(f"  -> {step}", width=92))
    for lim in report.limitations:
        lines.extend(textwrap.wrap(f"  [LIMIT] {lim}", width=92))

    # Paginate 50 lines per US Letter page
    page_chunks = [lines[i : i + 50] for i in range(0, len(lines), 50)] or [["Empty Report"]]

    # Build PDF objects cleanly: 1=Catalog, 2=Pages, 3=Font, then per-page Content + Page objects
    objects: list[str] = []
    objects.append("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")

    page_obj_ids: list[int] = []
    content_obj_ids: list[int] = []
    next_id = 4
    for _ in page_chunks:
        content_obj_ids.append(next_id)
        page_obj_ids.append(next_id + 1)
        next_id += 2

    kids_str = " ".join(f"{pid} 0 R" for pid in page_obj_ids)
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_obj_ids)} >>\nendobj\n")
    objects.append("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    for idx, chunk in enumerate(page_chunks):
        stream_lines = ["BT", "/F1 9 Tf", "42 752 Td", "13 TL"]
        for line_i, line in enumerate(chunk):
            esc = _pdf_escape(line)
            if line_i == 0:
                stream_lines.append(f"({esc}) Tj")
            else:
                stream_lines.append(f"T* ({esc}) Tj")
        stream_lines.append("ET")
        stream_data = "\n".join(stream_lines)
        cid = content_obj_ids[idx]
        pid = page_obj_ids[idx]
        objects.append(
            f"{cid} 0 obj\n<< /Length {len(stream_data.encode('latin-1'))} >>\nstream\n{stream_data}\nendstream\nendobj\n"
        )
        objects.append(
            f"{pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {cid} 0 R >>\nendobj\n"
        )

    header = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"
    body = bytearray(header)
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj.encode("latin-1"))

    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    body.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        body.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    body.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return bytes(body)
