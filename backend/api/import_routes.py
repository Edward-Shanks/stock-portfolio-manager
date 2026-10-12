from __future__ import annotations

import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio, require_admin
from backend.database.connection import get_db
from backend.database.models import ImportLog, MasterStock, User
from backend.models.schemas import ImportPreviewResponse, WatchlistImportPreviewResponse
from backend.services.azure_nse import (
    LOCAL_MASTER_CSV,
    is_azure_configured,
    sync_nse_master_from_azure,
    sync_nse_master_from_local_csv,
)
from backend.services.import_service import import_service

router = APIRouter(prefix="/import", tags=["import"])


@router.get("/master/status")
def master_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    count = db.query(MasterStock).count()
    last = (
        db.query(ImportLog)
        .filter(ImportLog.type == "master")
        .order_by(ImportLog.created_at.desc())
        .first()
    )
    return {
        "configured": is_azure_configured(),
        "count": count,
        "ready": count > 0,
        "local_csv_exists": LOCAL_MASTER_CSV.is_file(),
        "local_csv_path": str(LOCAL_MASTER_CSV),
        "last_import": (
            {
                "filename": last.filename,
                "success_rows": last.success_rows,
                "failed_rows": last.failed_rows,
                "total_rows": last.total_rows,
                "created_at": last.created_at.isoformat() if last.created_at else None,
                "message": last.message,
            }
            if last
            else None
        ),
    }


@router.post("/master/sync")
def sync_master_from_azure(
    force: bool = True,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Pull shared NSE master parquet from Azure into local SQLite (shared by all users)."""
    try:
        return sync_nse_master_from_azure(db, force=force)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/master/sync-local")
def sync_master_from_local(
    force: bool = True,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Reload admin source-of-truth CSV: data/stock_list_database.csv → master_stocks."""
    try:
        return sync_nse_master_from_local_csv(db, force=force)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.get("/master/local-path")
def master_local_path(_: User = Depends(get_current_user)):
    return {
        "path": str(LOCAL_MASTER_CSV),
        "exists": LOCAL_MASTER_CSV.is_file(),
    }


@router.post("/master")
async def import_master(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Optional CSV fallback if Azure sync is unavailable."""
    content = await file.read()
    try:
        result = import_service.import_master(db, content, filename=file.filename)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return result


@router.post("/holdings/preview", response_model=ImportPreviewResponse)
async def preview_holdings(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    content = await file.read()
    try:
        result = import_service.preview_holdings(db, content, portfolio_id=portfolio.id)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return result


@router.post("/holdings")
async def import_holdings(
    file: UploadFile | None = File(None),
    rows_json: str | None = Form(None),
    merge_duplicates: bool = Form(True),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    if rows_json:
        rows = json.loads(rows_json)
        return import_service.commit_holdings(
            db,
            rows,
            portfolio_id=portfolio.id,
            filename="preview-commit",
            merge_duplicates=merge_duplicates,
        )
    if not file:
        raise HTTPException(400, "Provide file or rows_json")
    content = await file.read()
    try:
        preview = import_service.preview_holdings(db, content, portfolio_id=portfolio.id)
        return import_service.commit_holdings(
            db,
            preview["rows"],
            portfolio_id=portfolio.id,
            filename=file.filename,
            merge_duplicates=merge_duplicates,
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/watchlist/preview", response_model=WatchlistImportPreviewResponse)
async def preview_watchlist(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Preview watchlist CSV. Required: Finance Instrument ID, Symbol, Trade Company."""
    portfolio = get_user_portfolio(db, user)
    content = await file.read()
    try:
        return import_service.preview_watchlist(db, content, portfolio_id=portfolio.id)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/watchlist")
async def import_watchlist(
    file: UploadFile | None = File(None),
    rows_json: str | None = Form(None),
    watchlist_id: str | None = Form(None),
    skip_duplicates: bool = Form(True),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    try:
        if rows_json:
            rows = json.loads(rows_json)
            return import_service.commit_watchlist(
                db,
                rows,
                portfolio_id=portfolio.id,
                watchlist_id=watchlist_id,
                filename="preview-commit",
                skip_duplicates=skip_duplicates,
            )
        if not file:
            raise HTTPException(400, "Provide file or rows_json")
        content = await file.read()
        preview = import_service.preview_watchlist(db, content, portfolio_id=portfolio.id)
        return import_service.commit_watchlist(
            db,
            preview["rows"],
            portfolio_id=portfolio.id,
            watchlist_id=watchlist_id,
            filename=file.filename,
            skip_duplicates=skip_duplicates,
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
