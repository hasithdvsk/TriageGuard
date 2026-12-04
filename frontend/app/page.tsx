"use client";

import React, { useCallback, useEffect, useState } from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

interface PatientFormState {
  patient_name: string;
  age: string;
  sex: string;
  systolic_bp: string;
  diastolic_bp: string;
  pulse: string;
  temp_c: string;
  spo2: string;
  complaint: string;
  known_conditions: string;
  medications: string;
}

interface TriageAssessment {
  status: "TRIAGED" | "ABSTAIN";
  message: string;
  esi_level: number | null;
  esi_label: string;
  department: string;
  override_triggered: boolean;
  override_rules: string[];
  sanitizer_warnings: string[];
  corrupted_fields: string[];
  detected_red_flags: string[];
  detected_symptoms: string[];
  asymmetric_escalation: boolean;
  risk_probability: number;
  asymmetric_risk_score: number;
  under_triage_expected_loss: number;
  over_triage_expected_loss: number;
  confidence: number;
  abstention_reasons: string[];
  rationale: string[];
  latency_ms: number;
}

interface QueuePatient {
  id: number;
  triage_rank: number;
  fcfs_position: number;
  arrival_order: number;
  patient_name: string;
  age: number | null;
  sex: string;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  pulse: number | null;
  temp_c: number | null;
  spo2: number | null;
  complaint: string;
  known_conditions: string;
  medications: string;
  esi_level: number;
  esi_label: string;
  department: string;
  override_triggered: boolean;
  override_rules: string[];
  sanitizer_warnings: string[];
  detected_red_flags: string[];
  asymmetric_escalation: boolean;
  asymmetric_risk_score: number;
  fcfs_wait_mins: number;
  triage_wait_mins: number;
  wait_time_saved_mins: number;
  latency_ms: number;
}

interface NurseEscalation {
  id: number;
  patient_name: string;
  age: number | null;
  sex: string;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  pulse: number | null;
  temp_c: number | null;
  spo2: number | null;
  complaint: string;
  message: string;
  sanitizer_warnings: string[];
  abstention_reasons: string[];
  latency_ms: number;
}

interface Metrics {
  active_waiting_patients: number;
  emergencies_prioritized: number;
  nurse_escalations_count: number;
  avg_emergency_wait_reduction_mins: number;
  last_triage_latency_ms: number;
  num_doctors: number;
  minutes_per_consultation: number;
  esi_breakdown: Record<string, number>;
}

interface PresetCase {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  accentClass: string;
  data: PatientFormState;
}

const EMPTY_FORM: PatientFormState = {
  patient_name: "",
  age: "",
  sex: "M",
  systolic_bp: "",
  diastolic_bp: "",
  pulse: "",
  temp_c: "",
  spo2: "",
  complaint: "",
  known_conditions: "",
  medications: "",
};

const EVALUATOR_PRESETS: PresetCase[] = [
  {
    id: "critical-cardiac",
    badge: "ESI 1 · Override",
    title: "1. Worked Example (Critical Cardiac)",
    subtitle: "58M · BP 84/50 · SpO2 89% · seene mein dard aur paseena",
    accentClass:
      "border-red-300 bg-red-50 hover:bg-red-100 text-red-950",
    data: {
      patient_name: "Arvind Patel",
      age: "58",
      sex: "M",
      systolic_bp: "84",
      diastolic_bp: "50",
      pulse: "118",
      temp_c: "36.8",
      spo2: "89",
      complaint: "seene mein dard aur paseena",
      known_conditions: "",
      medications: "",
    },
  },
  {
    id: "corrupted-vitals",
    badge: "ABSTAIN · Safety",
    title: "2. Corrupted Vitals (Nurse Abstention)",
    subtitle: "42F · BP 0/0 · Temp 96°C · chakkar aa raha hai",
    accentClass:
      "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950",
    data: {
      patient_name: "Priya Nair",
      age: "42",
      sex: "F",
      systolic_bp: "0",
      diastolic_bp: "0",
      pulse: "88",
      temp_c: "96",
      spo2: "97",
      complaint: "chakkar aa raha hai",
      known_conditions: "",
      medications: "",
    },
  },
  {
    id: "asymmetric-nlp",
    badge: "ESI 2 · 20x NLP",
    title: "3. Asymmetric NLP Escalation",
    subtitle: "64M · Normal Vitals · left arm numbness & chest tightness",
    accentClass:
      "border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-950",
    data: {
      patient_name: "Mohan Lal",
      age: "64",
      sex: "M",
      systolic_bp: "134",
      diastolic_bp: "84",
      pulse: "94",
      temp_c: "37.1",
      spo2: "96",
      complaint: "left arm numbness and heavy chest tightness",
      known_conditions: "",
      medications: "",
    },
  },
  {
    id: "routine-mild",
    badge: "ESI 4 · Routine",
    title: "4. Routine Mild Case",
    subtitle: "24F · BP 118/76 · Temp 38.1°C · halka bukhar aur sardi",
    accentClass:
      "border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-950",
    data: {
      patient_name: "Neha Sharma",
      age: "24",
      sex: "F",
      systolic_bp: "118",
      diastolic_bp: "76",
      pulse: "82",
      temp_c: "38.1",
      spo2: "99",
      complaint: "halka bukhar aur sardi",
      known_conditions: "",
      medications: "",
    },
  },
];

