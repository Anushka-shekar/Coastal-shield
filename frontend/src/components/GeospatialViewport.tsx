import React, { useState } from "react";
import { Globe, Map as MapIcon } from "lucide-react";
import type {
  DataCoverageZone,
  EnvironmentalAlert,
  GeocodedLocation,
  SatelliteObservation,
  VesselObservation,
} from "../types";
import { Globe3D } from "./Globe3D";
import { GLOBAL_MAP_CENTER, GLOBAL_MAP_ZOOM, MaritimeMap } from "./MaritimeMap";

export type GeospatialMode = "2d" | "3d";

interface GeospatialViewportProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
  coverageZones?: DataCoverageZone[];
  satelliteObservations?: SatelliteObservation[];
  selectedVesselId?: string | null;
  selectedSatelliteId?: string | null;
  searchBbox?: [number, number, number, number] | null;
  focusVessel?: VesselObservation | null;
  focusTrigger?: number;
  searchedLocation?: GeocodedLocation | null;
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  defaultMode?: GeospatialMode;
  showVessels?: boolean;
  showEnvFlags?: boolean;
  showCoverageLayer?: boolean;
  onToggleVessels?: () => void;
  onToggleEnvFlags?: () => void;
  onToggleCoverageLayer?: () => void;
  onResetView?: () => void;
  onSelectVessel?: (vessel: VesselObservation) => void;
  onSelectSatellite?: (obs: SatelliteObservation) => void;
  title?: string;
}

export const GeospatialViewport: React.FC<GeospatialViewportProps> = ({
  vessels,
  environmentalAlerts = [],
  coverageZones = [],
  satelliteObservations = [],
  selectedVesselId = null,
  selectedSatelliteId = null,
  searchBbox = null,
  focusVessel = null,
  focusTrigger = 0,
  searchedLocation = null,
  center = GLOBAL_MAP_CENTER,
  zoom = GLOBAL_MAP_ZOOM,
  heightClass = "h-[450px]",
  defaultMode = "2d",
  showVessels = true,
  showEnvFlags = true,
  showCoverageLayer = false,
  onToggleVessels,
  onToggleEnvFlags,
  onToggleCoverageLayer,
  onResetView,
  onSelectVessel,
  onSelectSatellite,
  title,
}) => {
  const [mode, setMode] = useState<GeospatialMode>(defaultMode);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {title ? (
          <span className="text-xs font-semibold text-slate-200">{title}</span>
        ) : (
          <span />
        )}

        <div
          role="group"
          aria-label="Map Dimension Switcher"
          className="inline-flex rounded-md border border-[#1d365a] bg-[#081324] p-0.5 text-[11px]"
        >
          <button
            type="button"
            onClick={() => setMode("2d")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition ${
              mode === "2d"
                ? "bg-[#112a4d] text-cyan-200 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            2D Map
          </button>
          <button
            type="button"
            onClick={() => setMode("3d")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium transition ${
              mode === "3d"
                ? "bg-[#112a4d] text-teal-200 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            3D Earth
          </button>
        </div>
      </div>

      {mode === "2d" ? (
        <MaritimeMap
          vessels={vessels}
          environmentalAlerts={environmentalAlerts}
          coverageZones={coverageZones}
          satelliteObservations={satelliteObservations}
          selectedSatelliteId={selectedSatelliteId}
          searchBbox={searchBbox}
          center={center}
          zoom={zoom}
          heightClass={heightClass}
          selectedVesselId={selectedVesselId}
          focusVessel={focusVessel}
          focusTrigger={focusTrigger}
          searchedLocation={searchedLocation}
          showVessels={showVessels}
          showEnvFlags={showEnvFlags}
          showCoverageLayer={showCoverageLayer}
          onToggleVessels={onToggleVessels}
          onToggleEnvFlags={onToggleEnvFlags}
          onToggleCoverageLayer={onToggleCoverageLayer}
          onResetView={onResetView}
          onSelectVessel={onSelectVessel}
          onSelectSatellite={onSelectSatellite}
        />
      ) : (
        <Globe3D
          vessels={vessels}
          environmentalAlerts={environmentalAlerts}
          satelliteObservations={satelliteObservations}
          selectedVesselId={selectedVesselId}
          selectedSatelliteId={selectedSatelliteId}
          center={center}
          zoom={zoom}
          heightClass={heightClass}
          searchedLocation={searchedLocation}
          showVessels={showVessels}
          showEnvFlags={showEnvFlags}
          onSelectVessel={onSelectVessel}
          onSelectSatellite={onSelectSatellite}
          onSwitchTo2D={() => setMode("2d")}
        />
      )}
    </div>
  );
};
