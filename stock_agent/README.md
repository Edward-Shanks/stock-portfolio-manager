# stock_agent — reference only

Personal Stock Research Assistant scripts kept as a **canonical CLI reference**.

**Do not import these from FastAPI.** Product code lives in:

- `backend/research/technicals.py`
- `backend/research/screener.py`
- `backend/research/news.py`
- `backend/research/shareholding.py`
- `backend/api/research.py`

Integration sketch: `docs/research-integration.md` · `brain/12-research-from-stock-agent.md`

---

## Files in this folder

| File | Role |
|------|------|
| `stock_report.py` | Original CLI report engine |
| `daily_screener.py` | Original CLI screener |
| `stock_news.py` | Original CLI news |
| `backtest_screener.py` | CLI backtest (not yet in backend) |
| `shareholding_tracker.py` | CLI NSE shareholding |
| `watchlist.txt` | Sample Yahoo symbols (`.NS`) |
| `watchlist_nse_symbols.txt` | Sample plain NSE symbols |

Duplicate `files2/3/4` folders and zips were removed.

## CLI usage (optional)

```bash
pip install yfinance pandas pandas-ta backtesting nse
python stock_report.py RELIANCE.NS
python daily_screener.py --watchlist watchlist.txt --top 10
python backtest_screener.py RELIANCE.NS --years 5
python shareholding_tracker.py RELIANCE TCS
python stock_news.py "Reliance Industries"
```

Research aid only — not financial advice. Original toolkit noted personal/non-commercial use; review licensing before commercial SaaS packaging of unmodified scripts.
