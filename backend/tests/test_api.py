"""End-to-end backend tests for ClinScribe AI (real AI pipeline, zero Demo Mode)."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

_tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp.name, 'test.db').as_posix()}"
os.environ["DATA_DIR"] = _tmp.name

from app.main import app  # noqa: E402
from app.services.structuring import StructuredResult  # noqa: E402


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

    assert client.get("/api/users").json() == []
    assert client.get("/api/patients").json() == []
    assert client.get("/api/cases").json() == []
    assert client.get("/api/reports").json() == []
    assert len(client.get("/api/templates").json()) >= 10

    boot = client.post(
        "/api/users/bootstrap",
        json={"name": "Initial Admin", "role": "admin", "department": "administration", "centre_name": "Test Centre"},
    )
    assert boot.status_code == 201
    adm_h = {"X-User-Id": str(boot.json()["id"])}

    for u in [
        {"name": "Radiologist One", "email": "rad@test.local", "role": "radiologist", "department": "radiology"},
        {"name": "Pathologist One", "email": "path@test.local", "role": "pathologist", "department": "pathology"},
        {"name": "Attendant One", "email": "att@test.local", "role": "attendant", "department": "radiology"},
    ]:
        assert client.post("/api/users", json=u, headers=adm_h).status_code == 201


def test_single_voice_patient_extraction_skips_missing_fields(client: TestClient):
    fake_extracted = {
        "name": "Ramesh Kumar",
        "age": 54,
        "sex": "Male",
        "dob": "",
        "phone": "",
        "referring_clinician": "Dr. Sharma",
        "address": "",
        "clinical_history": "Persistent cough for three weeks.",
    }
    with patch("app.services.structuring.ollama_extract_patient", return_value=fake_extracted):
        r = client.post(
            "/api/patients/extract-voice",
            data={"text": "Ramesh Kumar 54 male referred by Dr. Sharma persistent cough for three weeks"},
        )
    assert r.status_code == 200
    body = r.json()
    assert body["fields"]["name"] == "Ramesh Kumar"
    assert body["fields"]["age"] == 54
    assert "name" in body["extracted_keys"]
    assert "phone" in body["skipped_keys"]
    assert "dob" in body["skipped_keys"]


def test_patient_registration_search_and_duplicate_guard(client: TestClient):
    h = _headers(client, "attendant")
    payload = {
        "name": "Test Patient",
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

    assert client.post("/api/patients", json=payload, headers=h).status_code == 409
    assert any(p["id"] == pid for p in client.get(f"/api/patients?q={mrn}").json())
    assert client.put(f"/api/patients/{pid}", json={"name": "Renamed"}, headers=h).status_code == 428
    assert client.put(f"/api/patients/{pid}", json={"name": "Renamed", "confirm_identity_change": True}, headers=h).status_code == 200


def test_radiology_workflow_ollama_validation_approval_pdf(client: TestClient):
    rad_h = _headers(client, "radiologist")
    att_h = _headers(client, "attendant")

    pid = client.get("/api/patients").json()[0]["id"]
    case = client.post(
        "/api/cases",
        json={
            "patient_id": pid,
            "department": "radiology",
            "modality": "CT",
            "template_key": "ct_chest",
            "description": "CT Chest Verification",
            "priority": "urgent",
        },
        headers=rad_h,
    ).json()
    rid = client.post(f"/api/cases/{case['id']}/report", headers=rad_h).json()["id"]

    fake_llm = StructuredResult(
        sections={
            "clinical_indication": "Persistent cough for six weeks.",
            "lungs_airways": "Well-defined lesion in the right upper lobe measuring 2.4 cm.",
            "pleura": "No pleural effusion.",
            "impression": "Well-defined 2.4 cm lesion in the left upper lobe.",
        },
        engine="ollama",
        model="qwen2.5:3b-instruct",
        simulated=False,
    )
    with patch("app.services.structuring.ollama_structure", return_value=fake_llm):
        s = client.post(
            f"/api/reports/{rid}/structure",
            json={
                "mode": "replace_all",
                "transcript": "Persistent cough for six weeks. Well-defined lesion in the right upper lobe measuring 2.4 cm. No pleural effusion. Impression: well-defined 2.4 cm lesion in the left upper lobe.",
            },
            headers=rad_h,
        )
    assert s.status_code == 200
    assert s.json()["structured_simulated"] is False
    assert "laterality_conflict" in {i["code"] for i in s.json()["issues"]}

    assert client.post(f"/api/reports/{rid}/submit", headers=att_h).status_code == 200
    checklist = {"patient_identity": True, "transcript_reviewed": True, "sections_reviewed": True, "warnings_addressed": True}
    assert client.post(f"/api/reports/{rid}/approve", json={"confirm": True, "checklist": checklist}, headers=att_h).status_code == 403
    assert client.post(f"/api/reports/{rid}/approve", json={"confirm": True, "checklist": checklist}, headers=rad_h).status_code == 409

    # Fix laterality -> approve -> finalize -> PDF
    client.put(
        f"/api/reports/{rid}/sections",
        json={"sections": [{"key": "impression", "content": "Well-defined 2.4 cm lesion in the right upper lobe."}]},
        headers=rad_h,
    )
    assert client.post(f"/api/reports/{rid}/approve", json={"confirm": True, "checklist": checklist}, headers=rad_h).status_code == 200
    assert client.post(f"/api/reports/{rid}/finalize", json={"confirm": True}, headers=rad_h).status_code == 200
    assert client.put(f"/api/reports/{rid}/sections", json={"sections": [{"key": "impression", "content": "Edit"}]}, headers=rad_h).status_code == 409

    pdf = client.get(f"/api/reports/{rid}/pdf")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_pathology_synoptic_warnings_and_voice_commands(client: TestClient):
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

    fake_path = StructuredResult(
        sections={
            "specimen": "Right breast excision.",
            "gross": "Grey white firm tumour measuring 2.0 cm.",
            "microscopic": "Infiltrating ductal carcinoma.",
            "diagnosis": "Invasive carcinoma of no special type.",
        },
        engine="ollama",
        model="qwen2.5:3b-instruct",
        simulated=False,
    )
    with patch("app.services.structuring.ollama_structure", return_value=fake_path):
        s = client.post(
            f"/api/reports/{rid}/structure",
            json={"mode": "replace_all", "transcript": "Right breast excision invasive carcinoma."},
            headers=path_h,
        )
    assert s.status_code == 200
    assert any(i["code"] == "synoptic_missing" for i in s.json()["issues"])

    assert client.post("/api/voice/command", json={"text": "Open patient registry"}).json()["path"] == "/patients"
    assert client.post("/api/voice/command", json={"text": "Delete patient 1001"}).json()["action"] == "blocked"
    assert client.get("/api/ai/status").json()["app_mode"] == "local_ai"
