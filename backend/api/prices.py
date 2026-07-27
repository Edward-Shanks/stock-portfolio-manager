from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.auth.deps import get_current_user, get_user_portfolio
from backend.database.connection import get_db
from backend.database.models import Holding, User
from backend.models.schemas import PriceQuote
from backend.pricing.service import price_service
from backend.services.portfolio_service import portfolio_service

router = APIRouter(prefix="/prices", tags=["prices"])


@router.get("", response_model=list[PriceQuote])
def get_prices(
    force: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    holdings = (
        db.query(Holding)
        .filter(Holding.portfolio_id == portfolio.id, Holding.ticker.isnot(None))
        .all()
    )
    items = [
        {
            "ticker": h.ticker or "",
            "exchange": h.exchange or "NSE",
            "scheme_code": h.scheme_code or "",
            "asset_type": h.asset_type or "EQUITY",
        }
        for h in holdings
        if h.ticker
    ]
    seen = set()
    unique = []
    for it in items:
        key = f"{it['ticker']}:{it['exchange']}"
        if key not in seen:
            seen.add(key)
            unique.append(it)
    return price_service.get_quotes_batch(unique, db=db, force=force)


@router.get("/{ticker}", response_model=PriceQuote)
def get_price(
    ticker: str,
    exchange: str = "NSE",
    force: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    quote = price_service.get_quote(ticker, exchange=exchange, db=db, force=force)
    if not quote:
        return {
            "ticker": ticker.upper(),
            "exchange": exchange,
            "ltp": 0,
            "timestamp": __import__("datetime").datetime.now(
                __import__("datetime").timezone.utc
            ),
            "source": "unavailable",
            "cached": False,
        }
    return quote


@router.post("/refresh")
def refresh_prices(
    force: bool = True,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    portfolio = get_user_portfolio(db, user)
    return portfolio_service.refresh_prices_and_recs(
        db, force=force, portfolio_id=portfolio.id, settings_id=user.id
    )
