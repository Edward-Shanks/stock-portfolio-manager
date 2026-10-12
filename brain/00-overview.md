# Stock Watcher — Overview

Premium local-first Indian equity portfolio decision-support dashboard.

## Purpose

Monitor portfolio value, live P&L, and get hold/sell/buy recommendations.
**No trade execution.** Role-based multi-user (admin/user); each user has isolated holdings, watchlists, settings, and analysis. Everything local.

NSE master (ISIN mapping) is shared from Azure parquet — see `11-azure-nse-master.md`.
Auth: see `10-auth-roles.md`.
Yahoo sector / industry / market cap: see `12-yahoo-fundamentals.md`.

## Stack

| Layer | Tech |
|-------|------|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind, shadcn/ui |
| State | Zustand + TanStack Query |
| Tables | TanStack Table |
| Charts | Recharts |
| Forms | React Hook Form + Zod |
| Backend | FastAPI (Python) |
| DB | SQLite via SQLAlchemy (Prisma schema mirrored) |
| Prices | yfinance (.NS/.BO) + mfapi.in |

## Ports

Configured in project root `.env` (defaults):

- Frontend: `http://localhost:3005` (`FRONTEND_PORT` / `PORT`)
- Backend: `http://127.0.0.1:8005` (`BACKEND_PORT`)
- API URL for browser: `NEXT_PUBLIC_API_URL`

## Status Enums

`SELL_NOW` | `WATCH` | `HOLD` | `ACCUMULATE` | `AVOID_ADDING` | `REVIEW` | `UNAVAILABLE`
