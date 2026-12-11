from sqlalchemy import Boolean, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class MaritimeAlertModel(Base):
    """Persistent suspicious vessel / sensor anomaly alert linked to Phase 6 & Phase 7."""

    __tablename__ = "maritime_alerts"

    alert_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    dedup_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    anomaly_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    investigation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    anomaly_category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    mmsi: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    vessel_name: Mapped[str | None] = mapped_column(String(128), nullable=True)

    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    detected_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    supporting_evidence_json: Mapped[str] = mapped_column(Text, nullable=False)
    data_quality_status: Mapped[str] = mapped_column(String(128), nullable=False)
    coverage_status: Mapped[str] = mapped_column(String(64), nullable=False)
    investigation_status: Mapped[str] = mapped_column(String(48), nullable=False, index=True)

    alert_status: Mapped[str] = mapped_column(String(32), nullable=False, default="NEW", index=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    summary: Mapped[str] = mapped_column(Text, nullable=False)
    advisory_note: Mapped[str] = mapped_column(Text, nullable=False)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    audit_entries: Mapped[list["AlertAuditTrailModel"]] = relationship(
        back_populates="alert",
        cascade="all, delete-orphan",
    )


class AlertAuditTrailModel(Base):
    """Immutable audit trail for alert lifecycle actions (acknowledge, resolve, dismiss)."""

    __tablename__ = "alert_audit_logs"

    audit_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    alert_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("maritime_alerts.alert_id"), nullable=False, index=True
    )
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    timestamp: Mapped[str] = mapped_column(String(64), nullable=False, index=True)

    alert: Mapped["MaritimeAlertModel"] = relationship(back_populates="audit_entries")


class NotificationPreferenceModel(Base):
    """User-configurable alert filtering and notification dispatch preferences."""

    __tablename__ = "notification_preferences"

    pref_id: Mapped[str] = mapped_column(String(32), primary_key=True, default="default")
    enabled_categories_json: Mapped[str] = mapped_column(Text, nullable=False)
    min_severity: Mapped[str] = mapped_column(String(16), nullable=False, default="LOW")
    require_adequate_coverage: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    in_app_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    email_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    email_recipients_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class NotificationDeliveryLogModel(Base):
    """Honest record of every in-app & optional email notification dispatch attempt."""

    __tablename__ = "notification_logs"

    notification_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    alert_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    recipient: Mapped[str] = mapped_column(String(160), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
