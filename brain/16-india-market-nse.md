# India market adapter (NSE)

## What
Live India quotes + market open/closed for Stock Watcher.

## Quote chain (PriceService)
1. **NSE** `/api/quote-equity` (when Akamai allows)
2. **Groww** live LTP bridge (when NSE quotes return 403 — common from home IPs)
3. **Yahoo / yfinance** (always last resort)

Market **open/closed** always tries NSE `/api/marketStatus` (usually works even when quotes are blocked).

## Code
- `backend/market/nse_client.py` — session + status + NSE/Groww quotes
- `backend/pricing/service.py` — NSE/Groww first for NSE equities/ETFs, then yfinance
- `GET /market/status` — header badge
- Env: `PREFER_NSE_QUOTES=true` (set `false` to skip India sources and use Yahoo only)

## UI
Header shows **NSE Open / NSE Closed** (refreshes ~60s).

## Notes
- Quote `source` may be `nse`, `groww`, or `yfinance` depending on what succeeded.
- After NSE quote-equity 403, client cools down ~10 minutes before retrying NSE quotes (still uses Groww/Yahoo).
- Unofficial endpoints can rate-limit or change. Personal/research use.
- Inspired by the same idea as npm `nse-bse-api`, implemented in Python to fit FastAPI.
