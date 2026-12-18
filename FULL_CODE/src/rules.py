"""Module E: Mandatory hard-coded escalation rules (Primer Sections 3, 4, 5, 8).

Design rule 2:
- Hard-coded escalation rules for critical vitals run AFTER ML and can ONLY escalate (never downgrade).
- Every firing is logged with a deterministic rule ID and human-readable reason.
- Rules only inspect cleaned, believable vitals (never garbage values like BP=0 or SpO2=999).
"""
from __future__ import annotations

from dataclasses import dataclass, field
import numpy as np
import pandas as pd


@dataclass
class RuleEvalResult:
    vital_level_cap: int          # 1, 2, 3, 4, or 9 (no vital constraint)
    fired_rules: list[dict] = field(default_factory=list)
    vital_red_flags: list[str] = field(default_factory=list)


def evaluate_vital_rules_row(
    age_years: float,
    age_months: float | None,
    pregnant: str,
    sbp: float,
    dbp: float,
    hr: float,
    temp: float,
    spo2: float,
) -> RuleEvalResult:
    """Evaluate Primer Section 3 & 8 vital rules on a single cleaned record."""
    fired: list[dict] = []
    vital_flags: list[str] = []
    cap = 9

    def add_rule(rule_id: str, level: int, reason: str) -> None:
        nonlocal cap
        fired.append({"rule_id": rule_id, "level": level, "reason": reason})
        if level < cap:
            cap = level

    has_spo2 = not np.isnan(spo2)
    has_sbp = not np.isnan(sbp)
    has_dbp = not np.isnan(dbp)
    has_hr = not np.isnan(hr)
    has_temp = not np.isnan(temp)
    is_preg = pregnant == "Y"

    # --- STEP A: Level 1 critical vitals ---
    if has_spo2 and spo2 < 85.0:
        add_rule("RULE_L1_SPO2_CRITICAL", 1, f"SpO2 {spo2:.0f}% < 85% (severe hypoxia -> Level 1)")

    if has_sbp:
        if age_years >= 10.0 and sbp < 80.0:
            add_rule("RULE_L1_SBP_SHOCK", 1, f"Systolic BP {sbp:.0f} mmHg < 80 mmHg at age >= 10y (shock -> Level 1)")
        elif age_years < 10.0:
            # PALS hypotension limits
            is_neonate = (age_months is not None and not np.isnan(age_months) and age_months < 1) or (age_years < (1.0 / 12.0))
            is_infant = (age_months is not None and not np.isnan(age_months) and 1 <= age_months <= 12) or ((1.0 / 12.0) <= age_years <= 1.0)
            if is_neonate and sbp < 60.0:
                add_rule("RULE_L1_PALS_HYPOTENSION", 1, f"Neonate systolic BP {sbp:.0f} < 60 mmHg (PALS shock -> Level 1)")
            elif is_infant and sbp < 70.0:
                add_rule("RULE_L1_PALS_HYPOTENSION", 1, f"Infant systolic BP {sbp:.0f} < 70 mmHg (PALS shock -> Level 1)")
            elif age_years > 1.0:
                pals_limit = 70.0 + 2.0 * np.floor(age_years)
                if sbp < pals_limit:
                    add_rule(
                        "RULE_L1_PALS_HYPOTENSION",
                        1,
                        f"Child systolic BP {sbp:.0f} < {pals_limit:.0f} mmHg (PALS limit -> Level 1)",
                    )

    if has_hr and age_years < 8.0 and hr < 60.0:
        add_rule("RULE_L1_CHILD_BRADYCARDIA", 1, f"Child (<8y) pulse {hr:.0f}/min < 60/min (Level 1)")

    # --- STEP B: Level 2 danger-zone vitals ---
    if has_spo2 and 85.0 <= spo2 < 92.0:
        add_rule("RULE_L2_SPO2_DANGER", 2, f"SpO2 {spo2:.0f}% < 92% (danger-zone hypoxia -> Level 2)")

    if has_temp and temp <= 35.0:
        add_rule("RULE_L2_HYPOTHERMIA", 2, f"Temperature {temp:.1f}°C <= 35.0°C (hypothermia -> Level 2)")

    if age_years < 0.25 and has_temp:
        if temp >= 38.0:
            add_rule("RULE_L2_INFANT_FEVER", 2, f"Infant (<3m) fever {temp:.1f}°C >= 38.0°C (NICE red -> Level 2)")
            vital_flags.append("RF_HIGH_FEVER_INFANT")
        elif 35.0 < temp < 36.0:
            add_rule("RULE_L2_INFANT_COLD", 2, f"Infant (<3m) temp {temp:.1f}°C < 36.0°C (Level 2)")

    if has_hr:
        if age_years < 0.25 and hr > 180.0:
            add_rule("RULE_L2_HR_INFANT", 2, f"Infant (<3m) pulse {hr:.0f}/min > 180/min (Level 2)")
        elif 0.25 <= age_years < 3.0 and hr > 160.0:
            add_rule("RULE_L2_HR_TODDLER", 2, f"Toddler (3m-3y) pulse {hr:.0f}/min > 160/min (Level 2)")
        elif 3.0 <= age_years < 8.0 and hr > 140.0:
            add_rule("RULE_L2_HR_CHILD", 2, f"Child (3-8y) pulse {hr:.0f}/min > 140/min (Level 2)")
        elif 8.0 <= age_years < 16.0 and (hr > 120.0 or hr <= 40.0):
            add_rule("RULE_L2_HR_SCHOOL_AGE", 2, f"Youth (8-16y) pulse {hr:.0f}/min danger zone (>120 or <=40 -> Level 2)")
        elif age_years >= 16.0 and (hr >= 131.0 or hr <= 40.0):
            add_rule("RULE_L2_HR_ADULT_NEWS2", 2, f"Adult pulse {hr:.0f}/min NEWS2 red (>=131 or <=40 -> Level 2)")

    if has_sbp and age_years >= 10.0 and 80.0 <= sbp <= 90.0:
        add_rule("RULE_L2_SBP_LOW", 2, f"Systolic BP {sbp:.0f} mmHg <= 90 mmHg (hypotension -> Level 2)")

    if has_sbp and age_years >= 16.0 and sbp >= 220.0:
        add_rule("RULE_L2_SBP_HTN_CRISIS", 2, f"Adult systolic BP {sbp:.0f} mmHg >= 220 mmHg (Level 2)")

    if is_preg and ((has_sbp and sbp >= 160.0) or (has_dbp and dbp >= 110.0)):
        add_rule("RULE_L2_PREGNANCY_SEVERE_BP", 2, f"Pregnant BP {sbp:.0f}/{dbp:.0f} >= 160/110 mmHg (Level 2)")

    # --- STEP C: Level 3 amber vitals ---
    if has_spo2 and 92.0 <= spo2 <= 93.0:
        add_rule("RULE_L3_SPO2_AMBER", 3, f"SpO2 {spo2:.0f}% in 92-93% (amber -> <= Level 3)")

    if has_temp and age_years >= 0.25 and temp >= 39.1:
        add_rule("RULE_L3_HIGH_FEVER", 3, f"High fever {temp:.1f}°C >= 39.1°C (amber -> <= Level 3)")

    if has_hr and age_years >= 16.0 and 111.0 <= hr <= 130.0:
        add_rule("RULE_L3_HR_AMBER", 3, f"Adult pulse {hr:.0f}/min in 111-130 (NEWS2 amber -> <= Level 3)")

    if is_preg and ((has_sbp and 140.0 <= sbp <= 159.0) or (has_dbp and 90.0 <= dbp <= 109.0)):
        add_rule("RULE_L3_PREGNANCY_AMBER_BP", 3, f"Pregnant BP {sbp:.0f}/{dbp:.0f} in 140-159/90-109 (amber -> <= Level 3)")

    # --- STEP D: Infant < 3 months floor ---
    if age_years < 0.25 and cap > 4:
        add_rule("RULE_L4_INFANT_FLOOR", 4, "Infant < 3 months requires doctor review (never Level 5)")

    return RuleEvalResult(vital_level_cap=cap, fired_rules=fired, vital_red_flags=vital_flags)


