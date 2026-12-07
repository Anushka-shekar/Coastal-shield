from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.common import SampleMetadata

VesselStatus = Literal[
    "AIS Correlated",
    "Uncorrelated / Dark",
    "Under Investigation",
    "Anchored / Nominal",
]

ObservationSource = Literal[
    "Sentinel-1 SAR (Sample)",
    "AIS Terrestrial (Sample)",
    "Optical EO (Sample)",
    "Coastal Radar (Sample)",
]


class VesselObservation(BaseModel):
    id: str
    vessel_name: Optional[str] = None
    mmsi: Optional[str] = None
    imo: Optional[str] = None
    flag: str
    vessel_type: str
    length_m: float
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    region: str
    macro_region: str
    region_tags: list[str] = Field(default_factory=list)
    speed_knots: float
    heading_deg: int
    source: ObservationSource
    status: VesselStatus
    confidence_score: float = Field(ge=0.0, le=1.0)
    observed_at: datetime
    notes: str
    data_label: str = "SAMPLE DATA"


class VesselListResponse(BaseModel):
    items: list[VesselObservation]
    total: int
    regions: list[str]
    macro_regions: list[str]
    metadata: SampleMetadata
