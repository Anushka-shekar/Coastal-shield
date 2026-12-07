from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import SampleMetadata

AlertSeverity = Literal["Critical", "High", "Moderate", "Advisory"]
AlertStatus = Literal[
    "Active Sample Alert",
    "Monitoring",
    "Resolved (Sample)",
]


class EnvironmentalAlert(BaseModel):
    id: str
    title: str
    indicator_type: str
    coastal_zone: str
    region: str
    macro_region: str
    region_tags: list[str] = []
    latitude: float
    longitude: float
    severity: AlertSeverity
    status: AlertStatus
    detection_source: str
    estimated_area_km2: float
    detected_at: datetime
    summary: str
    recommended_actions: list[str]
    data_label: str = "SAMPLE DATA"


class EnvironmentalIndicator(BaseModel):
    id: str
    label: str
    value: str
    unit: str
    trend: str
    status: str
    data_label: str = "SAMPLE DATA"


class EnvironmentAlertsResponse(BaseModel):
    items: list[EnvironmentalAlert]
    indicators: list[EnvironmentalIndicator]
    total: int
    metadata: SampleMetadata
