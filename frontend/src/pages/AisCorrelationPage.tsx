import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  GitCompareArrows,
  History,
  Info,
  Play,
  Radio,
  Search,
  ShieldAlert,
  Ship,
} from "lucide-react";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type {
  AisFetchResponse,
  AisProviderId,
  AisVesselReport,
  CorrelatedSarTarget,
  CorrelationResult,
  CorrelationStatus,
  SarProcessingJob,
} from "../types";

const STATUS_BADGE_CLASS: Record<CorrelationStatus, string> = {
  MATCHED: "border-emerald-500/45 bg-emerald-950/50 text-emerald-300",
  UNMATCHED_WITH_AIS_COVERAGE: "border-rose-500/45 bg-rose-950/50 text-rose-300",
  AMBIGUOUS: "border-amber-500/45 bg-amber-950/50 text-amber-300",
  INSUFFICIENT_DATA: "border-slate-500/45 bg-slate-800/60 text-slate-300",
  PROVIDER_COVERAGE_MISMATCH: "border-purple-500/45 bg-purple-950/50 text-purple-300",
  AIS_DATA_UNAVAILABLE: "border-slate-500/45 bg-slate-900/80 text-slate-400",
};

const FETCH_STATUS_BADGE_CLASS: Record<
  | "PROVIDER_READY"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_COVERAGE_MISMATCH"
  | "FETCHING"
  | "FETCH_SUCCESS"
  | "FETCH_EMPTY"
  | "FETCH_FAILED"
  | "STALE_DATA",
  string
> = {
  PROVIDER_READY: "border-teal-500/45 bg-teal-950/50 text-teal-300",
  PROVIDER_NOT_CONFIGURED: "border-amber-500/45 bg-amber-950/50 text-amber-200",
  PROVIDER_COVERAGE_MISMATCH: "border-purple-500/45 bg-purple-950/50 text-purple-200",
  FETCHING: "border-sky-500/45 bg-sky-950/50 text-sky-200",
  FETCH_SUCCESS: "border-emerald-500/45 bg-emerald-950/50 text-emerald-300",
  FETCH_EMPTY: "border-slate-500/45 bg-slate-800/70 text-slate-300",
  FETCH_FAILED: "border-rose-500/45 bg-rose-950/50 text-rose-300",
  STALE_DATA: "border-orange-500/45 bg-orange-950/50 text-orange-200",
};

type FetchUiStatusCode = keyof typeof FETCH_STATUS_BADGE_CLASS;

const AIS_REGION_BBOX_PRESETS: Array<{
  label: string;
  bbox: [number, number, number, number];
  center: [number, number];
  zoom: number;
}> = [
  {
    label: "Baltic Sea / Gulf of Finland (Digitraffic Live Zone)",
    bbox: [19.5, 59.2, 27.5, 61.2],
    center: [60.15, 23.5],
    zoom: 6,
  },
  {
    label: "Norwegian Sea / Lofoten (BarentsWatch Zone)",
    bbox: [10.0, 66.5, 16.5, 69.5],
    center: [68.0, 13.25],
    zoom: 6,
  },
  {
    label: "Indian Ocean / Arabian Sea",
    bbox: [69.4, 19.62, 72.13, 21.57],
    center: [20.6, 70.75],
    zoom: 7,
  },
  {
    label: "Strait of Malacca",
    bbox: [98.43, -0.03, 100.98, 1.96],
    center: [1.0, 99.7],
    zoom: 7,
  },
  {
    label: "Mediterranean Sea (Sardinia–Sicily)",
    bbox: [7.16, 38.2, 10.55, 40.3],
    center: [39.25, 8.85],
    zoom: 7,
  },
];

function suggestAlternativesForBbox(
  bbox: [number, number, number, number] | null,
  providerId: AisProviderId
): string[] {
  const suggestions: string[] = [];
  if (bbox && boxesIntersect(bbox, [10.0, 53.0, 31.0, 66.0]) && providerId !== "digitraffic") {
    suggestions.push("Digitraffic Finland covers Baltic Sea / Gulf of Finland without an API key.");
  }
  if (bbox && boxesIntersect(bbox, [-5.0, 56.0, 36.0, 75.5]) && providerId !== "barentswatch") {
    suggestions.push("BarentsWatch covers Norway & Arctic waters (free developer OAuth2 client credentials).");
  }
  if (providerId === "digitraffic") {
    suggestions.push("Select a Baltic Sea SAR scene (10°E–31°E, 53°N–66°N) to query Digitraffic live AIS.");
  }
  suggestions.push(
    "For global oceans outside northern Europe, configure a legitimate commercial/satellite AIS provider via Global AIS Partner Gateway (GLOBAL_AIS_API_URL + GLOBAL_AIS_API_KEY). Note: AISStream.io shuts down Dec 31, 2026."
  );
  return suggestions;
}

function boxesIntersect(a: number[], b: number[]): boolean {
  if (a.length !== 4 || b.length !== 4) return false;
  const [wa, sa, ea, na] = a;
  const [wb, sb, eb, nb] = b;
  if (na < sb || nb < sa) return false;
  const lonInts = (w: number, e: number): [number, number][] =>
    w <= e ? [[w, e]] : [[w, 180], [-180, e]];
  for (const [w1, e1] of lonInts(wa, ea)) {
    for (const [w2, e2] of lonInts(wb, eb)) {
      if (!(e1 < w2 || e2 < w1)) return true;
    }
  }
  return false;
}

function formatBbox(b: number[] | undefined | null): string {
  if (!b || b.length !== 4) return "N/A";
  return `${b[0].toFixed(2)}°..${b[2].toFixed(2)}° lon, ${b[1].toFixed(2)}°..${b[3].toFixed(2)}° lat`;
}

