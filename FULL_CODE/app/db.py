"""SQLite persistence layer for TriageGuard OPD queue and override audit log."""
from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


class TriageRepository:
    """Thread-safe parameterized SQLite repository for OPD visits and clinician overrides."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout = 5000;")
        return conn

    def _init_schema(self) -> None:
        sql = SCHEMA_PATH.read_text(encoding="utf-8")
        with self._lock, self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.execute("PRAGMA synchronous = NORMAL;")
            conn.executescript(sql)

    def next_token(self) -> int:
        with self._lock, self._connect() as conn:
            conn.execute("UPDATE token_sequence SET last_token = last_token + 1 WHERE id = 1")
            row = conn.execute("SELECT last_token FROM token_sequence WHERE id = 1").fetchone()
            return int(row["last_token"])

    def count_all_visits(self) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM queue_visits").fetchone()
            return int(row["cnt"])

    def clear_queue(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM queue_visits")

    def upsert_visit(self, item: dict[str, Any]) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        created_at = str(item.get("created_at") or now)
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO queue_visits (
                    visit_id, token_no, arrival_ts, age_years, age_months, sex, pregnant,
                    arrival_mode, bp_systolic, bp_diastolic, pulse_bpm, temp_c, spo2_pct,
                    chief_complaint, known_conditions, current_medications,
                    triage_level, department, confidence, emergency_probability,
                    unassessable_probability, level_probabilities_json, red_flags_json,
                    red_flags_detail_json, red_flag_scores_json, fired_rules_json,
                    data_quality_warnings_json, cleaned_vitals_json, ml_explanations_json,
                    normalized_complaint, ml_suggested_level, was_escalated_by_rule,
                    inference_ms, assigned_doctor, overridden, override_info_json,
                    status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(visit_id) DO UPDATE SET
                    age_years=excluded.age_years,
                    age_months=excluded.age_months,
                    sex=excluded.sex,
                    pregnant=excluded.pregnant,
                    arrival_mode=excluded.arrival_mode,
                    bp_systolic=excluded.bp_systolic,
                    bp_diastolic=excluded.bp_diastolic,
                    pulse_bpm=excluded.pulse_bpm,
                    temp_c=excluded.temp_c,
                    spo2_pct=excluded.spo2_pct,
                    chief_complaint=excluded.chief_complaint,
                    known_conditions=excluded.known_conditions,
                    current_medications=excluded.current_medications,
                    triage_level=excluded.triage_level,
                    department=excluded.department,
                    confidence=excluded.confidence,
                    emergency_probability=excluded.emergency_probability,
                    unassessable_probability=excluded.unassessable_probability,
                    level_probabilities_json=excluded.level_probabilities_json,
                    red_flags_json=excluded.red_flags_json,
                    red_flags_detail_json=excluded.red_flags_detail_json,
                    red_flag_scores_json=excluded.red_flag_scores_json,
                    fired_rules_json=excluded.fired_rules_json,
                    data_quality_warnings_json=excluded.data_quality_warnings_json,
                    cleaned_vitals_json=excluded.cleaned_vitals_json,
                    ml_explanations_json=excluded.ml_explanations_json,
                    normalized_complaint=excluded.normalized_complaint,
                    ml_suggested_level=excluded.ml_suggested_level,
                    was_escalated_by_rule=excluded.was_escalated_by_rule,
                    inference_ms=excluded.inference_ms,
                    assigned_doctor=excluded.assigned_doctor,
                    overridden=excluded.overridden,
                    override_info_json=excluded.override_info_json,
                    status=excluded.status,
                    updated_at=excluded.updated_at
                """,
                (
                    item["visit_id"],
                    int(item["token_no"]),
                    str(item.get("arrival_ts", "")),
                    int(item.get("age_years", 0)),
                    item.get("age_months"),
                    str(item.get("sex", "M")),
                    str(item.get("pregnant", "")),
                    str(item.get("arrival_mode", "walk-in")),
                    item.get("bp_systolic"),
                    item.get("bp_diastolic"),
                    item.get("pulse_bpm"),
                    item.get("temp_c"),
                    item.get("spo2_pct"),
                    str(item.get("chief_complaint", "")),
                    str(item.get("known_conditions", "")),
                    str(item.get("current_medications", "")),
                    str(item["triage_level"]),
                    str(item.get("department", "")),
                    float(item.get("confidence", 0.0)),
                    float(item.get("emergency_probability", 0.0)),
                    float(item.get("unassessable_probability", 0.0)),
                    json.dumps(item.get("level_probabilities", {})),
                    json.dumps(item.get("red_flags", [])),
                    json.dumps(item.get("red_flags_detail", [])),
                    json.dumps(item.get("red_flag_scores", {})),
                    json.dumps(item.get("fired_rules", [])),
                    json.dumps(item.get("data_quality_warnings", [])),
                    json.dumps(item.get("cleaned_vitals", {})),
                    json.dumps(item.get("ml_explanations", [])),
                    str(item.get("normalized_complaint", "")),
                    str(item.get("ml_suggested_level", "")),
                    1 if item.get("was_escalated_by_rule") else 0,
                    float(item.get("inference_ms", 0.0)),
                    str(item.get("assigned_doctor", "")),
                    1 if item.get("overridden") else 0,
                    json.dumps(item["override_info"]) if item.get("override_info") else None,
                    str(item.get("status", "waiting")),
                    created_at,
                    now,
                ),
            )

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        raw_lvl = row["triage_level"]
        lvl: int | str = int(raw_lvl) if raw_lvl.isdigit() else raw_lvl
        raw_ml = row["ml_suggested_level"]
        ml_lvl: int | str = int(raw_ml) if raw_ml.isdigit() else raw_ml
        return {
            "visit_id": row["visit_id"],
            "token_no": int(row["token_no"]),
            "arrival_ts": row["arrival_ts"],
            "age_years": int(row["age_years"]),
            "age_months": row["age_months"],
            "sex": row["sex"],
            "pregnant": row["pregnant"],
            "arrival_mode": row["arrival_mode"],
            "bp_systolic": row["bp_systolic"],
            "bp_diastolic": row["bp_diastolic"],
            "pulse_bpm": row["pulse_bpm"],
            "temp_c": row["temp_c"],
            "spo2_pct": row["spo2_pct"],
            "chief_complaint": row["chief_complaint"],
            "known_conditions": row["known_conditions"],
            "current_medications": row["current_medications"],
            "triage_level": lvl,
            "department": row["department"],
            "confidence": float(row["confidence"]),
            "emergency_probability": float(row["emergency_probability"]),
            "unassessable_probability": float(row["unassessable_probability"]),
            "level_probabilities": json.loads(row["level_probabilities_json"]),
            "red_flags": json.loads(row["red_flags_json"]),
            "red_flags_detail": json.loads(row["red_flags_detail_json"]),
            "red_flag_scores": json.loads(row["red_flag_scores_json"]),
            "fired_rules": json.loads(row["fired_rules_json"]),
            "data_quality_warnings": json.loads(row["data_quality_warnings_json"]),
            "cleaned_vitals": json.loads(row["cleaned_vitals_json"]),
            "ml_explanations": json.loads(row["ml_explanations_json"]),
            "normalized_complaint": row["normalized_complaint"],
            "ml_suggested_level": ml_lvl,
            "was_escalated_by_rule": bool(row["was_escalated_by_rule"]),
            "inference_ms": float(row["inference_ms"]),
            "assigned_doctor": row["assigned_doctor"],
            "overridden": bool(row["overridden"]),
            "override_info": json.loads(row["override_info_json"]) if row["override_info_json"] else None,
            "status": row["status"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def list_waiting(self, department: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if department:
                rows = conn.execute(
                    "SELECT * FROM queue_visits WHERE status = 'waiting' AND department = ? ORDER BY token_no ASC",
                    (department,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM queue_visits WHERE status = 'waiting' ORDER BY token_no ASC"
                ).fetchall()
        return [self._row_to_dict(r) for r in rows]

    def get_visit(self, visit_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM queue_visits WHERE visit_id = ?", (visit_id,)).fetchone()
        return self._row_to_dict(row) if row is not None else None

    def mark_completed(self, visit_id: str) -> bool:
        now = datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "UPDATE queue_visits SET status = 'completed', updated_at = ? WHERE visit_id = ?",
                (now, visit_id),
            )
            return cur.rowcount > 0

    def assign_doctor(self, visit_id: str, doctor: str) -> bool:
        now = datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "UPDATE queue_visits SET assigned_doctor = ?, updated_at = ? WHERE visit_id = ?",
                (doctor, now, visit_id),
            )
            return cur.rowcount > 0

    def apply_override(self, visit_id: str, entry: dict[str, Any]) -> None:
        now = datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO override_audit_log (
                    timestamp, visit_id, original_level, override_level,
                    original_department, override_department, reason, clinician_name
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry["timestamp"],
                    entry["visit_id"],
                    str(entry["original_level"]),
                    str(entry["override_level"]),
                    entry["original_department"],
                    entry["override_department"],
                    entry["reason"],
                    entry["clinician_name"],
                ),
            )
            conn.execute(
                """
                UPDATE queue_visits
                SET triage_level = ?, department = ?, overridden = 1, override_info_json = ?, updated_at = ?
                WHERE visit_id = ?
                """,
                (
                    str(entry["override_level"]),
                    entry["override_department"],
                    json.dumps(entry),
                    now,
                    visit_id,
                ),
            )

    def list_overrides(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM override_audit_log ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        results: list[dict[str, Any]] = []
        for r in rows:
            raw_orig = r["original_level"]
            raw_ov = r["override_level"]
            results.append({
                "timestamp": r["timestamp"],
                "visit_id": r["visit_id"],
                "original_level": int(raw_orig) if raw_orig.isdigit() else raw_orig,
                "override_level": int(raw_ov) if raw_ov.isdigit() else raw_ov,
                "original_department": r["original_department"],
                "override_department": r["override_department"],
                "reason": r["reason"],
                "clinician_name": r["clinician_name"],
            })
        return results
