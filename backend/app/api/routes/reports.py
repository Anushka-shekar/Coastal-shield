from fastapi import APIRouter

from app.schemas.report import ReportListResponse
from app.services.report_service import list_reports

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("", response_model=ReportListResponse)
def read_reports() -> ReportListResponse:
    return list_reports()
