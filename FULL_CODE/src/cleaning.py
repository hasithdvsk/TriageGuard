"""Module A: Ingestion & cleaning for vitals, age, pregnancy, and arrival metadata.

Design rule 3: Clean vitals before anything uses them:
- 0 -> NaN for BP/SpO2
- F -> C when temp in [86, 113]; decimal recovery for 3.0-4.5 (x10) and 300-450 (/10)
- Swapped systolic/diastolic BP fixed when sys < dia (both > 0)
- Plausibility bounds enforced; invalid values set to NaN for rule safety
- Keep was_missing, was_corrected, was_invalid flags + human-readable warnings
"""
from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd


def parse_age_years(df: pd.DataFrame) -> pd.Series:
    """Return continuous age in years using age_months when age_years < 2 and age_months present."""
    ay = pd.to_numeric(df["age_years"], errors="coerce").fillna(0.0).astype(float)
    if "age_months" in df.columns:
        am = pd.to_numeric(df["age_months"], errors="coerce")
        use_months = am.notna() & (ay < 2.0) & (am >= 0.0)
        return pd.Series(np.where(use_months, am / 12.0, ay), index=df.index, dtype=float)
    return ay


def _clean_single_row_warnings(
    orig_sbp: float,
    orig_dbp: float,
    orig_hr: float,
    orig_temp: float,
    orig_spo2: float,
    sbp: float,
    dbp: float,
    hr: float,
    temp: float,
    spo2: float,
    bp_swapped: bool,
    bp_zero: bool,
    temp_f: bool,
    temp_dec: bool,
) -> list[str]:
    warnings: list[str] = []
    if bp_zero:
        warnings.append("BP=0 (0/0) treated as not measured (missing)")
    elif bp_swapped:
        warnings.append(f"Swapped BP {int(orig_sbp)}/{int(orig_dbp)} corrected to {int(sbp)}/{int(dbp)} mmHg")
    elif (pd.notna(orig_sbp) and pd.isna(sbp)) or (pd.notna(orig_dbp) and pd.isna(dbp)):
        warnings.append("Implausible BP treated as not measured (missing)")

    if pd.notna(orig_hr) and pd.isna(hr):
        warnings.append(f"Implausible pulse ({orig_hr:g}/min) treated as not measured (missing)")

    if temp_f and pd.notna(temp):
        warnings.append(f"Temperature {orig_temp:.1f} looks like °F, converted to {temp:.1f} °C")
    elif temp_dec and pd.notna(temp):
        warnings.append(f"Temperature decimal error ({orig_temp:g}) corrected to {temp:.1f} °C")
    elif pd.notna(orig_temp) and pd.isna(temp):
        warnings.append(f"Implausible temperature ({orig_temp:g}) treated as not measured (missing)")

    if pd.notna(orig_spo2) and pd.isna(spo2):
        warnings.append(f"SpO2 {orig_spo2:g}% outside 50–100% treated as not measured (missing)")

    return warnings


def _populate_demographics(df: pd.DataFrame, out: pd.DataFrame) -> None:
    """Extract normalized age buckets, sex, pregnancy flag, and arrival mode."""
    age = parse_age_years(df)
    out["age_exact_years"] = age
    out["age_months_clean"] = pd.to_numeric(df.get("age_months", np.nan), errors="coerce")
    out["is_infant_lt3m"] = (age < 0.25).astype(int)
    out["is_child_lt5"] = (age < 5.0).astype(int)
    out["is_child_lt12"] = (age < 12.0).astype(int)
    out["is_elderly_ge60"] = (age >= 60.0).astype(int)

    sex = df.get("sex", pd.Series("", index=df.index)).fillna("").astype(str).str.strip().str.upper()
    out["sex_clean"] = sex
    preg = df.get("pregnant", pd.Series("", index=df.index)).fillna("").astype(str).str.strip()
    out["pregnant_clean"] = np.where(
        preg.str.upper() == "Y",
        "Y",
        np.where(preg.str.upper() == "N", "N", np.where(preg.str.lower() == "unknown", "unknown", "")),
    )
    out["arrival_mode_clean"] = (
        df.get("arrival_mode", pd.Series("walk-in", index=df.index))
        .fillna("walk-in")
        .astype(str)
        .str.strip()
        .str.lower()
    )


