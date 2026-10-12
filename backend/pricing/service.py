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
from backend.market.nse_client import nse_client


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

        quote = None
        # India equities: prefer NSE live JSON, then Yahoo
        if (asset_type or "EQUITY").upper() in {"EQUITY", "ETF"} and exchange.upper() in {
            "NSE",
            "NS",
            "",
        }:
            try:
                quote = nse_client.equity_quote(ticker)
            except Exception:
                quote = None

        if quote is None:
            quote = self._fetch_yfinance(ticker, exchange)

        if quote is None:
            return None

        with self._lock:
            self._memory[key] = (now, quote)

        if db is not None:
            self._persist(db, quote)

        return {**quote, "cached": False}

    def get_range_analytics(
        self,
        ticker: str,
        exchange: str = "NSE",
        db: Session | None = None,
        force: bool = False,
    ) -> dict[str, Any] | None:
        """LTP + day H/L + high/low for 3m, 6m, 1y, 3y, 5y, all + buy/sell suggestions."""
        key = f"ranges:{self._key(ticker, exchange)}"
        now = time.time()
        range_ttl = 900  # 15 minutes for historical ranges

        if not force:
            with self._lock:
                cached = self._memory.get(key)
                if cached and now - cached[0] < range_ttl:
                    return {**cached[1], "cached": True}

        suffixes = [".BO", ".NS"] if exchange.upper() in {"BSE", "BO"} else [".NS", ".BO"]
        hist = None
        used_suffix = None
        for suffix in suffixes:
            try:
                t = yf.Ticker(f"{ticker.upper()}{suffix}")
                hist = t.history(period="max", auto_adjust=True)
                if hist is not None and not hist.empty:
                    used_suffix = suffix
                    break
            except Exception:
                continue

        if hist is None or hist.empty or used_suffix is None:
            return None

        # Ensure timezone-naive index for comparisons
        try:
            idx = hist.index
            if getattr(idx, "tz", None) is not None:
                hist = hist.copy()
                hist.index = hist.index.tz_localize(None)
        except Exception:
            pass

        last = hist.iloc[-1]
        ltp = float(last["Close"])
        day_high = float(last["High"])
        day_low = float(last["Low"])
        prev_close = float(hist.iloc[-2]["Close"]) if len(hist) > 1 else ltp

        now_ts = hist.index[-1]

        def window_hl(days: int | None) -> tuple[float | None, float | None]:
            if days is None:
                subset = hist
            else:
                import pandas as pd

                cutoff = now_ts - pd.Timedelta(days=days)
                subset = hist[hist.index >= cutoff]
            if subset is None or subset.empty:
                return None, None
            return float(subset["High"].max()), float(subset["Low"].min())

        h3m, l3m = window_hl(90)
        h6m, l6m = window_hl(180)
        h1y, l1y = window_hl(365)
        h3y, l3y = window_hl(365 * 3)
        h5y, l5y = window_hl(365 * 5)
        hall, lall = window_hl(None)

        # Recommendations from settings + range context
        target_pct = 12.0
        dip_pct = 8.0
        if db is not None:
            settings = db.get(Settings, "default")
            if settings:
                target_pct = settings.target_gain_pct or target_pct
                dip_pct = settings.dip_threshold_pct or dip_pct

        rec_sell = round(ltp * (1 + target_pct / 100), 2)
        if h1y:
            rec_sell = round(min(rec_sell, h1y * 0.98) if h1y > ltp else max(rec_sell, ltp * 1.05), 2)
            if h1y > ltp:
                rec_sell = round(max(ltp * 1.02, min(h1y * 0.98, ltp * (1 + target_pct / 100))), 2)

        rec_buy = round(ltp * (1 - dip_pct / 100), 2)
        if l1y:
            rec_buy = round(max(l1y * 1.02, min(rec_buy, ltp * 0.98)), 2)

        payload = {
            "ticker": ticker.upper(),
            "exchange": "NSE" if used_suffix == ".NS" else "BSE",
            "ltp": round(ltp, 2),
            "previous_close": round(prev_close, 2),
            "day_change_percent": round(((ltp - prev_close) / prev_close) * 100, 2) if prev_close else 0,
            "day_high": round(day_high, 2),
            "day_low": round(day_low, 2),
            "high_3m": round(h3m, 2) if h3m is not None else None,
            "low_3m": round(l3m, 2) if l3m is not None else None,
            "high_6m": round(h6m, 2) if h6m is not None else None,
            "low_6m": round(l6m, 2) if l6m is not None else None,
            "high_1y": round(h1y, 2) if h1y is not None else None,
            "low_1y": round(l1y, 2) if l1y is not None else None,
            "high_3y": round(h3y, 2) if h3y is not None else None,
            "low_3y": round(l3y, 2) if l3y is not None else None,
            "high_5y": round(h5y, 2) if h5y is not None else None,
            "low_5y": round(l5y, 2) if l5y is not None else None,
            "high_all": round(hall, 2) if hall is not None else None,
            "low_all": round(lall, 2) if lall is not None else None,
            "recommended_buy_price": rec_buy,
            "recommended_sell_price": rec_sell,
            "timestamp": datetime.now(timezone.utc),
            "source": f"yfinance:{used_suffix}",
            "cached": False,
        }

        with self._lock:
            self._memory[key] = (now, payload)
        return payload

    def get_fundamentals(
        self,
        ticker: str,
        exchange: str = "NSE",
        force: bool = False,
    ) -> dict[str, Any] | None:
        """Sector / industry / marketCap from Yahoo Finance (24h cache)."""
        key = f"fund:{self._key(ticker, exchange)}"
        now = time.time()
        fund_ttl = 86_400  # 24 hours — fundamentals change slowly

        if not force:
            with self._lock:
                cached = self._memory.get(key)
                if cached and now - cached[0] < fund_ttl:
                    return {**cached[1], "cached": True}

        suffixes = [".BO", ".NS"] if exchange.upper() in {"BSE", "BO"} else [".NS", ".BO"]
        for suffix in suffixes:
            symbol = f"{ticker.upper()}{suffix}"
            try:
                t = yf.Ticker(symbol)
                info: dict[str, Any] = {}
                try:
                    raw = t.info
                    if isinstance(raw, dict):
                        info = raw
                except Exception:
                    info = {}

                sector = info.get("sector") or info.get("sectorDisp")
                industry = info.get("industry") or info.get("industryDisp")
                market_cap = _safe_float(info.get("marketCap") or info.get("market_cap"))

                # fast_info sometimes has market_cap when info is empty
                if market_cap is None:
                    try:
                        fi = t.fast_info
                        market_cap = _safe_float(
                            getattr(fi, "market_cap", None) or getattr(fi, "marketCap", None)
                        )
                    except Exception:
                        pass

                if not sector and not industry and market_cap is None:
                    continue

                payload = {
                    "ticker": ticker.upper(),
                    "exchange": "NSE" if suffix == ".NS" else "BSE",
                    "sector": str(sector).strip() if sector else None,
                    "industry": str(industry).strip() if industry else None,
                    "market_cap": market_cap,
                    "source": f"yfinance:{suffix}",
                    "cached": False,
                }
                with self._lock:
                    self._memory[key] = (now, payload)
                return payload
            except Exception:
                continue
        return None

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
