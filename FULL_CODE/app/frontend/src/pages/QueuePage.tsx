import { useEffect, useState } from "react";
import { RefreshCw, Check } from "lucide-react";
import { api, type OverrideRecord, type QueueItem } from "../api/client";
import { LevelBadge } from "../components/LevelBadge";

export function QueuePage() {
  const [priorityQueue, setPriorityQueue] = useState<QueueItem[]>([]);
  const [fcfsQueue, setFcfsQueue] = useState<QueueItem[]>([]);
  const [overrides, setOverrides] = useState<OverrideRecord[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      const [pq, fq, ov] = await Promise.all([api.queue("priority"), api.queue("fcfs"), api.overrides()]);
      setPriorityQueue(pq.queue);
      setFcfsQueue(fq.queue);
      setOverrides(ov.overrides);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleComplete(visitId: string) {
    await api.completeVisit(visitId);
    loadAll();
  }

  async function handleReseed() {
    await api.reseedQueue();
    loadAll();
  }

  const fcfsRank = new Map(fcfsQueue.map((item, idx) => [item.visit_id, idx + 1]));

  return (
    <main className="py-10">
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 flex flex-wrap items-end justify-between gap-4 pb-5 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-1">
              <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                OPD Waiting Queue
              </h1>
              <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                Side-by-side comparison: TriageGuard urgency order (emergencies &amp; ABSTAIN first) vs traditional FCFS.
              </p>
            </div>
            <button
              type="button"
              onClick={handleReseed}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium cursor-pointer"
              style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Re-seed demo queue</span>
            </button>
          </div>

          {/* Left: TriageGuard Priority Queue */}
          <section className="col-span-12 lg:col-span-6">
            <div className="tg-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Priority Order
                </h2>
                <span className="tg-badge" style={{ backgroundColor: "var(--bg)", color: "var(--accent)", border: "1px solid var(--line)" }}>
                  {priorityQueue.length} waiting
                </span>
              </div>

              {loading ? (
                <p className="type-14" style={{ color: "var(--muted)" }}>Loading queue…</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {priorityQueue.map((item, idx) => {
                    const origRank = fcfsRank.get(item.visit_id) ?? idx + 1;
                    const delta = origRank - (idx + 1);
                    return (
                      <article
                        key={item.visit_id}
                        className="rounded-xl border p-4 flex flex-col gap-2.5"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-heading font-semibold text-sm" style={{ color: "var(--ink)" }}>
                              #{idx + 1}
                            </span>
                            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                              Token #{item.token_no}
                            </span>
                            {delta > 0 && (
                              <span className="text-xs font-semibold" style={{ color: "var(--l4)" }}>
                                ▲ +{delta} spots vs FCFS
                              </span>
                            )}
                          </div>
                          <LevelBadge level={item.triage_level} size="sm" />
                        </div>

                        <div className="text-xs" style={{ color: "var(--ink)" }}>
                          <strong>{item.age_years}y {item.sex}</strong> · {item.department || "Nurse assessment"}
                        </div>
                        <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                          {item.chief_complaint || "(blank complaint)"}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                            {item.red_flags.length ? item.red_flags.join(", ") : "No red flags"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleComplete(item.visit_id)}
                            className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer"
                            style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
                          >
                            <Check size={12} aria-hidden="true" />
                            <span>Mark seen</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right: FCFS Order */}
          <section className="col-span-12 lg:col-span-6">
            <div className="tg-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Traditional FCFS
                </h2>
                <span className="tg-badge" style={{ backgroundColor: "var(--bg)", color: "var(--muted)", border: "1px solid var(--line)" }}>
                  Arrival token order
                </span>
              </div>

              {loading ? (
                <p className="type-14" style={{ color: "var(--muted)" }}>Loading queue…</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {fcfsQueue.map((item, idx) => (
                    <article
                      key={item.visit_id}
                      className="rounded-xl border p-4 flex flex-col gap-2"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-heading font-semibold text-sm" style={{ color: "var(--ink)" }}>
                            FCFS #{idx + 1}
                          </span>
                          <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                            Token #{item.token_no}
                          </span>
                        </div>
                        <LevelBadge level={item.triage_level} size="sm" />
                      </div>
                      <div className="text-xs" style={{ color: "var(--ink)" }}>
                        <strong>{item.age_years}y {item.sex}</strong> · {item.arrival_mode}
                      </div>
                      <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                        {item.chief_complaint || "(blank complaint)"}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Clinician Overrides Log */}
          <section className="col-span-12">
            <div className="tg-card p-6">
              <h2 className="type-24 font-heading mb-3" style={{ color: "var(--ink)" }}>
                Clinician Override Audit Log
              </h2>
              {overrides.length === 0 ? (
                <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                  No overrides recorded in this session yet. Use /triage to override any visit decision.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {overrides.map((o) => (
                    <div
                      key={o.timestamp + o.visit_id}
                      className="rounded-lg border px-4 py-3 text-xs flex flex-wrap justify-between gap-2"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                    >
                      <span>
                        <strong>{o.visit_id}</strong>: {o.original_level} → <strong>{o.override_level}</strong> ({o.override_department || "ABSTAIN"})
                      </span>
                      <span style={{ color: "var(--muted)" }}>
                        &ldquo;{o.reason}&rdquo; — {o.clinician_name} ({o.timestamp})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
