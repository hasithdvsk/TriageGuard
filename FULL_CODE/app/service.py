"""Core triage orchestration, SQLite queue state, SLA alerts, and SSE events."""
from __future__ import annotations

import json
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd

from FULL_CODE.src.config import DATA_DIR, DB_PATH, DEPARTMENTS, DISCLAIMER, MODELS_DIR
from FULL_CODE.src.predict import TriageEngine
from FULL_CODE.src.queue_sim import run_and_save_simulation
from FULL_CODE.src.rules_fallback import RuleFallbackEngine

from .db import TriageRepository
from .schemas import IntakeVisit, OverrideRequest, RetriageRequest
from .triage_helpers import (
    _RF_DEFS,
    BASELINE_TRAIN_REFERENCE,
    DEMO_EXTRA_CASES,
    DOCUMENTED_HOLDOUT_REFERENCE,
    DOCUMENTED_QUEUE_SIM_REFERENCE,
    SAMPLE_PRESETS,
    attach_sla_status,
    build_tie_break_reason,
    enrich_triage_detail,
    extract_red_flag_evidence,
    priority_sort_key,
    to_engine_record,
    vulnerability_points,
)

__all__ = [
    "_RF_DEFS",
    "BASELINE_TRAIN_REFERENCE",
    "DOCUMENTED_HOLDOUT_REFERENCE",
    "DOCUMENTED_QUEUE_SIM_REFERENCE",
    "SAMPLE_PRESETS",
    "TriageService",
    "attach_sla_status",
    "build_tie_break_reason",
    "enrich_triage_detail",
    "extract_red_flag_evidence",
    "priority_sort_key",
    "to_engine_record",
]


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
            for extra in DEMO_EXTRA_CASES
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
            + vulnerability_points(item) * 5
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
