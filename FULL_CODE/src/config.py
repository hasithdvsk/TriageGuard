"""Shared configuration, environment loading, constants, and scoring matrix."""
from __future__ import annotations

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv_if_present(env_path: Path) -> None:
    """Populate os.environ defaults from a local .env file without external deps."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, val)


def _resolve_path(env_key: str, default_rel: str) -> Path:
    raw = os.getenv(env_key, "").strip()
    if not raw:
        return PROJECT_ROOT / default_rel
    p = Path(raw)
    return p if p.is_absolute() else (PROJECT_ROOT / p).resolve()


_load_dotenv_if_present(PROJECT_ROOT / ".env")

DATA_DIR = _resolve_path("TRIAGEGUARD_DATA_DIR", "data")
MODELS_DIR = _resolve_path("TRIAGEGUARD_MODELS_DIR", "models")
SUBMISSION_PATH = _resolve_path("TRIAGEGUARD_SUBMISSION_PATH", "submission/H1_predictions.csv")
SUBMISSION_DIR = SUBMISSION_PATH.parent
DB_PATH = _resolve_path("TRIAGEGUARD_DB_PATH", "models/triageguard.db")

HOST = os.getenv("TRIAGEGUARD_HOST", "127.0.0.1").strip() or "127.0.0.1"
PORT = int(os.getenv("TRIAGEGUARD_PORT", "8000"))
DEBUG = os.getenv("TRIAGEGUARD_DEBUG", "false").strip().lower() in {"1", "true", "yes"}
AUTH_REQUIRED = os.getenv("TRIAGEGUARD_AUTH_REQUIRED", "true").strip().lower() in {"1", "true", "yes"}
CLINICIAN_PIN = os.getenv("TRIAGEGUARD_CLINICIAN_PIN", "2026").strip() or "2026"
SESSION_SECRET = os.getenv("TRIAGEGUARD_SESSION_SECRET", "triageguard-local-dev-secret").strip() or "triageguard-local-dev-secret"

_raw_cors = os.getenv(
    "TRIAGEGUARD_CORS_ORIGINS",
    "https://triageguard1.vercel.app,https://triage-guard-seven.vercel.app,http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:5173,http://localhost:5173",
)
CORS_ORIGINS = [origin.strip() for origin in _raw_cors.split(",") if origin.strip()]

# Optional free-tier external AI provider keys (loaded from .env; never committed)
LLM_PROVIDER = os.getenv("TRIAGEGUARD_LLM_PROVIDER", "auto").strip().lower() or "auto"
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_CHAT_MODEL = os.getenv("GROQ_CHAT_MODEL", "llama-3.3-70b-versatile").strip() or "llama-3.3-70b-versatile"
GROQ_STT_MODEL = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo").strip() or "whisper-large-v3-turbo"
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "").strip()
NVIDIA_CHAT_MODEL = os.getenv("NVIDIA_CHAT_MODEL", "meta/llama-3.1-70b-instruct").strip() or "meta/llama-3.1-70b-instruct"
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_CHAT_MODEL = os.getenv("GEMINI_CHAT_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

DEPARTMENTS = [
    "General Medicine",
    "Paediatrics",
    "Obstetrics & Gynaecology",
    "General Surgery",
    "Orthopaedics",
    "ENT",
    "Ophthalmology",
    "Dermatology",
    "Psychiatry",
    "Dental",
    "Cardiology",
    "Pulmonology/Chest & TB",
    "Emergency/Casualty",
]

NON_EMERGENCY_DEPARTMENTS = [d for d in DEPARTMENTS if d != "Emergency/Casualty"]

RED_FLAG_CODES = [
    "RF_CHEST_PAIN_CARDIAC",
    "RF_STROKE_SIGNS",
    "RF_RESP_DISTRESS",
    "RF_ALTERED_SENSORIUM",
    "RF_SEIZURE",
    "RF_SEVERE_BLEEDING",
    "RF_PREGNANCY_BLEEDING",
    "RF_ECLAMPSIA_SIGNS",
    "RF_REDUCED_FETAL_MOVEMENT",
    "RF_POISONING",
    "RF_SNAKEBITE",
    "RF_SCORPION_STING",
    "RF_SEVERE_DEHYDRATION",
    "RF_HIGH_FEVER_INFANT",
    "RF_CHILD_DANGER_SIGNS",
    "RF_SEPSIS_SIGNS",
    "RF_MENINGITIS_SIGNS",
    "RF_DENGUE_WARNING",
    "RF_SUICIDAL",
    "RF_ACUTE_PSYCHOSIS_AGITATION",
    "RF_TRAUMA_MAJOR",
    "RF_ANAPHYLAXIS",
    "RF_DKA_SIGNS",
    "RF_HYPOGLYCAEMIA",
    "RF_HEAT_STROKE",
    "RF_ACUTE_ABDOMEN",
    "RF_THUNDERCLAP_HEADACHE",
    "RF_TESTICULAR_TORSION",
    "RF_EYE_EMERGENCY",
    "RF_BURNS_MAJOR",
]

# Cost constants (exact match to evaluate.py)
COST_MISSED_EMERGENCY = 20.0
COST_UNDER_PER_LEVEL = 2.0
COST_OVER_PER_LEVEL = 1.0
COST_OVER_CAP = 4.0
COST_ABSTAIN_ASSESSABLE = 1.5
COST_ABSTAIN_OK = 0.0
REFERENCE_LEVEL = 4

# Primary score weights
W_SAFETY = 0.6
W_RECALL = 0.2
W_DEPT = 0.1
W_RF = 0.1

# Temporal validation split: first ~3 weeks train, last 7 days validation
VAL_START_DATE = "2026-08-23"

DISCLAIMER = "Synthetic data, simplified hackathon rubric — clinician-assisting only, NOT for clinical use."
