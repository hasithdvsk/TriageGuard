"""
HC-01: OPD Triage Assistant - 4-Stage Deterministic + Cost-Sensitive Triage Engine
Stages:
  1. Vitals Sanitizer (detect impossible / missing / inverted vitals)
  2. Hard-Coded ESI Overrides (deterministic Level 1 & Level 2 rules on valid vitals)
  3. Multilingual NLP + 20x Asymmetric Risk Scorer (English + Hindi/Hinglish red flags)
  4. Abstention Mechanism & Queue Rank / Wait-Time Calculator
"""

from __future__ import annotations

import math
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import yaml
from pydantic import BaseModel, Field


RULES_PATH = Path(__file__).resolve().parent / "rules.yaml"


def load_rules(path: Path = RULES_PATH) -> Dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f)


class PatientInput(BaseModel):
    patient_name: str = Field(..., min_length=1, description="Patient full name or ID")
    age: Optional[int] = None
    sex: Optional[str] = "Unknown"
    systolic_bp: Optional[float] = None
    diastolic_bp: Optional[float] = None
    pulse: Optional[float] = None
    temp_c: Optional[float] = None
    spo2: Optional[float] = None
    complaint: str = ""
    known_conditions: Optional[str] = ""
    medications: Optional[str] = ""


class TriageResult(BaseModel):
    status: str  # "TRIAGED" or "ABSTAIN"
    message: str
    esi_level: Optional[int] = None  # 1..5 when TRIAGED, None when ABSTAIN
    esi_label: str
    department: str
    override_triggered: bool = False
    override_rules: List[str] = Field(default_factory=list)
    sanitizer_warnings: List[str] = Field(default_factory=list)
    corrupted_fields: List[str] = Field(default_factory=list)
    detected_red_flags: List[str] = Field(default_factory=list)
    detected_symptoms: List[str] = Field(default_factory=list)
    asymmetric_escalation: bool = False
    risk_probability: float = 0.0
    asymmetric_risk_score: float = 0.0
    under_triage_expected_loss: float = 0.0
    over_triage_expected_loss: float = 0.0
    confidence: float = 1.0
    abstention_reasons: List[str] = Field(default_factory=list)
    rationale: List[str] = Field(default_factory=list)
    latency_ms: float = 0.0


ESI_LABELS = {
    1: "ESI 1 — Resuscitation (Immediate)",
    2: "ESI 2 — Emergent (High Risk)",
    3: "ESI 3 — Urgent",
    4: "ESI 4 — Less Urgent",
    5: "ESI 5 — Non-Urgent",
}


