from typing import Optional

from app.schemas.investigation import InvestigationListResponse
from app.services.sample_data import (
    SAMPLE_INVESTIGATIONS,
    get_sample_metadata,
    matches_region,
)


def list_investigations(
    status: Optional[str] = None,
    severity: Optional[str] = None,
    region: Optional[str] = None,
) -> InvestigationListResponse:
    filtered = SAMPLE_INVESTIGATIONS

    if status and status != "All Statuses":
        filtered = [c for c in filtered if c.status == status]
    if severity and severity != "All Severities":
        filtered = [c for c in filtered if c.severity == severity]
    if region and region not in ("All Regions", "Global View"):
        filtered = [c for c in filtered if matches_region(c, region)]

    return InvestigationListResponse(
        items=filtered,
        total=len(filtered),
        metadata=get_sample_metadata(),
    )
