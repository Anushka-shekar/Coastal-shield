from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.security import verify_api_access
from app.schemas.alert import (
    AlertActionRequest,
    AlertGenerateRequest,
    AlertGenerateResponse,
    AlertListResponse,
    AlertSummaryStats,
    MaritimeAlertRecord,
    NotificationHistoryResponse,
    NotificationPreferenceConfig,
    NotificationPreferenceUpdate,
)
from app.services.alert_service import (
    apply_alert_action,
    evaluate_and_generate_alerts,
    get_alert_summary,
    get_notification_preferences,
    list_alerts,
    list_notification_history,
    mark_all_notifications_read,
    update_notification_preferences,
)

router = APIRouter(prefix="/alerts", tags=["Phase 8 Alerts & Notifications"])


@router.get("/summary", response_model=AlertSummaryStats)
def alert_summary() -> AlertSummaryStats:
    return get_alert_summary(include_test_data=False)


@router.get("", response_model=AlertListResponse)
def get_alerts(
    severity: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    alert_status: Optional[str] = Query(default=None),
    investigation_status: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
) -> AlertListResponse:
    return list_alerts(
        severity=severity,
        category=category,
        alert_status=alert_status,
        investigation_status=investigation_status,
        date_from=date_from,
        date_to=date_to,
        search=search,
        include_test_data=False,
        limit=limit,
    )


@router.post("/evaluate", response_model=AlertGenerateResponse)
def evaluate_alerts_from_anomalies(
    request: AlertGenerateRequest,
    _actor: str = Depends(verify_api_access),
) -> AlertGenerateResponse:
    """Evaluate persisted Phase 6 anomalies against notification preferences and generate deduplicated alerts."""
    return evaluate_and_generate_alerts(request, include_test_data=False)


@router.post("/{alert_id}/action", response_model=MaritimeAlertRecord)
def transition_alert_status(
    alert_id: str,
    request: AlertActionRequest,
    _actor: str = Depends(verify_api_access),
) -> MaritimeAlertRecord:
    """Acknowledge, resolve, dismiss, or mark read with an immutable audit trail entry."""
    return apply_alert_action(alert_id, request)


@router.get("/preferences", response_model=NotificationPreferenceConfig)
def read_notification_preferences() -> NotificationPreferenceConfig:
    return get_notification_preferences()


@router.put("/preferences", response_model=NotificationPreferenceConfig)
def save_notification_preferences(
    update: NotificationPreferenceUpdate,
    _actor: str = Depends(verify_api_access),
) -> NotificationPreferenceConfig:
    return update_notification_preferences(update)


@router.get("/notifications/history", response_model=NotificationHistoryResponse)
def read_notification_history(
    limit: int = Query(default=100, ge=1, le=300),
) -> NotificationHistoryResponse:
    return list_notification_history(include_test_data=False, limit=limit)


@router.post("/notifications/mark-read")
def mark_notifications_read(
    _actor: str = Depends(verify_api_access),
) -> dict[str, int]:
    count = mark_all_notifications_read(include_test_data=False)
    return {"marked_read_count": count}
