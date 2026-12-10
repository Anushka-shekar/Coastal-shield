import React, { useEffect, useRef, useState } from "react";
import * as Cesium from "cesium";
import { AlertTriangle, Compass, Crosshair, Globe, Info } from "lucide-react";
import type {
  AisVesselReport,
  AnomalyRecord,
  AnomalySeverityLevel,
  CorrelatedSarTarget,
  CorrelationStatus,
  EnvironmentalAlert,
  GeocodedLocation,
  RadarTargetCandidate,
  SatelliteObservation,
  VesselObservation,
  VesselStatus,
} from "../types";

const CORR_HEX_MAP: Record<CorrelationStatus, string> = {
  MATCHED: "#10b981",
  UNMATCHED_WITH_AIS_COVERAGE: "#f43f5e",
  AMBIGUOUS: "#f59e0b",
  INSUFFICIENT_DATA: "#94a3b8",
  PROVIDER_COVERAGE_MISMATCH: "#a855f7",
  AIS_DATA_UNAVAILABLE: "#64748b",
};

const ANOMALY_HEX_MAP: Record<AnomalySeverityLevel, string> = {
  HIGH: "#f43f5e",
  MEDIUM: "#f59e0b",
  LOW: "#38bdf8",
};

interface OceanRegionBoundary {
  id: string;
  name: string;
  bounds: [number, number, number, number]; // [west, south, east, north]
  color: string;
}

const OCEAN_REGION_BOUNDARIES: OceanRegionBoundary[] = [
  { id: "bnd-indian", name: "Indian Ocean Basin", bounds: [20, -45, 115, 25], color: "#0ea5e9" },
  { id: "bnd-atlantic", name: "Atlantic Ocean Basin", bounds: [-75, -50, 15, 65], color: "#38bdf8" },
  { id: "bnd-pacific-w", name: "Western Pacific", bounds: [110, -45, 179, 55], color: "#14b8a6" },
  { id: "bnd-pacific-e", name: "Eastern Pacific", bounds: [-179, -45, -80, 58], color: "#14b8a6" },
  { id: "bnd-med", name: "Mediterranean Sea", bounds: [-6, 30, 36, 46], color: "#22d3ee" },
  { id: "bnd-arctic", name: "Arctic Maritime Sector", bounds: [-30, 66, 90, 84], color: "#67e8f9" },
  { id: "bnd-malacca", name: "Strait of Malacca", bounds: [99, 0.5, 104.5, 5.5], color: "#f59e0b" },
];

interface Globe3DProps {
  vessels: VesselObservation[];
  environmentalAlerts?: EnvironmentalAlert[];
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
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  searchedLocation?: GeocodedLocation | null;
  showVessels?: boolean;
  showEnvFlags?: boolean;
  onToggleVessels?: () => void;
  onToggleEnvFlags?: () => void;
  onResetView?: () => void;
  onSelectVessel?: (vessel: VesselObservation) => void;
  onSelectSatellite?: (obs: SatelliteObservation) => void;
  onSelectTarget?: (target: RadarTargetCandidate) => void;
  onSelectAisVessel?: (vessel: AisVesselReport) => void;
  onSelectCorrelatedTarget?: (target: CorrelatedSarTarget) => void;
  onSelectAnomaly?: (anomaly: AnomalyRecord) => void;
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
  center = [18, 12],
  zoom = 2,
  heightClass = "h-[460px]",
  searchedLocation = null,
  showVessels = true,
  showEnvFlags = true,
  onToggleVessels,
  onToggleEnvFlags,
  onResetView,
  onSelectVessel,
  onSelectSatellite,
  onSelectTarget,
  onSelectAisVessel,
  onSelectCorrelatedTarget,
  onSelectAnomaly,
  onSwitchTo2D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const vesselLookupRef = useRef<Map<string, VesselObservation>>(new Map());
  const satLookupRef = useRef<Map<string, SatelliteObservation>>(new Map());
  const targetLookupRef = useRef<Map<string, RadarTargetCandidate>>(new Map());
  const aisLookupRef = useRef<Map<string, AisVesselReport>>(new Map());
  const corrLookupRef = useRef<Map<string, CorrelatedSarTarget>>(new Map());
  const anomalyLookupRef = useRef<Map<string, AnomalyRecord>>(new Map());
  const onSelectVesselRef = useRef(onSelectVessel);
  const onSelectSatelliteRef = useRef(onSelectSatellite);
  const onSelectTargetRef = useRef(onSelectTarget);
  const onSelectAisRef = useRef(onSelectAisVessel);
  const onSelectCorrRef = useRef(onSelectCorrelatedTarget);
  const onSelectAnomalyRef = useRef(onSelectAnomaly);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [showOceanBoundaries, setShowOceanBoundaries] = useState(true);

