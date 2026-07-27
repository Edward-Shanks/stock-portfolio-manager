# Stock Watcher — Overview

Premium local-first Indian equity portfolio decision-support dashboard.

## Purpose

Monitor portfolio value, live P&L, and get hold/sell/buy recommendations.
**No trade execution.** Role-based multi-user (admin/user); each user has isolated holdings, watchlists, settings, and analysis. Everything local.

See `10-auth-roles.md` for login, JWT, and data scoping.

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

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`

## Status Enums

`SELL_NOW` | `WATCH` | `HOLD` | `ACCUMULATE` | `AVOID_ADDING` | `REVIEW` | `UNAVAILABLE`
