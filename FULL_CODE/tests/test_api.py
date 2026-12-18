"""Tests for FastAPI endpoints, SQLite persistence, clinician auth, SSE, explainability, and voice/chat."""
from __future__ import annotations

from fastapi.testclient import TestClient
import pytest

from FULL_CODE.app.assistant import detect_language, extract_intake_hints
from FULL_CODE.app.main import app
from FULL_CODE.app.providers import generate_grounded_reply, get_provider_status
from FULL_CODE.app.service import extract_red_flag_evidence, priority_sort_key
from FULL_CODE.src.config import CLINICIAN_PIN, MODELS_DIR


def test_core_service_logic_without_web_framework():
    """Verify core service helpers and multilingual parsers run independently of FastAPI."""
    items = [
        {"visit_id": "V3", "triage_level": 4, "token_no": 1},
        {"visit_id": "V2", "triage_level": "ABSTAIN", "token_no": 3},
        {"visit_id": "V1", "triage_level": 1, "token_no": 5},
    ]
    ordered = sorted(items, key=priority_sort_key)
    assert [i["visit_id"] for i in ordered] == ["V1", "V2", "V3"]

    # Same-level tie-breaking prefers rule escalation, higher P(Emergency), and ambulance/vulnerability
    same_lvl = [
        {"visit_id": "T1", "triage_level": 2, "token_no": 1, "emergency_probability": 0.62, "was_escalated_by_rule": False},
        {"visit_id": "T2", "triage_level": 2, "token_no": 2, "emergency_probability": 0.91, "was_escalated_by_rule": True, "arrival_mode": "ambulance-referred"},
        {"visit_id": "T3", "triage_level": 2, "token_no": 3, "emergency_probability": 0.78, "was_escalated_by_rule": False},
    ]
    assert [i["visit_id"] for i in sorted(same_lvl, key=priority_sort_key)] == ["T2", "T3", "T1"]

    evidence = extract_red_flag_evidence("RF_HIGH_FEVER_INFANT", "bachchi garam hai", {"temp_c": 38.6})
    assert "38.6" in evidence

    assert detect_language("seene mein dard aur saans phool rahi hai") == "hi-IN"
    assert detect_language("सीने में दर्द") == "hi-IN"
    assert detect_language("நெஞ்சு வலி") == "ta-IN"
    assert detect_language("ఛాతీ నొప్పి") == "te-IN"
    assert detect_language("বুকে ব্যথা") == "bn-IN"
    assert detect_language("ಎದೆ ನೋವು") == "kn-IN"
    assert detect_language("നെഞ്ച് വേദന") == "ml-IN"
    assert detect_language("છાતીમાં દુખાવો") == "gu-IN"
    assert detect_language("ਛਾਤੀ ਵਿੱਚ ਦਰਦ") == "pa-IN"
    assert detect_language("سینے میں درد") == "ur-IN"
    assert detect_language("chest pain for 2 hours") == "en-IN"

    hints = extract_intake_hints("68 years male ambulance BP 100 over 64 pulse 112 spo2 88 temp 101.6 diabetes")
    assert hints["age_years"] == 68
    assert hints["sex"] == "M"
    assert hints["arrival_mode"] == "ambulance-referred"
    assert hints["bp_systolic"] == 100.0 and hints["bp_diastolic"] == 64.0
    assert hints["pulse_bpm"] == 112.0
    assert hints["spo2_pct"] == 88.0
    assert hints["temp_c"] == 101.6
    assert "diabetes" in hints["known_conditions"]


