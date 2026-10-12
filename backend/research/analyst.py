"""
Full Stock Analyst dossier — technical + fundamental scores, peers, news, swing plan.

Best-effort with free sources (yfinance, Google News, optional NSE shareholding).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import yfinance as yf

from backend.research.news import fetch_news
from backend.research.shareholding import shareholding_report
from backend.research.swing import analyze_swing
from backend.research.technicals import (
    compute_indicators,
    compute_returns,
    fetch_fundamentals,
    fetch_history,
    normalize_yahoo_symbol,
    suggest_levels,
)

# Lightweight peer maps by industry keyword (NSE Yahoo symbols without suffix)
INDUSTRY_PEERS: dict[str, list[str]] = {
    "software": ["TCS", "INFY", "WIPRO", "HCLTECH", "TECHM"],
    "banks": ["HDFCBANK", "ICICIBANK", "SBIN", "AXISBANK", "KOTAKBANK"],
    "pharma": ["SUNPHARMA", "DRREDDY", "CIPLA", "DIVISLAB", "AUROPHARMA"],
    "auto": ["MARUTI", "TATAMOTORS", "M&M", "BAJAJ-AUTO", "EICHERMOT"],
    "oil": ["RELIANCE", "ONGC", "BPCL", "IOC", "GAIL"],
    "steel": ["TATASTEEL", "JSWSTEEL", "SAIL", "HINDALCO", "JINDALSTEL"],
    "fmcg": ["HINDUNILVR", "ITC", "NESTLEIND", "BRITANNIA", "DABUR"],
    "cement": ["ULTRACEMCO", "SHREECEM", "AMBUJACEM", "ACC", "DALBHARAT"],
    "chemical": ["PIIND", "SRF", "DEEPAKNTR", "NAVINALLOY", "AARTIIND"],
    "fertiliz": ["COROMANDEL", "GSFC", "RCF", "NFL", "CHAMBLFERT"],
    "phoschem": ["COROMANDEL", "GSFC", "RCF", "CHAMBLFERT"],
}


def _clamp(n: float, lo: float = 0, hi: float = 100) -> float:
    return max(lo, min(hi, n))


def _enrich_fundamentals(symbol: str, base: dict[str, Any]) -> dict[str, Any]:
    info: dict[str, Any] = {}
    try:
        info = yf.Ticker(symbol).info or {}
    except Exception:
        info = {}

    def g(key: str):
        return info.get(key)

    out = dict(base)
    out.update(
        {
            "book_value": g("bookValue"),
            "face_value": None,  # rarely on Yahoo for India
            "dividend_rate": g("dividendRate"),
            "payout_ratio_pct": round(g("payoutRatio") * 100, 2) if g("payoutRatio") else None,
            "enterprise_value": g("enterpriseValue"),
            "ev_to_ebitda": g("enterpriseToEbitda"),
            "price_to_sales": g("priceToSalesTrailing12Months"),
            "current_ratio": g("currentRatio"),
            "quick_ratio": g("quickRatio"),
            "gross_margins_pct": round(g("grossMargins") * 100, 2) if g("grossMargins") else None,
            "operating_margins_pct": round(g("operatingMargins") * 100, 2)
            if g("operatingMargins")
            else None,
            "free_cashflow": g("freeCashflow"),
            "total_cash": g("totalCash"),
            "total_debt": g("totalDebt"),
            "shares_outstanding": g("sharesOutstanding"),
            "float_shares": g("floatShares"),
            "industry_pe_approx": g("trailingPE"),  # placeholder; peer median fills later
            "currency": g("currency") or "INR",
            "website": g("website"),
            "long_business_summary": (g("longBusinessSummary") or "")[:800] or None,
        }
    )
    # Rough intrinsic-style anchors (not DCF): analyst target + book*1.5 / earnings*15
    ltp = out.get("current_price") or base.get("current_price")
    eps = out.get("eps_ttm")
    bv = out.get("book_value")
    fair_eps = round(eps * 15, 2) if eps and eps > 0 else None
    fair_bv = round(bv * 1.5, 2) if bv and bv > 0 else None
    out["fair_value_eps_x15"] = fair_eps
    out["fair_value_book_x15"] = fair_bv
    out["analyst_target"] = out.get("target_mean_price")
    if ltp and fair_eps:
        out["upside_vs_eps_fair_pct"] = round((fair_eps / ltp - 1) * 100, 1)
    else:
        out["upside_vs_eps_fair_pct"] = None
    return out


def score_technicals(ind: dict[str, Any], ret: dict[str, Any], levels: dict[str, Any]) -> dict[str, Any]:
    score = 50.0
    breakdown: list[dict[str, Any]] = []

    def add(label: str, pts: float, meaning: str):
        nonlocal score
        score += pts
        breakdown.append({"factor": label, "points": pts, "meaning": meaning})

    trend = ind.get("trend")
    if trend == "Uptrend":
        add("Trend (20/50/200 DMA)", 15, "Price structure is bullish (SMA20 > SMA50 > SMA200).")
    elif trend == "Downtrend":
        add("Trend (20/50/200 DMA)", -20, "Bearish stack — swing longs are higher risk.")
    else:
        add("Trend (20/50/200 DMA)", -5, "Sideways/mixed — edge is weaker for directional swings.")

    rsi = ind.get("rsi_14")
    if rsi is not None:
        if 40 <= rsi <= 58:
            add("RSI-14", 12, f"RSI {rsi} is in a healthy swing zone (not overbought).")
        elif 30 <= rsi < 40:
            add("RSI-14", 8, f"RSI {rsi} cooling / near oversold — possible bounce setup.")
        elif rsi < 30:
            add("RSI-14", 5, f"RSI {rsi} oversold — bounce possible but confirm trend.")
        elif 58 < rsi <= 70:
            add("RSI-14", 0, f"RSI {rsi} elevated — prefer pullbacks over chasing.")
        else:
            add("RSI-14", -15, f"RSI {rsi} overbought — poor chase zone for fresh longs.")

    if "Bullish" in str(ind.get("macd_signal")):
        add("MACD", 8, "MACD line above signal — momentum supportive.")
    else:
        add("MACD", -6, "MACD not bullish — momentum caution.")

    if "Above avg" in str(ind.get("volume_signal")):
        add("Volume", 6, "Volume above 20-day average — participation interest.")
    else:
        add("Volume", 0, "Normal volume — no strong confirmation spike.")

    note = str(levels.get("position_note") or "")
    if "buy zone" in note.lower():
        add("Price vs support/resistance", 10, "Near recent support — better swing entry location.")
    elif "sell zone" in note.lower() or "resistance" in note.lower():
        add("Price vs support/resistance", -10, "Near resistance — wait for pullback or breakout hold.")
    else:
        add("Price vs support/resistance", 0, "Mid-range — neither ideal support nor resistance.")

    r1 = ret.get("1M")
    if r1 is not None:
        if 0 < r1 <= 12:
            add("1M momentum", 6, f"1M return {r1}% — constructive, not extreme.")
        elif r1 > 12:
            add("1M momentum", -4, f"1M return {r1}% — extended; pullback risk rises.")
        elif r1 < -10:
            add("1M momentum", -8, f"1M return {r1}% — sharp drop; check news/thesis.")
        else:
            add("1M momentum", 2, f"1M return {r1}%.")

    final = round(_clamp(score), 1)
    if final >= 70:
        label = "Strong technicals"
    elif final >= 55:
        label = "Constructive technicals"
    elif final >= 40:
        label = "Neutral / mixed technicals"
    else:
        label = "Weak technicals"
    return {"score": final, "label": label, "max": 100, "breakdown": breakdown}


def score_fundamentals(fund: dict[str, Any]) -> dict[str, Any]:
    score = 50.0
    breakdown: list[dict[str, Any]] = []

    def add(label: str, pts: float, meaning: str):
        nonlocal score
        score += pts
        breakdown.append({"factor": label, "points": pts, "meaning": meaning})

    pe = fund.get("pe_ratio")
    if pe is not None and pe > 0:
        if pe < 20:
            add("P/E", 12, f"Trailing P/E {pe:.1f} looks reasonable vs growth stocks.")
        elif pe < 35:
            add("P/E", 4, f"Trailing P/E {pe:.1f} is moderate — valuation not cheap.")
        else:
            add("P/E", -10, f"Trailing P/E {pe:.1f} is rich — needs strong growth to justify.")
    else:
        add("P/E", 0, "Trailing P/E unavailable — valuation incomplete.")

    pb = fund.get("pb_ratio")
    if pb is not None and pb > 0:
        if pb < 3:
            add("P/B", 8, f"P/B {pb:.2f} is moderate/attractive for many sectors.")
        elif pb < 6:
            add("P/B", 2, f"P/B {pb:.2f} is elevated.")
        else:
            add("P/B", -6, f"P/B {pb:.2f} is expensive on book.")

    roe = fund.get("roe_pct")
    if roe is not None:
        if roe >= 18:
            add("ROE", 12, f"ROE {roe:.1f}% indicates strong capital efficiency.")
        elif roe >= 12:
            add("ROE", 6, f"ROE {roe:.1f}% is acceptable.")
        elif roe > 0:
            add("ROE", -2, f"ROE {roe:.1f}% is weak.")
        else:
            add("ROE", -10, f"ROE {roe:.1f}% is negative.")

    de = fund.get("debt_to_equity")
    if de is not None:
        if de < 50:
            add("Debt/Equity", 10, f"D/E {de:.0f} is comfortable.")
        elif de < 100:
            add("Debt/Equity", 2, f"D/E {de:.0f} is manageable — monitor.")
        else:
            add("Debt/Equity", -12, f"D/E {de:.0f} is high — leverage risk for swings too.")

    eg = fund.get("earnings_growth_pct")
    if eg is not None:
        if eg >= 20:
            add("Earnings growth", 12, f"Earnings growth {eg:.1f}% is strong.")
        elif eg >= 5:
            add("Earnings growth", 5, f"Earnings growth {eg:.1f}% is positive.")
        elif eg >= 0:
            add("Earnings growth", 0, f"Earnings growth {eg:.1f}% is soft.")
        else:
            add("Earnings growth", -10, f"Earnings growth {eg:.1f}% is negative.")

    dy = fund.get("dividend_yield_pct")
    if dy is not None and dy >= 1:
        add("Dividend yield", 3, f"Dividend yield {dy:.2f}% adds income cushion.")

    final = round(_clamp(score), 1)
    if final >= 70:
        label = "Strong fundamentals"
    elif final >= 55:
        label = "Decent fundamentals"
    elif final >= 40:
        label = "Mixed fundamentals"
    else:
        label = "Weak fundamentals"
    return {"score": final, "label": label, "max": 100, "breakdown": breakdown}


def _peer_candidates(industry: str | None, sector: str | None, ticker: str) -> list[str]:
    blob = f"{industry or ''} {sector or ''}".lower()
    found: list[str] = []
    for key, peers in INDUSTRY_PEERS.items():
        if key in blob:
            found.extend(peers)
    # de-dupe, exclude self
    out = []
    seen = set()
    self_t = ticker.upper().replace(".NS", "").replace(".BO", "")
    for p in found:
        if p.upper() == self_t or p.upper() in seen:
            continue
        seen.add(p.upper())
        out.append(p)
    return out[:5]


def fetch_peers(ticker: str, exchange: str, fund: dict[str, Any]) -> list[dict[str, Any]]:
    peers = _peer_candidates(fund.get("industry"), fund.get("sector"), ticker)
    rows: list[dict[str, Any]] = []
    for p in peers:
        try:
            sym = normalize_yahoo_symbol(p, exchange)
            pf = fetch_fundamentals(sym)
            hist = fetch_history(sym, period="6mo")
            rets = compute_returns(hist)
            rows.append(
                {
                    "ticker": p,
                    "company": pf.get("company_name"),
                    "ltp": pf.get("current_price"),
                    "pe_ratio": pf.get("pe_ratio"),
                    "pb_ratio": pf.get("pb_ratio"),
                    "roe_pct": pf.get("roe_pct"),
                    "return_1m_pct": rets.get("1M"),
                    "return_3m_pct": rets.get("3M"),
                    "market_cap_cr": pf.get("market_cap_cr"),
                }
            )
        except Exception:
            continue
    if rows:
        pes = [r["pe_ratio"] for r in rows if r.get("pe_ratio") and r["pe_ratio"] > 0]
        if pes:
            fund["industry_pe_approx"] = round(sum(pes) / len(pes), 2)
    return rows


def chart_series(df, limit: int = 120) -> list[dict[str, Any]]:
    tail = df.tail(limit)
    out = []
    for idx, row in tail.iterrows():
        out.append(
            {
                "date": idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10],
                "open": round(float(row["open"]), 2),
                "high": round(float(row["high"]), 2),
                "low": round(float(row["low"]), 2),
                "close": round(float(row["close"]), 2),
                "volume": int(row["volume"]) if row.get("volume") == row.get("volume") else None,
            }
        )
    return out


def build_decision(
    swing: dict[str, Any],
    tech: dict[str, Any],
    funda: dict[str, Any],
) -> dict[str, Any]:
    bias = swing.get("bias") or "WAIT"
    overall = round(0.55 * tech["score"] + 0.45 * funda["score"], 1)
    why: list[str] = []
    why.extend([f"Technical: {b['meaning']}" for b in tech["breakdown"] if b["points"] > 0][:3])
    why.extend([f"Fundamental: {b['meaning']}" for b in funda["breakdown"] if b["points"] > 0][:3])
    cautions = [b["meaning"] for b in tech["breakdown"] + funda["breakdown"] if b["points"] < 0][:4]
    cautions.extend(swing.get("risk_flags") or [])

    if bias == "LONG":
        summary = (
            f"Bias LONG — prefer buy near ₹{swing.get('planned_entry')} "
            f"(zone ₹{swing.get('buy_zone_low')}–₹{swing.get('buy_zone_high')}). "
            f"Stop ₹{swing.get('stop_loss')}; book +2/+3/+5% on the ladder. "
            f"Hold hint: {swing.get('hold_days_hint')}."
        )
    elif bias == "AVOID":
        summary = (
            "Bias AVOID — do not initiate a fresh swing long now. "
            "Wait for better structure (trend/RSI/valuation) or skip."
        )
    else:
        summary = (
            f"Bias WAIT — trend may be OK but entry is not ideal. "
            f"Wait for pullback into ₹{swing.get('buy_zone_low')}–₹{swing.get('buy_zone_high')} "
            f"before risking capital."
        )

    return {
        "bias": bias,
        "overall_score": overall,
        "overall_label": (
            "Attractive setup"
            if overall >= 70 and bias == "LONG"
            else "Watch closely"
            if overall >= 55
            else "Cautious / avoid fresh risk"
        ),
        "summary": summary,
        "buy_zone_low": swing.get("buy_zone_low"),
        "buy_zone_high": swing.get("buy_zone_high"),
        "planned_entry": swing.get("planned_entry"),
        "stop_loss": swing.get("stop_loss"),
        "targets": swing.get("targets"),
        "why_buy_or_wait": why,
        "cautions": cautions,
        "when_to_buy": swing.get("action"),
        "when_to_sell": (
            "Scale out at +2%, +3%, +5% book levels from plan entry; "
            "exit fully if stop hits or thesis breaks (trend flip / adverse news)."
        ),
    }


def build_analyst_report(
    ticker: str,
    exchange: str = "NSE",
    *,
    include_news: bool = True,
    include_shareholding: bool = True,
    include_peers: bool = True,
) -> dict[str, Any]:
    symbol = normalize_yahoo_symbol(ticker, exchange)
    df = fetch_history(symbol, period="2y")
    ind = compute_indicators(df)
    ret = compute_returns(df)
    levels = suggest_levels(df)
    base_fund = fetch_fundamentals(symbol)
    fund = _enrich_fundamentals(symbol, base_fund)

    swing = analyze_swing(ticker, exchange)
    tech = score_technicals(ind, ret, levels)
    funda = score_fundamentals(fund)

    peers: list[dict[str, Any]] = []
    if include_peers:
        peers = fetch_peers(ticker, exchange, fund)

    news: list[dict[str, Any]] = []
    if include_news:
        q = fund.get("company_name") or ticker
        try:
            news = fetch_news(str(q), limit=8)
        except Exception:
            news = []

    shareholding: dict[str, Any] | None = None
    if include_shareholding:
        try:
            rows = shareholding_report([ticker], with_pledge=False)
            shareholding = rows[0] if rows else None
        except Exception as e:
            shareholding = {"available": False, "error": str(e)}

    decision = build_decision(swing, tech, funda)

    return {
        "as_of": datetime.now(timezone.utc).isoformat(),
        "ticker": ticker.upper().replace(".NS", "").replace(".BO", ""),
        "symbol": symbol,
        "exchange": exchange.upper(),
        "company": fund.get("company_name"),
        "sector": fund.get("sector"),
        "industry": fund.get("industry"),
        "ltp": ind.get("close"),
        "swing": swing,
        "technicals": {
            "indicators": ind,
            "returns_pct": ret,
            "levels": levels,
            "score": tech,
        },
        "fundamentals": {
            "metrics": fund,
            "score": funda,
        },
        "peers": peers,
        "shareholding": shareholding,
        "news": news,
        "chart": chart_series(df, limit=126),
        "decision": decision,
        "disclaimer": (
            "Analyst-style decision support from free public data. "
            "Not investment advice. Verify filings on NSE/BSE/Screener before trading."
        ),
        "data_notes": [
            "Prices/fundamentals via yfinance (may be delayed / incomplete for some mid-small caps).",
            "Industry P/E shown as peer-sample average when peers resolve.",
            "Fair value EPS×15 / Book×1.5 are simple anchors — not a full DCF.",
            "Promoter/FII detail depends on NSE shareholding feed (optional `nse` package).",
        ],
    }
