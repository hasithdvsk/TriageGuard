import { Link } from "react-router-dom";
import { ArrowRight, LayoutDashboard, Layers, ListOrdered } from "lucide-react";

const APP_DESTINATIONS = [
  { to: "/dashboard", label: "Operations Dashboard", detail: "Live OPD snapshot & bay occupancy" },
  { to: "/triage", label: "Patient Intake Desk", detail: "Single-patient assessment & overrides" },
  { to: "/simultaneous", label: "Simultaneous Rush", detail: "Resolve 2–5 concurrent arrivals" },
  { to: "/queue", label: "Live Priority Queue", detail: "FCFS vs Priority & vitals re-triage" },
  { to: "/metrics", label: "Safety Metrics", detail: "Holdout evaluation & calibration" },
  { to: "/rules", label: "Rules & Override Audit", detail: "8 safety floors & SQLite trail" },
];

export function SceneResponsibility() {
  return (
    <section
      id="scene-7"
      data-scene="6"
      className="tg-dark-section min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-20"
    >
      <div className="tg-container">
        <div className="tg-grid gap-y-12 items-start">
          <div className="col-span-12 lg:col-span-7 flex flex-col gap-6">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              07 · Clinician Authority &amp; Governance
            </span>

            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--dark-ink)" }}>
              Human-in-the-loop by design. Every score can be overridden, and noisy records ABSTAIN.
            </h2>

            <p data-resp-item className="type-18 max-w-xl m-0 opacity-85">
              Built to assist duty triage nurses and counter staff in under a second—never to replace bedside clinical judgement.
            </p>

            <div data-resp-item className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold no-underline transition-transform hover:scale-[1.02]"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
              >
                <LayoutDashboard size={16} aria-hidden="true" />
                <span>Open Clinical Workspace</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to="/simultaneous"
                className="inline-flex items-center gap-2 rounded-full border px-5 py-3.5 text-sm font-medium no-underline"
                style={{
                  borderColor: "var(--olive)",
                  color: "var(--dark-ink)",
                }}
              >
                <Layers size={15} aria-hidden="true" />
                <span>Try 3-Way Simultaneous</span>
              </Link>
              <Link
                to="/queue"
                className="inline-flex items-center gap-2 text-sm font-medium no-underline px-2 py-2"
                style={{ color: "var(--muted)" }}
              >
                <ListOrdered size={15} aria-hidden="true" />
                <span>View Queue</span>
              </Link>
            </div>
          </div>

          {/* Right: Structured Workspace Directory */}
          <div data-resp-item className="col-span-12 lg:col-span-5 lg:border-l lg:pl-8" style={{ borderColor: "var(--line)" }}>
            <div className="text-xs font-mono uppercase tracking-widest mb-4" style={{ color: "var(--accent)" }}>
              Clinical Application Directory
            </div>
            <div className="flex flex-col">
              {APP_DESTINATIONS.map((dest) => (
                <Link
                  key={dest.to}
                  to={dest.to}
                  data-resp-row
                  className="py-3 flex flex-col gap-2 no-underline group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium group-hover:underline" style={{ color: "var(--dark-ink)" }}>
                        {dest.label}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {dest.detail}
                      </div>
                    </div>
                    <ArrowRight
                      size={14}
                      className="transition-transform duration-200 group-hover:translate-x-1"
                      style={{ color: "var(--accent)" }}
                      aria-hidden="true"
                    />
                  </div>
                  <div data-hairline className="h-px w-full origin-left" style={{ backgroundColor: "var(--line)" }} />
                </Link>
              ))}
            </div>
          </div>

          <footer
            className="col-span-12 border-t pt-6 flex flex-wrap items-center justify-between gap-3 text-xs"
            style={{ borderColor: "var(--line)", color: "var(--muted)" }}
          >
            <span>TriageGuard — Synthetic clinical dataset demo · Not approved for real patient care</span>
            <span className="font-mono">ESI · NEWS2 · PALS Safety Architecture</span>
          </footer>
        </div>
      </div>
    </section>
  );
}