def test_fallback_mode_metrics_triage_and_queue():
    """Verify /metrics, /triage, /triage/concurrent, /queue, and /assistant/chat work without data/ or model bundle."""
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] in {"ok", "rules_fallback"}

        metrics = client.get("/metrics")
        assert metrics.status_code == 200
        mj = metrics.json()
        assert (mj.get("validation_metrics") or mj.get("documented_benchmark"))["primary_score"] > 0.8

        q = client.get("/queue?mode=priority")
        assert q.status_code == 200
        assert q.json()["count"] >= 6

        triage = client.post("/triage", json={
            "age_years": 68,
            "sex": "M",
            "arrival_mode": "brought by family",
            "bp_systolic": 100,
            "bp_diastolic": 64,
            "pulse_bpm": 106,
            "temp_c": 36.6,
            "spo2_pct": 96,
            "chief_complaint": "subah se pet mein gas aur ghabrahat ho rahi hai, pasina aa raha hai",
            "known_conditions": "sugar; HTN",
            "current_medications": "Glucochand 500",
            "add_to_queue": False,
        })
        assert triage.status_code == 200
        tb = triage.json()
        assert tb["triage_level"] in {1, 2}
        assert tb["department"] == "Emergency/Casualty"
        assert tb["inference_ms"] < 200.0

        abstain = client.post("/triage", json={
            "age_years": 41,
            "sex": "F",
            "bp_systolic": 0,
            "bp_diastolic": 0,
            "spo2_pct": 99,
            "chief_complaint": "doctor ko dikhana hai",
            "add_to_queue": False,
        })
        assert abstain.status_code == 200
        assert abstain.json()["triage_level"] == "ABSTAIN"

        chat_m = client.post("/assistant/chat", json={"message": "Show validation metrics"})
        assert chat_m.status_code == 200
        assert "Emergency Recall" in chat_m.json()["reply"]

        # Protected actions must enforce clinician PIN auth & strict input validation even in fallback mode
        assert client.post("/override", json={"visit_id": "OPD-DEMO-001", "override_level": "1", "reason": "No auth"}).status_code == 401
        assert client.post("/queue/seed").status_code == 401
        assert client.post("/triage", json={"age_years": 30, "sex": "INVALID"}).status_code == 422
        allowed = client.get("/health", headers={"Origin": "http://127.0.0.1:8000"})
        assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:8000"
        vercel_allowed = client.get("/health", headers={"Origin": "https://triageguard1.vercel.app"})
        assert vercel_allowed.headers.get("access-control-allow-origin") == "https://triageguard1.vercel.app"
        blocked = client.get("/health", headers={"Origin": "https://evil.example.com"})
        assert "access-control-allow-origin" not in blocked.headers


