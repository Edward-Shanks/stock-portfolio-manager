# Users YAML config

## Files
- `config/users.example.yaml` — template (committed)
- `config/users.yaml` — local secrets (gitignored); copy from example
- `public/samples/users.example.yaml` — downloadable from Settings / browser

## Env
- `STOCK_WATCHER_USERS_YAML` — override path (default `config/users.yaml`)
- `STOCK_WATCHER_AUTO_SYNC_USERS=true` — apply YAML on backend startup

## Schema (version 1)
Each `users[]` entry:
- `email`, `name`, `role` (`admin`|`user`), `is_active`
- `password` — required for new users; use `<unchanged>` on sync to keep hash
- `portfolio.cash`
- `portfolio.replace_holdings` / `replace_watchlists` — wipe before import
- `portfolio.holdings[]` — `isin`, `quantity`, `avg_buy_price` (+ optional ticker, exchange, notes)
- `portfolio.watchlists[]` — `name`, `items[]` with `finance_instrument_id` (scrip id), `symbol`, `isin_number` (real ISIN), `trade_company`

## API (admin, Bearer token)
- `GET /auth/users/config/status`
- `GET /auth/users/config/export` — YAML download (passwords as `<unchanged>`)
- `POST /auth/users/config/sync` — read server YAML path → DB
- `POST /auth/users/config/sync/upload` — upload file → DB
- `POST /auth/users/config/save` — upload file → write server YAML path

## UI
Settings → **Users config (YAML)** (admin only)
