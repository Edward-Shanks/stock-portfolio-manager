from __future__ import annotations

import io
import re
import uuid
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session

from backend.database.models import Holding, ImportLog, MasterStock, Watchlist, WatchlistItem
from backend.services.master_lookup import apply_master_identity, resolve_master


REQUIRED_HOLDING_COLS = {"isin", "quantity", "average buy price"}
ALT_COL_MAP = {
    "isin": ["isin", "isin number", "isin_number", "isinnumber"],
    "quantity": ["quantity", "qty", "qty.", "shares", "units"],
    "average buy price": [
        "average buy price",
        "avg buy price",
        "avg_buy_price",
        "average price",
        "avg price",
        "buy price",
        "avg. cost",
        "average cost price",
    ],
    "exchange": ["exchange", "exch"],
    "notes": ["notes", "note", "remark", "remarks"],
    "sector": ["sector", "industry"],
}

WATCHLIST_COL_MAP = {
    # Groww/BSE scrip id — NOT an ISIN (e.g. 530843)
    "finance_instrument_id": [
        "finance instrument id",
        "financial instrument id",
        "finance_instrument_id",
        "instrument id",
        "instrument_id",
        "scrip code",
        "scrip_code",
        "bse code",
        "bse_code",
    ],
    # Real ISIN only (INE…)
    "isin": [
        "isin_number",
        "isin number",
        "isinnumber",
        "isin",
    ],
    "symbol": ["symbol", "ticker"],
    "company": [
        "trade company",
        "trade_company",
        "company name",
        "company_name",
        "company",
        "name of company",
        "name",
    ],
    "exchange": ["exchange", "exch"],
}

MAX_WATCHLIST_BUCKET = 100

MASTER_COL_MAP = {
    "symbol": ["symbol", "symbols", "ticker", "scrip", "scrip code", "scrip_code"],
    "name": [
        "name of company",
        "name_of_company",
        "company name",
        "company_name",
        "name",
        "company",
        "security name",
        "security_name",
    ],
    "series": ["series"],
    "date_of_listing": ["date of listing", "listing date", "date_of_listing", "listing_date"],
    "paid_up_value": ["paid up value", "paid-up value", "paid_up_value"],
    "market_lot": ["market lot", "market_lot", "lot size", "lot_size"],
    "isin": ["isin number", "isin", "isin_number", "isinnumber"],
    "face_value": ["face value", "face_value"],
    "report_type": ["report_type", "report type", "source"],
}


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [str(c).strip().lower() for c in df.columns]
    return df


def _resolve_col(columns: list[str], aliases: list[str]) -> str | None:
    for alias in aliases:
        if alias in columns:
            return alias
    return None


def _infer_asset_type(series: str | None, symbol: str | None, report_type: str | None = None) -> str:
    s = (series or "").upper()
    sym = (symbol or "").upper()
    rt = (report_type or "").upper()
    if "ETF" in s or rt == "ETF" or sym.endswith("BEES") or "ETF" in sym:
        return "ETF"
    return "EQUITY"


def _exchange_from_report_type(report_type: str | None, series: str | None = None) -> str:
    rt = (report_type or "").strip().lower()
    if rt in {"bse", "bo"}:
        return "BSE"
    if rt in {"nse", "ns", "etf", "sme"}:
        return "NSE"
    # series column sometimes carries BSE as a label from BSE dumps
    if (series or "").strip().upper() == "BSE":
        return "BSE"
    return "NSE"


