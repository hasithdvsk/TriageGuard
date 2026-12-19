"""Unit and API tests for lossless physical-to-digital OPD form scanning."""
from __future__ import annotations

import io
import json
from fastapi.testclient import TestClient

from FULL_CODE.app.main import app
from FULL_CODE.src.form_scanner import (
    extract_text_from_pdf_bytes,
    parse_physical_form_text,
)


def test_physical_form_parser_preserves_all_lines_without_data_loss() -> None:
    raw = "\n".join([
        "CHANDRAPURI DISTRICT HOSPITAL - OPD SLIP",
        "Token No: OPD-2026-418",
        "Patient Name: Rameshwar Prasad",
        "Age: 64 years",
        "Sex: [ ] M  [x] F",
        "Arrival Mode: Brought by family",
        "BP: 92/148 mmHg",
        "Pulse: 114 bpm",
        "Temp: 101.6 F",
        "SpO2: 91%",
        "Chief Complaint: seene mein bhaaripan",
        "aur ghabrahat with sweating 25 mins",
        "Known Conditions: Diabetes Type 2; HTN",
        "Current Medications: Metformin 500mg",
        "Allergies: Sulfa drugs",
        "Weight: 71 kg | Attendant Note: pale and anxious",
    ])
    res = parse_physical_form_text(raw, source_name="ward_slip.png", ocr_engine="unit-test")
    digital = res["digital_form"]

    assert digital["visit_id"] == "OPD-2026-418"
    assert digital["age_years"] == 64
    assert digital["sex"] == "F"
    assert digital["arrival_mode"] == "brought by family"
    assert digital["bp_systolic"] == 92.0
    assert digital["bp_diastolic"] == 148.0
    assert digital["pulse_bpm"] == 114.0
    assert digital["spo2_pct"] == 91.0
    assert "seene mein bhaaripan aur ghabrahat with sweating 25 mins" in digital["chief_complaint"]
    assert "Metformin 500mg" in digital["current_medications"]

    # Automatic cleaning preview flags swapped BP and F -> C without erasing raw form values
    assert res["cleaning_preview"]["normalized_vitals"]["sbp"] == 148.0
    assert res["cleaning_preview"]["normalized_vitals"]["dbp"] == 92.0
    assert abs(res["cleaning_preview"]["normalized_vitals"]["temp_c"] - 38.67) < 0.05

    # Zero data loss: every unmapped line (Name, Allergies, Weight, Note) is preserved verbatim
    assert res["retention_stats"]["lost_lines"] == 0
    assert res["retention_stats"]["character_retention_pct"] == 100.0
    assert "Allergies: Sulfa drugs" in res["preserved_additional_notes"]
    assert "Patient Name: Rameshwar Prasad" in res["preserved_additional_notes"]
    assert "Weight: 71 kg | Attendant Note: pale and anxious" in res["preserved_additional_notes"]


def test_infant_months_and_pdf_stream_extraction() -> None:
    pdf_mock = (
        b"%PDF-1.4\n1 0 obj\n<< /Length 70 >>\nstream\n"
        b"BT (Age: 5 months) Tj (SpO2: 88%) Tj (Chief Complaint: tej bukhar) Tj ET\n"
        b"endstream\nendobj\n%%EOF"
    )
    extracted = extract_text_from_pdf_bytes(pdf_mock)
    assert "Age: 5 months" in extracted
    assert "SpO2: 88%" in extracted

    parsed = parse_physical_form_text(extracted, source_name="infant.pdf", ocr_engine="pdf-stream-parser")
    assert parsed["digital_form"]["age_years"] == 0
    assert parsed["digital_form"]["age_months"] == 5.0
    assert parsed["digital_form"]["spo2_pct"] == 88.0


def test_scan_endpoints_text_and_multipart_upload() -> None:
    with TestClient(app) as client:
        r_text = client.post(
            "/intake/parse-scan-text",
            json={
                "raw_text": "Age: 50\nSex: M\nBP: 170/100\nSpO2: 84%\nComplaint: sudden breathless\nAllergies: Aspirin",
                "source_name": "manual_ocr.txt",
            },
        )
        assert r_text.status_code == 200
        body = r_text.json()
        assert body["digital_form"]["spo2_pct"] == 84.0
        assert "Allergies: Aspirin" in body["preserved_additional_notes"]

        # Valid PNG header+image bytes via minimal Pillow or raw PNG upload with supplied ocr_text
        try:
            from PIL import Image

            buf = io.BytesIO()
            Image.new("RGB", (120, 60), color=(255, 255, 255)).save(buf, format="PNG")
            img_bytes = buf.getvalue()
        except ImportError:
            img_bytes = (
                b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
                b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00"
                b"\xc9\xfe\x92\xef\x00\x00\x00\x00IEND\xaeB`\x82"
            )

        r_img = client.post(
            "/intake/scan-form",
            files={"file": ("slip.png", img_bytes, "image/png")},
            data={"ocr_text": "Age: 29\nBP: 118/76\nComplaint: mild cough\nExtra Note: accompanied by father"},
        )
        assert r_img.status_code == 200
        img_body = r_img.json()
        assert img_body["digital_form"]["age_years"] == 29
        assert "accompanied by father" in img_body["preserved_additional_notes"]

        r_json = client.post(
            "/intake/scan-form",
            files={
                "file": (
                    "slip.json",
                    json.dumps({"age_years": 71, "spo2_pct": 89, "chief_complaint": "dyspnea", "MRD": "M99"}).encode(),
                    "application/json",
                )
            },
        )
        assert r_json.status_code == 200
        assert r_json.json()["digital_form"]["age_years"] == 71
        assert "MRD: M99" in r_json.json()["preserved_additional_notes"]

        r_bad = client.post(
            "/intake/scan-form",
            files={"file": ("bad.exe", b"MZ", "application/octet-stream")},
        )
        assert r_bad.status_code == 415
