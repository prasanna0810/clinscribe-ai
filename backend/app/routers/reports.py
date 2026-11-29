"""Report API: dictation, transcripts, structuring, validation, approval, PDF."""
from __future__ import annotations

import uuid
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import models
from ..config import settings
from ..database import get_db
from ..deps import SPECIALIST_FOR, audit, get_app_settings, get_current_user
from ..services import structuring, transcription
from ..services.pdf import build_report_pdf
from ..services.reports import (
    STATUS_LABELS,
    add_version,
    apply_template,
    assert_editable,
    get_template,
    latest_transcript,
    run_validation,
    serialize_case,
    serialize_report,
    set_status,
)

router = APIRouter(prefix="/api/reports", tags=["reports"])

ALLOWED_AUDIO = {"audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp4",
                 "audio/m4a", "audio/x-m4a", "video/webm", "application/octet-stream", "audio/aac", "audio/mp3"}
CHECKLIST_KEYS = ["patient_identity", "transcript_reviewed", "sections_reviewed", "warnings_addressed"]


def _get(db: Session, report_id: int) -> models.Report:
    report = db.get(models.Report, report_id)
    if not report:
        raise HTTPException(404, "Report not found")
    return report


def _done(db: Session, report: models.Report) -> dict:
    db.commit()
    db.refresh(report)
    return serialize_report(report, db)


async def save_audio(upload: UploadFile) -> tuple[str, int]:
    ctype = (upload.content_type or "").split(";")[0].strip().lower()
    if ctype not in ALLOWED_AUDIO:
        raise HTTPException(415, f"Unsupported audio type '{ctype}'.")
    data = await upload.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"Audio exceeds {settings.max_upload_mb} MB limit.")
    if len(data) < 100:
        raise HTTPException(422, "Audio recording is empty.")
    audio_dir = settings.data_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    ext = {"audio/wav": ".wav", "audio/x-wav": ".wav", "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/ogg": ".ogg"}.get(ctype, ".webm")
    path = audio_dir / f"{uuid.uuid4().hex}{ext}"
    path.write_bytes(data)
    return str(path), len(data)


# ---------------------------------------------------------------- listing
@router.get("")
def list_reports(status: str = "", department: str = "", q: str = "", date_from: str = "", date_to: str = "",
                 db: Session = Depends(get_db)):
    stmt = select(models.Report).join(models.Case).join(models.Patient)
    if status:
        stmt = stmt.where(models.Report.status.in_(status.split(",")))
    if department:
        stmt = stmt.where(models.Case.department == department)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(models.Patient.name.ilike(like), models.Patient.mrn.ilike(like),
                              models.Case.accession.ilike(like), models.Case.description.ilike(like)))
    if date_from:
        stmt = stmt.where(models.Report.updated_at >= datetime.fromisoformat(date_from))
    if date_to:
        stmt = stmt.where(models.Report.updated_at <= datetime.fromisoformat(date_to + "T23:59:59"))
    reports = db.scalars(stmt.order_by(models.Report.updated_at.desc()).limit(300)).all()
    out = []
    for r in reports:
        impression = next((s.content for s in r.sections if s.group == "impression" and s.content), "")
        out.append({
            "id": r.id, "status": r.status, "status_label": STATUS_LABELS.get(r.status, r.status), "version": r.version,
            "template_key": r.template_key, "updated_at": r.updated_at.isoformat(),
            "submitted_at": r.submitted_at.isoformat() if r.submitted_at else None,
            "approved_at": r.approved_at.isoformat() if r.approved_at else None,
            "finalized_at": r.finalized_at.isoformat() if r.finalized_at else None,
            "approved_by": r.approved_by.name if r.approved_by else None,
            "created_by": r.created_by.name if r.created_by else None,
            "impression": impression[:220], "structured_simulated": r.structured_simulated,
            "open_issues": sum(1 for i in r.issues if i.status == "open" and i.severity != "info"),
            "critical_issues": sum(1 for i in r.issues if i.status == "open" and i.severity == "critical"),
            "case": serialize_case(r.case),
        })
    return out


@router.get("/{report_id}")
def get_report(report_id: int, db: Session = Depends(get_db)):
    return serialize_report(_get(db, report_id), db)