export const AisCorrelationPage: React.FC = () => {
  const providersQuery = useApiQuery((signal) => apiClient.getAisProviders(signal), []);
  const jobsQuery = useApiQuery((signal) => apiClient.listSarJobs(signal), []);
  const historyQuery = useApiQuery((signal) => apiClient.getCorrelationHistory(signal), []);

  const completedJobs = useMemo<SarProcessingJob[]>(
    () => (jobsQuery.data?.jobs ?? []).filter((j) => j.status === "completed" && j.detections_count > 0),
    [jobsQuery.data]
  );

  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [provider, setProvider] = useState<AisProviderId>("digitraffic");
  const [regionPreset, setRegionPreset] = useState<string>("Use Selected SAR Scene Bounds");
  const [maxDistanceKm, setMaxDistanceKm] = useState<number>(5.0);
  const [maxTimeDiffMin, setMaxTimeDiffMin] = useState<number>(90);
  const [useDeadReckoning, setUseDeadReckoning] = useState<boolean>(true);

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchText, setSearchText] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"correlation" | "ais">("correlation");

  const [fetchingAis, setFetchingAis] = useState<boolean>(false);
  const [correlating, setCorrelating] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fetchFailureMsg, setFetchFailureMsg] = useState<string | null>(null);
  const [aisBatch, setAisBatch] = useState<AisFetchResponse | null>(null);
  const [corrResult, setCorrResult] = useState<CorrelationResult | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<CorrelatedSarTarget | null>(null);
  const [selectedAisVessel, setSelectedAisVessel] = useState<AisVesselReport | null>(null);

  useEffect(() => {
    if (!selectedJobId && completedJobs.length > 0) {
      setSelectedJobId(completedJobs[0].job_id);
    }
  }, [completedJobs, selectedJobId]);

  const activeJob = useMemo(
    () => completedJobs.find((j) => j.job_id === selectedJobId) ?? null,
    [completedJobs, selectedJobId]
  );

  const selectedSceneBounds = useMemo<[number, number, number, number] | null>(() => {
    const b = activeJob?.raster_metadata?.bounds_wgs84;
    if (b && b.length === 4) return [b[0], b[1], b[2], b[3]];
    if (corrResult?.scene_bbox?.length === 4) {
      return corrResult.scene_bbox as [number, number, number, number];
    }
    return null;
  }, [activeJob, corrResult]);

  const activeBbox = useMemo<[number, number, number, number] | null>(() => {
    if (regionPreset === "Use Selected SAR Scene Bounds") {
      return selectedSceneBounds;
    }
    return AIS_REGION_BBOX_PRESETS.find((p) => p.label === regionPreset)?.bbox ?? null;
  }, [regionPreset, selectedSceneBounds]);

  const mapViewport = useMemo(() => {
    if (activeBbox) {
      return {
        center: [
          (activeBbox[1] + activeBbox[3]) / 2,
          (activeBbox[0] + activeBbox[2]) / 2,
        ] as [number, number],
        zoom: 7,
      };
    }
    return { center: [20, 12] as [number, number], zoom: 2 };
  }, [activeBbox]);

  const activeProviderMeta = useMemo(
    () => (providersQuery.data?.providers ?? []).find((p) => p.provider_id === provider) ?? null,
    [providersQuery.data, provider]
  );

  const liveCoverageCompatible = useMemo(() => {
    if (!activeProviderMeta || !activeBbox) return true;
    return boxesIntersect(activeBbox, activeProviderMeta.coverage_bbox);
  }, [activeProviderMeta, activeBbox]);

  const sarCoverageCompatible = useMemo(() => {
    if (!activeProviderMeta || !selectedSceneBounds) return true;
    return boxesIntersect(selectedSceneBounds, activeProviderMeta.coverage_bbox);
  }, [activeProviderMeta, selectedSceneBounds]);

  const fetchStatusInfo = useMemo<{
    code: FetchUiStatusCode;
    title: string;
    reason: string;
    alternatives: string[];
  }>(() => {
    if (fetchingAis) {
      return {
        code: "FETCHING",
        title: "Fetching AIS Vessels",
        reason: `Querying ${activeProviderMeta?.name ?? provider} for bounds [${formatBbox(activeBbox)}]...`,
        alternatives: [],
      };
    }
    if (fetchFailureMsg) {
      return {
        code: "FETCH_FAILED",
        title: "AIS Fetch Failed",
        reason: fetchFailureMsg,
        alternatives: [],
      };
    }
    if (!activeBbox) {
      return {
        code: "PROVIDER_READY",
        title: "Awaiting Region Selection",
        reason: "Select a completed Phase 4 SAR scene or geographic region preset before fetching AIS.",
        alternatives: [],
      };
    }
    if (!liveCoverageCompatible && activeProviderMeta) {
      return {
        code: "PROVIDER_COVERAGE_MISMATCH",
        title: "Coverage Incompatible — Remote Fetch Blocked",
        reason: `${activeProviderMeta.name} supports ${activeProviderMeta.coverage} (${formatBbox(
          activeProviderMeta.coverage_bbox
        )}). Queried bounds [${formatBbox(activeBbox)}] lie outside this coverage zone.`,
        alternatives: suggestAlternativesForBbox(activeBbox, provider),
      };
    }
    if (activeProviderMeta && !activeProviderMeta.configured) {
      return {
        code: "PROVIDER_NOT_CONFIGURED",
        title:
          activeProviderMeta.status === "deprecated"
            ? "Legacy Provider Deprecated & Unconfigured"
            : "Provider Credentials Not Configured",
        reason:
          activeProviderMeta.deprecated_notice ??
          `${activeProviderMeta.name} requires ${activeProviderMeta.env_vars_required.join(", ")} in backend/.env. Synthetic vessels are never substituted.`,
        alternatives: suggestAlternativesForBbox(activeBbox, provider),
      };
    }
    if (aisBatch && aisBatch.provider === provider) {
      if (aisBatch.status === "ok") {
        return {
          code: "FETCH_SUCCESS",
          title: `Fetched ${aisBatch.deduplicated_vessels} Valid AIS Vessels`,
          reason:
            aisBatch.freshness_summary ??
            `Retrieved ${aisBatch.deduplicated_vessels} unique valid vessels from ${aisBatch.provider_name}.`,
          alternatives: [],
        };
      }
      if (aisBatch.status === "empty") {
        return {
          code: "FETCH_EMPTY",
          title: "Zero Vessels Reported in Region",
          reason:
            aisBatch.error_detail ??
            `${aisBatch.provider_name} returned 0 AIS vessel positions for [${formatBbox(aisBatch.bbox)}].`,
          alternatives: [],
        };
      }
      if (aisBatch.status === "stale_data") {
        return {
          code: "STALE_DATA",
          title: "Only Stale AIS Records Found",
          reason:
            aisBatch.error_detail ??
            `All ${aisBatch.data_quality?.stale_reports_excluded ?? 0} AIS broadcasts exceeded freshness threshold.`,
          alternatives: [],
        };
      }
      if (aisBatch.status === "coverage_mismatch") {
        return {
          code: "PROVIDER_COVERAGE_MISMATCH",
          title: "Provider Coverage Mismatch",
          reason: aisBatch.error_detail ?? "Target bounding box lies outside provider coverage.",
          alternatives: aisBatch.suggested_alternatives ?? suggestAlternativesForBbox(activeBbox, provider),
        };
      }
      if (aisBatch.status === "provider_not_configured") {
        return {
          code: "PROVIDER_NOT_CONFIGURED",
          title: "Provider Not Configured",
          reason: aisBatch.error_detail ?? "Missing backend AIS credentials.",
          alternatives: [],
        };
      }
      if (aisBatch.status === "error") {
        return {
          code: "FETCH_FAILED",
          title: "AIS Provider Error",
          reason: aisBatch.error_detail ?? "Upstream AIS provider failed to respond.",
          alternatives: [],
        };
      }
    }
    return {
      code: "PROVIDER_READY",
      title: "Provider Ready for Query",
      reason: `${activeProviderMeta?.name ?? provider} covers [${formatBbox(activeBbox)}]. Click "Fetch Live AIS Vessels" to query live telemetry.`,
      alternatives: [],
    };
  }, [fetchingAis, fetchFailureMsg, activeBbox, liveCoverageCompatible, activeProviderMeta, provider, aisBatch]);

  const handleSelectSarJob = (jobId: string) => {
    setSelectedJobId(jobId);
    setRegionPreset("Use Selected SAR Scene Bounds");
    setAisBatch(null);
    setCorrResult(null);
    setSelectedTarget(null);
    setSelectedAisVessel(null);
    setActionError(null);
    setFetchFailureMsg(null);
  };

  const handleSelectProvider = (nextProvider: AisProviderId) => {
    setProvider(nextProvider);
    setAisBatch(null);
    setCorrResult(null);
    setSelectedTarget(null);
    setSelectedAisVessel(null);
    setActionError(null);
    setFetchFailureMsg(null);
  };

  const handleSelectRegionPreset = (nextPreset: string) => {
    setRegionPreset(nextPreset);
    setAisBatch(null);
    setSelectedAisVessel(null);
    setActionError(null);
    setFetchFailureMsg(null);
  };

  const handleFetchAis = async () => {
    if (!activeBbox) {
      setActionError("Select a SAR scene or regional bounding box before fetching AIS vessels.");
      return;
    }
    setActionError(null);
    setFetchFailureMsg(null);
    setSelectedAisVessel(null);
    setSelectedTarget(null);

    if (!liveCoverageCompatible && activeProviderMeta) {
      const alts = suggestAlternativesForBbox(activeBbox, provider);
      setAisBatch({
        batch_id: `MISMATCH-${Date.now()}`,
        provider,
        provider_name: activeProviderMeta.name,
        provider_coverage_bbox: activeProviderMeta.coverage_bbox,
        status: "coverage_mismatch",
        bbox: activeBbox,
        start_time: null,
        end_time: null,
        retrieved_at: new Date().toISOString(),
        total_raw_reports: 0,
        deduplicated_vessels: 0,
        vessels: [],
        error_detail: `Blocked irrelevant fetch: Queried region [${formatBbox(
          activeBbox
        )}] lies outside ${activeProviderMeta.name} coverage (${activeProviderMeta.coverage}: ${formatBbox(
          activeProviderMeta.coverage_bbox
        )}).`,
        suggested_alternatives: alts,
        limitations_note: "Remote provider request prevented client-side & validated server-side.",
      });
      setActionError(
        `PROVIDER_COVERAGE_MISMATCH: ${activeProviderMeta.name} only supports ${activeProviderMeta.coverage} (${formatBbox(
          activeProviderMeta.coverage_bbox
        )}).`
      );
      return;
    }

    setFetchingAis(true);
    setCorrResult(null);
    try {
      const res = await apiClient.fetchAisData({
        provider,
        west: activeBbox[0],
        south: activeBbox[1],
        east: activeBbox[2],
        north: activeBbox[3],
      });
      setAisBatch(res);
      setActiveTab("ais");
      if (res.status === "ok" && res.vessels.length > 0) {
        setSelectedAisVessel(res.vessels[0]);
      } else if (res.status !== "ok") {
        setActionError(res.error_detail ?? `AIS status: ${res.status}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to fetch live AIS data.";
      setFetchFailureMsg(msg);
      setActionError(msg);
    } finally {
      setFetchingAis(false);
    }
  };

  const handleRunCorrelation = async () => {
    if (!selectedJobId) {
      setActionError("Select a completed Phase 4 SAR job before running correlation.");
      return;
    }
    setCorrelating(true);
    setActionError(null);
    setSelectedTarget(null);
    try {
      // Only reuse pre-fetched batch if same provider AND geographically compatible with SAR scene
      const canReuseBatch =
        aisBatch &&
        aisBatch.provider === provider &&
        aisBatch.status === "ok" &&
        selectedSceneBounds &&
        boxesIntersect(selectedSceneBounds, aisBatch.bbox);

      const res = await apiClient.correlateSarAndAis({
        sar_job_id: selectedJobId,
        provider,
        ais_batch_id: canReuseBatch ? aisBatch.batch_id : undefined,
        max_distance_km: maxDistanceKm,
        max_time_diff_minutes: maxTimeDiffMin,
        use_dead_reckoning: useDeadReckoning,
      });
      setCorrResult(res);
      setSelectedTarget(res.targets[0] ?? null);
      setActiveTab("correlation");
      historyQuery.refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "SAR–AIS correlation failed.");
    } finally {
      setCorrelating(false);
    }
  };

  const handleLoadHistory = (item: CorrelationResult) => {
    setCorrResult(item);
    setSelectedJobId(item.sar_job_id);
    setSelectedTarget(item.targets[0] ?? null);
    setSelectedAisVessel(null);
    setActionError(null);
  };

  const displayedAisVessels = useMemo<AisVesselReport[]>(() => {
    const base = corrResult ? corrResult.ais_vessels : aisBatch?.vessels ?? [];
    const q = searchText.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (v) =>
        v.mmsi.toLowerCase().includes(q) ||
        (v.vessel_name ?? "").toLowerCase().includes(q) ||
        (v.vessel_type ?? "").toLowerCase().includes(q)
    );
  }, [corrResult, aisBatch, searchText]);

  const displayedTargets = useMemo<CorrelatedSarTarget[]>(() => {
    const items = corrResult?.targets ?? [];
    const q = searchText.trim().toLowerCase();
    return items.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (q) {
        const hitDet = t.detection_id.toLowerCase().includes(q);
        const hitMmsi = (t.matched_mmsi ?? "").toLowerCase().includes(q);
        const hitName = (t.matched_vessel_name ?? "").toLowerCase().includes(q);
        if (!hitDet && !hitMmsi && !hitName) return false;
      }
      return true;
    });
  }, [corrResult, statusFilter, searchText]);

  const notEvaluatedCount = corrResult
    ? corrResult.summary.provider_coverage_mismatch +
      corrResult.summary.ais_data_unavailable +
      corrResult.summary.insufficient_data
    : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            AIS Integration &amp; Satellite–AIS Correlation Engine
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Regional coverage validation, AIS data quality filtering, and explainable SAR-to-AIS spatial/temporal correlation.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded border border-cyan-500/35 bg-cyan-950/50 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
          <GitCompareArrows className="h-3.5 w-3.5" />
          PHASE 5 · VALIDATED CORRELATION
        </span>
      </div>

      {/* AIS Provider Cards with Explicit Geographical Coverage */}
      {providersQuery.loading ? (
        <LoadingPanel message="Checking configured AIS providers & geographic coverage..." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(providersQuery.data?.providers ?? []).map((p) => {
            const isDeprecated = p.status === "deprecated";
            return (
              <div
                key={p.provider_id}
                onClick={() => handleSelectProvider(p.provider_id as AisProviderId)}
                className={`cursor-pointer rounded-lg border p-3.5 text-xs transition ${
                  provider === p.provider_id
                    ? "border-cyan-500/50 bg-[#0c1e3a]"
                    : isDeprecated
                    ? "border-slate-700/60 bg-[#081220] opacity-85 hover:border-slate-500/60"
                    : "border-[#1a3050] bg-[#0a1628] hover:border-cyan-500/30"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 font-semibold text-slate-100">
                    <Radio className={`h-4 w-4 ${isDeprecated ? "text-slate-500" : "text-sky-400"}`} />
                    <span>{p.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="rounded border border-slate-600/50 bg-[#081324] px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                      {p.is_global ? "GLOBAL" : "REGIONAL"}
                    </span>
                    {isDeprecated ? (
                      <span className="rounded border border-rose-500/45 bg-rose-950/50 px-1.5 py-0.5 font-mono text-[9px] uppercase text-rose-300">
                        DEPRECATED
                      </span>
                    ) : (
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                          p.configured
                            ? "border-teal-500/40 bg-teal-950/50 text-teal-300"
                            : "border-amber-500/40 bg-amber-950/50 text-amber-200"
                        }`}
                      >
                        {p.configured ? "PROVIDER_READY" : "PROVIDER_NOT_CONFIGURED"}
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-200">{p.coverage}</p>
                <p className="mt-0.5 font-mono text-[10px] text-cyan-300">
                  Bounds: [{formatBbox(p.coverage_bbox)}]
                </p>
                <p className="mt-1 text-[10px] text-slate-400">{p.temporal_mode}</p>
                {p.deprecated_notice && (
                  <p className="mt-1.5 rounded border border-rose-500/30 bg-rose-950/30 px-2 py-1 text-[10px] text-rose-200">
                    {p.deprecated_notice}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Control Panel & Compatibility Verification */}
      <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="corr-sar-job" className="mb-1 block text-[11px] font-medium text-slate-400">
              Completed Phase 4 SAR Job
            </label>
            <select
              id="corr-sar-job"
              value={selectedJobId}
              onChange={(e) => handleSelectSarJob(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
            >
              {completedJobs.length === 0 ? (
                <option value="">No completed SAR jobs available</option>
              ) : (
                completedJobs.map((j) => (
                  <option key={j.job_id} value={j.job_id}>
                    {j.job_id} ({j.detections_count} det) · {j.scene_id.slice(0, 22)}...
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="corr-provider" className="mb-1 block text-[11px] font-medium text-slate-400">
              AIS Data Provider
            </label>
            <select
              id="corr-provider"
              value={provider}
              onChange={(e) => handleSelectProvider(e.target.value as AisProviderId)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="digitraffic">Digitraffic Finland (Baltic Sea · Live Open API)</option>
              <option value="barentswatch">BarentsWatch Norway (Arctic/Norway · OAuth2)</option>
              <option value="global_ais_gateway">Global AIS Partner Gateway (Custom REST/GeoJSON)</option>
              <option value="aisstream">AISStream.io [Deprecated — Shutdown Dec 31, 2026]</option>
            </select>
          </div>

          <div>
            <label htmlFor="corr-region" className="mb-1 block text-[11px] font-medium text-slate-400">
              AIS Query Bounding Box
            </label>
            <select
              id="corr-region"
              value={regionPreset}
              onChange={(e) => handleSelectRegionPreset(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="Use Selected SAR Scene Bounds">
                Use Selected SAR Scene Bounds{selectedSceneBounds ? ` (${formatBbox(selectedSceneBounds)})` : ""}
              </option>
              {AIS_REGION_BBOX_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="corr-dist" className="mb-1 block text-[11px] font-medium text-slate-400">
                Max Dist (km)
              </label>
              <input
                id="corr-dist"
                type="number"
                min={0.2}
                max={50}
                step={0.5}
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2 py-1.5 font-mono text-xs text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="corr-time" className="mb-1 block text-[11px] font-medium text-slate-400">
                Max &Delta;t (min)
              </label>
              <input
                id="corr-time"
                type="number"
                min={1}
                max={1440}
                step={5}
                value={maxTimeDiffMin}
                onChange={(e) => setMaxTimeDiffMin(Number(e.target.value))}
                className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2 py-1.5 font-mono text-xs text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* SAR / Active Query Bounds vs AIS Coverage Compatibility Strip */}
        <div className="grid grid-cols-1 gap-2 rounded-md border border-[#162b49] bg-[#081324] p-2.5 text-[11px] md:grid-cols-3">
          <div>
            <span className="text-slate-400">Active AIS Query Bounds: </span>
            <span className="font-mono text-cyan-200">{formatBbox(activeBbox)}</span>
          </div>
          <div>
            <span className="text-slate-400">Provider Coverage ({activeProviderMeta?.name ?? provider}): </span>
            <span className="font-mono text-sky-200">
              {formatBbox(activeProviderMeta?.coverage_bbox)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                FETCH_STATUS_BADGE_CLASS[fetchStatusInfo.code]
              }`}
            >
              {fetchStatusInfo.code}
            </span>
          </div>
        </div>

        {/* Explicit Pre-Fetch / Post-Fetch Status Reason Panel */}
        <div className="rounded-md border border-[#162b49] bg-[#071222] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-100">{fetchStatusInfo.title}</span>
            {activeJob && (
              <span className="font-mono text-[10px] text-slate-400">
                SAR Scene: {formatBbox(selectedSceneBounds)} ·{" "}
                {sarCoverageCompatible ? "SAR-AIS Region Compatible" : "SAR Outside Provider Coverage"}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-300">{fetchStatusInfo.reason}</p>
          {fetchStatusInfo.alternatives.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-cyan-200/90">
              {fetchStatusInfo.alternatives.map((alt, i) => (
                <li key={i}>{alt}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#162b49] pt-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={useDeadReckoning}
              onChange={(e) => setUseDeadReckoning(e.target.checked)}
              className="rounded border-[#1d365a] bg-[#081324]"
            />
            <span>SOG/COG Dead-Reckoning Projection (when valid kinematics available)</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={fetchingAis}
              onClick={() => void handleFetchAis()}
              className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/45 bg-[#0d2444] px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-[#13335e] disabled:opacity-55"
            >
              <Ship className="h-3.5 w-3.5" />
              {fetchingAis ? "Fetching AIS..." : "Fetch Live AIS Vessels"}
            </button>
            <button
              type="button"
              disabled={correlating || !selectedJobId}
              onClick={() => void handleRunCorrelation()}
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/45 bg-[#0e3242] px-3 py-1.5 text-xs font-semibold text-teal-200 transition hover:bg-[#144358] disabled:opacity-55"
            >
              <Play className="h-3.5 w-3.5" />
              {correlating ? "Correlating..." : "Run SAR–AIS Correlation"}
            </button>
          </div>
        </div>

        {!sarCoverageCompatible && activeProviderMeta && (
          <div className="flex items-start gap-2.5 rounded border border-purple-500/40 bg-purple-950/30 p-3 text-xs text-purple-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
            <div>
              <span className="font-semibold">SAR Region Coverage Mismatch:</span> Selected SAR scene ({formatBbox(selectedSceneBounds)}) lies outside {activeProviderMeta.name} coverage ({formatBbox(activeProviderMeta.coverage_bbox)}). Running correlation will mark targets as <code className="font-mono">PROVIDER_COVERAGE_MISMATCH</code> instead of falsely flagging dark ships.
            </div>
          </div>
        )}

        {aisBatch?.data_quality && (aisBatch.status === "ok" || aisBatch.status === "empty" || aisBatch.status === "stale_data") && (
          <div className="grid grid-cols-2 gap-2 rounded border border-sky-500/25 bg-[#08172c] p-3 font-mono text-[11px] text-sky-100 md:grid-cols-6">
            <div>
              <span className="block text-[9px] uppercase text-slate-400">Provider</span>
              <span className="text-sky-200">{aisBatch.provider_name}</span>
            </div>
            <div>
              <span className="block text-[9px] uppercase text-slate-400">Valid / Stale</span>
              <span className="text-emerald-300">
                {aisBatch.data_quality.valid_unique_vessels} / {aisBatch.data_quality.stale_reports_excluded}
              </span>
            </div>
            <div>
              <span className="block text-[9px] uppercase text-slate-400">Dup / Invalid</span>
              <span className="text-amber-200">
                {aisBatch.data_quality.duplicate_reports_collapsed} /{" "}
                {aisBatch.data_quality.invalid_coord_reports + aisBatch.data_quality.invalid_timestamp_reports}
              </span>
            </div>
            <div>
              <span className="block text-[9px] uppercase text-slate-400">Latest AIS Obs</span>
              <span className="text-cyan-200">
                {aisBatch.latest_observation_timestamp
                  ? aisBatch.latest_observation_timestamp.replace("T", " ").slice(0, 19)
                  : "None"}
              </span>
            </div>
            <div className="md:col-span-2">
              <span className="block text-[9px] uppercase text-slate-400">Data Freshness</span>
              <span className="text-slate-200">
                {aisBatch.freshness_summary ?? "No freshness metadata reported."}
              </span>
            </div>
          </div>
        )}

        {actionError && (
          <div className="flex items-start gap-2.5 rounded border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{actionError}</span>
          </div>
        )}
      </div>

      {/* Explicit Unsuccessful Evaluation Reason Banner */}
      {corrResult && corrResult.evaluation_outcome !== "EVALUATED" && corrResult.unsuccessful_reason && (
        <div className="flex items-start gap-3 rounded-lg border border-purple-500/40 bg-purple-950/25 p-4 text-xs text-purple-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
          <div>
            <div className="font-semibold">
              Correlation Not Evaluated — {corrResult.evaluation_outcome}
            </div>
            <p className="mt-1 text-purple-200/90">{corrResult.unsuccessful_reason}</p>
            <p className="mt-1 text-[11px] text-slate-300">
              All {corrResult.summary.total_sar_detections} SAR targets were excluded from matching evaluation and are NOT reported as unmatched or dark vessels.
            </p>
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      {corrResult && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-3">
            <span className="text-[11px] text-slate-400">SAR Targets</span>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-100">
              {corrResult.summary.total_sar_detections}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-[#081d22] p-3">
            <span className="text-[11px] text-emerald-300">MATCHED</span>
            <div className="mt-1 font-mono text-xl font-semibold text-emerald-300">
              {corrResult.summary.matched}
            </div>
          </div>
          <div className="rounded-lg border border-rose-500/30 bg-[#1f0d1b] p-3">
            <span className="text-[11px] text-rose-300">UNMATCHED (w/ Coverage)</span>
            <div className="mt-1 font-mono text-xl font-semibold text-rose-300">
              {corrResult.summary.unmatched_with_ais_coverage}
            </div>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-[#1e180c] p-3">
            <span className="text-[11px] text-amber-300">AMBIGUOUS</span>
            <div className="mt-1 font-mono text-xl font-semibold text-amber-300">
              {corrResult.summary.ambiguous}
            </div>
          </div>
          <div className="rounded-lg border border-purple-500/30 bg-[#18102a] p-3">
            <span className="text-[11px] text-purple-300">NOT EVALUATED</span>
            <div className="mt-1 font-mono text-xl font-semibold text-purple-200">
              {notEvaluatedCount}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              Cov:{corrResult.summary.provider_coverage_mismatch} Unav:{corrResult.summary.ais_data_unavailable} Ins:{corrResult.summary.insufficient_data}
            </div>
          </div>
          <div className="rounded-lg border border-sky-500/30 bg-[#091c34] p-3">
            <span className="text-[11px] text-sky-300">AIS (In Window / Stale)</span>
            <div className="mt-1 font-mono text-lg font-semibold text-sky-200">
              {corrResult.summary.ais_vessels_within_time_window} / {corrResult.summary.stale_ais_vessels_excluded}
            </div>
          </div>
        </div>
      )}

      {/* Interactive 2D/3D Map + Explainable Target / AIS Vessel Inspector */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <GeospatialViewport
            title={`SAR Targets (${corrResult?.targets.length ?? 0}) & Valid Live AIS (${displayedAisVessels.length})`}
            vessels={[]}
            aisVessels={displayedAisVessels}
            correlatedTargets={corrResult?.targets ?? []}
            selectedAisMmsi={selectedAisVessel?.mmsi ?? null}
            selectedCorrelatedId={selectedTarget?.detection_id ?? null}
            searchBbox={activeBbox}
            center={mapViewport.center}
            zoom={mapViewport.zoom}
            heightClass="h-[460px]"
            onSelectAisVessel={(v) => {
              setSelectedAisVessel(v);
              setSelectedTarget(null);
            }}
            onSelectCorrelatedTarget={(t) => {
              setSelectedTarget(t);
              setSelectedAisVessel(null);
            }}
          />
        </div>

        {/* Right Detail Panel */}
        <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          {selectedTarget ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
                <div className="flex items-center gap-2">
                  <Crosshair className="h-4 w-4 text-cyan-400" />
                  <span className="font-mono text-sm font-semibold text-slate-100">
                    {selectedTarget.detection_id}
                  </span>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    STATUS_BADGE_CLASS[selectedTarget.status]
                  }`}
                >
                  {selectedTarget.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">SAR Coords</span>
                  <div className="text-slate-100">
                    {selectedTarget.sar_latitude.toFixed(4)}, {selectedTarget.sar_longitude.toFixed(4)}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">Matched MMSI / Name</span>
                  <div className="truncate text-emerald-300">
                    {selectedTarget.matched_mmsi
                      ? `${selectedTarget.matched_mmsi}${selectedTarget.matched_vessel_name ? ` · ${selectedTarget.matched_vessel_name}` : ""}`
                      : "None"}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">Distance / Proj.</span>
                  <div className="text-cyan-200">
                    {selectedTarget.distance_km !== null
                      ? `${selectedTarget.distance_km.toFixed(2)} km`
                      : "N/A"}
                    {selectedTarget.projected_distance_km !== null
                      ? ` → ${selectedTarget.projected_distance_km.toFixed(2)} km`
                      : ""}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">&Delta;t / Confidence</span>
                  <div className="text-slate-100">
                    {selectedTarget.time_diff_minutes !== null
                      ? `${selectedTarget.time_diff_minutes.toFixed(1)} min`
                      : "N/A"}{" "}
                    ·{" "}
                    {selectedTarget.confidence_score !== null
                      ? `${(selectedTarget.confidence_score * 100).toFixed(1)}%`
                      : "N/A"}
                  </div>
                </div>
              </div>

              <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-[11px] text-slate-200">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Match Explanation &amp; Confidence Formula
                </div>
                <p>{selectedTarget.explanation}</p>
                {corrResult && (
                  <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                    {corrResult.scoring_formula}
                  </p>
                )}
              </div>

              {selectedTarget.candidate_matches.length > 0 && (
                <div className="rounded border border-[#162b49] bg-[#081324] p-2.5">
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Candidate AIS Evidence ({selectedTarget.candidate_matches.length})
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto font-mono text-[10px]">
                    {selectedTarget.candidate_matches.map((cm) => (
                      <div
                        key={cm.mmsi}
                        className="rounded bg-[#0c1a30] px-2 py-1 text-slate-300"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold">
                            {cm.mmsi} {cm.vessel_name ?? ""}
                          </span>
                          <span className="shrink-0 text-cyan-300">
                            {cm.effective_distance_km.toFixed(2)} km · {cm.combined_score.toFixed(3)}
                          </span>
                        </div>
                        <div className="text-[9px] text-slate-400">{cm.projection_note}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 rounded border border-dashed border-[#24416b] bg-[#081324] p-2 text-[11px] text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{selectedTarget.limitation_note}</span>
              </div>
            </div>
          ) : selectedAisVessel ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#162b49] pb-2.5">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-sky-400" />
                  <span className="font-mono text-sm font-semibold text-sky-300">
                    MMSI {selectedAisVessel.mmsi}
                  </span>
                </div>
                <span className="rounded border border-sky-500/40 bg-sky-950/50 px-2 py-0.5 font-mono text-[10px] uppercase text-sky-200">
                  {selectedAisVessel.provider}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-100">
                {selectedAisVessel.vessel_name ?? "Unnamed AIS Vessel"}
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">Position</span>
                  <div className="text-slate-100">
                    {selectedAisVessel.latitude.toFixed(4)}, {selectedAisVessel.longitude.toFixed(4)}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">SOG / COG / HDG</span>
                  <div className="text-cyan-200">
                    {selectedAisVessel.speed_knots ?? "N/A"} kn · {selectedAisVessel.course_deg ?? "N/A"}&deg; · {selectedAisVessel.heading_deg ?? "N/A"}&deg;
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">Vessel Type / IMO</span>
                  <div className="text-slate-200">
                    {selectedAisVessel.vessel_type ?? "Unknown"} · {selectedAisVessel.imo ?? "N/A"}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-[10px] text-slate-400">AIS Timestamp (UTC)</span>
                  <div className="text-slate-200">
                    {selectedAisVessel.ais_timestamp.replace("T", " ").slice(0, 19)}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
              <CheckCircle2 className="h-6 w-6 text-slate-500" />
              <p>
                Click any SAR target marker, AIS vessel arrow, or table row to inspect spatial/temporal evidence or AIS telemetry.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Tabbed Results & AIS Table */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("correlation")}
              className={`rounded px-3 py-1 font-medium transition ${
                activeTab === "correlation"
                  ? "bg-[#122a4d] text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              SAR–AIS Correlation Results ({displayedTargets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ais")}
              className={`rounded px-3 py-1 font-medium transition ${
                activeTab === "ais"
                  ? "bg-[#122a4d] text-sky-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Fetched Live AIS Vessels ({displayedAisVessels.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search MMSI, vessel, DET-ID..."
              aria-label="Filter correlation results"
              className="w-48 rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500"
            />
            {activeTab === "correlation" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by matching status"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                <option value="MATCHED">MATCHED</option>
                <option value="UNMATCHED_WITH_AIS_COVERAGE">UNMATCHED_WITH_AIS_COVERAGE</option>
                <option value="AMBIGUOUS">AMBIGUOUS</option>
                <option value="PROVIDER_COVERAGE_MISMATCH">PROVIDER_COVERAGE_MISMATCH</option>
                <option value="AIS_DATA_UNAVAILABLE">AIS_DATA_UNAVAILABLE</option>
                <option value="INSUFFICIENT_DATA">INSUFFICIENT_DATA</option>
              </select>
            )}
          </div>
        </div>

        {activeTab === "correlation" ? (
          displayedTargets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {corrResult
                ? "No correlation targets match the active filters."
                : "Select a completed Phase 4 SAR job above and click Run SAR–AIS Correlation."}
            </div>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Detection ID</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Matched MMSI / Vessel</th>
                    <th className="px-3.5 py-2.5">Offset (km)</th>
                    <th className="px-3.5 py-2.5">&Delta;t (min)</th>
                    <th className="px-3.5 py-2.5">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#132642]">
                  {displayedTargets.map((t) => {
                    const isSel = selectedTarget?.detection_id === t.detection_id;
                    return (
                      <tr
                        key={t.detection_id}
                        onClick={() => {
                          setSelectedTarget(t);
                          setSelectedAisVessel(null);
                        }}
                        className={`cursor-pointer transition ${
                          isSel ? "bg-[#122b4f]" : "hover:bg-[#0e1e36]"
                        }`}
                      >
                        <td className="px-3.5 py-2 font-mono font-semibold text-cyan-300">
                          {t.detection_id}
                        </td>
                        <td className="px-3.5 py-2">
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                              STATUS_BADGE_CLASS[t.status]
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 font-mono text-slate-200">
                          {t.matched_mmsi
                            ? `${t.matched_mmsi}${t.matched_vessel_name ? ` · ${t.matched_vessel_name}` : ""}`
                            : "—"}
                        </td>
                        <td className="px-3.5 py-2 font-mono text-slate-300">
                          {t.distance_km !== null ? `${t.distance_km.toFixed(2)} km` : "—"}
                        </td>
                        <td className="px-3.5 py-2 font-mono text-slate-300">
                          {t.time_diff_minutes !== null ? `${t.time_diff_minutes.toFixed(1)}` : "—"}
                        </td>
                        <td className="px-3.5 py-2 font-mono text-teal-300">
                          {t.confidence_score !== null
                            ? `${(t.confidence_score * 100).toFixed(1)}%`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : displayedAisVessels.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No live AIS vessel broadcasts loaded for the selected region or provider.
          </div>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">MMSI</th>
                  <th className="px-3.5 py-2.5">Vessel Name</th>
                  <th className="px-3.5 py-2.5">Type</th>
                  <th className="px-3.5 py-2.5">Coords</th>
                  <th className="px-3.5 py-2.5">SOG / COG</th>
                  <th className="px-3.5 py-2.5">AIS Time (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132642]">
                {displayedAisVessels.slice(0, 120).map((v) => (
                  <tr
                    key={v.mmsi}
                    onClick={() => {
                      setSelectedAisVessel(v);
                      setSelectedTarget(null);
                    }}
                    className={`cursor-pointer transition ${
                      selectedAisVessel?.mmsi === v.mmsi ? "bg-[#122b4f]" : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <td className="px-3.5 py-2 font-mono font-semibold text-sky-300">
                      {v.mmsi}
                    </td>
                    <td className="px-3.5 py-2 text-slate-100">
                      {v.vessel_name ?? "Not available"}
                    </td>
                    <td className="px-3.5 py-2 text-slate-300">
                      {v.vessel_type ?? "Unknown"}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-slate-300">
                      {v.latitude.toFixed(4)}, {v.longitude.toFixed(4)}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-cyan-200">
                      {v.speed_knots ?? "—"} kn · {v.course_deg ?? "—"}&deg;
                    </td>
                    <td className="px-3.5 py-2 font-mono text-slate-400">
                      {v.ais_timestamp.replace("T", " ").slice(0, 19)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Correlation History */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              SAR–AIS Correlation History ({historyQuery.data?.total ?? 0})
            </h2>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            Click any stored run to inspect evidence
          </span>
        </div>
        {(historyQuery.data?.correlations ?? []).length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-400">
            No SAR–AIS correlation runs saved yet.
          </div>
        ) : (
          <div className="divide-y divide-[#132642]">
            {(historyQuery.data?.correlations ?? []).slice(0, 8).map((item) => (
              <button
                key={item.correlation_id}
                type="button"
                onClick={() => handleLoadHistory(item)}
                className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition hover:bg-[#0e1e36] ${
                  corrResult?.correlation_id === item.correlation_id ? "bg-[#102544]" : ""
                }`}
              >
                <div>
                  <span className="font-mono font-semibold text-cyan-300">
                    {item.correlation_id}
                  </span>{" "}
                  <span className="font-mono text-slate-300">· {item.scene_id}</span>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Provider: {item.ais_provider} · Outcome: {item.evaluation_outcome ?? "EVALUATED"} ·{" "}
                    {item.scene_acquired_at.replace("T", " ").slice(0, 19)} UTC
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <span className="text-emerald-300">{item.summary.matched} matched</span>
                  <span className="text-rose-300">
                    {item.summary.unmatched_with_ais_coverage} unmatched
                  </span>
                  <span className="text-amber-300">{item.summary.ambiguous} ambig.</span>
                  <span className="text-purple-300">
                    {item.summary.provider_coverage_mismatch} mismatch
                  </span>
                  <span className="text-slate-400">
                    {item.summary.ais_data_unavailable + item.summary.insufficient_data} insuff/unav
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
