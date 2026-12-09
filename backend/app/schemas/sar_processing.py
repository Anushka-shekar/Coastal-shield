from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


FailureReason = Literal[
    "missing_credentials",
    "invalid_credentials",
    "expired_token",
    "access_denied",
    "product_unavailable",
    "cog_asset_unavailable",
    "download_failure",
    "invalid_raster",
    "unsupported_polarization",
    "pipeline_error",
]


class SarProcessingRequest(BaseModel):
    scene_id: str = Field(..., min_length=5, description="CDSE Sentinel-1 STAC item ID")
    polarization: Literal["VV", "VH"] = Field(
        default="VV", description="Target polarization band (VV or VH)"
    )
    threshold_sigma: float = Field(
        default=5.5,
        ge=2.0,
        le=15.0,
        description="CFAR detection threshold in local clutter standard deviations",
    )
    guard_radius: int = Field(
        default=4,
        ge=1,
        le=20,
        description="CFAR guard window half-width in pixels",
    )
    training_radius: int = Field(
        default=14,
        ge=4,
        le=50,
        description="CFAR outer training ring half-width in pixels",
    )
    min_target_pixels: int = Field(
        default=3, ge=1, le=200, description="Minimum connected pixels per candidate"
    )
    max_target_pixels: int = Field(
        default=450, ge=10, le=5000, description="Maximum connected pixels per candidate"
    )
    land_mask_enabled: bool = Field(
        default=True,
        description="Apply large-region backscatter land/coastal clutter masking",
    )


class PipelineStageStatus(BaseModel):
    key: str
    label: str
    status: Literal["pending", "running", "completed", "failed", "skipped"]
    detail: Optional[str] = None
    timestamp: Optional[str] = None


class SarRasterMetadata(BaseModel):
    filename: str
    polarization: str
    crs: str
    width: int
    height: int
    overview_width: int
    overview_height: int
    approx_pixel_spacing_m: float
    bounds_wgs84: list[float]
    nodata_value: Optional[float] = None
    dtype: Optional[str] = None
    valid_pixel_ratio: Optional[float] = None
    radiometric_calibration: str
    retrieval_method: str
    bytes_on_disk: int


class RadarTargetCandidate(BaseModel):
    detection_id: str
    scene_id: str
    classification_label: str = "Radar Target Candidate (Potential Vessel Detection)"
    polarization: str
    pixel_x: float
    pixel_y: float
    pixel_bbox: list[int]
    overview_dimensions: list[int]
    latitude: float
    longitude: float
    geo_bbox: list[float]
    inside_scene_footprint: bool
    pixel_area: int
    estimated_area_m2: float
    peak_intensity_linear: float
    mean_intensity_linear: float
    peak_backscatter_db: float
    local_clutter_mean_db: float
    snr_sigma: float
    algorithm: str = "2D CA-CFAR"
    parameters: dict[str, Any]
    processed_at: str
    notes: str = (
        "Unconfirmed radar target candidate. Vessel identity, MMSI, IMO, speed, and heading are not inferred."
    )


class SarProcessingJob(BaseModel):
    job_id: str
    scene_id: str
    polarization: str
    status: Literal["queued", "running", "completed", "failed"]
    progress_percent: int
    current_stage: str
    stages: list[PipelineStageStatus]
    created_at: str
    updated_at: str
    scene_acquired_at: Optional[str] = None
    completed_at: Optional[str] = None
    failure_reason: Optional[FailureReason] = None
    error_message: Optional[str] = None
    auth_required_reason: Optional[str] = None
    raster_metadata: Optional[SarRasterMetadata] = None
    detections_count: int = 0
    original_image_url: Optional[str] = None
    processed_image_url: Optional[str] = None
    geojson_url: Optional[str] = None
    parameters: dict[str, Any] = Field(default_factory=dict)


class SarJobListResponse(BaseModel):
    jobs: list[SarProcessingJob]
    total: int


class SarDetectionsResponse(BaseModel):
    job_id: str
    scene_id: str
    status: str
    detections_count: int
    detections: list[RadarTargetCandidate]
    notice: str = (
        "Candidate detections represent bright radar returns above local sea clutter. "
        "Confirming vessel identity requires AIS correlation or analyst review."
    )
