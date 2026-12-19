"""FastAPI HTTP interface layer for TriageGuard (OPD Clinical Decision Support)."""
from __future__ import annotations

import json
import sys
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from FULL_CODE.src.config import (  # noqa: E402
    AUTH_REQUIRED,
    CORS_ORIGINS,
    DEBUG,
    DEPARTMENTS,
    DISCLAIMER,
    MODELS_DIR,
    RED_FLAG_CODES,
)

from FULL_CODE.src.form_scanner import (  # noqa: E402
    extract_text_from_pdf_bytes,
    inspect_and_prepare_image,
    parse_physical_form_text,
)

from .assistant import answer_query, extract_intake_hints  # noqa: E402
from .auth import issue_clinician_token, require_clinician, verify_clinician_token, verify_pin  # noqa: E402
from .providers import (  # noqa: E402
    extract_form_text_with_gemini_vision,
    get_provider_status,
    transcribe_audio_with_groq,
)
from .schemas import (  # noqa: E402
    AssignDoctorRequest,
    BatchRequest,
    ChatRequest,
    ConcurrentIntakeRequest,
    IntakeVisit,
    LoginRequest,
    OverrideRequest,
    RetriageRequest,
    ScanFormTextRequest,
)
from .service import SAMPLE_PRESETS, TriageService  # noqa: E402

STATIC_DIR = Path(__file__).resolve().parent / "static"
FRONTEND_DIR = Path(__file__).resolve().parent / "frontend"
FRONTEND_DIST_DIR = FRONTEND_DIR / "dist"
FRONTEND_PUBLIC_DIR = FRONTEND_DIR / "public"

