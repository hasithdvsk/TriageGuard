"""Lightweight HMAC-signed clinician session tokens for protected clinical actions."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import Header, HTTPException

from FULL_CODE.src.config import AUTH_REQUIRED, CLINICIAN_PIN, SESSION_SECRET

_TOKEN_TTL_SECONDS = 12 * 3600


def verify_pin(pin: str) -> bool:
    """Constant-time comparison against configured clinician PIN."""
    return hmac.compare_digest(pin.strip(), CLINICIAN_PIN)


def issue_clinician_token(clinician_name: str) -> str:
    """Create an HMAC-SHA256 signed session token valid for 12 hours."""
    payload = json.dumps({"sub": clinician_name.strip() or "Duty Triage Nurse", "exp": int(time.time()) + _TOKEN_TTL_SECONDS})
    b64 = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii")
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_clinician_token(token: str) -> dict[str, str | int] | None:
    """Verify signature and expiration of a clinician session token."""
    if "." not in token:
        return None
    b64, sig = token.split(".", 1)
    expected = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(b64.encode("ascii")).decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return data
    except Exception:
        return None


def require_clinician(x_clinician_token: str | None = Header(default=None)) -> str:
    """FastAPI dependency enforcing valid clinician token on mutating clinical actions."""
    if not AUTH_REQUIRED:
        return "Duty Triage Nurse"
    if not x_clinician_token:
        raise HTTPException(status_code=401, detail="Clinician authentication required. Unlock with clinician PIN first.")
    data = verify_clinician_token(x_clinician_token)
    if data is None:
        raise HTTPException(status_code=401, detail="Invalid or expired clinician session token.")
    return str(data.get("sub", "Duty Triage Nurse"))
