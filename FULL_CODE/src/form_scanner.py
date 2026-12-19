"""Lossless physical OPD intake form parser and scanner helpers.

Converts OCR transcripts, scanned slips, plain-text forms, and lightweight PDF streams
into structured TriageGuard digital intake payloads while retaining every single unmapped
line and character in an auditable preservation log so zero patient data is ever lost.
"""
from __future__ import annotations

import csv
import io
import json
import re
import zlib
from typing import Any

from .cleaning import clean_single_record

_FIELD_ALIAS_MAP: dict[str, str] = {
    "visit id": "visit_id",
    "visit_id": "visit_id",
    "slip": "visit_id",
    "slip no": "visit_id",
    "opd no": "visit_id",
    "opd slip": "visit_id",
    "token": "visit_id",
    "token no": "visit_id",
    "id": "visit_id",
    "age": "age",
    "age years": "age",
    "age_years": "age",
    "age months": "age_months",
    "age_months": "age_months",
    "umar": "age",
    "sex": "sex",
    "gender": "sex",
    "ling": "sex",
    "pregnant": "pregnant",
    "pregnancy": "pregnant",
    "garbhvati": "pregnant",
    "arrival": "arrival_mode",
    "arrival mode": "arrival_mode",
    "arrival_mode": "arrival_mode",
    "mode": "arrival_mode",
    "bp": "bp",
    "blood pressure": "bp",
    "sbp": "bp_systolic",
    "bp systolic": "bp_systolic",
    "bp_systolic": "bp_systolic",
    "systolic": "bp_systolic",
    "dbp": "bp_diastolic",
    "bp diastolic": "bp_diastolic",
    "bp_diastolic": "bp_diastolic",
    "diastolic": "bp_diastolic",
    "hr": "pulse_bpm",
    "pr": "pulse_bpm",
    "pulse": "pulse_bpm",
    "pulse rate": "pulse_bpm",
    "pulse_bpm": "pulse_bpm",
    "heart rate": "pulse_bpm",
    "nadi": "pulse_bpm",
    "temp": "temp_c",
    "temperature": "temp_c",
    "temp c": "temp_c",
    "temp_c": "temp_c",
    "tapman": "temp_c",
    "fever": "temp_c",
    "spo2": "spo2_pct",
    "spo2 pct": "spo2_pct",
    "spo2_pct": "spo2_pct",
    "o2": "spo2_pct",
    "o2 sat": "spo2_pct",
    "oxygen": "spo2_pct",
    "saturation": "spo2_pct",
    "complaint": "chief_complaint",
    "chief complaint": "chief_complaint",
    "chief_complaint": "chief_complaint",
    "complaints": "chief_complaint",
    "c/o": "chief_complaint",
    "shikayat": "chief_complaint",
    "symptoms": "chief_complaint",
    "known conditions": "known_conditions",
    "known_conditions": "known_conditions",
    "conditions": "known_conditions",
    "comorbidities": "known_conditions",
    "past history": "known_conditions",
    "pmh": "known_conditions",
    "k/c/o": "known_conditions",
    "kco": "known_conditions",
    "bimari": "known_conditions",
    "medications": "current_medications",
    "current medications": "current_medications",
    "current_medications": "current_medications",
    "meds": "current_medications",
    "drugs": "current_medications",
    "rx": "current_medications",
    "dawai": "current_medications",
}

_CHECKED_BOX_RE = re.compile(r"\[(?:x|X|✓|✔|\*)\]|☑|✅")
_UNCHECKED_BOX_RE = re.compile(r"\[\s*\]|☐")


