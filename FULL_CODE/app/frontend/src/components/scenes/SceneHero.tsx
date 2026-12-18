import { Link } from "react-router-dom";
import { ArrowRight, ShieldAlert, Activity, UserCheck } from "lucide-react";

export function SceneHero() {
  return (
    <section
      id="scene-1"
      data-scene="0"
      className="relative min-h-[calc(100vh-4rem)] flex items-center py-16 overflow-hidden"
    >
      {/* Dramatic Crimson ambient beam inspired by Image 1 */}
      <div
        data-hero-beam
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-[18%] h-[130%] w-48 -rotate-12 opacity-40 blur-3xl"
        style={{
          background: "linear-gradient(180deg, rgba(163, 28, 27, 0.7) 0%, rgba(217, 165, 58, 0.2) 55%, transparent 100%)",
        }}
      />

      <div className="tg-container relative z-10">
        <div className="tg-grid items-center">
          {/* Left: Editorial headline & dual CTA */}
          <div className="col-span-12 lg:col-span-7 flex flex-col items-start gap-7">
            <h1 data-hero-title className="type-72 font-heading" style={{ color: "var(--ink)" }}>
              Triage<span style={{ color: "var(--crimson)" }}>Guard</span>
            </h1>

            <p
              data-hero-sub
              className="type-24 max-w-xl font-normal"
              style={{ color: "var(--muted)" }}
            >
              Safety-first OPD clinical triage that routes critical patients ahead of routine queues in under 200 ms.
            </p>

            <div data-hero-cta className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/triage"
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold no-underline transition-transform hover:scale-[1.02]"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <span>Try live triage</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to="/metrics"
                className="inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-sm font-medium no-underline transition-colors"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--olive)",
                  color: "var(--ink)",
                }}
              >
                View safety dashboard
              </Link>
            </div>
          </div>

          {/* Right: Cascading Brass & Olive architectural frames inspired by Image 2 */}
          <div className="col-span-12 lg:col-span-5 hidden sm:block">
            <div className="relative h-[340px] w-full max-w-md mx-auto">
              <div
                data-hero-frame
                className="tg-brass-frame absolute inset-x-10 top-0 bottom-12 rounded-2xl p-6 flex flex-col justify-between"
                style={{ opacity: 0.45, transform: "translate(28px, -16px)" }}
              />
              <div
                data-hero-frame
                className="tg-brass-frame absolute inset-x-6 top-4 bottom-8 rounded-2xl p-6 flex flex-col justify-between"
                style={{ opacity: 0.7, transform: "translate(14px, -8px)" }}
              />
              <div
                data-hero-frame
                className="tg-brass-frame absolute inset-x-0 top-8 bottom-0 rounded-2xl p-6 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--brass)" }}>
                    Hybrid Decision Core
                  </span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--crimson)" }} />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-xs" style={{ color: "var(--ink)" }}>
                    <Activity size={15} style={{ color: "var(--olive)" }} aria-hidden="true" />
                    <span>Vitals cleaning + Multilingual Hinglish/Indic NLP</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs" style={{ color: "var(--ink)" }}>
                    <ShieldAlert size={15} style={{ color: "var(--crimson)" }} aria-hidden="true" />
                    <span>Post-ML Primer §3 &amp; §8 Escalation Rails</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs" style={{ color: "var(--ink)" }}>
                    <UserCheck size={15} style={{ color: "var(--brass)" }} aria-hidden="true" />
                    <span>97.67% Emergency Recall · Human Override</span>
                  </div>
                </div>

                <div className="pt-3 border-t flex items-center justify-between text-xs font-mono" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                  <span>Wait cut: -99.0%</span>
                  <span style={{ color: "var(--brass)" }}>SLA &lt; 200 ms</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
