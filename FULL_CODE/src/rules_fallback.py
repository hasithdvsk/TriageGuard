"""Deterministic rules + multilingual lexicon fallback engine when trained ML bundle is absent."""
from __future__ import annotations

import re
import time
from typing import Any

import pandas as pd

from .config import RED_FLAG_CODES
from .features import build_features
from .rules import RuleEvalResult, apply_post_ml_escalation

_LEX_TO_RF: dict[str, str] = {
    "lex_chest_cardiac": "RF_CHEST_PAIN_CARDIAC",
    "lex_stroke": "RF_STROKE_SIGNS",
    "lex_resp_distress": "RF_RESP_DISTRESS",
    "lex_altered_sensorium": "RF_ALTERED_SENSORIUM",
    "lex_seizure": "RF_SEIZURE",
    "lex_bleeding": "RF_SEVERE_BLEEDING",
    "lex_pregnancy_danger": "RF_PREGNANCY_BLEEDING",
    "lex_poisoning": "RF_POISONING",
    "lex_dehydration": "RF_SEVERE_DEHYDRATION",
    "lex_suicidal": "RF_SUICIDAL",
    "lex_psychosis": "RF_ACUTE_PSYCHOSIS_AGITATION",
    "lex_trauma_major": "RF_TRAUMA_MAJOR",
    "lex_anaphylaxis": "RF_ANAPHYLAXIS",
    "lex_acute_abdomen": "RF_ACUTE_ABDOMEN",
    "lex_thunderclap": "RF_THUNDERCLAP_HEADACHE",
    "lex_testicular": "RF_TESTICULAR_TORSION",
    "lex_eye_emergency": "RF_EYE_EMERGENCY",
    "lex_burns_major": "RF_BURNS_MAJOR",
    "lex_heat_stroke": "RF_HEAT_STROKE",
    "lex_neck_stiffness": "RF_MENINGITIS_SIGNS",
}

_SNAKE_RE = re.compile(r"\b(snake|saanp|saap|paamu|paambu|shaap|naag)\b")
_SCORPION_RE = re.compile(r"\b(scorpion|bichhu|bichhoo|vinchu)\b")
_FETAL_RE = re.compile(r"\b(baby|fetal|fetus|bachche).{0,20}\b(mov|hil|khel)")
_ECLAMPSIA_RE = re.compile(r"\b(headache|sar dard|sir dard|blur|dhundhla|swelling|soojan|fits|jhatke)\b")

_DEPT_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(tooth|teeth|dant|daant|gums|masood|jaw|molar)\b"), "Dental"),
    (re.compile(r"\b(eye|aankh|vision|dikhna|blur|chashma)\b"), "Ophthalmology"),
    (re.compile(r"\b(ear|kaan|throat|gala|tonsil|nose|naak|sinus|ent)\b"), "ENT"),
    (re.compile(r"\b(rash|itch|khujli|skin|chamdi|fungal|daag|boil|phoda)\b"), "Dermatology"),
    (re.compile(r"\b(fracture|haddi|bone|joint|ghutna|knee|back pain|kamar|sprain|moch|ortho)\b"), "Orthopaedics"),
    (re.compile(r"\b(pregnan|garbh|anc|period|mahina|bleeding pv|vaginal|gynae)\b"), "Obstetrics & Gynaecology"),
    (re.compile(r"\b(depress|anxiety|sleep|neend|panic|mann|suicid|psych|hallucinat)\b"), "Psychiatry"),
    (re.compile(r"\b(chest|seene|heart|dil|palpitation|cardiac|ghabrahat)\b"), "Cardiology"),
    (re.compile(r"\b(asthma|copd|cough|khansi|saans|tb|wheez|sputum|balgam)\b"), "Pulmonology/Chest & TB"),
    (re.compile(r"\b(abscess|ulcer|hernia|gaanth|appendix|wound|stitch|cut|chot|burn|surgery)\b"), "General Surgery"),
]


