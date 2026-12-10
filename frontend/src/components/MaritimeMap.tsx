import React, { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  Rectangle,
  TileLayer,
  useMap,
} from "react-leaflet";
import { Crosshair, Globe, Layers } from "lucide-react";
import type {
  AisVesselReport,
  AnomalyRecord,
  AnomalySeverityLevel,
  CorrelatedSarTarget,
  CorrelationStatus,
  CoverageCategory,
  DataCoverageZone,
  EnvironmentalAlert,
  GeocodedLocation,
  RadarTargetCandidate,
  SatelliteObservation,
  VesselObservation,
  VesselStatus,
} from "../types";
import { SampleDataBadge } from "./SampleDataBanner";
import { StatusBadge } from "./StatusBadge";

export interface MapRegionPreset {
  name: string;
  center: [number, number];
  zoom: number;
}

export const GLOBAL_MAP_CENTER: [number, number] = [18, 12];
export const GLOBAL_MAP_ZOOM = 2;

export const MAP_REGIONS: Record<string, MapRegionPreset> = {
  "Global View": { name: "Global View (All Oceans)", center: GLOBAL_MAP_CENTER, zoom: GLOBAL_MAP_ZOOM },
  "Asia-Pacific": { name: "Asia-Pacific", center: [12.0, 122.0], zoom: 4 },
  "Indian Ocean": { name: "Indian Ocean", center: [4.0, 76.0], zoom: 4 },
  "Atlantic Ocean": { name: "Atlantic Ocean", center: [22.0, -35.0], zoom: 3 },
  "Pacific Ocean": { name: "Pacific Ocean", center: [10.0, -165.0], zoom: 3 },
  "Mediterranean Sea": { name: "Mediterranean Sea", center: [35.5, 18.0], zoom: 5 },
  "Arctic Ocean": { name: "Arctic Ocean", center: [74.0, 20.0], zoom: 4 },
  Africa: { name: "Africa", center: [2.0, 12.0], zoom: 4 },
  Europe: { name: "Europe", center: [50.0, 8.0], zoom: 4 },
  "North America": { name: "North America", center: [36.0, -90.0], zoom: 4 },
  "South America": { name: "South America", center: [-20.0, -56.0], zoom: 4 },
  "Arabian Sea": { name: "Arabian Sea", center: [16.5, 67.5], zoom: 6 },
  "Bay of Bengal": { name: "Bay of Bengal", center: [14.8, 82.0], zoom: 6 },
  "Indian Coastal Region": { name: "Indian Coastal Region", center: [15.0, 77.5], zoom: 5 },
  "Strait of Malacca": { name: "Strait of Malacca", center: [2.45, 101.25], zoom: 7 },
};

const COVERAGE_STYLES: Record<
  CoverageCategory,
  { color: string; fillColor: string; dashArray?: string; shortLabel: string }
> = {
  satellite_observations: {
    color: "#22d3ee",
    fillColor: "#22d3ee",
    shortLabel: "Satellite Obs. (Sample)",
  },
  ais_records: {
    color: "#14b8a6",
    fillColor: "#14b8a6",
    shortLabel: "AIS Records (Sample)",
  },
  historical_observations: {
    color: "#38bdf8",
    fillColor: "#38bdf8",
    dashArray: "6 4",
    shortLabel: "Historical Obs. (Sample)",
  },
  no_data: {
    color: "#64748b",
    fillColor: "#475569",
    dashArray: "3 4",
    shortLabel: "No Data (Sample)",
  },
  unknown: {
    color: "#a855f7",
    fillColor: "#9333ea",
    dashArray: "2 4",
    shortLabel: "Unknown Coverage (Sample)",
  },
};

