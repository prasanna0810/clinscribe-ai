"""FastAPI entry point. Serves both /api/* and the built React SPA."""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .database import SessionLocal, init_db
from .routers import admin, ai, analytics, cases, patients, reports
from .seed import seed_core_data, seed_demo_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    init_db()
    with SessionLocal() as db:
        seed_core_data(db)
        if settings.seed_demo_data:
            seed_demo_data(db)
    yield


app = FastAPI(title="ClinScribe AI", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (patients.router, cases.router, reports.router, analytics.router, ai.router, admin.router):
    app.include_router(router)


# Serve built React static files when present (Docker / Render single-container deployment)
static_dir = Path(settings.static_dir)
assets_dir = static_dir / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def spa_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(404, "Not found")
    index = static_dir / "index.html"
    if not index.exists():
        return {"app": settings.app_name, "message": "API is running. Build frontend into backend/static to serve UI."}
    candidate = static_dir / full_path
    if full_path and candidate.is_file() and static_dir.resolve() in candidate.resolve().parents:
        return FileResponse(str(candidate))
    return FileResponse(str(index))
