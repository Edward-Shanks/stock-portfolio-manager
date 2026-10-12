"""Research helpers adapted from stock_agent (technicals, screener, news, shareholding)."""

from backend.research.analyst import build_analyst_report
from backend.research.swing import analyze_swing, run_swing_desk
from backend.research.technicals import (
    compute_indicators,
    compute_returns,
    fetch_fundamentals,
    fetch_history,
    get_momentum_signals,
    suggest_levels,
    stock_research_report,
)
from backend.research.screener import score_symbol, screen_symbols
from backend.research.news import fetch_news

__all__ = [
    "compute_indicators",
    "compute_returns",
    "fetch_fundamentals",
    "fetch_history",
    "get_momentum_signals",
    "suggest_levels",
    "stock_research_report",
    "score_symbol",
    "screen_symbols",
    "fetch_news",
    "analyze_swing",
    "run_swing_desk",
    "build_analyst_report",
]
