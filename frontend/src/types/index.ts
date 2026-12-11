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
    api_auth_enabled?: boolean;
    api_token_configured?: boolean;
    security_headers_enabled?: boolean;
    frontend_secrets_exposed?: boolean;
    audit_log_entries?: number;
    smtp_configured?: boolean;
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

export interface SarProcessingRequest {
  scene_id: string;
  polarization: "VV" | "VH";
  threshold_sigma: number;
  guard_radius: number;
  training_radius: number;
  min_target_pixels: number;
  max_target_pixels: number;
  land_mask_enabled: boolean;
}

export interface PipelineStageStatus {
  key: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  detail: string | null;
  timestamp: string | null;
}

export type SarFailureReason =
  | "missing_credentials"
  | "invalid_credentials"
  | "expired_token"
  | "access_denied"
  | "product_unavailable"
  | "cog_asset_unavailable"
  | "download_failure"
  | "invalid_raster"
  | "unsupported_polarization"
  | "pipeline_error";

export interface SarRasterMetadata {
  filename: string;
  polarization: string;
  crs: string;
  width: number;
  height: number;
  overview_width: number;
  overview_height: number;
  approx_pixel_spacing_m: number;
  bounds_wgs84: number[];
  nodata_value: number | null;
  dtype?: string | null;
  valid_pixel_ratio?: number | null;
  radiometric_calibration: string;
  retrieval_method: string;
  bytes_on_disk: number;
}

export interface RadarTargetCandidate {
  detection_id: string;
  scene_id: string;
  classification_label: string;
  polarization: string;
  pixel_x: number;
  pixel_y: number;
  pixel_bbox: number[];
  overview_dimensions: number[];
  latitude: number;
  longitude: number;
  geo_bbox: number[];
  inside_scene_footprint: boolean;
  pixel_area: number;
  estimated_area_m2: number;
  peak_intensity_linear: number;
  mean_intensity_linear: number;
  peak_backscatter_db: number;
  local_clutter_mean_db: number;
  snr_sigma: number;
  algorithm: string;
  parameters: Record<string, unknown>;
  processed_at: string;
  notes: string;
}

export interface SarProcessingJob {
  job_id: string;
  scene_id: string;
  polarization: string;
  status: "queued" | "running" | "completed" | "failed";
  progress_percent: number;
  current_stage: string;
  stages: PipelineStageStatus[];
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  failure_reason?: SarFailureReason | null;
  error_message: string | null;
  auth_required_reason: string | null;
  raster_metadata: SarRasterMetadata | null;
  detections_count: number;
  original_image_url: string | null;
  processed_image_url: string | null;
  geojson_url: string | null;
  parameters: Record<string, unknown>;
}

export interface SarJobListResponse {
  jobs: SarProcessingJob[];
  total: number;
}

export interface SarDetectionsResponse {
  job_id: string;
  scene_id: string;
  status: string;
  detections_count: number;
  detections: RadarTargetCandidate[];
  notice: string;
}

export type AisProviderId = "digitraffic" | "barentswatch" | "global_ais_gateway" | "aisstream";
export type CorrelationStatus =
  | "MATCHED"
  | "UNMATCHED_WITH_AIS_COVERAGE"
  | "AMBIGUOUS"
  | "INSUFFICIENT_DATA"
  | "PROVIDER_COVERAGE_MISMATCH"
  | "AIS_DATA_UNAVAILABLE";

export interface AisDataQualitySummary {
  total_raw_reports: number;
  valid_unique_vessels: number;
  duplicate_reports_collapsed: number;
  stale_reports_excluded: number;
  invalid_coord_reports: number;
  invalid_timestamp_reports: number;
  stale_threshold_minutes: number;
}

export interface AisProviderStatus {
  provider_id: string;
  name: string;
  configured: boolean;
  requires_api_key: boolean;
  status: "ready" | "provider_not_configured" | "deprecated";
  coverage: string;
  coverage_bbox: number[];
  is_global: boolean;
  temporal_mode: string;
  deprecated_notice?: string | null;
  limitations: string[];
  env_vars_required: string[];
}

