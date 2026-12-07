import React from "react";

interface AppLogoProps {
  collapsed?: boolean;
}

export const AppLogo: React.FC<AppLogoProps> = ({ collapsed = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-[#0d1f3a] text-cyan-400">
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2.5L4.5 5.8v5.5c0 5 3.2 9.2 7.5 10.7 4.3-1.5 7.5-5.7 7.5-10.7V5.8L12 2.5z" />
          <path d="M7.5 13.5c1.5-1 3-1 4.5 0s3 1 4.5 0" />
          <circle cx="12" cy="9.2" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold tracking-wide text-slate-100">
              CoastalShield
            </span>
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-cyan-300 border border-cyan-500/25">
              AI
            </span>
          </div>
          <p className="truncate text-[11px] text-slate-400">
            Maritime Command · Phase 1
          </p>
        </div>
      )}
    </div>
  );
};
