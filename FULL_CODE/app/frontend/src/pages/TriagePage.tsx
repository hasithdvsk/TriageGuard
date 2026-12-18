import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Flag,
  HelpCircle,
  Layers,
  Lock,
  Mic,
  MicOff,
  Printer,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Upload,
} from "lucide-react";
import { api, getClinicianToken, type IntakePayload, type SamplePreset, type TriageResult } from "../api/client";
import { ConcurrentIntakeSector } from "../components/ConcurrentIntakeSector";
import { LevelBadge } from "../components/LevelBadge";
import { animateRevealElement, buildDashboardTimeline } from "../animations/timelines";
import { SPEECH_LANGUAGES, type SpeechLangCode, startAudioRecording, startSpeechCapture } from "../utils/speech";

const OVERRIDE_REASONS = [
  "Visible respiratory distress / cyanosis",
  "Diaphoresis / silent cardiac presentation",
  "Symptoms stable or improved on repeat vitals",
  "Intake vitals or clerk entry error",
  "High-risk comorbidity or pregnancy concern",
  "Other clinical judgement (specify)",
];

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

const SAMPLE_BATCH_CSV = `age_years,sex,arrival_mode,bp_systolic,bp_diastolic,pulse_bpm,temp_c,spo2_pct,chief_complaint,known_conditions
68,M,brought by family,100,64,106,36.6,96,"subah se pet mein gas aur ghabrahat, pasina aa raha hai",sugar; HTN
62,M,ambulance-referred,92,60,134,37.8,83,"saans bilkul nahi aa rahi",COPD
41,F,walk-in,0,0,,,99,"doctor ko dikhana hai",
32,F,walk-in,76,118,78,36.8,99,"2 din se halka zukaam hai refill chahiye",thyroid`;

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseBatchCsv(csvText: string): IntakePayload[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const numOrNull = (val: string | undefined) => (val && val !== "" && !Number.isNaN(Number(val)) ? Number(val) : null);

  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? "";
    });
    const sexVal = row.sex === "F" || row.sex === "Other" ? row.sex : "M";
    const arrVal =
      row.arrival_mode === "brought by family" || row.arrival_mode === "ambulance-referred"
        ? row.arrival_mode
        : "walk-in";
    return {
      age_years: Math.max(0, Math.min(120, Number(row.age_years || 35))),
      age_months: numOrNull(row.age_months),
      sex: sexVal,
      pregnant: row.pregnant === "Y" || row.pregnant === "N" || row.pregnant === "unknown" ? row.pregnant : "",
      arrival_mode: arrVal,
      bp_systolic: numOrNull(row.bp_systolic),
      bp_diastolic: numOrNull(row.bp_diastolic),
      pulse_bpm: numOrNull(row.pulse_bpm),
      temp_c: numOrNull(row.temp_c),
      spo2_pct: numOrNull(row.spo2_pct),
      chief_complaint: row.chief_complaint ?? "",
      known_conditions: row.known_conditions ?? "",
      current_medications: row.current_medications ?? "",
      add_to_queue: false,
    };
  });
}

