"""
Technicals & fundamentals research helpers.

Adapted from stock_agent/stock_report.py for Stock Watcher.
Uses pandas/numpy only (no pandas-ta) so it fits the existing backend deps.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
import yfinance as yf


RETURN_WINDOWS = {
    "1W": 5,
    "1M": 21,
    "2M": 42,
    "3M": 63,
    "6M": 126,
    "1Y": 252,
    "3Y": 756,
    "5Y": 1260,
}


def normalize_yahoo_symbol(ticker: str, exchange: str = "NSE") -> str:
    t = ticker.strip().upper()
    if t.endswith(".NS") or t.endswith(".BO"):
        return t
    suffix = ".BO" if exchange.upper() in {"BSE", "BO"} else ".NS"
    return f"{t}{suffix}"


def fetch_history(symbol: str, period: str = "max") -> pd.DataFrame:
    """Daily OHLCV history. Symbol should be Yahoo form (e.g. RELIANCE.NS)."""
    df = yf.Ticker(symbol).history(period=period, auto_adjust=True)
    if df is None or df.empty:
        raise ValueError(f"No price data for '{symbol}'")
    df = df.copy()
    df.index = pd.to_datetime(df.index).tz_localize(None)
    df.columns = [str(c).lower() for c in df.columns]
    return df


def fetch_fundamentals(symbol: str) -> dict[str, Any]:
    info: dict[str, Any] = {}
    try:
        info = yf.Ticker(symbol).info or {}
    except Exception:
        info = {}

    def g(key: str):
        return info.get(key)

    mcap = g("marketCap")
    return {
        "company_name": g("longName") or g("shortName"),
        "sector": g("sector"),
        "industry": g("industry"),
        "market_cap": float(mcap) if mcap else None,
        "market_cap_cr": round(mcap / 1e7, 1) if mcap else None,
        "pe_ratio": g("trailingPE"),
        "forward_pe": g("forwardPE"),
        "pb_ratio": g("priceToBook"),
        "eps_ttm": g("trailingEps"),
        "dividend_yield_pct": round(g("dividendYield") * 100, 2) if g("dividendYield") else None,
        "roe_pct": round(g("returnOnEquity") * 100, 2) if g("returnOnEquity") else None,
        "debt_to_equity": g("debtToEquity"),
        "profit_margin_pct": round(g("profitMargins") * 100, 2) if g("profitMargins") else None,
        "revenue_growth_pct": round(g("revenueGrowth") * 100, 2) if g("revenueGrowth") else None,
        "earnings_growth_pct": round(g("earningsGrowth") * 100, 2) if g("earningsGrowth") else None,
        "week52_high": g("fiftyTwoWeekHigh"),
        "week52_low": g("fiftyTwoWeekLow"),
        "insider_holding_pct": round(g("heldPercentInsiders") * 100, 2)
        if g("heldPercentInsiders")
        else None,
        "institutional_holding_pct": round(g("heldPercentInstitutions") * 100, 2)
        if g("heldPercentInstitutions")
        else None,
        "beta": g("beta"),
        "current_price": g("currentPrice") or g("regularMarketPrice"),
        "target_mean_price": g("targetMeanPrice"),
        "recommendation": g("recommendationKey"),
    }


def compute_returns(df: pd.DataFrame) -> dict[str, float | None]:
    closes = df["close"]
    latest = float(closes.iloc[-1])
    out: dict[str, float | None] = {}
    for label, bars in RETURN_WINDOWS.items():
        if len(closes) > bars:
            past = float(closes.iloc[-bars - 1])
            out[label] = round((latest / past - 1) * 100, 2) if past else None
        else:
            out[label] = None
    first = float(closes.iloc[0])
    out["lifetime"] = round((latest / first - 1) * 100, 2) if first else None
    return out


def _rsi(close: pd.Series, length: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / length, min_periods=length, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / length, min_periods=length, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


def _macd(close: pd.Series) -> tuple[pd.Series, pd.Series, pd.Series]:
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    line = ema12 - ema26
    signal = line.ewm(span=9, adjust=False).mean()
    hist = line - signal
    return line, signal, hist


def _atr(high: pd.Series, low: pd.Series, close: pd.Series, length: int = 14) -> pd.Series:
    prev_close = close.shift(1)
    tr = pd.concat(
        [(high - low), (high - prev_close).abs(), (low - prev_close).abs()],
        axis=1,
    ).max(axis=1)
    return tr.ewm(alpha=1 / length, min_periods=length, adjust=False).mean()


def compute_indicators(df: pd.DataFrame) -> dict[str, Any]:
    close, high, low, vol = df["close"], df["high"], df["low"], df["volume"]
    rsi = _rsi(close, 14)
    sma20 = close.rolling(20).mean()
    sma50 = close.rolling(50).mean()
    sma200 = close.rolling(200).mean()
    macd_line, macd_sig, _ = _macd(close)
    atr = _atr(high, low, close, 14)
    avg_vol_20 = vol.rolling(20).mean()

    latest_close = float(close.iloc[-1])
    latest_rsi = float(rsi.iloc[-1]) if not pd.isna(rsi.iloc[-1]) else None
    latest_atr = float(atr.iloc[-1]) if not pd.isna(atr.iloc[-1]) else None
    s20 = float(sma20.iloc[-1]) if not pd.isna(sma20.iloc[-1]) else None
    s50 = float(sma50.iloc[-1]) if not pd.isna(sma50.iloc[-1]) else None
    s200 = float(sma200.iloc[-1]) if not pd.isna(sma200.iloc[-1]) else None
    ml = float(macd_line.iloc[-1]) if not pd.isna(macd_line.iloc[-1]) else None
    ms = float(macd_sig.iloc[-1]) if not pd.isna(macd_sig.iloc[-1]) else None

    if s20 is not None and s50 is not None and s200 is not None:
        if s20 > s50 > s200:
            trend = "Uptrend"
        elif s20 < s50 < s200:
            trend = "Downtrend"
        else:
            trend = "Sideways/Mixed"
    else:
        trend = "Unknown"

    rsi_signal = (
        "Overbought (>70)"
        if latest_rsi is not None and latest_rsi > 70
        else "Oversold (<30)"
        if latest_rsi is not None and latest_rsi < 30
        else "Neutral"
    )
    macd_signal_txt = (
        "Bullish crossover" if ml is not None and ms is not None and ml > ms else "Bearish crossover"
    )
    vol_signal = (
        "Above avg (interest building)"
        if not pd.isna(avg_vol_20.iloc[-1]) and float(vol.iloc[-1]) > 1.5 * float(avg_vol_20.iloc[-1])
        else "Normal"
    )

    return {
        "close": round(latest_close, 2),
        "rsi_14": round(latest_rsi, 1) if latest_rsi is not None else None,
        "rsi_signal": rsi_signal,
        "sma20": round(s20, 2) if s20 is not None else None,
        "sma50": round(s50, 2) if s50 is not None else None,
        "sma200": round(s200, 2) if s200 is not None else None,
        "trend": trend,
        "macd_signal": macd_signal_txt,
        "atr_14": round(latest_atr, 2) if latest_atr is not None else None,
        "volume_signal": vol_signal,
        "volume_today": int(vol.iloc[-1]) if not pd.isna(vol.iloc[-1]) else None,
        "avg_volume_20d": int(avg_vol_20.iloc[-1]) if not pd.isna(avg_vol_20.iloc[-1]) else None,
    }


def suggest_levels(
    df: pd.DataFrame,
    lookback: int = 60,
    risk_reward: float = 2.0,
) -> dict[str, Any]:
    recent = df.tail(lookback)
    close = float(df["close"].iloc[-1])
    atr = _atr(df["high"], df["low"], df["close"], 14).iloc[-1]
    atr_v = float(atr) if not pd.isna(atr) else 0.0

    support = float(recent["low"].min())
    resistance = float(recent["high"].max())
    stop_loss = round(support - atr_v, 2)
    risk_per_share = round(close - stop_loss, 2)
    target = round(close + risk_reward * risk_per_share, 2) if risk_per_share > 0 else None

    if close <= support * 1.03:
        position = "Near support (potential buy zone)"
    elif close >= resistance * 0.97:
        position = "Near resistance (caution / potential sell zone)"
    else:
        position = "Mid-range"

    return {
        "current_price": round(close, 2),
        "support_60d": round(support, 2),
        "resistance_60d": round(resistance, 2),
        "position_note": position,
        "suggested_stop_loss": stop_loss,
        "risk_per_share": risk_per_share,
        "suggested_target": target,
        "risk_reward_ratio": f"1:{risk_reward}",
    }


# Lightweight TTL cache for RSI/SMA used during portfolio refresh
_indicator_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_INDICATOR_TTL_SEC = 900  # 15 minutes


def get_momentum_signals(
    ticker: str,
    exchange: str = "NSE",
    *,
    force: bool = False,
) -> dict[str, Any]:
    """
    RSI-14 + SMA-20 for recommendation engine.
    Uses 1y history (enough for SMA200 internally) with a short memory TTL.
    """
    import time

    symbol = normalize_yahoo_symbol(ticker, exchange)
    now = time.time()
    if not force:
        cached = _indicator_cache.get(symbol)
        if cached and now - cached[0] < _INDICATOR_TTL_SEC:
            return dict(cached[1])

    try:
        df = fetch_history(symbol, period="1y")
        ind = compute_indicators(df)
        out = {
            "rsi": ind.get("rsi_14"),
            "sma20": ind.get("sma20"),
            "sma50": ind.get("sma50"),
            "sma200": ind.get("sma200"),
            "trend": ind.get("trend"),
            "macd_signal": ind.get("macd_signal"),
            "cached": False,
        }
    except Exception:
        out = {
            "rsi": None,
            "sma20": None,
            "sma50": None,
            "sma200": None,
            "trend": None,
            "macd_signal": None,
            "cached": False,
            "error": True,
        }

    _indicator_cache[symbol] = (now, {**out, "cached": True})
    return out


def stock_research_report(
    ticker: str,
    exchange: str = "NSE",
    *,
    include_fundamentals: bool = True,
) -> dict[str, Any]:
    symbol = normalize_yahoo_symbol(ticker, exchange)
    df = fetch_history(symbol)
    report = {
        "symbol": symbol,
        "ticker": ticker.upper().replace(".NS", "").replace(".BO", ""),
        "exchange": exchange.upper(),
        "as_of": datetime.now(timezone.utc).isoformat(),
        "returns_pct": compute_returns(df),
        "technicals": compute_indicators(df),
        "trade_levels": suggest_levels(df),
        "fundamentals": fetch_fundamentals(symbol) if include_fundamentals else {},
    }
    return report
