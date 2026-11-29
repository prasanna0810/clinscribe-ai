"""Patient registry API."""
from __future__ import annotations

from datetime import datetime
import os

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import models
from ..config import settings
from ..database import get_db
from ..deps import audit, get_app_settings, get_current_user, require_roles
from ..services import structuring, transcription
from ..services.reports import serialize_case
from .reports import save_audio

router = APIRouter(prefix="/api/patients", tags=["patients"])

IDENTITY_FIELDS = {"name", "dob", "sex"}


def normalise_sex(v: str) -> str:
    v = (v or "").strip().capitalize()
    if v in {"M"}:
        v = "Male"
    if v in {"F"}:
        v = "Female"
    if v not in {"Male", "Female", "Other"}:
        raise ValueError("sex must be Male, Female or Other")
    return v


class PatientIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    age: int = Field(ge=0, le=125)
    sex: str
    dob: str = ""
    phone: str = Field(default="", max_length=32)
    email: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=255)
    referring_clinician: str = Field(default="", max_length=160)
    clinical_history: str = Field(default="", max_length=5000)

    @field_validator("sex")
    @classmethod
    def _sex(cls, v: str) -> str:
        return normalise_sex(v)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        return " ".join(v.split())


class PatientCreate(PatientIn):
    force: bool = False  # register even if a possible duplicate exists


class PatientUpdate(BaseModel):
    name: str | None = None
    age: int | None = Field(default=None, ge=0, le=125)
    sex: str | None = None
    dob: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    referring_clinician: str | None = None
    clinical_history: str | None = None
    confirm_identity_change: bool = False


def serialize_patient(p: models.Patient, with_cases: bool = False) -> dict:
    cases = sorted(p.cases, key=lambda c: c.exam_date, reverse=True)
    data = {
        "id": p.id, "mrn": p.mrn, "name": p.name, "age": p.age, "sex": p.sex, "dob": p.dob, "phone": p.phone,
        "email": p.email, "address": p.address, "referring_clinician": p.referring_clinician,
        "clinical_history": p.clinical_history, "created_at": p.created_at.isoformat(),
        "updated_at": p.updated_at.isoformat(), "case_count": len(cases),
        "last_exam": cases[0].exam_date.isoformat() if cases else None,
        "last_case": serialize_case(cases[0], include_patient=False) if cases else None,
        "departments": sorted({c.department for c in cases}),
    }
    if with_cases:
        data["cases"] = [serialize_case(c, include_patient=False) for c in cases]
    return data


def next_mrn(db: Session) -> str:
    highest = db.scalar(select(func.max(models.Patient.id))) or 0
    candidate = 1001 + highest
    while db.scalar(select(models.Patient).where(models.Patient.mrn == f"CS-{candidate}")):
        candidate += 1
    return f"CS-{candidate}"


@router.get("")
def list_patients(
    q: str = "", department: str = "", date_from: str = "", date_to: str = "",
    limit: int = Query(200, le=500), db: Session = Depends(get_db),
):
    stmt = select(models.Patient)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(models.Patient.name.ilike(like), models.Patient.mrn.ilike(like),
                              models.Patient.phone.ilike(like)))
    if department or date_from or date_to:
        sub = select(models.Case.patient_id)
        if department:
            sub = sub.where(models.Case.department == department)
        if date_from:
            sub = sub.where(models.Case.exam_date >= datetime.fromisoformat(date_from))
        if date_to:
            sub = sub.where(models.Case.exam_date <= datetime.fromisoformat(date_to + "T23:59:59"))
        stmt = stmt.where(models.Patient.id.in_(sub))
    patients = db.scalars(stmt.order_by(models.Patient.updated_at.desc()).limit(limit)).all()
    return [serialize_patient(p) for p in patients]


