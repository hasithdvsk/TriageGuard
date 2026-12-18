import { Link } from "react-router-dom";
import { ArrowRight, ShieldAlert } from "lucide-react";
import { LevelBadge } from "../LevelBadge";

const RULES = [
  {
    id: "RULE_L1_SPO2_CRITICAL",
    level: 1 as const,
    threshold: "SpO2 < 85% (any age)",
    detail: "Immediate resuscitation escalation regardless of complaint wording.",
  },
  {
    id: "RULE_L2_INFANT_FEVER",
    level: 2 as const,
    threshold: "Infant < 3 months · Temp ≥ 38.0°C",
    detail: "Escalates automatically and attaches RF_HIGH_FEVER_INFANT.",
  },
  {
    id: "RULE_L1_PALS_HYPOTENSION",
    level: 1 as const,
    threshold: "Child < 10y · SBP < PALS limit",
    detail: "Enforces age-adjusted pediatric hypotension guardrails after cleaning.",
  },
];

export function SceneSafetyRails() {
  return (
    <section
      id="scene-5"
      data-scene="4"
      className="tg-dark-section min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-20"
    >
      <div className="tg-container">
        <div className="tg-grid gap-y-10 items-start">
          <div className="col-span-12 lg:col-span-6 flex flex-col gap-6">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              05 · Clinical Guardrails &amp; API
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--dark-ink)" }}>
              Post-ML safety rails always escalate, never downgrade.
            </h2>

            <div className="flex flex-col divide-y pt-2" style={{ borderColor: "var(--line)" }}>
              {RULES.map((rule) => (
                <article
                  key={rule.id}
                  data-rail-card
                  className="border-b py-4 flex flex-col gap-1.5"
                  style={{ borderColor: "var(--line)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono" style={{ color: "var(--accent)" }}>
                      <ShieldAlert size={14} aria-hidden="true" />
                      <span>{rule.id}</span>
                    </div>
                    <LevelBadge level={rule.level} size="sm" />
                  </div>
                  <h3 className="type-18 font-heading font-semibold" style={{ color: "var(--dark-ink)" }}>
                    {rule.threshold}
                  </h3>
                  <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                    {rule.detail}
                  </p>
                </article>
              ))}
            </div>

            <Link
              to="/rules"
              className="inline-flex items-center gap-2 text-xs font-semibold no-underline"
              style={{ color: "var(--accent)" }}
            >
              <span>Inspect all 8 escalation rules &amp; clinician override log</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {/* Right: Structured Concurrent Dispatch API Preview */}
          <div className="col-span-12 lg:col-span-6">
            <div
              data-rail-card
              className="tg-brass-frame rounded-2xl p-6 font-mono text-xs leading-relaxed"
              style={{ backgroundColor: "rgba(5, 5, 6, 0.9)" }}
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b" style={{ borderColor: "var(--line)" }}>
                <span style={{ color: "var(--accent)" }}>POST /triage/concurrent</span>
                <span style={{ color: "#A5B881" }}>200 OK · Thread-Safe SQLite</span>
              </div>
              <pre className="m-0 overflow-x-auto text-[11px]" style={{ color: "var(--ink)" }}>
{`{
  "concurrent_timestamp": "2026-12-18T14:22:08",
  "reordered": true,
  "dispatches": [
    {
      "dispatch_rank": 1,
      "submission_slot": 3,
      "triage_level": 1,
      "assigned_bay": "Casualty Bay",
      "tie_break_reason": "SpO2 < 85% critical · P(Emerg) 97%"
    },
    {
      "dispatch_rank": 2,
      "submission_slot": 2,
      "triage_level": 2,
      "assigned_bay": "Doctor 1",
      "tie_break_reason": "Red flag cardiac · P(Emerg) 89%"
    },
    {
      "dispatch_rank": 3,
      "submission_slot": 1,
      "triage_level": 4,
      "assigned_bay": "Doctor 2"
    }
  ]
}`}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
