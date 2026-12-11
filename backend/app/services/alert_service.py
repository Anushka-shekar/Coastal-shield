from datetime import datetime, timezone
from email.message import EmailMessage
import hashlib
import json
import smtplib
from typing import Optional
import uuid

from fastapi import HTTPException
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal, init_db
from app.core.security import record_audit_log
from app.models.ai_investigation import AiInvestigationModel
from app.models.alert import (
    AlertAuditTrailModel,
    MaritimeAlertModel,
    NotificationDeliveryLogModel,
    NotificationPreferenceModel,
)
from app.models.anomaly import AnomalyRecordModel
from app.schemas.alert import (
    AlertActionRequest,
    AlertAuditEntry,
    AlertGenerateRequest,
    AlertGenerateResponse,
    AlertListResponse,
    AlertSummaryStats,
    MaritimeAlertRecord,
    NotificationDeliveryLogRecord,
    NotificationHistoryResponse,
    NotificationPreferenceConfig,
    NotificationPreferenceUpdate,
)

DEFAULT_ALERT_CATEGORIES = [
    "LOITERING",
    "AIS_GAP",
    "ROUTE_DEVIATION",
    "SPEED_ANOMALY",
    "UNUSUAL_STOP",
    "DARK_VESSEL_CANDIDATE",
    "SAR_AIS_INCONSISTENCY",
    "POSSIBLE_RENDEZVOUS",
]

SEVERITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}

ADVISORY_NOTE = (
    "Automated CoastalShield sensor/anomaly alert. Anomaly detection indicates statistical or kinematic "
    "deviation and is NOT proof of criminal or illegal vessel activity."
)


def _get_session() -> Session:
    init_db()
    if SessionLocal is None:
        raise RuntimeError("Database session factory is unavailable.")
    return SessionLocal()


def _smtp_status() -> tuple[bool, str]:
    s = get_settings()
    if s.smtp_host.strip() and s.smtp_from_email.strip():
        return True, f"SMTP configured ({s.smtp_host}:{s.smtp_port}, from={s.smtp_from_email})"
    return (
        False,
        "Email delivery unavailable: SMTP_HOST and SMTP_FROM_EMAIL are not configured in backend/.env.",
    )


