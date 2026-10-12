"""
Personal Stock Research Assistant — Core Engine
=================================================

Pulls price history + fundamentals (via yfinance, free & broker-independent),
computes multi-timeframe returns, technical indicators, and suggested
swing-trade entry/stop-loss/target levels for a personal research dashboard.

FOR PERSONAL, NON-COMMERCIAL USE ONLY.
This tool does NOT give financial advice. All output is a research aid to
speed up the checks you'd otherwise do manually — verify everything yourself
before risking real money, and paper-trade any signal before trusting it.

Usage:
    python stock_report.py RELIANCE.NS TCS.NS INFY.NS
    python stock_report.py --watchlist watchlist.txt
    python stock_report.py RELIANCE.NS --save report.csv
"""

import sys
import argparse
import warnings
from datetime import datetime, timedelta

import pandas as pd
import numpy as np
import yfinance as yf
import pandas_ta as ta

warnings.filterwarnings("ignore")

pd.set_option("display.width", 140)
pd.set_option("display.max_columns", 20)


# ---------------------------------------------------------------------------
# 1. DATA FETCHING
# ---------------------------------------------------------------------------

def fetch_history(symbol: str, period: str = "max") -> pd.DataFrame:
    """
    Download full daily price history for a symbol.
    Indian NSE symbols need a '.NS' suffix (e.g. 'RELIANCE.NS'),
    BSE symbols need '.BO' (e.g. 'RELIANCE.BO').
    """
    df = yf.Ticker(symbol).history(period=period, auto_adjust=True)
    if df.empty:
        raise ValueError(f"No price data returned for '{symbol}'. Check the symbol/suffix.")
    df.index = pd.to_datetime(df.index).tz_localize(None)
    df.columns = [c.lower() for c in df.columns]
    return df


def fetch_fundamentals(symbol: str) -> dict:
    """
    Pull key fundamental fields via yfinance. Coverage for Indian small/mid
    caps can be patchy — missing fields are returned as None rather than
    raising, so the rest of the report still works.
    """
    info = {}
    try:
        info = yf.Ticker(symbol).info
    except Exception:
        pass

    def g(key):
        return info.get(key)

    return {
        "company_name": g("longName") or g("shortName"),
        "sector": g("sector"),
        "industry": g("industry"),
        "market_cap_cr": round(g("marketCap") / 1e7, 1) if g("marketCap") else None,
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
        "52w_high": g("fiftyTwoWeekHigh"),
        "52w_low": g("fiftyTwoWeekLow"),
        "promoter_or_insider_holding_pct": round(g("heldPercentInsiders") * 100, 2) if g("heldPercentInsiders") else None,
        "institutional_holding_pct": round(g("heldPercentInstitutions") * 100, 2) if g("heldPercentInstitutions") else None,
        "beta": g("beta"),
        "current_price": g("currentPrice") or g("regularMarketPrice"),
        "target_mean_price": g("targetMeanPrice"),
        "recommendation": g("recommendationKey"),
    }


# ---------------------------------------------------------------------------
# 2. MULTI-TIMEFRAME RETURNS
# ---------------------------------------------------------------------------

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


def compute_returns(df: pd.DataFrame) -> dict:
    """% price change over standard lookback windows, plus lifetime return."""
    closes = df["close"]
    latest = closes.iloc[-1]
    out = {}

    for label, bars in RETURN_WINDOWS.items():
        if len(closes) > bars:
            past = closes.iloc[-bars - 1]
            out[label] = round((latest / past - 1) * 100, 2)
        else:
            out[label] = None  # not enough history yet

    first = closes.iloc[0]
    out["Lifetime"] = round((latest / first - 1) * 100, 2)
    return out


# ---------------------------------------------------------------------------
# 3. TECHNICAL INDICATORS
# ---------------------------------------------------------------------------

def compute_indicators(df: pd.DataFrame) -> dict:
    """RSI, moving averages, MACD, ATR, volume signal — the swing-trade toolkit."""
    close, high, low, vol = df["close"], df["high"], df["low"], df["volume"]

    rsi = ta.rsi(close, length=14)
    sma20 = ta.sma(close, length=20)
    sma50 = ta.sma(close, length=50)
    sma200 = ta.sma(close, length=200)
    macd = ta.macd(close)
    atr = ta.atr(high, low, close, length=14)
    avg_vol_20 = vol.rolling(20).mean()

    latest_close = close.iloc[-1]
    latest_rsi = rsi.iloc[-1] if rsi is not None else None
    latest_atr = atr.iloc[-1] if atr is not None else None

    macd_line = macd.iloc[-1, 0] if macd is not None else None
    macd_signal = macd.iloc[-1, 2] if macd is not None else None

    trend = "Uptrend" if (sma20.iloc[-1] > sma50.iloc[-1] > sma200.iloc[-1]) else \
            "Downtrend" if (sma20.iloc[-1] < sma50.iloc[-1] < sma200.iloc[-1]) else "Sideways/Mixed"

    rsi_signal = (
        "Overbought (>70)" if latest_rsi and latest_rsi > 70 else
        "Oversold (<30)" if latest_rsi and latest_rsi < 30 else
        "Neutral"
    )

    macd_signal_txt = "Bullish crossover" if (macd_line and macd_signal and macd_line > macd_signal) else "Bearish crossover"

    vol_signal = "Above avg (interest building)" if vol.iloc[-1] > 1.5 * avg_vol_20.iloc[-1] else "Normal"

    return {
        "close": round(latest_close, 2),
        "rsi_14": round(latest_rsi, 1) if latest_rsi is not None else None,
        "rsi_signal": rsi_signal,
        "sma20": round(sma20.iloc[-1], 2) if not pd.isna(sma20.iloc[-1]) else None,
        "sma50": round(sma50.iloc[-1], 2) if not pd.isna(sma50.iloc[-1]) else None,
        "sma200": round(sma200.iloc[-1], 2) if not pd.isna(sma200.iloc[-1]) else None,
        "trend": trend,
        "macd_signal": macd_signal_txt,
        "atr_14": round(latest_atr, 2) if latest_atr is not None else None,
        "volume_signal": vol_signal,
        "volume_today": int(vol.iloc[-1]),
        "avg_volume_20d": int(avg_vol_20.iloc[-1]) if not pd.isna(avg_vol_20.iloc[-1]) else None,
    }


