import { ShieldAlert } from "lucide-react";
import { LevelBadge } from "../LevelBadge";

const RULES = [
  {
    id: "RULE_L1_SPO2_CRITICAL",
    level: 1 as const,
    threshold: "SpO2 < 85% (any age)",
    detail: "Immediate resuscitation escalation regardless of ML score or chief complaint length.",
  },
  {
    id: "RULE_L2_INFANT_FEVER",
    level: 2 as const,
    threshold: "Age < 3 months · Temp ≥ 38.0°C",
    detail: "Automatically escalates to Level 2 (Emergency/Casualty) and attaches RF_HIGH_FEVER_INFANT.",
  },
  {
    id: "RULE_L1_PALS_HYPOTENSION",
    level: 1 as const,
    threshold: "Child < 10y · SBP < 70 + 2 × age",
    detail: "Enforces paediatric shock limit (e.g., < 60 under 1 month, < 70 for 1–12 months) after vital cleaning.",
  },
];

export function SceneSafetyRails() {
  return (
    <section
      id="scene-5"
      data-scene="4"
      className="tg-dark-section min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16"
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-5 pb-8">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              05 · Mandatory Safety Rails (Dark Section 1/2)
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--dark-ink)" }}>
              Hard-coded escalation rules run after ML and can never downgrade.
            </h2>
          </div>

          <div className="col-span-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {RULES.map((rule) => (
                <article
                  key={rule.id}
                  data-rail-card
                  className="rounded-2xl border p-6 flex flex-col justify-between gap-6"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.04)",
                    borderColor: "rgba(247, 247, 245, 0.16)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <ShieldAlert size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
                    <LevelBadge level={rule.level} size="sm" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="type-14 font-mono opacity-75">{rule.id}</div>
                    <h3 className="type-24 font-heading" style={{ color: "var(--dark-ink)" }}>
                      {rule.threshold}
                    </h3>
                    <p className="type-14 m-0 opacity-80">{rule.detail}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
