export interface IntakePayload {
  visit_id?: string;
  arrival_ts?: string;
  age_years: number;
  age_months?: number | null;
  sex: string;
  pregnant?: string;
  arrival_mode: string;
  bp_systolic?: number | null;
  bp_diastolic?: number | null;
  pulse_bpm?: number | null;
  temp_c?: number | null;
  spo2_pct?: number | null;
  chief_complaint: string;
  known_conditions: string;
  current_medications: string;
  add_to_queue?: boolean;
}

export interface FiredRule {
  rule_id: string;
  level: number;
  reason: string;
}

export interface RedFlagDetail {
  code: string;
  definition: string;
  score: number | null;
  evidence: string;
}

export interface MlExplanation {
  feature: string;
  weight: number;
}

export interface TriageResult {
  visit_id: string;
  triage_level: number | "ABSTAIN";
  department: string;
  red_flags: string[];
  red_flags_detail?: RedFlagDetail[];
  red_flag_scores: Record<string, number>;
  confidence: number;
  emergency_probability: number;
  unassessable_probability: number;
  level_probabilities: Record<string, number>;
  fired_rules: FiredRule[];
  data_quality_warnings: string[];
  cleaned_vitals: {
    sbp: number | null;
    dbp: number | null;
    hr: number | null;
    temp_c: number | null;
    spo2_pct: number | null;
    n_usable_vitals: number;
  };
  ml_explanations?: MlExplanation[];
  normalized_complaint: string;
  ml_suggested_level: number | "ABSTAIN";
  was_escalated_by_rule: boolean;
  inference_ms: number;
  disclaimer: string;
  token_no?: number;
}

export interface ConcurrentDispatchItem extends TriageResult {
  submission_slot: number;
  slot_label: string;
  dispatch_rank: number;
  assigned_bay: string;
  queued_overflow: boolean;
  priority_score: number;
  tie_break_reason: string;
  age_years: number;
  sex: string;
  arrival_mode: string;
  chief_complaint: string;
}

export interface ConcurrentTriageResponse {
  concurrent_timestamp: string;
  total_received: number;
  bays_available: string[];
  overflow_count: number;
  reordered: boolean;
  resolution_summary: string;
  dispatches: ConcurrentDispatchItem[];
  disclaimer: string;
}

export interface QueueItem extends TriageResult {
  token_no: number;
  arrival_ts: string;
  age_years: number;
  sex: string;
  arrival_mode: string;
  chief_complaint: string;
  assigned_doctor?: string;
  wait_minutes?: number;
  sla_limit_minutes?: number;
  sla_breached?: boolean;
  overridden: boolean;
  override_info: OverrideRecord | null;
  status: string;
}

export interface OverrideRecord {
  timestamp: string;
  visit_id: string;
  original_level: number | string;
  override_level: number | string;
  original_department: string;
  override_department: string;
  reason: string;
  clinician_name: string;
}

export interface SamplePreset {
  label: string;
  badge: string;
  record: IntakePayload;
}

export type SupportedLanguage =
  | "auto"
  | "en-IN"
  | "hi-IN"
  | "ta-IN"
  | "te-IN"
  | "mr-IN"
  | "bn-IN"
  | "kn-IN"
  | "ml-IN"
  | "gu-IN"
  | "pa-IN"
  | "ur-IN";

export interface ChatPayload {
  message: string;
  language?: SupportedLanguage;
  age_years?: number | null;
  sex?: "M" | "F" | "Other" | null;
}

export interface ChatResponse {
  intent: string;
  language: string;
  reply: string;
  provider?: string;
  suggested_route?: string;
  disclaimer: string;
  triage_preview?: {
    triage_level: number | "ABSTAIN";
    department: string;
    confidence: number;
    red_flags: string[];
    fired_rules: FiredRule[];
    data_quality_warnings: string[];
    ml_explanations?: MlExplanation[];
    intake_prefill: IntakePayload;
  };
}

export interface ProviderStatus {
  preferred_provider: string;
  active_llm: string;
  stt_available: boolean;
  vision_available?: boolean;
  stt_provider: string;
  configured: {
    groq: boolean;
    nvidia: boolean;
    gemini: boolean;
  };
}