def _clean_blood_pressure(
    raw_sbp: pd.Series, raw_dbp: pd.Series, index: pd.Index
) -> tuple[pd.Series, pd.Series, pd.Series, pd.Series, pd.Series, pd.Series]:
    """Recover swapped BP, treat BP<=0 as missing, and enforce physiological bounds."""
    bp_was_missing = (raw_sbp.isna() | raw_dbp.isna()).astype(int)
    bp_was_zero = ((raw_sbp == 0) | (raw_dbp == 0)).astype(int)
    s = raw_sbp.where(raw_sbp > 0, np.nan)
    d = raw_dbp.where(raw_dbp > 0, np.nan)
    swap_mask = s.notna() & d.notna() & (s < d)
    s_fixed = pd.Series(np.where(swap_mask, d, s), index=index, dtype=float)
    d_fixed = pd.Series(np.where(swap_mask, s, d), index=index, dtype=float)
    s_valid = s_fixed.where((s_fixed >= 40.0) & (s_fixed <= 260.0))
    d_valid = d_fixed.where((d_fixed >= 20.0) & (d_fixed <= 160.0))
    pair_bad = s_valid.notna() & d_valid.notna() & ((s_valid - d_valid) < 10.0)
    s_valid = s_valid.where(~pair_bad)
    d_valid = d_valid.where(~pair_bad)
    bp_was_invalid = (
        (raw_sbp.notna() & (raw_sbp > 0) & s_valid.isna())
        | (raw_dbp.notna() & (raw_dbp > 0) & d_valid.isna())
    ).astype(int)
    return s_valid, d_valid, bp_was_missing, bp_was_zero, swap_mask, bp_was_invalid


def _clean_temperature(
    raw_temp: pd.Series, index: pd.Index
) -> tuple[pd.Series, pd.Series, pd.Series, pd.Series, pd.Series, pd.Series]:
    """Convert Fahrenheit (86-113) and decimal-shifted temperatures (3.0-4.5, 300-450) to Celsius."""
    temp_was_missing = raw_temp.isna().astype(int)
    temp_f_mask = raw_temp.notna() & (raw_temp >= 86.0) & (raw_temp <= 113.0)
    temp_dec_low = raw_temp.notna() & (raw_temp >= 3.0) & (raw_temp <= 4.5)
    temp_dec_high = raw_temp.notna() & (raw_temp >= 300.0) & (raw_temp <= 450.0)
    temp_conv = np.where(temp_f_mask, (raw_temp - 32.0) * 5.0 / 9.0, raw_temp.copy())
    temp_conv = np.where(temp_dec_low, raw_temp * 10.0, temp_conv)
    temp_conv = np.where(temp_dec_high, raw_temp / 10.0, temp_conv)
    temp_series = pd.Series(temp_conv, index=index, dtype=float)
    temp_valid = temp_series.where((temp_series >= 30.0) & (temp_series <= 45.0))
    temp_was_invalid = (raw_temp.notna() & temp_valid.isna()).astype(int)
    return temp_valid, temp_was_missing, temp_f_mask, temp_dec_low, temp_dec_high, temp_was_invalid


