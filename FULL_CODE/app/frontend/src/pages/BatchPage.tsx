import { type ChangeEvent, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { Upload } from "lucide-react";
import { api, type IntakePayload, type TriageResult } from "../api/client";
import { buildDashboardTimeline } from "../animations/timelines";
import { LevelBadge } from "../components/LevelBadge";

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

export function BatchPage() {
  const [csvText, setCsvText] = useState(SAMPLE_BATCH_CSV);
  const [batchAddToQueue, setBatchAddToQueue] = useState(false);
  const [batchResults, setBatchResults] = useState<TriageResult[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef }
  );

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

  return (
    <main ref={pageRef} className="pb-12">
      <div className="flex flex-col gap-6">
        <header
          data-dash-header
          className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Batch CSV Screening
            </h1>
            <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
              Upload a clinic arrival CSV or paste structured rows to screen up to 500 visits in a single pass.
            </p>
          </div>
          <label
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium cursor-pointer"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--olive)", color: "var(--ink)" }}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Upload CSV File</span>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
          </label>
        </header>

        <section data-dash-card className="flex flex-col gap-4 pb-6 border-b" style={{ borderColor: "var(--line)" }}>
          <textarea
            rows={7}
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
              {batchRunning ? "Screening…" : "Run Batch Screening"}
            </button>
          </div>
          {error && <p className="type-14 m-0" style={{ color: "var(--l1)" }}>{error}</p>}
        </section>

        {batchResults.length > 0 && (
          <section data-dash-card className="overflow-x-auto">
            <h2 className="type-24 font-heading mb-4" style={{ color: "var(--ink)" }}>
              Screened Visits ({batchResults.length})
            </h2>
            <table className="w-full border-collapse text-xs text-left">
              <thead>
                <tr style={{ color: "var(--muted)" }}>
                  <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Visit</th>
                  <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Level</th>
                  <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Department</th>
                  <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Red Flags</th>
                  <th className="border-b py-2 pr-3" style={{ borderColor: "var(--line)" }}>Confidence</th>
                  <th className="border-b py-2" style={{ borderColor: "var(--line)" }}>Vitals Warnings</th>
                </tr>
              </thead>
              <tbody>
                {batchResults.map((row) => (
                  <tr key={row.visit_id}>
                    <td className="border-b py-2.5 pr-3 font-mono" style={{ borderColor: "var(--line)" }}>
                      {row.visit_id}
                    </td>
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
          </section>
        )}
      </div>
    </main>
  );
}
