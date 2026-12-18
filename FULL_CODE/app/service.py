"""Core triage orchestration, red-flag evidence, SQLite queue state, SLA alerts, and SSE events."""
from __future__ import annotations

import json
import re
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd

from FULL_CODE.src.config import DATA_DIR, DB_PATH, DEPARTMENTS, DISCLAIMER, MODELS_DIR
from FULL_CODE.src.predict import TriageEngine
from FULL_CODE.src.queue_sim import run_and_save_simulation
from FULL_CODE.src.rules_fallback import RuleFallbackEngine
from FULL_CODE.src.text_norm import LEXICON_PATTERNS, normalize_text

from .db import TriageRepository
from .schemas import IntakeVisit, OverrideRequest, RetriageRequest

_RF_TO_LEX: dict[str, list[str]] = {
    "RF_CHEST_PAIN_CARDIAC": ["lex_chest_cardiac"],
    "RF_STROKE_SIGNS": ["lex_stroke"],
    "RF_RESP_DISTRESS": ["lex_resp_distress"],
    "RF_ALTERED_SENSORIUM": ["lex_altered_sensorium"],
    "RF_SEIZURE": ["lex_seizure"],
    "RF_SEVERE_BLEEDING": ["lex_bleeding"],
    "RF_PREGNANCY_BLEEDING": ["lex_pregnancy_danger", "lex_bleeding"],
    "RF_ECLAMPSIA_SIGNS": ["lex_pregnancy_danger"],
    "RF_REDUCED_FETAL_MOVEMENT": ["lex_pregnancy_danger"],
    "RF_POISONING": ["lex_poisoning"],
    "RF_SNAKEBITE": ["lex_snake_scorpion"],
    "RF_SCORPION_STING": ["lex_snake_scorpion"],
    "RF_SEVERE_DEHYDRATION": ["lex_dehydration"],
    "RF_CHILD_DANGER_SIGNS": ["lex_altered_sensorium", "lex_seizure", "lex_dehydration"],
    "RF_SEPSIS_SIGNS": ["lex_altered_sensorium", "lex_dehydration"],
    "RF_MENINGITIS_SIGNS": ["lex_neck_stiffness", "lex_altered_sensorium"],
    "RF_DENGUE_WARNING": ["lex_dehydration", "lex_bleeding"],
    "RF_SUICIDAL": ["lex_suicidal"],
    "RF_ACUTE_PSYCHOSIS_AGITATION": ["lex_psychosis"],
    "RF_TRAUMA_MAJOR": ["lex_trauma_major"],
    "RF_ANAPHYLAXIS": ["lex_anaphylaxis"],
    "RF_DKA_SIGNS": ["lex_dehydration", "lex_altered_sensorium"],
    "RF_HYPOGLYCAEMIA": ["lex_altered_sensorium", "lex_chest_cardiac"],
    "RF_HEAT_STROKE": ["lex_heat_stroke", "lex_altered_sensorium"],
    "RF_ACUTE_ABDOMEN": ["lex_acute_abdomen"],
    "RF_THUNDERCLAP_HEADACHE": ["lex_thunderclap"],
    "RF_TESTICULAR_TORSION": ["lex_testicular"],
    "RF_EYE_EMERGENCY": ["lex_eye_emergency"],
    "RF_BURNS_MAJOR": ["lex_burns_major"],
}

BASELINE_TRAIN_REFERENCE: dict[str, float] = {
    "primary_score": 0.464522,
    "emergency_recall": 0.554386,
    "normalised_safety_score": 0.42033,
    "team_cost": 18539.0,
    "reference_cost_all_level4": 31982.0,
    "department_accuracy": 0.649178,
    "red_flag_micro_f1": 0.365285,
}

# Documented Week 4 temporal holdout benchmark reported in README.md
DOCUMENTED_HOLDOUT_REFERENCE: dict[str, Any] = {
    "n_scored": 5533,
    "primary_score": 0.8412,
    "emergency_recall": 0.9674,
    "n_true_emergencies": 215,
    "n_missed_emergencies": 7,
    "normalised_safety_score": 0.8611,
    "team_cost": 1136.0,
    "reference_cost_all_level4": 8181.0,
    "department_accuracy": 0.8933,
    "red_flag_micro_f1": 0.4169,
    "red_flag_precision": 0.564,
    "red_flag_recall": 0.331,
    "exact_level_accuracy_non_abstained": 0.8940,
    "n_abstain_on_unassessable": 99,
    "n_unassessable_in_truth": 99,
    "single_patient_inference_ms": 67.43,
}