def test_api_endpoints_auth_persistence_and_voice_assistant():
    if not (MODELS_DIR / "triage_bundle.joblib").exists():
        pytest.skip("Model bundle not trained yet")

    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["model_loaded"] is True

        # PWA manifest, service worker & favicon icons served cleanly
        assert client.get("/manifest.webmanifest").status_code == 200
        assert client.get("/sw.js").status_code == 200
        assert client.get("/favicon.ico").status_code == 200
        assert client.get("/icon-192.png").status_code == 200

        # Triage intake with ML word/vital explainability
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
        assert isinstance(body["ml_explanations"], list)
        assert body["inference_ms"] < 200.0
        visit_id = body["visit_id"]

        # Protected clinical actions reject missing/invalid clinician token (401)
        unauth_ov = client.post("/override", json={
            "visit_id": visit_id,
            "override_level": "1",
            "reason": "Unauthenticated attempt",
        })
        assert unauth_ov.status_code == 401

        bad_login = client.post("/auth/login", json={"pin": "wrong-pin"})
        assert bad_login.status_code == 401

        login = client.post("/auth/login", json={"pin": CLINICIAN_PIN, "clinician_name": "Nurse Priya"})
        assert login.status_code == 200
        auth_headers = {"X-Clinician-Token": login.json()["token"]}

        # Authenticated doctor bay assignment + re-triage + override + completion
        assign = client.post(
            f"/queue/{visit_id}/assign",
            json={"assigned_doctor": "Doctor 1"},
            headers=auth_headers,
        )
        assert assign.status_code == 200
        assert assign.json()["assigned_doctor"] == "Doctor 1"

        retriage = client.post(
            f"/queue/{visit_id}/retriage",
            json={"spo2_pct": 82.0},
            headers=auth_headers,
        )
        assert retriage.status_code == 200
        assert retriage.json()["triage_level"] == 1
        assert retriage.json()["department"] == "Emergency/Casualty"

        ov = client.post(
            "/override",
            json={
                "visit_id": visit_id,
                "override_level": "2",
                "reason": "Stabilized on oxygen, routing Level 2",
            },
            headers=auth_headers,
        )
        assert ov.status_code == 200
        assert ov.json()["override"]["clinician_name"] == "Duty Triage Nurse"

        # Queue filtering, SLA fields, and SSE stream
        q = client.get("/queue?mode=priority&department=Emergency%2FCasualty")
        assert q.status_code == 200
        assert q.json()["count"] >= 1
        assert "sla_breached" in q.json()["queue"][0]
        assert "wait_minutes" in q.json()["queue"][0]

        sse = client.get("/queue/stream?once=true")
        assert sse.status_code == 200
        assert "queue_version" in sse.text

        done = client.post(f"/queue/{visit_id}/complete", headers=auth_headers)
        assert done.status_code == 200

        # Batch triage endpoint
        batch = client.post("/triage/batch", json={
            "visits": [
                {"age_years": 32, "sex": "F", "chief_complaint": "mild cold x2d", "spo2_pct": 99},
                {"age_years": 62, "sex": "M", "chief_complaint": "saans nahi aa rahi", "spo2_pct": 83},
            ],
            "add_to_queue": False,
        })
        assert batch.status_code == 200
        assert batch.json()["count"] == 2

        # 3-way simultaneous arrival resolver (orders critical ahead of walk-in & handles bay bottleneck)
        concurrent = client.post("/triage/concurrent", json={
            "visits": [
                {"age_years": 26, "sex": "M", "arrival_mode": "walk-in", "spo2_pct": 99, "pulse_bpm": 80, "bp_systolic": 120, "bp_diastolic": 80, "temp_c": 36.8, "chief_complaint": "mild finger cut"},
                {"age_years": 65, "sex": "M", "arrival_mode": "brought by family", "spo2_pct": 95, "pulse_bpm": 110, "bp_systolic": 98, "bp_diastolic": 62, "temp_c": 36.7, "chief_complaint": "chest pressure and sweating"},
                {"age_years": 48, "sex": "F", "arrival_mode": "ambulance-referred", "spo2_pct": 81, "pulse_bpm": 136, "bp_systolic": 78, "bp_diastolic": 50, "temp_c": 36.4, "chief_complaint": "severe respiratory distress gasping"},
            ],
            "available_bays": ["Doctor 1"],
            "add_to_queue": False,
        })
        assert concurrent.status_code == 200
        cj = concurrent.json()
        assert cj["total_received"] == 3
        assert cj["overflow_count"] == 2
        assert cj["reordered"] is True
        assert cj["dispatches"][0]["submission_slot"] == 3
        assert cj["dispatches"][0]["assigned_bay"] == "Doctor 1"
        assert cj["dispatches"][1]["queued_overflow"] is True
        assert len(cj["dispatches"][0]["tie_break_reason"]) > 5

        # Input validation & CORS security
        assert client.post("/triage", json={"age_years": 30, "sex": "INVALID"}).status_code == 422
        assert client.post("/triage", json={"age_years": 30, "chief_complaint": "x" * 1001}).status_code == 422

        allowed = client.get("/health", headers={"Origin": "http://127.0.0.1:8000"})
        assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:8000"
        vercel_allowed = client.get("/health", headers={"Origin": "https://triageguard1.vercel.app"})
        assert vercel_allowed.headers.get("access-control-allow-origin") == "https://triageguard1.vercel.app"
        blocked = client.get("/health", headers={"Origin": "https://evil.example.com"})
        assert "access-control-allow-origin" not in blocked.headers

        # Multilingual voice/chat & parse-intake endpoints
        chat_en = client.post("/assistant/chat", json={"message": "68 years male chest pain and sweating, spo2 88"})
        assert chat_en.status_code == 200
        assert chat_en.json()["triage_preview"]["triage_level"] in {1, 2}

        for lang_code in ("hi-IN", "ta-IN", "te-IN", "mr-IN", "bn-IN", "kn-IN", "ml-IN", "gu-IN", "pa-IN", "ur-IN"):
            r_lang = client.post("/assistant/chat", json={"message": "When does ABSTAIN trigger?", "language": lang_code})
            assert r_lang.status_code == 200
            assert r_lang.json()["language"] == lang_code
            assert len(r_lang.json()["reply"]) > 10

        parsed = client.post("/assistant/parse-intake", json={"message": "54 year old female BP 90/60 spo2 91"})
        assert parsed.status_code == 200
        assert parsed.json()["hints"]["age_years"] == 54
        assert parsed.json()["hints"]["sex"] == "F"
        assert parsed.json()["hints"]["spo2_pct"] == 91.0

        # Provider status & transcription fallback (no real API keys required offline)
        prov = client.get("/assistant/providers")
        assert prov.status_code == 200
        pj = prov.json()
        assert pj["active_llm"] in {"offline", "groq", "nvidia", "gemini"}
        assert "configured" in pj

        reply_txt, used_prov = generate_grounded_reply("test", "facts", "en-IN", preferred_provider="offline")
        assert reply_txt is None and used_prov == "offline"

        if not get_provider_status()["stt_available"]:
            tr_unavail = client.post(
                "/assistant/transcribe",
                files={"file": ("voice.webm", b"fake-audio-bytes", "audio/webm")},
                data={"language": "hi-IN"},
            )
            assert tr_unavail.status_code == 503
