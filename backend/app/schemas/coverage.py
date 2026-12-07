from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import SampleMetadata

CoverageCategory = Literal[
    "satellite_observations",
    "ais_records",
    "historical_observations",
    "no_data",
    "unknown",
]


class DataCoverageZone(BaseModel):
    id: str
    name: str
    region: str
    macro_region: str
    region_tags: list[str] = Field(default_factory=list)
    coverage_type: CoverageCategory
    label: str
    south: float
    west: float
    north: float
    east: float
    notes: str
    data_label: str = "ILLUSTRATIVE SAMPLE"


class CoverageListResponse(BaseModel):
    items: list[DataCoverageZone]
    total: int
    metadata: SampleMetadata
