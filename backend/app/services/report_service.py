from app.schemas.report import ReportListResponse
from app.services.sample_data import SAMPLE_REPORTS, get_sample_metadata


def list_reports() -> ReportListResponse:
    return ReportListResponse(
        items=SAMPLE_REPORTS,
        total=len(SAMPLE_REPORTS),
        metadata=get_sample_metadata(),
    )
