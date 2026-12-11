from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.security import record_audit_log, verify_api_access
from app.schemas.anomaly import (
    AnomalyAnalysisRequest,
    AnomalyAnalysisResponse,
    AnomalyCategory,
    AnomalyHistoryResponse,
    AnomalyListResponse,
    AnomalyRecord,
    AnomalySummaryStats,
    EvaluationStatus,
    SeverityLevel,
)
from app.services.anomaly_service import (
    get_anomaly_detail,
    get_anomaly_summary,
    list_anomalies,
    list_anomaly_runs,
    run_anomaly_analysis,
)

router = APIRouter(prefix="/anomalies", tags=["Phase 6 Anomaly Detection"])


@router.get("/summary", response_model=AnomalySummaryStats)
def anomaly_summary() -> AnomalySummaryStats:
    """Retrieve aggregate severity counts, category distribution, and recent anomalies."""
    return get_anomaly_summary(include_test_data=False)


@router.post("/analyze", response_model=AnomalyAnalysisResponse)
def analyze_anomalies(
    request: AnomalyAnalysisRequest,
    actor: str = Depends(verify_api_access),
) -> AnomalyAnalysisResponse:
    """Run deterministic Phase 6 anomaly detection on persisted SAR, AIS, and Correlation records."""
    res = run_anomaly_analysis(request)
    record_audit_log(
        action="RUN_ANOMALY_ANALYSIS",
        resource=res.run.run_id,
        outcome="SUCCESS",
        actor=actor,
        detail=f"sar_job={request.sar_job_id}, findings={res.run.total_anomalies_detected}",
    )
    return res


@router.get("", response_model=AnomalyListResponse)
def get_all_anomalies(
    category: Optional[AnomalyCategory] = Query(default=None),
    severity: Optional[SeverityLevel] = Query(default=None),
    evaluation_status: Optional[EvaluationStatus] = Query(default=None),
    sar_job_id: Optional[str] = Query(default=None),
    mmsi: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=250, ge=1, le=1000),
) -> AnomalyListResponse:
    """Retrieve stored anomalies with optional filters (excludes isolated test data)."""
    return list_anomalies(
        category=category,
        severity=severity,
        evaluation_status=evaluation_status,
        sar_job_id=sar_job_id,
        mmsi=mmsi,
        search=search,
        include_test_data=False,
        limit=limit,
    )


@router.get("/category/{category}", response_model=AnomalyListResponse)
def get_anomalies_by_category(category: AnomalyCategory) -> AnomalyListResponse:
    """Retrieve anomalies filtered by category."""
    return list_anomalies(category=category, include_test_data=False)


@router.get("/severity/{severity}", response_model=AnomalyListResponse)
def get_anomalies_by_severity(severity: SeverityLevel) -> AnomalyListResponse:
    """Retrieve anomalies filtered by severity."""
    return list_anomalies(severity=severity, include_test_data=False)


@router.get("/sar-job/{sar_job_id}", response_model=AnomalyListResponse)
def get_anomalies_by_sar_job(sar_job_id: str) -> AnomalyListResponse:
    """Retrieve anomalies linked to a specific Phase 4 SAR job ID."""
    return list_anomalies(sar_job_id=sar_job_id, include_test_data=False)


@router.get("/history", response_model=AnomalyHistoryResponse)
def get_anomaly_history(
    sar_job_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> AnomalyHistoryResponse:
    """Retrieve historical deterministic anomaly analysis execution runs."""
    runs = list_anomaly_runs(sar_job_id=sar_job_id, include_test_data=False, limit=limit)
    return AnomalyHistoryResponse(runs=runs, total=len(runs))


@router.get("/{anomaly_id}", response_model=AnomalyRecord)
def get_anomaly_by_id(anomaly_id: str) -> AnomalyRecord:
    """Retrieve detailed evidence, rationale, thresholds, and timestamps for one anomaly."""
    return get_anomaly_detail(anomaly_id)
