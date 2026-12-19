"""Module C: Clinical feature engineering, vital ratios, missingness flags,
temporal features, and rich multimodal text preparation.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

import numpy as np
import pandas as pd

from .cleaning import clean_dataframe
from .rules import evaluate_vital_rules_df
from .text_norm import normalize_conditions_and_meds, normalize_text


def _expected_hr_by_age(age: np.ndarray) -> np.ndarray:
    return np.where(
        age < 0.25, 140.0,
        np.where(age < 3.0, 120.0, np.where(age < 8.0, 100.0, np.where(age < 16.0, 90.0, 78.0)))
    )


def _add_demographic_and_vital_features(
    cols: dict[str, Any], cleaned: pd.DataFrame, rules_df: pd.DataFrame
) -> None:
    """Populate demographics, physiological ratios, vital severity flags, and missingness columns."""
    age = cleaned["age_exact_years"].values
    cols["age_exact_years"] = age
    cols["log_age"] = np.log1p(np.maximum(age, 0.0))
    cols["is_infant_lt3m"] = cleaned["is_infant_lt3m"].values
    cols["is_child_lt5"] = cleaned["is_child_lt5"].values
    cols["is_child_lt12"] = cleaned["is_child_lt12"].values
    cols["is_elderly_ge60"] = cleaned["is_elderly_ge60"].values
    cols["sex_f"] = (cleaned["sex_clean"] == "F").astype(int).values
    cols["sex_m"] = (cleaned["sex_clean"] == "M").astype(int).values
    cols["pregnant_y"] = (cleaned["pregnant_clean"] == "Y").astype(int).values
    cols["pregnant_unknown"] = (cleaned["pregnant_clean"] == "unknown").astype(int).values
    cols["arr_walkin"] = (cleaned["arrival_mode_clean"] == "walk-in").astype(int).values
    cols["arr_family"] = (cleaned["arrival_mode_clean"] == "brought by family").astype(int).values
    cols["arr_ambulance"] = (cleaned["arrival_mode_clean"] == "ambulance-referred").astype(int).values

    sbp = cleaned["sbp"].values
    dbp = cleaned["dbp"].values
    hr = cleaned["hr"].values
    temp = cleaned["temp"].values
    spo2 = cleaned["spo2"].values

    cols["sbp"] = sbp
    cols["dbp"] = dbp
    cols["hr"] = hr
    cols["temp"] = temp
    cols["spo2"] = spo2
    cols["pulse_pressure"] = sbp - dbp
    cols["map_bp"] = dbp + (sbp - dbp) / 3.0
    cols["shock_index"] = np.where((sbp > 0) & ~np.isnan(sbp) & ~np.isnan(hr), hr / np.maximum(sbp, 1.0), np.nan)
    cols["age_hr_ratio"] = hr / _expected_hr_by_age(age)
    cols["spo2_deficit"] = 100.0 - spo2
    cols["temp_dev_37"] = temp - 37.0

    cols["fever_ge38"] = np.where(np.isnan(temp), 0, (temp >= 38.0).astype(int))
    cols["high_fever_ge39_1"] = np.where(np.isnan(temp), 0, (temp >= 39.1).astype(int))
    cols["hypothermia_le35"] = np.where(np.isnan(temp), 0, (temp <= 35.0).astype(int))
    cols["hypoxia_lt92"] = np.where(np.isnan(spo2), 0, (spo2 < 92.0).astype(int))
    cols["hypoxia_amber"] = np.where(np.isnan(spo2), 0, ((spo2 >= 92.0) & (spo2 <= 93.0)).astype(int))
    cols["hypotension_le90"] = np.where(np.isnan(sbp), 0, (sbp <= 90.0).astype(int))
    cols["htn_ge160"] = np.where(np.isnan(sbp), 0, (sbp >= 160.0).astype(int))
    cols["vital_level_cap"] = rules_df["vital_level_cap"].values
    cols["n_vital_rules_fired"] = [len(x) for x in rules_df["vital_rules_fired"]]
    cols["n_usable_vitals"] = cleaned["n_usable_vitals"].values

    for col in [
        "bp_was_missing", "bp_was_zero", "bp_was_swapped", "bp_was_invalid",
        "hr_was_missing", "hr_was_invalid", "temp_was_missing",
        "temp_was_f_converted", "temp_was_decimal_fixed", "temp_was_invalid",
        "spo2_was_missing", "spo2_was_invalid", "was_any_corrected",
    ]:
        cols[col] = cleaned[col].values


def _add_temporal_and_text_features(
    cols: dict[str, Any],
    df: pd.DataFrame,
    norm_rows: list[dict[str, Any]],
    cm_rows: list[dict[str, Any]],
) -> None:
    """Populate arrival time features, text quality stats, lexicons, and clinical interactions."""
    n = len(df)
    if "arrival_ts" in df.columns:
        if n == 1:
            raw_ts = str(df["arrival_ts"].iloc[0] or "")
            try:
                dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
                cols["arrival_hour"] = np.array([dt.hour], dtype=int)
                cols["arrival_dow"] = np.array([dt.weekday()], dtype=int)
                cols["is_sunday"] = np.array([int(dt.weekday() == 6)], dtype=int)
            except ValueError:
                cols["arrival_hour"] = np.array([10], dtype=int)
                cols["arrival_dow"] = np.array([0], dtype=int)
                cols["is_sunday"] = np.array([0], dtype=int)
        else:
            ts = pd.to_datetime(df["arrival_ts"], errors="coerce")
            cols["arrival_hour"] = ts.dt.hour.fillna(10).astype(int).values
            cols["arrival_dow"] = ts.dt.dayofweek.fillna(0).astype(int).values
            cols["is_sunday"] = (cols["arrival_dow"] == 6).astype(int)
    else:
        cols["arrival_hour"] = np.full(n, 10, dtype=int)
        cols["arrival_dow"] = np.zeros(n, dtype=int)
        cols["is_sunday"] = np.zeros(n, dtype=int)

    is_uninf_arr = np.array([r["is_uninformative"] for r in norm_rows], dtype=int)
    dur_hours_arr = np.array([r["dur_hours"] for r in norm_rows], dtype=float)
    cols["is_uninformative"] = is_uninf_arr
    cols["has_devanagari"] = [r["has_devanagari"] for r in norm_rows]
    cols["has_emoji"] = [r["has_emoji"] for r in norm_rows]
    cols["is_all_caps"] = [r["is_all_caps"] for r in norm_rows]
    cols["char_len"] = [r["char_len"] for r in norm_rows]
    cols["word_len"] = [r["word_len"] for r in norm_rows]
    cols["dur_hours"] = dur_hours_arr
    cols["dur_is_acute_lt24h"] = ((dur_hours_arr >= 0) & (dur_hours_arr <= 24.0)).astype(int)
    cols["dur_is_chronic_gt14d"] = (dur_hours_arr >= 14 * 24.0).astype(int)
    cols["unassessable_rule_signal"] = ((is_uninf_arr == 1) & (cols["n_usable_vitals"] <= 1)).astype(int)

    lex_keys = list(norm_rows[0]["lex_hits"].keys()) if norm_rows else []
    for k in lex_keys:
        cols[k] = np.array([r["lex_hits"][k] for r in norm_rows], dtype=int)

    cm_keys = list(cm_rows[0]["flags"].keys()) if cm_rows else []
    for k in cm_keys:
        cols[k] = np.array([r["flags"][k] for r in cm_rows], dtype=int)

    has_gas_word = np.array([int("gas" in r["norm"] or "acidity" in r["norm"] or "epigastric" in r["norm"]) for r in norm_rows], dtype=int)
    has_fever_word = np.array([int(any(w in r["norm"] for w in ("fever", "bukhar", "bukhaar", "garam", "jwar", "kaichal", "kaaichal", "taap"))) for r in norm_rows], dtype=int)
    cols["has_gas_word"] = has_gas_word
    cols["has_fever_word"] = has_fever_word
    cols["cardiac_equiv_risk"] = (
        ((cols["is_elderly_ge60"] == 1) | (cols["has_diabetes"] == 1) | (cols["has_cardiac_hx"] == 1))
        & ((cols["lex_chest_cardiac"] == 1) | (has_gas_word == 1))
    ).astype(int)
    cols["chemo_fever_risk"] = ((cols["has_chemo"] == 1) & ((cols["fever_ge38"] == 1) | (has_fever_word == 1))).astype(int)
    cols["preg_danger_risk"] = ((cols["pregnant_y"] == 1) & ((cols["lex_pregnancy_danger"] == 1) | (cols["htn_ge160"] == 1))).astype(int)
    cols["child_lt5_danger_risk"] = (
        (cols["is_child_lt5"] == 1)
        & ((cols["lex_altered_sensorium"] == 1) | (cols["lex_seizure"] == 1) | (cols["lex_dehydration"] == 1))
    ).astype(int)
    red_lex_keys = [c for c in lex_keys if c not in {"lex_understate", "lex_overstate", "lex_negation_present", "lex_mild_l5"}]
    cols["n_lex_red_signals"] = np.sum([cols[c] for c in red_lex_keys], axis=0) if red_lex_keys else np.zeros(n, dtype=int)


def _build_tfidf_strings(
    X: pd.DataFrame,
    cleaned: pd.DataFrame,
    norm_rows: list[dict[str, Any]],
    cm_rows: list[dict[str, Any]],
) -> tuple[list[str], list[str]]:
    """Build combined clinical context + normalized complaint strings for word/char TF-IDF."""
    text_main: list[str] = []
    text_char: list[str] = []
    for i in range(len(X)):
        age_tok = "age_infant_lt3m" if X["is_infant_lt3m"].iloc[i] else (
            "age_child_lt5" if X["is_child_lt5"].iloc[i] else (
                "age_child_lt12" if X["is_child_lt12"].iloc[i] else (
                    "age_elderly" if X["is_elderly_ge60"].iloc[i] else "age_adult"
                )
            )
        )
        sex_tok = f"sex_{cleaned['sex_clean'].iloc[i].lower() or 'u'}"
        preg_tok = "preg_yes" if cleaned["pregnant_clean"].iloc[i] == "Y" else ""
        arr_tok = f"arr_{cleaned['arrival_mode_clean'].iloc[i].replace(' ', '_').replace('-', '_')}"
        ctx = " ".join(t for t in [age_tok, sex_tok, preg_tok, arr_tok, cm_rows[i]["canon_tags"], cm_rows[i]["kc_norm"], cm_rows[i]["cm_norm"]] if t)
        text_main.append(f"{norm_rows[i]['tagged']} || {ctx}".strip())
        text_char.append(f"{norm_rows[i]['norm']} {cm_rows[i]['kc_norm']} {cm_rows[i]['cm_norm']}".strip())
    return text_main, text_char


def build_features(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, list[str], list[str]]:
    """Build tabular clinical features, rule evaluations, and normalized text strings.

    Returns:
        X_tab: numeric dataframe of engineered features (may contain NaNs for vitals/ratios)
        meta_df: dataframe with cleaned vitals, data_quality_warnings, vital_rules_fired, vital_red_flags
        text_main: list of combined normalized complaint + context strings (for word TF-IDF)
        text_char: list of transliterated+lowercased complaint strings (for char TF-IDF)
    """
    cleaned = clean_dataframe(df)
    rules_df = evaluate_vital_rules_df(cleaned)

    n = len(df)
    complaints = df["chief_complaint"].tolist() if "chief_complaint" in df.columns else [""] * n
    conds = df["known_conditions"].tolist() if "known_conditions" in df.columns else [""] * n
    meds = df["current_medications"].tolist() if "current_medications" in df.columns else [""] * n

    norm_rows = [normalize_text(c) for c in complaints]
    cm_rows = [normalize_conditions_and_meds(kc, cm) for kc, cm in zip(conds, meds)]

    cols: dict[str, Any] = {}
    _add_demographic_and_vital_features(cols, cleaned, rules_df)
    _add_temporal_and_text_features(cols, df, norm_rows, cm_rows)

    X = pd.DataFrame(cols, index=df.index)
    text_main, text_char = _build_tfidf_strings(X, cleaned, norm_rows, cm_rows)

    meta_df = pd.DataFrame(
        {
            "sbp": cleaned["sbp"],
            "dbp": cleaned["dbp"],
            "hr": cleaned["hr"],
            "temp": cleaned["temp"],
            "spo2": cleaned["spo2"],
            "age_exact_years": cleaned["age_exact_years"],
            "pregnant_clean": cleaned["pregnant_clean"],
            "n_usable_vitals": cleaned["n_usable_vitals"],
            "vital_level_cap": rules_df["vital_level_cap"],
            "vital_rules_fired": rules_df["vital_rules_fired"],
            "vital_red_flags": rules_df["vital_red_flags"],
            "data_quality_warnings": cleaned["data_quality_warnings"],
            "norm_complaint": [r["norm"] for r in norm_rows],
            "raw_complaint": [r["raw"] for r in norm_rows],
        },
        index=df.index,
    )

    return X, meta_df, text_main, text_char
