"""
Watchlist / universe screener scoring.

Adapted from stock_agent/daily_screener.py — transparent rule score for
research shortlists (not buy/sell instructions).
"""

from __future__ import annotations

from typing import Any

from backend.research.technicals import (
    compute_indicators,
    compute_returns,
    fetch_fundamentals,
    fetch_history,
    normalize_yahoo_symbol,
    suggest_levels,
)


def score_symbol(ticker: str, exchange: str = "NSE") -> dict[str, Any]:
    symbol = normalize_yahoo_symbol(ticker, exchange)
    df = fetch_history(symbol)
    ind = compute_indicators(df)
    lv = suggest_levels(df)
    fund = fetch_fundamentals(symbol)
    ret = compute_returns(df)

    score = 0
    reasons: list[str] = []
    risk_flags: list[str] = []

    rsi = ind.get("rsi_14")
    if rsi is not None:
        if 35 <= rsi <= 55 and ind.get("trend") == "Uptrend":
            score += 2
            reasons.append("RSI healthy inside uptrend (not yet overbought)")
        elif rsi < 30:
            score += 1
            reasons.append("Oversold — possible bounce setup")
        elif rsi > 70:
            score -= 2
            risk_flags.append("RSI overbought — chasing here is risky")

    if ind.get("trend") == "Uptrend":
        score += 2
        reasons.append("Price above 20/50/200 DMA (confirmed uptrend)")
    elif ind.get("trend") == "Downtrend":
        score -= 2
        risk_flags.append("Downtrend — below all major moving averages")

    if ind.get("macd_signal") == "Bullish crossover":
        score += 1
        reasons.append("MACD bullish crossover")

    if ind.get("volume_signal") and "Above avg" in str(ind["volume_signal"]):
        score += 1
        reasons.append("Volume spike — rising interest")

    note = str(lv.get("position_note") or "")
    if "buy zone" in note:
        score += 1
        reasons.append("Price near recent support")
    elif "sell zone" in note:
        score -= 1
        risk_flags.append("Price near recent resistance")

    pe = fund.get("pe_ratio")
    if pe is not None and pe < 25:
        score += 1
        reasons.append(f"Reasonable P/E ({pe:.1f})")
    roe = fund.get("roe_pct")
    if roe is not None and roe > 15:
        score += 1
        reasons.append(f"Strong ROE ({roe:.1f}%)")
    de = fund.get("debt_to_equity")
    if de is not None and de > 100:
        score -= 1
        risk_flags.append(f"High debt/equity ({de:.0f})")
    eg = fund.get("earnings_growth_pct")
    if eg is not None and eg > 15:
        score += 1
        reasons.append(f"Strong earnings growth ({eg:.1f}%)")
    elif eg is not None and eg < 0:
        score -= 1
        risk_flags.append("Earnings growth negative")

    r1 = ret.get("1M")
    r3 = ret.get("3M")
    if r1 is not None and r3 is not None:
        if r1 > 0 and r3 > 0:
            score += 1
            reasons.append("Positive momentum across 1M and 3M")
        if r1 < -10:
            risk_flags.append(f"Sharp 1M drop ({r1}%) — check news before buying the dip")

    return {
        "symbol": symbol,
        "ticker": ticker.upper().replace(".NS", "").replace(".BO", ""),
        "exchange": exchange.upper(),
        "company": fund.get("company_name"),
        "score": score,
        "close": ind.get("close"),
        "trend": ind.get("trend"),
        "rsi_14": ind.get("rsi_14"),
        "return_1m_pct": r1,
        "return_3m_pct": r3,
        "week52_low": fund.get("week52_low"),
        "week52_high": fund.get("week52_high"),
        "suggested_entry_near": lv.get("support_60d"),
        "suggested_stop_loss": lv.get("suggested_stop_loss"),
        "suggested_target": lv.get("suggested_target"),
        "reasons": "; ".join(reasons) if reasons else "No strong positive signals",
        "risk_flags": "; ".join(risk_flags) if risk_flags else "None flagged",
        "technicals": ind,
        "trade_levels": lv,
    }


def screen_symbols(
    tickers: list[str],
    exchange: str = "NSE",
    *,
    top: int | None = None,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for raw in tickers:
        t = raw.strip()
        if not t or t.startswith("#"):
            continue
        try:
            rows.append(score_symbol(t, exchange))
        except Exception as e:
            rows.append(
                {
                    "symbol": normalize_yahoo_symbol(t, exchange),
                    "ticker": t.upper().replace(".NS", "").replace(".BO", ""),
                    "exchange": exchange.upper(),
                    "score": None,
                    "error": str(e),
                }
            )
    rows.sort(key=lambda r: (r.get("score") is None, -(r.get("score") or -9999)))
    if top is not None:
        return rows[:top]
    return rows