def _infer_department(norm_text: str, age_years: float, sex: str, pregnant: str) -> str:
    if pregnant == "Y":
        return "Obstetrics & Gynaecology"
    if age_years < 14.0:
        return "Paediatrics"
    for pat, dept in _DEPT_RULES:
        if pat.search(norm_text):
            return dept
    if sex == "F" and re.search(r"\b(pelvic|uterus|ovary)\b", norm_text):
        return "Obstetrics & Gynaecology"
    return "General Medicine"


def _detect_lex_red_flags(row: pd.Series, norm_text: str) -> list[str]:
    if int(row.get("is_uninformative", 0)) == 1:
        return []
    flags: list[str] = []
    for lex_col, rf_code in _LEX_TO_RF.items():
        if int(row.get(lex_col, 0)) == 1:
            if lex_col == "lex_pregnancy_danger":
                if _FETAL_RE.search(norm_text):
                    flags.append("RF_REDUCED_FETAL_MOVEMENT")
                elif _ECLAMPSIA_RE.search(norm_text):
                    flags.append("RF_ECLAMPSIA_SIGNS")
                else:
                    flags.append(rf_code)
            else:
                flags.append(rf_code)
    if int(row.get("lex_snake_scorpion", 0)) == 1:
        if _SCORPION_RE.search(norm_text):
            flags.append("RF_SCORPION_STING")
        else:
            flags.append("RF_SNAKEBITE")
    return sorted(set(flags))


