---
title: ClinScribe AI
emoji: 🩺
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
---

# ClinScribe AI

**Clinical Voice Documentation & Structured Reporting Prototype for Radiology and Pathology Departments**

ClinScribe AI helps radiologists and pathologists move from clinical voice dictation to structured, validated, specialist-approved medical reports with downloadable PDFs—without mandatory paid AI APIs or external accounts.

> **Disclaimer:** ClinScribe AI is a hackathon prototype using synthetic/fictional demonstration data. It is **not** a certified medical device or production hospital information system. Specialist review and explicit approval are mandatory before clinical use.

---

## 1. Quick Start (One-Command Self-Contained Docker)

No `.env` file, API key, or host AI installation is required — **React UI, FastAPI, SQLite, `faster-whisper`, and embedded `Ollama (qwen2.5:3b-instruct)`** all run automatically inside one Docker container.

```bash
git clone https://github.com/prasanna0810/clinscribe-ai.git
cd clinscribe-ai
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

- Starts **completely blank** (zero sample doctors, patients, cases, or reports) with a clean first-time clinician setup screen, **Log Out / New User** switching, and all 10 Radiology & Pathology templates ready immediately.
- On the very first startup, `qwen2.5:3b-instruct` (~1.9 GB) pulls automatically in the background into the persistent `clinscribe_data` volume (and `faster-whisper` caches on first transcription). Check **Settings & AI → AI Model Configuration → Check Health** to confirm both models are ready.

### Local Development (Without Docker)

```bash
# 1. Backend
pip install -r backend/requirements.txt
cd backend
uvicorn app.main:app --reload --port 8000

# 2. Frontend (separate terminal)
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173 (proxied to :8000)
```

---

## 2. 7-Screen MVP Architecture

| # | Screen | Route | Core Capabilities |
|---|--------|-------|-------------------|
| 1 | **Dashboard** | `/` | Database-derived KPIs, Radiology/Pathology workload split, recent cases, pending approvals, audit trail |
| 2 | **Patient Registry** | `/patients` | Search & filters, duplicate-guarded patient registration, integrated Patient Profile, identity-change confirmation, New Case creation |
| 3 | **Reporting Studio** | `/studio` | 3-column workstation: Patient/Exam context + department worklist, MediaRecorder dictation & editable transcript, Radiology/Pathology templates, reusable phrases, per-section `VoiceInput`, live validation |
| 4 | **Report Review** | `/review/:id` | Side-by-side Original Dictation vs Structured Report, source badges (`Manual`, `Dictated`, `Demo Structured`, `AI Structured`, `Clinician Edited`), validation resolution & justification notes |
| 5 | **Approval & Reports** | `/reports` | Pending specialist approval queue with mandatory 4-item checklist & role enforcement, Request Changes, Finalize & Lock, Report Archive, version history, formal revision creation, ReportLab PDF export |
| 6 | **Analytics** | `/analytics` | Strictly database-derived daily volume, department turnaround time, status distribution, modality breakdown, and validation trigger counts |
| 7 | **Settings & AI** | `/settings` | Demo vs Local AI Mode switcher, faster-whisper & Ollama live health checks, diagnostic centre PDF header settings, user management, and audit log |

---

## 3. Dual-Input Voice + Manual System

- **Field-Level Dictation (`VoiceInput`):** Available across clinical history, clinical indication, and every structured report section. Uses explicit activation (never always-on), MediaRecorder with pause/resume/stop/cancel, and append/replace toggle so manual edits are never silently overwritten.
- **Global Voice Navigation Assistant:** Persistent button in the header routed through a controlled backend command parser (`/api/voice/command`). Supports commands like *"Open patient registry"*, *"Search patient 1001"*, *"Open radiology"*, *"Open pathology"*, *"Show pending reports"*, *"Save report"*, and *"Export PDF"*. Sensitive actions (approval, deletion, patient identity changes) are blocked or require explicit manual confirmation.

---

## 4. Demo Mode vs Local AI Mode

| Component | Demo Mode (Default) | Local AI Mode (Optional) |
|-----------|---------------------|--------------------------|
| Speech-to-Text | Clearly labelled simulated sample transcripts | `faster-whisper` (English, Hindi, Telugu) |
| Report Structuring | Deterministic rule-based sentence router (clearly labelled simulated) | Ollama (`qwen2.5:3b-instruct`) with Pydantic JSON schema validation |
| Clinical Validation | Independent deterministic Python engine | Independent deterministic Python engine |

In **Local AI Mode**, if Whisper or Ollama is unavailable, ClinScribe AI surfaces the error transparently and **never** silently substitutes simulated results.

### Enabling Local AI Mode

1. Install [Ollama](https://ollama.com) and pull Qwen2.5 3B Instruct:
   ```bash
   ollama pull qwen2.5:3b-instruct
   ```
2. Install the optional speech-to-text package:
   ```bash
   pip install -r backend/requirements-ai.txt
   ```
3. Start the backend and switch to **Local AI Mode** in **Settings → AI Model Configuration** (using the Admin profile).

---

## 5. Free Public Deployment (Render + Neon PostgreSQL)

1. Create a free PostgreSQL database on [Neon](https://neon.com) and copy its `postgresql://...` connection string.
2. Push this repository to GitHub.
3. On [Render](https://render.com), click **New → Web Service** (or **Blueprint** using `render.yaml`), connect the GitHub repo, and select **Docker** runtime.
4. Set environment variables in Render:
   - `APP_MODE=demo`
   - `ALLOW_MODE_SWITCH=false`
   - `SEED_DEMO_DATA=true`
   - `DATABASE_URL=<your-neon-postgresql-url>`
   - `CORS_ORIGINS=*`
5. Render injects `$PORT` automatically and checks `/api/health`. Do **not** run Whisper/Ollama on Render's free tier.

---

## 6. Running Tests

```bash
# Backend integration tests (health, seed, patients, radiology E2E, pathology synoptic, PDF, voice commands, analytics)
PYTHONPATH=backend pytest backend/tests/test_api.py -v
```

---

## 7. Known Limitations

- **Prototype Authentication:** Uses a header-based role switcher (`X-User-Id`) for demonstration rather than full OAuth/JWT password authentication.
- **Demo Mode Audio:** In Demo Mode, audio capture records locally but returns a clearly labelled synthetic sample transcript rather than running neural speech recognition.
- **No PACS/DICOM Viewer:** Focuses on clinical voice documentation and structured reporting workflows rather than raw DICOM pixel rendering.
