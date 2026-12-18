import { useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { ShieldAlert } from "lucide-react";
import { api, type MetricsPayload } from "../api/client";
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

export function MetricsPage() {
  const [data, setData] = useState<MetricsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    api
      .metrics()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load metrics"));
  }, []);

  useGSAP(
    () => {
      if (!data || !pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef, dependencies: [data] },
  );

  if (error) {
    return (
      <main className="py-10">
        <div className="tg-container">
          <p className="type-14" style={{ color: "var(--l1)" }}>{error}</p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="py-10">
        <div className="tg-container">
          <p className="type-14" style={{ color: "var(--muted)" }}>Loading evaluation metrics…</p>
        </div>
      </main>
    );
  }

  const vm = data.validation_metrics;
  const base = data.baseline_train_reference;
  const sim = data.queue_simulation;

  const kpis = [
    {
      label: "Emergency Recall",
      val: `${(vm.emergency_recall * 100).toFixed(2)}%`,
      sub: `${vm.n_true_emergencies - vm.n_missed_emergencies}/${vm.n_true_emergencies} caught`,
    },
    {
      label: "Missed Emergencies",
      val: `${vm.n_missed_emergencies} / ${vm.n_true_emergencies}`,
      sub: `${(100 - vm.emergency_recall * 100).toFixed(2)}% miss rate (20× cost)`,
    },
    {
      label: "Primary Score",
      val: vm.primary_score.toFixed(4),
      sub: base ? `Baseline: ${base.primary_score.toFixed(4)}` : "",
    },
    {
      label: "Normalised Safety",
      val: vm.normalised_safety_score.toFixed(4),
      sub: base ? `Baseline: ${base.normalised_safety_score.toFixed(4)}` : "",
    },
    {
      label: "Department Accuracy",
      val: `${(vm.department_accuracy * 100).toFixed(1)}%`,
      sub: base ? `Baseline: ${(base.department_accuracy * 100).toFixed(1)}%` : "",
    },
    {
      label: "Red-Flag Micro-F1",
      val: vm.red_flag_micro_f1.toFixed(4),
      sub: `P ${vm.red_flag_precision.toFixed(2)} / R ${vm.red_flag_recall.toFixed(2)}`,
    },
  ];

  // SVG Calibration plot coordinates
  const w = 360;
  const h = 230;
  const pad = 36;
  const sx = (x: number) => pad + x * (w - 2 * pad);
  const sy = (y: number) => h - pad - y * (h - 2 * pad);
  const calPoints = vm.calibration_curve
    .map((b) => `${sx(b.mean_pred).toFixed(1)},${sy(b.empirical_rate).toFixed(1)}`)
    .join(" ");

  const cmCols = ["1", "2", "3", "4", "5", "ABSTAIN"];
  const cmRows = ["1", "2", "3", "4", "5"];

  return (
    <main ref={pageRef} className="py-10">
      <div className="tg-container">
        <div className="tg-grid">
          <div data-dash-header className="col-span-12 flex flex-col gap-1 pb-5 border-b" style={{ borderColor: "var(--line)" }}>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Safety &amp; Evaluation Metrics
            </h1>
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              Temporal holdout ({vm.n_scored.toLocaleString()} Week 4 visits) scored via official evaluate.py — zero leakage.
            </p>
          </div>

          {/* KPI Strip */}
          <div className="col-span-12 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {kpis.map((k) => (
              <div key={k.label} data-dash-card className="tg-card p-4 flex flex-col gap-1">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {k.label}
                </span>
                <span className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  {k.val}
                </span>
                <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {k.sub}
                </span>
              </div>
            ))}
          </div>

          {/* Cost vs Always-4 Baseline */}
          <section className="col-span-12 lg:col-span-6">
            <div data-dash-card className="tg-card p-6 flex flex-col gap-4 h-full">
              <div>
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Cost vs Always-Level-4 Baseline
                </h2>
                <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Missed true emergency costs 20 vs over-triage 1 (capped at 4). Lower is safer.
                </p>
              </div>

              <div className="flex flex-col gap-4 pt-2">
                {[
                  {
                    label: "TriageGuard (Hybrid + Cost Argmin)",
                    cost: vm.team_cost,
                    pct: Math.min(100, (vm.team_cost / vm.reference_cost_all_level4) * 100),
                    color: "var(--accent)",
                  },
                  {
                    label: "Always Level-4 Reference",
                    cost: vm.reference_cost_all_level4,
                    pct: 100,
                    color: "var(--muted)",
                  },
                ].map((bar) => (
                  <div key={bar.label} className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span style={{ color: "var(--ink)" }}>{bar.label}</span>
                      <span style={{ color: "var(--ink)" }}>{bar.cost.toFixed(1)}</span>
                    </div>
                    <div className="h-3 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--line)" }}>
                      <div
                        data-dash-bar
                        className="h-full rounded-full"
                        style={{ width: `${bar.pct.toFixed(1)}%`, backgroundColor: bar.color, transformOrigin: "left center" }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t text-xs" style={{ borderColor: "var(--line)" }}>
                <div>
                  <div style={{ color: "var(--muted)" }}>Missed emerg</div>
                  <div className="font-semibold mt-0.5">{vm.cost_breakdown.missed_emergencies}</div>
                </div>
                <div>
                  <div style={{ color: "var(--muted)" }}>Under-triage</div>
                  <div className="font-semibold mt-0.5">{vm.cost_breakdown.under_triage_non_emergency}</div>
                </div>
                <div>
                  <div style={{ color: "var(--muted)" }}>Over-triage</div>
                  <div className="font-semibold mt-0.5">{vm.cost_breakdown.over_triage}</div>
                </div>
                <div>
                  <div style={{ color: "var(--muted)" }}>ABSTAIN</div>
                  <div className="font-semibold mt-0.5">{vm.cost_breakdown.abstain}</div>
                </div>
              </div>
            </div>
          </section>

          {/* Calibration Reliability Plot */}
          <section className="col-span-12 lg:col-span-6">
            <div data-dash-card className="tg-card p-6 flex flex-col gap-3 h-full">
              <div>
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Emergency Probability Calibration
                </h2>
                <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Isotonic-calibrated P(Emergency) vs observed true emergency fraction.
                </p>
              </div>
              <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-md mx-auto" role="img" aria-label="Calibration reliability plot">
                <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--line)" />
                <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="var(--line)" />
                <line x1={sx(0)} y1={sy(0)} x2={sx(1)} y2={sy(1)} stroke="var(--muted)" strokeDasharray="4 4" />
                {calPoints && <polyline data-dash-svg-line fill="none" stroke="var(--accent)" strokeWidth="2.5" points={calPoints} />}
                {vm.calibration_curve.map((b) => (
                  <circle key={b.bin} cx={sx(b.mean_pred)} cy={sy(b.empirical_rate)} r="4" fill="var(--accent)" />
                ))}
                <text x={w / 2} y={h - 8} fill="var(--muted)" fontSize="10" textAnchor="middle">
                  Predicted P(Emergency)
                </text>
                <text x={14} y={h / 2} fill="var(--muted)" fontSize="10" transform={`rotate(-90 14 ${h / 2})`} textAnchor="middle">
                  Observed Rate
                </text>
              </svg>
            </div>
          </section>

          {/* Confusion Matrix */}
          <section className="col-span-12 lg:col-span-7">
            <div data-dash-card className="tg-card p-6 overflow-x-auto">
              <h2 className="type-24 font-heading mb-1" style={{ color: "var(--ink)" }}>
                Confusion Matrix (True × Predicted)
              </h2>
              <p className="type-14 mb-4" style={{ color: "var(--muted)" }}>
                Unassessable caught via ABSTAIN: {vm.n_abstain_on_unassessable}/{vm.n_unassessable_in_truth}.
              </p>
              <table className="w-full border-collapse text-xs text-center">
                <thead>
                  <tr>
                    <th className="border p-2 text-left" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                      True \ Pred
                    </th>
                    {cmCols.map((c) => (
                      <th key={c} className="border p-2" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cmRows.map((r) => (
                    <tr key={r}>
                      <th className="border p-2 text-left" style={{ borderColor: "var(--line)", color: "var(--ink)" }}>
                        Level {r}
                      </th>
                      {cmCols.map((c) => {
                        const val = vm.confusion_true_by_pred[r]?.[c] ?? 0;
                        const isDiag = r === c;
                        return (
                          <td
                            key={c}
                            className="border p-2 font-mono"
                            style={{
                              borderColor: "var(--line)",
                              backgroundColor: isDiag ? "var(--bg)" : "transparent",
                              fontWeight: isDiag ? 700 : 400,
                            }}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Stretch Simulation */}
          <section className="col-span-12 lg:col-span-5">
            <div data-dash-card className="tg-card p-6 flex flex-col gap-4 h-full">
              <div>
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  2-Doctor Wait-Time Stretch
                </h2>
                <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Re-simulated with arrival_log.csv consult_minutes ({sim?.opd_days ?? 7} OPD days).
                </p>
              </div>
              {sim ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border p-4" style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Emergency wait cut
                    </div>
                    <div className="type-40 font-heading" style={{ color: "var(--l4)" }}>
                      -{sim.emergency_wait_reduction_pct}%
                    </div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      {sim.emergencies.fcfs.mean_min}m → {sim.emergencies.triage_priority.mean_min}m
                    </div>
                  </div>
                  <div className="rounded-xl border p-4" style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Emergency P90 wait
                    </div>
                    <div className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                      {sim.emergencies.triage_priority.p90_min}m
                    </div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      FCFS P90: {sim.emergencies.fcfs.p90_min}m
                    </div>
                  </div>
                  <div className="rounded-xl border p-4 col-span-2" style={{ borderColor: "var(--line)" }}>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Non-emergency mean wait ({sim.non_emergencies.fcfs.count.toLocaleString()} visits)
                    </div>
                    <div className="text-sm font-semibold mt-1" style={{ color: "var(--ink)" }}>
                      Priority {sim.non_emergencies.triage_priority.mean_min}m vs FCFS {sim.non_emergencies.fcfs.mean_min}m
                    </div>
                  </div>
                </div>
              ) : (
                <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                  Simulation summary unavailable.
                </p>
              )}
            </div>
          </section>

          {/* Mandatory Post-ML Escalation Rules */}
          <section className="col-span-12">
            <div data-dash-card className="tg-card p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
                  <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                    Mandatory Post-ML Escalation Rules (Primer §3 &amp; §8)
                  </h2>
                </div>
                <span className="type-14" style={{ color: "var(--muted)" }}>
                  Runs after ML · Escalates only, never downgrades · Uninformative + ≤1 vital → ABSTAIN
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
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
