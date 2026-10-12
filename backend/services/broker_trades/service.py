"""Orchestrate broker trade preview, commit, and instrument queries."""

from __future__ import annotations

import json
import re
import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from backend.database.models import (
    BrokerTrade,
    BrokerTradeImport,
    BrokerTradeManualMap,
    Holding,
    Watchlist,
    WatchlistItem,
)
from backend.services.broker_trades.averages import analyze_trades
from backend.services.broker_trades.mapper import build_targets, match_trade
from backend.services.broker_trades.parser import ParsedTradeRow, instrument_key, parse_trading_file
from backend.services.broker_trades.recommendations import suggest_from_history
from backend.services.master_lookup import resolve_master


def _watchlist_items(db: Session, portfolio_id: str) -> list[WatchlistItem]:
    lists = (
        db.query(Watchlist)
        .options(joinedload(Watchlist.items))
        .filter(Watchlist.portfolio_id == portfolio_id)
        .all()
    )
    items: list[WatchlistItem] = []
    for wl in lists:
        items.extend(wl.items or [])
    return items


def _manual_map_lookup(db: Session, portfolio_id: str) -> dict[str, dict[str, Any]]:
    rows = (
        db.query(BrokerTradeManualMap)
        .filter(BrokerTradeManualMap.portfolio_id == portfolio_id)
        .all()
    )
    return {
        r.instrument_key: {
            "holding_id": r.holding_id,
            "watchlist_item_id": r.watchlist_item_id,
            "isin": r.isin,
            "symbol": r.symbol,
            "stock_name": r.stock_name,
        }
        for r in rows
    }


def _annotate_matches(
    db: Session,
    portfolio_id: str,
    rows: list[ParsedTradeRow],
) -> list[dict[str, Any]]:
    holdings = db.query(Holding).filter(Holding.portfolio_id == portfolio_id).all()
    wl_items = _watchlist_items(db, portfolio_id)
    targets = build_targets(holdings, wl_items)
    manuals = _manual_map_lookup(db, portfolio_id)

    out: list[dict[str, Any]] = []
    for r in rows:
        if r.error or r.skipped:
            continue
        d = r.to_dict()
        raw_key = instrument_key(r.isin, r.symbol, r.stock_name)
        # Canonical identity from admin NSE master (ISIN / symbol) — not broker company name
        hit = resolve_master(db, isin=r.isin, symbol=r.symbol)
        manual_early = manuals.get(raw_key)
        if hit is None and manual_early and (manual_early.get("isin") or manual_early.get("symbol")):
            hit = resolve_master(
                db,
                isin=manual_early.get("isin"),
                symbol=manual_early.get("symbol"),
            )
            if hit:
                d["master_match_method"] = "manual_map"
        if hit:
            d["isin"] = hit.isin
            d["symbol"] = hit.symbol
            d["stock_name"] = hit.name
            d["instrument_key"] = hit.isin
            d["master_matched"] = True
            d.setdefault("master_match_method", hit.method)
            if hit.exchange:
                # Keep trade exchange as executed venue; note master listing exchange separately
                d["master_exchange"] = hit.exchange
        else:
            d["instrument_key"] = raw_key
            d["master_matched"] = False

        # Optional link to portfolio holdings/watchlist (secondary to master identity)
        manual = manuals.get(d["instrument_key"]) or manuals.get(raw_key)
        m = match_trade(
            isin=d.get("isin"),
            symbol=d.get("symbol"),
            stock_name=d.get("stock_name"),
            targets=targets,
            manual=manual,
        )
        d["matched_holding_id"] = m.holding_id
        d["matched_watchlist_item_id"] = m.watchlist_item_id
        d["portfolio_match_method"] = m.method
        # Primary match status for UI: NSE master (not holdings)
        d["match_method"] = "master" if d.get("master_matched") else "unmatched"
        out.append(d)
    return out