DOCUMENTED_QUEUE_SIM_REFERENCE: dict[str, Any] = {
    "cohort_label": "true_emergencies",
    "total_visits_simulated": 5533,
    "opd_days": 7,
    "emergency_wait_reduction_pct": 96.3,
    "emergencies": {
        "fcfs": {"count": 215, "mean_min": 34.98, "median_min": 21.23, "p90_min": 87.87},
        "triage_priority": {"count": 215, "mean_min": 1.31, "median_min": 0.27, "p90_min": 0.75},
    },
}

_DEMO_EXTRA_CASES: list[dict[str, Any]] = [
    {
        "visit_id": "OPD-DEMO-007",
        "age_years": 54, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
        "bp_systolic": 136, "bp_diastolic": 86, "pulse_bpm": 92, "temp_c": 39.3, "spo2_pct": 96,
        "chief_complaint": "high fever x3d with body ache and chills",
        "known_conditions": "", "current_medications": "paracetamol",
    },
    {
        "visit_id": "OPD-DEMO-008",
        "age_years": 22, "sex": "M", "pregnant": "", "arrival_mode": "walk-in",
        "bp_systolic": 118, "bp_diastolic": 76, "pulse_bpm": 88, "temp_c": 36.9, "spo2_pct": 99,
        "chief_complaint": "twisted ankle playing cricket, swelling and pain",
        "known_conditions": "", "current_medications": "",
    },
    {
        "visit_id": "OPD-DEMO-009",
        "age_years": 27, "sex": "F", "pregnant": "Y", "arrival_mode": "brought by family",
        "bp_systolic": 164, "bp_diastolic": 112, "pulse_bpm": 108, "temp_c": 37.1, "spo2_pct": 97,
        "chief_complaint": "8 months pregnant, severe headache and blurred vision",
        "known_conditions": "", "current_medications": "iron folic acid",
    },
    {
        "visit_id": "OPD-DEMO-010",
        "age_years": 7, "sex": "M", "pregnant": "", "arrival_mode": "walk-in",
        "bp_systolic": 102, "bp_diastolic": 68, "pulse_bpm": 116, "temp_c": 37.5, "spo2_pct": 95,
        "chief_complaint": "ear pain and cough x2d",
        "known_conditions": "asthma", "current_medications": "inhaler",
    },
]

SAMPLE_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Silent MI (Diabetic 'Gas' + Ghabrahat)",
        "badge": "Atypical L2",
        "record": {
            "age_years": 68, "sex": "M", "pregnant": "", "arrival_mode": "brought by family",
            "bp_systolic": 100, "bp_diastolic": 64, "pulse_bpm": 106, "temp_c": 36.6, "spo2_pct": 96,
            "chief_complaint": "subah se pet mein gas aur ghabrahat ho rahi hai, thoda pasina aa raha hai",
            "known_conditions": "sugar; HTN", "current_medications": "Glucochand 500; Amlochand 5",
        },
    },
    {
        "label": "Dirty Vitals (BP=0, °F, SpO2=999) + Snakebite",
        "badge": "Cleaning + RF",
        "record": {
            "age_years": 29, "sex": "M", "pregnant": "", "arrival_mode": "brought by family",
            "bp_systolic": 0, "bp_diastolic": 0, "pulse_bpm": 124, "temp_c": 99.4, "spo2_pct": 999,
            "chief_complaint": "khet mein kaam karte waqt saanp ne kaat liya, chakkar aa raha hai",
            "known_conditions": "", "current_medications": "",
        },
    },
    {
        "label": "Infant 2m Fever 101.6°F (No BP)",
        "badge": "Paeds Rule",
        "record": {
            "age_years": 0, "age_months": 2, "sex": "F", "pregnant": "", "arrival_mode": "brought by family",
            "bp_systolic": None, "bp_diastolic": None, "pulse_bpm": 168, "temp_c": 101.6, "spo2_pct": 97,
            "chief_complaint": "bachchi kal raat se garam hai, doodh kam pee rahi hai",
            "known_conditions": "nil", "current_medications": "",
        },
    },
    {
        "label": "Critical Hypoxia (SpO2 83% -> L1 Rule)",
        "badge": "Level 1 Rule",
        "record": {
            "age_years": 62, "sex": "M", "pregnant": "", "arrival_mode": "ambulance-referred",
            "bp_systolic": 92, "bp_diastolic": 60, "pulse_bpm": 134, "temp_c": 37.8, "spo2_pct": 83,
            "chief_complaint": "saans bilkul nahi aa rahi, neele hont ho rahe hain",
            "known_conditions": "COPD; smoker", "current_medications": "Asthachand inhaler",
        },
    },
    {
        "label": "Blank / Uninformative -> ABSTAIN",
        "badge": "Safety ABSTAIN",
        "record": {
            "age_years": 41, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
            "bp_systolic": 0, "bp_diastolic": 0, "pulse_bpm": None, "temp_c": None, "spo2_pct": 99,
            "chief_complaint": "doctor ko dikhana hai",
            "known_conditions": "", "current_medications": "",
        },
    },
    {
        "label": "Swapped BP (76/118) + Routine Refill",
        "badge": "Level 5 OPD",
        "record": {
            "age_years": 32, "sex": "F", "pregnant": "N", "arrival_mode": "walk-in",
            "bp_systolic": 76, "bp_diastolic": 118, "pulse_bpm": 78, "temp_c": 36.8, "spo2_pct": 99,
            "chief_complaint": "2 din se halka zukaam hai, dawai khatam ho gayi refill chahiye",
            "known_conditions": "thyroid", "current_medications": "Thyrochand 50",
        },
    },
]

