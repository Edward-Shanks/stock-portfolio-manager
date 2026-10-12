from __future__ import annotations

import json
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from threading import Lock
from typing import Any

import httpx
import yfinance as yf
from sqlalchemy.orm import Session

from backend.database.models import PriceCache, Settings
from backend.market.nse_client import nse_client
from backend.services.master_lookup import is_real_isin, normalize_bse_code, resolve_master


class PriceService:
    """Live price service with in-memory TTL cache and SQLite persistence."""

    def __init__(self) -> None:
        self._memory: dict[str, tuple[float, dict[str, Any]]] = {}
        self._lock = Lock()

    def _key(self, ticker: str, exchange: str) -> str:
        return f"{ticker.upper()}:{exchange.upper()}"

    # Live LTP must stay within ~1–2 minutes even if settings TTL is higher
    LTP_TTL_MAX = 120
    LTP_TTL_DEFAULT = 60
    # Historical H/L changes slowly; keep longer so watchlists don't re-download max history
    RANGE_TTL_SECONDS = 6 * 60 * 60
    RANGE_WORKERS = 10

    def _ttl(self, db: Session | None) -> int:
        ttl = self.LTP_TTL_DEFAULT
        if db is not None:
            settings = db.get(Settings, "default")
            if settings and settings.cache_ttl_seconds:
                ttl = int(settings.cache_ttl_seconds)
        # Clamp so delayed LTP never exceeds ~2 minutes
        return max(15, min(ttl, self.LTP_TTL_MAX))

    def _range_key(self, ticker: str, exchange: str) -> str:
        return f"ranges:{self._key(ticker, exchange)}"

    def _serialize_range(self, payload: dict[str, Any]) -> str:
        out = dict(payload)
        ts = out.get("timestamp")
        if isinstance(ts, datetime):
            out["timestamp"] = ts.isoformat()
        return json.dumps(out, default=str)

    def _deserialize_range(self, raw: str) -> dict[str, Any] | None:
        try:
            out = json.loads(raw)
        except Exception:
            return None
        ts = out.get("timestamp")
        if isinstance(ts, str):
            try:
                out["timestamp"] = datetime.fromisoformat(ts.replace("Z", "+00:00"))
            except Exception:
                out["timestamp"] = datetime.now(timezone.utc)
        return out

    def _load_range_from_db(
        self, db: Session | None, ticker: str, exchange: str, now: float
    ) -> dict[str, Any] | None:
        if db is None:
            return None
        row = (
            db.query(PriceCache)
            .filter(
                PriceCache.ticker == ticker.upper(),
                PriceCache.exchange == exchange.upper(),
            )
            .first()
        )
        if not row or not row.range_json or not row.range_updated_at:
            return None
        updated = row.range_updated_at
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        age = now - updated.timestamp()
        if age > self.RANGE_TTL_SECONDS:
            return None
        payload = self._deserialize_range(row.range_json)
        if not payload:
            return None
        with self._lock:
            self._memory[self._range_key(ticker, exchange)] = (now - age, payload)
        return dict(payload)

    def _save_range_to_db(
        self, db: Session | None, ticker: str, exchange: str, payload: dict[str, Any]
    ) -> None:
        if db is None:
            return
        exch = (payload.get("exchange") or exchange or "NSE").upper()
        sym = (payload.get("ticker") or ticker or "").upper()
        if not sym:
            return
        existing = (
            db.query(PriceCache)
            .filter(PriceCache.ticker == sym, PriceCache.exchange == exch)
            .first()
        )
        now_dt = datetime.now(timezone.utc)
        blob = self._serialize_range(payload)
        ltp = payload.get("ltp")
        if existing:
            existing.range_json = blob
            existing.range_updated_at = now_dt
            if ltp is not None:
                existing.ltp = float(ltp)
                existing.previous_close = payload.get("previous_close")
                existing.high = payload.get("day_high")
                existing.low = payload.get("day_low")
                existing.timestamp = now_dt
        else:
            db.add(
                PriceCache(
                    id=str(uuid.uuid4()),
                    ticker=sym,
                    exchange=exch,
                    ltp=float(ltp) if ltp is not None else 0.0,
                    previous_close=payload.get("previous_close"),
                    open=None,
                    high=payload.get("day_high"),
                    low=payload.get("day_low"),
                    week52_high=None,
                    week52_low=None,
                    volume=None,
                    timestamp=now_dt,
                    range_json=blob,
                    range_updated_at=now_dt,
                )
            )
        try:
            db.commit()
        except Exception:
            db.rollback()

    def get_quote(
        self,
        ticker: str,
        exchange: str = "NSE",
        scheme_code: str | None = None,
        asset_type: str = "EQUITY",
        db: Session | None = None,
        force: bool = False,
        *,
        isin: str | None = None,
        finance_instrument_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Live LTP: symbol (or ISIN→symbol) first; Finance Instrument ID / BSE code last resort."""
        if asset_type == "MF" and scheme_code:
            return self._fetch_mf(scheme_code, ticker)

        sym = (ticker or "").strip().upper()
        bse_code = normalize_bse_code(finance_instrument_id)
        # Resolve trading symbol from master (ISIN preferred when present; else symbol)
        if db is not None and (sym or is_real_isin(isin)):
            hit = resolve_master(
                db,
                isin=isin if is_real_isin(isin) else None,
                symbol=sym or None,
                prefer_symbol=bool(sym) and not is_real_isin(isin),
            )
            if hit:
                sym = hit.symbol
                if hit.exchange and (not exchange or exchange.upper() in {"NSE", "NS", ""}):
                    exchange = hit.exchange

        if not sym and not bse_code:
            return None

        cache_sym = sym or f"BSE:{bse_code}"
        key = self._key(cache_sym, exchange)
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
        # 1) Symbol / exchange via NSE + Groww
        if (asset_type or "EQUITY").upper() in {"EQUITY", "ETF"} and sym:
            try:
                quote = nse_client.equity_quote(sym, exchange=exchange or "NSE")
            except Exception:
                quote = None

        # 2) Yahoo by symbol (.NS / .BO)
        if quote is None and sym:
            quote = self._fetch_yfinance(sym, exchange)

        # 3) Optional Finance Instrument ID / BSE code (Groww BSE) — only if above failed
        if quote is None and bse_code:
            try:
                quote = nse_client.equity_quote(
                    sym or bse_code, exchange="BSE", bse_code=bse_code
                )
            except Exception:
                quote = None

        if quote is None:
            return None

        if sym and not quote.get("ticker"):
            quote["ticker"] = sym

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
        *,
        overlay_live: bool = True,
        target_pct: float | None = None,
        dip_pct: float | None = None,
        isin: str | None = None,
        finance_instrument_id: str | None = None,
    ) -> dict[str, Any] | None:
        """LTP + day H/L + high/low for 3m, 6m, 1y, 3y, 5y, all + buy/sell suggestions.

        Historical ranges are cached in memory + SQLite (hours). LTP is overlaid via
        get_quote so portal prices stay within ~1–2 minutes.
        """
        key = self._range_key(ticker, exchange)
        now = time.time()
        range_ttl = self.RANGE_TTL_SECONDS

        payload: dict[str, Any] | None = None
        from_cache = False
        if not force:
            with self._lock:
                cached = self._memory.get(key)
                if cached and now - cached[0] < range_ttl:
                    payload = dict(cached[1])
                    from_cache = True
            if payload is None:
                payload = self._load_range_from_db(db, ticker, exchange, now)
                if payload is not None:
                    from_cache = True

        if payload is None:
            suffixes = [".BO", ".NS"] if exchange.upper() in {"BSE", "BO"} else [".NS", ".BO"]
            hist = None
            used_suffix = None
            for suffix in suffixes:
                try:
                    t = yf.Ticker(f"{ticker.upper()}{suffix}")
                    # max history is slow; 10y covers 5y/all UI windows for most Indian stocks
                    hist = t.history(period="10y", auto_adjust=True)
                    if hist is not None and not hist.empty:
                        used_suffix = suffix
                        break
                except Exception:
                    continue

            if hist is None or hist.empty or used_suffix is None:
                # Still try a live quote-only fallback for LTP (symbol/ISIN → BSE code)
                live_only = self.get_quote(
                    ticker,
                    exchange=exchange,
                    db=db,
                    force=force,
                    isin=isin,
                    finance_instrument_id=finance_instrument_id,
                )
                if not live_only:
                    return None
                return {
                    "ticker": ticker.upper(),
                    "exchange": exchange.upper() or "NSE",
                    "ltp": live_only.get("ltp"),
                    "previous_close": live_only.get("previous_close"),
                    "day_change_percent": live_only.get("day_change_percent"),
                    "day_high": live_only.get("day_high"),
                    "day_low": live_only.get("day_low"),
                    "recommended_buy_price": None,
                    "recommended_sell_price": None,
                    "timestamp": datetime.now(timezone.utc),
                    "source": live_only.get("source", "quote"),
                    "cached": bool(live_only.get("cached")),
                }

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
            tgt = 12.0 if target_pct is None else target_pct
            dip = 8.0 if dip_pct is None else dip_pct
            if target_pct is None or dip_pct is None:
                if db is not None:
                    settings = db.get(Settings, "default")
                    if settings:
                        if target_pct is None:
                            tgt = settings.target_gain_pct or tgt
                        if dip_pct is None:
                            dip = settings.dip_threshold_pct or dip

            rec_sell = round(ltp * (1 + tgt / 100), 2)
            if h1y:
                rec_sell = round(min(rec_sell, h1y * 0.98) if h1y > ltp else max(rec_sell, ltp * 1.05), 2)
                if h1y > ltp:
                    rec_sell = round(max(ltp * 1.02, min(h1y * 0.98, ltp * (1 + tgt / 100))), 2)

            rec_buy = round(ltp * (1 - dip / 100), 2)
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
            self._save_range_to_db(db, ticker, exchange, payload)

        if not overlay_live:
            out = dict(payload)
            out["cached"] = from_cache
            return out

        # Overlay fresh LTP: symbol/ISIN first, Finance Instrument ID / BSE code last
        live = self.get_quote(
            ticker,
            exchange=exchange,
            db=db,
            force=force,
            isin=isin,
            finance_instrument_id=finance_instrument_id,
        )
        out = dict(payload)
        if live and live.get("ltp") is not None:
            out["ltp"] = round(float(live["ltp"]), 2)
            if live.get("previous_close") is not None:
                out["previous_close"] = live["previous_close"]
            if live.get("day_change_percent") is not None:
                out["day_change_percent"] = live["day_change_percent"]
            if live.get("day_high") is not None:
                out["day_high"] = live["day_high"]
            if live.get("day_low") is not None:
                out["day_low"] = live["day_low"]
            out["source"] = live.get("source") or out.get("source")
            out["timestamp"] = live.get("timestamp") or datetime.now(timezone.utc)
            out["cached"] = bool(from_cache and live.get("cached"))
        else:
            out["cached"] = from_cache
        return out

    def get_range_analytics_many(
        self,
        items: list[tuple[str, str] | tuple[str, str, str | None] | tuple[str, str, str | None, str | None]],
        db: Session | None = None,
        force: bool = False,
    ) -> dict[tuple[str, str], dict[str, Any] | None]:
        """Fetch range analytics for many tickers in parallel (watchlist bulk load).

        Each item: ``(ticker, exchange)`` or
        ``(ticker, exchange, finance_instrument_id)`` or
        ``(ticker, exchange, finance_instrument_id, isin)``.
        """
        if not items:
            return {}

        tgt, dip = 12.0, 8.0
        if db is not None:
            settings = db.get(Settings, "default")
            if settings:
                tgt = settings.target_gain_pct or tgt
                dip = settings.dip_threshold_pct or dip

        # Deduplicate while preserving first-seen exchange + optional BSE code / ISIN
        unique: list[tuple[str, str, str | None, str | None]] = []
        seen: set[tuple[str, str]] = set()
        for item in items:
            ticker = item[0]
            exchange = item[1] if len(item) > 1 else "NSE"
            fid = item[2] if len(item) > 2 else None
            isin = item[3] if len(item) > 3 else None
            key = (ticker.upper(), (exchange or "NSE").upper())
            if key in seen:
                continue
            seen.add(key)
            unique.append((key[0], key[1], fid, isin))

        results: dict[tuple[str, str], dict[str, Any] | None] = {}

        def _one(
            row: tuple[str, str, str | None, str | None],
        ) -> tuple[tuple[str, str], dict[str, Any] | None]:
            ticker, exchange, fid, isin = row
            # No shared Session across threads — persist ranges after on main thread
            analytics = self.get_range_analytics(
                ticker,
                exchange,
                db=None,
                force=force,
                overlay_live=True,
                target_pct=tgt,
                dip_pct=dip,
                isin=isin,
                finance_instrument_id=fid,
            )
            return (ticker, exchange), analytics

        workers = min(self.RANGE_WORKERS, max(1, len(unique)))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_one, row) for row in unique]
            for fut in as_completed(futures):
                try:
                    pair, analytics = fut.result()
                except Exception:
                    continue
                results[pair] = analytics
                if analytics and db is not None and not analytics.get("cached"):
                    self._save_range_to_db(db, pair[0], pair[1], analytics)

        return results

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
