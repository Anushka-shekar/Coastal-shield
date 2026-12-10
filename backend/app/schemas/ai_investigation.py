from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

InvestigationStatus = Literal[
    "CREATED",
    "IN_PROGRESS",
    "EVIDENCE_COLLECTION",
    "VERIFICATION",
    "COMPLETED",
    "INSUFFICIENT_EVIDENCE",
    "FAILED",
]

ConfidenceLevel = Literal["LOW", "MEDIUM", "HIGH"]
AgentRunStatus = Literal["completed", "partial", "insufficient_data", "failed"]


class LlmProviderStatus(BaseModel):
    configured: bool
    provider: str
    model: Optional[str] = None
    status: Literal["ready", "unavailable"]
    note: str


class AgentTimelineStep(BaseModel):
    step_order: int
    agent_id: str
    agent_name: str
    workflow_state: InvestigationStatus
    status: AgentRunStatus
    started_at: str
    completed_at: str
    duration_ms: float
    summary: str


class AgentFinding(BaseModel):
    agent_id: str
    agent_name: str
    role: str
    status: AgentRunStatus
    summary: str
    key_observations: list[str] = Field(default_factory=list)
    data_gaps: list[str] = Field(default_factory=list)
    evidence_refs: list[str] = Field(default_factory=list)
    structured_data: dict[str, Any] = Field(default_factory=dict)


class AiInvestigationRequest(BaseModel):
    anomaly_id: Optional[str] = Field(
        default=None, description="Phase 6 anomaly ID to investigate"
    )
    correlation_id: Optional[str] = Field(
        default=None, description="Phase 5 SAR-AIS correlation ID to investigate"
    )
    mmsi: Optional[str] = Field(
        default=None, description="Vessel MMSI from AIS or anomaly records"
    )
    sar_job_id: Optional[str] = Field(
        default=None, description="Optional Phase 4 SAR job ID context"
    )
    sar_detection_id: Optional[str] = Field(
        default=None, description="Optional SAR target candidate ID (e.g. DET-021)"
    )
    force_reinvestigate: bool = Field(
        default=False,
        description="When false, returns/refreshes existing canonical investigation for the same inputs",
    )


class AiInvestigationResult(BaseModel):
    investigation_id: str
    dedup_key: str
    trigger_type: Literal["ANOMALY", "VESSEL_MMSI", "SAR_DETECTION", "SAR_AIS_CASE"]
    related_anomaly_id: Optional[str] = None
    related_sar_job_id: Optional[str] = None
    related_scene_id: Optional[str] = None
    related_correlation_id: Optional[str] = None
    related_sar_detection_ids: list[str] = Field(default_factory=list)
    mmsi: Optional[str] = None
    vessel_name: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    created_at: str
    updated_at: str
    investigation_count: int = 1
    status: InvestigationStatus
    requires_review: bool
    overall_confidence: ConfidenceLevel
    confidence_rationale: str
    llm_provider_used: str
    llm_status: Literal["used", "unavailable_fallback"]
    llm_note: str
    agent_timeline: list[AgentTimelineStep] = Field(default_factory=list)
    agent_findings: list[AgentFinding] = Field(default_factory=list)
    verified_observations: list[str] = Field(default_factory=list)
    unverified_claims: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    contradictory_evidence: list[str] = Field(default_factory=list)
    final_explanation: str
    recommended_next_steps: list[str] = Field(default_factory=list)
    satellite_references: list[dict[str, Any]] = Field(default_factory=list)
    ais_references: list[dict[str, Any]] = Field(default_factory=list)
    is_test_data: bool = False


class AiInvestigationListResponse(BaseModel):
    investigations: list[AiInvestigationResult]
    total: int


class AiInvestigationSummaryResponse(BaseModel):
    total_investigations: int
    active_investigations: int
    completed_investigations: int
    requiring_review_count: int
    insufficient_evidence_count: int
    llm_status: LlmProviderStatus
    recent_investigations: list[AiInvestigationResult]
