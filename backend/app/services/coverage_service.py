from typing import Optional

from app.schemas.coverage import CoverageListResponse
from app.services.sample_data import (
    SAMPLE_COVERAGE_ZONES,
    get_sample_metadata,
    matches_region,
)


def list_coverage_zones(region: Optional[str] = None) -> CoverageListResponse:
    filtered = SAMPLE_COVERAGE_ZONES
    if region and region not in ("All Regions", "Global View"):
        filtered = [z for z in filtered if matches_region(z, region)]

    return CoverageListResponse(
        items=filtered,
        total=len(filtered),
        metadata=get_sample_metadata(),
    )
