import React, { useMemo, useState } from "react";
import { Compass, Search, Ship } from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { VesselObservation } from "../types";

export const VesselIntelligencePage: React.FC = () => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const vesselsQuery = useApiQuery(
    (signal) => apiClient.getVessels({ status: statusFilter, search }, signal),
    [statusFilter, search]
  );

  const vessels = vesselsQuery.data?.items ?? [];

  const activeVessel: VesselObservation | null = useMemo(() => {
    if (vessels.length === 0) return null;
    if (selectedId) {
      const match = vessels.find((v) => v.id === selectedId);
      if (match) return match;
    }
    return vessels[0];
  }, [vessels, selectedId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Vessel Intelligence
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Sample vessel catalog and observation inspector combining mock AIS, SAR, EO, and coastal radar records.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner label="DEMO DATA" compact notice={vesselsQuery.data?.metadata.notice} />

      {/* Search & filter controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by vessel ID, name, MMSI, type, or region..."
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter vessels by status"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Statuses">All Statuses</option>
          <option value="AIS Correlated">AIS Correlated</option>
          <option value="Uncorrelated / Dark">Uncorrelated / Dark</option>
          <option value="Under Investigation">Under Investigation</option>
          <option value="Anchored / Nominal">Anchored / Nominal</option>
        </select>
      </div>

      {vesselsQuery.loading ? (
        <LoadingPanel message="Loading sample vessel intelligence records..." />
      ) : vesselsQuery.error ? (
        <ErrorPanel error={vesselsQuery.error} onRetry={vesselsQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Vessel Table */}
          <div className="xl:col-span-7 overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Sample Vessel Observations ({vessels.length})
              </h2>
              <SampleDataBadge label="SAMPLE DATA" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#162b49] bg-[#081324] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">ID</th>
                    <th className="px-4 py-2.5 font-medium">Vessel</th>
                    <th className="px-4 py-2.5 font-medium">Region</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#132642]">
                  {vessels.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        No sample vessels match your current search or filter.
                      </td>
                    </tr>
                  ) : (
                    vessels.map((vessel) => {
                      const isSelected = activeVessel?.id === vessel.id;
                      return (
                        <tr
                          key={vessel.id}
                          onClick={() => setSelectedId(vessel.id)}
                          className={`cursor-pointer transition ${
                            isSelected ? "bg-[#102444]" : "hover:bg-[#0e1e36]"
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-cyan-300">
                            {vessel.id}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-100">
                              {vessel.vessel_name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {vessel.vessel_type} · {vessel.flag}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-300">
                            {vessel.region}
                          </td>
                          <td className="px-4 py-3 text-slate-300">
                            {vessel.source}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={vessel.status} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vessel Details Panel */}
          <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
            {activeVessel ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#162b49] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Ship className="h-4 w-4 text-cyan-400" />
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {activeVessel.id}
                      </span>
                      <SampleDataBadge label="SAMPLE DATA" />
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                      {activeVessel.vessel_name}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {activeVessel.vessel_type} · Flag: {activeVessel.flag}
                    </p>
                  </div>
                  <StatusBadge status={activeVessel.status} />
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">MMSI</span>
                    <div className="mt-1 font-mono font-medium text-slate-100">
                      {activeVessel.mmsi ?? "Unavailable (Dark)"}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">IMO Number</span>
                    <div className="mt-1 font-mono font-medium text-slate-100">
                      {activeVessel.imo ?? "Unassigned"}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Coordinates</span>
                    <div className="mt-1 font-mono font-medium text-slate-100">
                      {activeVessel.latitude.toFixed(3)}, {activeVessel.longitude.toFixed(3)}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Kinematics</span>
                    <div className="mt-1 flex items-center gap-1.5 font-mono font-medium text-slate-100">
                      <Compass className="h-3.5 w-3.5 text-teal-400" />
                      {activeVessel.speed_knots} kn · {activeVessel.heading_deg}&deg;
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">Est. Length</span>
                    <div className="mt-1 font-mono font-medium text-slate-100">
                      {activeVessel.length_m} m
                    </div>
                  </div>
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
                    <span className="text-[11px] text-slate-400">
                      Detection Confidence
                    </span>
                    <div className="mt-1 font-mono font-medium text-cyan-300">
                      {(activeVessel.confidence_score * 100).toFixed(0)}% (Sample)
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-[#162b49] bg-[#081324] p-3 text-xs">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Observation Notes (Sample)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-300">
                    {activeVessel.notes}
                  </p>
                  <div className="mt-2 border-t border-[#142640] pt-2 font-mono text-[11px] text-slate-400">
                    Observed UTC:{" "}
                    {new Date(activeVessel.observed_at)
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 19)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                Select a sample vessel row to inspect details.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
