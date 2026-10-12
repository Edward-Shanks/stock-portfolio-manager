"""
Free news headlines via Google News RSS.

Adapted from stock_agent/stock_news.py.
Tone hint is a keyword heuristic — not real NLP sentiment.
"""

from __future__ import annotations

import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any

POSITIVE_WORDS = {
    "surge",
    "jump",
    "rally",
    "gain",
    "profit",
    "beat",
    "upgrade",
    "growth",
    "record",
    "strong",
    "buy",
    "outperform",
    "rises",
}
NEGATIVE_WORDS = {
    "fall",
    "drop",
    "crash",
    "loss",
    "miss",
    "downgrade",
    "probe",
    "fraud",
    "decline",
    "weak",
    "sell",
    "underperform",
    "cuts",
    "falls",
}


def fetch_news(company_query: str, limit: int = 8) -> list[dict[str, Any]]:
    """company_query: company name works better than raw ticker."""
    q = urllib.parse.quote(f"{company_query} stock")
    url = f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        xml_data = resp.read()

    root = ET.fromstring(xml_data)
    items = root.findall(".//item")[:limit]
    headlines: list[dict[str, Any]] = []

    for item in items:
        title = item.findtext("title") or ""
        link = item.findtext("link") or ""
        pub_date = item.findtext("pubDate") or ""
        source = item.find("source")
        source_name = source.text if source is not None else ""

        words = set(title.lower().split())
        pos_hits = len(words & POSITIVE_WORDS)
        neg_hits = len(words & NEGATIVE_WORDS)
        tone = (
            "Positive"
            if pos_hits > neg_hits
            else "Negative"
            if neg_hits > pos_hits
            else "Neutral"
        )

        headlines.append(
            {
                "title": title,
                "source": source_name,
                "published": pub_date,
                "tone_hint": tone,
                "link": link,
            }
        )
    return headlines