def preview_file(
    db: Session,
    portfolio_id: str,
    content: bytes,
    filename: str | None,
    *,
    include_non_executed: bool = False,
) -> dict[str, Any]:
    parsed = parse_trading_file(
        content, filename, include_non_executed=include_non_executed
    )
    annotated = _annotate_matches(db, portfolio_id, parsed.valid_rows)
    unmatched_by_key: dict[str, dict[str, Any]] = {}
    for a in annotated:
        if a.get("match_method") == "unmatched":
            unmatched_by_key.setdefault(a["instrument_key"], a)

    # Existing duplicates
    dup_count = 0
    for a in annotated:
        exists = (
            db.query(BrokerTrade.id)
            .filter(
                BrokerTrade.portfolio_id == portfolio_id,
                BrokerTrade.exchange == a["exchange"],
                BrokerTrade.exchange_order_id == a["exchange_order_id"],
            )
            .first()
        )
        if exists:
            dup_count += 1
            a["already_imported"] = True
        else:
            a["already_imported"] = False

    by_key: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for a in annotated:
        by_key[a["instrument_key"]].append(a)

    unmatched_list = list(unmatched_by_key.values())
    return {
        "filename": filename,
        "include_non_executed": include_non_executed,
        "headers_mapped": parsed.headers_mapped,
        "total_rows": parsed.total_raw,
        "valid_rows": len(annotated),
        "error_rows": len(parsed.errors),
        "skipped_rows": len(parsed.skipped),
        "duplicate_rows": dup_count,
        "errors": parsed.errors[:100],
        "skipped": parsed.skipped[:100],
        "unmatched_count": len(unmatched_by_key),
        "unmatched": unmatched_list[:50],
        "instruments": list(by_key.keys()),
        "rows": annotated[:500],
        "rows_json": annotated,  # full for commit round-trip
    }


def commit_rows(
    db: Session,
    portfolio_id: str,
    rows: list[dict[str, Any]],
    *,
    filename: str | None = None,
    broker_label: str | None = None,
    include_non_executed: bool = False,
) -> dict[str, Any]:
    import_id = str(uuid.uuid4())
    imported = skipped_dup = errors = 0

    imp = BrokerTradeImport(
        id=import_id,
        portfolio_id=portfolio_id,
        filename=filename,
        broker_label=broker_label or "Groww-style",
        include_non_executed=include_non_executed,
        total_rows=len(rows),
    )
    db.add(imp)

    for raw in rows:
        try:
            exchange = (raw.get("exchange") or "NSE").upper()
            order_id = str(raw.get("exchange_order_id") or "").strip()
            if not order_id:
                errors += 1
                continue
            exists = (
                db.query(BrokerTrade.id)
                .filter(
                    BrokerTrade.portfolio_id == portfolio_id,
                    BrokerTrade.exchange == exchange,
                    BrokerTrade.exchange_order_id == order_id,
                )
                .first()
            )
            if exists:
                skipped_dup += 1
                continue

            from datetime import datetime

            executed_at = raw.get("executed_at")
            if isinstance(executed_at, str):
                executed_at = datetime.fromisoformat(executed_at.replace("Z", "+00:00"))
                if executed_at.tzinfo:
                    executed_at = executed_at.replace(tzinfo=None)

            db.add(
                BrokerTrade(
                    id=str(uuid.uuid4()),
                    portfolio_id=portfolio_id,
                    import_id=import_id,
                    stock_name=raw.get("stock_name"),
                    symbol=(raw.get("symbol") or "").upper(),
                    isin=(raw.get("isin") or None),
                    side=(raw.get("side") or "").upper(),
                    quantity=float(raw["quantity"]),
                    value=float(raw["value"]),
                    price=float(raw.get("price") or (float(raw["value"]) / float(raw["quantity"]))),
                    exchange=exchange,
                    exchange_order_id=order_id,
                    executed_at=executed_at,
                    order_status=raw.get("order_status"),
                    instrument_key=raw.get("instrument_key")
                    or (raw.get("isin") or f"SYM:{(raw.get('symbol') or '').upper()}"),
                    matched_holding_id=raw.get("matched_holding_id"),
                    matched_watchlist_item_id=raw.get("matched_watchlist_item_id"),
                    match_method=raw.get("match_method") or "unmatched",
                )
            )
            imported += 1
        except Exception:
            errors += 1

    unmatched = [
        r
        for r in rows
        if (r.get("match_method") or "unmatched") == "unmatched"
        and not r.get("already_imported")
    ]
    summary = {
        "imported": imported,
        "duplicates": skipped_dup,
        "errors": errors,
        "unmatched_keys": sorted(
            {r.get("instrument_key") for r in unmatched if r.get("instrument_key")}
        ),
    }
    imp.imported_rows = imported
    imp.duplicate_rows = skipped_dup
    imp.error_rows = errors
    imp.skipped_rows = skipped_dup
    imp.summary_json = json.dumps(summary)
    db.commit()

    return {
        "import_id": import_id,
        "imported_rows": imported,
        "duplicate_rows": skipped_dup,
        "error_rows": errors,
        "unmatched_count": len(summary["unmatched_keys"]),
        "unmatched_keys": summary["unmatched_keys"],
        "summary": summary,
    }