_SLA_MINUTES_BY_LEVEL: dict[str, int] = {
    "1": 2,
    "2": 10,
    "ABSTAIN": 10,
    "3": 30,
    "4": 60,
    "5": 90,
}


def _load_red_flag_definitions() -> dict[str, str]:
    rf_csv = DATA_DIR / "red_flag_codes.csv"
    if not rf_csv.exists():
        return {}
    rf_df = pd.read_csv(rf_csv, encoding="utf-8")
    return dict(zip(rf_df["code"], rf_df["definition"]))


_RF_DEFS = _load_red_flag_definitions()


def extract_red_flag_evidence(code: str, raw_complaint: str, cleaned_vitals: dict[str, Any]) -> str:
    """Return a clinician-readable evidence snippet explaining a detected red flag."""
    if code == "RF_HIGH_FEVER_INFANT":
        temp_c = cleaned_vitals.get("temp_c")
        return f"Infant < 3 months with temp {temp_c:.1f}°C >= 38.0°C" if temp_c is not None else "Infant < 3 months fever rule"
    norm = normalize_text(raw_complaint)["norm"]
    matches: list[str] = []
    for lex_key in _RF_TO_LEX.get(code, []):
        for pattern in LEXICON_PATTERNS.get(lex_key, []):
            match = re.search(pattern, norm)
            if match:
                matches.append(match.group(0).strip())
    if matches:
        unique_matches = list(dict.fromkeys(matches))[:2]
        return f'Matched cue: "{", ".join(unique_matches)}"'
    if raw_complaint and raw_complaint.strip():
        return f'Multilingual complaint & clinical context signal: "{raw_complaint.strip()[:80]}"'
    return "Elevated vital/comorbidity risk signal"


def enrich_triage_detail(detail: dict[str, Any], raw_complaint: str) -> dict[str, Any]:
    """Attach human-readable definitions and evidence snippets to each red flag."""
    detail["red_flags_detail"] = [
        {
            "code": code,
            "definition": _RF_DEFS.get(code, code),
            "score": detail.get("red_flag_scores", {}).get(code),
            "evidence": extract_red_flag_evidence(code, raw_complaint, detail.get("cleaned_vitals", {})),
        }
        for code in detail.get("red_flags", [])
    ]
    return detail


