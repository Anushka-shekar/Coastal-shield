from typing import Optional

from fastapi import APIRouter, Query

from app.schemas.coverage import CoverageListResponse
from app.services.coverage_service import list_coverage_zones

router = APIRouter(prefix="/coverage", tags=["Data Coverage (Illustrative)"])


@router.get("", response_model=CoverageListResponse)
def read_coverage_zones(
    region: Optional[str] = Query(default=None),
) -> CoverageListResponse:
    return list_coverage_zones(region=region)
