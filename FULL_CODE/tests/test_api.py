"""Tests for FastAPI endpoints, security/CORS validation, and core service logic."""
from __future__ import annotations

from fastapi.testclient import TestClient

from FULL_CODE.app.assistant import detect_language, extract_intake_hints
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

    assert detect_language("seene mein dard aur saans phool rahi hai") == "hi-IN"
    assert detect_language("सीने में दर्द") == "hi-IN"
    assert detect_language("chest pain for 2 hours") == "en-IN"

    hints = extract_intake_hints("68 years male BP 100/64 pulse 112 spo2 88 temp 101.6")
    assert hints["age_years"] == 68
    assert hints["sex"] == "M"
    assert hints["bp_systolic"] == 100.0 and hints["bp_diastolic"] == 64.0
    assert hints["pulse_bpm"] == 112.0
    assert hints["spo2_pct"] == 88.0
    assert hints["temp_c"] == 101.6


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

        # Multilingual voice & chat assistant queries
        chat_en = client.post("/assistant/chat", json={"message": "68 years male chest pain and sweating, spo2 88"})
        assert chat_en.status_code == 200
        ce = chat_en.json()
        assert ce["intent"] == "symptom_triage"
        assert ce["triage_preview"]["triage_level"] in {1, 2}

        chat_hi = client.post("/assistant/chat", json={"message": "seene mein dard aur saans phool rahi hai"})
        assert chat_hi.status_code == 200
        assert chat_hi.json()["language"] == "hi-IN"
        assert chat_hi.json()["intent"] == "symptom_triage"

        chat_q = client.post("/assistant/chat", json={"message": "How many patients are waiting in queue?"})
        assert chat_q.status_code == 200
        assert chat_q.json()["intent"] == "queue_status"

        chat_m = client.post("/assistant/chat", json={"message": "Show validation metrics and recall"})
        assert chat_m.status_code == 200
        assert chat_m.json()["intent"] == "metrics"

        chat_rf = client.post("/assistant/chat", json={"message": "When does ABSTAIN trigger?"})
        assert chat_rf.status_code == 200
        assert chat_rf.json()["intent"] == "abstain_rule"

        bad_chat = client.post("/assistant/chat", json={"message": "", "language": "xx"})
        assert bad_chat.status_code == 422
