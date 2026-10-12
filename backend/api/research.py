"""
Research API — technicals, screener, news, shareholding.

Phase 1: authenticated endpoints exposing stock_agent-derived helpers.
UI for /screener can consume these next.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from backend.auth.deps import get_current_user
from backend.database.models import User
from backend.research.analyst import build_analyst_report
from backend.research.news import fetch_news
from backend.research.screener import score_symbol, screen_symbols
from backend.research.shareholding import shareholding_report
from backend.research.swing import analyze_swing, run_swing_desk
from backend.research.technicals import stock_research_report

router = APIRouter(prefix="/research", tags=["research"])


class ScreenRequest(BaseModel):
    tickers: list[str] = Field(min_length=1, max_length=100)
    exchange: str = "NSE"
    top: int | None = Field(default=None, ge=1, le=100)


class ShareholdingRequest(BaseModel):
    symbols: list[str] = Field(min_length=1, max_length=50)
    with_pledge: bool = False


class SwingDeskRequest(BaseModel):
    tickers: list[str] = Field(min_length=1, max_length=50)
    exchange: str = "NSE"
    take_profit_pcts: list[float] = Field(default_factory=lambda: [2.0, 3.0, 5.0])
    stop_pct: float = Field(default=2.5, ge=0.5, le=8.0)
    max_hold_days: int = Field(default=7, ge=1, le=15)
    bias_filter: str | None = Field(
        default=None, description="Optional: LONG | WAIT | AVOID"
    )


@router.get("/report/{ticker}")
def research_report(
    ticker: str,
    exchange: str = Query(default="NSE"),
    user: User = Depends(get_current_user),
):
    _ = user
    try:
        return stock_research_report(ticker, exchange)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Research fetch failed: {e}") from e


@router.get("/score/{ticker}")
def research_score(
    ticker: str,
    exchange: str = Query(default="NSE"),
    user: User = Depends(get_current_user),
):
    _ = user
    try:
        return score_symbol(ticker, exchange)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Score failed: {e}") from e


@router.post("/screen")
def research_screen(
    payload: ScreenRequest,
    user: User = Depends(get_current_user),
):
    _ = user
    rows = screen_symbols(payload.tickers, payload.exchange, top=payload.top)
    return {
        "count": len(rows),
        "results": rows,
        "disclaimer": "Research shortlist only — not a buy/sell instruction.",
    }


@router.get("/news")
def research_news(
    q: str = Query(..., min_length=2, description="Company name works best"),
    limit: int = Query(default=8, ge=1, le=20),
    user: User = Depends(get_current_user),
):
    _ = user
    try:
        return {"query": q, "headlines": fetch_news(q, limit=limit)}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"News fetch failed: {e}") from e


@router.post("/shareholding")
def research_shareholding(
    payload: ShareholdingRequest,
    user: User = Depends(get_current_user),
):
    _ = user
    return {
        "results": shareholding_report(payload.symbols, with_pledge=payload.with_pledge),
        "note": "Uses NSE public filings via optional 'nse' package. Plain symbols (no .NS).",
    }


@router.get("/swing/{ticker}")
def swing_one(
    ticker: str,
    exchange: str = Query(default="NSE"),
    stop_pct: float = Query(default=2.5, ge=0.5, le=8.0),
    max_hold_days: int = Query(default=7, ge=1, le=15),
    user: User = Depends(get_current_user),
):
    _ = user
    try:
        return analyze_swing(
            ticker,
            exchange,
            stop_pct=stop_pct,
            max_hold_days=max_hold_days,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Swing analysis failed: {e}") from e


@router.post("/swing")
def swing_desk(
    payload: SwingDeskRequest,
    user: User = Depends(get_current_user),
):
    _ = user
    rows = run_swing_desk(
        payload.tickers,
        payload.exchange,
        take_profit_pcts=payload.take_profit_pcts,
        stop_pct=payload.stop_pct,
        max_hold_days=payload.max_hold_days,
        bias_filter=payload.bias_filter,
    )
    return {
        "count": len(rows),
        "style": "swing_1_7d",
        "take_profit_pcts": payload.take_profit_pcts,
        "stop_pct": payload.stop_pct,
        "max_hold_days": payload.max_hold_days,
        "results": rows,
        "disclaimer": (
            "Swing planning aid (1–7 day style, 2–5% TP ladder). "
            "Not a buy/sell order. Prices may be delayed."
        ),
    }


@router.get("/analyst/{ticker}")
def analyst_report(
    ticker: str,
    exchange: str = Query(default="NSE"),
    user: User = Depends(get_current_user),
):
    """Full senior-analyst style dossier for one stock."""
    _ = user
    try:
        return build_analyst_report(ticker, exchange)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Analyst report failed: {e}") from e
