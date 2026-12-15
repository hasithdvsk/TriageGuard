"""Shared configuration, constants, and scoring matrix for TriageAssist."""
from __future__ import annotations

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
MODELS_DIR = PROJECT_ROOT / "models"
SUBMISSION_DIR = PROJECT_ROOT / "submission"
SUBMISSION_PATH = SUBMISSION_DIR / "H1_predictions.csv"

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
