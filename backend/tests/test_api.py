"""End-to-end backend tests for ClinScribe AI."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Point DATABASE_URL and DATA_DIR at a temporary directory BEFORE importing app
_tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp.name, 'test.db').as_posix()}"
os.environ["DATA_DIR"] = _tmp.name
os.environ["APP_MODE"] = "demo"

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _headers(client: TestClient, role: str) -> dict[str, str]:
    users = client.get("/api/users").json()
    u = next(x for x in users if x["role"] == role)
    return {"X-User-Id": str(u["id"])}


def test_health_and_clean_blank_start(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    # Starts 100% blank: zero sample doctors, patients, cases, or reports
    assert client.get("/api/users").json() == []
    assert client.get("/api/patients").json() == []
    assert client.get("/api/cases").json() == []
    assert client.get("/api/reports").json() == []
    assert len(client.get("/api/templates").json()) >= 10

    # First-time setup creates the initial admin/clinician profile
    boot = client.post(
        "/api/users/bootstrap",
        json={"name": "Initial Admin", "role": "admin", "department": "administration", "centre_name": "Test Centre"},
    )
    assert boot.status_code == 201
    adm_h = {"X-User-Id": str(boot.json()["id"])}

    # Add specialist & attendant profiles for RBAC tests
    for u in [
        {"name": "Radiologist One", "email": "rad@test.local", "role": "radiologist", "department": "radiology"},
        {"name": "Pathologist One", "email": "path@test.local", "role": "pathologist", "department": "pathology"},
        {"name": "Attendant One", "email": "att@test.local", "role": "attendant", "department": "radiology"},
    ]:
        assert client.post("/api/users", json=u, headers=adm_h).status_code == 201

    dash = client.get("/api/dashboard").json()
    assert dash["kpis"]["total_patients"] == 0
    assert dash["kpis"]["pending_review"] == 0


def test_patient_registration_search_and_duplicate_guard(client: TestClient):
    h = _headers(client, "attendant")
    payload = {
        "name": "Test Patient Demo",
        "age": 45,
        "sex": "Male",
        "phone": "+91-90000-00001",
        "referring_clinician": "Dr. Test",
        "clinical_history": "Persistent cough for 3 weeks.",
    }
    r1 = client.post("/api/patients", json=payload, headers=h)
    assert r1.status_code == 201
    mrn = r1.json()["mrn"]
    pid = r1.json()["id"]

    # Duplicate guard should return 409
    r_dup = client.post("/api/patients", json=payload, headers=h)
    assert r_dup.status_code == 409

    # Search by MRN and name
    found = client.get(f"/api/patients?q={mrn}").json()
    assert any(p["id"] == pid for p in found)

    # Identity change requires explicit confirmation
    r_id = client.put(f"/api/patients/{pid}", json={"name": "Renamed Patient"}, headers=h)
    assert r_id.status_code == 428
    r_id_ok = client.put(
        f"/api/patients/{pid}", json={"name": "Renamed Patient", "confirm_identity_change": True}, headers=h
    )
    assert r_id_ok.status_code == 200
    assert r_id_ok.json()["name"] == "Renamed Patient"


def test_radiology_full_workflow_dictation_validation_approval_pdf(client: TestClient):
    rad_h = _headers(client, "radiologist")
    att_h = _headers(client, "attendant")

    # 1. Create a CT Chest case for first patient
    pid = client.get("/api/patients").json()[0]["id"]
    case = client.post(
        "/api/cases",
        json={
            "patient_id": pid,
            "department": "radiology",
            "modality": "CT",
            "template_key": "ct_chest",
            "description": "CT Chest Verification Study",
            "priority": "urgent",
        },
        headers=rad_h,
    )
    assert case.status_code == 201
    case_id = case.json()["id"]

    # 2. Open report
    rep = client.post(f"/api/cases/{case_id}/report", headers=rad_h)
    assert rep.status_code == 200
    rid = rep.json()["id"]

    # 3. Load demo dictation (contains deliberate right vs left upper lobe discrepancy)
    d = client.post(f"/api/reports/{rid}/dictation", data={"engine": "demo_sample"}, headers=rad_h)
    assert d.status_code == 200
    assert d.json()["transcripts"][-1]["simulated"] is True

    # 4. Structure report (Demo Mode deterministic rule engine)
    s = client.post(f"/api/reports/{rid}/structure", json={"mode": "replace_all"}, headers=rad_h)
    assert s.status_code == 200
    body = s.json()
    assert body["structured_simulated"] is True
    codes = {i["code"] for i in body["issues"]}
    assert "laterality_conflict" in codes

    # 5. Submit for review
    sub = client.post(f"/api/reports/{rid}/submit", headers=att_h)
    assert sub.status_code == 200
    assert sub.json()["status"] == "awaiting_review"

    # 6. Attendant cannot approve (403)
    att_app = client.post(
        f"/api/reports/{rid}/approve",
        json={
            "confirm": True,
            "checklist": {"patient_identity": True, "transcript_reviewed": True, "sections_reviewed": True, "warnings_addressed": True},
        },
        headers=att_h,
    )
    assert att_app.status_code == 403

    # 7. Radiologist blocked while critical laterality conflict is open (409)
    rad_app_blocked = client.post(
        f"/api/reports/{rid}/approve",
        json={
            "confirm": True,
            "checklist": {"patient_identity": True, "transcript_reviewed": True, "sections_reviewed": True, "warnings_addressed": True},
        },
        headers=rad_h,
    )
    assert rad_app_blocked.status_code == 409

    # 8. Fix the impression to match right upper lobe -> conflict resolves
    fixed = client.put(
        f"/api/reports/{rid}/sections",
        json={"sections": [{"key": "impression", "content": "Well-defined 2.4 cm lesion in the right upper lobe, possibly neoplastic. Mild emphysema."}]},
        headers=rad_h,
    )
    assert fixed.status_code == 200
    assert "laterality_conflict" not in {i["code"] for i in fixed.json()["issues"]}

    # 9. Approve & finalize
    app_ok = client.post(
        f"/api/reports/{rid}/approve",
        json={
            "confirm": True,
            "checklist": {"patient_identity": True, "transcript_reviewed": True, "sections_reviewed": True, "warnings_addressed": True},
            "comment": "Laterality verified and corrected.",
        },
        headers=rad_h,
    )
    assert app_ok.status_code == 200
    assert app_ok.json()["status"] == "approved"

    fin = client.post(f"/api/reports/{rid}/finalize", json={"confirm": True}, headers=rad_h)
    assert fin.status_code == 200
    assert fin.json()["status"] == "finalized"

    # 10. Finalized report cannot be silently edited
    blocked_edit = client.put(
        f"/api/reports/{rid}/sections",
        json={"sections": [{"key": "impression", "content": "Silent edit attempt"}]},
        headers=rad_h,
    )
    assert blocked_edit.status_code == 409

    # 11. PDF generation returns valid PDF bytes
    pdf = client.get(f"/api/reports/{rid}/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content[:4] == b"%PDF"


def test_pathology_workflow_and_synoptic_warnings(client: TestClient):
    path_h = _headers(client, "pathologist")
    pid = client.get("/api/patients").json()[0]["id"]
    case = client.post(
        "/api/cases",
        json={
            "patient_id": pid,
            "department": "pathology",
            "modality": "Histopathology",
            "template_key": "histopathology",
            "description": "Histopathology Verification",
        },
        headers=path_h,
    ).json()
    rid = client.post(f"/api/cases/{case['id']}/report", headers=path_h).json()["id"]

    # Manual dictation / typing for pathology
    text = (
        "Specimen: right breast excision biopsy. "
        "Gross: grey white firm tumour measuring 2.0 cm. "
        "Microscopy: infiltrating ductal carcinoma cells in cords. "
        "Diagnosis: invasive carcinoma of no special type."
    )
    s = client.post(f"/api/reports/{rid}/structure", json={"mode": "replace_all", "transcript": text}, headers=path_h)
    assert s.status_code == 200
    # Malignant diagnosis without synoptic fields must trigger synoptic_missing warnings
    assert any(i["code"] == "synoptic_missing" for i in s.json()["issues"])


def test_voice_commands_and_safety(client: TestClient):
    r1 = client.post("/api/voice/command", json={"text": "Open patient registry"}).json()
    assert r1["action"] == "navigate" and r1["path"] == "/patients"

    r2 = client.post("/api/voice/command", json={"text": "Search patient 1002"}).json()
    assert r2["action"] == "search" and r2["query"] == "1002"

    r3 = client.post("/api/voice/command", json={"text": "Approve report"}).json()
    assert r3["action"] == "confirm" and r3["requires_confirmation"] is True

    r4 = client.post("/api/voice/command", json={"text": "Delete patient 1001"}).json()
    assert r4["action"] == "blocked"


def test_ai_status_and_analytics(client: TestClient):
    st = client.get("/api/ai/status")
    assert st.status_code == 200
    assert st.json()["app_mode"] == "demo"

    an = client.get("/api/analytics")
    assert an.status_code == 200
    assert an.json()["summary"]["total_reports"] >= 1
