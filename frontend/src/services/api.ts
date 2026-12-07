import type {
  DashboardSummaryResponse,
  EnvironmentAlertsResponse,
  HealthResponse,
  InvestigationListResponse,
  ReportListResponse,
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
    throw new Error(`API request failed (${response.status} ${response.statusText})`);
  }

  return (await response.json()) as T;
}

export const apiClient = {
  getHealth: (signal?: AbortSignal) => fetchJson<HealthResponse>("/health", signal),

  getDashboardSummary: (signal?: AbortSignal) =>
    fetchJson<DashboardSummaryResponse>("/dashboard/summary", signal),

  getVessels: (
    params?: { region?: string; status?: string; source?: string; search?: string },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.region && params.region !== "All Regions") {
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
    const qs = query.toString();
    return fetchJson<VesselListResponse>(`/vessels${qs ? `?${qs}` : ""}`, signal);
  },

  getInvestigations: (
    params?: { status?: string; severity?: string },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    if (params?.status && params.status !== "All Statuses") {
      query.set("status", params.status);
    }
    if (params?.severity && params.severity !== "All Severities") {
      query.set("severity", params.severity);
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
    if (params?.region && params.region !== "All Regions") {
      query.set("region", params.region);
    }
    const qs = query.toString();
    return fetchJson<EnvironmentAlertsResponse>(
      `/environment/alerts${qs ? `?${qs}` : ""}`,
      signal
    );
  },

  getReports: (signal?: AbortSignal) =>
    fetchJson<ReportListResponse>("/reports", signal),

  getSettingsOverview: (signal?: AbortSignal) =>
    fetchJson<SettingsOverviewResponse>("/settings/overview", signal),
};
