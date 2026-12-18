# TriageGuard (TriageAssist) — Clinician-Assisting OPD Triage System

> **Disclaimer:** Synthetic data, simplified ESI v4 / NEWS2 / PALS hackathon rubric (TalentAP Hackathon 2026 — Problem HC-01/H1, Chandrapuri District Hospital). **Clinician-assisting only — NOT for clinical use.** Human nurses and doctors always retain final override authority.

TriageGuard is a hybrid **deterministic clinical rules + calibrated ML + expected-cost minimization** OPD triage system with a FastAPI backend and a GSAP-choreographed clinician-assist web interface.

---

## Repository Layout

```text
TriageGuard/
├── README.md                     # Setup, architecture, metrics, safety, runbook
├── .gitignore                    # Excludes data/, models/, .env, .venv/, node_modules/, dist/
├── submission/
│   └── H1_predictions.csv        # Validated 8,872-row test submission (committed)
└── FULL_CODE/
    ├── evaluate.py               # Official TalentAP H1 scorer
    ├── requirements.txt          # Python dependencies
    ├── demo_script.py            # CLI walkthrough of cleaning, rules, ABSTAIN & latency
    ├── src/
    │   ├── config.py             # Paths, 13 departments, 30 red-flag codes, cost matrix
    │   ├── cleaning.py           # Vital plausibility cleaning (0->NaN, °F->°C, swapped BP, warnings)
    │   ├── text_norm.py          # Multilingual/Hinglish/Devanagari translit, shorthand, negation, lexicons
    │   ├── features.py           # Shock index, age-adjusted HR ratios, missingness & interaction features
    │   ├── rules.py              # Primer §3 & §8 hard-coded escalation rules (never downgrade)
    │   ├── train.py              # Temporal validation, 4-fold OOF stacking, isotonic calibration, tuning
    │   ├── predict.py            # Expected-cost argmin decision layer + TriageEngine (<200 ms)
    │   ├── validator.py          # Submission validator mirroring evaluate.py format checks
    │   └── queue_sim.py          # Stretch goal: 2-doctor FCFS vs Priority queue simulation
    ├── app/
    │   ├── main.py               # FastAPI server (/triage, /triage/batch, /queue, /override, /metrics)
    │   ├── frontend/             # React + TypeScript + Vite + Tailwind + GSAP + Lenis UI
    │   └── static/               # Legacy vanilla GSAP fallback UI (index.html, styles.css, app.js)
    └── tests/                    # Unit & FastAPI integration tests (test_triage, test_api, etc.)
```

---

## Setup & Reproduction

### 1. Place the Dataset
Download/extract the H1 pack data files into `data/` at the repository root (ignored by `.gitignore`):
- `data/intake_train.csv` (21,455 rows)
- `data/train_labels.csv` (21,455 rows)
- `data/intake_test.csv` (8,872 rows)
- `data/arrival_log.csv` (30,327 rows)
- `data/departments.csv`, `data/red_flag_codes.csv`, `data/triage_primer.md`

### 2. Install Dependencies
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/Mac: source .venv/bin/activate
pip install -r FULL_CODE/requirements.txt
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
python -m pytest FULL_CODE/tests -v

