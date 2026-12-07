from typing import Optional

from app.schemas.dashboard import DashboardStatCard, DashboardSummaryResponse
from app.services.sample_data import (
    GLOBAL_MACRO_REGIONS,
    SAMPLE_ACTIVITY_SERIES,
    SAMPLE_ENV_ALERTS,
    SAMPLE_ENV_INDICATORS,
    SAMPLE_INVESTIGATIONS,
    SAMPLE_VESSELS,
    filter_by_region,
    get_sample_metadata,
)


def get_dashboard_summary(region: Optional[str] = None) -> DashboardSummaryResponse:
    selected_region = region if region and region != "All Regions" else "Global View"

    global_total = len(SAMPLE_VESSELS)
    regional_vessels = filter_by_region(SAMPLE_VESSELS, selected_region)
    regional_cases = filter_by_region(SAMPLE_INVESTIGATIONS, selected_region)
    regional_alerts = filter_by_region(SAMPLE_ENV_ALERTS, selected_region)

    active_cases = [c for c in regional_cases if c.status != "Closed - Verified"]
    active_alerts = [a for a in regional_alerts if a.status != "Resolved (Sample)"]

    global_ais_correlated = sum(
        1 for v in SAMPLE_VESSELS if v.status in ("AIS Correlated", "Anchored / Nominal")
    )
    global_ais_rate = round((global_ais_correlated / global_total) * 100, 1) if global_total else 0.0

    regional_ais_correlated = sum(
        1 for v in regional_vessels if v.status in ("AIS Correlated", "Anchored / Nominal")
    )
    regional_ais_rate = (
        round((regional_ais_correlated / len(regional_vessels)) * 100, 1)
        if regional_vessels
        else 0.0
    )

    is_global = selected_region == "Global View"
    stats = [
        DashboardStatCard(
            key="total_observations",
            label="Global Vessel Observations" if is_global else f"Observations ({selected_region})",
            value=str(len(regional_vessels)),
            delta_label=(
                f"Across {len(GLOBAL_MACRO_REGIONS)} global regions (Sample)"
                if is_global
                else f"{len(regional_vessels)} of {global_total} global sample contacts"
            ),
            status_tone="cyan",
        ),
        DashboardStatCard(
            key="active_investigations",
            label="Active Investigation Cases",
            value=str(len(active_cases)),
            delta_label=(
                f"{len(regional_cases)} total cases in scope (Sample)"
                if not is_global
                else f"{len(SAMPLE_INVESTIGATIONS)} total sample cases globally"
            ),
            status_tone="amber",
        ),
        DashboardStatCard(
            key="ais_correlation_rate",
            label="Global AIS Correlation Rate" if is_global else "Regional AIS Correlation",
            value=f"{global_ais_rate if is_global else regional_ais_rate:.1f}%",
            delta_label=(
                f"{global_ais_correlated}/{global_total} correlated sample contacts"
                if is_global
                else f"{regional_ais_correlated}/{len(regional_vessels)} correlated in region"
            ),
            status_tone="teal",
        ),
        DashboardStatCard(
            key="environmental_alerts",
            label="Environmental Alerts",
            value=str(len(active_alerts)),
            delta_label=(
                f"{len(regional_alerts)} total alerts in {selected_region} (Sample)"
            ),
            status_tone="rose",
        ),
    ]

    sorted_vessels = sorted(regional_vessels, key=lambda v: v.observed_at, reverse=True)
    sorted_cases = sorted(regional_cases, key=lambda c: c.updated_at, reverse=True)

    return DashboardSummaryResponse(
        selected_region=selected_region,
        available_regions=["Global View", *GLOBAL_MACRO_REGIONS],
        global_observation_count=global_total,
        regional_observation_count=len(regional_vessels),
        regional_investigation_count=len(active_cases),
        global_ais_correlation_rate=global_ais_rate,
        stats=stats,
        recent_observations=sorted_vessels[:6],
        investigation_overview=sorted_cases[:4],
        activity_series=SAMPLE_ACTIVITY_SERIES,
        environmental_indicators=SAMPLE_ENV_INDICATORS,
        metadata=get_sample_metadata(),
    )
