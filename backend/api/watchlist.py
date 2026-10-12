from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import MasterStock, User, Watchlist, WatchlistItem
from backend.models.schemas import WatchlistOut
from backend.pricing.service import price_service
from backend.services.master_lookup import resolve_master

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


class WatchlistItemMove(BaseModel):
    watchlist_id: str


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


def _item_base(item: WatchlistItem) -> dict:
    return {
        "id": item.id,
        "ticker": item.ticker,
        "finance_instrument_id": getattr(item, "finance_instrument_id", None),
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


def _is_real_isin(value: str | None) -> bool:
    if not value:
        return False
    return bool(re.fullmatch(r"IN[A-Z0-9]{10}", value.strip().upper()))


def _heal_watchlist_isin(item: WatchlistItem, db: Session) -> bool:
    """Move BSE/Groww scrip codes out of ``isin``; fill real ISIN via symbol (+ optional isin)."""
    changed = False
    raw_isin = (item.isin or "").strip()
    if raw_isin and not _is_real_isin(raw_isin):
        # Mis-stored Finance Instrument ID / BSE code
        if not getattr(item, "finance_instrument_id", None):
            fid = raw_isin
            if re.fullmatch(r"\d+\.0+", fid):
                fid = fid.split(".", 1)[0]
            item.finance_instrument_id = fid
        item.isin = None
        changed = True

    hit = resolve_master(
        db, isin=item.isin, symbol=item.ticker, prefer_symbol=True
    )
    if not hit:
        return changed
    if item.isin != hit.isin:
        item.isin = hit.isin
        changed = True
    if hit.name and (not item.company_name or item.company_name.strip() in {"", "-"}):
        item.company_name = hit.name
        changed = True
    if hit.exchange and item.exchange != hit.exchange:
        item.exchange = hit.exchange
        changed = True
    return changed


def _apply_analytics(base: dict, item: WatchlistItem, analytics: dict | None) -> dict:
    if not analytics:
        return base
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


def _enrich_item(item: WatchlistItem, db: Session, force: bool = False) -> dict:
    if _heal_watchlist_isin(item, db):
        db.commit()
        db.refresh(item)
    analytics = price_service.get_range_analytics(
        item.ticker,
        item.exchange or "NSE",
        db=db,
        force=force,
        isin=item.isin,
        finance_instrument_id=getattr(item, "finance_instrument_id", None),
    )
    return _apply_analytics(_item_base(item), item, analytics)


def _enrich_items_parallel(
    items: list[WatchlistItem], db: Session, force: bool = False
) -> list[dict]:
    """Bulk-enrich watchlist rows with parallel Yahoo/NSE fetches + SQLite range cache."""
    if not items:
        return []
    healed = False
    for it in items:
        if _heal_watchlist_isin(it, db):
            healed = True
    if healed:
        db.commit()
        for it in items:
            db.refresh(it)
    # (ticker, exchange, optional BSE/FID, optional ISIN) — LTP prefers symbol/ISIN
    pairs = [
        (
            it.ticker,
            it.exchange or "NSE",
            getattr(it, "finance_instrument_id", None),
            it.isin,
        )
        for it in items
    ]
    analytics_map = price_service.get_range_analytics_many(pairs, db=db, force=force)
    out: list[dict] = []
    for it in items:
        key = (it.ticker.upper(), (it.exchange or "NSE").upper())
        out.append(_apply_analytics(_item_base(it), it, analytics_map.get(key)))
    return out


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


@router.get("/search")
def search_watchlists(
    q: str = Query(..., min_length=1, description="Ticker, company name, or ISIN"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Search tickers / company names across all of the user's watchlist buckets."""
    portfolio = get_user_portfolio(db, user)
    needle = q.strip()
    if not needle:
        return []

    like = f"%{needle}%"
    rows = (
        db.query(WatchlistItem)
        .join(Watchlist, WatchlistItem.watchlist_id == Watchlist.id)
        .options(joinedload(WatchlistItem.watchlist))
        .filter(Watchlist.portfolio_id == portfolio.id)
        .filter(
            or_(
                WatchlistItem.ticker.ilike(like),
                WatchlistItem.company_name.ilike(like),
                WatchlistItem.isin.ilike(like),
            )
        )
        .order_by(WatchlistItem.ticker.asc())
        .limit(limit)
        .all()
    )

    return [
        {
            "item_id": item.id,
            "ticker": item.ticker,
            "company_name": item.company_name,
            "isin": item.isin,
            "exchange": item.exchange,
            "watchlist_id": item.watchlist_id,
            "watchlist_name": item.watchlist.name if item.watchlist else None,
        }
        for item in rows
    ]


@router.get("/{watchlist_id}", response_model=WatchlistOut)
def get_watchlist(
    watchlist_id: str,
    force: bool = Query(False),
    enrich: bool = Query(
        True,
        description="If false, return tickers instantly without live analytics (fast shell)",
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    wl = _owned_watchlist(db, watchlist_id, portfolio.id)
    items = list(wl.items)
    if enrich:
        items_out = _enrich_items_parallel(items, db, force=force)
    else:
        items_out = [_item_base(item) for item in items]
    return {
        "id": wl.id,
        "name": wl.name,
        "item_count": len(items),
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


@router.post("/items/{item_id}/move")
def move_item(
    item_id: str,
    payload: WatchlistItemMove,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Move a stock from its current bucket to another owned bucket."""
    portfolio = get_user_portfolio(db, user)
    item = _owned_item(db, item_id, portfolio.id)
    target = _owned_watchlist(db, payload.watchlist_id, portfolio.id)

    if target.id == item.watchlist_id:
        return _enrich_item(item, db)

    target_count = (
        db.query(WatchlistItem).filter(WatchlistItem.watchlist_id == target.id).count()
    )
    if target_count >= MAX_BUCKET_SIZE:
        raise HTTPException(400, f"Target bucket is full ({MAX_BUCKET_SIZE}/{MAX_BUCKET_SIZE})")

    dup = (
        db.query(WatchlistItem)
        .filter(
            WatchlistItem.watchlist_id == target.id,
            WatchlistItem.ticker == item.ticker,
        )
        .first()
    )
    if dup:
        raise HTTPException(400, f"{item.ticker} is already in '{target.name}'")

    item.watchlist_id = target.id
    db.commit()
    db.refresh(item)
    return _enrich_item(item, db)


@router.delete("/items/{item_id}")
def delete_item(
    item_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Remove a watchlist stock. Idempotent if already deleted (avoids double-click 404)."""
    portfolio = get_user_portfolio(db, user)
    item = db.get(WatchlistItem, item_id)
    if not item:
        return {"ok": True, "already_deleted": True}
    wl = db.get(Watchlist, item.watchlist_id)
    if not wl or wl.portfolio_id != portfolio.id:
        raise HTTPException(404, "Item not found")
    db.delete(item)
    db.commit()
    return {"ok": True}
