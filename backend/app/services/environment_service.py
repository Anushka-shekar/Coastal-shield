from typing import Optional

from app.schemas.environment import EnvironmentAlertsResponse
from app.services.sample_data import (
    SAMPLE_ENV_ALERTS,
    SAMPLE_ENV_INDICATORS,
    get_sample_metadata,
)


def list_environment_alerts(
    severity: Optional[str] = None,
    region: Optional[str] = None,
) -> EnvironmentAlertsResponse:
    filtered = SAMPLE_ENV_ALERTS

    if severity and severity != "All Severities":
        filtered = [a for a in filtered if a.severity == severity]
    if region and region != "All Regions":
        filtered = [a for a in filtered if a.region == region]

    return EnvironmentAlertsResponse(
        items=filtered,
        indicators=SAMPLE_ENV_INDICATORS,
        total=len(filtered),
        metadata=get_sample_metadata(),
    )