export function TriagePage() {
  const location = useLocation();
  const [mode, setMode] = useState<"single" | "concurrent" | "batch">("single");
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

  // Batch CSV state
  const [csvText, setCsvText] = useState(SAMPLE_BATCH_CSV);
  const [batchAddToQueue, setBatchAddToQueue] = useState(false);
  const [batchResults, setBatchResults] = useState<TriageResult[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);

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
    { scope: pageRef, dependencies: [mode] },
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
      setMode("single");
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

  function handleCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  async function handleBatchRun() {
    setError(null);
    const visits = parseBatchCsv(csvText);
    if (visits.length === 0) {
      setError("CSV needs a header row and at least 1 patient row.");
      return;
    }
    setBatchRunning(true);
    try {
      const res = await api.triageBatch(visits, batchAddToQueue);
      setBatchResults(res.predictions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch screening failed");
    } finally {
      setBatchRunning(false);
    }
  }

  const parseNum = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <main ref={pageRef} className="py-10">
      <div className="tg-container">
        <div className="tg-grid">
          {/* Header aligned to grid col 1 */}
          <div data-dash-header className="col-span-12 flex flex-wrap items-end justify-between gap-4 pb-4 border-b" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-col gap-2">
              <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                Live OPD Triage Desk
              </h1>
              <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                Clinician-assisting decision support · Voice-enabled intake · Target inference &lt; 200 ms.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("single")}
                className="rounded-full border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: mode === "single" ? "var(--accent)" : "var(--surface)",
                  color: mode === "single" ? "var(--accent-ink)" : "var(--ink)",
                  borderColor: mode === "single" ? "var(--accent)" : "var(--line)",
                }}
              >
                Single Intake
              </button>
              <button
                type="button"
                onClick={() => setMode("concurrent")}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: mode === "concurrent" ? "var(--accent)" : "var(--surface)",
                  color: mode === "concurrent" ? "var(--accent-ink)" : "var(--ink)",
                  borderColor: mode === "concurrent" ? "var(--accent)" : "var(--line)",
                }}
              >
                <Layers size={14} aria-hidden="true" />
                <span>3-Way Simultaneous</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("batch")}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: mode === "batch" ? "var(--accent)" : "var(--surface)",
                  color: mode === "batch" ? "var(--accent-ink)" : "var(--ink)",
                  borderColor: mode === "batch" ? "var(--accent)" : "var(--line)",
                }}
              >
                <FileSpreadsheet size={14} aria-hidden="true" />
                <span>Batch CSV Screening</span>
              </button>
            </div>
          </div>

          {mode === "concurrent" ? (
            <ConcurrentIntakeSector />
          ) : mode === "batch" ? (
            <section data-dash-card className="col-span-12 flex flex-col gap-6">
              <div className="tg-card p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                      Bulk CSV Triage Screening
                    </h2>
                    <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
                      Upload a clinic arrival CSV or edit the sample rows below to triage up to 500 visits at once.
                    </p>
                  </div>
                  <label
                    className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                  >
                    <Upload size={14} aria-hidden="true" />
                    <span>Upload CSV</span>
                    <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
                  </label>
                </div>

                <textarea
                  rows={6}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="rounded-lg border px-3 py-2 text-xs font-mono"
                  style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
                />

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
                    <input
                      type="checkbox"
                      checked={batchAddToQueue}
                      onChange={(e) => setBatchAddToQueue(e.target.checked)}
                    />
                    <span>Enqueue all screened visits into SQLite OPD waiting queue</span>
                  </label>

                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={handleBatchRun}
                    className="rounded-full px-6 py-2.5 text-sm font-semibold border-0 cursor-pointer"
                    style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                  >
                    {batchRunning ? "Screening…" : "Run Batch Triage"}
                  </button>
                </div>
                {error && <p className="type-14 m-0" style={{ color: "var(--l1)" }}>{error}</p>}
              </div>

              {batchResults.length > 0 && (
                <div className="tg-card p-6 overflow-x-auto">
                  <h3 className="type-24 font-heading mb-4" style={{ color: "var(--ink)" }}>
                    Screened Visits ({batchResults.length})
                  </h3>
                  <table className="w-full border-collapse text-xs text-left">
                    <thead>
                      <tr style={{ color: "var(--muted)" }}>
                        <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Visit</th>
                        <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Level</th>
                        <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Department</th>
                        <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Red Flags</th>
                        <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Confidence</th>
                        <th className="border-b py-2" style={{ borderColor: "var(--line)" }}>Warnings</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchResults.map((row) => (
                        <tr key={row.visit_id}>
                          <td className="border-b py-2.5 pr-3 font-mono" style={{ borderColor: "var(--line)" }}>{row.visit_id}</td>
                          <td className="border-b py-2.5 pr-3" style={{ borderColor: "var(--line)" }}>
                            <LevelBadge level={row.triage_level} size="sm" />
                          </td>
                          <td className="border-b py-2.5 pr-3 font-medium" style={{ borderColor: "var(--line)" }}>
                            {row.department || "Nurse ABSTAIN"}
                          </td>
                          <td className="border-b py-2.5 pr-3 font-mono" style={{ borderColor: "var(--line)" }}>
                            {row.red_flags.length ? row.red_flags.join(", ") : "—"}
                          </td>
                          <td className="border-b py-2.5 pr-3" style={{ borderColor: "var(--line)" }}>
                            {Math.round(row.confidence * 100)}%
                          </td>
                          <td className="border-b py-2.5" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                            {row.data_quality_warnings.length ? row.data_quality_warnings.join("; ") : "Clean"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <>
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
              <section data-dash-card className="col-span-12 lg:col-span-6">
                <form onSubmit={handleSubmit} className="tg-card p-6 flex flex-col gap-5">
                  <div className="flex items-center justify-between">
                    <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                      Intake Form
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

              {/* Right: Instant Result Card */}
              <section data-dash-card className="col-span-12 lg:col-span-6">
                {!result ? (
                  <div className="tg-card p-10 flex flex-col items-start gap-3">
                    <Stethoscope size={24} style={{ color: "var(--accent)" }} aria-hidden="true" />
                    <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                      Awaiting patient intake
                    </h2>
                    <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                      Choose a preset, dictate via voice, or submit the form to inspect level, department, ML word/vital signals, red-flag evidence, and print an OPD token slip.
                    </p>
                  </div>
                ) : (
                  <div
                    ref={resultCardRef}
                    key={result.visit_id + String(result.inference_ms)}
                    className="tg-card tg-brass-frame p-6 flex flex-col gap-5"
                  >
                    {/* Prominent ABSTAIN Banner */}
                    {result.triage_level === "ABSTAIN" && (
                      <div
                        role="alert"
                        className="rounded-xl border p-4 flex items-start gap-3"
                        style={{
                          backgroundColor: "var(--forest)",
                          color: "var(--brass)",
                          borderColor: "var(--brass)",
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
                          {result.token_no && (
                            <span
                              className="tg-badge font-mono"
                              style={{ backgroundColor: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)" }}
                            >
                              Token #{result.token_no}
                            </span>
                          )}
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

                      <div className="flex flex-col items-end gap-2">
                        <div className="text-right">
                          <div className="text-xs" style={{ color: "var(--muted)" }}>
                            Confidence
                          </div>
                          <div className="type-40 font-heading" style={{ color: "var(--ink)" }}>
                            {Math.round(result.confidence * 100)}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer"
                          style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                        >
                          <Printer size={12} aria-hidden="true" />
                          <span>Print Token Slip</span>
                        </button>
                      </div>
                    </div>

                    {/* Unified "Why this level?" Explanation Panel */}
                    <div
                      className="rounded-xl border p-4 space-y-3"
                      style={{ borderColor: "var(--accent)", backgroundColor: "var(--bg)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
                          <HelpCircle size={15} aria-hidden="true" />
                          <span>Why this level? (Level {result.triage_level})</span>
                        </div>
                        <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                          P(Emergency): {(result.emergency_probability * 100).toFixed(1)}% · ML base: {result.ml_suggested_level}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs">
                        <div>
                          <strong style={{ color: "var(--ink)" }}>1. Escalation Rule Check: </strong>
                          <span style={{ color: "var(--muted)" }}>
                            {result.fired_rules.length > 0
                              ? result.fired_rules.map((r) => `${r.rule_id} (${r.reason})`).join("; ")
                              : "No critical-vital escalation triggered; expected-cost policy selected optimal level."}
                          </span>
                        </div>
                        <div>
                          <strong style={{ color: "var(--ink)" }}>2. Red-Flag Phrases Found: </strong>
                          <span style={{ color: "var(--muted)" }}>
                            {result.red_flags_detail && result.red_flags_detail.length > 0
                              ? result.red_flags_detail.map((rf) => `${rf.code} [${rf.evidence}]`).join("; ")
                              : "No red-flag phrases matched in complaint."}
                          </span>
                        </div>
                        <div>
                          <strong style={{ color: "var(--ink)" }}>3. Vitals Data-Quality Check: </strong>
                          <span style={{ color: "var(--muted)" }}>
                            {result.data_quality_warnings.length > 0
                              ? result.data_quality_warnings.join("; ")
                              : "All entered vitals within physiological plausibility bounds."}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Vitals Data-Quality Alerts */}
                    {result.data_quality_warnings.length > 0 && (
                      <div className="rounded-xl border p-4" style={{ borderColor: "var(--l2)", backgroundColor: "var(--bg)" }}>
                        <div className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                          Vitals Data-Quality Alerts
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {result.data_quality_warnings.map((w) => (
                            <span
                              key={w}
                              className="tg-badge"
                              style={{ backgroundColor: "var(--surface)", border: "1px solid var(--l2)", color: "var(--ink)" }}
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

                    {/* ML Word / Feature Explainability */}
                    {result.ml_explanations && result.ml_explanations.length > 0 && (
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                          <Sparkles size={14} style={{ color: "var(--accent)" }} aria-hidden="true" />
                          <span>Top ML risk signals</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {result.ml_explanations.map((ex) => (
                            <span
                              key={ex.feature}
                              className="tg-badge font-mono"
                              style={{ backgroundColor: "var(--bg)", border: "1px solid var(--line)", color: "var(--ink)" }}
                            >
                              {ex.feature} (+{ex.weight.toFixed(2)})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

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

                    {/* Human-in-the-loop Nurse Override with Required Reason */}
                    <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink)" }}>
                          Nurse override (human-in-the-loop · audit logged)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowOverride((v) => !v)}
                          className="rounded-full border px-3 py-1 text-xs font-medium bg-transparent cursor-pointer"
                          style={{ borderColor: "var(--line)", color: "var(--ink)" }}
                        >
                          {showOverride ? "Hide" : "Open override"}
                        </button>
                      </div>

                      {ovSaved && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--l4)" }}>
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>{ovSaved}</span>
                        </div>
                      )}
                      {ovError && (
                        <div className="mt-2 text-xs font-medium" style={{ color: "var(--l1)" }}>
                          {ovError}
                        </div>
                      )}

                      {showOverride && (
                        <div className="mt-3 space-y-3">
                          {!hasToken && (
                            <div
                              className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                            >
                              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                                <Lock size={12} aria-hidden="true" />
                                <span>Unlock clinician PIN (demo: 2026) to log override:</span>
                              </span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="password"
                                  value={inlinePin}
                                  onChange={(e) => setInlinePin(e.target.value)}
                                  placeholder="PIN"
                                  className="rounded border px-2 py-1 text-xs w-24"
                                  style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}
                                />
                                <button
                                  type="button"
                                  onClick={handleInlineUnlock}
                                  className="rounded-full px-3 py-1 text-xs font-semibold border-0 cursor-pointer"
                                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                                >
                                  Unlock
                                </button>
                              </div>
                            </div>
                          )}

                          <form onSubmit={handleOverride} className="flex flex-col gap-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <select
                                aria-label="Override triage level"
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
                                aria-label="Override department"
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
                                placeholder="Nurse / clinician name"
                                className="rounded-lg border px-2.5 py-2 text-xs"
                                style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                              />
                            </div>

                            <select
                              aria-label="Pick mandatory override reason"
                              required
                              value={ovReasonSelect}
                              onChange={(e) => setOvReasonSelect(e.target.value)}
                              className="rounded-lg border px-3 py-2 text-xs"
                              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                            >
                              <option value="">Pick mandatory clinical override reason…</option>
                              {OVERRIDE_REASONS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>

                            <input
                              type="text"
                              required={ovReasonSelect === "Other clinical judgement (specify)"}
                              minLength={ovReasonSelect === "Other clinical judgement (specify)" ? 3 : 0}
                              value={ovReasonCustom}
                              onChange={(e) => setOvReasonCustom(e.target.value)}
                              placeholder={
                                ovReasonSelect === "Other clinical judgement (specify)"
                                  ? "Specify clinical reason (required)"
                                  : "Optional clinical note added to audit log"
                              }
                              className="rounded-lg border px-3 py-2 text-xs"
                              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                            />
                            <button
                              type="submit"
                              className="self-start rounded-full px-4 py-2 text-xs font-semibold border-0 cursor-pointer"
                              style={{ backgroundColor: "var(--crimson)", color: "#F3F4F0" }}
                            >
                              Log nurse override
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* Printable OPD Token Slip (visible only when printing) */}
      {result && (
        <aside className="tg-print-slip hidden border rounded-xl p-6 max-w-md mx-auto space-y-3">
          <div className="border-b pb-3">
            <div className="text-lg font-bold">Chandrapuri District Hospital — OPD Triage Slip</div>
            <div className="text-xs">Visit: {result.visit_id} {result.token_no ? `| Token #${result.token_no}` : ""}</div>
          </div>
          <div className="text-base font-bold">
            Triage Level: {result.triage_level} — {result.department || "Direct Nurse Review (ABSTAIN)"}
          </div>
          <div className="text-xs">
            Vitals: BP {result.cleaned_vitals.sbp ?? "—"}/{result.cleaned_vitals.dbp ?? "—"} | HR {result.cleaned_vitals.hr ?? "—"} | Temp {result.cleaned_vitals.temp_c ?? "—"}°C | SpO2 {result.cleaned_vitals.spo2_pct ?? "—"}%
          </div>
          {result.red_flags.length > 0 && (
            <div className="text-xs font-semibold">Red Flags: {result.red_flags.join(", ")}</div>
          )}
          <div className="text-[11px] border-t pt-2">{result.disclaimer}</div>
        </aside>
      )}
    </main>
  );
}
