"""FastAPI clinician-assisting backend for TriageAssist (H1 OPD Triage System)."""
from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from FULL_CODE.src.config import DATA_DIR, DEPARTMENTS, DISCLAIMER, MODELS_DIR, RED_FLAG_CODES  # noqa: E402
from FULL_CODE.src.predict import TriageEngine  # noqa: E402
from FULL_CODE.src.queue_sim import run_and_save_simulation  # noqa: E402
from FULL_CODE.src.text_norm import LEXICON_PATTERNS, normalize_text  # noqa: E402

STATIC_DIR = Path(__file__).resolve().parent / "static"
FRONTEND_DIST_DIR = Path(__file__).resolve().parent / "frontend" / "dist"
OVERRIDE_LOG_PATH = MODELS_DIR / "override_log.jsonl"

_RF_DEFS: dict[str, str] = {}
_rf_csv = DATA_DIR / "red_flag_codes.csv"
if _rf_csv.exists():
    _rf_df = pd.read_csv(_rf_csv, encoding="utf-8")
    _RF_DEFS = dict(zip(_rf_df["code"], _rf_df["definition"]))

_RF_TO_LEX: dict[str, list[str]] = {
    "RF_CHEST_PAIN_CARDIAC": ["lex_chest_cardiac"],
    "RF_STROKE_SIGNS": ["lex_stroke"],
    "RF_RESP_DISTRESS": ["lex_resp_distress"],
    "RF_ALTERED_SENSORIUM": ["lex_altered_sensorium"],
    "RF_SEIZURE": ["lex_seizure"],
    "RF_SEVERE_BLEEDING": ["lex_bleeding"],
    "RF_PREGNANCY_BLEEDING": ["lex_pregnancy_danger", "lex_bleeding"],
    "RF_ECLAMPSIA_SIGNS": ["lex_pregnancy_danger"],
    "RF_REDUCED_FETAL_MOVEMENT": ["lex_pregnancy_danger"],
    "RF_POISONING": ["lex_poisoning"],
    "RF_SNAKEBITE": ["lex_snake_scorpion"],
    "RF_SCORPION_STING": ["lex_snake_scorpion"],
    "RF_SEVERE_DEHYDRATION": ["lex_dehydration"],
    "RF_CHILD_DANGER_SIGNS": ["lex_altered_sensorium", "lex_seizure", "lex_dehydration"],
    "RF_SEPSIS_SIGNS": ["lex_altered_sensorium", "lex_dehydration"],
    "RF_MENINGITIS_SIGNS": ["lex_neck_stiffness", "lex_altered_sensorium"],
    "RF_DENGUE_WARNING": ["lex_dehydration", "lex_bleeding"],
    "RF_SUICIDAL": ["lex_suicidal"],
    "RF_ACUTE_PSYCHOSIS_AGITATION": ["lex_psychosis"],
    "RF_TRAUMA_MAJOR": ["lex_trauma_major"],
    "RF_ANAPHYLAXIS": ["lex_anaphylaxis"],
    "RF_DKA_SIGNS": ["lex_dehydration", "lex_altered_sensorium"],
    "RF_HYPOGLYCAEMIA": ["lex_altered_sensorium", "lex_chest_cardiac"],
    "RF_HEAT_STROKE": ["lex_heat_stroke", "lex_altered_sensorium"],
    "RF_ACUTE_ABDOMEN": ["lex_acute_abdomen"],
    "RF_THUNDERCLAP_HEADACHE": ["lex_thunderclap"],
    "RF_TESTICULAR_TORSION": ["lex_testicular"],
    "RF_EYE_EMERGENCY": ["lex_eye_emergency"],
    "RF_BURNS_MAJOR": ["lex_burns_major"],
}