export interface ScanLineAudit {
  line_no: number;
  raw_line: string;
  status: "mapped" | "preserved_note";
  mapped_fields: string[];
}

export interface ScannedFormResponse {
  digital_form: IntakePayload;
  raw_ocr_text: string;
  unmapped_lines: string[];
  preserved_additional_notes: string;
  line_audit: ScanLineAudit[];
  cleaning_preview: {
    n_usable_vitals: number;
    was_any_corrected: boolean;
    warnings: string[];
    normalized_vitals: {
      sbp: number | null;
      dbp: number | null;
      hr: number | null;
      temp_c: number | null;
      spo2_pct: number | null;
    };
  };
  retention_stats: {
    total_lines: number;
    mapped_lines: number;
    preserved_note_lines: number;
    lost_lines: number;
    raw_characters: number;
    character_retention_pct: number;
  };
  missing_recommended_fields: string[];
  source_name: string;
  ocr_engine: string;
  image_meta?: Record<string, unknown> | null;
}

export interface ValidationMetricsSummary {
  primary_score: number;
  emergency_recall: number;
  n_true_emergencies: number;
  n_missed_emergencies: number;
  normalised_safety_score: number;
  team_cost: number;
  reference_cost_all_level4: number;
  department_accuracy: number;
  red_flag_micro_f1: number;
  red_flag_precision: number;
  red_flag_recall: number;
  exact_level_accuracy_non_abstained: number;
  n_scored: number;
  n_abstain?: number;
  n_abstain_on_unassessable: number;
  n_unassessable_in_truth: number;
  cost_breakdown?: Record<string, number>;
  confusion_true_by_pred?: Record<string, Record<string, number>>;
  calibration_curve?: Array<{
    bin: string;
    mean_pred: number;
    empirical_rate: number;
    count: number;
  }>;
  single_patient_inference_ms: number;
}

export interface QueueSimSummary {
  cohort_label: string;
  total_visits_simulated: number;
  opd_days: number;
  emergency_wait_reduction_pct: number;
  emergencies: {
    fcfs: { count: number; mean_min: number; median_min: number; p90_min: number };
    triage_priority: { count: number; mean_min: number; median_min: number; p90_min: number };
  };
  non_emergencies?: {
    fcfs: { count: number; mean_min: number; median_min: number; p90_min: number };
    triage_priority: { count: number; mean_min: number; median_min: number; p90_min: number };
  };
}

export interface MetricsPayload {
  metrics_source?: "trained_model" | "documented_reference";
  metrics_notice?: string;
  validation_metrics: ValidationMetricsSummary | null;
  documented_benchmark?: ValidationMetricsSummary;
  baseline_train_reference?: {
    primary_score: number;
    emergency_recall: number;
    normalised_safety_score: number;
    team_cost: number;
    reference_cost_all_level4: number;
    department_accuracy: number;
    red_flag_micro_f1: number;
  };
  queue_simulation?: QueueSimSummary | null;
  documented_queue_simulation?: QueueSimSummary;
  disclaimer: string;
}

const TOKEN_STORAGE_KEY = "tg_clinician_token";
const DEFAULT_HOSTED_API = "https://triageguard-7iy6.onrender.com";
const ENV_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const IS_LOCAL_HOST =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
const API_BASE_URL = ENV_API_BASE_URL || (IS_LOCAL_HOST ? "" : DEFAULT_HOSTED_API);

export function apiUrl(path: string): string {
  return path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
}

