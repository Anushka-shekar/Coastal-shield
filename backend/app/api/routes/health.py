from datetime import datetime, timezone

from fastapi import APIRouter, Query
from sqlalchemy import desc

from app.core.config import get_settings
from app.core.database import SessionLocal, get_database_status, init_db
from app.core.security import SecurityAuditLogModel, get_security_posture

router = APIRouter(tags=["Health & Configuration"])


@router.get("/health")
def health_check() -> dict[str, object]:
    settings = get_settings()
    db_status = get_database_status()
    overall = "ok" if db_status.get("reachable") else "degraded"
    return {
        "status": overall,
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "data_mode": settings.data_mode,
        "database": db_status,
        "security": {
            "api_auth_enabled": settings.api_auth_enabled,
            "smtp_configured": bool(settings.smtp_host.strip() and settings.smtp_from_email.strip()),
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/settings/overview")
def settings_overview() -> dict[str, object]:
    settings = get_settings()
    return {
        "application": {
            "name": settings.app_name,
            "version": settings.app_version,
            "environment": settings.environment,
            "data_mode": settings.data_mode,
            "phase": "Phase 8 - Reports, Alerts, Security & Deployment Ready",
        },
        "integrations": {
            "satellite_ingestion_enabled": settings.satellite_ingestion_enabled,
            "ais_stream_enabled": settings.ais_stream_enabled,
            "ai_agents_enabled": settings.ai_agents_enabled,
        },
        "database": get_database_status(),
        "security": get_security_posture(),
    }


@router.get("/settings/audit-logs")
def read_audit_logs(limit: int = Query(default=50, ge=1, le=200)) -> dict[str, object]:
    """Read non-sensitive recent security and operational audit trail entries."""
    init_db()
    if SessionLocal is None:
        return {"items": [], "total": 0}
    db = SessionLocal()
    try:
        rows = (
            db.query(SecurityAuditLogModel)
            .filter(SecurityAuditLogModel.is_test_data.is_(False))
            .order_by(desc(SecurityAuditLogModel.timestamp))
            .limit(limit)
            .all()
        )
        return {
            "items": [
                {
                    "audit_id": r.audit_id,
                    "timestamp": r.timestamp,
                    "actor": r.actor,
                    "action": r.action,
                    "resource": r.resource,
                    "outcome": r.outcome,
                    "detail": r.detail,
                }
                for r in rows
            ],
            "total": len(rows),
        }
    finally:
        db.close()
