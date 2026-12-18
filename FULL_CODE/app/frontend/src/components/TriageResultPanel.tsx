import { type FormEvent, type RefObject } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  Lock,
  Printer,
  ShieldAlert,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { type TriageResult } from "../api/client";
import { LevelBadge } from "./LevelBadge";

const OVERRIDE_REASONS = [
  "Visible respiratory distress / cyanosis",
  "Diaphoresis / silent cardiac presentation",
  "Symptoms stable or improved on repeat vitals",
  "Intake vitals or clerk entry error",
  "High-risk comorbidity or pregnancy concern",
  "Other clinical judgement (specify)",
];

interface TriageResultPanelProps {
  result: TriageResult | null;
  resultCardRef: RefObject<HTMLDivElement | null>;
  departments: string[];
  hasToken: boolean;
  inlinePin: string;
  onInlinePinChange: (val: string) => void;
  onInlineUnlock: () => void;
  showOverride: boolean;
  onToggleOverride: () => void;
  ovLevel: string;
  onOvLevelChange: (val: string) => void;
  ovDept: string;
  onOvDeptChange: (val: string) => void;
  ovClinician: string;
  onOvClinicianChange: (val: string) => void;
  ovReasonSelect: string;
  onOvReasonSelectChange: (val: string) => void;
  ovReasonCustom: string;
  onOvReasonCustomChange: (val: string) => void;
  ovSaved: string | null;
  ovError: string | null;
  onSubmitOverride: (e: FormEvent) => void;
}

export function TriageResultPanel({
  result,
  resultCardRef,
  departments,
  hasToken,
  inlinePin,
  onInlinePinChange,
  onInlineUnlock,
  showOverride,
  onToggleOverride,
  ovLevel,
  onOvLevelChange,
  ovDept,
  onOvDeptChange,
  ovClinician,
  onOvClinicianChange,
  ovReasonSelect,
  onOvReasonSelectChange,
  ovReasonCustom,
  onOvReasonCustomChange,
  ovSaved,
  ovError,
  onSubmitOverride,
}: TriageResultPanelProps) {
  if (!result) {
    return (
      <section data-dash-card className="col-span-12 lg:col-span-6 lg:pl-4">
        <div className="pt-2 flex flex-col items-start gap-3">
          <Stethoscope size={22} style={{ color: "var(--accent)" }} aria-hidden="true" />
          <h2 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
            Awaiting assessment
          </h2>
          <p className="type-14 m-0 max-w-md" style={{ color: "var(--muted)" }}>
            Submit intake vitals or load a sample case to review triage acuity, rule explanations, cleaned vitals, and clinician override controls.
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section data-dash-card className="col-span-12 lg:col-span-6 lg:pl-4">
        <div
          ref={resultCardRef}
          key={result.visit_id + String(result.inference_ms)}
          className="flex flex-col gap-5"
        >
          {result.triage_level === "ABSTAIN" && (
            <div
              role="alert"
              className="border-l-2 pl-4 py-1 flex items-start gap-3"
              style={{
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
              <div className="flex flex-wrap items-center gap-3">
                <LevelBadge level={result.triage_level} size="lg" />
                {result.token_no && (
                  <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                    Token #{result.token_no}
                  </span>
                )}
                {result.was_escalated_by_rule && (
                  <span className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                    · Escalated by safety rule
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

          {/* Unified "Why this level?" Section */}
          <div className="border-b pb-4 space-y-2.5" style={{ borderColor: "var(--line)" }}>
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

          {result.data_quality_warnings.length > 0 && (
            <div className="border-b pb-4" style={{ borderColor: "var(--line)" }}>
              <div className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--brass)" }}>
                Vitals Data-Quality Alerts
              </div>
              <ul className="m-0 pl-4 space-y-1 text-xs" style={{ color: "var(--ink)" }}>
                {result.data_quality_warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Cleaned Vitals Strip */}
          <div className="grid grid-cols-5 gap-3 py-3 border-b text-center" style={{ borderColor: "var(--line)" }}>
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
              <div key={c.k}>
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {c.k}
                </div>
                <div className="text-sm font-semibold mt-0.5" style={{ color: "var(--ink)" }}>
                  {c.v}
                </div>
              </div>
            ))}
          </div>

          {result.ml_explanations && result.ml_explanations.length > 0 && (
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--ink)" }}>
                <Sparkles size={14} style={{ color: "var(--accent)" }} aria-hidden="true" />
                <span>Top ML risk signals</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-mono">
                {result.ml_explanations.map((ex) => (
                  <span key={ex.feature} style={{ color: "var(--ink)" }}>
                    {ex.feature}{" "}
                    <span style={{ color: "var(--accent)" }}>(+{ex.weight.toFixed(2)})</span>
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
              <div className="flex flex-col divide-y" style={{ borderColor: "var(--line)" }}>
                {result.fired_rules.map((r) => (
                  <div
                    key={r.rule_id + r.reason}
                    className="border-b py-2 text-xs"
                    style={{ borderColor: "var(--line)" }}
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
              <div className="flex flex-col">
                {result.red_flags_detail.map((rf) => (
                  <div key={rf.code} className="border-b py-2.5" style={{ borderColor: "var(--line)" }}>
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
                    <div className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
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
                onClick={onToggleOverride}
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
                    className="border-b pb-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span className="inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                      <Lock size={12} aria-hidden="true" />
                      <span>Unlock clinician PIN (demo: 2026) to log override:</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={inlinePin}
                        onChange={(e) => onInlinePinChange(e.target.value)}
                        placeholder="PIN"
                        className="rounded border px-2 py-1 text-xs w-24"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}
                      />
                      <button
                        type="button"
                        onClick={onInlineUnlock}
                        className="rounded-full px-3 py-1 text-xs font-semibold border-0 cursor-pointer"
                        style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                      >
                        Unlock
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={onSubmitOverride} className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      aria-label="Override triage level"
                      value={ovLevel}
                      onChange={(e) => onOvLevelChange(e.target.value)}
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
                      onChange={(e) => onOvDeptChange(e.target.value)}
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
                      onChange={(e) => onOvClinicianChange(e.target.value)}
                      placeholder="Nurse / clinician name"
                      className="rounded-lg border px-2.5 py-2 text-xs"
                      style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}
                    />
                  </div>

                  <select
                    aria-label="Pick mandatory override reason"
                    required
                    value={ovReasonSelect}
                    onChange={(e) => onOvReasonSelectChange(e.target.value)}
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
                    onChange={(e) => onOvReasonCustomChange(e.target.value)}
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
      </section>

      {/* Printable OPD Token Slip (visible only when printing) */}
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
    </>
  );
}
