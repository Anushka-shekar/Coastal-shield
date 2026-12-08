import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Filter,
  ImageOff,
  Lock,
  Radio,
  Satellite,
  Search,
  ShieldCheck,
} from "lucide-react";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { API_BASE_URL, apiClient } from "../services/api";
import type { SatelliteObservation, SatelliteSearchResponse } from "../types";

interface SatelliteRegionPreset {
  label: string;
  bbox: [number, number, number, number];
  center: [number, number];
  zoom: number;
}

const SATELLITE_REGION_PRESETS: SatelliteRegionPreset[] = [
  { label: "Strait of Malacca", bbox: [100.0, 1.0, 103.5, 3.8], center: [2.4, 101.75], zoom: 7 },
  { label: "Mediterranean Sea (Central)", bbox: [12.0, 34.0, 19.0, 38.0], center: [36.0, 15.5], zoom: 6 },
  { label: "North Sea / Rotterdam", bbox: [2.0, 51.2, 5.5, 53.8], center: [52.5, 3.75], zoom: 7 },
  { label: "English Channel", bbox: [-4.5, 49.0, 1.8, 51.2], center: [50.1, -1.35], zoom: 7 },
  { label: "North Atlantic (US East Coast)", bbox: [-74.5, 37.5, -69.5, 41.2], center: [39.35, -72.0], zoom: 6 },
  { label: "Gulf of Guinea (West Africa)", bbox: [1.5, 2.0, 6.5, 5.5], center: [3.75, 4.0], zoom: 6 },
  { label: "Arabian Sea", bbox: [67.0, 15.0, 73.2, 19.8], center: [17.4, 70.1], zoom: 6 },
  { label: "Bay of Bengal", bbox: [80.0, 12.5, 85.0, 17.5], center: [15.0, 82.5], zoom: 6 },
  { label: "South America (Santos Approach)", bbox: [-47.5, -26.0, -43.0, -23.0], center: [-24.5, -45.25], zoom: 7 },
  { label: "South Pacific (Fiji / Date Line)", bbox: [175.0, -20.0, 179.5, -16.0], center: [-18.0, 177.25], zoom: 6 },
  { label: "Arctic / Barents Sea", bbox: [22.0, 70.0, 32.0, 74.0], center: [72.0, 27.0], zoom: 5 },
];

