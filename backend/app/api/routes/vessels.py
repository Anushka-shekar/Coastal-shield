from typing import Optional

from fastapi import APIRouter, Query

from app.schemas.vessel import VesselListResponse
from app.services.vessel_service import list_vessels

router = APIRouter(prefix="/vessels", tags=["Vessels"])


@router.get("", response_model=VesselListResponse)
def read_vessels(
    region: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
) -> VesselListResponse:
    return list_vessels(
        region=region,
        status=status,
        source=source,
        search=search,
        sort_order=sort_order,
    )
