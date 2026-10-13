from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import Holding, TradeHistory, User
from backend.models.schemas import HoldingCreate, HoldingOut, HoldingUpdate
from backend.services.master_lookup import is_real_isin, resolve_master
from backend.services.portfolio_service import portfolio_service

router = APIRouter(prefix="/holdings", tags=["holdings"])


def _record_manual_buy(
    db: Session,
    *,
    portfolio_id: str,
    holding: Holding,
    quantity: float,
    price: float,
    note: str | None = None,
) -> TradeHistory:
    """Append a BUY to trade_history so Watchlist Trade Ledger includes Holdings entries."""
    qty = float(quantity)
    px = float(price)
    trade = TradeHistory(
        id=str(uuid.uuid4()),
        portfolio_id=portfolio_id,
        holding_id=holding.id,
        side="BUY",
        ticker=(holding.ticker or "").upper() or "UNKNOWN",
        isin=holding.isin,
        company_name=holding.company_name,
        exchange=holding.exchange or "NSE",
        quantity=qty,
        price=px,
        avg_buy_price=px,
        invested=round(qty * px, 4),
        proceeds=None,
        pnl=None,
        notes=(note or "Manual holding entry").strip() or "Manual holding entry",
        source="manual",
    )
    db.add(trade)
    return trade


def _owned_holding(db: Session, holding_id: str, portfolio_id: str) -> Holding:
    h = db.get(Holding, holding_id)
    if not h or h.portfolio_id != portfolio_id:
        raise HTTPException(404, "Holding not found")
    return h


@router.get("", response_model=list[HoldingOut])
def list_holdings(
    q: str | None = None,
    status: str | None = None,
    sector: str | None = None,
    exchange: str | None = None,
    asset_type: str | None = None,
    needs_review: bool | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    query = db.query(Holding).filter(Holding.portfolio_id == portfolio.id)
    if status:
        query = query.filter(Holding.status == status.upper())
    if sector:
        query = query.filter(Holding.sector == sector)
    if exchange:
        query = query.filter(Holding.exchange == exchange.upper())
    if asset_type:
        query = query.filter(Holding.asset_type == asset_type.upper())
    if needs_review:
        query = query.filter(
            (Holding.needs_confirmation == True) | (Holding.status.in_(["REVIEW", "UNAVAILABLE"]))  # noqa: E712
        )
    holdings = query.order_by(Holding.ticker.asc()).all()
    if q:
        ql = q.lower()
        holdings = [
            h
            for h in holdings
            if ql in (h.ticker or "").lower()
            or ql in (h.company_name or "").lower()
            or ql in (h.isin or "").lower()
            or ql in (h.sector or "").lower()
            or ql in (h.exchange or "").lower()
            or ql in (h.notes or "").lower()
        ]
    return holdings


@router.get("/{holding_id}", response_model=HoldingOut)
def get_holding(
    holding_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return _owned_holding(db, holding_id, portfolio.id)


@router.patch("/{holding_id}", response_model=HoldingOut)
def update_holding(
    holding_id: str,
    payload: HoldingUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    h = _owned_holding(db, holding_id, portfolio.id)
    data = payload.model_dump(exclude_unset=True)
    prev_qty = float(h.quantity or 0)
    for k, v in data.items():
        setattr(h, k, v)
    if "quantity" in data or "avg_buy_price" in data:
        h.invested = h.quantity * h.avg_buy_price
        if h.current_price:
            h.current_value = h.quantity * h.current_price
            h.pnl = h.current_value - h.invested
            h.pnl_percent = (h.pnl / h.invested * 100) if h.invested else 0
        # Qty increase via edit → treat as manual buy of the delta
        new_qty = float(h.quantity or 0)
        delta = new_qty - prev_qty
        if delta > 1e-9 and "quantity" in data:
            _record_manual_buy(
                db,
                portfolio_id=portfolio.id,
                holding=h,
                quantity=delta,
                price=float(h.avg_buy_price or 0) or 0.01,
                note="Manual holding entry (qty edit)",
            )
    db.commit()
    db.refresh(h)
    return h


@router.delete("/{holding_id}")
def delete_holding(
    holding_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    h = _owned_holding(db, holding_id, portfolio.id)
    db.delete(h)
    db.commit()
    return {"ok": True}


@router.post("", response_model=HoldingOut)
def create_holding(
    payload: HoldingCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Manual add: Symbol → master ISIN/company; qty + avg buy → invested; then LTP/P&L refresh."""
    portfolio = get_user_portfolio(db, user)
    ticker = (payload.ticker or "").strip().upper()
    qty = float(payload.quantity)
    avg = float(payload.avg_buy_price)
    if not ticker:
        raise HTTPException(400, "Symbol is required")
    if qty <= 0 or avg <= 0:
        raise HTTPException(400, "Quantity and average buy price must be positive")

    isin = payload.isin.strip().upper() if payload.isin and is_real_isin(payload.isin) else None
    hit = resolve_master(db, isin=isin, symbol=ticker, prefer_symbol=True)
    company = (payload.company_name or "").strip() or None
    exchange = (payload.exchange or "NSE").strip().upper() or "NSE"
    sector = (payload.sector or "").strip() or None
    if hit:
        ticker = hit.symbol
        isin = hit.isin
        company = hit.name or company
        exchange = hit.exchange or exchange
        sector = sector or hit.sector

    # Merge into existing position (same ISIN or ticker) with weighted average cost
    existing = None
    if isin:
        existing = (
            db.query(Holding)
            .filter(Holding.portfolio_id == portfolio.id, Holding.isin == isin)
            .first()
        )
    if existing is None:
        existing = (
            db.query(Holding)
            .filter(Holding.portfolio_id == portfolio.id, Holding.ticker == ticker)
            .first()
        )

    if existing:
        new_qty = existing.quantity + qty
        new_invested = existing.invested + (qty * avg)
        existing.quantity = new_qty
        existing.avg_buy_price = new_invested / new_qty if new_qty else avg
        existing.invested = new_invested
        if isin:
            existing.isin = isin
        if company:
            existing.company_name = company
        if sector:
            existing.sector = sector
        existing.exchange = exchange
        if payload.notes:
            existing.notes = (
                f"{existing.notes} · {payload.notes}".strip(" ·")
                if existing.notes
                else payload.notes
            )
        _record_manual_buy(
            db,
            portfolio_id=portfolio.id,
            holding=existing,
            quantity=qty,
            price=avg,
            note=payload.notes or "Manual holding entry (added qty)",
        )
        db.commit()
        db.refresh(existing)
        portfolio_service.refresh_prices_and_recs(
            db, force=True, portfolio_id=portfolio.id, settings_id=user.id
        )
        db.refresh(existing)
        return existing

    h = Holding(
        id=str(uuid.uuid4()),
        portfolio_id=portfolio.id,
        ticker=ticker,
        isin=isin,
        company_name=company,
        exchange=exchange,
        quantity=qty,
        avg_buy_price=avg,
        invested=qty * avg,
        sector=sector,
        notes=payload.notes,
        status="REVIEW",
    )
    db.add(h)
    db.flush()
    _record_manual_buy(
        db,
        portfolio_id=portfolio.id,
        holding=h,
        quantity=qty,
        price=avg,
        note=payload.notes or "Manual holding entry",
    )
    db.commit()
    db.refresh(h)
    portfolio_service.refresh_prices_and_recs(
        db, force=True, portfolio_id=portfolio.id, settings_id=user.id
    )
    db.refresh(h)
    return h
