# NSE master = ISIN / symbol source of truth

## File
- `data/stock_list_database.csv` — admin stock list (symbol, name_of_company, isin_number, series, report_type, …)
- Loaded into SQLite `master_stocks` on startup if the table is empty
- Admin can force reload: **Reports → Import data → Reload stock_list_database.csv** (`POST /import/master/sync-local?force=true`)

## Mapping rules (all imports)
1. **Holdings / broker trades:** match by **ISIN** first, else **symbol**
2. **Watchlist:** match by **symbol** first, else **isin_number** (`prefer_symbol=True`)
3. Never by company name for identity (broker names vary)
4. **Finance Instrument ID = BSE code** — optional; never treat as ISIN
5. On match: overwrite ticker / ISIN / company_name / exchange / asset_type from master

## LTP
Symbol / ISIN first; BSE code (FID) only if those fail — see `brain/21-identity-ltp-priority.md`.

Applies to:
- Broker holdings CSV import
- Watchlist CSV import (FID optional, stored separately)
- Broker trading-file import (`/broker-trades`)
- Cross-links: **symbol** primary, **ISIN** secondary, **BSE/FID** LTP fallback only

## Manual map (trading file)
- Unmatched = not found in master (not “not in holdings”)
- UI searches master: `GET /broker-trades/master/search?q=`
- Persist: `POST /broker-trades/map-to-master`

## Code
- `backend/services/master_lookup.py` — `resolve_master` / `apply_master_identity` / `search_master`
- `backend/services/azure_nse.py` — `LOCAL_MASTER_CSV`, `sync_nse_master_from_local_csv`, `ensure_nse_master`
- `backend/services/import_service.py` — holdings + watchlist + master import (`report_type` → exchange)
- `backend/services/broker_trades/service.py` — resolve + `map_to_master`
