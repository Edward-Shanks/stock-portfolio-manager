# Sell recording & trade history

## Holdings
- Power icon next to **Status** opens **Record sell** (qty, price, notes)
- `POST /holdings/{id}/sell` reduces quantity or closes the position
- Creates a `trade_history` row (`side=SELL`) with invested / proceeds / P&L

## Watchlist
- Click a ticker to open the **stock detail** side panel (LTP, range recs, broker history, portal sells)
- See `brain/20-watchlist-stock-detail-panel.md`
- `GET /trades?ticker=SYMBOL` lists portal sells for the current user’s portfolio
- Broker file trades: `GET /broker-trades/instruments/{isin|symbol}`

## DB
- Table `trade_history` (created via `init_db` / `create_all`)
