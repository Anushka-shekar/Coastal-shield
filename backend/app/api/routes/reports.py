from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response

from app.core.security import verify_api_access
from app.schemas.investigation_report import (
    InvestigationReportGenerateRequest,
    InvestigationReportListResponse,
    InvestigationReportRecord,
)
from app.schemas.report import ReportListResponse
from app.services.investigation_report_service import (
    generate_investigation_report,
    get_investigation_report_detail,
    list_investigation_reports,
    render_report_pdf_bytes,
)
from app.services.report_service import list_reports

router = APIRouter(prefix="/reports", tags=["Reports & Investigation PDF Export"])


@router.get("", response_model=ReportListResponse)
def read_reports() -> ReportListResponse:
    """Phase 1-3 sample intelligence report summaries (preserved)."""
    return list_reports()


@router.post("/investigations/generate", response_model=InvestigationReportRecord)
def create_investigation_report(
    request: InvestigationReportGenerateRequest,
    _actor: str = Depends(verify_api_access),
) -> InvestigationReportRecord:
    """Generate and persist a complete evidence-based Phase 8 investigation report."""
    return generate_investigation_report(request, is_test_data=False)


@router.get("/investigations", response_model=InvestigationReportListResponse)
def get_investigation_reports(
    investigation_id: Optional[str] = Query(default=None),
    mmsi: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> InvestigationReportListResponse:
    """List and search generated evidence-based investigation reports."""
    return list_investigation_reports(
        investigation_id=investigation_id,
        mmsi=mmsi,
        search=search,
        include_test_data=False,
        limit=limit,
    )


@router.get("/investigations/{report_id}", response_model=InvestigationReportRecord)
def read_investigation_report(report_id: str) -> InvestigationReportRecord:
    return get_investigation_report_detail(report_id)


@router.get("/investigations/{report_id}/pdf")
def download_investigation_report_pdf(report_id: str) -> Response:
    """Download a structured evidence-based investigation report as a genuine PDF."""
    report = get_investigation_report_detail(report_id)
    try:
        pdf_bytes = render_report_pdf_bytes(report)
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Failed to render PDF report: {exc.__class__.__name__}"
        ) from exc
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="coastalshield-report-{report.report_id}.pdf"'
        },
    )
