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
  AnomalyAnalysisRequest,
  AnomalyAnalysisResponse,
  AnomalyCategory,
  AnomalyEvaluationStatus,
  AnomalyHistoryResponse,
  AnomalyListResponse,
  AnomalyRecord,
  AnomalySeverityLevel,
  AnomalySummaryStats,
  CorrelationHistoryResponse,
  CorrelationRequest,
  CorrelationResult,
  CoverageListResponse,
  DashboardSummaryResponse,
  EnvironmentAlertsResponse,
  HealthResponse,
  InvestigationListResponse,
  LlmProviderStatus,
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

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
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
};