class RuleFallbackEngine:
    """Deterministic fallback triage engine used when trained ML bundle is unavailable."""

    is_fallback = True

    def _score_row(
        self,
        visit_id: str,
        tab_row: pd.Series,
        meta_row: pd.Series,
        sex: str,
    ) -> tuple[tuple[str, int | str, str, str, float], dict[str, Any]]:
        norm_text = str(meta_row["norm_complaint"] or "")
        age_y = float(meta_row["age_exact_years"])
        pregnant = "Y" if int(tab_row.get("pregnant_y", 0)) == 1 else ""
        spo2_v = float(meta_row["spo2"]) if not pd.isna(meta_row["spo2"]) else float("nan")

        vital_eval = RuleEvalResult(
            vital_level_cap=int(meta_row["vital_level_cap"]),
            fired_rules=meta_row["vital_rules_fired"],
            vital_red_flags=meta_row["vital_red_flags"],
        )
        all_flags = sorted(set(_detect_lex_red_flags(tab_row, norm_text)) | set(vital_eval.vital_red_flags))

        has_dm = (
            int(tab_row.get("cond_diabetes", 0)) == 1
            or int(tab_row.get("med_oral_dm", 0)) == 1
            or int(tab_row.get("med_insulin", 0)) == 1
        )
        if has_dm and age_y >= 50.0 and re.search(r"\b(gas|acidity|ghabrahat|sweat|pasina|uneas)\b", norm_text):
            all_flags = sorted(set(all_flags) | {"RF_CHEST_PAIN_CARDIAC"})

        is_uninf = int(tab_row.get("is_uninformative", 0)) == 1
        n_usable = int(meta_row["n_usable_vitals"])

        if is_uninf and n_usable <= 1 and vital_eval.vital_level_cap == 9 and not all_flags:
            base_action: int | str = "ABSTAIN"
        elif vital_eval.vital_level_cap <= 3:
            base_action = int(vital_eval.vital_level_cap)
        elif all_flags:
            base_action = 2
        elif vital_eval.vital_level_cap == 4 or int(tab_row.get("fever_ge38", 0)) == 1:
            base_action = 3
        elif int(tab_row.get("lex_mild_l5", 0)) == 1:
            base_action = 5
        else:
            base_action = 4

        dept_guess = _infer_department(norm_text, age_y, sex, pregnant)
        final_lvl, final_dept, fired_rules = apply_post_ml_escalation(
            base_action, vital_eval, all_flags, age_y, dept_guess, spo2=spo2_v
        )

        p_emerg_map = {1: 0.96, 2: 0.86, "ABSTAIN": 0.35, 3: 0.14}
        p_emerg = p_emerg_map.get(final_lvl, 0.03)
        p_unassess = 0.85 if final_lvl == "ABSTAIN" else 0.03
        conf_map = {1: 0.92, 2: 0.84, "ABSTAIN": 0.76}
        conf = round(conf_map.get(final_lvl, 0.74), 4)

        lvl_probs = {"1": 0.02, "2": 0.04, "3": 0.14, "4": 0.55, "5": 0.25}
        if final_lvl in (1, 2, 3, 4, 5):
            lvl_probs = {str(k): 0.03 for k in range(1, 6)}
            lvl_probs[str(final_lvl)] = 0.88

        explanations = [{"feature": f"lexicon: {rf}", "weight": 0.85} for rf in all_flags[:3]]
        explanations += [{"feature": f"rule: {r['rule_id']}", "weight": 0.9} for r in fired_rules[:3]]

        row_tuple = (visit_id, final_lvl, final_dept, ";".join(all_flags), conf)
        detail = {
            "visit_id": visit_id,
            "triage_level": final_lvl,
            "department": final_dept,
            "red_flags": all_flags,
            "red_flag_scores": {code: 0.85 for code in all_flags if code in RED_FLAG_CODES},
            "confidence": conf,
            "emergency_probability": round(p_emerg, 4),
            "unassessable_probability": round(p_unassess, 4),
            "level_probabilities": lvl_probs,
            "fired_rules": fired_rules,
            "data_quality_warnings": meta_row["data_quality_warnings"],
            "cleaned_vitals": {
                "sbp": None if pd.isna(meta_row["sbp"]) else float(meta_row["sbp"]),
                "dbp": None if pd.isna(meta_row["dbp"]) else float(meta_row["dbp"]),
                "hr": None if pd.isna(meta_row["hr"]) else float(meta_row["hr"]),
                "temp_c": None if pd.isna(meta_row["temp"]) else float(meta_row["temp"]),
                "spo2_pct": None if pd.isna(meta_row["spo2"]) else float(meta_row["spo2"]),
                "n_usable_vitals": n_usable,
            },
            "ml_explanations": explanations,
            "normalized_complaint": norm_text,
            "ml_suggested_level": base_action,
            "was_escalated_by_rule": bool(
                any(r["rule_id"].startswith("RULE_L") for r in fired_rules)
                and str(final_lvl) != str(base_action)
            ),
            "engine_mode": "rules_fallback",
        }
        return row_tuple, detail

    def predict_batch(
        self, df: pd.DataFrame, return_details: bool = False
    ) -> pd.DataFrame | tuple[pd.DataFrame, list[dict[str, Any]]]:
        """Run deterministic clinical-rules + lexicon fallback prediction for a dataframe."""
        X_tab, meta_df, _, _ = build_features(df)
        visit_ids = (
            df["visit_id"].astype(str).tolist()
            if "visit_id" in df.columns
            else [f"OPD-{i}" for i in range(len(df))]
        )
        sexes = df["sex"].astype(str).tolist() if "sex" in df.columns else ["M"] * len(df)

        rows = []
        details = []
        for i in range(len(df)):
            row_tuple, detail = self._score_row(visit_ids[i], X_tab.iloc[i], meta_df.iloc[i], sexes[i])
            rows.append(row_tuple)
            if return_details:
                details.append(detail)

        pred_df = pd.DataFrame(rows, columns=["visit_id", "triage_level", "department", "red_flags", "confidence"])
        return (pred_df, details) if return_details else pred_df

    def predict_one(self, record: dict[str, Any]) -> dict[str, Any]:
        t0 = time.perf_counter()
        df = pd.DataFrame([record])
        _, details = self.predict_batch(df, return_details=True)
        res = details[0]
        res["inference_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        return res
