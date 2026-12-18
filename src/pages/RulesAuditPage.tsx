import { useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { ShieldAlert } from "lucide-react";
import { api, type OverrideRecord } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";
import { LevelBadge } from "../components/LevelBadge";

const ESCALATION_RULES = [
  { id: "RULE_L1_SPO2_CRITICAL", level: 1, rule: "SpO2 < 85% (any age) → Level 1 Emergency/Casualty" },
  { id: "RULE_L1_SBP_SHOCK", level: 1, rule: "Age ≥ 10y with SBP < 80 mmHg → Level 1 Shock" },
  { id: "RULE_L1_PALS_HYPOTENSION", level: 1, rule: "Child < 10y with SBP < PALS limit (60 / 70 / 70 + 2×age) → Level 1" },
  { id: "RULE_L1_CHILD_BRADYCARDIA", level: 1, rule: "Child < 8y with pulse < 60/min → Level 1" },
  { id: "RULE_L2_SPO2_DANGER", level: 2, rule: "SpO2 85–91% → Level 2 Emergent" },
  { id: "RULE_L2_INFANT_FEVER", level: 2, rule: "Infant < 3 months with temp ≥ 38.0 °C → Level 2 + RF_HIGH_FEVER_INFANT" },
  { id: "RULE_L2_PREGNANCY_SEVERE_BP", level: 2, rule: "Pregnant with BP ≥ 160/110 mmHg → Level 2" },
  { id: "RULE_L2_RED_FLAG_FLOOR", level: 2, rule: "Any detected red flag (cardiac, stroke, sepsis, snakebite, etc.) → ≤ Level 2 Emergency/Casualty" },
];

export function RulesAuditPage() {
  const [overrides, setOverrides] = useState<OverrideRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const pageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    api
      .overrides()
      .then((res) => setOverrides(res.overrides))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef }
  );

  return (
    <main ref={pageRef} className="pb-12">
      <div className="flex flex-col gap-8">
        <header
          data-dash-header
          className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Clinical Escalation Rules &amp; Audit
            </h1>
            <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
              Post-ML safety overrides never downgrade model severity; every clinician override is logged in SQLite.
            </p>
          </div>
        </header>

        {/* Escalation Rules */}
        <section data-dash-card className="tg-card p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
              <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                Mandatory Safety Floors (8 Deterministic Rules)
              </h2>
            </div>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Uninformative + ≤1 vital → ABSTAIN
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ESCALATION_RULES.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border p-3.5 flex items-start justify-between gap-3"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
              >
                <div className="space-y-1">
                  <div className="text-xs font-mono font-semibold" style={{ color: "var(--accent)" }}>
                    {item.id}
                  </div>
                  <div className="text-xs" style={{ color: "var(--ink)" }}>
                    {item.rule}
                  </div>
                </div>
                <LevelBadge level={item.level} size="sm" />
              </div>
            ))}
          </div>
        </section>

        {/* Override Audit Trail */}
        <section data-dash-card className="tg-card p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
              Clinician Override Audit Log
            </h2>
            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
              {overrides.length} record(s)
            </span>
          </div>

          {loading ? (
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              Loading audit records…
            </p>
          ) : overrides.length === 0 ? (
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              No overrides recorded yet. Unlock Clinician PIN in the header and override any visit from Patient Intake.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {overrides.map((ov, i) => (
                <div
                  key={`${ov.visit_id}-${ov.timestamp}-${i}`}
                  className="rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                >
                  <div>
                    <strong style={{ color: "var(--ink)" }}>{ov.clinician_name}</strong> changed{" "}
                    <span className="font-mono" style={{ color: "var(--ink)" }}>{ov.visit_id}</span> from Level{" "}
                    {ov.original_level} → <strong style={{ color: "var(--accent)" }}>Level {ov.override_level}</strong>{" "}
                    ({ov.override_department || "ABSTAIN"}) —{" "}
                    <span style={{ color: "var(--muted)" }}>“{ov.reason}”</span>
                  </div>
                  <span className="font-mono" style={{ color: "var(--muted)" }}>
                    {ov.timestamp}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
