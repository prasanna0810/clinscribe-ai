"""Examination / case API."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..deps import audit, get_current_user
from ..services.reports import ensure_report, get_template, serialize_case, serialize_report

router = APIRouter(prefix="/api/cases", tags=["cases"])


class CaseCreate(BaseModel):
    patient_id: int
    department: str = Field(pattern="^(radiology|pathology)$")
    modality: str = Field(min_length=1, max_length=32)
    template_key: str
    description: str = Field(min_length=2, max_length=200)
    clinical_indication: str = Field(default="", max_length=5000)
    referring_clinician: str = Field(default="", max_length=160)
    priority: str = Field(default="routine", pattern="^(routine|urgent|stat)$")
    exam_date: str | None = None


class CaseUpdate(BaseModel):
    description: str | None = None
    clinical_indication: str | None = None
    referring_clinician: str | None = None
    priority: str | None = Field(default=None, pattern="^(routine|urgent|stat)$")


def next_accession(db: Session, department: str) -> str:
    prefix = "RAD" if department == "radiology" else "PATH"
    count = db.scalar(select(func.count(models.Case.id)).where(models.Case.department == department)) or 0
    n = count + 1
    while True:
        acc = f"{prefix}-{datetime.now().year}-{n:04d}"
        if not db.scalar(select(models.Case).where(models.Case.accession == acc)):
            return acc
        n += 1


@router.get("")
def list_cases(department: str = "", status: str = "", q: str = "", priority: str = "", db: Session = Depends(get_db)):
    stmt = select(models.Case).join(models.Patient)
    if department:
        stmt = stmt.where(models.Case.department == department)
    if status:
        stmt = stmt.where(models.Case.status.in_(status.split(",")))
    if priority:
        stmt = stmt.where(models.Case.priority == priority)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(models.Patient.name.ilike(like), models.Patient.mrn.ilike(like),
                              models.Case.accession.ilike(like), models.Case.description.ilike(like)))
    cases = db.scalars(stmt.order_by(models.Case.exam_date.desc()).limit(300)).all()
    return [serialize_case(c) for c in cases]


@router.post("", status_code=201)
def create_case(body: CaseCreate, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    patient = db.get(models.Patient, body.patient_id)
    if not patient:
        raise HTTPException(404, "Patient not found")
    tpl = get_template(db, body.template_key)
    if tpl.department != body.department:
        raise HTTPException(422, f"Template '{tpl.name}' belongs to {tpl.department}.")
    case = models.Case(
        accession=next_accession(db, body.department), patient=patient, department=body.department,
        modality=body.modality, template_key=tpl.key, description=body.description,
        clinical_indication=body.clinical_indication or patient.clinical_history,
        referring_clinician=body.referring_clinician or patient.referring_clinician, priority=body.priority,
        exam_date=datetime.fromisoformat(body.exam_date) if body.exam_date else datetime.now(),
        status="scheduled",
    )
    db.add(case)
    db.flush()
    audit(db, user, "case.create", "case", case.id, f"{case.accession} {case.description} for {patient.mrn}")
    db.commit()
    return serialize_case(case)


@router.get("/{case_id}")
def get_case(case_id: int, db: Session = Depends(get_db)):
    case = db.get(models.Case, case_id)
    if not case:
        raise HTTPException(404, "Case not found")
    return serialize_case(case)


@router.put("/{case_id}")
def update_case(case_id: int, body: CaseUpdate, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    case = db.get(models.Case, case_id)
    if not case:
        raise HTTPException(404, "Case not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(case, k, v)
    audit(db, user, "case.update", "case", case.id)
    db.commit()
    return serialize_case(case)


@router.post("/{case_id}/report")
def open_report(case_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    """Return the case's report, creating an empty draft from its template if needed."""
    case = db.get(models.Case, case_id)
    if not case:
        raise HTTPException(404, "Case not found")
    created = case.report is None
    report = ensure_report(db, case, user)
    if created:
        audit(db, user, "report.create", "report", report.id, f"Draft created for {case.accession}")
    db.commit()
    db.refresh(report)
    return serialize_report(report, db)
