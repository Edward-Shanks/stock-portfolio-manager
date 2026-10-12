"""Canonical ISIN / symbol resolution from admin NSE master (source of truth).

Broker/portal company names vary — identity always comes from master_stocks
(ISIN first, then symbol). Company name is taken from master when matched.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database.models import MasterStock


@dataclass
class MasterHit:
    isin: str
    symbol: str
    name: str
    exchange: str
    asset_type: str
    series: str | None
    sector: str | None
    industry: str | None
    market_cap: float | None
    method: str  # isin | symbol

    def to_dict(self) -> dict[str, Any]:
        return {
            "isin": self.isin,
            "symbol": self.symbol,
            "name": self.name,
            "exchange": self.exchange,
            "asset_type": self.asset_type,
            "series": self.series,
            "sector": self.sector,
            "industry": self.industry,
            "market_cap": self.market_cap,
            "method": self.method,
        }


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    s = str(value).strip().upper()
    if not s or s in {"NAN", "NONE", "NULL", "-"}:
        return None
    return s


def is_real_isin(value: str | None) -> bool:
    """True for NSE/BSE ISIN (INE509F01029), false for BSE scrip / Finance Instrument IDs."""
    s = _clean(value)
    return bool(s and len(s) == 12 and s.startswith("IN") and s.isalnum())


def normalize_bse_code(value: str | None) -> str | None:
    """Normalize Finance Instrument ID / BSE scrip code (530843.0 → 530843). Optional — not every stock has one."""
    if value is None:
        return None
    s = str(value).strip()
    if not s or s.upper() in {"NAN", "NONE", "NULL", "-"}:
        return None
    if s.upper().endswith(".0") and s[:-2].replace(".", "", 1).isdigit():
        s = s.split(".", 1)[0]
    # Digits only (Groww/BSE codes); reject real ISINs mistaken as FID
    if s.isdigit():
        return s
    return None


def resolve_master(
    db: Session,
    *,
    isin: str | None = None,
    symbol: str | None = None,
    prefer_symbol: bool = False,
) -> MasterHit | None:
    """Look up master by ISIN and/or symbol. Never by company name.

    Default: ISIN first, then symbol (holdings / broker file identity).
    ``prefer_symbol=True``: symbol first (watchlist / cross-portfolio linking).
    """
    isin_u = _clean(isin) if is_real_isin(isin) else None
    sym_u = _clean(symbol)

    row: MasterStock | None = None
    method = "isin"

    def by_isin() -> MasterStock | None:
        if not isin_u:
            return None
        return db.query(MasterStock).filter(MasterStock.isin == isin_u).first()

    def by_symbol() -> MasterStock | None:
        if not sym_u:
            return None
        return db.query(MasterStock).filter(MasterStock.symbol == sym_u).first()

    if prefer_symbol:
        row = by_symbol()
        method = "symbol"
        if row is None:
            row = by_isin()
            method = "isin"
    else:
        row = by_isin()
        method = "isin"
        if row is None:
            row = by_symbol()
            method = "symbol"
    if row is None:
        return None

    return MasterHit(
        isin=(row.isin or "").upper(),
        symbol=(row.symbol or "").upper(),
        name=row.name or row.symbol or "",
        exchange=(row.exchange or "NSE").upper(),
        asset_type=row.asset_type or "EQUITY",
        series=row.series,
        sector=row.sector,
        industry=row.industry,
        market_cap=row.market_cap,
        method=method,
    )


def apply_master_identity(
    payload: dict[str, Any],
    hit: MasterHit,
    *,
    ticker_key: str = "ticker",
    company_key: str = "company_name",
) -> dict[str, Any]:
    """Overwrite broker identity fields with master source-of-truth values."""
    out = dict(payload)
    out["isin"] = hit.isin
    out[ticker_key] = hit.symbol
    out[company_key] = hit.name
    out["exchange"] = hit.exchange or out.get("exchange") or "NSE"
    if "asset_type" in out or ticker_key == "ticker":
        out["asset_type"] = hit.asset_type
    if hit.sector and not out.get("sector"):
        out["sector"] = hit.sector
    out["master_matched"] = True
    out["master_match_method"] = hit.method
    return out


def search_master(
    db: Session,
    q: str,
    *,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Search NSE master by ISIN, symbol, or company name (for manual mapping UI)."""
    needle = (q or "").strip()
    if not needle:
        return []
    like = f"%{needle}%"
    rows = (
        db.query(MasterStock)
        .filter(
            or_(
                MasterStock.isin.ilike(like),
                MasterStock.symbol.ilike(like),
                MasterStock.name.ilike(like),
            )
        )
        .order_by(MasterStock.symbol.asc())
        .limit(limit)
        .all()
    )
    return [
        {
            "isin": (r.isin or "").upper(),
            "symbol": (r.symbol or "").upper(),
            "name": r.name or r.symbol or "",
            "exchange": (r.exchange or "NSE").upper(),
            "asset_type": r.asset_type or "EQUITY",
            "series": r.series,
            "sector": r.sector,
        }
        for r in rows
    ]
