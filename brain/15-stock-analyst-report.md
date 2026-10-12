# Stock Analyst Report

Deep-dive dossier opened by clicking a ticker from **Swing Desk** or **Screener**.

## Routes
- UI: `/stock/{TICKER}` e.g. `/stock/KRISHANA`
- API: `GET /research/analyst/{ticker}?exchange=NSE`
- Logic: `backend/research/analyst.py`

## Sections
1. **Decision** — LONG/WAIT/AVOID, buy zone, stop, +2/+3/+5% books, when to buy/sell
2. **Price chart** (~6 months)
3. **Technical score** (0–100) + factor breakdown with meanings
4. **Fundamental score** (0–100) + factor breakdown
5. **Fundamentals grid** — P/E, P/B, ROE, D/E, EPS, book, 52w, fair-value anchors, etc.
6. **Peers** — best-effort industry peer sample (P/E, 1M/3M)
7. **Shareholding** — promoter trend when `nse` package works
8. **News** — Google News RSS + tone hint

## Notes
Free-data limits apply (see `data_notes` in API response). Not investment advice.
