"""Serve the local demonstration UI and API from one origin.

Run from backend/: python -m uvicorn app.web:app --host 127.0.0.1 --port 8010
"""

from pathlib import Path

from fastapi.staticfiles import StaticFiles

from app.main import app


frontend = Path(__file__).resolve().parents[2] / "frontend"
app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
