"""
HC-01: OPD Triage Assistant - FastAPI Backend with SQLite Persistence
Endpoints:
  POST /api/triage   -> 4-stage triage assessment + SQLite persistence + queue re-rank
  GET  /api/queue    -> Ranked OPD queue (FCFS vs Triage wait times) + Nurse Escalation Desk
  POST /api/reset    -> Reset SQLite DB & re-seed 12 realistic waiting walk-in patients
  GET  /api/metrics  -> Live KPI metrics for OPD Command Center
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from triage_engine import PatientInput, TriageEngine, TriageResult


DB_PATH = Path(__file__).resolve().parent / "opd_triage.db"
engine = TriageEngine()


# 12 realistic mild walk-in patients (ESI 4-5) queued ahead on OPD startup
SEED_PATIENTS: List[Dict[str, Any]] = [
    {
        "patient_name": "Ramesh Kumar",
        "age": 31,
        "sex": "M",
        "systolic_bp": 122,
        "diastolic_bp": 78,
        "pulse": 80,
        "temp_c": 38.0,
        "spo2": 99,
        "complaint": "halka bukhar aur khansi since 2 days",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Sunita Devi",
        "age": 27,
        "sex": "F",
        "systolic_bp": 114,
        "diastolic_bp": 74,
        "pulse": 76,
        "temp_c": 36.9,
        "spo2": 99,
        "complaint": "minor ankle sprain moch while walking",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Mohit Verma",
        "age": 22,
        "sex": "M",
        "systolic_bp": 118,
        "diastolic_bp": 76,
        "pulse": 74,
        "temp_c": 37.2,
        "spo2": 99,
        "complaint": "sardi aur zukam with mild sore throat",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Kavita Sharma",
        "age": 38,
        "sex": "F",
        "systolic_bp": 124,
        "diastolic_bp": 80,
        "pulse": 84,
        "temp_c": 38.2,
        "spo2": 98,
        "complaint": "bukhar and body ache badan dard",
        "known_conditions": "",
        "medications": "paracetamol",
    },
    {
        "patient_name": "Arjun Yadav",
        "age": 45,
        "sex": "M",
        "systolic_bp": 126,
        "diastolic_bp": 82,
        "pulse": 78,
        "temp_c": 36.8,
        "spo2": 99,
        "complaint": "routine follow up for BP medicine refill",
        "known_conditions": "hypertension",
        "medications": "amlodipine",
    },
    {
        "patient_name": "Pooja Patel",
        "age": 19,
        "sex": "F",
        "systolic_bp": 110,
        "diastolic_bp": 70,
        "pulse": 82,
        "temp_c": 37.9,
        "spo2": 99,
        "complaint": "gale mein dard and mild cough",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Suresh Nair",
        "age": 52,
        "sex": "M",
        "systolic_bp": 128,
        "diastolic_bp": 80,
        "pulse": 75,
        "temp_c": 36.7,
        "spo2": 98,
        "complaint": "minor skin rash khujli on forearm",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Meena Kumari",
        "age": 34,
        "sex": "F",
        "systolic_bp": 116,
        "diastolic_bp": 74,
        "pulse": 86,
        "temp_c": 38.1,
        "spo2": 99,
        "complaint": "mild fever and headache sir dard",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Deepak Joshi",
        "age": 29,
        "sex": "M",
        "systolic_bp": 120,
        "diastolic_bp": 78,
        "pulse": 72,
        "temp_c": 36.8,
        "spo2": 99,
        "complaint": "dressing change for minor finger cut",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Anjali Gupta",
        "age": 41,
        "sex": "F",
        "systolic_bp": 122,
        "diastolic_bp": 76,
        "pulse": 79,
        "temp_c": 37.0,
        "spo2": 99,
        "complaint": "acidity and mild weakness kamzori",
        "known_conditions": "",
        "medications": "antacid",
    },
    {
        "patient_name": "Vikram Singh",
        "age": 25,
        "sex": "M",
        "systolic_bp": 118,
        "diastolic_bp": 74,
        "pulse": 80,
        "temp_c": 38.0,
        "spo2": 98,
        "complaint": "cold and runny nose naak behna",
        "known_conditions": "",
        "medications": "",
    },
    {
        "patient_name": "Rekha Mishra",
        "age": 36,
        "sex": "F",
        "systolic_bp": 116,
        "diastolic_bp": 76,
        "pulse": 77,
        "temp_c": 36.9,
        "spo2": 99,
        "complaint": "kamar dard mild back pain since yesterday",
        "known_conditions": "",
        "medications": "",
    },
]


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS queue_patients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                arrival_order INTEGER NOT NULL,
                patient_name TEXT NOT NULL,
                age INTEGER,
                sex TEXT,
                systolic_bp REAL,
                diastolic_bp REAL,
                pulse REAL,
                temp_c REAL,
                spo2 REAL,
                complaint TEXT NOT NULL,
                known_conditions TEXT,
                medications TEXT,
                esi_level INTEGER NOT NULL,
                esi_label TEXT NOT NULL,
                department TEXT NOT NULL,
                override_triggered INTEGER NOT NULL DEFAULT 0,
                override_rules_json TEXT NOT NULL DEFAULT '[]',
                sanitizer_warnings_json TEXT NOT NULL DEFAULT '[]',
                detected_red_flags_json TEXT NOT NULL DEFAULT '[]',
                asymmetric_escalation INTEGER NOT NULL DEFAULT 0,
                asymmetric_risk_score REAL NOT NULL DEFAULT 0.0,
                latency_ms REAL NOT NULL DEFAULT 0.0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS nurse_escalations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_name TEXT NOT NULL,
                age INTEGER,
                sex TEXT,
                systolic_bp REAL,
                diastolic_bp REAL,
                pulse REAL,
                temp_c REAL,
                spo2 REAL,
                complaint TEXT NOT NULL,
                message TEXT NOT NULL,
                sanitizer_warnings_json TEXT NOT NULL DEFAULT '[]',
                abstention_reasons_json TEXT NOT NULL DEFAULT '[]',
                latency_ms REAL NOT NULL DEFAULT 0.0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        conn.commit()


def _insert_triaged_patient(
    conn: sqlite3.Connection,
    patient: PatientInput,
    result: TriageResult,
    arrival_order: int,
) -> int:
    now_iso = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO queue_patients (
            arrival_order, patient_name, age, sex,
            systolic_bp, diastolic_bp, pulse, temp_c, spo2,
            complaint, known_conditions, medications,
            esi_level, esi_label, department,
            override_triggered, override_rules_json,
            sanitizer_warnings_json, detected_red_flags_json,
            asymmetric_escalation, asymmetric_risk_score,
            latency_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            arrival_order,
            patient.patient_name.strip(),
            patient.age,
            patient.sex or "Unknown",
            patient.systolic_bp,
            patient.diastolic_bp,
            patient.pulse,
            patient.temp_c,
            patient.spo2,
            patient.complaint.strip(),
            (patient.known_conditions or "").strip(),
            (patient.medications or "").strip(),
            int(result.esi_level or 5),
            result.esi_label,
            result.department,
            1 if result.override_triggered else 0,
            json.dumps(result.override_rules),
            json.dumps(result.sanitizer_warnings),
            json.dumps(result.detected_red_flags),
            1 if result.asymmetric_escalation else 0,
            float(result.asymmetric_risk_score),
            float(result.latency_ms),
            now_iso,
        ),
    )
    return int(cur.lastrowid)


def _insert_abstention(
    conn: sqlite3.Connection,
    patient: PatientInput,
    result: TriageResult,
) -> int:
    now_iso = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT INTO nurse_escalations (
            patient_name, age, sex,
            systolic_bp, diastolic_bp, pulse, temp_c, spo2,
            complaint, message, sanitizer_warnings_json,
            abstention_reasons_json, latency_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            patient.patient_name.strip(),
            patient.age,
            patient.sex or "Unknown",
            patient.systolic_bp,
            patient.diastolic_bp,
            patient.pulse,
            patient.temp_c,
            patient.spo2,
            patient.complaint.strip(),
            result.message,
            json.dumps(result.sanitizer_warnings),
            json.dumps(result.abstention_reasons),
            float(result.latency_ms),
            now_iso,
        ),
    )
    return int(cur.lastrowid)


def seed_demo_data(force: bool = False) -> None:
    with get_conn() as conn:
        if force:
            conn.execute("DELETE FROM queue_patients")
            conn.execute("DELETE FROM nurse_escalations")
            conn.execute("DELETE FROM app_state")
            conn.commit()

        count = conn.execute("SELECT COUNT(*) FROM queue_patients").fetchone()[0]
        if count == 0:
            for idx, p_data in enumerate(SEED_PATIENTS, start=1):
                patient = PatientInput(**p_data)
                result = engine.assess(patient)
                _insert_triaged_patient(conn, patient, result, arrival_order=idx)

            conn.execute(
                "INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)",
                ("last_triage_latency_ms", "1.2"),
            )
            conn.commit()


def _calc_wait_mins(position_1_indexed: int) -> int:
    num_doctors = int(engine.queue_cfg.get("num_doctors", 2))
    mins_per_consult = int(engine.queue_cfg.get("minutes_per_consultation", 10))
    return round(((position_1_indexed - 1) / max(1, num_doctors)) * mins_per_consult)


def build_ranked_queue() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM queue_patients
            ORDER BY esi_level ASC, arrival_order ASC
            """
        ).fetchall()

        # Map id -> FCFS position (sorted by arrival_order ASC)
        fcfs_rows = conn.execute(
            "SELECT id FROM queue_patients ORDER BY arrival_order ASC"
        ).fetchall()
        fcfs_pos_map = {row["id"]: idx for idx, row in enumerate(fcfs_rows, start=1)}

    ranked: List[Dict[str, Any]] = []
    for triage_rank, row in enumerate(rows, start=1):
        fcfs_pos = fcfs_pos_map.get(row["id"], row["arrival_order"])
        fcfs_wait = _calc_wait_mins(fcfs_pos)
        triage_wait = _calc_wait_mins(triage_rank)
        wait_saved = fcfs_wait - triage_wait

        ranked.append(
            {
                "id": row["id"],
                "triage_rank": triage_rank,
                "fcfs_position": fcfs_pos,
                "arrival_order": row["arrival_order"],
                "patient_name": row["patient_name"],
                "age": row["age"],
                "sex": row["sex"],
                "systolic_bp": row["systolic_bp"],
                "diastolic_bp": row["diastolic_bp"],
                "pulse": row["pulse"],
                "temp_c": row["temp_c"],
                "spo2": row["spo2"],
                "complaint": row["complaint"],
                "known_conditions": row["known_conditions"],
                "medications": row["medications"],
                "esi_level": row["esi_level"],
                "esi_label": row["esi_label"],
                "department": row["department"],
                "override_triggered": bool(row["override_triggered"]),
                "override_rules": json.loads(row["override_rules_json"]),
                "sanitizer_warnings": json.loads(row["sanitizer_warnings_json"]),
                "detected_red_flags": json.loads(row["detected_red_flags_json"]),
                "asymmetric_escalation": bool(row["asymmetric_escalation"]),
                "asymmetric_risk_score": row["asymmetric_risk_score"],
                "fcfs_wait_mins": fcfs_wait,
                "triage_wait_mins": triage_wait,
                "wait_time_saved_mins": wait_saved,
                "latency_ms": row["latency_ms"],
                "created_at": row["created_at"],
            }
        )
    return ranked


