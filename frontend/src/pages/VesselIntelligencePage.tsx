import React, { useMemo, useState } from "react";
import { ArrowDownUp, RotateCcw, Search } from "lucide-react";
import { MAP_REGIONS } from "../components/MaritimeMap";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { VesselDetailPanel } from "../components/VesselDetailPanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { VesselObservation } from "../types";

export const VesselIntelligencePage: React.FC = () => {
  const [search, setSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("Global View");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [sourceFilter, setSourceFilter] = useState("All Sources");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const vesselsQuery = useApiQuery(
    (signal) =>
      apiClient.getVessels(
        {
          region: regionFilter,
          status: statusFilter,
          source: sourceFilter,
          search,
          sortOrder,
        },
        signal
      ),
    [regionFilter, statusFilter, sourceFilter, search, sortOrder]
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

  const clearFilters = () => {
    setSearch("");
    setRegionFilter("Global View");
    setStatusFilter("All Statuses");
    setSourceFilter("All Sources");
    setSortOrder("desc");
    setSelectedId(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Vessel Intelligence
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Global sample vessel catalog and observation inspector combining mock AIS, SAR, EO, and coastal radar records.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner
        label="DEMO DATA"
        compact
        notice={vesselsQuery.data?.metadata.notice}
      />

      {/* Search & filter controls */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3 md:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ID, name, MMSI, type, or region..."
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
          />
        </div>

        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          aria-label="Filter vessels by region"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          {Object.keys(MAP_REGIONS).map((region) => (
            <option key={region} value={region}>
              {region}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          aria-label="Filter vessels by source"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Sources">All Sources</option>
          <option value="AIS Terrestrial (Sample)">AIS Terrestrial (Sample)</option>
          <option value="Sentinel-1 SAR (Sample)">Sentinel-1 SAR (Sample)</option>
          <option value="Optical EO (Sample)">Optical EO (Sample)</option>
          <option value="Coastal Radar (Sample)">Coastal Radar (Sample)</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter vessels by status"
          className="rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
        >
          <option value="All Statuses">All Statuses</option>
          <option value="AIS Correlated">AIS Correlated</option>
          <option value="Uncorrelated / Dark">Uncorrelated / Dark</option>
          <option value="Under Investigation">Under Investigation</option>
          <option value="Anchored / Nominal">Anchored / Nominal</option>
        </select>

        <button
          type="button"
          onClick={clearFilters}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0d1f3a] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Clear Filters
        </button>
      </div>

      {vesselsQuery.loading ? (
        <LoadingPanel message="Loading sample vessel intelligence records..." />
      ) : vesselsQuery.error ? (
        <ErrorPanel error={vesselsQuery.error} onRetry={vesselsQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Vessel Table */}
          <div className="xl:col-span-7 overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Sample Vessel Observations ({vessels.length})
                </h2>
                <SampleDataBadge label="SAMPLE DATA" />
              </div>
              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                }
                className="inline-flex items-center gap-1.5 rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
              >
                <ArrowDownUp className="h-3.5 w-3.5 text-cyan-400" />
                {sortOrder === "desc" ? "Newest First" : "Oldest First"}
              </button>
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
                            isSelected
                              ? "bg-[#122b4f] ring-1 ring-inset ring-cyan-500/40"
                              : "hover:bg-[#0e1e36]"
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-cyan-300">
                            {vessel.id}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-100">
                              {vessel.vessel_name ?? "Not available"}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {vessel.vessel_type} · {vessel.flag}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-300">
                            <div>{vessel.region}</div>
                            <div className="text-[10px] text-slate-500">
                              {vessel.macro_region}
                            </div>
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
          <div className="xl:col-span-5">
            <VesselDetailPanel vessel={activeVessel} />
          </div>
        </div>
      )}
    </div>
  );
};
