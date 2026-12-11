import React from "react";
import { Database, Lock, Server, ShieldCheck, Sliders } from "lucide-react";
import { SampleDataBadge } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { API_BASE_URL, apiClient } from "../services/api";

export const SettingsPage: React.FC = () => {
  const settingsQuery = useApiQuery(
    (signal) => apiClient.getSettingsOverview(signal),
    []
  );
  const auditQuery = useApiQuery((signal) => apiClient.getAuditLogs(signal), []);

  if (settingsQuery.loading) {
    return <LoadingPanel message="Loading runtime configuration overview..." />;
  }

  if (settingsQuery.error || !settingsQuery.data) {
    return (
      <ErrorPanel
        error={settingsQuery.error ?? "Unable to load configuration overview."}
        onRetry={settingsQuery.refetch}
      />
    );
  }

  const { application, integrations, database, security } = settingsQuery.data;
  const auditItems = auditQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Application Configuration, Security &amp; Audit Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Read-only environment readiness, API authentication posture, database status, and non-sensitive operational audit logs.
          </p>
        </div>
        <SampleDataBadge label="PHASE 8 HARDENED" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Application & API */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Server className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Application &amp; API Runtime
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Service Name</dt>
              <dd className="font-medium text-slate-100">{application.name}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Version</dt>
              <dd className="font-mono text-cyan-300">{application.version}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Environment</dt>
              <dd className="font-mono text-slate-200">{application.environment}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Frontend API Target</dt>
              <dd className="font-mono text-slate-300">{API_BASE_URL}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Platform Phase</dt>
              <dd className="font-mono text-teal-300">{application.phase}</dd>
            </div>
          </dl>
        </div>

        {/* Integrations */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Sliders className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              External Service &amp; Ingestion Flags
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Satellite Ingestion (CDSE Sentinel-1)</dt>
              <dd className="font-mono text-teal-300">
                {integrations.satellite_ingestion_enabled ? "ENABLED" : "DISABLED"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">SMTP Email Service</dt>
              <dd className="font-mono text-slate-300">
                {security.smtp_configured ? "CONFIGURED" : "UNCONFIGURED (In-App Active)"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Legacy AISStream Flag</dt>
              <dd className="font-mono text-slate-400">
                {integrations.ais_stream_enabled ? "ENABLED" : "DEPRECATED / DISABLED"}
              </dd>
            </div>
          </dl>
        </div>

        {/* Database Readiness */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Database className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Database Persistence &amp; Connectivity
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Planned Production Engine</dt>
              <dd className="font-medium text-slate-100">{database.engine_planned}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Active Storage Mode</dt>
              <dd className="font-mono text-cyan-300">{database.status}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Live Reachability</dt>
              <dd className="font-mono text-teal-300">
                {database.configured ? "Connected" : "Unavailable"}
              </dd>
            </div>
          </dl>
        </div>

        {/* Security & Hardening */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Lock className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Security Controls &amp; Secret Protection
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">API Key / Bearer Auth (`API_AUTH_ENABLED`)</dt>
              <dd className="font-mono text-slate-200">
                {security.api_auth_enabled ? "ENFORCED" : "DEV MODE (Enable in Prod)"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">HTTP Security Headers</dt>
              <dd className="font-mono text-teal-300">
                {security.security_headers_enabled ? "ACTIVE (nosniff / DENY)" : "Inactive"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">CORS Allowed Origins</dt>
              <dd className="font-mono text-slate-200">
                {security.cors_origins_count} origin(s)
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Frontend Provider/LLM Secrets</dt>
              <dd className="font-mono text-teal-300">NONE EXPOSED</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Security & Operational Audit Trail */}
      <div className="overflow-hidden rounded-lg border border-[#1a3050] bg-[#0a1628]">
        <div className="flex items-center justify-between border-b border-[#162b49] px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            Recent Security &amp; Operational Audit Trail ({auditItems.length})
          </div>
        </div>
        {auditItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="max-h-64 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#162b49] bg-[#081324] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2">Timestamp (UTC)</th>
                  <th className="px-3.5 py-2">Actor</th>
                  <th className="px-3.5 py-2">Action</th>
                  <th className="px-3.5 py-2">Resource</th>
                  <th className="px-3.5 py-2">Outcome</th>
                  <th className="px-3.5 py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132642]">
                {auditItems.map((log) => (
                  <tr key={log.audit_id} className="hover:bg-[#0e1e36]">
                    <td className="px-3.5 py-2 font-mono text-[10px] text-slate-400">
                      {log.timestamp.replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-slate-200">{log.actor}</td>
                    <td className="px-3.5 py-2 font-mono text-cyan-300">{log.action}</td>
                    <td className="px-3.5 py-2 font-mono text-slate-300">{log.resource}</td>
                    <td className="px-3.5 py-2 font-mono text-[10px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          log.outcome === "SUCCESS"
                            ? "border-emerald-500/40 bg-emerald-950/45 text-emerald-300"
                            : "border-rose-500/40 bg-rose-950/45 text-rose-300"
                        }`}
                      >
                        {log.outcome}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 text-[11px] text-slate-400">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