# ---------------------------------------------------------------------------
# 4. SUPPORT / RESISTANCE + SUGGESTED SWING LEVELS
# ---------------------------------------------------------------------------

def suggest_levels(df: pd.DataFrame, lookback: int = 60, risk_reward: float = 2.0) -> dict:
    """
    Very simple, transparent rule-based levels — NOT a prediction:
    - Support  = recent swing low over `lookback` days
    - Resistance = recent swing high over `lookback` days
    - Suggested stop-loss = support minus 1x ATR buffer
    - Suggested target = entry + risk_reward x (entry - stop-loss)

    This mirrors the manual "where would I buy / where would I cut losses"
    check most swing traders do — it does not predict direction.
    """
    recent = df.tail(lookback)
    close = df["close"].iloc[-1]
    atr = ta.atr(df["high"], df["low"], df["close"], length=14).iloc[-1]

    support = recent["low"].min()
    resistance = recent["high"].max()

    stop_loss = round(support - atr, 2)
    risk_per_share = round(close - stop_loss, 2)
    target = round(close + risk_reward * risk_per_share, 2) if risk_per_share > 0 else None

    position = "Near support (potential buy zone)" if close <= support * 1.03 else \
               "Near resistance (caution / potential sell zone)" if close >= resistance * 0.97 else \
               "Mid-range"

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


# ---------------------------------------------------------------------------
# 5. FULL REPORT
# ---------------------------------------------------------------------------

def generate_report(symbol: str) -> dict:
    df = fetch_history(symbol)
    returns = compute_returns(df)
    indicators = compute_indicators(df)
    levels = suggest_levels(df)
    fundamentals = fetch_fundamentals(symbol)

    return {
        "symbol": symbol,
        "as_of": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "fundamentals": fundamentals,
        "returns_pct": returns,
        "technicals": indicators,
        "trade_levels": levels,
    }


def print_report(report: dict):
    s = report["symbol"]
    f = report["fundamentals"]
    r = report["returns_pct"]
    t = report["technicals"]
    lv = report["trade_levels"]

    print("=" * 78)
    print(f"  {s}  —  {f.get('company_name') or ''}")
    print(f"  Sector: {f.get('sector')}  |  Industry: {f.get('industry')}")
    print("=" * 78)

    print("\n-- RETURNS (%) --")
    print(pd.Series(r).to_string())

    print("\n-- TECHNICALS --")
    print(pd.Series(t).to_string())

    print("\n-- SUGGESTED SWING LEVELS (rule-based, NOT a prediction) --")
    print(pd.Series(lv).to_string())

    print("\n-- FUNDAMENTALS --")
    print(pd.Series(f).to_string())
    print("\n")


# ---------------------------------------------------------------------------
# 6. CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Personal stock research report generator")
    parser.add_argument("symbols", nargs="*", help="Symbols e.g. RELIANCE.NS TCS.NS")
    parser.add_argument("--watchlist", help="Path to a text file, one symbol per line")
    parser.add_argument("--save", help="Save summary table to this CSV path")
    args = parser.parse_args()

    symbols = list(args.symbols)
    if args.watchlist:
        with open(args.watchlist) as fh:
            symbols += [line.strip() for line in fh if line.strip() and not line.startswith("#")]

    if not symbols:
        print("No symbols given. Example: python stock_report.py RELIANCE.NS TCS.NS")
        sys.exit(1)

    summary_rows = []
    for sym in symbols:
        try:
            report = generate_report(sym)
            print_report(report)
            row = {"symbol": sym}
            row.update({f"ret_{k}": v for k, v in report["returns_pct"].items()})
            row.update(report["technicals"])
            row.update(report["trade_levels"])
            summary_rows.append(row)
        except Exception as e:
            print(f"[!] Skipped {sym}: {e}")

    if args.save and summary_rows:
        pd.DataFrame(summary_rows).to_csv(args.save, index=False)
        print(f"Saved summary table to {args.save}")


if __name__ == "__main__":
    main()
