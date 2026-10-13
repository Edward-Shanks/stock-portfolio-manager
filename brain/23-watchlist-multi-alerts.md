# Watchlist multi-level alerts

## Model
- Table `watchlist_alerts`: per-stock levels with `side` (`BUY`/`SELL`), `price`, optional `label`, `status` (`active` | `triggered` | `dismissed`).
- Max **5 alerts per side** per stock.
- Legacy `watchlist_items.alert_buy_price` / `alert_sell_price` stay synced as the **primary** display level (prefer triggered, else nearest buy/sell).
- On DB init, existing single buy/sell prices are seeded into `watchlist_alerts`.

## Triggering
- Sticky: when LTP ≤ buy price or LTP ≥ sell price, status → `triggered` (does not auto-clear when price moves away).
- User can **Done** (dismiss), **Re-arm** (active again), or delete.
- Evaluation runs during watchlist enrich (`GET /watchlist/{id}`).

## API
- `GET /watchlist/alerts/triggered` — inbox payload (ticker, bucket, LTP, side, price).
- `POST /watchlist/items/{id}/alerts` — `{ side, price, label? }`
- `PATCH /watchlist/alerts/{id}` — price / label / status
- `DELETE /watchlist/alerts/{id}`
- Legacy `PATCH /watchlist/items/{id}` with `alert_buy_price` / `alert_sell_price` still maps onto multi-level rows.

## UI
- Watchlist columns: summary pill (primary price + `+N`) → popover to add/manage levels.
- Bucket toolbar: **Triggered (n)** filter (`?filter=triggered`).
- App header **bell** inbox: fired alerts across all buckets; deep-link to `/watchlist?bucket=&ticker=`; “View all on Watchlist”.
