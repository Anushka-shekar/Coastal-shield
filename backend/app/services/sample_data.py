from datetime import datetime, timezone

from app.schemas.common import SampleMetadata
from app.schemas.dashboard import ActivityPoint, DashboardStatCard
from app.schemas.environment import EnvironmentalAlert, EnvironmentalIndicator
from app.schemas.investigation import InvestigationCase
from app.schemas.report import IntelligenceReport
from app.schemas.vessel import VesselObservation


def get_sample_metadata() -> SampleMetadata:
    return SampleMetadata(
        data_label="SAMPLE_DATA",
        is_live=False,
        phase="Phase 1 - Project Foundation",
        notice=(
            "DEMO DATA ONLY: Static sample maritime, environmental, and investigation "
            "records served by FastAPI for Phase 1 architecture validation."
        ),
        generated_at=datetime(2026, 12, 7, 16, 30, 0, tzinfo=timezone.utc),
    )


SAMPLE_VESSELS: list[VesselObservation] = [
    VesselObservation(
        id="VSL-1042",
        vessel_name="MV Nusantara Carrier",
        mmsi="525019482",
        imo="9482710",
        flag="Indonesia",
        vessel_type="Container Feeder",
        length_m=148.5,
        latitude=2.68,
        longitude=101.02,
        region="Strait of Malacca",
        speed_knots=13.4,
        heading_deg=138,
        source="AIS Terrestrial (Sample)",
        status="AIS Correlated",
        confidence_score=0.96,
        observed_at=datetime(2026, 12, 7, 15, 45, 0, tzinfo=timezone.utc),
        notes="Sample nominal transit along eastbound traffic separation scheme.",
    ),
    VesselObservation(
        id="VSL-1088",
        vessel_name="Unidentified Target Alpha",
        mmsi=None,
        imo=None,
        flag="Unknown",
        vessel_type="Unclassified Surface Contact",
        length_m=64.0,
        latitude=2.21,
        longitude=101.48,
        region="Strait of Malacca",
        speed_knots=9.1,
        heading_deg=312,
        source="SAR Satellite (Sample)",
        status="Uncorrelated / Dark",
        confidence_score=0.84,
        observed_at=datetime(2026, 12, 7, 15, 32, 0, tzinfo=timezone.utc),
        notes="Sample SAR signature without matching AIS broadcast in Phase 1 mock dataset.",
    ),
    VesselObservation(
        id="VSL-1091",
        vessel_name="MT Selat Horizon",
        mmsi="563044190",
        imo="9315024",
        flag="Singapore",
        vessel_type="Product Tanker",
        length_m=182.0,
        latitude=1.92,
        longitude=102.08,
        region="Strait of Malacca",
        speed_knots=4.2,
        heading_deg=274,
        source="Optical EO (Sample)",
        status="Under Investigation",
        confidence_score=0.91,
        observed_at=datetime(2026, 12, 7, 15, 10, 0, tzinfo=timezone.utc),
        notes="Sample tanker flagged near coastal surface sheen sector for review.",
    ),
    VesselObservation(
        id="VSL-1104",
        vessel_name="KM Coastal Sentinel",
        mmsi="533008712",
        imo="9188240",
        flag="Malaysia",
        vessel_type="Offshore Supply Vessel",
        length_m=72.4,
        latitude=3.02,
        longitude=100.64,
        region="Strait of Malacca",
        speed_knots=0.4,
        heading_deg=85,
        source="Coastal Radar (Sample)",
        status="Anchored / Nominal",
        confidence_score=0.98,
        observed_at=datetime(2026, 12, 7, 14, 52, 0, tzinfo=timezone.utc),
        notes="Sample vessel holding station near Port Klang outer anchorage.",
    ),
    VesselObservation(
        id="VSL-1120",
        vessel_name="MV Coromandel Trader",
        mmsi="419002845",
        imo="9524108",
        flag="India",
        vessel_type="Bulk Carrier",
        length_m=190.2,
        latitude=13.15,
        longitude=80.58,
        region="Bay of Bengal",
        speed_knots=11.8,
        heading_deg=24,
        source="AIS Terrestrial (Sample)",
        status="AIS Correlated",
        confidence_score=0.95,
        observed_at=datetime(2026, 12, 7, 14, 40, 0, tzinfo=timezone.utc),
        notes="Sample northbound cargo transit off Chennai coastal corridor.",
    ),
    VesselObservation(
        id="VSL-1135",
        vessel_name="Unidentified Vessel Bravo",
        mmsi=None,
        imo=None,
        flag="Unknown",
        vessel_type="Suspected Trawler",
        length_m=41.5,
        latitude=15.42,
        longitude=82.10,
        region="Bay of Bengal",
        speed_knots=6.7,
        heading_deg=198,
        source="SAR Satellite (Sample)",
        status="Uncorrelated / Dark",
        confidence_score=0.79,
        observed_at=datetime(2026, 12, 7, 14, 15, 0, tzinfo=timezone.utc),
        notes="Sample offshore detection outside designated coastal fishing corridor.",
    ),
    VesselObservation(
        id="VSL-1149",
        vessel_name="FV Bay Explorer",
        mmsi="419881203",
        imo=None,
        flag="India",
        vessel_type="Research / Survey",
        length_m=54.0,
        latitude=16.18,
        longitude=81.95,
        region="Bay of Bengal",
        speed_knots=1.1,
        heading_deg=110,
        source="Coastal Radar (Sample)",
        status="Anchored / Nominal",
        confidence_score=0.93,
        observed_at=datetime(2026, 12, 7, 13, 55, 0, tzinfo=timezone.utc),
        notes="Sample coastal hydrographic survey station.",
    ),
    VesselObservation(
        id="VSL-1162",
        vessel_name="MT Western Tide",
        mmsi="538007419",
        imo="9401192",
        flag="Marshall Islands",
        vessel_type="Crude Oil Tanker",
        length_m=244.0,
        latitude=18.85,
        longitude=72.42,
        region="Arabian Sea Corridor",
        speed_knots=7.5,
        heading_deg=342,
        source="Optical EO (Sample)",
        status="Under Investigation",
        confidence_score=0.88,
        observed_at=datetime(2026, 12, 7, 13, 30, 0, tzinfo=timezone.utc),
        notes="Sample slow-steaming tanker flagged for bilge discharge verification.",
    ),
    VesselObservation(
        id="VSL-1174",
        vessel_name="MV Malabar Express",
        mmsi="419005114",
        imo="9618203",
        flag="India",
        vessel_type="General Cargo",
        length_m=132.6,
        latitude=15.65,
        longitude=73.18,
        region="Arabian Sea Corridor",
        speed_knots=14.0,
        heading_deg=165,
        source="AIS Terrestrial (Sample)",
        status="AIS Correlated",
        confidence_score=0.97,
        observed_at=datetime(2026, 12, 7, 13, 12, 0, tzinfo=timezone.utc),
        notes="Sample coastal feeder operating on expected schedule.",
    ),
    VesselObservation(
        id="VSL-1189",
        vessel_name="Unidentified Contact Charlie",
        mmsi=None,
        imo=None,
        flag="Unknown",
        vessel_type="Unclassified Surface Contact",
        length_m=58.0,
        latitude=17.20,
        longitude=71.15,
        region="Arabian Sea Corridor",
        speed_knots=10.3,
        heading_deg=255,
        source="SAR Satellite (Sample)",
        status="Uncorrelated / Dark",
        confidence_score=0.81,
        observed_at=datetime(2026, 12, 7, 12, 50, 0, tzinfo=timezone.utc),
        notes="Sample offshore target awaiting future Phase 2 AIS correlation pipeline.",
    ),
]