export interface AisProvidersResponse {
  default_provider: string;
  providers: AisProviderStatus[];
}

export interface AisVesselReport {
  mmsi: string;
  vessel_name: string | null;
  vessel_type: string | null;
  imo: string | null;
  call_sign: string | null;
  latitude: number;
  longitude: number;
  speed_knots: number | null;
  course_deg: number | null;
  heading_deg: number | null;
  nav_status: string | null;
  ais_timestamp: string;
  provider: string;
  retrieved_at: string;
  duplicate_count: number;
  age_minutes_at_fetch?: number | null;
}

export interface AisFetchRequest {
  provider: AisProviderId;
  west: number;
  south: number;
  east: number;
  north: number;
  start_time?: string;
  end_time?: string;
  sample_seconds?: number;
  max_ais_age_minutes?: number;
}

export interface AisFetchResponse {
  batch_id: string;
  provider: string;
  provider_name: string;
  provider_coverage_bbox: number[];
  status:
    | "ok"
    | "empty"
    | "stale_data"
    | "provider_not_configured"
    | "coverage_mismatch"
    | "error";
  bbox: number[];
  start_time: string | null;
  end_time: string | null;
  retrieved_at: string;
  latest_observation_timestamp?: string | null;
  freshness_summary?: string | null;
  total_raw_reports: number;
  deduplicated_vessels: number;
  data_quality?: AisDataQualitySummary;
  vessels: AisVesselReport[];
  error_detail: string | null;
  suggested_alternatives?: string[];
  limitations_note: string;
}

export interface AisBatchListResponse {
  batches: AisFetchResponse[];
  total: number;
}

export interface CandidateAisMatch {
  mmsi: string;
  vessel_name: string | null;
  vessel_type: string | null;
  ais_latitude: number;
  ais_longitude: number;
  projected_latitude: number | null;
  projected_longitude: number | null;
  ais_timestamp: string;
  raw_distance_km: number;
  projected_distance_km: number | null;
  effective_distance_km: number;
  time_diff_minutes: number;
  estimated_movement_km: number | null;
  projection_applied?: boolean;
  projection_note?: string;
  speed_knots: number | null;
  course_deg: number | null;
  spatial_score: number;
  temporal_score: number;
  combined_score: number;
}

export interface CorrelatedSarTarget {
  detection_id: string;
  scene_id: string;
  sar_latitude: number;
  sar_longitude: number;
  sar_acquired_at: string;
  peak_backscatter_db: number;
  snr_sigma: number;
  estimated_area_m2: number;
  status: CorrelationStatus;
  matched_mmsi: string | null;
  matched_vessel_name: string | null;
  matched_vessel_type: string | null;
  distance_km: number | null;
  projected_distance_km: number | null;
  time_diff_minutes: number | null;
  estimated_movement_km: number | null;
  confidence_score: number | null;
  explanation: string;
  candidate_matches: CandidateAisMatch[];
  limitation_note: string;
}

export interface CorrelationRequest {
  sar_job_id: string;
  provider: AisProviderId;
  ais_batch_id?: string | null;
  max_distance_km?: number;
  max_time_diff_minutes?: number;
  ambiguous_score_gap?: number;
  use_dead_reckoning?: boolean;
  bbox_padding_deg?: number;
}

export interface CorrelationSummary {
  total_sar_detections: number;
  matched: number;
  unmatched_with_ais_coverage: number;
  ambiguous: number;
  insufficient_data: number;
  provider_coverage_mismatch: number;
  ais_data_unavailable: number;
  total_ais_vessels_considered: number;
  ais_vessels_within_time_window: number;
  stale_ais_vessels_excluded: number;
}

export interface CorrelationResult {
  correlation_id: string;
  sar_job_id: string;
  scene_id: string;
  scene_acquired_at: string;
  scene_bbox: number[];
  ais_batch_id: string | null;
  ais_provider: string;
  provider_coverage_bbox?: number[];
  coverage_compatible?: boolean;
  evaluation_outcome?: string;
  unsuccessful_reason?: string | null;
  created_at: string;
  parameters: {
    max_distance_km: number;
    max_time_diff_minutes: number;
    ambiguous_score_gap: number;
    use_dead_reckoning: boolean;
    bbox_padding_deg: number;
  };
  scoring_formula: string;
  summary: CorrelationSummary;
  targets: CorrelatedSarTarget[];
  ais_vessels: AisVesselReport[];
  limitations: string[];
}

