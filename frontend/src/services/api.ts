import type {
  AisBatchListResponse,
  AisFetchRequest,
  AisFetchResponse,
  AisProvidersResponse,
  AisVesselReport,
  AiInvestigationListResponse,
  AiInvestigationRequest,
  AiInvestigationResult,
  AiInvestigationSummaryResponse,
  AlertGenerateResponse,
  AlertListResponse,
  AlertSummaryStats,
  AnomalyAnalysisRequest,
  AnomalyAnalysisResponse,
  AnomalyCategory,
  AnomalyEvaluationStatus,
  AnomalyHistoryResponse,
  AnomalyListResponse,
  AnomalyRecord,
  AnomalySeverityLevel,
  AnomalySummaryStats,
  AuditLogListResponse,
  CorrelationHistoryResponse,
  CorrelationRequest,
  CorrelationResult,
  CoverageListResponse,
  DashboardSummaryResponse,
  EnvironmentAlertsResponse,
  HealthResponse,
  InvestigationListResponse,
  InvestigationReportListResponse,
  InvestigationReportRecord,
  LlmProviderStatus,
  MaritimeAlertRecord,
  NotificationHistoryResponse,
  NotificationPreferenceConfig,
  NotificationPreferenceUpdate,
  ReportListResponse,
  SarDetectionsResponse,
  SarJobListResponse,
  SarProcessingJob,
  SarProcessingRequest,
  SatelliteHealthResponse,
  SatelliteObservation,
  SatelliteSearchResponse,
  SettingsOverviewResponse,
  VesselListResponse,
} from "../types";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

const API_ACCESS_TOKEN: string = import.meta.env.VITE_API_ACCESS_TOKEN || "";