export function getClinicianToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setClinicianToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    window.dispatchEvent(new Event("tg-auth-changed"));
  } catch {
    // Ignore storage unavailability
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getClinicianToken();
  const headers = new Headers(init?.headers ?? {});
  if (token && !headers.has("X-Clinician-Token")) {
    headers.set("X-Clinician-Token", token);
  }
  const res = await fetch(apiUrl(url), { ...init, headers });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const txt = await res.text();
      if (txt) {
        const parsed = JSON.parse(txt) as { detail?: string };
        msg = parsed.detail || txt;
      }
    } catch {
      // Keep fallback message
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    fetchJson<{ status: string; model_loaded: boolean; queue_size: number; disclaimer: string; auth_required?: boolean }>("/health"),
  authStatus: () => fetchJson<{ auth_required: boolean; authenticated: boolean; clinician_name: string | null }>("/auth/status"),
  login: async (pin: string, clinicianName: string) => {
    const res = await fetchJson<{ token: string; clinician_name: string; expires_in_hours: number }>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin, clinician_name: clinicianName }),
    });
    setClinicianToken(res.token);
    return res;
  },
  logout: () => setClinicianToken(null),
  samples: () => fetchJson<{ samples: SamplePreset[] }>("/samples"),
  reference: () => fetchJson<{ departments: string[]; red_flag_codes: string[]; disclaimer: string }>("/reference"),
  triage: (payload: IntakePayload) =>
    fetchJson<TriageResult>("/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  triageBatch: (visits: IntakePayload[], addToQueue = false) =>
    fetchJson<{ count: number; disclaimer: string; predictions: TriageResult[] }>("/triage/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visits, add_to_queue: addToQueue }),
    }),
  triageConcurrent: (
    visits: IntakePayload[],
    availableBays: Array<"Casualty Bay" | "Doctor 1" | "Doctor 2">,
    addToQueue = true
  ) =>
    fetchJson<ConcurrentTriageResponse>("/triage/concurrent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visits, available_bays: availableBays, add_to_queue: addToQueue }),
    }),
  queue: (mode: "priority" | "fcfs", department?: string) => {
    const params = new URLSearchParams({ mode });
    if (department) params.set("department", department);
    return fetchJson<{ mode: string; count: number; queue_version?: number; queue: QueueItem[] }>(`/queue?${params.toString()}`);
  },
  completeVisit: (visitId: string) =>
    fetchJson<{ status: string; visit_id: string }>(`/queue/${encodeURIComponent(visitId)}/complete`, { method: "POST" }),
  assignDoctor: (visitId: string, assignedDoctor: string) =>
    fetchJson<{ status: string; visit_id: string; assigned_doctor: string }>(`/queue/${encodeURIComponent(visitId)}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigned_doctor: assignedDoctor }),
    }),
  retriageVisit: (
    visitId: string,
    payload: {
      bp_systolic?: number | null;
      bp_diastolic?: number | null;
      pulse_bpm?: number | null;
      temp_c?: number | null;
      spo2_pct?: number | null;
      chief_complaint?: string | null;
    }
  ) =>
    fetchJson<QueueItem>(`/queue/${encodeURIComponent(visitId)}/retriage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  reseedQueue: () => fetchJson<{ seeded: number }>("/queue/seed?count=12", { method: "POST" }),
  override: (payload: {
    visit_id: string;
    override_level: string;
    override_department: string;
    reason: string;
    clinician_name: string;
  }) =>
    fetchJson<{ status: string; override: OverrideRecord }>("/override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  overrides: () => fetchJson<{ count: number; overrides: OverrideRecord[] }>("/overrides"),
  metrics: () => fetchJson<MetricsPayload>("/metrics"),
  chat: (payload: ChatPayload) =>
    fetchJson<ChatResponse>("/assistant/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  parseIntakeVoice: (message: string, language: ChatPayload["language"] = "auto") =>
    fetchJson<{ hints: Partial<IntakePayload>; chief_complaint: string }>("/assistant/parse-intake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, language }),
    }),
  assistantProviders: () => fetchJson<ProviderStatus>("/assistant/providers"),
  transcribeAudio: (audioBlob: Blob, language: SupportedLanguage = "auto") => {
    const fd = new FormData();
    fd.append("file", audioBlob, "voice.webm");
    fd.append("language", language);
    return fetchJson<{ transcript: string; provider: string }>("/assistant/transcribe", {
      method: "POST",
      body: fd,
    });
  },
  parseScanText: (rawText: string, sourceName = "scanned_form", ocrEngine = "browser-tesseract") =>
    fetchJson<ScannedFormResponse>("/intake/parse-scan-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_text: rawText,
        source_name: sourceName,
        ocr_engine: ocrEngine,
      }),
    }),
  scanPhysicalForm: (file: File | Blob, filename: string, ocrText = "") => {
    const fd = new FormData();
    fd.append("file", file, filename);
    if (ocrText) fd.append("ocr_text", ocrText);
    return fetchJson<ScannedFormResponse>("/intake/scan-form", {
      method: "POST",
      body: fd,
    });
  },
};
