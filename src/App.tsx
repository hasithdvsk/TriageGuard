import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { TopNav } from "./components/TopNav";
import { RouteTransition } from "./components/RouteTransition";
import { VoiceAssistantWidget } from "./components/VoiceAssistantWidget";
import { LandingPage } from "./pages/LandingPage";
import { TriagePage } from "./pages/TriagePage";
import { QueuePage } from "./pages/QueuePage";
import { MetricsPage } from "./pages/MetricsPage";

function AppShell() {
  const location = useLocation();
  const isTriageTool = location.pathname === "/triage";

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}>
      <TopNav />
      <div className="flex-1">
        <RouteTransition routeKey={location.pathname} instant={isTriageTool}>
          <Routes location={location}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/triage" element={<TriagePage />} />
            <Route path="/queue" element={<QueuePage />} />
            <Route path="/metrics" element={<MetricsPage />} />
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
