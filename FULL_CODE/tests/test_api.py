"""Tests for FastAPI endpoints (/health, /triage, /metrics, /queue, /override)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from FULL_CODE.app.main import app


def test_api_endpoints():
    with TestClient(app) as client:
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["model_loaded"] is True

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
