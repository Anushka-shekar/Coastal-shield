import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Filter,
  History,
  Info,
  Mail,
  Play,
  Search,
  Settings,
  ShieldAlert,
  Ship,
  XCircle,
} from "lucide-react";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type {
  AnomalyRecord,
  MaritimeAlertRecord,
  MaritimeAlertStatus,
} from "../types";

const ALERT_CATEGORIES = [
  "LOITERING",
  "AIS_GAP",
  "ROUTE_DEVIATION",
  "SPEED_ANOMALY",
  "UNUSUAL_STOP",
  "DARK_VESSEL_CANDIDATE",
  "SAR_AIS_INCONSISTENCY",
  "POSSIBLE_RENDEZVOUS",
];

const SEVERITY_BADGE: Record<string, string> = {
  HIGH: "border-rose-500/45 bg-rose-950/55 text-rose-300",
  MEDIUM: "border-amber-500/45 bg-amber-950/55 text-amber-300",
  LOW: "border-sky-500/45 bg-sky-950/55 text-sky-300",
};

const ALERT_STATUS_BADGE: Record<MaritimeAlertStatus, string> = {
  NEW: "border-rose-500/45 bg-rose-950/45 text-rose-200",
  ACKNOWLEDGED: "border-amber-500/45 bg-amber-950/45 text-amber-200",
  RESOLVED: "border-emerald-500/45 bg-emerald-950/45 text-emerald-300",
  DISMISSED: "border-slate-500/45 bg-slate-800/70 text-slate-300",
};

function fmtUtc(raw: string | null | undefined): string {
  if (!raw) return "N/A";
  return raw.replace("T", " ").slice(0, 19);
}