@router.post("/extract-voice")
async def extract_patient_from_voice(
    audio: UploadFile | None = File(default=None),
    text: str = Form(default=""),
    language: str = Form(default=""),
    db: Session = Depends(get_db),
):
    """Single voice recording -> Whisper transcription -> Ollama Qwen2.5 patient field extraction.
    Any fields not mentioned in the recording are left empty/null and skipped.
    """
    cfg = get_app_settings(db)
    transcript = text.strip()
    if audio is not None and audio.filename:
        path, _ = await save_audio(audio)
        try:
            tr = transcription.whisper_transcribe(
                path, cfg["ai"]["whisper_model"], language or cfg["ai"]["whisper_language"]
            )
            transcript = tr.text.strip()
        except transcription.TranscriptionError as exc:
            raise HTTPException(502, str(exc)) from exc
        finally:
            try:
                os.remove(path)
            except OSError:
                pass
    if not transcript:
        raise HTTPException(422, "No speech detected in the recording. Please try speaking again.")
    try:
        fields = structuring.ollama_extract_patient(
            transcript, cfg["ai"]["ollama_url"], cfg["ai"]["ollama_model"], settings.ollama_timeout
        )
    except structuring.StructuringError as exc:
        raise HTTPException(502, str(exc)) from exc
    extracted = [k for k, v in fields.items() if v not in ("", None)]
    skipped = [k for k, v in fields.items() if v in ("", None)]
    return {"transcript": transcript, "fields": fields, "extracted_keys": extracted, "skipped_keys": skipped}


@router.post("", status_code=201)
def create_patient(body: PatientCreate, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    if not body.force:
        dup_q = select(models.Patient).where(func.lower(models.Patient.name) == body.name.lower())
        conditions = [models.Patient.age == body.age]
        if body.phone:
            conditions.append(models.Patient.phone == body.phone)
        if body.dob:
            conditions.append(models.Patient.dob == body.dob)
        dup = db.scalars(dup_q.where(or_(*conditions))).first()
        if dup:
            raise HTTPException(409, {"message": f"Possible duplicate of {dup.name} ({dup.mrn}).",
                                      "duplicate": serialize_patient(dup)})
    patient = models.Patient(mrn=next_mrn(db), **body.model_dump(exclude={"force"}))
    db.add(patient)
    db.flush()
    audit(db, user, "patient.create", "patient", patient.id, f"Registered {patient.mrn}")
    db.commit()
    return serialize_patient(patient, with_cases=True)


@router.get("/{patient_id}")
def get_patient(patient_id: int, db: Session = Depends(get_db)):
    patient = db.get(models.Patient, patient_id)
    if not patient:
        raise HTTPException(404, "Patient not found")
    return serialize_patient(patient, with_cases=True)


@router.put("/{patient_id}")
def update_patient(patient_id: int, body: PatientUpdate, db: Session = Depends(get_db),
                   user: models.User = Depends(get_current_user)):
    patient = db.get(models.Patient, patient_id)
    if not patient:
        raise HTTPException(404, "Patient not found")
    changes = body.model_dump(exclude_unset=True, exclude={"confirm_identity_change"})
    if "sex" in changes and changes["sex"]:
        try:
            changes["sex"] = normalise_sex(changes["sex"])
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    identity_changed = [k for k in IDENTITY_FIELDS if k in changes and changes[k] != getattr(patient, k)]
    if identity_changed and not body.confirm_identity_change:
        raise HTTPException(428, f"Changing patient identity ({', '.join(identity_changed)}) requires explicit confirmation.")
    for k, v in changes.items():
        if v is not None:
            setattr(patient, k, v)
    audit(db, user, "patient.identity_change" if identity_changed else "patient.update", "patient", patient.id,
          f"Fields: {', '.join(changes)}")
    db.commit()
    return serialize_patient(patient, with_cases=True)


@router.delete("/{patient_id}")
def delete_patient(patient_id: int, confirm: bool = False, db: Session = Depends(get_db),
                   user: models.User = Depends(require_roles("admin"))):
    patient = db.get(models.Patient, patient_id)
    if not patient:
        raise HTTPException(404, "Patient not found")
    if not confirm:
        raise HTTPException(428, "Deletion requires explicit confirmation.")
    if any(c.report and c.report.status in {"approved", "finalized"} for c in patient.cases):
        raise HTTPException(409, "Patients with approved or finalized reports cannot be deleted.")
    audit(db, user, "patient.delete", "patient", patient.id, f"Deleted {patient.mrn}")
    db.delete(patient)
    db.commit()
    return {"ok": True}
