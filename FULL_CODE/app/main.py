"""FastAPI HTTP interface layer for TriageGuard (OPD Clinical Decision Support)."""
from __future__ import annotations

import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from FULL_CODE.src.config import (  # noqa: E402
    CORS_ORIGINS,
    DEBUG,
    DEPARTMENTS,
    DISCLAIMER,
    MODELS_DIR,
    RED_FLAG_CODES,
)

from .assistant import answer_query  # noqa: E402
from .schemas import BatchRequest, ChatRequest, IntakeVisit, OverrideRequest  # noqa: E402
from .service import SAMPLE_PRESETS, TriageService  # noqa: E402

STATIC_DIR = Path(__file__).resolve().parent / "static"
FRONTEND_DIST_DIR = Path(__file__).resolve().parent / "frontend" / "dist"

service = TriageService()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Warm up the triage engine and seed the initial OPD queue on server startup."""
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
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


def _wants_html(request: Request) -> bool:
    return "text/html" in request.headers.get("accept", "").lower()


@app.get("/")
@app.get("/triage")
def serve_frontend() -> FileResponse:
    return FileResponse(str(_frontend_index()))


@app.get("/health")
def health() -> dict[str, Any]:
    loaded = True
    err: str | None = None
    try:
        service.get_engine()
    except Exception as exc:
        loaded = False
        err = str(exc)
    return {
        "status": "ok" if loaded else "model_missing",
        "model_loaded": loaded,
        "error": err,
        "disclaimer": DISCLAIMER,
        "n_departments": len(DEPARTMENTS),
        "n_red_flags": len(RED_FLAG_CODES),
        "queue_size": len(service.queue),
    }


@app.post("/triage")
def triage_single(visit: IntakeVisit) -> dict[str, Any]:
    return service.assess_visit(visit)


@app.post("/triage/batch")
def triage_batch(req: BatchRequest) -> dict[str, Any]:
    details = service.assess_batch(req.visits)
    return {"count": len(details), "disclaimer": DISCLAIMER, "predictions": details}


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
) -> dict[str, Any] | FileResponse:
    if _wants_html(request) and (FRONTEND_DIST_DIR / "index.html").exists():
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
    items = service.get_waiting_queue(mode)
    return {"mode": mode, "count": len(items), "queue": items}


@app.post("/queue/seed")
def reset_seed_queue(count: int = Query(12, ge=3, le=30)) -> dict[str, int]:
    return {"seeded": service.reseed_queue(count)}


@app.post("/queue/{visit_id}/complete")
def complete_visit(visit_id: str) -> dict[str, str]:
    if not service.complete_visit(visit_id):
        raise HTTPException(status_code=404, detail="Visit not found in queue")
    return {"status": "completed", "visit_id": visit_id}


@app.post("/override")
def record_override(req: OverrideRequest) -> dict[str, Any]:
    entry = service.record_override(req)
    return {"status": "recorded", "override": entry}


@app.get("/overrides")
def get_overrides() -> dict[str, Any]:
    return {"count": len(service.overrides), "overrides": service.overrides[:50]}


@app.post("/assistant/chat")
def assistant_chat(req: ChatRequest) -> dict[str, Any]:
    return answer_query(req, service)


@app.get("/reference")
def get_reference() -> dict[str, Any]:
    return {
        "departments": DEPARTMENTS,
        "red_flag_codes": RED_FLAG_CODES,
        "disclaimer": DISCLAIMER,
    }