# ---------------------------------------------------------------- editing
class SectionPatch(BaseModel):
    key: str
    content: str = Field(max_length=20000)
    source: str = "manual"  # manual | dictated | template_phrase


class SectionsUpdate(BaseModel):
    sections: list[SectionPatch]


@router.put("/{report_id}/sections")
def update_sections(report_id: int, body: SectionsUpdate, db: Session = Depends(get_db),
                    user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    by_key = {s.key: s for s in report.sections}
    changed = []
    for patch in body.sections:
        sec = by_key.get(patch.key)
        if not sec:
            raise HTTPException(422, f"Unknown section '{patch.key}'")
        new = patch.content.strip()
        if new == sec.content.strip():
            continue
        if sec.source in {"ai_structured", "rule_structured"}:
            report.corrections_count += 1
            sec.source = "edited"
        elif sec.source != "edited":
            sec.source = patch.source if patch.source in {"manual", "dictated", "template_phrase"} else "manual"
        if not new:
            sec.source = "empty" if not sec.ai_content else "edited"
        sec.content = new
        changed.append(sec.title)
    if changed:
        if report.status == "awaiting_structuring":
            set_status(report, "draft")
        report.updated_at = datetime.utcnow()
        audit(db, user, "report.edit", "report", report.id, f"Edited: {', '.join(changed)}")
    run_validation(db, report)
    return _done(db, report)


class TemplateSwitch(BaseModel):
    template_key: str


@router.put("/{report_id}/template")
def switch_template(report_id: int, body: TemplateSwitch, db: Session = Depends(get_db),
                    user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    tpl = get_template(db, body.template_key)
    if tpl.department != report.case.department:
        raise HTTPException(422, f"Template '{tpl.name}' is for {tpl.department}.")
    apply_template(db, report, tpl.key)
    audit(db, user, "report.template", "report", report.id, f"Template -> {tpl.name}")
    run_validation(db, report)
    return _done(db, report)


# ---------------------------------------------------------------- dictation / transcripts
@router.post("/{report_id}/dictation")
async def add_dictation(
    report_id: int,
    audio: UploadFile | None = File(default=None),
    text: str = Form(default=""),
    engine: str = Form(default="auto"),  # auto | browser | manual | demo_sample
    language: str = Form(default=""),
    duration: float = Form(default=0.0),
    append: bool = Form(default=False),
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    report = _get(db, report_id)
    assert_editable(report)
    app_cfg = get_app_settings(db)
    mode = app_cfg["app_mode"]
    audio_path = ""
    if audio is not None and audio.filename:
        audio_path, _ = await save_audio(audio)

    if engine == "demo_sample":
        tpl = get_template(db, report.template_key)
        result = transcription.demo_transcribe(sample=tpl.sample_dictation, duration=duration)
    elif engine == "manual":
        if not text.strip():
            raise HTTPException(422, "Transcript text is empty.")
        result = transcription.TranscriptionResult(text=text.strip(), engine="manual", model="typed", simulated=False)
    elif engine == "browser":
        if not text.strip():
            raise HTTPException(422, "The browser did not recognise any speech. Try again or type the dictation.")
        result = transcription.TranscriptionResult(text=text.strip(), engine="browser-speech", model="Web Speech API",
                                                   simulated=False, language=language or "en", duration_sec=duration)
    elif mode == "local_ai":
        if not audio_path:
            raise HTTPException(422, "Local AI Mode requires an audio recording.")
        try:
            result = transcription.whisper_transcribe(audio_path, app_cfg["ai"]["whisper_model"],
                                                      language or app_cfg["ai"]["whisper_language"])
        except transcription.TranscriptionError as exc:
            report.transcripts.append(models.Transcript(
                original_text="", edited_text="", engine="faster-whisper", model=app_cfg["ai"]["whisper_model"],
                simulated=False, audio_path=audio_path, status="failed", duration_sec=duration))
            audit(db, user, "transcript.failed", "report", report.id, str(exc))
            db.commit()
            raise HTTPException(502, f"{exc} Switch to Demo Mode explicitly in Settings if you want simulated processing.") from exc
    else:
        tpl = get_template(db, report.template_key)
        result = transcription.demo_transcribe(sample=tpl.sample_dictation, duration=duration)

    prev = latest_transcript(report)
    combined = result.text
    if append and prev and prev.edited_text.strip():
        combined = f"{prev.edited_text.strip()} {result.text}".strip()
    tr = models.Transcript(
        original_text=result.text, edited_text=combined, engine=result.engine, model=result.model,
        simulated=result.simulated, language=result.language or language or "en",
        duration_sec=result.duration_sec or duration, audio_path=audio_path, confidence=result.confidence,
        segments=result.segments, status="completed",
    )
    report.transcripts.append(tr)
    set_status(report, "awaiting_structuring")
    audit(db, user, "transcript.create", "report", report.id,
          f"{result.engine}{' (simulated)' if result.simulated else ''}, {len(result.text)} chars")
    return _done(db, report)


class TranscriptUpdate(BaseModel):
    edited_text: str = Field(max_length=50000)


@router.put("/{report_id}/transcripts/{transcript_id}")
def update_transcript(report_id: int, transcript_id: int, body: TranscriptUpdate, db: Session = Depends(get_db),
                      user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    tr = db.get(models.Transcript, transcript_id)
    if not tr or tr.report_id != report.id:
        raise HTTPException(404, "Transcript not found")
    if tr.edited_text != body.edited_text:
        tr.edited_text = body.edited_text
        audit(db, user, "transcript.edit", "report", report.id, f"Transcript #{tr.id} corrected")
    return _done(db, report)


@router.post("/{report_id}/transcripts/{transcript_id}/retranscribe")
def retranscribe(report_id: int, transcript_id: int, db: Session = Depends(get_db),
                 user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    tr = db.get(models.Transcript, transcript_id)
    if not tr or tr.report_id != report.id:
        raise HTTPException(404, "Transcript not found")
    if not tr.audio_path or not Path(tr.audio_path).exists():
        raise HTTPException(409, "No stored audio for this transcript. Re-dictate instead.")
    app_cfg = get_app_settings(db)
    if app_cfg["app_mode"] != "local_ai":
        raise HTTPException(409, "Re-transcription needs Local AI Mode (faster-whisper). Demo Mode cannot analyse audio.")
    try:
        result = transcription.whisper_transcribe(tr.audio_path, app_cfg["ai"]["whisper_model"], app_cfg["ai"]["whisper_language"])
    except transcription.TranscriptionError as exc:
        raise HTTPException(502, str(exc)) from exc
    tr.original_text = result.text
    tr.edited_text = result.text
    tr.engine, tr.model, tr.simulated = result.engine, result.model, False
    tr.segments, tr.confidence, tr.status = result.segments, result.confidence, "completed"
    tr.language = result.language
    audit(db, user, "transcript.retranscribe", "report", report.id, f"Transcript #{tr.id}")
    return _done(db, report)


@router.get("/{report_id}/transcripts/{transcript_id}/audio")
def transcript_audio(report_id: int, transcript_id: int, db: Session = Depends(get_db)):
    tr = db.get(models.Transcript, transcript_id)
    if not tr or tr.report_id != report_id or not tr.audio_path or not Path(tr.audio_path).exists():
        raise HTTPException(404, "Audio not available")
    return FileResponse(tr.audio_path)


# ---------------------------------------------------------------- structuring & validation
class StructureRequest(BaseModel):
    mode: str = Field(default="fill_empty", pattern="^(fill_empty|replace_all)$")
    transcript: str | None = None


@router.post("/{report_id}/structure")
def structure_report(report_id: int, body: StructureRequest, db: Session = Depends(get_db),
                     user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    tr = latest_transcript(report)
    if body.transcript is not None and body.transcript.strip():
        if tr is None or tr.status == "failed":
            tr = models.Transcript(original_text=body.transcript, edited_text=body.transcript, engine="manual",
                                   model="typed", simulated=False)
            report.transcripts.append(tr)
        elif tr.edited_text != body.transcript:
            tr.edited_text = body.transcript
    if tr is None or not tr.edited_text.strip():
        raise HTTPException(422, "There is no transcript to structure. Dictate or type the findings first.")

    tpl = get_template(db, report.template_key)
    app_cfg = get_app_settings(db)
    if app_cfg["app_mode"] == "local_ai":
        try:
            result = structuring.ollama_structure(tr.edited_text, tpl.sections, report.case.department,
                                                  app_cfg["ai"]["ollama_url"], app_cfg["ai"]["ollama_model"],
                                                  settings.ollama_timeout)
        except structuring.StructuringError as exc:
            audit(db, user, "structure.failed", "report", report.id, str(exc))
            db.commit()
            raise HTTPException(502, f"{exc} No simulated output was substituted.") from exc
    else:
        result = structuring.rule_structure(tr.edited_text, tpl.sections)

    source = "rule_structured" if result.simulated else "ai_structured"
    replaced, skipped = [], []
    for sec in report.sections:
        new = (result.sections.get(sec.key) or "").strip()
        if not new:
            continue
        if body.mode == "fill_empty" and sec.content.strip():
            skipped.append(sec.title)
            continue
        sec.content, sec.ai_content, sec.source = new, new, source
        replaced.append(sec.title)
    report.structured_by = f"{result.engine}{' / ' + result.model if result.model else ''}"
    report.structured_simulated = result.simulated
    set_status(report, "draft")
    report.updated_at = datetime.utcnow()
    audit(db, user, "report.structure", "report", report.id,
          f"{report.structured_by}; filled {len(replaced)} sections; kept {len(skipped)} edited sections")
    run_validation(db, report)
    data = _done(db, report)
    data["structuring"] = {"engine": result.engine, "model": result.model, "simulated": result.simulated,
                           "filled": replaced, "kept": skipped, "uncertain_statements": result.uncertain_statements,
                           "missing_information": result.missing_information}
    return data


@router.post("/{report_id}/validate")
def validate(report_id: int, db: Session = Depends(get_db)):
    report = _get(db, report_id)
    run_validation(db, report)
    return _done(db, report)


class AckRequest(BaseModel):
    note: str = Field(default="", max_length=1000)


@router.post("/{report_id}/issues/{issue_id}/acknowledge")
def acknowledge_issue(report_id: int, issue_id: int, body: AckRequest, db: Session = Depends(get_db),
                      user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    issue = db.get(models.ValidationIssue, issue_id)
    if not issue or issue.report_id != report.id:
        raise HTTPException(404, "Issue not found")
    if issue.severity == "critical" and len(body.note.strip()) < 5:
        raise HTTPException(422, "Acknowledging a critical issue requires a justification note.")
    if user.role == "attendant" and issue.severity == "critical":
        raise HTTPException(403, "Only a specialist can acknowledge critical issues.")
    issue.status, issue.note, issue.acknowledged_by_id = "acknowledged", body.note.strip(), user.id
    audit(db, user, "issue.acknowledge", "report", report.id, f"{issue.code}: {body.note.strip()}")
    return _done(db, report)


@router.post("/{report_id}/issues/{issue_id}/reopen")
def reopen_issue(report_id: int, issue_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    issue = db.get(models.ValidationIssue, issue_id)
    if not issue or issue.report_id != report.id:
        raise HTTPException(404, "Issue not found")
    issue.status, issue.note = "open", ""
    audit(db, user, "issue.reopen", "report", report.id, issue.code)
    return _done(db, report)


# ---------------------------------------------------------------- workflow
@router.post("/{report_id}/submit")
def submit_for_review(report_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    assert_editable(report)
    if not any(s.content.strip() for s in report.sections):
        raise HTTPException(422, "Cannot submit an empty report.")
    run_validation(db, report)
    set_status(report, "awaiting_review")
    report.submitted_at = datetime.utcnow()
    add_version(db, report, user, "Submitted for specialist review")
    audit(db, user, "report.submit", "report", report.id)
    return _done(db, report)


class CommentRequest(BaseModel):
    comment: str = Field(default="", max_length=2000)


def _can_approve(user: models.User, department: str, db: Session) -> bool:
    required = SPECIALIST_FOR.get(department)
    if user.role == required:
        return True
    # In a single-clinician installation, allow the sole specialist/admin to sign both departments
    if user.role in {"radiologist", "pathologist", "admin"}:
        total_users = len(db.scalars(select(models.User.id)).all())
        if total_users == 1:
            return True
    return False


@router.post("/{report_id}/request-changes")
def request_changes(report_id: int, body: CommentRequest, db: Session = Depends(get_db),
                    user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    if not _can_approve(user, report.case.department, db):
        raise HTTPException(403, f"Only a {SPECIALIST_FOR.get(report.case.department)} can request changes.")
    if report.status != "awaiting_review":
        raise HTTPException(409, "Only reports awaiting review can be returned.")
    set_status(report, "changes_requested")
    report.approvals.append(models.Approval(user_id=user.id, action="changes_requested", version=report.version,
                                            comment=body.comment))
    audit(db, user, "report.changes_requested", "report", report.id, body.comment)
    return _done(db, report)


class ApproveRequest(BaseModel):
    confirm: bool = False
    checklist: dict[str, bool] = Field(default_factory=dict)
    comment: str = Field(default="", max_length=2000)


@router.post("/{report_id}/approve")
def approve(report_id: int, body: ApproveRequest, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    required_role = SPECIALIST_FOR.get(report.case.department)
    if not _can_approve(user, report.case.department, db):
        raise HTTPException(403, f"Only an authorised {required_role} can approve {report.case.department} reports.")
    if report.status not in {"draft", "awaiting_review", "changes_requested"}:
        raise HTTPException(409, f"Report cannot be approved in status: {STATUS_LABELS.get(report.status)}.")
    if not body.confirm:
        raise HTTPException(428, "Approval requires explicit confirmation.")
    missing = [k for k in CHECKLIST_KEYS if not body.checklist.get(k)]
    if missing:
        raise HTTPException(422, f"Complete the review checklist: {', '.join(missing)}.")
    run_validation(db, report)
    blocking = [i for i in report.issues if i.status == "open" and i.severity in {"critical", "warning"}]
    if blocking:
        db.commit()
        raise HTTPException(409, f"{len(blocking)} validation issue(s) must be resolved or acknowledged before approval.")
    report.approved_by_id, report.approved_at = user.id, datetime.utcnow()
    set_status(report, "approved")
    report.approvals.append(models.Approval(user_id=user.id, action="approved", version=report.version,
                                            comment=body.comment, checklist=body.checklist))
    add_version(db, report, user, "Approved by specialist")
    audit(db, user, "report.approve", "report", report.id, f"v{report.version}")
    return _done(db, report)


class FinalizeRequest(BaseModel):
    confirm: bool = False


@router.post("/{report_id}/finalize")
def finalize(report_id: int, body: FinalizeRequest, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    if not _can_approve(user, report.case.department, db):
        raise HTTPException(403, "Only the reporting specialist role can finalize.")
    if report.status != "approved":
        raise HTTPException(409, "Only approved reports can be finalized.")
    if not body.confirm:
        raise HTTPException(428, "Finalization requires explicit confirmation.")
    report.finalized_at = datetime.utcnow()
    set_status(report, "finalized")
    report.approvals.append(models.Approval(user_id=user.id, action="finalized", version=report.version))
    add_version(db, report, user, "Finalized and issued")
    audit(db, user, "report.finalize", "report", report.id, f"v{report.version}")
    return _done(db, report)


class ReviseRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)


@router.post("/{report_id}/revise")
def revise(report_id: int, body: ReviseRequest, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    report = _get(db, report_id)
    if report.status not in {"approved", "finalized"}:
        raise HTTPException(409, "Only approved or finalized reports need a formal revision.")
    if not _can_approve(user, report.case.department, db):
        raise HTTPException(403, "Only a specialist can open a revision.")
    add_version(db, report, user, f"Superseded: {body.reason}")
    report.version += 1
    report.approved_by_id = report.approved_at = report.finalized_at = report.submitted_at = None
    set_status(report, "draft")
    audit(db, user, "report.revise", "report", report.id, f"v{report.version}: {body.reason}")
    return _done(db, report)


@router.get("/{report_id}/pdf")
def report_pdf(report_id: int, db: Session = Depends(get_db)):
    report = _get(db, report_id)
    cfg = get_app_settings(db)
    pdf = build_report_pdf(report, cfg["centre_name"], cfg["formatting"].get("footer_note", ""))
    final = report.status in {"approved", "finalized"}
    name = f"{report.case.accession}_{'v' + str(report.version) if final else 'DRAFT'}.pdf"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}"'})
