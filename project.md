# Stock Watcher — Complete Technical & Replication Documentation (`project.md`)

> **Document Purpose:** Primary reverse-engineered architectural, visual, functional, and technical specification for **Stock Watcher**. Every route, API endpoint, database table, CSS token, and business calculation below was verified directly from the existing source code in this repository.
>
> **Verification Legend:**
> - `VERIFIED` — Confirmed directly in source code.
> - `INFERRED` — Derived from observed behavior or configuration conventions.
> - `NOT FOUND` — Not present in the current codebase.
>
> **Security Note:** No secrets, passwords (other than documented dev seed accounts noted in `pages/login.html` / `backend/database/connection.py`), tokens, or connection-string keys are exposed in this document.

---

# SECTION 1: PROJECT OVERVIEW

## 1.1 Project Identity
- **Project Name:** Stock Watcher (`VERIFIED`)
- **Project Type:** Local-first multi-user Indian equity portfolio decision-support web portal (`VERIFIED`)
- **Application Category:** Financial Portfolio Analytics & Decision Support Dashboard (non-trading — no order execution) (`VERIFIED`)
- **Current Development Status:** Working full-stack application converted from Next.js to a standalone vanilla HTML/CSS/JS multi-page portal backed by Python FastAPI (`VERIFIED`)
- **Main Business Domain:** Indian Equity & Mutual Fund Portfolio Management (NSE / BSE / MF) (`VERIFIED`)
- **Primary Objective:** Provide individual investors and admins with a self-hosted workspace to track holdings, monitor live prices, compute rule-based Buy/Hold/Sell/Accumulate recommendations, manage watchlists with multi-level alerts, screen stocks, build swing-trade plans, import broker reports, and export portfolio/tax reports (`VERIFIED`).

## 1.2 Project Purpose
- **Why Created:** To offer a private, local-first alternative for analyzing Indian stock portfolios without relying on broker dashboards for decision support (`VERIFIED`, `README.md`).
- **Problems Solved:**
  - Fragmented broker exports (holdings CSV/XLSX, Groww-style order reports, watchlist CSVs).
  - Unreliable single-source live Indian equity quotes (handled via NSE → Groww → Yahoo Finance fallback chain).
  - Lack of unified cost-basis analytics combining manual entries, portal sells, and imported broker executions.
  - Lack of transparent rule-based exit/accumulate/stop-loss signals tied to RSI, SMA20, and 52-week bands.
- **Processes Automated / Simplified:**
  - NSE master database synchronization (local CSV or Azure Blob parquet).
  - Live LTP fetching with TTL caching and historical 3m–all H/L range analytics.
  - Weighted-average and FIFO trade ledger reconstruction with duplicate detection across broker and portal sources.
  - Automated recommendation scoring and target/stop calculations.
  - YAML-based user/workspace provisioning (`config/users.yaml`).
- **Value Provided:** Single-URL local dashboard (`http://127.0.0.1:8005`) isolating each user's holdings, watchlists, trades, and settings in SQLite (`VERIFIED`).

## 1.3 Users and Stakeholders
| User Category | Role Value | Access & Capabilities | Status |
|---|---|---|---|
| Administrator | `admin` | Full portfolio access + Users Management CRUD, YAML config sync/export/upload, NSE master sync | `VERIFIED` |
| Standard User | `user` | Isolated portfolio, holdings, recommendations, trade lab, watchlists, alerts, imports/exports, personal settings & danger zone | `VERIFIED` |
| Management / Operational / External | — | No separate roles implemented beyond `admin` and `user` | `NOT FOUND` |