export interface CorrelationHistoryResponse {
  correlations: CorrelationResult[];
  total: number;
}

// Phase 6: Evidence-Based Maritime Anomaly Detection
export type AnomalyCategory =
  | "AIS_GAP"
  | "DARK_VESSEL_CANDIDATE"
  | "ROUTE_DEVIATION"
  | "SPEED_ANOMALY"
  | "LOITERING"
  | "UNUSUAL_STOP"
  | "SAR_AIS_INCONSISTENCY"
  | "POSSIBLE_RENDEZVOUS";

export type AnomalySeverityLevel = "LOW" | "MEDIUM" | "HIGH";
export type AnomalyConfidenceLevel = "LOW" | "MEDIUM" | "HIGH";
export type AnomalyEvaluationStatus =
  | "ANOMALY_DETECTED"
  | "NO_ANOMALY_DETECTED"
  | "INSUFFICIENT_DATA"
  | "PROVIDER_COVERAGE_MISMATCH"
  | "STALE_DATA"
  | "PENDING_ANALYSIS"
  | "ANALYSIS_FAILED";

export interface AnomalyDetectionParameters {
  ais_gap_minutes: number;
  dark_vessel_min_snr_sigma: number;
  dark_vessel_min_area_m2: number;
  inconsistency_residual_km: number;
  max_plausible_speed_knots: number;
  speed_jump_knots: number;
  loitering_max_radius_km: number;
  loitering_min_hours: number;
  unusual_stop_min_minutes: number;
  route_deviation_deg: number;
  route_deviation_min_km: number;
  rendezvous_max_distance_km: number;
  rendezvous_min_minutes: number;
  rendezvous_max_speed_knots: number;
  max_ais_age_minutes: number;
}

export interface CategoryEvaluationOutcome {
  category: AnomalyCategory;
  evaluation_status: AnomalyEvaluationStatus;
  anomalies_found: number;
  evaluated_records: number;
  reason: string;
  data_requirement: string;
}

export interface AnomalyRecord {
  anomaly_id: string;
  dedup_key: string;
  category: AnomalyCategory;
  mmsi: string | null;
  secondary_mmsi: string | null;
  vessel_name: string | null;
  sar_job_id: string | null;
  scene_id: string | null;
  sar_detection_id: string | null;
  correlation_id: string | null;
  ais_batch_id: string | null;
  latitude: number;
  longitude: number;
  first_observed_at: string;
  last_observed_at: string;
  detected_at: string;
  last_analyzed_at: string;
  analysis_count: number;
  severity: AnomalySeverityLevel;
  confidence_level: AnomalyConfidenceLevel;
  confidence_rationale: string;
  evaluation_status: AnomalyEvaluationStatus;
  rule_name: string;
  rule_version: string;
  threshold_used: Record<string, unknown>;
  evidence: Record<string, unknown>;
  data_source: string;
  data_freshness: string;
  explanation: string;
  run_id: string;
  is_test_data: boolean;
}

export interface AnomalyAnalysisRunSummary {
  run_id: string;
  created_at: string;
  rule_version: string;
  sar_job_id: string | null;
  scene_id: string | null;
  correlation_id: string | null;
  ais_batch_ids: string[];
  provider: string | null;
  evaluation_status: AnomalyEvaluationStatus;
  total_anomalies_detected: number;
  new_anomalies_stored: number;
  duplicate_anomalies_skipped: number;
  summary_text: string;
  category_outcomes: CategoryEvaluationOutcome[];
  parameters: AnomalyDetectionParameters;
  is_test_data: boolean;
}

export interface AnomalyAnalysisRequest {
  sar_job_id?: string | null;
  correlation_id?: string | null;
  ais_batch_ids?: string[];
  include_stored_ais_history?: boolean;
  expected_route_waypoints?: number[][];
  parameters?: Partial<AnomalyDetectionParameters>;
}

