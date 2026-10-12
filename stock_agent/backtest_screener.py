"""
Backtesting Module — validates your swing-trade scoring rules against real
historical data, so you know whether a signal actually has an edge before
risking money on it.

IMPORTANT — what this does and doesn't prove:
- The TECHNICAL score (trend/RSI/MACD/volume/support-resistance) is fully
  causal — at each historical bar it only uses data available up to that
  bar, so results are not lookahead-biased.
- FUNDAMENTALS (P/E, ROE, debt/equity, earnings growth) are only available
  as a CURRENT snapshot from yfinance — there's no free historical
  fundamentals feed. So this module backtests the TECHNICAL rules on their
  own, which is the rigorous, trustworthy part. Fundamentals stay a manual
  sanity-check layer on top, not something we can honestly backtest for free.
- Past performance of a rule on historical data is still not a guarantee of
  future results — markets change regimes. Use this to reject clearly bad
  rules and rough-size expectations, not to over-trust a "great" backtest.

Usage:
    python backtest_screener.py RELIANCE.NS
    python backtest_screener.py --watchlist watchlist.txt --years 5
    python backtest_screener.py RELIANCE.NS --threshold 4 --risk-reward 2.5 --max-hold 15
"""

import argparse
import warnings
import pandas as pd
import numpy as np
import pandas_ta as ta
from backtesting import Backtest, Strategy

from stock_report import fetch_history

warnings.filterwarnings("ignore")


# ---------------------------------------------------------------------------
# 1. VECTORIZED, CAUSAL TECHNICAL SCORE (mirrors daily_screener.py's rules)
# ---------------------------------------------------------------------------

def compute_technical_score_series(df: pd.DataFrame) -> pd.DataFrame:
    """
    Recomputes the same technical scoring logic as daily_screener.py, but as
    a rolling time series (one score per historical bar) instead of a single
    latest-bar snapshot. Every input is trailing/rolling, so there is no
    lookahead bias — the score at bar t only uses data up to and including t.
    """
    out = df.copy()
    close, high, low, vol = out["close"], out["high"], out["low"], out["volume"]

    out["rsi"] = ta.rsi(close, length=14)
    out["sma20"] = ta.sma(close, length=20)
    out["sma50"] = ta.sma(close, length=50)
    out["sma200"] = ta.sma(close, length=200)
    macd = ta.macd(close)
    out["macd_line"] = macd.iloc[:, 0]
    out["macd_signal"] = macd.iloc[:, 2]
    out["atr"] = ta.atr(high, low, close, length=14)
    out["vol_avg20"] = vol.rolling(20).mean()
    out["support60"] = low.rolling(60).min()
    out["resistance60"] = high.rolling(60).max()
    out["ret_1m"] = close.pct_change(21) * 100
    out["ret_3m"] = close.pct_change(63) * 100

    uptrend = (out["sma20"] > out["sma50"]) & (out["sma50"] > out["sma200"])
    downtrend = (out["sma20"] < out["sma50"]) & (out["sma50"] < out["sma200"])

    score = pd.Series(0.0, index=out.index)

    # RSI component
    score += np.where((out["rsi"].between(35, 55)) & uptrend, 2, 0)
    score += np.where(out["rsi"] < 30, 1, 0)
    score -= np.where(out["rsi"] > 70, 2, 0)

    # Trend component
    score += np.where(uptrend, 2, 0)
    score -= np.where(downtrend, 2, 0)

    # MACD component
    score += np.where(out["macd_line"] > out["macd_signal"], 1, 0)

    # Volume component
    score += np.where(vol > 1.5 * out["vol_avg20"], 1, 0)

    # Support/resistance proximity
    near_support = close <= out["support60"] * 1.03
    near_resistance = close >= out["resistance60"] * 0.97
    score += np.where(near_support, 1, 0)
    score -= np.where(near_resistance, 1, 0)

    # Momentum component
    score += np.where((out["ret_1m"] > 0) & (out["ret_3m"] > 0), 1, 0)

    out["score"] = score
    return out


# ---------------------------------------------------------------------------
# 2. BACKTEST STRATEGY
# ---------------------------------------------------------------------------

def make_strategy(threshold: float, risk_reward: float, max_hold_days: int):
    """Factory so CLI params can be baked into the Strategy class."""

    class SwingScoreStrategy(Strategy):
        entry_threshold = threshold
        rr = risk_reward
        max_hold = max_hold_days

        def init(self):
            self.score = self.I(lambda: self.data.score, name="score")
            self.support = self.I(lambda: self.data.support60, name="support60")
            self.atr = self.I(lambda: self.data.atr, name="atr")
            self.entry_bar = None

        def next(self):
            price = self.data.Close[-1]

            if self.position:
                # Time-based exit: don't let a swing trade drift indefinitely
                if self.entry_bar is not None and (len(self.data) - 1 - self.entry_bar) >= self.max_hold:
                    self.position.close()
                    self.entry_bar = None
                return

            if self.score[-1] >= self.entry_threshold:
                support = self.support[-1]
                atr = self.atr[-1]
                if np.isnan(support) or np.isnan(atr):
                    return
                stop_loss = support - atr
                risk = price - stop_loss
                if risk <= 0:
                    return
                target = price + self.rr * risk
                self.buy(sl=stop_loss, tp=target)
                self.entry_bar = len(self.data) - 1

    return SwingScoreStrategy


