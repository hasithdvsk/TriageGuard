# TriageGuard (TriageAssist) — Clinician-Assisting OPD Triage System

> **Disclaimer:** Synthetic data, simplified ESI v4 / NEWS2 / PALS hackathon rubric (TalentAP Hackathon 2026 — Problem HC-01/H1, Chandrapuri District Hospital). **Clinician-assisting only — NOT for clinical use.** Human nurses and doctors always retain final override authority.

TriageGuard is a clinician-assisting Emergency & Outpatient Department (OPD) triage web application built for high-volume clinics (modeled on Chandrapuri District Hospital's ~800 walk-ins/day with 2 doctors).

- **Live Frontend (Vercel):** https://triageguard1.vercel.app/
- **Live Backend API (Render):** https://triageguard-7iy6.onrender.com/ (`/health`)

### What It Does & Problem It Solves
In busy outpatient counters, first-come, first-served (FCFS) queues leave high-risk patients—such as an elderly diabetic reporting *"pet mein gas aur ghabrahat"* (atypical cardiac presentation) or a febrile infant—waiting behind routine colds and prescription refills. Dirty intake entries (`BP = 0`, swapped systolic/diastolic values, Fahrenheit temperatures) and multilingual complaints further slow counter staff.

TriageGuard solves this in under 200 ms per patient:
1. **Cleans messy vitals automatically** and flags implausible readings for the nurse.
2. **Understands multilingual & Hinglish complaints** (11 Indian languages, Devanagari transliteration, shorthand, and negation).
3. **Prioritizes true emergencies safely** using calibrated machine learning plus hard-coded clinical safety rules that can only escalate urgency (never downgrade), while routing uninformative records to **ABSTAIN** for immediate nurse check.
4. **Scans physical paper intake forms losslessly (`/scan`)** via browser OCR (`tesseract.js`) or optional Vision AI, converting paper slips into structured digital intake records while keeping 100% of unmapped notes and token/allergy lines intact.
5. **Manages the live OPD queue** with single-patient intake, simultaneous rush bay dispatch, batch CSV screening, real-time SLA tracking, and audit-logged clinician overrides.

---

## Repository Layout

```text
TriageGuard/
├── .github/workflows/ci.yml      # Automated pytest + frontend build + layout CI checks
├── LICENSE                       # MIT License for TriageGuard application source code
├── README.md                     # Setup, architecture, metrics, security, AI & originality declarations
├── .env.example                  # Sample environment variables (copy to .env locally; never commit .env)
├── .gitignore                    # Excludes data/, models/, .env*, *.db, .venv/, node_modules/, dist/
├── pyproject.toml                # Project metadata, pytest and ruff configuration
├── render.yaml                   # Render Python web service Blueprint for FastAPI backend
├── vercel.json                   # Root Vercel fallback config targeting FULL_CODE/app/frontend
├── submission/
│   └── H1_predictions.csv        # Validated 8,872-row test submission (committed)
└── FULL_CODE/
    ├── evaluate.py               # Official TalentAP H1 scorer
    ├── requirements.txt          # Python dependencies
    ├── requirements.lock         # Pinned Python dependency versions for reproducible installs
    ├── demo_script.py            # CLI walkthrough of cleaning, rules, ABSTAIN & latency
    ├── src/                      # Core logic & Data+AI (testable without web framework)
    │   ├── config.py             # Env-aware paths/CORS/debug settings, departments, red flags, cost matrix
    │   ├── cleaning.py           # Vital plausibility cleaning (0->NaN, °F->°C, swapped BP, warnings)
    │   ├── text_norm.py          # Multilingual/Hinglish/Devanagari translit, shorthand, negation, lexicons
    │   ├── features.py           # Shock index, age-adjusted HR ratios, missingness & interaction features
    │   ├── rules.py              # Primer §3 & §8 hard-coded escalation rules (never downgrade)
    │   ├── train.py              # Temporal validation, 5-fold OOF stacking, isotonic calibration, tuning
    │   ├── predict.py            # Expected-cost argmin decision layer + TriageEngine (<200 ms)
    │   ├── rules_fallback.py     # Deterministic clinical-rules + lexicon fallback when bundle is absent
    │   ├── form_scanner.py       # Lossless physical paper intake form parser, PDF stream reader & image helper
    │   ├── validator.py          # Submission validator mirroring evaluate.py format checks
    │   └── queue_sim.py          # Stretch goal: 2-doctor FCFS vs Priority queue simulation
    ├── app/                      # Interface & service orchestration
    │   ├── main.py               # FastAPI HTTP interface layer (routes, lifespan, SSE, restricted CORS)
    │   ├── auth.py               # HMAC clinician PIN session auth for overrides & queue actions
    │   ├── db.py                 # Parameterized SQLite repository (queue visits + override audit log)
    │   ├── schema.sql            # Tracked SQLite database schema (DB files stay in gitignored models/)
    │   ├── schemas.py            # Pydantic request validation (types, bounds, lengths, enums)
    │   ├── service.py            # Triage, queue, retriage, SLA & override service orchestration
    │   ├── triage_helpers.py     # Clinical presets, benchmark constants, red-flag evidence & sort keys
    │   ├── assistant.py          # Multilingual voice & chat router (11 Indian languages) + intake parser
    │   ├── providers.py          # Optional free-tier Groq (Whisper STT + Llama), NVIDIA NIM & Gemini clients
    │   ├── frontend/             # React 19 + TypeScript + Vite + Tailwind + GSAP + PWA (+ vercel.json, package-lock.json)
    │   └── static/               # Legacy vanilla GSAP fallback UI (index.html, styles.css, app.js)
    └── tests/                    # Unit, security/validation & FastAPI integration tests
        ├── test_api.py           # Service logic, endpoint contracts, input validation & CORS checks
        ├── test_cleaning.py      # Vital plausibility & cleaning checks
        ├── test_form_scanner.py  # Lossless physical-to-digital form scanner unit & API tests
        ├── test_pipeline.py      # Text normalization, <200 ms latency & submission checks
        ├── test_rules.py         # Post-ML escalation & never-downgrade invariants
        └── test_triage.py        # End-to-end clinical rules, cost policy & API integration tests
```

### Separation of Responsibilities
- **Interface (`FULL_CODE/app/main.py`, `schemas.py`, `frontend/`)**: HTTP routes, strict Pydantic request validation, SPA serving, and clinician UI.
- **Core Logic (`FULL_CODE/app/service.py`, `FULL_CODE/app/triage_helpers.py`, `FULL_CODE/app/assistant.py`, `FULL_CODE/src/{cleaning,text_norm,rules,rules_fallback,form_scanner,queue_sim,validator}.py`)**: Deterministic vital cleaning, lossless paper-form digitization, multilingual voice/chat query routing, escalation rules, fallback triage engine, queue prioritization, and audit logging — fully testable via `pytest` without starting the web server.
- **Data + AI (`FULL_CODE/app/{db,providers}.py`, `FULL_CODE/app/schema.sql`, `FULL_CODE/src/{features,train,predict}.py`, `models/`, `data/`)**: Parameterized SQLite persistence (tracked `schema.sql`, gitignored `.db`), optional free-tier LLM clients, feature engineering, 5-fold OOF stacked models, isotonic calibration, and expected-cost optimization.
- **Tests (`FULL_CODE/tests/`)**: Automated unit, latency, security/CORS/auth, submission-format, and API integration checks.

---

## Setup & Reproduction

### 1. Place the Dataset
Download/extract the H1 pack data files into `data/` at the repository root (ignored by `.gitignore`):
- `data/intake_train.csv` (21,455 rows)
- `data/train_labels.csv` (21,455 rows)
- `data/intake_test.csv` (8,872 rows)
- `data/arrival_log.csv` (30,327 rows)
- `data/departments.csv`, `data/red_flag_codes.csv`, `data/triage_primer.md`

### 2. Environment Variables & Dependencies
Copy `.env.example` to `.env` if you need to override defaults (`.env` is excluded by `.gitignore` and never committed):

| Variable | Default | Purpose |
|---|---|---|
| `TRIAGEGUARD_DATA_DIR` | `./data` | Directory holding `intake_train.csv`, `intake_test.csv`, `arrival_log.csv`, etc. |
| `TRIAGEGUARD_MODELS_DIR` | `./models` | Directory for trained `triage_bundle.joblib`, metrics JSON, and override log |
| `TRIAGEGUARD_SUBMISSION_PATH` | `./submission/H1_predictions.csv` | Output path for validated test predictions |
| `TRIAGEGUARD_DB_PATH` | `./models/triageguard.db` | SQLite database file for queue & override persistence (gitignored) |
| `TRIAGEGUARD_HOST` | `127.0.0.1` | FastAPI bind host |
| `TRIAGEGUARD_PORT` | `8000` | FastAPI bind port |
| `TRIAGEGUARD_DEBUG` | `false` | Enables/disables FastAPI debug mode (`false` in production) |
| `TRIAGEGUARD_CORS_ORIGINS` | `https://triageguard1.vercel.app,https://triage-guard-seven.vercel.app,http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:5173,http://localhost:5173` | Comma-separated allowed CORS origins (never wildcard `*`) |
| `TRIAGEGUARD_AUTH_REQUIRED` | `true` | Enforce clinician PIN token on overrides & queue mutations |
| `TRIAGEGUARD_CLINICIAN_PIN` | `2026` | Demo PIN for `/auth/login` (override in `.env`) |
| `TRIAGEGUARD_SESSION_SECRET` | `triageguard-local-dev-secret` | HMAC signing secret for 12-hour clinician tokens (override in `.env`) |
| `TRIAGEGUARD_LLM_PROVIDER` | `auto` | Free-tier LLM preference (`auto`, `groq`, `nvidia`, `gemini`, or `offline`) |
| `GROQ_API_KEY` | *(blank)* | Optional free Groq key (`console.groq.com`) for Whisper multilingual STT & Llama |
| `NVIDIA_API_KEY` | *(blank)* | Optional free NVIDIA NIM key (`build.nvidia.com`) for Llama 3.1 70B |
| `GEMINI_API_KEY` | *(blank)* | Optional free Google Gemini key (`aistudio.google.com`) for Gemini 2.5 Flash |

Install locked Python dependencies:
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r FULL_CODE/requirements.lock
```

### 3. Train, Validate (Temporal Split), & Export Model Bundle
```bash
cd FULL_CODE
python -u -m src.train
```
This trains on `2026-08-03..2026-08-22` (`15,922` visits), evaluates strictly on `2026-08-23..2026-08-29` (`5,533` visits) with `evaluate.py`, saves `models/val_metrics.json`, and fits the production `models/triage_bundle.joblib`.

### 4. Regenerate & Validate Test Submission
```bash
cd FULL_CODE
python -c "from src.predict import generate_submission; generate_submission()"
python -m src.validator
```

### 5. Run the Stretch Simulation, CLI Demo & Tests
```bash
# From repository root (TriageGuard/):
pytest -v

# Frontend TypeScript check & production build:
cd FULL_CODE/app/frontend && npm ci && npm run build

# From FULL_CODE/:
cd FULL_CODE
python -c "from src.queue_sim import run_and_save_simulation; print(run_and_save_simulation())"
python demo_script.py
```

### 6. Build Frontend & Run the Web Application Locally
Build the React/GSAP frontend once (served automatically by FastAPI from `FULL_CODE/app/frontend/dist`):
```bash
cd FULL_CODE/app/frontend
npm ci
npm run build
```
Then from the repository root (`TriageGuard/`):
```bash
python -m uvicorn FULL_CODE.app.main:app --host 127.0.0.1 --port 8000
```
Open **http://localhost:8000** (or **http://127.0.0.1:8000**) in your browser.

> **Standalone Mode (without `data/` or `models/triage_bundle.joblib`):** If the H1 dataset and trained bundle are not present locally, `TriageService` automatically activates `RuleFallbackEngine` (vital cleaning + multilingual lexicon + Primer §3 & §8 rules + `ABSTAIN`), seeds the OPD queue from representative clinical presets, and displays the documented Week 4 temporal holdout benchmark on `/metrics`. Placing `data/` and running `python -u -m src.train` upgrades `/triage` to the full calibrated ML + rules hybrid and populates live calibration/confusion-matrix plots.

### 7. Clean Submission Packaging (`ZE26H04_HC01.zip`)
After committing all tracked changes (ensuring `.env`, `data/`, `models/`, `*.db`, `.venv/`, `node_modules/`, and `dist/` remain untracked via `.gitignore`):
```bash
git archive --format=zip --prefix=ZE26H04_HC01/ HEAD -o ZE26H04_HC01.zip
```

---

## Hybrid Architecture

1. **Module A — Ingestion & Vital Cleaning (`cleaning.py`)**:
   - Converts `BP = 0` to `NaN`, detects swapped `SBP < DBP`, converts Fahrenheit (`86–113°F`) and decimal-shift errors (`3.0–4.5` / `300–450`) to °C, and bounds SpO2 (`50–100%`) and pulse (`25–250 /min`).
   - Preserves `was_missing`, `was_corrected`, `was_invalid` flags and generates clinician-visible warnings (e.g., `"BP=0 treated as missing"`).
2. **Module B — Multilingual Text Normalization (`text_norm.py`)**:
   - Strips emojis, transliterates Devanagari script to Latin phonetics, expands clerk/SMS shorthand (`c/o`, `x3d`, `bht`, `k/c/o`), tags negation scope (`neg_chest neg_pain`), extracts symptom duration, canonicalizes conditions/medications (`sugar/DM` → diabetes, `BP/HTN` → hypertension), and matches Hinglish/Indic/English red-flag cues.
3. **Module C & D — Stacked Calibrated Models (`features.py`, `train.py`)**:
   - Stage 1: Word (`1–3` ngram) + Char (`3–5` ngram) TF-IDF + scaled tabular clinical features feed 5-fold OOF `LogisticRegression` experts (5-level, binary emergency, 13-department, and 30 one-vs-rest red-flag classifiers with OOF micro-F1 threshold tuning) plus 64-dim `TruncatedSVD`.
   - Stage 2: `HistGradientBoostingClassifier` meta-models (5-level, binary emergency, unassessable detector) calibrated via OOF `IsotonicRegression`.
4. **Module F — Cost-Optimal Decision Layer (`predict.py`)**:
   - Minimizes expected asymmetric cost (`missed_emergency = 20`, `non-emergency under-triage = 2*(p-t)`, `over-triage = min(t-p, 4)`, `ABSTAIN = 1.5` on assessable non-emergencies) with `safety_boost = 4.2` and `emerg_blend = 0.35` tuned on OOF for high emergency recall.
5. **Module E — Post-ML Mandatory Escalation Rules (`rules.py`)**:
   - Hard-coded Primer §3 & §8 critical-vital rules (SpO2, age-adjusted PALS hypotension, paediatric/NEWS2 HR bands, pregnancy severe BP, infant `< 3m` fever/floor) and red-flag-to-Level-2 floors run **after** ML and can **only escalate**, never downgrade. Every firing is logged with its reason.

---

## Metrics & Verification

### Temporal Holdout Results (`2026-08-23..2026-08-29`, `5,533` visits, official `evaluate.py`)
| Metric | Rules Baseline (Train) | TriageGuard (Temporal Val) |
|---|---:|---:|
| **Primary Score** | `0.4645` | **`0.8412`** |
| **Emergency Recall (Sensitivity)** | `0.5544` (`474/855`) | **`0.9674`** (`208/215`) |
| **Normalised Safety Score** | `0.4203` | **`0.8611`** |
| **Team Cost vs Always-4 Reference** | `18,539` vs `31,982` | **`1,136.0` vs `8,181.0`** |
| **Department Accuracy** | `0.6492` | **`0.8933`** |
| **Red-Flag Micro-F1** | `0.3653` | **`0.4169`** (`P=0.564, R=0.331`) |
| **Exact Level Accuracy (non-abstained)** | `0.6262` | **`0.8940`** |
| **Unassessable Caught via ABSTAIN** | `293/413` | **`99/99`** |
| **Single-Visit Inference Latency** | — | **`67.43 ms` median** (`< 200 ms` SLA) |

### Stretch Goal: 2-Doctor OPD Queue Simulation (`arrival_log.csv`, 7 OPD days / 5,533 validation visits)
- **True Emergencies (`n=215`)**: Mean wait drops from **`34.98 min`** (FCFS, P90 `87.87 min`) to **`1.31 min`** (TriageAssist Priority, P90 `0.75 min`) — a **`96.3%` reduction in emergency wait time**.

---

## Safety, Security, Escalation Path & Limitations
- **Safety / Escalation**: Any Level 1–2 rule or detected red flag forces `Emergency/Casualty` routing; uninformative complaints with `≤ 1` usable vital route to `ABSTAIN` ("send to nurse now"); every triage card exposes an audit-logged **Clinician Override** form.
- **Secrets, Access & Input Validation**: No API keys, credentials, datasets, or model binaries are committed (`.gitignore` excludes `.env*`, `data/`, `models/`, `*.db`, `.venv/`, `node_modules/`, `dist/`; `.env.example` provides safe defaults). FastAPI runs with `debug=False` by default, restricts CORS to explicit allowed origins via `TRIAGEGUARD_CORS_ORIGINS`, validates all intake/override types, ranges, lengths, and enums in `FULL_CODE/app/schemas.py`, enforces HMAC clinician PIN auth on mutating queue/override endpoints, uses parameterized SQLite queries, and never passes user input or model output to `eval`, `exec`, shell commands, or unsafe deserialization.
- **Limitations & Known Issues**:
  - Trained and evaluated solely on the synthetic TalentAP H1 dataset generated under simplified ESI/NEWS2/PALS rules; no lab, ECG, or imaging inputs.
  - Rare red flags (`< 10` training examples) have lower recall than high-frequency emergencies (`Red-Flag Micro-F1 = 0.4169`).
  - Queue and override audit state uses single-node SQLite (`models/triageguard.db`, schema in `FULL_CODE/app/schema.sql`) rather than a multi-hospital EHR integration.
  - Browser voice input/output in `VoiceAssistantWidget` and `/triage` dictation relies on the client browser's Web Speech API (`SpeechRecognition` / `speechSynthesis`), with full text fallback when unsupported.

---

## AI Usage, Pre-Built Code & Originality Declaration

### AI Usage
- **In-Application ML Models**: TriageGuard uses local, offline classical ML models trained from scratch on the H1 dataset (`TfidfVectorizer`, `TruncatedSVD`, `LogisticRegression`, `HistGradientBoostingClassifier`, and `IsotonicRegression` via `scikit-learn`) combined with deterministic clinical rules. Optionally, when a user supplies their own free-tier keys in local `.env` (`GROQ_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`), the assistant can use Groq Whisper (`whisper-large-v3-turbo`) for multilingual audio transcription and Groq/NVIDIA/Gemini to phrase grounded replies in 11 Indian languages without altering any triage level or rule.
- **AI Coding Assistants**: AI coding assistants (Google Antigravity / Gemini) were used during the hackathon to accelerate scaffolding, GSAP frontend implementation, refactoring, test authoring, and documentation review. All logic, clinical rules, validation results, and tests were inspected and verified by Team `ZE26H04`.

### Pre-Built Code, Starter Pack & Licences
- **Hackathon Starter Pack**: Synthetic H1 dataset (`data/*.csv`, `data/triage_primer.md`) and official scorer (`FULL_CODE/evaluate.py`) provided by TalentAP Hackathon 2026 (Problem HC-01/H1).
- **Open-Source Python Libraries**: `numpy` (BSD-3-Clause), `pandas` (BSD-3-Clause), `scikit-learn` (BSD-3-Clause), `scipy` (BSD-3-Clause), `joblib` (BSD-3-Clause), `fastapi` (MIT), `uvicorn` (BSD-3-Clause), `pydantic` (MIT), `python-multipart` (Apache-2.0), `pytest` (MIT), `httpx` (BSD-3-Clause).
- **Open-Source Frontend Libraries**: `react` / `react-dom` / `react-router-dom` (MIT), `tailwindcss` / `@tailwindcss/postcss` (MIT), `lucide-react` (ISC), `lenis` (MIT), `vite` (MIT), `typescript` (Apache-2.0), `tesseract.js` (Apache-2.0), `gsap` / `@gsap/react` (GSAP Standard "No Charge" Licence).

### Originality Declaration & License
All application code in `FULL_CODE/src/`, `FULL_CODE/app/`, and `FULL_CODE/tests/` was written specifically for **TalentAP Hackathon 2026 (Problem HC-01/H1)** by **Team `ZE26H04`**. No application code was copied from other teams or reused from past projects/hackathons.

This repository is released under the [MIT License](LICENSE).
