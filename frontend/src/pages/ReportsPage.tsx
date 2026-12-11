import React, { useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import {
  AlertTriangle,
  Bot,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RotateCcw,
  Satellite,
  Ship,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { InvestigationReportsView } from "../components/InvestigationReportsView";
import { MAP_REGIONS } from "../components/MaritimeMap";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { StatusBadge } from "../components/StatusBadge";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";
import type { IntelligenceReport } from "../types";

const STATUS_BAR_COLORS: Record<string, string> = {
  "AIS Correlated": "#22d3ee",
  "Uncorrelated / Dark": "#f43f5e",
  "Under Investigation": "#f59e0b",
  "Anchored / Nominal": "#14b8a6",
};

export const ReportsPage: React.FC = () => {
  const [reportTab, setReportTab] = useState<"investigation_reports" | "global_analytics">(
    "investigation_reports"
  );
  const [regionFilter, setRegionFilter] = useState<string>("Global View");
  const [statusDrilldown, setStatusDrilldown] = useState<string>("All Statuses");
  const [severityFilter, setSeverityFilter] = useState<string>("All Severities");
  const [startDate, setStartDate] = useState<string>("2026-12-01");
  const [endDate, setEndDate] = useState<string>("2026-12-08");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const reportsQuery = useApiQuery((signal) => apiClient.getReports(signal), []);
  const vesselsQuery = useApiQuery(
    (signal) => apiClient.getVessels({ region: regionFilter }, signal),
    [regionFilter]
  );
  const casesQuery = useApiQuery(
    (signal) => apiClient.getInvestigations({ region: regionFilter }, signal),
    [regionFilter]
  );
  const envQuery = useApiQuery(
    (signal) => apiClient.getEnvironmentAlerts({ region: regionFilter }, signal),
    [regionFilter]
  );
  const satelliteQuery = useApiQuery(
    (signal) =>
      apiClient.searchSatelliteObservations(
        {
          west: 100.0,
          south: 1.0,
          east: 103.5,
          north: 3.8,
          startDate,
          endDate,
          limit: 12,
        },
        signal
      ),
    [startDate, endDate]
  );

  const vessels = useMemo(() => {
    const items = vesselsQuery.data?.items ?? [];
    return items.filter((v) => {
      if (statusDrilldown !== "All Statuses" && v.status !== statusDrilldown) {
        return false;
      }
      const d = v.observed_at.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [vesselsQuery.data, statusDrilldown, startDate, endDate]);

  const cases = useMemo(() => {
    const items = casesQuery.data?.items ?? [];
    return items.filter((c) => {
      if (severityFilter !== "All Severities" && c.severity !== severityFilter) {
        return false;
      }
      const d = c.updated_at.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [casesQuery.data, severityFilter, startDate, endDate]);

  const alerts = useMemo(() => {
    const items = envQuery.data?.items ?? [];
    return items.filter((a) => {
      if (severityFilter !== "All Severities" && a.severity !== severityFilter) {
        return false;
      }
      const d = a.detected_at.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
  }, [envQuery.data, severityFilter, startDate, endDate]);

  const reports = reportsQuery.data?.items ?? [];
  const activeReport: IntelligenceReport | null = useMemo(() => {
    if (reports.length === 0) return null;
    if (selectedReportId) {
      return reports.find((r) => r.id === selectedReportId) ?? reports[0];
    }
    return reports[0];
  }, [reports, selectedReportId]);

  const regionalChartData = useMemo(() => {
    const map = new Map<string, { region: string; correlated: number; uncorrelated: number }>();
    for (const v of vessels) {
      const key = v.macro_region;
      const entry = map.get(key) ?? { region: key, correlated: 0, uncorrelated: 0 };
      if (v.status === "AIS Correlated" || v.status === "Anchored / Nominal") {
        entry.correlated += 1;
      } else {
        entry.uncorrelated += 1;
      }
      map.set(key, entry);
    }
    return Array.from(map.values());
  }, [vessels]);

  const statusBreakdownData = useMemo(() => {
    const counts: Record<string, number> = {
      "AIS Correlated": 0,
      "Uncorrelated / Dark": 0,
      "Under Investigation": 0,
      "Anchored / Nominal": 0,
    };
    for (const v of vessels) {
      counts[v.status] = (counts[v.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [vessels]);

  const satObservations = satelliteQuery.data?.observations ?? [];
  const satelliteMissionData = useMemo(() => {
    const map = new Map<string, number>();
    for (const obs of satObservations) {
      map.set(obs.mission, (map.get(obs.mission) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([mission, scenes]) => ({ mission, scenes }));
  }, [satObservations]);

  const handleExportCsv = () => {
    const headers = [
      "RecordType",
      "ID",
      "NameOrTitle",
      "Region",
      "MacroRegion",
      "Status",
      "Source",
      "TimestampUTC",
      "DataLabel",
    ];
    const rows: string[][] = [
      ...vessels.map((v) => [
        "Vessel",
        v.id,
        v.vessel_name ?? "Not available",
        v.region,
        v.macro_region,
        v.status,
        v.source,
        v.observed_at,
        v.data_label,
      ]),
      ...cases.map((c) => [
        "Investigation",
        c.id,
        c.title,
        c.region,
        c.macro_region,
        `${c.status} (${c.severity})`,
        c.assigned_unit,
        c.updated_at,
        c.data_label,
      ]),
      ...alerts.map((a) => [
        "EnvironmentalAlert",
        a.id,
        a.title,
        a.region,
        a.macro_region,
        `${a.status} (${a.severity})`,
        a.detection_source,
        a.detected_at,
        a.data_label,
      ]),
      ...satObservations.map((s) => [
        "SatelliteScene",
        s.id,
        `${s.mission} ${s.product_type ?? "GRD"}`,
        "CDSE STAC Search",
        "Global",
        s.analysis_status,
        s.data_source,
        s.acquired_at,
        "REAL COPERNICUS STAC",
      ]),
    ];

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `coastalshield-intelligence-${regionFilter.toLowerCase().replace(/\s+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF();
    let y = 16;
    doc.setFontSize(15);
    doc.text("CoastalShield AI — Maritime Intelligence Summary Report", 14, y);
    y += 7;
    doc.setFontSize(9);
    doc.text(
      `Region Scope: ${regionFilter} | Date Range: ${startDate} to ${endDate} | Status Drill-Down: ${statusDrilldown}`,
      14,
      y
    );
    y += 6;
    doc.text(
      "Note: Vessel, Investigation & Alert records are SAMPLE DATA. CDSE Sentinel-1 records are REAL STAC metadata.",
      14,
      y
    );
    y += 8;

    doc.setFontSize(11);
    doc.text("1. Overview Metrics", 14, y);
    y += 6;
    doc.setFontSize(9);
    doc.text(`- Sample Vessel Observations in Scope: ${vessels.length}`, 16, y);
    y += 5;
    doc.text(`- Sample Investigation Cases in Scope: ${cases.length}`, 16, y);
    y += 5;
    doc.text(`- Sample Environmental Alerts in Scope: ${alerts.length}`, 16, y);
    y += 5;
    doc.text(`- Live CDSE Sentinel-1 Scenes Queried: ${satObservations.length}`, 16, y);
    y += 8;

    doc.setFontSize(11);
    doc.text("2. AI Summary Status", 14, y);
    y += 6;
    doc.setFontSize(9);
    doc.text(
      "AI-generated summaries are unavailable until a real AI integration exists.",
      16,
      y
    );
    y += 9;

    doc.setFontSize(11);
    doc.text("3. Sample Investigation Cases", 14, y);
    y += 6;
    doc.setFontSize(8.5);
    for (const c of cases.slice(0, 6)) {
      doc.text(`${c.id} | ${c.severity} | ${c.status} | ${c.title}`, 16, y);
      y += 5;
      if (y > 270) {
        doc.addPage();
        y = 16;
      }
    }

    doc.save(`coastalshield-report-${regionFilter.toLowerCase().replace(/\s+/g, "-")}.pdf`);
  };

  const resetFilters = () => {
    setRegionFilter("Global View");
    setStatusDrilldown("All Statuses");
    setSeverityFilter("All Severities");
    setStartDate("2026-12-01");
    setEndDate("2026-12-08");
  };

  const isLoading =
    reportsQuery.loading || vesselsQuery.loading || casesQuery.loading || envQuery.loading;
  const anyError =
    reportsQuery.error || vesselsQuery.error || casesQuery.error || envQuery.error;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Intelligence Analytics &amp; Reports
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Interactive maritime, AIS correlation, satellite, environmental, and investigation reporting with CSV &amp; PDF export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#1d365a] bg-[#081324] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setReportTab("investigation_reports")}
              className={`rounded px-3 py-1 font-medium transition ${
                reportTab === "investigation_reports"
                  ? "bg-[#112a4d] text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Investigation Reports (Phase 8 PDF)
            </button>
            <button
              type="button"
              onClick={() => setReportTab("global_analytics")}
              className={`rounded px-3 py-1 font-medium transition ${
                reportTab === "global_analytics"
                  ? "bg-[#112a4d] text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Global Analytics &amp; Samples
            </button>
          </div>

          {reportTab === "global_analytics" && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/40 bg-[#0b2530] px-3 py-1.5 text-xs font-medium text-teal-200 transition hover:bg-[#103545]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-[#0e2444] px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-[#14335e]"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            </>
          )}
        </div>
      </div>

      {reportTab === "investigation_reports" ? (
        <InvestigationReportsView />
      ) : (
        <>
      <SampleDataBanner
        label="DEMO DATA"
        compact
        notice="Analytics combine Phase 1/2 SAMPLE vessel, case, and alert records with live CDSE Sentinel-1 catalogue counts where reachable."
      />

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-3.5 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label
            htmlFor="report-region"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
          >
            <Filter className="h-3.5 w-3.5 text-cyan-400" />
            Geographical Region
          </label>
          <select
            id="report-region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
          >
            {Object.keys(MAP_REGIONS).map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="report-status"
            className="mb-1 block text-[11px] font-medium text-slate-400"
          >
            Vessel Status Drill-Down
          </label>
          <select
            id="report-status"
            value={statusDrilldown}
            onChange={(e) => setStatusDrilldown(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="All Statuses">All Statuses</option>
            <option value="AIS Correlated">AIS Correlated</option>
            <option value="Uncorrelated / Dark">Uncorrelated / Dark</option>
            <option value="Under Investigation">Under Investigation</option>
            <option value="Anchored / Nominal">Anchored / Nominal</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="report-severity"
            className="mb-1 block text-[11px] font-medium text-slate-400"
          >
            Case &amp; Alert Severity
          </label>
          <select
            id="report-severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="All Severities">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Moderate">Moderate</option>
            <option value="Low">Low</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="report-start"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
          >
            <Calendar className="h-3.5 w-3.5 text-cyan-400" />
            Start Date
          </label>
          <input
            id="report-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="report-end"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
          >
            <Calendar className="h-3.5 w-3.5 text-cyan-400" />
            End Date
          </label>
          <input
            id="report-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-md border border-[#1d365a] bg-[#081324] px-2.5 py-1.5 font-mono text-xs text-slate-100"
          />
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#1d365a] bg-[#0d1f3a] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      </div>

      {isLoading ? (
        <LoadingPanel message="Compiling maritime & satellite analytics..." />
      ) : anyError ? (
        <ErrorPanel error={anyError} onRetry={reportsQuery.refetch} />
      ) : (
        <div className="space-y-5">
          {/* Overview KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Sample Vessels in Scope</span>
                <Ship className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold text-slate-100">
                  {vessels.length}
                </span>
                <SampleDataBadge label="SAMPLE" />
              </div>
            </div>

            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Investigation Cases</span>
                <FileText className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold text-slate-100">
                  {cases.length}
                </span>
                <SampleDataBadge label="SAMPLE" />
              </div>
            </div>

            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Environmental Alerts</span>
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold text-slate-100">
                  {alerts.length}
                </span>
                <SampleDataBadge label="SAMPLE" />
              </div>
            </div>

            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>CDSE Sentinel-1 Scenes</span>
                <Satellite className="h-4 w-4 text-teal-400" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold text-slate-100">
                  {satelliteQuery.loading ? "..." : satObservations.length}
                </span>
                <span className="rounded border border-teal-500/35 bg-teal-950/50 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                  LIVE CDSE
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Drill-Down Charts */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Regional AIS Correlation vs Mismatch */}
            <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    AIS Correlation vs. Mismatch by Region
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Click a region bar to drill down into that ocean basin
                  </p>
                </div>
                <SampleDataBadge label="SAMPLE" />
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={regionalChartData}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#162b49" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="region"
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      stroke="#475569"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      stroke="#475569"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b182c",
                        borderColor: "#1f3a60",
                        borderRadius: "8px",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="correlated"
                      name="Correlated / Nominal"
                      fill="#22d3ee"
                      radius={[3, 3, 0, 0]}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        if (entry?.region) setRegionFilter(String(entry.region));
                      }}
                    />
                    <Bar
                      dataKey="uncorrelated"
                      name="Dark / Investigation"
                      fill="#f43f5e"
                      radius={[3, 3, 0, 0]}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        if (entry?.region) setRegionFilter(String(entry.region));
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Vessel Status Drill-Down */}
            <div className="xl:col-span-4 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Vessel Status Breakdown
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Click a status bar to filter observations
                  </p>
                </div>
                <SampleDataBadge label="SAMPLE" />
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={statusBreakdownData}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#162b49" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="status"
                      tick={{ fill: "#94a3b8", fontSize: 9 }}
                      stroke="#475569"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      stroke="#475569"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b182c",
                        borderColor: "#1f3a60",
                        borderRadius: "8px",
                        fontSize: "11px",
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Sample Vessels"
                      radius={[3, 3, 0, 0]}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        if (entry?.status) {
                          setStatusDrilldown((prev) =>
                            prev === entry.status ? "All Statuses" : String(entry.status)
                          );
                        }
                      }}
                    >
                      {statusBreakdownData.map((item) => (
                        <Cell
                          key={item.status}
                          fill={STATUS_BAR_COLORS[item.status] ?? "#22d3ee"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Live Satellite Observation Analytics */}
            <div className="xl:col-span-3 rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    CDSE Sentinel-1 Missions
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Live Malacca STAC baseline ({startDate}..{endDate})
                  </p>
                </div>
                <span className="rounded border border-teal-500/35 bg-teal-950/50 px-1.5 py-0.5 font-mono text-[9px] text-teal-300">
                  REAL
                </span>
              </div>
              <div className="mt-4 h-64">
                {satelliteQuery.error ? (
                  <div className="flex h-full items-center justify-center text-center text-xs text-rose-300">
                    CDSE STAC unavailable: {satelliteQuery.error}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={satelliteMissionData}
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid stroke="#162b49" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="mission"
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        stroke="#475569"
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        stroke="#475569"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0b182c",
                          borderColor: "#1f3a60",
                          borderRadius: "8px",
                          fontSize: "11px",
                        }}
                      />
                      <Bar
                        dataKey="scenes"
                        name="GRD Scenes"
                        fill="#14b8a6"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Honest AI Summary Unavailable Banner */}
          <div className="flex items-start gap-3 rounded-lg border border-dashed border-amber-500/35 bg-[#0b1729] p-4 text-xs">
            <Bot className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="font-semibold text-amber-200">
                AI-Generated Summary: Unavailable
              </div>
              <p className="mt-0.5 text-slate-400">
                Automated narrative synthesis is unavailable until a real AI agent integration is connected (`AI_AGENTS_ENABLED=false`). All metrics, charts, and exports above reflect direct backend records.
              </p>
            </div>
          </div>

          {/* Filtered Investigation & Environmental Evidence Summaries */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628]">
              <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-100">
                  Investigation Case Summaries ({cases.length})
                </h2>
                <SampleDataBadge label="SAMPLE" />
              </div>
              <div className="divide-y divide-[#132642] max-h-64 overflow-y-auto">
                {cases.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No investigation cases match the active filters.
                  </div>
                ) : (
                  cases.map((c) => (
                    <div key={c.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-cyan-300">{c.id}</span>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={c.severity} />
                          <StatusBadge status={c.status} />
                        </div>
                      </div>
                      <div className="font-medium text-slate-100">{c.title}</div>
                      <div className="text-[11px] text-slate-400">
                        Evidence refs: {c.evidence_placeholders.slice(0, 2).join(" · ") || "Not attached"}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-lg border border-[#1a3050] bg-[#0a1628]">
              <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-100">
                  Environmental Alert Summaries ({alerts.length})
                </h2>
                <SampleDataBadge label="SAMPLE" />
              </div>
              <div className="divide-y divide-[#132642] max-h-64 overflow-y-auto">
                {alerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No environmental alerts match the active filters.
                  </div>
                ) : (
                  alerts.map((a) => (
                    <div key={a.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-orange-300">{a.id}</span>
                        <StatusBadge status={a.severity} />
                      </div>
                      <div className="font-medium text-slate-100">{a.title}</div>
                      <div className="text-[11px] text-slate-400">
                        {a.coastal_zone} ({a.region}) · Area {a.estimated_area_km2} km&sup2; · {a.status}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Sample Investigation Reports & Preview */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-5 rounded-lg border border-[#1a3050] bg-[#0a1628]">
              <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-100">
                  Sample Intelligence Briefs ({reports.length})
                </h2>
                <SampleDataBadge label="SAMPLE" />
              </div>
              <div className="divide-y divide-[#132642]">
                {reports.map((report) => (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => setSelectedReportId(report.id)}
                    className={`w-full px-4 py-3.5 text-left transition ${
                      activeReport?.id === report.id
                        ? "bg-[#102444]"
                        : "hover:bg-[#0e1e36]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {report.id}
                      </span>
                      <StatusBadge status={report.status} />
                    </div>
                    <h3 className="mt-1.5 text-sm font-medium text-slate-100">
                      {report.title}
                    </h3>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                      <span>Case: {report.case_id}</span>
                      <span>·</span>
                      <span>{report.region}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="xl:col-span-7 rounded-lg border border-[#1a3050] bg-[#0a1628] p-5">
              {activeReport ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162b49] pb-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 text-cyan-400" />
                        <span className="font-mono text-xs font-semibold text-cyan-300">
                          {activeReport.id}
                        </span>
                        <SampleDataBadge label="SAMPLE PREVIEW" />
                      </div>
                      <h2 className="mt-1.5 text-base font-semibold text-slate-100">
                        {activeReport.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {activeReport.classification} · {activeReport.author_placeholder}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-3.5 text-xs">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Executive Summary (Sample Template)
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-200">
                      {activeReport.executive_summary}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#162b49] bg-[#081324] p-3.5 text-xs">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Key Findings (Sample)
                    </div>
                    <ul className="mt-2 space-y-2 text-slate-300">
                      {activeReport.key_findings.map((finding, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-cyan-400">•</span>
                          <span>{finding}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#162b49] pt-3 text-[11px] text-slate-400">
                    <div>
                      Sources:{" "}
                      <span className="text-slate-300">
                        {activeReport.data_sources_used.join(", ")}
                      </span>
                    </div>
                    <span className="font-mono">
                      {new Date(activeReport.created_at)
                        .toISOString()
                        .replace("T", " ")
                        .slice(0, 16)}{" "}
                      UTC
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-400">
                  Select a sample report to preview its structure.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
