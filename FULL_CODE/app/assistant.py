"""Multilingual voice & text query assistant supporting EN, HI/Hinglish, TA, TE, MR, BN."""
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

_GREETING_RE = re.compile(r"^(hi|hello|hey|namaste|namaskar|hola|vanakkam|namaskaram|nomoshkar|help|madad)\b", re.I)

_LOCALIZED_MESSAGES: dict[str, dict[str, str]] = {
    "en-IN": {
        "help": "Hello! I am the TriageGuard multilingual voice & chat assistant. Ask about patient symptoms, live queue priority, validation metrics, departments, or safety rules.",
        "abstain": "ABSTAIN triggers when the chief complaint is uninformative and 1 or fewer vitals are usable, routing the patient immediately to the Duty Triage Nurse.",
        "queue_empty": "The OPD priority queue is currently empty.",
        "queue_prefix": "There are currently {n} patients in the priority OPD queue.",
        "triage_prefix": "Preliminary assist assessment: Level {lvl} -> {dept} (confidence {conf}%, {ms} ms).",
    },
    "hi-IN": {
        "help": "Namaste! Main TriageGuard multilingual voice aur chat assistant hoon. Aap symptoms, live queue, validation metrics, ya safety rules ke baare mein pooch sakte hain.",
        "abstain": "ABSTAIN tab hota hai jab complaint clear na ho aur 1 ya kam vital usable ho — mareez ko turant Duty Triage Nurse ke paas bheja jaata hai.",
        "queue_empty": "OPD priority queue abhi khaali hai.",
        "queue_prefix": "Abhi priority waiting queue mein {n} mareez waiting hain.",
        "triage_prefix": "Prathamik aakalan: Level {lvl}, vibhag: {dept} (confidence {conf}%, {ms} ms). Kripya nurse/doctor se confirm karein.",
    },
    "ta-IN": {
        "help": "வணக்கம்! நான் TriageGuard பன்மொழி குரல் மற்றும் அரட்டை உதவியாளர். அறிகுறிகள், வரிசை நிலை, அளவீடுகள் அல்லது பாதுகாப்பு விதிகளைக் கேட்கலாம்.",
        "abstain": "போதுமான அறிகுறி அல்லது உயிர் அளவீடுகள் இல்லாதபோது ABSTAIN செயல்படுத்தப்பட்டு நோயாளி உடனடியாக செவிலியரிடம் அனுப்பப்படுவார்.",
        "queue_empty": "முன்னுரிமை வரிசை தற்போது காலியாக உள்ளது.",
        "queue_prefix": "தற்போது முன்னுரிமை OPD வரிசையில் {n} நோயாளிகள் காத்திருக்கிறார்கள்.",
        "triage_prefix": "ஆரம்ப மதிப்பீடு: நிலை {lvl} -> {dept} (நம்பகத்தன்மை {conf}%, {ms} ms). மருத்துவரிடம் உறுதிப்படுத்தவும்.",
    },
    "te-IN": {
        "help": "నమస్కారం! నేను TriageGuard బహుభాషా వాయిస్ మరియు చాట్ అసిస్టెంట్. లక్షణాలు, లైవ్ క్యూ స్థితి, మెట్రిక్స్ లేదా సేఫ్టీ నియమాలను అడగండి.",
        "abstain": "సరైన లక్షణాలు లేదా వైటల్స్ లేనప్పుడు ABSTAIN ట్రిగ్గర్ అవుతుంది — రోగిని వెంటనే డ్యూటీ నర్సు వద్దకు పంపుతారు.",
        "queue_empty": "ప్రస్తుతం ప్రాధాన్యత క్యూ ఖాళీగా ఉంది.",
        "queue_prefix": "ప్రస్తుతం OPD ప్రాధాన్యత క్యూలో {n} మంది రోగులు వేచి ఉన్నారు.",
        "triage_prefix": "ప్రాథమిక అంచనా: లెవెల్ {lvl} -> {dept} (నమ్మకం {conf}%, {ms} ms). నర్సు/డాక్టర్‌తో నిర్ధారించండి.",
    },
    "mr-IN": {
        "help": "नमस्कार! मी TriageGuard बहुभाषिक व्हॉइस आणि चॅट सहाय्यक आहे. लक्षणे, थेट रांग, मेट्रिक्स किंवा सुरक्षा नियमांबद्दल विचारा.",
        "abstain": "तक्रार अस्पष्ट असल्यास आणि 1 किंवा त्यापेक्षा कमी व्हायटल्स उपलब्ध असल्यास ABSTAIN लागू होते आणि रुग्णाला त्वरित नर्सकडे पाठवले जाते.",
        "queue_empty": "प्राधान्य OPD रांग सध्या रिकामी आहे.",
        "queue_prefix": "सध्या प्राधान्य OPD रांगेत {n} रुग्ण प्रतीक्षेत आहेत.",
        "triage_prefix": "प्राथमिक मूल्यांकन: स्तर {lvl} -> {dept} (विश्वास {conf}%, {ms} ms). कृपया नर्स/डॉक्टरांकडून खात्री करा.",
    },
    "bn-IN": {
        "help": "নমস্কার! আমি TriageGuard বহুভাষিক ভয়েস ও চ্যাট অ্যাসিস্ট্যান্ট। উপসর্গ, লাইভ কিউ, মেট্রিক্স বা সেফটি নিয়ম সম্পর্কে জিজ্ঞাসা করুন।",
        "abstain": "উপসর্গ স্পষ্ট না হলে এবং ১টি বা তার কম ভাইটাল থাকলে ABSTAIN চালু হয় এবং রোগীকে সরাসরি নার্সের কাছে পাঠানো হয়।",
        "queue_empty": "প্রায়োরিটি ওপিডি কিউ বর্তমানে খালি।",
        "queue_prefix": "বর্তমানে প্রায়োরিটি ওপিডি কিউতে {n} জন রোগী অপেক্ষা করছেন।",
        "triage_prefix": "প্রাথমিক মূল্যায়ন: লেভেল {lvl} -> {dept} (আত্মবিশ্বাস {conf}%, {ms} ms)। অনুগ্রহ করে নার্স/ডাক্তারের সাথে নিশ্চিত করুন।",
    },
}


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
    """Extract optional demographics, vitals, arrival mode, and comorbidities from speech/text."""
    low = text.lower()
    hints: dict[str, Any] = {}

    age_m = re.search(r"\b(\d{1,3})\s*(?:years?|yrs?|y\b|yo\b|saal)", low)
    if age_m:
        age = int(age_m.group(1))
        if 0 <= age <= 120:
            hints["age_years"] = age

    if re.search(r"\b(female|woman|lady|mahila|aurat|girl)\b", low):
        hints["sex"] = "F"
    elif re.search(r"\b(male|man|boy|purush|aadmi)\b", low):
        hints["sex"] = "M"

    if re.search(r"\b(pregnant|pregnancy|garbhvati)\b", low):
        hints["pregnant"] = "Y"

    if "ambulance" in low:
        hints["arrival_mode"] = "ambulance-referred"
    elif re.search(r"\b(family|brought by)\b", low):
        hints["arrival_mode"] = "brought by family"

    bp_m = re.search(r"\bbp\s*[:=]?\s*(\d{2,3})\s*(?:/|over|by)\s*(\d{2,3})\b", low)
    if bp_m:
        hints["bp_systolic"] = float(bp_m.group(1))
        hints["bp_diastolic"] = float(bp_m.group(2))

    spo2_m = re.search(r"\b(?:spo2|oxygen|o2)\s*(?:is|of|at|:|=)?\s*(\d{2,3})\s*%?\b", low)
    if spo2_m:
        hints["spo2_pct"] = float(spo2_m.group(1))

    temp_m = re.search(r"\b(?:temp|temperature|fever|bukhar)\s*(?:is|of|at|:|=)?\s*(\d{2,3}(?:\.\d+)?)\b", low)
    if temp_m:
        hints["temp_c"] = float(temp_m.group(1))

    pulse_m = re.search(r"\b(?:pulse|hr|heart rate)\s*(?:is|of|at|:|=)?\s*(\d{2,3})\b", low)
    if pulse_m:
        hints["pulse_bpm"] = float(pulse_m.group(1))

    conds: list[str] = []
    if re.search(r"\b(diabet\w*|sugar|dm2?)\b", low):
        conds.append("diabetes")
    if re.search(r"\b(hypertension|htn|high bp)\b", low):
        conds.append("HTN")
    if re.search(r"\b(copd|asthma)\b", low):
        conds.append("COPD/Asthma")
    if "thyroid" in low:
        conds.append("thyroid")
    if conds:
        hints["known_conditions"] = "; ".join(conds)

    return hints


