from typing import Optional

from app.schemas.vessel import VesselListResponse
from app.services.sample_data import SAMPLE_VESSELS, get_sample_metadata


def list_vessels(
    region: Optional[str] = None,
    status: Optional[str] = None,
    source: Optional[str] = None,
    search: Optional[str] = None,
) -> VesselListResponse:
    filtered = SAMPLE_VESSELS

    if region and region != "All Regions":
        filtered = [v for v in filtered if v.region == region]
    if status and status != "All Statuses":
        filtered = [v for v in filtered if v.status == status]
    if source and source != "All Sources":
        filtered = [v for v in filtered if v.source == source]
    if search:
        q = search.strip().lower()
        filtered = [
            v
            for v in filtered
            if q in v.id.lower()
            or q in v.vessel_name.lower()
            or (v.mmsi and q in v.mmsi.lower())
            or q in v.region.lower()
            or q in v.vessel_type.lower()
        ]

    regions = sorted({v.region for v in SAMPLE_VESSELS})
    return VesselListResponse(
        items=filtered,
        total=len(filtered),
        regions=regions,
        metadata=get_sample_metadata(),
    )
