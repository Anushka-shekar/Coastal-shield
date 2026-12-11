from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class InvestigationReportModel(Base):
    """Persistent evidence-first investigation report generated from Phase 4-7 records."""

    __tablename__ = "investigation_reports"

    report_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    related_anomaly_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    mmsi: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    vessel_name: Mapped[str | None] = mapped_column(String(128), nullable=True)

    anomaly_category: Mapped[str] = mapped_column(String(64), nullable=False)
    anomaly_severity: Mapped[str] = mapped_column(String(16), nullable=False)
    investigation_status: Mapped[str] = mapped_column(String(48), nullable=False)
    investigation_confidence: Mapped[str] = mapped_column(String(16), nullable=False)
    investigation_timestamp: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    generated_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    report_payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
