"""Tests for FastAPI endpoints, security/CORS validation, and core service logic."""
from __future__ import annotations

from fastapi.testclient import TestClient

from FULL_CODE.app.main import app
from FULL_CODE.app.service import extract_red_flag_evidence, priority_sort_key


def test_core_service_logic_without_web_framework():
    """Verify core service helpers run independently of FastAPI."""
    items = [
        {"visit_id": "V3", "triage_level": 4, "token_no": 1},
        {"visit_id": "V2", "triage_level": "ABSTAIN", "token_no": 3},
        {"visit_id": "V1", "triage_level": 1, "token_no": 5},
    ]
    ordered = sorted(items, key=priority_sort_key)
    assert [i["visit_id"] for i in ordered] == ["V1", "V2", "V3"]

    evidence = extract_red_flag_evidence("RF_HIGH_FEVER_INFANT", "bachchi garam hai", {"temp_c": 38.6})
    assert "38.6" in evidence


def test_api_endpoints_and_input_validation():
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["model_loaded"] is True

        resp = client.post("/triage", json={
            "age_years": 65,
            "sex": "M",
            "arrival_mode": "brought by family",
            "bp_systolic": 115,
            "bp_diastolic": 75,
            "pulse_bpm": 100,
            "temp_c": 36.9,
            "spo2_pct": 96,
            "chief_complaint": "slight gas problem and uneasiness with sweating",
            "known_conditions": "sugar ki bimari",
            "current_medications": "metformin",
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["triage_level"] in {1, 2, 3, 4, 5, "ABSTAIN"}
        assert "disclaimer" in body
        assert body["inference_ms"] < 200.0

        ov = client.post("/override", json={
            "visit_id": body["visit_id"],
            "override_level": "1",
            "reason": "Visible diaphoresis on nurse exam",
        })
        assert ov.status_code == 200
        assert ov.json()["status"] == "recorded"

        q = client.get("/queue?mode=priority")
        assert q.status_code == 200
        assert q.json()["count"] >= 1

        # Reject invalid enum values and oversized inputs
        bad_sex = client.post("/triage", json={"age_years": 30, "sex": "INVALID"})
        assert bad_sex.status_code == 422

        bad_len = client.post("/triage", json={"age_years": 30, "chief_complaint": "x" * 1001})
        assert bad_len.status_code == 422

        bad_ov = client.post("/override", json={
            "visit_id": body["visit_id"],
            "override_level": "99",
            "reason": "Invalid level",
        })
        assert bad_ov.status_code == 422

        # CORS allows configured local origin and denies untrusted origin
        allowed = client.get("/health", headers={"Origin": "http://127.0.0.1:8000"})
        assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:8000"

        blocked = client.get("/health", headers={"Origin": "https://evil.example.com"})
        assert "access-control-allow-origin" not in blocked.headers
