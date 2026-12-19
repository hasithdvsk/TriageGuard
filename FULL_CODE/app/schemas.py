"""Pydantic request schemas with strict type, length, range, and allowed-value validation."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class IntakeVisit(BaseModel):
    """Validated patient intake payload submitted from the OPD desk or batch API."""

    visit_id: str | None = Field(default=None, max_length=64)
    arrival_ts: str | None = Field(default=None, max_length=40)
    age_years: int = Field(default=30, ge=0, le=120)
    age_months: float | None = Field(default=None, ge=0, le=24, allow_inf_nan=False)
    sex: Literal["M", "F", "Other"] = "M"
    pregnant: Literal["", "Y", "N", "unknown"] | None = ""
    arrival_mode: Literal["walk-in", "brought by family", "ambulance-referred"] = "walk-in"
    bp_systolic: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    bp_diastolic: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    pulse_bpm: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    temp_c: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    spo2_pct: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    chief_complaint: str = Field(default="", max_length=1000)
    known_conditions: str = Field(default="", max_length=500)
    current_medications: str = Field(default="", max_length=500)
    add_to_queue: bool = True


class BatchRequest(BaseModel):
    """Bounded batch triage request."""

    visits: list[IntakeVisit] = Field(..., min_length=1, max_length=500)
    add_to_queue: bool = False


class ConcurrentIntakeRequest(BaseModel):
    """Simultaneous multi-patient intake resolution (e.g., 3 arrivals at once)."""

    visits: list[IntakeVisit] = Field(..., min_length=2, max_length=10)
    available_bays: list[Literal["Casualty Bay", "Doctor 1", "Doctor 2"]] = Field(
        default_factory=lambda: ["Casualty Bay", "Doctor 1", "Doctor 2"],
        min_length=1,
        max_length=5,
    )
    add_to_queue: bool = True


class RetriageRequest(BaseModel):
    """Updated vitals or complaint for re-triaging a waiting OPD patient."""

    bp_systolic: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    bp_diastolic: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    pulse_bpm: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    temp_c: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    spo2_pct: float | None = Field(default=None, ge=-20, le=1500, allow_inf_nan=False)
    chief_complaint: str | None = Field(default=None, max_length=1000)


class AssignDoctorRequest(BaseModel):
    """Assign a waiting patient to an OPD doctor bay."""

    assigned_doctor: Literal["", "Doctor 1", "Doctor 2", "Casualty Bay"] = ""


class OverrideRequest(BaseModel):
    """Clinician override request requiring a valid level and audit reason."""

    visit_id: str = Field(..., min_length=1, max_length=64)
    override_level: Literal["1", "2", "3", "4", "5", "ABSTAIN"]
    override_department: str = Field(default="", max_length=100)
    reason: str = Field(..., min_length=2, max_length=500)
    clinician_name: str = Field(default="Duty Triage Nurse", min_length=1, max_length=100)


class ChatRequest(BaseModel):
    """Validated query payload for the multilingual voice & text assistant."""

    message: str = Field(..., min_length=1, max_length=1000)
    language: Literal[
        "auto",
        "en-IN",
        "hi-IN",
        "ta-IN",
        "te-IN",
        "mr-IN",
        "bn-IN",
        "kn-IN",
        "ml-IN",
        "gu-IN",
        "pa-IN",
        "ur-IN",
    ] = "auto"
    age_years: int | None = Field(default=None, ge=0, le=120)
    sex: Literal["M", "F", "Other"] | None = None


class LoginRequest(BaseModel):
    """PIN login payload for unlocking clinician queue/override actions."""

    pin: str = Field(..., min_length=1, max_length=64)
    clinician_name: str = Field(default="Duty Triage Nurse", min_length=1, max_length=100)


class ScanFormTextRequest(BaseModel):
    """OCR or transcribed text from a physical OPD intake slip for lossless conversion."""

    raw_text: str = Field(..., min_length=1, max_length=20000)
    source_name: str = Field(default="scanned_form", max_length=160)
    ocr_engine: str = Field(default="browser-tesseract", max_length=64)
