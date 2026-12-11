import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Crosshair,
  Database,
  Download,
  Filter,
  History,
  ImageOff,
  Lock,
  Play,
  Radio,
  RotateCcw,
  Satellite,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { GeospatialViewport } from "../components/GeospatialViewport";
import { SarImageComparison } from "../components/SarImageComparison";
import { LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { API_BASE_URL, apiClient } from "../services/api";
import type {
  RadarTargetCandidate,
  SarProcessingJob,
  SatelliteObservation,
  SatelliteSearchResponse,
} from "../types";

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

interface BboxValidationResult {
  valid: boolean;
  bbox?: [number, number, number, number];
  crossesAntimeridian?: boolean;
  error?: string;
}

function validateBoundingBox(
  wStr: string,
  sStr: string,
  eStr: string,
  nStr: string
): BboxValidationResult {
  const w = Number.parseFloat(wStr);
  const s = Number.parseFloat(sStr);
  const e = Number.parseFloat(eStr);
  const n = Number.parseFloat(nStr);

  if ([w, s, e, n].some((val) => !Number.isFinite(val))) {
    return {
      valid: false,
      error: "Bounding box coordinates (west, south, east, north) must be valid numbers.",
    };
  }
  if (w < -180 || w > 180 || e < -180 || e > 180) {
    return {
      valid: false,
      error: "Longitude values (west, east) must be between -180 and 180 degrees.",
    };
  }
  if (s < -90 || s > 90 || n < -90 || n > 90) {
    return {
      valid: false,
      error: "Latitude values (south, north) must be between -90 and 90 degrees.",
    };
  }
  if (s >= n) {
    return {
      valid: false,
      error: "Invalid bounding box order: South latitude must be strictly less than North latitude.",
    };
  }
  if (w === e) {
    return {
      valid: false,
      error: "Invalid bounding box: West and East longitudes cannot be equal.",
    };
  }

  return {
    valid: true,
    bbox: [w, s, e, n],
    crossesAntimeridian: w > e,
  };
}

export const SatelliteIntelligencePage: React.FC = () => {
  const [selectedPreset, setSelectedPreset] = useState<string>(
    SATELLITE_REGION_PRESETS[0].label
  );
  const [lastPresetLabel, setLastPresetLabel] = useState<string>(
    SATELLITE_REGION_PRESETS[0].label
  );
  const [west, setWest] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[0]));
  const [south, setSouth] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[1]));
  const [east, setEast] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[2]));
  const [north, setNorth] = useState<string>(String(SATELLITE_REGION_PRESETS[0].bbox[3]));
  const [coordError, setCoordError] = useState<string | null>(null);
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

  // Phase 4: SAR GRD Processing & CFAR Detection State
  const [polarization, setPolarization] = useState<"VV" | "VH">("VV");
  const [thresholdSigma, setThresholdSigma] = useState<number>(5.5);
  const [guardRadius, setGuardRadius] = useState<number>(4);
  const [trainingRadius, setTrainingRadius] = useState<number>(14);
  const [landMaskEnabled, setLandMaskEnabled] = useState<boolean>(true);
  const [startingJob, setStartingJob] = useState<boolean>(false);
  const [jobStartError, setJobStartError] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<SarProcessingJob | null>(null);
  const [candidates, setCandidates] = useState<RadarTargetCandidate[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<RadarTargetCandidate | null>(null);
  const [processingHistory, setProcessingHistory] = useState<SarProcessingJob[]>([]);

  const healthQuery = useApiQuery(
    (signal) => apiClient.getSatelliteHealth(signal),
    []
  );

  const refreshHistory = async () => {
    try {
      const res = await apiClient.listSarJobs();
      setProcessingHistory(res.jobs);
    } catch {
      // Non-fatal if history list unavailable briefly
    }
  };

  useEffect(() => {
    void refreshHistory();
  }, []);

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
    setCoordError(null);
    if (label === "Custom Bounding Box") {
      setSelectedPreset("Custom Bounding Box");
      return;
    }
    const preset = SATELLITE_REGION_PRESETS.find((p) => p.label === label);
    if (!preset) return;
    setSelectedPreset(preset.label);
    setLastPresetLabel(preset.label);
    setWest(String(preset.bbox[0]));
    setSouth(String(preset.bbox[1]));
    setEast(String(preset.bbox[2]));
    setNorth(String(preset.bbox[3]));
    void executeSearch({
      w: preset.bbox[0],
      s: preset.bbox[1],
      e: preset.bbox[2],
      n: preset.bbox[3],
      sd: startDate,
      ed: endDate,
      lim: limit,
    });
  };

  const handleCoordinateChange = (
    field: "west" | "south" | "east" | "north",
    value: string
  ) => {
    const nextW = field === "west" ? value : west;
    const nextS = field === "south" ? value : south;
    const nextE = field === "east" ? value : east;
    const nextN = field === "north" ? value : north;

    if (field === "west") setWest(value);
    if (field === "south") setSouth(value);
    if (field === "east") setEast(value);
    if (field === "north") setNorth(value);

    const validation = validateBoundingBox(nextW, nextS, nextE, nextN);
    setCoordError(validation.valid ? null : (validation.error ?? null));

    const refPreset = SATELLITE_REGION_PRESETS.find((p) => p.label === lastPresetLabel);
    if (refPreset && validation.bbox) {
      const [rw, rs, re, rn] = refPreset.bbox;
      const [cw, cs, ce, cn] = validation.bbox;
      const matchesRef =
        Math.abs(cw - rw) < 1e-6 &&
        Math.abs(cs - rs) < 1e-6 &&
        Math.abs(ce - re) < 1e-6 &&
        Math.abs(cn - rn) < 1e-6;
      setSelectedPreset(matchesRef ? refPreset.label : "Custom Bounding Box");
    } else {
      setSelectedPreset("Custom Bounding Box");
    }
  };

  const handleResetToPreset = () => {
    const preset =
      SATELLITE_REGION_PRESETS.find((p) => p.label === lastPresetLabel) ??
      SATELLITE_REGION_PRESETS[0];
    setSelectedPreset(preset.label);
    setWest(String(preset.bbox[0]));
    setSouth(String(preset.bbox[1]));
    setEast(String(preset.bbox[2]));
    setNorth(String(preset.bbox[3]));
    setCoordError(null);
    void executeSearch({
      w: preset.bbox[0],
      s: preset.bbox[1],
      e: preset.bbox[2],
      n: preset.bbox[3],
      sd: startDate,
      ed: endDate,
      lim: limit,
    });
  };

  const handleSubmitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const validation = validateBoundingBox(west, south, east, north);
    if (!validation.valid || !validation.bbox) {
      setCoordError(validation.error ?? "Invalid bounding box coordinates.");
      return;
    }
    setCoordError(null);
    const [w, s, e, n] = validation.bbox;
    void executeSearch({ w, s, e, n, sd: startDate, ed: endDate, lim: limit });
  };

  const handleSelectObservation = async (obs: SatelliteObservation) => {
    setSelectedObs(obs);
    setPreviewFailed(false);
    setJobStartError(null);
    setDetailLoading(true);
    if (obs.polarizations.includes("VV")) {
      setPolarization("VV");
    } else if (obs.polarizations.includes("VH")) {
      setPolarization("VH");
    }
    try {
      const fullObs = await apiClient.getSatelliteObservation(obs.id);
      setSelectedObs(fullObs);
    } catch {
      // Keep list metadata if detail refresh fails transiently
    } finally {
      setDetailLoading(false);
    }
  };

  const handleLoadJob = async (job: SarProcessingJob) => {
    setActiveJob(job);
    setJobStartError(null);
    setSelectedTarget(null);
    if (job.status === "completed") {
      try {
        const res = await apiClient.getSarJobDetections(job.job_id);
        setCandidates(res.detections);
        setSelectedTarget(res.detections[0] ?? null);
      } catch (err: unknown) {
        setJobStartError(
          err instanceof Error ? err.message : "Failed to load CFAR candidate detections."
        );
        setCandidates([]);
      }
    } else {
      setCandidates([]);
    }
  };

  const handleStartProcessing = async () => {
    if (!selectedObs) return;
    setStartingJob(true);
    setJobStartError(null);
    setCandidates([]);
    setSelectedTarget(null);
    try {
      const created = await apiClient.startSarProcessing({
        scene_id: selectedObs.id,
        polarization,
        threshold_sigma: thresholdSigma,
        guard_radius: guardRadius,
        training_radius: trainingRadius,
        min_target_pixels: 3,
        max_target_pixels: 450,
        land_mask_enabled: landMaskEnabled,
      });
      setActiveJob(created);
      void refreshHistory();
    } catch (err: unknown) {
      setJobStartError(
        err instanceof Error ? err.message : "Failed to initiate SAR processing pipeline."
      );
    } finally {
      setStartingJob(false);
    }
  };

  // Poll active SAR job while queued or running
  useEffect(() => {
    if (!activeJob || (activeJob.status !== "queued" && activeJob.status !== "running")) {
      return;
    }
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const updated = await apiClient.getSarJobStatus(activeJob.job_id);
          setActiveJob(updated);
          if (updated.status === "completed" || updated.status === "failed") {
            void refreshHistory();
            if (updated.status === "completed") {
              const detRes = await apiClient.getSarJobDetections(updated.job_id);
              setCandidates(detRes.detections);
              setSelectedTarget(detRes.detections[0] ?? null);
            }
          }
        } catch {
          // Retry on next tick
        }
      })();
    }, 1200);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  const handleDownloadGeojson = async () => {
    if (!activeJob) return;
    try {
      const data = await apiClient.getSarJobGeojson(activeJob.job_id);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/geo+json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${activeJob.job_id}_candidates.geojson`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setJobStartError(
        err instanceof Error ? err.message : "Failed to download GeoJSON output."
      );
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

  const bboxValidation = useMemo(
    () => validateBoundingBox(west, south, east, north),
    [west, south, east, north]
  );
  const activeBbox = bboxValidation.valid ? (bboxValidation.bbox ?? null) : null;

  const mapViewport = useMemo(() => {
    if (selectedObs && selectedObs.bbox.length === 4) {
      const [w, s, e, n] = selectedObs.bbox;
      const lonMid = w > e ? (((w + e + 360) / 2 + 180) % 360) - 180 : (w + e) / 2;
      return { center: [(s + n) / 2, lonMid] as [number, number], zoom: 7 };
    }
    if (activeBbox) {
      const [w, s, e, n] = activeBbox;
      const lonMid = w > e ? (((w + e + 360) / 2 + 180) % 360) - 180 : (w + e) / 2;
      return {
        center: [(s + n) / 2, lonMid] as [number, number],
        zoom: 6,
      };
    }
    return { center: [18, 12] as [number, number], zoom: 2 };
  }, [selectedObs, activeBbox]);

  const apiOrigin = API_BASE_URL.replace(/\/api$/, "");

  const previewImageSrc =
    selectedObs?.preview_available && selectedObs.preview_url
      ? `${apiOrigin}${selectedObs.preview_url}`
      : null;

  const displayedPipelineStages = useMemo(() => {
    if (activeJob && selectedObs && activeJob.scene_id === selectedObs.id) {
      return activeJob.stages;
    }
    if (activeJob && !selectedObs) {
      return activeJob.stages;
    }
    return [
      {
        key: "catalogue_search",
        label: "1. Catalogue search",
        status: searchState.data ? ("completed" as const) : ("pending" as const),
        detail: searchState.data
          ? `${searchState.data.observations.length} Sentinel-1 scenes`
          : "Ready",
        timestamp: null,
      },
      {
        key: "product_selection",
        label: "2. Product selection",
        status: selectedObs ? ("completed" as const) : ("pending" as const),
        detail: selectedObs
          ? `${selectedObs.mission} (${selectedObs.polarizations.join("/") || polarization})`
          : "Select a scene",
        timestamp: null,
      },
      {
        key: "authentication",
        label: "3. Authentication",
        status: "pending" as const,
        detail: healthQuery.data?.oauth_credentials_configured
          ? "CDSE credentials configured"
          : "CDSE env unset (checks public COG archive)",
        timestamp: null,
      },
      {
        key: "measurement_retrieval",
        label: "4. Measurement retrieval",
        status: "pending" as const,
        detail: "Waiting for operator trigger",
        timestamp: null,
      },
      {
        key: "raster_validation",
        label: "5. Raster validation",
        status: "pending" as const,
        detail: "Awaiting measurement TIFF",
        timestamp: null,
      },
      {
        key: "sar_preprocessing",
        label: "6. SAR preprocessing",
        status: "pending" as const,
        detail: "Blocked until raster validated",
        timestamp: null,
      },
      {
        key: "cfar_detection",
        label: "7. CA-CFAR detection",
        status: "pending" as const,
        detail: "Pending",
        timestamp: null,
      },
      {
        key: "georeferencing",
        label: "8. Georeferencing",
        status: "pending" as const,
        detail: "Pending",
        timestamp: null,
      },
    ];
  }, [activeJob, selectedObs, searchState.data, polarization, healthQuery.data]);

  const activeJobRunning =
    startingJob || activeJob?.status === "queued" || activeJob?.status === "running";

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
            REAL COPERNICUS STAC + SAR CFAR
          </span>
          <span className="rounded border border-[#1d3558] bg-[#0a172b] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            {activeJob?.status === "completed"
              ? `${activeJob.detections_count} Radar Target Candidates`
              : "Catalogue & GRD CFAR Engine Ready"}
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
                Real Sentinel-1 GRD Calibration &amp; 2D CA-CFAR Target Detection
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Detected bright objects are labelled strictly as Radar Target Candidates — never confirmed ship identities, MMSI, or AIS correlations. Quicklooks are never substituted for GRD measurement GeoTIFFs.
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
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="sat-region-preset"
                className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
              >
                <Satellite className="h-3.5 w-3.5 text-cyan-400" />
                Global Region Preset
              </label>
              <button
                type="button"
                onClick={handleResetToPreset}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-cyan-300 transition hover:text-cyan-200"
                title={`Reset coordinates to ${lastPresetLabel}`}
              >
                <RotateCcw className="h-3 w-3" />
                Reset to Preset
              </button>
            </div>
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
              onChange={(e) => handleCoordinateChange("west", e.target.value)}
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
              onChange={(e) => handleCoordinateChange("south", e.target.value)}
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
              onChange={(e) => handleCoordinateChange("east", e.target.value)}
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
              onChange={(e) => handleCoordinateChange("north", e.target.value)}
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

        {(coordError || bboxValidation.crossesAntimeridian) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
            {coordError ? (
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {coordError}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded border border-cyan-500/35 bg-cyan-950/40 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                Antimeridian-Crossing Bounding Box Supported (west &gt; east)
              </span>
            )}
          </div>
        )}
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
                title={`Observation Footprints (${observations.length}) & CFAR Candidates (${candidates.length})`}
                vessels={[]}
                satelliteObservations={observations}
                radarTargets={candidates}
                selectedSatelliteId={selectedObs?.id ?? null}
                selectedTargetId={selectedTarget?.detection_id ?? null}
                searchBbox={activeBbox}
                center={mapViewport.center}
                zoom={mapViewport.zoom}
                heightClass="h-[460px]"
                onSelectSatellite={(obs) => void handleSelectObservation(obs)}
                onSelectTarget={(target) => setSelectedTarget(target)}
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

                  {/* SAR Detection Pipeline Controls & 6-Stage Execution */}
                  <div className="space-y-2.5 rounded-md border border-[#162b49] bg-[#081324] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        SAR GRD Processing &amp; 2D CA-CFAR Workflow
                      </span>
                      <button
                        type="button"
                        disabled={activeJobRunning}
                        onClick={() => void handleStartProcessing()}
                        className="inline-flex items-center gap-1.5 rounded border border-teal-500/45 bg-[#0e3242] px-2.5 py-1 text-[11px] font-semibold text-teal-200 transition hover:bg-[#144358] disabled:opacity-50"
                      >
                        <Play className="h-3 w-3" />
                        {activeJobRunning ? "Processing GRD..." : "Run SAR Detection"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div>
                        <label htmlFor="sar-pol" className="block text-[10px] text-slate-400">
                          Polarization
                        </label>
                        <select
                          id="sar-pol"
                          value={polarization}
                          onChange={(e) => setPolarization(e.target.value as "VV" | "VH")}
                          className="mt-0.5 w-full rounded border border-[#1d365a] bg-[#0a1628] px-2 py-1 font-mono text-[11px] text-slate-100"
                        >
                          <option value="VV">VV Band</option>
                          <option value="VH">VH Band</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="sar-sigma" className="block text-[10px] text-slate-400">
                          CFAR (&sigma;)
                        </label>
                        <input
                          id="sar-sigma"
                          type="number"
                          min={2.0}
                          max={15.0}
                          step={0.5}
                          value={thresholdSigma}
                          onChange={(e) => setThresholdSigma(Number(e.target.value))}
                          className="mt-0.5 w-full rounded border border-[#1d365a] bg-[#0a1628] px-2 py-1 font-mono text-[11px] text-slate-100"
                        />
                      </div>
                      <div>
                        <label htmlFor="sar-guard" className="block text-[10px] text-slate-400">
                          Guard / Train px
                        </label>
                        <div className="mt-0.5 flex items-center gap-1">
                          <input
                            id="sar-guard"
                            type="number"
                            min={1}
                            max={20}
                            value={guardRadius}
                            onChange={(e) => setGuardRadius(Number(e.target.value))}
                            className="w-1/2 rounded border border-[#1d365a] bg-[#0a1628] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                          <input
                            aria-label="Training radius"
                            type="number"
                            min={4}
                            max={50}
                            value={trainingRadius}
                            onChange={(e) => setTrainingRadius(Number(e.target.value))}
                            className="w-1/2 rounded border border-[#1d365a] bg-[#0a1628] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                        </div>
                      </div>
                      <label className="flex items-end gap-1.5 pb-1 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={landMaskEnabled}
                          onChange={(e) => setLandMaskEnabled(e.target.checked)}
                          className="rounded border-[#1d365a] bg-[#0a1628]"
                        />
                        <span>Land Mask</span>
                      </label>
                    </div>

                    <div className="space-y-1.5 border-t border-[#142844] pt-2">
                      {displayedPipelineStages.map((stage) => (
                        <div
                          key={stage.key}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {stage.status === "completed" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-400" />
                            ) : stage.status === "running" ? (
                              <Activity className="h-3.5 w-3.5 shrink-0 animate-pulse text-cyan-400" />
                            ) : stage.status === "failed" ? (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            )}
                            <span
                              className={
                                stage.status === "completed" || stage.status === "running"
                                  ? "truncate text-slate-100 font-medium"
                                  : stage.status === "failed"
                                  ? "truncate text-rose-300 font-medium"
                                  : "truncate text-slate-400"
                              }
                            >
                              {stage.label}
                            </span>
                          </div>
                          <span
                            title={stage.detail ?? stage.status}
                            className="shrink-0 truncate max-w-[215px] font-mono text-[10px] text-slate-400"
                          >
                            {stage.detail ?? stage.status}
                          </span>
                        </div>
                      ))}
                    </div>

                    {(jobStartError || (activeJob?.status === "failed" && activeJob.scene_id === selectedObs.id)) && (
                      <div className="rounded border border-rose-500/40 bg-rose-950/35 p-2.5 text-[11px] text-rose-200">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-rose-300">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            SAR Pipeline Failed
                          </span>
                          {activeJob?.failure_reason && (
                            <span className="rounded border border-rose-500/45 bg-rose-950/70 px-1.5 py-0.5 font-mono text-[10px] uppercase text-rose-200">
                              {activeJob.failure_reason.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-rose-200/90">
                          {jobStartError ||
                            activeJob?.auth_required_reason ||
                            activeJob?.error_message ||
                            "Failed to retrieve GRD measurement file."}
                        </p>
                      </div>
                    )}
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

          {/* Phase 4 SAR Comparison Viewer & Radar Target Candidates */}
          {activeJob && activeJob.status === "completed" && (
            <div className="space-y-5">
              <SarImageComparison
                job={activeJob}
                candidates={candidates}
                selectedTargetId={selectedTarget?.detection_id ?? null}
                onSelectTarget={(target) => setSelectedTarget(target)}
              />

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <div className="xl:col-span-7 overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] px-4 py-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        Radar Target Candidates — 2D CA-CFAR Output ({candidates.length})
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Unconfirmed potential radar targets only; AIS correlation &amp; vessel ID are not claimed.
                      </p>
                    </div>
                    {activeJob.geojson_url && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadGeojson()}
                        className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-[#0d2444] px-2.5 py-1 text-[11px] font-medium text-cyan-200 transition hover:bg-[#13335e]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        GeoJSON
                      </button>
                    )}
                  </div>

                  {candidates.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Pipeline executed cleanly: 0 radar target candidates exceeded the configured CFAR threshold ({thresholdSigma}&sigma;).
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="px-3 py-2 font-medium">Detection ID</th>
                            <th className="px-3 py-2 font-medium">Coordinates (WGS84)</th>
                            <th className="px-3 py-2 font-medium">Peak Backscatter</th>
                            <th className="px-3 py-2 font-medium">SNR</th>
                            <th className="px-3 py-2 font-medium">Est. Area</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#132642]">
                          {candidates.map((target) => {
                            const isSel = selectedTarget?.detection_id === target.detection_id;
                            return (
                              <tr
                                key={target.detection_id}
                                onClick={() => setSelectedTarget(target)}
                                className={`cursor-pointer transition ${
                                  isSel
                                    ? "bg-[#192840] ring-1 ring-inset ring-yellow-400/50"
                                    : "hover:bg-[#0e1e36]"
                                }`}
                              >
                                <td className="px-3 py-2 font-mono font-semibold text-yellow-300">
                                  {target.detection_id}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-200">
                                  {target.latitude.toFixed(4)}, {target.longitude.toFixed(4)}
                                </td>
                                <td className="px-3 py-2 font-mono text-cyan-200">
                                  {target.peak_backscatter_db} dB
                                </td>
                                <td className="px-3 py-2 font-mono text-teal-300">
                                  {target.snr_sigma}&sigma;
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-300">
                                  {target.estimated_area_m2} m&sup2; ({target.pixel_area} px)
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Selected Target Detail Panel */}
                <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
                  <div className="flex items-center gap-2 border-b border-[#162b49] pb-2.5">
                    <Crosshair className="h-4 w-4 text-yellow-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Selected Radar Target Candidate
                    </h3>
                  </div>
                  {selectedTarget ? (
                    <div className="mt-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-yellow-300">
                          {selectedTarget.detection_id}
                        </span>
                        <span className="rounded border border-yellow-500/35 bg-yellow-950/50 px-2 py-0.5 font-mono text-[10px] text-yellow-200">
                          {selectedTarget.algorithm}
                        </span>
                      </div>
                      <p className="font-medium text-slate-200">
                        {selectedTarget.classification_label}
                      </p>
                      <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                        <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                          <span className="text-[10px] text-slate-400">Latitude / Longitude</span>
                          <div className="text-slate-100">
                            {selectedTarget.latitude.toFixed(5)}, {selectedTarget.longitude.toFixed(5)}
                          </div>
                        </div>
                        <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                          <span className="text-[10px] text-slate-400">Overview Pixel (x, y)</span>
                          <div className="text-slate-100">
                            {selectedTarget.pixel_x}, {selectedTarget.pixel_y}
                          </div>
                        </div>
                        <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                          <span className="text-[10px] text-slate-400">Backscatter Peak / Clutter</span>
                          <div className="text-cyan-200">
                            {selectedTarget.peak_backscatter_db} dB / {selectedTarget.local_clutter_mean_db} dB
                          </div>
                        </div>
                        <div className="rounded border border-[#162b49] bg-[#081324] p-2">
                          <span className="text-[10px] text-slate-400">Footprint Containment</span>
                          <div className="text-teal-300">
                            {selectedTarget.inside_scene_footprint ? "Verified Inside Scene" : "Boundary Adjacent"}
                          </div>
                        </div>
                      </div>
                      <p className="rounded border border-[#162b49] bg-[#081324] p-2 text-[11px] text-slate-400">
                        {selectedTarget.notes}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-6 text-center text-xs text-slate-400">
                      Select a CFAR bounding box, map diamond marker, or table row to inspect target metrics.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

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

          {/* Processing History */}
          <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  SAR GRD Processing History ({processingHistory.length})
                </h2>
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                Click any job to load stored stages &amp; CFAR results
              </span>
            </div>
            {processingHistory.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-400">
                No SAR GRD processing jobs have been run yet. Select a Sentinel-1 scene above and click Run SAR Detection.
              </div>
            ) : (
              <div className="divide-y divide-[#132642]">
                {processingHistory.slice(0, 8).map((job) => (
                  <button
                    key={job.job_id}
                    type="button"
                    onClick={() => void handleLoadJob(job)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition hover:bg-[#0e1e36] ${
                      activeJob?.job_id === job.job_id ? "bg-[#102544]" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-cyan-300">
                        {job.job_id}
                      </span>{" "}
                      <span className="font-mono text-slate-300">· {job.scene_id}</span>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {job.polarization} · {job.current_stage}
                        {job.error_message ? ` — ${job.error_message}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      <span
                        className={`rounded border px-2 py-0.5 uppercase ${
                          job.status === "completed"
                            ? "border-teal-500/40 bg-teal-950/50 text-teal-300"
                            : job.status === "failed"
                            ? "border-rose-500/40 bg-rose-950/50 text-rose-300"
                            : "border-cyan-500/40 bg-cyan-950/50 text-cyan-200"
                        }`}
                      >
                        {job.status}
                      </span>
                      <span className="text-slate-300">
                        {job.detections_count} candidates
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
