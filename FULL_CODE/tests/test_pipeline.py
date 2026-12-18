"""Integration tests for text normalization, inference speed (<200ms), and submission validation."""
from __future__ import annotations

from pathlib import Path

import pytest

from FULL_CODE.src.config import DATA_DIR, MODELS_DIR, SUBMISSION_PATH
from FULL_CODE.src.predict import TriageEngine
from FULL_CODE.src.text_norm import normalize_conditions_and_meds, normalize_text
from FULL_CODE.src.validator import validate_submission


def test_devanagari_and_shorthand_norm():
    res = normalize_text("c/o सीने में दर्द x3hrs, no fever 😢")
    assert res["has_devanagari"] == 1
    assert res["has_emoji"] == 1
    assert res["dur_hours"] == 3.0
    assert "neg_fever" in res["tagged"]

    cm = normalize_conditions_and_meds("sugar ki bimari; HTN", "glucochand 500; chemo cycle 3")
    assert cm["flags"]["has_diabetes"] == 1
    assert cm["flags"]["has_hypertension"] == 1
    assert cm["flags"]["has_chemo"] == 1


def test_single_patient_inference_latency_and_behavior():
    bundle = MODELS_DIR / "triage_bundle.joblib"
    if not bundle.exists():
        return
    engine = TriageEngine.load(bundle)

    # Dirty vitals + hypoxia must escalate cleanly and stay < 200ms
    out = engine.predict_one({
        "visit_id": "TEST-1",
        "arrival_ts": "2026-09-01T09:15:00",
        "age_years": 60,
        "age_months": None,
        "sex": "M",
        "pregnant": "",
        "arrival_mode": "brought by family",
        "bp_systolic": 0,
        "bp_diastolic": 0,
        "pulse_bpm": 135,
        "temp_c": 101.2,
        "spo2_pct": 88,
        "chief_complaint": "saans phool rahi hai aur seene mein dard",
        "known_conditions": "DM2; HTN",
        "current_medications": "metformin",
    })
    assert out["triage_level"] in {1, 2}
    assert out["department"] == "Emergency/Casualty"
    assert out["inference_ms"] < 200.0
    assert any("BP=0" in w for w in out["data_quality_warnings"])


def test_submission_file_valid():
    test_intake = DATA_DIR / "intake_test.csv"
    if not SUBMISSION_PATH.exists() or not test_intake.exists():
        pytest.skip("Submission or test intake data not available")

    res = validate_submission(SUBMISSION_PATH, test_intake)
    assert res["valid"] is True
    assert res["rows"] == 8872
