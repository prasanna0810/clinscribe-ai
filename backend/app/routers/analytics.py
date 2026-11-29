"""Dashboard summary and operational analytics (all values derived from the database)."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..services.reports import STATUS_LABELS, serialize_case

router = APIRouter(prefix="/api", tags=["analytics"])


def _avg_minutes(pairs: list[tuple[datetime | None, datetime | None]]) -> float | None:
    diffs = [(b - a).total_seconds() / 60.0 for a, b in pairs if a and b and b >= a]
    return round(sum(diffs) / len(diffs), 1) if diffs else None


@router.get("/dashboard")
def dashboard_summary(department: str = "", days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)):
    now = datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    since = now - timedelta(days=days)

    patients_count = len(db.scalars(select(models.Patient.id)).all())

    case_stmt = select(models.Case)
    if department:
        case_stmt = case_stmt.where(models.Case.department == department)
    cases = db.scalars(case_stmt.order_by(models.Case.exam_date.desc())).all()

    reports = [c.report for c in cases if c.report is not None]
    reports_in_range = [r for r in reports if r.created_at >= since]

    reports_today = sum(1 for r in reports if r.created_at >= today_start)
    completed_today = sum(
        1 for r in reports if r.status in {"approved", "finalized"} and (r.approved_at or r.updated_at) >= today_start
    )
    pending_review = [r for r in reports if r.status == "awaiting_review"]
    approved_count = sum(1 for r in reports if r.status in {"approved", "finalized"})
    draft_count = sum(1 for r in reports if r.status in {"draft", "awaiting_structuring", "changes_requested"})

    avg_turnaround = _avg_minutes([(r.created_at, r.approved_at or r.finalized_at) for r in reports_in_range])
    avg_review = _avg_minutes([(r.submitted_at, r.approved_at) for r in reports_in_range])

    # Workload by department (always show both departments for comparison unless filtered)
    all_cases = db.scalars(select(models.Case)).all()
    rad_cases = [c for c in all_cases if c.department == "radiology"]
    path_cases = [c for c in all_cases if c.department == "pathology"]

    # Recent activity from audit log
    logs = db.scalars(select(models.AuditLog).order_by(models.AuditLog.id.desc()).limit(12)).all()

    return {
        "kpis": {
            "total_patients": patients_count,
            "total_cases": len(cases),
            "reports_today": reports_today,
            "completed_today": completed_today,
            "pending_review": len(pending_review),
            "approved_reports": approved_count,
            "draft_reports": draft_count,
            "avg_turnaround_min": avg_turnaround,
            "avg_review_min": avg_review,
            "total_corrections": sum(r.corrections_count for r in reports_in_range),
        },
        "workload": {
            "radiology": {
                "total": len(rad_cases),
                "pending": sum(1 for c in rad_cases if c.report and c.report.status == "awaiting_review"),
                "completed": sum(1 for c in rad_cases if c.report and c.report.status in {"approved", "finalized"}),
                "in_progress": sum(
                    1 for c in rad_cases if not c.report or c.report.status in {"draft", "awaiting_structuring", "changes_requested"}
                ),
            },
            "pathology": {
                "total": len(path_cases),
                "pending": sum(1 for c in path_cases if c.report and c.report.status == "awaiting_review"),
                "completed": sum(1 for c in path_cases if c.report and c.report.status in {"approved", "finalized"}),
                "in_progress": sum(
                    1 for c in path_cases if not c.report or c.report.status in {"draft", "awaiting_structuring", "changes_requested"}
                ),
            },
        },
        "recent_cases": [serialize_case(c) for c in cases[:8]],
        "pending_approvals": [
            {
                "report_id": r.id,
                "accession": r.case.accession,
                "patient_name": r.case.patient.name,
                "patient_mrn": r.case.patient.mrn,
                "department": r.case.department,
                "description": r.case.description,
                "priority": r.case.priority,
                "submitted_at": (r.submitted_at or r.updated_at).isoformat(),
                "open_issues": sum(1 for i in r.issues if i.status == "open" and i.severity != "info"),
                "critical_issues": sum(1 for i in r.issues if i.status == "open" and i.severity == "critical"),
            }
            for r in sorted(pending_review, key=lambda x: x.submitted_at or x.updated_at, reverse=True)[:8]
        ],
        "recent_activity": [
            {
                "id": l.id,
                "action": l.action,
                "entity": l.entity,
                "entity_id": l.entity_id,
                "detail": l.detail,
                "user": l.user.name if l.user else "System",
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }


@router.get("/analytics")
def analytics(department: str = "", days: int = Query(14, ge=1, le=90), db: Session = Depends(get_db)):
    now = datetime.utcnow()
    since = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)

    stmt = select(models.Report).join(models.Case)
    if department:
        stmt = stmt.where(models.Case.department == department)
    reports = db.scalars(stmt).all()

    # Daily volume series
    day_buckets: dict[str, dict[str, int]] = {}
    for offset in range(days):
        d = (since + timedelta(days=offset)).strftime("%Y-%m-%d")
        day_buckets[d] = {"date": d, "total": 0, "radiology": 0, "pathology": 0, "approved": 0}
    for r in reports:
        d = r.created_at.strftime("%Y-%m-%d")
        if d in day_buckets:
            day_buckets[d]["total"] += 1
            day_buckets[d][r.case.department] += 1
            if r.status in {"approved", "finalized"}:
                day_buckets[d]["approved"] += 1

    status_counts = Counter(r.status for r in reports)
    dept_counts = Counter(r.case.department for r in reports)
    modality_counts = Counter(r.case.modality for r in reports)

    # Validation issue breakdown across all reports
    issue_counts: Counter[str] = Counter()
    for r in reports:
        for i in r.issues:
            issue_counts[i.code] += 1

    # Turnaround by department
    tat_by_dept: dict[str, list[tuple[datetime | None, datetime | None]]] = defaultdict(list)
    for r in reports:
        tat_by_dept[r.case.department].append((r.created_at, r.approved_at or r.finalized_at))

    return {
        "range_days": days,
        "summary": {
            "total_reports": len(reports),
            "pending_review": status_counts.get("awaiting_review", 0),
            "approved_or_finalized": status_counts.get("approved", 0) + status_counts.get("finalized", 0),
            "avg_turnaround_min": _avg_minutes([(r.created_at, r.approved_at or r.finalized_at) for r in reports]),
            "avg_review_min": _avg_minutes([(r.submitted_at, r.approved_at) for r in reports]),
            "total_corrections": sum(r.corrections_count for r in reports),
            "avg_corrections_per_report": round(sum(r.corrections_count for r in reports) / len(reports), 2) if reports else 0.0,
        },
        "daily_volume": list(day_buckets.values()),
        "by_department": [
            {
                "department": d,
                "count": dept_counts.get(d, 0),
                "avg_turnaround_min": _avg_minutes(tat_by_dept[d]),
            }
            for d in ("radiology", "pathology")
        ],
        "by_status": [
            {"status": k, "label": STATUS_LABELS.get(k, k), "count": v}
            for k, v in sorted(status_counts.items())
        ],
        "by_modality": [{"modality": k, "count": v} for k, v in modality_counts.most_common()],
        "validation_triggers": [{"code": k, "count": v} for k, v in issue_counts.most_common(8)],
    }
