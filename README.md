# Stock Watcher

**GitHub Pages–ready** Indian equity portfolio management and decision-support portal — runs **100% in the browser** with IndexedDB, YAML backup/restore, and zero backend servers required.

## Live Architecture (Static / GitHub Pages)

- **Frontend:** Vanilla HTML5, CSS3, ES6+ JS (`index.html`, `404.html`, `pages/*.html`, `assets/`)
- **Browser Database:** IndexedDB (`StockWatcherDB` v1, 15 object stores mirroring the legacy SQLAlchemy schema)
- **Business Logic:** Modular JS services (`assets/js/core/`, `assets/js/services/`) ported directly from the Python reference backend
- **Backups:** Zero-dependency YAML export/preview/import + Full JSON backup/restore
- **CI/CD:** GitHub Actions workflows for static deployment, automated tests, and scheduled public market snapshots
- **Legacy Reference:** Original FastAPI backend kept intact in `backend/` for reference/local use (excluded from GitHub Pages builds)

## Deploy to GitHub Pages

1. Push this repo to GitHub (`main` branch).
2. Go to **Settings → Pages → Source → GitHub Actions**.
3. Wait for `.github/workflows/deploy.yml` to succeed.
4. Open `https://<USERNAME>.github.io/<REPOSITORY>/`.

See [docs/GITHUB_PAGES_DEPLOYMENT.md](docs/GITHUB_PAGES_DEPLOYMENT.md) for full details, workflows, YAML format, and limitations.

## Important Limitations

- **Local Profiles Only:** Without a backend server, profiles isolate data inside your browser's IndexedDB (optional PIN is casual privacy only, not server-side security).
- **Device-Specific Storage:** Use **Settings → Export users.yaml** or **Full JSON Backup** to back up or transfer data between devices.
- **Market Data & CORS:** NSE India, Groww, and Yahoo Finance block direct browser CORS requests. The portal uses the public snapshot (`assets/data/market-snapshot.json`, updated by `.github/workflows/market-data.yml`), `mfapi.in` for mutual funds, and IndexedDB cache. Prices are never fabricated.
- **Privacy:** Never commit `.env`, `config/users.yaml`, or `data/*.db` to a public repository.
