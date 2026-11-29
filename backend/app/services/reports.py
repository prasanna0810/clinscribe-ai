"""Report business logic shared by routers."""
from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models
from .validation import validate_report

EDITABLE_STATUSES = {"draft", "awaiting_structuring", "awaiting_review", "changes_requested"}
STATUS_LABELS = {
    "draft": "Draft", "recording": "Recording", "transcribing": "Transcribing",
    "awaiting_structuring": "Awaiting AI structuring", "awaiting_review": "Awaiting review",
    "changes_requested": "Changes requested", "approved": "Approved", "finalized": "Finalized",
}
CASE_STATUS_FOR_REPORT = {
    "draft": "in_progress", "awaiting_structuring": "in_progress", "changes_requested": "in_progress",
    "awaiting_review": "reported", "approved": "approved", "finalized": "completed",
}


def get_template(db: Session, key: str) -> models.Template:
    tpl = db.scalar(select(models.Template).where(models.Template.key == key))
    if not tpl:
        raise HTTPException(404, f"Template '{key}' not found")
    return tpl


def set_status(report: models.Report, status: str) -> None:
    report.status = status
    report.case.status = CASE_STATUS_FOR_REPORT.get(status, report.case.status)


def ensure_report(db: Session, case: models.Case, user: models.User | None) -> models.Report:
    if case.report:
        return case.report
    tpl = get_template(db, case.template_key)
    report = models.Report(case=case, template_key=tpl.key, status="draft", created_by_id=user.id if user else None)
    for i, sec in enumerate(tpl.sections):
        report.sections.append(models.ReportSection(
            key=sec["key"], title=sec["title"], group=sec["group"], required=bool(sec["required"]), position=i,
        ))
    db.add(report)
    case.status = "in_progress"
    db.flush()
    return report


def apply_template(db: Session, report: models.Report, template_key: str) -> None:
    """Switch template keeping content of sections whose keys still exist."""
    tpl = get_template(db, template_key)
    existing = {s.key: s for s in report.sections}
    report.sections.clear()
    db.flush()
    for i, sec in enumerate(tpl.sections):
        old = existing.get(sec["key"])
        report.sections.append(models.ReportSection(
            key=sec["key"], title=sec["title"], group=sec["group"], required=bool(sec["required"]), position=i,
            content=old.content if old else "", source=old.source if old else "empty",
            ai_content=old.ai_content if old else "",
        ))
    report.template_key = tpl.key
    report.case.template_key = tpl.key


def assert_editable(report: models.Report) -> None:
    if report.status not in EDITABLE_STATUSES:
        raise HTTPException(409, f"Report is {STATUS_LABELS.get(report.status, report.status)}. Create a revision to edit it.")


def latest_transcript(report: models.Report) -> models.Transcript | None:
    return report.transcripts[-1] if report.transcripts else None


def section_dicts(report: models.Report) -> list[dict]:
    return [{"key": s.key, "title": s.title, "group": s.group, "required": s.required, "content": s.content,
             "source": s.source} for s in report.sections]


def run_validation(db: Session, report: models.Report) -> list[models.ValidationIssue]:
    tr = latest_transcript(report)
    findings = validate_report(section_dicts(report), report.case.department, tr.edited_text if tr else "")
    previous = {i.fingerprint: i for i in report.issues}
    current_fps = set()
    for f in findings:
        current_fps.add(f.fingerprint)
        if f.fingerprint in previous:
            issue = previous[f.fingerprint]
            if issue.status == "resolved":
                issue.status = "open"
        else:
            report.issues.append(models.ValidationIssue(
                code=f.code, fingerprint=f.fingerprint, severity=f.severity, section_key=f.section_key,
                message=f.message, suggestion=f.suggestion,
            ))
    for fp, issue in previous.items():
        if fp not in current_fps:
            issue.status = "resolved"
    db.flush()
    return report.issues


def snapshot(report: models.Report) -> dict:
    tr = latest_transcript(report)
    return {
        "status": report.status,
        "template_key": report.template_key,
        "sections": [{"key": s.key, "title": s.title, "content": s.content, "source": s.source} for s in report.sections],
        "transcript": tr.edited_text if tr else "",
    }


def add_version(db: Session, report: models.Report, user: models.User | None, reason: str) -> None:
    report.versions.append(models.ReportVersion(version=report.version, status=report.status, snapshot=snapshot(report),
                                                reason=reason, created_by_id=user.id if user else None))


