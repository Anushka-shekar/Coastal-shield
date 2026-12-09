import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  FileCheck2,
  FolderSearch,
  GitBranch,
  Lock,
  MessageSquare,
  Radio,
  Satellite,
  ShieldAlert,
  UserCheck,
  Waves,
} from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { InvestigationCase, VesselObservation } from "../types";

interface AgentStepBlueprint {
  id: string;
  role: string;
  stageOrder: string;
  implementationState:
    | "Input Available (CDSE)"
    | "Sample Context Only"
    | "Planned — Not Connected";
  executionStatus: "Catalogue / CFAR Ready" | "Not Executed (Phase 5+)";
  dataSources: string[];
  icon: React.ComponentType<{ className?: string }>;
  responsibility: string;
  buildInputs: (c: InvestigationCase, v?: VesselObservation | null, cdseOnline?: boolean) => string[];
  plannedOutputs: string[];
  buildEvidence: (c: InvestigationCase, v?: VesselObservation | null) => string[];
}

const AGENT_WORKFLOW_BLUEPRINT: AgentStepBlueprint[] = [
  {
    id: "STG-01",
    role: "Satellite Data Ingestion",
    stageOrder: "01",
    implementationState: "Input Available (CDSE)",
    executionStatus: "Catalogue / CFAR Ready",
    dataSources: ["Copernicus CDSE STAC v1", "Sentinel-1 IW GRD Measurement GeoTIFF"],
    icon: Satellite,
    responsibility:
      "Queries Sentinel-1 GRD products from CDSE and retrieves VV/VH GeoTIFF measurement rasters for radiometric calibration & CA-CFAR candidate detection.",
    buildInputs: (c, v, cdseOnline) => [
      `Region scope: ${c.region} (${c.macro_region})`,
      cdseOnline
        ? "Live CDSE STAC v1 sentinel-1-grd catalogue (Reachable)"
        : "CDSE STAC v1 sentinel-1-grd catalogue",
      v ? `Observation source: ${v.source}` : "Sentinel-1 IW GRD raster bands",
    ],
    plannedOutputs: [
      "Radiometrically calibrated dB overview & land mask (Implemented in Satellite Intelligence)",
      "Georeferenced Radar Target Candidates GeoJSON (Available on processed scenes)",
    ],
    buildEvidence: (c) => [
      c.evidence_placeholders[0] || "CDSE STAC footprint + Sentinel-1 GRD measurement metadata",
      "Automated AI interpretation is not connected on this case view.",
    ],
  },
  {
    id: "STG-02",
    role: "AIS Data Ingestion",
    stageOrder: "02",
    implementationState: "Sample Context Only",
    executionStatus: "Not Executed (Phase 5+)",
    dataSources: ["Sample Maritime Vessel Registry (/api/vessels)", "Future Terrestrial/Satellite AIS Feed"],
    icon: Radio,
    responsibility:
      "Ingests vessel kinematic broadcasts (MMSI, IMO, COG, SOG, timestamp) aligned to the target SAR acquisition window.",
    buildInputs: (c, v) => [
      `Linked sample vessel: ${c.related_vessel_id} (${c.related_vessel_name}) [SAMPLE]`,
      v ? `Sample MMSI: ${v.mmsi ?? "Not available"} · Speed: ${v.speed_knots} kn` : "AIS time-window query",
    ],
    plannedOutputs: [
      "Normalized AIS track segments around acquisition timestamp (Planned)",
      "Transponder gap & blackout intervals (Planned)",
    ],
    buildEvidence: (c, v) => [
      v
        ? `Sample record (${v.status}) at (${v.latitude.toFixed(2)}, ${v.longitude.toFixed(2)})`
        : "Sample vessel context only",
      c.evidence_placeholders[1] || "AIS correlation log (Placeholder)",
    ],
  },
  {
    id: "STG-03",
    role: "Satellite-AIS Correlation",
    stageOrder: "03",
    implementationState: "Planned — Not Connected",
    executionStatus: "Not Executed (Phase 5+)",
    dataSources: ["Stage 01 CFAR Candidates", "Stage 02 AIS Position Interpolation"],
    icon: Eye,
    responsibility:
      "Spatiotemporally matches radar target candidates against interpolated AIS positions to isolate potential uncorrelated / dark vessels.",
    buildInputs: (c) => [
      `Case target context: ${c.related_vessel_id} (${c.region})`,
      "CFAR candidate centroids + azimuth-time dead-reckoning buffer (Planned)",
    ],
    plannedOutputs: [
      "Matched vs. Uncorrelated target partitioning (Not executed)",
      "Cross-sensor association residuals in meters (Not executed)",
    ],
    buildEvidence: () => [
      "AIS correlation agent is inactive — zero automated dark-vessel verdicts issued.",
    ],
  },
  {
    id: "STG-04",
    role: "Maritime Anomaly Assessment",
    stageOrder: "04",
    implementationState: "Planned — Not Connected",
    executionStatus: "Not Executed (Phase 5+)",
    dataSources: ["Stage 03 Correlation Residuals", "PostGIS EEZ / MPA Boundaries (Planned)"],
    icon: GitBranch,
    responsibility:
      "Evaluates loitering, ship-to-ship rendezvous, spoofing jumps, and protected-zone intrusions against deterministic maritime rules.",
    buildInputs: (c, v) => [
      `Case category: ${c.category} [Sample]`,
      v ? `Sample kinematics: ${v.speed_knots} kn · ${v.heading_deg}°` : "Track kinematics",
    ],
    plannedOutputs: [
      "Explainable rule-trigger trace (Not executed)",
      "Anomaly triage rationale for human analyst (Not executed)",
    ],
    buildEvidence: (c) => [
      `Sample case summary: ${c.summary}`,
      `Planned capability: ${c.next_phase_capability}`,
    ],
  },
  {
    id: "STG-05",
    role: "Environmental Risk Assessment",
    stageOrder: "05",
    implementationState: "Planned — Not Connected",
    executionStatus: "Not Executed (Phase 5+)",
    dataSources: ["Environmental Sample Alerts (/api/environment/alerts)", "Dark-Slick / Met-Ocean Layers (Planned)"],
    icon: Waves,
    responsibility:
      "Assesses dark-slick radar dampening candidates, bilge discharge risk, and drift proximity to sensitive coastal ecosystems.",
    buildInputs: (c) => [
      `Coastal region: ${c.region}`,
      "Environmental sample alerts & met-ocean vectors (Planned)",
    ],
    plannedOutputs: [
      "Ecological receptor proximity brief (Not executed)",
      "12h/24h drift corridor envelope (Not executed)",
    ],
    buildEvidence: (c) => [
      c.category.toLowerCase().includes("pollution") ||
      c.category.toLowerCase().includes("environmental")
        ? "Case flagged for environmental correlation (Sample)."
        : "No environmental spill indicator linked in sample dataset.",
    ],
  },
  {
    id: "STG-06",
    role: "Intelligence Report Generation",
    stageOrder: "06",
    implementationState: "Planned — Not Connected",
    executionStatus: "Not Executed (Phase 5+)",
    dataSources: ["Validated Stage 01–05 Evidence Bundle", "Human Operator Approval Gate"],
    icon: FileCheck2,
    responsibility:
      "Assembles structured, verifiable intelligence briefs citing product IDs, coordinates, and human sign-off with zero unverified claims.",
    buildInputs: (c) => [
      `Upstream case metadata: ${c.id} (${c.status})`,
      "Human analyst verification & approval record (Planned)",
    ],
    plannedOutputs: [
      "Signed audit-ready Markdown/PDF brief (Not executed)",
      "Evidence hash & STAC lineage ledger (Not executed)",
    ],
    buildEvidence: (c) => [
      `Assigned unit: ${c.assigned_unit}`,
      "AI report synthesis is disabled — no automated report generated.",
    ],
  },
];

