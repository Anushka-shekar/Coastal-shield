from typing import Optional

from fastapi import APIRouter, Query

from app.schemas.environment import EnvironmentAlertsResponse
from app.services.environment_service import list_environment_alerts

router = APIRouter(prefix="/environment", tags=["Environmental Monitoring"])


@router.get("/alerts", response_model=EnvironmentAlertsResponse)
def read_environment_alerts(
    severity: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
) -> EnvironmentAlertsResponse:
    return list_environment_alerts(severity=severity, region=region)
