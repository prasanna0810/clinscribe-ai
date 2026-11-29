"""Core initialization for ClinScribe AI (templates only — zero sample data)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .services.templates_data import DEFAULT_TEMPLATES


def seed_templates(db: Session) -> None:
    existing = {t.key for t in db.scalars(select(models.Template))}
    for tpl in DEFAULT_TEMPLATES:
        if tpl["key"] not in existing:
            db.add(models.Template(**tpl))
    db.flush()


def seed_core_data(db: Session) -> None:
    """Ensure built-in radiology and pathology report templates exist.
    Leaves users, patients, cases, reports and audit logs completely blank.
    """
    seed_templates(db)
    db.commit()
