"""
Swing Desk — daily swing / short-hold trade cards (1–7 days).

Designed for 2–5% take-profit ladders and tight stops — NOT the wide
60-day support / 1:2 RR targets used by the research screener.
"""

from __future__ import annotations

from typing import Any

from backend.research.technicals import (
    compute_indicators,
    compute_returns,
    fetch_fundamentals,
    fetch_history,
    normalize_yahoo_symbol,
)


DEFAULT_TAKE_PROFITS = (2.0, 3.0, 5.0)
DEFAULT_STOP_PCT = 2.5
DEFAULT_MAX_HOLD_DAYS = 7


def _pct_price(base: float, pct: float) -> float:
    return round(base * (1 + pct / 100.0), 2)


def _near(price: float, level: float | None, band_pct: float = 2.5) -> bool:
    if level is None or level <= 0 or price <= 0:
        return False
    return abs(price - level) / level * 100 <= band_pct


def analyze_swing(
    ticker: str,
    exchange: str = "NSE",
    *,
    take_profit_pcts: list[float] | tuple[float, ...] = DEFAULT_TAKE_PROFITS,
    stop_pct: float = DEFAULT_STOP_PCT,
    max_hold_days: int = DEFAULT_MAX_HOLD_DAYS,
) -> dict[str, Any]:
    """
    Build a swing trade card for one symbol.

    Bias:
      LONG  — setup ready (uptrend + healthy RSI + near buy zone)
      WAIT  — constructive but wait for pullback / better entry
      AVOID — downtrend, overbought chase, or weak structure
    """
    symbol = normalize_yahoo_symbol(ticker, exchange)
    df = fetch_history(symbol, period="1y")
    ind = compute_indicators(df)
    ret = compute_returns(df)
    fund = fetch_fundamentals(symbol)

    ltp = float(ind["close"])
    rsi = ind.get("rsi_14")
    sma20 = ind.get("sma20")
    sma50 = ind.get("sma50")
    trend = ind.get("trend") or "Unknown"
    atr = ind.get("atr_14") or 0.0
    macd = ind.get("macd_signal") or ""
    vol_sig = ind.get("volume_signal") or ""

    # Short-term swing levels (10d / 20d) — more relevant than 60d for 1–7 day holds
    recent10 = df.tail(10)
    recent20 = df.tail(20)
    support_10 = float(recent10["low"].min())
    support_20 = float(recent20["low"].min())
    resistance_10 = float(recent10["high"].max())
    resistance_20 = float(recent20["high"].max())

    pullback_level = None
    if sma20 is not None:
        pullback_level = round(min(float(sma20), support_10 * 1.01), 2)
    else:
        pullback_level = round(support_10, 2)

    buy_zone_low = round(min(support_10, pullback_level) * 0.995, 2)
    buy_zone_high = round(max(pullback_level, support_10) * 1.01, 2)
    # Keep buy zone below LTP when extended
    if buy_zone_high > ltp:
        buy_zone_high = round(ltp * 0.995, 2)
        if buy_zone_low > buy_zone_high:
            buy_zone_low = round(buy_zone_high * 0.98, 2)

    near_buy_zone = ltp <= buy_zone_high * 1.015 or _near(ltp, buy_zone_high, 1.5)
    near_resistance = _near(ltp, resistance_10, 1.2) or ltp >= resistance_10 * 0.985
    extended_vs_sma = sma20 is not None and ltp > float(sma20) * 1.04

    reasons: list[str] = []
    risks: list[str] = []
    bias = "WAIT"
    action = "Wait for a clearer swing entry."
    planned_entry = round((buy_zone_low + buy_zone_high) / 2, 2)
    hold_days_hint = f"1–{max_hold_days} trading days"

    # --- Bias rules (swing-focused) ---
    if trend == "Downtrend" or (sma20 is not None and sma50 is not None and float(sma20) < float(sma50)):
        bias = "AVOID"
        action = "Skip for long swing — structure is weak / below key averages."
        risks.append("Downtrend or SMA20 below SMA50")
        if rsi is not None and rsi < 30:
            reasons.append("Oversold bounce possible, but swing long still risky until trend turns")
    elif rsi is not None and rsi >= 70:
        bias = "AVOID"
        action = "Do not chase — RSI overbought. Wait for cool-off toward buy zone."
        risks.append(f"RSI overbought ({rsi})")
        planned_entry = planned_entry
    elif near_resistance and extended_vs_sma:
        bias = "WAIT"
        action = f"Wait for pullback into buy zone ₹{buy_zone_low:.2f}–₹{buy_zone_high:.2f} (avoid buying into resistance)."
        risks.append("Price near recent resistance / extended from SMA20")
        if trend == "Uptrend":
            reasons.append("Underlying trend still up — pullback preferred over chase")
    elif trend == "Uptrend" and rsi is not None and 35 <= rsi <= 60 and near_buy_zone:
        bias = "LONG"
        planned_entry = round(min(ltp, buy_zone_high), 2)
        action = (
            f"Swing long setup ready — prefer entries near ₹{planned_entry:.2f} "
            f"(buy zone ₹{buy_zone_low:.2f}–₹{buy_zone_high:.2f})."
        )
        reasons.append("Uptrend with RSI in healthy swing range")
        reasons.append("Price in / near short-term buy zone")
        hold_days_hint = f"2–{min(5, max_hold_days)} trading days (scale out on TP ladder)"
    elif trend == "Uptrend" and rsi is not None and rsi < 70:
        bias = "WAIT"
        planned_entry = round((buy_zone_low + buy_zone_high) / 2, 2)
        action = (
            f"Trend OK but wait for pullback to ₹{buy_zone_low:.2f}–₹{buy_zone_high:.2f} "
            f"before entry (LTP ₹{ltp:.2f} is above ideal swing buy zone)."
        )
        reasons.append("Uptrend intact — patience for better entry improves 2–5% R:R")
        if "Bullish" in macd:
            reasons.append("MACD supportive on pullback")
    elif trend == "Sideways/Mixed":
        bias = "WAIT"
        action = "Range-bound — only scalp edges or wait for breakout + hold above SMA20."
        risks.append("Sideways / mixed trend — swing edge is weaker")
        if near_buy_zone and rsi is not None and rsi <= 45:
            bias = "LONG"
            planned_entry = round(min(ltp, buy_zone_high), 2)
            action = f"Range long near support — tight stop; book quickly at +2% / +3%."
            hold_days_hint = "1–3 trading days"
            reasons.append("Near range support with cool RSI")
    else:
        bias = "WAIT"
        action = "No clean swing long — monitor or skip today."

    if "Above avg" in vol_sig and bias == "LONG":
        reasons.append("Volume interest above average")
    if ret.get("1M") is not None and ret["1M"] < -8:
        risks.append(f"Sharp 1M drop ({ret['1M']}%) — check news before entry")
    de = fund.get("debt_to_equity")
    if de is not None and de > 100:
        risks.append(f"High debt/equity ({de:.0f})")

    # --- 2 / 3 / 5% ladder from planned entry ---
    tps = sorted({float(x) for x in take_profit_pcts if float(x) > 0})
    if not tps:
        tps = list(DEFAULT_TAKE_PROFITS)

    stop_pct = max(0.5, min(float(stop_pct), 8.0))
    stop_price = _pct_price(planned_entry, -stop_pct)

    # Optionally tighten with ATR, but never wider than configured stop %
    if atr and atr > 0:
        atr_stop = round(planned_entry - float(atr), 2)
        atr_floor = _pct_price(planned_entry, -stop_pct * 1.15)
        if atr_stop > atr_floor:
            stop_price = min(stop_price, atr_stop)

    targets = [
        {
            "label": f"+{p:g}%",
            "pct": p,
            "price": _pct_price(planned_entry, p),
        }
        for p in tps
    ]

    # Reward if using first TP vs stop
    first_tp = targets[0]["price"] if targets else None
    reward_pct = None
    if first_tp and planned_entry:
        reward_pct = round((first_tp - planned_entry) / planned_entry * 100, 2)

    setup_score = 0
    if bias == "LONG":
        setup_score += 4
    elif bias == "WAIT":
        setup_score += 1
    else:
        setup_score -= 2
    if trend == "Uptrend":
        setup_score += 2
    if rsi is not None and 40 <= rsi <= 58:
        setup_score += 1
    if "Bullish" in macd:
        setup_score += 1
    if near_buy_zone:
        setup_score += 1
    if risks:
        setup_score -= min(2, len(risks))

    return {
        "symbol": symbol,
        "ticker": ticker.upper().replace(".NS", "").replace(".BO", ""),
        "exchange": exchange.upper(),
        "company": fund.get("company_name"),
        "ltp": ltp,
        "bias": bias,
        "setup_score": setup_score,
        "action": action,
        "buy_zone_low": buy_zone_low,
        "buy_zone_high": buy_zone_high,
        "planned_entry": planned_entry,
        "stop_loss": stop_price,
        "stop_pct": stop_pct,
        "targets": targets,
        "hold_days_hint": hold_days_hint,
        "max_hold_days": max_hold_days,
        "trend": trend,
        "rsi_14": rsi,
        "sma20": sma20,
        "support_10d": round(support_10, 2),
        "resistance_10d": round(resistance_10, 2),
        "support_20d": round(support_20, 2),
        "resistance_20d": round(resistance_20, 2),
        "return_1m_pct": ret.get("1M"),
        "first_target_pct": reward_pct,
        "reasons": reasons,
        "risk_flags": risks,
        "style": "swing_1_7d",
        "disclaimer": "Decision support for swing planning only — not a buy/sell order. Verify before trading.",
    }


