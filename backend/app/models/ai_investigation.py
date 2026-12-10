from sqlalchemy import Boolean, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AiInvestigationModel(Base):
    """Persistent Phase 7 multi-agent LangGraph investigation record."""

    __tablename__ = "ai_investigations"

    investigation_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    dedup_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    trigger_type: Mapped[str] = mapped_column(String(32), nullable=False)

    related_anomaly_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    related_sar_job_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    related_scene_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    related_correlation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    related_sar_detection_ids_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")

    mmsi: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    vessel_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)

    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    investigation_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    status: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    requires_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    overall_confidence: Mapped[str] = mapped_column(String(16), nullable=False)
    confidence_rationale: Mapped[str] = mapped_column(Text, nullable=False)

    llm_provider_used: Mapped[str] = mapped_column(String(64), nullable=False)
    llm_status: Mapped[str] = mapped_column(String(32), nullable=False)
    llm_note: Mapped[str] = mapped_column(Text, nullable=False)

    agent_timeline_json: Mapped[str] = mapped_column(Text, nullable=False)
    agent_findings_json: Mapped[str] = mapped_column(Text, nullable=False)
    verified_observations_json: Mapped[str] = mapped_column(Text, nullable=False)
    unverified_claims_json: Mapped[str] = mapped_column(Text, nullable=False)
    missing_evidence_json: Mapped[str] = mapped_column(Text, nullable=False)
    contradictory_evidence_json: Mapped[str] = mapped_column(Text, nullable=False)

    final_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_next_steps_json: Mapped[str] = mapped_column(Text, nullable=False)
    satellite_references_json: Mapped[str] = mapped_column(Text, nullable=False)
    ais_references_json: Mapped[str] = mapped_column(Text, nullable=False)

    is_test_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
