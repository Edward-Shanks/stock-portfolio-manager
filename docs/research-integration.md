# Research integration (from stock_agent)

Canonical product code lives in `backend/research/`.  
`stock_agent/` is a cleaned **reference** CLI only — do not import it from FastAPI.

## Endpoints (auth required)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/research/report/{ticker}?exchange=NSE` | Returns, technicals, swing levels, fundamentals |
| GET | `/research/score/{ticker}` | Single-symbol screener score + reasons |
| POST | `/research/screen` | `{ "tickers": ["TCS","INFY"], "top": 10 }` ranked shortlist |
| GET | `/research/news?q=Reliance%20Industries` | Google News RSS + tone hint |
| POST | `/research/shareholding` | Promoter trend (optional `nse` package) |

## Modules

| Module | Source idea | Notes |
|--------|-------------|--------|
| `backend/research/technicals.py` | `stock_report.py` | RSI/SMA/MACD/ATR via pandas (no pandas-ta) |
| `backend/research/screener.py` | `daily_screener.py` | Transparent score + risk flags |
| `backend/research/news.py` | `stock_news.py` | Keyword tone only |
| `backend/research/shareholding.py` | `shareholding_tracker.py` | Needs `pip install nse` |
| Backtest | `stock_agent/backtest_screener.py` | Kept as CLI reference; not wired yet |

## Next UI / product steps

1. ~~**Recommendations** — pass `rsi` / `sma20` from `compute_indicators` into `RecommendationEngine.evaluate`~~ **Done** via `get_momentum_signals` on price refresh.
2. ~~**Screener page** — `/screener` calling `POST /research/screen`~~ **Done**.
3. **Holding detail** — tabs: News (`/research/news`) + Research report + Shareholding.
4. **Backtest (Pro)** — later job wrapping `stock_agent/backtest_screener.py` or port of its strategy.

## Optional deps

```bash
# only if using shareholding endpoint
pip install nse

# only if running stock_agent CLI backtest
pip install pandas-ta backtesting
```