def _load_or_init_prefs(db: Session) -> NotificationPreferenceModel:
    row = db.query(NotificationPreferenceModel).filter(NotificationPreferenceModel.pref_id == "default").first()
    if row is None:
        row = NotificationPreferenceModel(
            pref_id="default",
            enabled_categories_json=json.dumps(DEFAULT_ALERT_CATEGORIES),
            min_severity="LOW",
            require_adequate_coverage=False,
            in_app_enabled=True,
            email_enabled=False,
            email_recipients_json="[]",
            updated_at=datetime.now(timezone.utc).isoformat(),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def _prefs_to_schema(row: NotificationPreferenceModel) -> NotificationPreferenceConfig:
    smtp_ok, smtp_note = _smtp_status()
    return NotificationPreferenceConfig(
        enabled_categories=json.loads(row.enabled_categories_json),
        min_severity=row.min_severity,  # type: ignore[arg-type]
        require_adequate_coverage=row.require_adequate_coverage,
        in_app_enabled=row.in_app_enabled,
        email_enabled=row.email_enabled,
        email_recipients=json.loads(row.email_recipients_json),
        smtp_configured=smtp_ok,
        smtp_status_note=smtp_note,
        updated_at=row.updated_at,
    )


def get_notification_preferences() -> NotificationPreferenceConfig:
    db = _get_session()
    try:
        return _prefs_to_schema(_load_or_init_prefs(db))
    finally:
        db.close()


def update_notification_preferences(
    update: NotificationPreferenceUpdate,
) -> NotificationPreferenceConfig:
    db = _get_session()
    try:
        row = _load_or_init_prefs(db)
        if update.enabled_categories is not None:
            valid = [c for c in update.enabled_categories if c in DEFAULT_ALERT_CATEGORIES]
            row.enabled_categories_json = json.dumps(valid or DEFAULT_ALERT_CATEGORIES)
        if update.min_severity is not None:
            row.min_severity = update.min_severity
        if update.require_adequate_coverage is not None:
            row.require_adequate_coverage = update.require_adequate_coverage
        if update.in_app_enabled is not None:
            row.in_app_enabled = update.in_app_enabled
        if update.email_enabled is not None:
            row.email_enabled = update.email_enabled
        if update.email_recipients is not None:
            cleaned = [e.strip() for e in update.email_recipients if "@" in e and e.strip()]
            row.email_recipients_json = json.dumps(cleaned)
        row.updated_at = datetime.now(timezone.utc).isoformat()
        db.commit()
        db.refresh(row)
        record_audit_log(
            action="UPDATE_NOTIFICATION_PREFS",
            resource="default",
            outcome="SUCCESS",
            detail=f"min_severity={row.min_severity}, email_enabled={row.email_enabled}",
        )
        return _prefs_to_schema(row)
    finally:
        db.close()


def _row_to_alert(row: MaritimeAlertModel) -> MaritimeAlertRecord:
    audits = sorted(row.audit_entries, key=lambda a: a.timestamp, reverse=True)
    return MaritimeAlertRecord(
        alert_id=row.alert_id,
        dedup_key=row.dedup_key,
        anomaly_id=row.anomaly_id,
        investigation_id=row.investigation_id,
        anomaly_category=row.anomaly_category,
        severity=row.severity,
        mmsi=row.mmsi,
        vessel_name=row.vessel_name,
        latitude=row.latitude,
        longitude=row.longitude,
        detected_at=row.detected_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
        supporting_evidence=json.loads(row.supporting_evidence_json),
        data_quality_status=row.data_quality_status,
        coverage_status=row.coverage_status,
        investigation_status=row.investigation_status,
        alert_status=row.alert_status,  # type: ignore[arg-type]
        is_read=row.is_read,
        summary=row.summary,
        advisory_note=row.advisory_note,
        audit_trail=[
            AlertAuditEntry(
                audit_id=a.audit_id,
                alert_id=a.alert_id,
                action=a.action,
                actor=a.actor,
                note=a.note,
                timestamp=a.timestamp,
            )
            for a in audits
        ],
        is_test_data=row.is_test_data,
    )


def _attempt_email_dispatch(
    alert: MaritimeAlertModel,
    recipients: list[str],
) -> tuple[str, str]:
    """
    Attempt SMTP delivery when configured. Never claims success unless SMTP server accepts the message.
    Returns (status, detail).
    """
    s = get_settings()
    if not s.smtp_host.strip() or not s.smtp_from_email.strip():
        return (
            "UNAVAILABLE",
            "SMTP_HOST or SMTP_FROM_EMAIL not configured; email notification NOT sent.",
        )
    if not recipients:
        return ("SKIPPED", "No email recipients configured in notification preferences.")

    msg = EmailMessage()
    msg["Subject"] = f"[CoastalShield Alert · {alert.severity}] {alert.anomaly_category} ({alert.alert_id})"
    msg["From"] = s.smtp_from_email.strip()
    msg["To"] = ", ".join(recipients)
    msg.set_content(
        f"Alert ID: {alert.alert_id}\n"
        f"Category: {alert.anomaly_category} | Severity: {alert.severity}\n"
        f"MMSI: {alert.mmsi or 'N/A'} | Coordinates: ({alert.latitude:.4f}, {alert.longitude:.4f})\n"
        f"Detected UTC: {alert.detected_at}\n"
        f"Coverage/Quality: {alert.coverage_status} / {alert.data_quality_status}\n"
        f"Investigation Status: {alert.investigation_status}\n\n"
        f"Summary:\n{alert.summary}\n\n"
        f"Notice: {alert.advisory_note}\n"
    )
    try:
        with smtplib.SMTP(s.smtp_host.strip(), s.smtp_port, timeout=12.0) as server:
            if s.smtp_use_tls:
                server.starttls()
            if s.smtp_username.strip() and s.smtp_password:
                server.login(s.smtp_username.strip(), s.smtp_password)
            server.send_message(msg)
        return ("DELIVERED", f"Email dispatched via {s.smtp_host}:{s.smtp_port} to {len(recipients)} recipient(s).")
    except Exception as exc:
        return ("FAILED", f"SMTP dispatch failed ({exc.__class__.__name__}: {exc}).")


def evaluate_and_generate_alerts(
    request: AlertGenerateRequest,
    *,
    include_test_data: bool = False,
) -> AlertGenerateResponse:
    """Create deduplicated alerts for eligible Phase 6 anomalies linked to Phase 7 investigations."""
    db = _get_session()
    try:
        prefs = _load_or_init_prefs(db)
        enabled_cats = set(json.loads(prefs.enabled_categories_json))
        min_sev_rank = SEVERITY_RANK.get(prefs.min_severity, 1)
        recipients = json.loads(prefs.email_recipients_json)

        aq = db.query(AnomalyRecordModel).filter(
            AnomalyRecordModel.is_test_data.is_(include_test_data),
            AnomalyRecordModel.evaluation_status == "ANOMALY_DETECTED",
        )
        if request.anomaly_id and request.anomaly_id.strip():
            aq = aq.filter(AnomalyRecordModel.anomaly_id == request.anomaly_id.strip())
        if request.sar_job_id and request.sar_job_id.strip():
            aq = aq.filter(AnomalyRecordModel.sar_job_id == request.sar_job_id.strip())

        candidates = aq.order_by(desc(AnomalyRecordModel.detected_at)).limit(250).all()
        now_iso = datetime.now(timezone.utc).isoformat()

        new_count = 0
        dup_count = 0
        filtered_count = 0
        alerts_out: list[MaritimeAlertRecord] = []
        email_notes: list[str] = []

        for anom in candidates:
            if anom.category not in enabled_cats:
                filtered_count += 1
                continue
            if SEVERITY_RANK.get(anom.severity, 1) < min_sev_rank:
                filtered_count += 1
                continue

            # Coverage & quality classification
            cov_status = "COMPATIBLE"
            if "PROVIDER_COVERAGE_MISMATCH" in anom.data_freshness or "outside" in anom.explanation.lower():
                cov_status = "PROVIDER_COVERAGE_MISMATCH"
            if prefs.require_adequate_coverage and cov_status != "COMPATIBLE":
                filtered_count += 1
                continue

            linked_inv = (
                db.query(AiInvestigationModel)
                .filter(AiInvestigationModel.related_anomaly_id == anom.anomaly_id)
                .order_by(desc(AiInvestigationModel.updated_at))
                .first()
            )
            inv_id = linked_inv.investigation_id if linked_inv else None
            inv_status = linked_inv.status if linked_inv else "NOT_STARTED"

            dkey_raw = f"ALERT|{anom.dedup_key}|{'TEST' if include_test_data else 'PROD'}"
            dkey = hashlib.sha256(dkey_raw.encode("utf-8")).hexdigest()[:24]

            existing = (
                db.query(MaritimeAlertModel)
                .filter(MaritimeAlertModel.dedup_key == dkey)
                .first()
            )
            if existing is not None:
                # Sync latest investigation link/status if updated without creating a duplicate alert
                if inv_id and existing.investigation_id != inv_id:
                    existing.investigation_id = inv_id
                    existing.investigation_status = inv_status
                    existing.updated_at = now_iso
                    db.commit()
                    db.refresh(existing)
                dup_count += 1
                alerts_out.append(_row_to_alert(existing))
                continue

            alert_id = f"ALT-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
            alert_row = MaritimeAlertModel(
                alert_id=alert_id,
                dedup_key=dkey,
                anomaly_id=anom.anomaly_id,
                investigation_id=inv_id,
                anomaly_category=anom.category,
                severity=anom.severity,
                mmsi=anom.mmsi,
                vessel_name=anom.vessel_name,
                latitude=anom.latitude,
                longitude=anom.longitude,
                detected_at=anom.last_observed_at,
                created_at=now_iso,
                updated_at=now_iso,
                supporting_evidence_json=anom.evidence_json,
                data_quality_status=f"Conf={anom.confidence_level}; {anom.data_freshness}"[:120],
                coverage_status=cov_status,
                investigation_status=inv_status,
                alert_status="NEW",
                is_read=False,
                summary=anom.explanation,
                advisory_note=ADVISORY_NOTE,
                is_test_data=include_test_data,
            )
            db.add(alert_row)
            db.flush()

            db.add(
                AlertAuditTrailModel(
                    audit_id=f"ALTAUD-{uuid.uuid4().hex[:10].upper()}",
                    alert_id=alert_id,
                    action="CREATED",
                    actor="anomaly-alert-engine",
                    note=f"Generated from Phase 6 anomaly {anom.anomaly_id} ({anom.category}).",
                    timestamp=now_iso,
                )
            )

            if prefs.in_app_enabled:
                db.add(
                    NotificationDeliveryLogModel(
                        notification_id=f"NOTIF-{uuid.uuid4().hex[:10].upper()}",
                        alert_id=alert_id,
                        channel="IN_APP",
                        status="DELIVERED",
                        recipient="in-app-alert-centre",
                        title=f"{anom.severity} · {anom.category} ({anom.mmsi or anom.sar_detection_id or alert_id})",
                        detail=anom.explanation[:220],
                        is_read=False,
                        created_at=now_iso,
                        is_test_data=include_test_data,
                    )
                )

            if prefs.email_enabled:
                email_status, email_detail = _attempt_email_dispatch(alert_row, recipients)
                email_notes.append(f"{alert_id}: {email_status}")
                db.add(
                    NotificationDeliveryLogModel(
                        notification_id=f"NOTIF-{uuid.uuid4().hex[:10].upper()}",
                        alert_id=alert_id,
                        channel="EMAIL",
                        status=email_status,
                        recipient=", ".join(recipients) or "unconfigured",
                        title=f"{anom.severity} · {anom.category}",
                        detail=email_detail,
                        is_read=True,
                        created_at=now_iso,
                        is_test_data=include_test_data,
                    )
                )

            db.commit()
            db.refresh(alert_row)
            new_count += 1
            alerts_out.append(_row_to_alert(alert_row))

        email_summary = (
            "Email disabled in notification preferences (in-app notifications active)."
            if not prefs.email_enabled
            else ("; ".join(email_notes[:5]) if email_notes else "No new alerts required email dispatch.")
        )

        record_audit_log(
            action="EVALUATE_ALERTS",
            resource="alerts",
            outcome="SUCCESS",
            detail=f"evaluated={len(candidates)}, new={new_count}, dedup={dup_count}",
            is_test_data=include_test_data,
        )
        return AlertGenerateResponse(
            evaluated_anomalies=len(candidates),
            new_alerts_created=new_count,
            duplicate_alerts_skipped=dup_count,
            filtered_out_by_preferences=filtered_count,
            alerts=alerts_out,
            email_dispatch_summary=email_summary,
        )
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def apply_alert_action(
    alert_id: str,
    request: AlertActionRequest,
) -> MaritimeAlertRecord:
    db = _get_session()
    try:
        row = db.query(MaritimeAlertModel).filter(MaritimeAlertModel.alert_id == alert_id).first()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Alert '{alert_id}' not found.")

        now_iso = datetime.now(timezone.utc).isoformat()
        if request.action == "ACKNOWLEDGE":
            row.alert_status = "ACKNOWLEDGED"
            row.is_read = True
        elif request.action == "RESOLVE":
            row.alert_status = "RESOLVED"
            row.is_read = True
        elif request.action == "DISMISS":
            row.alert_status = "DISMISSED"
            row.is_read = True
        elif request.action == "MARK_READ":
            row.is_read = True

        row.updated_at = now_iso
        db.add(
            AlertAuditTrailModel(
                audit_id=f"ALTAUD-{uuid.uuid4().hex[:10].upper()}",
                alert_id=alert_id,
                action=request.action,
                actor=request.actor.strip() or "duty-analyst",
                note=request.note.strip(),
                timestamp=now_iso,
            )
        )
        if row.is_read:
            db.query(NotificationDeliveryLogModel).filter(
                NotificationDeliveryLogModel.alert_id == alert_id,
                NotificationDeliveryLogModel.channel == "IN_APP",
            ).update({"is_read": True})

        db.commit()
        db.refresh(row)
        record_audit_log(
            action=f"ALERT_{request.action}",
            resource=alert_id,
            outcome="SUCCESS",
            actor=request.actor,
            detail=request.note,
            is_test_data=row.is_test_data,
        )
        return _row_to_alert(row)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def list_alerts(
    *,
    severity: Optional[str] = None,
    category: Optional[str] = None,
    alert_status: Optional[str] = None,
    investigation_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    search: Optional[str] = None,
    include_test_data: bool = False,
    limit: int = 200,
) -> AlertListResponse:
    db = _get_session()
    try:
        q = db.query(MaritimeAlertModel).filter(MaritimeAlertModel.is_test_data.is_(include_test_data))
        if severity and severity != "ALL":
            q = q.filter(MaritimeAlertModel.severity == severity)
        if category and category != "ALL":
            q = q.filter(MaritimeAlertModel.anomaly_category == category)
        if alert_status and alert_status != "ALL":
            q = q.filter(MaritimeAlertModel.alert_status == alert_status)
        if investigation_status and investigation_status != "ALL":
            q = q.filter(MaritimeAlertModel.investigation_status == investigation_status)
        if date_from and date_from.strip():
            q = q.filter(MaritimeAlertModel.detected_at >= date_from.strip())
        if date_to and date_to.strip():
            q = q.filter(MaritimeAlertModel.detected_at <= f"{date_to.strip()}T23:59:59")
        if search and search.strip():
            term = f"%{search.strip()}%"
            q = q.filter(
                or_(
                    MaritimeAlertModel.alert_id.ilike(term),
                    MaritimeAlertModel.anomaly_id.ilike(term),
                    MaritimeAlertModel.mmsi.ilike(term),
                    MaritimeAlertModel.vessel_name.ilike(term),
                )
            )
        rows = q.order_by(desc(MaritimeAlertModel.created_at)).limit(max(1, min(limit, 500))).all()
        unread = (
            db.query(MaritimeAlertModel)
            .filter(
                MaritimeAlertModel.is_test_data.is_(include_test_data),
                MaritimeAlertModel.is_read.is_(False),
            )
            .count()
        )
        return AlertListResponse(
            alerts=[_row_to_alert(r) for r in rows],
            total=len(rows),
            unread_count=unread,
        )
    finally:
        db.close()


def get_alert_summary(include_test_data: bool = False) -> AlertSummaryStats:
    db = _get_session()
    try:
        rows = (
            db.query(MaritimeAlertModel)
            .filter(MaritimeAlertModel.is_test_data.is_(include_test_data))
            .order_by(desc(MaritimeAlertModel.created_at))
            .all()
        )
        by_cat: dict[str, int] = {}
        high = med = low = new_c = ack_c = res_c = dis_c = unread = 0
        for r in rows:
            by_cat[r.anomaly_category] = by_cat.get(r.anomaly_category, 0) + 1
            if r.severity == "HIGH":
                high += 1
            elif r.severity == "MEDIUM":
                med += 1
            else:
                low += 1
            if not r.is_read:
                unread += 1
            if r.alert_status == "NEW":
                new_c += 1
            elif r.alert_status == "ACKNOWLEDGED":
                ack_c += 1
            elif r.alert_status == "RESOLVED":
                res_c += 1
            elif r.alert_status == "DISMISSED":
                dis_c += 1

        return AlertSummaryStats(
            total_alerts=len(rows),
            unread_count=unread,
            high_severity_count=high,
            medium_severity_count=med,
            low_severity_count=low,
            new_count=new_c,
            acknowledged_count=ack_c,
            resolved_count=res_c,
            dismissed_count=dis_c,
            by_category=by_cat,
            recent_alerts=[_row_to_alert(r) for r in rows[:10]],
        )
    finally:
        db.close()


def list_notification_history(
    *,
    include_test_data: bool = False,
    limit: int = 100,
) -> NotificationHistoryResponse:
    db = _get_session()
    try:
        rows = (
            db.query(NotificationDeliveryLogModel)
            .filter(NotificationDeliveryLogModel.is_test_data.is_(include_test_data))
            .order_by(desc(NotificationDeliveryLogModel.created_at))
            .limit(max(1, min(limit, 300)))
            .all()
        )
        unread = (
            db.query(NotificationDeliveryLogModel)
            .filter(
                NotificationDeliveryLogModel.is_test_data.is_(include_test_data),
                NotificationDeliveryLogModel.channel == "IN_APP",
                NotificationDeliveryLogModel.is_read.is_(False),
            )
            .count()
        )
        items = [
            NotificationDeliveryLogRecord(
                notification_id=r.notification_id,
                alert_id=r.alert_id,
                channel=r.channel,  # type: ignore[arg-type]
                status=r.status,  # type: ignore[arg-type]
                recipient=r.recipient,
                title=r.title,
                detail=r.detail,
                is_read=r.is_read,
                created_at=r.created_at,
            )
            for r in rows
        ]
        return NotificationHistoryResponse(
            notifications=items, total=len(items), unread_in_app_count=unread
        )
    finally:
        db.close()


def mark_all_notifications_read(include_test_data: bool = False) -> int:
    db = _get_session()
    try:
        updated_alerts = (
            db.query(MaritimeAlertModel)
            .filter(
                MaritimeAlertModel.is_test_data.is_(include_test_data),
                MaritimeAlertModel.is_read.is_(False),
            )
            .update({"is_read": True})
        )
        db.query(NotificationDeliveryLogModel).filter(
            NotificationDeliveryLogModel.is_test_data.is_(include_test_data),
            NotificationDeliveryLogModel.channel == "IN_APP",
            NotificationDeliveryLogModel.is_read.is_(False),
        ).update({"is_read": True})
        db.commit()
        return int(updated_alerts)
    finally:
        db.close()
