from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import SampleMetadata

InvestigationStatus = Literal[
    "Open",
    "In Review",
    "Pending Evidence",
    "Closed - Verified",
]

SeverityLevel = Literal["Critical", "High", "Moderate", "Low"]


class InvestigationCase(BaseModel):
    id: str
    title: str
    category: str
    region: str
    macro_region: str
    region_tags: list[str] = []
    related_vessel_id: str
    related_vessel_name: str
    status: InvestigationStatus
    severity: SeverityLevel
    assigned_unit: str
    created_at: datetime
    updated_at: datetime
    summary: str
    evidence_placeholders: list[str]
    next_phase_capability: str
    data_label: str = "SAMPLE DATA"


class InvestigationListResponse(BaseModel):
    items: list[InvestigationCase]
    total: int
    metadata: SampleMetadata