def _extract_evidence(code: str, raw_complaint: str, cleaned_vitals: dict[str, Any]) -> str:
    """Extract human-readable evidence snippet explaining a detected red flag."""
    if code == "RF_HIGH_FEVER_INFANT":
        t = cleaned_vitals.get("temp_c")
        return f"Infant < 3 months with temp {t:.1f}°C >= 38.0°C" if t is not None else "Infant < 3 months fever rule"
    import re
    norm = normalize_text(raw_complaint)["norm"]
    matches: list[str] = []
    for lex_key in _RF_TO_LEX.get(code, []):
        for pat in LEXICON_PATTERNS.get(lex_key, []):
            m = re.search(pat, norm)
            if m:
                matches.append(m.group(0).strip())
    if matches:
        uniq = list(dict.fromkeys(matches))[:2]
        return f"Matched cue: \"{', '.join(uniq)}\""
    if raw_complaint and raw_complaint.strip():
        return f"Multilingual complaint & clinical context signal: \"{raw_complaint.strip()[:80]}\""
    return "Elevated vital/comorbidity risk signal"


def _enrich_detail(det: dict[str, Any], raw_complaint: str) -> dict[str, Any]:
    det["red_flags_detail"] = [
        {
            "code": code,
            "definition": _RF_DEFS.get(code, code),
            "score": det.get("red_flag_scores", {}).get(code),
            "evidence": _extract_evidence(code, raw_complaint, det.get("cleaned_vitals", {})),
        }
        for code in det.get("red_flags", [])
    ]
    return det

