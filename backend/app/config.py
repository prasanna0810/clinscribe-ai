"""Application configuration.

All settings come from environment variables with safe defaults so the
application starts without a .env file, API keys or external services.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


def normalise_database_url(url: str) -> str:
    """Accept Render/Neon style URLs and select the installed psycopg driver."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


@dataclass
class Settings:
    app_name: str = "ClinScribe AI"
    # "demo" (default) or "local_ai"
    app_mode: str = field(default_factory=lambda: os.getenv("APP_MODE", "demo").strip().lower() or "demo")
    # Whether users may switch mode from the UI (disable on public hosting)
    allow_mode_switch: bool = field(default_factory=lambda: _bool("ALLOW_MODE_SWITCH", True))
    database_url: str = field(
        default_factory=lambda: normalise_database_url(
            os.getenv("DATABASE_URL", "") or f"sqlite:///{(BASE_DIR / 'data' / 'clinscribe.db').as_posix()}"
        )
    )
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("DATA_DIR", str(BASE_DIR / "data"))))
    static_dir: Path = field(default_factory=lambda: Path(os.getenv("STATIC_DIR", str(BASE_DIR / "static"))))
    cors_origins: list[str] = field(default_factory=lambda: _list("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173"))
    seed_demo_data: bool = field(default_factory=lambda: _bool("SEED_DEMO_DATA", False))
    centre_name: str = field(default_factory=lambda: os.getenv("CENTRE_NAME", "ClinScribe Diagnostic Centre (Demo)"))

    # Local AI configuration (optional; never required for startup)
    whisper_model: str = field(default_factory=lambda: os.getenv("WHISPER_MODEL", "small"))
    whisper_device: str = field(default_factory=lambda: os.getenv("WHISPER_DEVICE", "auto"))
    whisper_compute_type: str = field(default_factory=lambda: os.getenv("WHISPER_COMPUTE_TYPE", "int8"))
    whisper_model_dir: str = field(default_factory=lambda: os.getenv("WHISPER_MODEL_DIR", ""))
    whisper_allow_download: bool = field(default_factory=lambda: _bool("WHISPER_ALLOW_DOWNLOAD", False))
    ollama_url: str = field(default_factory=lambda: os.getenv("OLLAMA_URL", "http://localhost:11434"))
    ollama_model: str = field(default_factory=lambda: os.getenv("OLLAMA_MODEL", "qwen2.5:3b-instruct"))
    ollama_timeout: float = field(default_factory=lambda: float(os.getenv("OLLAMA_TIMEOUT", "120")))

    max_upload_mb: int = field(default_factory=lambda: int(os.getenv("MAX_UPLOAD_MB", "25")))

    def __post_init__(self) -> None:
        if self.app_mode not in {"demo", "local_ai"}:
            self.app_mode = "demo"


settings = Settings()
