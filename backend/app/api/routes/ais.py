from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.schemas.ais import (
    AisBatchListResponse,
    AisFetchRequest,
    AisFetchResponse,
    AisProvidersResponse,
    AisVesselReport,
    CorrelationHistoryResponse,
    CorrelationRequest,
    CorrelationResult,
)
from app.services.ais_correlation_service import run_sar_ais_correlation
from app.services.ais_provider_service import (
    fetch_ais_positions,
    get_ais_providers_status,
)
from app.services.ais_storage import (
    list_ais_batches,
    list_correlations,
    load_ais_batch,
    load_correlation,
)

router = APIRouter(prefix="/ais", tags=["AIS & SAR Correlation"])


@router.get("/providers", response_model=AisProvidersResponse)
async def ais_providers_status() -> AisProvidersResponse:
    """List supported AIS providers and live credential configuration state."""
    return get_ais_providers_status()


@router.post("/fetch", response_model=AisFetchResponse)
async def fetch_ais_data(request: AisFetchRequest) -> AisFetchResponse:
    """Fetch live AIS vessel positions for a geographical bounding box from a configured provider."""
    return await fetch_ais_positions(request)


@router.get("/batches", response_model=AisBatchListResponse)
async def get_ais_batches() -> AisBatchListResponse:
    batches = list_ais_batches()
    return AisBatchListResponse(batches=batches, total=len(batches))


@router.get("/vessels", response_model=list[AisVesselReport])
async def list_ais_vessels(
    batch_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
) -> list[AisVesselReport]:
    """List AIS vessel reports from a specific batch or the most recent stored batch."""
    if batch_id:
        batch = load_ais_batch(batch_id)
        if batch is None:
            raise HTTPException(status_code=404, detail=f"AIS batch '{batch_id}' not found.")
        vessels = batch.vessels
    else:
        batches = list_ais_batches()
        vessels = batches[0].vessels if batches else []

    if search and search.strip():
        q = search.strip().lower()
        vessels = [
            v
            for v in vessels
            if q in v.mmsi.lower()
            or (v.vessel_name and q in v.vessel_name.lower())
            or (v.vessel_type and q in v.vessel_type.lower())
        ]
    return vessels


@router.post("/correlate", response_model=CorrelationResult)
async def correlate_sar_and_ais(request: CorrelationRequest) -> CorrelationResult:
    """Correlate Phase 4 SAR target candidates with AIS vessel transmissions."""
    return await run_sar_ais_correlation(request)


@router.get("/correlations", response_model=CorrelationHistoryResponse)
async def correlation_history() -> CorrelationHistoryResponse:
    items = list_correlations()
    return CorrelationHistoryResponse(correlations=items, total=len(items))


@router.get("/correlations/{correlation_id}", response_model=CorrelationResult)
async def get_correlation_result(correlation_id: str) -> CorrelationResult:
    result = load_correlation(correlation_id)
    if result is None:
        raise HTTPException(
            status_code=404, detail=f"Correlation result '{correlation_id}' not found."
        )
    return result
