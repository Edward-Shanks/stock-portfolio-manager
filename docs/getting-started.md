# Running locally

1. Ensure Python 3.11+ and Node 20+ are installed.
2. Create/use `backend/.venv` and install `backend/requirements.txt`.
3. `npm run backend` → port **8000** only.
4. `npm run dev` → port **3000** only. Do not shift ports if already occupied — kill the process first.
5. Sample CSVs live in `public/samples/`.

## Price notes

- Equities/ETFs: yfinance `TICKER.NS` then `TICKER.BO`.
- Mutual funds: set `asset_type=MF` and `scheme_code` (mfapi.in).
- Cache TTL defaults to 25 seconds (Settings).