function createVesselIcon(status: VesselStatus, selected: boolean): L.DivIcon {
  const stroke = selected ? "stroke='#ffffff' stroke-width='2.4'" : "";
  const halo = selected
    ? `<circle cx="15" cy="15" r="14" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.85" />`
    : "";

  if (status === "Uncorrelated / Dark") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
      html: `<svg width="30" height="30" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
        ${halo}
        <circle cx="15" cy="15" r="11" fill="rgba(244,63,94,0.2)" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="3 2" />
        <polygon points="15,7 23,15 15,23 7,15" fill="#f43f5e" ${stroke} />
      </svg>`,
    });
  }

  if (status === "Under Investigation") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
      html: `<svg width="30" height="30" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
        ${halo}
        <circle cx="15" cy="15" r="11" fill="rgba(245,158,11,0.2)" stroke="#f59e0b" stroke-width="1.5" />
        <polygon points="15,7 23,21 7,21" fill="#f59e0b" ${stroke} />
      </svg>`,
    });
  }

  if (status === "Anchored / Nominal") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -12],
      html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
        ${selected ? `<circle cx="14" cy="14" r="12.5" fill="none" stroke="#ffffff" stroke-width="1.5" />` : ""}
        <rect x="7" y="7" width="14" height="14" rx="3" fill="#14b8a6" fill-opacity="0.95" ${stroke} />
        <circle cx="14" cy="14" r="3" fill="#060d18" />
      </svg>`,
    });
  }

  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -13],
    html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      ${selected ? `<circle cx="14" cy="14" r="13" fill="none" stroke="#ffffff" stroke-width="1.5" />` : ""}
      <circle cx="14" cy="14" r="10" fill="rgba(34,211,238,0.2)" stroke="#22d3ee" stroke-width="1.5" />
      <circle cx="14" cy="14" r="5" fill="#22d3ee" ${stroke} />
    </svg>`,
  });
}

function createEnvAlertIcon(): L.DivIcon {
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
    html: `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="9" fill="rgba(251,146,60,0.24)" stroke="#fb923c" stroke-width="1.5" />
      <circle cx="12" cy="12" r="3.8" fill="#fb923c" />
    </svg>`,
  });
}

function createRadarTargetIcon(selected: boolean): L.DivIcon {
  const ring = selected
    ? `<circle cx="15" cy="15" r="13.5" fill="none" stroke="#ffffff" stroke-width="1.5" />`
    : "";
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
    html: `<svg width="30" height="30" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
      ${ring}
      <polygon points="15,4 26,15 15,26 4,15" fill="rgba(250,204,21,0.2)" stroke="#facc15" stroke-width="1.8" />
      <circle cx="15" cy="15" r="3.5" fill="#fde047" stroke="#060d18" stroke-width="1.2" />
    </svg>`,
  });
}

const CORRELATION_HEX: Record<CorrelationStatus, string> = {
  MATCHED: "#10b981",
  UNMATCHED_WITH_AIS_COVERAGE: "#f43f5e",
  AMBIGUOUS: "#f59e0b",
  INSUFFICIENT_DATA: "#94a3b8",
  PROVIDER_COVERAGE_MISMATCH: "#a855f7",
  AIS_DATA_UNAVAILABLE: "#64748b",
};

function createAisVesselIcon(courseDeg: number | null, selected: boolean): L.DivIcon {
  const rot = typeof courseDeg === "number" ? courseDeg : 0;
  const ring = selected
    ? `<circle cx="14" cy="14" r="13" fill="none" stroke="#ffffff" stroke-width="1.5" />`
    : "";
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -13],
    html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      ${ring}
      <g transform="rotate(${rot} 14 14)">
        <polygon points="14,3 22,23 14,18 6,23" fill="#0ea5e9" fill-opacity="0.92" stroke="#bae6fd" stroke-width="1.3" />
      </g>
    </svg>`,
  });
}

function createCorrelatedTargetIcon(
  status: CorrelationStatus,
  selected: boolean
): L.DivIcon {
  const color = CORRELATION_HEX[status] ?? "#facc15";
  const ring = selected
    ? `<circle cx="15" cy="15" r="13.5" fill="none" stroke="#ffffff" stroke-width="1.6" />`
    : "";
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
    html: `<svg width="30" height="30" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
      ${ring}
      <polygon points="15,4 26,15 15,26 4,15" fill="${color}33" stroke="${color}" stroke-width="2" />
      <circle cx="15" cy="15" r="3.5" fill="${color}" stroke="#060d18" stroke-width="1.1" />
    </svg>`,
  });
}

const ANOMALY_SEVERITY_HEX: Record<AnomalySeverityLevel, string> = {
  HIGH: "#f43f5e",
  MEDIUM: "#f59e0b",
  LOW: "#38bdf8",
};

function createAnomalyIcon(
  severity: AnomalySeverityLevel,
  selected: boolean
): L.DivIcon {
  const color = ANOMALY_SEVERITY_HEX[severity] ?? "#f59e0b";
  const ring = selected
    ? `<circle cx="16" cy="16" r="14.5" fill="none" stroke="#ffffff" stroke-width="1.8" />`
    : "";
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -14],
    html: `<svg width="32" height="32" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
      ${ring}
      <polygon points="16,4 28,26 4,26" fill="${color}38" stroke="${color}" stroke-width="2" />
      <circle cx="16" cy="20" r="2.2" fill="${color}" />
      <line x1="16" y1="11" x2="16" y2="16.5" stroke="${color}" stroke-width="2" stroke-linecap="round" />
    </svg>`,
  });
}

function createLocationPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 26],
    popupAnchor: [0, -24],
    html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 3C9.6 3 6 6.6 6 11c0 6 8 14 8 14s8-8 8-14c0-4.4-3.6-8-8-8z" fill="#38bdf8" stroke="#060d18" stroke-width="1.5"/>
      <circle cx="14" cy="11" r="3" fill="#060d18"/>
    </svg>`,
  });
}

function extractSatelliteRings(obs: SatelliteObservation): [number, number][][] {
  const geom = obs.geometry;
  if (geom && Array.isArray(geom.coordinates)) {
    if (geom.type === "Polygon") {
      const rings = geom.coordinates as number[][][];
      return rings
        .filter((ring) => Array.isArray(ring) && ring.length >= 3)
        .map((ring) => ring.map(([lon, lat]) => [lat, lon] as [number, number]));
    }
    if (geom.type === "MultiPolygon") {
      const polys = geom.coordinates as number[][][][];
      const out: [number, number][][] = [];
      for (const poly of polys) {
        if (Array.isArray(poly) && Array.isArray(poly[0]) && poly[0].length >= 3) {
          out.push(poly[0].map(([lon, lat]) => [lat, lon] as [number, number]));
        }
      }
      if (out.length > 0) return out;
    }
  }
  if (obs.bbox.length === 4) {
    const [west, south, east, north] = obs.bbox;
    return [
      [
        [south, west],
        [north, west],
        [north, east],
        [south, east],
      ],
    ];
  }
  return [];
}

const MapViewportController: React.FC<{
  center: [number, number];
  zoom: number;
  vessels: VesselObservation[];
  satelliteObservations: SatelliteObservation[];
  fitTrigger: number;
  resetTrigger: number;
  focusVessel?: VesselObservation | null;
  focusTrigger: number;
  searchedLocation?: GeocodedLocation | null;
}> = ({
  center,
  zoom,
  vessels,
  satelliteObservations,
  fitTrigger,
  resetTrigger,
  focusVessel,
  focusTrigger,
  searchedLocation,
}) => {
  const map = useMap();

  useEffect(() => {
    map.flyTo(center, zoom, { duration: 0.7 });
  }, [map, center, zoom]);

  useEffect(() => {
    if (resetTrigger > 0) {
      map.flyTo(GLOBAL_MAP_CENTER, GLOBAL_MAP_ZOOM, { duration: 0.7 });
    }
  }, [map, resetTrigger]);

  useEffect(() => {
    if (fitTrigger > 0) {
      if (vessels.length > 0) {
        const bounds = L.latLngBounds(
          vessels.map((v) => [v.latitude, v.longitude] as [number, number])
        );
        map.fitBounds(bounds, { padding: [45, 45], maxZoom: 7 });
      } else if (satelliteObservations.length > 0) {
        const points: [number, number][] = [];
        for (const obs of satelliteObservations) {
          if (obs.bbox.length === 4) {
            points.push([obs.bbox[1], obs.bbox[0]], [obs.bbox[3], obs.bbox[2]]);
          }
        }
        if (points.length > 0) {
          map.fitBounds(L.latLngBounds(points), { padding: [35, 35], maxZoom: 8 });
        }
      }
    }
  }, [map, fitTrigger, vessels, satelliteObservations]);

  useEffect(() => {
    if (focusTrigger > 0 && focusVessel) {
      map.flyTo([focusVessel.latitude, focusVessel.longitude], Math.max(map.getZoom(), 5), {
        duration: 0.6,
      });
    }
  }, [map, focusTrigger, focusVessel]);

  useEffect(() => {
    if (searchedLocation) {
      map.flyTo(
        [searchedLocation.latitude, searchedLocation.longitude],
        searchedLocation.zoom,
        { duration: 0.7 }
      );
    }
  }, [map, searchedLocation]);

  return null;
};

interface MaritimeMapProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
  coverageZones?: DataCoverageZone[];
  satelliteObservations?: SatelliteObservation[];
  radarTargets?: RadarTargetCandidate[];
  aisVessels?: AisVesselReport[];
  correlatedTargets?: CorrelatedSarTarget[];
  anomalies?: AnomalyRecord[];
  selectedSatelliteId?: string | null;
  selectedTargetId?: string | null;
  selectedAisMmsi?: string | null;
  selectedCorrelatedId?: string | null;
  selectedAnomalyId?: string | null;
  searchBbox?: [number, number, number, number] | null;
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  selectedVesselId?: string | null;
  focusVessel?: VesselObservation | null;
  focusTrigger?: number;
  searchedLocation?: GeocodedLocation | null;
  showVessels?: boolean;
  showEnvFlags?: boolean;
  showCoverageLayer?: boolean;
  showToolbar?: boolean;
  onToggleVessels?: () => void;
  onToggleEnvFlags?: () => void;
  onToggleCoverageLayer?: () => void;
  onResetView?: () => void;
  onSelectVessel?: (vessel: VesselObservation) => void;
  onSelectSatellite?: (obs: SatelliteObservation) => void;
  onSelectTarget?: (target: RadarTargetCandidate) => void;
  onSelectAisVessel?: (vessel: AisVesselReport) => void;
  onSelectCorrelatedTarget?: (target: CorrelatedSarTarget) => void;
  onSelectAnomaly?: (anomaly: AnomalyRecord) => void;
}

export const MaritimeMap: React.FC<MaritimeMapProps> = ({
  vessels,
  environmentalAlerts = [],
  coverageZones = [],
  satelliteObservations = [],
  radarTargets = [],
  aisVessels = [],
  correlatedTargets = [],
  anomalies = [],
  selectedSatelliteId = null,
  selectedTargetId = null,
  selectedAisMmsi = null,
  selectedCorrelatedId = null,
  selectedAnomalyId = null,
  searchBbox = null,
  center = GLOBAL_MAP_CENTER,
  zoom = GLOBAL_MAP_ZOOM,
  heightClass = "h-[420px]",
  selectedVesselId = null,
  focusVessel = null,
  focusTrigger = 0,
  searchedLocation = null,
  showVessels = true,
  showEnvFlags = true,
  showCoverageLayer = false,
  showToolbar = true,
  onToggleVessels,
  onToggleEnvFlags,
  onToggleCoverageLayer,
  onResetView,
  onSelectVessel,
  onSelectSatellite,
  onSelectTarget,
  onSelectAisVessel,
  onSelectCorrelatedTarget,
  onSelectAnomaly,
}) => {
  const [fitTrigger, setFitTrigger] = React.useState(0);
  const [resetTrigger, setResetTrigger] = React.useState(0);

  const envIcon = useMemo(() => createEnvAlertIcon(), []);
  const pinIcon = useMemo(() => createLocationPinIcon(), []);

  const visibleVessels = showVessels ? vessels : [];
  const visibleAlerts = showEnvFlags ? environmentalAlerts : [];
  const visibleCoverage = showCoverageLayer ? coverageZones : [];

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#1a3050] bg-[#071324]">
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] bg-[#081326] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setResetTrigger((prev) => prev + 1);
                onResetView?.();
              }}
              className="inline-flex items-center gap-1 rounded border border-[#1d365a] bg-[#0d1f3a] px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              <Globe className="h-3 w-3 text-cyan-400" />
              Reset Global View
            </button>

            <button
              type="button"
              disabled={visibleVessels.length === 0 && satelliteObservations.length === 0}
              onClick={() => setFitTrigger((prev) => prev + 1)}
              className="inline-flex items-center gap-1 rounded border border-[#1d365a] bg-[#0d1f3a] px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-45"
            >
              <Crosshair className="h-3 w-3 text-teal-400" />
              {visibleVessels.length > 0 ? "Fit Visible Vessels" : "Fit Footprints"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleVessels && (
              <button
                type="button"
                onClick={onToggleVessels}
                className={`rounded border px-2 py-1 font-medium transition ${
                  showVessels
                    ? "border-cyan-500/40 bg-cyan-950/50 text-cyan-200"
                    : "border-[#1d365a] bg-[#0a1628] text-slate-400"
                }`}
              >
                Vessels ({vessels.length})
              </button>
            )}
            {onToggleEnvFlags && (
              <button
                type="button"
                onClick={onToggleEnvFlags}
                className={`rounded border px-2 py-1 font-medium transition ${
                  showEnvFlags
                    ? "border-orange-500/40 bg-orange-950/40 text-orange-200"
                    : "border-[#1d365a] bg-[#0a1628] text-slate-400"
                }`}
              >
                Env Flags ({environmentalAlerts.length})
              </button>
            )}
            {onToggleCoverageLayer && (
              <button
                type="button"
                onClick={onToggleCoverageLayer}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium transition ${
                  showCoverageLayer
                    ? "border-teal-500/45 bg-teal-950/45 text-teal-200"
                    : "border-[#1d365a] bg-[#0a1628] text-slate-400"
                }`}
              >
                <Layers className="h-3 w-3" />
                Coverage Layer (Sample)
              </button>
            )}
          </div>
        </div>
      )}

      <div className={`coastal-dark-tiles w-full ${heightClass}`}>
        <MapContainer
          center={center}
          zoom={zoom}
          minZoom={2}
          worldCopyJump={true}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
        >
          <MapViewportController
            center={center}
            zoom={zoom}
            vessels={visibleVessels}
            satelliteObservations={satelliteObservations}
            fitTrigger={fitTrigger}
            resetTrigger={resetTrigger}
            focusVessel={focusVessel}
            focusTrigger={focusTrigger}
            searchedLocation={searchedLocation}
          />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Active Satellite Search Bounding Box (supports antimeridian wrap) */}
          {searchBbox && (
            <Rectangle
              bounds={[
                [searchBbox[1], searchBbox[0]],
                [
                  searchBbox[3],
                  searchBbox[0] > searchBbox[2] ? searchBbox[2] + 360 : searchBbox[2],
                ],
              ]}
              pathOptions={{
                color: "#38bdf8",
                fillColor: "#38bdf8",
                fillOpacity: 0.04,
                weight: 1.5,
                dashArray: "6 4",
              }}
            />
          )}

          {/* Real Sentinel-1 Satellite Footprints (CDSE STAC) */}
          {satelliteObservations.map((obs) => {
            const rings = extractSatelliteRings(obs);
            if (rings.length === 0) return null;
            const isSelected = selectedSatelliteId === obs.id;
            return (
              <Polygon
                key={obs.id}
                positions={rings}
                pathOptions={{
                  color: isSelected ? "#22d3ee" : "#14b8a6",
                  fillColor: isSelected ? "#22d3ee" : "#14b8a6",
                  fillOpacity: isSelected ? 0.24 : 0.09,
                  weight: isSelected ? 2.5 : 1.5,
                }}
                eventHandlers={{
                  click: () => onSelectSatellite?.(obs),
                }}
              >
                <Popup minWidth={240}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-teal-300">
                        {obs.mission}
                      </span>
                      <span className="rounded border border-teal-500/35 bg-teal-950/60 px-1.5 py-0.5 font-mono text-[10px] text-teal-200">
                        REAL CDSE STAC
                      </span>
                    </div>
                    <div className="break-all font-mono text-[11px] font-medium text-slate-100">
                      {obs.id}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Acquired: {obs.acquired_at.replace("T", " ").slice(0, 19)} UTC
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Mode: {obs.instrument_mode ?? "N/A"} · Level: {obs.processing_level ?? "N/A"}
                    </div>
                  </div>
                </Popup>
              </Polygon>
            );
          })}

          {/* Illustrative Data Coverage Layer */}
          {visibleCoverage.map((zone) => {
            const style = COVERAGE_STYLES[zone.coverage_type];
            return (
              <Rectangle
                key={zone.id}
                bounds={[
                  [zone.south, zone.west],
                  [zone.north, zone.east],
                ]}
                pathOptions={{
                  color: style.color,
                  fillColor: style.fillColor,
                  fillOpacity: 0.11,
                  weight: 1.5,
                  dashArray: style.dashArray,
                }}
              >
                <Popup minWidth={230}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-teal-300">
                        {zone.id}
                      </span>
                      <SampleDataBadge label={zone.data_label} />
                    </div>
                    <div className="font-semibold text-slate-100">{zone.name}</div>
                    <div className="text-[11px] text-cyan-300">{zone.label}</div>
                    <p className="text-[11px] text-slate-300">{zone.notes}</p>
                  </div>
                </Popup>
              </Rectangle>
            );
          })}

          {/* Vessel Markers */}
          {visibleVessels.map((vessel) => (
            <Marker
              key={vessel.id}
              position={[vessel.latitude, vessel.longitude]}
              icon={createVesselIcon(
                vessel.status,
                selectedVesselId === vessel.id
              )}
              eventHandlers={{
                click: () => onSelectVessel?.(vessel),
              }}
            >
              <Popup minWidth={240}>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-cyan-300">
                      {vessel.id}
                    </span>
                    <SampleDataBadge label="SAMPLE DATA" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      {vessel.vessel_name ?? "Not available"}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {vessel.region} · {vessel.macro_region}
                    </div>
                  </div>
                  <StatusBadge status={vessel.status} />
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-700/70 pt-2 font-mono text-[11px] text-slate-300">
                    <span>MMSI: {vessel.mmsi ?? "Not available"}</span>
                    <span>Spd: {vessel.speed_knots} kn</span>
                    <span>
                      Pos: {vessel.latitude.toFixed(2)}, {vessel.longitude.toFixed(2)}
                    </span>
                    <span>Hdg: {vessel.heading_deg}&deg;</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] text-slate-400">
                    <div>Source: {vessel.source}</div>
                    <div className="font-mono">
                      Time:{" "}
                      {new Date(vessel.observed_at)
                        .toISOString()
                        .replace("T", " ")
                        .slice(0, 16)}{" "}
                      UTC
                    </div>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Environmental Sample Flags */}
          {visibleAlerts.map((alert) => (
            <Marker
              key={alert.id}
              position={[alert.latitude, alert.longitude]}
              icon={envIcon}
            >
              <Popup minWidth={220}>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-orange-300">
                      {alert.id}
                    </span>
                    <SampleDataBadge label="SAMPLE DATA" />
                  </div>
                  <div className="font-semibold text-slate-100">{alert.title}</div>
                  <div className="text-[11px] text-slate-400">
                    {alert.coastal_zone} · {alert.region} ({alert.estimated_area_km2} km&sup2;)
                  </div>
                  <StatusBadge status={alert.severity} />
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Detected Radar Target Candidates (CFAR SAR Output) */}
          {radarTargets.map((target) => {
            const isSelected = selectedTargetId === target.detection_id;
            return (
              <Marker
                key={target.detection_id}
                position={[target.latitude, target.longitude]}
                icon={createRadarTargetIcon(isSelected)}
                eventHandlers={{
                  click: () => onSelectTarget?.(target),
                }}
              >
                <Popup minWidth={230}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-yellow-300">
                        {target.detection_id}
                      </span>
                      <span className="rounded border border-yellow-500/40 bg-yellow-950/60 px-1.5 py-0.5 font-mono text-[10px] text-yellow-200">
                        CFAR CANDIDATE
                      </span>
                    </div>
                    <div className="font-semibold text-slate-100">{target.classification_label}</div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-slate-700/70 pt-1.5 font-mono text-[11px] text-slate-300">
                      <span>Lat: {target.latitude.toFixed(4)}</span>
                      <span>Lon: {target.longitude.toFixed(4)}</span>
                      <span>Peak: {target.peak_backscatter_db} dB</span>
                      <span>SNR: {target.snr_sigma}&sigma;</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Area: {target.estimated_area_m2} m&sup2; ({target.pixel_area} px)
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Phase 5 Live AIS Vessel Broadcasts (Directional Ship Arrows) */}
          {aisVessels.map((v, idx) => {
            const isSel = selectedAisMmsi === v.mmsi;
            return (
              <Marker
                key={`ais-${v.mmsi}-${v.ais_timestamp}-${idx}`}
                position={[v.latitude, v.longitude]}
                icon={createAisVesselIcon(v.course_deg ?? v.heading_deg, isSel)}
                eventHandlers={{
                  click: () => onSelectAisVessel?.(v),
                }}
              >
                <Popup minWidth={230}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-sky-300">
                        MMSI {v.mmsi}
                      </span>
                      <span className="rounded border border-sky-500/40 bg-sky-950/60 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                        AIS ({v.provider.toUpperCase()})
                      </span>
                    </div>
                    <div className="font-semibold text-slate-100">
                      {v.vessel_name ?? "Unnamed AIS Vessel"}
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-slate-700/70 pt-1.5 font-mono text-[11px] text-slate-300">
                      <span>SOG: {v.speed_knots ?? "N/A"} kn</span>
                      <span>COG: {v.course_deg ?? "N/A"}&deg;</span>
                      <span>Type: {v.vessel_type ?? "Unknown"}</span>
                      <span>{v.ais_timestamp.slice(11, 19)} UTC</span>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Phase 5 SAR-AIS Correlation Connectors & Status-Coded SAR Target Diamonds */}
          {correlatedTargets.map((ct) => {
            const top = ct.candidate_matches[0];
            if (
              top &&
              (ct.status === "MATCHED" || ct.status === "AMBIGUOUS")
            ) {
              return (
                <Polyline
                  key={`link-${ct.detection_id}`}
                  positions={[
                    [ct.sar_latitude, ct.sar_longitude],
                    [top.ais_latitude, top.ais_longitude],
                  ]}
                  pathOptions={{
                    color: CORRELATION_HEX[ct.status],
                    weight: 1.75,
                    dashArray: "5 4",
                    opacity: 0.85,
                  }}
                />
              );
            }
            return null;
          })}

          {correlatedTargets.map((ct) => {
            const isSel = selectedCorrelatedId === ct.detection_id;
            return (
              <Marker
                key={`corr-${ct.detection_id}`}
                position={[ct.sar_latitude, ct.sar_longitude]}
                icon={createCorrelatedTargetIcon(ct.status, isSel)}
                eventHandlers={{
                  click: () => onSelectCorrelatedTarget?.(ct),
                }}
              >
                <Popup minWidth={240}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-100">
                        {ct.detection_id}
                      </span>
                      <span
                        className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        style={{
                          borderColor: `${CORRELATION_HEX[ct.status]}66`,
                          color: CORRELATION_HEX[ct.status],
                        }}
                      >
                        {ct.status}
                      </span>
                    </div>
                    {ct.matched_mmsi && (
                      <div className="font-mono text-[11px] text-emerald-300">
                        MMSI {ct.matched_mmsi}{" "}
                        {ct.matched_vessel_name ? `· ${ct.matched_vessel_name}` : ""}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-300">{ct.explanation}</p>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Phase 6 Maritime Anomaly Markers */}
          {anomalies.map((anom) => {
            const isSel = selectedAnomalyId === anom.anomaly_id;
            const hex = ANOMALY_SEVERITY_HEX[anom.severity] ?? "#f59e0b";
            return (
              <Marker
                key={`anom-${anom.anomaly_id}`}
                position={[anom.latitude, anom.longitude]}
                icon={createAnomalyIcon(anom.severity, isSel)}
                eventHandlers={{
                  click: () => onSelectAnomaly?.(anom),
                }}
              >
                <Popup minWidth={250}>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-100">
                        {anom.anomaly_id}
                      </span>
                      <span
                        className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        style={{ borderColor: `${hex}66`, color: hex }}
                      >
                        {anom.severity} · {anom.category}
                      </span>
                    </div>
                    {anom.mmsi && (
                      <div className="font-mono text-[11px] text-sky-300">
                        MMSI {anom.mmsi}{anom.vessel_name ? ` · ${anom.vessel_name}` : ""}
                      </div>
                    )}
                    {anom.sar_detection_id && (
                      <div className="font-mono text-[11px] text-cyan-300">
                        SAR Target: {anom.sar_detection_id}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-300">{anom.explanation}</p>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Searched Location Marker */}
          {searchedLocation && (
            <Marker
              position={[searchedLocation.latitude, searchedLocation.longitude]}
              icon={pinIcon}
            >
              <Popup minWidth={200}>
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-sky-300">Searched Location</div>
                  <div className="text-slate-100">{searchedLocation.name}</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {searchedLocation.latitude.toFixed(3)},{" "}
                    {searchedLocation.longitude.toFixed(3)} · {searchedLocation.source}
                  </div>
                </div>
              </Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Legend */}
      <div className="space-y-2 border-t border-[#1a3050] bg-[#081326]/95 px-3.5 py-2.5 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
              AIS Correlated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-rose-500" />
              Uncorrelated / Dark
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
              Under Investigation
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-teal-500" />
              Anchored / Nominal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-400" />
              Env. Sample Flag
            </span>
            {satelliteObservations.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-3.5 rounded-sm border border-cyan-400 bg-cyan-400/20" />
                Sentinel-1 Footprint (CDSE)
              </span>
            )}
            {radarTargets.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rotate-45 border border-yellow-400 bg-yellow-300" />
                Radar Target Candidate ({radarTargets.length})
              </span>
            )}
            {aisVessels.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-sky-300 bg-sky-500" />
                AIS Vessel ({aisVessels.length})
              </span>
            )}
            {correlatedTargets.length > 0 && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rotate-45 border border-emerald-400 bg-emerald-500/40" />
                  Matched SAR
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rotate-45 border border-rose-400 bg-rose-500/40" />
                  Unmatched (w/ AIS Coverage)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rotate-45 border border-purple-400 bg-purple-500/40" />
                  Coverage Mismatch
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rotate-45 border border-amber-400 bg-amber-500/40" />
                  Ambiguous
                </span>
              </>
            )}
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {satelliteObservations.length > 0 && visibleVessels.length === 0
              ? `${satelliteObservations.length} real Sentinel-1 footprint${satelliteObservations.length === 1 ? "" : "s"}`
              : `${visibleVessels.length} sample marker${visibleVessels.length === 1 ? "" : "s"} visible`}
          </span>
        </div>

        {showCoverageLayer && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#142640] pt-2 text-[10px] text-slate-300">
            <span className="font-semibold uppercase tracking-wider text-teal-300">
              Illustrative Coverage Layer:
            </span>
            {(Object.keys(COVERAGE_STYLES) as CoverageCategory[]).map((cat) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-3.5 rounded-sm border"
                  style={{
                    borderColor: COVERAGE_STYLES[cat].color,
                    backgroundColor: `${COVERAGE_STYLES[cat].fillColor}33`,
                  }}
                />
                {COVERAGE_STYLES[cat].shortLabel}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
