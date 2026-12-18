"""Tests for Primer Section 3 & 8 mandatory escalation rules (never downgrade, never fire on garbage)."""
from __future__ import annotations

import numpy as np

from FULL_CODE.src.rules import apply_post_ml_escalation, evaluate_vital_rules_row


def test_level1_critical_spo2_and_pals():
    res = evaluate_vital_rules_row(
        age_years=35.0, age_months=None, pregnant="",
        sbp=76.0, dbp=48.0, hr=120.0, temp=36.8, spo2=83.0,
    )
    assert res.vital_level_cap == 1
    final_lvl, final_dept, _ = apply_post_ml_escalation(4, res, [], 35.0, "General Medicine")
    assert final_lvl == 1
    assert final_dept == "Emergency/Casualty"

    # PALS hypotension in 4-year-old: < 70 + 2*4 = 78
    res_child = evaluate_vital_rules_row(
        age_years=4.0, age_months=None, pregnant="",
        sbp=74.0, dbp=45.0, hr=135.0, temp=37.0, spo2=97.0,
    )
    assert res_child.vital_level_cap == 1


def test_rules_never_downgrade_ml():
    # Normal vitals (cap=9) should NOT downgrade an ML Level 2 prediction
    res = evaluate_vital_rules_row(
        age_years=55.0, age_months=None, pregnant="",
        sbp=125.0, dbp=80.0, hr=84.0, temp=37.0, spo2=98.0,
    )
    assert res.vital_level_cap == 9
    final_lvl, final_dept, _ = apply_post_ml_escalation(2, res, ["RF_CHEST_PAIN_CARDIAC"], 55.0, "General Medicine")
    assert final_lvl == 2
    assert final_dept == "Emergency/Casualty"


def test_infant_fever_triggers_rf_and_paeds_floor():
    res = evaluate_vital_rules_row(
        age_years=0.1, age_months=1.0, pregnant="",
        sbp=np.nan, dbp=np.nan, hr=155.0, temp=38.4, spo2=97.0,
    )
    assert res.vital_level_cap == 2
    assert "RF_HIGH_FEVER_INFANT" in res.vital_red_flags

    # Non-febrile infant cannot be Level 5
    res_mild = evaluate_vital_rules_row(
        age_years=0.1, age_months=1.0, pregnant="",
        sbp=np.nan, dbp=np.nan, hr=130.0, temp=37.0, spo2=99.0,
    )
    assert res_mild.vital_level_cap == 4
    lvl, dept, _ = apply_post_ml_escalation(5, res_mild, [], 0.1, "General Medicine")
    assert lvl == 4
    assert dept == "Paediatrics"