export const AlertCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const summaryQuery = useApiQuery((signal) => apiClient.getAlertSummary(signal), []);
  const alertsQuery = useApiQuery((signal) => apiClient.listAlerts(undefined, signal), []);
  const prefsQuery = useApiQuery((signal) => apiClient.getNotificationPreferences(signal), []);
  const notifHistoryQuery = useApiQuery((signal) => apiClient.getNotificationHistory(signal), []);

  const [selectedAlert, setSelectedAlert] = useState<MaritimeAlertRecord | null>(null);
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [acting, setActing] = useState<boolean>(false);
  const [showPrefs, setShowPrefs] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"alerts" | "notifications">("alerts");
  const [actionNote, setActionNote] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterSeverity, setFilterSeverity] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterAlertStatus, setFilterAlertStatus] = useState<string>("ALL");
  const [filterInvStatus, setFilterInvStatus] = useState<string>("ALL");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");

  // Preference Form
  const [prefCategories, setPrefCategories] = useState<string[]>(ALERT_CATEGORIES);
  const [prefMinSev, setPrefMinSev] = useState<"LOW" | "MEDIUM" | "HIGH">("LOW");
  const [prefRequireCov, setPrefRequireCov] = useState<boolean>(false);
  const [prefInApp, setPrefInApp] = useState<boolean>(true);
  const [prefEmail, setPrefEmail] = useState<boolean>(false);
  const [prefRecipients, setPrefRecipients] = useState<string>("");

  useEffect(() => {
    if (prefsQuery.data) {
      setPrefCategories(prefsQuery.data.enabled_categories);
      setPrefMinSev(prefsQuery.data.min_severity);
      setPrefRequireCov(prefsQuery.data.require_adequate_coverage);
      setPrefInApp(prefsQuery.data.in_app_enabled);
      setPrefEmail(prefsQuery.data.email_enabled);
      setPrefRecipients(prefsQuery.data.email_recipients.join(", "));
    }
  }, [prefsQuery.data]);

  const allAlerts = useMemo<MaritimeAlertRecord[]>(
    () => alertsQuery.data?.alerts ?? [],
    [alertsQuery.data]
  );

  useEffect(() => {
    if (!selectedAlert && allAlerts.length > 0) {
      setSelectedAlert(allAlerts[0]);
    }
  }, [allAlerts, selectedAlert]);

  const filteredAlerts = useMemo<MaritimeAlertRecord[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAlerts.filter((a) => {
      if (filterSeverity !== "ALL" && a.severity !== filterSeverity) return false;
      if (filterCategory !== "ALL" && a.anomaly_category !== filterCategory) return false;
      if (filterAlertStatus !== "ALL" && a.alert_status !== filterAlertStatus) return false;
      if (filterInvStatus !== "ALL" && a.investigation_status !== filterInvStatus) return false;
      if (filterDateFrom && a.detected_at.slice(0, 10) < filterDateFrom) return false;
      if (filterDateTo && a.detected_at.slice(0, 10) > filterDateTo) return false;
      if (q) {
        const h1 = a.alert_id.toLowerCase().includes(q);
        const h2 = (a.anomaly_id ?? "").toLowerCase().includes(q);
        const h3 = (a.mmsi ?? "").toLowerCase().includes(q);
        const h4 = (a.vessel_name ?? "").toLowerCase().includes(q);
        if (!h1 && !h2 && !h3 && !h4) return false;
      }
      return true;
    });
  }, [
    allAlerts,
    filterSeverity,
    filterCategory,
    filterAlertStatus,
    filterInvStatus,
    filterDateFrom,
    filterDateTo,
    searchQuery,
  ]);

  // Project alerts onto GeospatialViewport using AnomalyRecord marker interface
  const alertMapPoints = useMemo<AnomalyRecord[]>(() => {
    return filteredAlerts.map((a) => ({
      anomaly_id: a.alert_id,
      dedup_key: a.dedup_key,
      category: (ALERT_CATEGORIES.includes(a.anomaly_category)
        ? a.anomaly_category
        : "DARK_VESSEL_CANDIDATE") as AnomalyRecord["category"],
      mmsi: a.mmsi,
      secondary_mmsi: null,
      vessel_name: a.vessel_name,
      sar_job_id: null,
      scene_id: null,
      sar_detection_id: a.anomaly_id,
      correlation_id: null,
      ais_batch_id: null,
      latitude: a.latitude,
      longitude: a.longitude,
      first_observed_at: a.detected_at,
      last_observed_at: a.detected_at,
      detected_at: a.detected_at,
      last_analyzed_at: a.updated_at,
      analysis_count: 1,
      severity: (a.severity as AnomalyRecord["severity"]) ?? "MEDIUM",
      confidence_level: "MEDIUM",
      confidence_rationale: a.data_quality_status,
      evaluation_status: "ANOMALY_DETECTED",
      rule_name: `Alert (${a.alert_status})`,
      rule_version: "phase8",
      threshold_used: {},
      evidence: a.supporting_evidence,
      data_source: a.coverage_status,
      data_freshness: a.data_quality_status,
      explanation: a.summary,
      run_id: a.alert_id,
      is_test_data: false,
    }));
  }, [filteredAlerts]);

  const mapViewport = useMemo(() => {
    if (selectedAlert) {
      return {
        center: [selectedAlert.latitude, selectedAlert.longitude] as [number, number],
        zoom: 7,
      };
    }
    if (filteredAlerts.length > 0) {
      return {
        center: [filteredAlerts[0].latitude, filteredAlerts[0].longitude] as [number, number],
        zoom: 5,
      };
    }
    return { center: [25, 18] as [number, number], zoom: 2 };
  }, [selectedAlert, filteredAlerts]);

  const handleEvaluateAnomalies = async () => {
    setEvaluating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await apiClient.evaluateAlerts({});
      setStatusMessage(
        `Evaluated ${res.evaluated_anomalies} anomaly record(s): ${res.new_alerts_created} new alert(s) created, ` +
          `${res.duplicate_alerts_skipped} duplicate(s) prevented, ${res.filtered_out_by_preferences} filtered. ` +
          `Email: ${res.email_dispatch_summary}`
      );
      summaryQuery.refetch();
      alertsQuery.refetch();
      notifHistoryQuery.refetch();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Alert evaluation failed.");
    } finally {
      setEvaluating(false);
    }
  };

  const handleAlertAction = async (action: "ACKNOWLEDGE" | "RESOLVE" | "DISMISS" | "MARK_READ") => {
    if (!selectedAlert || acting) return;
    setActing(true);
    setErrorMessage(null);
    try {
      const updated = await apiClient.applyAlertAction(selectedAlert.alert_id, {
        action,
        actor: "duty-analyst",
        note: actionNote.trim() || `Operator performed ${action} via Alert Centre.`,
      });
      setSelectedAlert(updated);
      setActionNote("");
      summaryQuery.refetch();
      alertsQuery.refetch();
      notifHistoryQuery.refetch();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : `Failed to ${action} alert.`);
    } finally {
      setActing(false);
    }
  };

  const handleSavePrefs = async () => {
    setErrorMessage(null);
    try {
      await apiClient.updateNotificationPreferences({
        enabled_categories: prefCategories,
        min_severity: prefMinSev,
        require_adequate_coverage: prefRequireCov,
        in_app_enabled: prefInApp,
        email_enabled: prefEmail,
        email_recipients: prefRecipients
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      prefsQuery.refetch();
      setShowPrefs(false);
      setStatusMessage("Notification preferences saved.");
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save notification preferences.");
    }
  };

  const togglePrefCategory = (cat: string) => {
    setPrefCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const summary = summaryQuery.data;
  const prefs = prefsQuery.data;
  const notifications = notifHistoryQuery.data?.notifications ?? [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Maritime Alert &amp; Notification Centre
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Deduplicated anomaly alerts linked to Phase 6 rules &amp; Phase 7 investigations, with audit trails and honest notification dispatch logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrefs((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0a1628] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/45"
          >
            <Settings className="h-3.5 w-3.5 text-cyan-400" />
            Preferences
          </button>
          <button
            type="button"
            disabled={evaluating}
            onClick={() => void handleEvaluateAnomalies()}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/55 bg-cyan-600/85 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-55"
          >
            <Play className="h-3.5 w-3.5" />
            {evaluating ? "Evaluating Anomalies..." : "Generate Alerts from Anomalies"}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {summaryQuery.loading ? (
        <LoadingPanel message="Loading Alert Centre metrics..." />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5">
            <span className="text-[11px] text-slate-400">Total Alerts</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-100">
              {summary?.total_alerts ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-cyan-500/35 bg-[#091c34] p-3.5">
            <span className="text-[11px] text-cyan-300">Unread Alerts</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-cyan-200">
              {summary?.unread_count ?? 0}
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
          <div className="rounded-lg border border-sky-500/35 bg-[#0a1a30] p-3.5">
            <span className="text-[11px] text-sky-300">Low Severity</span>
            <div className="mt-1 font-mono text-2xl font-semibold text-sky-300">
              {summary?.low_severity_count ?? 0}
            </div>
          </div>
        </div>
      )}

      {/* Configurable Preferences Panel */}
      {showPrefs && prefs && (
        <div className="space-y-3 rounded-lg border border-cyan-500/40 bg-[#0b1930] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
            <span className="font-semibold text-cyan-200">
              Notification &amp; Alert Generation Preferences
            </span>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                prefs.smtp_configured
                  ? "border-teal-500/40 bg-teal-950/45 text-teal-300"
                  : "border-amber-500/40 bg-amber-950/45 text-amber-200"
              }`}
            >
              {prefs.smtp_configured ? "SMTP CONFIGURED" : "SMTP UNCONFIGURED"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <span className="mb-1.5 block text-[11px] text-slate-400">Enabled Categories</span>
              <div className="grid grid-cols-2 gap-1.5">
                {ALERT_CATEGORIES.map((cat) => (
                  <label key={cat} className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-200">
                    <input
                      type="checkbox"
                      checked={prefCategories.includes(cat)}
                      onChange={() => togglePrefCategory(cat)}
                    />
                    <span className="truncate font-mono">{cat}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Minimum Severity</label>
                <select
                  value={prefMinSev}
                  onChange={(e) => setPrefMinSev(e.target.value as "LOW" | "MEDIUM" | "HIGH")}
                  className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="LOW">LOW (All Alerts)</option>
                  <option value="MEDIUM">MEDIUM &amp; HIGH Only</option>
                  <option value="HIGH">HIGH Only</option>
                </select>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={prefRequireCov}
                  onChange={(e) => setPrefRequireCov(e.target.checked)}
                />
                <span>Require Compatible AIS Coverage</span>
              </label>
            </div>

            <div className="space-y-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={prefInApp}
                  onChange={(e) => setPrefInApp(e.target.checked)}
                />
                <span>In-App Notification Bell Delivery</span>
              </label>
              <label className="block cursor-pointer text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={prefEmail}
                  onChange={(e) => setPrefEmail(e.target.checked)}
                  className="mr-2"
                />
                <span>Optional SMTP Email Notifications</span>
              </label>
              <input
                type="text"
                value={prefRecipients}
                onChange={(e) => setPrefRecipients(e.target.value)}
                placeholder="Recipients (comma-separated emails)"
                className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-[11px] text-slate-100"
              />
              <p className="text-[10px] text-amber-200/85">{prefs.smtp_status_note}</p>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#162b49] pt-2.5">
            <button
              type="button"
              onClick={() => void handleSavePrefs()}
              className="rounded border border-cyan-500/50 bg-[#0d345c] px-3.5 py-1.5 font-semibold text-cyan-100 hover:bg-[#14477a]"
            >
              Save Preferences
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-center gap-2 rounded border border-teal-500/40 bg-teal-950/30 p-3 text-xs text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center gap-2 rounded border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Category Distribution Bar + Map & Alert Inspector */}
      {summary && Object.keys(summary.by_category).length > 0 && (
        <div className="flex flex-wrap gap-2 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3 text-xs">
          <span className="mr-2 font-semibold text-slate-300">Alert Categories:</span>
          {Object.entries(summary.by_category).map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCategory((prev) => (prev === cat ? "ALL" : cat))}
              className={`rounded border px-2 py-0.5 font-mono text-[10px] transition ${
                filterCategory === cat
                  ? "border-cyan-400 bg-[#123159] text-cyan-200"
                  : "border-[#1a3050] bg-[#081324] text-slate-300 hover:border-cyan-500/35"
              }`}
            >
              {cat}: {count}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <GeospatialViewport
            title={`Alert Locations Map (${filteredAlerts.length})`}
            vessels={[]}
            anomalies={alertMapPoints}
            selectedAnomalyId={selectedAlert?.alert_id ?? null}
            center={mapViewport.center}
            zoom={mapViewport.zoom}
            heightClass="h-[460px]"
            onSelectAnomaly={(pt) => {
              const hit = filteredAlerts.find((a) => a.alert_id === pt.anomaly_id);
              if (hit) setSelectedAlert(hit);
            }}
          />
        </div>

        {/* Alert Details & Audit Actions */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 xl:col-span-5">
          {selectedAlert ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span className="font-mono text-sm font-semibold text-slate-100">
                    {selectedAlert.alert_id}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      SEVERITY_BADGE[selectedAlert.severity] ?? SEVERITY_BADGE.MEDIUM
                    }`}
                  >
                    {selectedAlert.severity}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      ALERT_STATUS_BADGE[selectedAlert.alert_status]
                    }`}
                  >
                    {selectedAlert.alert_status}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-cyan-300">
                  {selectedAlert.anomaly_category}
                </span>
                <span className="font-mono text-[10px] text-slate-300">
                  Inv: {selectedAlert.investigation_status}
                  {selectedAlert.investigation_id && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/ai-intelligence?investigation_id=${encodeURIComponent(
                            selectedAlert.investigation_id!
                          )}`
                        )
                      }
                      className="ml-2 text-cyan-300 underline hover:text-cyan-100"
                    >
                      Open Investigation
                    </button>
                  )}
                </span>
              </div>

              <p className="rounded border border-[#183358] bg-[#081324] p-2.5 text-[11px] leading-relaxed text-slate-200">
                {selectedAlert.summary}
              </p>

              <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">Vessel MMSI / Coords</span>
                  <div className="text-sky-200">
                    {selectedAlert.mmsi ?? "Unidentified"} · {selectedAlert.latitude.toFixed(4)},{" "}
                    {selectedAlert.longitude.toFixed(4)}
                  </div>
                </div>
                <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                  <span className="text-slate-400">Coverage / Quality</span>
                  <div className="truncate text-slate-200">
                    {selectedAlert.coverage_status} · {selectedAlert.data_quality_status}
                  </div>
                </div>
              </div>

              {/* Advisory Notice */}
              <div className="flex items-start gap-2 rounded border border-dashed border-amber-500/40 bg-amber-950/20 p-2 text-[10px] text-amber-200">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{selectedAlert.advisory_note}</span>
              </div>

              {/* Lifecycle Actions + Note */}
              <div className="space-y-2 rounded border border-[#162b49] bg-[#081324] p-2.5">
                <input
                  type="text"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Optional analyst audit note..."
                  className="w-full rounded border border-[#1d365a] bg-[#0a1628] px-2.5 py-1 text-[11px] text-slate-100"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => void handleAlertAction("ACKNOWLEDGE")}
                    className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/50 px-2.5 py-1 font-mono text-[10px] font-semibold text-amber-200 hover:bg-amber-900/60"
                  >
                    <Check className="h-3 w-3" />
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => void handleAlertAction("RESOLVE")}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-950/50 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => void handleAlertAction("DISMISS")}
                    className="inline-flex items-center gap-1 rounded border border-slate-500/45 bg-slate-800/70 px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <XCircle className="h-3 w-3" />
                    Dismiss
                  </button>
                  {selectedAlert.anomaly_id && !selectedAlert.investigation_id && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/ai-intelligence?anomaly_id=${encodeURIComponent(
                            selectedAlert.anomaly_id!
                          )}`
                        )
                      }
                      className="ml-auto inline-flex items-center gap-1 rounded border border-cyan-500/45 bg-[#0e2d4f] px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-200"
                    >
                      <Bot className="h-3 w-3" />
                      Investigate
                    </button>
                  )}
                </div>
              </div>

              {/* Audit Trail */}
              <div className="rounded border border-[#162b49] bg-[#081324] p-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
                  <History className="h-3 w-3 text-cyan-400" />
                  Alert Audit Trail ({selectedAlert.audit_trail.length})
                </div>
                <div className="max-h-24 space-y-1 overflow-y-auto font-mono text-[10px]">
                  {selectedAlert.audit_trail.map((aud) => (
                    <div key={aud.audit_id} className="text-slate-300">
                      [{fmtUtc(aud.timestamp)}] <span className="text-cyan-300">{aud.action}</span> by{" "}
                      {aud.actor}: {aud.note}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[380px] flex-col items-center justify-center text-center text-xs text-slate-400">
              Click <strong>Generate Alerts from Anomalies</strong> above or select an alert to inspect details &amp; audit trail.
            </div>
          )}
        </div>
      </div>

      {/* Tabbed Alerts Table & Notification Dispatch History */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("alerts")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 font-medium transition ${
                activeTab === "alerts" ? "bg-[#122a4d] text-cyan-200" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              Alerts Queue ({filteredAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("notifications")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 font-medium transition ${
                activeTab === "notifications"
                  ? "bg-[#122a4d] text-sky-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              Notification Delivery History ({notifications.length})
            </button>
          </div>

          {activeTab === "alerts" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Alert ID, MMSI..."
                  className="w-40 rounded border border-[#1d365a] bg-[#081324] py-1 pl-7 pr-2 text-[11px] text-slate-100"
                />
              </div>
              <select
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                aria-label="Filter alerts by severity"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
              >
                <option value="ALL">All Severity</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
              <select
                value={filterAlertStatus}
                onChange={(e) => setFilterAlertStatus(e.target.value)}
                aria-label="Filter alerts by alert status"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
              >
                <option value="ALL">All Alert Status</option>
                <option value="NEW">NEW</option>
                <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
                <option value="RESOLVED">RESOLVED</option>
                <option value="DISMISSED">DISMISSED</option>
              </select>
              <select
                value={filterInvStatus}
                onChange={(e) => setFilterInvStatus(e.target.value)}
                aria-label="Filter alerts by investigation status"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
              >
                <option value="ALL">All Inv Status</option>
                <option value="NOT_STARTED">NOT_STARTED</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="INSUFFICIENT_EVIDENCE">INSUFFICIENT_EVIDENCE</option>
              </select>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                aria-label="Date from"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-200"
              />
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                aria-label="Date to"
                className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-200"
              />
            </div>
          )}
        </div>

        {activeTab === "alerts" ? (
          filteredAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No alerts match the current filters.
            </div>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2">Alert ID</th>
                    <th className="px-3.5 py-2">Category</th>
                    <th className="px-3.5 py-2">MMSI</th>
                    <th className="px-3.5 py-2">Severity</th>
                    <th className="px-3.5 py-2">Alert Status</th>
                    <th className="px-3.5 py-2">Investigation</th>
                    <th className="px-3.5 py-2">Detected (UTC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#132642]">
                  {filteredAlerts.map((a) => (
                    <tr
                      key={a.alert_id}
                      onClick={() => setSelectedAlert(a)}
                      className={`cursor-pointer transition ${
                        selectedAlert?.alert_id === a.alert_id ? "bg-[#122b4f]" : "hover:bg-[#0e1e36]"
                      }`}
                    >
                      <td className="px-3.5 py-2 font-mono font-semibold text-cyan-300">
                        {a.alert_id}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[11px] text-slate-100">
                        {a.anomaly_category}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-sky-300">
                        {a.mmsi ? (
                          <span className="inline-flex items-center gap-1">
                            <Ship className="h-3 w-3" />
                            {a.mmsi}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3.5 py-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            SEVERITY_BADGE[a.severity] ?? SEVERITY_BADGE.MEDIUM
                          }`}
                        >
                          {a.severity}
                        </span>
                      </td>
                      <td className="px-3.5 py-2">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                            ALERT_STATUS_BADGE[a.alert_status]
                          }`}
                        >
                          {a.alert_status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[10px] text-slate-300">
                        {a.investigation_status}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[10px] text-slate-400">
                        {fmtUtc(a.detected_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : notifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No notification dispatches logged yet.
          </div>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2">Channel</th>
                  <th className="px-3.5 py-2">Status</th>
                  <th className="px-3.5 py-2">Alert ID</th>
                  <th className="px-3.5 py-2">Title &amp; Detail</th>
                  <th className="px-3.5 py-2">Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132642]">
                {notifications.map((n) => (
                  <tr key={n.notification_id} className="hover:bg-[#0e1e36]">
                    <td className="px-3.5 py-2 font-mono text-[11px] text-cyan-300">
                      <span className="inline-flex items-center gap-1">
                        {n.channel === "EMAIL" ? <Mail className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                        {n.channel}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[10px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          n.status === "DELIVERED"
                            ? "border-emerald-500/40 bg-emerald-950/45 text-emerald-300"
                            : n.status === "FAILED"
                            ? "border-rose-500/40 bg-rose-950/45 text-rose-300"
                            : "border-amber-500/40 bg-amber-950/45 text-amber-200"
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-slate-300">{n.alert_id}</td>
                    <td className="px-3.5 py-2 text-[11px] text-slate-200">
                      <div className="font-medium">{n.title}</div>
                      <div className="text-[10px] text-slate-400">{n.detail}</div>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[10px] text-slate-400">
                      {fmtUtc(n.created_at)}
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