def get_nurse_escalations() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM nurse_escalations ORDER BY id DESC"
        ).fetchall()
    return [
        {
            "id": row["id"],
            "patient_name": row["patient_name"],
            "age": row["age"],
            "sex": row["sex"],
            "systolic_bp": row["systolic_bp"],
            "diastolic_bp": row["diastolic_bp"],
            "pulse": row["pulse"],
            "temp_c": row["temp_c"],
            "spo2": row["spo2"],
            "complaint": row["complaint"],
            "message": row["message"],
            "sanitizer_warnings": json.loads(row["sanitizer_warnings_json"]),
            "abstention_reasons": json.loads(row["abstention_reasons_json"]),
            "latency_ms": row["latency_ms"],
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def compute_metrics(
    ranked_queue: Optional[List[Dict[str, Any]]] = None,
    escalations: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    if ranked_queue is None:
        ranked_queue = build_ranked_queue()
    if escalations is None:
        escalations = get_nurse_escalations()

    emergencies = [p for p in ranked_queue if p["esi_level"] <= 2]
    avg_reduction = (
        round(
            sum(p["wait_time_saved_mins"] for p in emergencies) / len(emergencies), 1
        )
        if emergencies
        else 0.0
    )

    esi_breakdown = {str(lvl): 0 for lvl in range(1, 6)}
    for p in ranked_queue:
        key = str(p["esi_level"])
        esi_breakdown[key] = esi_breakdown.get(key, 0) + 1

    with get_conn() as conn:
        row = conn.execute(
            "SELECT value FROM app_state WHERE key = 'last_triage_latency_ms'"
        ).fetchone()
    last_latency = float(row["value"]) if row else 1.2

    return {
        "active_waiting_patients": len(ranked_queue),
        "emergencies_prioritized": len(emergencies),
        "nurse_escalations_count": len(escalations),
        "avg_emergency_wait_reduction_mins": avg_reduction,
        "last_triage_latency_ms": round(last_latency, 2),
        "num_doctors": int(engine.queue_cfg.get("num_doctors", 2)),
        "minutes_per_consultation": int(engine.queue_cfg.get("minutes_per_consultation", 10)),
        "esi_breakdown": esi_breakdown,
    }


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    seed_demo_data(force=False)
    yield


app = FastAPI(
    title="HC-01: OPD Triage Assistant API",
    description="Zero-external-API local-first OPD triage backend with deterministic overrides, 20x asymmetric NLP scorer, and abstention.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> Dict[str, str]:
    return {"status": "ok", "service": "opd-triage-assistant"}


@app.post("/api/triage")
def triage_patient(patient: PatientInput) -> Dict[str, Any]:
    result = engine.assess(patient)

    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)",
            ("last_triage_latency_ms", str(result.latency_ms)),
        )
        inserted_id: Optional[int] = None
        if result.status == "ABSTAIN":
            _insert_abstention(conn, patient, result)
        else:
            max_order_row = conn.execute(
                "SELECT COALESCE(MAX(arrival_order), 0) AS max_order FROM queue_patients"
            ).fetchone()
            next_order = int(max_order_row["max_order"]) + 1
            inserted_id = _insert_triaged_patient(conn, patient, result, next_order)
        conn.commit()

    ranked_queue = build_ranked_queue()
    escalations = get_nurse_escalations()
    metrics = compute_metrics(ranked_queue, escalations)

    queue_entry = (
        next((item for item in ranked_queue if item["id"] == inserted_id), None)
        if inserted_id is not None
        else None
    )

    return {
        "assessment": result.model_dump(),
        "queue_entry": queue_entry,
        "queue": ranked_queue,
        "nurse_escalations": escalations,
        "metrics": metrics,
    }


@app.get("/api/queue")
def get_queue() -> Dict[str, Any]:
    ranked_queue = build_ranked_queue()
    escalations = get_nurse_escalations()
    metrics = compute_metrics(ranked_queue, escalations)
    return {
        "queue": ranked_queue,
        "nurse_escalations": escalations,
        "metrics": metrics,
    }


@app.post("/api/reset")
def reset_demo_queue() -> Dict[str, Any]:
    seed_demo_data(force=True)
    ranked_queue = build_ranked_queue()
    escalations = get_nurse_escalations()
    metrics = compute_metrics(ranked_queue, escalations)
    return {
        "status": "reset_complete",
        "queue": ranked_queue,
        "nurse_escalations": escalations,
        "metrics": metrics,
    }


@app.get("/api/metrics")
def get_metrics() -> Dict[str, Any]:
    return compute_metrics()
