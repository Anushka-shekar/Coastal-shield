import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Crosshair,
  Database,
  Filter,
  History,
  Info,
  Play,
  Radar,
  Search,
  ShieldAlert,
  Ship,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type {
  AnomalyAnalysisRunSummary,
  AnomalyCategory,
  AnomalyConfidenceLevel,
  AnomalyEvaluationStatus,
  AnomalyRecord,
  AnomalySeverityLevel,
  CorrelationResult,
  SarProcessingJob,
} from "../types";

const ALL_CATEGORIES: AnomalyCategory[] = [
  "DARK_VESSEL_CANDIDATE",
  "SAR_AIS_INCONSISTENCY",
  "AIS_GAP",
  "SPEED_ANOMALY",
  "LOITERING",
  "UNUSUAL_STOP",
  "ROUTE_DEVIATION",
  "POSSIBLE_RENDEZVOUS",
];

const CATEGORY_SHORT_LABEL: Record<AnomalyCategory, string> = {
  DARK_VESSEL_CANDIDATE: "Dark Vessel",
  SAR_AIS_INCONSISTENCY: "SAR-AIS Conflict",
  AIS_GAP: "AIS Gap",
  SPEED_ANOMALY: "Speed Anomaly",
  LOITERING: "Loitering",
  UNUSUAL_STOP: "Unusual Stop",
  ROUTE_DEVIATION: "Route Dev",
  POSSIBLE_RENDEZVOUS: "Rendezvous",
};

const SEVERITY_BADGE_CLASS: Record<AnomalySeverityLevel, string> = {
  HIGH: "border-rose-500/45 bg-rose-950/55 text-rose-300",
  MEDIUM: "border-amber-500/45 bg-amber-950/55 text-amber-300",
  LOW: "border-sky-500/45 bg-sky-950/55 text-sky-300",
};

const CONFIDENCE_BADGE_CLASS: Record<AnomalyConfidenceLevel, string> = {
  HIGH: "border-teal-500/45 bg-teal-950/50 text-teal-300",
  MEDIUM: "border-cyan-500/45 bg-cyan-950/50 text-cyan-200",
  LOW: "border-slate-500/45 bg-slate-800/70 text-slate-300",
};

const EVAL_STATUS_BADGE_CLASS: Record<AnomalyEvaluationStatus, string> = {
  ANOMALY_DETECTED: "border-rose-500/45 bg-rose-950/50 text-rose-200",
  NO_ANOMALY_DETECTED: "border-emerald-500/45 bg-emerald-950/50 text-emerald-300",
  INSUFFICIENT_DATA: "border-slate-500/45 bg-slate-800/70 text-slate-300",
  PROVIDER_COVERAGE_MISMATCH: "border-purple-500/45 bg-purple-950/50 text-purple-200",
  STALE_DATA: "border-orange-500/45 bg-orange-950/50 text-orange-200",
  PENDING_ANALYSIS: "border-sky-500/45 bg-sky-950/50 text-sky-200",
  ANALYSIS_FAILED: "border-red-500/45 bg-red-950/50 text-red-200",
};

function formatShortUtc(raw: string | null | undefined): string {
  if (!raw) return "N/A";
  return raw.replace("T", " ").slice(0, 19);
}