  onSelectVesselRef.current = onSelectVessel;
  onSelectSatelliteRef.current = onSelectSatellite;
  onSelectTargetRef.current = onSelectTarget;
  onSelectAisRef.current = onSelectAisVessel;
  onSelectCorrRef.current = onSelectCorrelatedTarget;
  onSelectAnomalyRef.current = onSelectAnomaly;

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
            } else if (entityId.startsWith("target:")) {
              const tId = entityId.replace("target:", "");
              const target = targetLookupRef.current.get(tId);
              if (target) onSelectTargetRef.current?.(target);
            } else if (entityId.startsWith("ais:")) {
              const mmsiKey = entityId.slice(4);
              const ais = aisLookupRef.current.get(mmsiKey);
              if (ais) onSelectAisRef.current?.(ais);
            } else if (entityId.startsWith("corr:")) {
              const cId = entityId.replace("corr:", "");
              const corr = corrLookupRef.current.get(cId);
              if (corr) onSelectCorrRef.current?.(corr);
            } else if (entityId.startsWith("anom:")) {
              const aId = entityId.replace("anom:", "");
              const anom = anomalyLookupRef.current.get(aId);
              if (anom) onSelectAnomalyRef.current?.(anom);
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

  // Sync ocean boundaries, vessels, satellite footprints, environmental alerts & location pin
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !viewerReady) return;

    viewer.entities.removeAll();
    vesselLookupRef.current.clear();
    satLookupRef.current.clear();
    targetLookupRef.current.clear();
    aisLookupRef.current.clear();
    corrLookupRef.current.clear();
    anomalyLookupRef.current.clear();

    // Maritime Region & Ocean Boundaries
    if (showOceanBoundaries) {
      for (const bnd of OCEAN_REGION_BOUNDARIES) {
        const [w, s, e, n] = bnd.bounds;
        viewer.entities.add({
          id: bnd.id,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray([w, s, e, s, e, n, w, n, w, s]),
            width: 1.2,
            material: new Cesium.PolylineDashMaterialProperty({
              color: Cesium.Color.fromCssColorString(bnd.color).withAlpha(0.38),
              dashLength: 14,
            }),
          },
          position: Cesium.Cartesian3.fromDegrees((w + e) / 2, (s + n) / 2),
          label: {
            text: bnd.name.toUpperCase(),
            font: "10px JetBrains Mono, monospace",
            fillColor: Cesium.Color.fromCssColorString(bnd.color).withAlpha(0.72),
            style: Cesium.LabelStyle.FILL,
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(4_000_000, 22_000_000),
          },
        });
      }
    }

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

    // Radar Target Candidates (CFAR SAR detections)
    for (const target of radarTargets) {
      targetLookupRef.current.set(target.detection_id, target);
      const isSelected = selectedTargetId === target.detection_id;
      viewer.entities.add({
        id: `target:${target.detection_id}`,
        name: target.detection_id,
        position: Cesium.Cartesian3.fromDegrees(target.longitude, target.latitude),
        point: {
          pixelSize: isSelected ? 13 : 9,
          color: Cesium.Color.fromCssColorString("#fde047"),
          outlineColor: Cesium.Color.fromCssColorString(
            isSelected ? "#ffffff" : "#ca8a04"
          ),
          outlineWidth: isSelected ? 2.5 : 1.5,
        },
        label: {
          text: `${target.detection_id} (${target.snr_sigma}σ)`,
          font: "10px JetBrains Mono, monospace",
          fillColor: Cesium.Color.fromCssColorString("#fef08a"),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#1c1917").withAlpha(0.8),
          pixelOffset: new Cesium.Cartesian2(0, -15),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3_500_000),
        },
      });
    }

    // Live AIS Vessel Broadcasts (sky-blue circles)
    aisVessels.forEach((v, idx) => {
      const entityKey = `${v.mmsi}:${v.ais_timestamp}:${idx}`;
      aisLookupRef.current.set(entityKey, v);
      const isSel = selectedAisMmsi === v.mmsi;
      viewer.entities.add({
        id: `ais:${entityKey}`,
        position: Cesium.Cartesian3.fromDegrees(v.longitude, v.latitude),
        point: {
          pixelSize: isSel ? 12 : 8,
          color: Cesium.Color.fromCssColorString("#0ea5e9"),
          outlineColor: Cesium.Color.fromCssColorString(isSel ? "#ffffff" : "#bae6fd"),
          outlineWidth: isSel ? 2.5 : 1.3,
        },
        label: {
          text: `AIS · ${v.vessel_name ?? v.mmsi}`,
          font: "10px Inter, sans-serif",
          fillColor: Cesium.Color.fromCssColorString("#bae6fd"),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.8),
          pixelOffset: new Cesium.Cartesian2(0, -14),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2_500_000),
        },
      });
    });

    // Correlated SAR Targets + Match Link Polylines
    for (const ct of correlatedTargets) {
      corrLookupRef.current.set(ct.detection_id, ct);
      const isSel = selectedCorrelatedId === ct.detection_id;
      const colorHex = CORR_HEX_MAP[ct.status] ?? "#facc15";
      const top = ct.candidate_matches[0];
      if (top && (ct.status === "MATCHED" || ct.status === "AMBIGUOUS")) {
        viewer.entities.add({
          id: `corrlink:${ct.detection_id}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray([
              ct.sar_longitude,
              ct.sar_latitude,
              top.ais_longitude,
              top.ais_latitude,
            ]),
            width: 1.8,
            material: new Cesium.PolylineDashMaterialProperty({
              color: Cesium.Color.fromCssColorString(colorHex).withAlpha(0.85),
              dashLength: 10,
            }),
          },
        });
      }
      viewer.entities.add({
        id: `corr:${ct.detection_id}`,
        position: Cesium.Cartesian3.fromDegrees(ct.sar_longitude, ct.sar_latitude),
        point: {
          pixelSize: isSel ? 13 : 9,
          color: Cesium.Color.fromCssColorString(colorHex),
          outlineColor: Cesium.Color.fromCssColorString(isSel ? "#ffffff" : "#060d18"),
          outlineWidth: isSel ? 2.5 : 1.5,
        },
        label: {
          text: `${ct.detection_id} · ${ct.status}`,
          font: "10px JetBrains Mono, monospace",
          fillColor: Cesium.Color.fromCssColorString(colorHex),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.82),
          pixelOffset: new Cesium.Cartesian2(0, 14),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3_000_000),
        },
      });
    }

    // Phase 6 Maritime Anomalies
    for (const anom of anomalies) {
      anomalyLookupRef.current.set(anom.anomaly_id, anom);
      const isSel = selectedAnomalyId === anom.anomaly_id;
      const colorHex = ANOMALY_HEX_MAP[anom.severity] ?? "#f59e0b";
      viewer.entities.add({
        id: `anom:${anom.anomaly_id}`,
        position: Cesium.Cartesian3.fromDegrees(anom.longitude, anom.latitude),
        point: {
          pixelSize: isSel ? 14 : 10,
          color: Cesium.Color.fromCssColorString(colorHex),
          outlineColor: Cesium.Color.fromCssColorString(isSel ? "#ffffff" : "#060d18"),
          outlineWidth: isSel ? 2.5 : 1.5,
        },
        label: {
          text: `${anom.category} (${anom.severity})`,
          font: "10px JetBrains Mono, monospace",
          fillColor: Cesium.Color.fromCssColorString(colorHex),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#071528").withAlpha(0.85),
          pixelOffset: new Cesium.Cartesian2(0, -16),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3_500_000),
        },
      });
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
    radarTargets,
    aisVessels,
    correlatedTargets,
    anomalies,
    selectedVesselId,
    selectedSatelliteId,
    selectedTargetId,
    selectedAisMmsi,
    selectedCorrelatedId,
    selectedAnomalyId,
    searchedLocation,
    showVessels,
    showEnvFlags,
    showOceanBoundaries,
    viewerReady,
  ]);

  const handleResetGlobe = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(12, 18, 14_500_000),
      duration: 0.9,
    });
    onResetView?.();
  };

  const handleFitAllEntities = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const focusTargets = viewer.entities.values.filter(
      (ent) => typeof ent.id === "string" && !ent.id.startsWith("bnd-")
    );
    if (focusTargets.length > 0) {
      void viewer.flyTo(focusTargets, { duration: 0.9 });
    } else {
      handleResetGlobe();
    }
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

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOceanBoundaries((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium transition ${
              showOceanBoundaries
                ? "border-sky-500/40 bg-sky-950/45 text-sky-200"
                : "border-[#1d365a] bg-[#0a1628] text-slate-400"
            }`}
          >
            <Compass className="h-3 w-3" />
            Ocean Regions
          </button>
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
        </div>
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
          Drag to rotate · Scroll to zoom · Right-drag to tilt · Click vessel pins or Sentinel-1 footprints to inspect
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-teal-300/90">
          <Info className="h-3 w-3" />
          CesiumJS + OpenStreetMap (No Ion Token)
        </span>
      </div>
    </div>
  );
};
