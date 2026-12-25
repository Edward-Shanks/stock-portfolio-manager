"""Generate a strictly public market snapshot JSON for GitHub Pages (no user data)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import yfinance as yf

PUBLIC_TICKERS = [
    "RELIANCE", "TCS", "INFY", "HDFCBANK", "ICICIBANK", "ITC", "SBIN",
    "BHARTIARTL", "LT", "WIPRO", "HINDUNILVR", "BAJFINANCE", "HCLTECH",
    "KOTAKBANK", "AXISBANK", "MARUTI", "SUNPHARMA", "TATAMOTORS", "TATASTEEL", "NTPC",
]

OUT_PATH = Path(__file__).resolve().parents[1] / "assets" / "data" / "market-snapshot.json"


def compute_rsi(closes, period=14):
    if len(closes) < period + 1:
        return None
    delta = closes.diff().dropna()
    gain = delta.clip(lower=0).rolling(period).mean()
    loss = (-delta.clip(upper=0)).rolling(period).mean()
    rs = gain / loss.replace(0, float("nan"))
    rsi = 100 - (100 / (1 + rs))
    val = rsi.iloc[-1]
    return round(float(val), 2) if val == val else None


def main() -> None:
    quotes = {}
    for sym in PUBLIC_TICKERS:
        try:
            t = yf.Ticker(f"{sym}.NS")
            hist = t.history(period="1y", auto_adjust=True)
            if hist is None or hist.empty:
                continue
            closes = hist["Close"]
            ltp = float(closes.iloc[-1])
            prev = float(closes.iloc[-2]) if len(closes) > 1 else ltp
            sma20 = float(closes.tail(20).mean()) if len(closes) >= 20 else None
            rsi = compute_rsi(closes, 14)
            quotes[f"{sym}:NSE"] = {
                "ticker": sym,
                "exchange": "NSE",
                "ltp": round(ltp, 2),
                "previous_close": round(prev, 2),
                "day_change_percent": round(((ltp - prev) / prev) * 100, 2) if prev else 0,
                "high": round(float(hist["High"].iloc[-1]), 2),
                "low": round(float(hist["Low"].iloc[-1]), 2),
                "week52_high": round(float(hist["High"].max()), 2),
                "week52_low": round(float(hist["Low"].min()), 2),
                "sma_20": round(sma20, 2) if sma20 is not None else None,
                "rsi_14": rsi,
            }
        except Exception as exc:
            print(f"Skipping {sym}: {exc}")

    payload = {
        "source": "github-actions-yfinance",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "note": "Public market snapshot only (no user portfolios or credentials).",
        "quotes": quotes,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {len(quotes)} public quotes to {OUT_PATH}")


if __name__ == "__main__":
    main()