function getEsiBadgeStyles(level: number | null): {
  pill: string;
  cardBorder: string;
  shortLabel: string;
} {
  switch (level) {
    case 1:
      return {
        pill: "bg-red-600 text-white ring-2 ring-red-200",
        cardBorder: "border-red-400 bg-red-50/70",
        shortLabel: "ESI 1 · Resuscitation",
      };
    case 2:
      return {
        pill: "bg-orange-600 text-white ring-2 ring-orange-200",
        cardBorder: "border-orange-400 bg-orange-50/70",
        shortLabel: "ESI 2 · Emergent",
      };
    case 3:
      return {
        pill: "bg-amber-500 text-slate-950",
        cardBorder: "border-amber-300 bg-amber-50/60",
        shortLabel: "ESI 3 · Urgent",
      };
    case 4:
      return {
        pill: "bg-sky-600 text-white",
        cardBorder: "border-sky-300 bg-sky-50/60",
        shortLabel: "ESI 4 · Less Urgent",
      };
    case 5:
    default:
      return {
        pill: "bg-emerald-600 text-white",
        cardBorder: "border-emerald-300 bg-emerald-50/60",
        shortLabel: "ESI 5 · Non-Urgent",
      };
  }
}

function formatWait(mins: number, esiLevel: number): string {
  if (mins <= 0) {
    return esiLevel <= 2 ? "<2 min" : "0 min";
  }
  return `${mins} min`;
}

