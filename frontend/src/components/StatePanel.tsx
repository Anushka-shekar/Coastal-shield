import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface LoadingPanelProps {
  message?: string;
}

export const LoadingPanel: React.FC<LoadingPanelProps> = ({
  message = "Loading sample intelligence feed from FastAPI...",
}) => (
  <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-6 text-center">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-cyan-500/30 border-t-cyan-400" />
    <p className="text-sm text-slate-300">{message}</p>
  </div>
);

interface ErrorPanelProps {
  error: string;
  onRetry?: () => void;
}

export const ErrorPanel: React.FC<ErrorPanelProps> = ({ error, onRetry }) => (
  <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-rose-500/35 bg-rose-950/25 p-5 sm:flex-row sm:items-center">
    <div className="flex items-start gap-3">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
      <div>
        <h3 className="text-sm font-semibold text-rose-200">
          Backend API Unavailable
        </h3>
        <p className="mt-1 text-xs text-rose-200/80">
          {error}. Verify the FastAPI server is running on{" "}
          <code className="rounded bg-rose-950/60 px-1.5 py-0.5 font-mono">
            http://127.0.0.1:8000
          </code>
          .
        </p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/40 bg-rose-900/40 px-3 py-1.5 text-xs font-medium text-rose-100 transition hover:bg-rose-900/70"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry
      </button>
    )}
  </div>
);
