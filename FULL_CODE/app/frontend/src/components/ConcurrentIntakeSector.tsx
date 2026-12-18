import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Layers, Plus, ShieldAlert, Trash2, Users } from "lucide-react";
import { api, type ConcurrentTriageResponse, type IntakePayload } from "../api/client";
import { animateRevealElement } from "../animations/timelines";
import { LevelBadge } from "./LevelBadge";

type BayOption = "Casualty Bay" | "Doctor 1" | "Doctor 2";

const ALL_BAYS: BayOption[] = ["Casualty Bay", "Doctor 1", "Doctor 2"];

interface ConcurrentScenario {
  id: string;
  label: string;
  bays: BayOption[];
  visits: IntakePayload[];
}

const SCENARIOS: ConcurrentScenario[] = [
  {
    id: "accident_mix",
    label: "3-Way Road Accident (3 Bays)",
    bays: ["Casualty Bay", "Doctor 1", "Doctor 2"],
    visits: [
      {
        age_years: 27,
        sex: "M",
        arrival_mode: "walk-in",
        bp_systolic: 122,
        bp_diastolic: 78,
        pulse_bpm: 84,
        temp_c: 36.9,
        spo2_pct: 99,
        chief_complaint: "minor knee abrasion and ankle sprain after bike slip",
        known_conditions: "",
        current_medications: "",
        add_to_queue: true,
      },
      {
        age_years: 64,
        sex: "M",
        arrival_mode: "brought by family",
        bp_systolic: 98,
        bp_diastolic: 64,
        pulse_bpm: 112,
        temp_c: 36.7,
        spo2_pct: 95,
        chief_complaint: "chest pressure sweating and uneasiness since 20 mins",
        known_conditions: "diabetes; hypertension",
        current_medications: "metformin",
        add_to_queue: true,
      },
      {
        age_years: 49,
        sex: "F",
        arrival_mode: "ambulance-referred",
        bp_systolic: 78,
        bp_diastolic: 50,
        pulse_bpm: 136,
        temp_c: 36.4,
        spo2_pct: 81,
        chief_complaint: "severe difficulty breathing gasping cyanosis after impact",
        known_conditions: "",
        current_medications: "",
        add_to_queue: true,
      },
    ],
  },
  {
    id: "same_level_tie",
    label: "All 3 Same Level (Tie-Break)",
    bays: ["Casualty Bay", "Doctor 1", "Doctor 2"],
    visits: [
      {
        age_years: 34,
        sex: "F",
        arrival_mode: "walk-in",
        bp_systolic: 118,
        bp_diastolic: 76,
        pulse_bpm: 108,
        temp_c: 39.1,
        spo2_pct: 94,
        chief_complaint: "high fever chills and vomiting since morning",
        known_conditions: "",
        current_medications: "",
        add_to_queue: true,
      },
      {
        age_years: 71,
        sex: "M",
        arrival_mode: "ambulance-referred",
        bp_systolic: 94,
        bp_diastolic: 58,
        pulse_bpm: 122,
        temp_c: 38.6,
        spo2_pct: 89,
        chief_complaint: "sudden confusion weakness and acute breathlessness",
        known_conditions: "COPD; CAD",
        current_medications: "",
        add_to_queue: true,
      },
      {
        age_years: 26,
        sex: "F",
        pregnant: "Y",
        arrival_mode: "brought by family",
        bp_systolic: 164,
        bp_diastolic: 112,
        pulse_bpm: 104,
        temp_c: 37.0,
        spo2_pct: 97,
        chief_complaint: "severe headache and blurred vision during pregnancy",
        known_conditions: "gestational hypertension",
        current_medications: "",
        add_to_queue: true,
      },
    ],
  },
  {
    id: "one_doctor_bottleneck",
    label: "3 Criticals · 1 Doctor Bottleneck",
    bays: ["Doctor 1"],
    visits: [
      {
        age_years: 58,
        sex: "M",
        arrival_mode: "walk-in",
        bp_systolic: 132,
        bp_diastolic: 84,
        pulse_bpm: 92,
        temp_c: 38.4,
        spo2_pct: 96,
        chief_complaint: "cough and fever for 3 days",
        known_conditions: "",
        current_medications: "",
        add_to_queue: true,
      },
      {
        age_years: 0,
        age_months: 2,
        sex: "F",
        arrival_mode: "brought by family",
        bp_systolic: 88,
        bp_diastolic: 56,
        pulse_bpm: 148,
        temp_c: 39.2,
        spo2_pct: 94,
        chief_complaint: "2 month baby very hot not feeding well",
        known_conditions: "",
        current_medications: "",
        add_to_queue: true,
      },
      {
        age_years: 52,
        sex: "M",
        arrival_mode: "ambulance-referred",
        bp_systolic: 82,
        bp_diastolic: 52,
        pulse_bpm: 128,
        temp_c: 36.8,
        spo2_pct: 84,
        chief_complaint: "crushing chest pain radiation to left arm diaphoresis",
        known_conditions: "HTN",
        current_medications: "",
        add_to_queue: true,
      },
    ],
  },
];

