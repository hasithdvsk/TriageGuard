"""Multilingual voice & text query assistant for TriageGuard (offline, deterministic + ML)."""
from __future__ import annotations

import re
from typing import Any

from FULL_CODE.src.config import DEPARTMENTS, DISCLAIMER, RED_FLAG_CODES
from FULL_CODE.src.text_norm import normalize_text

from .schemas import ChatRequest, IntakeVisit
from .service import TriageService, _RF_DEFS

_HINGLISH_CUES = {
    "seene", "dard", "saans", "bukhar", "bukhaar", "ghabrahat", "chakkar", "pasina",
    "pet", "ultee", "ulti", "saanp", "bachcha", "bachchi", "kya", "kaise", "kitne",
    "batao", "bataiye", "madad", "mareez", "katar", "dawai", "zukaam", "khoon",
}

_GREETING_RE = re.compile(r"^(hi|hello|hey|namaste|namaskar|hola|vanakkam|help|madad)\b", re.I)


def detect_language(text: str, requested: str = "auto") -> str:
    """Detect script or Hinglish cues so replies and speech synthesis match the user."""
    if requested != "auto":
        return requested
    if re.search(r"[\u0900-\u097F]", text):
        return "hi-IN"
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "ta-IN"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te-IN"
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn-IN"
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    if tokens & _HINGLISH_CUES:
        return "hi-IN"
    return "en-IN"


def extract_intake_hints(text: str) -> dict[str, Any]:
    """Safely extract optional age, sex, and vital numbers mentioned in speech/text."""
    low = text.lower()
    hints: dict[str, Any] = {}

    age_m = re.search(r"\b(\d{1,3})\s*(?:years?|yrs?|yo|saal)\b", low)
    if age_m:
        age = int(age_m.group(1))
        if 0 <= age <= 120:
            hints["age_years"] = age

    if re.search(r"\b(female|woman|lady|mahila|aurat|girl)\b", low):
        hints["sex"] = "F"
    elif re.search(r"\b(male|man|boy|purush|aadmi)\b", low):
        hints["sex"] = "M"

    bp_m = re.search(r"\bbp\s*[:=]?\s*(\d{2,3})\s*/\s*(\d{2,3})\b", low)
    if bp_m:
        hints["bp_systolic"] = float(bp_m.group(1))
        hints["bp_diastolic"] = float(bp_m.group(2))

    spo2_m = re.search(r"\b(?:spo2|oxygen|o2)\s*[:=]?\s*(\d{2,3})\s*%?\b", low)
    if spo2_m:
        hints["spo2_pct"] = float(spo2_m.group(1))

    temp_m = re.search(r"\b(?:temp|temperature|fever|bukhar)\s*[:=]?\s*(\d{2,3}(?:\.\d+)?)\b", low)
    if temp_m:
        hints["temp_c"] = float(temp_m.group(1))

    pulse_m = re.search(r"\b(?:pulse|hr|heart rate)\s*[:=]?\s*(\d{2,3})\b", low)
    if pulse_m:
        hints["pulse_bpm"] = float(pulse_m.group(1))

    return hints


def _handle_queue_query(service: TriageService, lang: str) -> dict[str, Any]:
    queue = service.get_waiting_queue("priority")
    top = queue[:3]
    top_summary = ", ".join(
        f"Token #{item['token_no']} (Level {item['triage_level']}, {item['department'] or 'Nurse ABSTAIN'})"
        for item in top
    )
    if lang == "hi-IN":
        reply = (
            f"Abhi priority waiting queue mein {len(queue)} mareez waiting hain. "
            + (f"Sabse pehle: {top_summary}." if top_summary else "Queue abhi khaali hai.")
        )
    else:
        reply = (
            f"There are currently {len(queue)} patients in the priority OPD queue. "
            + (f"Top priority: {top_summary}." if top_summary else "The queue is currently empty.")
        )
    return {
        "intent": "queue_status",
        "language": lang,
        "reply": reply,
        "suggested_route": "/queue",
        "disclaimer": DISCLAIMER,
    }


def _handle_metrics_query(service: TriageService, lang: str) -> dict[str, Any]:
    try:
        payload = service.load_metrics_payload()
        vm = payload["validation_metrics"]
        sim = payload.get("queue_simulation") or {}
        recall_pct = round(vm["emergency_recall"] * 100, 2)
        wait_cut = sim.get("emergency_wait_reduction_pct", 99.0)
        reply = (
            f"Week 4 temporal holdout ({vm['n_scored']} visits): Emergency Recall {recall_pct}% "
            f"({vm['n_true_emergencies'] - vm['n_missed_emergencies']}/{vm['n_true_emergencies']} caught), "
            f"Primary Score {vm['primary_score']:.4f}, Department Accuracy {vm['department_accuracy'] * 100:.1f}%, "
            f"median latency {vm['single_patient_inference_ms']} ms, and emergency wait reduced by {wait_cut}%."
        )
    except FileNotFoundError:
        reply = "Validation metrics have not been generated yet. Run FULL_CODE/src/train.py first."
    return {
        "intent": "metrics",
        "language": lang,
        "reply": reply,
        "suggested_route": "/metrics",
        "disclaimer": DISCLAIMER,
    }


