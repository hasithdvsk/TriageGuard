"""Unit and API integration tests for TriageGuard."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

FULL_CODE_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = FULL_CODE_DIR.parent
if str(FULL_CODE_DIR) not in sys.path:
    sys.path.insert(0, str(FULL_CODE_DIR))
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.cleaning import clean_single_record  # noqa: E402
from src.rules import RuleEvalResult, apply_post_ml_escalation, evaluate_vital_rules_row  # noqa: E402
from src.text_norm import normalize_conditions_and_meds, normalize_text  # noqa: E402
from src.predict import cost_optimal_actions  # noqa: E402


def test_vital_cleaning_dirty_inputs():
    cleaned = clean_single_record({
        "age_years": 45,
        "age_months": None,
        "sex": "M",
        "pregnant": "",
        "arrival_mode": "walk-in",
        "bp_systolic": 0,
        "bp_diastolic": 0,
        "pulse_bpm": 88,
        "temp_c": 101.3,
        "spo2_pct": 999,
    })
    row = cleaned.iloc[0]
    assert pd.isna(row["sbp"])
    assert pd.isna(row["dbp"])
    assert row["bp_was_zero"] == 1
    assert row["temp_was_f_converted"] == 1
    assert 38.4 <= row["temp"] <= 38.6
    assert pd.isna(row["spo2"])
    assert row["spo2_was_invalid"] == 1
    assert any("BP=0" in w for w in row["data_quality_warnings"])


def test_swapped_bp_recovery():
    cleaned = clean_single_record({
        "age_years": 30,
        "sex": "F",
        "bp_systolic": 78,
        "bp_diastolic": 122,
        "pulse_bpm": 80,
        "temp_c": 37.0,
        "spo2_pct": 98,
    })
    row = cleaned.iloc[0]
    assert row["sbp"] == 122.0
    assert row["dbp"] == 78.0
    assert row["bp_was_swapped"] == 1


def test_critical_vital_rules_only_escalate():
    # SpO2 82 -> Level 1
    r1 = evaluate_vital_rules_row(50.0, None, "", 120.0, 80.0, 90.0, 37.0, 82.0)
    assert r1.vital_level_cap == 1
    # Never downgrade: if ML said 1 and vital cap is 3, stays 1
    r_amber = evaluate_vital_rules_row(30.0, None, "", 120.0, 80.0, 118.0, 37.0, 96.0)
    assert r_amber.vital_level_cap == 3
    lvl, dept, _ = apply_post_ml_escalation(1, r_amber, [], 30.0, "General Medicine", spo2=96.0)
    assert lvl == 1
    assert dept == "Emergency/Casualty"


def test_infant_fever_and_pals_rules():
    # Infant <3m with temp 38.4 -> Level 2 + RF_HIGH_FEVER_INFANT
    r_inf = evaluate_vital_rules_row(0.16, 2.0, "", np.nan, np.nan, 150.0, 38.4, 98.0)
    assert r_inf.vital_level_cap == 2
    assert "RF_HIGH_FEVER_INFANT" in r_inf.vital_red_flags

    # 4-year-old child with SBP 72 (< 70 + 2*4 = 78) -> Level 1 PALS shock
    r_pals = evaluate_vital_rules_row(4.0, None, "", 72.0, 45.0, 130.0, 37.0, 97.0)
    assert r_pals.vital_level_cap == 1


def test_multilingual_text_and_negation():
    res = normalize_text("सीने में दर्द नहीं है, c/o fever x3d")
    assert res["has_devanagari"] == 1
    assert "3 days" in res["norm"]
    cm = normalize_conditions_and_meds("sugar; k/c/o HTN", "Glucochand 500; Amlochand 5")
    assert cm["flags"]["has_diabetes"] == 1
    assert cm["flags"]["has_hypertension"] == 1


def test_cost_optimal_decision_avoids_missing_emergencies():
    # High emergency probability (45%) should trigger Level 1 or 2 rather than under-triaging to 3/4/5
    p_lvl = np.array([[0.05, 0.40, 0.25, 0.20, 0.10]])
    p_em = np.array([0.45])
    p_un = np.array([0.01])
    acts, _, _ = cost_optimal_actions(p_lvl, p_em, p_un, safety_boost=1.5, emerg_blend=0.5)
    assert acts[0] in (1, 2)


def test_fastapi_endpoints_if_model_trained():
    bundle = PROJECT_ROOT / "models" / "triage_bundle.joblib"
    if not bundle.exists():
        pytest.skip("Model bundle not trained yet")
    from fastapi.testclient import TestClient
    from FULL_CODE.app.main import app

    client = TestClient(app)
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["model_loaded"] is True

    resp = client.post("/triage", json={
        "age_years": 65,
        "sex": "M",
        "bp_systolic": 0,
        "bp_diastolic": 0,
        "pulse_bpm": 135,
        "temp_c": 37.1,
        "spo2_pct": 89,
        "chief_complaint": "saans bilkul nahi aa rahi, seene mein bhaari dard",
        "known_conditions": "sugar",
        "current_medications": "metformin",
        "add_to_queue": False,
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["triage_level"] in (1, 2)
    assert body["department"] == "Emergency/Casualty"
    assert body["inference_ms"] < 200.0
    assert any("BP=0" in w for w in body["data_quality_warnings"])
