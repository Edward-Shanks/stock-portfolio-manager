# Broker trade-history import & analysis

Additive feature under **Reports → Import data → Trading file** (same area as Broker Holdings / Watchlist). Does **not** modify portal sell `trade_history` / Holdings sell / Watchlist sell-history panel.

Legacy `?tab=trading` opens **Import data**.

## Format (Groww-style)

Columns: Stock name, Symbol, ISIN, Type (BUY/SELL), Quantity, Value, Exchange (NSE/BSE), Exchange Order Id, Execution date and time (`DD-MM-YYYY hh:mm AM/PM`), Order status.

- Non-`Executed` rows skipped unless “Include non-Executed” is checked.
- Dedup: `(portfolio_id, exchange, exchange_order_id)`.
- Instrument key: master ISIN when matched, else raw ISIN / `SYM:{SYMBOL}`.

## Matching (NSE master = source of truth)

1. Auto: `resolve_master` by ISIN, then symbol (`data/stock_list_database.csv` → `master_stocks`).
2. Manual map: search master (`GET /broker-trades/master/search`) → `POST /broker-trades/map-to-master`.
3. Portfolio holdings/watchlist link is secondary (`portfolio_match_method`); UI “unmatched” means **not in NSE master**.

## Math

- Per-trade price = Value / Quantity.
- Avg buy/sell = Σ value / Σ qty by side.
- Running position + avg cost; sell realized = `(sell_price − avg_cost) × qty`.

## API (`/broker-trades`)

- `POST /preview`, `POST /commit`, `POST /commit-upload`
- `GET /imports`, `GET /instruments`, `GET /instruments/{key}`
- `GET /master/search?q=`
- `POST /map-to-master` `{ instrument_key, master_isin?, master_symbol? }`
- `POST /map` (legacy holdings/watchlist link)

## Tests

```bash
backend\.venv\Scripts\python.exe -m pytest backend/tests -q
```

## UI

- Reports → **Import data** embeds `TradingFileUpload` under Holdings / Watchlist cards
- **Imported instruments** table only while a preview is open (cross-check); cleared after import
- Detail: `/reports/trading/[key]` (back link → `?tab=import`)
- Additive **Broker history** links on Holdings card/table and Watchlist rows

## Files

- `backend/services/broker_trades/*`, `backend/api/broker_trades.py`
- `backend/services/master_lookup.py` (`search_master`, `resolve_master`)
- `src/components/broker-trades/trading-file-upload.tsx`
- `src/components/import/import-panel.tsx` (embeds trading upload)
- `src/hooks/use-broker-trades.ts`
