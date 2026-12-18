import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { MetricsPayload } from "../../api/client";

interface SceneResultsProps {
  metrics: MetricsPayload | null;
}

export function SceneResults({ metrics }: SceneResultsProps) {
  const vm = metrics?.validation_metrics;
  const sim = metrics?.queue_simulation;

  const emergencyRecallPct = vm ? vm.emergency_recall * 100 : 97.67;
  const primaryScore = vm ? vm.primary_score : 0.8416;
  const deptAccuracyPct = vm ? vm.department_accuracy * 100 : 92.05;
  const waitReductionPct = sim ? sim.emergency_wait_reduction_pct : 99.0;
  const medianLatencyMs = vm ? vm.single_patient_inference_ms : 67.26;
  const abstainCaught = vm ? vm.n_abstain_on_unassessable : 99;
  const abstainTotal = vm ? vm.n_unassessable_in_truth : 99;

  const cards = [
    {
      label: "Emergency Recall",
      target: emergencyRecallPct,
      decimals: 2,
      suffix: "%",
      detail: vm
        ? `${vm.n_true_emergencies - vm.n_missed_emergencies}/${vm.n_true_emergencies} true emergencies caught`
        : "210/215 true emergencies caught on Week 4 holdout",
    },
    {
      label: "Primary Score",
      target: primaryScore,
      decimals: 4,
      suffix: "",
      detail: "Temporal holdout vs 0.4645 rules baseline",
    },
    {
      label: "Emergency Wait Cut",
      target: waitReductionPct,
      decimals: 1,
      suffix: "%",
      detail: sim
        ? `${sim.emergencies.fcfs.mean_min}m FCFS → ${sim.emergencies.triage_priority.mean_min}m Priority`
        : "34.98m FCFS → 0.34m Priority across 7 OPD days",
    },
    {
      label: "Department Accuracy",
      target: deptAccuracyPct,
      decimals: 1,
      suffix: "%",
      detail: "Across 13 OPD routing destinations",
    },
    {
      label: "Median Inference",
      target: medianLatencyMs,
      decimals: 1,
      suffix: " ms",
      detail: "Single-visit API SLA < 200 ms",
    },
    {
      label: "Unassessable Caught",
      target: abstainCaught,
      decimals: 0,
      suffix: `/${abstainTotal}`,
      detail: "Blank or noisy intakes routed to nurse ABSTAIN",
    },
  ];

  return (
    <section
      id="scene-6"
      data-scene="5"
      className="min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16 border-t"
      style={{ borderColor: "var(--line)" }}
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-5 pb-4">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              06 · Temporal Validation &amp; Simulation
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Verified on 5,533 unseen Week 4 visits with zero temporal leakage.
            </h2>
            <p className="type-18 max-w-2xl m-0" style={{ color: "var(--muted)" }}>
              Trained strictly on Weeks 1–3 and evaluated on Week 4 using the official H1 scorer and 2-doctor arrival simulation.
            </p>
          </div>

          <div className="col-span-12">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {cards.map((card) => (
                <article key={card.label} data-result-card className="tg-card tg-card-interactive p-6 flex flex-col justify-between gap-4">
                  <span className="type-14 font-medium" style={{ color: "var(--muted)" }}>
                    {card.label}
                  </span>
                  <div
                    data-count-target={card.target.toFixed(card.decimals)}
                    data-count-decimals={card.decimals}
                    data-count-suffix={card.suffix}
                    className="type-40 font-heading"
                    style={{ color: "var(--ink)" }}
                  >
                    {card.target.toFixed(card.decimals)}
                    {card.suffix}
                  </div>
                  <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                    {card.detail}
                  </p>
                </article>
              ))}
            </div>
          </div>

          <div className="col-span-12 pt-2">
            <Link
              to="/metrics"
              className="inline-flex items-center gap-2 type-14 font-semibold no-underline"
              style={{ color: "var(--accent)" }}
            >
              <span>Inspect confusion matrix, calibration plot &amp; cost breakdown</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