def evaluate_vital_rules_df(cleaned: pd.DataFrame) -> pd.DataFrame:
    """Vectorized/fast batch evaluation of vital-sign rules over a cleaned dataframe."""
    caps = np.full(len(cleaned), 9, dtype=int)
    fired_list: list[list[dict]] = []
    vital_rf_list: list[list[str]] = []

    ages = cleaned["age_exact_years"].values
    months = cleaned["age_months_clean"].values
    pregs = cleaned["pregnant_clean"].values
    sbps = cleaned["sbp"].values
    dbps = cleaned["dbp"].values
    hrs = cleaned["hr"].values
    temps = cleaned["temp"].values
    spo2s = cleaned["spo2"].values

    for i in range(len(cleaned)):
        res = evaluate_vital_rules_row(
            float(ages[i]),
            float(months[i]) if not np.isnan(months[i]) else None,
            str(pregs[i]),
            float(sbps[i]),
            float(dbps[i]),
            float(hrs[i]),
            float(temps[i]),
            float(spo2s[i]),
        )
        caps[i] = res.vital_level_cap
        fired_list.append(res.fired_rules)
        vital_rf_list.append(res.vital_red_flags)

    return pd.DataFrame(
        {
            "vital_level_cap": caps,
            "vital_rules_fired": fired_list,
            "vital_red_flags": vital_rf_list,
        },
        index=cleaned.index,
    )


