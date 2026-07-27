from __future__ import annotations

import io
import uuid
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session

from backend.database.models import Holding, ImportLog, MasterStock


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


def _infer_asset_type(series: str | None, symbol: str | None) -> str:
    s = (series or "").upper()
    sym = (symbol or "").upper()
    if "ETF" in s or sym.endswith("BEES") or "ETF" in sym:
        return "ETF"
    return "EQUITY"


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

            master = db.query(MasterStock).filter(MasterStock.isin == isin).first()
            if master:
                preview["matched"] = True
                preview["ticker"] = master.symbol
                preview["company_name"] = master.name
                preview["asset_type"] = master.asset_type
                preview["exchange"] = master.exchange or exchange
                if not sector:
                    preview["sector"] = master.sector
                matched += 1
            else:
                preview["matched"] = False
                preview["status"] = "unmatched"
                preview["message"] = "ISIN not found in master — will mark UNAVAILABLE"
                unmatched += 1

            if isin in existing_isins:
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

            matched = bool(row.get("matched"))
            master = None
            if isin:
                master = db.query(MasterStock).filter(MasterStock.isin == isin).first()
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
                sector=row.get("sector") or (master.sector if master else None),
                industry=master.industry if master else None,
                market_cap=master.market_cap if master else None,
                notes=row.get("notes"),
                needs_confirmation=not matched,
                status="UNAVAILABLE" if not matched else "REVIEW",
                reasoning=None if matched else "ISIN not found in master database.",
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
                asset_type = _infer_asset_type(series, symbol)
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
                    "exchange": "NSE",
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
