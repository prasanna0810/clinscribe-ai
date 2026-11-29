"""AI status, field-level transcription and voice command endpoints."""
from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_app_settings
from ..services import transcription
from ..services.voice_commands import SUPPORTED_EXAMPLES, parse_command
from .reports import save_audio

router = APIRouter(prefix="/api", tags=["ai"])
_last_check: dict = {}


def ollama_status(url: str, model: str) -> dict:
    try:
        resp = httpx.get(f"{url.rstrip('/')}/api/tags", timeout=3.0)
        resp.raise_for_status()
        names = [m.get("name", "") for m in resp.json().get("models", [])]
        has_model = any(n == model or n.split(":")[0] == model or n.startswith(model) for n in names)
        return {"reachable": True, "models": names, "model_available": has_model,
                "message": "Model available" if has_model else f"Ollama reachable but '{model}' is not pulled. Run: ollama pull {model}"}
    except Exception as exc:  # noqa: BLE001
        return {"reachable": False, "models": [], "model_available": False,
                "message": f"Ollama not reachable at {url} ({exc.__class__.__name__})."}


@router.get("/ai/status")
def ai_status(db: Session = Depends(get_db)):
    cfg = get_app_settings(db)
    whisper_ok, whisper_msg = transcription.whisper_available()
    status = {
        "app_mode": cfg["app_mode"],
        "allow_mode_switch": cfg["allow_mode_switch"],
        "whisper": {
            "engine": "faster-whisper", "installed": whisper_ok, "message": whisper_msg,
            "model": cfg["ai"]["whisper_model"], "loaded": transcription.whisper_loaded(cfg["ai"]["whisper_model"]),
            "language": cfg["ai"]["whisper_language"], "auto_download": settings.whisper_allow_download,
            "device": settings.whisper_device, "compute_type": settings.whisper_compute_type,
        },
        "ollama": {"url": cfg["ai"]["ollama_url"], "model": cfg["ai"]["ollama_model"],
                   **ollama_status(cfg["ai"]["ollama_url"], cfg["ai"]["ollama_model"])},
        "structuring_engine": "Ollama LLM" if cfg["app_mode"] == "local_ai" else "Rule-based demo structurer (simulated, not AI)",
        "transcription_engine": "faster-whisper" if cfg["app_mode"] == "local_ai" else "Demo sample transcripts (simulated)",
        "database": "PostgreSQL" if settings.database_url.startswith("postgresql") else "SQLite",
        "checked_at": datetime.utcnow().isoformat(),
        "languages": [{"code": "auto", "label": "Auto-detect"}, {"code": "en", "label": "English"},
                      {"code": "hi", "label": "Hindi"}, {"code": "te", "label": "Telugu"}],
        "whisper_models": ["tiny", "base", "small", "medium", "large-v3"],
    }
    status["local_ai_ready"] = bool(whisper_ok and status["ollama"]["model_available"])
    _last_check.update(status)
    return status


@router.post("/transcribe")
async def transcribe_field(
    audio: UploadFile | None = File(default=None),
    field_hint: str = Form(default="default"),
    language: str = Form(default=""),
    duration: float = Form(default=0.0),
    db: Session = Depends(get_db),
):
    """Stateless transcription for field-level VoiceInput and the voice assistant."""
    cfg = get_app_settings(db)
    if cfg["app_mode"] != "local_ai":
        return transcription.demo_transcribe(field_hint, duration=duration).__dict__
    if audio is None:
        raise HTTPException(422, "Audio is required in Local AI Mode.")
    path, _ = await save_audio(audio)
    try:
        result = transcription.whisper_transcribe(path, cfg["ai"]["whisper_model"], language or cfg["ai"]["whisper_language"])
    except transcription.TranscriptionError as exc:
        raise HTTPException(502, f"{exc} Switch to Demo Mode explicitly if you want simulated processing.") from exc
    finally:
        try:
            os.remove(path)  # field-level audio is not retained
        except OSError:
            pass
    return result.__dict__


class CommandIn(BaseModel):
    text: str


@router.post("/voice/command")
def voice_command(body: CommandIn):
    return parse_command(body.text).to_dict()


@router.get("/voice/examples")
def voice_examples():
    return SUPPORTED_EXAMPLES


@router.get("/health")
def health():
    static_ok = Path(settings.static_dir, "index.html").exists()
    return {"status": "ok", "app": settings.app_name, "frontend_built": static_ok, "time": datetime.utcnow().isoformat()}
