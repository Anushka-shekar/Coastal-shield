import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./layouts/AppLayout";
import { AiIntelligencePage } from "./pages/AiIntelligencePage";
import { CoastalMonitoringPage } from "./pages/CoastalMonitoringPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EnvironmentalMonitoringPage } from "./pages/EnvironmentalMonitoringPage";
import { InvestigationCenterPage } from "./pages/InvestigationCenterPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SatelliteIntelligencePage } from "./pages/SatelliteIntelligencePage";
import { SettingsPage } from "./pages/SettingsPage";
import { VesselIntelligencePage } from "./pages/VesselIntelligencePage";

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/coastal-monitoring" element={<CoastalMonitoringPage />} />
          <Route path="/satellite" element={<SatelliteIntelligencePage />} />
          <Route path="/vessel-intelligence" element={<VesselIntelligencePage />} />
          <Route path="/investigations" element={<InvestigationCenterPage />} />
          <Route path="/environmental" element={<EnvironmentalMonitoringPage />} />
          <Route path="/ai-intelligence" element={<AiIntelligencePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
