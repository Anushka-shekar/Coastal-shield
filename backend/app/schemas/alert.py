from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AlertStatus = Literal["NEW", "ACKNOWLEDGED", "RESOLVED", "DISMISSED"]
AlertActionType = Literal["ACKNOWLEDGE", "RESOLVE", "DISMISS", "MARK_READ"]
SeverityFilterLevel = Literal["LOW", "MEDIUM", "HIGH"]


class AlertAuditEntry(BaseModel):
    audit_id: str
    alert_id: str
    action: str
    actor: str
    note: str
    timestamp: str


class MaritimeAlertRecord(BaseModel):
    alert_id: str
    dedup_key: str
    anomaly_id: Optional[str] = None
    investigation_id: Optional[str] = None
    anomaly_category: str
    severity: str
    mmsi: Optional[str] = None
    vessel_name: Optional[str] = None
    latitude: float
    longitude: float
    detected_at: str
    created_at: str
    updated_at: str
    supporting_evidence: dict[str, Any] = Field(default_factory=dict)
    data_quality_status: str
    coverage_status: str
    investigation_status: str
    alert_status: AlertStatus
    is_read: bool
    summary: str
    advisory_note: str
    audit_trail: list[AlertAuditEntry] = Field(default_factory=list)
    is_test_data: bool = False


class AlertGenerateRequest(BaseModel):
    anomaly_id: Optional[str] = Field(
        default=None, description="Optional specific Phase 6 anomaly ID; omits to scan all eligible anomalies"
    )
    sar_job_id: Optional[str] = Field(default=None)


class AlertGenerateResponse(BaseModel):
    evaluated_anomalies: int
    new_alerts_created: int
    duplicate_alerts_skipped: int
    filtered_out_by_preferences: int
    alerts: list[MaritimeAlertRecord]
    email_dispatch_summary: str


class AlertActionRequest(BaseModel):
    action: AlertActionType
    actor: str = Field(default="duty-analyst", min_length=1, max_length=64)
    note: str = Field(default="", max_length=500)


class AlertListResponse(BaseModel):
    alerts: list[MaritimeAlertRecord]
    total: int
    unread_count: int


class AlertSummaryStats(BaseModel):
    total_alerts: int
    unread_count: int
    high_severity_count: int
    medium_severity_count: int
    low_severity_count: int
    new_count: int
    acknowledged_count: int
    resolved_count: int
    dismissed_count: int
    by_category: dict[str, int]
    recent_alerts: list[MaritimeAlertRecord]


class NotificationPreferenceConfig(BaseModel):
    enabled_categories: list[str]
    min_severity: SeverityFilterLevel = "LOW"
    require_adequate_coverage: bool = False
    in_app_enabled: bool = True
    email_enabled: bool = False
    email_recipients: list[str] = Field(default_factory=list)
    smtp_configured: bool = False
    smtp_status_note: str = ""
    updated_at: str


class NotificationPreferenceUpdate(BaseModel):
    enabled_categories: Optional[list[str]] = None
    min_severity: Optional[SeverityFilterLevel] = None
    require_adequate_coverage: Optional[bool] = None
    in_app_enabled: Optional[bool] = None
    email_enabled: Optional[bool] = None
    email_recipients: Optional[list[str]] = None


class NotificationDeliveryLogRecord(BaseModel):
    notification_id: str
    alert_id: str
    channel: Literal["IN_APP", "EMAIL"]
    status: Literal["DELIVERED", "SKIPPED", "UNAVAILABLE", "FAILED"]
    recipient: str
    title: str
    detail: str
    is_read: bool
    created_at: str


class NotificationHistoryResponse(BaseModel):
    notifications: list[NotificationDeliveryLogRecord]
    total: int
    unread_in_app_count: int
