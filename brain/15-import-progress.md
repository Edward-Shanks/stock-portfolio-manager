# Import progress (cross-page)

When importing **Broker Holdings** or **Watchlist Stocks**, commits run in batches of 5 via `src/lib/import-runner.ts`.

Progress is stored in Zustand (`src/store/import-progress-store.ts`) so it survives menu navigation. A floating card (`ImportProgressBanner` in AppShell) shows:
- uploaded vs pending
- failed / skipped counts
- progress bar

Dismiss with the X; link returns to Reports / Import.

## Watchlist duplicates & buckets

Preview (`import_service.preview_watchlist`):
- **In-file duplicates** — same Symbol or Finance Instrument ID appears twice in the CSV
- **Portal duplicates** — Symbol/ISIN already on any watchlist bucket for the user
- Response includes `file_duplicates`, `portal_duplicates`, `importable`, `buckets_needed`

Commit (`import_service.commit_watchlist`):
- Skips duplicates across **all** portal buckets + within the commit batch
- Max **100** stocks per bucket (`MAX_WATCHLIST_BUCKET`)
- Auto-creates `Watchlist 2`, `Watchlist 3`, … when a bucket is full
- Returns `buckets[]` and `buckets_created`
