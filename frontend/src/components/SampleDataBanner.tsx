import React from "react";
import { Database } from "lucide-react";

interface SampleDataBannerProps {
  label?: "DEMO DATA" | "SAMPLE DATA";
  compact?: boolean;
  notice?: string;
}

export const SampleDataBadge: React.FC<{ label?: string }> = ({
  label = "SAMPLE DATA",
}) => (
  <span className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-950/50 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-cyan-300">
    <Database className="h-2.5 w-2.5" />
    {label}
  </span>
);

export const SampleDataBanner: React.FC<SampleDataBannerProps> = ({
  label = "DEMO DATA",
  compact = false,
  notice,
}) => {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/25 bg-[#09182e] ${
        compact ? "px-3 py-2 text-xs" : "px-4 py-2.5 text-xs"
      }`}
    >
      <div className="flex items-center gap-2.5 text-slate-300">
        <SampleDataBadge label={label} />
        <span>
          {notice ||
            "Phase 1 Foundation Mode: Displaying static sample maritime & environmental data. Live satellite, AIS, and AI agents are not connected."}
        </span>
      </div>
      <span className="font-mono text-[11px] text-teal-300/90">
        SIMULATED / NON-OPERATIONAL
      </span>
    </div>
  );
};
