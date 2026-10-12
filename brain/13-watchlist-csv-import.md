# Watchlist CSV import

## Location
Reports → Import data → **Watchlist Stocks**

## Columns

| Column | Required | Maps to | Notes |
|--------|----------|---------|-------|
| Symbol | **Yes** | `ticker` | **Primary** key + LTP |
| Trade Company | **Yes** | `company_name` | Display |
| isin_number | Preferred | `isin` | Real ISIN (`INE…`); filled from master via Symbol if omitted |
| Finance Instrument ID | Optional | `finance_instrument_id` | **BSE / Groww scrip code** — not every stock has one; LTP fallback only |
| Exchange | Optional | `exchange` | Default NSE |

## Mapping / LTP

1. Symbol (+ ISIN) for identity and live prices  
2. Finance Instrument ID = BSE code — used for Groww BSE LTP **only if** symbol/ISIN quotes fail  
3. Never treat FID as ISIN  

See `brain/21-identity-ltp-priority.md`.

## Template
`public/samples/watchlist-sample.csv`

## APIs
- `POST /import/watchlist/preview`
- `POST /import/watchlist`
