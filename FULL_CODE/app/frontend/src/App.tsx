import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { TopNav } from "./components/TopNav";
import { RouteTransition } from "./components/RouteTransition";
import { VoiceAssistantWidget } from "./components/VoiceAssistantWidget";
import { WorkspaceLayout } from "./components/WorkspaceLayout";
import { LandingPage } from "./pages/LandingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { TriagePage } from "./pages/TriagePage";
import { ScanFormPage } from "./pages/ScanFormPage";
import { SimultaneousPage } from "./pages/SimultaneousPage";
import { BatchPage } from "./pages/BatchPage";
import { QueuePage } from "./pages/QueuePage";
import { MetricsPage } from "./pages/MetricsPage";
import { RulesAuditPage } from "./pages/RulesAuditPage";

function AppShell() {
  const location = useLocation();
  const isWorkspaceRoute = location.pathname !== "/";

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}>
      <TopNav />
      <div className="flex-1">
        <RouteTransition routeKey={location.pathname} instant={isWorkspaceRoute}>
          <Routes location={location}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/dashboard" element={<WorkspaceLayout><DashboardPage /></WorkspaceLayout>} />
            <Route path="/triage" element={<WorkspaceLayout><TriagePage /></WorkspaceLayout>} />
            <Route path="/scan" element={<WorkspaceLayout><ScanFormPage /></WorkspaceLayout>} />
            <Route path="/simultaneous" element={<WorkspaceLayout><SimultaneousPage /></WorkspaceLayout>} />
            <Route path="/batch" element={<WorkspaceLayout><BatchPage /></WorkspaceLayout>} />
            <Route path="/queue" element={<WorkspaceLayout><QueuePage /></WorkspaceLayout>} />
            <Route path="/metrics" element={<WorkspaceLayout><MetricsPage /></WorkspaceLayout>} />
            <Route path="/rules" element={<WorkspaceLayout><RulesAuditPage /></WorkspaceLayout>} />
          </Routes>
        </RouteTransition>
      </div>
      <VoiceAssistantWidget />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
