import React from "react";
import { Compass, Clock, MapPin, Radio, Ship } from "lucide-react";
import type { VesselObservation } from "../types";
import { SampleDataBadge } from "./SampleDataBanner";
import { StatusBadge } from "./StatusBadge";

interface VesselDetailPanelProps {
  vessel: VesselObservation | null;
  emptyMessage?: string;
}

export const VesselDetailPanel: React.FC<VesselDetailPanelProps> = ({
  vessel,
  emptyMessage = "Click a vessel marker on the map or select a row from the observation table to inspect details.",
}) => {
  if (!vessel) {
    return (
      <div className="flex min-h-[260px] items-center justify-center rounded-lg border border-[#1a3050] bg-[#0a1628] p-6 text-center text-xs text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  const displayName = vessel.vessel_name?.trim() ? vessel.vessel_name : "Not available";
  const displayMmsi = vessel.mmsi?.trim() ? vessel.mmsi : "Not available";
  const displayImo = vessel.imo?.trim() ? vessel.imo : "Not available";

  return (
    <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162b49] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Ship className="h-4 w-4 text-cyan-400" />
            <span className="font-mono text-xs font-semibold text-cyan-300">
              {vessel.id}
            </span>
            <SampleDataBadge label="SAMPLE DATA" />
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-slate-100">
            {displayName}
          </h2>
          <p className="text-xs text-slate-400">
            {vessel.vessel_type} · Flag: {vessel.flag || "Not available"}
          </p>
        </div>
        <StatusBadge status={vessel.status} />
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Vessel Name</span>
          <div className="mt-1 font-medium text-slate-100">{displayName}</div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Vessel Type</span>
          <div className="mt-1 font-medium text-slate-100">
            {vessel.vessel_type || "Not available"}
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">MMSI</span>
          <div className="mt-1 font-mono font-medium text-slate-100">
            {displayMmsi}
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">IMO Number</span>
          <div className="mt-1 font-mono font-medium text-slate-100">
            {displayImo}
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Latitude &amp; Longitude</span>
          <div className="mt-1 flex items-center gap-1.5 font-mono font-medium text-slate-100">
            <MapPin className="h-3.5 w-3.5 text-cyan-400" />
            {vessel.latitude.toFixed(3)}, {vessel.longitude.toFixed(3)}
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Speed &amp; Heading</span>
          <div className="mt-1 flex items-center gap-1.5 font-mono font-medium text-slate-100">
            <Compass className="h-3.5 w-3.5 text-teal-400" />
            {vessel.speed_knots} kn · {vessel.heading_deg}&deg;
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Observation Source</span>
          <div className="mt-1 flex items-center gap-1.5 font-medium text-slate-100">
            <Radio className="h-3.5 w-3.5 text-cyan-400" />
            {vessel.source}
          </div>
        </div>
        <div className="rounded-md border border-[#162b49] bg-[#081324] p-2.5">
          <span className="text-[11px] text-slate-400">Sample Confidence</span>
          <div className="mt-1 font-mono font-medium text-cyan-300">
            {(vessel.confidence_score * 100).toFixed(0)}% (Sample)
          </div>
        </div>
      </div>

      <div className="rounded-md border border-[#162b49] bg-[#081324] p-3 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Observation Notes (Sample)
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            {vessel.region} · {vessel.macro_region}
          </span>
        </div>
        <p className="leading-relaxed text-slate-300">
          {vessel.notes || "Not available"}
        </p>
        <div className="flex items-center gap-1.5 border-t border-[#142640] pt-2 font-mono text-[11px] text-slate-400">
          <Clock className="h-3.5 w-3.5 text-slate-500" />
          Observed UTC:{" "}
          {new Date(vessel.observed_at).toISOString().replace("T", " ").slice(0, 19)}
        </div>
      </div>
    </div>
  );
};
