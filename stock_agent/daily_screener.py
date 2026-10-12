"""
Daily Screener — ranks your watchlist and surfaces the most interesting
swing-trade candidates, combining technicals + fundamentals + risk flags
into one transparent, tunable score.

This is a RESEARCH SHORTLIST TOOL, not a prediction engine. Treat the
top-ranked names as "investigate these first", not "buy these".
Paper-trade any signal for several weeks before using real money.

Usage:
    python daily_screener.py --watchlist watchlist.txt
    python daily_screener.py RELIANCE.NS TCS.NS INFY.NS HDFCBANK.NS
"""

import argparse
import warnings
import pandas as pd

from stock_report import fetch_history, fetch_fundamentals, compute_indicators, suggest_levels, compute_returns

warnings.filterwarnings("ignore")


def score_stock(symbol: str) -> dict:
    df = fetch_history(symbol)
    ind = compute_indicators(df)
    lv = suggest_levels(df)
    fund = fetch_fundamentals(symbol)
    ret = compute_returns(df)

    score = 0
    reasons = []
    risk_flags = []

    # --- Technical component ---
    if ind["rsi_14"] is not None:
        if 35 <= ind["rsi_14"] <= 55 and ind["trend"] == "Uptrend":
            score += 2
            reasons.append("RSI healthy inside uptrend (not yet overbought)")
        elif ind["rsi_14"] < 30:
            score += 1
            reasons.append("Oversold — possible bounce setup")
        elif ind["rsi_14"] > 70:
            score -= 2
            risk_flags.append("RSI overbought — chasing here is risky")

    if ind["trend"] == "Uptrend":
        score += 2
        reasons.append("Price above 20/50/200 DMA (confirmed uptrend)")
    elif ind["trend"] == "Downtrend":
        score -= 2
        risk_flags.append("Downtrend — below all major moving averages")

    if ind["macd_signal"] == "Bullish crossover":
        score += 1
        reasons.append("MACD bullish crossover")

    if "Above avg" in ind["volume_signal"]:
        score += 1
        reasons.append("Volume spike — rising interest")

    if "buy zone" in lv["position_note"]:
        score += 1
        reasons.append("Price near recent support")
    elif "sell zone" in lv["position_note"]:
        score -= 1
        risk_flags.append("Price near recent resistance")

    # --- Fundamental component ---
    if fund.get("pe_ratio") and fund.get("pe_ratio") < 25:
        score += 1
        reasons.append(f"Reasonable P/E ({fund['pe_ratio']:.1f})")
    if fund.get("roe_pct") and fund["roe_pct"] > 15:
        score += 1
        reasons.append(f"Strong ROE ({fund['roe_pct']:.1f}%)")
    if fund.get("debt_to_equity") and fund["debt_to_equity"] > 100:
        score -= 1
        risk_flags.append(f"High debt/equity ({fund['debt_to_equity']:.0f})")
    if fund.get("earnings_growth_pct") and fund["earnings_growth_pct"] > 15:
        score += 1
        reasons.append(f"Strong earnings growth ({fund['earnings_growth_pct']:.1f}%)")
    elif fund.get("earnings_growth_pct") and fund["earnings_growth_pct"] < 0:
        score -= 1
        risk_flags.append("Earnings growth negative")

    # --- Momentum component ---
    if ret.get("1M") and ret.get("3M"):
        if ret["1M"] > 0 and ret["3M"] > 0:
            score += 1
            reasons.append("Positive momentum across 1M and 3M")
        if ret["1M"] < -10:
            risk_flags.append(f"Sharp 1M drop ({ret['1M']}%) — check news before buying the dip")

    return {
        "symbol": symbol,
        "company": fund.get("company_name"),
        "score": score,
        "close": ind["close"],
        "trend": ind["trend"],
        "rsi_14": ind["rsi_14"],
        "1M_return_pct": ret.get("1M"),
        "3M_return_pct": ret.get("3M"),
        "suggested_entry_near": lv["support_60d"],
        "suggested_stop_loss": lv["suggested_stop_loss"],
        "suggested_target": lv["suggested_target"],
        "reasons": "; ".join(reasons),
        "risk_flags": "; ".join(risk_flags) if risk_flags else "None flagged",
    }


def run_screener(symbols: list[str]) -> pd.DataFrame:
    rows = []
    for sym in symbols:
        try:
            rows.append(score_stock(sym))
        except Exception as e:
            print(f"[!] Skipped {sym}: {e}")
    df = pd.DataFrame(rows).sort_values("score", ascending=False).reset_index(drop=True)
    return df


def main():
    parser = argparse.ArgumentParser(description="Daily watchlist screener / ranker")
    parser.add_argument("symbols", nargs="*")
    parser.add_argument("--watchlist", help="Text file, one symbol per line")
    parser.add_argument("--save", default="daily_screener_output.csv")
    parser.add_argument("--top", type=int, default=10)
    args = parser.parse_args()

    symbols = list(args.symbols)
    if args.watchlist:
        with open(args.watchlist) as fh:
            symbols += [line.strip() for line in fh if line.strip() and not line.startswith("#")]

    if not symbols:
        print("No symbols given. Example: python daily_screener.py RELIANCE.NS TCS.NS")
        return

    df = run_screener(symbols)

    pd.set_option("display.width", 160)
    pd.set_option("display.max_colwidth", 60)
    print("\n" + "=" * 100)
    print(f"  DAILY SHORTLIST — top {min(args.top, len(df))} of {len(df)} scanned")
    print("  (Research shortlist only — not a buy/sell instruction. Verify manually.)")
    print("=" * 100)
    cols = ["symbol", "company", "score", "close", "trend", "rsi_14",
            "1M_return_pct", "suggested_entry_near", "suggested_stop_loss", "suggested_target"]
    print(df[cols].head(args.top).to_string(index=False))

    print("\n-- Reasons & risk flags for top picks --")
    for _, row in df.head(args.top).iterrows():
        print(f"\n{row['symbol']} (score {row['score']}):")
        print(f"  Why:  {row['reasons']}")
        print(f"  Risk: {row['risk_flags']}")

    df.to_csv(args.save, index=False)
    print(f"\nFull ranked table saved to {args.save}")


if __name__ == "__main__":
    main()