def apply_post_ml_escalation(
    ml_level: int | str,
    vital_eval: RuleEvalResult,
    detected_red_flags: list[str],
    age_years: float,
    ml_dept: str,
    spo2: float = float("nan"),
) -> tuple[int | str, str, list[dict]]:
    """Enforce mandatory escalation AFTER ML decision layer.

    Rules can ONLY escalate (lower numeric triage level), never downgrade.
    ABSTAIN is preserved ONLY when no critical vital / red flag requires immediate Level 1-2 action.
    """
    fired = list(vital_eval.fired_rules)
    all_flags = sorted(set(detected_red_flags) | set(vital_eval.vital_red_flags))

    # Red-flag floor: any red flag => at least Level 2; SpO2 < 90% + severe resp distress => Level 1
    eff_cap = vital_eval.vital_level_cap
    if "RF_RESP_DISTRESS" in all_flags and not np.isnan(spo2) and spo2 < 90.0 and eff_cap > 1:
        eff_cap = 1
        fired.append({
            "rule_id": "RULE_L1_SPO2_RESP_DISTRESS",
            "level": 1,
            "reason": f"SpO2 {spo2:.0f}% < 90% with severe respiratory distress -> Level 1",
        })
    elif all_flags and eff_cap > 2:
        eff_cap = 2
        fired.append({
            "rule_id": "RULE_L2_RED_FLAG_FLOOR",
            "level": 2,
            "reason": f"Red flag(s) detected ({', '.join(all_flags)}) -> floor Level 2",
        })

    if ml_level == "ABSTAIN":
        # If critical Level 1 or 2 vital or red flag triggered, escalate immediately!
        if eff_cap <= 2:
            final_level: int | str = eff_cap
        else:
            return "ABSTAIN", "", fired
    else:
        lvl = int(ml_level)
        if eff_cap < lvl:
            final_level = eff_cap
        else:
            final_level = lvl

    # Department enforcement per Primer Section 5
    if isinstance(final_level, int) and final_level <= 2:
        final_dept = "Emergency/Casualty"
        if ml_dept != "Emergency/Casualty":
            fired.append({
                "rule_id": "RULE_DEPT_EMERGENCY",
                "level": final_level,
                "reason": "All Level 1-2 visits route to Emergency/Casualty",
            })
    else:
        final_dept = ml_dept if ml_dept and ml_dept != "Emergency/Casualty" else "General Medicine"
        if age_years < 0.25 and final_dept != "Paediatrics":
            final_dept = "Paediatrics"
            fired.append({
                "rule_id": "RULE_DEPT_INFANT_PAEDS",
                "level": int(final_level),
                "reason": "Infant < 3 months routes to Paediatrics",
            })
        elif age_years < 12.0 and final_dept in {"General Medicine", "Pulmonology/Chest & TB"}:
            final_dept = "Paediatrics"
            fired.append({
                "rule_id": "RULE_DEPT_CHILD_PAEDS",
                "level": int(final_level),
                "reason": "Child < 12y with medical complaint routes to Paediatrics",
            })

    return final_level, final_dept, fired
