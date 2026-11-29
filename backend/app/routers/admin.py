"""Templates, users, settings and audit log APIs."""
from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..deps import audit, get_app_settings, get_current_user, require_roles, save_app_settings

router = APIRouter(prefix="/api", tags=["admin"])


# ---------------------------------------------------------------- templates
def serialize_template(t: models.Template) -> dict:
    return {"id": t.id, "key": t.key, "name": t.name, "department": t.department, "modality": t.modality,
            "sections": t.sections, "phrases": t.phrases or [], "sample_dictation": t.sample_dictation,
            "active": t.active, "updated_at": t.updated_at.isoformat()}


@router.get("/templates")
def list_templates(department: str = "", db: Session = Depends(get_db)):
    stmt = select(models.Template).where(models.Template.active.is_(True))
    if department:
        stmt = stmt.where(models.Template.department == department)
    return [serialize_template(t) for t in db.scalars(stmt.order_by(models.Template.department, models.Template.name))]


class SectionEdit(BaseModel):
    key: str
    title: str = Field(min_length=1, max_length=120)
    required: bool = False


class TemplateUpdate(BaseModel):
    name: str | None = None
    sections: list[SectionEdit] | None = None
    phrases: list[str] | None = None


@router.put("/templates/{key}")
def update_template(key: str, body: TemplateUpdate, db: Session = Depends(get_db),
                    user: models.User = Depends(require_roles("admin", "radiologist", "pathologist"))):
    tpl = db.scalar(select(models.Template).where(models.Template.key == key))
    if not tpl:
        raise HTTPException(404, "Template not found")
    if body.name:
        tpl.name = body.name
    if body.sections is not None:
        existing = {s["key"]: s for s in tpl.sections}
        new_sections = []
        for edit in body.sections:
            base = dict(existing.get(edit.key) or {
                "key": edit.key, "group": "findings", "sticky": False, "aliases": [edit.title.lower()],
                "keywords": [], "kind": "text",
            })
            base["title"], base["required"] = edit.title, edit.required
            if edit.title.lower() not in base["aliases"]:
                base["aliases"] = [*base["aliases"], edit.title.lower()]
            new_sections.append(base)
        tpl.sections = new_sections
    if body.phrases is not None:
        tpl.phrases = [p.strip() for p in body.phrases if p.strip()]
    audit(db, user, "template.update", "template", tpl.id, tpl.key)
    db.commit()
    return serialize_template(tpl)


class TemplateClone(BaseModel):
    name: str = Field(min_length=2, max_length=120)


@router.post("/templates/{key}/clone", status_code=201)
def clone_template(key: str, body: TemplateClone, db: Session = Depends(get_db),
                   user: models.User = Depends(require_roles("admin", "radiologist", "pathologist"))):
    tpl = db.scalar(select(models.Template).where(models.Template.key == key))
    if not tpl:
        raise HTTPException(404, "Template not found")
    slug = re.sub(r"[^a-z0-9]+", "_", body.name.lower()).strip("_")[:40] or "custom"
    new_key, n = f"custom_{slug}", 2
    while db.scalar(select(models.Template).where(models.Template.key == new_key)):
        new_key, n = f"custom_{slug}_{n}", n + 1
    clone = models.Template(key=new_key, name=body.name, department=tpl.department, modality=tpl.modality,
                            sections=list(tpl.sections), phrases=list(tpl.phrases or []),
                            sample_dictation=tpl.sample_dictation)
    db.add(clone)
    db.flush()
    audit(db, user, "template.clone", "template", clone.id, f"{tpl.key} -> {new_key}")
    db.commit()
    return serialize_template(clone)


# ---------------------------------------------------------------- users
ROLES = {"admin", "radiologist", "pathologist", "attendant"}


def serialize_user(u: models.User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "department": u.department,
            "qualification": u.qualification, "registration_no": u.registration_no, "active": u.active,
            "created_at": u.created_at.isoformat()}


@router.get("/users")
def list_users(db: Session = Depends(get_db)):
    return [serialize_user(u) for u in db.scalars(select(models.User).order_by(models.User.id))]


@router.get("/me")
def me(user: models.User = Depends(get_current_user)):
    return serialize_user(user)


class UserIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: str
    department: str = Field(default="radiology", pattern="^(radiology|pathology|administration)$")
    qualification: str = ""
    registration_no: str = ""
    active: bool = True


class BootstrapIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(default="clinician@local.host")
    role: str = Field(default="radiologist")
    department: str = Field(default="radiology", pattern="^(radiology|pathology|administration)$")
    qualification: str = ""
    registration_no: str = ""
    centre_name: str = ""


@router.post("/users/bootstrap", status_code=201)
def bootstrap_first_user(body: BootstrapIn, db: Session = Depends(get_db)):
    """Create a clinician/admin profile (first-time setup or new user registration)."""
    if body.role not in ROLES:
        raise HTTPException(422, "Invalid role")
    base_slug = re.sub(r"[^a-z0-9]+", ".", body.name.lower()).strip(".") or "clinician"
    email = body.email.strip()
    if not email or email == "clinician@local.host":
        email = f"{base_slug}@clinscribe.local"
    n = 2
    while db.scalar(select(models.User).where(models.User.email == email)):
        email = f"{base_slug}{n}@clinscribe.local"
        n += 1
    user = models.User(
        name=body.name.strip(), email=email, role=body.role, department=body.department,
        qualification=body.qualification.strip(), registration_no=body.registration_no.strip(), active=True,
    )
    db.add(user)
    db.flush()
    if body.centre_name.strip():
        save_app_settings(db, {"centre_name": body.centre_name.strip()})
    audit(db, user, "user.register", "user", user.id, f"Registered {user.name} ({user.role})")
    db.commit()
    return serialize_user(user)


@router.post("/users", status_code=201)
def create_user(body: UserIn, db: Session = Depends(get_db), admin: models.User = Depends(require_roles("admin"))):
    if body.role not in ROLES:
        raise HTTPException(422, "Invalid role")
    if db.scalar(select(models.User).where(models.User.email == body.email)):
        raise HTTPException(409, "A user with this email already exists.")
    user = models.User(**body.model_dump())
    db.add(user)
    db.flush()
    audit(db, admin, "user.create", "user", user.id, f"{user.email} as {user.role}")
    db.commit()
    return serialize_user(user)


@router.put("/users/{user_id}")
def update_user(user_id: int, body: UserIn, db: Session = Depends(get_db), admin: models.User = Depends(require_roles("admin"))):
    user = db.get(models.User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if body.role not in ROLES:
        raise HTTPException(422, "Invalid role")
    if user.id == admin.id and (not body.active or body.role != "admin"):
        raise HTTPException(409, "You cannot deactivate or demote your own admin account.")
    for k, v in body.model_dump().items():
        setattr(user, k, v)
    audit(db, admin, "user.update", "user", user.id, f"role={user.role} active={user.active}")
    db.commit()
    return serialize_user(user)


# ---------------------------------------------------------------- settings
@router.get("/settings")
def read_settings(db: Session = Depends(get_db)):
    return get_app_settings(db)


@router.put("/settings")
def write_settings(patch: dict, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    admin_only = {"app_mode", "ai", "centre_name"}
    total_users = len(db.scalars(select(models.User.id)).all())
    if admin_only & set(patch) and user.role != "admin" and total_users > 1:
        raise HTTPException(403, "Only administrators can change AI mode, model configuration or centre details.")
    result = save_app_settings(db, patch)
    audit(db, user, "settings.update", "settings", None, ", ".join(sorted(patch)))
    db.commit()
    return result


# ---------------------------------------------------------------- audit
@router.get("/audit")
def audit_log(limit: int = 50, entity: str = "", entity_id: int | None = None, db: Session = Depends(get_db)):
    stmt = select(models.AuditLog)
    if entity:
        stmt = stmt.where(models.AuditLog.entity == entity)
    if entity_id is not None:
        stmt = stmt.where(models.AuditLog.entity_id == entity_id)
    rows = db.scalars(stmt.order_by(models.AuditLog.id.desc()).limit(min(limit, 500))).all()
    return [{"id": r.id, "action": r.action, "entity": r.entity, "entity_id": r.entity_id, "detail": r.detail,
             "user": r.user.name if r.user else "System", "created_at": r.created_at.isoformat()} for r in rows]