function toNullableNumber(val: string): number | null {
  const trimmed = val.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

function toNullableInt(val: string): number | null {
  const trimmed = val.trim();
  if (trimmed === "") return null;
  const parsed = parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export default function OpdTriageDashboard() {
  const [form, setForm] = useState<PatientFormState>(EMPTY_FORM);
  const [queue, setQueue] = useState<QueuePatient[]>([]);
  const [escalations, setEscalations] = useState<NurseEscalation[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({
    active_waiting_patients: 0,
    emergencies_prioritized: 0,
    nurse_escalations_count: 0,
    avg_emergency_wait_reduction_mins: 0,
    last_triage_latency_ms: 0,
    num_doctors: 2,
    minutes_per_consultation: 10,
    esi_breakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
  });

  const [lastAssessment, setLastAssessment] = useState<TriageAssessment | null>(
    null
  );
  const [lastQueueEntry, setLastQueueEntry] = useState<QueuePatient | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [backendConnected, setBackendConnected] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/queue`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setQueue(data.queue || []);
      setEscalations(data.nurse_escalations || []);
      if (data.metrics) setMetrics(data.metrics);
      setBackendConnected(true);
      setErrorMsg(null);
    } catch {
      setBackendConnected(false);
      setErrorMsg(
        `Cannot reach FastAPI backend at ${API_BASE}. Start it with: uvicorn main:app --reload --port 8000`
      );
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialQueue() {
      try {
        const res = await fetch(`${API_BASE}/api/queue`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        setQueue(data.queue || []);
        setEscalations(data.nurse_escalations || []);
        if (data.metrics) setMetrics(data.metrics);
        setBackendConnected(true);
        setErrorMsg(null);
      } catch {
        if (cancelled) return;
        setBackendConnected(false);
        setErrorMsg(
          `Cannot reach FastAPI backend at ${API_BASE}. Start it with: uvicorn main:app --reload --port 8000`
        );
      }
    }
    void loadInitialQueue();
    return () => {
      cancelled = true;
    };
  }, []);

  const submitTriage = async (payloadForm: PatientFormState) => {
    if (!payloadForm.patient_name.trim()) {
      setErrorMsg("Please enter a patient name before assessing.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const body = {
      patient_name: payloadForm.patient_name.trim(),
      age: toNullableInt(payloadForm.age),
      sex: payloadForm.sex || "Unknown",
      systolic_bp: toNullableNumber(payloadForm.systolic_bp),
      diastolic_bp: toNullableNumber(payloadForm.diastolic_bp),
      pulse: toNullableNumber(payloadForm.pulse),
      temp_c: toNullableNumber(payloadForm.temp_c),
      spo2: toNullableNumber(payloadForm.spo2),
      complaint: payloadForm.complaint,
      known_conditions: payloadForm.known_conditions,
      medications: payloadForm.medications,
    };

    try {
      const res = await fetch(`${API_BASE}/api/triage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Triage request failed (${res.status}): ${text}`);
      }
      const data = await res.json();
      setLastAssessment(data.assessment);
      setLastQueueEntry(data.queue_entry || null);
      setQueue(data.queue || []);
      setEscalations(data.nurse_escalations || []);
      if (data.metrics) setMetrics(data.metrics);
      setBackendConnected(true);
    } catch (err) {
      setBackendConnected(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to connect to triage backend."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTriage(form);
  };

  const handlePresetClick = async (preset: PresetCase) => {
    setForm(preset.data);
    await submitTriage(preset.data);
  };

  const handleResetQueue = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/reset`, { method: "POST" });
      if (!res.ok) throw new Error(`Reset failed (${res.status})`);
      const data = await res.json();
      setQueue(data.queue || []);
      setEscalations(data.nurse_escalations || []);
      if (data.metrics) setMetrics(data.metrics);
      setLastAssessment(null);
      setLastQueueEntry(null);
      setForm(EMPTY_FORM);
      setBackendConnected(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reset demo queue."
      );
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field: keyof PatientFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Command Header */}
      <header className="border-b border-slate-200 bg-white shadow-xs">
        <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-700 text-white font-bold text-lg shadow-xs">
                +
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    TriageGuard · OPD Triage Command Center
                  </h1>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200">
                    HC-01 · Local-First
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  4-Stage Pipeline: Vitals Sanitizer → Hard ESI Overrides →
                  Multilingual NLP + 20× Asymmetric Scorer → Nurse Abstention
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
                  backendConnected
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-red-50 text-red-800 border-red-200"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    backendConnected ? "bg-emerald-500" : "bg-red-500"
                  }`}
                />
                {backendConnected
                  ? "FastAPI + SQLite Online"
                  : "Backend Offline"}
              </span>
              <button
                type="button"
                onClick={handleResetQueue}
                disabled={loading}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Reset Demo Queue
              </button>
            </div>
          </div>

          {/* 4 One-Click Evaluator Preset Buttons */}
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                1-Click Round 1 Evaluator Scenarios (Auto-Fill &amp; Assess)
              </span>
              <span className="text-[11px] text-slate-500">
                Zero External APIs · Deterministic + Cost-Sensitive
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {EVALUATOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handlePresetClick(preset)}
                  className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition cursor-pointer disabled:opacity-50 ${preset.accentClass}`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold">{preset.title}</span>
                    <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide border border-black/10">
                      {preset.badge}
                    </span>
                  </div>
                  <span className="mt-0.5 line-clamp-1 text-[11px] opacity-85">
                    {preset.subtitle}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 space-y-4">
        {errorMsg && (
          <div className="flex items-center justify-between rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-900">
            <span className="font-medium">{errorMsg}</span>
            <button
              type="button"
              onClick={fetchQueue}
              className="ml-4 rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top KPI Bar */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Waiting Patients
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                {metrics.active_waiting_patients}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                ESI 4-5 backlog:{" "}
                {(metrics.esi_breakdown["4"] || 0) +
                  (metrics.esi_breakdown["5"] || 0)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Emergencies Prioritized
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-red-600">
                {metrics.emergencies_prioritized}
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                ESI 1: {metrics.esi_breakdown["1"] || 0} · ESI 2:{" "}
                {metrics.esi_breakdown["2"] || 0}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Avg Emergency Wait Reduction
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-emerald-700">
                {metrics.emergencies_prioritized > 0
                  ? `${metrics.avg_emergency_wait_reduction_mins} min`
                  : "—"}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {metrics.num_doctors} doctors ·{" "}
                {metrics.minutes_per_consultation}m/consult
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Last Triage Latency
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                {metrics.last_triage_latency_ms.toFixed(1)} ms
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                &lt;200ms SLA
              </span>
            </div>
          </div>
        </section>

        {/* Main 2-Column Workspace */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT PANEL: Nurse Intake Form */}
          <div className="lg:col-span-4">
            <form
              onSubmit={handleFormSubmit}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Nurse Triage Intake Desk
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Enter vitals &amp; complaint (English or Hindi/Hinglish)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForm(EMPTY_FORM)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-6">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Patient Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Arvind Patel"
                    value={form.patient_name}
                    onChange={(e) =>
                      updateField("patient_name", e.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    placeholder="58"
                    value={form.age}
                    onChange={(e) => updateField("age", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Sex
                  </label>
                  <select
                    value={form.sex}
                    onChange={(e) => updateField("sex", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    <option value="M">M</option>
                    <option value="F">F</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* Vitals Grid */}
              <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/80">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Measured Vitals
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Systolic BP
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="120"
                      value={form.systolic_bp}
                      onChange={(e) =>
                        updateField("systolic_bp", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Diastolic BP
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="80"
                      value={form.diastolic_bp}
                      onChange={(e) =>
                        updateField("diastolic_bp", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Pulse (bpm)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="78"
                      value={form.pulse}
                      onChange={(e) => updateField("pulse", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Temp (°C)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="37.0"
                      value={form.temp_c}
                      onChange={(e) => updateField("temp_c", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      SpO2 (%)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="98"
                      value={form.spo2}
                      onChange={(e) => updateField("spo2", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Chief Complaint (English / Hinglish)
                </label>
                <textarea
                  rows={2}
                  placeholder='e.g. "seene mein dard aur paseena" or "saans phool rahi hai"'
                  value={form.complaint}
                  onChange={(e) => updateField("complaint", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Known Conditions
                  </label>
                  <input
                    type="text"
                    placeholder="HTN, Diabetes, CAD"
                    value={form.known_conditions}
                    onChange={(e) =>
                      updateField("known_conditions", e.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Medications
                  </label>
                  <input
                    type="text"
                    placeholder="Aspirin, Insulin"
                    value={form.medications}
                    onChange={(e) => updateField("medications", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-1 flex gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Assessing..." : "Assess & Route Patient"}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResetQueue}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </form>
          </div>

          {/* RIGHT PANEL: Decision Card + Nurse Escalation Desk + Live Queue */}
          <div className="lg:col-span-8 space-y-4">
            {/* Triage Decision Card */}
            {!lastAssessment ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center shadow-xs">
                <div className="text-sm font-bold text-slate-800">
                  OPD Backlog Active — {metrics.active_waiting_patients} Walk-In
                  Patients Waiting
                </div>
                <p className="mt-1 text-xs text-slate-600 max-w-xl mx-auto">
                  The queue below is seeded with mild ESI 4–5 walk-ins. Click
                  any of the <strong>4 Evaluator Preset Buttons</strong> above
                  or submit the Nurse Intake Form to watch critical cases jump
                  ahead in real time, asymmetric NLP catch silent cardiac
                  risks, or corrupted vitals safely abstain.
                </p>
              </div>
            ) : lastAssessment.status === "ABSTAIN" ? (
              /* HIGH-ALERT ABSTENTION BANNER */
              <div className="rounded-xl border-2 border-red-500 bg-red-50 p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-white">
                      SAFETY ABSTENTION TRIGGERED
                    </div>
                    <h3 className="mt-2 text-xl font-extrabold text-red-950">
                      &ldquo;{lastAssessment.message}&rdquo;
                    </h3>
                    <p className="mt-0.5 text-xs font-semibold text-red-800">
                      Routed to: {lastAssessment.department} · Not inserted into
                      automated consultation queue
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="rounded bg-white px-2.5 py-1 text-xs font-bold text-red-900 border border-red-200">
                      Latency: {lastAssessment.latency_ms.toFixed(2)} ms
                    </span>
                  </div>
                </div>

                {lastAssessment.sanitizer_warnings.length > 0 && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-white p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                      Vitals Sanitizer Warnings
                    </div>
                    <ul className="mt-1 list-disc pl-4 text-xs font-medium text-red-950 space-y-0.5">
                      {lastAssessment.sanitizer_warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {lastAssessment.abstention_reasons.length > 0 && (
                  <div className="mt-2 text-xs text-red-900">
                    <span className="font-bold">Abstention Trigger: </span>
                    {lastAssessment.abstention_reasons.join(" · ")}
                  </div>
                )}
              </div>
            ) : (
              /* TRIAGED RESULT CARD */
              <div
                className={`rounded-xl border-2 p-4 shadow-sm ${
                  getEsiBadgeStyles(lastAssessment.esi_level).cardBorder
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide ${
                          getEsiBadgeStyles(lastAssessment.esi_level).pill
                        }`}
                      >
                        {lastAssessment.esi_label}
                      </span>
                      <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white">
                        Dept: {lastAssessment.department}
                      </span>
                      {lastAssessment.override_triggered && (
                        <span className="rounded-full bg-red-700 px-2.5 py-1 text-[11px] font-bold text-white">
                          HARD-CODED OVERRIDE
                        </span>
                      )}
                      {lastAssessment.asymmetric_escalation && (
                        <span className="rounded-full bg-orange-700 px-2.5 py-1 text-[11px] font-bold text-white">
                          20× ASYMMETRIC ESCALATION
                        </span>
                      )}
                    </div>

                    {lastQueueEntry && (
                      <div className="text-sm font-bold text-slate-900">
                        {lastQueueEntry.patient_name} · Queue Rank:{" "}
                        <span className="text-teal-800">
                          #{lastQueueEntry.fcfs_position} (FCFS) → #
                          {lastQueueEntry.triage_rank} (Triage)
                        </span>{" "}
                        · Est. Wait:{" "}
                        <span className="underline decoration-teal-600">
                          {lastQueueEntry.fcfs_wait_mins} min →{" "}
                          {formatWait(
                            lastQueueEntry.triage_wait_mins,
                            lastQueueEntry.esi_level
                          )}
                        </span>
                        {lastQueueEntry.wait_time_saved_mins > 0 && (
                          <span className="ml-2 rounded bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
                            {lastQueueEntry.wait_time_saved_mins} min saved
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="text-right text-xs font-semibold text-slate-700 space-y-1">
                    <div className="rounded bg-white/90 px-2.5 py-1 border border-slate-200">
                      Latency: {lastAssessment.latency_ms.toFixed(2)} ms
                    </div>
                    <div className="text-[11px] text-slate-600">
                      20× Loss Ratio: {lastAssessment.under_triage_expected_loss.toFixed(2)} vs{" "}
                      {lastAssessment.over_triage_expected_loss.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Fired Rules, Red Flags & Warnings */}
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {lastAssessment.override_rules.length > 0 && (
                    <div className="rounded-lg border border-red-200 bg-white/90 p-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                        Hard-Coded Rules Fired
                      </div>
                      <ul className="mt-1 list-disc pl-4 text-xs font-semibold text-red-950">
                        {lastAssessment.override_rules.map((rule, idx) => (
                          <li key={idx}>{rule}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {lastAssessment.detected_red_flags.length > 0 && (
                    <div className="rounded-lg border border-orange-200 bg-white/90 p-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-orange-800">
                        Multilingual NLP Red Flags
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {lastAssessment.detected_red_flags.map((flag, idx) => (
                          <span
                            key={idx}
                            className="rounded bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-950 border border-orange-200"
                          >
                            {flag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {lastAssessment.sanitizer_warnings.length > 0 && (
                  <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                    <span className="font-bold">Sanitizer Notice: </span>
                    {lastAssessment.sanitizer_warnings.join(" · ")}
                  </div>
                )}

                {lastAssessment.rationale.length > 0 && (
                  <div className="mt-2.5 rounded-lg bg-white/80 p-2.5 border border-slate-200/80">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Decision Rationale
                    </div>
                    <ul className="mt-1 list-disc pl-4 text-xs text-slate-700 space-y-0.5">
                      {lastAssessment.rationale.map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Nurse Escalation Desk (if any abstained patients exist) */}
            {escalations.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-950">
                    Nurse Escalation Desk ({escalations.length} Pending Manual
                    Check)
                  </h3>
                  <span className="text-[11px] font-semibold text-amber-800">
                    Held out of automated queue for safety
                  </span>
                </div>
                <div className="space-y-1.5">
                  {escalations.map((esc) => (
                    <div
                      key={esc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          {esc.patient_name}
                        </span>{" "}
                        <span className="text-slate-500">
                          ({esc.age ?? "?"}
                          {esc.sex}) · &ldquo;{esc.complaint || "—"}&rdquo;
                        </span>
                        <div className="text-[11px] text-red-700 font-medium mt-0.5">
                          {esc.sanitizer_warnings.length > 0
                            ? esc.sanitizer_warnings.join(" · ")
                            : esc.abstention_reasons.join(" · ")}
                        </div>
                      </div>
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800 border border-red-200">
                        {esc.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Re-Ranked OPD Queue Table */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 bg-slate-50/70">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Live Re-Ranked OPD Consultation Queue
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Sorted deterministically by (ESI Level ASC, Arrival Order
                    ASC) · {metrics.num_doctors} Doctors @{" "}
                    {metrics.minutes_per_consultation} min/patient
                  </p>
                </div>
                <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                  {queue.length} Patients Queued
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Rank</th>
                      <th className="px-3 py-2.5">FCFS → Rank</th>
                      <th className="px-3 py-2.5">Patient &amp; Vitals</th>
                      <th className="px-3 py-2.5">Complaint &amp; Signals</th>
                      <th className="px-3 py-2.5">ESI</th>
                      <th className="px-3 py-2.5">Department</th>
                      <th className="px-3 py-2.5">Wait Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {queue.map((p) => {
                      const isJustAdded =
                        lastQueueEntry && lastQueueEntry.id === p.id;
                      const esiStyle = getEsiBadgeStyles(p.esi_level);
                      return (
                        <tr
                          key={p.id}
                          className={
                            isJustAdded
                              ? "bg-teal-50/70 ring-1 ring-inset ring-teal-300"
                              : p.esi_level === 1
                              ? "bg-red-50/40"
                              : p.esi_level === 2
                              ? "bg-orange-50/30"
                              : "hover:bg-slate-50"
                          }
                        >
                          <td className="px-3 py-2.5 font-extrabold text-slate-900">
                            #{p.triage_rank}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span className="font-mono text-slate-600">
                              #{p.fcfs_position}
                            </span>{" "}
                            <span className="text-slate-400">→</span>{" "}
                            <span
                              className={`font-mono font-bold ${
                                p.triage_rank < p.fcfs_position
                                  ? "text-emerald-700"
                                  : "text-slate-700"
                              }`}
                            >
                              #{p.triage_rank}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{p.patient_name}</span>
                              <span className="font-normal text-slate-500">
                                ({p.age ?? "?"}
                                {p.sex})
                              </span>
                              {isJustAdded && (
                                <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  NEW
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              BP {p.systolic_bp ?? "?"}/{p.diastolic_bp ?? "?"}{" "}
                              · P {p.pulse ?? "?"} · {p.temp_c ?? "?"}°C · SpO2{" "}
                              {p.spo2 ?? "?"}%
                            </div>
                          </td>
                          <td className="px-3 py-2.5 max-w-[260px]">
                            <div className="font-medium text-slate-800 truncate">
                              {p.complaint}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {p.override_triggered && (
                                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                                  Override
                                </span>
                              )}
                              {p.asymmetric_escalation && (
                                <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800">
                                  20× Escalated
                                </span>
                              )}
                              {p.detected_red_flags.slice(0, 2).map((rf, i) => (
                                <span
                                  key={i}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                                >
                                  {rf}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${esiStyle.pill}`}
                            >
                              ESI {p.esi_level}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-slate-800">
                            {p.department}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-mono text-[11px] text-slate-700">
                              {p.fcfs_wait_mins}m →{" "}
                              <span className="font-bold text-slate-950">
                                {formatWait(p.triage_wait_mins, p.esi_level)}
                              </span>
                            </div>
                            {p.wait_time_saved_mins > 0 ? (
                              <span className="inline-block mt-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                -{p.wait_time_saved_mins} min saved
                              </span>
                            ) : p.wait_time_saved_mins < 0 ? (
                              <span className="inline-block mt-0.5 text-[10px] text-slate-400">
                                +{Math.abs(p.wait_time_saved_mins)}m shifted
                              </span>
                            ) : (
                              <span className="inline-block mt-0.5 text-[10px] text-slate-400">
                                unchanged
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
