import React from "react";
import type { LucideIcon } from "lucide-react";
import { SampleDataBadge } from "./SampleDataBanner";

interface StatCardProps {
  label: string;
  value: string;
  deltaLabel: string;
  tone: string;
  icon: LucideIcon;
  dataLabel?: string;
}

const TONE_CLASSES: Record<string, string> = {
  cyan: "text-cyan-400 border-cyan-500/25 bg-cyan-500/10",
  amber: "text-amber-400 border-amber-500/25 bg-amber-500/10",
  teal: "text-teal-400 border-teal-500/25 bg-teal-500/10",
  rose: "text-rose-400 border-rose-500/25 bg-rose-500/10",
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  deltaLabel,
  tone,
  icon: Icon,
  dataLabel = "SAMPLE DATA",
}) => {
  const iconStyle = TONE_CLASSES[tone] ?? TONE_CLASSES.cyan;

  return (
    <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 transition-colors hover:border-[#25446f]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div className={`rounded-md border p-1.5 ${iconStyle}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="font-mono text-2xl font-semibold tracking-tight text-slate-100 tabular-nums">
          {value}
        </span>
        <SampleDataBadge label={dataLabel} />
      </div>
      <p className="mt-2 text-xs text-slate-400">{deltaLabel}</p>
    </div>
  );
};
