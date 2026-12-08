import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowDownUp,
  Filter,
  Layers,
  RotateCcw,
  Search,
} from "lucide-react";
import { LocationSearch } from "../components/LocationSearch";
import {
  GLOBAL_MAP_CENTER,
  GLOBAL_MAP_ZOOM,
  MAP_REGIONS,
} from "../components/MaritimeMap";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { VesselDetailPanel } from "../components/VesselDetailPanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { GeocodedLocation, VesselObservation } from "../types";

export const CoastalMonitoringPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRegion = searchParams.get("region") || "Global View";

  const [selectedRegion, setSelectedRegion] = useState<string>(
    MAP_REGIONS[initialRegion] ? initialRegion : "Global View"
  );
  const [selectedStatus, setSelectedStatus] = useState<string>("All Statuses");
  const [selectedSource, setSelectedSource] = useState<string>("All Sources");
  const [vesselSearch, setVesselSearch] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");

  const [showVessels, setShowVessels] = useState<boolean>(true);
  const [showEnvFlags, setShowEnvFlags] = useState<boolean>(true);
  const [showCoverageLayer, setShowCoverageLayer] = useState<boolean>(false);

  const [selectedVesselId, setSelectedVesselId] = useState<string | null>(null);
  const [focusTrigger, setFocusTrigger] = useState<number>(0);
  const [searchedLocation, setSearchedLocation] =
    useState<GeocodedLocation | null>(null);

  useEffect(() => {
    const paramRegion = searchParams.get("region");
    if (paramRegion && MAP_REGIONS[paramRegion] && paramRegion !== selectedRegion) {
      setSelectedRegion(paramRegion);
    }
  }, [searchParams, selectedRegion]);

  const vesselsQuery = useApiQuery(
    (signal) =>
      apiClient.getVessels(
        {
          region: selectedRegion,
          status: selectedStatus,
          source: selectedSource,
          search: vesselSearch,
          sortOrder,
        },
        signal
      ),
    [selectedRegion, selectedStatus, selectedSource, vesselSearch, sortOrder]
  );

  const envQuery = useApiQuery(
    (signal) =>
      apiClient.getEnvironmentAlerts({ region: selectedRegion }, signal),
    [selectedRegion]
  );

  const coverageQuery = useApiQuery(
    (signal) => apiClient.getCoverageZones(selectedRegion, signal),
    [selectedRegion]
  );

  const vessels = vesselsQuery.data?.items ?? [];
  const alerts = envQuery.data?.items ?? [];
  const coverageZones = coverageQuery.data?.items ?? [];

  const regionPreset = useMemo(() => {
    if (selectedRegion === "Global View") {
      return {
        name: "Global View",
        center: GLOBAL_MAP_CENTER,
        zoom: GLOBAL_MAP_ZOOM,
      };
    }
    return MAP_REGIONS[selectedRegion] ?? MAP_REGIONS["Global View"];
  }, [selectedRegion]);

  const activeVessel: VesselObservation | null = useMemo(() => {
    if (vessels.length === 0) return null;
    if (selectedVesselId) {
      return vessels.find((v) => v.id === selectedVesselId) ?? null;
    }
    return null;
  }, [vessels, selectedVesselId]);

  const handleRegionChange = (nextRegion: string) => {
    setSelectedRegion(nextRegion);
    setSelectedVesselId(null);
    setSearchedLocation(null);
    if (nextRegion === "Global View") {
      searchParams.delete("region");
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ region: nextRegion }, { replace: true });
    }
  };

  const handleClearAllFilters = () => {
    setSelectedRegion("Global View");
    setSelectedStatus("All Statuses");
    setSelectedSource("All Sources");
    setVesselSearch("");
    setSortOrder("desc");
    setShowVessels(true);
    setShowEnvFlags(true);
    setSelectedVesselId(null);
    setSearchedLocation(null);
    searchParams.delete("region");
    setSearchParams(searchParams, { replace: true });
  };

  const handleSelectVesselFromTable = (vessel: VesselObservation) => {
    setSelectedVesselId(vessel.id);
    setFocusTrigger((prev) => prev + 1);
  };

  const handleSelectVesselFromMap = (vessel: VesselObservation) => {
    setSelectedVesselId(vessel.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Global Coastal &amp; Maritime Monitoring
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Interactive global maritime map with regional presets, free location geocoding, synchronized vessel table, and illustrative coverage layer.
          </p>
        </div>
        <SampleDataBadge label="SAMPLE DATA" />
      </div>

      <SampleDataBanner
        label="SAMPLE DATA"
        compact
        notice="Phase 2 Interactive Monitoring: All vessel tracks, environmental flags, and illustrative coverage footprints are static sample data."
      />

      {/* Global Search & Filter Panel */}
      <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Vessel search */}
          <div className="lg:col-span-6">
            <label
              htmlFor="vessel-search-input"
              className="mb-1 block text-[11px] font-medium text-slate-400"
            >
              Vessel Filter Search (ID, Name, MMSI, Region)
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="vessel-search-input"
                type="text"
                value={vesselSearch}
                onChange={(e) => setVesselSearch(e.target.value)}
                placeholder="Search sample vessel ID, name, MMSI, or region..."
                className="w-full rounded-md border border-[#1d365a] bg-[#081324] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>
          </div>

          {/* Global location search */}
          <div className="lg:col-span-6">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Global Location Search (Countries, Ports, Oceans, Coastal Regions)
            </label>
            <LocationSearch
              selectedLocation={searchedLocation}
              onSelectLocation={setSearchedLocation}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="region-select"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              Global Region / Basin
            </label>
            <select
              id="region-select"
              value={selectedRegion}
              onChange={(e) => handleRegionChange(e.target.value)}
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
              <option value="AIS Terrestrial (Sample)">AIS Terrestrial (Sample)</option>
              <option value="Sentinel-1 SAR (Sample)">Sentinel-1 SAR (Sample)</option>
              <option value="Optical EO (Sample)">Optical EO (Sample)</option>
              <option value="Coastal Radar (Sample)">Coastal Radar (Sample)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="status-select"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Filter className="h-3.5 w-3.5 text-cyan-400" />
              Vessel Status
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

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0d1f3a] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All Filters
            </button>
          </div>
        </div>
      </div>

      {vesselsQuery.loading ? (
        <LoadingPanel message="Loading global maritime observations..." />
      ) : vesselsQuery.error ? (
        <ErrorPanel error={vesselsQuery.error} onRetry={vesselsQuery.refetch} />
      ) : (
        <div className="space-y-4">
          {/* Interactive Map (2D / 3D Earth) + Detailed Vessel Panel */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <GeospatialViewport
                title="Global Geospatial Viewport (2D Leaflet / 3D CesiumJS Earth)"
                vessels={vessels}
                environmentalAlerts={alerts}
                coverageZones={coverageZones}
                center={regionPreset.center}
                zoom={regionPreset.zoom}
                heightClass="h-[470px]"
                selectedVesselId={selectedVesselId}
                focusVessel={activeVessel}
                focusTrigger={focusTrigger}
                searchedLocation={searchedLocation}
                showVessels={showVessels}
                showEnvFlags={showEnvFlags}
                showCoverageLayer={showCoverageLayer}
                onToggleVessels={() => setShowVessels((prev) => !prev)}
                onToggleEnvFlags={() => setShowEnvFlags((prev) => !prev)}
                onToggleCoverageLayer={() => setShowCoverageLayer((prev) => !prev)}
                onResetView={() => {
                  setSelectedRegion("Global View");
                  setSearchedLocation(null);
                  searchParams.delete("region");
                  setSearchParams(searchParams, { replace: true });
                }}
                onSelectVessel={handleSelectVesselFromMap}
              />
            </div>

            <div className="xl:col-span-4">
              <VesselDetailPanel vessel={activeVessel} />
            </div>
          </div>

          {/* Synchronized Observation Table */}
          <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Synchronized Observation Table ({vessels.length})
                </h2>
                <SampleDataBadge label="SAMPLE DATA" />
              </div>

              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                }
                className="inline-flex items-center gap-1.5 rounded border border-[#1d365a] bg-[#081324] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
              >
                <ArrowDownUp className="h-3.5 w-3.5 text-cyan-400" />
                Time: {sortOrder === "desc" ? "Newest First" : "Oldest First"}
              </button>
            </div>

            {vessels.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
                <p className="text-xs text-slate-400">
                  No sample vessel observations match your current filters.
                </p>
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="inline-flex items-center gap-1.5 rounded border border-cyan-500/35 bg-[#0e2340] px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-[#143056]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear All Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#162b49] bg-[#081324] text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Vessel ID</th>
                      <th className="px-4 py-2.5 font-medium">Vessel Name</th>
                      <th className="px-4 py-2.5 font-medium">Region</th>
                      <th className="px-4 py-2.5 font-medium">Coordinates</th>
                      <th className="px-4 py-2.5 font-medium">Source</th>
                      <th className="px-4 py-2.5 font-medium">Observed (UTC)</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#132642]">
                    {vessels.map((vessel) => {
                      const isSelected = selectedVesselId === vessel.id;
                      return (
                        <tr
                          key={vessel.id}
                          onClick={() => handleSelectVesselFromTable(vessel)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? "bg-[#122b4f] ring-1 ring-inset ring-cyan-500/40"
                              : "hover:bg-[#0e1e36]"
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono font-semibold text-cyan-300">
                            {vessel.id}
                          </td>
                          <td className="px-4 py-2.5 text-slate-100">
                            {vessel.vessel_name ?? "Not available"}
                          </td>
                          <td className="px-4 py-2.5 text-slate-300">
                            <div>{vessel.region}</div>
                            <div className="text-[10px] text-slate-500">
                              {vessel.macro_region}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-300">
                            {vessel.latitude.toFixed(2)}, {vessel.longitude.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-300">
                            {vessel.source}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-300">
                            {new Date(vessel.observed_at)
                              .toISOString()
                              .replace("T", " ")
                              .slice(0, 16)}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={vessel.status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
