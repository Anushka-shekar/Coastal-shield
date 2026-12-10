from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class AnomalyAnalysisRunModel(Base):
    """Persistent execution log of deterministic Phase 6 anomaly detection runs."""

    __tablename__ = "anomaly_analysis_runs"

    run_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    rule_version: Mapped[str] = mapped_column(String(48), nullable=False)
    sar_job_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    scene_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    ais_batch_ids_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    provider: Mapped[str | None] = mapped_column(String(48), nullable=True)
    evaluation_status: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    parameters_json: Mapped[str] = mapped_column(Text, nullable=False)
    category_outcomes_json: Mapped[str] = mapped_column(Text, nullable=False)
    total_anomalies_detected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    new_anomalies_stored: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_anomalies_skipped: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    anomalies: Mapped[list["AnomalyRecordModel"]] = relationship(
        back_populates="analysis_run",
        foreign_keys="AnomalyRecordModel.run_id",
    )


class AnomalyRecordModel(Base):
    """Persistent evidence-based anomaly record linked to SAR, AIS, and Correlation IDs."""

    __tablename__ = "anomalies"

    anomaly_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    dedup_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)

    mmsi: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    secondary_mmsi: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    vessel_name: Mapped[str | None] = mapped_column(String(128), nullable=True)

    sar_job_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    scene_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    sar_detection_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    ais_batch_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)

    first_observed_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    last_observed_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    detected_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    last_analyzed_at: Mapped[str] = mapped_column(String(64), nullable=False)
    analysis_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    confidence_level: Mapped[str] = mapped_column(String(16), nullable=False)
    confidence_rationale: Mapped[str] = mapped_column(Text, nullable=False)
    evaluation_status: Mapped[str] = mapped_column(String(48), nullable=False, index=True)

    rule_name: Mapped[str] = mapped_column(String(96), nullable=False)
    rule_version: Mapped[str] = mapped_column(String(48), nullable=False)
    threshold_used_json: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_json: Mapped[str] = mapped_column(Text, nullable=False)

    data_source: Mapped[str] = mapped_column(String(160), nullable=False)
    data_freshness: Mapped[str] = mapped_column(String(160), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)

    run_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("anomaly_analysis_runs.run_id"),
        nullable=False,
        index=True,
    )
    last_run_id: Mapped[str] = mapped_column(String(64), nullable=False)
    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    analysis_run: Mapped["AnomalyAnalysisRunModel"] = relationship(
        back_populates="anomalies",
        foreign_keys=[run_id],
    )
