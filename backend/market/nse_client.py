"""
India market client.

- NSE `/api/marketStatus` for open/closed (usually works)
- NSE `/api/quote-equity` when Akamai allows it
- Groww live LTP bridge when NSE quotes are blocked (common from home IPs)
- PriceService still falls back to Yahoo after this client returns None

Personal/research use — unofficial endpoints can change or rate-limit.
"""

from __future__ import annotations

import logging
import os
import time
import urllib.parse
from datetime import datetime, timezone
from threading import Lock
from typing import Any

import httpx

logger = logging.getLogger(__name__)

NSE_HOME = "https://www.nseindia.com"
GROWW_LTP = (
    "https://groww.in/v1/api/stocks_data/v1/tr_live_prices/"
    "exchange/{exchange}/segment/CASH/{symbol}/latest"
)
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)


def _nse_enabled() -> bool:
    return (os.getenv("PREFER_NSE_QUOTES", "true") or "true").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


class NseClient:
    def __init__(self) -> None:
        self._lock = Lock()
        self._session: httpx.Client | None = None
        self._session_at = 0.0
        self._status_cache: tuple[float, dict[str, Any]] | None = None
        self._quote_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._status_ttl = 60
        self._quote_ttl = 20
        self._session_ttl = 300
        # After Akamai 403 on quote-equity, skip NSE quotes for a while
        self._quote_blocked_until = 0.0
        self._quote_block_ttl = 600

    def _headers(self, referer: str | None = None) -> dict[str, str]:
        return {
            "User-Agent": UA,
            "Accept": "application/json,text/plain,*/*",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": referer or f"{NSE_HOME}/",
            "Connection": "keep-alive",
        }

    def _ensure_session(self) -> httpx.Client | None:
        now = time.time()
        with self._lock:
            if self._session and now - self._session_at < self._session_ttl:
                return self._session
            try:
                if self._session:
                    self._session.close()
            except Exception:
                pass
            try:
                client = httpx.Client(timeout=12.0, follow_redirects=True)
                client.get(NSE_HOME, headers=self._headers())
                client.get(
                    f"{NSE_HOME}/market-data/live-equity-market",
                    headers=self._headers(f"{NSE_HOME}/market-data/live-equity-market"),
                )
                self._session = client
                self._session_at = now
                return client
            except Exception as e:
                logger.warning("NSE session init failed: %s", e)
                self._session = None
                return None

    def _get_json(self, url: str, referer: str) -> dict[str, Any] | None:
        client = self._ensure_session()
        if not client:
            return None
        try:
            resp = client.get(url, headers=self._headers(referer))
            if resp.status_code in {401, 403}:
                with self._lock:
                    self._session_at = 0
                client = self._ensure_session()
                if not client:
                    return None
                resp = client.get(url, headers=self._headers(referer))
            if resp.status_code in {401, 403}:
                if "quote-equity" in url:
                    with self._lock:
                        self._quote_blocked_until = time.time() + self._quote_block_ttl
                    logger.info(
                        "NSE quote-equity blocked (%s); using India LTP bridge / Yahoo for ~%ss",
                        resp.status_code,
                        self._quote_block_ttl,
                    )
                else:
                    logger.debug("NSE %s -> %s", url, resp.status_code)
                return None
            if resp.status_code != 200:
                logger.debug("NSE %s -> %s", url, resp.status_code)
                return None
            data = resp.json()
            return data if isinstance(data, dict) else None
        except Exception as e:
            logger.debug("NSE request failed %s: %s", url, e)
            return None

    def market_status(self, *, force: bool = False) -> dict[str, Any]:
        """Return market open/closed style status from NSE."""
        now = time.time()
        if not force and self._status_cache and now - self._status_cache[0] < self._status_ttl:
            return {**self._status_cache[1], "cached": True}

        data = self._get_json(
            f"{NSE_HOME}/api/marketStatus",
            referer=f"{NSE_HOME}/",
        )
        payload: dict[str, Any] = {
            "source": "nse",
            "available": False,
            "market": "NSE",
            "state": "UNKNOWN",
            "message": "NSE status unavailable",
            "as_of": datetime.now(timezone.utc).isoformat(),
            "cached": False,
        }
        if data:
            states = data.get("marketState") or []
            capital = None
            for row in states:
                if str(row.get("market", "")).lower().find("capital") >= 0:
                    capital = row
                    break
            if capital is None and states:
                capital = states[0]
            if capital:
                status = str(
                    capital.get("marketStatus") or capital.get("marketStatusMessage") or ""
                ).strip()
                openish = status.lower() in {"open", "pre-open", "preopen"}
                payload.update(
                    {
                        "available": True,
                        "state": "OPEN" if openish else ("CLOSED" if status else "UNKNOWN"),
                        "raw_status": status,
                        "message": status or payload["message"],
                        "trade_date": capital.get("tradeDate"),
                        "market_label": capital.get("market"),
                    }
                )
            else:
                payload["available"] = True
                payload["message"] = "NSE responded but marketState empty"
                payload["raw"] = data

        self._status_cache = (now, dict(payload))
        return payload

    def _nse_equity_quote(self, sym: str) -> dict[str, Any] | None:
        if time.time() < self._quote_blocked_until:
            return None

        enc = urllib.parse.quote(sym)
        referer = f"{NSE_HOME}/get-quotes/equity?symbol={enc}"
        # Warm the quote page cookies (helps when Akamai allows the API)
        client = self._ensure_session()
        if client:
            try:
                client.get(
                    referer,
                    headers={
                        **self._headers(f"{NSE_HOME}/"),
                        "Accept": "text/html,application/xhtml+xml",
                    },
                )
            except Exception:
                pass

        data = self._get_json(
            f"{NSE_HOME}/api/quote-equity?symbol={enc}",
            referer=referer,
        )
        if not data:
            return None

        info = data.get("info") or {}
        price = data.get("priceInfo") or {}
        if not price and not info:
            return None

        def f(key: str, *alts: str) -> float | None:
            for k in (key, *alts):
                v = price.get(k)
                if v is None:
                    continue
                try:
                    return float(v)
                except (TypeError, ValueError):
                    continue
            return None

        ltp = f("lastPrice")
        if ltp is None:
            return None

        week = price.get("weekHighLow") or {}
        quote: dict[str, Any] = {
            "ticker": sym,
            "exchange": "NSE",
            "ltp": ltp,
            "previous_close": f("previousClose"),
            "open": f("open", "openPrice"),
            "high": None,
            "low": None,
            "week52_high": None,
            "week52_low": None,
            "volume": None,
            "timestamp": datetime.now(timezone.utc),
            "source": "nse",
            "company_name": info.get("companyName") or info.get("symbol"),
            "cached": False,
        }

        ih = price.get("intraDayHighLow")
        if isinstance(ih, dict):
            try:
                if ih.get("max") is not None:
                    quote["high"] = float(ih.get("max"))
                if ih.get("min") is not None:
                    quote["low"] = float(ih.get("min"))
            except (TypeError, ValueError):
                pass
        else:
            quote["high"] = f("high")
            quote["low"] = f("low")
        if isinstance(week, dict):
            try:
                quote["week52_high"] = float(week["max"]) if week.get("max") is not None else None
                quote["week52_low"] = float(week["min"]) if week.get("min") is not None else None
            except (TypeError, ValueError):
                pass

        meta = data.get("securityWiseDP") or data.get("securityInfo") or {}
        if isinstance(meta, dict) and meta.get("quantityTraded") is not None:
            try:
                quote["volume"] = float(meta["quantityTraded"])
            except (TypeError, ValueError):
                pass

        return quote

    def _groww_equity_quote(self, sym: str, exchange: str = "NSE") -> dict[str, Any] | None:
        """Unofficial Groww live LTP — used when NSE quote-equity is WAF-blocked."""
        ex = "NSE" if exchange.upper() in {"NSE", "NS", ""} else "BSE"
        url = GROWW_LTP.format(exchange=ex, symbol=urllib.parse.quote(sym))
        try:
            with httpx.Client(timeout=10.0, follow_redirects=True) as client:
                resp = client.get(
                    url,
                    headers={
                        "User-Agent": UA,
                        "Accept": "application/json",
                        "Referer": "https://groww.in/",
                    },
                )
            if resp.status_code != 200:
                return None
            data = resp.json()
            if not isinstance(data, dict):
                return None
            prev = data.get("close")
            ltp = data.get("ltp")
            if ltp is None and prev is not None and data.get("dayChange") is not None:
                try:
                    ltp = float(prev) + float(data["dayChange"])
                except (TypeError, ValueError):
                    ltp = prev
            if ltp is None:
                ltp = data.get("lastPrice") or prev
            if ltp is None:
                return None

            def num(*keys: str) -> float | None:
                for k in keys:
                    v = data.get(k)
                    if v is None:
                        continue
                    try:
                        return float(v)
                    except (TypeError, ValueError):
                        continue
                return None

            return {
                "ticker": sym,
                "exchange": ex,
                "ltp": float(ltp),
                "previous_close": float(prev) if prev is not None else None,
                "open": num("open"),
                "high": num("high"),
                "low": num("low"),
                "week52_high": num("yearHighPrice"),
                "week52_low": num("yearLowPrice"),
                "volume": num("volume"),
                "timestamp": datetime.now(timezone.utc),
                "source": "groww",
                "company_name": None,
                "cached": False,
            }
        except Exception as e:
            logger.debug("Groww LTP failed for %s: %s", sym, e)
            return None

    def equity_quote(
        self,
        symbol: str,
        exchange: str = "NSE",
        *,
        bse_code: str | None = None,
    ) -> dict[str, Any] | None:
        """Fetch India equity quote; returns PriceService-compatible dict or None.

        Prefer NSE/Groww by **symbol**. Optional ``bse_code`` (Finance Instrument ID)
        is tried on Groww BSE only when symbol lookup fails.
        """
        if not _nse_enabled():
            return None
        sym = (symbol or "").strip().upper().replace(".NS", "").replace(".BO", "")
        code = None
        if bse_code is not None:
            raw = str(bse_code).strip()
            if raw.upper().endswith(".0") and raw[:-2].isdigit():
                raw = raw.split(".", 1)[0]
            if raw.isdigit():
                code = raw

        cache_key = f"{sym}|{exchange.upper()}|{code or ''}"
        now = time.time()
        cached = self._quote_cache.get(cache_key)
        if cached and now - cached[0] < self._quote_ttl:
            return {**cached[1], "cached": True}

        quote = None
        # 1) Symbol path — NSE JSON (NSE listings) then Groww with trading symbol
        if sym:
            if exchange.upper() in {"NSE", "NS", ""}:
                quote = self._nse_equity_quote(sym)
            if quote is None:
                quote = self._groww_equity_quote(sym, exchange=exchange)

        # 2) Finance Instrument ID / BSE code — Groww BSE only (optional fallback)
        if quote is None and code:
            quote = self._groww_equity_quote(code, exchange="BSE")
            if quote is not None:
                # Keep display ticker as the NSE/BSE symbol when we have one
                quote = {**quote, "ticker": sym or quote.get("ticker") or code}

        if quote is None:
            return None

        self._quote_cache[cache_key] = (now, dict(quote))
        return quote


nse_client = NseClient()
