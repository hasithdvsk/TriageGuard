import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  Layers,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";
import { api, type MetricsPayload, type OverrideRecord, type QueueItem } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";
import { LevelBadge } from "../components/LevelBadge";

const WORKSPACE_DIRECTORY = [
  {
    to: "/triage",
    title: "Patient Intake",
    desc: "Assess one arriving patient with vitals cleaning, voice dictation, and why-this-level audit.",
    action: "Open Intake",
    icon: Stethoscope,
  },
  {
    to: "/simultaneous",
    title: "Simultaneous Rush",
    desc: "Resolve 2–5 concurrent arrivals sharing one timestamp by clinical acuity and open bays.",
    action: "Resolve Wave",
    icon: Layers,
  },
  {
    to: "/queue",
    title: "OPD Priority Queue",
    desc: "Compare severity-sorted dispatch against FCFS, assign doctor bays, and re-triage waiting cases.",
    action: "View Queue",
    icon: Activity,
  },
  {
    to: "/batch",
    title: "Batch CSV Screening",
    desc: "Upload or paste multi-row clinic arrival CSVs to screen up to 500 patients in one pass.",
    action: "Run Batch",
    icon: FileSpreadsheet,
  },
  {
    to: "/metrics",
    title: "Safety & Model Metrics",
    desc: "Inspect Week 4 temporal recall, clinical cost breakdown, calibration plot, and confusion matrix.",
    action: "Inspect Metrics",
    icon: BarChart3,
  },
  {
    to: "/rules",
    title: "Escalation Rules & Audit",
    desc: "Review all 8 hard vital/red-flag safety floors and the persistent SQLite clinician override log.",
    action: "Open Audit",
    icon: ShieldAlert,
  },
];

export function DashboardPage() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [overrides, setOverrides] = useState<OverrideRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const pageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    Promise.all([
      api.queue("priority").then((q) => setQueue(q.queue)).catch(() => {}),
      api.metrics().then(setMetrics).catch(() => {}),
      api.overrides().then((o) => setOverrides(o.overrides)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, []);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef }
  );

  const urgentCount = queue.filter((q) => {
    const lvl = String(q.triage_level).toUpperCase();
    return lvl === "1" || lvl === "2" || lvl === "ABSTAIN";
  }).length;
  const slaBreaches = queue.filter((q) => q.sla_breached).length;
  const assignedBays = queue.filter((q) => q.assigned_doctor).length;
  const vm = metrics?.validation_metrics;

  return (
    <main ref={pageRef} className="pb-12">
      <div className="flex flex-col gap-8">
        {/* Page Header */}
        <header
          data-dash-header
          className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Clinical Operations Dashboard
            </h1>
            <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
              Live OPD snapshot across intake queues, doctor bay occupancy, and validation safety checks.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              to="/triage"
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold no-underline"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              <span>New Patient Intake</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link
              to="/simultaneous"
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium no-underline"
              style={{ borderColor: "var(--olive)", backgroundColor: "var(--surface)", color: "var(--ink)" }}
            >
              <span>3-Way Simultaneous</span>
            </Link>
          </div>
        </header>

        {/* Live Telemetry Strip */}
        <section aria-label="Operational summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div data-dash-card className="tg-card p-5 flex flex-col gap-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Waiting in OPD
            </span>
            <span className="type-32 font-heading" style={{ color: "var(--ink)" }}>
              {loading ? "—" : queue.length}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              {assignedBays} assigned to doctor bays
            </span>
          </div>

          <div data-dash-card className="tg-card p-5 flex flex-col gap-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Critical / Emergent / ABSTAIN
            </span>
            <span className="type-32 font-heading" style={{ color: urgentCount > 0 ? "var(--crimson)" : "var(--ink)" }}>
              {loading ? "—" : urgentCount}
            </span>
            <span className="text-xs" style={{ color: slaBreaches > 0 ? "var(--brass)" : "var(--muted)" }}>
              {slaBreaches} SLA time warning(s)
            </span>
          </div>

          <div data-dash-card className="tg-card p-5 flex flex-col gap-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Emergency Recall (Week 4)
            </span>
            <span className="type-32 font-heading" style={{ color: "var(--l4)" }}>
              {vm ? `${(vm.emergency_recall * 100).toFixed(1)}%` : "—"}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              {vm ? `${vm.n_missed_emergencies} missed of ${vm.n_true_emergencies}` : "Holdout safety check"}
            </span>
          </div>

          <div data-dash-card className="tg-card p-5 flex flex-col gap-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Logged Overrides
            </span>
            <span className="type-32 font-heading" style={{ color: "var(--accent)" }}>
              {loading ? "—" : overrides.length}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Clinician audit trail
            </span>
          </div>
        </section>

        {/* Dedicated Pages Directory */}
        <section aria-label="Application workspaces" className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
              Application Workspaces
            </h2>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              6 focused pages
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {WORKSPACE_DIRECTORY.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.to}
                  to={mod.to}
                  data-dash-card
                  className="tg-card tg-card-interactive p-5 flex flex-col justify-between gap-4 no-underline"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <Icon size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
                      <ArrowRight size={14} style={{ color: "var(--muted)" }} aria-hidden="true" />
                    </div>
                    <h3 className="type-18 font-heading font-semibold" style={{ color: "var(--ink)" }}>
                      {mod.title}
                    </h3>
                    <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                      {mod.desc}
                    </p>
                  </div>
                  <span className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                    {mod.action} →
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Top Priority Waiting Snapshot */}
        <section data-dash-card className="tg-card p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                Next Up in Priority Queue
              </h2>
              <p className="type-14 m-0 mt-0.5" style={{ color: "var(--muted)" }}>
                Highest-acuity patients currently waiting across OPD counters.
              </p>
            </div>
            <Link
              to="/queue"
              className="text-xs font-semibold no-underline"
              style={{ color: "var(--accent)" }}
            >
              Manage all in OPD Queue →
            </Link>
          </div>

          {queue.length === 0 ? (
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              No waiting visits in queue.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs text-left">
                <thead>
                  <tr style={{ color: "var(--muted)" }}>
                    <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Token</th>
                    <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Level</th>
                    <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Patient</th>
                    <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Complaint</th>
                    <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Department</th>
                    <th className="border-b py-2" style={{ borderColor: "var(--line)" }}>Bay</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.slice(0, 5).map((item) => (
                    <tr key={item.visit_id}>
                      <td className="border-b py-2.5 pr-3 font-mono" style={{ borderColor: "var(--line)" }}>
                        #{item.token_no}
                      </td>
                      <td className="border-b py-2.5 pr-3" style={{ borderColor: "var(--line)" }}>
                        <LevelBadge level={item.triage_level} size="sm" />
                      </td>
                      <td className="border-b py-2.5 pr-3" style={{ borderColor: "var(--line)", color: "var(--ink)" }}>
                        {item.age_years}y {item.sex} · {item.arrival_mode}
                      </td>
                      <td className="border-b py-2.5 pr-3 max-w-xs truncate" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                        {item.chief_complaint || "(blank complaint)"}
                      </td>
                      <td className="border-b py-2.5 pr-3" style={{ borderColor: "var(--line)", color: "var(--ink)" }}>
                        {item.department || "Direct Nurse"}
                      </td>
                      <td className="border-b py-2.5" style={{ borderColor: "var(--line)", color: item.assigned_doctor ? "var(--l4)" : "var(--muted)" }}>
                        {item.assigned_doctor || "Unassigned"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
