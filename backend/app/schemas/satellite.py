from typing import Any, Optional

from pydantic import BaseModel, Field


class SatelliteAssetInfo(BaseModel):
    key: str
    title: str
    media_type: Optional[str] = None
    roles: list[str] = Field(default_factory=list)
    href: str
    requires_auth: bool
    access_note: str


class SatelliteObservation(BaseModel):
    id: str
    collection: str
    mission: str
    platform: str
    constellation: str
    product_type: Optional[str] = None
    processing_level: Optional[str] = None
    instrument_mode: Optional[str] = None
    polarizations: list[str] = Field(default_factory=list)
    orbit_state: Optional[str] = None
    relative_orbit: Optional[int] = None
    acquired_at: str
    start_datetime: Optional[str] = None
    end_datetime: Optional[str] = None
    bbox: list[float] = Field(default_factory=list)
    geometry: Optional[dict[str, Any]] = None
    preview_available: bool
    preview_url: Optional[str] = None
    source_thumbnail_url: Optional[str] = None
    preview_attribution: str
    assets: list[SatelliteAssetInfo] = Field(default_factory=list)
    data_source: str = "Copernicus Data Space Ecosystem (CDSE)"
    attribution: str = "Contains modified Copernicus Sentinel data"
    analysis_status: str = (
        "Real Catalogue Metadata Only — Vessel Detection Not Executed"
    )


class SatelliteSearchQuery(BaseModel):
    bbox: list[float]
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    limit: int


class SatelliteSearchResponse(BaseModel):
    source: str
    collection: str
    is_live_catalogue: bool = True
    query: SatelliteSearchQuery
    total_returned: int
    observations: list[SatelliteObservation]
    auth_note: str


class SatelliteHealthResponse(BaseModel):
    status: str
    provider: str
    stac_base_url: str
    collection: str
    collection_title: Optional[str] = None
    reachable: bool
    latency_ms: Optional[float] = None
    temporal_extent: list[Optional[str]] = Field(default_factory=list)
    oauth_credentials_configured: bool
    authentication_requirements: dict[str, str]
    error_detail: Optional[str] = None