export const AnomalyDetectionPage: React.FC = () => {
  const navigate = useNavigate();
  const summaryQuery = useApiQuery((signal) => apiClient.getAnomalySummary(signal), []);
  const anomaliesQuery = useApiQuery((signal) => apiClient.listAnomalies(undefined, signal), []);
  const historyQuery = useApiQuery((signal) => apiClient.getAnomalyHistory(undefined, signal), []);
  const jobsQuery = useApiQuery((signal) => apiClient.listSarJobs(signal), []);
  const correlationsQuery = useApiQuery((signal) => apiClient.getCorrelationHistory(signal), []);
  const aisBatchesQuery = useApiQuery((signal) => apiClient.listAisBatches(signal), []);

  const completedJobs = useMemo<SarProcessingJob[]>(
    () => (jobsQuery.data?.jobs ?? []).filter((j) => j.status === "completed" && j.detections_count > 0),
    [jobsQuery.data]
  );
  const correlations = useMemo<CorrelationResult[]>(
    () => correlationsQuery.data?.correlations ?? [],
    [correlationsQuery.data]
  );

  // Analysis Execution Controls
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [selectedCorrelationId, setSelectedCorrelationId] = useState<string>("");
  const [selectedBatchId, setSelectedBatchId] = useState<string>("");
  const [includeStoredHistory, setIncludeStoredHistory] = useState<boolean>(true);
  const [aisGapMinutes, setAisGapMinutes] = useState<number>(180);
  const [darkMinSnr, setDarkMinSnr] = useState<number>(6.5);
  const [darkMinArea, setDarkMinArea] = useState<number>(250);
  const [speedJumpKn, setSpeedJumpKn] = useState<number>(15);
  const [loiteringMinHours, setLoiteringMinHours] = useState<number>(2.0);
  const [maxAisAgeMin, setMaxAisAgeMin] = useState<number>(120);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [investigatingId, setInvestigatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AnomalyAnalysisRunSummary | null>(null);

  // Table Filters & Selection
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterSarJob, setFilterSarJob] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterSeverity, setFilterSeverity] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [selectedAnomaly, setSelectedAnomaly] = useState<AnomalyRecord | null>(null);

  useEffect(() => {
    if (!selectedJobId && completedJobs.length > 0) {
      setSelectedJobId(completedJobs[0].job_id);
    }
  }, [completedJobs, selectedJobId]);

  const matchingCorrelations = useMemo(
    () =>
      selectedJobId
        ? correlations.filter((c) => c.sar_job_id === selectedJobId)
        : correlations,
    [correlations, selectedJobId]
  );

  useEffect(() => {
    if (matchingCorrelations.length > 0) {
      if (!matchingCorrelations.some((c) => c.correlation_id === selectedCorrelationId)) {
        setSelectedCorrelationId(matchingCorrelations[0].correlation_id);
      }
    } else {
      setSelectedCorrelationId("");
    }
  }, [matchingCorrelations, selectedCorrelationId]);

  const latestRun = useMemo<AnomalyAnalysisRunSummary | null>(
    () => activeRun ?? historyQuery.data?.runs[0] ?? null,
    [activeRun, historyQuery.data]
  );

  const allAnomalies = useMemo<AnomalyRecord[]>(
    () => anomaliesQuery.data?.anomalies ?? [],
    [anomaliesQuery.data]
  );

  useEffect(() => {
    if (!selectedAnomaly && allAnomalies.length > 0) {
      setSelectedAnomaly(allAnomalies[0]);
    }
  }, [allAnomalies, selectedAnomaly]);

  const distinctJobFilterOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const a of allAnomalies) {
      if (a.sar_job_id) ids.add(a.sar_job_id);
    }
    return Array.from(ids);
  }, [allAnomalies]);

  const filteredAnomalies = useMemo<AnomalyRecord[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAnomalies.filter((a) => {
      if (filterSarJob !== "ALL" && a.sar_job_id !== filterSarJob) return false;
      if (filterCategory !== "ALL" && a.category !== filterCategory) return false;
      if (filterSeverity !== "ALL" && a.severity !== filterSeverity) return false;
      if (filterStatus !== "ALL" && a.evaluation_status !== filterStatus) return false;
      if (q) {
        const hitId = a.anomaly_id.toLowerCase().includes(q);
        const hitMmsi = (a.mmsi ?? "").toLowerCase().includes(q);
        const hitSec = (a.secondary_mmsi ?? "").toLowerCase().includes(q);
        const hitName = (a.vessel_name ?? "").toLowerCase().includes(q);
        const hitDet = (a.sar_detection_id ?? "").toLowerCase().includes(q);
        if (!hitId && !hitMmsi && !hitSec && !hitName && !hitDet) return false;
      }
      return true;
    });
  }, [allAnomalies, filterSarJob, filterCategory, filterSeverity, filterStatus, searchQuery]);

  const mapViewport = useMemo(() => {
    if (selectedAnomaly) {
      return {
        center: [selectedAnomaly.latitude, selectedAnomaly.longitude] as [number, number],
        zoom: 7,
      };
    }
    if (filteredAnomalies.length > 0) {
      return {
        center: [filteredAnomalies[0].latitude, filteredAnomalies[0].longitude] as [number, number],
        zoom: 5,
      };
    }
    return { center: [20, 15] as [number, number], zoom: 2 };
  }, [selectedAnomaly, filteredAnomalies]);

  const chartData = useMemo(() => {
    const raw = summaryQuery.data?.by_category ?? [];
    return raw.map((item) => ({
      name: CATEGORY_SHORT_LABEL[item.category],
      fullCategory: item.category,
      count: item.count,
    }));
  }, [summaryQuery.data]);

  const handleRunAnalysis = async () => {
    if (!selectedJobId && !selectedCorrelationId && !selectedBatchId) {
      setActionError("Select at least a SAR job, correlation record, or AIS batch to analyze.");
      return;
    }
    setAnalyzing(true);
    setActionError(null);
    try {
      const res = await apiClient.runAnomalyAnalysis({
        sar_job_id: selectedJobId || null,
        correlation_id: selectedCorrelationId || null,
        ais_batch_ids: selectedBatchId ? [selectedBatchId] : [],
        include_stored_ais_history: includeStoredHistory,
        parameters: {
          ais_gap_minutes: aisGapMinutes,
          dark_vessel_min_snr_sigma: darkMinSnr,
          dark_vessel_min_area_m2: darkMinArea,
          speed_jump_knots: speedJumpKn,
          loitering_min_hours: loiteringMinHours,
          max_ais_age_minutes: maxAisAgeMin,
        },
      });
      setActiveRun(res.run);
      if (res.anomalies.length > 0) {
        setSelectedAnomaly(res.anomalies[0]);
      }
      summaryQuery.refetch();
      anomaliesQuery.refetch();
      historyQuery.refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to run anomaly detection.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleInspectAnomaly = async (anom: AnomalyRecord) => {
    setSelectedAnomaly(anom);
    try {
      const fresh = await apiClient.getAnomalyDetail(anom.anomaly_id);
      setSelectedAnomaly(fresh);
    } catch {
      // Fall back cleanly to row record already loaded
    }
  };

  const handleInvestigateAnomaly = async (anom: AnomalyRecord) => {
    if (investigatingId) return;
    setInvestigatingId(anom.anomaly_id);
    setActionError(null);
    try {
      const result = await apiClient.runAiInvestigation({
        anomaly_id: anom.anomaly_id,
      });
      navigate(
        `/ai-intelligence?investigation_id=${encodeURIComponent(
          result.investigation_id
        )}&from_anomaly=${encodeURIComponent(anom.anomaly_id)}`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? `Investigation launch failed: ${err.message}`
          : "Failed to initiate Phase 7 AI investigation."
      );
    } finally {
      setInvestigatingId(null);
    }
  };

  const summary = summaryQuery.data;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Evidence-Based Maritime Anomaly Detection
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Deterministic multi-category anomaly analysis linked to Phase 4 Sentinel-1 SAR targets, Phase 5 AIS telemetry, and database persistence.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-cyan-500/35 bg-cyan-950/50 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          PHASE 6 · DETERMINISTIC ENGINE
        </span>
      </div>

      {/* KPI Summary Strip */}
      {summaryQuery.loading ? (
        <LoadingPanel message="Loading Phase 6 anomaly summary statistics..." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5">
            <span className="text-[11px] text-slate-400">Total Anomalies Stored</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-100">
              {summary?.total_anomalies ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-rose-500/35 bg-[#1f0d1b] p-3.5">
            <span className="text-[11px] text-rose-300">High Severity</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-rose-300">
              {summary?.high_severity_count ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-amber-500/35 bg-[#1e180c] p-3.5">
            <span className="text-[11px] text-amber-300">Medium Severity</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-amber-300">
              {summary?.medium_severity_count ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-sky-500/35 bg-[#091c34] p-3.5">
            <span className="text-[11px] text-sky-300">Low Severity</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-sky-300">
              {summary?.low_severity_count ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-teal-500/35 bg-[#081d22] p-3.5">
            <span className="text-[11px] text-teal-300">Analysis Runs Logged</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-teal-300">
              {summary?.total_analysis_runs ?? 0}
            </div>
          </div>
        </div>
      )}

      {/* Deterministic Analysis Control Panel */}
      <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            <Radar className="h-4 w-4 text-cyan-400" />
            Run Deterministic Anomaly Analysis
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            SQLite / SQLAlchemy Persistent Deduplication Active
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="anom-sar-job" className="mb-1 block text-[11px] font-medium text-slate-400">
              Phase 4 SAR Job (Optional)
            </label>
            <select
              id="anom-sar-job"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
            >
              <option value="">AIS Track Analysis Only (No SAR Job)</option>
              {completedJobs.map((j) => (
                <option key={j.job_id} value={j.job_id}>
                  {j.job_id} ({j.detections_count} det) · {j.scene_id.slice(0, 20)}...
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="anom-corr" className="mb-1 block text-[11px] font-medium text-slate-400">
              Phase 5 Correlation Record
            </label>
            <select
              id="anom-corr"
              value={selectedCorrelationId}
              onChange={(e) => setSelectedCorrelationId(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
            >
              <option value="">Auto-resolve latest correlation</option>
              {matchingCorrelations.map((c) => (
                <option key={c.correlation_id} value={c.correlation_id}>
                  {c.correlation_id} ({c.ais_provider} · {c.evaluation_outcome})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="anom-batch" className="mb-1 block text-[11px] font-medium text-slate-400">
              Specific Stored AIS Batch (Optional)
            </label>
            <select
              id="anom-batch"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
            >
              <option value="">Auto-select compatible regional batches</option>
              {(aisBatchesQuery.data?.batches ?? []).map((b) => (
                <option key={b.batch_id} value={b.batch_id}>
                  {b.batch_id} ({b.provider} · {b.deduplicated_vessels} vessels)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rule Thresholds */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label htmlFor="th-gap" className="mb-1 block text-[10px] text-slate-400">
              AIS Gap (min)
            </label>
            <input
              id="th-gap"
              type="number"
              min={15}
              max={2880}
              value={aisGapMinutes}
              onChange={(e) => setAisGapMinutes(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="th-snr" className="mb-1 block text-[10px] text-slate-400">
              Dark Min SNR (&sigma;)
            </label>
            <input
              id="th-snr"
              type="number"
              step={0.5}
              min={2}
              max={20}
              value={darkMinSnr}
              onChange={(e) => setDarkMinSnr(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="th-area" className="mb-1 block text-[10px] text-slate-400">
              Dark Min Area (m&sup2;)
            </label>
            <input
              id="th-area"
              type="number"
              step={50}
              min={10}
              max={50000}
              value={darkMinArea}
              onChange={(e) => setDarkMinArea(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="th-speed" className="mb-1 block text-[10px] text-slate-400">
              Speed Jump (kn)
            </label>
            <input
              id="th-speed"
              type="number"
              min={3}
              max={60}
              value={speedJumpKn}
              onChange={(e) => setSpeedJumpKn(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="th-loit" className="mb-1 block text-[10px] text-slate-400">
              Loiter Min (hr)
            </label>
            <input
              id="th-loit"
              type="number"
              step={0.5}
              min={0.5}
              max={72}
              value={loiteringMinHours}
              onChange={(e) => setLoiteringMinHours(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="th-age" className="mb-1 block text-[10px] text-slate-400">
              Max AIS Age (min)
            </label>
            <input
              id="th-age"
              type="number"
              min={5}
              max={1440}
              value={maxAisAgeMin}
              onChange={(e) => setMaxAisAgeMin(Number(e.target.value))}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#162b49] pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeStoredHistory}
              onChange={(e) => setIncludeStoredHistory(e.target.checked)}
              className="rounded border-[#1d365a] bg-[#081324]"
            />
            <span>Include stored historical AIS snapshots in region for multi-timestamp track evaluation</span>
          </label>

          <button
            type="button"
            disabled={analyzing}
            onClick={() => void handleRunAnalysis()}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-[#0d2d4f] px-3.5 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-[#13406e] disabled:opacity-55"
          >
            <Play className="h-3.5 w-3.5" />
            {analyzing ? "Running Deterministic Rules..." : "Run Anomaly Analysis"}
          </button>
        </div>

        {actionError && (
          <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{actionError}</span>
          </div>
        )}

        {latestRun && (
          <div className="rounded border border-[#173156] bg-[#071222] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-3.5 w-3.5 text-teal-400" />
                <span className="font-mono font-semibold text-slate-100">{latestRun.run_id}</span>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    EVAL_STATUS_BADGE_CLASS[latestRun.evaluation_status]
                  }`}
                >
                  {latestRun.evaluation_status}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                {latestRun.new_anomalies_stored} new stored · {latestRun.duplicate_anomalies_skipped} duplicates prevented ·{" "}
                {latestRun.rule_version}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-300">{latestRun.summary_text}</p>
          </div>
        )}
      </div>

      {/* 8-Category Honest Evaluation Matrix */}
      {latestRun && (
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Per-Category Evaluation Outcomes ({latestRun.run_id})
            </h2>
            <span className="text-[11px] text-slate-400">
              Categories lacking required track history or AIS coverage report explicit <code className="font-mono">INSUFFICIENT_DATA</code> / <code className="font-mono">PROVIDER_COVERAGE_MISMATCH</code>.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {latestRun.category_outcomes.map((o) => (
              <div
                key={o.category}
                className="rounded-md border border-[#162b49] bg-[#081324] p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-slate-100">
                    {o.category}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                      EVAL_STATUS_BADGE_CLASS[o.evaluation_status]
                    }`}
                  >
                    {o.evaluation_status}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{o.reason}</p>
                <div className="mt-1 font-mono text-[10px] text-slate-500">
                  Evaluated: {o.evaluated_records} · Findings: {o.anomalies_found}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts & Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Activity className="h-4 w-4 text-cyan-400" />
              Anomaly Category Distribution (Database Totals)
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Real Stored Anomalies Only
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                <CartesianGrid stroke="#162b49" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={{ stroke: "#1f3a60" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={{ stroke: "#1f3a60" }}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#081324",
                    borderColor: "#1f3a60",
                    fontSize: "11px",
                    color: "#e2e8f0",
                  }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell
                      key={`bar-${entry.fullCategory}`}
                      fill={entry.count > 0 ? (idx < 2 ? "#f43f5e" : "#22d3ee") : "#1e3a5f"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Clock className="h-4 w-4 text-amber-400" />
              Recent Anomaly Activity
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Latest {(summary?.recent_anomalies ?? []).length}
            </span>
          </div>
          {(summary?.recent_anomalies ?? []).length === 0 ? (
            <div className="flex h-48 items-center justify-center text-center text-xs text-slate-400">
              No anomalies persisted yet. Run deterministic analysis on a covered SAR+AIS dataset above.
            </div>
          ) : (
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {(summary?.recent_anomalies ?? []).map((a) => (
                <button
                  key={a.anomaly_id}
                  type="button"
                  onClick={() => void handleInspectAnomaly(a)}
                  className={`w-full rounded border p-2.5 text-left text-xs transition ${
                    selectedAnomaly?.anomaly_id === a.anomaly_id
                      ? "border-cyan-500/50 bg-[#102647]"
                      : "border-[#162b49] bg-[#081324] hover:border-cyan-500/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-cyan-300">{a.category}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                        SEVERITY_BADGE_CLASS[a.severity]
                      }`}
                    >
                      {a.severity}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>{a.mmsi ? `MMSI ${a.mmsi}` : a.sar_detection_id ?? a.anomaly_id}</span>
                    <span>{formatShortUtc(a.detected_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interactive 2D/3D Anomaly Map + Evidence Details Inspector */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <GeospatialViewport
            title={`Persisted Anomaly Locations (${filteredAnomalies.length})`}
            vessels={[]}
            anomalies={filteredAnomalies}
            selectedAnomalyId={selectedAnomaly?.anomaly_id ?? null}
            center={mapViewport.center}
            zoom={mapViewport.zoom}
            heightClass="h-[460px]"
            onSelectAnomaly={(a) => void handleInspectAnomaly(a)}
          />
        </div>

        {/* Anomaly Evidence & Explanation Panel */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 xl:col-span-5">
          {selectedAnomaly ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
                <div className="flex items-center gap-2">
                  <AlertOctagon className="h-4 w-4 text-rose-400" />
                  <span className="font-mono text-sm font-semibold text-slate-100">
                    {selectedAnomaly.anomaly_id}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      SEVERITY_BADGE_CLASS[selectedAnomaly.severity]
                    }`}
                  >
                    SEV: {selectedAnomaly.severity}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      CONFIDENCE_BADGE_CLASS[selectedAnomaly.confidence_level]
                    }`}
                  >
                    CONF: {selectedAnomaly.confidence_level}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-cyan-300">
                  {selectedAnomaly.category}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                      EVAL_STATUS_BADGE_CLASS[selectedAnomaly.evaluation_status]
                    }`}
                  >
                    {selectedAnomaly.evaluation_status}
                  </span>
                  <button
                    type="button"
                    disabled={investigatingId !== null}
                    onClick={() => void handleInvestigateAnomaly(selectedAnomaly)}
                    className="inline-flex items-center gap-1.5 rounded border border-cyan-400/55 bg-[#0e345c] px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-100 transition hover:bg-[#14477a] disabled:opacity-55"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    {investigatingId === selectedAnomaly.anomaly_id
                      ? "Starting Investigation..."
                      : selectedAnomaly.evaluation_status === "PROVIDER_COVERAGE_MISMATCH" ||
                        selectedAnomaly.evaluation_status === "INSUFFICIENT_DATA" ||
                        selectedAnomaly.evaluation_status === "STALE_DATA"
                      ? "Run Limited Investigation"
                      : "Investigate Anomaly"}
                  </button>
                </div>
              </div>

              {(selectedAnomaly.evaluation_status === "PROVIDER_COVERAGE_MISMATCH" ||
                selectedAnomaly.evaluation_status === "INSUFFICIENT_DATA" ||
                selectedAnomaly.evaluation_status === "STALE_DATA") && (
                <div className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>
                    A full evidence-based investigation cannot yet be performed because this record is marked{" "}
                    <code className="font-mono">{selectedAnomaly.evaluation_status}</code>. Initiating an
                    investigation will run a limited evidence check and preserve{" "}
                    <code className="font-mono">INSUFFICIENT_EVIDENCE</code> status.
                  </span>
                </div>
              )}

              {/* Plain-English Explanation */}
              <div className="rounded border border-[#183358] bg-[#081324] p-3 text-[11px] leading-relaxed text-slate-200">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Plain-English Evidence Explanation
                </div>
                <p>{selectedAnomaly.explanation}</p>
              </div>

              {/* Confidence Derivation (Strictly Separate from Severity) */}
              <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-[11px] text-slate-300">
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                  Confidence Derivation (Separate from Severity)
                </div>
                <p>{selectedAnomaly.confidence_rationale}</p>
              </div>

              {/* Key Metadata Grid */}
              <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">Coordinates</span>
                  <div className="text-slate-100">
                    {selectedAnomaly.latitude.toFixed(4)}, {selectedAnomaly.longitude.toFixed(4)}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">Related Vessel / SAR</span>
                  <div className="truncate text-sky-300">
                    {selectedAnomaly.mmsi ? `MMSI ${selectedAnomaly.mmsi}` : ""}
                    {selectedAnomaly.secondary_mmsi ? ` & ${selectedAnomaly.secondary_mmsi}` : ""}
                    {selectedAnomaly.sar_detection_id ? ` · ${selectedAnomaly.sar_detection_id}` : ""}
                    {!selectedAnomaly.mmsi && !selectedAnomaly.sar_detection_id ? "N/A" : ""}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">First / Last Observed</span>
                  <div className="text-slate-200">
                    {formatShortUtc(selectedAnomaly.first_observed_at)}
                    <br />
                    {formatShortUtc(selectedAnomaly.last_observed_at)}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">Rule &amp; Analysis Count</span>
                  <div className="truncate text-slate-200">
                    {selectedAnomaly.rule_version} · {selectedAnomaly.analysis_count}x analyzed
                  </div>
                </div>
              </div>

              {/* Supporting Evidence & Thresholds */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                    Rule &amp; Thresholds
                  </div>
                  <div className="text-[10px] text-cyan-200">{selectedAnomaly.rule_name}</div>
                  <pre className="mt-1 max-h-24 overflow-auto font-mono text-[9px] text-slate-300">
                    {JSON.stringify(selectedAnomaly.threshold_used, null, 2)}
                  </pre>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                    Supporting Evidence
                  </div>
                  <pre className="max-h-28 overflow-auto font-mono text-[9px] text-slate-300">
                    {JSON.stringify(selectedAnomaly.evidence, null, 2)}
                  </pre>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded border border-dashed border-[#24416b] bg-[#081324] p-2 text-[10px] text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span>
                  Source: {selectedAnomaly.data_source} · Freshness: {selectedAnomaly.data_freshness}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
              <CheckCircle2 className="h-6 w-6 text-slate-500" />
              <p>Click any anomaly marker on the map or row in the table to inspect full evidence and rule rationale.</p>
            </div>
          )}
        </div>
      </div>

      {/* Filterable & Searchable Anomaly Table */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="h-4 w-4 text-cyan-400" />
            Persisted Maritime Anomalies ({filteredAnomalies.length})
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Anomaly ID, MMSI, DET..."
                aria-label="Search anomalies"
                className="w-52 rounded border border-[#1d365a] bg-[#081324] py-1 pl-7 pr-2.5 text-[11px] text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <select
              value={filterSarJob}
              onChange={(e) => setFilterSarJob(e.target.value)}
              aria-label="Filter by SAR job"
              className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 font-mono text-[11px] text-slate-100"
            >
              <option value="ALL">All SAR Jobs</option>
              {distinctJobFilterOptions.map((jid) => (
                <option key={jid} value={jid}>
                  {jid}
                </option>
              ))}
            </select>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              aria-label="Filter by category"
              className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
            >
              <option value="ALL">All Categories</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              aria-label="Filter by severity"
              className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
            >
              <option value="ALL">All Severities</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter by status"
              className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
            >
              <option value="ALL">All Statuses</option>
              <option value="ANOMALY_DETECTED">ANOMALY_DETECTED</option>
              <option value="INSUFFICIENT_DATA">INSUFFICIENT_DATA</option>
              <option value="PROVIDER_COVERAGE_MISMATCH">PROVIDER_COVERAGE_MISMATCH</option>
              <option value="STALE_DATA">STALE_DATA</option>
            </select>
          </div>
        </div>

        {filteredAnomalies.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No anomaly records match the active filters.
          </div>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Anomaly ID</th>
                  <th className="px-3.5 py-2.5">Category</th>
                  <th className="px-3.5 py-2.5">Vessel MMSI / SAR Target</th>
                  <th className="px-3.5 py-2.5">Severity</th>
                  <th className="px-3.5 py-2.5">Confidence</th>
                  <th className="px-3.5 py-2.5">Observed Window (UTC)</th>
                  <th className="px-3.5 py-2.5">SAR Job</th>
                  <th className="px-3.5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132642]">
                {filteredAnomalies.map((a) => {
                  const isSel = selectedAnomaly?.anomaly_id === a.anomaly_id;
                  const isLimited =
                    a.evaluation_status === "PROVIDER_COVERAGE_MISMATCH" ||
                    a.evaluation_status === "INSUFFICIENT_DATA" ||
                    a.evaluation_status === "STALE_DATA";
                  return (
                    <tr
                      key={a.anomaly_id}
                      onClick={() => void handleInspectAnomaly(a)}
                      className={`cursor-pointer transition ${
                        isSel ? "bg-[#122b4f]" : "hover:bg-[#0e1e36]"
                      }`}
                    >
                      <td className="px-3.5 py-2 font-mono font-semibold text-cyan-300">
                        {a.anomaly_id}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-slate-100">
                        {a.category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-slate-200">
                        {a.mmsi ? (
                          <span className="inline-flex items-center gap-1 text-sky-300">
                            <Ship className="h-3 w-3" />
                            {a.mmsi}
                            {a.secondary_mmsi ? ` & ${a.secondary_mmsi}` : ""}
                          </span>
                        ) : a.sar_detection_id ? (
                          <span className="inline-flex items-center gap-1 text-cyan-300">
                            <Crosshair className="h-3 w-3" />
                            {a.sar_detection_id}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3.5 py-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            SEVERITY_BADGE_CLASS[a.severity]
                          }`}
                        >
                          {a.severity}
                        </span>
                      </td>
                      <td className="px-3.5 py-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                            CONFIDENCE_BADGE_CLASS[a.confidence_level]
                          }`}
                        >
                          {a.confidence_level}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[10px] text-slate-300">
                        {formatShortUtc(a.last_observed_at)}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[10px] text-slate-400">
                        {a.sar_job_id ?? "AIS Only"}
                      </td>
                      <td
                        className="px-3.5 py-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={investigatingId !== null}
                          onClick={() => void handleInvestigateAnomaly(a)}
                          title={
                            isLimited
                              ? "Limited coverage/data — launches constrained investigation preserving missing-evidence status"
                              : "Start 6-agent LangGraph investigation for this anomaly"
                          }
                          className="inline-flex items-center gap-1 rounded border border-cyan-500/45 bg-[#0d2d4f] px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-200 transition hover:bg-[#13406e] disabled:opacity-55"
                        >
                          <Bot className="h-3 w-3" />
                          {investigatingId === a.anomaly_id ? "Starting..." : "Investigate"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Analysis Run History */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <History className="h-4 w-4 text-cyan-400" />
            Anomaly Analysis Run History ({historyQuery.data?.total ?? 0})
          </div>
        </div>
        {(historyQuery.data?.runs ?? []).length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No anomaly detection runs recorded yet.
          </div>
        ) : (
          <div className="max-h-56 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2">Run ID</th>
                  <th className="px-3.5 py-2">SAR Job / Provider</th>
                  <th className="px-3.5 py-2">Status</th>
                  <th className="px-3.5 py-2">Findings / New / Dup</th>
                  <th className="px-3.5 py-2">Executed (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132642]">
                {(historyQuery.data?.runs ?? []).map((r) => (
                  <tr
                    key={r.run_id}
                    onClick={() => setActiveRun(r)}
                    className={`cursor-pointer transition ${
                      latestRun?.run_id === r.run_id ? "bg-[#122b4f]" : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <td className="px-3.5 py-2 font-mono font-semibold text-cyan-300">
                      {r.run_id}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-slate-200">
                      {r.sar_job_id ?? "AIS Track"} · {r.provider ?? "N/A"}
                    </td>
                    <td className="px-3.5 py-2">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                          EVAL_STATUS_BADGE_CLASS[r.evaluation_status]
                        }`}
                      >
                        {r.evaluation_status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-slate-300">
                      {r.total_anomalies_detected} total · {r.new_anomalies_stored} new ·{" "}
                      {r.duplicate_anomalies_skipped} dedup
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[10px] text-slate-400">
                      {formatShortUtc(r.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
