from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import SampleMetadata

ReportStatus = Literal["Sample Draft", "Sample Approved", "Archived Sample"]


class IntelligenceReport(BaseModel):
    id: str
    title: str
    case_id: str
    region: str
    classification: str
    status: ReportStatus
    author_placeholder: str
    created_at: datetime
    executive_summary: str
    key_findings: list[str]
    data_sources_used: list[str]
    data_label: str = "SAMPLE DATA"


class ReportListResponse(BaseModel):
    items: list[IntelligenceReport]
    total: int
    metadata: SampleMetadata
