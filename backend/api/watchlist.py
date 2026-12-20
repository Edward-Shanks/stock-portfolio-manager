from __future__ import annotations

import re
import threading
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import MasterStock, User, Watchlist, WatchlistAlert, WatchlistItem, utcnow
from backend.models.schemas import WatchlistOut
from backend.pricing.service import price_service
from backend.services.master_lookup import resolve_master

router = APIRouter(prefix="/watchlist", tags=["watchlist"])

MAX_BUCKET_SIZE = 100
MAX_ALERTS_PER_SIDE = 5

_bulk_add_guard = threading.Lock()
_bulk_add_locks: dict[str, threading.Lock] = {}


def _bulk_add_lock(portfolio_id: str) -> threading.Lock:
    with _bulk_add_guard:
        lock = _bulk_add_locks.get(portfolio_id)
        if lock is None:
            lock = threading.Lock()
            _bulk_add_locks[portfolio_id] = lock
        return lock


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


class BulkWatchlistItem(BaseModel):
    ticker: str
    bucket: str


class BulkWatchlistAdd(BaseModel):
    items: list[BulkWatchlistItem] = Field(min_length=1, max_length=500)


class AlertCreate(BaseModel):
    side: str = Field(description="BUY or SELL")
    price: float = Field(gt=0)
    label: str | None = Field(default=None, max_length=40)


class AlertUpdate(BaseModel):
    price: float | None = Field(default=None, gt=0)
    label: str | None = Field(default=None, max_length=40)
    status: str | None = Field(default=None, description="active | triggered | dismissed")


def _alert_out(alert: WatchlistAlert) -> dict:
    return {
        "id": alert.id,
        "watchlist_item_id": alert.watchlist_item_id,
        "side": (alert.side or "").upper(),
        "price": alert.price,
        "label": alert.label,
        "status": alert.status or "active",
        "triggered_at": alert.triggered_at.isoformat() if alert.triggered_at else None,
        "dismissed_at": alert.dismissed_at.isoformat() if alert.dismissed_at else None,
        "created_at": alert.created_at.isoformat() if alert.created_at else None,
    }


def _alive_alerts(item: WatchlistItem) -> list[WatchlistAlert]:
    return [a for a in (item.alerts or []) if (a.status or "") != "dismissed"]


def _sync_primary_alert_prices(item: WatchlistItem) -> None:
    """Keep legacy alert_* columns in sync with multi-level alerts for table display."""
    buys = [a for a in _alive_alerts(item) if (a.side or "").upper() == "BUY"]
    sells = [a for a in _alive_alerts(item) if (a.side or "").upper() == "SELL"]

    def pick_buy(xs: list[WatchlistAlert]) -> float | None:
        if not xs:
            return None
        trig = [a for a in xs if a.status == "triggered"]
        pool = trig or xs
        return max(pool, key=lambda a: a.price).price

    def pick_sell(xs: list[WatchlistAlert]) -> float | None:
        if not xs:
            return None
        trig = [a for a in xs if a.status == "triggered"]
        pool = trig or xs
        return min(pool, key=lambda a: a.price).price

    item.alert_buy_price = pick_buy(buys)
    item.alert_sell_price = pick_sell(sells)


def _evaluate_alerts(item: WatchlistItem, ltp: float | None) -> bool:
    """Sticky trigger: active → triggered when LTP crosses; does not auto-clear."""
    if ltp is None:
        return False
    changed = False
    for alert in item.alerts or []:
        if (alert.status or "") != "active":
            continue
        side = (alert.side or "").upper()
        hit = (side == "BUY" and ltp <= alert.price) or (side == "SELL" and ltp >= alert.price)
        if hit:
            alert.status = "triggered"
            alert.triggered_at = utcnow()
            changed = True
    if changed:
        _sync_primary_alert_prices(item)
    return changed