app = FastAPI(
    title="TriageAssist — Chandrapuri OPD Clinical Decision Support",
    description="Clinician-assisting hybrid ML + clinical rules OPD triage API. Synthetic data only; not for clinical use.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="frontend-assets")
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# Global state (loaded lazily or on startup)
_ENGINE: TriageEngine | None = None
_QUEUE: list[dict[str, Any]] = []
_OVERRIDES: list[dict[str, Any]] = []
_TOKEN_COUNTER = 100


def get_engine() -> TriageEngine:
    global _ENGINE
    if _ENGINE is None:
        bundle_path = MODELS_DIR / "triage_bundle.joblib"
        if not bundle_path.exists():
            raise RuntimeError(f"Trained model bundle not found at {bundle_path}. Run FULL_CODE/src/train.py first.")
        _ENGINE = TriageEngine.load(bundle_path)
    return _ENGINE


class IntakeVisit(BaseModel):
    visit_id: str | None = None
    arrival_ts: str | None = None
    age_years: int = Field(default=30, ge=0, le=120)
    age_months: float | None = Field(default=None, ge=0, le=24)
    sex: str = Field(default="M")
    pregnant: str | None = Field(default="")
    arrival_mode: str = Field(default="walk-in")
    bp_systolic: float | None = None
    bp_diastolic: float | None = None
    pulse_bpm: float | None = None
    temp_c: float | None = None
    spo2_pct: float | None = None
    chief_complaint: str = ""
    known_conditions: str = ""
    current_medications: str = ""
    add_to_queue: bool = True


class BatchRequest(BaseModel):
    visits: list[IntakeVisit]


class OverrideRequest(BaseModel):
    visit_id: str
    override_level: str
    override_department: str = ""
    reason: str = Field(..., min_length=2)
    clinician_name: str = "Duty Triage Nurse"


def _to_engine_dict(v: IntakeVisit) -> dict[str, Any]:
    return {
        "visit_id": v.visit_id or f"OPD-{uuid.uuid4().hex[:8].upper()}",
        "arrival_ts": v.arrival_ts or datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        "age_years": v.age_years,
        "age_months": v.age_months,
        "sex": v.sex,
        "pregnant": v.pregnant or "",
        "arrival_mode": v.arrival_mode,
        "bp_systolic": v.bp_systolic,
        "bp_diastolic": v.bp_diastolic,
        "pulse_bpm": v.pulse_bpm,
        "temp_c": v.temp_c,
        "spo2_pct": v.spo2_pct,
        "chief_complaint": v.chief_complaint,
        "known_conditions": v.known_conditions,
        "current_medications": v.current_medications,
    }


def _priority_sort_key(item: dict[str, Any]) -> tuple[int, int]:
    lvl = str(item["triage_level"]).upper()
    rank = 1 if lvl == "1" else (2 if lvl in {"2", "ABSTAIN"} else int(lvl))
    return (rank, item.get("token_no", 999999))


def _seed_initial_queue(n: int = 12) -> None:
    global _QUEUE, _TOKEN_COUNTER
    if _QUEUE:
        return
    test_csv = DATA_DIR / "intake_test.csv"
    if not test_csv.exists():
        return
    try:
        engine = get_engine()
        df = pd.read_csv(test_csv, encoding="utf-8")
        # Pick a representative slice showing emergencies, dirty vitals, ABSTAIN, and routine cases
        sample = df.iloc[:150].copy()
        _, details = engine.predict_batch(sample, return_details=True)
        chosen: list[dict[str, Any]] = []
        picked_ids = set()

        def pick_first(pred_fn):
            for idx, d in enumerate(details):
                if d["visit_id"] not in picked_ids and pred_fn(d):
                    picked_ids.add(d["visit_id"])
                    row = sample.iloc[idx].to_dict()
                    chosen.append((row, d))
                    return True
            return False

        pick_first(lambda d: d["triage_level"] == 1)
        pick_first(lambda d: d["triage_level"] == 2 and d["fired_rules"])
        pick_first(lambda d: d["triage_level"] == 2 and d["red_flags"])
        pick_first(lambda d: d["triage_level"] == "ABSTAIN")
        pick_first(lambda d: bool(d["data_quality_warnings"]))
        for idx, d in enumerate(details):
            if len(chosen) >= n:
                break
            if d["visit_id"] not in picked_ids:
                picked_ids.add(d["visit_id"])
                chosen.append((sample.iloc[idx].to_dict(), d))

        for row, det in chosen:
            _TOKEN_COUNTER += 1
            raw_cc = "" if pd.isna(row.get("chief_complaint")) else str(row.get("chief_complaint"))
            _enrich_detail(det, raw_cc)
            _QUEUE.append({
                **det,
                "token_no": _TOKEN_COUNTER,
                "arrival_ts": str(row.get("arrival_ts", "")),
                "age_years": int(row.get("age_years", 0)),
                "sex": str(row.get("sex", "")),
                "arrival_mode": str(row.get("arrival_mode", "walk-in")),
                "chief_complaint": raw_cc,
                "overridden": False,
                "override_info": None,
                "status": "waiting",
            })
    except Exception:
        pass


@app.on_event("startup")
def _startup() -> None:
    try:
        get_engine()
        _seed_initial_queue(12)
    except Exception:
        pass


def _frontend_index() -> Path:
    dist_index = FRONTEND_DIST_DIR / "index.html"
    if dist_index.exists():
        return dist_index
    static_index = STATIC_DIR / "index.html"
    if static_index.exists():
        return static_index
    raise HTTPException(status_code=404, detail="Frontend index.html not found")


def _wants_html(request: Request) -> bool:
    return "text/html" in request.headers.get("accept", "").lower()


@app.get("/")
@app.get("/triage")
def serve_frontend():
    return FileResponse(str(_frontend_index()))


@app.get("/health")
def health():
    loaded = True
    err = None
    try:
        get_engine()
    except Exception as e:
        loaded = False
        err = str(e)
    return {
        "status": "ok" if loaded else "model_missing",
        "model_loaded": loaded,
        "error": err,
        "disclaimer": DISCLAIMER,
        "n_departments": len(DEPARTMENTS),
        "n_red_flags": len(RED_FLAG_CODES),
        "queue_size": len(_QUEUE),
    }


@app.post("/triage")
def triage_single(visit: IntakeVisit):
    global _TOKEN_COUNTER
    engine = get_engine()
    rec = _to_engine_dict(visit)
    res = engine.predict_one(rec)
    _enrich_detail(res, rec["chief_complaint"])
    res["disclaimer"] = DISCLAIMER

    if visit.add_to_queue:
        _TOKEN_COUNTER += 1
        q_item = {
            **res,
            "token_no": _TOKEN_COUNTER,
            "arrival_ts": rec["arrival_ts"],
            "age_years": rec["age_years"],
            "sex": rec["sex"],
            "arrival_mode": rec["arrival_mode"],
            "chief_complaint": rec["chief_complaint"],
            "overridden": False,
            "override_info": None,
            "status": "waiting",
        }
        _QUEUE.append(q_item)
        res["token_no"] = _TOKEN_COUNTER

    return res


@app.post("/triage/batch")
def triage_batch(req: BatchRequest):
    engine = get_engine()
    recs = [_to_engine_dict(v) for v in req.visits]
    df = pd.DataFrame(recs)
    _, details = engine.predict_batch(df, return_details=True)
    for det, rec in zip(details, recs):
        _enrich_detail(det, rec["chief_complaint"])
    return {"count": len(details), "disclaimer": DISCLAIMER, "predictions": details}


@app.get("/samples")
def get_samples():
    return {
        "samples": [
            {
                "label": "Silent MI (Diabetic 'Gas' + Ghabrahat)",
                "badge": "Atypical L2",
                "record": {
                    "age_years": 68, "sex": "M", "pregnant": "", "arrival_mode": "brought by family",
                    "bp_systolic": 100, "bp_diastolic": 64, "pulse_bpm": 106, "temp_c": 36.6, "spo2_pct": 96,
                    "chief_complaint": "subah se pet mein gas aur ghabrahat ho rahi hai, thoda pasina aa raha hai",
                    "known_conditions": "sugar; HTN", "current_medications": "Glucochand 500; Amlochand 5",
                },
            },
            {
                "label": "Dirty Vitals (BP=0, °F, SpO2=999) + Snakebite",
                "badge": "Cleaning + RF",
                "record": {
                    "age_years": 29, "sex": "M", "pregnant": "", "arrival_mode": "brought by family",
                    "bp_systolic": 0, "bp_diastolic": 0, "pulse_bpm": 124, "temp_c": 99.4, "spo2_pct": 999,
                    "chief_complaint": "khet mein kaam karte waqt saanp ne kaat liya, chakkar aa raha hai",
                    "known_conditions": "", "current_medications": "",
                },
            },
            {
                "label": "Infant 2m Fever 101.6°F (No BP)",
                "badge": "Paeds Rule",
                "record": {
                    "age_years": 0, "age_months": 2, "sex": "F", "pregnant": "", "arrival_mode": "brought by family",
                    "bp_systolic": None, "bp_diastolic": None, "pulse_bpm": 168, "temp_c": 101.6, "spo2_pct": 97,
                    "chief_complaint": "bachchi kal raat se garam hai, doodh kam pee rahi hai",
                    "known_conditions": "nil", "current_medications": "",
                },
            },
            {
                "label": "Critical Hypoxia (SpO2 83% -> L1 Rule)",
                "badge": "Level 1 Rule",
                "record": {
                    "age_years": 62, "sex": "M", "pregnant": "", "arrival_mode": "ambulance-referred",
                    "bp_systolic": 92, "bp_diastolic": 60, "pulse_bpm": 134, "temp_c": 37.8, "spo2_pct": 83,
                    "chief_complaint": "saans bilkul nahi aa rahi, neele hont ho rahe hain",
                    "known_conditions": "COPD; smoker", "current_medications": "Asthachand inhaler",
                },
            },
            {
                "label": "Blank / Uninformative -> ABSTAIN",
                "badge": "Safety ABSTAIN",
                "record": {
                    "age_years": 41, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
                    "bp_systolic": 0, "bp_diastolic": 0, "pulse_bpm": None, "temp_c": None, "spo2_pct": 99,
                    "chief_complaint": "doctor ko dikhana hai",
                    "known_conditions": "", "current_medications": "",
                },
            },
            {
                "label": "Swapped BP (76/118) + Routine Refill",
                "badge": "Level 5 OPD",
                "record": {
                    "age_years": 32, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
                    "bp_systolic": 76, "bp_diastolic": 118, "pulse_bpm": 78, "temp_c": 36.8, "spo2_pct": 99,
                    "chief_complaint": "2 din se halka zukaam hai, dawai khatam ho gayi refill chahiye",
                    "known_conditions": "thyroid", "current_medications": "Thyrochand 50",
                },
            },
        ]
    }


@app.get("/metrics")
def get_metrics(request: Request):
    if _wants_html(request) and (FRONTEND_DIST_DIR / "index.html").exists():
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    metrics_path = MODELS_DIR / "val_metrics.json"
    if not metrics_path.exists():
        raise HTTPException(status_code=404, detail="Validation metrics not found. Run train.py first.")
    with open(metrics_path, encoding="utf-8") as f:
        metrics = json.load(f)

    sim_path = MODELS_DIR / "queue_simulation.json"
    sim = None
    if sim_path.exists():
        with open(sim_path, encoding="utf-8") as f:
            sim = json.load(f)
    else:
        try:
            sim = run_and_save_simulation(out_json=sim_path)
        except Exception:
            sim = None

    baseline_ref = {
        "primary_score": 0.464522,
        "emergency_recall": 0.554386,
        "normalised_safety_score": 0.42033,
        "team_cost": 18539.0,
        "reference_cost_all_level4": 31982.0,
        "department_accuracy": 0.649178,
        "red_flag_micro_f1": 0.365285,
    }

    return {
        "validation_metrics": metrics,
        "baseline_train_reference": baseline_ref,
        "queue_simulation": sim,
        "disclaimer": DISCLAIMER,
    }


@app.get("/simulation")
def get_simulation():
    sim_path = MODELS_DIR / "queue_simulation.json"
    if not sim_path.exists():
        raise HTTPException(status_code=404, detail="Queue simulation not found.")
    with open(sim_path, encoding="utf-8") as f:
        return json.load(f)


@app.get("/queue")
def get_queue(request: Request, mode: str = Query("priority", pattern="^(priority|fcfs)$")):
    if _wants_html(request) and (FRONTEND_DIST_DIR / "index.html").exists():
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    _seed_initial_queue(12)
    items = [q for q in _QUEUE if q.get("status", "waiting") == "waiting"]
    if mode == "priority":
        items = sorted(items, key=_priority_sort_key)
    else:
        items = sorted(items, key=lambda x: x.get("token_no", 0))
    return {"mode": mode, "count": len(items), "queue": items}


@app.post("/queue/seed")
def reset_seed_queue(count: int = Query(12, ge=3, le=30)):
    global _QUEUE
    _QUEUE = []
    _seed_initial_queue(count)
    return {"seeded": len(_QUEUE)}


@app.post("/queue/{visit_id}/complete")
def complete_visit(visit_id: str):
    for q in _QUEUE:
        if q["visit_id"] == visit_id:
            q["status"] = "completed"
            return {"status": "completed", "visit_id": visit_id}
    raise HTTPException(status_code=404, detail="Visit not found in queue")


@app.post("/override")
def record_override(req: OverrideRequest):
    allowed_levels = {"1", "2", "3", "4", "5", "ABSTAIN"}
    lvl_up = req.override_level.strip().upper()
    if lvl_up not in allowed_levels:
        raise HTTPException(status_code=400, detail=f"Invalid override_level {req.override_level}")

    target_item = next((q for q in _QUEUE if q["visit_id"] == req.visit_id), None)
    orig_lvl = target_item["triage_level"] if target_item else "unknown"
    orig_dept = target_item["department"] if target_item else ""

    new_dept = req.override_department.strip()
    if lvl_up in {"1", "2"}:
        new_dept = "Emergency/Casualty"
    elif lvl_up == "ABSTAIN":
        new_dept = ""
    elif not new_dept:
        new_dept = orig_dept or "General Medicine"

    entry = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "visit_id": req.visit_id,
        "original_level": orig_lvl,
        "override_level": int(lvl_up) if lvl_up.isdigit() else "ABSTAIN",
        "original_department": orig_dept,
        "override_department": new_dept,
        "reason": req.reason.strip(),
        "clinician_name": req.clinician_name.strip(),
    }
    _OVERRIDES.insert(0, entry)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    with open(OVERRIDE_LOG_PATH, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")

    if target_item is not None:
        target_item["triage_level"] = entry["override_level"]
        target_item["department"] = new_dept
        target_item["overridden"] = True
        target_item["override_info"] = entry

    return {"status": "recorded", "override": entry}


@app.get("/overrides")
def get_overrides():
    return {"count": len(_OVERRIDES), "overrides": _OVERRIDES[:50]}


@app.get("/reference")
def get_reference():
    return {
        "departments": DEPARTMENTS,
        "red_flag_codes": RED_FLAG_CODES,
        "disclaimer": DISCLAIMER,
    }
