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
    "SAR Satellite (Sample)",
    "AIS Terrestrial (Sample)",
    "Optical EO (Sample)",
    "Coastal Radar (Sample)",
]


class VesselObservation(BaseModel):
    id: str
    vessel_name: str
    mmsi: Optional[str] = None
    imo: Optional[str] = None
    flag: str
    vessel_type: str
    length_m: float
    latitude: float
    longitude: float
    region: str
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
    metadata: SampleMetadata