def list_imports(db: Session, portfolio_id: str, limit: int = 20) -> list[dict[str, Any]]:
    rows = (
        db.query(BrokerTradeImport)
        .filter(BrokerTradeImport.portfolio_id == portfolio_id)
        .order_by(BrokerTradeImport.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "broker_label": r.broker_label,
            "total_rows": r.total_rows,
            "imported_rows": r.imported_rows,
            "duplicate_rows": r.duplicate_rows,
            "error_rows": r.error_rows,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "summary": json.loads(r.summary_json) if r.summary_json else None,
        }
        for r in rows
    ]


def list_instruments(db: Session, portfolio_id: str) -> list[dict[str, Any]]:
    trades = (
        db.query(BrokerTrade)
        .filter(BrokerTrade.portfolio_id == portfolio_id)
        .order_by(BrokerTrade.executed_at.asc())
        .all()
    )
    by_key: dict[str, list[BrokerTrade]] = defaultdict(list)
    for t in trades:
        by_key[t.instrument_key].append(t)

    out: list[dict[str, Any]] = []
    for key, group in by_key.items():
        analysis = analyze_trades(group, instrument_key=key)
        d = analysis.to_dict()
        d.pop("timeline", None)
        last = group[-1]
        master_hit = resolve_master(db, isin=last.isin, symbol=last.symbol)
        d["match_method"] = "master" if master_hit else (last.match_method or "unmatched")
        d["master_matched"] = bool(master_hit)
        d["matched_holding_id"] = last.matched_holding_id
        d["matched_watchlist_item_id"] = last.matched_watchlist_item_id
        out.append(d)
    out.sort(key=lambda x: (x.get("symbol") or x.get("instrument_key") or ""))
    return out


def _is_real_isin(value: str | None) -> bool:
    """True for NSE/BSE ISIN (e.g. INE509F01029), false for BSE scrip codes like 530843.0."""
    if not value:
        return False
    return bool(re.fullmatch(r"IN[A-Z0-9]{10}", value.strip().upper()))


def get_instrument(
    db: Session,
    portfolio_id: str,
    instrument_key: str,
    *,
    symbol: str | None = None,
) -> dict[str, Any] | None:
    """Resolve broker trades by instrument_key, ISIN, or symbol (watchlist click).

    Execution timestamps come from trading-file column ``Execution date and time``.
    """
    key = instrument_key.strip()
    key_u = key.upper()
    sym_u = (symbol or "").strip().upper() or None
    if key_u.startswith("SYM:"):
        sym_u = sym_u or key_u[4:]

    def _by_symbol(sym: str) -> list[BrokerTrade]:
        return (
            db.query(BrokerTrade)
            .filter(
                BrokerTrade.portfolio_id == portfolio_id,
                BrokerTrade.symbol == sym,
            )
            .order_by(BrokerTrade.executed_at.asc())
            .all()
        )

    trades: list[BrokerTrade] = []

    # 1) Exact instrument_key (usually master ISIN after import)
    trades = (
        db.query(BrokerTrade)
        .filter(
            BrokerTrade.portfolio_id == portfolio_id,
            BrokerTrade.instrument_key == key,
        )
        .order_by(BrokerTrade.executed_at.asc())
        .all()
    )

    # 2) Real ISIN / symbol on the key itself
    if not trades and _is_real_isin(key_u):
        trades = (
            db.query(BrokerTrade)
            .filter(
                BrokerTrade.portfolio_id == portfolio_id,
                or_(BrokerTrade.isin == key_u, BrokerTrade.instrument_key == key_u),
            )
            .order_by(BrokerTrade.executed_at.asc())
            .all()
        )
    if not trades and not key_u.startswith("SYM:") and not _is_real_isin(key_u) and not key_u.replace(".", "").isdigit():
        # Key looks like a ticker (e.g. CUPID)
        trades = _by_symbol(key_u)

    # 3) Explicit symbol query (watchlist ticker) — fixes BSE-code “ISINs” like 530843.0
    if not trades and sym_u:
        trades = _by_symbol(sym_u)

    # 4) Master resolve: bad/missing ISIN → canonical ISIN via symbol
    if not trades:
        hit = resolve_master(
            db,
            isin=key_u if _is_real_isin(key_u) else None,
            symbol=sym_u or (None if _is_real_isin(key_u) or key_u.replace(".", "").isdigit() else key_u),
        )
        if hit:
            trades = (
                db.query(BrokerTrade)
                .filter(
                    BrokerTrade.portfolio_id == portfolio_id,
                    or_(
                        BrokerTrade.instrument_key == hit.isin,
                        BrokerTrade.isin == hit.isin,
                        BrokerTrade.symbol == hit.symbol,
                    ),
                )
                .order_by(BrokerTrade.executed_at.asc())
                .all()
            )

    if not trades and key_u.startswith("SYM:"):
        trades = _by_symbol(key_u[4:])

    if not trades:
        return None

    key = trades[0].instrument_key
    analysis = analyze_trades(trades, instrument_key=key)
    payload = analysis.to_dict()
    payload["recommendations"] = suggest_from_history(analysis)
    payload["match_method"] = trades[-1].match_method
    payload["matched_holding_id"] = trades[-1].matched_holding_id
    payload["matched_watchlist_item_id"] = trades[-1].matched_watchlist_item_id
    return payload


