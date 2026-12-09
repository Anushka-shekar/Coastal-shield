from typing import Literal, Optional

from pydantic import BaseModel, Field

AisProviderId = Literal["aisstream", "digitraffic"]
CorrelationStatus = Literal[
    "MATCHED", "UNMATCHED", "AMBIGUOUS", "INSUFFICIENT_DATA"
]


class AisProviderStatus(BaseModel):
    provider_id: str
    name: str
    configured: bool
    requires_api_key: bool
    status: Literal["ready", "provider_not_configured"]
    coverage: str
    temporal_mode: str
    limitations: list[str]
    env_vars_required: list[str]


class AisProvidersResponse(BaseModel):
    default_provider: str
    providers: list[AisProviderStatus]


class AisVesselReport(BaseModel):
    mmsi: str
    vessel_name: Optional[str] = None
    vessel_type: Optional[str] = None
    imo: Optional[str] = None
    call_sign: Optional[str] = None
    latitude: float
    longitude: float
    speed_knots: Optional[float] = None
    course_deg: Optional[float] = None
    heading_deg: Optional[float] = None
    nav_status: Optional[str] = None
    ais_timestamp: str
    provider: str
    retrieved_at: str
    duplicate_count: int = 1


class AisFetchRequest(BaseModel):
    provider: AisProviderId = Field(
        default="digitraffic",
        description="Legitimate AIS provider identifier ('aisstream' or 'digitraffic')",
    )
    west: float = Field(..., ge=-180.0, le=180.0)
    south: float = Field(..., ge=-90.0, le=90.0)
    east: float = Field(..., ge=-180.0, le=180.0)
    north: float = Field(..., ge=-90.0, le=90.0)
    start_time: Optional[str] = Field(
        default=None,
        description="Optional UTC ISO-8601 filter window start",
    )
    end_time: Optional[str] = Field(
        default=None,
        description="Optional UTC ISO-8601 filter window end",
    )
    sample_seconds: float = Field(
        default=8.0,
        ge=2.0,
        le=25.0,
        description="Stream collection duration for WebSocket AIS providers",
    )


class AisFetchResponse(BaseModel):
    batch_id: str
    provider: str
    provider_name: str
    status: Literal["ok", "provider_not_configured", "error"]
    bbox: list[float]
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    retrieved_at: str
    total_raw_reports: int
    deduplicated_vessels: int
    vessels: list[AisVesselReport]
    error_detail: Optional[str] = None
    limitations_note: str


class AisBatchListResponse(BaseModel):
    batches: list[AisFetchResponse]
    total: int


class CorrelationParameters(BaseModel):
    max_distance_km: float = Field(default=5.0, ge=0.2, le=50.0)
    max_time_diff_minutes: float = Field(default=90.0, ge=1.0, le=1440.0)
    ambiguous_score_gap: float = Field(default=0.15, ge=0.01, le=0.5)
    use_dead_reckoning: bool = True
    bbox_padding_deg: float = Field(default=0.15, ge=0.0, le=2.0)


class CorrelationRequest(BaseModel):
    sar_job_id: str = Field(..., min_length=5, description="Completed Phase 4 SAR job ID")
    provider: AisProviderId = Field(default="digitraffic")
    ais_batch_id: Optional[str] = Field(
        default=None,
        description="Optional pre-fetched AIS batch ID instead of live fetch",
    )
    max_distance_km: float = Field(default=5.0, ge=0.2, le=50.0)
    max_time_diff_minutes: float = Field(default=90.0, ge=1.0, le=1440.0)
    ambiguous_score_gap: float = Field(default=0.15, ge=0.01, le=0.5)
    use_dead_reckoning: bool = True
    bbox_padding_deg: float = Field(default=0.15, ge=0.0, le=2.0)


class CandidateAisMatch(BaseModel):
    mmsi: str
    vessel_name: Optional[str] = None
    vessel_type: Optional[str] = None
    ais_latitude: float
    ais_longitude: float
    projected_latitude: Optional[float] = None
    projected_longitude: Optional[float] = None
    ais_timestamp: str
    raw_distance_km: float
    projected_distance_km: Optional[float] = None
    effective_distance_km: float
    time_diff_minutes: float
    estimated_movement_km: Optional[float] = None
    speed_knots: Optional[float] = None
    course_deg: Optional[float] = None
    spatial_score: float
    temporal_score: float
    combined_score: float


class CorrelatedSarTarget(BaseModel):
    detection_id: str
    scene_id: str
    sar_latitude: float
    sar_longitude: float
    sar_acquired_at: str
    peak_backscatter_db: float
    snr_sigma: float
    estimated_area_m2: float
    status: CorrelationStatus
    matched_mmsi: Optional[str] = None
    matched_vessel_name: Optional[str] = None
    matched_vessel_type: Optional[str] = None
    distance_km: Optional[float] = None
    projected_distance_km: Optional[float] = None
    time_diff_minutes: Optional[float] = None
    estimated_movement_km: Optional[float] = None
    confidence_score: Optional[float] = None
    explanation: str
    candidate_matches: list[CandidateAisMatch] = Field(default_factory=list)
    limitation_note: str


class CorrelationSummary(BaseModel):
    total_sar_detections: int
    matched: int
    unmatched: int
    ambiguous: int
    insufficient_data: int
    total_ais_vessels_considered: int
    ais_vessels_within_time_window: int


class CorrelationResult(BaseModel):
    correlation_id: str
    sar_job_id: str
    scene_id: str
    scene_acquired_at: str
    scene_bbox: list[float]
    ais_batch_id: Optional[str] = None
    ais_provider: str
    created_at: str
    parameters: CorrelationParameters
    scoring_formula: str
    summary: CorrelationSummary
    targets: list[CorrelatedSarTarget]
    ais_vessels: list[AisVesselReport]
    limitations: list[str]


class CorrelationHistoryResponse(BaseModel):
    correlations: list[CorrelationResult]
    total: int
