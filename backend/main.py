from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

# Allow `uvicorn backend.main:app` from project root
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv(ROOT / ".env")

from backend.api import (
    auth,
    holdings,
    import_routes,
    market,
    portfolio,
    prices,
    recommendations,
    research,
    settings_reports,
    watchlist,
)
from backend.database.connection import SessionLocal, init_db
from backend.services.azure_nse import ensure_nse_master

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("stock_watcher")


def _cors_origins() -> list[str]:
    explicit = os.getenv("FRONTEND_ORIGIN", "").strip()
    port = os.getenv("FRONTEND_PORT", "3005").strip() or "3005"
    origins = [
        f"http://localhost:{port}",
        f"http://127.0.0.1:{port}",
    ]
    if explicit and explicit not in origins:
        origins.append(explicit)
    return origins


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        ensure_nse_master(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Stock Watcher API",
    description="Local-first Indian equity portfolio decision support",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(holdings.router)
app.include_router(import_routes.router)
app.include_router(prices.router)
app.include_router(recommendations.router)
app.include_router(portfolio.router)
app.include_router(settings_reports.router)
app.include_router(watchlist.router)
app.include_router(research.router)
app.include_router(market.router)


@app.get("/health")
def health():
    return {"status": "ok"}
