# Research layer (stock_agent extraction)

## Status
Useful ideas/code from `stock_agent/` were extracted into `backend/research/` and exposed under `/research/*`.

## Canonical vs reference
- **Product:** `backend/research/*` + `backend/api/research.py`
- **Reference CLI only:** `stock_agent/` (cleaned single set — no duplicate zip/folders)

## Wired into product
1. **Recommendations** — `portfolio_service.refresh_prices_and_recs` calls `get_momentum_signals` (RSI-14, SMA-20, 15m TTL) and passes them into `RecommendationEngine.evaluate`. UI shows RSI/SMA20 on `/recommendations`.
2. **Screener page** — `/screener` → `POST /research/screen` (manual tickers or load from a watchlist bucket). Nav item in sidebar.
3. Holding detail news/shareholding — still available via API; UI tabs later.
4. Backtest stays in `stock_agent` until a Pro job is designed.

See `docs/research-integration.md`.
