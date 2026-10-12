from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import User
from backend.services.broker_trades import service as broker_trade_service
from backend.services.master_lookup import search_master

router = APIRouter(prefix="/broker-trades", tags=["broker-trades"])


class ManualMapBody(BaseModel):
    instrument_key: str = Field(min_length=1)
    holding_id: str | None = None
    watchlist_item_id: str | None = None
    symbol: str | None = None
    isin: str | None = None
    stock_name: str | None = None


class MasterMapBody(BaseModel):
    instrument_key: str = Field(min_length=1)
    master_isin: str | None = None
    master_symbol: str | None = None


class CommitBody(BaseModel):
    rows: list[dict]
    filename: str | None = None
    broker_label: str | None = None
    include_non_executed: bool = False


@router.post("/preview")
async def preview_trading_file(
    file: UploadFile = File(...),
    include_non_executed: bool = Form(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    content = await file.read()
    if not content:
        raise HTTPException(400, "Empty file")
    try:
        return broker_trade_service.preview_file(
            db,
            portfolio.id,
            content,
            file.filename,
            include_non_executed=include_non_executed,
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/commit")
async def commit_trading_file(
    payload: CommitBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    if not payload.rows:
        raise HTTPException(400, "No rows to import")
    return broker_trade_service.commit_rows(
        db,
        portfolio.id,
        payload.rows,
        filename=payload.filename,
        broker_label=payload.broker_label,
        include_non_executed=payload.include_non_executed,
    )


@router.post("/commit-upload")
async def commit_trading_upload(
    file: UploadFile = File(...),
    include_non_executed: bool = Form(False),
    broker_label: str | None = Form(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Preview + commit in one step (uses preview rows_json)."""
    portfolio = get_user_portfolio(db, user)
    content = await file.read()
    preview = broker_trade_service.preview_file(
        db,
        portfolio.id,
        content,
        file.filename,
        include_non_executed=include_non_executed,
    )
    if preview.get("errors") and not preview.get("rows_json"):
        raise HTTPException(400, preview["errors"][0].get("error", "Parse failed"))
    return broker_trade_service.commit_rows(
        db,
        portfolio.id,
        preview.get("rows_json") or [],
        filename=file.filename,
        broker_label=broker_label,
        include_non_executed=include_non_executed,
    )


@router.get("/imports")
def list_imports(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return broker_trade_service.list_imports(db, portfolio.id, limit=limit)


@router.get("/instruments")
def list_instruments(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return broker_trade_service.list_instruments(db, portfolio.id)


@router.get("/instruments/{instrument_key}")
def get_instrument(
    instrument_key: str,
    symbol: str | None = Query(
        None, description="Watchlist ticker fallback when ISIN is a BSE scrip code"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    # Keys may contain slashes / special chars — accept URL-encoded
    data = broker_trade_service.get_instrument(
        db, portfolio.id, instrument_key, symbol=symbol
    )
    if not data:
        raise HTTPException(404, "No broker trades for this instrument")
    return data


@router.get("/master/search")
def master_search(
    q: str = Query(..., min_length=1, description="ISIN, symbol, or company name"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Search NSE master database for manual trade-instrument mapping."""
    return search_master(db, q, limit=limit)


@router.post("/map")
def manual_map(
    payload: ManualMapBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return broker_trade_service.save_manual_map(
        db,
        portfolio.id,
        instrument_key=payload.instrument_key,
        holding_id=payload.holding_id,
        watchlist_item_id=payload.watchlist_item_id,
        symbol=payload.symbol,
        isin=payload.isin,
        stock_name=payload.stock_name,
    )


@router.post("/map-to-master")
def map_to_master(
    payload: MasterMapBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Map an unmatched broker-trade instrument to NSE master (ISIN / symbol)."""
    if not payload.master_isin and not payload.master_symbol:
        raise HTTPException(400, "Provide master_isin or master_symbol")
    portfolio = get_user_portfolio(db, user)
    try:
        return broker_trade_service.map_to_master(
            db,
            portfolio.id,
            instrument_key=payload.instrument_key,
            master_isin=payload.master_isin,
            master_symbol=payload.master_symbol,
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
