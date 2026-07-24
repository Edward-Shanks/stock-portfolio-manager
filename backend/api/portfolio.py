from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database.connection import get_db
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
def portfolio_summary(db: Session = Depends(get_db)):
    return portfolio_service.summary(db)


@router.delete("/portfolio/data")
def delete_portfolio_data(db: Session = Depends(get_db)):
    """Delete holdings, recommendations, and watchlists. Keeps NSE master and settings."""
    return portfolio_service.delete_portfolio_data(db)


@router.post("/calculate/buy", response_model=BuyCalcResponse)
def buy_calc(payload: BuyCalcRequest):
    return calculate_buy(
        current_qty=payload.current_qty,
        avg_price=payload.avg_price,
        current_price=payload.current_price,
        desired_avg=payload.desired_avg,
        additional_qty=payload.additional_qty,
        budget=payload.budget,
    )


@router.post("/calculate/sell", response_model=SellCalcResponse)
def sell_calc(payload: SellCalcRequest):
    return calculate_sell(
        quantity=payload.quantity,
        avg_price=payload.avg_price,
        sell_price=payload.sell_price,
        sell_qty=payload.sell_qty,
        stcg_rate=payload.stcg_rate,
        ltcg_rate=payload.ltcg_rate,
        is_long_term=payload.is_long_term,
    )
