import React from "react";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { SampleDataBadge } from "./SampleDataBanner";

interface StatCardProps {
  label: string;
  value: string;
  deltaLabel: string;
  tone: string;
  icon: LucideIcon;
  dataLabel?: string;
  index?: number;
}

const TONE_CLASSES: Record<string, string> = {
  cyan: "text-cyan-400 border-cyan-500/25 bg-cyan-500/10",
  amber: "text-amber-400 border-amber-500/25 bg-amber-500/10",
  teal: "text-teal-400 border-teal-500/25 bg-teal-500/10",
  rose: "text-rose-400 border-rose-500/25 bg-rose-500/10",
};

const ACCENT_BAR: Record<string, string> = {
  cyan: "bg-cyan-400/70",
  amber: "bg-amber-400/70",
  teal: "bg-teal-400/70",
  rose: "bg-rose-400/70",
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  deltaLabel,
  tone,
  icon: Icon,
  dataLabel = "SAMPLE DATA",
  index = 0,
}) => {
  const iconStyle = TONE_CLASSES[tone] ?? TONE_CLASSES.cyan;
  const barStyle = ACCENT_BAR[tone] ?? ACCENT_BAR.cyan;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: index * 0.04 }}
      className="group relative overflow-hidden rounded-lg border border-[#1a3154] bg-[#091527]/95 p-4 transition-colors hover:border-[#2a4f82]"
    >
      <div className={`absolute inset-x-0 top-0 h-[2px] ${barStyle}`} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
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
    </motion.div>
  );
};