export interface AnomalyAnalysisResponse {
  run: AnomalyAnalysisRunSummary;
  anomalies: AnomalyRecord[];
}

export interface AnomalyListResponse {
  anomalies: AnomalyRecord[];
  total: number;
  filtered_by: Record<string, string | null>;
}

export interface AnomalyHistoryResponse {
  runs: AnomalyAnalysisRunSummary[];
  total: number;
}

export interface AnomalySummaryStats {
  total_anomalies: number;
  high_severity_count: number;
  medium_severity_count: number;
  low_severity_count: number;
  total_analysis_runs: number;
  latest_run_at: string | null;
  by_category: Array<{ category: AnomalyCategory; count: number }>;
  by_evaluation_status: Record<string, number>;
  recent_anomalies: AnomalyRecord[];
}

// Phase 7: Multi-Agent AI Maritime Investigation
export type AiInvestigationStatus =
  | "CREATED"
  | "IN_PROGRESS"
  | "EVIDENCE_COLLECTION"
  | "VERIFICATION"
  | "COMPLETED"
  | "INSUFFICIENT_EVIDENCE"
  | "FAILED";

export type AgentRunStatus = "completed" | "partial" | "insufficient_data" | "failed";

export interface LlmProviderStatus {
  configured: boolean;
  provider: string;
  model: string | null;
  status: "ready" | "unavailable";
  note: string;
}

export interface AgentTimelineStep {
  step_order: number;
  agent_id: string;
  agent_name: string;
  workflow_state: AiInvestigationStatus;
  status: AgentRunStatus;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  summary: string;
}

export interface AgentFinding {
  agent_id: string;
  agent_name: string;
  role: string;
  status: AgentRunStatus;
  summary: string;
  key_observations: string[];
  data_gaps: string[];
  evidence_refs: string[];
  structured_data: Record<string, unknown>;
}

export interface AiInvestigationRequest {
  anomaly_id?: string | null;
  correlation_id?: string | null;
  mmsi?: string | null;
  sar_job_id?: string | null;
  sar_detection_id?: string | null;
  force_reinvestigate?: boolean;
}

export interface AiInvestigationResult {
  investigation_id: string;
  dedup_key: string;
  trigger_type: "ANOMALY" | "VESSEL_MMSI" | "SAR_DETECTION" | "SAR_AIS_CASE";
  related_anomaly_id: string | null;
  related_sar_job_id: string | null;
  related_scene_id: string | null;
  related_correlation_id: string | null;
  related_sar_detection_ids: string[];
  mmsi: string | null;
  vessel_name: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
  investigation_count: number;
  status: AiInvestigationStatus;
  requires_review: boolean;
  overall_confidence: AnomalyConfidenceLevel;
  confidence_rationale: string;
  llm_provider_used: string;
  llm_status: "used" | "unavailable_fallback";
  llm_note: string;
  agent_timeline: AgentTimelineStep[];
  agent_findings: AgentFinding[];
  verified_observations: string[];
  unverified_claims: string[];
  missing_evidence: string[];
  contradictory_evidence: string[];
  final_explanation: string;
  recommended_next_steps: string[];
  satellite_references: Array<Record<string, unknown>>;
  ais_references: Array<Record<string, unknown>>;
  is_test_data: boolean;
}

export interface AiInvestigationListResponse {
  investigations: AiInvestigationResult[];
  total: number;
}

export interface AiInvestigationSummaryResponse {
  total_investigations: number;
  active_investigations: number;
  completed_investigations: number;
  requiring_review_count: number;
  insufficient_evidence_count: number;
  llm_status: LlmProviderStatus;
  recent_investigations: AiInvestigationResult[];
}