SAMPLE_INVESTIGATIONS: list[InvestigationCase] = [
    InvestigationCase(
        id="CASE-2026-014",
        title="Dark Vessel Transit in Malacca Sector B",
        category="AIS Gap / Uncorrelated Contact",
        region="Strait of Malacca",
        related_vessel_id="VSL-1088",
        related_vessel_name="Unidentified Target Alpha",
        status="Open",
        severity="High",
        assigned_unit="Maritime Anomaly Desk (Sample)",
        created_at=datetime(2026, 12, 7, 12, 20, 0, tzinfo=timezone.utc),
        updated_at=datetime(2026, 12, 7, 15, 35, 0, tzinfo=timezone.utc),
        summary=(
            "Sample SAR detection identified a 64m surface vessel without an active AIS "
            "transponder broadcast along the northern approach."
        ),
        evidence_placeholders=[
            "Sample SAR backscatter crop (Placeholder - Phase 2 ingestion)",
            "AIS window cross-check log (Placeholder - Phase 2 correlation)",
            "Historical lane density baseline reference (Sample)",
        ],
        next_phase_capability="Automated SAR-to-AIS matching & dark-vessel scoring (Phase 2/3)",
    ),
    InvestigationCase(
        id="CASE-2026-013",
        title="Surface Sheen Proximity Review — MT Selat Horizon",
        category="Potential Marine Pollution",
        region="Strait of Malacca",
        related_vessel_id="VSL-1091",
        related_vessel_name="MT Selat Horizon",
        status="In Review",
        severity="Critical",
        assigned_unit="Coastal Environmental Unit (Sample)",
        created_at=datetime(2026, 12, 7, 10, 45, 0, tzinfo=timezone.utc),
        updated_at=datetime(2026, 12, 7, 15, 15, 0, tzinfo=timezone.utc),
        summary=(
            "Sample optical EO frame shows a linear surface sheen 1.8 nm astern of "
            "MT Selat Horizon. Prepared for operator review."
        ),
        evidence_placeholders=[
            "Optical EO multispectral scene preview (Placeholder - Phase 2)",
            "Estimated drift vector & tide overlay (Sample)",
            "Vessel AIS speed/course track extract (Placeholder)",
        ],
        next_phase_capability="Multi-agent pollution attribution & trajectory modeling (Phase 4)",
    ),
    InvestigationCase(
        id="CASE-2026-011",
        title="Offshore Loitering Pattern — Bay of Bengal",
        category="Protected Zone Intrusion",
        region="Bay of Bengal",
        related_vessel_id="VSL-1135",
        related_vessel_name="Unidentified Vessel Bravo",
        status="Pending Evidence",
        severity="Moderate",
        assigned_unit="Coastal Compliance Desk (Sample)",
        created_at=datetime(2026, 12, 6, 19, 10, 0, tzinfo=timezone.utc),
        updated_at=datetime(2026, 12, 7, 14, 20, 0, tzinfo=timezone.utc),
        summary=(
            "Sample observation indicates slow-speed maneuvering near seasonal "
            "marine buffer zone boundaries."
        ),
        evidence_placeholders=[
            "Coastal zone polygon intersection log (PostGIS planned)",
            "Follow-up satellite pass schedule placeholder",
        ],
        next_phase_capability="PostGIS spatial geofencing & automated loitering detector (Phase 3)",
    ),
    InvestigationCase(
        id="CASE-2026-009",
        title="Bilge Discharge Verification — Arabian Sea Approach",
        category="Environmental Compliance",
        region="Arabian Sea Corridor",
        related_vessel_id="VSL-1162",
        related_vessel_name="MT Western Tide",
        status="In Review",
        severity="High",
        assigned_unit="Western Sector Watch (Sample)",
        created_at=datetime(2026, 12, 6, 14, 0, 0, tzinfo=timezone.utc),
        updated_at=datetime(2026, 12, 7, 13, 35, 0, tzinfo=timezone.utc),
        summary=(
            "Sample anomaly flag generated from combined wake signature and turbidity "
            "index variation along tanker transit lane."
        ),
        evidence_placeholders=[
            "Wake signature bounding box sample",
            "Turbidity index comparison chart placeholder",
        ],
        next_phase_capability="Autonomous evidence packet compiler (Phase 4)",
    ),
    InvestigationCase(
        id="CASE-2026-006",
        title="Routine Anchorage Verification — Port Klang Outer",
        category="AIS Verification",
        region="Strait of Malacca",
        related_vessel_id="VSL-1104",
        related_vessel_name="KM Coastal Sentinel",
        status="Closed - Verified",
        severity="Low",
        assigned_unit="Port Perimeter Desk (Sample)",
        created_at=datetime(2026, 12, 5, 9, 30, 0, tzinfo=timezone.utc),
        updated_at=datetime(2026, 12, 6, 11, 0, 0, tzinfo=timezone.utc),
        summary=(
            "Sample radar contact reconciled with valid offshore supply vessel AIS identity."
        ),
        evidence_placeholders=[
            "Coastal radar track & AIS match record (Sample)",
        ],
        next_phase_capability="Continuous automated reconciliation (Phase 2)",
    ),
]


