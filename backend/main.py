from __future__ import annotations

import sys
from pathlib import Path

# Allow `uvicorn backend.main:app` from project root
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api import (
    holdings,
    import_routes,
    portfolio,
    prices,
    recommendations,
    settings_reports,
    watchlist,
)
from backend.database.connection import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Stock Watcher API",
    description="Local-first Indian equity portfolio decision support",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(holdings.router)
app.include_router(import_routes.router)
app.include_router(prices.router)
app.include_router(recommendations.router)
app.include_router(portfolio.router)
app.include_router(settings_reports.router)
app.include_router(watchlist.router)


@app.get("/health")
def health():
    return {"status": "ok"}
