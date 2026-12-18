"""Tests for vital sign cleaning and data quality warning flags."""
from __future__ import annotations

import math
import pandas as pd

from FULL_CODE.src.cleaning import clean_dataframe


def test_dirty_vitals_cleaning():
    df = pd.DataFrame([
        {
            "visit_id": "V1",
            "age_years": 45,
            "age_months": None,
            "sex": "M",
            "pregnant": "",
            "arrival_mode": "walk-in",
            "bp_systolic": 0,
            "bp_diastolic": 0,
            "pulse_bpm": 922,
            "temp_c": 101.3,
            "spo2_pct": 999,
        },
        {
            "visit_id": "V2",
            "age_years": 32,
            "age_months": None,
            "sex": "F",
            "pregnant": "Y",
            "arrival_mode": "brought by family",
            "bp_systolic": 80,
            "bp_diastolic": 130,
            "pulse_bpm": 88,
            "temp_c": 372,
            "spo2_pct": 98,
        },
        {
            "visit_id": "V3",
            "age_years": 0,
            "age_months": 2,
            "sex": "M",
            "pregnant": "",
            "arrival_mode": "walk-in",
            "bp_systolic": None,
            "bp_diastolic": None,
            "pulse_bpm": 150,
            "temp_c": 3.82,
            "spo2_pct": 97,
        },
    ])

    cleaned = clean_dataframe(df)

    # Row 0: BP=0 -> NaN, pulse 922 -> NaN, 101.3 F -> ~38.5 C, SpO2 999 -> NaN
    assert math.isnan(cleaned.loc[0, "sbp"])
    assert math.isnan(cleaned.loc[0, "hr"])
    assert abs(cleaned.loc[0, "temp"] - 38.5) < 0.1
    assert math.isnan(cleaned.loc[0, "spo2"])
    assert cleaned.loc[0, "bp_was_zero"] == 1
    assert cleaned.loc[0, "temp_was_f_converted"] == 1
    assert cleaned.loc[0, "n_usable_vitals"] == 1
    assert any("BP=0" in w for w in cleaned.loc[0, "data_quality_warnings"])
    assert any("Temperature 101.3 looks like °F, converted to 38.5 °C" in w for w in cleaned.loc[0, "data_quality_warnings"])

    # Row 1: Swapped BP (80/130 -> 130/80), temp 372 -> 37.2
    assert cleaned.loc[1, "sbp"] == 130.0
    assert cleaned.loc[1, "dbp"] == 80.0
    assert cleaned.loc[1, "bp_was_swapped"] == 1
    assert abs(cleaned.loc[1, "temp"] - 37.2) < 0.05
    assert cleaned.loc[1, "n_usable_vitals"] == 4

    # Row 2: Infant 2 months, temp 3.82 -> 38.2
    assert abs(cleaned.loc[2, "age_exact_years"] - (2 / 12)) < 1e-4
    assert cleaned.loc[2, "is_infant_lt3m"] == 1
    assert abs(cleaned.loc[2, "temp"] - 38.2) < 0.05
