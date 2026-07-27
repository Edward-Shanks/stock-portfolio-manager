from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import MasterStock, User, Watchlist, WatchlistItem
from backend.models.schemas import WatchlistOut
from backend.pricing.service import price_service

router = APIRouter(prefix="/watchlist", tags=["watchlist"])

MAX_BUCKET_SIZE = 100


class WatchlistCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class WatchlistUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class WatchlistItemCreate(BaseModel):
    ticker: str
    isin: str | None = None
    company_name: str | None = None
    exchange: str = "NSE"
    notes: str | None = None
    alert_buy_price: float | None = None
    alert_sell_price: float | None = None


class WatchlistItemUpdate(BaseModel):
    notes: str | None = None
    alert_buy_price: float | None = None
    alert_sell_price: float | None = None
    company_name: str | None = None


def _owned_watchlist(db: Session, watchlist_id: str, portfolio_id: str) -> Watchlist:
    wl = db.get(Watchlist, watchlist_id)
    if not wl or wl.portfolio_id != portfolio_id:
        raise HTTPException(404, "Bucket not found")
    return wl


def _owned_item(db: Session, item_id: str, portfolio_id: str) -> WatchlistItem:
    item = db.get(WatchlistItem, item_id)
    if not item:
        raise HTTPException(404, "Item not found")
    wl = db.get(Watchlist, item.watchlist_id)
    if not wl or wl.portfolio_id != portfolio_id:
        raise HTTPException(404, "Item not found")
    return item


def _enrich_item(item: WatchlistItem, db: Session, force: bool = False) -> dict:
    analytics = price_service.get_range_analytics(
        item.ticker, item.exchange or "NSE", db=db, force=force
    )
    base = {
        "id": item.id,
        "ticker": item.ticker,
        "isin": item.isin,
        "company_name": item.company_name,
        "exchange": item.exchange,
        "notes": item.notes,
        "alert_buy_price": item.alert_buy_price,
        "alert_sell_price": item.alert_sell_price,
        "ltp": None,
        "day_change_percent": None,
        "day_high": None,
        "day_low": None,
        "high_3m": None,
        "low_3m": None,
        "high_6m": None,
        "low_6m": None,
        "high_1y": None,
        "low_1y": None,
        "high_3y": None,
        "low_3y": None,
        "high_5y": None,
        "low_5y": None,
        "high_all": None,
        "low_all": None,
        "recommended_buy_price": None,
        "recommended_sell_price": None,
        "alert_buy_triggered": False,
        "alert_sell_triggered": False,
    }
    if analytics:
        base.update(
            {
                "ltp": analytics.get("ltp"),
                "day_change_percent": analytics.get("day_change_percent"),
                "day_high": analytics.get("day_high"),
                "day_low": analytics.get("day_low"),
                "high_3m": analytics.get("high_3m"),
                "low_3m": analytics.get("low_3m"),
                "high_6m": analytics.get("high_6m"),
                "low_6m": analytics.get("low_6m"),
                "high_1y": analytics.get("high_1y"),
                "low_1y": analytics.get("low_1y"),
                "high_3y": analytics.get("high_3y"),
                "low_3y": analytics.get("low_3y"),
                "high_5y": analytics.get("high_5y"),
                "low_5y": analytics.get("low_5y"),
                "high_all": analytics.get("high_all"),
                "low_all": analytics.get("low_all"),
                "recommended_buy_price": analytics.get("recommended_buy_price"),
                "recommended_sell_price": analytics.get("recommended_sell_price"),
            }
        )
        ltp = analytics.get("ltp")
        if ltp is not None:
            if item.alert_buy_price is not None and ltp <= item.alert_buy_price:
                base["alert_buy_triggered"] = True
            if item.alert_sell_price is not None and ltp >= item.alert_sell_price:
                base["alert_sell_triggered"] = True
    return base


