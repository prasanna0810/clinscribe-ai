"""Speech-to-text.

* Demo Mode: returns a clearly labelled SAMPLE transcript (audio is not analysed).
* Local AI Mode: real transcription with faster-whisper. Model weights are
  never downloaded automatically unless WHISPER_ALLOW_DOWNLOAD=true.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Any

from ..config import settings

DEMO_FIELD_SAMPLES: dict[str, str] = {
    "clinical_history": "Known hypertensive, presenting with persistent cough and weight loss for two months.",
    "clinical_indication": "Persistent cough for six weeks, rule out mass.",
    "findings": "There is a well-defined lesion in the right upper lobe measuring 2.4 centimetres. No pleural effusion.",
    "impression": "Well-defined right upper lobe lesion measuring 2.4 centimetres. Further evaluation suggested.",
    "gross": "Received a single grey white tissue piece measuring 2 by 1.5 by 1 centimetres. Entirely submitted.",
    "microscopic": "Sections show fragments of tissue with chronic inflammatory infiltrate. No granuloma or malignancy seen.",
    "diagnosis": "Chronic nonspecific inflammation. No evidence of malignancy.",
    "comments": "Clinical correlation is suggested.",
    "recommendations": "Suggest follow-up CT in three months.",
    "search": "Kavya",
    "note": "Patient advised to bring previous imaging for comparison.",
    "default": "Sample dictated text for demonstration.",
}


@dataclass
class TranscriptionResult:
    text: str
    engine: str
    model: str
    simulated: bool
    language: str = "en"
    duration_sec: float = 0.0
    confidence: float | None = None
    segments: list[dict[str, Any]] = field(default_factory=list)


class TranscriptionError(RuntimeError):
    pass


def demo_transcribe(field_hint: str = "default", sample: str | None = None, duration: float = 0.0) -> TranscriptionResult:
    key = (field_hint or "default").split(":")[0]
    text = sample if sample else DEMO_FIELD_SAMPLES.get(key, DEMO_FIELD_SAMPLES["default"])
    return TranscriptionResult(text=text, engine="demo-sample", model="none (simulated)", simulated=True,
                               duration_sec=duration)


_model_lock = threading.Lock()
_model_cache: dict[str, Any] = {}


def whisper_available() -> tuple[bool, str]:
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        return False, "faster-whisper is not installed (install requirements-ai.txt or build with INSTALL_AI=true)."
    return True, "faster-whisper package installed."


def _load_model(model_name: str):
    ok, msg = whisper_available()
    if not ok:
        raise TranscriptionError(msg)
    from faster_whisper import WhisperModel

    with _model_lock:
        if model_name in _model_cache:
            return _model_cache[model_name]
        try:
            model = WhisperModel(
                model_name,
                device=settings.whisper_device,
                compute_type=settings.whisper_compute_type,
                download_root=settings.whisper_model_dir or None,
                local_files_only=not settings.whisper_allow_download,
            )
        except Exception as exc:  # noqa: BLE001 - surface a clean message
            raise TranscriptionError(
                f"Whisper model '{model_name}' could not be loaded. It is not downloaded automatically; "
                f"pre-download it or set WHISPER_ALLOW_DOWNLOAD=true. ({exc.__class__.__name__})"
            ) from exc
        _model_cache[model_name] = model
        return model


def whisper_loaded(model_name: str) -> bool:
    return model_name in _model_cache


def whisper_transcribe(audio_path: str, model_name: str, language: str | None = None) -> TranscriptionResult:
    model = _load_model(model_name)
    lang = None if not language or language == "auto" else language
    try:
        segments_iter, info = model.transcribe(
            audio_path, language=lang, vad_filter=True, beam_size=5,
            initial_prompt="Radiology and pathology clinical dictation. Measurements in centimetres and millimetres.",
        )
        segments = []
        for seg in segments_iter:
            segments.append({
                "start": round(seg.start, 2), "end": round(seg.end, 2), "text": seg.text.strip(),
                "avg_logprob": round(seg.avg_logprob, 3), "no_speech_prob": round(seg.no_speech_prob, 3),
                "unclear": seg.avg_logprob < -1.0 or seg.no_speech_prob > 0.6,
            })
    except Exception as exc:  # noqa: BLE001
        raise TranscriptionError(f"Transcription failed: {exc.__class__.__name__}") from exc
    text = " ".join(s["text"] for s in segments).strip()
    return TranscriptionResult(
        text=text, engine="faster-whisper", model=model_name, simulated=False,
        language=info.language or (lang or ""), duration_sec=round(info.duration or 0.0, 1),
        confidence=round(info.language_probability, 3) if info.language_probability else None,
        segments=segments,
    )