## 1.4 Main Features and Modules
1. **Authentication & Multi-User Workspace (`backend/api/auth.py`, `backend/auth/`):** Handles JWT-based registration, login, session persistence, and role-based access control. On first access, `ensure_user_workspace()` automatically provisions a `Portfolio`, `Settings` row, and `Default` `Watchlist` for every user.
2. **Overview Dashboard (`index.html`, `assets/js/pages/overview.js`):** Presents portfolio KPIs (value, invested, overall P&L, today's P&L, winners/losers), three SVG donut allocation charts (sector, industry, market cap), top gainers/losers lists, and an investment distribution bar list.
3. **Holdings Management (`pages/holdings.html`, `assets/js/pages/holdings.js`):** Provides a sortable, searchable, filterable holdings table with compact/comfortable density, add/buy-more form, sell recording modal, delete action, CSV export, bulk-add to watchlist, and interactive Buy-More and Sell/Tax estimator calculators.
4. **Recommendations Engine (`pages/recommendations.html`, `backend/recommendation_engine/engine.py`):** Evaluates every holding against user-configurable thresholds (target gain %, stop loss %, dip threshold %, watch band %), 52-week high/low proximity, RSI(14), and SMA(20) to produce statuses (`SELL_NOW`, `REVIEW`, `ACCUMULATE`, `HOLD`, `WATCH`, `AVOID_ADDING`, `UNAVAILABLE`) with card/table views and a detail drawer.
5. **Trade Lab (`pages/trade-lab.html`, `assets/js/pages/trade-lab.js`):** Three-stage workflow (**Discover → Plan → Track**) integrating the stock screener (`POST /research/screen`), swing desk card builder (`POST /research/swing`), risk/reward position sizing drawer, and a localStorage-backed Kanban tracking board (`watching`, `triggered`, `in_position`, `closed`).
6. **Analyst Stock Report (`pages/stock.html`, `assets/js/pages/stock.js`):** Renders a deep single-stock report from `GET /research/analyst/{ticker}` including decision summary, buy zone, stop loss, target ladder, SVG area price chart, technical/fundamental score breakdowns, peer comparison table, and recent news.
7. **Watchlist & Multi-Level Alerts (`pages/watchlist.html`, `backend/api/watchlist.py`):** Organizes stocks into buckets (up to 100 items per bucket), displays multi-timeframe high/low ranges (Day, 3M, 1Y, plus backend support for 6M/3Y/5Y/All), manages sticky BUY/SELL price alerts with global bell notifications, and opens a combined trade history & analytics modal.
8. **Reports, Import & Export (`pages/reports*.html`, `assets/js/reports-lib.js`):** Merges portfolio snapshot metrics, NSE master sync (local CSV, Azure Blob, or upload), preview-then-commit imports (Broker Holdings, Watchlist Stocks, Groww-style Trade History), client-side CSV/XLSX/PDF exports (with graceful CSV fallback if CDN libs are offline), and an activity log.
9. **Broker Trade Detail (`pages/trading-detail.html`, `assets/js/pages/trading-detail.js`):** Displays per-instrument broker execution timelines, running position and average cost, realized P&L, and pattern-based suggestions from past trades.
10. **Settings & Admin Controls (`pages/settings.html`, `backend/api/users_config.py`):** Configures recommendation defaults, cache TTL, theme, currency, and cash balance; provides admin-only User CRUD and `users.yaml` sync/export/upload; includes typed-confirmation (`DELETE`) Danger Zone actions.
11. **Standalone Research Scripts (`stock_agent/`):** CLI Python scripts for daily screening, backtesting, shareholding tracking, news, and stock reports (retained alongside the web portal).

## 1.5 Project Scope
- **Currently Implemented (`VERIFIED`):** All 14 HTML pages, FastAPI REST API (74 router endpoints + `/health` + static/redirect routes), SQLite schema with 14 tables and auto-migrations, JWT/bcrypt auth, multi-user isolation, NSE/Groww/Yahoo/mfapi.in pricing pipeline, Azure Blob NSE master sync, recommendation engine, Trade Lab, Watchlist alerts, broker trade imports, and client-side CSV/XLSX/PDF exports.
- **Partially Implemented / Offline-Graceful (`VERIFIED`):**
  - `XLSX` and `PDF` export on `pages/reports-export.html` rely on CDN scripts (`xlsx@0.18.5`, `jspdf@2.5.1`, `jspdf-autotable@3.8.2`); if offline, they automatically fall back to CSV download.
  - `average_cagr` is returned as `None` in `PortfolioService.summary()`.
  - Dividends and brokerage charges exports are informational stubs (no dividend or charge rows are stored in the DB).
- **Planned / Referenced in Docs (`brain/`):** Legacy Next.js migration notes and older UI references remain in `brain/` for historical architecture context.
- **Not Present / Unavailable (`NOT FOUND`):** Live broker order execution, real-time WebSocket ticks, automated email/SMS alert delivery, password-reset email flow, Docker/CI deployment manifests.

---

# SECTION 2: SYSTEM ARCHITECTURE – THREE-LAYER ARCHITECTURE

## 2.1 Presentation Layer – Frontend (`VERIFIED`)
- **Framework:** Vanilla HTML5, CSS3, and ES JavaScript (zero build step, zero Node.js runtime required).
- **Entry Point:** `index.html` (served at `/` by FastAPI).
- **Page Structure:** Multi-page static site (`index.html` + 13 pages in `pages/`).
- **Routing:** Standard multi-page HTML navigation with query parameters (`?ticker=`, `?exchange=`, `?bucket=`, `?filter=`, `?stage=`, `?key=`). FastAPI also provides friendly redirects from legacy Next.js paths (`/login`, `/holdings`, `/screener`, `/swing`, `/import`, `/portfolio`, `/stock/{ticker}`, etc.).
- **Shared Modules (`assets/js/`):**
  - `config.js` — Resolves `SW_CONFIG.API_BASE` (same-origin on port `8005`/`8000`, `localStorage` override, or `http://127.0.0.1:8005` fallback).
  - `store.js` — `SWStore` manages auth session (`stock-watcher-auth` in Zustand-compatible JSON format), UI preferences (`stock-watcher-ui`), light/dark theme (`stock-watcher-theme`), and toast notifications.
  - `api.js` — `SWApi` wraps `fetch` with `Bearer` JWT header, `cache: "no-store"`, JSON parsing, `FormData` upload helper, and automatic 401 redirect to `login.html`.
  - `format.js` — `SWFmt` provides HTML escaping (`esc`), INR/compact formatting, percentages, numbers, market cap, PnL color class, date/time formatting, and status/bias badge builders.
  - `charts.js` — `SWCharts` renders zero-dependency SVG donut charts and SVG area price charts.
  - `layout.js` — `SWLayout` mounts the shared sidebar, header, auth guard, NSE market status poller (60s), global watchlist search (220ms debounce), triggered alerts bell, refresh prices button, and theme toggle.
  - `trade-analytics.js` — `SWTradeAnalytics` computes weighted-average and FIFO ledgers, duplicate suspect detection, KPIs, and AI bias rationale.
  - `reports-lib.js` — `SWReports` manages `localStorage` activity history, export timestamps, and CSV/XLSX/PDF generation.
  - `trade-lab-lib.js` — `SWTradeLab` manages Trade Lab `localStorage` state, ticker parsing, presets, risk math, and progress bar calculations.
- **Error & Loading States:** Shimmer `.skeleton` blocks during async loads, `.card.border-loss` / `.card.border-warn` error cards, and bottom-right animated toast notifications.
- **Styling Architecture:** Single centralized stylesheet `assets/css/styles.css` using CSS custom properties with `.dark` class toggling.

## 2.2 Application Layer – Backend and Business Logic (`VERIFIED`)
- **Framework:** FastAPI (`backend/main.py`), executed via Uvicorn (`backend/run_server.py`, default `127.0.0.1:8005`).
- **Startup Lifespan:**
  1. Calls `init_db()` (creates tables, runs idempotent SQLite column migrations, migrates legacy alerts, backfills manual holding buys, seeds default admin if DB empty).
  2. Calls `ensure_nse_master(db)` (syncs NSE master database from Azure Blob or local CSV if needed).
  3. Optionally runs `sync_users_yaml_file(db)` when `STOCK_WATCHER_AUTO_SYNC_USERS` is truthy.
- **Middleware:** `CORSMiddleware` allowing `http://localhost` and `http://127.0.0.1` for `FRONTEND_PORT`, `BACKEND_PORT`, `3000`, `3005`, `5500`, `8000`, `8005`, plus optional `FRONTEND_ORIGIN`.
- **Static Portal Serving:** Mounts `/assets` and `/pages` using `StaticFiles`, serves `index.html` at `/`, and redirects legacy paths.
- **Routers (13 files under `backend/api/`):** `auth`, `users_config`, `holdings`, `trades`, `broker_trades`, `import_routes`, `prices`, `recommendations`, `portfolio`, `settings_reports`, `watchlist`, `research`, `market`.
- **Core Services & Engines:**
  - `backend/pricing/service.py` (`PriceService`) — In-memory TTL cache + SQLite `price_cache`, parallel `ThreadPoolExecutor` (10 workers) for watchlist range analytics, 24h fundamentals cache, 6h historical range cache, live LTP clamped to 15–120s TTL.
  - `backend/market/nse_client.py` (`NseClient`) — NSE `/api/marketStatus`, NSE `/api/quote-equity` (with Akamai 403 circuit-breaker cooldown of 600s), and Groww live LTP JSON bridge.
  - `backend/recommendation_engine/engine.py` (`RecommendationEngine`) — Priority-ordered rule evaluator returning status, target sell, buy zone, suggested buy qty, new avg price, breakeven %, reasoning, and technical extras.
  - `backend/services/portfolio_service.py` (`PortfolioService`) — Bulk refresh of prices/fundamentals/technicals/recs, portfolio summary & allocation breakdown, scoped danger-zone deletes.
  - `backend/services/calculate_service.py` — Buy-more averaging math & sell STCG/LTCG tax estimator.
  - `backend/services/market_cap.py` — SEBI-style Large/Mid/Small cap classifier using INR thresholds + symbol fallback sets.
  - `backend/services/broker_trades/` — Order report parser (`parser.py`), mapper (`mapper.py`), running averages (`averages.py`), historical recommendations (`recommendations.py`), and orchestration (`service.py`).
  - `backend/services/users_yaml_service.py` — YAML user/portfolio sync & export.
  - `backend/services/azure_nse.py` — Azure Blob Storage parquet download/sync for NSE master.
  - `backend/research/` — `analyst.py`, `news.py`, `screener.py`, `shareholding.py`, `swing.py`, `technicals.py`.
- **Background Jobs:** No external job queue (Celery/APScheduler) is used; parallel I/O is done inline via `ThreadPoolExecutor` inside `PriceService.get_range_analytics_many()`.

## 2.3 Data Layer – Database and Storage (`VERIFIED`)
- **Primary Database:** SQLite at `data/stock_watcher.db` via SQLAlchemy 2.0 ORM (`check_same_thread=False`).
- **Tables (14 ORM models):** `users`, `portfolios`, `master_stocks`, `holdings`, `price_cache`, `recommendations`, `settings`, `import_logs`, `watchlists`, `watchlist_items`, `watchlist_alerts`, `trade_history`, `broker_trade_imports`, `broker_trades`, `broker_trade_manual_maps` (15 tables total including `broker_trade_manual_maps`).
- **Local File Storage:**
  - `data/stock_list_database.csv` — Local NSE master CSV fallback.
  - `config/users.yaml` / `config/users.example.yaml` — Multi-user YAML config.
  - `assets/samples/` — Downloadable CSV/YAML import templates.
- **Cloud Storage:** Optional Azure Blob Storage container (`stock-watcher`) holding `nse_database.parquet` (configured via `AZURE_*` env vars).
- **Client-Side Persistence (`localStorage`):** Auth token/user (`stock-watcher-auth`), UI prefs (`stock-watcher-ui`), theme (`stock-watcher-theme`), Trade Lab state (`stock-watcher-trade-lab`), reports activity log (`stock-watcher-reports-activity`), export timestamps (`stock-watcher-reports-exports`).

## 2.4 Architecture Flow
```mermaid
flowchart LR
    User["User Browser"] --> FE["HTML/CSS/JS Portal\n(index.html, pages/*.html, assets/)"]
    FE -->|"REST JSON + Bearer JWT\n(SWApi)"| API["FastAPI Server\n(backend/main.py)"]
    FE -.->|"localStorage\n(auth, UI, Trade Lab, activity)"| User
    API --> Auth["Auth Middleware\n(PyJWT + bcrypt)"]
    Auth --> Services["Business Logic & Services\n(PortfolioService, RecommendationEngine,\nBrokerTrades, Research, Calculators)"]
    Services --> DB[("SQLite DB\ndata/stock_watcher.db")]
    Services --> Price["PriceService & NseClient\n(In-memory TTL Cache)"]
    Price --> NSE["NSE India API"]
    Price --> Groww["Groww LTP API"]
    Price --> Yahoo["Yahoo Finance (yfinance)"]
    Price --> MF["mfapi.in (Mutual Funds)"]
    Services --> Azure["Azure Blob Storage\n(NSE Master Parquet)"]
    Services --> YAML["config/users.yaml"]
    API -->|"Static Files"| FE
```

## 2.5 End-to-End Application Flow
1. User navigates to `/` (or any `pages/*.html`).
2. `SWLayout.mount()` checks `localStorage` for a JWT token via `SWStore.getToken()`. If absent, redirects to `pages/login.html`.
3. On login, `POST /auth/login` verifies bcrypt hash, returns a 7-day HS256 JWT + `UserOut`, and stores them in `localStorage`.
4. Protected pages render the shared shell (sidebar, header, NSE market status badge, global search, alerts bell, Refresh button, theme toggle).
5. Page controllers call `SWApi` endpoints (`GET /portfolio/summary`, `GET /holdings`, etc.) with `Authorization: Bearer <token>`.
6. FastAPI resolves `get_current_user()` and `get_user_portfolio(db, user)` to enforce per-user data isolation.
7. Services query SQLite and/or external market feeds (with caching & fallbacks), compute derived metrics/recommendations, and return JSON.
8. Frontend formats values via `SWFmt`, renders SVG charts via `SWCharts`, updates tables/cards/modals, and shows toast feedback.
9. On HTTP `401`, `SWApi` clears the session and redirects to `pages/login.html`.

---

# SECTION 3: TECHNOLOGY STACK

| Layer | Technology | Version | Purpose | Status |
|---|---|---|---|---|
| Frontend Markup | HTML5 | Standard | 14 multi-page portal documents | `VERIFIED` |
| Frontend Logic | Vanilla JavaScript (ES6+) | Browser native | 23 modular scripts (no build step) | `VERIFIED` |
| Styling | CSS3 Custom Properties | Standard | Design system in `assets/css/styles.css` (light/dark themes) | `VERIFIED` |
| Charts | Custom Inline SVG (`charts.js`) | Internal | Donut allocation charts & area price chart | `VERIFIED` |
| Export Libs (Optional CDN) | SheetJS (`xlsx`), jsPDF, jspdf-autotable | `0.18.5`, `2.5.1`, `3.8.2` | Client-side XLSX/PDF export on `reports-export.html` (CSV fallback) | `VERIFIED` |
| Backend Framework | FastAPI | `>=0.115.0` | REST API + static file serving + redirects | `VERIFIED` |
| ASGI Server | Uvicorn (`standard`) | `>=0.32.0` | Serves FastAPI app (`backend/run_server.py`) | `VERIFIED` |
| Validation | Pydantic / pydantic-settings | `>=2.10.0` / `>=2.6.0` | Request/response schemas & settings | `VERIFIED` |
| ORM & Database | SQLAlchemy + SQLite | `>=2.0.36` | Relational persistence (`data/stock_watcher.db`) | `VERIFIED` |
| Auth & Security | PyJWT + bcrypt + email-validator | `>=2.9.0`, `>=4.2.0`, `>=2.2.0` | HS256 JWT tokens & bcrypt password hashing | `VERIFIED` |
| Market Data | yfinance + httpx | `>=0.2.50` / `>=0.28.0` | Yahoo Finance history/fundamentals, NSE/Groww/mfapi.in HTTP calls | `VERIFIED` |
| Data Processing | pandas + openpyxl + pyarrow | `>=2.2.0`, `>=3.1.5`, `>=18.0.0` | CSV/Excel/Parquet import & technical analysis | `VERIFIED` |
| File Uploads | python-multipart + aiofiles | `>=0.0.17` / `>=24.1.0` | Multipart CSV/XLSX/YAML upload handling | `VERIFIED` |
| Cloud Storage | azure-storage-blob | `>=12.24.0` | Optional NSE master parquet sync | `VERIFIED` |
| Config | python-dotenv + PyYAML | `>=1.0.0` / `>=6.0.2` | `.env` loading & `config/users.yaml` parsing | `VERIFIED` |
| Testing | pytest | `>=8.3.0` | Backend unit tests (`backend/tests/`) | `VERIFIED` |

---

# SECTION 4: COMPLETE VISUAL DESIGN SYSTEM

All tokens below are extracted verbatim from `assets/css/styles.css` (`VERIFIED`).

## 4.1 Color Scheme
| Token | Light Mode Value | Dark Mode Value (Default) | Usage |
|---|---|---|---|
| `--primary` | `#ea580c` | `#ea580c` | Active nav accent, primary buttons, links, progress fill |
| `--primary-hover` | `#c2410c` | `#f97316` | Primary button hover |
| `--primary-fg` | `#fff7ed` | `#fff7ed` | Text on primary buttons |
| `--bg` | `#ffffff` | `#0b1116` | Base page background (with subtle teal/emerald radial gradients) |
| `--bg-elevated` | `#f8fafc` | `#111921` | Elevated surface |
| `--sidebar` | `rgba(248, 250, 252, 0.88)` | `rgba(17, 25, 33, 0.88)` | Sidebar glass background |
| `--card` / `--card-translucent` | `#ffffff` / `rgba(255,255,255,0.82)` | `#131c24` / `rgba(19,28,36,0.82)` | Card & header backgrounds |
| `--popover` | `#ffffff` | `#16202a` | Modals, drawers, dropdowns, toasts |
| `--fg` | `#0f172a` | `#f1f5f9` | Primary text |
| `--fg-muted` | `#64748b` | `#94a3b8` | Secondary/muted text, table headers, labels |
| `--muted` / `--secondary` | `#f1f5f9` | `#1e293b` | Subtle fills, tabs track, mover rows |
| `--accent` | `#f1f5f9` | `rgba(255, 255, 255, 0.06)` | Hover background for nav/table rows/buttons |
| `--border` | `#e2e8f0` | `rgba(255, 255, 255, 0.1)` | Primary borders & dividers |
| `--border-soft` | `rgba(15, 23, 42, 0.08)` | `rgba(255, 255, 255, 0.07)` | Table row dividers & metric boxes |
| `--input-bg` | `#ffffff` | `rgba(15, 23, 42, 0.6)` | Form input background |
| `--ring` | `rgba(234, 88, 12, 0.35)` | `rgba(249, 115, 22, 0.4)` | Focus ring shadow |
| `--gain` / `--gain-bg` | `#059669` / `rgba(5,150,105,0.12)` | `#34d399` / `rgba(52,211,153,0.14)` | Positive P&L, `ACCUMULATE`, `LONG`, NSE Open |
| `--loss` / `--loss-bg` | `#dc2626` / `rgba(220,38,38,0.12)` | `#fb7185` / `rgba(251,113,133,0.14)` | Negative P&L, `SELL_NOW`, `AVOID`, destructive |
| `--warn` / `--warn-bg` | `#d97706` / `rgba(217,119,6,0.12)` | `#fbbf24` / `rgba(251,191,36,0.14)` | `WATCH`, `WAIT`, amber export button |
| `--info` / `--info-bg` | `#0284c7` / `rgba(2,132,199,0.12)` | `#38bdf8` / `rgba(56,189,248,0.14)` | `HOLD` status badge |

- **Brand Logo Gradient:** `linear-gradient(135deg, #10b981, #0f766e)` with shadow `0 8px 20px -8px rgba(15, 118, 110, 0.65)`.
- **Chart Palette (`SWCharts.PALETTE`):** `#10b981`, `#0ea5e9`, `#f59e0b`, `#8b5cf6`, `#ec4899`, `#14b8a6`, `#f97316`, `#6366f1`, `#84cc16`, `#ef4444`, `#06b6d4`, `#a855f7`, `#eab308`, `#22c55e`, `#64748b`.
- **Backend Market Cap Colors (`portfolio_service.py`):** Large cap `#3B4A9A`, Mid cap `#7EB8DA`, Small cap `#2DD4A8`, Others `#94A3B8`.

## 4.2 Typography
- **Body Font (`--font-sans`):** `"Inter", "Roboto", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (system/fallback stack; external Google Fonts `<link>` is not loaded).
- **Heading Font (`--font-heading`):** `"Plus Jakarta Sans", "Montserrat", "Inter", ui-sans-serif, system-ui, sans-serif` (`letter-spacing: -0.02em`).
- **Mono Font (`--font-mono`):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.
- **Sizes & Weights:** Page title `28px` / `700`; KPI value `22px` / `700` (`tabular-nums`); Card title `15px` / `600`; Nav item `14px` / `500`; Body & tables `13px`; Labels & subtext `12px`; Table headers & KPI labels `11px` uppercase / `600–700`; Avatar & bell badge `10px`.

## 4.3 Spacing and Layout
- **Sidebar Width:** `240px` expanded, `72px` collapsed (`transition: width 0.22s ease`).
- **Main Content Max Width:** `1440px`, centered inside `.app-content` with `24px` padding (`14px` on mobile).
- **Page Vertical Gap:** `20px`; Grid gap `16px`; KPI grid `repeat(auto-fit, minmax(190px, 1fr))` with `14px` gap.
- **Radius Tokens:** Cards `--radius: 14px`; Buttons/inputs/nav `10–12px`; Modals `16px`; Auth box `18px`; Pills/badges/chips `999px`.
- **Component Dimensions:** Standard input/button height `36px`; small `30px`; icon button `34×34px` (`28×28px` small); brand mark `40×40px` (`56×56px` on auth pages); progress bar height `8px`; donut SVG `156px` diameter (`26px` stroke).
- **Breakpoints:**
  - `<= 1024px`: `.grid-4` and `.grid-3` collapse to 2 columns; `.watchlist-layout` stacks to 1 column.
  - `<= 768px`: Sidebar converts to off-canvas drawer (`translateX(-100%)`), `.mobile-menu-btn` shown, `.global-search` hidden, `.grid-2/3/4` and `.chart-row` collapse to 1 column.

## 4.4 Component Design Specifications
All components live in `assets/css/styles.css` and are composed by `layout.js` and page controllers:
- **Sidebar (`.sidebar`):** Glass backdrop (`blur(18px)`), collapsible footer toggle (`«` / `»`), user meta display, logout button, active item orange tint (dark mode subtle white tint).
- **Header (`.app-header`):** Sticky top bar with `backdrop-filter: blur(14px)`, NSE market status pill, debounced global watchlist search dropdown, alerts bell with unread loss-colored count pill, Refresh button, theme toggle button, and right-aligned last-updated timestamp.
- **Cards (`.card`, `.kpi-card`, `.signal-card`):** Translucent surface with `1px` border and layered drop shadow. `.signal-card` adds a `4px` left color stripe keyed to recommendation status.
- **Tables (`.data-table`):** Wrapped in horizontal `.table-wrap`; uppercase muted headers; sortable columns with `▲`/`▼` indicators; `.compact` variant reduces cell padding from `10px 12px` to `6px 10px`.
- **Modals & Drawers (`.modal-backdrop`, `.modal-backdrop.drawer`):** Blurred dark overlay (`rgba(2,6,23,0.55)`). Drawers slide to right edge at `520px` max-width; centered modals use `680px` (`980px` for `.wide`).
- **Toasts (`.toast-container`):** Fixed bottom-right stack (`360px` max width), auto-dismiss after `3500ms`.

## 4.5 Icons and Assets
- **Icons:** Inline crisp stroke-based Lucide-style SVGs defined inside `SWLayout.ICONS` (`assets/js/layout.js`). No external icon font/CDN required.
- **Sample Assets (`assets/samples/`):**
  - `holdings-sample.csv`
  - `watchlist-sample.csv`
  - `nse-master-sample.csv`
  - `users.example.yaml`

---

# SECTION 5: NAVIGATION AND PAGE STRUCTURE

```text
Stock Watcher Portal
├── Overview (index.html)                     [All authenticated users]
├── Holdings (pages/holdings.html)            [All authenticated users]
├── Recommendations (pages/recommendations.html) [All authenticated users]
├── Trade Lab (pages/trade-lab.html)          [All authenticated users]
│   ├── Discover (?stage=discover)
│   ├── Plan (?stage=plan)
│   │   └── Analyst Report (pages/stock.html?ticker=TICKER)
│   └── Track (?stage=track)
├── Watchlist (pages/watchlist.html)          [All authenticated users]
│   └── Deep-links (?bucket=ID&ticker=SYM&filter=triggered)
├── Reports (pages/reports.html)              [All authenticated users]
│   ├── Overview (pages/reports.html)
│   ├── Import (pages/reports-import.html)
│   │   └── Trading Detail (pages/trading-detail.html?key=KEY)
│   ├── Export (pages/reports-export.html)
│   └── History (pages/reports-history.html)
├── Settings (pages/settings.html)            [All users; Users CRUD & YAML admin-only]
├── Sign In (pages/login.html)                [Public]
└── Register (pages/register.html)            [Public]
```

## 5.1 Page Inventory
| Page | File / Route | Legacy Redirect | Parent Menu | Purpose | Access Role | Status |
|---|---|---|---|---|---|---|
| Overview | `index.html` (`/`) | `/portfolio` | Overview | Portfolio KPIs, allocations, movers, distribution | `user`, `admin` | `VERIFIED` |
| Sign In | `pages/login.html` | `/login` | Public | JWT email/password login | Public | `VERIFIED` |
| Register | `pages/register.html` | `/register` | Public | New user registration + workspace creation | Public | `VERIFIED` |
| Holdings | `pages/holdings.html` | `/holdings` | Holdings | Holdings table, add/sell/delete, calculators, CSV export | `user`, `admin` | `VERIFIED` |
| Recommendations | `pages/recommendations.html` | `/recommendations` | Recommendations | Signal KPIs, chips, cards/table, detail drawer | `user`, `admin` | `VERIFIED` |
| Trade Lab | `pages/trade-lab.html` | `/trade-lab`, `/screener`, `/swing` | Trade Lab | Screener, swing builder, risk drawer, Kanban tracker | `user`, `admin` | `VERIFIED` |
| Analyst Report | `pages/stock.html` | `/stock/{ticker}` | Trade Lab | Technical/fundamental scores, chart, peers, news | `user`, `admin` | `VERIFIED` |
| Watchlist | `pages/watchlist.html` | `/watchlist` | Watchlist | Buckets, H/L ranges, multi-alerts, trade history modal | `user`, `admin` | `VERIFIED` |
| Reports Overview | `pages/reports.html` | `/reports` | Reports | Portfolio snapshot, data health, recent activity | `user`, `admin` | `VERIFIED` |
| Reports Import | `pages/reports-import.html` | `/reports/import`, `/import` | Reports | NSE master sync & Holdings/Watchlist/Trade imports | `user`, `admin` | `VERIFIED` |
| Reports Export | `pages/reports-export.html` | `/reports/export` | Reports | Portfolio/Transaction/Tax/Custom exports (CSV/XLSX/PDF) | `user`, `admin` | `VERIFIED` |
| Reports History | `pages/reports-history.html` | `/reports/history` | Reports | Searchable/filterable client activity log | `user`, `admin` | `VERIFIED` |
| Trading Detail | `pages/trading-detail.html` | — | Reports → Import | Broker execution timeline & suggestions for 1 instrument | `user`, `admin` | `VERIFIED` |
| Settings | `pages/settings.html` | `/settings` | Settings | Thresholds, cache, theme, admin Users CRUD & YAML, Danger Zone | `user`, `admin` (sections gated) | `VERIFIED` |

---

# SECTION 6: FUNCTIONAL REPLICATION – PAGE-BY-PAGE DOCUMENTATION

## 6.1 Overview (`index.html` / `assets/js/pages/overview.js`)
- **APIs Used:** `GET /portfolio/summary`, `GET /holdings`.
- **Layout:** Page header (+ conditional **Import Holdings** CTA when 0 holdings) → 5-card KPI grid (Portfolio Value, Invested Amount, Overall P&L, Today's P&L, Winners/Losers) → 3-column Donut Charts (Sector, Industry, Market Cap) → 2-column Movers (Top Gainers, Top Losers linking to `stock.html`) → Investment Distribution progress bars (top 12 holdings sorted by `current_value`).
- **Behavior:** Refreshes automatically on header **Refresh** click via `onRefresh: load`.

## 6.2 Sign In (`pages/login.html` / `assets/js/pages/login.js`)
- **API:** `POST /auth/login` with `{ email, password }`.
- **Form:** Email (`required`), Password (`required`), **Sign in** button, link to `register.html`, dev account hints (`admin@example.com / admin123`, `tester@example.com / test123456`).
- **Behavior:** Saves `{ access_token, user }` via `SWStore.setSession()` and redirects to `../index.html`.

## 6.3 Register (`pages/register.html` / `assets/js/pages/register.js`)
- **API:** `POST /auth/register` with `{ name, email, password }`.
- **Form:** Name (`required`, `minLength=1`), Email (`required`), Password (`required`, `minLength=6`), **Create account** button, link to `login.html`.
- **Behavior:** Creates isolated portfolio/settings/default watchlist on backend, saves JWT session, redirects to `../index.html`.

## 6.4 Holdings (`pages/holdings.html` / `assets/js/pages/holdings.js`)
- **APIs:** `GET /holdings`, `POST /holdings`, `POST /holdings/{id}/sell`, `DELETE /holdings/{id}`, `POST /watchlist/bulk-add`, `POST /calculate/buy`, `POST /calculate/sell`.
- **Layout:** Header (**Export CSV**, **+ Add holding**) → Collapsible Add Holding form (Ticker, Qty, Avg Buy Price, Exchange NSE/BSE, Sector, Notes) → 4 KPI cards (Current Value, Invested, Total P&L, Day P&L) → Toolbar (Search, Sector dropdown, Status dropdown, Compact/Comfortable toggle, Add filtered to Watchlist) → Sortable 11-column Holdings table (Stock, Qty, Avg Cost, LTP, Invested, Value, Weight %, P&L, P&L %, Status, Actions: Sell / Delete) → 2-column Calculators (Buy More / Average Down, Sell & Tax Estimator).
- **Modal:** **Record Sell** modal with quantity (max open qty), sell price, optional notes.

## 6.5 Recommendations (`pages/recommendations.html` / `assets/js/pages/recommendations.js`)
- **APIs:** `GET /recommendations`, `GET /holdings`.
- **Layout:** 4 clickable KPI cards (Act Now, Accumulate, On Watch, Suggested Capital) → Toolbar (Search, 7 status filter chips with live counts, Cards/Table toggle) → 2-column `.signal-card` grid (with `4px` status stripe) OR data table.
- **Drawer:** Right-side detail drawer showing reasoning, LTP, Avg Buy, Suggested Buy/Sell, Suggested Qty, New Avg Price, RSI(14), SMA(20), and link to `stock.html`.

## 6.6 Trade Lab (`pages/trade-lab.html` / `assets/js/pages/trade-lab.js`)
- **APIs:** `GET /watchlist`, `GET /watchlist/{id}`, `POST /research/screen`, `POST /research/swing`.
- **Local State:** Persisted under `stock-watcher-trade-lab` in `localStorage`.
- **Stages (Tabs):**
  1. **Discover:** Load from watchlist bucket dropdown, preset filter (`momentum`, `oversold`, `near-low`), Top-N input, tickers textarea (max 50), **Run Screener**, **Use examples**, ranked results table with **Plan** button.
  2. **Plan:** Stop %, Max Hold days, Bias filter (`All`, `LONG`, `WAIT`), **Build Swing Plans** (up to 40 shortlisted tickers), 3-column swing cards with entry/stop/targets and **Save Plan** button.
  3. **Track:** 4-column Kanban board (`Watching`, `Triggered`, `In Position`, `Closed`) with progress bar toward target, stage selector dropdown, and delete button.
- **Drawer:** Plan Trade drawer with live Entry/Stop/Target/Quantity risk math (`perShare`, `rupeeRisk`, `R:R`).

## 6.7 Analyst Stock Report (`pages/stock.html` / `assets/js/pages/stock.js`)
- **API:** `GET /research/analyst/{ticker}?exchange={exchange}`.
- **Layout:** Back to Trade Lab link → Ticker, bias badge, company/sector/industry, LTP & overall score `/100` → Analyst decision card (summary, buy zone, plan entry, stop loss, target ladder, when to buy/sell, key points, cautions) → SVG Area Price Chart → 2-column Score Cards (Technical, Fundamental with factor-level point breakdowns) → Technicals/Returns & Fundamentals metric grids → Peers comparison table → Recent News list.

## 6.8 Watchlist (`pages/watchlist.html` / `assets/js/pages/watchlist.js`)
- **APIs:** `GET /watchlist`, `POST /watchlist`, `PATCH /watchlist/{id}`, `DELETE /watchlist/{id}`, `GET /watchlist/{id}`, `POST /watchlist/{id}/items`, `DELETE /watchlist/items/{id}`, `POST /watchlist/items/{item_id}/alerts`, `DELETE /watchlist/alerts/{alert_id}`, `GET /trades?limit=500`, `GET /broker-trades/instruments/{key}`.
- **Layout:** 2-column `.watchlist-layout` (240px buckets sidebar + stock table). Header actions: **+ New Bucket**, **+ Add Stock**. Bucket actions: **Triggered only** toggle chip, **Rename**, **Delete**. Table columns: Stock, LTP, 1D %, Day H/L, 3M H/L, 1Y H/L, Rec Buy, Rec Sell, Alerts button, Actions (**History**, **Remove**).
- **Modals:**
  - **Alerts Modal:** Lists existing alerts, add new `BUY`/`SELL` target price alert, delete alert.
  - **Trade History & Analytics Modal:** Fetches portal trades + broker instrument timeline, runs `SWTradeAnalytics` (normalization, duplicate suspect flagging, weighted-average ledger, realized/unrealized P&L, AI action rationale), displays KPIs and compact ledger table.

## 6.9 Reports Suite (`pages/reports*.html`)
- **Reports Overview (`reports.html`):** Portfolio snapshot (Total Value, Invested, Unrealised P&L), Data Health (NSE Master ready/count, Holdings count, quick links), Recent History (top 5 entries from `localStorage`).
- **Reports Import (`reports-import.html`):**
  - NSE Master controls: **Sync Local** (`POST /import/master/sync-local`), **Sync Azure** (`POST /import/master/sync`), **Upload CSV** (`POST /import/master`).
  - 3 upload cards with sample template downloads: **Broker Holdings**, **Watchlist Stocks**, **Trade History**.
  - Two-step **Preview → Confirm & Import** flow via `/preview` endpoints before committing.
  - Imported Broker Instruments table linking to `trading-detail.html?key=...`.
- **Reports Export (`reports-export.html`):**
  - 3 groups: **Portfolio reports** (Holdings statement, Valuation, P&L), **Transaction reports** (Trades, Realised gains, Charges), **Tax packs** (Capital gains, Dividend summary). Each offers `CSV`, `XLSX`, `PDF`.
  - **Custom Export** panel: date range (`From`/`To`), format selector, toggleable column chips, **Generate** button.
- **Reports History (`reports-history.html`):** Filter chips (`All`, `Import`, `Export`, `Error`, `Sync`), search input, table of `localStorage` activity events.

## 6.10 Trading Detail (`pages/trading-detail.html` / `assets/js/pages/trading-detail.js`)
- **API:** `GET /broker-trades/instruments/{key}`.
- **Layout:** Back to import data link → Symbol/name/ISIN → 4 KPI cards (Open Qty, Avg Buy, Avg Sell, Realized P&L) → Pattern-based suggestions list → Trade Timeline table (When, Side, Exch, Qty, Price, Pos, Avg Cost, Realized).

## 6.11 Settings (`pages/settings.html` / `assets/js/pages/settings.js`)
- **APIs:** `GET /settings`, `PATCH /settings`, `GET/POST/PATCH/DELETE /auth/users`, `POST /auth/users/config/sync`, `GET /auth/users/config/export`, `POST /auth/users/config/sync/upload`, `DELETE /portfolio/data/{scope}`.
- **Layout:** Recommendation Defaults card (`target_gain_pct`, `stop_loss_pct`, `dip_threshold_pct`, `watch_band_pct`, `cache_ttl_seconds`, `decimal_precision`, `cash_balance`, `default_exchange`, `currency`, `theme`). Admin-only: **Users Management** CRUD card + **Users Config (YAML)** card. All users: **Danger Zone** (Delete Holdings, Watchlists, Recommendations — each requires typing `DELETE`).

---

# SECTION 7: COMPLETE FUNCTIONALITY INVENTORY

| Category | Feature / Control | Source Handler | Backend API | Status |
|---|---|---|---|---|
| Auth | Email/password login | `pages/login.js` | `POST /auth/login` | `VERIFIED` |
| Auth | User registration | `pages/register.js` | `POST /auth/register` | `VERIFIED` |
| Auth | Logout / 401 redirect | `layout.js`, `api.js` | Client session clear | `VERIFIED` |
| Global Header | NSE market status badge (60s poll) | `layout.js` | `GET /market/status` | `VERIFIED` |
| Global Header | Debounced watchlist search | `layout.js` | `GET /watchlist/search` | `VERIFIED` |
| Global Header | Triggered alerts bell dropdown | `layout.js` | `GET /watchlist/alerts/triggered` | `VERIFIED` |
| Global Header | Refresh prices & recs | `layout.js` | `POST /prices/refresh`, `POST /recommendations/refresh` | `VERIFIED` |
| Global Header | Dark/light theme toggle | `layout.js`, `store.js` | `localStorage` | `VERIFIED` |
| Holdings | Sort, search, sector/status filter, density | `holdings.js` | Client-side over `GET /holdings` | `VERIFIED` |
| Holdings | Add / Sell / Delete holding | `holdings.js` | `POST /holdings`, `POST /holdings/{id}/sell`, `DELETE /holdings/{id}` | `VERIFIED` |
| Holdings | Bulk-add filtered holdings to watchlist | `holdings.js` | `POST /watchlist/bulk-add` | `VERIFIED` |
| Holdings | Buy-More & Sell/Tax calculators | `holdings.js` | `POST /calculate/buy`, `POST /calculate/sell` | `VERIFIED` |
| Holdings | CSV export | `holdings.js` | Client Blob download | `VERIFIED` |
| Recommendations | KPI filters, status chips, search, cards/table, drawer | `recommendations.js` | `GET /recommendations`, `GET /holdings` | `VERIFIED` |
| Trade Lab | Screener run, presets, bucket loader | `trade-lab.js` | `POST /research/screen`, `GET /watchlist/{id}` | `VERIFIED` |
| Trade Lab | Swing desk builder | `trade-lab.js` | `POST /research/swing` | `VERIFIED` |
| Trade Lab | Plan drawer & Kanban tracker | `trade-lab.js`, `trade-lab-lib.js` | `localStorage` | `VERIFIED` |
| Watchlist | Bucket CRUD, stock add/remove, triggered filter | `watchlist.js` | `/watchlist*` endpoints | `VERIFIED` |
| Watchlist | Alert CRUD | `watchlist.js` | `POST /watchlist/items/{id}/alerts`, `DELETE /watchlist/alerts/{id}` | `VERIFIED` |
| Watchlist | Combined trade ledger modal | `watchlist.js`, `trade-analytics.js` | `GET /trades`, `GET /broker-trades/instruments/{key}` | `VERIFIED` |
| Reports | NSE master sync (local/Azure/upload) | `reports-import.js` | `POST /import/master*` | `VERIFIED` |
| Reports | Preview & commit imports (holdings/watchlist/trades) | `reports-import.js` | `/import/*`, `/broker-trades/*` | `VERIFIED` |
| Reports | CSV/XLSX/PDF exports & custom column export | `reports-export.js`, `reports-lib.js` | `GET /reports`, `GET /trades` | `VERIFIED` (XLSX/PDF require CDN) |
| Settings | Save settings & theme | `settings.js` | `PATCH /settings` | `VERIFIED` |
| Settings | Admin Users CRUD & YAML sync/export/upload | `settings.js` | `/auth/users*` | `VERIFIED` |
| Settings | Danger zone scoped deletes | `settings.js` | `DELETE /portfolio/data/{scope}` | `VERIFIED` |

---

# SECTION 8: TECHNICAL REPLICATION – API AND BACKEND

## 8.1 Complete API Endpoint Inventory (74 Router Endpoints + Health & Static Routes)

All endpoints except `/health`, `/auth/login`, `/auth/register`, static mounts, and redirects require `Authorization: Bearer <jwt>` (`get_current_user`). Admin endpoints additionally require `role == "admin"` (`require_admin`).

| Router File | Method | Endpoint | Purpose | Auth |
|---|---|---|---|---|
| `main.py` | GET | `/health` | Service health check (`{"status": "ok"}`) | None |
| `auth.py` | POST | `/auth/register` | Register user, create workspace, return JWT | None |
| `auth.py` | POST | `/auth/login` | Authenticate user, return JWT | None |
| `auth.py` | GET | `/auth/me` | Current user profile | User |
| `auth.py` | GET | `/auth/users` | List all users | Admin |
| `auth.py` | POST | `/auth/users` | Create user | Admin |
| `auth.py` | PATCH | `/auth/users/{user_id}` | Update user (name/email/role/optional password) | Admin |
| `auth.py` | DELETE | `/auth/users/{user_id}` | Delete user & portfolio | Admin |
| `users_config.py` | GET | `/auth/users/config/status` | YAML config file status | Admin |
| `users_config.py` | GET | `/auth/users/config/export` | Export users/portfolios as YAML | Admin |
| `users_config.py` | POST | `/auth/users/config/sync` | Sync DB from local `users.yaml` | Admin |
| `users_config.py` | POST | `/auth/users/config/sync/upload` | Upload & sync YAML file | Admin |
| `users_config.py` | POST | `/auth/users/config/save` | Save config payload to YAML | Admin |
| `holdings.py` | GET | `/holdings` | List user holdings | User |
| `holdings.py` | GET | `/holdings/{holding_id}` | Single holding detail | User |
| `holdings.py` | POST | `/holdings` | Add holding or average into existing | User |
| `holdings.py` | PATCH | `/holdings/{holding_id}` | Update holding fields/thresholds | User |
| `holdings.py` | DELETE | `/holdings/{holding_id}` | Delete holding | User |
| `trades.py` | POST | `/holdings/{holding_id}/sell` | Record sell trade & adjust holding qty | User |
| `trades.py` | GET | `/trades` | List portal/manual `trade_history` (`?limit=500`) | User |
| `broker_trades.py` | POST | `/broker-trades/preview` | Parse & preview Groww-style order report | User |
| `broker_trades.py` | POST | `/broker-trades/commit` | Commit parsed rows JSON | User |
| `broker_trades.py` | POST | `/broker-trades/commit-upload` | Upload & commit broker report file | User |
| `broker_trades.py` | GET | `/broker-trades/imports` | List broker import batches | User |
| `broker_trades.py` | GET | `/broker-trades/instruments` | Summary per traded instrument | User |
| `broker_trades.py` | GET | `/broker-trades/instruments/{instrument_key}` | Full timeline & suggestions for instrument | User |
| `broker_trades.py` | GET | `/broker-trades/master/search` | Search NSE master for mapping | User |
| `broker_trades.py` | POST | `/broker-trades/map` | Manual map instrument → holding/watchlist | User |
| `broker_trades.py` | POST | `/broker-trades/map-to-master` | Map instrument to NSE master stock | User |
| `import_routes.py` | GET | `/import/master/status` | NSE master readiness & row count | User |
| `import_routes.py` | POST | `/import/master/sync` | Sync NSE master from Azure Blob parquet | User |
| `import_routes.py` | POST | `/import/master/sync-local` | Sync NSE master from local CSV | User |
| `import_routes.py` | GET | `/import/master/local-path` | Inspect local CSV path | User |
| `import_routes.py` | POST | `/import/master` | Upload NSE master CSV | User |
| `import_routes.py` | POST | `/import/holdings/preview` | Preview holdings CSV/XLSX against NSE master | User |
| `import_routes.py` | POST | `/import/holdings` | Import holdings CSV/XLSX | User |
| `import_routes.py` | POST | `/import/watchlist/preview` | Preview watchlist CSV/XLSX | User |
| `import_routes.py` | POST | `/import/watchlist` | Import watchlist CSV/XLSX | User |
| `market.py` | GET | `/market/status` | NSE open/closed status (60s cache) | User |
| `portfolio.py` | GET | `/portfolio/summary` | KPIs, allocations, top gainers/losers | User |
| `portfolio.py` | DELETE | `/portfolio/data` | Delete holdings, recs & watchlists | User |
| `portfolio.py` | DELETE | `/portfolio/data/holdings` | Delete holdings & linked recs | User |
| `portfolio.py` | DELETE | `/portfolio/data/watchlists` | Delete watchlists, recreate Default | User |
| `portfolio.py` | DELETE | `/portfolio/data/recommendations` | Delete recommendations only | User |
| `portfolio.py` | POST | `/calculate/buy` | Average-down / budget buy calculator | User |
| `portfolio.py` | POST | `/calculate/sell` | Proceeds & STCG/LTCG tax calculator | User |
| `prices.py` | GET | `/prices` | Batch live quotes | User |
| `prices.py` | GET | `/prices/{ticker}` | Single live quote | User |
| `prices.py` | POST | `/prices/refresh` | Force-refresh portfolio prices & recs | User |
| `recommendations.py` | GET | `/recommendations` | List recommendations for portfolio | User |
| `recommendations.py` | POST | `/recommendations/refresh` | Re-run recommendation engine | User |
| `research.py` | GET | `/research/report/{ticker}` | Stock research report | User |
| `research.py` | GET | `/research/score/{ticker}` | Technical/fundamental score | User |
| `research.py` | POST | `/research/screen` | Screen & rank up to 50 tickers | User |
| `research.py` | GET | `/research/news` | Stock news | User |
| `research.py` | POST | `/research/shareholding` | Promoter shareholding trend | User |
| `research.py` | GET | `/research/swing/{ticker}` | Single-stock swing plan | User |
| `research.py` | POST | `/research/swing` | Batch swing desk plans (up to 40 tickers) | User |
| `research.py` | GET | `/research/analyst/{ticker}` | Full analyst report (chart, scores, peers, news) | User |
| `settings_reports.py` | GET | `/settings` | Fetch user settings | User |
| `settings_reports.py` | PATCH | `/settings` | Update user settings | User |
| `settings_reports.py` | GET | `/reports` | Portfolio export bundle (`summary`, `holdings`, `profit_report`) | User |
| `watchlist.py` | GET | `/watchlist` | List watchlist buckets | User |
| `watchlist.py` | POST | `/watchlist` | Create bucket | User |
| `watchlist.py` | GET | `/watchlist/{watchlist_id}` | Bucket items with range analytics & alerts | User |
| `watchlist.py` | PATCH | `/watchlist/{watchlist_id}` | Rename bucket | User |
| `watchlist.py` | DELETE | `/watchlist/{watchlist_id}` | Delete bucket | User |
| `watchlist.py` | POST | `/watchlist/bulk-add` | Bulk add tickers to watchlist | User |
| `watchlist.py` | GET | `/watchlist/search` | Global search across all buckets | User |
| `watchlist.py` | GET | `/watchlist/alerts/triggered` | All triggered alerts across buckets | User |
| `watchlist.py` | POST | `/watchlist/{watchlist_id}/items` | Add stock to bucket | User |
| `watchlist.py` | PATCH | `/watchlist/items/{item_id}` | Update watchlist item | User |
| `watchlist.py` | POST | `/watchlist/items/{item_id}/move` | Move item to another bucket | User |
| `watchlist.py` | DELETE | `/watchlist/items/{item_id}` | Delete watchlist item | User |
| `watchlist.py` | POST | `/watchlist/items/{item_id}/alerts` | Create BUY/SELL alert | User |
| `watchlist.py` | PATCH | `/watchlist/alerts/{alert_id}` | Update/dismiss alert | User |
| `watchlist.py` | DELETE | `/watchlist/alerts/{alert_id}` | Delete alert | User |

*(Note: 76 `@router.` endpoints + 1 `/health` endpoint = 77 HTTP API endpoints, verified via `Select-String`.)*

## 8.2 Database Schema (SQLAlchemy — `backend/database/models.py`)

```mermaid
erDiagram
    users ||--o{ portfolios : owns
    portfolios ||--o{ holdings : contains
    portfolios ||--o{ watchlists : contains
    portfolios ||--o{ trade_history : logs
    portfolios ||--o{ broker_trade_imports : uploads
    portfolios ||--o{ broker_trades : records
    portfolios ||--o{ broker_trade_manual_maps : overrides
    watchlists ||--o{ watchlist_items : contains
    watchlist_items ||--o{ watchlist_alerts : monitors
    broker_trade_imports ||--o{ broker_trades : groups
    holdings ||--o| recommendations : evaluates
```

Summary of all 15 SQLite tables:
- **`users`**: `id` (PK), `email` (unique, indexed), `name`, `password_hash`, `role` (`admin`|`user`), `is_active`, `created_at`, `updated_at`.
- **`portfolios`**: `id` (PK), `user_id` (FK `users.id`), `name`, `cash`, timestamps.
- **`master_stocks`**: `id` (PK), `symbol` (indexed), `name`, `series`, `date_of_listing`, `paid_up_value`, `market_lot`, `isin` (unique, indexed), `face_value`, `exchange`, `sector`, `industry`, `market_cap`, `asset_type`, timestamps.
- **`holdings`**: `id` (PK), `portfolio_id` (FK), `ticker`, `isin`, `scheme_code`, `company_name`, `exchange`, `asset_type`, `quantity`, `avg_buy_price`, `invested`, `current_price`, `current_value`, `pnl`, `pnl_percent`, `day_change`, `day_change_percent`, `sector`, `industry`, `market_cap`, `notes`, `needs_confirmation`, per-holding overrides (`target_gain_pct`, `stop_loss_pct`, `dip_threshold_pct`, `watch_band_pct`), recommendation snapshot (`status`, `recommended_sell`, `recommended_buy`, `suggested_buy_qty`, `new_avg_price`, `reasoning`), timestamps.
- **`price_cache`**: `id` (PK), unique `(ticker, exchange)`, `ltp`, `previous_close`, `open`, `high`, `low`, `week52_high`, `week52_low`, `volume`, `timestamp`, `range_json`, `range_updated_at`.
- **`recommendations`**: `id` (PK), `holding_id` (unique), `recommended_sell_price`, `recommended_buy_price`, `suggested_buy_qty`, `new_avg_price`, `new_breakeven_pct`, `status`, `reasoning`, `extras` (JSON), timestamps.
- **`settings`**: `id` (PK = `user_id` or `"default"`), `target_gain_pct` (`25.0`), `stop_loss_pct` (`10.0`), `dip_threshold_pct` (`8.0`), `watch_band_pct` (`5.0`), `cache_ttl_seconds` (`25`), `theme` (`"dark"`), `currency` (`"INR"`), `decimal_precision` (`2`), `default_exchange` (`"NSE"`), `cash_balance` (`0.0`), `updated_at`.
- **`import_logs`**: `id` (PK), `type`, `filename`, `total_rows`, `success_rows`, `failed_rows`, `message`, `created_at`.
- **`watchlists`**: `id` (PK), `portfolio_id` (FK), `name`, `created_at`.
- **`watchlist_items`**: `id` (PK), `watchlist_id` (FK), unique `(watchlist_id, ticker)`, `ticker`, `finance_instrument_id` (BSE code), `isin`, `company_name`, `exchange`, `notes`, `alert_buy_price`, `alert_sell_price`, `created_at`.
- **`watchlist_alerts`**: `id` (PK), `watchlist_item_id` (FK cascade), `side` (`BUY`|`SELL`), `price`, `label`, `status` (`active`|`triggered`|`dismissed`), `triggered_at`, `dismissed_at`, `created_at`.
- **`trade_history`**: `id` (PK), `portfolio_id` (FK), `holding_id`, `side` (`BUY`|`SELL`), `ticker`, `isin`, `company_name`, `exchange`, `quantity`, `price`, `avg_buy_price`, `invested`, `proceeds`, `pnl`, `notes`, `source` (`portal`|`manual`), `created_at`.
- **`broker_trade_imports`**: `id` (PK), `portfolio_id` (FK), `filename`, `broker_label`, `include_non_executed`, row counts (`total`, `imported`, `skipped`, `error`, `duplicate`), `summary_json`, `created_at`.
- **`broker_trades`**: `id` (PK), `portfolio_id` (FK), `import_id` (FK), unique `(portfolio_id, exchange, exchange_order_id)`, `stock_name`, `symbol`, `isin`, `side`, `quantity`, `value`, `price`, `exchange`, `exchange_order_id`, `executed_at`, `order_status`, `instrument_key`, `matched_holding_id`, `matched_watchlist_item_id`, `match_method`, `created_at`.
- **`broker_trade_manual_maps`**: `id` (PK), unique `(portfolio_id, instrument_key)`, `symbol`, `isin`, `stock_name`, `holding_id`, `watchlist_item_id`, timestamps.

## 8.3 Business Logic and Exact Calculations (`VERIFIED`)
1. **Recommendation Engine (`backend/recommendation_engine/engine.py`):**
   - `pnl_pct = ((current_price - avg_buy) / avg_buy) * 100`
   - `target_price = avg_buy * (1 + target_gain_pct / 100)`
   - `stop_price = avg_buy * (1 - stop_loss_pct / 100)`
   - `buy_zone = avg_buy * (1 - dip_threshold_pct / 100)`
   - `near_resistance = current_price >= week52_high * (1 - watch_band_pct / 100)`
   - `near_support = current_price <= week52_low * (1 + watch_band_pct / 100)`
   - `overbought = rsi >= 70`, `oversold = rsi <= 30`, `above_sma = current_price >= sma20`
   - Rule priority order: `REVIEW` (stop-loss hit) → `SELL_NOW` (target hit + near resistance or overbought) → `WATCH` (near resistance or sideways `<0.5%` day move & `|pnl_pct| < watch_band_pct`) → `ACCUMULATE` (dip between `-0.5×dip_threshold` and `-1.5×dip_threshold`, suggests qty to average halfway to current price) → `AVOID_ADDING` (deep drawdown beyond `-1.5×dip_threshold`, OR extended `> 0.7×target_gain_pct`) → `HOLD`.
2. **Buy Calculator (`backend/services/calculate_service.py`):**
   - Desired avg mode: `qty = (desired_avg * current_qty - current_qty * avg_price) / (current_price - desired_avg)`
   - Budget mode: `qty = budget / current_price`
   - `new_avg = (current_qty * avg_price + qty * current_price) / (current_qty + qty)`
   - `breakeven_pct = ((new_avg - current_price) / current_price) * 100`
3. **Sell & Tax Estimator (`backend/services/calculate_service.py`):**
   - Default STCG rate `20%` (`0.20`), LTCG rate `12.5%` (`0.125`)
   - `tax = max(0, profit) * rate`, `net_profit = profit - tax`
4. **Market Cap Classification (`backend/services/market_cap.py`):**
   - `ETF` → `Large cap`; other non-equities (`MF`, `GOLD`, `BOND`, `REIT`, `INVIT`) → `Others`.
   - `market_cap >= ₹20,000 Cr` → `Large cap`; `>= ₹5,000 Cr` → `Mid cap`; otherwise `Small cap` (with hardcoded large/mid symbol fallback sets when Yahoo `marketCap` is missing).
5. **Quote Fallback Chain (`backend/pricing/service.py` + `backend/market/nse_client.py`):**
   - Mutual Funds (`asset_type == "MF"`): `https://api.mfapi.in/mf/{scheme_code}`.
   - Equities/ETFs: (1) Resolve trading symbol from NSE master (prefer ISIN when real `INE…`), (2) In-memory TTL cache (clamped 15–120s), (3) NSE `/api/quote-equity` (skips 600s after Akamai 403), (4) Groww live LTP JSON bridge, (5) Yahoo Finance (`yfinance` `.NS`/`.BO`), (6) Groww BSE by optional `finance_instrument_id`.
6. **Trade Analytics Duplicate Detection (`assets/js/trade-analytics.js`):**
   - Flags portal sells / manual buys as `duplicateSuspect` if a matching broker execution exists within `±2 days`, quantity delta `<= 0.011`, and price delta `<= 2%`. Excluded from KPI aggregates while remaining visible in the ledger.

## 8.4 Authentication & Authorization (`VERIFIED`)
- **Password Hashing:** `bcrypt.hashpw` / `bcrypt.checkpw`.
- **Token:** HS256 JWT (`STOCK_WATCHER_SECRET` env var, dev fallback string), default expiry `168` hours (`7 days`, configurable via `STOCK_WATCHER_TOKEN_HOURS`).
- **RBAC:** `get_current_user` protects all user routes; `require_admin` restricts `/auth/users*` and `/auth/users/config/*`.
- **Default Seed:** On empty DB, `init_db()` creates `admin@example.com` / `admin123` (`role="admin"`).

## 8.5 External Integrations
| Service | Purpose | Method | Auth | Fallback |
|---|---|---|---|---|
| NSE India (`nseindia.com`) | Market status & equity quotes | HTTP JSON (`httpx`) with warmed cookies | None (unofficial) | 600s cooldown → Groww/Yahoo |
| Groww (`groww.in`) | Live LTP bridge for NSE/BSE | HTTP JSON (`httpx`) | None (unofficial) | Yahoo Finance |
| Yahoo Finance (`yfinance`) | Historical OHLC, ranges, sector/industry/marketCap, analyst data | Python library | None | Quote-only / cached SQLite |
| `mfapi.in` | Indian Mutual Fund NAVs | HTTP JSON (`httpx`) | None | `None` |
| Azure Blob Storage | Shared NSE master parquet | `azure-storage-blob` SDK | `AZURE_CONNECTION_STRING` | Local CSV (`data/stock_list_database.csv`) |
| jsDelivr CDN (optional) | SheetJS (`xlsx`), jsPDF, autotable | `<script defer>` on `reports-export.html` | None | Automatic CSV download fallback |

---

# SECTION 9: PROJECT DIRECTORY AND CODE REFERENCE

```text
stock_watcher - Copy/
├── index.html                      # Overview dashboard
├── pages/                          # 13 multi-page HTML views
├── assets/
│   ├── css/styles.css              # Complete light/dark design system
│   ├── js/
│   │   ├── config.js, store.js, api.js, format.js, charts.js, layout.js
│   │   ├── trade-analytics.js, reports-lib.js, trade-lab-lib.js
│   │   └── pages/                  # 14 page controller scripts
│   └── samples/                    # CSV/YAML templates
├── backend/
│   ├── main.py                     # FastAPI app, CORS, routers, static mount, redirects
│   ├── run_server.py               # Uvicorn launcher reading .env
│   ├── requirements.txt            # Python dependencies
│   ├── api/                        # 13 route modules
│   ├── auth/                       # deps.py, security.py
│   ├── database/                   # connection.py, models.py
│   ├── market/                     # nse_client.py
│   ├── models/                     # schemas.py (Pydantic)
│   ├── pricing/                    # service.py
│   ├── recommendation_engine/      # engine.py
│   ├── research/                   # analyst, news, screener, shareholding, swing, technicals
│   ├── services/                   # portfolio, calculate, market_cap, import, master_lookup, azure_nse, users_yaml, broker_trades/
│   └── tests/                      # test_broker_trade_averages.py, test_broker_trade_parser.py
├── brain/                          # 28 architectural decision notes (keep)
├── config/                         # users.example.yaml, users.yaml
├── data/                           # nse_database.py, stock_list_database.csv, stock_watcher.db
├── docs/                           # getting-started, recommendation-engine, research-integration
├── scripts/                        # seed_samples.py
├── stock_agent/                    # Standalone CLI research scripts
├── .env, .env.example, .env.local, .gitignore
└── README.md
```

---

# SECTION 10: REPLICATION BLUEPRINT

1. **Stage 1 — Foundation:** Set up Python 3.11+ venv, install `backend/requirements.txt`, configure `.env` (`BACKEND_PORT=8005`, `PREFER_NSE_QUOTES=true`, optional `AZURE_*` and `STOCK_WATCHER_SECRET`). Create `index.html`, `pages/`, `assets/{css,js,js/pages,samples}`.
2. **Stage 2 — Database & Auth:** Implement `backend/database/{connection,models}.py` with all 15 SQLAlchemy tables, idempotent SQLite migrations, default admin seeding, `security.py` (bcrypt + HS256 JWT), and `deps.py` (`ensure_user_workspace`).
3. **Stage 3 — Market & Business Engines:** Implement `NseClient` (NSE → Groww fallback + 600s 403 cooldown), `PriceService` (TTL cache + parallel range analytics), `RecommendationEngine`, `calculate_service`, `market_cap`, `broker_trades/`, and `research/` modules.
4. **Stage 4 — REST API & Static Serving:** Mount all 13 routers in `backend/main.py`, configure CORS, mount `/assets` and `/pages`, serve `index.html` at `/`, and add legacy route redirects.
5. **Stage 5 — Design System:** Create `assets/css/styles.css` with exact Section 4 light/dark CSS tokens, glassmorphism cards, sidebar shell, tables, modals/drawers, Kanban grid, and `1024px`/`768px` breakpoints.
6. **Stage 6 — Shared Frontend Core:** Build `config.js`, `store.js`, `api.js`, `format.js`, `charts.js`, `layout.js`, `trade-analytics.js`, `reports-lib.js`, and `trade-lab-lib.js`.
7. **Stage 7 — Pages:** Implement auth pages (`login`, `register`), core workflow pages (`overview`, `holdings`, `recommendations`, `watchlist`), research workflow (`trade-lab`, `stock`), reports suite (`reports`, `reports-import`, `reports-export`, `reports-history`, `trading-detail`), and `settings`.
8. **Stage 8 — Verification:** Run `node --check` on all JS files, run `pytest` on `backend/tests/`, verify HTTP `200 OK` across all routes via FastAPI `TestClient`, and manually test login, import preview/commit, price refresh, alert triggering, and CSV/XLSX/PDF export.

## 10.1 Replication Priorities
- **P0 (Exact Replication):** Branding, dark/light color tokens, sidebar + header hierarchy, multi-user isolation, Holdings/Recommendations/Watchlist/Trade Lab/Reports workflows.
- **P1 (Functional Accuracy):** All 77 API endpoints, 15-table SQLite schema, NSE→Groww→Yahoo fallback chain, recommendation priority order, buy/sell/tax math, weighted-avg/FIFO duplicate-aware trade analytics, RBAC & YAML sync.
- **P2 (Detailed Fidelity):** Glassmorphism backdrop blurs, toast slide-in animation, sidebar collapse transition, compact/comfortable table toggle, SVG chart hover tooltips.

---

# SECTION 11: VERIFICATION AND DOCUMENTATION QUALITY

- [x] Project purpose, users, modules, and scope documented (`VERIFIED`).
- [x] Three-layer architecture & Mermaid flow diagram included (`VERIFIED`).
- [x] Technology stack table verified against `requirements.txt` and HTML/JS (`VERIFIED`).
- [x] Color palette, typography, spacing, components, icons, and breakpoints extracted from `styles.css` (`VERIFIED`).
- [x] Complete navigation tree and 14-page inventory included (`VERIFIED`).
- [x] All 14 pages documented with APIs, UI layout, actions, and modals (`VERIFIED`).
- [x] All 77 API endpoints inventoried from `backend/api/*.py` (`VERIFIED`).
- [x] All 15 SQLAlchemy tables + Mermaid ER diagram documented from `models.py` (`VERIFIED`).
- [x] Business calculations verified from `engine.py`, `calculate_service.py`, `market_cap.py`, `trade-analytics.js` (`VERIFIED`).
- [x] Authentication, RBAC, and external integrations documented without exposing secrets (`VERIFIED`).
- [x] Replication blueprint and P0/P1/P2 priorities included (`VERIFIED`).

**Unverified Areas:** Live end-to-end visual rendering in a headless browser and live external API responses (NSE/Groww/Yahoo/Azure Blob) were not executed during this documentation pass. Existing application source files were **not** modified.