SAMPLE_ENV_ALERTS: list[EnvironmentalAlert] = [
    EnvironmentalAlert(
        id="ENV-301",
        title="Suspected Hydrocarbon Surface Sheen",
        indicator_type="Oil Sheen Index",
        coastal_zone="Southern Malacca Coastal Buffer",
        region="Strait of Malacca",
        latitude=1.89,
        longitude=102.12,
        severity="Critical",
        status="Active Sample Alert",
        detection_source="Optical EO (Sample)",
        estimated_area_km2=3.4,
        detected_at=datetime(2026, 12, 7, 15, 5, 0, tzinfo=timezone.utc),
        summary=(
            "Sample spectral anomaly consistent with thin hydrocarbon film drifting "
            "east-southeast in calm sea conditions."
        ),
        recommended_actions=[
            "Review linked vessel case CASE-2026-013 (Sample)",
            "Queue next high-resolution SAR pass (Phase 2 capability)",
            "Prepare coastal authority advisory draft (Sample workflow)",
        ],
    ),
    EnvironmentalAlert(
        id="ENV-302",
        title="Elevated Coastal Turbidity Plume",
        indicator_type="Suspended Sediment / Turbidity",
        coastal_zone="Godavari Estuarine Shelf",
        region="Bay of Bengal",
        latitude=16.45,
        longitude=82.28,
        severity="Moderate",
        status="Monitoring",
        detection_source="Optical EO (Sample)",
        estimated_area_km2=18.2,
        detected_at=datetime(2026, 12, 7, 12, 40, 0, tzinfo=timezone.utc),
        summary=(
            "Sample turbidity increase observed along river mouth outfall; consistent "
            "with seasonal discharge or dredging activity."
        ),
        recommended_actions=[
            "Monitor baseline chlorophyll and sediment trend (Sample)",
            "Compare against protected mangrove boundary in PostGIS (Planned)",
        ],
    ),
    EnvironmentalAlert(
        id="ENV-303",
        title="Offshore Wake & Discharge Anomaly",
        indicator_type="Surface Film Anomaly",
        coastal_zone="Mumbai Outer Approach",
        region="Arabian Sea Corridor",
        latitude=18.81,
        longitude=72.46,
        severity="High",
        status="Active Sample Alert",
        detection_source="SAR Satellite (Sample)",
        estimated_area_km2=1.9,
        detected_at=datetime(2026, 12, 7, 11, 25, 0, tzinfo=timezone.utc),
        summary=(
            "Sample SAR dampening patch aligned with southbound tanker lane."
        ),
        recommended_actions=[
            "Cross-reference CASE-2026-009 sample evidence",
            "Track predicted 12h coastal drift corridor (Planned)",
        ],
    ),
    EnvironmentalAlert(
        id="ENV-304",
        title="Algal Bloom Watch — Nearshore Sector",
        indicator_type="Chlorophyll-a Concentration",
        coastal_zone="Klang Coastal Mangrove Belt",
        region="Strait of Malacca",
        latitude=2.95,
        longitude=101.18,
        severity="Advisory",
        status="Resolved (Sample)",
        detection_source="Optical EO (Sample)",
        estimated_area_km2=6.7,
        detected_at=datetime(2026, 12, 6, 16, 10, 0, tzinfo=timezone.utc),
        summary=(
            "Sample chlorophyll-a spike returned within nominal seasonal threshold."
        ),
        recommended_actions=[
            "Archive sample baseline snapshot for seasonal comparison",
        ],
    ),
]


