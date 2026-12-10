import React, { Suspense, lazy, useState } from "react";
import { Globe, Map as MapIcon } from "lucide-react";
import type {
  AisVesselReport,
  AnomalyRecord,
  CorrelatedSarTarget,
  DataCoverageZone,
  EnvironmentalAlert,
  GeocodedLocation,
  RadarTargetCandidate,
  SatelliteObservation,
  VesselObservation,
} from "../types";
import { GLOBAL_MAP_CENTER, GLOBAL_MAP_ZOOM, MaritimeMap } from "./MaritimeMap";
import { LoadingPanel } from "./StatePanel";

const Globe3D = lazy(() =>
  import("./Globe3D").then((m) => ({ default: m.Globe3D }))
);

export type GeospatialMode = "2d" | "3d";

interface GeospatialViewportProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
  coverageZones?: DataCoverageZone[];
  satelliteObservations?: SatelliteObservation[];
  radarTargets?: RadarTargetCandidate[];
  aisVessels?: AisVesselReport[];
  correlatedTargets?: CorrelatedSarTarget[];
  anomalies?: AnomalyRecord[];
  selectedVesselId?: string | null;
  selectedSatelliteId?: string | null;
  selectedTargetId?: string | null;
  selectedAisMmsi?: string | null;
  selectedCorrelatedId?: string | null;
  selectedAnomalyId?: string | null;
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
  onSelectTarget?: (target: RadarTargetCandidate) => void;
  onSelectAisVessel?: (vessel: AisVesselReport) => void;
  onSelectCorrelatedTarget?: (target: CorrelatedSarTarget) => void;
  onSelectAnomaly?: (anomaly: AnomalyRecord) => void;
  title?: string;
}

export const GeospatialViewport: React.FC<GeospatialViewportProps> = ({
  vessels,
  environmentalAlerts = [],
  coverageZones = [],
  satelliteObservations = [],
  radarTargets = [],
  aisVessels = [],
  correlatedTargets = [],
  anomalies = [],
  selectedVesselId = null,
  selectedSatelliteId = null,
  selectedTargetId = null,
  selectedAisMmsi = null,
  selectedCorrelatedId = null,
  selectedAnomalyId = null,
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
  onSelectTarget,
  onSelectAisVessel,
  onSelectCorrelatedTarget,
  onSelectAnomaly,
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
          radarTargets={radarTargets}
          aisVessels={aisVessels}
          correlatedTargets={correlatedTargets}
          anomalies={anomalies}
          selectedSatelliteId={selectedSatelliteId}
          selectedTargetId={selectedTargetId}
          selectedAisMmsi={selectedAisMmsi}
          selectedCorrelatedId={selectedCorrelatedId}
          selectedAnomalyId={selectedAnomalyId}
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
          onSelectTarget={onSelectTarget}
          onSelectAisVessel={onSelectAisVessel}
          onSelectCorrelatedTarget={onSelectCorrelatedTarget}
          onSelectAnomaly={onSelectAnomaly}
        />
      ) : (
        <Suspense
          fallback={<LoadingPanel message="Loading CesiumJS 3D Earth engine..." />}
        >
          <Globe3D
            vessels={vessels}
            environmentalAlerts={environmentalAlerts}
            satelliteObservations={satelliteObservations}
            radarTargets={radarTargets}
            aisVessels={aisVessels}
            correlatedTargets={correlatedTargets}
            anomalies={anomalies}
            selectedVesselId={selectedVesselId}
            selectedSatelliteId={selectedSatelliteId}
            selectedTargetId={selectedTargetId}
            selectedAisMmsi={selectedAisMmsi}
            selectedCorrelatedId={selectedCorrelatedId}
            selectedAnomalyId={selectedAnomalyId}
            center={center}
            zoom={zoom}
            heightClass={heightClass}
            searchedLocation={searchedLocation}
            showVessels={showVessels}
            showEnvFlags={showEnvFlags}
            onToggleVessels={onToggleVessels}
            onToggleEnvFlags={onToggleEnvFlags}
            onResetView={onResetView}
            onSelectVessel={onSelectVessel}
            onSelectSatellite={onSelectSatellite}
            onSelectTarget={onSelectTarget}
            onSelectAisVessel={onSelectAisVessel}
            onSelectCorrelatedTarget={onSelectCorrelatedTarget}
            onSelectAnomaly={onSelectAnomaly}
            onSwitchTo2D={() => setMode("2d")}
          />
        </Suspense>
      )}
    </div>
  );
};
