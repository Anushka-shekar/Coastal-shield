import React, { useEffect, useRef, useState } from "react";
import * as Cesium from "cesium";
import { AlertTriangle, Crosshair, Globe, Info } from "lucide-react";
import type {
  EnvironmentalAlert,
  GeocodedLocation,
  SatelliteObservation,
  VesselObservation,
  VesselStatus,
} from "../types";

interface Globe3DProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
  satelliteObservations?: SatelliteObservation[];
  selectedVesselId?: string | null;
  selectedSatelliteId?: string | null;
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  searchedLocation?: GeocodedLocation | null;
  showVessels?: boolean;
  showEnvFlags?: boolean;
  onSelectVessel?: (vessel: VesselObservation) => void;
  onSelectSatellite?: (obs: SatelliteObservation) => void;
  onSwitchTo2D?: () => void;
}

const STATUS_COLOR_MAP: Record<VesselStatus, string> = {
  "AIS Correlated": "#22d3ee",
  "Uncorrelated / Dark": "#f43f5e",
  "Under Investigation": "#f59e0b",
  "Anchored / Nominal": "#14b8a6",
};

function zoomToAltitudeMeters(zoom: number): number {
  if (zoom <= 2) return 14_500_000;
  if (zoom <= 3) return 9_000_000;
  if (zoom <= 4) return 5_500_000;
  if (zoom <= 5) return 3_200_000;
  if (zoom <= 6) return 1_800_000;
  if (zoom <= 7) return 950_000;
  return 550_000;
}

function extractOuterDegrees(obs: SatelliteObservation): number[] {
  const geom = obs.geometry;
  if (geom && Array.isArray(geom.coordinates)) {
    if (geom.type === "Polygon") {
      const rings = geom.coordinates as number[][][];
      if (Array.isArray(rings[0]) && rings[0].length >= 3) {
        return rings[0].flatMap(([lon, lat]) => [lon, lat]);
      }
    }
    if (geom.type === "MultiPolygon") {
      const polys = geom.coordinates as number[][][][];
      if (Array.isArray(polys[0]?.[0]) && polys[0][0].length >= 3) {
        return polys[0][0].flatMap(([lon, lat]) => [lon, lat]);
      }
    }
  }
  if (obs.bbox.length === 4) {
    const [w, s, e, n] = obs.bbox;
    return [w, s, e, s, e, n, w, n, w, s];
  }
  return [];
}

