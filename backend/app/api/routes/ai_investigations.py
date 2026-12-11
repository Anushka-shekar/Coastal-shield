from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.security import record_audit_log, verify_api_access
from app.schemas.ai_investigation import (
    AiInvestigationListResponse,
    AiInvestigationRequest,
    AiInvestigationResult,
    AiInvestigationSummaryResponse,
    LlmProviderStatus,
)
from app.services.ai_investigation_orchestrator import (
    get_ai_investigation_detail,
    get_ai_investigation_summary,
    list_ai_investigations,
    run_ai_investigation,
)
from app.services.llm_provider_service import resolve_llm_provider_status

router = APIRouter(prefix="/ai-investigations", tags=["Phase 7 Multi-Agent AI Investigations"])


@router.get("/llm-status", response_model=LlmProviderStatus)
def get_llm_provider_status() -> LlmProviderStatus:
    """Report active OpenAI-compatible, Gemini, or Ollama configuration without exposing keys."""
    return resolve_llm_provider_status()


@router.get("/summary", response_model=AiInvestigationSummaryResponse)
def ai_investigation_summary() -> AiInvestigationSummaryResponse:
    """Retrieve investigation center KPI counts, LLM status, and recent investigation history."""
    return get_ai_investigation_summary(include_test_data=False)


@router.post("/run", response_model=AiInvestigationResult)
def trigger_ai_investigation(
    request: AiInvestigationRequest,
    actor: str = Depends(verify_api_access),
) -> AiInvestigationResult:
    """Orchestrate the 6-agent LangGraph investigation workflow on a Phase 6 anomaly, MMSI, or SAR detection."""
    res = run_ai_investigation(request)
    record_audit_log(
        action="RUN_AI_INVESTIGATION",
        resource=res.investigation_id,
        outcome="SUCCESS",
        actor=actor,
        detail=f"trigger={res.trigger_type}, status={res.status}",
    )
    return res


@router.get("", response_model=AiInvestigationListResponse)
def get_ai_investigations(
    status: Optional[str] = Query(default=None),
    requires_review: Optional[bool] = Query(default=None),
    mmsi: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> AiInvestigationListResponse:
    """List persisted multi-agent investigations with optional filters."""
    return list_ai_investigations(
        status=status,
        requires_review=requires_review,
        mmsi=mmsi,
        search=search,
        include_test_data=False,
        limit=limit,
    )


@router.get("/{investigation_id}", response_model=AiInvestigationResult)
def get_ai_investigation_by_id(investigation_id: str) -> AiInvestigationResult:
    """Retrieve complete agent timeline, verified/unverified/missing/contradictory evidence, and final report."""
    return get_ai_investigation_detail(investigation_id)