SAMPLE_ENV_INDICATORS: list[EnvironmentalIndicator] = [
    EnvironmentalIndicator(
        id="IND-01",
        label="Surface Oil Sheen Index",
        value="2",
        unit="sample flags",
        trend="Requires Review (Sample)",
        status="Warning",
    ),
    EnvironmentalIndicator(
        id="IND-02",
        label="Coastal Turbidity Baseline",
        value="14.6",
        unit="NTU (Sample)",
        trend="+4.2% vs baseline",
        status="Moderate",
    ),
    EnvironmentalIndicator(
        id="IND-03",
        label="Sea Surface Temp Anomaly",
        value="+0.4",
        unit="deg C (Sample)",
        trend="Within nominal band",
        status="Nominal",
    ),
    EnvironmentalIndicator(
        id="IND-04",
        label="Protected Zone Coverage",
        value="3",
        unit="sample sectors",
        trend="PostGIS planned",
        status="Nominal",
    ),
]


SAMPLE_DASHBOARD_STATS: list[DashboardStatCard] = [
    DashboardStatCard(
        key="total_observations",
        label="Total Vessel Observations",
        value="10",
        delta_label="Across 3 sample coastal sectors",
        status_tone="cyan",
    ),
    DashboardStatCard(
        key="active_investigations",
        label="Active Investigation Cases",
        value="4",
        delta_label="1 Critical · 2 High · 1 Moderate",
        status_tone="amber",
    ),
    DashboardStatCard(
        key="ais_correlation_rate",
        label="AIS Correlation Rate",
        value="70.0%",
        delta_label="7 correlated / 3 dark sample contacts",
        status_tone="teal",
    ),
    DashboardStatCard(
        key="environmental_alerts",
        label="Environmental Alerts",
        value="3",
        delta_label="2 Active · 1 Monitoring (Sample)",
        status_tone="rose",
    ),
]


