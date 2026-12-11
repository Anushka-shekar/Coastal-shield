import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  FileText,
  GitBranch,
  HelpCircle,
  Play,
  Plus,
  Radar,
  Satellite,
  Search,
  ShieldCheck,
  Ship,
  X,
} from "lucide-react";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type {
  AgentFinding,
  AiInvestigationResult,
  AiInvestigationStatus,
  AisVesselReport,
  AnomalyConfidenceLevel,
  AnomalyRecord,
  CorrelationResult,
  SarProcessingJob,
} from "../types";

const INV_STATUS_BADGE: Record<AiInvestigationStatus, string> = {
  CREATED: "border-slate-500/45 bg-slate-800/70 text-slate-300",
  IN_PROGRESS: "border-sky-500/45 bg-sky-950/55 text-sky-200",
  EVIDENCE_COLLECTION: "border-cyan-500/45 bg-cyan-950/55 text-cyan-200",
  VERIFICATION: "border-indigo-500/45 bg-indigo-950/55 text-indigo-200",
  COMPLETED: "border-emerald-500/45 bg-emerald-950/55 text-emerald-300",
  INSUFFICIENT_EVIDENCE: "border-amber-500/45 bg-amber-950/55 text-amber-200",
  FAILED: "border-rose-500/45 bg-rose-950/55 text-rose-300",
};

const CONF_BADGE: Record<AnomalyConfidenceLevel, string> = {
  HIGH: "border-teal-500/45 bg-teal-950/50 text-teal-300",
  MEDIUM: "border-cyan-500/45 bg-cyan-950/50 text-cyan-200",
  LOW: "border-slate-500/45 bg-slate-800/70 text-slate-300",
};

function fmtUtc(raw: string | null | undefined): string {
  if (!raw) return "N/A";
  return raw.replace("T", " ").slice(0, 19);
}

