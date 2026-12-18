import { type FormEvent, useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { Activity, AlertCircle, Check, RefreshCw, SlidersHorizontal } from "lucide-react";
import { api, type OverrideRecord, type QueueItem } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";
import { LevelBadge } from "../components/LevelBadge";

const DOCTOR_BAYS = ["", "Doctor 1", "Doctor 2", "Casualty Bay"];

export function QueuePage() {
  const [priorityQueue, setPriorityQueue] = useState<QueueItem[]>([]);
  const [fcfsQueue, setFcfsQueue] = useState<QueueItem[]>([]);
  const [overrides, setOverrides] = useState<OverrideRecord[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [deptFilter, setDeptFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const pageRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef },
  );

  // Re-triage inline state
  const [retriageId, setRetriageId] = useState<string | null>(null);
  const [rtSbp, setRtSbp] = useState("");
  const [rtDbp, setRtDbp] = useState("");
  const [rtPulse, setRtPulse] = useState("");
  const [rtTemp, setRtTemp] = useState("");
  const [rtSpo2, setRtSpo2] = useState("");

  async function loadAll(selectedDept = deptFilter) {
    setLoading(true);
    try {
      const [pq, fq, ov] = await Promise.all([
        api.queue("priority", selectedDept || undefined),
        api.queue("fcfs", selectedDept || undefined),
        api.overrides(),
      ]);
      setPriorityQueue(pq.queue);
      setFcfsQueue(fq.queue);
      setOverrides(ov.overrides);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api.reference().then((r) => setDepartments(r.departments)).catch(() => {});
  }, []);

  useEffect(() => {
    loadAll(deptFilter);
  }, [deptFilter]);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/queue/stream");
    es.onopen = () => setLiveConnected(true);
    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as { event?: string };
        if (data.event === "queue_updated") {
          loadAll(deptFilter);
        }
      } catch {
        // Ignore parse error
      }
    };
    es.onerror = () => setLiveConnected(false);
    return () => {
      es.close();
    };
  }, [deptFilter]);

  async function handleComplete(visitId: string) {
    setActionError(null);
    try {
      await api.completeVisit(visitId);
      loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unlock Clinician PIN in header to complete visits.");
    }
  }

  async function handleReseed() {
    setActionError(null);
    try {
      await api.reseedQueue();
      loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unlock Clinician PIN in header to re-seed queue.");
    }
  }

  async function handleAssign(visitId: string, doctor: string) {
    setActionError(null);
    try {
      await api.assignDoctor(visitId, doctor);
      loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unlock Clinician PIN in header to assign doctor bays.");
    }
  }

  function openRetriage(item: QueueItem) {
    if (retriageId === item.visit_id) {
      setRetriageId(null);
      return;
    }
    setRetriageId(item.visit_id);
    setRtSbp(item.cleaned_vitals.sbp != null ? String(item.cleaned_vitals.sbp) : "");
    setRtDbp(item.cleaned_vitals.dbp != null ? String(item.cleaned_vitals.dbp) : "");
    setRtPulse(item.cleaned_vitals.hr != null ? String(item.cleaned_vitals.hr) : "");
    setRtTemp(item.cleaned_vitals.temp_c != null ? String(item.cleaned_vitals.temp_c) : "");
    setRtSpo2(item.cleaned_vitals.spo2_pct != null ? String(item.cleaned_vitals.spo2_pct) : "");
  }

  async function submitRetriage(e: FormEvent, visitId: string) {
    e.preventDefault();
    setActionError(null);
    const num = (v: string) => (v.trim() === "" ? null : Number(v));
    try {
      await api.retriageVisit(visitId, {
        bp_systolic: num(rtSbp),
        bp_diastolic: num(rtDbp),
        pulse_bpm: num(rtPulse),
        temp_c: num(rtTemp),
        spo2_pct: num(rtSpo2),
      });
      setRetriageId(null);
      loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unlock Clinician PIN in header to re-triage.");
    }
  }

  const fcfsRank = new Map(fcfsQueue.map((item, idx) => [item.visit_id, idx + 1]));

  return (
    <main ref={pageRef} className="py-10">
      <div className="tg-container">
        <div className="tg-grid">
          <div data-dash-header className="col-span-12 flex flex-wrap items-end justify-between gap-4 pb-5 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                  OPD Waiting Queue
                </h1>
                <span
                  className="tg-badge"
                  style={{
                    backgroundColor: "var(--surface)",
                    border: "1px solid var(--line)",
                    color: liveConnected ? "var(--l4)" : "var(--muted)",
                  }}
                >
                  <Activity size={12} aria-hidden="true" />
                  <span>{liveConnected ? "Live SSE Sync" : "SQLite Queue"}</span>
                </span>
              </div>
              <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                Side-by-side: First-Come, First-Served vs TriageGuard Priority Order · SQLite persisted · Doctor bays &amp; vitals re-triage.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter queue by department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-full border px-4 py-2 text-xs font-medium"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
              >
                <option value="">All 13 Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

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
          </div>

          {actionError && (
            <div className="col-span-12 rounded-xl border p-3 text-xs font-medium flex items-center gap-2" style={{ borderColor: "var(--l1)", color: "var(--l1)", backgroundColor: "var(--surface)" }}>
              <AlertCircle size={14} aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Left: TriageGuard Priority Queue */}
          <section className="col-span-12 lg:col-span-6">
            <div data-dash-card className="tg-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  TriageGuard Priority Queue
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
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading font-semibold text-sm" style={{ color: "var(--ink)" }}>
                              #{idx + 1}
                            </span>
                            <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                              Token #{item.token_no}
                            </span>
                            {delta > 0 && (
                              <span className="text-xs font-semibold" style={{ color: "var(--l4)" }}>
                                ▲ +{delta} vs FCFS
                              </span>
                            )}
                            <span
                              className="text-[11px] font-medium px-2 py-0.5 rounded-full border"
                              style={{
                                borderColor: item.sla_breached ? "var(--l1)" : "var(--line)",
                                color: item.sla_breached ? "var(--l1)" : "var(--muted)",
                                backgroundColor: "var(--surface)",
                              }}
                            >
                              Wait {item.wait_minutes ?? 0}m / {item.sla_limit_minutes ?? 30}m SLA
                            </span>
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
                          <select
                            aria-label={`Assign doctor bay for ${item.visit_id}`}
                            value={item.assigned_doctor ?? ""}
                            onChange={(e) => handleAssign(item.visit_id, e.target.value)}
                            className="rounded-full border px-2.5 py-1 text-xs"
                            style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
                          >
                            {DOCTOR_BAYS.map((bay) => (
                              <option key={bay || "unassigned"} value={bay}>
                                {bay || "Unassigned bay"}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openRetriage(item)}
                              className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer"
                              style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
                            >
                              <SlidersHorizontal size={12} aria-hidden="true" />
                              <span>Re-triage</span>
                            </button>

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
                        </div>

                        {retriageId === item.visit_id && (
                          <form onSubmit={(e) => submitRetriage(e, item.visit_id)} className="mt-2 pt-3 border-t grid grid-cols-5 gap-2" style={{ borderColor: "var(--line)" }}>
                            <input type="number" step="any" placeholder="SBP" value={rtSbp} onChange={(e) => setRtSbp(e.target.value)} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }} />
                            <input type="number" step="any" placeholder="DBP" value={rtDbp} onChange={(e) => setRtDbp(e.target.value)} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }} />
                            <input type="number" step="any" placeholder="HR" value={rtPulse} onChange={(e) => setRtPulse(e.target.value)} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }} />
                            <input type="number" step="any" placeholder="Temp" value={rtTemp} onChange={(e) => setRtTemp(e.target.value)} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }} />
                            <input type="number" step="any" placeholder="SpO2" value={rtSpo2} onChange={(e) => setRtSpo2(e.target.value)} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }} />
                            <button type="submit" className="col-span-5 rounded-full py-1.5 text-xs font-semibold border-0 cursor-pointer" style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}>
                              Re-run triage with updated vitals
                            </button>
                          </form>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right: FCFS Order */}
          <section className="col-span-12 lg:col-span-6">
            <div data-dash-card className="tg-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  First-Come, First-Served (FCFS)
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
            <div data-dash-card className="tg-card p-6">
              <h2 className="type-24 font-heading mb-3" style={{ color: "var(--ink)" }}>
                Clinician Override Audit Log (SQLite Persistent)
              </h2>
              {overrides.length === 0 ? (
                <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                  No overrides recorded yet. Unlock Clinician PIN in the header and use /triage to override any visit decision.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {overrides.map((o) => (
                    <div
                      key={o.timestamp + o.visit_id + o.override_level}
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
