import React, { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import type { EnvironmentalAlert, VesselObservation, VesselStatus } from "../types";
import { SampleDataBadge } from "./SampleDataBanner";
import { StatusBadge } from "./StatusBadge";

export interface MapRegionPreset {
  name: string;
  center: [number, number];
  zoom: number;
}

export const MAP_REGIONS: Record<string, MapRegionPreset> = {
  "All Regions": { name: "All Regions (Indo-Pacific View)", center: [9.5, 86.0], zoom: 4 },
  "Strait of Malacca": { name: "Strait of Malacca", center: [2.45, 101.25], zoom: 8 },
  "Bay of Bengal": { name: "Bay of Bengal", center: [14.8, 81.8], zoom: 6 },
  "Arabian Sea Corridor": { name: "Arabian Sea Corridor", center: [17.3, 72.1], zoom: 6 },
};

function createVesselIcon(status: VesselStatus, selected: boolean): L.DivIcon {
  const ring = selected ? "stroke='#ffffff' stroke-width='2'" : "";

  if (status === "Uncorrelated / Dark") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14],
      html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
        <circle cx="14" cy="14" r="11" fill="rgba(244,63,94,0.18)" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="3 2" />
        <polygon points="14,6 22,14 14,22 6,14" fill="#f43f5e" ${ring} />
      </svg>`,
    });
  }

  if (status === "Under Investigation") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14],
      html: `<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
        <circle cx="14" cy="14" r="11" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" stroke-width="1.5" />
        <polygon points="14,6 22,20 6,20" fill="#f59e0b" ${ring} />
      </svg>`,
    });
  }

  if (status === "Anchored / Nominal") {
    return L.divIcon({
      className: "coastal-marker-icon",
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
      html: `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <rect x="5" y="5" width="14" height="14" rx="3" fill="#14b8a6" fill-opacity="0.9" ${ring} />
        <circle cx="12" cy="12" r="3" fill="#060d18" />
      </svg>`,
    });
  }

  // Default: AIS Correlated
  return L.divIcon({
    className: "coastal-marker-icon",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
    html: `<svg width="26" height="26" viewBox="0 0 26 26" xmlns="http://www.w3.org/2000/svg">
      <circle cx="13" cy="13" r="10" fill="rgba(34,211,238,0.18)" stroke="#22d3ee" stroke-width="1.5" />
      <circle cx="13" cy="13" r="5" fill="#22d3ee" ${ring} />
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
      <circle cx="12" cy="12" r="9" fill="rgba(251,146,60,0.2)" stroke="#fb923c" stroke-width="1.5" />
      <circle cx="12" cy="12" r="3.5" fill="#fb923c" />
    </svg>`,
  });
}

const MapViewportController: React.FC<{
  center: [number, number];
  zoom: number;
}> = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 0.7 });
  }, [map, center, zoom]);
  return null;
};

interface MaritimeMapProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  selectedVesselId?: string | null;
  onSelectVessel?: (vessel: VesselObservation) => void;
}

export const MaritimeMap: React.FC<MaritimeMapProps> = ({
  vessels,
  environmentalAlerts = [],
  center = [2.45, 101.25],
  zoom = 7,
  heightClass = "h-[380px]",
  selectedVesselId = null,
  onSelectVessel,
}) => {
  const envIcon = useMemo(() => createEnvAlertIcon(), []);

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#1a3050] bg-[#071324]">
      <div className={`coastal-dark-tiles w-full ${heightClass}`}>
        <MapContainer
          center={center}
          zoom={zoom}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
        >
          <MapViewportController center={center} zoom={zoom} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {vessels.map((vessel) => (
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
              <Popup minWidth={230}>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-cyan-300">
                      {vessel.id}
                    </span>
                    <SampleDataBadge label="SAMPLE DATA" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      {vessel.vessel_name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {vessel.vessel_type} · Flag: {vessel.flag}
                    </div>
                  </div>
                  <StatusBadge status={vessel.status} />
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-700/70 pt-2 font-mono text-[11px] text-slate-300">
                    <span>MMSI: {vessel.mmsi ?? "N/A"}</span>
                    <span>Spd: {vessel.speed_knots} kn</span>
                    <span>
                      Pos: {vessel.latitude.toFixed(2)}, {vessel.longitude.toFixed(2)}
                    </span>
                    <span>Hdg: {vessel.heading_deg}&deg;</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Source: {vessel.source}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}

          {environmentalAlerts.map((alert) => (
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
                    {alert.coastal_zone} ({alert.estimated_area_km2} km&sup2;)
                  </div>
                  <StatusBadge status={alert.severity} />
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {/* Compact legend overlay */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1a3050] bg-[#081326]/95 px-3.5 py-2 text-[11px] text-slate-300">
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
          {environmentalAlerts.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-400" />
              Env. Sample Flag
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] text-slate-400">
          {vessels.length} sample marker{vessels.length === 1 ? "" : "s"} displayed
        </span>
      </div>
    </div>
  );
};
