from typing import Any, Optional

from pydantic import BaseModel, Field

from app.schemas.ai_investigation import AgentFinding, ConfidenceLevel


class InvestigationReportGenerateRequest(BaseModel):
    investigation_id: str = Field(..., min_length=5, description="Phase 7 AI investigation ID")
    force_regenerate: bool = Field(
        default=False, description="Update revision even if a report already exists"
    )


class InvestigationReportRecord(BaseModel):
    report_id: str
    investigation_id: str
    related_anomaly_id: Optional[str] = None
    related_sar_job_id: Optional[str] = None
    related_scene_id: Optional[str] = None
    related_correlation_id: Optional[str] = None

    mmsi: Optional[str] = None
    vessel_name: Optional[str] = None
    vessel_info: dict[str, Any] = Field(default_factory=dict)

    sar_details: dict[str, Any] = Field(default_factory=dict)
    ais_and_correlation_details: dict[str, Any] = Field(default_factory=dict)

    anomaly_category: str
    anomaly_severity: str
    anomaly_rule_name: Optional[str] = None
    anomaly_detected_at: Optional[str] = None

    agent_findings: list[AgentFinding] = Field(default_factory=list)
    verified_evidence: list[str] = Field(default_factory=list)
    unverified_hypotheses: list[str] = Field(default_factory=list)
    missing_or_conflicting_evidence: dict[str, list[str]] = Field(default_factory=dict)

    investigation_status: str
    investigation_confidence: ConfidenceLevel
    confidence_rationale: str
    limitations: list[str] = Field(default_factory=list)

    final_findings: str
    recommended_next_steps: list[str] = Field(default_factory=list)
    llm_provider_used: str
    llm_status: str

    investigation_timestamp: str
    generated_at: str
    revision: int = 1
    is_test_data: bool = False


class InvestigationReportListResponse(BaseModel):
    reports: list[InvestigationReportRecord]
    total: int
