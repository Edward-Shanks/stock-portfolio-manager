from __future__ import annotations

import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import Holding, Recommendation, User
from backend.models.schemas import RecommendationOut
from backend.services.portfolio_service import portfolio_service

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("", response_model=list[RecommendationOut])
def list_recommendations(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    holdings = {
        h.id: h
        for h in db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all()
    }
    holding_ids = list(holdings.keys())
    recs = (
        db.query(Recommendation).filter(Recommendation.holding_id.in_(holding_ids)).all()
        if holding_ids
        else []
    )
    out = []
    for r in recs:
        h = holdings.get(r.holding_id)
        extras = None
        if r.extras:
            try:
                extras = json.loads(r.extras)
            except json.JSONDecodeError:
                extras = None
        out.append(
            RecommendationOut(
                holding_id=r.holding_id,
                ticker=h.ticker if h else None,
                company_name=h.company_name if h else None,
                recommended_sell_price=r.recommended_sell_price,
                recommended_buy_price=r.recommended_buy_price,
                suggested_buy_qty=r.suggested_buy_qty,
                new_avg_price=r.new_avg_price,
                new_breakeven_pct=r.new_breakeven_pct,
                status=r.status,
                reasoning=r.reasoning,
                extras=extras,
            )
        )
    rec_ids = {r.holding_id for r in recs}
    for hid, h in holdings.items():
        if hid not in rec_ids and h.status:
            out.append(
                RecommendationOut(
                    holding_id=h.id,
                    ticker=h.ticker,
                    company_name=h.company_name,
                    recommended_sell_price=h.recommended_sell,
                    recommended_buy_price=h.recommended_buy,
                    suggested_buy_qty=h.suggested_buy_qty,
                    new_avg_price=h.new_avg_price,
                    new_breakeven_pct=None,
                    status=h.status,
                    reasoning=h.reasoning,
                )
            )
    return out


@router.post("/refresh")
def refresh_recommendations(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.refresh_prices_and_recs(
        db, force=True, portfolio_id=portfolio.id, settings_id=user.id
    )
