"""Module C: Clinical feature engineering, vital ratios, missingness flags,
temporal features, and rich multimodal text preparation.
"""
from __future__ import annotations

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

    X = pd.DataFrame(index=df.index)

    # Demographics & arrival
    age = cleaned["age_exact_years"].values
    X["age_exact_years"] = age
    X["log_age"] = np.log1p(np.maximum(age, 0.0))
    X["is_infant_lt3m"] = cleaned["is_infant_lt3m"].values
    X["is_child_lt5"] = cleaned["is_child_lt5"].values
    X["is_child_lt12"] = cleaned["is_child_lt12"].values
    X["is_elderly_ge60"] = cleaned["is_elderly_ge60"].values
    X["sex_f"] = (cleaned["sex_clean"] == "F").astype(int).values
    X["sex_m"] = (cleaned["sex_clean"] == "M").astype(int).values
    X["pregnant_y"] = (cleaned["pregnant_clean"] == "Y").astype(int).values
    X["pregnant_unknown"] = (cleaned["pregnant_clean"] == "unknown").astype(int).values
    X["arr_walkin"] = (cleaned["arrival_mode_clean"] == "walk-in").astype(int).values
    X["arr_family"] = (cleaned["arrival_mode_clean"] == "brought by family").astype(int).values
    X["arr_ambulance"] = (cleaned["arrival_mode_clean"] == "ambulance-referred").astype(int).values

    # Cleaned vitals & physiological indices
    sbp = cleaned["sbp"].values
    dbp = cleaned["dbp"].values
    hr = cleaned["hr"].values
    temp = cleaned["temp"].values
    spo2 = cleaned["spo2"].values

    X["sbp"] = sbp
    X["dbp"] = dbp
    X["hr"] = hr
    X["temp"] = temp
    X["spo2"] = spo2
    X["pulse_pressure"] = sbp - dbp
    X["map_bp"] = dbp + (sbp - dbp) / 3.0
    X["shock_index"] = np.where((sbp > 0) & ~np.isnan(sbp) & ~np.isnan(hr), hr / np.maximum(sbp, 1.0), np.nan)
    X["age_hr_ratio"] = hr / _expected_hr_by_age(age)
    X["spo2_deficit"] = 100.0 - spo2
    X["temp_dev_37"] = temp - 37.0

    # Vital band flags
    X["fever_ge38"] = np.where(np.isnan(temp), 0, (temp >= 38.0).astype(int))
    X["high_fever_ge39_1"] = np.where(np.isnan(temp), 0, (temp >= 39.1).astype(int))
    X["hypothermia_le35"] = np.where(np.isnan(temp), 0, (temp <= 35.0).astype(int))
    X["hypoxia_lt92"] = np.where(np.isnan(spo2), 0, (spo2 < 92.0).astype(int))
    X["hypoxia_amber"] = np.where(np.isnan(spo2), 0, ((spo2 >= 92.0) & (spo2 <= 93.0)).astype(int))
    X["hypotension_le90"] = np.where(np.isnan(sbp), 0, (sbp <= 90.0).astype(int))
    X["htn_ge160"] = np.where(np.isnan(sbp), 0, (sbp >= 160.0).astype(int))
    X["vital_level_cap"] = rules_df["vital_level_cap"].values
    X["n_vital_rules_fired"] = [len(x) for x in rules_df["vital_rules_fired"]]
    X["n_usable_vitals"] = cleaned["n_usable_vitals"].values

    # Missingness & data quality flags
    for col in [
        "bp_was_missing", "bp_was_zero", "bp_was_swapped", "bp_was_invalid",
        "hr_was_missing", "hr_was_invalid", "temp_was_missing",
        "temp_was_f_converted", "temp_was_decimal_fixed", "temp_was_invalid",
        "spo2_was_missing", "spo2_was_invalid", "was_any_corrected",
    ]:
        X[col] = cleaned[col].values

    # Temporal features
    if "arrival_ts" in df.columns:
        ts = pd.to_datetime(df["arrival_ts"], errors="coerce")
        X["arrival_hour"] = ts.dt.hour.fillna(10).astype(int).values
        X["arrival_dow"] = ts.dt.dayofweek.fillna(0).astype(int).values
        X["is_sunday"] = (X["arrival_dow"] == 6).astype(int)
    else:
        X["arrival_hour"] = 10
        X["arrival_dow"] = 0
        X["is_sunday"] = 0

    # Text meta features
    X["is_uninformative"] = [r["is_uninformative"] for r in norm_rows]
    X["has_devanagari"] = [r["has_devanagari"] for r in norm_rows]
    X["has_emoji"] = [r["has_emoji"] for r in norm_rows]
    X["is_all_caps"] = [r["is_all_caps"] for r in norm_rows]
    X["char_len"] = [r["char_len"] for r in norm_rows]
    X["word_len"] = [r["word_len"] for r in norm_rows]
    X["dur_hours"] = [r["dur_hours"] for r in norm_rows]
    X["dur_is_acute_lt24h"] = [int(0 <= r["dur_hours"] <= 24.0) for r in norm_rows]
    X["dur_is_chronic_gt14d"] = [int(r["dur_hours"] >= 14 * 24.0) for r in norm_rows]
    X["unassessable_rule_signal"] = ((X["is_uninformative"] == 1) & (X["n_usable_vitals"] <= 1)).astype(int)

    # Lexicon hit columns & Condition/medication flags (add in bulk to avoid fragmentation)
    extra_cols: dict[str, Any] = {}
    lex_keys = list(norm_rows[0]["lex_hits"].keys()) if norm_rows else []
    for k in lex_keys:
        extra_cols[k] = [r["lex_hits"][k] for r in norm_rows]

    cm_keys = list(cm_rows[0]["flags"].keys()) if cm_rows else []
    for k in cm_keys:
        extra_cols[k] = [r["flags"][k] for r in cm_rows]

    X = pd.concat([X, pd.DataFrame(extra_cols, index=df.index)], axis=1)

    # Clinical interaction features
    has_gas_word = np.array([int("gas" in r["norm"] or "acidity" in r["norm"] or "epigastric" in r["norm"]) for r in norm_rows])
    has_fever_word = np.array([int("fever" in r["norm"] or "bukhar" in r["norm"] or "bukhaar" in r["norm"] or "garam" in r["norm"] or "jwar" in r["norm"] or "kaichal" in r["norm"] or "kaaichal" in r["norm"] or "taap" in r["norm"]) for r in norm_rows])
    inter_cols = {
        "has_gas_word": has_gas_word,
        "has_fever_word": has_fever_word,
        "cardiac_equiv_risk": (((X["is_elderly_ge60"] == 1) | (X["has_diabetes"] == 1) | (X["has_cardiac_hx"] == 1)) & (
            (X["lex_chest_cardiac"] == 1) | (has_gas_word == 1)
        )).astype(int),
        "chemo_fever_risk": ((X["has_chemo"] == 1) & ((X["fever_ge38"] == 1) | (has_fever_word == 1))).astype(int),
        "preg_danger_risk": ((X["pregnant_y"] == 1) & ((X["lex_pregnancy_danger"] == 1) | (X["htn_ge160"] == 1))).astype(int),
        "child_lt5_danger_risk": ((X["is_child_lt5"] == 1) & ((X["lex_altered_sensorium"] == 1) | (X["lex_seizure"] == 1) | (X["lex_dehydration"] == 1))).astype(int),
        "n_lex_red_signals": X[[c for c in lex_keys if c not in {"lex_understate", "lex_overstate", "lex_negation_present", "lex_mild_l5"}]].sum(axis=1),
    }
    X = pd.concat([X, pd.DataFrame(inter_cols, index=df.index)], axis=1)

    # Build normalized text strings for TF-IDF
    text_main: list[str] = []
    text_char: list[str] = []
    for i in range(n):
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