export const Globe3D: React.FC<Globe3DProps> = ({
  vessels,
  environmentalAlerts = [],
  satelliteObservations = [],
  selectedVesselId = null,
  selectedSatelliteId = null,
  center = [18, 12],
  zoom = 2,
  heightClass = "h-[460px]",
  searchedLocation = null,
  showVessels = true,
  showEnvFlags = true,
  onSelectVessel,
  onSelectSatellite,
  onSwitchTo2D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const vesselLookupRef = useRef<Map<string, VesselObservation>>(new Map());
  const satLookupRef = useRef<Map<string, SatelliteObservation>>(new Map());
  const onSelectVesselRef = useRef(onSelectVessel);
  const onSelectSatelliteRef = useRef(onSelectSatellite);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [viewerReady, setViewerReady] = useState(false);

  onSelectVesselRef.current = onSelectVessel;
  onSelectSatelliteRef.current = onSelectSatellite;

  // Initialize Cesium Viewer once without requiring a Cesium Ion token
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let viewer: Cesium.Viewer | null = null;
    let handler: Cesium.ScreenSpaceEventHandler | null = null;

    try {
      const osmProvider = new Cesium.OpenStreetMapImageryProvider({
        url: "https://tile.openstreetmap.org/",
      });
      const baseLayer = new Cesium.ImageryLayer(osmProvider);
      baseLayer.brightness = 0.48;
      baseLayer.contrast = 1.18;
      baseLayer.saturation = 0.55;
      baseLayer.gamma = 0.85;

      viewer = new Cesium.Viewer(container, {
        baseLayer,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        timeline: false,
        animation: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
        creditContainer: document.createElement("div"),
      });

      viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#040b16");
      viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#071528");
      viewer.scene.globe.enableLighting = false;
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.hueShift = -0.04;
        viewer.scene.skyAtmosphere.brightnessShift = -0.25;
      }

      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(
          center[1],
          center[0],
          zoomToAltitudeMeters(zoom)
        ),
      });

      handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(
        (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
          if (!viewer) return;
          const picked = viewer.scene.pick(movement.position);
          if (Cesium.defined(picked) && picked.id && typeof picked.id.id === "string") {
            const entityId = picked.id.id as string;
            if (entityId.startsWith("vessel:")) {
              const v = vesselLookupRef.current.get(entityId.replace("vessel:", ""));
              if (v) onSelectVesselRef.current?.(v);
            } else if (entityId.startsWith("sat:") || entityId.startsWith("satpin:")) {
              const sId = entityId.replace(/^sat(pin)?:/, "");
              const sat = satLookupRef.current.get(sId);
              if (sat) onSelectSatelliteRef.current?.(sat);
            }
          }
        },
        Cesium.ScreenSpaceEventType.LEFT_CLICK
      );

      viewerRef.current = viewer;
      setViewerReady(true);
      setWebglError(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "WebGL 3D globe initialization failed on this device.";
      setWebglError(msg);
      setViewerReady(false);
    }

    return () => {
      handler?.destroy();
      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy();
      }
      viewerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly camera when center/zoom props change
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !viewerReady) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        center[1],
        center[0],
        zoomToAltitudeMeters(zoom)
      ),
      duration: 0.9,
    });
  }, [center, zoom, viewerReady]);

  // Fly camera to searched location
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !viewerReady || !searchedLocation) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        searchedLocation.longitude,
        searchedLocation.latitude,
        zoomToAltitudeMeters(searchedLocation.zoom)
      ),
      duration: 0.9,
    });
  }, [searchedLocation, viewerReady]);

  // Sync vessels, satellite footprints, environmental alerts & location pin entities
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !viewerReady) return;

    viewer.entities.removeAll();
    vesselLookupRef.current.clear();
    satLookupRef.current.clear();

    // Satellite scene footprints & clickable center markers
    for (const obs of satelliteObservations) {
      satLookupRef.current.set(obs.id, obs);
      const isSelected = selectedSatelliteId === obs.id;
      const degrees = extractOuterDegrees(obs);
      if (degrees.length >= 6) {
        viewer.entities.add({
          id: `sat:${obs.id}`,
          name: obs.id,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(degrees),
            material: Cesium.Color.fromCssColorString(
              isSelected ? "#22d3ee" : "#14b8a6"
            ).withAlpha(isSelected ? 0.28 : 0.12),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString(
              isSelected ? "#67e8f9" : "#2dd4bf"
            ),
            outlineWidth: isSelected ? 2.5 : 1.5,
          },
        });
      }

      if (obs.bbox.length === 4) {
        const [w, s, e, n] = obs.bbox;
        viewer.entities.add({
          id: `satpin:${obs.id}`,
          position: Cesium.Cartesian3.fromDegrees((w + e) / 2, (s + n) / 2),
          point: {
            pixelSize: isSelected ? 11 : 8,
            color: Cesium.Color.fromCssColorString(isSelected ? "#22d3ee" : "#14b8a6"),
            outlineColor: Cesium.Color.fromCssColorString("#060d18"),
            outlineWidth: 2,
          },
          label: {
            text: obs.mission,
            font: "11px JetBrains Mono, monospace",
            fillColor: Cesium.Color.fromCssColorString("#99f6e4"),
            showBackground: true,
            backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.75),
            pixelOffset: new Cesium.Cartesian2(0, -14),
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6_000_000),
          },
        });
      }
    }

    // Vessel markers
    if (showVessels) {
      for (const vessel of vessels) {
        vesselLookupRef.current.set(vessel.id, vessel);
        const isSelected = selectedVesselId === vessel.id;
        const hex = STATUS_COLOR_MAP[vessel.status] ?? "#22d3ee";

        viewer.entities.add({
          id: `vessel:${vessel.id}`,
          name: vessel.vessel_name ?? vessel.id,
          position: Cesium.Cartesian3.fromDegrees(vessel.longitude, vessel.latitude),
          point: {
            pixelSize: isSelected ? 13 : 9,
            color: Cesium.Color.fromCssColorString(hex),
            outlineColor: Cesium.Color.fromCssColorString(
              isSelected ? "#ffffff" : "#060d18"
            ),
            outlineWidth: isSelected ? 2.5 : 1.5,
          },
          label: {
            text: `${vessel.id}${vessel.vessel_name ? ` · ${vessel.vessel_name}` : ""}`,
            font: "11px Inter, sans-serif",
            fillColor: Cesium.Color.fromCssColorString("#e2e8f0"),
            showBackground: true,
            backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.8),
            pixelOffset: new Cesium.Cartesian2(0, -15),
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 4_500_000),
          },
        });
      }
    }

    // Environmental sample flags
    if (showEnvFlags) {
      for (const alert of environmentalAlerts) {
        viewer.entities.add({
          id: `env:${alert.id}`,
          position: Cesium.Cartesian3.fromDegrees(alert.longitude, alert.latitude),
          point: {
            pixelSize: 8,
            color: Cesium.Color.fromCssColorString("#fb923c"),
            outlineColor: Cesium.Color.fromCssColorString("#060d18"),
            outlineWidth: 1.5,
          },
        });
      }
    }

    // Searched location pin
    if (searchedLocation) {
      viewer.entities.add({
        id: "search:pin",
        position: Cesium.Cartesian3.fromDegrees(
          searchedLocation.longitude,
          searchedLocation.latitude
        ),
        point: {
          pixelSize: 12,
          color: Cesium.Color.fromCssColorString("#38bdf8"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        label: {
          text: searchedLocation.name,
          font: "11px Inter, sans-serif",
          fillColor: Cesium.Color.fromCssColorString("#bae6fd"),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.85),
          pixelOffset: new Cesium.Cartesian2(0, -16),
        },
      });
    }
  }, [
    vessels,
    environmentalAlerts,
    satelliteObservations,
    selectedVesselId,
    selectedSatelliteId,
    searchedLocation,
    showVessels,
    showEnvFlags,
    viewerReady,
  ]);

  const handleResetGlobe = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(12, 18, 14_500_000),
      duration: 0.9,
    });
  };

  const handleFitAllEntities = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    void viewer.flyTo(viewer.entities, { duration: 0.9 });
  };

  if (webglError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-rose-500/35 bg-[#081324] p-6 text-center text-xs">
        <AlertTriangle className="h-6 w-6 text-rose-400" />
        <div className="font-semibold text-rose-200">
          3D Globe Unavailable in Current Browser Context
        </div>
        <p className="max-w-md text-slate-400">{webglError}</p>
        {onSwitchTo2D && (
          <button
            type="button"
            onClick={onSwitchTo2D}
            className="rounded border border-cyan-500/40 bg-cyan-950/50 px-3 py-1.5 font-medium text-cyan-200 hover:bg-cyan-900/50"
          >
            Switch to 2D Leaflet Map
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#1a3050] bg-[#040b16]">
      {/* 3D Globe Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#162b49] bg-[#081326] px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetGlobe}
            className="inline-flex items-center gap-1 rounded border border-[#1d365a] bg-[#0d1f3a] px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <Globe className="h-3 w-3 text-cyan-400" />
            Reset 3D Earth
          </button>
          <button
            type="button"
            onClick={handleFitAllEntities}
            className="inline-flex items-center gap-1 rounded border border-[#1d365a] bg-[#0d1f3a] px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <Crosshair className="h-3 w-3 text-teal-400" />
            Fit Visible Objects
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-teal-300/90">
          <Info className="h-3 w-3" />
          CesiumJS WebGL · OpenStreetMap Basemap (No Ion Token Required)
        </span>
      </div>

      {/* Cesium Canvas */}
      <div className={`relative w-full ${heightClass}`}>
        <div ref={containerRef} className="h-full w-full" />
        {!viewerReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#040b16]/85 text-xs text-slate-300">
            Initializing CesiumJS 3D Earth...
          </div>
        )}
      </div>

      {/* Attribution Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1a3050] bg-[#081326]/95 px-3.5 py-2 text-[10px] text-slate-400">
        <span>
          Drag to rotate · Scroll to zoom · Right-drag to tilt · Click markers or Sentinel-1 footprints to inspect
        </span>
        <span className="font-mono">
          &copy; OpenStreetMap contributors · CesiumJS
        </span>
      </div>
    </div>
  );
};
