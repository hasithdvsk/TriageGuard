"""Clinical presets, benchmark references, red-flag evidence, and priority scoring helpers."""
from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Any

import pandas as pd

from FULL_CODE.src.config import DATA_DIR
from FULL_CODE.src.text_norm import LEXICON_PATTERNS, normalize_text

from .schemas import IntakeVisit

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

BASELINE_TRAIN_REFERENCE: dict[str, float] = {
    "primary_score": 0.464522,
    "emergency_recall": 0.554386,
    "normalised_safety_score": 0.42033,
    "team_cost": 18539.0,
    "reference_cost_all_level4": 31982.0,
    "department_accuracy": 0.649178,
    "red_flag_micro_f1": 0.365285,
}

# Documented Week 4 temporal holdout benchmark reported in README.md
DOCUMENTED_HOLDOUT_REFERENCE: dict[str, Any] = {
    "n_scored": 5533,
    "primary_score": 0.8412,
    "emergency_recall": 0.9674,
    "n_true_emergencies": 215,
    "n_missed_emergencies": 7,
    "normalised_safety_score": 0.8611,
    "team_cost": 1136.0,
    "reference_cost_all_level4": 8181.0,
    "department_accuracy": 0.8933,
    "red_flag_micro_f1": 0.4169,
    "red_flag_precision": 0.564,
    "red_flag_recall": 0.331,
    "exact_level_accuracy_non_abstained": 0.8940,
    "n_abstain_on_unassessable": 99,
    "n_unassessable_in_truth": 99,
    "single_patient_inference_ms": 67.43,
}

DOCUMENTED_QUEUE_SIM_REFERENCE: dict[str, Any] = {
    "cohort_label": "true_emergencies",
    "total_visits_simulated": 5533,
    "opd_days": 7,
    "emergency_wait_reduction_pct": 96.3,
    "emergencies": {
        "fcfs": {"count": 215, "mean_min": 34.98, "median_min": 21.23, "p90_min": 87.87},
        "triage_priority": {"count": 215, "mean_min": 1.31, "median_min": 0.27, "p90_min": 0.75},
    },
}

DEMO_EXTRA_CASES: list[dict[str, Any]] = [
    {
        "visit_id": "OPD-DEMO-007",
        "age_years": 54, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
        "bp_systolic": 136, "bp_diastolic": 86, "pulse_bpm": 92, "temp_c": 39.3, "spo2_pct": 96,
        "chief_complaint": "high fever x3d with body ache and chills",
        "known_conditions": "", "current_medications": "paracetamol",
    },
    {
        "visit_id": "OPD-DEMO-008",
        "age_years": 22, "sex": "M", "pregnant": "", "arrival_mode": "walk-in",
        "bp_systolic": 118, "bp_diastolic": 76, "pulse_bpm": 88, "temp_c": 36.9, "spo2_pct": 99,
        "chief_complaint": "twisted ankle playing cricket, swelling and pain",
        "known_conditions": "", "current_medications": "",
    },
    {
        "visit_id": "OPD-DEMO-009",
        "age_years": 27, "sex": "F", "pregnant": "Y", "arrival_mode": "brought by family",
        "bp_systolic": 164, "bp_diastolic": 112, "pulse_bpm": 108, "temp_c": 37.1, "spo2_pct": 97,
        "chief_complaint": "8 months pregnant, severe headache and blurred vision",
        "known_conditions": "", "current_medications": "iron folic acid",
    },
    {
        "visit_id": "OPD-DEMO-010",
        "age_years": 7, "sex": "M", "pregnant": "", "arrival_mode": "walk-in",
        "bp_systolic": 102, "bp_diastolic": 68, "pulse_bpm": 116, "temp_c": 37.5, "spo2_pct": 95,
        "chief_complaint": "ear pain and cough x2d",
        "known_conditions": "asthma", "current_medications": "inhaler",
    },
]