service = TriageService()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Warm up the triage engine and seed the persistent SQLite OPD queue on startup."""
    try:
        service.get_engine()
        service.seed_initial_queue(12)
    except Exception:
        pass
    yield


app = FastAPI(
    title="TriageGuard — Chandrapuri OPD Clinical Decision Support",
    description="Clinician-assisting hybrid ML + clinical rules OPD triage API. Synthetic data only; not for clinical use.",
    version="1.0.0",
    debug=DEBUG,
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Clinician-Token"],
)

if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="frontend-assets")
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _frontend_index() -> Path:
    dist_index = FRONTEND_DIST_DIR / "index.html"
    if dist_index.exists():
        return dist_index
    static_index = STATIC_DIR / "index.html"
    if static_index.exists():
        return static_index
    raise HTTPException(status_code=404, detail="Frontend index.html not found")


def _public_asset(filename: str) -> Path:
    for base in (FRONTEND_DIST_DIR, FRONTEND_PUBLIC_DIR):
        candidate = base / filename
        if candidate.is_file():
            return candidate
    raise HTTPException(status_code=404, detail=f"{filename} not found")


def _wants_html(request: Request) -> bool:
    return "text/html" in request.headers.get("accept", "").lower()


@app.get("/")
@app.get("/dashboard")
@app.get("/triage")
@app.get("/scan")
@app.get("/simultaneous")
@app.get("/batch")
@app.get("/rules")
def serve_frontend() -> FileResponse:
    return FileResponse(str(_frontend_index()))


@app.get("/manifest.webmanifest")
def serve_manifest() -> FileResponse:
    return FileResponse(str(_public_asset("manifest.webmanifest")), media_type="application/manifest+json")


@app.get("/sw.js")
def serve_service_worker() -> FileResponse:
    return FileResponse(str(_public_asset("sw.js")), media_type="application/javascript")


@app.get("/favicon.ico")
def serve_favicon() -> FileResponse:
    return FileResponse(str(_public_asset("favicon.ico")), media_type="image/x-icon")


@app.get("/favicon-32x32.png")
def serve_favicon_32() -> FileResponse:
    return FileResponse(str(_public_asset("favicon-32x32.png")), media_type="image/png")


@app.get("/icon-192.png")
def serve_icon_192() -> FileResponse:
    return FileResponse(str(_public_asset("icon-192.png")), media_type="image/png")


@app.get("/icon-512.png")
def serve_icon_512() -> FileResponse:
    return FileResponse(str(_public_asset("icon-512.png")), media_type="image/png")


@app.get("/auth/status")
def auth_status(request: Request) -> dict[str, Any]:
    token = request.headers.get("x-clinician-token")
    claims = verify_clinician_token(token) if token else None
    return {
        "auth_required": AUTH_REQUIRED,
        "authenticated": (not AUTH_REQUIRED) or (claims is not None),
        "clinician_name": claims["sub"] if claims else None,
    }


@app.post("/auth/login")
def auth_login(req: LoginRequest) -> dict[str, Any]:
    if not verify_pin(req.pin):
        raise HTTPException(status_code=401, detail="Invalid clinician PIN")
    token = issue_clinician_token(req.clinician_name)
    return {
        "token": token,
        "clinician_name": req.clinician_name.strip(),
        "expires_in_hours": 12,
    }


@app.get("/health")
def health() -> dict[str, Any]:
    model_loaded = service.is_model_loaded()
    engine_ready = True
    err: str | None = None
    try:
        service.get_engine()
    except Exception as exc:
        engine_ready = False
        err = str(exc)
    return {
        "status": "ok" if model_loaded else ("rules_fallback" if engine_ready else "model_missing"),
        "model_loaded": model_loaded,
        "engine_mode": "ml_hybrid" if model_loaded else "rules_fallback",
        "error": err,
        "disclaimer": DISCLAIMER,
        "n_departments": len(DEPARTMENTS),
        "n_red_flags": len(RED_FLAG_CODES),
        "queue_size": service.queue_size,
        "auth_required": AUTH_REQUIRED,
    }


@app.post("/triage")
def triage_single(visit: IntakeVisit) -> dict[str, Any]:
    return service.assess_visit(visit)


@app.post("/triage/batch")
def triage_batch(req: BatchRequest) -> dict[str, Any]:
    details = service.assess_batch(req.visits, add_to_queue=req.add_to_queue)
    return {"count": len(details), "disclaimer": DISCLAIMER, "predictions": details}


@app.post("/triage/concurrent")
def triage_concurrent(req: ConcurrentIntakeRequest) -> dict[str, Any]:
    """Assess multiple patients submitted at the exact same time and return bay dispatch order."""
    return service.assess_concurrent_arrivals(
        visits=req.visits,
        available_bays=req.available_bays,
        add_to_queue=req.add_to_queue,
    )


@app.get("/samples")
def get_samples() -> dict[str, Any]:
    return {"samples": SAMPLE_PRESETS}


@app.get("/metrics", response_model=None)
def get_metrics(request: Request) -> dict[str, Any] | FileResponse:
    if _wants_html(request) and (FRONTEND_DIST_DIR / "index.html").exists():
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    try:
        return service.load_metrics_payload()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/simulation")
def get_simulation() -> dict[str, Any]:
    sim_path = MODELS_DIR / "queue_simulation.json"
    if not sim_path.exists():
        raise HTTPException(status_code=404, detail="Queue simulation not found.")
    with open(sim_path, encoding="utf-8") as f:
        return json.load(f)


@app.get("/queue", response_model=None)
def get_queue(
    request: Request,
    mode: str = Query("priority", pattern="^(priority|fcfs)$"),
    department: str | None = Query(default=None, max_length=100),
) -> dict[str, Any] | FileResponse:
    if _wants_html(request) and (FRONTEND_DIST_DIR / "index.html").exists():
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    dept_filter = department.strip() if department and department.strip() else None
    items = service.get_waiting_queue(mode, department=dept_filter)
    return {
        "mode": mode,
        "department": dept_filter,
        "count": len(items),
        "queue_version": service.queue_version,
        "queue": items,
    }


@app.get("/queue/stream")
def stream_queue_events(once: bool = Query(default=False)) -> StreamingResponse:
    """Server-Sent Events endpoint pushing live queue updates to connected dashboards."""

    def event_gen() -> Iterator[str]:
        last_ver = service.queue_version
        yield f"data: {json.dumps({'queue_version': last_ver, 'event': 'connected'})}\n\n"
        if once:
            return
        while True:
            new_ver = service.wait_for_queue_change(last_ver, timeout=15.0)
            event_name = "queue_updated" if new_ver != last_ver else "heartbeat"
            last_ver = new_ver
            yield f"data: {json.dumps({'queue_version': last_ver, 'event': event_name})}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/queue/seed")
def reset_seed_queue(
    count: int = Query(12, ge=3, le=30),
    _clinician: str = Depends(require_clinician),
) -> dict[str, int]:
    return {"seeded": service.reseed_queue(count)}


@app.post("/queue/{visit_id}/complete")
def complete_visit(
    visit_id: str,
    _clinician: str = Depends(require_clinician),
) -> dict[str, str]:
    if not service.complete_visit(visit_id):
        raise HTTPException(status_code=404, detail="Visit not found in queue")
    return {"status": "completed", "visit_id": visit_id}


@app.post("/queue/{visit_id}/assign")
def assign_doctor(
    visit_id: str,
    req: AssignDoctorRequest,
    _clinician: str = Depends(require_clinician),
) -> dict[str, str]:
    if not service.assign_doctor(visit_id, req.assigned_doctor):
        raise HTTPException(status_code=404, detail="Visit not found in queue")
    return {"status": "assigned", "visit_id": visit_id, "assigned_doctor": req.assigned_doctor}


@app.post("/queue/{visit_id}/retriage")
def retriage_visit(
    visit_id: str,
    req: RetriageRequest,
    _clinician: str = Depends(require_clinician),
) -> dict[str, Any]:
    updated = service.retriage_visit(visit_id, req)
    if updated is None:
        raise HTTPException(status_code=404, detail="Visit not found in queue")
    return updated


@app.post("/override")
def record_override(
    req: OverrideRequest,
    clinician: str = Depends(require_clinician),
) -> dict[str, Any]:
    entry = service.record_override(req, authenticated_clinician=clinician)
    return {"status": "recorded", "override": entry}


@app.get("/overrides")
def get_overrides() -> dict[str, Any]:
    items = service.get_overrides()
    return {"count": len(items), "overrides": items}


@app.get("/assistant/providers")
def assistant_providers() -> dict[str, Any]:
    return get_provider_status()


@app.post("/assistant/transcribe")
async def assistant_transcribe(
    file: UploadFile = File(...),
    language: str = Form(default="auto"),
) -> dict[str, str]:
    max_bytes = 10 * 1024 * 1024
    audio_bytes = await file.read(max_bytes + 1)
    if len(audio_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail="Audio file exceeds 10 MB limit")
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording")
    try:
        transcript = transcribe_audio_with_groq(
            audio_bytes,
            filename=file.filename or "voice.webm",
            content_type=file.content_type or "audio/webm",
            language=language,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Speech transcription failed: {exc}") from exc
    return {"transcript": transcript, "provider": "groq-whisper"}


@app.post("/assistant/chat")
def assistant_chat(req: ChatRequest) -> dict[str, Any]:
    return answer_query(req, service)


@app.post("/assistant/parse-intake")
def assistant_parse_intake(req: ChatRequest) -> dict[str, Any]:
    hints = extract_intake_hints(req.message)
    return {"hints": hints, "chief_complaint": req.message.strip()}


@app.post("/intake/parse-scan-text")
def intake_parse_scan_text(req: ScanFormTextRequest) -> dict[str, Any]:
    """Convert raw OCR or scanned paper-form text into a lossless digital intake form."""
    return parse_physical_form_text(
        raw_text=req.raw_text,
        source_name=req.source_name,
        ocr_engine=req.ocr_engine,
    )


@app.post("/intake/scan-form")
async def intake_scan_form(
    file: UploadFile = File(...),
    ocr_text: str = Form(default=""),
) -> dict[str, Any]:
    """Scan an uploaded physical intake form (image, PDF, or text slip) with zero data loss."""
    max_bytes = 10 * 1024 * 1024
    raw_bytes = await file.read(max_bytes + 1)
    if len(raw_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail="Uploaded form exceeds 10 MB limit")
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded form file is empty")

    filename = (file.filename or "scanned_form").strip()
    lower_name = filename.lower()
    content_type = (file.content_type or "").lower()
    supplied_ocr = ocr_text.strip()

    if lower_name.endswith((".txt", ".csv", ".json", ".md")) or content_type.startswith("text/") or content_type == "application/json":
        decoded = raw_bytes.decode("utf-8", errors="replace")
        return parse_physical_form_text(decoded, source_name=filename, ocr_engine="direct-text-decode")

    if lower_name.endswith(".pdf") or content_type == "application/pdf":
        extracted = extract_text_from_pdf_bytes(raw_bytes) or supplied_ocr
        if not extracted:
            raise HTTPException(
                status_code=422,
                detail="No selectable text found inside scanned PDF. Upload as PNG/JPG image or paste OCR text.",
            )
        engine = "pdf-stream-parser" if extracted != supplied_ocr else "client-ocr+pdf"
        return parse_physical_form_text(extracted, source_name=filename, ocr_engine=engine)

    allowed_image_ext = (".png", ".jpg", ".jpeg", ".webp", ".bmp")
    if not (lower_name.endswith(allowed_image_ext) or content_type.startswith("image/")):
        raise HTTPException(status_code=415, detail="Unsupported file format. Upload PNG, JPG, WebP, BMP, PDF, TXT, CSV, or JSON.")

    try:
        prepared_bytes, norm_mime, image_meta = inspect_and_prepare_image(
            raw_bytes, fallback_mime=content_type or "image/png"
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or unreadable image file: {exc}") from exc

    vision_text = extract_form_text_with_gemini_vision(prepared_bytes, mime_type=norm_mime)
    if vision_text:
        return parse_physical_form_text(
            vision_text,
            source_name=filename,
            ocr_engine="gemini-vision",
            image_meta=image_meta,
        )

    if supplied_ocr:
        return parse_physical_form_text(
            supplied_ocr,
            source_name=filename,
            ocr_engine="browser-tesseract",
            image_meta=image_meta,
        )

    raise HTTPException(
        status_code=422,
        detail="No OCR transcript provided and cloud Vision API is not configured. Use browser OCR scan on this page.",
    )


@app.get("/reference")
def get_reference() -> dict[str, Any]:
    return {
        "departments": DEPARTMENTS,
        "red_flag_codes": RED_FLAG_CODES,
        "disclaimer": DISCLAIMER,
    }