def _set_legacy_side_alert(
    db: Session, item: WatchlistItem, side: str, price: float | None
) -> None:
    """Map single-field alert_buy/sell patches onto multi-level alerts."""
    side = side.upper()
    alive = [a for a in _alive_alerts(item) if (a.side or "").upper() == side]
    if price is None:
        for a in alive:
            a.status = "dismissed"
            a.dismissed_at = utcnow()
    elif len(alive) == 0:
        db.add(
            WatchlistAlert(
                id=str(uuid.uuid4()),
                watchlist_item_id=item.id,
                side=side,
                price=float(price),
                status="active",
            )
        )
    elif len(alive) == 1:
        alive[0].price = float(price)
        alive[0].status = "active"
        alive[0].triggered_at = None
        alive[0].dismissed_at = None
    else:
        primary = item.alert_buy_price if side == "BUY" else item.alert_sell_price
        match = next((a for a in alive if primary is not None and a.price == primary), alive[0])
        match.price = float(price)
        match.status = "active"
        match.triggered_at = None
        match.dismissed_at = None
    db.flush()
    db.refresh(item)
    _sync_primary_alert_prices(item)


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
    alerts = [_alert_out(a) for a in _alive_alerts(item)]
    buy_triggered = any(
        a["side"] == "BUY" and a["status"] == "triggered" for a in alerts
    )
    sell_triggered = any(
        a["side"] == "SELL" and a["status"] == "triggered" for a in alerts
    )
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
        "alert_buy_triggered": buy_triggered,
        "alert_sell_triggered": sell_triggered,
        "alerts": alerts,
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
    # Prefer multi-level sticky status; fall back to legacy single-price compare
    buy_triggered = any(
        (a.side or "").upper() == "BUY" and (a.status or "") == "triggered"
        for a in _alive_alerts(item)
    )
    sell_triggered = any(
        (a.side or "").upper() == "SELL" and (a.status or "") == "triggered"
        for a in _alive_alerts(item)
    )
    if ltp is not None and not buy_triggered and item.alert_buy_price is not None:
        buy_triggered = ltp <= item.alert_buy_price
    if ltp is not None and not sell_triggered and item.alert_sell_price is not None:
        sell_triggered = ltp >= item.alert_sell_price
    base["alert_buy_triggered"] = buy_triggered
    base["alert_sell_triggered"] = sell_triggered
    base["alerts"] = [_alert_out(a) for a in _alive_alerts(item)]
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
    ltp = (analytics or {}).get("ltp")
    if _evaluate_alerts(item, ltp):
        db.commit()
        db.refresh(item)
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
    alert_changed = False
    for it in items:
        key = (it.ticker.upper(), (it.exchange or "NSE").upper())
        ltp = (analytics_map.get(key) or {}).get("ltp")
        if _evaluate_alerts(it, ltp):
            alert_changed = True
    if alert_changed:
        db.commit()
        for it in items:
            db.refresh(it)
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


