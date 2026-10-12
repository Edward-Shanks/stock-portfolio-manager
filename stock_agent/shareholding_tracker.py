"""
Shareholding Pattern & Promoter Pledge Tracker
================================================

Tracks quarter-over-quarter promoter holding and (best-effort) promoter
pledge trends — the risk-flag data that isn't available in yfinance.

Data source: NSE's own "corporate-share-holdings-master" endpoint, accessed
via the free, open-source `nse` package (BennyThadikaran/NseIndiaApi on
GitHub). This is the SAME data NSE shows on its public
"Corporate Filings > Shareholding Pattern" pages — we're just reading it
programmatically instead of clicking through the website. For personal,
non-commercial use, per NSE's own Terms of Use.

Two things this gives you that yfinance doesn't:
1. Promoter holding % trend across recent quarters (rising/falling = signal)
2. A best-effort pledge-percentage read from the linked XBRL filing (see the
   PLEDGE PARSING NOTE below — this part is experimental)

Usage:
    python shareholding_tracker.py RELIANCE TCS INFY
    python shareholding_tracker.py --watchlist watchlist_nse_symbols.txt
"""

import argparse
import re
import time
import warnings
import urllib.request
import xml.etree.ElementTree as ET

import pandas as pd
from nse import NSE

warnings.filterwarnings("ignore")


# ---------------------------------------------------------------------------
# 1. FETCH QUARTERLY SHAREHOLDING RECORDS
# ---------------------------------------------------------------------------

def fetch_shareholding(symbol: str, download_folder: str = ".") -> list[dict]:
    """
    symbol: plain NSE symbol WITHOUT the .NS suffix (e.g. "RELIANCE", not
    "RELIANCE.NS") — this endpoint wants NSE's raw symbol code.
    """
    with NSE(download_folder) as nse:
        records = nse.shareholding(symbol)
    return records or []


# ---------------------------------------------------------------------------
# 2. QUARTER-OVER-QUARTER TREND
# ---------------------------------------------------------------------------

def analyze_trend(records: list[dict], quarters: int = 4) -> dict:
    """
    Builds a simple promoter-holding trend summary from the most recent
    `quarters` filings. Flags consecutive declines (a real risk signal)
    or consecutive increases (a mild positive signal).
    """
    if not records:
        return {"available": False}

    df = pd.DataFrame(records[:quarters]).copy()
    df["pr_and_prgrp"] = pd.to_numeric(df["pr_and_prgrp"], errors="coerce")
    df["public_val"] = pd.to_numeric(df["public_val"], errors="coerce")
    df["date"] = pd.to_datetime(df["date"], format="%d-%b-%Y", errors="coerce")
    df = df.sort_values("date")  # oldest -> newest

    promoter_series = df["pr_and_prgrp"].tolist()
    dates = df["date"].dt.strftime("%b %Y").tolist()

    changes = [round(promoter_series[i] - promoter_series[i - 1], 2)
               for i in range(1, len(promoter_series))]

    consecutive_declines = 0
    for c in reversed(changes):
        if c < 0:
            consecutive_declines += 1
        else:
            break

    consecutive_increases = 0
    for c in reversed(changes):
        if c > 0:
            consecutive_increases += 1
        else:
            break

    if consecutive_declines >= 2:
        flag = f"RISK: promoter holding falling for {consecutive_declines} straight quarters"
    elif consecutive_increases >= 2:
        flag = f"POSITIVE: promoter holding rising for {consecutive_increases} straight quarters"
    else:
        flag = "Stable / no clear trend"

    return {
        "available": True,
        "quarters": dates,
        "promoter_pct_by_quarter": promoter_series,
        "qoq_change": changes,
        "latest_promoter_pct": promoter_series[-1] if promoter_series else None,
        "trend_flag": flag,
        "xbrl_latest_url": records[0].get("xbrl") if records else None,
    }


# ---------------------------------------------------------------------------
# 3. PLEDGE PARSING (best-effort, experimental)
# ---------------------------------------------------------------------------
#
# PLEDGE PARSING NOTE:
# The top-level shareholding endpoint gives promoter/public/employee-trust
# percentages, but NOT pledge %. Pledge data lives inside the linked XBRL
# filing (the "xbrl" field / "xbrl_latest_url" above). XBRL tag names for
# this filing type aren't perfectly standardized across companies/years, so
# rather than hardcode one exact tag, this function searches every XML
# element whose tag name contains "pledg" or "encumber" (case-insensitive)
# and returns whatever numeric values it finds alongside their tag names —
# you eyeball which one is the right "% of promoter holding pledged" figure.
# This is intentionally conservative rather than silently wrong: if nothing
# matches, it returns an empty list rather than guessing.

