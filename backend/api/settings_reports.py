from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import Holding, Settings, User
from backend.models.schemas import SettingsOut, SettingsUpdate
from backend.services.portfolio_service import portfolio_service

router = APIRouter(tags=["settings-reports"])


@router.get("/settings", response_model=SettingsOut)
def get_settings(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    get_user_portfolio(db, user)
    s = db.get(Settings, user.id)
    if not s:
        s = Settings(id=user.id)
        db.add(s)
        db.commit()
        db.refresh(s)
    return s


@router.patch("/settings", response_model=SettingsOut)
def update_settings(
    payload: SettingsUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    get_user_portfolio(db, user)
    s = db.get(Settings, user.id)
    if not s:
        s = Settings(id=user.id)
        db.add(s)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return s


@router.get("/reports")
def get_reports(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    summary = portfolio_service.summary(db, portfolio_id=portfolio.id, settings_id=user.id)
    holdings = db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all()
    return {
        "summary": summary,
        "holdings": [
            {
                "ticker": h.ticker,
                "company_name": h.company_name,
                "isin": h.isin,
                "sector": h.sector,
                "exchange": h.exchange,
                "quantity": h.quantity,
                "avg_buy_price": h.avg_buy_price,
                "current_price": h.current_price,
                "invested": h.invested,
                "current_value": h.current_value,
                "pnl": h.pnl,
                "pnl_percent": h.pnl_percent,
                "status": h.status,
                "recommended_sell": h.recommended_sell,
                "recommended_buy": h.recommended_buy,
                "suggested_buy_qty": h.suggested_buy_qty,
                "reasoning": h.reasoning,
                "notes": h.notes,
            }
            for h in holdings
        ],
        "recommendations": [
            {
                "ticker": h.ticker,
                "status": h.status,
                "reasoning": h.reasoning,
                "recommended_sell": h.recommended_sell,
                "recommended_buy": h.recommended_buy,
            }
            for h in holdings
        ],
        "profit_report": {
            "total_invested": summary["invested_amount"],
            "total_current": summary["current_value"],
            "overall_pnl": summary["overall_pnl"],
            "overall_return_pct": summary["overall_return_pct"],
            "winners": summary["winning_stocks"],
            "losers": summary["losing_stocks"],
        },
    }
