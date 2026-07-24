from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.database.connection import get_db
from backend.database.models import Watchlist, WatchlistItem
from backend.models.schemas import WatchlistOut
from backend.pricing.service import price_service

router = APIRouter(prefix="/watchlist", tags=["watchlist"])


class WatchlistCreate(BaseModel):
    name: str = "Default"


class WatchlistItemCreate(BaseModel):
    ticker: str
    isin: str | None = None
    company_name: str | None = None
    exchange: str = "NSE"
    notes: str | None = None


@router.get("", response_model=list[WatchlistOut])
def list_watchlists(db: Session = Depends(get_db)):
    lists = db.query(Watchlist).all()
    if not lists:
        wl = Watchlist(id=str(uuid.uuid4()), portfolio_id="primary", name="Default")
        db.add(wl)
        db.commit()
        db.refresh(wl)
        lists = [wl]
    result = []
    for wl in lists:
        items_out = []
        for item in wl.items:
            quote = price_service.get_quote(item.ticker, item.exchange, db=db)
            day_pct = None
            ltp = None
            if quote:
                ltp = quote["ltp"]
                prev = quote.get("previous_close")
                if prev:
                    day_pct = ((ltp - prev) / prev) * 100
            items_out.append(
                {
                    "id": item.id,
                    "ticker": item.ticker,
                    "isin": item.isin,
                    "company_name": item.company_name,
                    "exchange": item.exchange,
                    "notes": item.notes,
                    "ltp": ltp,
                    "day_change_percent": day_pct,
                }
            )
        result.append({"id": wl.id, "name": wl.name, "items": items_out})
    return result


@router.post("")
def create_watchlist(payload: WatchlistCreate, db: Session = Depends(get_db)):
    wl = Watchlist(id=str(uuid.uuid4()), portfolio_id="primary", name=payload.name)
    db.add(wl)
    db.commit()
    return {"id": wl.id, "name": wl.name}


@router.post("/{watchlist_id}/items")
def add_item(watchlist_id: str, payload: WatchlistItemCreate, db: Session = Depends(get_db)):
    wl = db.get(Watchlist, watchlist_id)
    if not wl:
        raise HTTPException(404, "Watchlist not found")
    item = WatchlistItem(
        id=str(uuid.uuid4()),
        watchlist_id=watchlist_id,
        ticker=payload.ticker.upper(),
        isin=payload.isin,
        company_name=payload.company_name,
        exchange=payload.exchange.upper(),
        notes=payload.notes,
    )
    db.add(item)
    db.commit()
    return {"id": item.id}


@router.delete("/items/{item_id}")
def delete_item(item_id: str, db: Session = Depends(get_db)):
    item = db.get(WatchlistItem, item_id)
    if not item:
        raise HTTPException(404, "Item not found")
    db.delete(item)
    db.commit()
    return {"ok": True}
