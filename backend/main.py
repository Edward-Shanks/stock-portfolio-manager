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
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

load_dotenv(ROOT / ".env")

from backend.api import (
    auth,
    broker_trades,
    holdings,
    import_routes,
    market,
    portfolio,
    prices,
    recommendations,
    research,
    settings_reports,
    trades,
    users_config,
    watchlist,
)
from backend.database.connection import SessionLocal, init_db
from backend.services.azure_nse import ensure_nse_master
from backend.services.users_yaml_service import resolve_users_yaml_path, sync_users_yaml_file

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("stock_watcher")


def _cors_origins() -> list[str]:
    explicit = os.getenv("FRONTEND_ORIGIN", "").strip()
    port = os.getenv("FRONTEND_PORT", "3005").strip() or "3005"
    backend_port = os.getenv("BACKEND_PORT", "8005").strip() or "8005"
    ports = {port, backend_port, "3000", "3005", "5500", "8000", "8005"}
    origins: list[str] = []
    for p in ports:
        origins.extend([f"http://localhost:{p}", f"http://127.0.0.1:{p}"])
    if explicit and explicit not in origins:
        origins.append(explicit)
    return origins


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        ensure_nse_master(db)
        if os.getenv("STOCK_WATCHER_AUTO_SYNC_USERS", "").lower() in ("1", "true", "yes"):
            yaml_path = resolve_users_yaml_path()
            if yaml_path.is_file():
                logger.info("Auto-syncing users from %s", yaml_path)
                sync_users_yaml_file(db)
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
app.include_router(users_config.router)
app.include_router(holdings.router)
app.include_router(trades.router)
app.include_router(broker_trades.router)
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


# Serve HTML portal static assets & pages
ASSETS_DIR = ROOT / "assets"
PAGES_DIR = ROOT / "pages"
if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
if PAGES_DIR.is_dir():
    app.mount("/pages", StaticFiles(directory=str(PAGES_DIR), html=True), name="pages")


@app.get("/")
def serve_home():
    index_file = ROOT / "index.html"
    if index_file.is_file():
        return FileResponse(str(index_file))
    return {"status": "ok", "message": "Stock Watcher API"}


# Friendly redirects from old Next.js routes to HTML pages
@app.get("/login")
def _redir_login():
    return RedirectResponse("/pages/login.html")


@app.get("/register")
def _redir_register():
    return RedirectResponse("/pages/register.html")


@app.get("/portfolio")
def _redir_portfolio():
    return RedirectResponse("/")


@app.get("/import")
def _redir_import():
    return RedirectResponse("/pages/reports-import.html")


@app.get("/screener")
def _redir_screener():
    return RedirectResponse("/pages/trade-lab.html?stage=discover")


@app.get("/swing")
def _redir_swing():
    return RedirectResponse("/pages/trade-lab.html?stage=plan")


@app.get("/stock/{ticker}")
def _redir_stock(ticker: str):
    return RedirectResponse(f"/pages/stock.html?ticker={ticker}")


for _route, _page in [
    ("/holdings", "/pages/holdings.html"),
    ("/recommendations", "/pages/recommendations.html"),
    ("/trade-lab", "/pages/trade-lab.html"),
    ("/watchlist", "/pages/watchlist.html"),
    ("/reports", "/pages/reports.html"),
    ("/reports/import", "/pages/reports-import.html"),
    ("/reports/export", "/pages/reports-export.html"),
    ("/reports/history", "/pages/reports-history.html"),
    ("/settings", "/pages/settings.html"),
]:
    app.add_api_route(_route, lambda p=_page: RedirectResponse(p), methods=["GET"])