function buildAuthHeaders(isJson = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (isJson) headers["Content-Type"] = "application/json";
  if (API_ACCESS_TOKEN) headers["X-API-Key"] = API_ACCESS_TOKEN;
  return headers;
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: buildAuthHeaders(false),
    signal,
  });

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body?.detail) {
        detail = body.detail;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export const apiClient = {
  getHealth: (signal?: AbortSignal) => fetchJson<HealthResponse>("/health", signal),

  getDashboardSummary: (region?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    if (region && region !== "Global View" && region !== "All Regions") {
      query.set("region", region);
    }
    const qs = query.toString();
    return fetchJson<DashboardSummaryResponse>(
      `/dashboard/summary${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getVessels: (
    params?: {
      region?: string;
      status?: string;
      source?: string;
      search?: string;
      sortOrder?: "asc" | "desc";
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.region && params.region !== "All Regions" && params.region !== "Global View") {
      query.set("region", params.region);
    }
    if (params?.status && params.status !== "All Statuses") {
      query.set("status", params.status);
    }
    if (params?.source && params.source !== "All Sources") {
      query.set("source", params.source);
    }
    if (params?.search?.trim()) {
      query.set("search", params.search.trim());
    }
    if (params?.sortOrder) {
      query.set("sort_order", params.sortOrder);
    }
    const qs = query.toString();
    return fetchJson<VesselListResponse>(`/vessels${qs ? `?${qs}` : ""}`, signal);
  },

  getInvestigations: (
    params?: { status?: string; severity?: string; region?: string },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.status && params.status !== "All Statuses") {
      query.set("status", params.status);
    }
    if (params?.severity && params.severity !== "All Severities") {
      query.set("severity", params.severity);
    }
    if (params?.region && params.region !== "All Regions" && params.region !== "Global View") {
      query.set("region", params.region);
    }
    const qs = query.toString();
    return fetchJson<InvestigationListResponse>(
      `/investigations${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getEnvironmentAlerts: (
    params?: { severity?: string; region?: string },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.severity && params.severity !== "All Severities") {
      query.set("severity", params.severity);
    }
    if (params?.region && params.region !== "All Regions" && params.region !== "Global View") {
      query.set("region", params.region);
    }
    const qs = query.toString();
    return fetchJson<EnvironmentAlertsResponse>(
      `/environment/alerts${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getCoverageZones: (region?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    if (region && region !== "All Regions" && region !== "Global View") {
      query.set("region", region);
    }
    const qs = query.toString();
    return fetchJson<CoverageListResponse>(
      `/coverage${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getReports: (signal?: AbortSignal) =>
    fetchJson<ReportListResponse>("/reports", signal),

  getSettingsOverview: (signal?: AbortSignal) =>
    fetchJson<SettingsOverviewResponse>("/settings/overview", signal),

  getSatelliteHealth: (signal?: AbortSignal) =>
    fetchJson<SatelliteHealthResponse>("/satellite/health", signal),

  searchSatelliteObservations: (
    params: {
      west: number;
      south: number;
      east: number;
      north: number;
      startDate?: string;
      endDate?: string;
      limit?: number;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams({
      west: String(params.west),
      south: String(params.south),
      east: String(params.east),
      north: String(params.north),
      limit: String(params.limit ?? 12),
    });
    if (params.startDate?.trim()) {
      query.set("start_date", params.startDate.trim());
    }
    if (params.endDate?.trim()) {
      query.set("end_date", params.endDate.trim());
    }
    return fetchJson<SatelliteSearchResponse>(
      `/satellite/search?${query.toString()}`,
      signal
    );
  },

  getSatelliteObservation: (observationId: string, signal?: AbortSignal) =>
    fetchJson<SatelliteObservation>(
      `/satellite/observations/${encodeURIComponent(observationId)}`,
      signal
    ),

  startSarProcessing: async (
    payload: SarProcessingRequest
  ): Promise<SarProcessingJob> => {
    const response = await fetch(`${API_BASE_URL}/satellite/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore non-JSON body
      }
      throw new Error(detail);
    }
    return (await response.json()) as SarProcessingJob;
  },

  listSarJobs: (signal?: AbortSignal) =>
    fetchJson<SarJobListResponse>("/satellite/jobs", signal),

  getSarJobStatus: (jobId: string, signal?: AbortSignal) =>
    fetchJson<SarProcessingJob>(
      `/satellite/jobs/${encodeURIComponent(jobId)}`,
      signal
    ),

  getSarJobDetections: (jobId: string, signal?: AbortSignal) =>
    fetchJson<SarDetectionsResponse>(
      `/satellite/jobs/${encodeURIComponent(jobId)}/detections`,
      signal
    ),

  getSarJobGeojson: (jobId: string, signal?: AbortSignal) =>
    fetchJson<Record<string, unknown>>(
      `/satellite/jobs/${encodeURIComponent(jobId)}/geojson`,
      signal
    ),

  // Phase 5 AIS & SAR-AIS Correlation
  getAisProviders: (signal?: AbortSignal) =>
    fetchJson<AisProvidersResponse>("/ais/providers", signal),

  fetchAisData: async (payload: AisFetchRequest): Promise<AisFetchResponse> => {
    const response = await fetch(`${API_BASE_URL}/ais/fetch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as AisFetchResponse;
  },

  listAisBatches: (signal?: AbortSignal) =>
    fetchJson<AisBatchListResponse>("/ais/batches", signal),

  listAisVessels: (params?: { batchId?: string; search?: string }, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    if (params?.batchId) query.set("batch_id", params.batchId);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return fetchJson<AisVesselReport[]>(`/ais/vessels${qs ? `?${qs}` : ""}`, signal);
  },

  correlateSarAndAis: async (payload: CorrelationRequest): Promise<CorrelationResult> => {
    const response = await fetch(`${API_BASE_URL}/ais/correlate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as CorrelationResult;
  },

  getCorrelationHistory: (signal?: AbortSignal) =>
    fetchJson<CorrelationHistoryResponse>("/ais/correlations", signal),

  getCorrelationResult: (correlationId: string, signal?: AbortSignal) =>
    fetchJson<CorrelationResult>(
      `/ais/correlations/${encodeURIComponent(correlationId)}`,
      signal
    ),

  // Phase 6 Evidence-Based Maritime Anomaly Detection
  getAnomalySummary: (signal?: AbortSignal) =>
    fetchJson<AnomalySummaryStats>("/anomalies/summary", signal),

  runAnomalyAnalysis: async (
    payload: AnomalyAnalysisRequest
  ): Promise<AnomalyAnalysisResponse> => {
    const response = await fetch(`${API_BASE_URL}/anomalies/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as AnomalyAnalysisResponse;
  },

  listAnomalies: (
    params?: {
      category?: AnomalyCategory;
      severity?: AnomalySeverityLevel;
      evaluation_status?: AnomalyEvaluationStatus;
      sar_job_id?: string;
      mmsi?: string;
      search?: string;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.category) query.set("category", params.category);
    if (params?.severity) query.set("severity", params.severity);
    if (params?.evaluation_status) query.set("evaluation_status", params.evaluation_status);
    if (params?.sar_job_id) query.set("sar_job_id", params.sar_job_id);
    if (params?.mmsi) query.set("mmsi", params.mmsi);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return fetchJson<AnomalyListResponse>(`/anomalies${qs ? `?${qs}` : ""}`, signal);
  },

  getAnomaliesByCategory: (category: AnomalyCategory, signal?: AbortSignal) =>
    fetchJson<AnomalyListResponse>(`/anomalies/category/${encodeURIComponent(category)}`, signal),

  getAnomaliesBySeverity: (severity: AnomalySeverityLevel, signal?: AbortSignal) =>
    fetchJson<AnomalyListResponse>(`/anomalies/severity/${encodeURIComponent(severity)}`, signal),

  getAnomaliesBySarJob: (sarJobId: string, signal?: AbortSignal) =>
    fetchJson<AnomalyListResponse>(`/anomalies/sar-job/${encodeURIComponent(sarJobId)}`, signal),

  getAnomalyDetail: (anomalyId: string, signal?: AbortSignal) =>
    fetchJson<AnomalyRecord>(`/anomalies/${encodeURIComponent(anomalyId)}`, signal),

  getAnomalyHistory: (sarJobId?: string, signal?: AbortSignal) => {
    const qs = sarJobId ? `?sar_job_id=${encodeURIComponent(sarJobId)}` : "";
    return fetchJson<AnomalyHistoryResponse>(`/anomalies/history${qs}`, signal);
  },

  // Phase 7 Multi-Agent AI Maritime Investigations
  getAiLlmStatus: (signal?: AbortSignal) =>
    fetchJson<LlmProviderStatus>("/ai-investigations/llm-status", signal),

  getAiInvestigationSummary: (signal?: AbortSignal) =>
    fetchJson<AiInvestigationSummaryResponse>("/ai-investigations/summary", signal),

  runAiInvestigation: async (
    payload: AiInvestigationRequest
  ): Promise<AiInvestigationResult> => {
    const response = await fetch(`${API_BASE_URL}/ai-investigations/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as AiInvestigationResult;
  },

  listAiInvestigations: (
    params?: {
      status?: string;
      requires_review?: boolean;
      mmsi?: string;
      search?: string;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.status && params.status !== "ALL") query.set("status", params.status);
    if (typeof params?.requires_review === "boolean") {
      query.set("requires_review", String(params.requires_review));
    }
    if (params?.mmsi) query.set("mmsi", params.mmsi);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return fetchJson<AiInvestigationListResponse>(
      `/ai-investigations${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getAiInvestigationDetail: (investigationId: string, signal?: AbortSignal) =>
    fetchJson<AiInvestigationResult>(
      `/ai-investigations/${encodeURIComponent(investigationId)}`,
      signal
    ),

  // Phase 8 Evidence-Based Investigation Reports, Alert Centre & Notifications
  generateInvestigationReport: async (payload: {
    investigation_id: string;
    force_regenerate?: boolean;
  }): Promise<InvestigationReportRecord> => {
    const response = await fetch(`${API_BASE_URL}/reports/investigations/generate`, {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as InvestigationReportRecord;
  },

  listInvestigationReports: (
    params?: { investigation_id?: string; mmsi?: string; search?: string },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.investigation_id) query.set("investigation_id", params.investigation_id);
    if (params?.mmsi) query.set("mmsi", params.mmsi);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return fetchJson<InvestigationReportListResponse>(
      `/reports/investigations${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getInvestigationReportDetail: (reportId: string, signal?: AbortSignal) =>
    fetchJson<InvestigationReportRecord>(
      `/reports/investigations/${encodeURIComponent(reportId)}`,
      signal
    ),

  getInvestigationReportPdfUrl: (reportId: string) =>
    `${API_BASE_URL}/reports/investigations/${encodeURIComponent(reportId)}/pdf`,

  getAlertSummary: (signal?: AbortSignal) =>
    fetchJson<AlertSummaryStats>("/alerts/summary", signal),

  listAlerts: (
    params?: {
      severity?: string;
      category?: string;
      alert_status?: string;
      investigation_status?: string;
      date_from?: string;
      date_to?: string;
      search?: string;
    },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.severity && params.severity !== "ALL") query.set("severity", params.severity);
    if (params?.category && params.category !== "ALL") query.set("category", params.category);
    if (params?.alert_status && params.alert_status !== "ALL") {
      query.set("alert_status", params.alert_status);
    }
    if (params?.investigation_status && params.investigation_status !== "ALL") {
      query.set("investigation_status", params.investigation_status);
    }
    if (params?.date_from) query.set("date_from", params.date_from);
    if (params?.date_to) query.set("date_to", params.date_to);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return fetchJson<AlertListResponse>(`/alerts${qs ? `?${qs}` : ""}`, signal);
  },

  evaluateAlerts: async (payload?: {
    anomaly_id?: string | null;
    sar_job_id?: string | null;
  }): Promise<AlertGenerateResponse> => {
    const response = await fetch(`${API_BASE_URL}/alerts/evaluate`, {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload ?? {}),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as AlertGenerateResponse;
  },

  applyAlertAction: async (
    alertId: string,
    payload: { action: "ACKNOWLEDGE" | "RESOLVE" | "DISMISS" | "MARK_READ"; actor?: string; note?: string }
  ): Promise<MaritimeAlertRecord> => {
    const response = await fetch(`${API_BASE_URL}/alerts/${encodeURIComponent(alertId)}/action`, {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) detail = body.detail;
      } catch {
        // Ignore parse failure
      }
      throw new Error(detail);
    }
    return (await response.json()) as MaritimeAlertRecord;
  },

  getNotificationPreferences: (signal?: AbortSignal) =>
    fetchJson<NotificationPreferenceConfig>("/alerts/preferences", signal),

  updateNotificationPreferences: async (
    payload: NotificationPreferenceUpdate
  ): Promise<NotificationPreferenceConfig> => {
    const response = await fetch(`${API_BASE_URL}/alerts/preferences`, {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Failed to update preferences: ${response.status}`);
    }
    return (await response.json()) as NotificationPreferenceConfig;
  },

  getNotificationHistory: (signal?: AbortSignal) =>
    fetchJson<NotificationHistoryResponse>("/alerts/notifications/history", signal),

  markNotificationsRead: async (): Promise<{ marked_read_count: number }> => {
    const response = await fetch(`${API_BASE_URL}/alerts/notifications/mark-read`, {
      method: "POST",
      headers: buildAuthHeaders(true),
    });
    if (!response.ok) {
      throw new Error(`Failed to mark read: ${response.status}`);
    }
    return (await response.json()) as { marked_read_count: number };
  },

  getAuditLogs: (signal?: AbortSignal) =>
    fetchJson<AuditLogListResponse>("/settings/audit-logs", signal),
};
