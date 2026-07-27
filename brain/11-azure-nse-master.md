# Azure NSE master (shared)

## Purpose
Shared ISIN → symbol mapping for all users. Users only upload broker holdings; they do not upload NSE master.

## Source
- Azure Blob Storage parquet
- Env vars (project root `.env`, gitignored):
  - `AZURE_CONNECTION_STRING`
  - `AZURE_CONTAINER_NAME` (default `stock-watcher`)
  - `AZURE_BLOB_PATH` (default `nse_database.parquet`)
  - `AZURE_STORAGE_ACCOUNT_NAME` (optional metadata)

## Behaviour
1. On backend startup: if `master_stocks` is empty and Azure is configured → download parquet and upsert
2. Admin can force refresh: `POST /import/master/sync?force=true`
3. Status: `GET /import/master/status` (authenticated)
4. Optional admin CSV fallback: `POST /import/master`

## Storage
Rows land in local SQLite `master_stocks` (shared, not per-user). Holdings import matches on ISIN.

## Security
Never commit real connection strings. Rotate the Account Key if it was pasted into chat or committed.
