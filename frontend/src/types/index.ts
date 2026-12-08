export interface SampleMetadata {
  data_label: "SAMPLE_DATA" | "DEMO_DATA";
  is_live: boolean;
  phase: string;
  notice: string;
  generated_at: string;
}

export type VesselStatus =
  | "AIS Correlated"
  | "Uncorrelated / Dark"
  | "Under Investigation"
  | "Anchored / Nominal";

export type ObservationSource =
  | "Sentinel-1 SAR (Sample)"
  | "AIS Terrestrial (Sample)"
  | "Optical EO (Sample)"
  | "Coastal Radar (Sample)";

export interface VesselObservation {
  id: string;
  vessel_name: string | null;
  mmsi: string | null;
  imo: string | null;
  flag: string;
  vessel_type: string;
  length_m: number;
  latitude: number;
  longitude: number;
  region: string;
  macro_region: string;
  region_tags: string[];
  speed_knots: number;
  heading_deg: number;
  source: ObservationSource;
  status: VesselStatus;
  confidence_score: number;
  observed_at: string;
  notes: string;
  data_label: string;
}

export interface VesselListResponse {
  items: VesselObservation[];
  total: number;
  regions: string[];
  macro_regions: string[];
  metadata: SampleMetadata;
}

export type CoverageCategory =
  | "satellite_observations"
  | "ais_records"
  | "historical_observations"
  | "no_data"
  | "unknown";

export interface DataCoverageZone {
  id: string;
  name: string;
  region: string;
  macro_region: string;
  coverage_type: CoverageCategory;
  label: string;
  south: number;
  west: number;
  north: number;
  east: number;
  notes: string;
  data_label: string;
}

export interface CoverageListResponse {
  items: DataCoverageZone[];
  total: number;
  metadata: SampleMetadata;
}

export type InvestigationStatus =
  | "Open"
  | "In Review"
  | "Pending Evidence"
  | "Closed - Verified";

export type SeverityLevel = "Critical" | "High" | "Moderate" | "Low";

export interface InvestigationCase {
  id: string;
  title: string;
  category: string;
  region: string;
  macro_region: string;
  region_tags: string[];
  related_vessel_id: string;
  related_vessel_name: string;
  status: InvestigationStatus;
  severity: SeverityLevel;
  assigned_unit: string;
  created_at: string;
  updated_at: string;
  summary: string;
  evidence_placeholders: string[];
  next_phase_capability: string;
  data_label: string;
}

export interface InvestigationListResponse {
  items: InvestigationCase[];
  total: number;
  metadata: SampleMetadata;
}

export type AlertSeverity = "Critical" | "High" | "Moderate" | "Advisory";
export type AlertStatus =
  | "Active Sample Alert"
  | "Monitoring"
  | "Resolved (Sample)";

export interface EnvironmentalAlert {
  id: string;
  title: string;
  indicator_type: string;
  coastal_zone: string;
  region: string;
  macro_region: string;
  region_tags: string[];
  latitude: number;
  longitude: number;
  severity: AlertSeverity;
  status: AlertStatus;
  detection_source: string;
  estimated_area_km2: number;
  detected_at: string;
  summary: string;
  recommended_actions: string[];
  data_label: string;
}

export interface EnvironmentalIndicator {
  id: string;
  label: string;
  value: string;
  unit: string;
  trend: string;
  status: string;
  data_label: string;
}

export interface EnvironmentAlertsResponse {
  items: EnvironmentalAlert[];
  indicators: EnvironmentalIndicator[];
  total: number;
  metadata: SampleMetadata;
}

export interface DashboardStatCard {
  key: string;
  label: string;
  value: string;
  delta_label: string;
  status_tone: string;
  data_label: string;
}

export interface ActivityPoint {
  time_label: string;
  ais_correlated: number;
  uncorrelated_detections: number;
  environmental_flags: number;
}

export interface DashboardSummaryResponse {
  selected_region: string;
  available_regions: string[];
  global_observation_count: number;
  regional_observation_count: number;
  regional_investigation_count: number;
  global_ais_correlation_rate: number;
  stats: DashboardStatCard[];
  recent_observations: VesselObservation[];
  investigation_overview: InvestigationCase[];
  activity_series: ActivityPoint[];
  environmental_indicators: EnvironmentalIndicator[];
  metadata: SampleMetadata;
}

export interface IntelligenceReport {
  id: string;
  title: string;
  case_id: string;
  region: string;
  classification: string;
  status: "Sample Draft" | "Sample Approved" | "Archived Sample";
  author_placeholder: string;
  created_at: string;
  executive_summary: string;
  key_findings: string[];
  data_sources_used: string[];
  data_label: string;
}

export interface ReportListResponse {
  items: IntelligenceReport[];
  total: number;
  metadata: SampleMetadata;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  data_mode: string;
  database: {
    configured: boolean;
    engine_planned: string;
    status: string;
  };
  timestamp: string;
}

export interface SettingsOverviewResponse {
  application: {
    name: string;
    version: string;
    environment: string;
    data_mode: string;
    phase: string;
  };
  integrations: {
    satellite_ingestion_enabled: boolean;
    ais_stream_enabled: boolean;
    ai_agents_enabled: boolean;
  };
  database: {
    configured: boolean;
    engine_planned: string;
    status: string;
  };
  security: {
    cors_origins_count: number;
    secrets_loaded_from_env: boolean;
    api_keys_required_phase1: boolean;
  };
}

export interface GeocodedLocation {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  zoom: number;
  source: "Curated Maritime Gazetteer" | "OpenStreetMap Nominatim";
}

export interface SatelliteAssetInfo {
  key: string;
  title: string;
  media_type: string | null;
  roles: string[];
  href: string;
  requires_auth: boolean;
  access_note: string;
}

export interface SatelliteGeometry {
  type: string;
  coordinates: unknown;
}

export interface SatelliteObservation {
  id: string;
  collection: string;
  mission: string;
  platform: string;
  constellation: string;
  product_type: string | null;
  processing_level: string | null;
  instrument_mode: string | null;
  polarizations: string[];
  orbit_state: string | null;
  relative_orbit: number | null;
  acquired_at: string;
  start_datetime: string | null;
  end_datetime: string | null;
  bbox: number[];
  geometry: SatelliteGeometry | null;
  preview_available: boolean;
  preview_url: string | null;
  source_thumbnail_url: string | null;
  preview_attribution: string;
  assets: SatelliteAssetInfo[];
  data_source: string;
  attribution: string;
  analysis_status: string;
}

export interface SatelliteSearchResponse {
  source: string;
  collection: string;
  is_live_catalogue: boolean;
  query: {
    bbox: number[];
    start_date: string | null;
    end_date: string | null;
    limit: number;
  };
  total_returned: number;
  observations: SatelliteObservation[];
  auth_note: string;
}

export interface SatelliteHealthResponse {
  status: string;
  provider: string;
  stac_base_url: string;
  collection: string;
  collection_title: string | null;
  reachable: boolean;
  latency_ms: number | null;
  temporal_extent: Array<string | null>;
  oauth_credentials_configured: boolean;
  authentication_requirements: Record<string, string>;
  error_detail: string | null;
}
