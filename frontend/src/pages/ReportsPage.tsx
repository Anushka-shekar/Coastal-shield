import React, { useMemo, useState } from "react";
import { Download, FileText } from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { IntelligenceReport } from "../types";

export const ReportsPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const reportsQuery = useApiQuery((signal) => apiClient.getReports(signal), []);

  const reports = reportsQuery.data?.items ?? [];

  const activeReport: IntelligenceReport | null = useMemo(() => {
    if (reports.length === 0) return null;
    if (selectedId) {
      const match = reports.find((r) => r.id === selectedId);
      if (match) return match;
    }
    return reports[0];
  }, [reports, selectedId]);

  const handleDownloadSampleMarkdown = (report: IntelligenceReport) => {
    const markdown = [
      `# ${report.title}`,
      ``,
      `- **Report ID**: ${report.id}`,
      `- **Label**: ${report.data_label} (Phase 1 Sample Preview)`,
      `- **Linked Case**: ${report.case_id}`,
      `- **Region**: ${report.region}`,
      `- **Status**: ${report.status}`,
      `- **Classification**: ${report.classification}`,
      ``,
      `## Executive Summary`,
      report.executive_summary,
      ``,
      `## Key Findings (Sample)`,
      ...report.key_findings.map((f) => `- ${f}`),
      ``,
      `## Data Sources Referenced (Sample)`,
      ...report.data_sources_used.map((s) => `- ${s}`),
      ``,
    ].join("\n");

    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${report.id.toLowerCase()}-sample.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Intelligence Reports
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Sample maritime &amp; environmental intelligence report templates and previews.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner label="DEMO DATA" compact notice={reportsQuery.data?.metadata.notice} />

      {reportsQuery.loading ? (
        <LoadingPanel message="Loading sample intelligence reports..." />
      ) : reportsQuery.error ? (
        <ErrorPanel error={reportsQuery.error} onRetry={reportsQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Report List */}
          <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Sample Reports ({reports.length})
              </h2>
              <SampleDataBadge label="SAMPLE" />
            </div>
            <div className="divide-y divide-[#132642]">
              {reports.map((report) => (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedId(report.id)}
                  className={`w-full px-4 py-3.5 text-left transition ${
                    activeReport?.id === report.id
                      ? "bg-[#102444]"
                      : "hover:bg-[#0e1e36]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-cyan-300">
                      {report.id}
                    </span>
                    <StatusBadge status={report.status} />
                  </div>
                  <h3 className="mt-1.5 text-sm font-medium text-slate-100">
                    {report.title}
                  </h3>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                    <span>Case: {report.case_id}</span>
                    <span>·</span>
                    <span>{report.region}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Sample Report Preview */}
          <div className="xl:col-span-7 rounded-lg border border-[#1a3050] bg-[#0a1628] p-5">
            {activeReport ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162b49] pb-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="h-4 w-4 text-cyan-400" />
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {activeReport.id}
                      </span>
                      <SampleDataBadge label="SAMPLE PREVIEW" />
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                      {activeReport.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {activeReport.classification} · {activeReport.author_placeholder}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownloadSampleMarkdown(activeReport)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/35 bg-[#0e2340] px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-[#143056]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Sample (.md)
                  </button>
                </div>

                <div className="rounded-md border border-[#162b49] bg-[#081324] p-3.5 text-xs">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Executive Summary (Sample)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-200">
                    {activeReport.executive_summary}
                  </p>
                </div>

                <div className="rounded-md border border-[#162b49] bg-[#081324] p-3.5 text-xs">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Key Findings (Sample)
                  </div>
                  <ul className="mt-2 space-y-2 text-slate-300">
                    {activeReport.key_findings.map((finding, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-cyan-400">•</span>
                        <span>{finding}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#162b49] pt-3 text-[11px] text-slate-400">
                  <div>
                    Sources:{" "}
                    <span className="text-slate-300">
                      {activeReport.data_sources_used.join(", ")}
                    </span>
                  </div>
                  <span className="font-mono">
                    {new Date(activeReport.created_at)
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 16)}{" "}
                    UTC
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                Select a sample report to preview its structure.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
