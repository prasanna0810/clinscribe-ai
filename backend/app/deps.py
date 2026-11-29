"""Request dependencies: current user, role checks, audit logging, runtime settings."""
from __future__ import annotations

import copy

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .config import settings
from .database import get_db

SPECIALIST_FOR = {"radiology": "radiologist", "pathology": "pathologist"}


def get_current_user(
    db: Session = Depends(get_db), x_user_id: str | None = Header(default=None, alias="X-User-Id")
) -> models.User:
    """Prototype identity: the UI's active profile sends X-User-Id."""
    user = None
    if x_user_id and x_user_id.isdigit():
        user = db.get(models.User, int(x_user_id))
    if user is None:
        user = db.scalar(select(models.User).where(models.User.active.is_(True)).order_by(models.User.id))
    if user is None or not user.active:
        raise HTTPException(401, "No clinician profile configured yet. Complete first-time setup.")
    return user


def require_roles(*roles: str):
    def checker(user: models.User = Depends(get_current_user)) -> models.User:
        if user.role not in roles:
            raise HTTPException(403, f"This action requires role: {', '.join(roles)}.")
        return user

    return checker


def audit(db: Session, user: models.User | None, action: str, entity: str, entity_id: int | None, detail: str = "") -> None:
    db.add(models.AuditLog(user_id=user.id if user else None, action=action, entity=entity, entity_id=entity_id, detail=detail))


DEFAULT_APP_SETTINGS = {
    "centre_name": settings.centre_name,
    "default_department": "radiology",
    "language": "en",
    "recording": {"insert_mode": "append", "max_seconds": 300, "browser_speech": "ask"},
    "notifications": {"pending_alerts": True, "critical_alerts": True, "daily_summary": False},
    "formatting": {"uppercase_headings": True, "include_synoptic_table": True, "footer_note": ""},
    "ai": {
        "whisper_model": settings.whisper_model,
        "whisper_language": "auto",
        "ollama_url": settings.ollama_url,
        "ollama_model": settings.ollama_model,
    },
}


def _merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (override or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


def get_app_settings(db: Session) -> dict:
    row = db.get(models.AppSetting, "app")
    merged = _merge(DEFAULT_APP_SETTINGS, row.value if row else {})
    merged["app_mode"] = merged.get("app_mode", settings.app_mode) if settings.allow_mode_switch else settings.app_mode
    if merged["app_mode"] not in {"demo", "local_ai"}:
        merged["app_mode"] = "demo"
    merged["allow_mode_switch"] = settings.allow_mode_switch
    return merged


def save_app_settings(db: Session, patch: dict) -> dict:
    row = db.get(models.AppSetting, "app")
    current = row.value if row else {}
    patch = {k: v for k, v in patch.items() if k in DEFAULT_APP_SETTINGS or k == "app_mode"}
    if "app_mode" in patch:
        if not settings.allow_mode_switch:
            raise HTTPException(403, "Mode switching is disabled on this deployment (public demo runs in Demo Mode).")
        if patch["app_mode"] not in {"demo", "local_ai"}:
            raise HTTPException(422, "app_mode must be 'demo' or 'local_ai'.")
    new_value = _merge(current, patch)
    if row:
        row.value = new_value
    else:
        db.add(models.AppSetting(key="app", value=new_value))
    db.commit()
    return get_app_settings(db)
