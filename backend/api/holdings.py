from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.database.connection import get_db
from backend.database.models import Holding
from backend.models.schemas import HoldingOut, HoldingUpdate
from backend.services.portfolio_service import portfolio_service

router = APIRouter(prefix="/holdings", tags=["holdings"])


@router.get("", response_model=list[HoldingOut])
def list_holdings(
    q: str | None = None,
    status: str | None = None,
    sector: str | None = None,
    exchange: str | None = None,
    asset_type: str | None = None,
    needs_review: bool | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Holding)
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
def get_holding(holding_id: str, db: Session = Depends(get_db)):
    h = db.get(Holding, holding_id)
    if not h:
        raise HTTPException(404, "Holding not found")
    return h


@router.patch("/{holding_id}", response_model=HoldingOut)
def update_holding(holding_id: str, payload: HoldingUpdate, db: Session = Depends(get_db)):
    h = db.get(Holding, holding_id)
    if not h:
        raise HTTPException(404, "Holding not found")
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(h, k, v)
    if "quantity" in data or "avg_buy_price" in data:
        h.invested = h.quantity * h.avg_buy_price
        if h.current_price:
            h.current_value = h.quantity * h.current_price
            h.pnl = h.current_value - h.invested
            h.pnl_percent = (h.pnl / h.invested * 100) if h.invested else 0
    db.commit()
    db.refresh(h)
    return h


@router.delete("/{holding_id}")
def delete_holding(holding_id: str, db: Session = Depends(get_db)):
    h = db.get(Holding, holding_id)
    if not h:
        raise HTTPException(404, "Holding not found")
    db.delete(h)
    db.commit()
    return {"ok": True}


@router.post("", response_model=HoldingOut)
def create_holding(
    ticker: str = Query(...),
    quantity: float = Query(...),
    avg_buy_price: float = Query(...),
    isin: str | None = None,
    exchange: str = "NSE",
    company_name: str | None = None,
    sector: str | None = None,
    notes: str | None = None,
    db: Session = Depends(get_db),
):
    h = Holding(
        id=str(uuid.uuid4()),
        portfolio_id="primary",
        ticker=ticker.upper(),
        isin=isin,
        company_name=company_name,
        exchange=exchange.upper(),
        quantity=quantity,
        avg_buy_price=avg_buy_price,
        invested=quantity * avg_buy_price,
        sector=sector,
        notes=notes,
        status="REVIEW",
    )
    db.add(h)
    db.commit()
    db.refresh(h)
    portfolio_service.refresh_prices_and_recs(db, force=True)
    db.refresh(h)
    return h
