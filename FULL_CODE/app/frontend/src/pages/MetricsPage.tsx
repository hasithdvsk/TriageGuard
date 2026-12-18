import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import { api, type MetricsPayload } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";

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
      <main className="pb-12">
        <p className="type-14" style={{ color: "var(--l1)" }}>{error}</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="pb-12">
        <p className="type-14" style={{ color: "var(--muted)" }}>Loading evaluation metrics…</p>
      </main>
    );
  }

  const vm = data.validation_metrics ?? data.documented_benchmark;
  const isDocRef = !data.validation_metrics;
  const base = data.baseline_train_reference;
  const sim = data.queue_simulation ?? data.documented_queue_simulation;

  if (!vm) {
    return (
      <main className="pb-12">
        <p className="type-14" style={{ color: "var(--muted)" }}>
          {data.metrics_notice ?? "Validation metrics unavailable."}
        </p>
      </main>
    );
  }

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
  const calCurve = vm.calibration_curve ?? [];
  const calPoints = calCurve
    .map((b) => `${sx(b.mean_pred).toFixed(1)},${sy(b.empirical_rate).toFixed(1)}`)
    .join(" ");

  const cmCols = ["1", "2", "3", "4", "5", "ABSTAIN"];
  const cmRows = ["1", "2", "3", "4", "5"];

  return (
    <main ref={pageRef} className="pb-12">
      <div>
        <div className="tg-grid">
          <div data-dash-header className="col-span-12 flex flex-col gap-1 pb-5 border-b" style={{ borderColor: "var(--line)" }}>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Safety &amp; Evaluation Metrics
            </h1>
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              Temporal holdout ({vm.n_scored.toLocaleString()} Week 4 visits) scored via official evaluate.py — zero leakage
              {isDocRef ? " (documented reference from README.md)." : "."}
            </p>
            {isDocRef && data.metrics_notice && (
              <div
                className="mt-3 rounded-lg border px-4 py-2.5 text-xs leading-relaxed"
                style={{
                  borderColor: "var(--brass)",
                  backgroundColor: "rgba(212, 168, 83, 0.08)",
                  color: "var(--ink)",
                }}
              >
                <strong style={{ color: "var(--brass)" }}>Documented Holdout Reference Mode:</strong>{" "}
                {data.metrics_notice}
              </div>
            )}
          </div>

          {/* KPI Strip (Borderless Architectural Metrics Row) */}
          <div data-dash-card className="col-span-12 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-5 pb-6 border-b" style={{ borderColor: "var(--line)" }}>
            {kpis.map((k, idx) => (
              <div key={k.label} className={`flex flex-col gap-1 ${idx < kpis.length - 1 ? "lg:border-r lg:pr-4" : ""}`} style={{ borderColor: "var(--line)" }}>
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
          <section data-dash-card className="col-span-12 lg:col-span-6 lg:border-r lg:pr-8 pb-6 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-4 h-full">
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

              {vm.cost_breakdown ? (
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
              ) : (
                <div className="pt-2 border-t text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                  Exact level accuracy (non-abstained):{" "}
                  <strong style={{ color: "var(--ink)" }}>{(vm.exact_level_accuracy_non_abstained * 100).toFixed(2)}%</strong>
                  {" · "}Median latency:{" "}
                  <strong style={{ color: "var(--ink)" }}>{vm.single_patient_inference_ms} ms</strong>
                </div>
              )}
            </div>
          </section>

          {/* Calibration Reliability Plot */}
          <section data-dash-card className="col-span-12 lg:col-span-6 pb-6 border-b lg:pl-4" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-3 h-full">
              <div>
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Emergency Probability Calibration
                </h2>
                <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Isotonic-calibrated P(Emergency) vs observed true emergency fraction.
                </p>
              </div>
              {calCurve.length > 0 ? (
                <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-md mx-auto" role="img" aria-label="Calibration reliability plot">
                  <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--line)" />
                  <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="var(--line)" />
                  <line x1={sx(0)} y1={sy(0)} x2={sx(1)} y2={sy(1)} stroke="var(--muted)" strokeDasharray="4 4" />
                  {calPoints && <polyline data-dash-svg-line fill="none" stroke="var(--accent)" strokeWidth="2.5" points={calPoints} />}
                  {calCurve.map((b) => (
                    <circle key={b.bin} cx={sx(b.mean_pred)} cy={sy(b.empirical_rate)} r="4" fill="var(--accent)" />
                  ))}
                  <text x={w / 2} y={h - 8} fill="var(--muted)" fontSize="10" textAnchor="middle">
                    Predicted P(Emergency)
                  </text>
                  <text x={14} y={h / 2} fill="var(--muted)" fontSize="10" transform={`rotate(-90 14 ${h / 2})`} textAnchor="middle">
                    Observed Rate
                  </text>
                </svg>
              ) : (
                <div
                  className="rounded-lg border p-4 text-xs leading-relaxed my-auto"
                  style={{ borderColor: "var(--line)", color: "var(--muted)" }}
                >
                  Per-bin calibration curve data requires local <code>models/val_metrics.json</code> generated by running{" "}
                  <code>python -u -m src.train</code> from <code>FULL_CODE/</code> with the H1 dataset in <code>data/</code>.
                </div>
              )}
            </div>
          </section>

          {/* Confusion Matrix */}
          <section data-dash-card className="col-span-12 lg:col-span-7 lg:border-r lg:pr-8 pt-2" style={{ borderColor: "var(--line)" }}>
            <div className="overflow-x-auto">
              <h2 className="type-24 font-heading mb-1" style={{ color: "var(--ink)" }}>
                Confusion Matrix (True × Predicted)
              </h2>
              <p className="type-14 mb-4" style={{ color: "var(--muted)" }}>
                Unassessable caught via ABSTAIN: {vm.n_abstain_on_unassessable}/{vm.n_unassessable_in_truth}.
              </p>
              {vm.confusion_true_by_pred ? (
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
                          const val = vm.confusion_true_by_pred?.[r]?.[c] ?? 0;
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
              ) : (
                <div
                  className="rounded-lg border p-4 text-xs leading-relaxed"
                  style={{ borderColor: "var(--line)", color: "var(--muted)" }}
                >
                  Full 5×6 confusion matrix counts require local <code>models/val_metrics.json</code> generated by{" "}
                  <code>FULL_CODE/src/train.py</code> with <code>data/</code> present.
                </div>
              )}
            </div>
          </section>

          {/* Stretch Simulation */}
          <section data-dash-card className="col-span-12 lg:col-span-5 lg:pl-4 pt-2">
            <div className="flex flex-col gap-4 h-full">
              <div>
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  2-Doctor Wait-Time Stretch
                </h2>
                <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Re-simulated with arrival_log.csv consult_minutes ({sim?.opd_days ?? 7} OPD days).
                </p>
              </div>
              {sim ? (
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-6 py-3 border-y" style={{ borderColor: "var(--line)" }}>
                    <div>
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
                    <div className="border-l pl-6" style={{ borderColor: "var(--line)" }}>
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
                  </div>
                  {sim.non_emergencies && (
                    <div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        Non-emergency mean wait ({sim.non_emergencies.fcfs.count.toLocaleString()} visits)
                      </div>
                      <div className="text-sm font-semibold mt-1" style={{ color: "var(--ink)" }}>
                        Priority {sim.non_emergencies.triage_priority.mean_min}m vs FCFS {sim.non_emergencies.fcfs.mean_min}m
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                  Simulation summary unavailable.
                </p>
              )}
            </div>
          </section>

          <div className="col-span-12 pt-4 border-t flex justify-end text-xs" style={{ borderColor: "var(--line)" }}>
            <Link to="/rules" className="no-underline font-medium" style={{ color: "var(--accent)" }}>
              Inspect all 8 mandatory escalation rules &amp; clinician override audit →
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