export const SatelliteIntelligencePage: React.FC = () => {
  const [selectedPreset, setSelectedPreset] = useState<string>(
    SATELLITE_REGION_PRESETS[0].label
  );
  const [west, setWest] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[0]));
  const [south, setSouth] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[1]));
  const [east, setEast] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[2]));
  const [north, setNorth] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[3]));
  const [startDate, setStartDate] = useState<string>("2026-12-01");
  const [endDate, setEndDate] = useState<string>("2026-12-08");
  const [limit, setLimit] = useState<number>(10);

  // Client-side catalogue filters
  const [missionFilter, setMissionFilter] = useState<string>("All Missions");
  const [orbitFilter, setOrbitFilter] = useState<string>("All Orbits");
  const [idFilter, setIdFilter] = useState<string>("");

  const [searchState, setSearchState] = useState<{
    data: SatelliteSearchResponse | null;
    loading: boolean;
    error: string | null;
  }>({
    data: null,
    loading: true,
    error: null,
  });

  const [selectedObs, setSelectedObs] = useState<SatelliteObservation | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [previewFailed, setPreviewFailed] = useState<boolean>(false);

  const healthQuery = useApiQuery(
    (signal) => apiClient.getSatelliteHealth(signal),
    []
  );

  const executeSearch = async (params: {
    w: number;
    s: number;
    e: number;
    n: number;
    sd: string;
    ed: string;
    lim: number;
  }) => {
    setSearchState((prev) => ({ ...prev, loading: true, error: null }));
    setPreviewFailed(false);

    try {
      const result = await apiClient.searchSatelliteObservations({
        west: params.w,
        south: params.s,
        east: params.e,
        north: params.n,
        startDate: params.sd,
        endDate: params.ed,
        limit: params.lim,
      });
      setSearchState({ data: result, loading: false, error: null });
      setSelectedObs(result.observations[0] ?? null);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to query Copernicus CDSE STAC API.";
      setSearchState({ data: null, loading: false, error: message });
      setSelectedObs(null);
    }
  };

  useEffect(() => {
    const initial = SATELLITE_REGION_PRESETS[0];
    void executeSearch({
      w: initial.bbox[0],
      s: initial.bbox[1],
      e: initial.bbox[2],
      n: initial.bbox[3],
      sd: "2026-12-01",
      ed: "2026-12-08",
      lim: 10,
    });
  }, []);

  const handlePresetChange = (label: string) => {
    setSelectedPreset(label);
    const preset = SATELLITE_REGION_PRESETS.find((p) => p.label === label);
    if (!preset) return;
    setWest(String(preset.bbox[0]));
    setSouth(String(preset.bbox[1]));
    setEast(String(preset.bbox[2]));
    setNorth(String(preset.bbox[3]));
  };

  const handleSubmitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const w = Number.parseFloat(west);
    const s = Number.parseFloat(south);
    const e = Number.parseFloat(east);
    const n = Number.parseFloat(north);

    if ([w, s, e, n].some((val) => Number.isNaN(val))) {
      setSearchState({
        data: null,
        loading: false,
        error: "Bounding box coordinates (west, south, east, north) must be valid numbers.",
      });
      return;
    }

    void executeSearch({ w, s, e, n, sd: startDate, ed: endDate, lim: limit });
  };

  const handleSelectObservation = async (obs: SatelliteObservation) => {
    setSelectedObs(obs);
    setPreviewFailed(false);
    setDetailLoading(true);
    try {
      const fullObs = await apiClient.getSatelliteObservation(obs.id);
      setSelectedObs(fullObs);
    } catch {
      // Keep list metadata if detail refresh fails transiently
    } finally {
      setDetailLoading(false);
    }
  };

  const rawObservations = searchState.data?.observations ?? [];

  const availableMissions = useMemo(
    () => Array.from(new Set(rawObservations.map((o) => o.mission))).sort(),
    [rawObservations]
  );

  const observations = useMemo(() => {
    return rawObservations.filter((obs) => {
      if (missionFilter !== "All Missions" && obs.mission !== missionFilter) {
        return false;
      }
      if (
        orbitFilter !== "All Orbits" &&
        (obs.orbit_state ?? "").toLowerCase() !== orbitFilter.toLowerCase()
      ) {
        return false;
      }
      if (idFilter.trim() && !obs.id.toLowerCase().includes(idFilter.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [rawObservations, missionFilter, orbitFilter, idFilter]);

  const activeBbox = useMemo<[number, number, number, number] | null>(() => {
    const w = Number.parseFloat(west);
    const s = Number.parseFloat(south);
    const e = Number.parseFloat(east);
    const n = Number.parseFloat(north);
    if ([w, s, e, n].some((v) => Number.isNaN(v)) || w >= e || s >= n) {
      return null;
    }
    return [w, s, e, n];
  }, [west, south, east, north]);

  const mapViewport = useMemo(() => {
    if (selectedObs && selectedObs.bbox.length === 4) {
      const [w, s, e, n] = selectedObs.bbox;
      return { center: [(s + n) / 2, (w + e) / 2] as [number, number], zoom: 7 };
    }
    if (activeBbox) {
      return {
        center: [
          (activeBbox[1] + activeBbox[3]) / 2,
          (activeBbox[0] + activeBbox[2]) / 2,
        ] as [number, number],
        zoom: 6,
      };
    }
    return { center: [18, 12] as [number, number], zoom: 2 };
  }, [selectedObs, activeBbox]);

  const previewImageSrc =
    selectedObs?.preview_available && selectedObs.preview_url
      ? `${API_BASE_URL.replace(/\/api$/, "")}${selectedObs.preview_url}`
      : null;

  const processingStages = useMemo(() => {
    if (!selectedObs) return [];
    const hasPreview = Boolean(selectedObs.preview_available && !previewFailed);
    return [
      { label: "1. Scene discovered", state: "done" as const, note: "CDSE STAC v1" },
      {
        label: "2. Imagery available",
        state: hasPreview ? ("done" as const) : ("warn" as const),
        note: hasPreview ? "Quicklook PNG ready (Full GeoTIFF requires OAuth2/S3)" : "Preview unavailable",
      },
      { label: "3. Image processing pending", state: "pending" as const, note: "Phase 3 Step 2+" },
      { label: "4. Vessel detection pending", state: "pending" as const, note: "Not executed" },
      { label: "5. AIS correlation pending", state: "pending" as const, note: "Not executed" },
    ];
  }, [selectedObs, previewFailed]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Satellite Intelligence — Sentinel-1 GRD (CDSE STAC)
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Live catalogue discovery, 2D/3D footprint visualization, quicklook imagery preview, and transparent processing status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-teal-500/35 bg-teal-950/60 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-teal-300">
            <Radio className="h-3 w-3" />
            REAL COPERNICUS STAC DATA
          </span>
          <span className="rounded border border-[#1d3558] bg-[#0a172b] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            Catalogue Discovery Active
          </span>
        </div>
      </div>

      {/* Live CDSE Health & Data Integrity Notice */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-500/25 bg-[#08192a] px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
            <div>
              <p className="font-medium text-slate-100">
                Real Satellite Catalogue Metadata — Vessel Detection Pipeline Not Executed
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Sentinel-1 GRD scenes and quicklooks are fetched live from Copernicus Data Space Ecosystem. Retrieving imagery metadata does not constitute vessel detection.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 flex items-center justify-between gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] px-4 py-3 text-xs">
          {healthQuery.loading ? (
            <span className="text-slate-400">Checking CDSE STAC health...</span>
          ) : healthQuery.data?.reachable ? (
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-teal-400" />
                <div>
                  <div className="font-medium text-teal-200">CDSE STAC Reachable</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {healthQuery.data.collection} · {healthQuery.data.latency_ms} ms
                  </div>
                </div>
              </div>
              <span className="rounded border border-slate-700 bg-[#081324] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                OAuth:{" "}
                {healthQuery.data.oauth_credentials_configured
                  ? "Configured"
                  : "Optional (Public Search)"}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {healthQuery.data?.error_detail ||
                  healthQuery.error ||
                  "CDSE STAC unreachable"}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Global Search Controls */}
      <form
        onSubmit={handleSubmitSearch}
        className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="sat-region-preset"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Satellite className="h-3.5 w-3.5 text-cyan-400" />
              Global Region Preset
            </label>
            <select
              id="sat-region-preset"
              value={selectedPreset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            >
              {SATELLITE_REGION_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.label}>
                  {preset.label}
                </option>
              ))}
              <option value="Custom Bounding Box">Custom Bounding Box</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="sat-start-date"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Calendar className="h-3.5 w-3.5 text-cyan-400" />
              Start Date (UTC)
            </label>
            <input
              id="sat-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="sat-end-date"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Calendar className="h-3.5 w-3.5 text-cyan-400" />
              End Date (UTC)
            </label>
            <input
              id="sat-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="sat-limit"
              className="mb-1 block text-[11px] font-medium text-slate-400"
            >
              Max Results
            </label>
            <select
              id="sat-limit"
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            >
              <option value={5}>5 scenes</option>
              <option value={10}>10 scenes</option>
              <option value={20}>20 scenes</option>
              <option value={30}>30 scenes</option>
            </select>
          </div>
        </div>

        {/* Editable Bounding Box Coordinates */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          <div>
            <label htmlFor="bbox-west" className="mb-1 block text-[11px] font-medium text-slate-400">
              West Lon (-180..180)
            </label>
            <input
              id="bbox-west"
              type="text"
              value={west}
              onChange={(e) => {
                setWest(e.target.value);
                setSelectedPreset("Custom Bounding Box");
              }}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="bbox-south" className="mb-1 block text-[11px] font-medium text-slate-400">
              South Lat (-90..90)
            </label>
            <input
              id="bbox-south"
              type="text"
              value={south}
              onChange={(e) => {
                setSouth(e.target.value);
                setSelectedPreset("Custom Bounding Box");
              }}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="bbox-east" className="mb-1 block text-[11px] font-medium text-slate-400">
              East Lon (-180..180)
            </label>
            <input
              id="bbox-east"
              type="text"
              value={east}
              onChange={(e) => {
                setEast(e.target.value);
                setSelectedPreset("Custom Bounding Box");
              }}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="bbox-north" className="mb-1 block text-[11px] font-medium text-slate-400">
              North Lat (-90..90)
            </label>
            <input
              id="bbox-north"
              type="text"
              value={north}
              onChange={(e) => {
                setNorth(e.target.value);
                setSelectedPreset("Custom Bounding Box");
              }}
              className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>

          <div className="col-span-2 flex items-end sm:col-span-4 lg:col-span-1">
            <button
              type="submit"
              disabled={searchState.loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-cyan-500/45 bg-[#0e2849] px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-[#143763] disabled:opacity-55"
            >
              <Search className="h-3.5 w-3.5" />
              {searchState.loading ? "Searching CDSE..." : "Search Satellite"}
            </button>
          </div>
        </div>
      </form>

      {/* Honest Error State */}
      {searchState.error && (
        <div className="flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <div className="font-semibold">CDSE Satellite Search Error</div>
            <p className="mt-1 text-rose-200/85">{searchState.error}</p>
          </div>
        </div>
      )}

      {searchState.loading ? (
        <LoadingPanel message="Querying live Copernicus CDSE STAC v1 catalogue for Sentinel-1 GRD..." />
      ) : (
        <div className="space-y-5">
          {/* Map Footprint (2D / 3D Earth) + Selected Scene Panel */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <GeospatialViewport
                title={`Observation Footprints (${observations.length}) · Real CDSE Sentinel-1`}
                vessels={[]}
                satelliteObservations={observations}
                selectedSatelliteId={selectedObs?.id ?? null}
                searchBbox={activeBbox}
                center={mapViewport.center}
                zoom={mapViewport.zoom}
                heightClass="h-[440px]"
                onSelectSatellite={(obs) => void handleSelectObservation(obs)}
              />
            </div>

            {/* Scene Details & Processing Status Panel */}
            <motion.div
              key={selectedObs?.id ?? "empty"}
              initial={{ opacity: 0.7 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4"
            >
              {selectedObs ? (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#162b49] pb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Satellite className="h-4 w-4 text-teal-400" />
                        <span className="font-mono text-xs font-semibold text-teal-300">
                          {selectedObs.mission}
                        </span>
                        <span className="rounded border border-teal-500/35 bg-teal-950/50 px-1.5 py-0.5 font-mono text-[10px] text-teal-200">
                          REAL CDSE STAC
                        </span>
                      </div>
                      <h2 className="mt-1.5 break-all font-mono text-xs font-semibold text-slate-100">
                        {selectedObs.id}
                      </h2>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {selectedObs.data_source} · {selectedObs.collection}
                      </p>
                    </div>
                    {detailLoading && (
                      <span className="font-mono text-[10px] text-cyan-300">
                        Refreshing...
                      </span>
                    )}
                  </div>

                  {/* 5-Step Visible Processing Status */}
                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-3">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Scene Processing Pipeline Status
                    </div>
                    <div className="space-y-1.5">
                      {processingStages.map((stage) => (
                        <div
                          key={stage.label}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-2">
                            {stage.state === "done" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-400" />
                            ) : stage.state === "warn" ? (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            )}
                            <span
                              className={
                                stage.state === "done"
                                  ? "text-slate-100 font-medium"
                                  : "text-slate-400"
                              }
                            >
                              {stage.label}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">
                            {stage.note}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Quicklook Preview */}
                  <div className="overflow-hidden rounded-md border border-[#172e4f] bg-[#071222]">
                    {previewImageSrc && !previewFailed ? (
                      <div>
                        <img
                          src={previewImageSrc}
                          alt={`Quicklook preview for ${selectedObs.id}`}
                          onError={() => setPreviewFailed(true)}
                          className="max-h-48 w-full bg-[#040a14] object-contain"
                        />
                        <div className="border-t border-[#172e4f] px-3 py-1.5 text-[10px] text-slate-400">
                          <div>{selectedObs.preview_attribution}</div>
                          <div className="font-mono">
                            Acquired: {selectedObs.acquired_at}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-400">
                        <ImageOff className="h-5 w-5 text-slate-500" />
                        <div className="font-medium text-slate-300">
                          Preview Unavailable
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {selectedObs.preview_attribution}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                      <span className="text-[10px] text-slate-400">Acquisition (UTC)</span>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-100">
                        {selectedObs.acquired_at.replace("T", " ").slice(0, 19)}
                      </div>
                    </div>
                    <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                      <span className="text-[10px] text-slate-400">Processing Level &amp; Type</span>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-100">
                        {selectedObs.processing_level ?? "N/A"} · {selectedObs.product_type ?? "GRD"}
                      </div>
                    </div>
                    <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                      <span className="text-[10px] text-slate-400">Mode &amp; Polarizations</span>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-100">
                        {selectedObs.instrument_mode ?? "N/A"} ·{" "}
                        {selectedObs.polarizations.join("/") || "N/A"}
                      </div>
                    </div>
                    <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                      <span className="text-[10px] text-slate-400">Orbit / Rel. Orbit</span>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-100">
                        {selectedObs.orbit_state ?? "N/A"} · #{selectedObs.relative_orbit ?? "N/A"}
                      </div>
                    </div>
                  </div>

                  <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-[11px]">
                    <div className="font-medium text-slate-300">
                      Assets &amp; Auth Status ({selectedObs.assets.length})
                    </div>
                    <div className="mt-2 max-h-28 space-y-1.5 overflow-y-auto pr-1">
                      {selectedObs.assets.slice(0, 8).map((asset) => (
                        <div
                          key={asset.key}
                          className="flex items-center justify-between gap-2 rounded border border-[#132642] bg-[#0a172b] px-2 py-1"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono text-cyan-300">{asset.key}</span>{" "}
                            <span className="text-slate-400">· {asset.title}</span>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              asset.requires_auth
                                ? "border border-amber-500/35 bg-amber-950/50 text-amber-200"
                                : "border border-teal-500/35 bg-teal-950/50 text-teal-200"
                            }`}
                          >
                            {asset.requires_auth && <Lock className="h-2.5 w-2.5" />}
                            {asset.requires_auth ? "Auth Required" : "Public"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
                  <Database className="h-6 w-6 text-slate-500" />
                  <p>
                    {observations.length === 0
                      ? "No Sentinel-1 GRD observations match your search or filters."
                      : "Select a Sentinel-1 observation to inspect metadata and quicklook preview."}
                  </p>
                </div>
              )}
            </motion.div>
          </div>

          {/* Observations Results Table + Local Metadata Filters */}
          <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Sentinel-1 GRD Catalogue Results ({observations.length})
                </h2>
                <span className="rounded border border-teal-500/35 bg-teal-950/50 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                  LIVE CDSE STAC
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={idFilter}
                  onChange={(e) => setIdFilter(e.target.value)}
                  placeholder="Filter product ID..."
                  aria-label="Filter product ID"
                  className="w-40 rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
                />
                <select
                  value={missionFilter}
                  onChange={(e) => setMissionFilter(e.target.value)}
                  aria-label="Filter by mission"
                  className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
                >
                  <option value="All Missions">All Missions</option>
                  {availableMissions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={orbitFilter}
                  onChange={(e) => setOrbitFilter(e.target.value)}
                  aria-label="Filter by orbit state"
                  className="rounded border border-[#1d365a] bg-[#081324] px-2 py-1 text-[11px] text-slate-100"
                >
                  <option value="All Orbits">All Orbits</option>
                  <option value="ascending">Ascending</option>
                  <option value="descending">Descending</option>
                </select>
              </div>
            </div>

            {observations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Sentinel-1 GRD scenes matched this bounding box, date range, or metadata filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#162b49] bg-[#081324] text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Product Identifier</th>
                      <th className="px-4 py-2.5 font-medium">Mission</th>
                      <th className="px-4 py-2.5 font-medium">Acquired (UTC)</th>
                      <th className="px-4 py-2.5 font-medium">Processing</th>
                      <th className="px-4 py-2.5 font-medium">Coverage (BBOX)</th>
                      <th className="px-4 py-2.5 font-medium">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#132642]">
                    {observations.map((obs) => {
                      const isSelected = selectedObs?.id === obs.id;
                      return (
                        <tr
                          key={obs.id}
                          onClick={() => void handleSelectObservation(obs)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? "bg-[#122b4f] ring-1 ring-inset ring-teal-500/45"
                              : "hover:bg-[#0e1e36]"
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-cyan-300">
                            {obs.id}
                          </td>
                          <td className="px-4 py-2.5 text-slate-100">{obs.mission}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-300">
                            {obs.acquired_at.replace("T", " ").slice(0, 19)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-300">
                            {obs.processing_level ?? "N/A"} · {obs.instrument_mode ?? "IW"}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                            {obs.bbox.length === 4
                              ? `${obs.bbox[0].toFixed(2)}, ${obs.bbox[1].toFixed(2)} → ${obs.bbox[2].toFixed(2)}, ${obs.bbox[3].toFixed(2)}`
                              : "N/A"}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                                obs.preview_available
                                  ? "border-teal-500/35 bg-teal-950/50 text-teal-300"
                                  : "border-slate-600/40 bg-slate-800/70 text-slate-400"
                              }`}
                            >
                              {obs.preview_available ? "Available" : "Unavailable"}
                            </span>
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
