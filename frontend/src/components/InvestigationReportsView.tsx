import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FileText,
  Play,
  Radar,
  Search,
  ShieldCheck,
  Ship,
} from "lucide-react";
import { LoadingPanel } from "./StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type {
  AiInvestigationResult,
  InvestigationReportRecord,
} from "../types";

function fmtUtc(raw: string | null | undefined): string {
  if (!raw) return "N/A";
  return raw.replace("T", " ").slice(0, 19);
}

export const InvestigationReportsView: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialReportId = searchParams.get("report_id") ?? "";

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedInvId, setSelectedInvId] = useState<string>("");
  const [selectedReport, setSelectedReport] = useState<InvestigationReportRecord | null>(null);
  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const reportsQuery = useApiQuery(
    (signal) => apiClient.listInvestigationReports({ search: searchQuery }, signal),
    [searchQuery]
  );
  const invsQuery = useApiQuery((signal) => apiClient.listAiInvestigations(undefined, signal), []);

  const reports = useMemo<InvestigationReportRecord[]>(
    () => reportsQuery.data?.reports ?? [],
    [reportsQuery.data]
  );
  const investigations = useMemo<AiInvestigationResult[]>(
    () => invsQuery.data?.investigations ?? [],
    [invsQuery.data]
  );

  useEffect(() => {
    if (!selectedInvId && investigations.length > 0) {
      setSelectedInvId(investigations[0].investigation_id);
    }
  }, [investigations, selectedInvId]);

  useEffect(() => {
    if (initialReportId) {
      void apiClient
        .getInvestigationReportDetail(initialReportId)
        .then((r) => setSelectedReport(r))
        .catch(() => {});
    } else if (!selectedReport && reports.length > 0) {
      setSelectedReport(reports[0]);
    }
  }, [initialReportId, reports, selectedReport]);

  const handleGenerateReport = async (force = false) => {
    if (!selectedInvId || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const rpt = await apiClient.generateInvestigationReport({
        investigation_id: selectedInvId,
        force_regenerate: force,
      });
      setSelectedReport(rpt);
      setSearchParams({ report_id: rpt.report_id });
      setStatusMsg(
        `Report ${rpt.report_id} (rev ${rpt.revision}) ready for investigation ${rpt.investigation_id}.`
      );
      reportsQuery.refetch();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate report.");
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenReport = async (r: InvestigationReportRecord) => {
    setSelectedReport(r);
    setSearchParams({ report_id: r.report_id });
    try {
      const fresh = await apiClient.getInvestigationReportDetail(r.report_id);
      setSelectedReport(fresh);
    } catch {
      // Keep list record
    }
  };

  const handleDownloadPdf = (reportId: string) => {
    const url = apiClient.getInvestigationReportPdfUrl(reportId);
    const link = document.createElement("a");
    link.href = url;
    link.download = `coastalshield-report-${reportId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5">
      {/* Generate Report Panel */}
      <div className="space-y-3 rounded-lg border border-cyan-500/35 bg-[#0b1930] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] pb-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
            <FileText className="h-4 w-4 text-cyan-400" />
            Generate Evidence-Based Phase 8 Investigation Report
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            Synthesizes Phase 4 SAR + Phase 5 AIS + Phase 6 Anomaly + Phase 7 Agents
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-8">
            <label htmlFor="rpt-inv-select" className="mb-1 block text-[11px] text-slate-400">
              Completed / Stored Phase 7 AI Investigation
            </label>
            <select
              id="rpt-inv-select"
              value={selectedInvId}
              onChange={(e) => setSelectedInvId(e.target.value)}
              className="w-full rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
            >
              {investigations.length === 0 ? (
                <option value="">No Phase 7 investigations persisted yet</option>
              ) : (
                investigations.map((inv) => (
                  <option key={inv.investigation_id} value={inv.investigation_id}>
                    {inv.investigation_id} ({inv.status} · Conf={inv.overall_confidence}) ·{" "}
                    {inv.mmsi ? `MMSI ${inv.mmsi}` : inv.related_anomaly_id ?? inv.trigger_type}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="flex items-end gap-2 md:col-span-4">
            <button
              type="button"
              disabled={generating || !selectedInvId}
              onClick={() => void handleGenerateReport(false)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-cyan-400/55 bg-cyan-600/85 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-55"
            >
              <Play className="h-3.5 w-3.5" />
              {generating ? "Generating..." : "Generate Report"}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded border border-teal-500/40 bg-teal-950/30 p-2.5 text-xs text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center gap-2 rounded border border-rose-500/40 bg-rose-950/35 p-2.5 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Main Split: Previous Reports + Detailed Report Viewer */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] xl:col-span-4">
          <div className="space-y-2.5 border-b border-[#162b49] p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-100">
              <span>Previous Investigation Reports ({reports.length})</span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Report ID, Investigation ID, MMSI..."
                aria-label="Search investigation reports"
                className="w-full rounded border border-[#1d365a] bg-[#081324] py-1.5 pl-8 pr-2.5 text-xs text-slate-100"
              />
            </div>
          </div>

          {reportsQuery.loading ? (
            <LoadingPanel message="Loading generated investigation reports..." />
          ) : reports.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No evidence-based investigation reports generated yet. Select a Phase 7 investigation above and click <strong>Generate Report</strong>.
            </div>
          ) : (
            <div className="max-h-[760px] divide-y divide-[#132642] overflow-y-auto">
              {reports.map((r) => (
                <button
                  key={r.report_id}
                  type="button"
                  onClick={() => void handleOpenReport(r)}
                  className={`w-full p-3.5 text-left transition ${
                    selectedReport?.report_id === r.report_id ? "bg-[#11274a]" : "hover:bg-[#0e1e36]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-cyan-300">
                      {r.report_id}
                    </span>
                    <span className="rounded border border-slate-600/50 bg-[#081324] px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                      rev {r.revision}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-300">
                    {r.investigation_id} · {r.anomaly_category} ({r.anomaly_severity})
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>{r.mmsi ? `MMSI ${r.mmsi}` : "No MMSI"}</span>
                    <span>{fmtUtc(r.generated_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Full Report Viewer */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 xl:col-span-8">
          {!selectedReport ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center text-center text-xs text-slate-400">
              <FileText className="mb-2 h-8 w-8 text-slate-500" />
              Select a report from the list or generate one from a Phase 7 investigation.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-cyan-300">
                      {selectedReport.report_id}
                    </span>
                    <span className="rounded border border-cyan-500/40 bg-cyan-950/45 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                      {selectedReport.investigation_status}
                    </span>
                    <span className="rounded border border-teal-500/40 bg-teal-950/45 px-2 py-0.5 font-mono text-[10px] text-teal-200">
                      CONF: {selectedReport.investigation_confidence}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    Investigation: {selectedReport.investigation_id} · Anomaly:{" "}
                    {selectedReport.related_anomaly_id ?? "None"} · Generated:{" "}
                    {fmtUtc(selectedReport.generated_at)} UTC
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf(selectedReport.report_id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/55 bg-[#0e345c] px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-[#14477a]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
              </div>

              {/* 1. Vessel + Anomaly Summary */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded border border-[#162b49] bg-[#081324] p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-sky-300">
                    <Ship className="h-3.5 w-3.5" />
                    Vessel Information
                  </div>
                  <div className="space-y-1 font-mono text-[10px] text-slate-300">
                    <div>MMSI: {String(selectedReport.vessel_info.mmsi ?? "Not available")}</div>
                    <div>Name: {String(selectedReport.vessel_info.vessel_name ?? "Not available")}</div>
                    <div>
                      Latest Pos: ({String(selectedReport.vessel_info.latest_ais_latitude)},{" "}
                      {String(selectedReport.vessel_info.latest_ais_longitude)}) · SOG:{" "}
                      {String(selectedReport.vessel_info.latest_sog_knots)} kn
                    </div>
                  </div>
                </div>

                <div className="rounded border border-[#162b49] bg-[#081324] p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-cyan-300">
                    <Radar className="h-3.5 w-3.5" />
                    SAR Scene &amp; Anomaly Classification
                  </div>
                  <div className="space-y-1 font-mono text-[10px] text-slate-300">
                    <div>
                      Category: {selectedReport.anomaly_category} · Severity:{" "}
                      {selectedReport.anomaly_severity}
                    </div>
                    <div className="truncate">
                      SAR Scene: {selectedReport.related_scene_id ?? "None"}
                    </div>
                    <div>
                      AIS Provider: {String(selectedReport.ais_and_correlation_details.ais_provider ?? "None")} (
                      {String(selectedReport.ais_and_correlation_details.evaluation_outcome ?? "N/A")})
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Final Findings & Recommendations */}
              <div className="rounded border border-[#1a375e] bg-[#071222] p-3.5">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Final Findings &amp; Confidence Rationale
                </div>
                <p className="whitespace-pre-line leading-relaxed text-slate-200">
                  {selectedReport.final_findings}
                </p>
                <p className="mt-2 font-mono text-[10px] text-slate-400">
                  {selectedReport.confidence_rationale}
                </p>
                {selectedReport.recommended_next_steps.length > 0 && (
                  <div className="mt-2.5 border-t border-[#162b49] pt-2">
                    <div className="mb-1 text-[10px] font-semibold uppercase text-teal-300">
                      Recommendations
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-300">
                      {selectedReport.recommended_next_steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* 3. Verified Facts vs Unverified Hypotheses & Missing/Conflicting */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded border border-emerald-500/30 bg-[#081b1f] p-3">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified Evidence ({selectedReport.verified_evidence.length})
                  </div>
                  <ul className="max-h-36 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-slate-200">
                    {selectedReport.verified_evidence.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded border border-amber-500/30 bg-[#1a150b] p-3">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertOctagon className="h-3.5 w-3.5" />
                    Unverified Hypotheses, Gaps &amp; Conflicts
                  </div>
                  <ul className="max-h-36 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-amber-100/90">
                    {selectedReport.unverified_hypotheses.map((h, i) => (
                      <li key={`h-${i}`}>[HYPOTHESIS] {h}</li>
                    ))}
                    {(selectedReport.missing_or_conflicting_evidence.missing_evidence ?? []).map(
                      (m, i) => (
                        <li key={`m-${i}`}>[MISSING] {m}</li>
                      )
                    )}
                    {(selectedReport.missing_or_conflicting_evidence.contradictory_evidence ?? []).map(
                      (c, i) => (
                        <li key={`c-${i}`} className="text-rose-200">
                          [CONFLICT] {c}
                        </li>
                      )
                    )}
                  </ul>
                </div>
              </div>

              {/* 4. AI Agent Findings */}
              <div className="rounded border border-[#162b49] bg-[#081324] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-300">
                  <Bot className="h-3.5 w-3.5 text-cyan-400" />
                  6-Agent Findings &amp; Limitations
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {selectedReport.agent_findings.map((ag) => (
                    <div key={ag.agent_id} className="rounded border border-[#142847] bg-[#0a1628] p-2">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="font-semibold text-cyan-300">{ag.agent_name}</span>
                        <span className="uppercase text-slate-400">{ag.status}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">{ag.summary}</p>
                    </div>
                  ))}
                </div>
                {selectedReport.limitations.length > 0 && (
                  <div className="mt-2 border-t border-[#142847] pt-2 text-[10px] text-slate-400">
                    Limitations: {selectedReport.limitations.join(" · ")}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