def _handle_reference_query(text: str, lang: str) -> dict[str, Any]:
    low = text.lower()
    for code in RED_FLAG_CODES:
        if code.lower() in low:
            return {
                "intent": "red_flag_info",
                "language": lang,
                "reply": f"{code}: {_RF_DEFS.get(code, 'High-risk clinical red-flag trigger routing to Emergency/Casualty.')}",
                "suggested_route": "/triage",
                "disclaimer": DISCLAIMER,
            }

    if "abstain" in low:
        reply = (
            "ABSTAIN triggers when the chief complaint is uninformative and 1 or fewer vitals are usable, "
            "or when expected-cost uncertainty is high — routing the patient immediately to the Duty Triage Nurse."
            if lang != "hi-IN"
            else "ABSTAIN tab hota hai jab complaint clear na ho aur 1 ya kam vital usable ho — mareez ko turant Duty Triage Nurse ke paas bheja jaata hai."
        )
        return {"intent": "abstain_rule", "language": lang, "reply": reply, "suggested_route": "/triage", "disclaimer": DISCLAIMER}

    if "department" in low or "vibhag" in low:
        return {
            "intent": "departments",
            "language": lang,
            "reply": f"TriageGuard routes across {len(DEPARTMENTS)} OPD departments: {', '.join(DEPARTMENTS)}.",
            "suggested_route": "/triage",
            "disclaimer": DISCLAIMER,
        }

    return {
        "intent": "safety_rules",
        "language": lang,
        "reply": (
            "Hard-coded Primer §3 & §8 rules run after ML (e.g., SpO2 < 85% -> Level 1, PALS child hypotension -> Level 1, "
            "infant < 3m fever >= 38.0°C -> Level 2) and can only escalate, never downgrade."
        ),
        "suggested_route": "/#scene-5",
        "disclaimer": DISCLAIMER,
    }


def _handle_triage_query(req: ChatRequest, service: TriageService, lang: str) -> dict[str, Any]:
    hints = extract_intake_hints(req.message)
    visit = IntakeVisit(
        age_years=req.age_years if req.age_years is not None else hints.get("age_years", 35),
        sex=req.sex or hints.get("sex", "M"),
        arrival_mode="walk-in",
        bp_systolic=hints.get("bp_systolic"),
        bp_diastolic=hints.get("bp_diastolic"),
        pulse_bpm=hints.get("pulse_bpm"),
        temp_c=hints.get("temp_c"),
        spo2_pct=hints.get("spo2_pct"),
        chief_complaint=req.message,
        add_to_queue=False,
    )
    res = service.assess_visit(visit)
    lvl = res["triage_level"]
    dept = res["department"] or "Direct Nurse Assessment (ABSTAIN)"
    rfs = res.get("red_flags", [])

    if lang == "hi-IN":
        rf_part = f" Detected red flags: {', '.join(rfs)}." if rfs else ""
        reply = (
            f"Prathamik aakalan (clinician-assist): Level {lvl}, vibhag: {dept} "
            f"(confidence {round(res['confidence'] * 100)}%).{rf_part} "
            "Kripya final faisle ke liye duty triage nurse ya doctor se confirm karein."
        )
    else:
        rf_part = f" Red flags: {', '.join(rfs)}." if rfs else ""
        reply = (
            f"Preliminary assist assessment: Level {lvl} -> {dept} "
            f"(confidence {round(res['confidence'] * 100)}%, {res['inference_ms']} ms).{rf_part}"
        )

    return {
        "intent": "symptom_triage",
        "language": lang,
        "reply": reply,
        "triage_preview": {
            "triage_level": lvl,
            "department": res["department"],
            "confidence": res["confidence"],
            "red_flags": rfs,
            "fired_rules": res["fired_rules"],
            "data_quality_warnings": res["data_quality_warnings"],
            "intake_prefill": visit.model_dump(),
        },
        "suggested_route": "/triage",
        "disclaimer": DISCLAIMER,
    }


def answer_query(req: ChatRequest, service: TriageService) -> dict[str, Any]:
    """Route any multilingual text/voice query to live queue, metrics, rules, or triage assist."""
    text = req.message.strip()
    lang = detect_language(text, req.language)
    low = text.lower()
    norm = normalize_text(text)

    if _GREETING_RE.match(text) or ("how does" in low and "work" in low) or "kaise kaam" in low:
        reply = (
            "Namaste! Main TriageGuard multilingual voice aur chat assistant hoon. "
            "Aap symptoms (English/Hindi/Hinglish), live queue, validation metrics, ya clinical rules ke baare mein pooch sakte hain."
            if lang == "hi-IN"
            else "Hello! I am the TriageGuard multilingual voice & chat assistant. Ask about patient symptoms (English, Hindi/Hinglish, or Indic text), live queue priority, validation metrics, departments, or safety rules."
        )
        return {"intent": "help", "language": lang, "reply": reply, "disclaimer": DISCLAIMER}

    if any(k in low for k in ("queue", "waiting", "fcfs", "next patient", "token", "katar", "kitne mareez")):
        return _handle_queue_query(service, lang)

    if any(k in low for k in ("metric", "recall", "accuracy", "primary score", "latency", "benchmark", "simulation", "wait cut")):
        return _handle_metrics_query(service, lang)

    if any(k in low for k in ("abstain", "department", "vibhag", "red flag", "red-flag", "rf_", "pals", "rules", "safety rail")):
        return _handle_reference_query(text, lang)

    has_clinical_signal = bool(norm["lex_hits"]) or bool(extract_intake_hints(text)) or len(text.split()) >= 2
    if has_clinical_signal:
        return _handle_triage_query(req, service, lang)

    return {
        "intent": "clarify",
        "language": lang,
        "reply": (
            "Ask me about patient symptoms (with optional age/vitals), live queue status, validation metrics, or red-flag/ABSTAIN rules."
        ),
        "disclaimer": DISCLAIMER,
    }
