# Global identity & LTP priority

## Identifiers

| Field | Meaning | Required? |
|-------|---------|-----------|
| **Symbol** (`ticker`) | Primary cross-portfolio key | Preferred / usually yes |
| **isin_number** (`isin`) | Real ISIN `INE…` | Preferred when available |
| **Finance Instrument ID** | **BSE / Groww scrip code** (e.g. `530843`) | **Optional** — not every company has one |

Never treat Finance Instrument ID as an ISIN.

## LTP / live quotes (`PriceService.get_quote`)

1. Resolve trading **symbol** from master via ISIN (if real) or symbol  
2. NSE + Groww by **symbol**  
3. Yahoo by **symbol** (`.NS` / `.BO`)  
4. **Only if all fail:** Groww **BSE** using Finance Instrument ID / BSE code  

Watchlist enrich passes `(ticker, exchange, finance_instrument_id, isin)`.

## Mapping (watchlist / broker / holdings)

- **Symbol** primary join  
- **ISIN** secondary identity  
- FID stored for BSE fallback only — never used as instrument_key / ISIN  

## Files

- `backend/pricing/service.py`, `backend/market/nse_client.py`
- `backend/services/master_lookup.py` (`normalize_bse_code`, `is_real_isin`)
- `backend/api/watchlist.py`, `backend/services/import_service.py`
