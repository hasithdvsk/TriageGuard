"""Optional free-tier LLM & multilingual STT provider clients (Groq, NVIDIA NIM, Gemini).

Reads keys strictly from environment variables (never hardcoded). Always falls back
gracefully to TriageGuard's offline deterministic + ML engine when unconfigured or offline.
"""
from __future__ import annotations

import base64
from typing import Any

import httpx

from FULL_CODE.src.config import (
    GEMINI_API_KEY,
    GEMINI_CHAT_MODEL,
    GROQ_API_KEY,
    GROQ_CHAT_MODEL,
    GROQ_STT_MODEL,
    LLM_PROVIDER,
    NVIDIA_API_KEY,
    NVIDIA_CHAT_MODEL,
)

_GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
_GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
_NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
_GEMINI_URL_TEMPLATE = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

_LANG_NAMES: dict[str, str] = {
    "en-IN": "English",
    "hi-IN": "Hindi / Hinglish",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "mr-IN": "Marathi",
    "bn-IN": "Bengali",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "gu-IN": "Gujarati",
    "pa-IN": "Punjabi",
    "ur-IN": "Urdu",
}


def get_provider_status() -> dict[str, Any]:
    """Return non-secret availability status for configured free-tier AI providers."""
    configured = {
        "groq": bool(GROQ_API_KEY),
        "nvidia": bool(NVIDIA_API_KEY),
        "gemini": bool(GEMINI_API_KEY),
    }
    order = _provider_order(LLM_PROVIDER)
    active_llm = next((p for p in order if configured.get(p)), "offline")
    return {
        "preferred_provider": LLM_PROVIDER,
        "active_llm": active_llm,
        "stt_available": bool(GROQ_API_KEY),
        "vision_available": bool(GEMINI_API_KEY),
        "stt_provider": "groq-whisper" if GROQ_API_KEY else "browser-web-speech",
        "configured": configured,
        "models": {
            "groq_chat": GROQ_CHAT_MODEL,
            "groq_stt": GROQ_STT_MODEL,
            "nvidia_chat": NVIDIA_CHAT_MODEL,
            "gemini_chat": GEMINI_CHAT_MODEL,
        },
    }


def _provider_order(preferred: str) -> list[str]:
    all_providers = ["groq", "nvidia", "gemini"]
    if preferred in all_providers:
        return [preferred] + [p for p in all_providers if p != preferred]
    return all_providers


def transcribe_audio_with_groq(
    audio_bytes: bytes,
    filename: str = "voice.webm",
    content_type: str = "audio/webm",
    language: str = "auto",
) -> str:
    """Transcribe multilingual speech audio via Groq's free-tier Whisper endpoint."""
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured in .env")
    if not audio_bytes:
        raise ValueError("Empty audio payload")

    data: dict[str, str] = {"model": GROQ_STT_MODEL, "response_format": "json"}
    if language and language != "auto" and "-" in language:
        data["language"] = language.split("-", 1)[0].lower()

    files = {"file": (filename or "voice.webm", audio_bytes, content_type or "audio/webm")}
    headers = {"Authorization": f"Bearer {GROQ_API_KEY}"}
    with httpx.Client(timeout=15.0) as client:
        resp = client.post(_GROQ_STT_URL, headers=headers, data=data, files=files)
        resp.raise_for_status()
        payload = resp.json()
    return str(payload.get("text", "")).strip()


def _call_openai_compatible(url: str, api_key: str, model: str, system_prompt: str, user_prompt: str) -> str:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    body = {
        "model": model,
        "temperature": 0.2,
        "max_tokens": 220,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    with httpx.Client(timeout=8.0) as client:
        resp = client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        return ""
    return str(choices[0].get("message", {}).get("content", "")).strip()


def _call_gemini(api_key: str, model: str, system_prompt: str, user_prompt: str) -> str:
    url = _GEMINI_URL_TEMPLATE.format(model=model)
    headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
    body = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 220},
    }
    with httpx.Client(timeout=8.0) as client:
        resp = client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        return ""
    parts = candidates[0].get("content", {}).get("parts") or []
    return "".join(str(p.get("text", "")) for p in parts).strip()


def generate_grounded_reply(
    query: str,
    grounded_facts: str,
    target_language: str,
    preferred_provider: str = LLM_PROVIDER,
) -> tuple[str | None, str]:
    """Generate a concise reply grounded on TriageGuard facts using the first working free provider.

    Returns (reply_text, provider_name). Returns (None, "offline") when no provider is configured or all fail.
    """
    lang_name = _LANG_NAMES.get(target_language, "English")
    system_prompt = (
        "You are TriageGuard, a clinician-assisting OPD triage helper (NOT for independent clinical diagnosis). "
        f"Reply concisely in {lang_name} using ONLY the verified TriageGuard facts provided below. "
        "Never alter the triage level, department, or rules from the verified facts."
    )
    user_prompt = f"User query: {query}\n\nVerified TriageGuard facts:\n{grounded_facts}"

    for provider in _provider_order(preferred_provider):
        try:
            if provider == "groq" and GROQ_API_KEY:
                text = _call_openai_compatible(_GROQ_CHAT_URL, GROQ_API_KEY, GROQ_CHAT_MODEL, system_prompt, user_prompt)
                if text:
                    return text, "groq"
            elif provider == "nvidia" and NVIDIA_API_KEY:
                text = _call_openai_compatible(_NVIDIA_CHAT_URL, NVIDIA_API_KEY, NVIDIA_CHAT_MODEL, system_prompt, user_prompt)
                if text:
                    return text, "nvidia"
            elif provider == "gemini" and GEMINI_API_KEY:
                text = _call_gemini(GEMINI_API_KEY, GEMINI_CHAT_MODEL, system_prompt, user_prompt)
                if text:
                    return text, "gemini"
        except Exception:
            continue

    return None, "offline"


def extract_form_text_with_gemini_vision(image_bytes: bytes, mime_type: str = "image/png") -> str | None:
    """Transcribe every printed and handwritten line of a scanned physical intake form via Gemini Vision."""
    if not GEMINI_API_KEY or not image_bytes:
        return None
    url = _GEMINI_URL_TEMPLATE.format(model=GEMINI_CHAT_MODEL)
    headers = {"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY}
    prompt = (
        "Transcribe this scanned physical hospital OPD intake form completely line by line as plain `Key: Value` "
        "and verbatim note lines. Preserve every number, unit, vital sign, checked box ([x]), complaint, "
        "comorbidity, medication, patient/token identifier, allergy, and handwritten margin remark exactly as written "
        "so ZERO data is lost. Return only the transcribed lines without markdown fences."
    )
    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": prompt},
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        }
                    },
                ],
            }
        ],
        "generationConfig": {"temperature": 0.0, "maxOutputTokens": 900},
    }
    try:
        with httpx.Client(timeout=18.0) as client:
            resp = client.post(url, headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()
        candidates = data.get("candidates") or []
        if not candidates:
            return None
        parts = candidates[0].get("content", {}).get("parts") or []
        text = "".join(str(p.get("text", "")) for p in parts).strip()
        return text or None
    except Exception:
        return None
