import httpx
from pathlib import Path

base = "http://127.0.0.1:8000"
print(httpx.get(f"{base}/health").json())

for path, endpoint in [
    ("public/samples/nse-master-sample.csv", "/import/master"),
    ("public/samples/holdings-sample.csv", "/import/holdings"),
]:
    files = {"file": (Path(path).name, Path(path).read_bytes(), "text/csv")}
    r = httpx.post(f"{base}{endpoint}", files=files, timeout=60)
    print(endpoint, r.status_code, r.text[:400])

print("holdings", len(httpx.get(f"{base}/holdings").json()))
ref = httpx.post(f"{base}/prices/refresh", timeout=180)
print("refresh", ref.json())
s = httpx.get(f"{base}/portfolio/summary").json()
print({k: s[k] for k in ["total_holdings", "invested_amount", "current_value", "overall_pnl", "winning_stocks"]})