export const AiIntelligencePage: React.FC = () => {
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [expandedAgentId, setExpandedAgentId] = useState<string>("STG-01");
  const [operatorNotes, setOperatorNotes] = useState<string>("");
  const [operatorGateState, setOperatorGateState] = useState<
    "Awaiting Pipeline Connection" | "Queued for Analyst Review"
  >("Awaiting Pipeline Connection");

  const casesQuery = useApiQuery(
    (signal) => apiClient.getInvestigations(undefined, signal),
    []
  );
  const vesselsQuery = useApiQuery(
    (signal) => apiClient.getVessels(undefined, signal),
    []
  );
  const satHealthQuery = useApiQuery(
    (signal) => apiClient.getSatelliteHealth(signal),
    []
  );

  const cases = casesQuery.data?.items ?? [];
  const vessels = vesselsQuery.data?.items ?? [];

  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    if (selectedCaseId) {
      return cases.find((c) => c.id === selectedCaseId) ?? cases[0];
    }
    return cases[0];
  }, [cases, selectedCaseId]);

  const linkedVessel = useMemo(() => {
    if (!activeCase) return null;
    return vessels.find((v) => v.id === activeCase.related_vessel_id) ?? null;
  }, [activeCase, vessels]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            AI Intelligence — Interactive Investigation Workflow
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Inspect how the planned 5-agent investigation pipeline maps to real backend cases and CDSE satellite metadata without fabricating AI executions.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/35 bg-amber-950/40 px-2.5 py-1 font-mono text-[11px] text-amber-200">
          <Lock className="h-3 w-3" />
          AGENTS NOT CONNECTED (INSPECTION MODE)
        </span>
      </div>

      {/* Clear Distinction Legend: Implemented vs Sample vs Planned */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-teal-500/30 bg-[#08192a] p-3 text-xs">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-teal-300">
            Implemented Functionality
          </span>
          <p className="mt-1 text-slate-300">
            Live CDSE STAC Sentinel-1 discovery &amp; metadata endpoints, plus backend case/vessel APIs.
          </p>
        </div>
        <div className="rounded-lg border border-cyan-500/30 bg-[#09182e] p-3 text-xs">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
            Simulated / Sample Demonstration
          </span>
          <p className="mt-1 text-slate-300">
            Investigation cases and vessel records selected below come from the Phase 1/2 sample dataset.
          </p>
        </div>
        <div className="rounded-lg border border-slate-600/40 bg-[#0a1628] p-3 text-xs">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
            Planned Agents (Offline)
          </span>
          <p className="mt-1 text-slate-400">
            No LLM inference, SAR vessel detection, or confidence scores are fabricated here.
          </p>
        </div>
      </div>

      <SampleDataBanner
        label="DEMO DATA"
        compact
        notice="Select any sample investigation case below to inspect the planned multi-agent workflow inputs, outputs, and evidence state."
      />

      {casesQuery.loading ? (
        <LoadingPanel message="Loading investigation cases for workflow inspection..." />
      ) : casesQuery.error ? (
        <ErrorPanel error={casesQuery.error} onRetry={casesQuery.refetch} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Investigation Selector */}
          <div className="xl:col-span-4 rounded-lg border border-[#1a3050] bg-[#0a1628]">
            <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
              <div className="flex items-center gap-2">
                <FolderSearch className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Select Investigation ({cases.length})
                </h2>
              </div>
              <SampleDataBadge label="SAMPLE" />
            </div>
            <div className="divide-y divide-[#132642]">
              {cases.map((item) => {
                const isSelected = activeCase?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedCaseId(item.id)}
                    className={`w-full px-4 py-3 text-left transition ${
                      isSelected
                        ? "bg-[#11284a] ring-1 ring-inset ring-cyan-500/40"
                        : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {item.id}
                      </span>
                      <StatusBadge status={item.severity} />
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-100">
                      {item.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{item.region}</span>
                      <span>{item.status}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Multi-Agent Workflow Visualization */}
          <div className="xl:col-span-8 space-y-4">
            {activeCase && (
              <motion.div
                key={activeCase.id}
                initial={{ opacity: 0.75 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162b49] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Cpu className="h-4 w-4 text-cyan-400" />
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {activeCase.id}
                      </span>
                      <StatusBadge status={activeCase.severity} />
                      <StatusBadge status={activeCase.status} />
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                      {activeCase.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {activeCase.category} · Target: {activeCase.related_vessel_name} ({activeCase.related_vessel_id})
                    </p>
                  </div>
                </div>

                {/* Horizontal 6-Stage Pipeline Stepper */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  {AGENT_WORKFLOW_BLUEPRINT.map((agent, idx) => {
                    const Icon = agent.icon;
                    const isFocused = expandedAgentId === agent.id;
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => setExpandedAgentId(agent.id)}
                        className={`relative flex flex-col items-start rounded-md border p-2.5 text-left transition ${
                          isFocused
                            ? "border-cyan-500/50 bg-[#102647]"
                            : "border-[#172d4d] bg-[#081324] hover:border-[#244675]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-[10px] text-cyan-400">
                            STEP {agent.stageOrder}
                          </span>
                          {idx < AGENT_WORKFLOW_BLUEPRINT.length - 1 && (
                            <ArrowRight className="hidden h-3 w-3 text-slate-600 sm:block" />
                          )}
                        </div>
                        <Icon className="mt-1.5 h-4 w-4 text-slate-200" />
                        <span className="mt-1 text-[11px] font-semibold leading-tight text-slate-100">
                          {agent.role}
                        </span>
                        <span className="mt-1.5 font-mono text-[9px] text-amber-300/90">
                          {agent.executionStatus}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Expandable Agent Details */}
                <div className="space-y-2.5">
                  {AGENT_WORKFLOW_BLUEPRINT.map((agent) => {
                    const Icon = agent.icon;
                    const isOpen = expandedAgentId === agent.id;
                    const inputs = agent.buildInputs(
                      activeCase,
                      linkedVessel,
                      satHealthQuery.data?.reachable
                    );
                    const evidence = agent.buildEvidence(activeCase, linkedVessel);

                    return (
                      <div
                        key={agent.id}
                        className="overflow-hidden rounded-md border border-[#172d4d] bg-[#081324]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAgentId(isOpen ? "" : agent.id)
                          }
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[#0d1c33]"
                        >
                          <div className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4 text-cyan-400" />
                            <div>
                              <span className="font-mono text-[10px] text-slate-400">
                                {agent.id} · STAGE {agent.stageOrder}
                              </span>
                              <div className="text-xs font-semibold text-slate-100">
                                {agent.role}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                                agent.implementationState === "Input Available (CDSE)"
                                  ? "border-teal-500/35 bg-teal-950/50 text-teal-300"
                                  : agent.implementationState === "Sample Context Only"
                                    ? "border-cyan-500/30 bg-cyan-950/40 text-cyan-300"
                                    : "border-slate-600/40 bg-slate-800/70 text-slate-400"
                              }`}
                            >
                              {agent.implementationState}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                        </button>

                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18 }}
                              className="border-t border-[#142640] px-3.5 py-3 text-xs space-y-3"
                            >
                              <p className="text-slate-300">{agent.responsibility}</p>

                              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#152a48] bg-[#0a172b] px-2.5 py-1.5 text-[11px]">
                                <div>
                                  <span className="text-slate-400">Sources: </span>
                                  <span className="font-mono text-slate-200">
                                    {agent.dataSources.join(" · ")}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-cyan-300">
                                  Timestamp:{" "}
                                  {agent.id === "STG-01" && satHealthQuery.data?.reachable
                                    ? `CDSE STAC (${satHealthQuery.data.latency_ms} ms)`
                                    : "Not Executed"}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                <div className="rounded border border-[#152a48] bg-[#0a172b] p-2.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                    Inputs
                                  </div>
                                  <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                                    {inputs.map((inp, idx) => (
                                      <li key={idx}>• {inp}</li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="rounded border border-[#152a48] bg-[#0a172b] p-2.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                                    Planned Outputs
                                  </div>
                                  <ul className="mt-1.5 space-y-1 text-[11px] text-slate-400">
                                    {agent.plannedOutputs.map((out, idx) => (
                                      <li key={idx}>• {out}</li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="rounded border border-[#152a48] bg-[#0a172b] p-2.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                                    Current Evidence State
                                  </div>
                                  <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                                    {evidence.map((ev, idx) => (
                                      <li key={idx}>• {ev}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>

                {/* Inter-Agent Communication & Human Operator Approval Gate */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-cyan-200">
                      <MessageSquare className="h-4 w-4 text-cyan-400" />
                      Inter-Agent Communication Architecture
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      Each stage exchanges typed Pydantic JSON envelopes via an orchestrated state bus rather than free-form chat:
                    </p>
                    <ul className="space-y-1 font-mono text-[10px] text-slate-300">
                      <li>01 &rarr; 03: GeoJSON CFAR target centroids + scene STAC ID</li>
                      <li>02 &rarr; 03: Interpolated MMSI trajectory windows &amp; gap intervals</li>
                      <li>03 &rarr; 04/05: Matched/uncorrelated sets (spatial residual &lt; 250 m)</li>
                      <li>04/05 &rarr; 06: Evidence citations + deterministic rule flags</li>
                    </ul>
                  </div>

                  <div className="rounded-md border border-[#172d4d] bg-[#081324] p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold text-teal-200">
                        <UserCheck className="h-4 w-4 text-teal-400" />
                        Operator Approval &amp; Review Concept
                      </span>
                      <span className="rounded border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                        {operatorGateState}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      No intelligence brief is promoted to official reporting without explicit human-in-the-loop verification against source Sentinel-1 imagery and AIS logs.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={operatorNotes}
                        onChange={(e) => setOperatorNotes(e.target.value)}
                        placeholder="Add analyst verification note (local UI preview)..."
                        className="flex-1 min-w-[180px] rounded border border-[#1d365a] bg-[#0a1628] px-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setOperatorGateState((prev) =>
                            prev === "Awaiting Pipeline Connection"
                              ? "Queued for Analyst Review"
                              : "Awaiting Pipeline Connection"
                          )
                        }
                        className="rounded border border-teal-500/40 bg-[#0d2834] px-2.5 py-1 text-[11px] font-medium text-teal-200 transition hover:bg-[#123848]"
                      >
                        Toggle Gate Preview
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-md border border-dashed border-[#24416b] bg-[#081324] p-3 text-xs text-slate-400">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <span className="font-semibold text-slate-200">
                      Integrity Policy:
                    </span>{" "}
                    Autonomous agent execution is not yet connected (`AI_AGENTS_ENABLED=false`). No synthetic confidence scores or simulated AI conclusions are produced.
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