@router.get("", response_model=list[WatchlistOut])
def list_watchlists(
    enrich: bool = Query(False, description="Fetch live analytics for all items (slow)"),
    force: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    lists = (
        db.query(Watchlist)
        .filter(Watchlist.portfolio_id == portfolio.id)
        .order_by(Watchlist.created_at.asc())
        .all()
    )
    if not lists:
        wl = Watchlist(id=str(uuid.uuid4()), portfolio_id=portfolio.id, name="Default")
        db.add(wl)
        db.commit()
        db.refresh(wl)
        lists = [wl]

    result = []
    for wl in lists:
        items_out = []
        if enrich:
            for item in wl.items:
                items_out.append(_enrich_item(item, db, force=force))
        result.append(
            {
                "id": wl.id,
                "name": wl.name,
                "item_count": len(wl.items),
                "max_items": MAX_BUCKET_SIZE,
                "items": items_out,
            }
        )
    return result


@router.get("/{watchlist_id}", response_model=WatchlistOut)
def get_watchlist(
    watchlist_id: str,
    force: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    wl = _owned_watchlist(db, watchlist_id, portfolio.id)
    items_out = [_enrich_item(item, db, force=force) for item in wl.items]
    return {
        "id": wl.id,
        "name": wl.name,
        "item_count": len(wl.items),
        "max_items": MAX_BUCKET_SIZE,
        "items": items_out,
    }


@router.post("")
def create_watchlist(
    payload: WatchlistCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    name = payload.name.strip()
    if not name:
        raise HTTPException(400, "Bucket name is required")
    existing = (
        db.query(Watchlist)
        .filter(Watchlist.portfolio_id == portfolio.id, Watchlist.name == name)
        .first()
    )
    if existing:
        raise HTTPException(400, "A bucket with this name already exists")
    wl = Watchlist(id=str(uuid.uuid4()), portfolio_id=portfolio.id, name=name)
    db.add(wl)
    db.commit()
    return {"id": wl.id, "name": wl.name, "item_count": 0, "max_items": MAX_BUCKET_SIZE}


@router.patch("/{watchlist_id}")
def rename_watchlist(
    watchlist_id: str,
    payload: WatchlistUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    wl = _owned_watchlist(db, watchlist_id, portfolio.id)
    name = payload.name.strip()
    clash = (
        db.query(Watchlist)
        .filter(
            Watchlist.portfolio_id == portfolio.id,
            Watchlist.name == name,
            Watchlist.id != watchlist_id,
        )
        .first()
    )
    if clash:
        raise HTTPException(400, "A bucket with this name already exists")
    wl.name = name
    db.commit()
    return {"id": wl.id, "name": wl.name}


@router.delete("/{watchlist_id}")
def delete_watchlist(
    watchlist_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    wl = _owned_watchlist(db, watchlist_id, portfolio.id)
    count = db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio.id).count()
    if count <= 1:
        raise HTTPException(400, "At least one watchlist bucket is required")
    db.delete(wl)
    db.commit()
    return {"ok": True}


@router.post("/{watchlist_id}/items")
def add_item(
    watchlist_id: str,
    payload: WatchlistItemCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    wl = _owned_watchlist(db, watchlist_id, portfolio.id)
    if len(wl.items) >= MAX_BUCKET_SIZE:
        raise HTTPException(400, f"Bucket limit reached ({MAX_BUCKET_SIZE} stocks)")

    ticker = payload.ticker.strip().upper()
    if not ticker:
        raise HTTPException(400, "Ticker is required")

    dup = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.watchlist_id == watchlist_id, WatchlistItem.ticker == ticker)
        .first()
    )
    if dup:
        raise HTTPException(400, f"{ticker} is already in this bucket")

    master = db.query(MasterStock).filter(MasterStock.symbol == ticker).first()
    company = payload.company_name or (master.name if master else None)
    isin = payload.isin or (master.isin if master else None)
    exchange = (payload.exchange or (master.exchange if master else "NSE")).upper()

    item = WatchlistItem(
        id=str(uuid.uuid4()),
        watchlist_id=watchlist_id,
        ticker=ticker,
        isin=isin,
        company_name=company,
        exchange=exchange,
        notes=payload.notes,
        alert_buy_price=payload.alert_buy_price,
        alert_sell_price=payload.alert_sell_price,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _enrich_item(item, db)


@router.patch("/items/{item_id}")
def update_item(
    item_id: str,
    payload: WatchlistItemUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    item = _owned_item(db, item_id, portfolio.id)
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    return _enrich_item(item, db)


@router.delete("/items/{item_id}")
def delete_item(
    item_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    item = _owned_item(db, item_id, portfolio.id)
    db.delete(item)
    db.commit()
    return {"ok": True}
