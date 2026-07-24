# Allocation charts (Tickertape-style)

Dashboard/Portfolio use side-by-side donut cards:

- **Market cap** — Large / Mid / Small (symbol lists + thresholds)
- **Sector allocation** — per-sector count, value, allocation %, P&L

Each card: centered donut with label + table (color bar, stocks count, current/allocation, returns).

Component: `src/components/charts/allocation-charts.tsx`
API fields: `market_cap_allocation`, `sector_allocation` on `/portfolio/summary`