class TriageEngine:
    def __init__(self, rules_path: Path = RULES_PATH) -> None:
        self.rules = load_rules(rules_path)
        self.sanitizer_cfg = self.rules["vitals_sanitizer"]
        self.overrides_cfg = self.rules["esi_overrides"]
        self.risk_cfg = self.rules["risk_model"]
        self.nlp_patterns = self.rules["nlp_patterns"]
        self.abstention_cfg = self.rules["abstention_rules"]
        self.queue_cfg = self.rules["queue_config"]

    # ------------------------------------------------------------------
    # STAGE 1: VITALS SANITIZER
    # ------------------------------------------------------------------
    def sanitize_vitals(self, patient: PatientInput) -> Tuple[Dict[str, bool], List[str], List[str]]:
        """Validate every vital sign & age against physiological bounds."""
        valid_map: Dict[str, bool] = {}
        warnings: List[str] = []
        corrupted_fields: List[str] = []

        vital_fields = ["systolic_bp", "diastolic_bp", "pulse", "temp_c", "spo2", "age"]
        for field in vital_fields:
            bounds = self.sanitizer_cfg[field]
            val = getattr(patient, field)
            label = bounds["label"]
            min_v = bounds["min"]
            max_v = bounds["max"]

            if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
                valid_map[field] = False
                corrupted_fields.append(field)
                warnings.append(f"Missing {label}")
                continue

            if val < min_v or val > max_v:
                valid_map[field] = False
                corrupted_fields.append(field)
                extra_hint = ""
                if field == "temp_c" and val > 45.0:
                    extra_hint = " (possible °F entered as °C or sensor fault)"
                elif field in ("systolic_bp", "diastolic_bp") and val <= 0:
                    extra_hint = " (zero/negative cuff reading)"
                warnings.append(
                    f"Corrupted {label}: {val:g} outside valid range [{min_v:g}, {max_v:g}]{extra_hint}"
                )
            else:
                valid_map[field] = True

        # Check BP inversion (diastolic >= systolic) if both individually in range
        if (
            self.sanitizer_cfg.get("check_bp_inversion", True)
            and valid_map.get("systolic_bp")
            and valid_map.get("diastolic_bp")
        ):
            if patient.diastolic_bp >= patient.systolic_bp:  # type: ignore[operator]
                valid_map["systolic_bp"] = False
                valid_map["diastolic_bp"] = False
                if "systolic_bp" not in corrupted_fields:
                    corrupted_fields.append("systolic_bp")
                if "diastolic_bp" not in corrupted_fields:
                    corrupted_fields.append("diastolic_bp")
                warnings.append(
                    f"Impossible BP reading: Diastolic ({patient.diastolic_bp:g}) >= Systolic ({patient.systolic_bp:g})"
                )

        return valid_map, warnings, corrupted_fields

    # ------------------------------------------------------------------
    # STAGE 2: HARD-CODED ESI OVERRIDES (ON VALID VITALS ONLY)
    # ------------------------------------------------------------------
    @staticmethod
    def _eval_rule(value: float, rule: Dict[str, Any]) -> bool:
        op = rule["op"]
        if op == "<":
            return value < float(rule["threshold"])
        if op == ">":
            return value > float(rule["threshold"])
        if op == ">=":
            return value >= float(rule["threshold"])
        if op == "<=":
            return value <= float(rule["threshold"])
        if op == "between":
            return float(rule["min"]) <= value <= float(rule["max"])
        return False

    def check_esi_overrides(
        self, patient: PatientInput, valid_map: Dict[str, bool]
    ) -> Tuple[Optional[int], List[str], Optional[str]]:
        """Check deterministic ESI Level 1 & Level 2 overrides strictly on valid vitals."""
        l1_rules: List[str] = []
        l1_depts: List[str] = []

        for rule in self.overrides_cfg["level_1"]:
            field = rule["field"]
            if not valid_map.get(field, False):
                continue
            val = float(getattr(patient, field))
            if self._eval_rule(val, rule):
                l1_rules.append(rule["rule_name"])
                l1_depts.append(rule["default_department"])

        if l1_rules:
            return 1, l1_rules, l1_depts[0]

        l2_rules: List[str] = []
        l2_depts: List[str] = []

        for rule in self.overrides_cfg["level_2"]:
            field = rule["field"]
            if not valid_map.get(field, False):
                continue
            val = float(getattr(patient, field))
            if self._eval_rule(val, rule):
                l2_rules.append(rule["rule_name"])
                l2_depts.append(rule["default_department"])

        if l2_rules:
            return 2, l2_rules, l2_depts[0]

        return None, [], None

    # ------------------------------------------------------------------
    # STAGE 3: MULTILINGUAL NLP + 20x ASYMMETRIC RISK SCORER
    # ------------------------------------------------------------------
    @staticmethod
    def _normalize_text(text: str) -> str:
        cleaned = (text or "").lower()
        cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        return cleaned

    def analyze_nlp_and_risk(
        self, patient: PatientInput, valid_map: Dict[str, bool]
    ) -> Dict[str, Any]:
        norm_complaint = self._normalize_text(patient.complaint)
        norm_conditions = self._normalize_text(patient.known_conditions or "")
        norm_meds = self._normalize_text(patient.medications or "")

        matched_patterns: List[Dict[str, Any]] = []
        matched_phrases_spans: List[str] = []

        # Sort phrases longest-first within patterns so specific phrases win
        # and prevent double-counting sub-phrases (e.g. "tez bukhar" vs "bukhar").
        candidate_hits: List[Tuple[int, str, Dict[str, Any]]] = []
        for pattern in self.nlp_patterns:
            for phrase in pattern["phrases"]:
                p_norm = self._normalize_text(phrase)
                if not p_norm:
                    continue
                if re.search(rf"\b{re.escape(p_norm)}\b", norm_complaint):
                    candidate_hits.append((len(p_norm), p_norm, pattern))

        # Deduplicate overlapping sub-phrases (longest match wins)
        candidate_hits.sort(key=lambda x: x[0], reverse=True)
        seen_pattern_ids = set()
        for _, p_norm, pattern in candidate_hits:
            if any(p_norm in prev and p_norm != prev for prev in matched_phrases_spans):
                continue
            matched_phrases_spans.append(p_norm)
            if pattern["id"] not in seen_pattern_ids:
                seen_pattern_ids.add(pattern["id"])
                matched_patterns.append(pattern)

        detected_red_flags = [p["label"] for p in matched_patterns if p.get("is_red_flag")]
        detected_symptoms = [p["label"] for p in matched_patterns]

        # Department scoring: prioritize highest risk_weight among matched non-General patterns
        dept_weights: Dict[str, float] = {}
        for p in matched_patterns:
            dept = p["department"]
            dept_weights[dept] = dept_weights.get(dept, 0.0) + float(p["risk_weight"])

        nlp_department = "General Medicine"
        if dept_weights:
            # Prefer specialized red-flag departments over General Medicine if matched
            specialized = {k: v for k, v in dept_weights.items() if k != "General Medicine"}
            if specialized:
                nlp_department = max(specialized.items(), key=lambda kv: kv[1])[0]
            else:
                nlp_department = "General Medicine"

        # Calculate calibrated probability of true clinical emergency p_emergency
        risk_prob = sum(float(p["risk_weight"]) for p in matched_patterns)
        rationale: List[str] = []

        if detected_red_flags:
            rationale.append(f"NLP red flags detected: {', '.join(detected_red_flags)}")
        elif detected_symptoms:
            rationale.append(f"NLP symptoms parsed: {', '.join(detected_symptoms)}")

        # Borderline vitals boosts (only on valid vitals)
        borderline_cfg = self.risk_cfg["borderline_vitals_boosts"]
        if valid_map.get("spo2") and patient.spo2 is not None:
            b = borderline_cfg["spo2_borderline"]
            if b["min"] <= patient.spo2 <= b["max"]:
                risk_prob += float(b["boost"])
                rationale.append(b["label"])

        if valid_map.get("systolic_bp") and patient.systolic_bp is not None:
            b_low = borderline_cfg["bp_low_borderline"]
            b_high = borderline_cfg["bp_high_borderline"]
            if b_low["min"] <= patient.systolic_bp <= b_low["max"]:
                risk_prob += float(b_low["boost"])
                rationale.append(b_low["label"])
            elif b_high["min"] <= patient.systolic_bp <= b_high["max"]:
                risk_prob += float(b_high["boost"])
                rationale.append(b_high["label"])

        if valid_map.get("pulse") and patient.pulse is not None:
            b = borderline_cfg["pulse_elevated"]
            if b["min"] <= patient.pulse <= b["max"]:
                risk_prob += float(b["boost"])
                rationale.append(b["label"])

        if valid_map.get("temp_c") and patient.temp_c is not None:
            b_hi = borderline_cfg["temp_high_fever"]
            b_lo = borderline_cfg["temp_low_fever"]
            if b_hi["min"] <= patient.temp_c <= b_hi["max"]:
                risk_prob += float(b_hi["boost"])
                rationale.append(b_hi["label"])
            elif b_lo["min"] <= patient.temp_c <= b_lo["max"]:
                risk_prob += float(b_lo["boost"])
                rationale.append(b_lo["label"])

        # Elderly + cardiac/neuro/respiratory risk boost
        has_high_risk_domain = any(
            p["department"] in ("Cardiology", "Neurology", "Pulmonology")
            and (p.get("is_red_flag") or p["id"] == "dizziness")
            for p in matched_patterns
        )
        if (
            valid_map.get("age")
            and patient.age is not None
            and patient.age >= int(self.risk_cfg["elderly_age_threshold"])
            and (has_high_risk_domain or risk_prob >= 0.04)
        ):
            boost = float(self.risk_cfg["elderly_cardiac_neuro_boost"])
            risk_prob += boost
            rationale.append(
                f"Elderly risk modifier (Age {patient.age} >= {self.risk_cfg['elderly_age_threshold']})"
            )

        # Known conditions & medications boost (only amplifies if patient has active symptoms)
        matched_conds = [
            c
            for c in self.risk_cfg["high_risk_conditions"]
            if re.search(rf"\b{re.escape(self._normalize_text(c))}\b", norm_conditions)
        ]
        if matched_conds and (has_high_risk_domain or risk_prob >= 0.03):
            risk_prob += float(self.risk_cfg["high_risk_condition_boost"])
            rationale.append(f"High-risk history: {', '.join(matched_conds[:3])}")

        matched_meds = [
            m
            for m in self.risk_cfg["high_risk_medications"]
            if re.search(rf"\b{re.escape(self._normalize_text(m))}\b", norm_meds)
        ]
        if matched_meds and (has_high_risk_domain or risk_prob >= 0.03):
            risk_prob += float(self.risk_cfg["high_risk_medication_boost"])
            rationale.append(f"High-risk medication: {', '.join(matched_meds[:3])}")

        risk_prob = max(0.0, min(0.99, round(risk_prob, 4)))

        # 20x Asymmetric Cost-Sensitive Decision Rule:
        # Expected loss if NOT escalated = under_triage_cost (20) * p_emergency
        # Expected loss if escalated     = over_triage_cost (1) * (1 - p_emergency)
        under_cost = float(self.risk_cfg["under_triage_cost"])
        over_cost = float(self.risk_cfg["over_triage_cost"])
        under_loss = round(under_cost * risk_prob, 3)
        over_loss = round(over_cost * (1.0 - risk_prob), 3)

        # Asymmetric escalation triggers when under-triage expected loss >= over-triage expected loss
        # (Bayes optimal threshold = 1 / (1 + 20) = 0.0476)
        asymmetric_escalate = under_loss >= over_loss
        asymmetric_score = round(min(100.0, risk_prob * under_cost * 10.0), 1)

        return {
            "norm_complaint": norm_complaint,
            "matched_patterns": matched_patterns,
            "detected_red_flags": detected_red_flags,
            "detected_symptoms": detected_symptoms,
            "nlp_department": nlp_department,
            "risk_probability": risk_prob,
            "asymmetric_risk_score": asymmetric_score,
            "under_loss": under_loss,
            "over_loss": over_loss,
            "asymmetric_escalate": asymmetric_escalate,
            "rationale": rationale,
        }

    # ------------------------------------------------------------------
    # STAGE 4: ABSTENTION MECHANISM & FINAL ESI DECISION
    # ------------------------------------------------------------------
    def assess(self, patient: PatientInput) -> TriageResult:
        t0 = time.perf_counter()

        # Stage 1: Sanitize vitals
        valid_map, sanitizer_warnings, corrupted_fields = self.sanitize_vitals(patient)

        # Stage 2: Hard-coded ESI Overrides on valid vitals
        override_level, override_rules, override_dept = self.check_esi_overrides(
            patient, valid_map
        )
        override_triggered = override_level is not None

        # Stage 3: Multilingual NLP & 20x Asymmetric Scorer
        nlp_info = self.analyze_nlp_and_risk(patient, valid_map)
        norm_complaint: str = nlp_info["norm_complaint"]
        detected_red_flags: List[str] = nlp_info["detected_red_flags"]
        detected_symptoms: List[str] = nlp_info["detected_symptoms"]
        rationale: List[str] = list(nlp_info["rationale"])

        # Determine if input is vague or contradictory
        abstention_reasons: List[str] = []
        vague_phrases = [self._normalize_text(v) for v in self.abstention_cfg["vague_phrases"]]
        calm_phrases = [
            self._normalize_text(c) for c in self.abstention_cfg["contradiction_calm_phrases"]
        ]

        is_vague = (
            len(norm_complaint) < 3
            or (
                not detected_symptoms
                and any(
                    re.search(rf"\b{re.escape(v)}\b", norm_complaint)
                    for v in vague_phrases
                    if v
                )
            )
            or (len(norm_complaint.split()) <= 2 and not detected_symptoms)
        )
        is_contradictory = bool(detected_red_flags) and any(
            re.search(rf"\b{re.escape(c)}\b", norm_complaint) for c in calm_phrases if c
        )

        # Also check fever contradiction (e.g., Temp >= 39.2C with explicit "no fever")
        if (
            valid_map.get("temp_c")
            and patient.temp_c is not None
            and patient.temp_c >= 39.2
            and ("no fever" in norm_complaint or "bukhar nahi" in norm_complaint)
        ):
            is_contradictory = True

        # Vital corruption triggers abstention unless a Level-1 emergency rule fired
        core_vitals = ["systolic_bp", "diastolic_bp", "pulse", "temp_c", "spo2"]
        corrupted_core = [f for f in corrupted_fields if f in core_vitals]

        if corrupted_core and override_level != 1:
            abstention_reasons.append(
                f"Corrupted/missing core vitals ({', '.join(corrupted_core)}) with no Level-1 override"
            )
        if is_vague and not override_triggered:
            abstention_reasons.append("Complaint too vague or unparseable for safe automated triage")
        if is_contradictory and override_level != 1:
            abstention_reasons.append("Contradictory complaint vs. red-flag / vital signals")

        if abstention_reasons:
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            return TriageResult(
                status="ABSTAIN",
                message="Cannot assess, send to nurse now",
                esi_level=None,
                esi_label="ABSTAIN — Manual Nurse Review",
                department="Nurse Escalation Desk",
                override_triggered=override_triggered,
                override_rules=override_rules,
                sanitizer_warnings=sanitizer_warnings,
                corrupted_fields=corrupted_fields,
                detected_red_flags=detected_red_flags,
                detected_symptoms=detected_symptoms,
                asymmetric_escalation=False,
                risk_probability=nlp_info["risk_probability"],
                asymmetric_risk_score=nlp_info["asymmetric_risk_score"],
                under_triage_expected_loss=nlp_info["under_loss"],
                over_triage_expected_loss=nlp_info["over_loss"],
                confidence=0.25,
                abstention_reasons=abstention_reasons,
                rationale=rationale + abstention_reasons,
                latency_ms=elapsed_ms,
            )

        # Otherwise assign final ESI Level (1-5) and Department
        risk_prob = float(nlp_info["risk_probability"])
        asymmetric_escalated = False

        if override_level == 1:
            final_esi = 1
            rationale.insert(0, f"Hard-coded ESI 1 override: {', '.join(override_rules)}")
        elif risk_prob >= 0.75:
            final_esi = 1
            rationale.insert(0, "Critical multi-red-flag presentation escalated to ESI 1")
        elif override_level == 2:
            final_esi = 2
            rationale.insert(0, f"Hard-coded ESI 2 override: {', '.join(override_rules)}")
        elif nlp_info["asymmetric_escalate"]:
            final_esi = 2
            asymmetric_escalated = True
            rationale.insert(
                0,
                f"20x Asymmetric Escalation: Under-triage loss ({nlp_info['under_loss']:.2f}) >= "
                f"Over-triage loss ({nlp_info['over_loss']:.2f}) -> Escalated to ESI 2",
            )
        elif risk_prob >= 0.030:
            final_esi = 3
        elif risk_prob >= 0.015:
            final_esi = 4
        else:
            final_esi = 5

        # Department selection:
        # If NLP detected a specialized department (e.g. Cardiology for chest pain), prefer it
        # even when vital overrides like Hypotension (Emergency / Trauma) or Hypoxia (Pulmonology) fired,
        # so Preset 1 ("seene mein dard aur paseena" + BP 84/50 + SpO2 89%) routes to Cardiology!
        nlp_dept = nlp_info["nlp_department"]
        if nlp_dept != "General Medicine":
            final_dept = nlp_dept
        elif override_dept:
            final_dept = override_dept
        else:
            final_dept = "General Medicine"

        confidence = 0.96 if (override_triggered or detected_red_flags) else 0.88
        if sanitizer_warnings:
            confidence = round(confidence - 0.10, 2)

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return TriageResult(
            status="TRIAGED",
            message=f"Assigned {ESI_LABELS[final_esi]} -> {final_dept}",
            esi_level=final_esi,
            esi_label=ESI_LABELS[final_esi],
            department=final_dept,
            override_triggered=override_triggered,
            override_rules=override_rules,
            sanitizer_warnings=sanitizer_warnings,
            corrupted_fields=corrupted_fields,
            detected_red_flags=detected_red_flags,
            detected_symptoms=detected_symptoms,
            asymmetric_escalation=asymmetric_escalated,
            risk_probability=risk_prob,
            asymmetric_risk_score=nlp_info["asymmetric_risk_score"],
            under_triage_expected_loss=nlp_info["under_loss"],
            over_triage_expected_loss=nlp_info["over_loss"],
            confidence=confidence,
            abstention_reasons=[],
            rationale=rationale,
            latency_ms=elapsed_ms,
        )