def run_swing_desk(
    tickers: list[str],
    exchange: str = "NSE",
    *,
    take_profit_pcts: list[float] | None = None,
    stop_pct: float = DEFAULT_STOP_PCT,
    max_hold_days: int = DEFAULT_MAX_HOLD_DAYS,
    bias_filter: str | None = None,
) -> list[dict[str, Any]]:
    tps = take_profit_pcts or list(DEFAULT_TAKE_PROFITS)
    rows: list[dict[str, Any]] = []
    for raw in tickers:
        t = raw.strip()
        if not t or t.startswith("#"):
            continue
        try:
            row = analyze_swing(
                t,
                exchange,
                take_profit_pcts=tps,
                stop_pct=stop_pct,
                max_hold_days=max_hold_days,
            )
            rows.append(row)
        except Exception as e:
            rows.append(
                {
                    "ticker": t.upper().replace(".NS", "").replace(".BO", ""),
                    "symbol": normalize_yahoo_symbol(t, exchange),
                    "bias": "AVOID",
                    "setup_score": None,
                    "error": str(e),
                }
            )

    bias_order = {"LONG": 0, "WAIT": 1, "AVOID": 2}
    rows.sort(
        key=lambda r: (
            bias_order.get(str(r.get("bias")), 9),
            -(r.get("setup_score") or -999),
        )
    )
    if bias_filter:
        bf = bias_filter.upper()
        rows = [r for r in rows if str(r.get("bias", "")).upper() == bf or r.get("error")]
    return rows
