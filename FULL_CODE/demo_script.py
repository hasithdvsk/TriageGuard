"""Interactive CLI demo script for TriageGuard (Milestone 8).

Demonstrates:
1. Dirty vital cleaning (BP=0, °F -> °C, swapped BP, SpO2=999) with quality warnings
2. Mandatory hard-coded escalation rules (Primer Section 8) that never downgrade ML
3. Multilingual / Hinglish / atypical presentation detection (diabetic 'gas' -> cardiac)
4. Visible ABSTAIN safety path when complaint is uninformative and <=1 vital is usable
5. Sub-200ms per-patient inference latency
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

FULL_CODE_DIR = Path(__file__).resolve().parent
if str(FULL_CODE_DIR) not in sys.path:
    sys.path.insert(0, str(FULL_CODE_DIR))

from src.config import DISCLAIMER  # noqa: E402
from src.predict import TriageEngine  # noqa: E402

DEMO_CASES = [
    (
        "Case 1: Diabetic elderly 'gas + ghabrahat' (atypical cardiac emergency)",
        {
            "visit_id": "DEMO-01",
            "age_years": 68,
            "sex": "M",
            "arrival_mode": "brought by family",
            "bp_systolic": 100,
            "bp_diastolic": 64,
            "pulse_bpm": 106,
            "temp_c": 36.6,
            "spo2_pct": 96,
            "chief_complaint": "subah se pet mein gas aur ghabrahat ho rahi hai, pasina aa raha hai",
            "known_conditions": "sugar; HTN",
            "current_medications": "Glucochand 500; Amlochand 5",
        },
    ),
    (
        "Case 2: Dirty vitals (BP=0, Temp 101.6F, SpO2=999) + Infant <3m",
        {
            "visit_id": "DEMO-02",
            "age_years": 0,
            "age_months": 2,
            "sex": "F",
            "arrival_mode": "brought by family",
            "bp_systolic": 0,
            "bp_diastolic": 0,
            "pulse_bpm": 168,
            "temp_c": 101.6,
            "spo2_pct": 999,
            "chief_complaint": "bachchi kal raat se garam hai, doodh kam pee rahi hai",
            "known_conditions": "",
            "current_medications": "",
        },
    ),
    (
        "Case 3: Critical SpO2=83% hard-coded Level 1 escalation",
        {
            "visit_id": "DEMO-03",
            "age_years": 62,
            "sex": "M",
            "arrival_mode": "ambulance-referred",
            "bp_systolic": 92,
            "bp_diastolic": 60,
            "pulse_bpm": 134,
            "temp_c": 37.8,
            "spo2_pct": 83,
            "chief_complaint": "saans bilkul nahi aa rahi",
            "known_conditions": "COPD",
            "current_medications": "inhaler",
        },
    ),
    (
        "Case 4: Uninformative complaint + <=1 usable vital -> ABSTAIN",
        {
            "visit_id": "DEMO-04",
            "age_years": 40,
            "sex": "F",
            "pregnant": "N",
            "arrival_mode": "walk-in",
            "bp_systolic": 0,
            "bp_diastolic": 0,
            "pulse_bpm": None,
            "temp_c": None,
            "spo2_pct": 98,
            "chief_complaint": "doctor ko dikhana hai",
            "known_conditions": "",
            "current_medications": "",
        },
    ),
]


def main() -> None:
    print("=" * 72)
    print("  TriageGuard — Chandrapuri District Hospital OPD Triage Demo")
    print(f"  {DISCLAIMER}")
    print("=" * 72)
    engine = TriageEngine.load()
    for title, rec in DEMO_CASES:
        res = engine.predict_one(rec)
        print(f"\n--- {title} ---")
        print(f"  Triage Level : {res['triage_level']} (ML suggested: {res['ml_suggested_level']}, escalated_by_rule={res['was_escalated_by_rule']})")
        print(f"  Department   : {res['department'] or '(ABSTAIN -> Nurse Review)'}")
        print(f"  Confidence   : {res['confidence']}  |  P(Emergency): {res['emergency_probability']}  |  Latency: {res['inference_ms']} ms")
        print(f"  Red Flags    : {res['red_flags']}")
        print(f"  Warnings     : {res['data_quality_warnings']}")
        print(f"  Rules Fired  : {json.dumps(res['fired_rules'])}")


if __name__ == "__main__":
    main()
