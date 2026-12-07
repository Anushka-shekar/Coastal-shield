from pydantic import BaseModel

from app.schemas.common import SampleMetadata
from app.schemas.environment import EnvironmentalIndicator
from app.schemas.investigation import InvestigationCase
from app.schemas.vessel import VesselObservation


class DashboardStatCard(BaseModel):
    key: str
    label: str
    value: str
    delta_label: str
    status_tone: str
    data_label: str = "SAMPLE DATA"


class ActivityPoint(BaseModel):
    time_label: str
    ais_correlated: int
    uncorrelated_detections: int
    environmental_flags: int


class DashboardSummaryResponse(BaseModel):
    stats: list[DashboardStatCard]
    recent_observations: list[VesselObservation]
    investigation_overview: list[InvestigationCase]
    activity_series: list[ActivityPoint]
    environmental_indicators: list[EnvironmentalIndicator]
    metadata: SampleMetadata
