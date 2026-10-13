from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import Holding, Recommendation, TradeHistory, User

router = APIRouter(tags=["trades"])


class RecordSellRequest(BaseModel):
    quantity: float = Field(gt=0)
    sell_price: float = Field(gt=0)
    notes: str | None = Field(default=None, max_length=500)


class TradeHistoryOut(BaseModel):
    id: str
    portfolio_id: str
    holding_id: str | None = None
    side: str
    ticker: str
    isin: str | None = None
    company_name: str | None = None
    exchange: str
    quantity: float
    price: float
    avg_buy_price: float | None = None
    invested: float | None = None
    proceeds: float | None = None
    pnl: float | None = None
    notes: str | None = None
    source: str | None = None  # portal | manual
    created_at: str | None = None

    model_config = {"from_attributes": True}


def _trade_out(t: TradeHistory) -> dict:
    src = getattr(t, "source", None)
    if not src:
        # Legacy rows: sells from Holdings dialog → portal; buys → manual
        src = "manual" if (t.side or "").upper() == "BUY" else "portal"
    return {
        "id": t.id,
        "portfolio_id": t.portfolio_id,
        "holding_id": t.holding_id,
        "side": t.side,
        "ticker": t.ticker,
        "isin": t.isin,
        "company_name": t.company_name,
        "exchange": t.exchange,
        "quantity": t.quantity,
        "price": t.price,
        "avg_buy_price": t.avg_buy_price,
        "invested": t.invested,
        "proceeds": t.proceeds,
        "pnl": t.pnl,
        "notes": t.notes,
        "source": src,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }


@router.post("/holdings/{holding_id}/sell")
def record_sell(
    holding_id: str,
    payload: RecordSellRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Record a sell against a holding and append trade history for the ticker."""
    portfolio = get_user_portfolio(db, user)
    h = db.get(Holding, holding_id)
    if not h or h.portfolio_id != portfolio.id:
        raise HTTPException(404, "Holding not found")

    qty = float(payload.quantity)
    if qty > h.quantity + 1e-9:
        raise HTTPException(400, f"Cannot sell more than held quantity ({h.quantity})")

    sell_price = float(payload.sell_price)
    avg = float(h.avg_buy_price)
    invested = round(qty * avg, 4)
    proceeds = round(qty * sell_price, 4)
    pnl = round(proceeds - invested, 4)

    trade = TradeHistory(
        id=str(uuid.uuid4()),
        portfolio_id=portfolio.id,
        holding_id=h.id,
        side="SELL",
        ticker=(h.ticker or "").upper() or "UNKNOWN",
        isin=h.isin,
        company_name=h.company_name,
        exchange=h.exchange or "NSE",
        quantity=qty,
        price=sell_price,
        avg_buy_price=avg,
        invested=invested,
        proceeds=proceeds,
        pnl=pnl,
        notes=(payload.notes or "").strip() or None,
        source="portal",
    )
    db.add(trade)

    remaining = h.quantity - qty
    closed = remaining <= 1e-9
    if closed:
        db.query(Recommendation).filter(Recommendation.holding_id == h.id).delete(
            synchronize_session=False
        )
        db.delete(h)
    else:
        h.quantity = remaining
        h.invested = remaining * avg
        if h.current_price is not None:
            h.current_value = remaining * h.current_price
            h.pnl = h.current_value - h.invested
            h.pnl_percent = (h.pnl / h.invested * 100) if h.invested else 0

    db.commit()
    db.refresh(trade)
    return {
        "ok": True,
        "closed": closed,
        "remaining_qty": 0.0 if closed else remaining,
        "trade": _trade_out(trade),
    }


@router.get("/trades", response_model=list[TradeHistoryOut])
def list_trades(
    ticker: str | None = Query(None, description="Filter by ticker symbol"),
    isin: str | None = Query(None),
    side: str | None = Query(None, description="BUY or SELL"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trade history for the current user's portfolio (used by watchlist stock history)."""
    portfolio = get_user_portfolio(db, user)
    q = db.query(TradeHistory).filter(TradeHistory.portfolio_id == portfolio.id)
    if ticker:
        q = q.filter(TradeHistory.ticker == ticker.strip().upper())
    if isin:
        q = q.filter(TradeHistory.isin == isin.strip().upper())
    if side:
        q = q.filter(TradeHistory.side == side.strip().upper())
    rows = q.order_by(TradeHistory.created_at.desc()).limit(limit).all()
    return [_trade_out(t) for t in rows]
