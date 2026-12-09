import React, { useState } from "react";
import { Columns, Eye, EyeOff, Image as ImageIcon, Layers } from "lucide-react";
import { API_BASE_URL } from "../services/api";
import type { RadarTargetCandidate, SarProcessingJob } from "../types";

interface SarImageComparisonProps {
  job: SarProcessingJob;
  candidates: RadarTargetCandidate[];
  selectedTargetId: string | null;
  onSelectTarget: (target: RadarTargetCandidate) => void;
}

type ViewerMode = "split" | "processed" | "original";

export const SarImageComparison: React.FC<SarImageComparisonProps> = ({
  job,
  candidates,
  selectedTargetId,
  onSelectTarget,
}) => {
  const [viewerMode, setViewerMode] = useState<ViewerMode>("split");
  const [showBoxes, setShowBoxes] = useState<boolean>(true);
  const [origFailed, setOrigFailed] = useState<boolean>(false);
  const [procFailed, setProcFailed] = useState<boolean>(false);

  const apiOrigin = API_BASE_URL.replace(/\/api$/, "");
  const originalUrl = job.original_image_url
    ? `${apiOrigin}${job.original_image_url}`
    : null;
  const processedUrl = job.processed_image_url
    ? `${apiOrigin}${job.processed_image_url}`
    : null;

  const meta = job.raster_metadata;
  const overviewW = meta?.overview_width ?? candidates[0]?.overview_dimensions?.[0] ?? 1024;
  const overviewH = meta?.overview_height ?? candidates[0]?.overview_dimensions?.[1] ?? 1024;

  const renderSvgOverlay = () => {
    if (!showBoxes || candidates.length === 0) return null;
    return (
      <svg
        viewBox={`0 0 ${overviewW} ${overviewH}`}
        preserveAspectRatio="none"
        className="pointer-events-auto absolute inset-0 h-full w-full"
      >
        {candidates.map((target) => {
          const [minCol, minRow, maxCol, maxRow] = target.pixel_bbox;
          const pad = Math.max(4, Math.round(overviewW * 0.004));
          const x = Math.max(0, minCol - pad);
          const y = Math.max(0, minRow - pad);
          const w = Math.max(10, maxCol - minCol + pad * 2);
          const h = Math.max(10, maxRow - minRow + pad * 2);
          const isSelected = selectedTargetId === target.detection_id;
          return (
            <g
              key={target.detection_id}
              onClick={() => onSelectTarget(target)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill={isSelected ? "rgba(250, 204, 21, 0.22)" : "rgba(250, 204, 21, 0.08)"}
                stroke={isSelected ? "#ffffff" : "#facc15"}
                strokeWidth={Math.max(1.5, overviewW * 0.0022)}
              />
              <text
                x={x}
                y={Math.max(14, y - 4)}
                fill="#fef08a"
                fontSize={Math.max(11, Math.round(overviewW * 0.013))}
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
              >
                {target.detection_id}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <div className="space-y-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              SAR Measurement Raster &amp; CFAR Target Bounding Boxes
            </h3>
          </div>
          {meta && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              {meta.filename} · {meta.polarization} · Full {meta.width}&times;{meta.height} px · Overview{" "}
              {meta.overview_width}&times;{meta.overview_height} px (~{meta.approx_pixel_spacing_m} m/px) · CRS {meta.crs}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <div className="inline-flex rounded-md border border-[#1d365a] bg-[#081324] p-0.5">
            <button
              type="button"
              onClick={() => setViewerMode("split")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
                viewerMode === "split"
                  ? "bg-[#122a4d] text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Columns className="h-3 w-3" />
              Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setViewerMode("processed")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
                viewerMode === "processed"
                  ? "bg-[#122a4d] text-teal-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Processed dB
            </button>
            <button
              type="button"
              onClick={() => setViewerMode("original")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
                viewerMode === "original"
                  ? "bg-[#122a4d] text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Original DN
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-medium transition ${
              showBoxes
                ? "border-yellow-500/45 bg-yellow-950/40 text-yellow-200"
                : "border-[#1d365a] bg-[#081324] text-slate-400"
            }`}
          >
            {showBoxes ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            Boxes ({candidates.length})
          </button>
        </div>
      </div>

      <div
        className={`grid gap-4 ${
          viewerMode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {(viewerMode === "split" || viewerMode === "original") && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-medium text-slate-200">
                Original GRD Amplitude (1%–99% Stretch)
              </span>
              <span className="font-mono text-[10px]">
                {meta?.retrieval_method ?? "GRD TIFF"}
              </span>
            </div>
            <div className="relative overflow-hidden rounded-md border border-[#183052] bg-[#040a14]">
              {originalUrl && !origFailed ? (
                <img
                  src={originalUrl}
                  alt={`Original GRD amplitude for ${job.scene_id}`}
                  onError={() => setOrigFailed(true)}
                  className="block w-full h-auto"
                />
              ) : (
                <div className="flex h-56 flex-col items-center justify-center gap-1.5 text-xs text-slate-500">
                  <ImageIcon className="h-5 w-5" />
                  <span>Original raster preview unavailable</span>
                </div>
              )}
            </div>
          </div>
        )}

        {(viewerMode === "split" || viewerMode === "processed") && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-medium text-teal-200">
                Processed dB Backscatter + Land Mask + CFAR Candidates
              </span>
              <span className="font-mono text-[10px] text-yellow-300">
                {candidates.length} candidate{candidates.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="relative overflow-hidden rounded-md border border-[#183052] bg-[#040a14]">
              {processedUrl && !procFailed ? (
                <div className="relative w-full">
                  <img
                    src={processedUrl}
                    alt={`Processed SAR dB image with CFAR bounding boxes for ${job.scene_id}`}
                    onError={() => setProcFailed(true)}
                    className="block w-full h-auto"
                  />
                  {renderSvgOverlay()}
                </div>
              ) : (
                <div className="flex h-56 flex-col items-center justify-center gap-1.5 text-xs text-slate-500">
                  <ImageIcon className="h-5 w-5" />
                  <span>Processed raster preview unavailable</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
