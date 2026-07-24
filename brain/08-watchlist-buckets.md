# Watchlist buckets

- Multiple named buckets (create / rename / delete; at least one required).
- Max **100** stocks per bucket.
- Per stock: LTP, today H/L, 3M/6M/1Y/3Y/5Y/All H/L, recommended buy/sell, user alert buy/sell.
- Alerts editable inline; bell when LTP crosses alert.
- Analytics via yfinance max history (15m cache). Detail: `GET /watchlist/{id}`.