export const AiIntelligencePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [generatingReport, setGeneratingReport] = useState<boolean>(false);
  const initialInvParam = searchParams.get("investigation_id") ?? "";
  const initialAnomalyParam = searchParams.get("anomaly_id") ?? "";
  const fromAnomalyParam = searchParams.get("from_anomaly") ?? "";
  const launcherRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef<boolean>(false);

  const summaryQuery = useApiQuery((signal) => apiClient.getAiInvestigationSummary(signal), []);
  const listQuery = useApiQuery((signal) => apiClient.listAiInvestigations(undefined, signal), []);
  const anomaliesQuery = useApiQuery((signal) => apiClient.listAnomalies(undefined, signal), []);
  const correlationsQuery = useApiQuery((signal) => apiClient.getCorrelationHistory(signal), []);
  const jobsQuery = useApiQuery((signal) => apiClient.listSarJobs(signal), []);
  const aisVesselsQuery = useApiQuery((signal) => apiClient.listAisVessels(undefined, signal), []);

  const anomalies = useMemo<AnomalyRecord[]>(
    () => anomaliesQuery.data?.anomalies ?? [],
    [anomaliesQuery.data]
  );
  const correlations = useMemo<CorrelationResult[]>(
    () => correlationsQuery.data?.correlations ?? [],
    [correlationsQuery.data]
  );
  const completedJobs = useMemo<SarProcessingJob[]>(
    () => (jobsQuery.data?.jobs ?? []).filter((j) => j.status === "completed" && j.detections_count > 0),
    [jobsQuery.data]
  );
  const investigations = useMemo<AiInvestigationResult[]>(
    () => listQuery.data?.investigations ?? [],
    [listQuery.data]
  );

  // Start New Investigation Drawer/Panel State
  const [showLauncher, setShowLauncher] = useState<boolean>(true);
  const [triggerMode, setTriggerMode] = useState<
    "ANOMALY" | "SAR_AIS_CASE" | "VESSEL_MMSI" | "SAR_DETECTION"
  >("ANOMALY");
  const [selectedAnomalyId, setSelectedAnomalyId] = useState<string>(initialAnomalyParam);
  const [selectedCorrId, setSelectedCorrId] = useState<string>("");
  const [inputMmsi, setInputMmsi] = useState<string>("");
  const [selectedSarJobId, setSelectedSarJobId] = useState<string>("");
  const [inputDetectionId, setInputDetectionId] = useState<string>("DET-001");
  const [forceReinvestigate, setForceReinvestigate] = useState<boolean>(false);

  const [running, setRunning] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [activeInv, setActiveInv] = useState<AiInvestigationResult | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("sar-analysis-agent");

  // History Filters
  const [historySearch, setHistorySearch] = useState<string>("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>("ALL");
  const [onlyReviewFilter, setOnlyReviewFilter] = useState<boolean>(false);

  // Focus investigation created from /anomalies (?investigation_id=...)
  useEffect(() => {
    if (!initialInvParam) return;
    let active = true;
    void apiClient
      .getAiInvestigationDetail(initialInvParam)
      .then((inv) => {
        if (!active) return;
        setActiveInv(inv);
        setShowLauncher(false);
        setLaunchNotice(
          fromAnomalyParam
            ? `Phase 7 investigation ${inv.investigation_id} executed from Anomaly ${fromAnomalyParam} (${inv.status}${
                inv.investigation_count > 1 ? ` · canonical record reused (${inv.investigation_count}x)` : ""
              }).`
            : `Loaded investigation ${inv.investigation_id} (${inv.status}).`
        );
      })
      .catch((err: unknown) => {
        if (!active) return;
        setActionError(err instanceof Error ? err.message : "Could not load requested investigation.");
      });
    return () => {
      active = false;
    };
  }, [initialInvParam, fromAnomalyParam]);

  useEffect(() => {
    if (initialAnomalyParam) {
      setTriggerMode("ANOMALY");
      setSelectedAnomalyId(initialAnomalyParam);
      setShowLauncher(true);
    } else if (!selectedAnomalyId && anomalies.length > 0) {
      setSelectedAnomalyId(anomalies[0].anomaly_id);
    }
  }, [initialAnomalyParam, anomalies, selectedAnomalyId]);

  useEffect(() => {
    if (!selectedCorrId && correlations.length > 0) {
      const covered = correlations.find((c) => c.coverage_compatible !== false && c.evaluation_outcome === "EVALUATED");
      setSelectedCorrId((covered ?? correlations[0]).correlation_id);
    }
  }, [correlations, selectedCorrId]);

  useEffect(() => {
    if (!selectedSarJobId && completedJobs.length > 0) {
      setSelectedSarJobId(completedJobs[0].job_id);
    }
  }, [completedJobs, selectedSarJobId]);

  useEffect(() => {
    if (!inputMmsi && aisVesselsQuery.data && aisVesselsQuery.data.length > 0) {
      setInputMmsi(aisVesselsQuery.data[0].mmsi);
    }
  }, [aisVesselsQuery.data, inputMmsi]);

  useEffect(() => {
    if (!initialInvParam && !activeInv && investigations.length > 0) {
      setActiveInv(investigations[0]);
    }
  }, [initialInvParam, investigations, activeInv]);

  const selectedLaunchAnomaly = useMemo<AnomalyRecord | null>(
    () => anomalies.find((a) => a.anomaly_id === selectedAnomalyId) ?? null,
    [anomalies, selectedAnomalyId]
  );

  const selectedLaunchCorrelation = useMemo<CorrelationResult | null>(
    () => correlations.find((c) => c.correlation_id === selectedCorrId) ?? null,
    [correlations, selectedCorrId]
  );

  const launchEligibilityWarning = useMemo<string | null>(() => {
    if (triggerMode === "ANOMALY" && selectedLaunchAnomaly) {
      if (
        selectedLaunchAnomaly.evaluation_status === "PROVIDER_COVERAGE_MISMATCH" ||
        selectedLaunchAnomaly.evaluation_status === "INSUFFICIENT_DATA" ||
        selectedLaunchAnomaly.evaluation_status === "STALE_DATA"
      ) {
        return `Selected anomaly (${selectedLaunchAnomaly.anomaly_id}) has status ${selectedLaunchAnomaly.evaluation_status}. Full evidence-based investigation cannot yet be performed; running now will execute a limited check preserving INSUFFICIENT_EVIDENCE.`;
      }
    }
    if (triggerMode === "SAR_AIS_CASE" && selectedLaunchCorrelation) {
      if (
        selectedLaunchCorrelation.coverage_compatible === false ||
        selectedLaunchCorrelation.evaluation_outcome === "PROVIDER_COVERAGE_MISMATCH" ||
        selectedLaunchCorrelation.evaluation_outcome === "AIS_DATA_UNAVAILABLE"
      ) {
        return `Selected SAR–AIS case (${selectedLaunchCorrelation.correlation_id}) has outcome ${selectedLaunchCorrelation.evaluation_outcome}. Limited investigation will document the coverage/data gap and mark INSUFFICIENT_EVIDENCE.`;
      }
    }
    return null;
  }, [triggerMode, selectedLaunchAnomaly, selectedLaunchCorrelation]);

  const linkedAnomalyMeta = useMemo<AnomalyRecord | null>(() => {
    if (!activeInv?.related_anomaly_id) return null;
    return anomalies.find((a) => a.anomaly_id === activeInv.related_anomaly_id) ?? null;
  }, [activeInv, anomalies]);

  const filteredHistory = useMemo<AiInvestigationResult[]>(() => {
    const q = historySearch.trim().toLowerCase();
    return investigations.filter((inv) => {
      if (historyStatusFilter !== "ALL" && inv.status !== historyStatusFilter) return false;
      if (onlyReviewFilter && !inv.requires_review) return false;
      if (q) {
        const hitId = inv.investigation_id.toLowerCase().includes(q);
        const hitAnom = (inv.related_anomaly_id ?? "").toLowerCase().includes(q);
        const hitMmsi = (inv.mmsi ?? "").toLowerCase().includes(q);
        const hitName = (inv.vessel_name ?? "").toLowerCase().includes(q);
        if (!hitId && !hitAnom && !hitMmsi && !hitName) return false;
      }
      return true;
    });
  }, [investigations, historySearch, historyStatusFilter, onlyReviewFilter]);

  const selectedAgentFinding = useMemo<AgentFinding | null>(() => {
    if (!activeInv) return null;
    return (
      activeInv.agent_findings.find((f) => f.agent_id === selectedAgentId) ??
      activeInv.agent_findings[0] ??
      null
    );
  }, [activeInv, selectedAgentId]);

  const mapAisVessels = useMemo<AisVesselReport[]>(() => {
    if (!activeInv) return [];
    return activeInv.ais_references
      .filter(
        (r) =>
          typeof r.latitude === "number" &&
          typeof r.longitude === "number" &&
          typeof r.mmsi === "string"
      )
      .map((r) => ({
        mmsi: String(r.mmsi),
        vessel_name: (r.vessel_name as string | null) ?? null,
        vessel_type: null,
        imo: null,
        call_sign: null,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        speed_knots: typeof r.speed_knots === "number" ? r.speed_knots : null,
        course_deg: typeof r.course_deg === "number" ? r.course_deg : null,
        heading_deg: null,
        nav_status: null,
        ais_timestamp: String(r.ais_timestamp ?? activeInv.created_at),
        provider: String(r.provider ?? "ais"),
        retrieved_at: activeInv.updated_at,
        duplicate_count: 1,
      }));
  }, [activeInv]);

  const mapAnomalies = useMemo<AnomalyRecord[]>(() => {
    if (!activeInv || activeInv.latitude === null || activeInv.longitude === null) return [];
    if (linkedAnomalyMeta) return [linkedAnomalyMeta];
    return [
      {
        anomaly_id: activeInv.related_anomaly_id ?? activeInv.investigation_id,
        dedup_key: activeInv.dedup_key,
        category: "DARK_VESSEL_CANDIDATE",
        mmsi: activeInv.mmsi,
        secondary_mmsi: null,
        vessel_name: activeInv.vessel_name,
        sar_job_id: activeInv.related_sar_job_id,
        scene_id: activeInv.related_scene_id,
        sar_detection_id: activeInv.related_sar_detection_ids[0] ?? null,
        correlation_id: activeInv.related_correlation_id,
        ais_batch_id: null,
        latitude: activeInv.latitude,
        longitude: activeInv.longitude,
        first_observed_at: activeInv.created_at,
        last_observed_at: activeInv.updated_at,
        detected_at: activeInv.created_at,
        last_analyzed_at: activeInv.updated_at,
        analysis_count: activeInv.investigation_count,
        severity: activeInv.requires_review ? "HIGH" : "MEDIUM",
        confidence_level: activeInv.overall_confidence,
        confidence_rationale: activeInv.confidence_rationale,
        evaluation_status: "ANOMALY_DETECTED",
        rule_name: "LangGraph Investigation Subject",
        rule_version: "phase7",
        threshold_used: {},
        evidence: {},
        data_source: activeInv.llm_provider_used,
        data_freshness: fmtUtc(activeInv.updated_at),
        explanation: activeInv.final_explanation,
        run_id: activeInv.investigation_id,
        is_test_data: false,
      },
    ];
  }, [activeInv, linkedAnomalyMeta]);

  const mapViewport = useMemo(() => {
    if (activeInv && activeInv.latitude !== null && activeInv.longitude !== null) {
      return {
        center: [activeInv.latitude, activeInv.longitude] as [number, number],
        zoom: 7,
      };
    }
    if (mapAisVessels.length > 0) {
      return {
        center: [mapAisVessels[0].latitude, mapAisVessels[0].longitude] as [number, number],
        zoom: 7,
      };
    }
    return { center: [25, 18] as [number, number], zoom: 2 };
  }, [activeInv, mapAisVessels]);

  const handleOpenNewInvestigation = () => {
    setShowLauncher(true);
    setActionError(null);
    setTimeout(() => {
      launcherRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 50);
  };

  const handleLaunchInvestigation = async () => {
    if (submitLockRef.current || running) return;
    setActionError(null);
    setLaunchNotice(null);

    const payload =
      triggerMode === "ANOMALY"
        ? { anomaly_id: selectedAnomalyId || null, force_reinvestigate: forceReinvestigate }
        : triggerMode === "SAR_AIS_CASE"
        ? { correlation_id: selectedCorrId || null, force_reinvestigate: forceReinvestigate }
        : triggerMode === "VESSEL_MMSI"
        ? { mmsi: inputMmsi.trim() || null, force_reinvestigate: forceReinvestigate }
        : {
            sar_job_id: selectedSarJobId || null,
            sar_detection_id: inputDetectionId.trim() || null,
            force_reinvestigate: forceReinvestigate,
          };

    if (
      (triggerMode === "ANOMALY" && !payload.anomaly_id) ||
      (triggerMode === "SAR_AIS_CASE" && !payload.correlation_id) ||
      (triggerMode === "VESSEL_MMSI" && !payload.mmsi) ||
      (triggerMode === "SAR_DETECTION" && (!payload.sar_job_id || !payload.sar_detection_id))
    ) {
      setActionError("Select a valid anomaly, SAR–AIS correlation case, MMSI, or SAR detection ID.");
      return;
    }

    submitLockRef.current = true;
    setRunning(true);
    try {
      const res = await apiClient.runAiInvestigation(payload);
      setActiveInv(res);
      setSelectedAgentId(res.agent_findings[0]?.agent_id ?? "sar-analysis-agent");
      setSearchParams({ investigation_id: res.investigation_id });
      setLaunchNotice(
        !forceReinvestigate && res.investigation_count > 1
          ? `Returned existing canonical investigation ${res.investigation_id} (count=${res.investigation_count}) to prevent duplicate DB records. Check "Intentional New Investigation" to force a separate run.`
          : `Started & persisted new Phase 7 investigation ${res.investigation_id} (${res.status}) across 6 LangGraph agents.`
      );
      summaryQuery.refetch();
      listQuery.refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to run multi-agent investigation.");
    } finally {
      setRunning(false);
      submitLockRef.current = false;
    }
  };

  const handleSelectInvestigation = async (inv: AiInvestigationResult) => {
    setActiveInv(inv);
    setLaunchNotice(null);
    setSearchParams({ investigation_id: inv.investigation_id });
    try {
      const fresh = await apiClient.getAiInvestigationDetail(inv.investigation_id);
      setActiveInv(fresh);
    } catch {
      // Keep list object on transient fetch error
    }
  };

  const summary = summaryQuery.data;
  const llm = summary?.llm_status;
  const latestAisRef = activeInv?.ais_references[activeInv.ais_references.length - 1] ?? null;

  return (
    <div className="space-y-5">
      {/* Header & Primary Start New Investigation CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Multi-Agent AI Investigation Centre
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            LangGraph 6-agent investigation pipeline orchestrating SAR, AIS, behavior, geospatial, verification, and explainable reporting from verified sensor evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {llm && (
            <span
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[10px] font-semibold ${
                llm.configured
                  ? "border-teal-500/40 bg-teal-950/50 text-teal-300"
                  : "border-amber-500/40 bg-amber-950/45 text-amber-200"
              }`}
              title={llm.note}
            >
              <Cpu className="h-3.5 w-3.5" />
              {llm.configured ? `LLM: ${llm.provider} (${llm.model})` : "LLM FALLBACK: DETERMINISTIC SYNTHESIS"}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded border border-cyan-500/35 bg-cyan-950/50 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
            <Bot className="h-3.5 w-3.5" />
            PHASE 7 · LANGGRAPH
          </span>
          <button
            type="button"
            onClick={handleOpenNewInvestigation}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/60 bg-cyan-600/85 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-cyan-500"
          >
            <Plus className="h-4 w-4" />
            Start New Investigation
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {summaryQuery.loading ? (
        <LoadingPanel message="Loading Phase 7 Multi-Agent Investigation Centre..." />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5">
            <span className="text-[11px] text-slate-400">Total Investigations</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-100">
              {summary?.total_investigations ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-sky-500/35 bg-[#091c34] p-3.5">
            <span className="text-[11px] text-sky-300">Active Workflows</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-sky-200">
              {summary?.active_investigations ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-500/35 bg-[#081d22] p-3.5">
            <span className="text-[11px] text-emerald-300">Completed</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-emerald-300">
              {summary?.completed_investigations ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-amber-500/35 bg-[#1e180c] p-3.5">
            <span className="text-[11px] text-amber-300">Requiring Review</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-amber-300">
              {summary?.requiring_review_count ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-slate-500/35 bg-[#0d182b] p-3.5">
            <span className="text-[11px] text-slate-300">Insufficient Evidence</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-200">
              {summary?.insufficient_evidence_count ?? 0}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Start New Investigation Panel */}
      {showLauncher && (
        <div
          ref={launcherRef}
          id="start-investigation-panel"
          className="space-y-3 rounded-lg border border-cyan-500/40 bg-[#0b1930] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
              <GitBranch className="h-4 w-4 text-cyan-400" />
              Start New Multi-Agent Investigation (Select Anomaly or Eligible SAR–AIS Case)
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  ["ANOMALY", "Existing Anomaly"],
                  ["SAR_AIS_CASE", "SAR–AIS Case"],
                  ["VESSEL_MMSI", "Vessel MMSI"],
                  ["SAR_DETECTION", "SAR Target"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTriggerMode(mode)}
                  className={`rounded border px-2.5 py-1 font-mono text-[10px] transition ${
                    triggerMode === mode
                      ? "border-cyan-500/55 bg-[#12325a] text-cyan-200"
                      : "border-[#1a3050] bg-[#081324] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowLauncher(false)}
                aria-label="Collapse new investigation panel"
                className="ml-1 rounded p-1 text-slate-400 hover:bg-[#102647] hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            {triggerMode === "ANOMALY" && (
              <div className="md:col-span-8">
                <label htmlFor="inv-anomaly" className="mb-1 block text-[11px] text-slate-400">
                  Persisted Phase 6 Anomaly Record
                </label>
                <select
                  id="inv-anomaly"
                  value={selectedAnomalyId}
                  onChange={(e) => setSelectedAnomalyId(e.target.value)}
                  className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                >
                  {anomalies.length === 0 ? (
                    <option value="">No Phase 6 anomalies stored yet (run Anomaly Detection first)</option>
                  ) : (
                    anomalies.map((a) => (
                      <option key={a.anomaly_id} value={a.anomaly_id}>
                        {a.anomaly_id} · {a.category} ({a.severity} · {a.evaluation_status}) ·{" "}
                        {a.mmsi ? `MMSI ${a.mmsi}` : a.sar_detection_id ?? ""}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {triggerMode === "SAR_AIS_CASE" && (
              <div className="md:col-span-8">
                <label htmlFor="inv-corr-case" className="mb-1 block text-[11px] text-slate-400">
                  Phase 5 SAR–AIS Correlation Case
                </label>
                <select
                  id="inv-corr-case"
                  value={selectedCorrId}
                  onChange={(e) => setSelectedCorrId(e.target.value)}
                  className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                >
                  {correlations.length === 0 ? (
                    <option value="">No SAR–AIS correlation cases saved yet</option>
                  ) : (
                    correlations.map((c) => (
                      <option key={c.correlation_id} value={c.correlation_id}>
                        {c.correlation_id} · {c.ais_provider} ({c.evaluation_outcome}) ·{" "}
                        {c.summary.matched} matched / {c.summary.unmatched_with_ais_coverage} unmatched · {c.sar_job_id}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {triggerMode === "VESSEL_MMSI" && (
              <div className="md:col-span-8">
                <label htmlFor="inv-mmsi" className="mb-1 block text-[11px] text-slate-400">
                  Target Vessel MMSI (from stored AIS or anomalies)
                </label>
                <input
                  id="inv-mmsi"
                  type="text"
                  value={inputMmsi}
                  onChange={(e) => setInputMmsi(e.target.value)}
                  placeholder="e.g. 273129920"
                  className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </div>
            )}

            {triggerMode === "SAR_DETECTION" && (
              <>
                <div className="md:col-span-5">
                  <label htmlFor="inv-sar-job" className="mb-1 block text-[11px] text-slate-400">
                    Phase 4 SAR Job
                  </label>
                  <select
                    id="inv-sar-job"
                    value={selectedSarJobId}
                    onChange={(e) => setSelectedSarJobId(e.target.value)}
                    className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  >
                    {completedJobs.map((j) => (
                      <option key={j.job_id} value={j.job_id}>
                        {j.job_id} ({j.detections_count} det)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label htmlFor="inv-det-id" className="mb-1 block text-[11px] text-slate-400">
                    SAR Detection ID
                  </label>
                  <input
                    id="inv-det-id"
                    type="text"
                    value={inputDetectionId}
                    onChange={(e) => setInputDetectionId(e.target.value)}
                    placeholder="DET-001"
                    className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </>
            )}

            <div className="flex flex-wrap items-end justify-between gap-2 md:col-span-4">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={forceReinvestigate}
                  onChange={(e) => setForceReinvestigate(e.target.checked)}
                  className="rounded border-[#1d365a] bg-[#081324]"
                />
                <span>Intentional New Investigation</span>
              </label>

              <button
                type="button"
                disabled={running}
                onClick={() => void handleLaunchInvestigation()}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/55 bg-[#0e3963] px-3.5 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-[#154c82] disabled:opacity-55"
              >
                <Play className="h-3.5 w-3.5" />
                {running
                  ? "Executing 6 Agents..."
                  : launchEligibilityWarning
                  ? "Start Limited Investigation"
                  : "Start Investigation"}
              </button>
            </div>
          </div>

          {launchEligibilityWarning && (
            <div className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>{launchEligibilityWarning}</span>
            </div>
          )}

          {llm && !llm.configured && (
            <div className="rounded border border-slate-600/40 bg-[#081324] px-3 py-2 text-[11px] text-slate-300">
              {llm.note}
            </div>
          )}
        </div>
      )}

      {launchNotice && (
        <div className="flex items-center justify-between gap-2 rounded border border-teal-500/40 bg-teal-950/30 px-3.5 py-2.5 text-xs text-teal-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            <span>{launchNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setLaunchNotice(null)}
            className="text-teal-300/70 hover:text-teal-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Main Split: History Queue (left) + Full Investigation Inspector (right) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Recent Investigation History */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] xl:col-span-4">
          <div className="space-y-2.5 border-b border-[#162b49] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-100">
                Investigation History ({filteredHistory.length})
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-amber-300">
                <input
                  type="checkbox"
                  checked={onlyReviewFilter}
                  onChange={(e) => setOnlyReviewFilter(e.target.checked)}
                />
                Review Only
              </label>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search ID, MMSI, anomaly..."
                  aria-label="Search investigation history"
                  className="w-full rounded border border-[#1d365a] bg-[#081324] py-1 pl-7 pr-2 text-[11px] text-slate-100"
                />
              </div>
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                aria-label="Filter investigations by status"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
              >
                <option value="ALL">All Status</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="INSUFFICIENT_EVIDENCE">INSUFFICIENT_EVIDENCE</option>
              </select>
            </div>
          </div>

          <div className="max-h-[820px] divide-y divide-[#132642] overflow-y-auto">
            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No AI investigations recorded yet. Click <strong>Start New Investigation</strong> above.
              </div>
            ) : (
              filteredHistory.map((inv) => {
                const isSel = activeInv?.investigation_id === inv.investigation_id;
                return (
                  <button
                    key={inv.investigation_id}
                    type="button"
                    onClick={() => void handleSelectInvestigation(inv)}
                    className={`w-full p-3.5 text-left transition ${
                      isSel ? "bg-[#11274a]" : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-cyan-300">
                        {inv.investigation_id}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                          INV_STATUS_BADGE[inv.status]
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-300">
                      <span>{inv.trigger_type}</span>
                      {inv.related_anomaly_id && <span>· {inv.related_anomaly_id}</span>}
                      {inv.mmsi && <span>· MMSI {inv.mmsi}</span>}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                      <span>
                        Conf: {inv.overall_confidence} · {inv.investigation_count}x
                        {inv.requires_review ? " · REVIEW" : ""}
                      </span>
                      <span>{fmtUtc(inv.updated_at)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Full Investigation Inspector */}
        <div className="space-y-5 xl:col-span-8">
          {!activeInv ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-[#1a3050] bg-[#0a1628] p-8 text-center text-xs text-slate-400">
              <Bot className="mb-2 h-8 w-8 text-slate-500" />
              Select an investigation from history or click <strong>Start New Investigation</strong> above.
            </div>
          ) : (
            <>
              {/* Header, Anomaly Details & Vessel Summary */}
              <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-cyan-300">
                        {activeInv.investigation_id}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          INV_STATUS_BADGE[activeInv.status]
                        }`}
                      >
                        {activeInv.status}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          CONF_BADGE[activeInv.overall_confidence]
                        }`}
                      >
                        CONFIDENCE: {activeInv.overall_confidence}
                      </span>
                      {activeInv.requires_review && (
                        <span className="rounded border border-amber-500/45 bg-amber-950/50 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                          REQUIRES ANALYST REVIEW
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-slate-400">
                      {activeInv.confidence_rationale} · Executed {activeInv.investigation_count}x ·{" "}
                      {fmtUtc(activeInv.updated_at)} UTC
                    </p>
                  </div>
                </div>

                {/* Linked Anomaly Details + Vessel Info Summary */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-xs">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                      Trigger &amp; Anomaly Details
                    </div>
                    <div className="font-mono text-[11px] text-slate-200">
                      Type: {activeInv.trigger_type}
                      {activeInv.related_anomaly_id ? ` · ${activeInv.related_anomaly_id}` : ""}
                    </div>
                    {linkedAnomalyMeta ? (
                      <p className="mt-1 text-[11px] text-slate-300">
                        Category: <strong className="font-mono">{linkedAnomalyMeta.category}</strong> · Severity:{" "}
                        <strong className="font-mono">{linkedAnomalyMeta.severity}</strong> · Rule:{" "}
                        {linkedAnomalyMeta.rule_name}
                      </p>
                    ) : activeInv.related_correlation_id ? (
                      <p className="mt-1 text-[11px] text-slate-300">
                        Correlation Case: <code className="font-mono">{activeInv.related_correlation_id}</code> · SAR Job:{" "}
                        <code className="font-mono">{activeInv.related_sar_job_id ?? "None"}</code>
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-slate-400">
                        Triggered directly from vessel MMSI / SAR target record.
                      </p>
                    )}
                  </div>

                  <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-xs">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      Vessel &amp; Position Context
                    </div>
                    {activeInv.mmsi ? (
                      <>
                        <div className="font-mono text-[11px] text-sky-200">
                          MMSI {activeInv.mmsi}
                          {activeInv.vessel_name ? ` · ${activeInv.vessel_name}` : ""}
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-slate-300">
                          {latestAisRef
                            ? `Latest AIS: (${Number(latestAisRef.latitude).toFixed(4)}, ${Number(
                                latestAisRef.longitude
                              ).toFixed(4)}) · SOG ${latestAisRef.speed_knots ?? "N/A"} kn · COG ${
                                latestAisRef.course_deg ?? "N/A"
                              }°`
                            : "No matching AIS telemetry pings retrieved for this MMSI."}
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        No AIS vessel identity (MMSI) correlated to this radar target / event.
                      </p>
                    )}
                  </div>
                </div>

                {/* Final Report Viewer */}
                <div className="rounded border border-[#1a375e] bg-[#071222] p-3.5 text-xs">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      <FileText className="h-3.5 w-3.5" />
                      Investigation Report Agent Synthesis
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-400">
                        {activeInv.llm_provider_used} ({activeInv.llm_status})
                      </span>
                      <button
                        type="button"
                        disabled={generatingReport}
                        onClick={() => {
                          setGeneratingReport(true);
                          void apiClient
                            .generateInvestigationReport({
                              investigation_id: activeInv.investigation_id,
                            })
                            .then((rpt) => {
                              navigate(
                                `/reports?report_id=${encodeURIComponent(rpt.report_id)}`
                              );
                            })
                            .catch((err: unknown) => {
                              setActionError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to generate Phase 8 investigation report."
                              );
                            })
                            .finally(() => setGeneratingReport(false));
                        }}
                        className="rounded border border-cyan-400/50 bg-[#0d345c] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-100 transition hover:bg-[#14477a] disabled:opacity-55"
                      >
                        {generatingReport ? "Generating Report..." : "Generate Formal Report & PDF"}
                      </button>
                    </div>
                  </div>
                  <p className="whitespace-pre-line leading-relaxed text-slate-200">
                    {activeInv.final_explanation}
                  </p>

                  {activeInv.recommended_next_steps.length > 0 && (
                    <div className="mt-3 border-t border-[#162b49] pt-2.5">
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                        Recommended Next Steps
                      </div>
                      <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-300">
                        {activeInv.recommended_next_steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* All 6 LangGraph Agents & Execution Timeline */}
              <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Clock className="h-4 w-4 text-cyan-400" />
                    6-Agent Execution Timeline &amp; Results ({activeInv.agent_timeline.length} Nodes)
                  </div>
                  <span className="font-mono text-[10px] text-slate-400">
                    Click any agent card to inspect full observations &amp; data gaps
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {activeInv.agent_timeline.map((step) => {
                    const finding = activeInv.agent_findings.find((f) => f.agent_id === step.agent_id);
                    return (
                      <button
                        key={step.agent_id}
                        type="button"
                        onClick={() => setSelectedAgentId(step.agent_id)}
                        className={`rounded border p-2.5 text-left text-xs transition ${
                          selectedAgentId === step.agent_id
                            ? "border-cyan-500/55 bg-[#102647]"
                            : "border-[#162b49] bg-[#081324] hover:border-cyan-500/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                          <span className="font-semibold text-cyan-300">
                            0{step.step_order}. {step.agent_name}
                          </span>
                          <span className="text-slate-400">{step.duration_ms.toFixed(1)} ms</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1">
                          <span className="rounded border border-slate-600/50 bg-[#0a1628] px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                            {step.workflow_state}
                          </span>
                          <span
                            className={`font-mono text-[9px] uppercase ${
                              step.status === "completed"
                                ? "text-emerald-300"
                                : step.status === "partial"
                                ? "text-amber-300"
                                : "text-slate-400"
                            }`}
                          >
                            {step.status}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-snug text-slate-300">{step.summary}</p>
                        {finding && (
                          <div className="mt-1.5 font-mono text-[9px] text-slate-400">
                            {finding.key_observations.length} obs · {finding.data_gaps.length} gap(s)
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Individual Agent Detailed Findings */}
                {selectedAgentFinding && (
                  <div className="mt-3 rounded border border-[#183358] bg-[#081324] p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#142847] pb-2">
                      <div>
                        <span className="font-semibold text-cyan-200">
                          {selectedAgentFinding.agent_name}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-400">
                          {selectedAgentFinding.role}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] uppercase text-slate-300">
                        Status: {selectedAgentFinding.status}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[10px] font-semibold uppercase text-emerald-300">
                          Agent Observations
                        </div>
                        {selectedAgentFinding.key_observations.length === 0 ? (
                          <p className="text-[11px] text-slate-400">None recorded.</p>
                        ) : (
                          <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-200">
                            {selectedAgentFinding.key_observations.map((o, i) => (
                              <li key={i}>{o}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <div className="mb-1 text-[10px] font-semibold uppercase text-amber-300">
                          Data Gaps / Limitations
                        </div>
                        {selectedAgentFinding.data_gaps.length === 0 ? (
                          <p className="text-[11px] text-slate-400">No gaps noted by this agent.</p>
                        ) : (
                          <ul className="list-disc space-y-1 pl-4 text-[11px] text-amber-200/90">
                            {selectedAgentFinding.data_gaps.map((g, i) => (
                              <li key={i}>{g}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Evidence Verification Matrix */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-emerald-500/30 bg-[#081b1f] p-3.5 text-xs">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    Verified Observations ({activeInv.verified_observations.length})
                  </div>
                  <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-slate-200">
                    {activeInv.verified_observations.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-sky-500/30 bg-[#08172b] p-3.5 text-xs">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-sky-300">
                    <HelpCircle className="h-4 w-4" />
                    Unverified Claims / Hypotheses ({activeInv.unverified_claims.length})
                  </div>
                  <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-slate-200">
                    {activeInv.unverified_claims.map((u, i) => (
                      <li key={i}>{u}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-amber-500/30 bg-[#1a150b] p-3.5 text-xs">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    Missing Evidence ({activeInv.missing_evidence.length})
                  </div>
                  {activeInv.missing_evidence.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No missing evidence flagged.</p>
                  ) : (
                    <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-amber-100/90">
                      {activeInv.missing_evidence.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg border border-rose-500/30 bg-[#1e0d1a] p-3.5 text-xs">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-rose-300">
                    <AlertOctagon className="h-4 w-4" />
                    Contradictory Evidence ({activeInv.contradictory_evidence.length})
                  </div>
                  {activeInv.contradictory_evidence.length === 0 ? (
                    <p className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      No cross-agent contradictions detected.
                    </p>
                  ) : (
                    <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-rose-200">
                      {activeInv.contradictory_evidence.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Investigation Map + Satellite & AIS Source References */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <GeospatialViewport
                    title={`Investigation Spatial Context (${activeInv.investigation_id})`}
                    vessels={[]}
                    aisVessels={mapAisVessels}
                    anomalies={mapAnomalies}
                    center={mapViewport.center}
                    zoom={mapViewport.zoom}
                    heightClass="h-[360px]"
                  />
                </div>

                <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 text-xs lg:col-span-5">
                  <div className="flex items-center gap-2 font-semibold text-slate-100">
                    <Satellite className="h-4 w-4 text-cyan-400" />
                    Satellite &amp; AIS References
                  </div>

                  <div className="rounded border border-[#162b49] bg-[#081324] p-2.5">
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-cyan-300">
                      <Radar className="h-3.5 w-3.5" />
                      Satellite References ({activeInv.satellite_references.length})
                    </div>
                    {activeInv.satellite_references.length === 0 ? (
                      <p className="text-[11px] text-slate-400">No linked Sentinel-1 SAR scenes.</p>
                    ) : (
                      <pre className="max-h-32 overflow-auto font-mono text-[9px] text-slate-300">
                        {JSON.stringify(activeInv.satellite_references, null, 2)}
                      </pre>
                    )}
                  </div>

                  <div className="rounded border border-[#162b49] bg-[#081324] p-2.5">
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-sky-300">
                      <Ship className="h-3.5 w-3.5" />
                      AIS References ({activeInv.ais_references.length})
                    </div>
                    {activeInv.ais_references.length === 0 ? (
                      <p className="text-[11px] text-slate-400">No AIS vessel pings matched to this target.</p>
                    ) : (
                      <pre className="max-h-32 overflow-auto font-mono text-[9px] text-slate-300">
                        {JSON.stringify(activeInv.ais_references, null, 2)}
                      </pre>
                    )}
                  </div>

                  <div className="flex items-start gap-2 rounded border border-dashed border-[#24416b] bg-[#081324] p-2 text-[10px] text-slate-400">
                    <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                    <span>
                      Correlation ID: {activeInv.related_correlation_id ?? "None"} · Target Detections:{" "}
                      {activeInv.related_sar_detection_ids.join(", ") || "None"}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
