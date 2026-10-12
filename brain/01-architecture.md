# Architecture

## Data flow

```
Browser (Next.js)
  → REST /api proxy or direct → FastAPI (:BACKEND_PORT from .env)
    → SQLAlchemy / SQLite (data/stock_watcher.db)
    → PriceService (yfinance → .NS → .BO, mfapi.in)
    → RecommendationEngine
```

## Ownership

- **FastAPI** owns all persistence and market data.
- **Next.js** is presentation + client state (Zustand for UI prefs, TanStack Query for server state).
- Prisma `schema.prisma` mirrors SQLite tables for documentation and future Node-side access.

## Key modules (backend)

| Module | Responsibility |
|--------|----------------|
| `api/` | FastAPI routers |
| `services/import_service` | CSV master + holdings import |
| `pricing/` | Live prices + 25s TTL cache |
| `recommendation_engine/` | Status + buy/sell targets |
| `database/` | SQLAlchemy models + session |

## Future-ready

Holdings have `asset_type` (EQUITY|ETF|MF|GOLD|BOND|REIT|OTHER).
Portfolios table ready for multi-portfolio.
Watchlists, dividends, corporate actions as separate tables.