// Phase 8: Investigation Reports, Alert Centre & Notifications
export interface InvestigationReportRecord {
  report_id: string;
  investigation_id: string;
  related_anomaly_id: string | null;
  related_sar_job_id: string | null;
  related_scene_id: string | null;
  related_correlation_id: string | null;
  mmsi: string | null;
  vessel_name: string | null;
  vessel_info: Record<string, unknown>;
  sar_details: Record<string, unknown>;
  ais_and_correlation_details: Record<string, unknown>;
  anomaly_category: string;
  anomaly_severity: string;
  anomaly_rule_name: string | null;
  anomaly_detected_at: string | null;
  agent_findings: AgentFinding[];
  verified_evidence: string[];
  unverified_hypotheses: string[];
  missing_or_conflicting_evidence: {
    missing_evidence?: string[];
    contradictory_evidence?: string[];
  };
  investigation_status: string;
  investigation_confidence: AnomalyConfidenceLevel;
  confidence_rationale: string;
  limitations: string[];
  final_findings: string;
  recommended_next_steps: string[];
  llm_provider_used: string;
  llm_status: string;
  investigation_timestamp: string;
  generated_at: string;
  revision: number;
  is_test_data: boolean;
}

export interface InvestigationReportListResponse {
  reports: InvestigationReportRecord[];
  total: number;
}

export type MaritimeAlertStatus = "NEW" | "ACKNOWLEDGED" | "RESOLVED" | "DISMISSED";

export interface AlertAuditEntry {
  audit_id: string;
  alert_id: string;
  action: string;
  actor: string;
  note: string;
  timestamp: string;
}

export interface MaritimeAlertRecord {
  alert_id: string;
  dedup_key: string;
  anomaly_id: string | null;
  investigation_id: string | null;
  anomaly_category: string;
  severity: string;
  mmsi: string | null;
  vessel_name: string | null;
  latitude: number;
  longitude: number;
  detected_at: string;
  created_at: string;
  updated_at: string;
  supporting_evidence: Record<string, unknown>;
  data_quality_status: string;
  coverage_status: string;
  investigation_status: string;
  alert_status: MaritimeAlertStatus;
  is_read: boolean;
  summary: string;
  advisory_note: string;
  audit_trail: AlertAuditEntry[];
  is_test_data: boolean;
}

export interface AlertGenerateResponse {
  evaluated_anomalies: number;
  new_alerts_created: number;
  duplicate_alerts_skipped: number;
  filtered_out_by_preferences: number;
  alerts: MaritimeAlertRecord[];
  email_dispatch_summary: string;
}

export interface AlertListResponse {
  alerts: MaritimeAlertRecord[];
  total: number;
  unread_count: number;
}

export interface AlertSummaryStats {
  total_alerts: number;
  unread_count: number;
  high_severity_count: number;
  medium_severity_count: number;
  low_severity_count: number;
  new_count: number;
  acknowledged_count: number;
  resolved_count: number;
  dismissed_count: number;
  by_category: Record<string, number>;
  recent_alerts: MaritimeAlertRecord[];
}

export interface NotificationPreferenceConfig {
  enabled_categories: string[];
  min_severity: "LOW" | "MEDIUM" | "HIGH";
  require_adequate_coverage: boolean;
  in_app_enabled: boolean;
  email_enabled: boolean;
  email_recipients: string[];
  smtp_configured: boolean;
  smtp_status_note: string;
  updated_at: string;
}

export interface NotificationPreferenceUpdate {
  enabled_categories?: string[];
  min_severity?: "LOW" | "MEDIUM" | "HIGH";
  require_adequate_coverage?: boolean;
  in_app_enabled?: boolean;
  email_enabled?: boolean;
  email_recipients?: string[];
}

export interface NotificationDeliveryLogRecord {
  notification_id: string;
  alert_id: string;
  channel: "IN_APP" | "EMAIL";
  status: "DELIVERED" | "SKIPPED" | "UNAVAILABLE" | "FAILED";
  recipient: string;
  title: string;
  detail: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationHistoryResponse {
  notifications: NotificationDeliveryLogRecord[];
  total: number;
  unread_in_app_count: number;
}

export interface AuditLogEntry {
  audit_id: string;
  timestamp: string;
  actor: string;
  action: string;
  resource: string;
  outcome: string;
  detail: string;
}

export interface AuditLogListResponse {
  items: AuditLogEntry[];
  total: number;
}