# ---------------------------------------------------------------------------
# 3. RUN
# ---------------------------------------------------------------------------

def run_backtest(symbol: str, years: int = 5, threshold: float = 3,
                  risk_reward: float = 2.0, max_hold_days: int = 15,
                  cash: float = 100_000, commission: float = 0.0005):
    df = fetch_history(symbol, period=f"{years}y" if years <= 10 else "max")
    scored = compute_technical_score_series(df)
    scored = scored.dropna(subset=["sma200", "atr", "support60"])  # need full indicator warmup

    # backtesting.py requires capitalized OHLCV column names
    bt_df = scored.rename(columns={
        "open": "Open", "high": "High", "low": "Low", "close": "Close", "volume": "Volume"
    })

    strategy_cls = make_strategy(threshold, risk_reward, max_hold_days)
    bt = Backtest(bt_df, strategy_cls, cash=cash, commission=commission, exclusive_orders=True)
    stats = bt.run()
    return stats, bt


def summarize(symbol: str, stats) -> dict:
    return {
        "symbol": symbol,
        "trades": stats["# Trades"],
        "win_rate_pct": round(stats["Win Rate [%]"], 1) if stats["# Trades"] else None,
        "total_return_pct": round(stats["Return [%]"], 1),
        "buy_hold_return_pct": round(stats["Buy & Hold Return [%]"], 1),
        "max_drawdown_pct": round(stats["Max. Drawdown [%]"], 1),
        "avg_trade_pct": round(stats["Avg. Trade [%]"], 2) if stats["# Trades"] else None,
        "best_trade_pct": round(stats["Best Trade [%]"], 2) if stats["# Trades"] else None,
        "worst_trade_pct": round(stats["Worst Trade [%]"], 2) if stats["# Trades"] else None,
        "sharpe": round(stats["Sharpe Ratio"], 2) if not np.isnan(stats["Sharpe Ratio"]) else None,
        "profit_factor": round(stats["Profit Factor"], 2) if "Profit Factor" in stats and not pd.isna(stats["Profit Factor"]) else None,
    }


def main():
    parser = argparse.ArgumentParser(description="Backtest the swing-trade scoring rules against history")
    parser.add_argument("symbols", nargs="*")
    parser.add_argument("--watchlist", help="Text file, one symbol per line")
    parser.add_argument("--years", type=int, default=5, help="Years of history to test (default 5)")
    parser.add_argument("--threshold", type=float, default=3, help="Min score to trigger a buy (default 3)")
    parser.add_argument("--risk-reward", type=float, default=2.0, help="Target = entry + RR x risk (default 2.0)")
    parser.add_argument("--max-hold", type=int, default=15, help="Max trading days to hold a position (default 15)")
    parser.add_argument("--plot", help="Symbol to render an interactive HTML plot for, e.g. RELIANCE.NS")
    parser.add_argument("--save", default="backtest_results.csv")
    args = parser.parse_args()

    symbols = list(args.symbols)
    if args.watchlist:
        with open(args.watchlist) as fh:
            symbols += [line.strip() for line in fh if line.strip() and not line.startswith("#")]

    if not symbols:
        print("No symbols given. Example: python backtest_screener.py RELIANCE.NS --years 5")
        return

    rows = []
    for sym in symbols:
        try:
            stats, bt = run_backtest(sym, years=args.years, threshold=args.threshold,
                                      risk_reward=args.risk_reward, max_hold_days=args.max_hold)
            row = summarize(sym, stats)
            rows.append(row)
            print(f"\n{sym}: {row['trades']} trades | win rate {row['win_rate_pct']}% | "
                  f"strategy return {row['total_return_pct']}% vs buy&hold {row['buy_hold_return_pct']}% | "
                  f"max drawdown {row['max_drawdown_pct']}%")

            if args.plot == sym:
                out_path = f"{sym.replace('.', '_')}_backtest.html"
                bt.plot(filename=out_path, open_browser=False)
                print(f"  Saved interactive chart to {out_path}")
        except Exception as e:
            print(f"[!] Skipped {sym}: {e}")

    if rows:
        result_df = pd.DataFrame(rows).sort_values("total_return_pct", ascending=False)
        print("\n" + "=" * 100)
        print("  BACKTEST SUMMARY — did the scoring rule actually beat buy & hold?")
        print("=" * 100)
        print(result_df.to_string(index=False))
        result_df.to_csv(args.save, index=False)
        print(f"\nSaved full results to {args.save}")

        beat_bh = (result_df["total_return_pct"] > result_df["buy_hold_return_pct"]).sum()
        print(f"\nStrategy beat buy & hold on {beat_bh}/{len(result_df)} stocks tested.")
        print("If that number is low, the rules need tuning before you trust them live —")
        print("try adjusting --threshold, --risk-reward, or --max-hold and re-run.")


if __name__ == "__main__":
    main()
