"""
Free news headlines for a stock — via Google News RSS (no API key, no broker
dependency). Helps answer "why is this stock moving" alongside the
technical/fundamental report.

Usage:
    from stock_news import fetch_news
    fetch_news("Reliance Industries", limit=8)
"""

import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime


def fetch_news(company_query: str, limit: int = 8) -> list[dict]:
    """
    company_query: use the company's common name, e.g. "Reliance Industries"
    or "Tata Motors" — works better than the raw ticker symbol.
    """
    q = urllib.parse.quote(f"{company_query} stock")
    url = f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en"

    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        xml_data = resp.read()

    root = ET.fromstring(xml_data)
    items = root.findall(".//item")[:limit]

    headlines = []
    # A tiny, transparent keyword heuristic — NOT real sentiment analysis.
    # Good enough to eyeball "mostly positive / mostly negative this week",
    # not a substitute for reading the actual articles.
    positive_words = {"surge", "jump", "rally", "gain", "profit", "beat", "upgrade",
                       "growth", "record", "strong", "buy", "outperform", "rises"}
    negative_words = {"fall", "drop", "crash", "loss", "miss", "downgrade", "probe",
                       "fraud", "decline", "weak", "sell", "underperform", "cuts", "falls"}

    for item in items:
        title = item.findtext("title") or ""
        link = item.findtext("link") or ""
        pub_date = item.findtext("pubDate") or ""
        source = item.find("source")
        source_name = source.text if source is not None else ""

        words = set(title.lower().split())
        pos_hits = len(words & positive_words)
        neg_hits = len(words & negative_words)
        tone = "Positive" if pos_hits > neg_hits else "Negative" if neg_hits > pos_hits else "Neutral"

        headlines.append({
            "title": title,
            "source": source_name,
            "published": pub_date,
            "tone_hint": tone,
            "link": link,
        })

    return headlines


def print_news(company_query: str, limit: int = 8):
    print(f"\n-- RECENT NEWS: {company_query} --")
    try:
        for h in fetch_news(company_query, limit):
            print(f"[{h['tone_hint']:>8}] {h['title']}  ({h['source']})")
    except Exception as e:
        print(f"[!] Could not fetch news: {e}")


if __name__ == "__main__":
    import sys
    query = " ".join(sys.argv[1:]) or "Reliance Industries"
    print_news(query)