SAMPLE_ACTIVITY_SERIES: list[ActivityPoint] = [
    ActivityPoint(time_label="00:00", ais_correlated=14, uncorrelated_detections=2, environmental_flags=1),
    ActivityPoint(time_label="04:00", ais_correlated=18, uncorrelated_detections=3, environmental_flags=1),
    ActivityPoint(time_label="08:00", ais_correlated=27, uncorrelated_detections=4, environmental_flags=2),
    ActivityPoint(time_label="12:00", ais_correlated=34, uncorrelated_detections=5, environmental_flags=3),
    ActivityPoint(time_label="16:00", ais_correlated=29, uncorrelated_detections=3, environmental_flags=2),
    ActivityPoint(time_label="20:00", ais_correlated=22, uncorrelated_detections=2, environmental_flags=1),
]


SAMPLE_REPORTS: list[IntelligenceReport] = [
    IntelligenceReport(
        id="RPT-2026-041",
        title="Strait of Malacca Dark Transit & Sheen Correlation Brief",
        case_id="CASE-2026-013",
        region="Strait of Malacca",
        classification="SAMPLE / UNCLASSIFIED DEMO",
        status="Sample Draft",
        author_placeholder="CoastalShield Reporting Template (Phase 1)",
        created_at=datetime(2026, 12, 7, 15, 50, 0, tzinfo=timezone.utc),
        executive_summary=(
            "Sample intelligence brief summarizing an optical EO surface sheen observation "
            "and proximate tanker traffic in the southern Strait of Malacca."
        ),
        key_findings=[
            "Sample optical frame indicates 3.4 km2 linear sheen near 1.89 N, 102.12 E.",
            "Sample vessel MT Selat Horizon observed 1.8 nm up-current at 4.2 knots.",
            "Requires Phase 2 SAR verification and Phase 4 multi-agent evidence synthesis.",
        ],
        data_sources_used=[
            "Optical EO (Sample)",
            "AIS Terrestrial (Sample)",
            "Coastal Zone Reference Layer (Static)",
        ],
    ),
    IntelligenceReport(
        id="RPT-2026-039",
        title="Uncorrelated Surface Contact Assessment — Sector Alpha",
        case_id="CASE-2026-014",
        region="Strait of Malacca",
        classification="SAMPLE / UNCLASSIFIED DEMO",
        status="Sample Approved",
        author_placeholder="Maritime Watch Officer (Placeholder)",
        created_at=datetime(2026, 12, 7, 14, 10, 0, tzinfo=timezone.utc),
        executive_summary=(
            "Sample summary of an unidentified 64m SAR target detected without "
            "corresponding AIS telemetry."
        ),
        key_findings=[
            "Target detected at 2.21 N, 101.48 E heading 312 deg at 9.1 knots (Sample).",
            "No matching AIS position report within +/- 30 minute sample window.",
            "Flagged for automated correlation pipeline in Phase 2.",
        ],
        data_sources_used=[
            "SAR Satellite (Sample)",
            "AIS Terrestrial (Sample)",
        ],
    ),
    IntelligenceReport(
        id="RPT-2026-034",
        title="Bay of Bengal Coastal Buffer Compliance Digest",
        case_id="CASE-2026-011",
        region="Bay of Bengal",
        classification="SAMPLE / UNCLASSIFIED DEMO",
        status="Archived Sample",
        author_placeholder="CoastalShield Reporting Template (Phase 1)",
        created_at=datetime(2026, 12, 6, 20, 0, 0, tzinfo=timezone.utc),
        executive_summary=(
            "Sample periodic summary covering coastal fishery buffer adherence and "
            "estuarine turbidity baselines."
        ),
        key_findings=[
            "1 uncorrelated vessel track logged near outer protected corridor (Sample).",
            "Turbidity plume remains localized near Godavari estuarine outfall.",
        ],
        data_sources_used=[
            "SAR Satellite (Sample)",
            "Optical EO (Sample)",
            "Coastal Radar (Sample)",
        ],
    ),
]
