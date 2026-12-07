from typing import Optional

from fastapi import APIRouter, Query

from app.schemas.investigation import InvestigationListResponse
from app.services.investigation_service import list_investigations

router = APIRouter(prefix="/investigations", tags=["Investigations"])


@router.get("", response_model=InvestigationListResponse)
def read_investigations(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
) -> InvestigationListResponse:
    return list_investigations(status=status, severity=severity, region=region)
