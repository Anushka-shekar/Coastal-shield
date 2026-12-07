import React, { useMemo, useState } from "react";
import { Filter, Layers, RotateCcw } from "lucide-react";
import { MAP_REGIONS, MaritimeMap } from "../components/MaritimeMap";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { VesselObservation } from "../types";

export const CoastalMonitoringPage: React.FC = () => {
  const [selectedRegion, setSelectedRegion] = useState<string>("Strait of Malacca");
  const [selectedStatus, setSelectedStatus] = useState<string>("All Statuses");
  const [selectedSource, setSelectedSource] = useState<string>("All Sources");
  const [showEnvLayer, setShowEnvLayer] = useState<boolean>(true);
  const [selectedVessel, setSelectedVessel] = useState<VesselObservation | null>(null);

  const vesselsQuery = useApiQuery(
    (signal) =>
      apiClient.getVessels(
        {
          region: selectedRegion,
          status: selectedStatus,
          source: selectedSource,
        },
        signal
      ),
    [selectedRegion, selectedStatus, selectedSource]
  );

  const envQuery = useApiQuery(
    (signal) =>
      apiClient.getEnvironmentAlerts({ region: selectedRegion }, signal),
    [selectedRegion]
  );

  const regionPreset = useMemo(
    () => MAP_REGIONS[selectedRegion] ?? MAP_REGIONS["All Regions"],
    [selectedRegion]
  );

  const vessels = vesselsQuery.data?.items ?? [];
  const alerts = showEnvLayer ? envQuery.data?.items ?? [] : [];

  const resetFilters = () => {
    setSelectedRegion("All Regions");
    setSelectedStatus("All Statuses");
    setSelectedSource("All Sources");
    setShowEnvLayer(true);
    setSelectedVessel(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Coastal Monitoring
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Regional maritime sector map with sample observation markers, source filters, and environmental layer toggle.
          </p>
        </div>
        <SampleDataBadge label="DEMO DATA" />
      </div>

      <SampleDataBanner
        label="SAMPLE DATA"
        compact
        notice="Region presets and vessel/environmental markers use static Phase 1 sample coordinates. Live satellite & AIS streaming will be added in Phase 2."
      />

      {/* Filter & Region Control Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5 md:grid-cols-2 lg:grid-cols-5">
        <div>
          <label
            htmlFor="region-select"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
          >
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            Coastal Region
          </label>
          <select
            id="region-select"
            value={selectedRegion}
            onChange={(e) => {
              setSelectedRegion(e.target.value);
              setSelectedVessel(null);
            }}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
          >
            {Object.keys(MAP_REGIONS).map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="status-select"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
          >
            <Filter className="h-3.5 w-3.5 text-cyan-400" />
            Correlation Status
          </label>
          <select
            id="status-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
          >
            <option value="All Statuses">All Statuses</option>
            <option value="AIS Correlated">AIS Correlated</option>
            <option value="Uncorrelated / Dark">Uncorrelated / Dark</option>
            <option value="Under Investigation">Under Investigation</option>
            <option value="Anchored / Nominal">Anchored / Nominal</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="source-select"
            className="mb-1 block text-[11px] font-medium text-slate-400"
          >
            Observation Source
          </label>
          <select
            id="source-select"
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
          >
            <option value="All Sources">All Sources</option>
            <option value="SAR Satellite (Sample)">SAR Satellite (Sample)</option>
            <option value="AIS Terrestrial (Sample)">AIS Terrestrial (Sample)</option>
            <option value="Optical EO (Sample)">Optical EO (Sample)</option>
            <option value="Coastal Radar (Sample)">Coastal Radar (Sample)</option>
          </select>
        </div>

        <div className="flex items-end">
          <label className="flex w-full cursor-pointer items-center justify-between rounded-md border border-[#1d365a] bg-[#081324] px-3 py-1.5 text-xs text-slate-200">
            <span>Env. Sample Flags</span>
            <input
              type="checkbox"
              checked={showEnvLayer}
              onChange={(e) => setShowEnvLayer(e.target.checked)}
              className="h-3.5 w-3.5 accent-cyan-400"
            />
          </label>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0d1f3a] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      </div>

      {vesselsQuery.loading ? (
        <LoadingPanel message="Loading coastal sector observations..." />
      ) : vesselsQuery.error ? (
        <ErrorPanel error={vesselsQuery.error} onRetry={vesselsQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <MaritimeMap
              vessels={vessels}
              environmentalAlerts={alerts}
              center={regionPreset.center}
              zoom={regionPreset.zoom}
              heightClass="h-[500px]"
              selectedVesselId={selectedVessel?.id ?? null}
              onSelectVessel={(vessel) => setSelectedVessel(vessel)}
            />
          </div>

          {/* Sector Observation Feed */}
          <div className="xl:col-span-4 flex flex-col rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Sector Contacts ({vessels.length})
              </h2>
              <SampleDataBadge label="SAMPLE" />
            </div>
            <div className="max-h-[480px] divide-y divide-[#132642] overflow-y-auto">
              {vessels.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No sample observations match the selected filters.
                </div>
              ) : (
                vessels.map((vessel) => (
                  <button
                    key={vessel.id}
                    type="button"
                    onClick={() => setSelectedVessel(vessel)}
                    className={`w-full px-4 py-3 text-left transition ${
                      selectedVessel?.id === vessel.id
                        ? "bg-[#102444]"
                        : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {vessel.id}
                      </span>
                      <StatusBadge status={vessel.status} />
                    </div>
                    <div className="mt-1 text-sm font-medium text-slate-100">
                      {vessel.vessel_name}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{vessel.source}</span>
                      <span className="font-mono">
                        {vessel.latitude.toFixed(2)}, {vessel.longitude.toFixed(2)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