SAMPLE_PRESETS: list[dict[str, Any]] = [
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

_SLA_MINUTES_BY_LEVEL: dict[str, int] = {
    "1": 2,
    "2": 10,
    "ABSTAIN": 10,
    "3": 30,
    "4": 60,
    "5": 90,
}


def _load_red_flag_definitions() -> dict[str, str]:
    rf_csv = DATA_DIR / "red_flag_codes.csv"
    if not rf_csv.exists():
        return {}
    rf_df = pd.read_csv(rf_csv, encoding="utf-8")
    return dict(zip(rf_df["code"], rf_df["definition"]))


_RF_DEFS = _load_red_flag_definitions()


def extract_red_flag_evidence(code: str, raw_complaint: str, cleaned_vitals: dict[str, Any]) -> str:
    """Return a clinician-readable evidence snippet explaining a detected red flag."""
    if code == "RF_HIGH_FEVER_INFANT":
        temp_c = cleaned_vitals.get("temp_c")
        return f"Infant < 3 months with temp {temp_c:.1f}°C >= 38.0°C" if temp_c is not None else "Infant < 3 months fever rule"
    norm = normalize_text(raw_complaint)["norm"]
    matches: list[str] = []
    for lex_key in _RF_TO_LEX.get(code, []):
        for pattern in LEXICON_PATTERNS.get(lex_key, []):
            match = re.search(pattern, norm)
            if match:
                matches.append(match.group(0).strip())
    if matches:
        unique_matches = list(dict.fromkeys(matches))[:2]
        return f'Matched cue: "{", ".join(unique_matches)}"'
    if raw_complaint and raw_complaint.strip():
        return f'Multilingual complaint & clinical context signal: "{raw_complaint.strip()[:80]}"'
    return "Elevated vital/comorbidity risk signal"


def enrich_triage_detail(detail: dict[str, Any], raw_complaint: str) -> dict[str, Any]:
    """Attach human-readable definitions and evidence snippets to each red flag."""
    detail["red_flags_detail"] = [
        {
            "code": code,
            "definition": _RF_DEFS.get(code, code),
            "score": detail.get("red_flag_scores", {}).get(code),
            "evidence": extract_red_flag_evidence(code, raw_complaint, detail.get("cleaned_vitals", {})),
        }
        for code in detail.get("red_flags", [])
    ]
    return detail


def to_engine_record(visit: IntakeVisit) -> dict[str, Any]:
    """Convert a validated IntakeVisit schema into a TriageEngine input dictionary."""
    return {
        "visit_id": (visit.visit_id or "").strip() or f"OPD-{uuid.uuid4().hex[:8].upper()}",
        "arrival_ts": (visit.arrival_ts or "").strip() or datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        "age_years": visit.age_years,
        "age_months": visit.age_months,
        "sex": visit.sex,
        "pregnant": visit.pregnant or "",
        "arrival_mode": visit.arrival_mode,
        "bp_systolic": visit.bp_systolic,
        "bp_diastolic": visit.bp_diastolic,
        "pulse_bpm": visit.pulse_bpm,
        "temp_c": visit.temp_c,
        "spo2_pct": visit.spo2_pct,
        "chief_complaint": visit.chief_complaint,
        "known_conditions": visit.known_conditions,
        "current_medications": visit.current_medications,
    }


def vulnerability_points(item: dict[str, Any]) -> int:
    """Clinical vulnerability tie-breaker for simultaneous same-level arrivals."""
    points = len(item.get("red_flags") or [])
    age_years = item.get("age_years")
    age_months = item.get("age_months")
    if (age_months is not None and float(age_months) < 12.0) or (age_years is not None and float(age_years) >= 65):
        points += 1
    if str(item.get("pregnant") or "").upper() == "Y":
        points += 1
    if str(item.get("arrival_mode") or "") == "ambulance-referred":
        points += 1
    return points


def priority_sort_key(item: dict[str, Any]) -> tuple[int, int, float, int, int]:
    """Order Level 1 -> Level 2/ABSTAIN -> Levels 3..5, breaking same-level ties clinically."""
    lvl = str(item["triage_level"]).upper()
    rank = 1 if lvl == "1" else (2 if lvl in {"2", "ABSTAIN"} else int(lvl))
    rule_priority = 0 if item.get("was_escalated_by_rule") else 1
    p_emerg = round(float(item.get("emergency_probability") or 0.0), 4)
    vuln_pts = vulnerability_points(item)
    return (rank, rule_priority, -p_emerg, -vuln_pts, int(item.get("token_no", 999999)))


def build_tie_break_reason(item: dict[str, Any]) -> str:
    """Summarize the clinical tie-breaker justifying dispatch order."""
    lvl = str(item.get("triage_level", "")).upper()
    parts: list[str] = []
    if lvl == "ABSTAIN":
        parts.append("ABSTAIN requires immediate visual check by Duty Nurse")
    elif item.get("was_escalated_by_rule"):
        rules = item.get("fired_rules") or []
        parts.append(rules[0].get("reason", "Escalated by safety rule") if rules else "Escalated by safety rule")
    p_emerg = float(item.get("emergency_probability") or 0.0)
    parts.append(f"P(Emergency) {round(p_emerg * 100)}%")
    rfs = item.get("red_flags") or []
    if rfs:
        parts.append(f"{len(rfs)} red flag(s)")
    if str(item.get("arrival_mode") or "") == "ambulance-referred":
        parts.append("ambulance referral")
    return " · ".join(parts)


def attach_sla_status(item: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    """Compute elapsed wait time and whether the level's OPD SLA has been exceeded."""
    ref_now = now or datetime.now()
    wait_min = 0.0
    created_raw = str(item.get("created_at") or "")
    if created_raw:
        try:
            wait_min = max(0.0, (ref_now - datetime.fromisoformat(created_raw)).total_seconds() / 60.0)
        except ValueError:
            wait_min = 0.0
    lvl_key = str(item.get("triage_level", "4")).upper()
    sla_limit = _SLA_MINUTES_BY_LEVEL.get(lvl_key, 60)
    item["wait_minutes"] = round(wait_min, 1)
    item["sla_limit_minutes"] = sla_limit
    item["sla_breached"] = wait_min >= sla_limit
    return item
