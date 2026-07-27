# Yahoo fundamentals (sector / industry / market cap)

## Purpose
Enrich each equity holding from Yahoo Finance so Overview allocations use live metadata instead of CSV-only or hard-coded symbol lists.

## Fields
Stored on `holdings` (and optional `master_stocks`):
- `sector` — Yahoo `info.sector`
- `industry` — Yahoo `info.industry`
- `market_cap` — Yahoo `info.marketCap` (INR for `.NS`/`.BO`)

## When fetched
During `POST /prices/refresh` / recommendation refresh (`portfolio_service.refresh_prices_and_recs`):
- For EQUITY tickers when sector, industry, or market_cap is missing
- Or whenever `force=True` (header Refresh)

Cached in-memory under `fund:{TICKER:EXCH}` for **24 hours** (`price_service.get_fundamentals`).

## Overview usage
- **Market cap** donut — `classify_market_cap(..., market_cap=h.market_cap)` with SEBI-style ₹20k Cr / ₹5k Cr thresholds; falls back to symbol lists if cap unknown
- **Sector allocation** — `h.sector` (Yahoo)
- **Industry allocation** — `h.industry` (Yahoo)
- Investment distribution rows show sector · industry · market cap

## Note
First refresh after import can be slower (one Yahoo `info` call per unique ticker). Subsequent refreshes reuse the 24h cache.
