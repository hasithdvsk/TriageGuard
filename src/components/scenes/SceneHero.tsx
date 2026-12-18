import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

export function SceneHero() {
  return (
    <section
      id="scene-1"
      data-scene="0"
      className="min-h-[calc(100vh-4rem)] flex items-center py-20"
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-10 flex flex-col items-start gap-8">
            <span
              className="tg-badge"
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--muted)",
                border: "1px solid var(--line)",
              }}
            >
              Chandrapuri District Hospital · HC-01 / H1
            </span>

            <h1 data-hero-title className="type-72 font-heading" style={{ color: "var(--ink)" }}>
              TriageGuard
            </h1>

            <p
              data-hero-sub
              className="type-24 max-w-2xl font-normal"
              style={{ color: "var(--muted)" }}
            >
              Calm, safety-first OPD triage that puts critical patients ahead of routine queues in under 200 ms.
            </p>

            <div data-hero-cta className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/triage"
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold no-underline"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "#FFFFFF",
                }}
              >
                <span>Try live triage</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to="/metrics"
                className="inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-sm font-medium no-underline"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--line)",
                  color: "var(--ink)",
                }}
              >
                View validation metrics
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
