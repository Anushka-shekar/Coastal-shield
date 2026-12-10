from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AnomalyCategory = Literal[
    "AIS_GAP",
    "DARK_VESSEL_CANDIDATE",
    "ROUTE_DEVIATION",
    "SPEED_ANOMALY",
    "LOITERING",
    "UNUSUAL_STOP",
    "SAR_AIS_INCONSISTENCY",
    "POSSIBLE_RENDEZVOUS",
]

SeverityLevel = Literal["LOW", "MEDIUM", "HIGH"]
ConfidenceLevel = Literal["LOW", "MEDIUM", "HIGH"]

EvaluationStatus = Literal[
    "ANOMALY_DETECTED",
    "NO_ANOMALY_DETECTED",
    "INSUFFICIENT_DATA",
    "PROVIDER_COVERAGE_MISMATCH",
    "STALE_DATA",
    "PENDING_ANALYSIS",
    "ANALYSIS_FAILED",
]


class AnomalyDetectionParameters(BaseModel):
    """Configurable deterministic thresholds for all 8 Phase 6 rule families."""

    ais_gap_minutes: float = Field(default=180.0, ge=15.0, le=2880.0)
    dark_vessel_min_snr_sigma: float = Field(default=6.5, ge=2.0, le=20.0)
    dark_vessel_min_area_m2: float = Field(default=250.0, ge=10.0, le=50000.0)
    inconsistency_residual_km: float = Field(default=3.0, ge=0.5, le=25.0)
    max_plausible_speed_knots: float = Field(default=45.0, ge=10.0, le=100.0)
    speed_jump_knots: float = Field(default=15.0, ge=3.0, le=60.0)
    loitering_max_radius_km: float = Field(default=3.0, ge=0.2, le=20.0)
    loitering_min_hours: float = Field(default=2.0, ge=0.5, le=72.0)
    unusual_stop_min_minutes: float = Field(default=60.0, ge=15.0, le=1440.0)
    route_deviation_deg: float = Field(default=65.0, ge=15.0, le=175.0)
    route_deviation_min_km: float = Field(default=3.0, ge=0.5, le=50.0)
    rendezvous_max_distance_km: float = Field(default=1.0, ge=0.05, le=10.0)
    rendezvous_min_minutes: float = Field(default=30.0, ge=5.0, le=720.0)
    rendezvous_max_speed_knots: float = Field(default=5.0, ge=0.5, le=15.0)
    max_ais_age_minutes: float = Field(default=120.0, ge=5.0, le=1440.0)


class CategoryEvaluationOutcome(BaseModel):
    category: AnomalyCategory
    evaluation_status: EvaluationStatus
    anomalies_found: int = 0
    evaluated_records: int = 0
    reason: str
    data_requirement: str


class AnomalyRecord(BaseModel):
    anomaly_id: str
    dedup_key: str
    category: AnomalyCategory
    mmsi: Optional[str] = None
    secondary_mmsi: Optional[str] = None
    vessel_name: Optional[str] = None
    sar_job_id: Optional[str] = None
    scene_id: Optional[str] = None
    sar_detection_id: Optional[str] = None
    correlation_id: Optional[str] = None
    ais_batch_id: Optional[str] = None
    latitude: float
    longitude: float
    first_observed_at: str
    last_observed_at: str
    detected_at: str
    last_analyzed_at: str
    analysis_count: int = 1
    severity: SeverityLevel
    confidence_level: ConfidenceLevel
    confidence_rationale: str
    evaluation_status: EvaluationStatus
    rule_name: str
    rule_version: str
    threshold_used: dict[str, Any]
    evidence: dict[str, Any]
    data_source: str
    data_freshness: str
    explanation: str
    run_id: str
    is_test_data: bool = False


class AnomalyAnalysisRequest(BaseModel):
    sar_job_id: Optional[str] = Field(
        default=None, description="Phase 4 SAR processing job ID to analyze"
    )
    correlation_id: Optional[str] = Field(
        default=None, description="Phase 5 SAR-AIS correlation ID (auto-resolved if omitted)"
    )
    ais_batch_ids: list[str] = Field(
        default_factory=list,
        description="Optional explicit Phase 5 AIS batch IDs to assemble vessel tracks",
    )
    include_stored_ais_history: bool = Field(
        default=True,
        description="Load matching historical stored AIS snapshots when evaluating multi-timestamp tracks",
    )
    expected_route_waypoints: list[list[float]] = Field(
        default_factory=list,
        description="Optional [lon, lat] waypoints if an explicit expected route corridor exists",
    )
    parameters: AnomalyDetectionParameters = Field(default_factory=AnomalyDetectionParameters)


class AnomalyAnalysisRunSummary(BaseModel):
    run_id: str
    created_at: str
    rule_version: str
    sar_job_id: Optional[str] = None
    scene_id: Optional[str] = None
    correlation_id: Optional[str] = None
    ais_batch_ids: list[str] = Field(default_factory=list)
    provider: Optional[str] = None
    evaluation_status: EvaluationStatus
    total_anomalies_detected: int
    new_anomalies_stored: int
    duplicate_anomalies_skipped: int
    summary_text: str
    category_outcomes: list[CategoryEvaluationOutcome]
    parameters: AnomalyDetectionParameters
    is_test_data: bool = False


class AnomalyAnalysisResponse(BaseModel):
    run: AnomalyAnalysisRunSummary
    anomalies: list[AnomalyRecord]


class AnomalyListResponse(BaseModel):
    anomalies: list[AnomalyRecord]
    total: int
    filtered_by: dict[str, Optional[str]] = Field(default_factory=dict)


class AnomalyHistoryResponse(BaseModel):
    runs: list[AnomalyAnalysisRunSummary]
    total: int


class CategoryCountItem(BaseModel):
    category: AnomalyCategory
    count: int


class AnomalySummaryStats(BaseModel):
    total_anomalies: int
    high_severity_count: int
    medium_severity_count: int
    low_severity_count: int
    total_analysis_runs: int
    latest_run_at: Optional[str] = None
    by_category: list[CategoryCountItem]
    by_evaluation_status: dict[str, int]
    recent_anomalies: list[AnomalyRecord]
