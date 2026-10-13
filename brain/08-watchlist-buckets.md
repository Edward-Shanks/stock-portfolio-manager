# Watchlist buckets

- Multiple named buckets (create / rename / delete; at least one required).
- Max **100** stocks per bucket.
- Per stock: LTP, today H/L, 3M/6M/1Y/3Y/5Y/All H/L, recommended buy/sell, multi-level buy/sell alerts.
- Alerts: up to 5 levels per side; sticky trigger; header bell inbox + Watchlist **Triggered** filter. Detail: `brain/23-watchlist-multi-alerts.md`.
- Analytics via yfinance 10y history, parallel bulk fetch, SQLite `price_cache.range_json` (6h) + memory. Detail: `GET /watchlist/{id}` (`enrich=false` for instant shell).
- Global header search: `GET /watchlist/search?q=` across all buckets (ticker / company / ISIN) → navigate `/watchlist?bucket=&ticker=`.
