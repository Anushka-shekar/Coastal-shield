import React from "react";
import { Database, Lock, Server, Sliders } from "lucide-react";
import { SampleDataBadge, SampleDataBanner } from "../components/SampleDataBanner";
import { ErrorPanel, LoadingPanel } from "../components/StatePanel";
import { useApiQuery } from "../hooks/useApiQuery";
import { API_BASE_URL, apiClient } from "../services/api";

export const SettingsPage: React.FC = () => {
  const settingsQuery = useApiQuery(
    (signal) => apiClient.getSettingsOverview(signal),
    []
  );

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Application Configuration Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Read-only Phase 1 environment, backend integration, and database readiness summary.
          </p>
        </div>
        <SampleDataBadge label="PHASE 1 CONFIG" />
      </div>

      <SampleDataBanner
        label="DEMO DATA"
        compact
        notice="Configuration values are loaded from environment variables without exposing secrets. Editing settings via UI is deferred to a future phase."
      />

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
              <dt className="text-slate-400">Data Mode</dt>
              <dd className="font-mono text-teal-300">{application.data_mode}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Frontend API Target</dt>
              <dd className="font-mono text-slate-300">{API_BASE_URL}</dd>
            </div>
          </dl>
        </div>

        {/* Planned Integrations */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Sliders className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Phase 1 Feature &amp; Ingestion Flags
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Satellite Imagery Ingestion</dt>
              <dd className="font-mono text-slate-400">
                {integrations.satellite_ingestion_enabled
                  ? "ENABLED"
                  : "DISABLED (Planned Phase 2)"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Live AIS Telemetry Stream</dt>
              <dd className="font-mono text-slate-400">
                {integrations.ais_stream_enabled
                  ? "ENABLED"
                  : "DISABLED (Planned Phase 2)"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Multi-Agent AI Engine</dt>
              <dd className="font-mono text-slate-400">
                {integrations.ai_agents_enabled
                  ? "ENABLED"
                  : "DISABLED (Planned Phase 4)"}
              </dd>
            </div>
          </dl>
        </div>

        {/* Database Readiness */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Database className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Geospatial Database Readiness
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Target Engine</dt>
              <dd className="font-medium text-slate-100">
                {database.engine_planned}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Connection String Configured</dt>
              <dd className="font-mono text-slate-300">
                {database.configured ? "Yes (via DATABASE_URL)" : "No (Optional in Phase 1)"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Active Storage Mode</dt>
              <dd className="font-mono text-cyan-300">{database.status}</dd>
            </div>
          </dl>
        </div>

        {/* Security */}
        <div className="rounded-lg border border-[#1a3050] bg-[#0a1628] p-4">
          <div className="flex items-center gap-2 border-b border-[#162b49] pb-3">
            <Lock className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Security &amp; Credentials Policy
            </h2>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">CORS Origins Configured</dt>
              <dd className="font-mono text-slate-200">
                {security.cors_origins_count} origin(s)
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Env-based Config</dt>
              <dd className="font-mono text-teal-300">
                {security.secrets_loaded_from_env ? "Active" : "Inactive"}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">API Keys Required (Phase 1)</dt>
              <dd className="font-mono text-slate-300">
                {security.api_keys_required_phase1 ? "Yes" : "None required"}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
};
