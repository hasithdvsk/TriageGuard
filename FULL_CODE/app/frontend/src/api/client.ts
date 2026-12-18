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
  normalized_complaint: string;
  ml_suggested_level: number | "ABSTAIN";
  was_escalated_by_rule: boolean;
  inference_ms: number;
  disclaimer: string;
  token_no?: number;
}

export interface QueueItem extends TriageResult {
  token_no: number;
  arrival_ts: string;
  age_years: number;
  sex: string;
  arrival_mode: string;
  chief_complaint: string;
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

export interface ChatPayload {
  message: string;
  language?: "auto" | "en-IN" | "hi-IN" | "ta-IN" | "te-IN" | "mr-IN" | "bn-IN";
  age_years?: number | null;
  sex?: "M" | "F" | "Other" | null;
}

export interface ChatResponse {
  intent: string;
  language: string;
  reply: string;
  suggested_route?: string;
  disclaimer: string;
  triage_preview?: {
    triage_level: number | "ABSTAIN";
    department: string;
    confidence: number;
    red_flags: string[];
    fired_rules: FiredRule[];
    data_quality_warnings: string[];
    intake_prefill: IntakePayload;
  };
}

export interface MetricsPayload {
  validation_metrics: {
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
    n_abstain: number;
    n_abstain_on_unassessable: number;
    n_unassessable_in_truth: number;
    cost_breakdown: Record<string, number>;
    confusion_true_by_pred: Record<string, Record<string, number>>;
    calibration_curve: Array<{
      bin: string;
      mean_pred: number;
      empirical_rate: number;
      count: number;
    }>;
    single_patient_inference_ms: number;
  };
  baseline_train_reference?: {
    primary_score: number;
    emergency_recall: number;
    normalised_safety_score: number;
    team_cost: number;
    reference_cost_all_level4: number;
    department_accuracy: number;
    red_flag_micro_f1: number;
  };
  queue_simulation?: {
    cohort_label: string;
    total_visits_simulated: number;
    opd_days: number;
    emergency_wait_reduction_pct: number;
    emergencies: {
      fcfs: { count: number; mean_min: number; median_min: number; p90_min: number };
      triage_priority: { count: number; mean_min: number; median_min: number; p90_min: number };
    };
    non_emergencies: {
      fcfs: { count: number; mean_min: number; median_min: number; p90_min: number };
      triage_priority: { count: number; mean_min: number; median_min: number; p90_min: number };
    };
  };
  disclaimer: string;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => fetchJson<{ status: string; model_loaded: boolean; queue_size: number; disclaimer: string }>("/health"),
  samples: () => fetchJson<{ samples: SamplePreset[] }>("/samples"),
  reference: () => fetchJson<{ departments: string[]; red_flag_codes: string[]; disclaimer: string }>("/reference"),
  triage: (payload: IntakePayload) =>
    fetchJson<TriageResult>("/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  queue: (mode: "priority" | "fcfs") =>
    fetchJson<{ mode: string; count: number; queue: QueueItem[] }>(`/queue?mode=${mode}`),
  completeVisit: (visitId: string) =>
    fetchJson<{ status: string; visit_id: string }>(`/queue/${encodeURIComponent(visitId)}/complete`, { method: "POST" }),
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
};
