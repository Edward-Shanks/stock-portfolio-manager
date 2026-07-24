from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from threading import Lock
from typing import Any

import httpx
import yfinance as yf
from sqlalchemy.orm import Session

from backend.database.models import PriceCache, Settings


class PriceService:
    """Live price service with in-memory TTL cache and SQLite persistence."""

    def __init__(self) -> None:
        self._memory: dict[str, tuple[float, dict[str, Any]]] = {}
        self._lock = Lock()

    def _key(self, ticker: str, exchange: str) -> str:
        return f"{ticker.upper()}:{exchange.upper()}"

    def _ttl(self, db: Session | None) -> int:
        if db is None:
            return 25
        settings = db.get(Settings, "default")
        return settings.cache_ttl_seconds if settings else 25

    def get_quote(
        self,
        ticker: str,
        exchange: str = "NSE",
        scheme_code: str | None = None,
        asset_type: str = "EQUITY",
        db: Session | None = None,
        force: bool = False,
    ) -> dict[str, Any] | None:
        if asset_type == "MF" and scheme_code:
            return self._fetch_mf(scheme_code, ticker)

        key = self._key(ticker, exchange)
        ttl = self._ttl(db)
        now = time.time()

        if not force:
            with self._lock:
                cached = self._memory.get(key)
                if cached and now - cached[0] < ttl:
                    quote = dict(cached[1])
                    quote["cached"] = True
                    return quote

        quote = self._fetch_yfinance(ticker, exchange)
        if quote is None:
            return None

        with self._lock:
            self._memory[key] = (now, quote)

        if db is not None:
            self._persist(db, quote)

        return {**quote, "cached": False}

    def get_quotes_batch(
        self,
        items: list[dict[str, str]],
        db: Session | None = None,
        force: bool = False,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for item in items:
            q = self.get_quote(
                ticker=item.get("ticker", ""),
                exchange=item.get("exchange", "NSE"),
                scheme_code=item.get("scheme_code"),
                asset_type=item.get("asset_type", "EQUITY"),
                db=db,
                force=force,
            )
            if q:
                results.append(q)
        return results

    def _fetch_yfinance(self, ticker: str, exchange: str) -> dict[str, Any] | None:
        suffixes = []
        if exchange.upper() == "BSE" or exchange.upper() == "BO":
            suffixes = [".BO", ".NS"]
        else:
            suffixes = [".NS", ".BO"]

        for suffix in suffixes:
            symbol = f"{ticker.upper()}{suffix}"
            try:
                t = yf.Ticker(symbol)
                info = t.fast_info
                ltp = getattr(info, "last_price", None) or getattr(info, "lastPrice", None)
                if ltp is None:
                    hist = t.history(period="5d")
                    if hist is None or hist.empty:
                        continue
                    ltp = float(hist["Close"].iloc[-1])
                    prev = float(hist["Close"].iloc[-2]) if len(hist) > 1 else ltp
                    open_p = float(hist["Open"].iloc[-1])
                    high = float(hist["High"].iloc[-1])
                    low = float(hist["Low"].iloc[-1])
                    vol = float(hist["Volume"].iloc[-1]) if "Volume" in hist else None
                    return {
                        "ticker": ticker.upper(),
                        "exchange": "NSE" if suffix == ".NS" else "BSE",
                        "ltp": float(ltp),
                        "previous_close": prev,
                        "open": open_p,
                        "high": high,
                        "low": low,
                        "week52_high": None,
                        "week52_low": None,
                        "volume": vol,
                        "timestamp": datetime.now(timezone.utc),
                        "source": f"yfinance:{suffix}",
                    }

                prev = getattr(info, "previous_close", None) or getattr(info, "previousClose", None)
                return {
                    "ticker": ticker.upper(),
                    "exchange": "NSE" if suffix == ".NS" else "BSE",
                    "ltp": float(ltp),
                    "previous_close": float(prev) if prev is not None else None,
                    "open": _safe_float(getattr(info, "open", None)),
                    "high": _safe_float(getattr(info, "day_high", None) or getattr(info, "dayHigh", None)),
                    "low": _safe_float(getattr(info, "day_low", None) or getattr(info, "dayLow", None)),
                    "week52_high": _safe_float(
                        getattr(info, "year_high", None) or getattr(info, "yearHigh", None)
                    ),
                    "week52_low": _safe_float(
                        getattr(info, "year_low", None) or getattr(info, "yearLow", None)
                    ),
                    "volume": _safe_float(
                        getattr(info, "last_volume", None) or getattr(info, "lastVolume", None)
                    ),
                    "timestamp": datetime.now(timezone.utc),
                    "source": f"yfinance:{suffix}",
                }
            except Exception:
                continue
        return None

    def _fetch_mf(self, scheme_code: str, ticker: str) -> dict[str, Any] | None:
        try:
            url = f"https://api.mfapi.in/mf/{scheme_code}"
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(url)
                resp.raise_for_status()
                data = resp.json()
            nav_data = data.get("data") or []
            if not nav_data:
                return None
            latest = nav_data[0]
            prev = nav_data[1] if len(nav_data) > 1 else latest
            return {
                "ticker": ticker or scheme_code,
                "exchange": "MF",
                "ltp": float(latest["nav"]),
                "previous_close": float(prev["nav"]),
                "open": None,
                "high": None,
                "low": None,
                "week52_high": None,
                "week52_low": None,
                "volume": None,
                "timestamp": datetime.now(timezone.utc),
                "source": "mfapi.in",
                "cached": False,
            }
        except Exception:
            return None

    def _persist(self, db: Session, quote: dict[str, Any]) -> None:
        existing = (
            db.query(PriceCache)
            .filter(
                PriceCache.ticker == quote["ticker"],
                PriceCache.exchange == quote["exchange"],
            )
            .first()
        )
        if existing:
            existing.ltp = quote["ltp"]
            existing.previous_close = quote.get("previous_close")
            existing.open = quote.get("open")
            existing.high = quote.get("high")
            existing.low = quote.get("low")
            existing.week52_high = quote.get("week52_high")
            existing.week52_low = quote.get("week52_low")
            existing.volume = quote.get("volume")
            existing.timestamp = quote["timestamp"]
        else:
            db.add(
                PriceCache(
                    id=str(uuid.uuid4()),
                    ticker=quote["ticker"],
                    exchange=quote["exchange"],
                    ltp=quote["ltp"],
                    previous_close=quote.get("previous_close"),
                    open=quote.get("open"),
                    high=quote.get("high"),
                    low=quote.get("low"),
                    week52_high=quote.get("week52_high"),
                    week52_low=quote.get("week52_low"),
                    volume=quote.get("volume"),
                    timestamp=quote["timestamp"],
                )
            )
        try:
            db.commit()
        except Exception:
            db.rollback()


def _safe_float(value: Any) -> float | None:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


price_service = PriceService()
