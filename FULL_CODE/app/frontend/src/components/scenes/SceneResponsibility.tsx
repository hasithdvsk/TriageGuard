import { Link } from "react-router-dom";
import { ArrowRight, ListOrdered } from "lucide-react";

export function SceneResponsibility() {
  return (
    <section
      id="scene-7"
      data-scene="6"
      className="tg-dark-section min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16"
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-8">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              07 · Responsibility (Dark Section 2/2)
            </span>

            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--dark-ink)" }}>
              Human-in-the-loop by design. Every decision can be overridden, and uncertain cases ABSTAIN.
            </h2>

            <p data-resp-item className="type-18 max-w-2xl m-0 opacity-80">
              Synthetic data, simplified ESI/NEWS2/PALS hackathon rubric, not for clinical use. Built to assist the duty triage nurse in under 60 seconds—never to replace clinical judgement.
            </p>

            <div data-resp-item className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/triage"
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold no-underline transition-transform hover:scale-[1.02]"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
              >
                <span>Open /triage tool</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to="/queue"
                className="inline-flex items-center gap-2.5 rounded-full border px-6 py-3.5 text-sm font-medium no-underline"
                style={{
                  borderColor: "var(--olive)",
                  color: "var(--dark-ink)",
                }}
              >
                <ListOrdered size={16} aria-hidden="true" />
                <span>Inspect live /queue</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
