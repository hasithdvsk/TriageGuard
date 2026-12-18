-- TriageGuard OPD Queue & Clinician Override Schema (SQLite)
-- Schema is tracked in git; runtime database files (*.db) live in models/ and are gitignored.

CREATE TABLE IF NOT EXISTS token_sequence (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    last_token INTEGER NOT NULL DEFAULT 100
);

INSERT OR IGNORE INTO token_sequence (id, last_token) VALUES (1, 100);

CREATE TABLE IF NOT EXISTS queue_visits (
    visit_id TEXT PRIMARY KEY,
    token_no INTEGER NOT NULL,
    arrival_ts TEXT NOT NULL,
    age_years INTEGER NOT NULL,
    age_months REAL,
    sex TEXT NOT NULL,
    pregnant TEXT NOT NULL DEFAULT '',
    arrival_mode TEXT NOT NULL,
    bp_systolic REAL,
    bp_diastolic REAL,
    pulse_bpm REAL,
    temp_c REAL,
    spo2_pct REAL,
    chief_complaint TEXT NOT NULL DEFAULT '',
    known_conditions TEXT NOT NULL DEFAULT '',
    current_medications TEXT NOT NULL DEFAULT '',
    triage_level TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL,
    emergency_probability REAL NOT NULL,
    unassessable_probability REAL NOT NULL,
    level_probabilities_json TEXT NOT NULL,
    red_flags_json TEXT NOT NULL,
    red_flags_detail_json TEXT NOT NULL,
    red_flag_scores_json TEXT NOT NULL,
    fired_rules_json TEXT NOT NULL,
    data_quality_warnings_json TEXT NOT NULL,
    cleaned_vitals_json TEXT NOT NULL,
    ml_explanations_json TEXT NOT NULL DEFAULT '[]',
    normalized_complaint TEXT NOT NULL DEFAULT '',
    ml_suggested_level TEXT NOT NULL,
    was_escalated_by_rule INTEGER NOT NULL DEFAULT 0,
    inference_ms REAL NOT NULL DEFAULT 0.0,
    assigned_doctor TEXT NOT NULL DEFAULT '',
    overridden INTEGER NOT NULL DEFAULT 0,
    override_info_json TEXT,
    status TEXT NOT NULL DEFAULT 'waiting',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_status ON queue_visits (status, token_no);

CREATE TABLE IF NOT EXISTS override_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    visit_id TEXT NOT NULL,
    original_level TEXT NOT NULL,
    override_level TEXT NOT NULL,
    original_department TEXT NOT NULL DEFAULT '',
    override_department TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL,
    clinician_name TEXT NOT NULL
);