@router.post("/bulk-add")
def bulk_add_watchlist_items(
    payload: BulkWatchlistAdd,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Add missing holdings tickers to named buckets. Never moves or deletes existing items."""
    portfolio = get_user_portfolio(db, user)
    with _bulk_add_lock(portfolio.id):
        return _bulk_add_locked(payload, db, portfolio)


def _bulk_add_locked(payload: BulkWatchlistAdd, db: Session, portfolio) -> dict:
    from backend.database.models import Holding

    db.expire_all()
    buckets = (
        db.query(Watchlist)
        .filter(Watchlist.portfolio_id == portfolio.id)
        .all()
    )
    by_name = {wl.name.strip().lower(): wl for wl in buckets}

    unknown = sorted(
        {
            item.bucket.strip()
            for item in payload.items
            if item.bucket.strip() and item.bucket.strip().lower() not in by_name
        }
    )
    if unknown:
        raise HTTPException(400, f"Unknown bucket: {', '.join(unknown)}")

    holding_tickers = {
        (h.ticker or "").strip().upper()
        for h in db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all()
        if (h.ticker or "").strip()
    }

    existing_rows = (
        db.query(WatchlistItem, Watchlist)
        .join(Watchlist, WatchlistItem.watchlist_id == Watchlist.id)
        .filter(Watchlist.portfolio_id == portfolio.id)
        .all()
    )
    existing: dict[str, str] = {}
    counts: dict[str, int] = {wl.id: 0 for wl in buckets}
    for item, wl in existing_rows:
        existing[item.ticker.strip().upper()] = wl.name
        counts[wl.id] = counts.get(wl.id, 0) + 1

    added = 0
    skipped: list[dict[str, str]] = []
    seen: set[str] = set()

    for raw in payload.items:
        ticker = (raw.ticker or "").strip().upper()
        bucket_name = (raw.bucket or "").strip()
        if not ticker or not re.fullmatch(r"[A-Z0-9&.\-]+", ticker):
            skipped.append({"ticker": ticker or raw.ticker, "bucket": bucket_name, "reason": "invalid_ticker"})
            continue
        if ticker not in holding_tickers:
            skipped.append({"ticker": ticker, "bucket": bucket_name, "reason": "not_in_holdings"})
            continue
        if ticker in seen:
            skipped.append({"ticker": ticker, "bucket": bucket_name, "reason": "duplicate_in_request"})
            continue
        seen.add(ticker)
        if ticker in existing:
            skipped.append(
                {
                    "ticker": ticker,
                    "bucket": existing[ticker],
                    "reason": "already_in_watchlist",
                }
            )
            continue
        wl = by_name.get(bucket_name.lower())
        if wl is None:
            raise HTTPException(400, "Bucket name is required")
        if counts.get(wl.id, 0) >= MAX_BUCKET_SIZE:
            skipped.append({"ticker": ticker, "bucket": wl.name, "reason": "bucket_full"})
            continue

        holding = (
            db.query(Holding)
            .filter(
                Holding.portfolio_id == portfolio.id,
                func.upper(Holding.ticker) == ticker,
            )
            .first()
        )
        master = db.query(MasterStock).filter(MasterStock.symbol == ticker).first()
        item = WatchlistItem(
            id=str(uuid.uuid4()),
            watchlist_id=wl.id,
            ticker=ticker,
            isin=(holding.isin if holding else None) or (master.isin if master else None),
            company_name=(holding.company_name if holding else None) or (master.name if master else None),
            exchange=((holding.exchange if holding else None) or (master.exchange if master else "NSE") or "NSE").upper(),
        )
        db.add(item)
        db.flush()
        counts[wl.id] = counts.get(wl.id, 0) + 1
        existing[ticker] = wl.name
        added += 1

    db.commit()
    return {"added": added, "skipped": skipped}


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


@router.get("/alerts/triggered")
def list_triggered_alerts(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Fired buy/sell alerts across all buckets (for header inbox)."""
    portfolio = get_user_portfolio(db, user)
    rows = (
        db.query(WatchlistAlert)
        .join(WatchlistItem, WatchlistAlert.watchlist_item_id == WatchlistItem.id)
        .join(Watchlist, WatchlistItem.watchlist_id == Watchlist.id)
        .options(
            joinedload(WatchlistAlert.item).joinedload(WatchlistItem.watchlist),
        )
        .filter(Watchlist.portfolio_id == portfolio.id)
        .filter(WatchlistAlert.status == "triggered")
        .order_by(WatchlistAlert.triggered_at.desc())
        .all()
    )
    out = []
    for alert in rows:
        item = alert.item
        wl = item.watchlist if item else None
        out.append(
            {
                **_alert_out(alert),
                "ticker": item.ticker if item else None,
                "company_name": item.company_name if item else None,
                "watchlist_id": item.watchlist_id if item else None,
                "watchlist_name": wl.name if wl else None,
                "ltp": None,
            }
        )
    # Attach LTPs lightly for actionable inbox
    if out:
        pairs = []
        for alert in rows:
            item = alert.item
            if not item:
                continue
            pairs.append(
                (
                    item.ticker,
                    item.exchange or "NSE",
                    getattr(item, "finance_instrument_id", None),
                    item.isin,
                )
            )
        # Unique pairs
        seen: set[tuple] = set()
        uniq = []
        for p in pairs:
            key = (p[0].upper(), (p[1] or "NSE").upper())
            if key in seen:
                continue
            seen.add(key)
            uniq.append(p)
        analytics_map = price_service.get_range_analytics_many(uniq, db=db, force=False)
        for row, alert in zip(out, rows):
            item = alert.item
            if not item:
                continue
            key = (item.ticker.upper(), (item.exchange or "NSE").upper())
            row["ltp"] = (analytics_map.get(key) or {}).get("ltp")
    return out


@router.post("/items/{item_id}/alerts")
def create_alert(
    item_id: str,
    payload: AlertCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    item = _owned_item(db, item_id, portfolio.id)
    side = payload.side.strip().upper()
    if side not in {"BUY", "SELL"}:
        raise HTTPException(400, "side must be BUY or SELL")
    alive = [a for a in _alive_alerts(item) if (a.side or "").upper() == side]
    if len(alive) >= MAX_ALERTS_PER_SIDE:
        raise HTTPException(400, f"Max {MAX_ALERTS_PER_SIDE} {side.lower()} alerts per stock")
    if any(abs(a.price - payload.price) < 1e-6 for a in alive):
        raise HTTPException(400, "An alert already exists at this price")

    alert = WatchlistAlert(
        id=str(uuid.uuid4()),
        watchlist_item_id=item.id,
        side=side,
        price=float(payload.price),
        label=(payload.label or "").strip() or None,
        status="active",
    )
    db.add(alert)
    db.flush()
    db.refresh(item)
    _sync_primary_alert_prices(item)
    # Immediate evaluate if we have cached LTP
    analytics = price_service.get_range_analytics(
        item.ticker,
        item.exchange or "NSE",
        db=db,
        force=False,
        isin=item.isin,
        finance_instrument_id=getattr(item, "finance_instrument_id", None),
    )
    _evaluate_alerts(item, (analytics or {}).get("ltp"))
    db.commit()
    db.refresh(alert)
    return _alert_out(alert)


@router.patch("/alerts/{alert_id}")
def update_alert(
    alert_id: str,
    payload: AlertUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    alert = db.get(WatchlistAlert, alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")
    item = _owned_item(db, alert.watchlist_item_id, portfolio.id)
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        status = str(data["status"]).strip().lower()
        if status not in {"active", "triggered", "dismissed"}:
            raise HTTPException(400, "Invalid status")
        alert.status = status
        if status == "dismissed":
            alert.dismissed_at = utcnow()
        elif status == "active":
            alert.triggered_at = None
            alert.dismissed_at = None
        elif status == "triggered" and not alert.triggered_at:
            alert.triggered_at = utcnow()
    if "price" in data and data["price"] is not None:
        alert.price = float(data["price"])
        if alert.status == "triggered":
            # Editing price re-arms
            alert.status = "active"
            alert.triggered_at = None
    if "label" in data:
        label = data["label"]
        alert.label = (label or "").strip() or None
    db.flush()
    db.refresh(item)
    _sync_primary_alert_prices(item)
    db.commit()
    db.refresh(alert)
    return _alert_out(alert)


@router.delete("/alerts/{alert_id}")
def delete_alert(
    alert_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    alert = db.get(WatchlistAlert, alert_id)
    if not alert:
        return {"ok": True, "already_deleted": True}
    item = _owned_item(db, alert.watchlist_item_id, portfolio.id)
    db.delete(alert)
    db.flush()
    db.refresh(item)
    _sync_primary_alert_prices(item)
    db.commit()
    return {"ok": True}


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
        alert_buy_price=None,
        alert_sell_price=None,
    )
    db.add(item)
    db.flush()
    if payload.alert_buy_price is not None:
        _set_legacy_side_alert(db, item, "BUY", payload.alert_buy_price)
    if payload.alert_sell_price is not None:
        _set_legacy_side_alert(db, item, "SELL", payload.alert_sell_price)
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
    buy = data.pop("alert_buy_price", ...)
    sell = data.pop("alert_sell_price", ...)
    for k, v in data.items():
        setattr(item, k, v)
    if buy is not ...:
        _set_legacy_side_alert(db, item, "BUY", buy)
    if sell is not ...:
        _set_legacy_side_alert(db, item, "SELL", sell)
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
