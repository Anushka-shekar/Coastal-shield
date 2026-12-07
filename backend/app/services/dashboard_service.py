from app.schemas.dashboard import DashboardSummaryResponse
from app.services.sample_data import (
    SAMPLE_ACTIVITY_SERIES,
    SAMPLE_DASHBOARD_STATS,
    SAMPLE_ENV_INDICATORS,
    SAMPLE_INVESTIGATIONS,
    SAMPLE_VESSELS,
    get_sample_metadata,
)


def get_dashboard_summary() -> DashboardSummaryResponse:
    return DashboardSummaryResponse(
        stats=SAMPLE_DASHBOARD_STATS,
        recent_observations=SAMPLE_VESSELS[:6],
        investigation_overview=SAMPLE_INVESTIGATIONS[:4],
        activity_series=SAMPLE_ACTIVITY_SERIES,
        environmental_indicators=SAMPLE_ENV_INDICATORS,
        metadata=get_sample_metadata(),
    )
