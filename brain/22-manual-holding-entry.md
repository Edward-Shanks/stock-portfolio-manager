# Manual holding entry

## UI
Holdings → **Add holding**

1. Search/select **Symbol** (NSE master) → autofills **ISIN** + **company** (+ exchange/sector)
2. Enter **qty** + **average buy price**
3. Preview **invested** = qty × avg
4. Save → creates (or merges) holding, then refreshes LTP / value / P&L / recommendations

## API
`POST /holdings` JSON body (`HoldingCreate`):
`ticker`, `quantity`, `avg_buy_price`, optional `isin`, `company_name`, `exchange`, `sector`, `notes`

- Master resolve by symbol (prefer) / ISIN
- Same ISIN or ticker already held → **merge** with weighted avg cost
- Also writes `trade_history` **BUY** with `source=manual` (so Watchlist Trade Ledger / KPIs include it)
- Qty increase via `PATCH /holdings/{id}` also records a manual BUY for the delta
- Then `refresh_prices_and_recs` for table columns
- Startup backfill (gap): if holding qty > broker net qty and no linked `trade_history`, seed a manual BUY for the gap only (avoids double-counting broker history)

## Files
- `src/components/holdings/add-holding-form.tsx`
- `src/app/holdings/page.tsx`
- `src/hooks/use-portfolio.ts` → `useCreateHolding`
- `backend/api/holdings.py`, `backend/models/schemas.py` → `HoldingCreate`