# From FULL_CODE/:
cd FULL_CODE
python -c "from src.queue_sim import run_and_save_simulation; print(run_and_save_simulation())"
python demo_script.py
```

### 6. Build Frontend & Run the Web Application Locally
Build the React/GSAP frontend once (served automatically by FastAPI from `FULL_CODE/app/frontend/dist`):
```bash
cd FULL_CODE/app/frontend
npm install
npm run build
```
Then from the repository root (`TriageGuard/`):
```bash
uvicorn FULL_CODE.app.main:app --host 127.0.0.1 --port 8000
```
Open **http://127.0.0.1:8000** in your browser.

---

## Hybrid Architecture

1. **Module A — Ingestion & Vital Cleaning (`cleaning.py`)**:
   - Converts `BP = 0` to `NaN`, detects swapped `SBP < DBP`, converts Fahrenheit (`86–113°F`) and decimal-shift errors (`3.0–4.5` / `300–450`) to °C, and bounds SpO2 (`50–100%`) and pulse (`25–250 /min`).
   - Preserves `was_missing`, `was_corrected`, `was_invalid` flags and generates clinician-visible warnings (e.g., `"BP=0 treated as missing"`).
2. **Module B — Multilingual Text Normalization (`text_norm.py`)**:
   - Strips emojis, transliterates Devanagari script to Latin phonetics, expands clerk/SMS shorthand (`c/o`, `x3d`, `bht`, `k/c/o`), tags negation scope (`neg_chest neg_pain`), extracts symptom duration, canonicalizes conditions/medications (`sugar/DM` → diabetes, `BP/HTN` → hypertension), and matches Hinglish/Indic/English red-flag cues.
3. **Module C & D — Stacked Calibrated Models (`features.py`, `train.py`)**:
   - Stage 1: Word (`1–2` ngram) + Char (`3–5` ngram) TF-IDF + scaled tabular clinical features feed 4-fold OOF `LogisticRegression` experts (5-level, binary emergency, 13-department, and 30 one-vs-rest red-flag classifiers with OOF micro-F1 threshold tuning) plus 40-dim `TruncatedSVD`.
   - Stage 2: `HistGradientBoostingClassifier` meta-models (5-level, binary emergency, unassessable detector) calibrated via OOF `IsotonicRegression`.
4. **Module F — Cost-Optimal Decision Layer (`predict.py`)**:
   - Minimizes expected asymmetric cost (`missed_emergency = 20`, `non-emergency under-triage = 2*(p-t)`, `over-triage = min(t-p, 4)`, `ABSTAIN = 1.5` on assessable non-emergencies) with `safety_boost = 4.0` and `emerg_blend = 0.35` tuned on OOF for high emergency recall (`>= 0.97`).
5. **Module E — Post-ML Mandatory Escalation Rules (`rules.py`)**:
   - Hard-coded Primer §3 & §8 critical-vital rules (SpO2, age-adjusted PALS hypotension, paediatric/NEWS2 HR bands, pregnancy severe BP, infant `< 3m` fever/floor) and red-flag-to-Level-2 floors run **after** ML and can **only escalate**, never downgrade. Every firing is logged with its reason.

---

## Metrics & Verification

### Temporal Holdout Results (`2026-08-23..2026-08-29`, `5,533` visits, official `evaluate.py`)
| Metric | Rules Baseline (Train) | TriageGuard (Temporal Val) |
|---|---:|---:|
| **Primary Score** | `0.4645` | **`0.8416`** |
| **Emergency Recall (Sensitivity)** | `0.5544` (`474/855`) | **`0.9767`** (`210/215`) |
| **Normalised Safety Score** | `0.4203` | **`0.8533`** |
| **Team Cost vs Always-4 Reference** | `18,539` vs `31,982` | **`1,200.0` vs `8,181.0`** |
| **Department Accuracy** | `0.6492` | **`0.9205`** |
| **Red-Flag Micro-F1** | `0.3653` | **`0.4225`** (`P=0.492, R=0.370`) |
| **Exact Level Accuracy (non-abstained)** | `0.6262` | **`0.9219`** |
| **Unassessable Caught via ABSTAIN** | `293/413` | **`99/99`** |
| **Single-Visit Inference Latency** | — | **`67.26 ms` median** (`< 200 ms` SLA) |

### Stretch Goal: 2-Doctor OPD Queue Simulation (`arrival_log.csv`, 7 OPD days / 5,533 validation visits)
- **True Emergencies (`n=215`)**: Mean wait drops from **`34.98 min`** (FCFS, P90 `87.87 min`) to **`0.34 min`** (TriageAssist Priority, P90 `0.74 min`) — a **`99.0%` reduction in emergency wait time**.

---

## Safety, Escalation Path & Limitations
- **Safety / Escalation**: Any Level 1–2 rule or detected red flag forces `Emergency/Casualty` routing; uninformative complaints with `≤ 1` usable vital route to `ABSTAIN` ("send to nurse now"); every triage card exposes an audit-logged **Clinician Override** form.
- **Limitations**: Synthetic dataset generated under simplified hackathon rules; no lab, ECG, or imaging inputs; rare red flags (<10 training examples) have lower recall than high-frequency emergencies; relies on cleaned recorded vitals and text cues when true physiological state is partially masked.
