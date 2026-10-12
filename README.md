# Stock Watcher

Premium **local-first** Indian equity portfolio decision-support dashboard.

Not a trading app — no order execution. Multi-user (admin/user) with isolated portfolios. SQLite on disk.

## Stack

- **Frontend:** Next.js 16, TypeScript, Tailwind CSS 4, TanStack Query/Table, Zustand, Recharts, Framer Motion
- **Backend:** FastAPI, SQLAlchemy, SQLite, yfinance, mfapi.in
- **Schema mirror:** `prisma/schema.prisma`

## Prerequisites

- **Node.js 20+**
- **Python 3.11+**
- Ports configured in **`.env`** (defaults: frontend **3005**, backend **8005**)

## Ports (`.env` only)

Change ports in the project root `.env` (see `.env.example`):

```env
FRONTEND_PORT=3005
BACKEND_PORT=8005
BACKEND_HOST=127.0.0.1
PORT=3005
NEXT_PUBLIC_API_URL=http://127.0.0.1:8005
```

- `PORT` / `FRONTEND_PORT` → Next.js (`npm run dev`)
- `BACKEND_PORT` / `BACKEND_HOST` → FastAPI (`npm run backend`)
- `NEXT_PUBLIC_API_URL` → browser API calls
- CORS allows `http://localhost:${FRONTEND_PORT}` automatically

## How to run (Windows PowerShell)

Open **two terminals** from the repo root.

### 1. Backend

First-time setup:

```powershell
python -m venv .\backend\.venv
.\backend\.venv\Scripts\pip.exe install -r .\backend\requirements.txt
```

> PowerShell tip: use `.\backend\...` (leading `.\`).

Start API (reads `BACKEND_PORT` from `.env`):

```powershell
npm run backend
```

- API: http://127.0.0.1:8005  
- Docs: http://127.0.0.1:8005/docs  

If the port is busy, kill that process and reuse the same port from `.env`.

### 2. Frontend

```powershell
npm install
npm run dev
```

- App: http://localhost:3005  

### 3. Login & first data

1. Open http://localhost:3005/login  
2. Default admin: `admin@example.com` / `admin123`  
3. Ensure NSE master is Ready (Reports → Import)  
4. Import holdings CSV  
5. Click **Refresh Prices**

Optional Azure NSE master vars: `.env.example` and `brain/11-azure-nse-master.md`.

**Users YAML:** Copy `config/users.example.yaml` → `config/users.yaml` (gitignored). Admin → Settings → **Users config (YAML)** to sync, export, or upload. See `brain/14-users-yaml-config.md`.

## Features

| Area | What you get |
|------|----------------|
| Overview | KPI cards, sector / industry / market-cap charts, top movers |
| Holdings | Card + dense table, buy/sell calculators |
| Recommendations | Statuses with RSI & SMA20 |
| Screener | Rank tickers / watchlist by research score |
| Swing Desk | Daily 1–7 day swing cards: buy zone, −2.5% stop, +2/+3/+5% book levels (click card → full analyst report) |
| Stock report | `/stock/TICKER` — technical + fundamental scores, peers, news, buy/sell explanation |
| Watchlist | Buckets, H/L ranges, alerts |
| Reports | Import + CSV / Excel / PDF |
| Settings | Thresholds, cache TTL, cash; admin users; **YAML** sync for users/holdings/watchlists |

## Architecture

```
Next.js (:FRONTEND_PORT)  →  FastAPI (:BACKEND_PORT)  →  SQLite (data/stock_watcher.db)
                                      ↓
                    NSE status + India LTP (NSE/Groww) → Yahoo + mfapi.in
                                      ↓
                        RecommendationEngine + research technicals
```

Live quotes prefer India sources when `PREFER_NSE_QUOTES=true` (see `brain/16-india-market-nse.md`). Header shows NSE Open/Closed.

## Project layout

See `brain/` for architecture notes. Keep `/brain` — never delete it.  
Run notes: `docs/getting-started.md`