def save_manual_map(
    db: Session,
    portfolio_id: str,
    *,
    instrument_key: str,
    holding_id: str | None = None,
    watchlist_item_id: str | None = None,
    symbol: str | None = None,
    isin: str | None = None,
    stock_name: str | None = None,
) -> dict[str, Any]:
    key = instrument_key.strip()
    row = (
        db.query(BrokerTradeManualMap)
        .filter(
            BrokerTradeManualMap.portfolio_id == portfolio_id,
            BrokerTradeManualMap.instrument_key == key,
        )
        .first()
    )
    if not row:
        row = BrokerTradeManualMap(
            id=str(uuid.uuid4()),
            portfolio_id=portfolio_id,
            instrument_key=key,
        )
        db.add(row)
    row.holding_id = holding_id
    row.watchlist_item_id = watchlist_item_id
    row.symbol = symbol
    row.isin = isin
    row.stock_name = stock_name

    # Propagate to existing trades
    db.query(BrokerTrade).filter(
        BrokerTrade.portfolio_id == portfolio_id,
        BrokerTrade.instrument_key == key,
    ).update(
        {
            BrokerTrade.matched_holding_id: holding_id,
            BrokerTrade.matched_watchlist_item_id: watchlist_item_id,
            BrokerTrade.match_method: "manual",
        },
        synchronize_session=False,
    )
    db.commit()
    return {
        "instrument_key": key,
        "holding_id": holding_id,
        "watchlist_item_id": watchlist_item_id,
        "match_method": "manual",
    }


def map_to_master(
    db: Session,
    portfolio_id: str,
    *,
    instrument_key: str,
    master_isin: str | None = None,
    master_symbol: str | None = None,
) -> dict[str, Any]:
    """Map unmatched broker-trade instrument to an NSE master stock (ISIN/symbol)."""
    hit = resolve_master(db, isin=master_isin, symbol=master_symbol)
    if not hit:
        raise ValueError("Stock not found in NSE master database")

    key = instrument_key.strip()
    row = (
        db.query(BrokerTradeManualMap)
        .filter(
            BrokerTradeManualMap.portfolio_id == portfolio_id,
            BrokerTradeManualMap.instrument_key == key,
        )
        .first()
    )
    if not row:
        row = BrokerTradeManualMap(
            id=str(uuid.uuid4()),
            portfolio_id=portfolio_id,
            instrument_key=key,
        )
        db.add(row)
    row.holding_id = None
    row.watchlist_item_id = None
    row.isin = hit.isin
    row.symbol = hit.symbol
    row.stock_name = hit.name

    new_key = hit.isin
    trades = (
        db.query(BrokerTrade)
        .filter(
            BrokerTrade.portfolio_id == portfolio_id,
            BrokerTrade.instrument_key == key,
        )
        .all()
    )
    for t in trades:
        t.isin = hit.isin
        t.symbol = hit.symbol
        t.stock_name = hit.name
        t.instrument_key = new_key
        t.match_method = "master"

    # Also keep a map under the new key for future previews of remapped files
    if new_key != key:
        new_row = (
            db.query(BrokerTradeManualMap)
            .filter(
                BrokerTradeManualMap.portfolio_id == portfolio_id,
                BrokerTradeManualMap.instrument_key == new_key,
            )
            .first()
        )
        if not new_row:
            new_row = BrokerTradeManualMap(
                id=str(uuid.uuid4()),
                portfolio_id=portfolio_id,
                instrument_key=new_key,
            )
            db.add(new_row)
        new_row.isin = hit.isin
        new_row.symbol = hit.symbol
        new_row.stock_name = hit.name
        new_row.holding_id = None
        new_row.watchlist_item_id = None

    db.commit()
    return {
        "instrument_key": key,
        "new_instrument_key": new_key,
        "isin": hit.isin,
        "symbol": hit.symbol,
        "stock_name": hit.name,
        "match_method": "master",
        "updated_trades": len(trades),
    }
