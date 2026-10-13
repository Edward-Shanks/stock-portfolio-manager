# Watchlist stock detail popup

Click **any watchlist row** → centered decision-support popup.

## Layout

**Left — KPI panel**
1. **Position & P&L** — LTP, last buy/sell, realized / unrealized / total P&L, open qty  
2. **Buy Summary** — bought qty, avg buy, buy value, buy trade count  
3. **Sell Summary** — sold qty, avg sell, sell value, sell trade count  
4. **AI Recommendation** — buy/sell ranges, action (Buy/Add/Hold/Reduce/Sell), short rationale + disclaimer  

**Right — Trade Ledger**
- Bookkeeping table: Date, Type, Qty, Price, Value, Realized P&L, Notes (+ running qty/avg)  
- Sort, filter (type / source / date range), CSV export  
- Sources: Broker file, Manual holding (Add holding), Portal sell; near-duplicates flagged  


## Formulas (`src/lib/trade-analytics.ts`)

- Open qty = bought − sold (weighted-average cost basis; FIFO supported in util)  
- Realized P&L = Σ (sell price − avg cost) × qty on sells  
- Unrealized = (LTP − open avg) × open qty  
- Total = realized + unrealized  
- Portal sells that match broker sells (qty/price/date) excluded from KPIs but shown in ledger  

## Empty / error states

- No trades → helpful empty copy  
- LTP missing → “LTP unavailable” + Retry  
- Reconciliation banner when duplicates / oversells detected  

## Files

- `src/lib/trade-analytics.ts`  
- `src/components/watchlist/stock-detail/{kpi-card,recommendation-panel,trade-ledger-table,empty-state}.tsx`  
- `src/components/watchlist/stock-trade-history.tsx`  
- `src/app/watchlist/page.tsx` (row click)  
