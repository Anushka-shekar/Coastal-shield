import React, { useMemo, useState } from "react";
import { ClipboardList, FolderSearch, ShieldAlert } from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";

export const InvestigationCenterPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [severityFilter, setSeverityFilter] = useState("All Severities");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const casesQuery = useApiQuery(
    (signal) =>
      apiClient.getInvestigations(
        { status: statusFilter, severity: severityFilter },
        signal
      ),
    [statusFilter, severityFilter]
  );

  const cases = casesQuery.data?.items ?? [];

  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    if (selectedId) {
      const found = cases.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return cases[0];
  }, [cases, selectedId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Investigation Center
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Sample maritime &amp; coastal case queue with evidence placeholders for Phase 2–4 automation.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner label="DEMO DATA" compact notice={casesQuery.data?.metadata.notice} />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by case status"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Statuses">All Case Statuses</option>
          <option value="Open">Open</option>
          <option value="In Review">In Review</option>
          <option value="Pending Evidence">Pending Evidence</option>
          <option value="Closed - Verified">Closed - Verified</option>
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter by severity"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Severities">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Moderate">Moderate</option>
          <option value="Low">Low</option>
        </select>
      </div>

      {casesQuery.loading ? (
        <LoadingPanel message="Loading sample investigation cases..." />
      ) : casesQuery.error ? (
        <ErrorPanel error={casesQuery.error} onRetry={casesQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Case List */}
          <div className="xl:col-span-6 rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Sample Cases ({cases.length})
              </h2>
              <SampleDataBadge label="SAMPLE" />
            </div>
            <div className="divide-y divide-[#132642]">
              {cases.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No sample cases match the selected filters.
                </div>
              ) : (
                cases.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full px-4 py-3.5 text-left transition ${
                      activeCase?.id === item.id
                        ? "bg-[#102444]"
                        : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-cyan-300">
                          {item.id}
                        </span>
                        <StatusBadge status={item.severity} />
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <h3 className="mt-1.5 text-sm font-medium text-slate-100">
                      {item.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span>{item.category}</span>
                      <span>·</span>
                      <span>{item.region}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Evidence Summary Placeholder */}
          <div className="xl:col-span-6 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
            {activeCase ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#162b49] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FolderSearch className="h-4 w-4 text-cyan-400" />
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {activeCase.id}
                      </span>
                      <SampleDataBadge label="SAMPLE DATA" />
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                      {activeCase.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {activeCase.category} · {activeCase.assigned_unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={activeCase.severity} />
                    <StatusBadge status={activeCase.status} />
                  </div>
                </div>

                <div className="rounded-md border border-[#162b49] bg-[#081324] p-3 text-xs">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Case Summary (Sample)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-200">
                    {activeCase.summary}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-4 border-t border-[#142640] pt-2 font-mono text-[11px] text-slate-400">
                    <span>
                      Vessel: {activeCase.related_vessel_name} ({activeCase.related_vessel_id})
                    </span>
                    <span>Region: {activeCase.region}</span>
                  </div>
                </div>

                {/* Evidence Summary Placeholder */}
                <div className="rounded-md border border-dashed border-cyan-500/35 bg-[#081529] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                      <ClipboardList className="h-4 w-4" />
                      Evidence Summary Placeholder (Phase 1)
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      STATIC PLACEHOLDER
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                    {activeCase.evidence_placeholders.map((ev, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded border border-[#172d4d] bg-[#0a182d] px-3 py-2"
                      >
                        <span className="font-mono text-[11px] text-cyan-400">
                          0{idx + 1}
                        </span>
                        <span>{ev}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-start gap-2.5 rounded-md border border-[#1a3050] bg-[#081324] p-3 text-xs text-slate-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                  <div>
                    <span className="font-medium text-teal-300">
                      Planned Automation:
                    </span>{" "}
                    {activeCase.next_phase_capability}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                Select an investigation case to inspect its evidence placeholder.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
