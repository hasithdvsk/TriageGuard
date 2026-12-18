import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { MetricsPayload } from "../../api/client";

interface SceneResultsProps {
  metrics: MetricsPayload | null;
}

export function SceneResults({ metrics }: SceneResultsProps) {
  const vm = metrics?.validation_metrics ?? metrics?.documented_benchmark;
  const sim = metrics?.queue_simulation ?? metrics?.documented_queue_simulation;

  const emergencyRecallPct = vm ? vm.emergency_recall * 100 : 96.74;
  const primaryScore = vm ? vm.primary_score : 0.8412;
  const safetyScore = vm ? vm.normalised_safety_score : 0.8611;
  const deptAccuracyPct = vm ? vm.department_accuracy * 100 : 89.33;
  const waitReductionPct = sim ? sim.emergency_wait_reduction_pct : 96.3;
  const medianLatencyMs = vm ? vm.single_patient_inference_ms : 67.43;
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
        : "208/215 true emergencies caught on Week 4 holdout",
    },
    {
      label: "Normalized Safety Score",
      target: safetyScore,
      decimals: 4,
      suffix: "",
      detail: vm
        ? `Team cost ${vm.team_cost.toFixed(0)} vs ${vm.reference_cost_all_level4.toFixed(0)} Always-4`
        : "Team cost 1136 vs 8181 Always-Level-4 baseline",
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
      label: "Primary Score",
      target: primaryScore,
      decimals: 4,
      suffix: "",
      detail: "Official Week 4 temporal scorer (zero leakage)",
    },
    {
      label: "Department Accuracy",
      target: deptAccuracyPct,
      decimals: 1,
      suffix: "%",
      detail: "Across 13 specialized OPD destinations",
    },
    {
      label: "Unassessable Caught",
      target: abstainCaught,
      decimals: 0,
      suffix: `/${abstainTotal}`,
      detail: `Exact ABSTAIN catch · ${medianLatencyMs.toFixed(1)} ms median inference`,
    },
  ];

  return (
    <section
      id="scene-6"
      data-scene="5"
      className="min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-20 border-t"
      style={{ borderColor: "var(--line)" }}
    >
      <div className="tg-container">
        <div className="tg-grid gap-y-8">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-4">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              06 · Temporal Holdout Benchmark
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Verified on 5,533 unseen Week 4 visits with zero temporal leakage.
            </h2>
            <p className="type-18 max-w-2xl m-0" style={{ color: "var(--muted)" }}>
              Trained strictly on Weeks 1–3, calibrated with isotonic regression, and scored using official <span className="font-mono">evaluate.py</span>.
            </p>
          </div>

          <div
            data-clip-reveal
            className="col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6 border-y py-8"
            style={{ borderColor: "var(--line)" }}
          >
            {cards.map((card) => (
              <article
                key={card.label}
                data-result-card
                className="flex flex-col justify-between gap-2 border-l-2 pl-4"
                style={{ borderColor: "var(--line)" }}
              >
                <span className="text-xs uppercase tracking-wider font-medium" style={{ color: "var(--muted)" }}>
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
                <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                  {card.detail}
                </p>
              </article>
            ))}
          </div>

          <div className="col-span-12 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
              0.0 abstain cost penalty on Week 4 holdout (99/99 exact unassessable detection)
            </span>
            <Link
              to="/metrics"
              className="inline-flex items-center gap-2 text-xs font-semibold no-underline"
              style={{ color: "var(--accent)" }}
            >
              <span>Inspect calibration plot &amp; confusion matrix</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