def to_engine_record(visit: IntakeVisit) -> dict[str, Any]:
    """Convert a validated IntakeVisit schema into a TriageEngine input dictionary."""
    return {
        "visit_id": (visit.visit_id or "").strip() or f"OPD-{uuid.uuid4().hex[:8].upper()}",
        "arrival_ts": (visit.arrival_ts or "").strip() or datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        "age_years": visit.age_years,
        "age_months": visit.age_months,
        "sex": visit.sex,
        "pregnant": visit.pregnant or "",
        "arrival_mode": visit.arrival_mode,
        "bp_systolic": visit.bp_systolic,
        "bp_diastolic": visit.bp_diastolic,
        "pulse_bpm": visit.pulse_bpm,
        "temp_c": visit.temp_c,
        "spo2_pct": visit.spo2_pct,
        "chief_complaint": visit.chief_complaint,
        "known_conditions": visit.known_conditions,
        "current_medications": visit.current_medications,
    }


def _vulnerability_points(item: dict[str, Any]) -> int:
    """Clinical vulnerability tie-breaker for simultaneous same-level arrivals."""
    points = len(item.get("red_flags") or [])
    age_years = item.get("age_years")
    age_months = item.get("age_months")
    if (age_months is not None and float(age_months) < 12.0) or (age_years is not None and float(age_years) >= 65):
        points += 1
    if str(item.get("pregnant") or "").upper() == "Y":
        points += 1
    if str(item.get("arrival_mode") or "") == "ambulance-referred":
        points += 1
    return points


def priority_sort_key(item: dict[str, Any]) -> tuple[int, int, float, int, int]:
    """Order Level 1 -> Level 2/ABSTAIN -> Levels 3..5, breaking same-level ties clinically."""
    lvl = str(item["triage_level"]).upper()
    rank = 1 if lvl == "1" else (2 if lvl in {"2", "ABSTAIN"} else int(lvl))
    rule_priority = 0 if item.get("was_escalated_by_rule") else 1
    p_emerg = round(float(item.get("emergency_probability") or 0.0), 4)
    vuln_pts = _vulnerability_points(item)
    return (rank, rule_priority, -p_emerg, -vuln_pts, int(item.get("token_no", 999999)))


def build_tie_break_reason(item: dict[str, Any]) -> str:
    """Summarize the clinical tie-breaker justifying dispatch order."""
    lvl = str(item.get("triage_level", "")).upper()
    parts: list[str] = []
    if lvl == "ABSTAIN":
        parts.append("ABSTAIN requires immediate visual check by Duty Nurse")
    elif item.get("was_escalated_by_rule"):
        rules = item.get("fired_rules") or []
        parts.append(rules[0].get("reason", "Escalated by safety rule") if rules else "Escalated by safety rule")
    p_emerg = float(item.get("emergency_probability") or 0.0)
    parts.append(f"P(Emergency) {round(p_emerg * 100)}%")
    rfs = item.get("red_flags") or []
    if rfs:
        parts.append(f"{len(rfs)} red flag(s)")
    if str(item.get("arrival_mode") or "") == "ambulance-referred":
        parts.append("ambulance referral")
    return " · ".join(parts)


