import React, { useMemo, useState } from "react";
import { AlertCircle, Droplets, MapPin, Waves } from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";

export const EnvironmentalMonitoringPage: React.FC = () => {
  const [severityFilter, setSeverityFilter] = useState("All Severities");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const envQuery = useApiQuery(
    (signal) =>
      apiClient.getEnvironmentAlerts({ severity: severityFilter }, signal),
    [severityFilter]
  );

  const alerts = envQuery.data?.items ?? [];
  const indicators = envQuery.data?.indicators ?? [];

  const activeAlert = useMemo(() => {
    if (alerts.length === 0) return null;
    if (selectedId) {
      const found = alerts.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return alerts[0];
  }, [alerts, selectedId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Environmental Monitoring
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Sample coastal environmental indicators, hydrocarbon sheen alerts, and incident placeholder workflows.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner label="DEMO DATA" compact notice={envQuery.data?.metadata.notice} />

      {/* Indicators row */}
      {indicators.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {indicators.map((ind) => (
            <div
              key={ind.id}
              className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">
                  {ind.label}
                </span>
                <StatusBadge status={ind.status} />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-mono text-xl font-semibold text-slate-100">
                  {ind.value}
                </span>
                <span className="text-xs text-slate-400">{ind.unit}</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">{ind.trend}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3">
        <label
          htmlFor="env-severity-filter"
          className="text-xs font-medium text-slate-400"
        >
          Severity:
        </label>
        <select
          id="env-severity-filter"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="rounded-md border border-[#1d365a] bg-[#081324] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Severities">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Moderate">Moderate</option>
          <option value="Advisory">Advisory</option>
        </select>
      </div>

      {envQuery.loading ? (
        <LoadingPanel message="Loading sample environmental alerts..." />
      ) : envQuery.error ? (
        <ErrorPanel error={envQuery.error} onRetry={envQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Alert List */}
          <div className="xl:col-span-6 rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Environmental Alert List ({alerts.length})
              </h2>
              <SampleDataBadge label="SAMPLE" />
            </div>
            <div className="divide-y divide-[#132642]">
              {alerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No sample environmental alerts match this severity filter.
                </div>
              ) : (
                alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => setSelectedId(alert.id)}
                    className={`w-full px-4 py-3.5 text-left transition ${
                      activeAlert?.id === alert.id
                        ? "bg-[#102444]"
                        : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-amber-300">
                          {alert.id}
                        </span>
                        <StatusBadge status={alert.severity} />
                      </div>
                      <StatusBadge status={alert.status} />
                    </div>
                    <h3 className="mt-1.5 text-sm font-medium text-slate-100">
                      {alert.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span>{alert.coastal_zone}</span>
                      <span>·</span>
                      <span className="font-mono">
                        ~{alert.estimated_area_km2} km&sup2;
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Incident Details Placeholder */}
          <div className="xl:col-span-6 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
            {activeAlert ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#162b49] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Waves className="h-4 w-4 text-teal-400" />
                      <span className="font-mono text-xs font-semibold text-amber-300">
                        {activeAlert.id}
                      </span>
                      <SampleDataBadge label="SAMPLE DATA" />
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                      {activeAlert.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {activeAlert.indicator_type} · {activeAlert.detection_source}
                    </p>
                  </div>
                  <StatusBadge status={activeAlert.severity} />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Coastal Zone</span>
                    <div className="mt-1 font-medium text-slate-100">
                      {activeAlert.coastal_zone}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Est. Footprint</span>
                    <div className="mt-1 flex items-center gap-1 font-mono font-medium text-slate-100">
                      <Droplets className="h-3.5 w-3.5 text-cyan-400" />
                      {activeAlert.estimated_area_km2} km&sup2;
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Coordinates</span>
                    <div className="mt-1 flex items-center gap-1 font-mono font-medium text-slate-100">
                      <MapPin className="h-3.5 w-3.5 text-teal-400" />
                      {activeAlert.latitude.toFixed(2)}, {activeAlert.longitude.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-[#162b49] bg-[#081324] p-3 text-xs">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Incident Summary Placeholder (Sample)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-200">
                    {activeAlert.summary}
                  </p>
                </div>

                <div className="rounded-md border border-dashed border-teal-500/35 bg-[#081529] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-teal-300">
                    <AlertCircle className="h-4 w-4" />
                    Response &amp; Verification Checklist (Phase 1 Placeholder)
                  </div>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                    {activeAlert.recommended_actions.map((action, idx) => (
                      <li
                        key={idx}
                        className="rounded border border-[#172d4d] bg-[#0a182d] px-3 py-2"
                      >
                        {action}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                Select an environmental alert to view incident details.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
