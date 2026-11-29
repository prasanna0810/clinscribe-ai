"""Idempotent seed data for ClinScribe AI (entirely synthetic/fictional records)."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .services.reports import add_version, ensure_report, run_validation, set_status
from .services.structuring import rule_structure
from .services.templates_data import (
    BIOPSY_SAMPLE,
    CT_BRAIN_SAMPLE,
    CT_CHEST_SAMPLE,
    CYTO_SAMPLE,
    DEFAULT_TEMPLATES,
    HISTO_SAMPLE,
    MRI_BRAIN_SAMPLE,
    MRI_SPINE_SAMPLE,
    SYNOPTIC_SAMPLE,
    US_ABDOMEN_SAMPLE,
    XR_CHEST_SAMPLE,
)


def seed_templates(db: Session) -> None:
    existing = {t.key for t in db.scalars(select(models.Template))}
    for tpl in DEFAULT_TEMPLATES:
        if tpl["key"] not in existing:
            db.add(models.Template(**tpl))
    db.flush()


def seed_core_data(db: Session) -> None:
    """Always ensure report templates exist.
    Leaves users, patients, cases, reports and audit logs completely blank.
    """
    seed_templates(db)
    db.commit()


def seed_demo_data(db: Session) -> None:
    seed_core_data(db)
    if db.scalar(select(models.User.id).limit(1)) is None:
        db.add_all([
            models.User(
                name="Dr. Ananya Rao", email="ananya.rao@clinscribe.demo", role="radiologist",
                department="radiology", qualification="MD Radiodiagnosis, DNB", registration_no="TSMC-48219",
            ),
            models.User(
                name="Dr. Vikram Menon", email="vikram.menon@clinscribe.demo", role="pathologist",
                department="pathology", qualification="MD Pathology", registration_no="TSMC-51044",
            ),
            models.User(
                name="Priya Sharma", email="priya.sharma@clinscribe.demo", role="attendant",
                department="radiology", qualification="Clinical Documentation Attendant", registration_no="CDA-102",
            ),
            models.User(
                name="Suresh Kulkarni", email="admin@clinscribe.demo", role="admin",
                department="administration", qualification="Diagnostic Centre Administrator", registration_no="ADM-001",
            ),
        ])
        db.flush()
    if db.scalar(select(models.Patient.id).limit(1)) is not None:
        return  # already seeded

    now = datetime.utcnow()
    rad = db.scalar(select(models.User).where(models.User.role == "radiologist"))
    path = db.scalar(select(models.User).where(models.User.role == "pathologist"))
    att = db.scalar(select(models.User).where(models.User.role == "attendant"))
    adm = db.scalar(select(models.User).where(models.User.role == "admin"))

    # 2. 10 synthetic patients (entirely fictional)
    patient_specs = [
        ("CS-1001", "Ramesh Nair", 62, "Male", "1964-04-12", "+91-98480-10001", "Hyderabad", "Dr. K. Subramanian",
         "Chronic smoker (30 pack-years) with persistent cough for 6 weeks and mild weight loss."),
        ("CS-1002", "Kavya Reddy", 48, "Female", "1978-08-21", "+91-98480-10002", "Secunderabad", "Dr. M. Padmaja",
         "Palpable painless lump in the right breast for 3 months. Core biopsy showed invasive carcinoma."),
        ("CS-1003", "Mohammed Irfan", 57, "Male", "1969-01-05", "+91-98480-10003", "Hyderabad", "Dr. S. Deshmukh",
         "Known hypertensive. Sudden onset left-sided weakness since 06:00 AM."),
        ("CS-1004", "Lakshmi Narayanan", 44, "Female", "1982-11-19", "+91-98480-10004", "Warangal", "Dr. R. Venkat",
         "Right hypochondrial pain after fatty meals for 2 months."),
        ("CS-1005", "Arjun Chatterjee", 39, "Male", "1987-03-14", "+91-98480-10005", "Hyderabad", "Dr. P. Verma",
         "Low back pain radiating to the left leg for 4 weeks with paraesthesia."),
        ("CS-1006", "Meenakshi Iyer", 55, "Female", "1971-06-30", "+91-98480-10006", "Vijayawada", "Dr. M. Padmaja",
         "Core biopsy proven left breast carcinoma; underwent modified radical mastectomy with axillary clearance."),
        ("CS-1007", "Harish Gowda", 51, "Male", "1975-09-09", "+91-98480-10007", "Bengaluru", "Dr. N. Prasad",
         "Epigastric burning pain and dyspepsia for 2 months. Endoscopy showed antral erythema."),
        ("CS-1008", "Divya Krishnan", 36, "Female", "1990-02-27", "+91-98480-10008", "Hyderabad", "Dr. A. Kapoor",
         "Midline neck swelling moving with deglutition for 6 months."),
        ("CS-1009", "Srinivas Rao", 66, "Male", "1960-12-03", "+91-98480-10009", "Guntur", "Dr. K. Subramanian",
         "Fever and productive cough for 1 week. Known diabetic."),
        ("CS-1010", "Neha Joshi", 41, "Female", "1985-05-18", "+91-98480-10010", "Pune", "Dr. S. Deshmukh",
         "Chronic intermittent headache for 3 months, no focal neurological deficit."),
    ]
    patients: dict[str, models.Patient] = {}
    for mrn, name, age, sex, dob, phone, addr, ref, hist in patient_specs:
        p = models.Patient(
            mrn=mrn, name=name, age=age, sex=sex, dob=dob, phone=phone, address=addr,
            referring_clinician=ref, clinical_history=hist, created_at=now - timedelta(days=10),
        )
        db.add(p)
        patients[mrn] = p
    db.flush()

    tpls = {t.key: t for t in db.scalars(select(models.Template))}

    def add_case(acc: str, mrn: str, dept: str, mod: str, tpl_key: str, desc: str,
                 priority: str, hours_ago: int, sample_text: str | None, target_status: str,
                 author: models.User, approver: models.User | None = None, corrections: int = 0) -> models.Case:
        p = patients[mrn]
        exam_dt = now - timedelta(hours=hours_ago)
        c = models.Case(
            accession=acc, patient=p, department=dept, modality=mod, template_key=tpl_key, description=desc,
            clinical_indication=p.clinical_history, referring_clinician=p.referring_clinician,
            priority=priority, exam_date=exam_dt, created_at=exam_dt, status="scheduled",
        )
        db.add(c)
        db.flush()
        if sample_text is None:
            return c

        r = ensure_report(db, c, author)
        r.created_at = exam_dt + timedelta(minutes=10)
        r.updated_at = exam_dt + timedelta(minutes=22)
        tr = models.Transcript(
            original_text=sample_text, edited_text=sample_text, engine="demo-sample",
            model="none (simulated)", simulated=True, language="en", duration_sec=42.0,
            created_at=r.created_at + timedelta(minutes=2),
        )
        r.transcripts.append(tr)
        res = rule_structure(sample_text, tpls[tpl_key].sections)
        for sec in r.sections:
            val = res.sections.get(sec.key, "")
            if val:
                sec.content = val
                sec.ai_content = val
                sec.source = "rule_structured"
        r.structured_by = "rule-based demo structurer / deterministic"
        r.structured_simulated = True
        r.corrections_count = corrections
        run_validation(db, r)

        if target_status == "awaiting_review":
            set_status(r, "awaiting_review")
            r.submitted_at = exam_dt + timedelta(minutes=25)
            add_version(db, r, author, "Submitted for specialist review")
        elif target_status in {"approved", "finalized"} and approver:
            set_status(r, target_status)
            r.submitted_at = exam_dt + timedelta(minutes=20)
            r.approved_at = exam_dt + timedelta(minutes=34)
            r.approved_by_id = approver.id
            if target_status == "finalized":
                r.finalized_at = exam_dt + timedelta(minutes=36)
            r.approvals.append(models.Approval(
                user_id=approver.id, action=target_status, version=1,
                comment="Reviewed and signed.",
                checklist={"patient_identity": True, "transcript_reviewed": True,
                           "sections_reviewed": True, "warnings_addressed": True},
            ))
            add_version(db, r, approver, f"{target_status.capitalize()} by specialist")
        else:
            set_status(r, target_status)
        return c

    # Cases spanning Draft, Awaiting Review (with validation warning!), Approved, Finalized, Scheduled
    # 1. CT Chest with deliberate right/left laterality discrepancy in sample -> demonstrates critical validation warning
    add_case("RAD-2026-0001", "CS-1001", "radiology", "CT", "ct_chest", "CT Chest with Contrast",
             "urgent", 3, CT_CHEST_SAMPLE, "awaiting_review", att, corrections=1)
    # 2. Histopathology right breast lump -> demonstrates missing synoptic fields warning
    add_case("PATH-2026-0001", "CS-1002", "pathology", "Histopathology", "histopathology",
             "Histopathology - Right Breast Wide Local Excision", "urgent", 5, HISTO_SAMPLE, "awaiting_review", path, corrections=2)
    # 3. CT Brain acute infarct -> finalized
    add_case("RAD-2026-0002", "CS-1003", "radiology", "CT", "ct_brain", "CT Brain (Plain)",
             "stat", 8, CT_BRAIN_SAMPLE, "finalized", rad, rad, corrections=1)
    # 4. Ultrasound Abdomen -> approved
    add_case("RAD-2026-0003", "CS-1004", "radiology", "US", "us_abdomen", "Ultrasound Whole Abdomen",
             "routine", 14, US_ABDOMEN_SAMPLE, "approved", rad, rad, corrections=0)
    # 5. MRI Spine -> finalized
    add_case("RAD-2026-0004", "CS-1005", "radiology", "MRI", "mri_spine", "MRI Lumbosacral Spine",
             "routine", 28, MRI_SPINE_SAMPLE, "finalized", rad, rad, corrections=2)
    # 6. Synoptic cancer resection -> draft
    add_case("PATH-2026-0002", "CS-1006", "pathology", "Histopathology", "synoptic_breast",
             "Left MRM with Axillary Clearance (Synoptic)", "urgent", 6, SYNOPTIC_SAMPLE, "draft", path, corrections=1)
    # 7. Gastric biopsy -> finalized
    add_case("PATH-2026-0003", "CS-1007", "pathology", "Biopsy", "biopsy", "Gastric Antrum Endoscopic Biopsy",
             "routine", 36, BIOPSY_SAMPLE, "finalized", path, path, corrections=0)
    # 8. Thyroid FNAC -> finalized
    add_case("PATH-2026-0004", "CS-1008", "pathology", "Cytology", "cytology", "FNAC Thyroid Left Lobe",
             "routine", 52, CYTO_SAMPLE, "finalized", path, path, corrections=1)
    # 9. Chest X-Ray -> draft (ready to edit in studio)
    add_case("RAD-2026-0005", "CS-1009", "radiology", "XR", "xr_chest", "X-Ray Chest PA View",
             "routine", 2, XR_CHEST_SAMPLE, "draft", rad, corrections=0)
    # 10. MRI Brain -> scheduled (fresh case ready for live dictation demo!)
    add_case("RAD-2026-0006", "CS-1010", "radiology", "MRI", "mri_brain", "MRI Brain (Plain)",
             "routine", 1, None, "scheduled", rad)

    # Seed a few audit log entries
    db.add_all([
        models.AuditLog(user=rad, action="report.finalize", entity="report", entity_id=3, detail="Finalized RAD-2026-0002", created_at=now - timedelta(hours=7)),
        models.AuditLog(user=att, action="report.submit", entity="report", entity_id=1, detail="Submitted RAD-2026-0001 for review", created_at=now - timedelta(hours=2)),
        models.AuditLog(user=path, action="report.submit", entity="report", entity_id=2, detail="Submitted PATH-2026-0001 for review", created_at=now - timedelta(hours=4)),
        models.AuditLog(user=adm, action="system.seed", entity="system", detail="Initialized ClinScribe AI synthetic demo workspace", created_at=now - timedelta(hours=10)),
    ])
    db.commit()
