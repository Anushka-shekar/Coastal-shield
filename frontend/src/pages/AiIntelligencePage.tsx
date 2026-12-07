import React from "react";
import {
  Bot,
  Cpu,
  Eye,
  FileCheck2,
  GitBranch,
  Lock,
  Radio,
  Waves,
} from "lucide-react";
import { SampleDataBanner } from "../components/SampleDataBanner";
import { StatusBadge } from "../components/StatusBadge";

interface PlannedAgent {
  id: string;
  role: string;
  phase: string;
  status: string;
  icon: React.ComponentType<{ className?: string }>;
  responsibility: string;
  plannedInputs: string[];
  plannedOutputs: string[];
}

const PLANNED_AGENTS: PlannedAgent[] = [
  {
    id: "AGT-SAT",
    role: "Satellite Imagery Analyst Agent",
    phase: "Planned · Phase 2",
    status: "Inactive — Phase 2+",
    icon: Eye,
    responsibility:
      "Inspects SAR and optical Earth Observation tiles to extract vessel bounding boxes, wakes, and surface film signatures.",
    plannedInputs: ["Sentinel-1 SAR scenes", "Optical EO bands", "Coastal masks"],
    plannedOutputs: ["Georeferenced detections", "Confidence scores"],
  },
  {
    id: "AGT-AIS",
    role: "AIS Correlation Agent",
    phase: "Planned · Phase 2",
    status: "Inactive — Phase 2+",
    icon: Radio,
    responsibility:
      "Matches satellite surface detections against historical and streaming AIS tracks to surface dark or spoofing vessels.",
    plannedInputs: ["AIS trajectory windows", "SAR target coordinates"],
    plannedOutputs: ["Correlation score", "AIS gap flags"],
  },
  {
    id: "AGT-ANM",
    role: "Maritime Anomaly Detection Agent",
    phase: "Planned · Phase 3",
    status: "Inactive — Phase 2+",
    icon: GitBranch,
    responsibility:
      "Evaluates loitering, rendezvous transfers, protected-zone intrusions, and route deviations using PostGIS spatial rules.",
    plannedInputs: ["Correlated tracks", "PostGIS geofences", "Speed/heading history"],
    plannedOutputs: ["Anomaly classifications", "Severity rating"],
  },
  {
    id: "AGT-ENV",
    role: "Coastal Environmental Impact Agent",
    phase: "Planned · Phase 3",
    status: "Inactive — Phase 2+",
    icon: Waves,
    responsibility:
      "Assesses oil sheen extent, turbidity plumes, and drift proximity to sensitive mangroves, estuaries, and fisheries.",
    plannedInputs: ["Spectral sheen indices", "Current/wind vectors", "Coastal zones"],
    plannedOutputs: ["Environmental risk score", "Affected buffer zones"],
  },
  {
    id: "AGT-SYN",
    role: "Intelligence Synthesis & Reporting Agent",
    phase: "Planned · Phase 4",
    status: "Inactive — Phase 2+",
    icon: FileCheck2,
    responsibility:
      "Compiles verifiable, citation-backed evidence packets and structured intelligence briefs for human-in-the-loop review.",
    plannedInputs: ["Case evidence logs", "Upstream agent findings"],
    plannedOutputs: ["Structured Markdown/PDF brief", "Audit trail"],
  },
];

export const AiIntelligencePage: React.FC = () => {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            AI Intelligence Engine (Architecture Preview)
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Overview of the planned multi-agent maritime investigation pipeline. No AI models or autonomous executions are active in Phase 1.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-slate-600/50 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300">
          <Lock className="h-3 w-3 text-slate-400" />
          NOT YET CONNECTED
        </span>
      </div>

      <SampleDataBanner
        label="DEMO DATA"
        notice="Phase 1 Foundation Only: Multi-agent orchestration is intentionally disabled. This view documents the planned agent roles and data flow without simulating AI runs."
      />

      {/* Pipeline Overview Banner */}
      <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#162b49] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-md border border-cyan-500/25 bg-cyan-500/10 p-2 text-cyan-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Planned Multi-Agent Investigation Pipeline
              </h2>
              <p className="text-xs text-slate-400">
                Human-in-the-loop architecture · All agents currently offline / unconfigured
              </p>
            </div>
          </div>
          <StatusBadge status="Inactive — Phase 2+" />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              Stage 01 · Ingest (Phase 2)
            </span>
            <p className="mt-1 text-xs font-medium text-slate-100">
              EO/SAR &amp; AIS Ingestion
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Normalize imagery metadata and vessel tracks into PostGIS.
            </p>
          </div>
          <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              Stage 02 · Correlate (Phase 2)
            </span>
            <p className="mt-1 text-xs font-medium text-slate-100">
              Track &amp; Target Matching
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Identify dark targets and AIS transponder anomalies.
            </p>
          </div>
          <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              Stage 03 · Assess (Phase 3)
            </span>
            <p className="mt-1 text-xs font-medium text-slate-100">
              Anomaly &amp; Env Scoring
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Evaluate behavioral patterns and coastal ecological exposure.
            </p>
          </div>
          <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              Stage 04 · Report (Phase 4)
            </span>
            <p className="mt-1 text-xs font-medium text-slate-100">
              Evidence-Backed Briefs
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Assemble operator-reviewed intelligence packets.
            </p>
          </div>
        </div>
      </div>

      {/* Planned Agent Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {PLANNED_AGENTS.map((agent) => {
          const Icon = agent.icon;
          return (
            <div
              key={agent.id}
              className="flex flex-col justify-between rounded-lg border border-[#1a3050] bg-[#0a1628] p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-md border border-slate-700 bg-[#0d1d35] p-2 text-slate-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {agent.id} · {agent.phase}
                      </span>
                      <h3 className="text-sm font-semibold text-slate-100">
                        {agent.role}
                      </h3>
                    </div>
                  </div>
                </div>

                <div className="mt-3">
                  <StatusBadge status={agent.status} />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-300">
                  {agent.responsibility}
                </p>
              </div>

              <div className="mt-4 space-y-2 border-t border-[#162b49] pt-3 text-[11px]">
                <div>
                  <span className="font-medium text-slate-400">Planned Inputs: </span>
                  <span className="text-slate-300">
                    {agent.plannedInputs.join(", ")}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-slate-400">Planned Outputs: </span>
                  <span className="text-teal-300/90">
                    {agent.plannedOutputs.join(", ")}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Explicit Phase 1 Notice Card */}
        <div className="flex flex-col justify-between rounded-lg border border-dashed border-[#24416b] bg-[#081324] p-4">
          <div>
            <div className="flex items-center gap-2 text-cyan-300">
              <Bot className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Phase 1 Guardrail
              </span>
            </div>
            <h3 className="mt-2 text-sm font-semibold text-slate-100">
              No Simulated Agent Execution
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Per Phase 1 specifications, LLM orchestrators, external model APIs,
              and synthetic agent execution logs are intentionally omitted until the
              ingestion and geospatial correlation layers are built.
            </p>
          </div>
          <div className="mt-4 rounded border border-[#182e4f] bg-[#0a172b] px-3 py-2 font-mono text-[11px] text-slate-400">
            AI_AGENTS_ENABLED=false
          </div>
        </div>
      </div>
    </div>
  );
};
