from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import User
from backend.models.schemas import (
    BuyCalcRequest,
    BuyCalcResponse,
    PortfolioSummary,
    SellCalcRequest,
    SellCalcResponse,
)
from backend.services.calculate_service import calculate_buy, calculate_sell
from backend.services.portfolio_service import portfolio_service

router = APIRouter(tags=["portfolio"])


@router.get("/portfolio/summary", response_model=PortfolioSummary)
def portfolio_summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.summary(db, portfolio_id=portfolio.id, settings_id=user.id)


@router.delete("/portfolio/data")
def delete_portfolio_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete holdings, recommendations, and watchlists for the current user."""
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.delete_portfolio_data(
        db, portfolio_id=portfolio.id, settings_id=user.id
    )


@router.delete("/portfolio/data/holdings")
def delete_holdings_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Permanently delete holdings (and linked recommendations). Resets cash."""
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.delete_holdings(
        db, portfolio_id=portfolio.id, settings_id=user.id
    )


@router.delete("/portfolio/data/watchlists")
def delete_watchlists_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Permanently delete all watchlist buckets/items; recreates empty Default."""
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.delete_watchlists(db, portfolio_id=portfolio.id)


@router.delete("/portfolio/data/recommendations")
def delete_recommendations_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Permanently delete recommendation rows; holdings are kept."""
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.delete_recommendations(db, portfolio_id=portfolio.id)


@router.post("/calculate/buy", response_model=BuyCalcResponse)
def buy_calc(payload: BuyCalcRequest, _: User = Depends(get_current_user)):
    return calculate_buy(
        current_qty=payload.current_qty,
        avg_price=payload.avg_price,
        current_price=payload.current_price,
        desired_avg=payload.desired_avg,
        additional_qty=payload.additional_qty,
        budget=payload.budget,
    )


@router.post("/calculate/sell", response_model=SellCalcResponse)
def sell_calc(payload: SellCalcRequest, _: User = Depends(get_current_user)):
    return calculate_sell(
        quantity=payload.quantity,
        avg_price=payload.avg_price,
        sell_price=payload.sell_price,
        sell_qty=payload.sell_qty,
        stcg_rate=payload.stcg_rate,
        ltcg_rate=payload.ltcg_rate,
        is_long_term=payload.is_long_term,
    )
