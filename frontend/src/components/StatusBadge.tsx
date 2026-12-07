import React from "react";

interface StatusBadgeProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  // Vessel statuses
  "AIS Correlated": "border-cyan-500/30 bg-cyan-950/60 text-cyan-300",
  "Uncorrelated / Dark": "border-rose-500/35 bg-rose-950/60 text-rose-300",
  "Under Investigation": "border-amber-500/35 bg-amber-950/60 text-amber-300",
  "Anchored / Nominal": "border-teal-500/30 bg-teal-950/60 text-teal-300",

  // Investigation statuses
  Open: "border-rose-500/35 bg-rose-950/60 text-rose-300",
  "In Review": "border-amber-500/35 bg-amber-950/60 text-amber-300",
  "Pending Evidence": "border-sky-500/35 bg-sky-950/60 text-sky-300",
  "Closed - Verified": "border-teal-500/30 bg-teal-950/60 text-teal-300",

  // Severities
  Critical: "border-rose-500/40 bg-rose-950/70 text-rose-200",
  High: "border-amber-500/40 bg-amber-950/70 text-amber-200",
  Moderate: "border-sky-500/35 bg-sky-950/60 text-sky-300",
  Low: "border-slate-500/35 bg-slate-800/70 text-slate-300",
  Advisory: "border-teal-500/30 bg-teal-950/60 text-teal-300",

  // Environmental alert statuses
  "Active Sample Alert": "border-rose-500/35 bg-rose-950/60 text-rose-300",
  Monitoring: "border-amber-500/35 bg-amber-950/60 text-amber-300",
  "Resolved (Sample)": "border-teal-500/30 bg-teal-950/60 text-teal-300",

  // Indicator / Report / Agent statuses
  Warning: "border-amber-500/35 bg-amber-950/60 text-amber-300",
  Nominal: "border-teal-500/30 bg-teal-950/60 text-teal-300",
  "Sample Draft": "border-amber-500/35 bg-amber-950/60 text-amber-300",
  "Sample Approved": "border-teal-500/30 bg-teal-950/60 text-teal-300",
  "Archived Sample": "border-slate-500/35 bg-slate-800/70 text-slate-300",
  "Inactive — Phase 2+": "border-slate-600/50 bg-slate-900 text-slate-400",
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const classes =
    STYLE_MAP[status] ?? "border-slate-600/40 bg-slate-800/80 text-slate-300";

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium ${classes}`}
    >
      {status}
    </span>
  );
};
