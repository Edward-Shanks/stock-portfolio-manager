# Stock Watcher

Premium **local-first** Indian equity portfolio decision-support dashboard.

Not a trading app — no order execution. Single user. SQLite on disk.

## Stack

- **Frontend:** Next.js 16, TypeScript, Tailwind CSS 4, TanStack Query/Table, Zustand, Recharts, Framer Motion
- **Backend:** FastAPI, SQLAlchemy, SQLite, yfinance, mfapi.in
- **Schema mirror:** `prisma/schema.prisma`

## Quick start

### 1. Backend

```bash
# from repo root (Windows)
backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
npm run backend
```

API: http://127.0.0.1:8000  
Docs: http://127.0.0.1:8000/docs

### 2. Frontend

```bash
npm install
npm run dev
```

App: http://localhost:3000

### 3. First-time data

1. Open **Import**
2. Upload `public/samples/nse-master-sample.csv`
3. Upload `public/samples/holdings-sample.csv` → preview → import
4. Click **Refresh Prices** in the header

## Features

| Area | What you get |
|------|----------------|
| Dashboard | KPI cards, sector/asset charts, top movers |
| Holdings | Card + dense table (sort/filter/column visibility/CSV) |
| Recommendations | SELL_NOW / WATCH / HOLD / ACCUMULATE / … with reasoning |
| Calculators | Buy-more avg-down & sell + tax estimate |
| Import | Master + holdings CSV with ISIN matching |
| Reports | CSV / Excel / PDF export |
| Watchlist | Track tickers outside portfolio |
| Settings | Target %, stop loss, dip %, cache TTL, cash |

## Architecture

```
Next.js :3000  →  FastAPI :8000  →  SQLite (data/stock_watcher.db)
                      ↓
                 yfinance (.NS → .BO) + mfapi.in
                      ↓
              RecommendationEngine (25s price cache)
```

## API map

- `POST /import/master`
- `POST /import/holdings/preview`
- `POST /import/holdings`
- `GET /holdings` · `PATCH /holdings/:id` · `DELETE /holdings/:id`
- `GET /prices` · `POST /prices/refresh`
- `GET /recommendations`
- `POST /calculate/buy` · `POST /calculate/sell`
- `GET /portfolio/summary`
- `GET /reports`
- `GET/PATCH /settings`
- `GET /watchlist`

## Project layout

See `brain/` for architecture notes. Keep `/brain` — never delete it.

## Future-ready

`asset_type`, portfolios, watchlists, and recommendation extras are structured for MFs, gold ETFs, SIPs, tax lots, and indicators without a rewrite.