def clean_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Clean vitals and demographics while preserving quality flags and warnings."""
    out = pd.DataFrame(index=df.index)
    _populate_demographics(df, out)

    raw_sbp = pd.to_numeric(df["bp_systolic"], errors="coerce").astype(float)
    raw_dbp = pd.to_numeric(df["bp_diastolic"], errors="coerce").astype(float)
    raw_hr = pd.to_numeric(df["pulse_bpm"], errors="coerce").astype(float)
    raw_temp = pd.to_numeric(df["temp_c"], errors="coerce").astype(float)
    raw_spo2 = pd.to_numeric(df["spo2_pct"], errors="coerce").astype(float)

    s_valid, d_valid, bp_was_missing, bp_was_zero, swap_mask, bp_was_invalid = _clean_blood_pressure(
        raw_sbp, raw_dbp, df.index
    )
    hr_was_missing = raw_hr.isna().astype(int)
    hr_valid = raw_hr.where((raw_hr >= 25.0) & (raw_hr <= 250.0))
    hr_was_invalid = (raw_hr.notna() & hr_valid.isna()).astype(int)

    temp_valid, temp_was_missing, temp_f_mask, temp_dec_low, temp_dec_high, temp_was_invalid = _clean_temperature(
        raw_temp, df.index
    )
    spo2_was_missing = raw_spo2.isna().astype(int)
    spo2_valid = raw_spo2.where((raw_spo2 >= 50.0) & (raw_spo2 <= 100.0))
    spo2_was_invalid = (raw_spo2.notna() & spo2_valid.isna()).astype(int)

    out["sbp"] = s_valid
    out["dbp"] = d_valid
    out["hr"] = hr_valid
    out["temp"] = temp_valid.round(2)
    out["spo2"] = spo2_valid

    out["bp_was_missing"] = bp_was_missing
    out["bp_was_zero"] = bp_was_zero
    out["bp_was_swapped"] = swap_mask.astype(int)
    out["bp_was_invalid"] = bp_was_invalid
    out["hr_was_missing"] = hr_was_missing
    out["hr_was_invalid"] = hr_was_invalid
    out["temp_was_missing"] = temp_was_missing
    out["temp_was_f_converted"] = temp_f_mask.astype(int)
    out["temp_was_decimal_fixed"] = (temp_dec_low | temp_dec_high).astype(int)
    out["temp_was_invalid"] = temp_was_invalid
    out["spo2_was_missing"] = spo2_was_missing
    out["spo2_was_invalid"] = spo2_was_invalid

    out["was_any_corrected"] = (
        (out["bp_was_zero"] == 1)
        | (out["bp_was_swapped"] == 1)
        | (out["temp_was_f_converted"] == 1)
        | (out["temp_was_decimal_fixed"] == 1)
        | (out["bp_was_invalid"] == 1)
        | (out["hr_was_invalid"] == 1)
        | (out["temp_was_invalid"] == 1)
        | (out["spo2_was_invalid"] == 1)
    ).astype(int)

    # Usable vitals count per Primer Section 7: BP pair, pulse, temp, SpO2
    bp_usable = (s_valid.notna() & d_valid.notna()).astype(int)
    out["n_usable_vitals"] = (
        bp_usable
        + hr_valid.notna().astype(int)
        + temp_valid.notna().astype(int)
        + spo2_valid.notna().astype(int)
    )

    # Build warnings list only when needed (vectorized fast path)
    warn_col: list[list[str]] = [[] for _ in range(len(df))]
    for pos in np.where(out["was_any_corrected"].values == 1)[0]:
        warn_col[pos] = _clean_single_row_warnings(
            raw_sbp.iloc[pos],
            raw_dbp.iloc[pos],
            raw_hr.iloc[pos],
            raw_temp.iloc[pos],
            raw_spo2.iloc[pos],
            s_valid.iloc[pos],
            d_valid.iloc[pos],
            hr_valid.iloc[pos],
            temp_valid.iloc[pos],
            spo2_valid.iloc[pos],
            bool(swap_mask.iloc[pos]),
            bool(bp_was_zero.iloc[pos]),
            bool(temp_f_mask.iloc[pos]),
            bool(temp_dec_low.iloc[pos] or temp_dec_high.iloc[pos]),
        )
    out["data_quality_warnings"] = warn_col
    return out


def clean_single_record(record: dict[str, Any]) -> pd.DataFrame:
    """Convenience wrapper for single-patient inference."""
    df = pd.DataFrame([record])
    return clean_dataframe(df)
