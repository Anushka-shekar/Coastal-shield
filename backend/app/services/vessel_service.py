from typing import Optional

from app.schemas.vessel import VesselListResponse
from app.services.sample_data import (
    GLOBAL_MACRO_REGIONS,
    SAMPLE_VESSELS,
    get_sample_metadata,
    matches_region,
)


def _matches_source(vessel_source: str, requested_source: str) -> bool:
    if requested_source == "All Sources":
        return True
    normalized_req = requested_source.strip().lower()
    normalized_val = vessel_source.strip().lower()
    if normalized_req == normalized_val:
        return True
    # Allow clean matching without "(sample)" suffix, e.g. "AIS Terrestrial"
    return normalized_val.startswith(normalized_req)


def list_vessels(
    region: Optional[str] = None,
    status: Optional[str] = None,
    source: Optional[str] = None,
    search: Optional[str] = None,
    sort_order: str = "desc",
) -> VesselListResponse:
    filtered = list(SAMPLE_VESSELS)

    if region and region not in ("All Regions", "Global View"):
        filtered = [v for v in filtered if matches_region(v, region)]
    if status and status != "All Statuses":
        filtered = [v for v in filtered if v.status == status]
    if source and source != "All Sources":
        filtered = [v for v in filtered if _matches_source(v.source, source)]
    if search:
        q = search.strip().lower()
        filtered = [
            v
            for v in filtered
            if q in v.id.lower()
            or (v.vessel_name and q in v.vessel_name.lower())
            or (v.mmsi and q in v.mmsi.lower())
            or (v.imo and q in v.imo.lower())
            or q in v.region.lower()
            or q in v.macro_region.lower()
            or q in v.vessel_type.lower()
        ]

    reverse = sort_order.lower() != "asc"
    filtered.sort(key=lambda v: v.observed_at, reverse=reverse)

    regions = sorted({v.region for v in SAMPLE_VESSELS})
    return VesselListResponse(
        items=filtered,
        total=len(filtered),
        regions=regions,
        macro_regions=GLOBAL_MACRO_REGIONS,
        metadata=get_sample_metadata(),
    )
