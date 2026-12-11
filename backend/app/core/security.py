from datetime import datetime, timezone
import hmac
from typing import Optional
import uuid

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, init_db


class SecurityAuditLogModel(Base):
    """Non-sensitive security & operational action audit ledger."""

    __tablename__ = "security_audit_logs"

    audit_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    timestamp: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    resource: Mapped[str] = mapped_column(String(128), nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    detail: Mapped[str] = mapped_column(Text, nullable=False, default="")
    client_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)


def record_audit_log(
    *,
    action: str,
    resource: str,
    outcome: str,
    actor: str = "operator",
    detail: str = "",
    client_ip: Optional[str] = None,
    is_test_data: bool = False,
) -> None:
    """Persist an audit entry safely without ever blocking or leaking secrets."""
    try:
        init_db()
        if SessionLocal is None:
            return
        db = SessionLocal()
        try:
            row = SecurityAuditLogModel(
                audit_id=f"AUD-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}",
                timestamp=datetime.now(timezone.utc).isoformat(),
                actor=actor,
                action=action,
                resource=resource,
                outcome=outcome,
                detail=detail[:500],
                client_ip=client_ip,
                is_test_data=is_test_data,
            )
            db.add(row)
            db.commit()
        finally:
            db.close()
    except Exception:
        # Audit persistence failures must not expose stack traces or secret payloads
        pass


def verify_api_access(request: Request) -> str:
    """
    Optional production API token guard.
    - When API_AUTH_ENABLED=false (default local development): permits local UI requests.
    - When API_AUTH_ENABLED=true: requires X-API-Key or Authorization: Bearer <API_ACCESS_TOKEN>
      verified via constant-time hmac.compare_digest; fails closed if token is unset.
    """
    settings = get_settings()
    client_ip = request.client.host if request.client else None

    if not settings.api_auth_enabled:
        return "local-session"

    configured_token = settings.api_access_token.strip()
    if not configured_token:
        record_audit_log(
            action="AUTH_MISCONFIGURED",
            resource=request.url.path,
            outcome="DENIED",
            detail="API_AUTH_ENABLED=true but API_ACCESS_TOKEN is unset.",
            client_ip=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="API authentication is enabled on the server, but API_ACCESS_TOKEN is not configured.",
        )

    provided = request.headers.get("X-API-Key", "").strip()
    if not provided:
        auth_header = request.headers.get("Authorization", "").strip()
        if auth_header.lower().startswith("bearer "):
            provided = auth_header[7:].strip()

    if not provided or not hmac.compare_digest(provided, configured_token):
        record_audit_log(
            action="AUTH_FAILED",
            resource=request.url.path,
            outcome="DENIED",
            detail="Invalid or missing X-API-Key / Bearer token.",
            client_ip=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API access credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return "authenticated-operator"


def get_security_posture() -> dict[str, object]:
    """Return non-sensitive security & secret readiness metadata."""
    settings = get_settings()
    audit_count = 0
    try:
        init_db()
        if SessionLocal is not None:
            db = SessionLocal()
            try:
                audit_count = (
                    db.query(SecurityAuditLogModel)
                    .filter(SecurityAuditLogModel.is_test_data.is_(False))
                    .count()
                )
            finally:
                db.close()
    except Exception:
        audit_count = 0

    return {
        "cors_origins_count": len(settings.cors_origins),
        "secrets_loaded_from_env": True,
        "api_keys_required_phase1": False,
        "api_auth_enabled": settings.api_auth_enabled,
        "api_token_configured": bool(settings.api_access_token.strip()),
        "security_headers_enabled": True,
        "frontend_secrets_exposed": False,
        "audit_log_entries": audit_count,
        "smtp_configured": bool(settings.smtp_host.strip() and settings.smtp_from_email.strip()),
    }
