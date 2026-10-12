"""Parse Groww-style broker order reports (CSV / XLSX)."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime
from typing import Any

REQUIRED_LOGICAL = (
    "stock_name",
    "symbol",
    "isin",
    "type",
    "quantity",
    "value",
    "exchange",
    "exchange_order_id",
    "executed_at",
    "order_status",
)

HEADER_ALIASES: dict[str, str] = {
    "stock name": "stock_name",
    "stock_name": "stock_name",
    "company name": "stock_name",
    "company": "stock_name",
    "name": "stock_name",
    "symbol": "symbol",
    "ticker": "symbol",
    "scrip": "symbol",
    "isin": "isin",
    "type": "type",
    "side": "type",
    "transaction type": "type",
    "trade type": "type",
    "quantity": "quantity",
    "qty": "quantity",
    "value": "value",
    "trade value": "value",
    "amount": "value",
    "exchange": "exchange",
    "exchange order id": "exchange_order_id",
    "exchange_order_id": "exchange_order_id",
    "order id": "exchange_order_id",
    "order_id": "exchange_order_id",
    "execution date and time": "executed_at",
    "execution datetime": "executed_at",
    "executed at": "executed_at",
    "trade time": "executed_at",
    "date and time": "executed_at",
    "datetime": "executed_at",
    "order status": "order_status",
    "order_status": "order_status",
    "status": "order_status",
}

DATE_FORMATS = (
    "%d-%m-%Y %I:%M %p",
    "%d-%m-%Y %H:%M",
    "%d/%m/%Y %I:%M %p",
    "%d/%m/%Y %H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
)


@dataclass
class ParsedTradeRow:
    row_number: int
    stock_name: str | None
    symbol: str
    isin: str | None
    side: str
    quantity: float
    value: float
    price: float
    exchange: str
    exchange_order_id: str
    executed_at: datetime
    order_status: str | None
    instrument_key: str
    skipped: bool = False
    skip_reason: str | None = None
    error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["executed_at"] = self.executed_at.isoformat() if self.executed_at else None
        return d


@dataclass
class ParseResult:
    rows: list[ParsedTradeRow] = field(default_factory=list)
    errors: list[dict[str, Any]] = field(default_factory=list)
    skipped: list[dict[str, Any]] = field(default_factory=list)
    headers_mapped: dict[str, str] = field(default_factory=dict)
    total_raw: int = 0

    @property
    def valid_rows(self) -> list[ParsedTradeRow]:
        return [r for r in self.rows if not r.error and not r.skipped]


def normalize_header(h: str) -> str:
    return re.sub(r"\s+", " ", (h or "").strip().lower())


def normalize_name(name: str | None) -> str:
    if not name:
        return ""
    s = name.upper().strip()
    s = re.sub(r"\b(LIMITED|LTD\.?|PRIVATE|PVT\.?)\b", "", s)
    s = re.sub(r"[^A-Z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _is_real_isin(value: str | None) -> bool:
    s = (value or "").strip().upper()
    return bool(s and len(s) == 12 and s.startswith("IN") and s.isalnum())


def instrument_key(isin: str | None, symbol: str | None, stock_name: str | None = None) -> str:
    """Prefer real ISIN; never treat BSE/Finance Instrument ID numerics as ISIN keys."""
    if _is_real_isin(isin):
        return isin.strip().upper()
    if symbol and symbol.strip():
        return f"SYM:{symbol.strip().upper()}"
    if stock_name:
        return f"NAME:{normalize_name(stock_name)}"
    return "UNKNOWN"


def parse_executed_at(raw: Any) -> datetime:
    if isinstance(raw, datetime):
        return raw
    if hasattr(raw, "to_pydatetime"):
        try:
            return raw.to_pydatetime()  # type: ignore[no-any-return]
        except Exception:
            pass
    text = str(raw or "").strip()
    if not text:
        raise ValueError("Empty execution date/time")
    # Normalize multiple spaces / NBSP
    text = re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    raise ValueError(f"Unrecognized date format: {text!r}")


def _map_headers(raw_headers: list[str]) -> tuple[dict[str, str], list[str]]:
    """Return mapping logical_field -> original header, and missing required fields."""
    mapped: dict[str, str] = {}
    for h in raw_headers:
        key = HEADER_ALIASES.get(normalize_header(h))
        if key and key not in mapped:
            mapped[key] = h
    missing = [f for f in REQUIRED_LOGICAL if f not in mapped]
    # Soft-required: stock_name / isin can be empty on row but header should exist
    return mapped, missing


def _cell(row: dict[str, Any], mapped: dict[str, str], field: str) -> Any:
    src = mapped.get(field)
    if src is None:
        return None
    return row.get(src)


def _read_tabular(content: bytes, filename: str | None) -> list[dict[str, Any]]:
    name = (filename or "").lower()
    if name.endswith((".xlsx", ".xls")):
        import pandas as pd

        df = pd.read_excel(io.BytesIO(content))
        df.columns = [str(c).strip() for c in df.columns]
        return df.where(pd.notnull(df), None).to_dict(orient="records")

    # CSV / TSV
    text = content.decode("utf-8-sig", errors="replace")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    if not reader.fieldnames:
        raise ValueError("File has no header row")
    rows: list[dict[str, Any]] = []
    for r in reader:
        rows.append({(k or "").strip(): v for k, v in r.items()})
    return rows


def parse_trading_file(
    content: bytes,
    filename: str | None = None,
    *,
    include_non_executed: bool = False,
) -> ParseResult:
    result = ParseResult()
    try:
        raw_rows = _read_tabular(content, filename)
    except Exception as e:
        result.errors.append({"row": 0, "error": f"Could not read file: {e}"})
        return result

    if not raw_rows:
        result.errors.append({"row": 0, "error": "File has no data rows"})
        return result

    headers = list(raw_rows[0].keys())
    mapped, missing = _map_headers(headers)
    result.headers_mapped = mapped
    if missing:
        # Allow missing stock_name / isin headers if symbol+qty+value present
        hard = [m for m in missing if m not in {"stock_name", "isin"}]
        if hard:
            result.errors.append(
                {
                    "row": 0,
                    "error": f"Missing required columns: {', '.join(hard)}",
                    "found_headers": headers,
                }
            )
            return result

    result.total_raw = len(raw_rows)

    for i, raw in enumerate(raw_rows, start=2):  # 1 = header
        try:
            stock_name = _as_str(_cell(raw, mapped, "stock_name"))
            symbol = (_as_str(_cell(raw, mapped, "symbol")) or "").upper()
            isin = (_as_str(_cell(raw, mapped, "isin")) or "").upper() or None
            side_raw = (_as_str(_cell(raw, mapped, "type")) or "").upper()
            qty = _as_float(_cell(raw, mapped, "quantity"))
            value = _as_float(_cell(raw, mapped, "value"))
            exchange = (_as_str(_cell(raw, mapped, "exchange")) or "NSE").upper()
            if exchange in {"NS", "NFO"}:
                exchange = "NSE"
            if exchange in {"BO", "BSE_EQ"}:
                exchange = "BSE"
            order_id = _as_str(_cell(raw, mapped, "exchange_order_id")) or ""
            executed_at = parse_executed_at(_cell(raw, mapped, "executed_at"))
            status = _as_str(_cell(raw, mapped, "order_status"))

            if not symbol:
                raise ValueError("Symbol is required")
            if side_raw not in {"BUY", "SELL"}:
                raise ValueError(f"Type must be BUY or SELL, got {side_raw!r}")
            if qty is None or qty <= 0:
                raise ValueError("Quantity must be a positive number")
            if value is None or value < 0:
                raise ValueError("Value must be a non-negative number")
            if not order_id:
                raise ValueError("Exchange Order Id is required")

            price = value / qty if qty else 0.0
            status_norm = (status or "").strip()
            skipped = False
            skip_reason = None
            if status_norm and status_norm.lower() != "executed" and not include_non_executed:
                skipped = True
                skip_reason = f"Status is {status_norm!r} (not Executed)"

            row = ParsedTradeRow(
                row_number=i,
                stock_name=stock_name,
                symbol=symbol,
                isin=isin,
                side=side_raw,
                quantity=float(qty),
                value=float(value),
                price=round(price, 6),
                exchange=exchange,
                exchange_order_id=order_id.strip(),
                executed_at=executed_at,
                order_status=status_norm or None,
                instrument_key=instrument_key(isin, symbol, stock_name),
                skipped=skipped,
                skip_reason=skip_reason,
            )
            result.rows.append(row)
            if skipped:
                result.skipped.append(
                    {"row": i, "symbol": symbol, "reason": skip_reason, "status": status_norm}
                )
        except Exception as e:
            result.errors.append({"row": i, "error": str(e), "raw": _safe_raw(raw)})

    return result


def _as_str(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s if s and s.lower() != "nan" else None


def _as_float(v: Any) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if not s:
        return None
    return float(s)


def _safe_raw(raw: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in list(raw.items())[:12]:
        out[str(k)] = None if v is None else str(v)[:80]
    return out