def attach_sla_status(item: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    """Compute elapsed wait time and whether the level's OPD SLA has been exceeded."""
    ref_now = now or datetime.now()
    wait_min = 0.0
    created_raw = str(item.get("created_at") or "")
    if created_raw:
        try:
            wait_min = max(0.0, (ref_now - datetime.fromisoformat(created_raw)).total_seconds() / 60.0)
        except ValueError:
            wait_min = 0.0
    lvl_key = str(item.get("triage_level", "4")).upper()
    sla_limit = _SLA_MINUTES_BY_LEVEL.get(lvl_key, 60)
    item["wait_minutes"] = round(wait_min, 1)
    item["sla_limit_minutes"] = sla_limit
    item["sla_breached"] = wait_min >= sla_limit
    return item


class TriageService:
    """Encapsulates model loading, SQLite-backed OPD queue state, audit log, and SSE events."""

    def __init__(
        self,
        models_dir: Path = MODELS_DIR,
        data_dir: Path = DATA_DIR,
        db_path: Path = DB_PATH,
    ) -> None:
        self.models_dir = models_dir
        self.data_dir = data_dir
        self.repo = TriageRepository(db_path)
        self.override_log_path = models_dir / "override_log.jsonl"
        self.engine: TriageEngine | None = None
        self._engine_lock = threading.Lock()
        self._event_cond = threading.Condition()
        self.queue_version = 1
        self._queue_seeded = False
        self._metrics_cache: tuple[tuple[int, int], dict[str, Any]] | None = None

    def _notify_queue_changed(self) -> None:
        with self._event_cond:
            self.queue_version += 1
            self._event_cond.notify_all()

    def wait_for_queue_change(self, last_version: int, timeout: float = 15.0) -> int:
        with self._event_cond:
            if self.queue_version == last_version:
                self._event_cond.wait(timeout=timeout)
            return self.queue_version

    def is_model_loaded(self) -> bool:
        return (self.models_dir / "triage_bundle.joblib").exists()

    def get_engine(self) -> TriageEngine | RuleFallbackEngine:
        bundle_path = self.models_dir / "triage_bundle.joblib"
        if self.engine is None or (bundle_path.exists() and getattr(self.engine, "is_fallback", False)):
            with self._engine_lock:
                if self.engine is None or (bundle_path.exists() and getattr(self.engine, "is_fallback", False)):
                    if bundle_path.exists():
                        self.engine = TriageEngine.load(bundle_path)
                    else:
                        self.engine = RuleFallbackEngine()
        return self.engine

    @property
    def queue_size(self) -> int:
        return len(self.repo.list_waiting())

    def _select_seed_records_from_csv(self, engine: Any, test_csv: Path, count: int) -> list[tuple[dict[str, Any], dict[str, Any]]]:
        df = pd.read_csv(test_csv, encoding="utf-8")
        sample = df.iloc[:150].copy()
        _, details = engine.predict_batch(sample, return_details=True)

        chosen: list[tuple[dict[str, Any], dict[str, Any]]] = []
        picked_ids: set[str] = set()

        def pick_first(predicate: Any) -> None:
            for idx, det in enumerate(details):
                if det["visit_id"] not in picked_ids and predicate(det):
                    picked_ids.add(det["visit_id"])
                    chosen.append((sample.iloc[idx].to_dict(), det))
                    return

        pick_first(lambda d: d["triage_level"] == 1)
        pick_first(lambda d: d["triage_level"] == 2 and d["fired_rules"])
        pick_first(lambda d: d["triage_level"] == 2 and d["red_flags"])
        pick_first(lambda d: d["triage_level"] == "ABSTAIN")
        pick_first(lambda d: bool(d["data_quality_warnings"]))

        for idx, det in enumerate(details):
            if len(chosen) >= count:
                break
            if det["visit_id"] not in picked_ids:
                picked_ids.add(det["visit_id"])
                chosen.append((sample.iloc[idx].to_dict(), det))
        return chosen

    def _build_demo_seed_records(self, engine: Any, count: int) -> list[tuple[dict[str, Any], dict[str, Any]]]:
        now_ts = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
        preset_rows = [
            {
                "visit_id": f"OPD-DEMO-{idx:03d}",
                "arrival_ts": now_ts,
                "age_months": None,
                "pregnant": "",
                **p["record"],
            }
            for idx, p in enumerate(SAMPLE_PRESETS, start=1)
        ] + [
            {"arrival_ts": now_ts, "age_months": None, **extra}
            for extra in _DEMO_EXTRA_CASES
        ]
        sample = pd.DataFrame(preset_rows[:count])
        _, details = engine.predict_batch(sample, return_details=True)
        return [(sample.iloc[idx].to_dict(), det) for idx, det in enumerate(details)]

    def seed_initial_queue(self, count: int = 12, force: bool = False) -> None:
        if not force and self._queue_seeded:
            return
        if not force and self.repo.count_all_visits() > 0:
            self._queue_seeded = True
            return
        engine = self.get_engine()
        test_csv = self.data_dir / "intake_test.csv"
        chosen = (
            self._select_seed_records_from_csv(engine, test_csv, count)
            if test_csv.exists()
            else self._build_demo_seed_records(engine, count)
        )

        def _opt_float(val: Any) -> float | None:
            return None if val is None or pd.isna(val) else float(val)

        for row, det in chosen:
            token_no = self.repo.next_token()
            raw_cc = "" if pd.isna(row.get("chief_complaint")) else str(row.get("chief_complaint"))
            enrich_triage_detail(det, raw_cc)
            self.repo.upsert_visit({
                **det,
                "token_no": token_no,
                "arrival_ts": str(row.get("arrival_ts", "")),
                "age_years": int(row.get("age_years", 0)),
                "age_months": _opt_float(row.get("age_months")),
                "sex": str(row.get("sex", "M")),
                "pregnant": "" if pd.isna(row.get("pregnant")) else str(row.get("pregnant")),
                "arrival_mode": str(row.get("arrival_mode", "walk-in")),
                "bp_systolic": _opt_float(row.get("bp_systolic")),
                "bp_diastolic": _opt_float(row.get("bp_diastolic")),
                "pulse_bpm": _opt_float(row.get("pulse_bpm")),
                "temp_c": _opt_float(row.get("temp_c")),
                "spo2_pct": _opt_float(row.get("spo2_pct")),
                "chief_complaint": raw_cc,
                "known_conditions": "" if pd.isna(row.get("known_conditions")) else str(row.get("known_conditions")),
                "current_medications": "" if pd.isna(row.get("current_medications")) else str(row.get("current_medications")),
                "assigned_doctor": "",
                "overridden": False,
                "override_info": None,
                "status": "waiting",
            })
        self._notify_queue_changed()

    def _enqueue_record(
        self,
        rec: dict[str, Any],
        res: dict[str, Any],
        assigned_doctor: str = "",
    ) -> int:
        token_no = self.repo.next_token()
        self.repo.upsert_visit({
            **res,
            **rec,
            "token_no": token_no,
            "assigned_doctor": assigned_doctor,
            "overridden": False,
            "override_info": None,
            "status": "waiting",
        })
        return token_no

    @staticmethod
    def _allocate_bays(ranked: list[dict[str, Any]], available_bays: list[str]) -> dict[str, str]:
        """Reserve Casualty Bay for the highest-acuity Level 1 visit, then assign open bays."""
        open_bays = list(dict.fromkeys(available_bays))
        allocated: dict[str, str] = {}
        if "Casualty Bay" in open_bays:
            l1_first = next((c for c in ranked if str(c["triage_level"]) == "1"), None)
            if l1_first is not None:
                allocated[l1_first["visit_id"]] = "Casualty Bay"
                open_bays.remove("Casualty Bay")
        for item in ranked:
            vid = item["visit_id"]
            if vid not in allocated and open_bays:
                allocated[vid] = open_bays.pop(0)
        return allocated

    @staticmethod
    def _compute_priority_score(item: dict[str, Any]) -> float:
        lvl_str = str(item["triage_level"])
        lvl_rank = 1 if lvl_str == "1" else (2 if lvl_str == "ABSTAIN" else int(lvl_str))
        return round(
            (6 - lvl_rank) * 100
            + float(item.get("emergency_probability") or 0.0) * 50
            + _vulnerability_points(item) * 5
            + (10 if item.get("was_escalated_by_rule") else 0),
            1,
        )

    def assess_concurrent_arrivals(
        self,
        visits: list[IntakeVisit],
        available_bays: list[str],
        add_to_queue: bool = True,
    ) -> dict[str, Any]:
        """Resolve multiple simultaneous intakes (e.g. 3 arrivals at once) by clinical acuity & bay capacity."""
        engine = self.get_engine()
        concurrent_ts = datetime.now().isoformat(timespec="seconds")
        recs = [{**to_engine_record(v), "arrival_ts": concurrent_ts} for v in visits]

        _, details = engine.predict_batch(pd.DataFrame(recs), return_details=True)

        candidates: list[dict[str, Any]] = []
        for idx, (det, rec) in enumerate(zip(details, recs), start=1):
            enrich_triage_detail(det, rec["chief_complaint"])
            det["disclaimer"] = DISCLAIMER
            candidates.append({
                **rec,
                **det,
                "submission_slot": idx,
                "slot_label": f"Submission #{idx}",
                "tie_break_reason": build_tie_break_reason({**rec, **det}),
            })

        ranked = sorted(candidates, key=priority_sort_key)
        allocated_bays = self._allocate_bays(ranked, available_bays)

        dispatches: list[dict[str, Any]] = []
        overflow_count = 0
        for rank_idx, item in enumerate(ranked, start=1):
            vid = item["visit_id"]
            bay = allocated_bays.get(vid, "")
            queued_overflow = not bool(bay)
            if queued_overflow:
                overflow_count += 1
            if add_to_queue:
                rec_match = next(r for r in recs if r["visit_id"] == vid)
                det_match = next(d for d in details if d["visit_id"] == vid)
                item["token_no"] = self._enqueue_record(rec_match, det_match, assigned_doctor=bay)
            dispatches.append({
                **item,
                "dispatch_rank": rank_idx,
                "assigned_bay": bay or "Priority Waiting Queue (Next Open Bay)",
                "queued_overflow": queued_overflow,
                "priority_score": self._compute_priority_score(item),
            })

        if add_to_queue:
            self._notify_queue_changed()

        reordered = any(d["dispatch_rank"] != d["submission_slot"] for d in dispatches)
        bays_str = ", ".join(available_bays)
        summary = (
            f"Resolved {len(dispatches)} simultaneous intakes arriving at {concurrent_ts} "
            f"across {len(available_bays)} bay(s) ({bays_str}). "
            + (
                "Clinical tie-breaker reordered queue ahead of arrival sequence."
                if reordered
                else "Arrival order aligned with clinical priority."
            )
        )
        if overflow_count > 0:
            summary += f" {overflow_count} patient(s) staged in Immediate Priority Overflow awaiting next open doctor."

        return {
            "concurrent_timestamp": concurrent_ts,
            "total_received": len(dispatches),
            "bays_available": available_bays,
            "overflow_count": overflow_count,
            "reordered": reordered,
            "resolution_summary": summary,
            "dispatches": dispatches,
            "disclaimer": DISCLAIMER,
        }

    def assess_visit(self, visit: IntakeVisit) -> dict[str, Any]:
        engine = self.get_engine()
        rec = to_engine_record(visit)
        res = engine.predict_one(rec)
        enrich_triage_detail(res, rec["chief_complaint"])
        res["disclaimer"] = DISCLAIMER

        if visit.add_to_queue:
            token_no = self._enqueue_record(rec, res)
            res["token_no"] = token_no
            self._notify_queue_changed()
        return res

    def assess_batch(self, visits: list[IntakeVisit], add_to_queue: bool = False) -> list[dict[str, Any]]:
        engine = self.get_engine()
        recs = [to_engine_record(v) for v in visits]
        df = pd.DataFrame(recs)
        _, details = engine.predict_batch(df, return_details=True)
        for det, rec in zip(details, recs):
            enrich_triage_detail(det, rec["chief_complaint"])
            det["disclaimer"] = DISCLAIMER
            if add_to_queue:
                det["token_no"] = self._enqueue_record(rec, det)
        if add_to_queue:
            self._notify_queue_changed()
        return details

    def get_waiting_queue(self, mode: str, department: str | None = None) -> list[dict[str, Any]]:
        self.seed_initial_queue(12)
        items = [attach_sla_status(item) for item in self.repo.list_waiting(department=department)]
        if mode == "priority":
            return sorted(items, key=priority_sort_key)
        return sorted(items, key=lambda x: x.get("token_no", 0))

    def reseed_queue(self, count: int) -> int:
        self._queue_seeded = False
        self.repo.clear_queue()
        self.seed_initial_queue(count, force=True)
        self._queue_seeded = True
        return len(self.repo.list_waiting())

    def complete_visit(self, visit_id: str) -> bool:
        ok = self.repo.mark_completed(visit_id)
        if ok:
            self._notify_queue_changed()
        return ok

    def assign_doctor(self, visit_id: str, doctor: str) -> bool:
        ok = self.repo.assign_doctor(visit_id, doctor)
        if ok:
            self._notify_queue_changed()
        return ok

    def retriage_visit(self, visit_id: str, req: RetriageRequest) -> dict[str, Any] | None:
        existing = self.repo.get_visit(visit_id)
        if existing is None:
            return None

        merged_rec = {
            "visit_id": existing["visit_id"],
            "arrival_ts": existing["arrival_ts"],
            "age_years": existing["age_years"],
            "age_months": existing["age_months"],
            "sex": existing["sex"],
            "pregnant": existing["pregnant"],
            "arrival_mode": existing["arrival_mode"],
            "bp_systolic": req.bp_systolic if req.bp_systolic is not None else existing["bp_systolic"],
            "bp_diastolic": req.bp_diastolic if req.bp_diastolic is not None else existing["bp_diastolic"],
            "pulse_bpm": req.pulse_bpm if req.pulse_bpm is not None else existing["pulse_bpm"],
            "temp_c": req.temp_c if req.temp_c is not None else existing["temp_c"],
            "spo2_pct": req.spo2_pct if req.spo2_pct is not None else existing["spo2_pct"],
            "chief_complaint": req.chief_complaint if req.chief_complaint is not None else existing["chief_complaint"],
            "known_conditions": existing["known_conditions"],
            "current_medications": existing["current_medications"],
        }
        engine = self.get_engine()
        res = engine.predict_one(merged_rec)
        enrich_triage_detail(res, merged_rec["chief_complaint"])
        res["disclaimer"] = DISCLAIMER

        updated = {
            **existing,
            **merged_rec,
            **res,
            "token_no": existing["token_no"],
            "assigned_doctor": existing.get("assigned_doctor", ""),
            "overridden": False,
            "override_info": None,
            "status": existing.get("status", "waiting"),
            "created_at": existing.get("created_at"),
        }
        self.repo.upsert_visit(updated)
        self._notify_queue_changed()
        return attach_sla_status(updated)

    def record_override(self, req: OverrideRequest, authenticated_clinician: str | None = None) -> dict[str, Any]:
        lvl_up = req.override_level.strip().upper()
        target_item = self.repo.get_visit(req.visit_id)
        orig_lvl = target_item["triage_level"] if target_item else "unknown"
        orig_dept = target_item["department"] if target_item else ""

        new_dept = req.override_department.strip()
        if lvl_up in {"1", "2"}:
            new_dept = "Emergency/Casualty"
        elif lvl_up == "ABSTAIN":
            new_dept = ""
        elif new_dept not in DEPARTMENTS:
            new_dept = orig_dept or "General Medicine"

        clinician = req.clinician_name.strip() or authenticated_clinician or "Duty Triage Nurse"
        entry: dict[str, Any] = {
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "visit_id": req.visit_id,
            "original_level": orig_lvl,
            "override_level": int(lvl_up) if lvl_up.isdigit() else "ABSTAIN",
            "original_department": orig_dept,
            "override_department": new_dept,
            "reason": req.reason.strip(),
            "clinician_name": clinician,
        }
        self.repo.apply_override(req.visit_id, entry)
        self.models_dir.mkdir(parents=True, exist_ok=True)
        with open(self.override_log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")

        self._notify_queue_changed()
        return entry

    def get_overrides(self) -> list[dict[str, Any]]:
        return self.repo.list_overrides(limit=50)

    def load_metrics_payload(self) -> dict[str, Any]:
        metrics_path = self.models_dir / "val_metrics.json"
        sim_path = self.models_dir / "queue_simulation.json"
        if not metrics_path.exists():
            sim = None
            if sim_path.exists():
                with open(sim_path, encoding="utf-8") as f:
                    sim = json.load(f)
            return {
                "metrics_source": "documented_reference",
                "metrics_notice": (
                    "Local validation metrics (models/val_metrics.json) have not been generated yet because "
                    "the H1 dataset (data/*.csv) is not present in this workspace. Showing the documented Week 4 "
                    "temporal holdout summary from README.md."
                ),
                "validation_metrics": None,
                "documented_benchmark": DOCUMENTED_HOLDOUT_REFERENCE,
                "baseline_train_reference": BASELINE_TRAIN_REFERENCE,
                "queue_simulation": sim,
                "documented_queue_simulation": DOCUMENTED_QUEUE_SIM_REFERENCE,
                "disclaimer": DISCLAIMER,
            }

        m_mtime = metrics_path.stat().st_mtime_ns
        s_mtime = sim_path.stat().st_mtime_ns if sim_path.exists() else 0
        cache_key = (m_mtime, s_mtime)
        if self._metrics_cache is not None and self._metrics_cache[0] == cache_key:
            return self._metrics_cache[1]

        with open(metrics_path, encoding="utf-8") as f:
            metrics = json.load(f)

        sim = None
        if sim_path.exists():
            with open(sim_path, encoding="utf-8") as f:
                sim = json.load(f)
        else:
            try:
                sim = run_and_save_simulation(out_json=sim_path)
            except Exception:
                sim = None

        payload = {
            "metrics_source": "trained_model",
            "validation_metrics": metrics,
            "baseline_train_reference": BASELINE_TRAIN_REFERENCE,
            "queue_simulation": sim,
            "disclaimer": DISCLAIMER,
        }
        s_mtime_after = sim_path.stat().st_mtime_ns if sim_path.exists() else 0
        self._metrics_cache = ((m_mtime, s_mtime_after), payload)
        return payload
