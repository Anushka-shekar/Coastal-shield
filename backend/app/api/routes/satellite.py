from typing import Optional

from fastapi import APIRouter, Query, Response

from app.schemas.satellite import (
    SatelliteHealthResponse,
    SatelliteObservation,
    SatelliteSearchResponse,
)
from app.services.satellite_service import (
    check_satellite_health,
    fetch_observation_preview,
    get_sentinel1_observation,
    search_sentinel1_observations,
)

router = APIRouter(prefix="/satellite", tags=["Satellite Intelligence (CDSE STAC)"])


@router.get("/health", response_model=SatelliteHealthResponse)
async def satellite_health() -> SatelliteHealthResponse:
    return await check_satellite_health()


@router.get("/search", response_model=SatelliteSearchResponse)
async def satellite_search(
    west: float = Query(..., description="Western longitude (-180 to 180)"),
    south: float = Query(..., description="Southern latitude (-90 to 90)"),
    east: float = Query(..., description="Eastern longitude (-180 to 180)"),
    north: float = Query(..., description="Northern latitude (-90 to 90)"),
    start_date: Optional[str] = Query(
        default=None, description="Start date (YYYY-MM-DD)"
    ),
    end_date: Optional[str] = Query(
        default=None, description="End date (YYYY-MM-DD)"
    ),
    limit: int = Query(default=12, ge=1, le=50),
) -> SatelliteSearchResponse:
    return await search_sentinel1_observations(
        west=west,
        south=south,
        east=east,
        north=north,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
    )


@router.get("/observations/{observation_id}", response_model=SatelliteObservation)
async def satellite_observation_detail(
    observation_id: str,
) -> SatelliteObservation:
    return await get_sentinel1_observation(observation_id)


@router.get("/observations/{observation_id}/preview")
async def satellite_observation_preview(observation_id: str) -> Response:
    content, media_type = await fetch_observation_preview(observation_id)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )
