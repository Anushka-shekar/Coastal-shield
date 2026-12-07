import React, { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Popup,
  Rectangle,
  TileLayer,
  useMap,
} from "react-leaflet";
import { Crosshair, Globe, Layers } from "lucide-react";
import type {
  CoverageCategory,
  DataCoverageZone,
  EnvironmentalAlert,
  GeocodedLocation,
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

const MapViewportController: React.FC<{
  center: [number, number];
  zoom: number;
  vessels: VesselObservation[];
  fitTrigger: number;
  resetTrigger: number;
  focusVessel?: VesselObservation | null;
  focusTrigger: number;
  searchedLocation?: GeocodedLocation | null;
}> = ({
  center,
  zoom,
  vessels,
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
    if (fitTrigger > 0 && vessels.length > 0) {
      const bounds = L.latLngBounds(
        vessels.map((v) => [v.latitude, v.longitude] as [number, number])
      );
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 7 });
    }
  }, [map, fitTrigger, vessels]);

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
}

export const MaritimeMap: React.FC<MaritimeMapProps> = ({
  vessels,
  environmentalAlerts = [],
  coverageZones = [],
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
              disabled={visibleVessels.length === 0}
              onClick={() => setFitTrigger((prev) => prev + 1)}
              className="inline-flex items-center gap-1 rounded border border-[#1d365a] bg-[#0d1f3a] px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-45"
            >
              <Crosshair className="h-3 w-3 text-teal-400" />
              Fit Visible Vessels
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
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {visibleVessels.length} sample marker{visibleVessels.length === 1 ? "" : "s"} visible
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