class ImportService:
    def parse_csv_bytes(self, content: bytes) -> pd.DataFrame:
        for encoding in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                return _normalize_columns(pd.read_csv(io.BytesIO(content), encoding=encoding))
            except Exception:
                continue
        raise ValueError("Unable to parse CSV file")

    def preview_holdings(self, db: Session, content: bytes, portfolio_id: str = "primary") -> dict[str, Any]:
        df = self.parse_csv_bytes(content)
        cols = list(df.columns)

        isin_col = _resolve_col(cols, ALT_COL_MAP["isin"])
        qty_col = _resolve_col(cols, ALT_COL_MAP["quantity"])
        avg_col = _resolve_col(cols, ALT_COL_MAP["average buy price"])
        exch_col = _resolve_col(cols, ALT_COL_MAP["exchange"])
        notes_col = _resolve_col(cols, ALT_COL_MAP["notes"])
        sector_col = _resolve_col(cols, ALT_COL_MAP["sector"])

        missing = []
        if not isin_col:
            missing.append("ISIN")
        if not qty_col:
            missing.append("Quantity")
        if not avg_col:
            missing.append("Average Buy Price")
        if missing:
            raise ValueError(f"Missing required columns: {', '.join(missing)}")

        existing_isins = {
            h.isin
            for h in db.query(Holding).filter(Holding.portfolio_id == portfolio_id).all()
            if h.isin
        }

        rows = []
        matched = unmatched = duplicates = 0

        for idx, row in df.iterrows():
            isin = str(row[isin_col]).strip().upper() if pd.notna(row[isin_col]) else None
            try:
                qty = float(row[qty_col]) if pd.notna(row[qty_col]) else None
            except (TypeError, ValueError):
                qty = None
            try:
                avg = float(row[avg_col]) if pd.notna(row[avg_col]) else None
            except (TypeError, ValueError):
                avg = None

            exchange = (
                str(row[exch_col]).strip().upper()
                if exch_col and pd.notna(row[exch_col])
                else "NSE"
            )
            notes = str(row[notes_col]).strip() if notes_col and pd.notna(row[notes_col]) else None
            sector = (
                str(row[sector_col]).strip() if sector_col and pd.notna(row[sector_col]) else None
            )

            preview: dict[str, Any] = {
                "row": int(idx) + 2,
                "isin": isin,
                "quantity": qty,
                "avg_buy_price": avg,
                "exchange": exchange,
                "notes": notes,
                "sector": sector,
                "ticker": None,
                "company_name": None,
                "asset_type": "EQUITY",
                "matched": False,
                "status": "ok",
                "message": None,
                "duplicate": False,
            }

            if not isin or qty is None or avg is None or qty <= 0 or avg <= 0:
                preview["status"] = "error"
                preview["message"] = "Invalid ISIN, quantity, or average buy price"
                rows.append(preview)
                unmatched += 1
                continue

            # Source of truth: admin NSE master (ISIN → symbol / company name)
            hit = resolve_master(db, isin=isin, symbol=preview.get("ticker"))
            if hit:
                preview = apply_master_identity(preview, hit)
                preview["matched"] = True
                preview["message"] = f"Mapped via master ({hit.method})"
                matched += 1
                isin = hit.isin
            else:
                preview["matched"] = False
                preview["status"] = "unmatched"
                preview["message"] = "ISIN/symbol not found in NSE master — will mark UNAVAILABLE"
                unmatched += 1

            if isin and isin in existing_isins:
                preview["duplicate"] = True
                preview["message"] = (preview["message"] or "") + " Duplicate ISIN in portfolio"
                duplicates += 1

            rows.append(preview)

        return {
            "total": len(rows),
            "matched": matched,
            "unmatched": unmatched,
            "duplicates": duplicates,
            "rows": rows,
        }

    def commit_holdings(
        self,
        db: Session,
        rows: list[dict[str, Any]],
        portfolio_id: str = "primary",
        filename: str | None = None,
        merge_duplicates: bool = True,
    ) -> dict[str, Any]:
        success = failed = 0
        for row in rows:
            if row.get("status") == "error":
                failed += 1
                continue
            isin = row.get("isin")
            qty = float(row["quantity"])
            avg = float(row["avg_buy_price"])
            invested = qty * avg

            existing = None
            if isin:
                existing = (
                    db.query(Holding)
                    .filter(Holding.portfolio_id == portfolio_id, Holding.isin == isin)
                    .first()
                )

            if existing and merge_duplicates:
                total_qty = existing.quantity + qty
                existing.avg_buy_price = (
                    (existing.quantity * existing.avg_buy_price) + (qty * avg)
                ) / total_qty
                existing.quantity = total_qty
                existing.invested = total_qty * existing.avg_buy_price
                if row.get("notes"):
                    existing.notes = row["notes"]
                success += 1
                continue

            if existing and not merge_duplicates:
                failed += 1
                continue

            hit = resolve_master(db, isin=isin, symbol=row.get("ticker"))
            if hit:
                row = apply_master_identity(row, hit)
                isin = hit.isin
                matched = True
            else:
                matched = bool(row.get("matched"))
            holding = Holding(
                id=str(uuid.uuid4()),
                portfolio_id=portfolio_id,
                ticker=row.get("ticker"),
                isin=isin,
                company_name=row.get("company_name"),
                exchange=row.get("exchange") or "NSE",
                asset_type=row.get("asset_type") or "EQUITY",
                quantity=qty,
                avg_buy_price=avg,
                invested=invested,
                sector=row.get("sector") or (hit.sector if hit else None),
                industry=hit.industry if hit else None,
                market_cap=hit.market_cap if hit else None,
                notes=row.get("notes"),
                needs_confirmation=not matched,
                status="UNAVAILABLE" if not matched else "REVIEW",
                reasoning=None if matched else "ISIN/symbol not found in NSE master database.",
            )
            db.add(holding)
            success += 1

        log = ImportLog(
            id=str(uuid.uuid4()),
            type="holdings",
            filename=filename,
            total_rows=len(rows),
            success_rows=success,
            failed_rows=failed,
            message=f"Imported {success} holdings",
        )
        db.add(log)
        db.commit()
        return {"success": success, "failed": failed, "log_id": log.id}

    def import_master(self, db: Session, content: bytes, filename: str | None = None) -> dict[str, Any]:
        df = self.parse_csv_bytes(content)
        return self.import_master_dataframe(db, df, filename=filename)

    def import_master_dataframe(
        self, db: Session, df: pd.DataFrame, filename: str | None = None
    ) -> dict[str, Any]:
        df = _normalize_columns(df)
        cols = list(df.columns)

        resolved = {}
        for key, aliases in MASTER_COL_MAP.items():
            col = _resolve_col(cols, aliases)
            if col:
                resolved[key] = col

        if "isin" not in resolved or "symbol" not in resolved or "name" not in resolved:
            raise ValueError(
                "NSE master must include symbol, company name, and ISIN columns "
                f"(got: {cols[:20]}{'…' if len(cols) > 20 else ''})"
            )

        success = failed = 0
        for _, row in df.iterrows():
            try:
                isin = str(row[resolved["isin"]]).strip().upper()
                symbol = str(row[resolved["symbol"]]).strip().upper()
                name = str(row[resolved["name"]]).strip()
                if not isin or isin == "NAN" or not symbol or symbol == "NAN":
                    failed += 1
                    continue

                series = (
                    str(row[resolved["series"]]).strip()
                    if "series" in resolved and pd.notna(row[resolved["series"]])
                    else None
                )
                if series == "nan":
                    series = None
                existing = db.query(MasterStock).filter(MasterStock.isin == isin).first()
                report_type = None
                if "report_type" in resolved and pd.notna(row[resolved["report_type"]]):
                    report_type = str(row[resolved["report_type"]]).strip()
                    if report_type.lower() == "nan":
                        report_type = None
                asset_type = _infer_asset_type(series, symbol, report_type)
                exchange = _exchange_from_report_type(report_type, series)
                payload = {
                    "symbol": symbol,
                    "name": name,
                    "series": series,
                    "date_of_listing": (
                        str(row[resolved["date_of_listing"]])
                        if "date_of_listing" in resolved and pd.notna(row[resolved["date_of_listing"]])
                        else None
                    ),
                    "paid_up_value": _to_float(row, resolved, "paid_up_value"),
                    "market_lot": _to_int(row, resolved, "market_lot"),
                    "face_value": _to_float(row, resolved, "face_value"),
                    "exchange": exchange,
                    "asset_type": asset_type,
                }
                if existing:
                    for k, v in payload.items():
                        setattr(existing, k, v)
                else:
                    db.add(MasterStock(id=str(uuid.uuid4()), isin=isin, **payload))
                success += 1
            except Exception:
                failed += 1

        log = ImportLog(
            id=str(uuid.uuid4()),
            type="master",
            filename=filename,
            total_rows=len(df),
            success_rows=success,
            failed_rows=failed,
            message=f"Imported {success} master stocks",
        )
        db.add(log)
        db.commit()
        return {"success": success, "failed": failed, "total": len(df), "log_id": log.id}

    def preview_watchlist(
        self, db: Session, content: bytes, portfolio_id: str
    ) -> dict[str, Any]:
        """Validate watchlist CSV.

        Required: Symbol, Trade Company.
        Optional: Finance Instrument ID (BSE code), isin_number (real ISIN).
        Mapping / LTP: Symbol + ISIN first; BSE code only as fallback.
        """
        df = self.parse_csv_bytes(content)
        cols = list(df.columns)
        resolved: dict[str, str] = {}
        for key, aliases in WATCHLIST_COL_MAP.items():
            col = _resolve_col(cols, aliases)
            if col:
                resolved[key] = col

        missing = [k for k in ("symbol", "company") if k not in resolved]
        if missing:
            raise ValueError(
                "Watchlist CSV must include Symbol and Trade Company "
                "(isin_number preferred; Finance Instrument ID / BSE code optional). "
                f"Missing: {', '.join(missing)}; got columns: {cols}"
            )

        portal_tickers, portal_isins = _portfolio_watchlist_keys(db, portfolio_id)
        file_tickers: set[str] = set()
        file_isins: set[str] = set()

        rows: list[dict[str, Any]] = []
        matched = unmatched = duplicates = 0
        file_duplicates = portal_duplicates = 0
        for idx, row in df.iterrows():
            preview: dict[str, Any] = {
                "row": int(idx) + 2,  # header = row 1
                "finance_instrument_id": None,
                "isin": None,
                "ticker": None,
                "company_name": None,
                "exchange": "NSE",
                "matched": False,
                "status": "ok",
                "message": None,
                "duplicate": False,
                "duplicate_in_file": False,
                "duplicate_on_portal": False,
            }
            try:
                fid_raw: str | None = None
                if "finance_instrument_id" in resolved and pd.notna(
                    row[resolved["finance_instrument_id"]]
                ):
                    fid_raw = str(row[resolved["finance_instrument_id"]]).strip()
                    if fid_raw.upper() in {"", "NAN", "NONE"}:
                        fid_raw = None
                    elif re.fullmatch(r"\d+\.0+", fid_raw or ""):
                        fid_raw = fid_raw.split(".", 1)[0]
                symbol = str(row[resolved["symbol"]]).strip().upper()
                company = str(row[resolved["company"]]).strip()
                if symbol in {"", "NAN", "NONE"} or company in {"", "NAN", "NONE"}:
                    preview["status"] = "error"
                    preview["message"] = "Symbol and Trade Company are required"
                    unmatched += 1
                    rows.append(preview)
                    continue

                isin: str | None = None
                if "isin" in resolved and pd.notna(row[resolved["isin"]]):
                    isin_raw = str(row[resolved["isin"]]).strip().upper()
                    if isin_raw not in {"", "NAN", "NONE"} and re.fullmatch(
                        r"IN[A-Z0-9]{10}", isin_raw
                    ):
                        isin = isin_raw

                exchange = "NSE"
                if "exchange" in resolved and pd.notna(row[resolved["exchange"]]):
                    exchange = str(row[resolved["exchange"]]).strip().upper() or "NSE"

                preview["finance_instrument_id"] = fid_raw
                preview["isin"] = isin
                preview["ticker"] = symbol
                preview["company_name"] = company
                preview["exchange"] = exchange

                # Symbol-first master map; ISIN when present. Never treat FID/BSE code as ISIN.
                hit = resolve_master(db, isin=isin, symbol=symbol, prefer_symbol=True)
                if hit:
                    preview = apply_master_identity(preview, hit)
                    preview["finance_instrument_id"] = fid_raw
                    preview["matched"] = True
                    preview["message"] = (
                        f"Mapped via master ({hit.method})"
                        + ("" if isin else " · isin_number filled from master")
                    )
                    isin = hit.isin
                    symbol = hit.symbol
                    matched += 1
                else:
                    preview["matched"] = False
                    preview["message"] = (
                        "Not in NSE master — will still add using Symbol / Trade Company"
                        + (f" · isin_number={isin}" if isin else " · no isin_number")
                        + (f" · BSE/FID={fid_raw}" if fid_raw else "")
                    )
                    unmatched += 1

                reasons: list[str] = []
                if symbol in file_tickers or (isin and isin in file_isins):
                    preview["duplicate"] = True
                    preview["duplicate_in_file"] = True
                    reasons.append("Duplicate within this CSV")
                    file_duplicates += 1
                else:
                    file_tickers.add(symbol)
                    if isin:
                        file_isins.add(isin)

                if symbol in portal_tickers or (isin and isin in portal_isins):
                    preview["duplicate"] = True
                    preview["duplicate_on_portal"] = True
                    reasons.append("Already saved on portal watchlist")
                    portal_duplicates += 1

                if reasons:
                    duplicates += 1
                    extra = " · ".join(reasons)
                    preview["message"] = (
                        f"{preview['message']} · {extra}" if preview["message"] else extra
                    )
            except Exception as e:
                preview["status"] = "error"
                preview["message"] = str(e)
                unmatched += 1
            rows.append(preview)

        importable = sum(
            1 for r in rows if r.get("status") != "error" and not r.get("duplicate")
        )
        buckets_needed = max(1, (importable + MAX_WATCHLIST_BUCKET - 1) // MAX_WATCHLIST_BUCKET) if importable else 0

        return {
            "total": len(rows),
            "matched": matched,
            "unmatched": unmatched,
            "duplicates": duplicates,
            "file_duplicates": file_duplicates,
            "portal_duplicates": portal_duplicates,
            "importable": importable,
            "buckets_needed": buckets_needed,
            "rows": rows,
        }

    def commit_watchlist(
        self,
        db: Session,
        rows: list[dict[str, Any]],
        portfolio_id: str,
        watchlist_id: str | None = None,
        filename: str | None = None,
        skip_duplicates: bool = True,
    ) -> dict[str, Any]:
        """Commit rows; skip duplicates (file + portal); auto-create buckets over 100 stocks."""
        buckets = _load_watchlist_buckets(db, portfolio_id)
        if watchlist_id:
            preferred = next((b for b in buckets if b["watchlist"].id == watchlist_id), None)
            if not preferred:
                raise ValueError("Watchlist bucket not found")
            # Prefer the requested bucket first when it still has space
            buckets = [preferred] + [b for b in buckets if b["watchlist"].id != watchlist_id]

        if not buckets:
            wl = Watchlist(id=str(uuid.uuid4()), portfolio_id=portfolio_id, name="Default")
            db.add(wl)
            db.flush()
            buckets = [{"watchlist": wl, "count": 0}]

        portal_tickers, portal_isins = _portfolio_watchlist_keys(db, portfolio_id)
        seen_tickers: set[str] = set()
        seen_isins: set[str] = set()

        success = failed = skipped = 0
        buckets_created = 0
        bucket_stats: dict[str, dict[str, Any]] = {}

        def ensure_open_bucket() -> Watchlist:
            nonlocal buckets_created
            for b in buckets:
                if b["count"] < MAX_WATCHLIST_BUCKET:
                    return b["watchlist"]
            name = _next_watchlist_name(db, portfolio_id, len(buckets))
            wl = Watchlist(id=str(uuid.uuid4()), portfolio_id=portfolio_id, name=name)
            db.add(wl)
            db.flush()
            buckets.append({"watchlist": wl, "count": 0})
            buckets_created += 1
            return wl

        for row in rows:
            if row.get("status") == "error" or row.get("duplicate"):
                if row.get("duplicate"):
                    skipped += 1
                else:
                    failed += 1
                continue

            fid = (row.get("finance_instrument_id") or "").strip() or None
            hit = resolve_master(
                db, isin=row.get("isin"), symbol=row.get("ticker"), prefer_symbol=True
            )
            if hit:
                row = apply_master_identity(row, hit)
                if fid:
                    row["finance_instrument_id"] = fid
            ticker = (row.get("ticker") or "").strip().upper()
            isin = (row.get("isin") or "").strip().upper() or None
            if isin and not re.fullmatch(r"IN[A-Z0-9]{10}", isin):
                isin = None
            company = (row.get("company_name") or "").strip() or None
            exchange = (row.get("exchange") or "NSE").strip().upper()
            # Symbol is the primary key; ISIN preferred when available (from isin_number or master)
            if not ticker or not company:
                failed += 1
                continue

            is_dup = (
                ticker in portal_tickers
                or ticker in seen_tickers
                or (isin and (isin in portal_isins or isin in seen_isins))
            )
            if is_dup:
                if skip_duplicates:
                    skipped += 1
                    continue
                failed += 1
                continue

            wl = ensure_open_bucket()
            db.add(
                WatchlistItem(
                    id=str(uuid.uuid4()),
                    watchlist_id=wl.id,
                    ticker=ticker,
                    finance_instrument_id=fid,
                    isin=isin,
                    company_name=company,
                    exchange=exchange,
                )
            )
            for b in buckets:
                if b["watchlist"].id == wl.id:
                    b["count"] += 1
                    break
            stats = bucket_stats.setdefault(wl.id, {"id": wl.id, "name": wl.name, "added": 0})
            stats["added"] += 1
            portal_tickers.add(ticker)
            seen_tickers.add(ticker)
            if isin:
                portal_isins.add(isin)
                seen_isins.add(isin)
            success += 1

        used = list(bucket_stats.values())
        names = ", ".join(f"{b['name']} (+{b['added']})" for b in used) or "—"
        log = ImportLog(
            id=str(uuid.uuid4()),
            type="watchlist",
            filename=filename,
            total_rows=len(rows),
            success_rows=success,
            failed_rows=failed,
            message=(
                f"Imported {success} watchlist stocks into [{names}] "
                f"(skipped {skipped}, buckets created {buckets_created})"
            ),
        )
        db.add(log)
        db.commit()
        primary = used[0] if used else {
            "id": buckets[0]["watchlist"].id,
            "name": buckets[0]["watchlist"].name,
        }
        return {
            "success": success,
            "failed": failed,
            "skipped": skipped,
            "total": len(rows),
            "watchlist_id": primary["id"],
            "watchlist_name": primary["name"],
            "buckets": used,
            "buckets_created": buckets_created,
            "log_id": log.id,
        }


def _portfolio_watchlist_keys(db: Session, portfolio_id: str) -> tuple[set[str], set[str]]:
    """Return (tickers, isins) already saved on any watchlist for this portfolio."""
    tickers: set[str] = set()
    isins: set[str] = set()
    rows = (
        db.query(WatchlistItem.ticker, WatchlistItem.isin)
        .join(Watchlist, WatchlistItem.watchlist_id == Watchlist.id)
        .filter(Watchlist.portfolio_id == portfolio_id)
        .all()
    )
    for ticker, isin in rows:
        if ticker:
            tickers.add(ticker.upper())
        if isin:
            isins.add(isin.upper())
    return tickers, isins


def _load_watchlist_buckets(db: Session, portfolio_id: str) -> list[dict[str, Any]]:
    watchlists = (
        db.query(Watchlist)
        .filter(Watchlist.portfolio_id == portfolio_id)
        .order_by(Watchlist.created_at.asc())
        .all()
    )
    out: list[dict[str, Any]] = []
    for wl in watchlists:
        count = db.query(WatchlistItem).filter(WatchlistItem.watchlist_id == wl.id).count()
        out.append({"watchlist": wl, "count": count})
    return out


def _next_watchlist_name(db: Session, portfolio_id: str, existing_count: int) -> str:
    """Name overflow buckets Watchlist 2, Watchlist 3, … skipping taken names."""
    taken = {
        (w.name or "").strip().lower()
        for w in db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio_id).all()
    }
    n = max(2, existing_count + 1)
    while True:
        name = f"Watchlist {n}"
        if name.lower() not in taken:
            return name
        n += 1


def _to_float(row: pd.Series, resolved: dict, key: str) -> float | None:
    if key not in resolved:
        return None
    try:
        val = row[resolved[key]]
        return float(val) if pd.notna(val) else None
    except (TypeError, ValueError):
        return None


def _to_int(row: pd.Series, resolved: dict, key: str) -> int | None:
    f = _to_float(row, resolved, key)
    return int(f) if f is not None else None


import_service = ImportService()
