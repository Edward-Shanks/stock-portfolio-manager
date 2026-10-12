# Runbook

## Start order

1. Backend (`npm run backend` — port from `.env` `BACKEND_PORT`, default 8005)
2. Frontend (`npm run dev` — port from `.env` `PORT` / `FRONTEND_PORT`, default 3005)

## Auth

1. Open `http://localhost:3005/login` (or your `FRONTEND_PORT`)
2. Default admin: `admin@example.com` / `admin123` (seeded on first backend boot)
3. Register creates a new user with their own empty portfolio
4. Admins manage users under Settings → Users

## Seed path

Sign in → ensure NSE master is Ready (auto from Azure, or admin Sync) → import holdings sample → Refresh Prices

## Azure NSE master

Set Azure vars in project root `.env` (see `.env.example` and `11-azure-nse-master.md`).
Backend loads them via `python-dotenv` on startup.

## DB location

`data/stock_watcher.db` (created on first backend boot)
