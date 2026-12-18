import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import { ArrowRight } from "lucide-react";
import { api, type MetricsPayload, type OverrideRecord, type QueueItem } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";
import { LevelBadge } from "../components/LevelBadge";

const BAYS = ["Casualty Bay", "Doctor 1", "Doctor 2"] as const;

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
  const vm = metrics?.validation_metrics ?? metrics?.documented_benchmark;

  return (
    <main ref={pageRef} className="pb-12">
      <div className="flex flex-col gap-8">
        {/* Clean Editorial Header */}
        <header
          data-dash-header
          className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Clinical Operations
            </h1>
            <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
              Current OPD queue, bay occupancy, and holdout safety validation.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/triage"
              className="inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold no-underline"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              <span>Assess Patient</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link
              to="/simultaneous"
              className="text-xs font-medium no-underline px-2 py-1"
              style={{ color: "var(--ink)" }}
            >
              Simultaneous Rush →
            </Link>
          </div>
        </header>

        {/* Borderless Horizontal Telemetry Strip */}
        <section
          aria-label="Operational summary"
          data-dash-card
          className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="flex flex-col gap-1 lg:border-r lg:pr-6" style={{ borderColor: "var(--line)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Waiting in OPD
            </span>
            <span className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              {loading ? "—" : queue.length}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              {assignedBays} assigned to bays
            </span>
          </div>

          <div className="flex flex-col gap-1 lg:border-r lg:pr-6" style={{ borderColor: "var(--line)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Urgent L1 / L2 / ABSTAIN
            </span>
            <span className="type-40 font-heading" style={{ color: urgentCount > 0 ? "var(--crimson)" : "var(--ink)" }}>
              {loading ? "—" : urgentCount}
            </span>
            <span className="text-xs" style={{ color: slaBreaches > 0 ? "var(--brass)" : "var(--muted)" }}>
              {slaBreaches} SLA time warning(s)
            </span>
          </div>

          <div className="flex flex-col gap-1 lg:border-r lg:pr-6" style={{ borderColor: "var(--line)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Emergency Recall (Wk 4)
            </span>
            <span className="type-40 font-heading" style={{ color: "var(--l4)" }}>
              {vm ? `${(vm.emergency_recall * 100).toFixed(1)}%` : "—"}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              {vm ? `${vm.n_missed_emergencies} missed of ${vm.n_true_emergencies}` : "Temporal holdout"}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Nurse Overrides Logged
            </span>
            <span className="type-40 font-heading" style={{ color: "var(--accent)" }}>
              {loading ? "—" : overrides.length}
            </span>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              <Link to="/rules" className="no-underline" style={{ color: "var(--muted)" }}>
                View audit log →
              </Link>
            </span>
          </div>
        </section>

        {/* Open Two-Column Split: Priority Queue Ledger + Bay Status */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <section data-dash-card className="lg:col-span-9 flex flex-col gap-4 lg:border-r lg:pr-8" style={{ borderColor: "var(--line)" }}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                Priority Queue
              </h2>
              <Link to="/queue" className="text-xs font-medium no-underline" style={{ color: "var(--accent)" }}>
                Manage all {queue.length} →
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
                      <th className="border-b py-2.5 pr-3 font-medium whitespace-nowrap" style={{ borderColor: "var(--line)" }}>Token</th>
                      <th className="border-b py-2.5 pr-3 font-medium whitespace-nowrap" style={{ borderColor: "var(--line)" }}>Acuity</th>
                      <th className="border-b py-2.5 pr-3 font-medium whitespace-nowrap" style={{ borderColor: "var(--line)" }}>Patient</th>
                      <th className="border-b py-2.5 pr-3 font-medium" style={{ borderColor: "var(--line)" }}>Complaint</th>
                      <th className="border-b py-2.5 pr-3 font-medium whitespace-nowrap" style={{ borderColor: "var(--line)" }}>Department</th>
                      <th className="border-b py-2.5 font-medium whitespace-nowrap" style={{ borderColor: "var(--line)" }}>Bay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.slice(0, 7).map((item) => (
                      <tr key={item.visit_id}>
                        <td className="border-b py-3 pr-3 font-mono whitespace-nowrap" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                          #{item.token_no}
                        </td>
                        <td className="border-b py-3 pr-3 whitespace-nowrap" style={{ borderColor: "var(--line)" }}>
                          <LevelBadge level={item.triage_level} size="sm" />
                        </td>
                        <td className="border-b py-3 pr-3 whitespace-nowrap" style={{ borderColor: "var(--line)", color: "var(--ink)" }}>
                          {item.age_years}y {item.sex}
                        </td>
                        <td className="border-b py-3 pr-3 max-w-[180px] truncate" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                          {item.chief_complaint || "(blank)"}
                        </td>
                        <td className="border-b py-3 pr-3 whitespace-nowrap" style={{ borderColor: "var(--line)", color: "var(--ink)" }}>
                          {item.department || "Direct Nurse"}
                        </td>
                        <td className="border-b py-3 whitespace-nowrap" style={{ borderColor: "var(--line)", color: item.assigned_doctor ? "var(--l4)" : "var(--muted)" }}>
                          {item.assigned_doctor || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <aside data-dash-card className="lg:col-span-3 flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h2 className="type-18 font-heading font-semibold" style={{ color: "var(--ink)" }}>
                Doctor Bay Occupancy
              </h2>
              <div className="flex flex-col divide-y" style={{ borderColor: "var(--line)" }}>
                {BAYS.map((bay) => {
                  const occupant = queue.find((q) => q.assigned_doctor === bay);
                  return (
                    <div
                      key={bay}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs border-b"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <span className="font-medium" style={{ color: "var(--ink)" }}>{bay}</span>
                      {occupant ? (
                        <span style={{ color: "var(--accent)" }}>
                          Token #{occupant.token_no} ({occupant.age_years}y {occupant.sex})
                        </span>
                      ) : (
                        <span style={{ color: "var(--muted)" }}>Open</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                Direct Actions
              </h3>
              <Link to="/triage" className="text-xs no-underline py-1" style={{ color: "var(--ink)" }}>
                New single-patient assessment →
              </Link>
              <Link to="/simultaneous" className="text-xs no-underline py-1" style={{ color: "var(--ink)" }}>
                Resolve 3 simultaneous arrivals →
              </Link>
              <Link to="/batch" className="text-xs no-underline py-1" style={{ color: "var(--ink)" }}>
                Run bulk CSV screening →
              </Link>
              <Link to="/metrics" className="text-xs no-underline py-1" style={{ color: "var(--ink)" }}>
                Inspect validation metrics &amp; cost →
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
