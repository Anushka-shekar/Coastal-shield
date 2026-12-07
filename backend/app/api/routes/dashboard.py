from typing import Optional

from fastapi import APIRouter, Query

from app.schemas.dashboard import DashboardSummaryResponse
from app.services.dashboard_service import get_dashboard_summary

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def read_dashboard_summary(
    region: Optional[str] = Query(default=None),
) -> DashboardSummaryResponse:
    return get_dashboard_summary(region=region)
