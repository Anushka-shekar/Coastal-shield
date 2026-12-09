import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  FolderSearch,
  Globe,
  Radio,
  Satellite,
  Ship,
} from "lucide-react";
import type { VesselObservation } from "../types";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  GLOBAL_MAP_CENTER,
  GLOBAL_MAP_ZOOM,
  MAP_REGIONS,
} from "../components/MaritimeMap";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { StatCard } from "../components/StatCard";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";

const STAT_ICON_MAP = {
  total_observations: Ship,
  active_investigations: FolderSearch,
  ais_correlation_rate: Radio,
  environmental_alerts: AlertTriangle,
};

const STAT_ROUTE_MAP: Record<string, string> = {
  total_observations: "/vessel-intelligence",
  active_investigations: "/investigations",
  ais_correlation_rate: "/coastal-monitoring",
  environmental_alerts: "/environmental",
};

export const DashboardPage: React.FC = () => {
  const [selectedRegion, setSelectedRegion] = useState<string>("Global View");
  const [selectedVessel, setSelectedVessel] = useState<VesselObservation | null>(null);
  const [showVessels, setShowVessels] = useState<boolean>(true);
  const [showEnvFlags, setShowEnvFlags] = useState<boolean>(true);
  const [showCoverageLayer, setShowCoverageLayer] = useState<boolean>(false);

  const summaryQuery = useApiQuery(
    (signal) => apiClient.getDashboardSummary(selectedRegion, signal),
    [selectedRegion]
  );
  const envQuery = useApiQuery(
    (signal) => apiClient.getEnvironmentAlerts({ region: selectedRegion }, signal),
    [selectedRegion]
  );
  const vesselsQuery = useApiQuery(
    (signal) => apiClient.getVessels({ region: selectedRegion }, signal),
    [selectedRegion]
  );
  const coverageQuery = useApiQuery(
    (signal) => apiClient.getCoverageZones(selectedRegion, signal),
    [selectedRegion]
  );
  const recentSatQuery = useApiQuery(
    (signal) =>
      apiClient.searchSatelliteObservations(
        {
          west: 99.5,
          south: 0.8,
          east: 104.0,
          north: 4.5,
          limit: 4,
        },
        signal
      ),
    []
  );

  const regionPreset = useMemo(() => {
    if (selectedRegion === "Global View") {
      return { center: GLOBAL_MAP_CENTER, zoom: GLOBAL_MAP_ZOOM };
    }
    return MAP_REGIONS[selectedRegion] ?? { center: GLOBAL_MAP_CENTER, zoom: GLOBAL_MAP_ZOOM };
  }, [selectedRegion]);

  if (summaryQuery.loading) {
    return <LoadingPanel message="Loading Global Dashboard summary from FastAPI..." />;
  }

  if (summaryQuery.error || !summaryQuery.data) {
    return (
      <ErrorPanel
        error={summaryQuery.error ?? "Unable to load dashboard summary."}
        onRetry={summaryQuery.refetch}
      />
    );
  }

  const {
    available_regions,
    stats,
    recent_observations,
    investigation_overview,
    activity_series,
    environmental_indicators,
    metadata,
  } = summaryQuery.data;

  const mapVessels = vesselsQuery.data?.items ?? recent_observations;
  const mapAlerts = envQuery.data?.items ?? [];
  const mapCoverage = coverageQuery.data?.items ?? [];

  const fullMonitorTarget =
    selectedRegion === "Global View"
      ? "/coastal-monitoring"
      : `/coastal-monitoring?region=${encodeURIComponent(selectedRegion)}`;

  return (
    <div className="space-y-5">
      {/* Header + Global/Region Scope Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Global Maritime &amp; Coastal Operations Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Worldwide maritime command view for sample vessel observations, active investigations, and environmental monitoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0a172b] px-2.5 py-1">
            <Globe className="h-3.5 w-3.5 text-cyan-400" />
            <label htmlFor="dashboard-region-scope" className="sr-only">
              Select Dashboard Region Scope
            </label>
            <select
              id="dashboard-region-scope"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none"
            >
              {available_regions.map((region) => (
                <option key={region} value={region} className="bg-[#0a1628] text-slate-100">
                  {region}
                </option>
              ))}
            </select>
          </div>
          <SampleDataBadge label="DEMO DATA" />
          <span className="rounded border border-[#1d3558] bg-[#0a172b] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            {metadata.phase}
          </span>
        </div>
      </div>

      <SampleDataBanner label="DEMO DATA" notice={metadata.notice} />

      {/* 4 Statistics Cards with Drill-Down Links */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat, idx) => {
          const Icon =
            STAT_ICON_MAP[stat.key as keyof typeof STAT_ICON_MAP] ?? Activity;
          const targetRoute = STAT_ROUTE_MAP[stat.key] ?? "/coastal-monitoring";
          return (
            <Link
              key={stat.key}
              to={targetRoute}
              className="block rounded-lg transition hover:ring-1 hover:ring-cyan-500/45"
            >
              <StatCard
                label={stat.label}
                value={stat.value}
                deltaLabel={stat.delta_label}
                tone={stat.status_tone}
                icon={Icon}
                dataLabel={stat.data_label}
                index={idx}
              />
            </Link>
          );
        })}
      </section>

      {/* Main grid: Global Map (2D / 3D) + Maritime Activity Chart */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Global Maritime Activity Map ({selectedRegion})
              </h2>
              <SampleDataBadge label="SAMPLE DATA" />
            </div>
            <Link
              to={fullMonitorTarget}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              Open Full Monitor
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <GeospatialViewport
            vessels={mapVessels}
            environmentalAlerts={mapAlerts}
            coverageZones={mapCoverage}
            satelliteObservations={recentSatQuery.data?.observations ?? []}
            selectedVesselId={selectedVessel?.id ?? null}
            center={regionPreset.center}
            zoom={regionPreset.zoom}
            heightClass="h-[370px]"
            showVessels={showVessels}
            showEnvFlags={showEnvFlags}
            showCoverageLayer={showCoverageLayer}
            onToggleVessels={() => setShowVessels((prev) => !prev)}
            onToggleEnvFlags={() => setShowEnvFlags((prev) => !prev)}
            onToggleCoverageLayer={() => setShowCoverageLayer((prev) => !prev)}
            onSelectVessel={(v) => setSelectedVessel(v)}
            onResetView={() => {
              setSelectedRegion("Global View");
              setSelectedVessel(null);
            }}
          />
          {selectedVessel && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-cyan-500/35 bg-[#09182e] px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-cyan-300">
                  {selectedVessel.id}
                </span>
                <span className="font-medium text-slate-100">
                  {selectedVessel.vessel_name ?? "Unnamed"}
                </span>
                <StatusBadge status={selectedVessel.status} />
                <span className="font-mono text-[11px] text-slate-400">
                  {selectedVessel.latitude.toFixed(2)}, {selectedVessel.longitude.toFixed(2)} ·{" "}
                  {selectedVessel.source}
                </span>
              </div>
              <Link
                to="/vessel-intelligence"
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200"
              >
                Inspect in Registry &rarr;
              </Link>
            </div>
          )}
        </div>

        {/* Maritime Activity Chart */}
        <div className="xl:col-span-5 flex flex-col rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Sample Vessel Observations Over Time
              </h2>
              <p className="text-[11px] text-slate-400">
                24h global sample breakdown (AIS correlated vs. uncorrelated SAR/EO)
              </p>
            </div>
            <SampleDataBadge label="SAMPLE DATA" />
          </div>
          <div className="mt-4 h-[335px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={activity_series}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid stroke="#162b49" strokeDasharray="3 3" />
                <XAxis
                  dataKey="time_label"
                  stroke="#64748b"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b182c",
                    borderColor: "#1f3a60",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#e2e8f0",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Area
                  type="monotone"
                  dataKey="ais_correlated"
                  name="AIS Correlated (Sample)"
                  stroke="#22d3ee"
                  fill="#22d3ee"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="uncorrelated_detections"
                  name="Uncorrelated / Dark (Sample)"
                  stroke="#f43f5e"
                  fill="#f43f5e"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="environmental_flags"
                  name="Env. Flags (Sample)"
                  stroke="#f59e0b"
                  fill="#f59e0b"
                  fillOpacity={0.1}
                  strokeWidth={1.75}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Recent Observations */}
      <section className="rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Recent Observations ({selectedRegion})
            </h2>
            <SampleDataBadge label="SAMPLE DATA" />
          </div>
          <Link
            to="/vessel-intelligence"
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            View All Vessels
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#162b49] bg-[#081324] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Vessel ID</th>
                <th className="px-4 py-2.5 font-medium">Vessel Name</th>
                <th className="px-4 py-2.5 font-medium">Observation Time (UTC)</th>
                <th className="px-4 py-2.5 font-medium">Region</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#132642]">
              {recent_observations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No sample observations recorded in {selectedRegion}.
                  </td>
                </tr>
              ) : (
                recent_observations.map((obs) => (
                  <tr key={obs.id} className="transition hover:bg-[#0e1e36]">
                    <td className="px-4 py-2.5 font-mono font-medium text-cyan-300">
                      {obs.id}
                    </td>
                    <td className="px-4 py-2.5 text-slate-100">
                      {obs.vessel_name ?? "Not available"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {new Date(obs.observed_at).toISOString().replace("T", " ").slice(0, 16)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      <div>{obs.region}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {obs.latitude.toFixed(2)}, {obs.longitude.toFixed(2)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{obs.source}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={obs.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Live Sentinel-1 Acquisitions (CDSE STAC) */}
      <section className="rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2">
            <Satellite className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Recent Sentinel-1 Acquisitions (CDSE Live STAC)
            </h2>
            <span className="rounded border border-teal-500/35 bg-teal-950/50 px-2 py-0.5 font-mono text-[10px] text-teal-300">
              REAL CDSE DATA
            </span>
          </div>
          <Link
            to="/satellite"
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            Open Satellite &amp; SAR Pipeline
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentSatQuery.loading ? (
          <div className="px-4 py-5 text-xs text-slate-400">
            Fetching recent Sentinel-1 GRD acquisitions from Copernicus CDSE STAC...
          </div>
        ) : recentSatQuery.error ? (
          <div className="px-4 py-4 text-xs text-amber-300">
            Live CDSE STAC unreachable: {recentSatQuery.error}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {(recentSatQuery.data?.observations ?? []).slice(0, 4).map((scene) => (
              <Link
                key={scene.id}
                to="/satellite"
                className="rounded-md border border-[#172c4b] bg-[#081324] p-3 text-xs transition hover:border-teal-500/45"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-teal-300">
                    {scene.mission}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {scene.instrument_mode ?? "IW"} · {scene.processing_level ?? "GRD"}
                  </span>
                </div>
                <p className="mt-1.5 truncate font-mono text-[11px] text-slate-100" title={scene.id}>
                  {scene.id}
                </p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  {scene.acquired_at.replace("T", " ").slice(0, 19)} UTC
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Bottom grid: Investigation Overview + Environmental Monitoring Summary */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-lg border border-[#1a3050] bg-[#0a1628]">
          <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Investigation Overview
              </h2>
              <SampleDataBadge label="SAMPLE DATA" />
            </div>
            <Link
              to="/investigations"
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              Investigation Center
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-[#132642]">
            {investigation_overview.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                No sample investigation cases in {selectedRegion}.
              </div>
            ) : (
              investigation_overview.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {item.id}
                      </span>
                      <StatusBadge status={item.severity} />
                      <span className="text-xs text-slate-400">
                        {item.region} · {item.macro_region}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Target: {item.related_vessel_name} ({item.related_vessel_id})
                    </p>
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={item.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628]">
          <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Environmental Monitoring Summary
              </h2>
              <SampleDataBadge label="SAMPLE DATA" />
            </div>
            <Link
              to="/environmental"
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              View Alerts
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
            {environmental_indicators.map((ind) => (
              <div
                key={ind.id}
                className="rounded-md border border-[#172c4b] bg-[#081324] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-400">
                    {ind.label}
                  </span>
                  <StatusBadge status={ind.status} />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-lg font-semibold text-slate-100">
                    {ind.value}
                  </span>
                  <span className="text-[11px] text-slate-400">{ind.unit}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{ind.trend}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
