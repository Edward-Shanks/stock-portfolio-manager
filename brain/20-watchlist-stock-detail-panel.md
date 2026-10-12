# Watchlist stock detail panel

Click a watchlist ticker → right drawer (`StockTradeHistoryPanel`).

## Shows (current user’s portfolio only)

1. **LTP** + day change (from watchlist row enrichment)
2. **Recommended buy / sell** — range analytics (`recommended_buy_price` / `recommended_sell_price` from pricing settings)
3. **From your trading history** — avg buy/sell + `suggest_from_history` zones via `GET /broker-trades/instruments/{isin|symbol}`
4. **Broker trade timeline** — imported Groww-style trading file rows (SQLite `broker_trades`, scoped by `portfolio_id`)
5. **Portal sell records** — Holdings power-button sells (`trade_history`) — secondary

## Mapping / dates

- Timeline timestamps = trading-file column **Execution date and time** (`executed_at`)
- Lookup: real ISIN (`INE…`) → else watchlist **ticker** (`?symbol=CUPID`)
- Watchlist often had BSE scrip codes as “ISIN” (e.g. `530843.0`); those are healed to master ISIN on enrich

## Persistence

- Broker trades stay in **SQLite per portfolio** — no YAML for trade history
- `config/users.yaml` covers users / holdings / watchlists only (`brain/14-users-yaml-config.md`)

## Files

- `src/components/watchlist/stock-trade-history.tsx`
- `src/app/watchlist/page.tsx` (passes isin, ltp, recommended_*)
- `src/hooks/use-broker-trades.ts` (`useBrokerInstrument`, 404 → null)
