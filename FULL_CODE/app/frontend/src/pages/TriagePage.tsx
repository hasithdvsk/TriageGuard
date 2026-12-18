import { type FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock, Flag, Mic, MicOff, ShieldAlert, Stethoscope } from "lucide-react";
import { api, type IntakePayload, type SamplePreset, type TriageResult } from "../api/client";
import { LevelBadge } from "../components/LevelBadge";

const INITIAL_FORM: IntakePayload = {
  age_years: 45,
  age_months: null,
  sex: "M",
  pregnant: "",
  arrival_mode: "walk-in",
  bp_systolic: 120,
  bp_diastolic: 80,
  pulse_bpm: 82,
  temp_c: 37.0,
  spo2_pct: 98,
  chief_complaint: "",
  known_conditions: "",
  current_medications: "",
  add_to_queue: true,
};

export function TriagePage() {
  const location = useLocation();
  const [form, setForm] = useState<IntakePayload>(INITIAL_FORM);
  const [presets, setPresets] = useState<SamplePreset[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dictating, setDictating] = useState(false);
  const [dictateLang, setDictateLang] = useState<"en-IN" | "hi-IN" | "ta-IN" | "te-IN" | "mr-IN" | "bn-IN">("en-IN");
  const recRef = useRef<{ stop: () => void } | null>(null);

  // Override state
  const [showOverride, setShowOverride] = useState(false);
  const [ovLevel, setOvLevel] = useState("2");
  const [ovDept, setOvDept] = useState("Emergency/Casualty");
  const [ovClinician, setOvClinician] = useState("Duty Triage Nurse");
  const [ovReason, setOvReason] = useState("");
  const [ovSaved, setOvSaved] = useState<string | null>(null);

  useEffect(() => {
    api.samples().then((d) => setPresets(d.samples)).catch(() => {});
    api.reference().then((d) => setDepartments(d.departments)).catch(() => {});
  }, []);

  useEffect(() => {
    const prefill = (location.state as { prefill?: IntakePayload } | null)?.prefill;
    if (prefill) {
      const merged: IntakePayload = { ...INITIAL_FORM, ...prefill, add_to_queue: true };
      setForm(merged);
      runTriage(merged);
    }
    return () => {
      recRef.current?.stop();
    };
  }, [location.state]);

  function toggleComplaintDictation() {
    if (dictating) {
      recRef.current?.stop();
      setDictating(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Browser speech recognition is unavailable; please type the chief complaint.");
      return;
    }
    const rec = new Ctor();
    rec.lang = dictateLang;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript ?? "";
      setDictating(false);
      if (spoken.trim()) {
        setForm((prev) => ({
          ...prev,
          chief_complaint: prev.chief_complaint ? `${prev.chief_complaint} ${spoken.trim()}` : spoken.trim(),
        }));
      }
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    recRef.current = rec;
    setError(null);
    setDictating(true);
    rec.start();
  }

  async function runTriage(payload: IntakePayload) {
    setSubmitting(true);
    setError(null);
    setOvSaved(null);
    try {
      const res = await api.triage(payload);
      setResult(res);
      setOvLevel(String(res.triage_level));
      if (res.department) setOvDept(res.department);
      setShowOverride(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assess visit");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runTriage(form);
  }

  function applyPreset(rec: IntakePayload) {
    const merged: IntakePayload = {
      ...INITIAL_FORM,
      ...rec,
      age_months: rec.age_months ?? null,
      bp_systolic: rec.bp_systolic ?? null,
      bp_diastolic: rec.bp_diastolic ?? null,
      pulse_bpm: rec.pulse_bpm ?? null,
      temp_c: rec.temp_c ?? null,
      spo2_pct: rec.spo2_pct ?? null,
      known_conditions: rec.known_conditions ?? "",
      current_medications: rec.current_medications ?? "",
      add_to_queue: true,
    };
    setForm(merged);
    runTriage(merged);
  }

  async function handleOverride(e: FormEvent) {
    e.preventDefault();
    if (!result) return;
    const resp = await api.override({
      visit_id: result.visit_id,
      override_level: ovLevel,
      override_department: ovDept,
      clinician_name: ovClinician,
      reason: ovReason,
    });
    setOvSaved(`Override recorded: Level ${resp.override.override_level} (${resp.override.override_department || "ABSTAIN"})`);
    setOvReason("");
  }

  const parseNum = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <main className="py-10">
      <div className="tg-container">
        <div className="tg-grid">
          {/* Header aligned to grid col 1 */}
          <div className="col-span-12 flex flex-col gap-2 pb-4 border-b" style={{ borderColor: "var(--line)" }}>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Live OPD Triage Desk
            </h1>
            <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
              Clinician-assisting decision support · Synthetic data, not for clinical use · Target inference &lt; 200 ms.
            </p>
          </div>

          {/* Preset chips */}
          {presets.length > 0 && (
            <div className="col-span-12 flex flex-wrap items-center gap-2">
              <span className="type-14 font-medium mr-1" style={{ color: "var(--muted)" }}>
                Test presets:
              </span>
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p.record)}
                  className="rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--line)",
                    color: "var(--ink)",
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {/* Left: Intake Form */}
          <section className="col-span-12 lg:col-span-6">
            <form onSubmit={handleSubmit} className="tg-card p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Intake Form
                </h2>
                <button
                  type="button"
                  onClick={() => setForm(INITIAL_FORM)}
                  className="text-xs font-medium underline bg-transparent border-0 cursor-pointer"
                  style={{ color: "var(--muted)" }}
                >
                  Reset form
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Age (years)</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={form.age_years}
                    onChange={(e) => setForm({ ...form, age_years: Number(e.target.value || 0) })}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Age (months &lt;2y)</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    placeholder="blank if ≥2y"
                    value={form.age_months ?? ""}
                    onChange={(e) => setForm({ ...form, age_months: parseNum(e.target.value) })}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Sex</span>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value })}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  >
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Pregnant (F 15–49)</span>
                  <select
                    value={form.pregnant ?? ""}
                    onChange={(e) => setForm({ ...form, pregnant: e.target.value })}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  >
                    <option value="">N/A / Blank</option>
                    <option value="N">No (N)</option>
                    <option value="Y">Yes (Y)</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Arrival mode</span>
                  <select
                    value={form.arrival_mode}
                    onChange={(e) => setForm({ ...form, arrival_mode: e.target.value })}
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  >
                    <option value="walk-in">Walk-in</option>
                    <option value="brought by family">Brought by family</option>
                    <option value="ambulance-referred">Ambulance-referred</option>
                  </select>
                </label>
              </div>

              <div className="rounded-xl border p-4" style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}>
                <div className="type-14 font-medium mb-3" style={{ color: "var(--ink)" }}>
                  Recorded vitals (0, °F, or swapped values are cleaned automatically)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { key: "bp_systolic", label: "Sys BP" },
                    { key: "bp_diastolic", label: "Dia BP" },
                    { key: "pulse_bpm", label: "Pulse" },
                    { key: "temp_c", label: "Temp" },
                    { key: "spo2_pct", label: "SpO2 %" },
                  ].map((f) => (
                    <label key={f.key} className="flex flex-col gap-1 text-xs">
                      <span style={{ color: "var(--muted)" }}>{f.label}</span>
                      <input
                        type="number"
                        step="any"
                        value={(form[f.key as keyof IntakePayload] as number | null) ?? ""}
                        onChange={(e) => setForm({ ...form, [f.key]: parseNum(e.target.value) })}
                        className="rounded-lg border px-2.5 py-1.5 text-sm"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)", color: "var(--ink)" }}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 type-14">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span style={{ color: "var(--muted)" }}>Chief complaint (English, Hinglish, Devanagari, or Indic Latin)</span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Dictation language"
                      value={dictateLang}
                      onChange={(e) => setDictateLang(e.target.value as typeof dictateLang)}
                      className="rounded-lg border px-2 py-1 text-xs"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                    >
                      <option value="en-IN">EN (IN)</option>
                      <option value="hi-IN">हिन्दी</option>
                      <option value="ta-IN">தமிழ்</option>
                      <option value="te-IN">తెలుగు</option>
                      <option value="mr-IN">मराठी</option>
                      <option value="bn-IN">বাংলা</option>
                    </select>
                    <button
                      type="button"
                      onClick={toggleComplaintDictation}
                      className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer"
                      style={{
                        borderColor: dictating ? "var(--l1)" : "var(--line)",
                        backgroundColor: dictating ? "var(--l1)" : "var(--surface)",
                        color: dictating ? "#FFFFFF" : "var(--ink)",
                      }}
                    >
                      {dictating ? <MicOff size={13} aria-hidden="true" /> : <Mic size={13} aria-hidden="true" />}
                      <span>{dictating ? "Stop" : "Dictate"}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={form.chief_complaint}
                  onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })}
                  placeholder="e.g. subah se pet mein gas aur ghabrahat ho rahi hai, pasina aa raha hai"
                  className="rounded-lg border px-3 py-2 text-sm"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Known conditions</span>
                  <input
                    type="text"
                    value={form.known_conditions}
                    onChange={(e) => setForm({ ...form, known_conditions: e.target.value })}
                    placeholder="sugar; HTN; COPD"
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 type-14">
                  <span style={{ color: "var(--muted)" }}>Current medications</span>
                  <input
                    type="text"
                    value={form.current_medications}
                    onChange={(e) => setForm({ ...form, current_medications: e.target.value })}
                    placeholder="Glucochand 500; Amlochand 5"
                    className="rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
                  <input
                    type="checkbox"
                    checked={form.add_to_queue ?? true}
                    onChange={(e) => setForm({ ...form, add_to_queue: e.target.checked })}
                  />
                  <span>Add to waiting queue</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full px-6 py-3 text-sm font-semibold border-0 cursor-pointer"
                  style={{ backgroundColor: "var(--accent)", color: "#FFFFFF" }}
                >
                  {submitting ? "Assessing…" : "Assess patient"}
                </button>
              </div>
              {error && <p className="type-14 m-0" style={{ color: "var(--l1)" }}>{error}</p>}
            </form>
          </section>

          {/* Right: Instant Result Card (150ms fade only) */}
          <section className="col-span-12 lg:col-span-6">
            {!result ? (
              <div className="tg-card p-10 flex flex-col items-start gap-3">
                <Stethoscope size={24} style={{ color: "var(--accent)" }} aria-hidden="true" />
                <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                  Awaiting patient intake
                </h2>
                <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                  Choose a test preset above or submit the form to view level, department, red-flag evidence, fired escalation rules, and data-quality warnings.
                </p>
              </div>
            ) : (
              <div
                key={result.visit_id + String(result.inference_ms)}
                className="tg-card p-6 flex flex-col gap-5 transition-opacity duration-150"
              >
                {/* Prominent ABSTAIN Banner */}
                {result.triage_level === "ABSTAIN" && (
                  <div
                    role="alert"
                    className="rounded-xl border p-4 flex items-start gap-3"
                    style={{
                      backgroundColor: "#0B1220",
                      color: "#F7F7F5",
                      borderColor: "#0B1220",
                    }}
                  >
                    <AlertTriangle size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-heading font-semibold text-sm">
                        ABSTAIN — Cannot assess safely from intake form
                      </div>
                      <p className="text-xs m-0 mt-1 opacity-85">
                        Complaint is uninformative and ≤ 1 vital is usable. Send directly to Duty Triage Nurse for immediate visual &amp; vital assessment.
                      </p>
                    </div>
                  </div>
                )}

                {/* Top Summary */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5" style={{ borderColor: "var(--line)" }}>
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <LevelBadge level={result.triage_level} size="lg" />
                      {result.was_escalated_by_rule && (
                        <span
                          className="tg-badge"
                          style={{ backgroundColor: "var(--bg)", color: "var(--ink)", border: "1px solid var(--ink)" }}
                        >
                          Escalated by rule
                        </span>
                      )}
                    </div>
                    <div className="type-18 font-heading font-semibold" style={{ color: "var(--ink)" }}>
                      {result.department || "Direct Nurse Assessment (No Department)"}
                    </div>
                    <div className="text-xs flex flex-wrap items-center gap-3" style={{ color: "var(--muted)" }}>
                      <span>Visit {result.visit_id}</span>
                      <span>ML suggested: {result.ml_suggested_level}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} aria-hidden="true" />
                        {result.inference_ms} ms
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Confidence
                    </div>
                    <div className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                      {Math.round(result.confidence * 100)}%
                    </div>
                  </div>
                </div>

                {/* Data Quality Warnings */}
                {result.data_quality_warnings.length > 0 && (
                  <div className="rounded-xl border p-4" style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}>
                    <div className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                      Data-quality warnings
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {result.data_quality_warnings.map((w) => (
                        <span
                          key={w}
                          className="tg-badge"
                          style={{ backgroundColor: "var(--surface)", border: "1px solid var(--line)", color: "var(--ink)" }}
                        >
                          {w}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Cleaned Vitals */}
                <div className="grid grid-cols-5 gap-2 text-center">
                  {[
                    {
                      k: "Clean BP",
                      v:
                        result.cleaned_vitals.sbp != null && result.cleaned_vitals.dbp != null
                          ? `${Math.round(result.cleaned_vitals.sbp)}/${Math.round(result.cleaned_vitals.dbp)}`
                          : "—",
                    },
                    { k: "Pulse", v: result.cleaned_vitals.hr != null ? `${Math.round(result.cleaned_vitals.hr)}` : "—" },
                    { k: "Temp °C", v: result.cleaned_vitals.temp_c != null ? `${result.cleaned_vitals.temp_c}` : "—" },
                    { k: "SpO2 %", v: result.cleaned_vitals.spo2_pct != null ? `${Math.round(result.cleaned_vitals.spo2_pct)}%` : "—" },
                    { k: "Usable", v: `${result.cleaned_vitals.n_usable_vitals}/4` },
                  ].map((c) => (
                    <div key={c.k} className="rounded-lg border p-2.5" style={{ borderColor: "var(--line)" }}>
                      <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                        {c.k}
                      </div>
                      <div className="text-sm font-semibold mt-0.5" style={{ color: "var(--ink)" }}>
                        {c.v}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Fired Escalation Rules */}
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                    <ShieldAlert size={14} style={{ color: "var(--accent)" }} aria-hidden="true" />
                    <span>Hard-coded rules fired ({result.fired_rules.length})</span>
                  </div>
                  {result.fired_rules.length === 0 ? (
                    <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                      No critical-vital escalation fired; expected-cost policy selected optimal level.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {result.fired_rules.map((r) => (
                        <div
                          key={r.rule_id + r.reason}
                          className="rounded-lg border px-3 py-2 text-xs"
                          style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                        >
                          <span className="font-mono font-semibold" style={{ color: "var(--accent)" }}>
                            {r.rule_id}
                          </span>{" "}
                          <span style={{ color: "var(--ink)" }}>— {r.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Red Flags with Evidence */}
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                    <Flag size={14} style={{ color: "var(--l1)" }} aria-hidden="true" />
                    <span>Detected red flags ({result.red_flags.length})</span>
                  </div>
                  {!result.red_flags_detail || result.red_flags_detail.length === 0 ? (
                    <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                      No red-flag codes detected.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {result.red_flags_detail.map((rf) => (
                        <div key={rf.code} className="rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold" style={{ color: "var(--ink)" }}>
                              {rf.code}
                            </span>
                            {rf.score != null && (
                              <span className="text-xs" style={{ color: "var(--muted)" }}>
                                p = {(rf.score * 100).toFixed(0)}%
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-medium mt-1" style={{ color: "var(--accent)" }}>
                            {rf.evidence}
                          </div>
                          <div className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                            {rf.definition}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Human-in-the-loop Override */}
                <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink)" }}>
                      Clinician override
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOverride((v) => !v)}
                      className="rounded-full border px-3 py-1 text-xs font-medium bg-transparent cursor-pointer"
                      style={{ borderColor: "var(--line)", color: "var(--ink)" }}
                    >
                      {showOverride ? "Close" : "Override decision"}
                    </button>
                  </div>

                  {ovSaved && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--l4)" }}>
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{ovSaved}</span>
                    </div>
                  )}

                  {showOverride && (
                    <form onSubmit={handleOverride} className="mt-3 flex flex-col gap-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <select
                          value={ovLevel}
                          onChange={(e) => setOvLevel(e.target.value)}
                          className="rounded-lg border px-2.5 py-2 text-xs"
                          style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                        >
                          <option value="1">1 — Resuscitation</option>
                          <option value="2">2 — Emergent</option>
                          <option value="3">3 — Urgent</option>
                          <option value="4">4 — Less Urgent</option>
                          <option value="5">5 — Non-Urgent</option>
                          <option value="ABSTAIN">ABSTAIN</option>
                        </select>
                        <select
                          value={ovDept}
                          onChange={(e) => setOvDept(e.target.value)}
                          className="rounded-lg border px-2.5 py-2 text-xs"
                          style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                        >
                          {departments.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={ovClinician}
                          onChange={(e) => setOvClinician(e.target.value)}
                          placeholder="Clinician name"
                          className="rounded-lg border px-2.5 py-2 text-xs"
                          style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                        />
                      </div>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={ovReason}
                        onChange={(e) => setOvReason(e.target.value)}
                        placeholder="Mandatory clinical reason for override (audit logged)"
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                      />
                      <button
                        type="submit"
                        className="self-start rounded-full px-4 py-2 text-xs font-semibold border-0 cursor-pointer"
                        style={{ backgroundColor: "var(--ink)", color: "#FFFFFF" }}
                      >
                        Log override
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
