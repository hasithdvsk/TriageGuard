import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import { Mic, MicOff } from "lucide-react";
import { api, getClinicianToken, type IntakePayload, type SamplePreset, type TriageResult } from "../api/client";
import { TriageResultPanel } from "../components/TriageResultPanel";
import { animateRevealElement, buildDashboardTimeline } from "../animations/timelines";
import { SPEECH_LANGUAGES, type SpeechLangCode, startAudioRecording, startSpeechCapture } from "../utils/speech";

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
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [dictating, setDictating] = useState(false);
  const [dictateLang, setDictateLang] = useState<SpeechLangCode>("en-IN");
  const [sttAvailable, setSttAvailable] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);

  // Override state (expanded by default so human-in-the-loop control is immediately usable)
  const [showOverride, setShowOverride] = useState(true);
  const [ovLevel, setOvLevel] = useState("2");
  const [ovDept, setOvDept] = useState("Emergency/Casualty");
  const [ovClinician, setOvClinician] = useState("Duty Triage Nurse");
  const [ovReasonSelect, setOvReasonSelect] = useState("");
  const [ovReasonCustom, setOvReasonCustom] = useState("");
  const [ovSaved, setOvSaved] = useState<string | null>(null);
  const [ovError, setOvError] = useState<string | null>(null);
  const [hasToken, setHasToken] = useState(Boolean(getClinicianToken()));
  const [inlinePin, setInlinePin] = useState("");
  const pageRef = useRef<HTMLElement>(null);
  const resultCardRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef },
  );

  useEffect(() => {
    if (result) {
      animateRevealElement(resultCardRef.current);
    }
  }, [result]);

  useEffect(() => {
    api.samples().then((d) => setPresets(d.samples)).catch(() => {});
    api.reference().then((d) => setDepartments(d.departments)).catch(() => {});
    api.assistantProviders().then((p) => setSttAvailable(p.stt_available)).catch(() => {});
    const onAuth = () => setHasToken(Boolean(getClinicianToken()));
    window.addEventListener("tg-auth-changed", onAuth);
    return () => window.removeEventListener("tg-auth-changed", onAuth);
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

  async function applySpokenTranscript(spoken: string, langLabel: string, chosenLang: SpeechLangCode) {
    try {
      const parsed = await api.parseIntakeVoice(spoken, chosenLang);
      const h = parsed.hints;
      setForm((prev) => ({
        ...prev,
        age_years: h.age_years ?? prev.age_years,
        sex: h.sex ?? prev.sex,
        pregnant: h.pregnant ?? prev.pregnant,
        arrival_mode: h.arrival_mode ?? prev.arrival_mode,
        bp_systolic: h.bp_systolic ?? prev.bp_systolic,
        bp_diastolic: h.bp_diastolic ?? prev.bp_diastolic,
        pulse_bpm: h.pulse_bpm ?? prev.pulse_bpm,
        temp_c: h.temp_c ?? prev.temp_c,
        spo2_pct: h.spo2_pct ?? prev.spo2_pct,
        known_conditions: h.known_conditions ?? prev.known_conditions,
        chief_complaint: prev.chief_complaint ? `${prev.chief_complaint} ${spoken}` : spoken,
      }));
      const filledFields = Object.keys(h);
      setVoiceStatus(
        filledFields.length > 0
          ? `Auto-filled from ${langLabel} speech: ${filledFields.join(", ")}`
          : `Captured ${langLabel} complaint via voice dictation.`
      );
    } catch {
      setForm((prev) => ({
        ...prev,
        chief_complaint: prev.chief_complaint ? `${prev.chief_complaint} ${spoken}` : spoken,
      }));
    }
  }

  async function toggleComplaintDictation() {
    if (dictating) {
      recRef.current?.stop();
      setDictating(false);
      return;
    }

    const chosenLang = dictateLang;
    const langLabel = SPEECH_LANGUAGES.find((l) => l.code === chosenLang)?.label ?? chosenLang;
    setError(null);

    if (sttAvailable) {
      setVoiceStatus(`Recording ${langLabel} for Whisper… Click Stop when done.`);
      setDictating(true);
      const rec = await startAudioRecording({
        onRecorded: async (blob) => {
          setVoiceStatus(`Transcribing ${langLabel} via Groq Whisper…`);
          try {
            const res = await api.transcribeAudio(blob, chosenLang);
            if (res.transcript.trim()) {
              await applySpokenTranscript(res.transcript.trim(), langLabel, chosenLang);
            } else {
              setVoiceStatus("No words detected in recording.");
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : "Whisper transcription failed");
          }
        },
        onError: (msg) => {
          setDictating(false);
          setVoiceStatus(null);
          setError(msg);
        },
        onEnd: () => setDictating(false),
      });
      if (!rec) setDictating(false);
      else recRef.current = rec;
      return;
    }

    setVoiceStatus(`Listening in ${langLabel}… Speak now.`);
    setDictating(true);

    const session = startSpeechCapture({
      lang: chosenLang,
      onInterim: (partial) => {
        setVoiceStatus(`Hearing (${langLabel}): "${partial}"`);
      },
      onFinal: async (spoken) => {
        setDictating(false);
        await applySpokenTranscript(spoken, langLabel, chosenLang);
      },
      onError: (msg) => {
        setDictating(false);
        setVoiceStatus(null);
        setError(msg);
      },
      onEnd: () => {
        setDictating(false);
      },
    });

    if (!session) {
      setDictating(false);
      setVoiceStatus(null);
    } else {
      recRef.current = session;
    }
  }

  async function runTriage(payload: IntakePayload) {
    setSubmitting(true);
    setError(null);
    setOvSaved(null);
    setOvError(null);
    try {
      const res = await api.triage(payload);
      setResult(res);
      setOvLevel(String(res.triage_level));
      if (res.department) setOvDept(res.department);
      setShowOverride(true);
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
    setOvError(null);
    const chosenReason =
      ovReasonSelect === "Other clinical judgement (specify)"
        ? ovReasonCustom.trim()
        : ovReasonCustom.trim()
          ? `${ovReasonSelect}: ${ovReasonCustom.trim()}`
          : ovReasonSelect;
    if (!chosenReason) {
      setOvError("Please pick a clinical override reason.");
      return;
    }
    try {
      const resp = await api.override({
        visit_id: result.visit_id,
        override_level: ovLevel,
        override_department: ovDept,
        clinician_name: ovClinician,
        reason: chosenReason,
      });
      setOvSaved(
        `Audit logged: Level ${resp.override.override_level} (${resp.override.override_department || "ABSTAIN"}) — "${resp.override.reason}"`
      );
      setOvReasonSelect("");
      setOvReasonCustom("");
    } catch (err) {
      setOvError(err instanceof Error ? err.message : "Override failed (unlock Clinician PIN)");
    }
  }

  async function handleInlineUnlock() {
    setOvError(null);
    try {
      await api.login(inlinePin, ovClinician);
      setInlinePin("");
      setHasToken(true);
    } catch (err) {
      setOvError(err instanceof Error ? err.message : "Invalid clinician PIN");
    }
  }

  const parseNum = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <main ref={pageRef} className="pb-12">
      <div>
        <div className="tg-grid">
          {/* Header aligned to grid col 1 */}
          <div data-dash-header className="col-span-12 flex flex-wrap items-end justify-between gap-4 pb-4 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-1">
              <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                Patient Intake Desk
              </h1>
              <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                Single-patient assessment, voice dictation, explainable vitals check, and nurse override.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {presets.length > 0 && (
                <select
                  aria-label="Load clinical test case preset"
                  defaultValue=""
                  onChange={(e) => {
                    const hit = presets.find((p) => p.label === e.target.value);
                    if (hit) applyPreset(hit.record);
                  }}
                  className="rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
                >
                  <option value="" disabled>
                    Load test case…
                  </option>
                  {presets.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
              <Link
                to="/simultaneous"
                className="text-xs font-medium no-underline px-2 py-1"
                style={{ color: "var(--accent)" }}
              >
                Simultaneous Rush →
              </Link>
            </div>
          </div>

          {/* Left: Intake Form (Open Split Canvas, No Box Borders) */}
              <section data-dash-card className="col-span-12 lg:col-span-6 lg:border-r lg:pr-8" style={{ borderColor: "var(--line)" }}>
                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                  <div className="flex items-center justify-between">
                    <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                      Patient Intake
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setForm(INITIAL_FORM);
                        setVoiceStatus(null);
                      }}
                      className="text-xs font-medium underline bg-transparent border-0 cursor-pointer"
                      style={{ color: "var(--muted)" }}
                    >
                      Reset
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                    <label className="flex flex-col gap-1.5 type-14">
                      <span className="whitespace-nowrap text-xs" style={{ color: "var(--muted)" }}>Age (years)</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        required
                        value={form.age_years}
                        onChange={(e) => setForm({ ...form, age_years: Number(e.target.value || 0) })}
                        className="rounded-lg border px-3 py-2 text-sm"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)", color: "var(--ink)" }}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 type-14">
                      <span className="whitespace-nowrap text-xs" style={{ color: "var(--muted)" }}>Age (months &lt;2y)</span>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        placeholder="blank if ≥2y"
                        value={form.age_months ?? ""}
                        onChange={(e) => setForm({ ...form, age_months: parseNum(e.target.value) })}
                        className="rounded-lg border px-3 py-2 text-sm"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)", color: "var(--ink)" }}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 type-14">
                      <span className="whitespace-nowrap text-xs" style={{ color: "var(--muted)" }}>Sex</span>
                      <select
                        value={form.sex}
                        onChange={(e) => setForm({ ...form, sex: e.target.value })}
                        className="rounded-lg border px-3 py-2 text-sm"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)", color: "var(--ink)" }}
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

                  <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                    <div className="text-xs font-medium mb-3" style={{ color: "var(--muted)" }}>
                      Recorded vitals (0, °F, or swapped values clean automatically)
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
                      <span style={{ color: "var(--muted)" }}>Chief complaint (speak with vitals to auto-fill)</span>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label="Dictation language"
                          value={dictateLang}
                          onChange={(e) => setDictateLang(e.target.value as SpeechLangCode)}
                          className="rounded-lg border px-2 py-1 text-xs"
                          style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                        >
                          {SPEECH_LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={toggleComplaintDictation}
                          className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer"
                          style={{
                            borderColor: dictating ? "var(--l1)" : "var(--line)",
                            backgroundColor: dictating ? "var(--l1)" : "var(--surface)",
                            color: dictating ? "#F3F4F0" : "var(--ink)",
                          }}
                        >
                          {dictating ? <MicOff size={13} aria-hidden="true" /> : <Mic size={13} aria-hidden="true" />}
                          <span>{dictating ? "Stop" : "Voice Auto-Fill"}</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={form.chief_complaint}
                      onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })}
                      placeholder="e.g. 68 years male, BP 100/64, pulse 106, subah se pet mein gas aur ghabrahat"
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                    />
                    {voiceStatus && (
                      <span className="text-xs font-medium" style={{ color: "var(--l4)" }}>
                        {voiceStatus}
                      </span>
                    )}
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
                      <span>Add to persistent waiting queue</span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-full px-6 py-3 text-sm font-semibold border-0 cursor-pointer"
                      style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                    >
                      {submitting ? "Assessing…" : "Assess patient"}
                    </button>
                  </div>
                  {error && <p className="type-14 m-0" style={{ color: "var(--l1)" }}>{error}</p>}
                </form>
              </section>

              <TriageResultPanel
                result={result}
                resultCardRef={resultCardRef}
                departments={departments}
                hasToken={hasToken}
                inlinePin={inlinePin}
                onInlinePinChange={setInlinePin}
                onInlineUnlock={handleInlineUnlock}
                showOverride={showOverride}
                onToggleOverride={() => setShowOverride((v) => !v)}
                ovLevel={ovLevel}
                onOvLevelChange={setOvLevel}
                ovDept={ovDept}
                onOvDeptChange={setOvDept}
                ovClinician={ovClinician}
                onOvClinicianChange={setOvClinician}
                ovReasonSelect={ovReasonSelect}
                onOvReasonSelectChange={setOvReasonSelect}
                ovReasonCustom={ovReasonCustom}
                onOvReasonCustomChange={setOvReasonCustom}
                ovSaved={ovSaved}
                ovError={ovError}
                onSubmitOverride={handleOverride}
              />
        </div>
      </div>
    </main>
  );
}
