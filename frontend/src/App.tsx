import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { LoadingPanel } from "./components/StatePanel";
import { AppLayout } from "./layouts/AppLayout";

const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const CoastalMonitoringPage = lazy(() =>
  import("./pages/CoastalMonitoringPage").then((m) => ({
    default: m.CoastalMonitoringPage,
  }))
);
const SatelliteIntelligencePage = lazy(() =>
  import("./pages/SatelliteIntelligencePage").then((m) => ({
    default: m.SatelliteIntelligencePage,
  }))
);
const AisCorrelationPage = lazy(() =>
  import("./pages/AisCorrelationPage").then((m) => ({
    default: m.AisCorrelationPage,
  }))
);
const AnomalyDetectionPage = lazy(() =>
  import("./pages/AnomalyDetectionPage").then((m) => ({
    default: m.AnomalyDetectionPage,
  }))
);
const VesselIntelligencePage = lazy(() =>
  import("./pages/VesselIntelligencePage").then((m) => ({
    default: m.VesselIntelligencePage,
  }))
);
const InvestigationCenterPage = lazy(() =>
  import("./pages/InvestigationCenterPage").then((m) => ({
    default: m.InvestigationCenterPage,
  }))
);
const EnvironmentalMonitoringPage = lazy(() =>
  import("./pages/EnvironmentalMonitoringPage").then((m) => ({
    default: m.EnvironmentalMonitoringPage,
  }))
);
const AiIntelligencePage = lazy(() =>
  import("./pages/AiIntelligencePage").then((m) => ({
    default: m.AiIntelligencePage,
  }))
);
const AlertCenterPage = lazy(() =>
  import("./pages/AlertCenterPage").then((m) => ({
    default: m.AlertCenterPage,
  }))
);
const ReportsPage = lazy(() =>
  import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingPanel message="Loading CoastalShield module..." />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/coastal-monitoring" element={<CoastalMonitoringPage />} />
            <Route path="/satellite" element={<SatelliteIntelligencePage />} />
            <Route path="/ais-correlation" element={<AisCorrelationPage />} />
            <Route path="/anomalies" element={<AnomalyDetectionPage />} />
            <Route path="/vessel-intelligence" element={<VesselIntelligencePage />} />
            <Route path="/investigations" element={<InvestigationCenterPage />} />
            <Route path="/environmental" element={<EnvironmentalMonitoringPage />} />
            <Route path="/ai-intelligence" element={<AiIntelligencePage />} />
            <Route path="/alerts" element={<AlertCenterPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