const BLANK_SLOT: IntakePayload = {
  age_years: 40,
  sex: "M",
  arrival_mode: "walk-in",
  bp_systolic: 120,
  bp_diastolic: 80,
  pulse_bpm: 86,
  temp_c: 37.0,
  spo2_pct: 97,
  chief_complaint: "",
  known_conditions: "",
  current_medications: "",
  add_to_queue: true,
};

export function ConcurrentIntakeSector() {
  const navigate = useNavigate();
  const [slots, setSlots] = useState<IntakePayload[]>(() =>
    SCENARIOS[0].visits.map((v) => ({ ...v }))
  );
  const [selectedBays, setSelectedBays] = useState<BayOption[]>(SCENARIOS[0].bays);
  const [addToQueue, setAddToQueue] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<ConcurrentTriageResponse | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (resolution) {
      animateRevealElement(resultsRef.current);
    }
  }, [resolution]);

  function loadScenario(s: ConcurrentScenario) {
    setSlots(s.visits.map((v) => ({ ...v })));
    setSelectedBays([...s.bays]);
    setResolution(null);
    setError(null);
  }

  function updateSlot(idx: number, patch: Partial<IntakePayload>) {
    setSlots((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  }

  function toggleBay(bay: BayOption) {
    setSelectedBays((prev) => {
      if (prev.includes(bay)) {
        return prev.length > 1 ? prev.filter((b) => b !== bay) : prev;
      }
      return [...prev, bay];
    });
  }

  async function handleResolve() {
    setError(null);
    setResolving(true);
    try {
      const res = await api.triageConcurrent(slots, selectedBays, addToQueue);
      setResolution(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Concurrent triage resolution failed");
    } finally {
      setResolving(false);
    }
  }

  const parseNum = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <section data-dash-card className="col-span-12 flex flex-col gap-6">
      {/* Control Bar & Scenario Presets */}
      <div className="tg-card tg-brass-frame p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Users size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
              <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                Simultaneous Arrivals Conflict Resolver ({slots.length} Intakes at Once)
              </h2>
            </div>
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              When {slots.length} patients are submitted at the exact same timestamp, FCFS cannot decide who goes first. TriageGuard triages all arrivals in parallel, breaks same-level ties by rule escalation, calibrated emergency probability, and vulnerability, and dispatches open bays.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {slots.length < 5 && (
              <button
                type="button"
                onClick={() => setSlots((p) => [...p, { ...BLANK_SLOT }])}
                className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                style={{ backgroundColor: "var(--bg)", borderColor: "var(--olive)", color: "var(--ink)" }}
              >
                <Plus size={13} aria-hidden="true" />
                <span>Add Patient Slot</span>
              </button>
            )}
          </div>
        </div>

        {/* Preset Rush Scenarios + Active Bays */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t" style={{ borderColor: "var(--line)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              3-Way Rush Scenarios:
            </span>
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => loadScenario(s)}
                className="rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer"
                style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
              Open Bays:
            </span>
            {ALL_BAYS.map((bay) => {
              const active = selectedBays.includes(bay);
              return (
                <button
                  key={bay}
                  type="button"
                  onClick={() => toggleBay(bay)}
                  className="rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--accent)" : "var(--bg)",
                    color: active ? "var(--accent-ink)" : "var(--muted)",
                    borderColor: active ? "var(--accent)" : "var(--line)",
                  }}
                >
                  {bay}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Concurrent Submission Cards (3 side-by-side) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {slots.map((slot, idx) => (
          <div key={idx} className="tg-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: "var(--line)" }}>
              <div className="flex items-center gap-2">
                <span
                  className="tg-badge font-mono"
                  style={{ backgroundColor: "var(--bg)", color: "var(--accent)", border: "1px solid var(--brass)" }}
                >
                  Submission #{idx + 1}
                </span>
                <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                  Same arrival timestamp
                </span>
              </div>
              {slots.length > 2 && (
                <button
                  type="button"
                  aria-label={`Remove Submission ${idx + 1}`}
                  onClick={() => setSlots((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 bg-transparent border-0 cursor-pointer"
                  style={{ color: "var(--muted)" }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                Age (y)
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={slot.age_years}
                  onChange={(e) => updateSlot(idx, { age_years: Number(e.target.value) || 0 })}
                  className="rounded border px-2 py-1.5 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                Sex
                <select
                  value={slot.sex}
                  onChange={(e) => updateSlot(idx, { sex: e.target.value })}
                  className="rounded border px-2 py-1.5 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                >
                  <option value="M">M</option>
                  <option value="F">F</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                Arrival
                <select
                  value={slot.arrival_mode}
                  onChange={(e) => updateSlot(idx, { arrival_mode: e.target.value })}
                  className="rounded border px-2 py-1.5 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                >
                  <option value="walk-in">Walk-in</option>
                  <option value="brought by family">Family</option>
                  <option value="ambulance-referred">Ambulance</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                SBP
                <input
                  type="number"
                  value={slot.bp_systolic ?? ""}
                  onChange={(e) => updateSlot(idx, { bp_systolic: parseNum(e.target.value) })}
                  className="rounded border px-1.5 py-1 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                DBP
                <input
                  type="number"
                  value={slot.bp_diastolic ?? ""}
                  onChange={(e) => updateSlot(idx, { bp_diastolic: parseNum(e.target.value) })}
                  className="rounded border px-1.5 py-1 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                HR
                <input
                  type="number"
                  value={slot.pulse_bpm ?? ""}
                  onChange={(e) => updateSlot(idx, { pulse_bpm: parseNum(e.target.value) })}
                  className="rounded border px-1.5 py-1 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                Temp
                <input
                  type="number"
                  step="0.1"
                  value={slot.temp_c ?? ""}
                  onChange={(e) => updateSlot(idx, { temp_c: parseNum(e.target.value) })}
                  className="rounded border px-1.5 py-1 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                SpO2
                <input
                  type="number"
                  value={slot.spo2_pct ?? ""}
                  onChange={(e) => updateSlot(idx, { spo2_pct: parseNum(e.target.value) })}
                  className="rounded border px-1.5 py-1 text-xs"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
              Chief Complaint
              <textarea
                rows={2}
                value={slot.chief_complaint}
                onChange={(e) => updateSlot(idx, { chief_complaint: e.target.value })}
                placeholder="Symptoms, onset, red flags…"
                className="rounded border px-2.5 py-1.5 text-xs"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
              />
            </label>

            <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
              Known Conditions
              <input
                type="text"
                value={slot.known_conditions}
                onChange={(e) => updateSlot(idx, { known_conditions: e.target.value })}
                placeholder="HTN, diabetes, COPD…"
                className="rounded border px-2.5 py-1.5 text-xs"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
              />
            </label>
          </div>
        ))}
      </div>

      {/* Submit Action Bar */}
      <div className="tg-card p-5 flex flex-wrap items-center justify-between gap-4">
        <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
          <input
            type="checkbox"
            checked={addToQueue}
            onChange={(e) => setAddToQueue(e.target.checked)}
          />
          <span>Enqueue all {slots.length} resolved patients into SQLite OPD Queue with assigned bays</span>
        </label>

        <button
          type="button"
          disabled={resolving}
          onClick={handleResolve}
          className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold border-0 cursor-pointer"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Layers size={16} aria-hidden="true" />
          <span>{resolving ? "Resolving Dispatch…" : `Resolve ${slots.length} Simultaneous Intakes`}</span>
        </button>
      </div>

      {error && (
        <p className="type-14 m-0" style={{ color: "var(--l1)" }}>
          {error}
        </p>
      )}

      {/* Resolved Dispatch Panel */}
      {resolution && (
        <div ref={resultsRef} className="tg-card tg-brass-frame p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="space-y-1 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="tg-badge font-mono"
                  style={{ backgroundColor: "var(--forest)", color: "var(--brass)", border: "1px solid var(--brass)" }}
                >
                  CONCURRENT WAVE @ {resolution.concurrent_timestamp}
                </span>
                {resolution.overflow_count > 0 && (
                  <span
                    className="tg-badge"
                    style={{ backgroundColor: "rgba(163, 28, 27, 0.22)", color: "#F3F4F0", border: "1px solid var(--crimson)" }}
                  >
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>{resolution.overflow_count} Priority Overflow</span>
                  </span>
                )}
              </div>
              <h3 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                Resolved Dispatch Order &amp; Bay Allocation
              </h3>
              <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                {resolution.resolution_summary}
              </p>
            </div>

            {addToQueue && (
              <button
                type="button"
                onClick={() => navigate("/queue")}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--bg)", borderColor: "var(--brass)", color: "var(--ink)" }}
              >
                <span>Open Live Queue</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {resolution.dispatches.map((d) => (
              <article
                key={d.visit_id}
                className="rounded-xl border p-4 flex flex-wrap items-start justify-between gap-4"
                style={{
                  borderColor: d.queued_overflow ? "var(--crimson)" : d.dispatch_rank === 1 ? "var(--brass)" : "var(--line)",
                  backgroundColor: "var(--bg)",
                }}
              >
                <div className="flex flex-col gap-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="font-heading font-bold text-sm px-2.5 py-0.5 rounded-full"
                      style={{
                        backgroundColor: d.dispatch_rank === 1 ? "var(--accent)" : "var(--surface)",
                        color: d.dispatch_rank === 1 ? "var(--accent-ink)" : "var(--ink)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      Dispatch #{d.dispatch_rank}
                    </span>
                    <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                      Was {d.slot_label}
                      {d.dispatch_rank < d.submission_slot && (
                        <span style={{ color: "var(--accent)" }}> (Jumped +{d.submission_slot - d.dispatch_rank})</span>
                      )}
                    </span>
                    <LevelBadge level={d.triage_level} size="sm" />
                    {d.token_no && (
                      <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                        Token #{d.token_no}
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-medium" style={{ color: "var(--ink)" }}>
                    {d.age_years}y {d.sex} · {d.arrival_mode} — {d.department || "Direct Nurse Assessment"}
                  </div>
                  <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                    “{d.chief_complaint || "(blank complaint)"}”
                  </p>
                  <div className="flex items-center gap-1.5 text-xs" style={{ color: "var(--accent)" }}>
                    <ShieldAlert size={13} aria-hidden="true" />
                    <span>Tie-breaker: {d.tie_break_reason}</span>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span
                    className="tg-badge font-semibold"
                    style={{
                      backgroundColor: d.queued_overflow ? "rgba(163, 28, 27, 0.2)" : "var(--forest)",
                      color: d.queued_overflow ? "#F3F4F0" : "var(--brass)",
                      border: `1px solid ${d.queued_overflow ? "var(--crimson)" : "var(--olive)"}`,
                    }}
                  >
                    {d.assigned_bay}
                  </span>
                  <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                    Acuity score {d.priority_score}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
