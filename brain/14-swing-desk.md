# Swing Desk

Daily swing / short-hold planner for 1–7 day trades with a **2% / 3% / 5%** take-profit ladder.

## Where
- UI: `/swing` (sidebar **Swing Desk**)
- API: `POST /research/swing`, `GET /research/swing/{ticker}`
- Logic: `backend/research/swing.py`

## Output per ticker
- **Bias:** LONG | WAIT | AVOID
- **Buy zone** (10d support / SMA20 pullback — not 60d research support)
- **Planned entry**, **stop** (default −2.5%)
- **Book levels:** +2%, +3%, +5% from planned entry
- **Hold hint:** 1–7 trading days
- Reasons + risk flags

## How to use
1. Put daily candidates in a Watchlist bucket (or paste tickers)
2. Open Swing Desk → Load bucket → Build swing cards
3. Focus on **LONG**; use **WAIT** as pullback alerts; skip **AVOID**
4. Manage the trade yourself (platform does not place orders)

## vs Screener / Recommendations
| Screen | Role |
|--------|------|
| Swing Desk | Your daily 2–5% swing plan |
| Screener | Broader research score (wider levels) |
| Recommendations | Only for **owned** portfolio holdings |
