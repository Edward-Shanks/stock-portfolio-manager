"""
Promoter shareholding trend (NSE public filings).

Adapted from stock_agent/shareholding_tracker.py.
Requires optional package: `nse` (BennyThadikaran/NseIndiaApi).
If not installed, callers get a clear error payload.
"""

from __future__ import annotations

import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any


def _nse_available() -> bool:
    try:
        import nse  # noqa: F401

        return True
    except ImportError:
        return False


def fetch_shareholding_records(symbol: str, download_folder: str = ".") -> list[dict]:
    """Plain NSE symbol without .NS suffix."""
    from nse import NSE

    with NSE(download_folder) as nse_client:
        records = nse_client.shareholding(symbol.upper())
    return records or []


def analyze_promoter_trend(records: list[dict], quarters: int = 4) -> dict[str, Any]:
    if not records:
        return {"available": False}

    import pandas as pd

    df = pd.DataFrame(records[:quarters]).copy()
    df["pr_and_prgrp"] = pd.to_numeric(df["pr_and_prgrp"], errors="coerce")
    df["date"] = pd.to_datetime(df["date"], format="%d-%b-%Y", errors="coerce")
    df = df.sort_values("date")

    promoter_series = [float(x) for x in df["pr_and_prgrp"].tolist() if x == x]
    dates = df["date"].dt.strftime("%b %Y").tolist()
    changes = [
        round(promoter_series[i] - promoter_series[i - 1], 2)
        for i in range(1, len(promoter_series))
    ]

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


def fetch_pledge_data_best_effort(xbrl_url: str | None, timeout: int = 15) -> list[dict[str, str]]:
    if not xbrl_url:
        return []
    try:
        req = urllib.request.Request(xbrl_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            xml_data = resp.read()
        root = ET.fromstring(xml_data)
    except Exception as e:
        return [{"error": str(e)}]

    hits: list[dict[str, str]] = []
    for elem in root.iter():
        tag_local = re.sub(r"^\{.*\}", "", elem.tag)
        if re.search(r"pledg|encumber", tag_local, re.IGNORECASE):
            text = (elem.text or "").strip()
            if text:
                hits.append({"tag": tag_local, "value": text})
    return hits


def shareholding_report(
    symbols: list[str],
    *,
    with_pledge: bool = False,
    delay_sec: float = 1.0,
) -> list[dict[str, Any]]:
    if not _nse_available():
        return [
            {
                "error": "Optional package 'nse' is not installed. pip install nse",
                "available": False,
            }
        ]

    rows: list[dict[str, Any]] = []
    clean = [s.strip().upper().replace(".NS", "").replace(".BO", "") for s in symbols if s.strip()]
    for i, sym in enumerate(clean):
        try:
            records = fetch_shareholding_records(sym)
            trend = analyze_promoter_trend(records)
            row: dict[str, Any] = {
                "symbol": sym,
                "available": trend.get("available", False),
                "latest_promoter_pct": trend.get("latest_promoter_pct"),
                "trend_flag": trend.get("trend_flag"),
                "quarters": trend.get("quarters"),
                "promoter_pct_history": trend.get("promoter_pct_by_quarter"),
            }
            if with_pledge and trend.get("available"):
                row["pledge_data_raw"] = (
                    fetch_pledge_data_best_effort(trend.get("xbrl_latest_url")) or "None found"
                )
            rows.append(row)
        except Exception as e:
            rows.append({"symbol": sym, "available": False, "error": str(e)})
        if i < len(clean) - 1:
            time.sleep(delay_sec)
    return rows
