from typing import Optional

from app.schemas.investigation import InvestigationListResponse
from app.services.sample_data import SAMPLE_INVESTIGATIONS, get_sample_metadata


def list_investigations(
    status: Optional[str] = None,
    severity: Optional[str] = None,
) -> InvestigationListResponse:
    filtered = SAMPLE_INVESTIGATIONS

    if status and status != "All Statuses":
        filtered = [c for c in filtered if c.status == status]
    if severity and severity != "All Severities":
        filtered = [c for c in filtered if c.severity == severity]

    return InvestigationListResponse(
        items=filtered,
        total=len(filtered),
        metadata=get_sample_metadata(),
    )