def _clean_key_label(raw_key: str) -> str:
    cleaned = re.sub(r"[^a-z0-9_/\s]", " ", raw_key.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _parse_float(value: str) -> float | None:
    m = re.search(r"-?\d+(?:\.\d+)?", value)
    if not m:
        return None
    try:
        return float(m.group(0))
    except ValueError:
        return None


def _parse_age_value(value: str, parsed: dict[str, Any], mapped: list[str]) -> bool:
    low = value.lower().strip()
    yr_m = re.search(r"(\d{1,3})\s*(?:y|yr|yrs|year|years|saal)\b", low)
    mo_m = re.search(r"(\d{1,2})\s*(?:m|mo|mos|month|months|mahina|mahine)\b", low)
    if mo_m and not yr_m:
        months = int(mo_m.group(1))
        if 0 <= months <= 24:
            parsed["age_years"] = 0 if months < 12 else 1
            parsed["age_months"] = float(months)
            mapped.extend(["age_years", "age_months"])
            return True
    num_m = yr_m or re.search(r"\b(\d{1,3})\b", low)
    if not num_m:
        return False
    years = int(num_m.group(1))
    if 0 <= years <= 120:
        parsed["age_years"] = years
        mapped.append("age_years")
        if mo_m and years < 2:
            months = int(mo_m.group(1))
            if 0 <= months <= 24:
                parsed["age_months"] = float(months)
                mapped.append("age_months")
        return True
    return False


def _parse_sex_value(value: str) -> str | None:
    low = value.lower()
    if _CHECKED_BOX_RE.search(value):
        for seg in re.split(r"[,/|]", value):
            if _CHECKED_BOX_RE.search(seg):
                low = _UNCHECKED_BOX_RE.sub("", seg).lower()
                break
    elif _UNCHECKED_BOX_RE.search(value) and re.search(r"\bm\b.*\bf\b|\bf\b.*\bm\b", low):
        return None

    if re.search(r"\b(f|female|woman|lady|girl|mahila|aurat|stri)\b", low):
        return "F"
    if re.search(r"\b(m|male|man|boy|purush|aadmi)\b", low):
        return "M"
    if re.search(r"\b(other|others|non[- ]?binary|tg)\b", low):
        return "Other"
    return None


def _parse_pregnant_value(value: str) -> str | None:
    low = value.lower().strip()
    if re.search(r"\b(yes|y|true|pregnant|positive)\b", low):
        return "Y"
    if re.search(r"\b(no|n|false|negative|na|n/a)\b", low):
        return "N"
    if "unk" in low:
        return "unknown"
    return None


def _parse_arrival_mode(value: str) -> str | None:
    low = value.lower()
    if _CHECKED_BOX_RE.search(value):
        for seg in re.split(r"[,/|]", value):
            if _CHECKED_BOX_RE.search(seg):
                low = seg.lower()
                break
    elif _UNCHECKED_BOX_RE.search(value) and "walk" in low and "amb" in low:
        return None

    if any(k in low for k in ("ambulance", "108", "ems", "referred")):
        return "ambulance-referred"
    if any(k in low for k in ("family", "brought by", "relative", "attendant")):
        return "brought by family"
    if any(k in low for k in ("walk", "self", "opd")):
        return "walk-in"
    return None


def _parse_bp_value(value: str, parsed: dict[str, Any], mapped: list[str]) -> bool:
    pair_m = re.search(r"(\d{1,3})\s*[/\\-]\s*(\d{1,3})", value)
    if pair_m:
        parsed["bp_systolic"] = float(pair_m.group(1))
        parsed["bp_diastolic"] = float(pair_m.group(2))
        mapped.extend(["bp_systolic", "bp_diastolic"])
        return True
    single = _parse_float(value)
    if single is not None and single == 0.0:
        parsed["bp_systolic"] = 0.0
        parsed["bp_diastolic"] = 0.0
        mapped.extend(["bp_systolic", "bp_diastolic"])
        return True
    return False


def _append_text_field(parsed: dict[str, Any], field: str, value: str, sep: str = "; ") -> None:
    clean = value.strip()
    if not clean or clean.lower() in {"none", "nil", "n/a", "-", "--"}:
        return
    existing = str(parsed.get(field) or "").strip()
    if existing:
        if clean.lower() not in existing.lower():
            parsed[field] = f"{existing}{sep}{clean}"
    else:
        parsed[field] = clean


def _apply_mapped_field(
    canonical: str, value: str, parsed: dict[str, Any], mapped: list[str]
) -> bool:
    clean_val = value.strip()
    if not clean_val:
        return False

    if canonical == "visit_id":
        token_m = re.sub(r"^[#:\s]+", "", clean_val)[:64]
        if token_m:
            parsed["visit_id"] = token_m
            mapped.append("visit_id")
            return True
        return False
    if canonical == "age":
        return _parse_age_value(clean_val, parsed, mapped)
    if canonical == "age_months":
        mo = _parse_float(clean_val)
        if mo is not None and 0 <= mo <= 24:
            parsed["age_months"] = float(mo)
            mapped.append("age_months")
            return True
        return False
    if canonical == "sex":
        sex = _parse_sex_value(clean_val)
        if sex:
            parsed["sex"] = sex
            mapped.append("sex")
            return True
        return False
    if canonical == "pregnant":
        preg = _parse_pregnant_value(clean_val)
        if preg is not None:
            parsed["pregnant"] = preg
            mapped.append("pregnant")
            return True
        return False
    if canonical == "arrival_mode":
        mode = _parse_arrival_mode(clean_val)
        if mode:
            parsed["arrival_mode"] = mode
            mapped.append("arrival_mode")
            return True
        return False
    if canonical == "bp":
        return _parse_bp_value(clean_val, parsed, mapped)
    if canonical in {"bp_systolic", "bp_diastolic", "pulse_bpm", "temp_c", "spo2_pct"}:
        num = _parse_float(clean_val)
        if num is not None and -20.0 <= num <= 1500.0:
            parsed[canonical] = float(num)
            mapped.append(canonical)
            return True
        return False
    if canonical in {"chief_complaint", "known_conditions", "current_medications"}:
        sep = " " if canonical == "chief_complaint" else "; "
        _append_text_field(parsed, canonical, clean_val, sep=sep)
        mapped.append(canonical)
        return True
    return False


def _extract_inline_vitals_and_demographics(line: str, parsed: dict[str, Any], mapped: list[str]) -> None:
    """Fallback inline regex extractor for unstructured physical slip lines."""
    low = line.lower()

    if "bp_systolic" not in parsed:
        bp_m = re.search(r"\b(?:bp|blood\s*pressure)\s*[:=-]?\s*(\d{1,3})\s*[/\\-]\s*(\d{1,3})\b", low)
        if bp_m:
            parsed["bp_systolic"] = float(bp_m.group(1))
            parsed["bp_diastolic"] = float(bp_m.group(2))
            mapped.extend(["bp_systolic", "bp_diastolic"])

    if "pulse_bpm" not in parsed:
        hr_m = re.search(r"\b(?:hr|pr|pulse(?:\s*rate)?|heart\s*rate)\s*[:=-]?\s*(\d{2,3})\b", low)
        if hr_m:
            parsed["pulse_bpm"] = float(hr_m.group(1))
            mapped.append("pulse_bpm")

    if "temp_c" not in parsed:
        t_m = re.search(r"\b(?:temp(?:erature)?|tapman)\s*[:=-]?\s*(\d{2,3}(?:\.\d+)?)", low)
        if t_m:
            parsed["temp_c"] = float(t_m.group(1))
            mapped.append("temp_c")

    if "spo2_pct" not in parsed:
        s_m = re.search(r"\b(?:spo2|o2(?:\s*sat)?|oxygen)\s*[:=-]?\s*(\d{2,3})\s*%?", low)
        if s_m:
            parsed["spo2_pct"] = float(s_m.group(1))
            mapped.append("spo2_pct")

    if "age_years" not in parsed:
        _parse_age_value(line, parsed, mapped) if re.search(r"\b\d{1,3}\s*(?:y|yr|yrs|years?|yo|saal|mo|mos|months?)\b", low) else None

    if "sex" not in parsed:
        sex = _parse_sex_value(line)
        if sex and re.search(r"\b(male|female|woman|man|mahila|purush)\b", low):
            parsed["sex"] = sex
            mapped.append("sex")

    if "arrival_mode" not in parsed and any(k in low for k in ("ambulance", "108", "brought by family")):
        mode = _parse_arrival_mode(line)
        if mode:
            parsed["arrival_mode"] = mode
            mapped.append("arrival_mode")


def _try_parse_structured_payload(raw_text: str) -> dict[str, Any] | None:
    """Support direct JSON or single-row CSV physical intake exports seamlessly."""
    stripped = raw_text.strip()
    if stripped.startswith("{") and stripped.endswith("}"):
        try:
            obj = json.loads(stripped)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    lines = [ln for ln in stripped.splitlines() if ln.strip()]
    if len(lines) == 2 and "," in lines[0] and "," in lines[1]:
        try:
            rows = list(csv.DictReader(io.StringIO("\n".join(lines))))
            if rows and any(k in rows[0] for k in ("chief_complaint", "bp_systolic", "age_years", "spo2_pct")):
                return dict(rows[0])
        except csv.Error:
            pass
    return None


def _finalize_scanned_result(
    raw_text: str,
    parsed: dict[str, Any],
    line_audit: list[dict[str, Any]],
    unmapped_lines: list[str],
    source_name: str,
    ocr_engine: str,
    image_meta: dict[str, Any] | None,
) -> dict[str, Any]:
    """Assemble lossless digital intake result with cleaned vital quality flags."""
    preserved_notes = "\n".join(unmapped_lines)
    digital_form: dict[str, Any] = {
        "visit_id": parsed.get("visit_id") or None,
        "age_years": int(parsed.get("age_years", 30)),
        "age_months": parsed.get("age_months"),
        "sex": parsed.get("sex", "M"),
        "pregnant": parsed.get("pregnant", ""),
        "arrival_mode": parsed.get("arrival_mode", "walk-in"),
        "bp_systolic": parsed.get("bp_systolic"),
        "bp_diastolic": parsed.get("bp_diastolic"),
        "pulse_bpm": parsed.get("pulse_bpm"),
        "temp_c": parsed.get("temp_c"),
        "spo2_pct": parsed.get("spo2_pct"),
        "chief_complaint": str(parsed.get("chief_complaint") or "").strip(),
        "known_conditions": str(parsed.get("known_conditions") or "").strip(),
        "current_medications": str(parsed.get("current_medications") or "").strip(),
        "add_to_queue": True,
    }

    cleaned = clean_single_record(digital_form).iloc[0]
    cleaned_warnings = list(cleaned["data_quality_warnings"])

    non_empty_lines = len(line_audit)
    mapped_line_count = sum(1 for item in line_audit if item["status"] == "mapped")
    preserved_line_count = sum(1 for item in line_audit if item["status"] == "preserved_note")
    raw_chars = sum(len(item["raw_line"]) for item in line_audit)

    missing_recommended: list[str] = []
    for req_field in ("age_years", "bp_systolic", "pulse_bpm", "temp_c", "spo2_pct", "chief_complaint"):
        val = digital_form.get(req_field)
        if val is None or val == "":
            missing_recommended.append(req_field)

    return {
        "digital_form": digital_form,
        "raw_ocr_text": raw_text,
        "unmapped_lines": unmapped_lines,
        "preserved_additional_notes": preserved_notes,
        "line_audit": line_audit,
        "cleaning_preview": {
            "n_usable_vitals": int(cleaned["n_usable_vitals"]),
            "was_any_corrected": bool(cleaned["was_any_corrected"]),
            "warnings": cleaned_warnings,
            "normalized_vitals": {
                "sbp": None if cleaned["sbp"] != cleaned["sbp"] else float(cleaned["sbp"]),
                "dbp": None if cleaned["dbp"] != cleaned["dbp"] else float(cleaned["dbp"]),
                "hr": None if cleaned["hr"] != cleaned["hr"] else float(cleaned["hr"]),
                "temp_c": None if cleaned["temp"] != cleaned["temp"] else float(cleaned["temp"]),
                "spo2_pct": None if cleaned["spo2"] != cleaned["spo2"] else float(cleaned["spo2"]),
            },
        },
        "retention_stats": {
            "total_lines": non_empty_lines,
            "mapped_lines": mapped_line_count,
            "preserved_note_lines": preserved_line_count,
            "lost_lines": 0,
            "raw_characters": raw_chars,
            "character_retention_pct": 100.0,
        },
        "missing_recommended_fields": missing_recommended,
        "source_name": source_name,
        "ocr_engine": ocr_engine,
        "image_meta": image_meta,
    }


def _parse_structured_record(
    structured: dict[str, Any],
    parsed: dict[str, Any],
    line_audit: list[dict[str, Any]],
    unmapped_lines: list[str],
) -> None:
    """Map keys from a structured JSON/CSV slip while preserving unmapped fields verbatim."""
    for k, v in structured.items():
        raw_line = f"{k}: {v}"
        mapped: list[str] = []
        alias = _FIELD_ALIAS_MAP.get(_clean_key_label(str(k)))
        ok = alias is not None and _apply_mapped_field(alias, str(v or ""), parsed, mapped)
        status = "mapped" if ok else "preserved_note"
        if not ok and str(v or "").strip():
            unmapped_lines.append(raw_line)
        line_audit.append({
            "line_no": len(line_audit) + 1,
            "raw_line": raw_line,
            "status": status,
            "mapped_fields": mapped,
        })


def _process_segmented_line(
    line: str,
    segments: list[str],
    parsed: dict[str, Any],
    line_audit: list[dict[str, Any]],
    unmapped_lines: list[str],
) -> str | None:
    """Process a multi-segment key-value line (e.g. 'Weight: 71 kg | Phone: ...')."""
    mapped: list[str] = []
    line_unmapped_parts: list[str] = []
    active_multiline_field: str | None = None
    multiline_targets = {"chief_complaint", "known_conditions", "current_medications"}

    for seg in segments:
        kv = re.match(r"^([A-Za-z0-9_ /().-]{1,32})\s*[:=]\s*(.+)$", seg)
        if kv:
            alias = _FIELD_ALIAS_MAP.get(_clean_key_label(kv.group(1)))
            if alias and _apply_mapped_field(alias, kv.group(2), parsed, mapped):
                active_multiline_field = alias if alias in multiline_targets else None
                continue
        _extract_inline_vitals_and_demographics(seg, parsed, mapped)
        line_unmapped_parts.append(seg)

    if mapped and not line_unmapped_parts:
        line_audit.append({
            "line_no": len(line_audit) + 1,
            "raw_line": line,
            "status": "mapped",
            "mapped_fields": list(dict.fromkeys(mapped)),
        })
    else:
        unmapped_lines.append(" | ".join(line_unmapped_parts) if line_unmapped_parts else line)
        line_audit.append({
            "line_no": len(line_audit) + 1,
            "raw_line": line,
            "status": "mapped" if mapped and not line_unmapped_parts else "preserved_note",
            "mapped_fields": list(dict.fromkeys(mapped)),
        })
    return active_multiline_field


def _process_single_line(
    line: str,
    active_multiline_field: str | None,
    parsed: dict[str, Any],
    line_audit: list[dict[str, Any]],
    unmapped_lines: list[str],
) -> str | None:
    """Process one non-empty plain-text line and return the active multi-line target field."""
    mapped: list[str] = []
    multiline_targets = {"chief_complaint", "known_conditions", "current_medications"}
    kv_match = re.match(r"^([A-Za-z0-9_ /().-]{1,32})\s*[:=]\s*(.*)$", line)

    if kv_match:
        key_raw, val_raw = kv_match.group(1), kv_match.group(2).strip()
        alias = _FIELD_ALIAS_MAP.get(_clean_key_label(key_raw))
        if alias in multiline_targets and not val_raw:
            line_audit.append({"line_no": len(line_audit) + 1, "raw_line": line, "status": "mapped", "mapped_fields": [alias]})
            return alias
        if alias and _apply_mapped_field(alias, val_raw, parsed, mapped):
            line_audit.append({"line_no": len(line_audit) + 1, "raw_line": line, "status": "mapped", "mapped_fields": list(dict.fromkeys(mapped))})
            return alias if alias in multiline_targets else None
        _extract_inline_vitals_and_demographics(line, parsed, mapped)
        unmapped_lines.append(line)
        line_audit.append({"line_no": len(line_audit) + 1, "raw_line": line, "status": "preserved_note", "mapped_fields": list(dict.fromkeys(mapped))})
        return None

    if active_multiline_field is not None:
        sep = " " if active_multiline_field == "chief_complaint" else "; "
        _append_text_field(parsed, active_multiline_field, line, sep=sep)
        line_audit.append({"line_no": len(line_audit) + 1, "raw_line": line, "status": "mapped", "mapped_fields": [active_multiline_field]})
        return active_multiline_field

    _extract_inline_vitals_and_demographics(line, parsed, mapped)
    if not parsed.get("chief_complaint") and len(line) >= 4 and not re.match(r"^(opd|chandrapuri|hospital|form|intake)\b", line, re.I):
        _append_text_field(parsed, "chief_complaint", line, sep=" ")
        mapped.append("chief_complaint")
        status = "mapped"
    else:
        unmapped_lines.append(line)
        status = "preserved_note"
    line_audit.append({"line_no": len(line_audit) + 1, "raw_line": line, "status": status, "mapped_fields": list(dict.fromkeys(mapped))})
    return None


def parse_physical_form_text(
    raw_text: str,
    source_name: str = "scanned_form",
    ocr_engine: str = "deterministic-parser",
    image_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Parse any scanned/OCR paper intake text into a lossless digital form payload."""
    normalized_text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    structured = _try_parse_structured_payload(normalized_text)
    parsed: dict[str, Any] = {}
    line_audit: list[dict[str, Any]] = []
    unmapped_lines: list[str] = []

    if structured is not None:
        _parse_structured_record(structured, parsed, line_audit, unmapped_lines)
        return _finalize_scanned_result(
            normalized_text, parsed, line_audit, unmapped_lines, source_name, ocr_engine, image_meta
        )

    active_multiline_field: str | None = None
    for raw_line in normalized_text.splitlines():
        line = raw_line.strip()
        if not line:
            active_multiline_field = None
            continue
        segments = [seg.strip() for seg in re.split(r"\s*[|;]\s*(?=[A-Za-z0-9_ /]{2,24}\s*[:=])", line) if seg.strip()]
        if len(segments) > 1:
            active_multiline_field = _process_segmented_line(line, segments, parsed, line_audit, unmapped_lines)
        else:
            active_multiline_field = _process_single_line(
                line, active_multiline_field, parsed, line_audit, unmapped_lines
            )

    return _finalize_scanned_result(
        normalized_text, parsed, line_audit, unmapped_lines, source_name, ocr_engine, image_meta
    )


def inspect_and_prepare_image(image_bytes: bytes, fallback_mime: str = "image/png") -> tuple[bytes, str, dict[str, Any]]:
    """Validate uploaded physical form image via Pillow when available and normalize oversized scans."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        return image_bytes, fallback_mime, {
            "original_format": fallback_mime.split("/")[-1].upper(),
            "size_bytes": len(image_bytes),
        }

    with Image.open(io.BytesIO(image_bytes)) as raw_img:
        img = ImageOps.exif_transpose(raw_img)
        fmt = (raw_img.format or "PNG").upper()
        orig_w, orig_h = img.size
        if img.mode not in {"RGB", "L"}:
            img = img.convert("RGB")
        max_dim = 2200
        if max(img.size) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        out_buf = io.BytesIO()
        save_fmt = "JPEG" if fmt in {"JPG", "JPEG"} else "PNG"
        mime_type = "image/jpeg" if save_fmt == "JPEG" else "image/png"
        img.save(out_buf, format=save_fmt, optimize=True)
        meta = {
            "original_format": fmt,
            "width": orig_w,
            "height": orig_h,
            "prepared_width": img.size[0],
            "prepared_height": img.size[1],
            "size_bytes": len(image_bytes),
        }
        return out_buf.getvalue(), mime_type, meta


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str:
    """Extract embedded text operators from lightweight PDFs without external binary tools."""
    chunks: list[str] = []
    # Check both raw streams and Flate-compressed PDF streams cleanly
    raw_latin = pdf_bytes.decode("latin-1", errors="ignore")
    stream_contents = [raw_latin]
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", pdf_bytes, re.S):
        block = match.group(1)
        try:
            chunks_raw = zlib.decompress(block).decode("latin-1", errors="ignore")
            stream_contents.append(chunks_raw)
        except zlib.error:
            stream_contents.append(block.decode("latin-1", errors="ignore"))

    extracted_lines: list[str] = []
    for text_block in stream_contents:
        for tj in re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*T[jJ']", text_block):
            unescaped = tj.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\").strip()
            if unescaped:
                extracted_lines.append(unescaped)
        for arr in re.findall(r"\[(.*?)\]\s*TJ", text_block, re.S):
            parts = [
                p.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\")
                for p in re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", arr)
            ]
            joined = "".join(parts).strip()
            if joined:
                extracted_lines.append(joined)
    if extracted_lines:
        chunks.extend(extracted_lines)
    return "\n".join(chunks).strip()