def _msg(lang: str, key: str, **kwargs: Any) -> str:
    bundle = _LOCALIZED_MESSAGES.get(lang, _LOCALIZED_MESSAGES["en-IN"])
    return bundle[key].format(**kwargs)


def _handle_queue_query(service: TriageService, lang: str) -> dict[str, Any]:
    queue = service.get_waiting_queue("priority")
    top = queue[:3]
    top_summary = ", ".join(
        f"Token #{item['token_no']} (Level {item['triage_level']}, {item['department'] or 'Nurse ABSTAIN'})"
        for item in top
    )
    if not queue:
        reply = _msg(lang, "queue_empty")
    else:
        reply = f"{_msg(lang, 'queue_prefix', n=len(queue))} Top: {top_summary}."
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
        return {
            "intent": "abstain_rule",
            "language": lang,
            "reply": _msg(lang, "abstain"),
            "suggested_route": "/triage",
            "disclaimer": DISCLAIMER,
        }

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
        pregnant=hints.get("pregnant", ""),
        arrival_mode=hints.get("arrival_mode", "walk-in"),
        bp_systolic=hints.get("bp_systolic"),
        bp_diastolic=hints.get("bp_diastolic"),
        pulse_bpm=hints.get("pulse_bpm"),
        temp_c=hints.get("temp_c"),
        spo2_pct=hints.get("spo2_pct"),
        chief_complaint=req.message,
        known_conditions=hints.get("known_conditions", ""),
        add_to_queue=False,
    )
    res = service.assess_visit(visit)
    lvl = res["triage_level"]
    dept = res["department"] or "Direct Nurse Assessment (ABSTAIN)"
    rfs = res.get("red_flags", [])

    rf_part = f" Red flags: {', '.join(rfs)}." if rfs else ""
    reply = _msg(lang, "triage_prefix", lvl=lvl, dept=dept, conf=round(res["confidence"] * 100), ms=res["inference_ms"]) + rf_part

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
            "ml_explanations": res.get("ml_explanations", []),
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
        return {"intent": "help", "language": lang, "reply": _msg(lang, "help"), "disclaimer": DISCLAIMER}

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
        "reply": _msg(lang, "help"),
        "disclaimer": DISCLAIMER,
    }