def fetch_pledge_data_best_effort(xbrl_url: str, timeout: int = 15) -> list[dict]:
    if not xbrl_url:
        return []
    try:
        req = urllib.request.Request(xbrl_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            xml_data = resp.read()
        root = ET.fromstring(xml_data)
    except Exception as e:
        return [{"error": str(e)}]

    hits = []
    for elem in root.iter():
        tag_local = re.sub(r"^\{.*\}", "", elem.tag)  # strip XML namespace
        if re.search(r"pledg|encumber", tag_local, re.IGNORECASE):
            text = (elem.text or "").strip()
            if text:
                hits.append({"tag": tag_local, "value": text})
    return hits


# ---------------------------------------------------------------------------
# 4. BATCH RUN
# ---------------------------------------------------------------------------

def run_tracker(symbols: list[str], with_pledge: bool = False, delay_sec: float = 1.0) -> pd.DataFrame:
    rows = []
    for i, sym in enumerate(symbols):
        try:
            records = fetch_shareholding(sym)
            trend = analyze_trend(records)
            row = {
                "symbol": sym,
                "latest_promoter_pct": trend.get("latest_promoter_pct"),
                "trend_flag": trend.get("trend_flag"),
                "quarters": ", ".join(trend.get("quarters", [])),
                "promoter_pct_history": trend.get("promoter_pct_by_quarter"),
            }
            if with_pledge and trend.get("available"):
                pledge_hits = fetch_pledge_data_best_effort(trend.get("xbrl_latest_url"))
                row["pledge_data_raw"] = pledge_hits if pledge_hits else "None found in filing"
            rows.append(row)
        except Exception as e:
            rows.append({"symbol": sym, "error": str(e)})

        # Be a polite, low-frequency requester — this is quarterly data,
        # there's no reason to hammer the endpoint.
        if i < len(symbols) - 1:
            time.sleep(delay_sec)

    return pd.DataFrame(rows)


def print_report(df: pd.DataFrame):
    print("\n" + "=" * 100)
    print("  SHAREHOLDING / PROMOTER HOLDING TREND")
    print("=" * 100)
    for _, row in df.iterrows():
        print(f"\n{row['symbol']}:")
        if "error" in row and pd.notna(row.get("error")):
            print(f"  [!] {row['error']}")
            continue
        print(f"  Latest promoter holding: {row['latest_promoter_pct']}%")
        print(f"  Trend: {row['trend_flag']}")
        print(f"  Quarters covered: {row['quarters']}")
        print(f"  History: {row['promoter_pct_history']}")
        if "pledge_data_raw" in row and pd.notna(row.get("pledge_data_raw")) is not False:
            print(f"  Pledge filing scan (experimental): {row.get('pledge_data_raw')}")


def main():
    parser = argparse.ArgumentParser(description="Shareholding pattern & promoter pledge tracker")
    parser.add_argument("symbols", nargs="*", help="Plain NSE symbols, e.g. RELIANCE TCS INFY (no .NS suffix)")
    parser.add_argument("--watchlist", help="Text file, one plain NSE symbol per line (no .NS suffix)")
    parser.add_argument("--with-pledge", action="store_true",
                         help="Also attempt the experimental XBRL pledge scan (slower, one extra fetch per symbol)")
    parser.add_argument("--save", default="shareholding_report.csv")
    args = parser.parse_args()

    symbols = list(args.symbols)
    if args.watchlist:
        with open(args.watchlist) as fh:
            symbols += [line.strip() for line in fh if line.strip() and not line.startswith("#")]

    if not symbols:
        print("No symbols given. Example: python shareholding_tracker.py RELIANCE TCS INFY")
        return

    df = run_tracker(symbols, with_pledge=args.with_pledge)
    print_report(df)
    df.to_csv(args.save, index=False)
    print(f"\nSaved to {args.save}")


if __name__ == "__main__":
    main()