def user_brief(u: models.User | None) -> dict | None:
    if not u:
        return None
    return {"id": u.id, "name": u.name, "role": u.role, "department": u.department,
            "qualification": u.qualification, "registration_no": u.registration_no}


def serialize_case(c: models.Case, include_patient: bool = True) -> dict:
    data = {
        "id": c.id, "accession": c.accession, "patient_id": c.patient_id, "department": c.department,
        "modality": c.modality, "template_key": c.template_key, "description": c.description,
        "clinical_indication": c.clinical_indication, "referring_clinician": c.referring_clinician,
        "priority": c.priority, "exam_date": c.exam_date.isoformat(), "status": c.status,
        "created_at": c.created_at.isoformat(),
        "report": None,
    }
    if c.report:
        r = c.report
        data["report"] = {"id": r.id, "status": r.status, "status_label": STATUS_LABELS.get(r.status, r.status),
                          "version": r.version, "updated_at": r.updated_at.isoformat(),
                          "open_issues": sum(1 for i in r.issues if i.status == "open" and i.severity != "info")}
    if include_patient:
        p = c.patient
        data["patient"] = {"id": p.id, "mrn": p.mrn, "name": p.name, "age": p.age, "sex": p.sex}
    return data


def serialize_transcript(t: models.Transcript) -> dict:
    return {
        "id": t.id, "original_text": t.original_text, "edited_text": t.edited_text, "engine": t.engine,
        "model": t.model, "simulated": t.simulated, "language": t.language, "duration_sec": t.duration_sec,
        "has_audio": bool(t.audio_path), "status": t.status, "confidence": t.confidence, "segments": t.segments or [],
        "created_at": t.created_at.isoformat(), "updated_at": t.updated_at.isoformat(),
    }


def serialize_report(r: models.Report, db: Session) -> dict:
    tpl = db.scalar(select(models.Template).where(models.Template.key == r.template_key))
    tpl_sections = {s["key"]: s for s in (tpl.sections if tpl else [])}
    severity_rank = {"critical": 0, "warning": 1, "info": 2}
    return {
        "id": r.id, "status": r.status, "status_label": STATUS_LABELS.get(r.status, r.status), "version": r.version,
        "template_key": r.template_key, "template_name": tpl.name if tpl else r.template_key,
        "structured_by": r.structured_by, "structured_simulated": r.structured_simulated,
        "corrections_count": r.corrections_count, "editable": r.status in EDITABLE_STATUSES,
        "created_at": r.created_at.isoformat(), "updated_at": r.updated_at.isoformat(),
        "submitted_at": r.submitted_at.isoformat() if r.submitted_at else None,
        "approved_at": r.approved_at.isoformat() if r.approved_at else None,
        "finalized_at": r.finalized_at.isoformat() if r.finalized_at else None,
        "created_by": user_brief(r.created_by), "approved_by": user_brief(r.approved_by),
        "case": serialize_case(r.case),
        "patient": {
            "id": r.case.patient.id, "mrn": r.case.patient.mrn, "name": r.case.patient.name, "age": r.case.patient.age,
            "sex": r.case.patient.sex, "clinical_history": r.case.patient.clinical_history,
            "referring_clinician": r.case.patient.referring_clinician,
        },
        "sections": [{
            "id": s.id, "key": s.key, "title": s.title, "group": s.group, "required": s.required,
            "content": s.content, "source": s.source, "ai_content": s.ai_content,
            "kind": tpl_sections.get(s.key, {}).get("kind", "text"),
        } for s in r.sections],
        "transcripts": [serialize_transcript(t) for t in r.transcripts],
        "issues": sorted([{
            "id": i.id, "code": i.code, "severity": i.severity, "section_key": i.section_key, "message": i.message,
            "suggestion": i.suggestion, "status": i.status, "note": i.note,
        } for i in r.issues if i.status != "resolved"], key=lambda x: (severity_rank.get(x["severity"], 3), x["id"] or 0)),
        "versions": [{"id": v.id, "version": v.version, "status": v.status, "reason": v.reason,
                      "created_at": v.created_at.isoformat(), "created_by": user_brief(v.created_by),
                      "snapshot": v.snapshot} for v in r.versions],
        "approvals": [{"id": a.id, "action": a.action, "version": a.version, "comment": a.comment,
                       "created_at": a.created_at.isoformat(), "user": user_brief(a.user)} for a in r.approvals],
        "phrases": tpl.phrases if tpl else [],
    }
