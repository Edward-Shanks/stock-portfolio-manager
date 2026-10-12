from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy.orm import Session

from backend.auth.deps import ensure_user_workspace
from backend.auth.security import hash_password
from backend.database.models import (
    Holding,
    ImportLog,
    MasterStock,
    Portfolio,
    Recommendation,
    User,
    Watchlist,
    WatchlistItem,
)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_USERS_YAML = ROOT / "config" / "users.yaml"
UNCHANGED_PASSWORD = "<unchanged>"
MAX_WATCHLIST_BUCKET = 100


def resolve_users_yaml_path() -> Path:
    custom = (os.getenv("STOCK_WATCHER_USERS_YAML") or "").strip()
    return Path(custom) if custom else DEFAULT_USERS_YAML


def load_yaml_text(text: str) -> dict[str, Any]:
    data = yaml.safe_load(text)
    if not isinstance(data, dict):
        raise ValueError("YAML root must be a mapping")
    if data.get("version") != 1:
        raise ValueError("Unsupported config version (expected version: 1)")
    if "users" not in data or not isinstance(data["users"], list):
        raise ValueError("'users' must be a list")
    return data


def load_yaml_file(path: Path | None = None) -> dict[str, Any]:
    p = path or resolve_users_yaml_path()
    if not p.is_file():
        raise ValueError(f"Config file not found: {p}")
    return load_yaml_text(p.read_text(encoding="utf-8"))


def _item_finance_id(item: dict[str, Any]) -> str | None:
    for key in (
        "finance_instrument_id",
        "financial_instrument_id",
        "instrument_id",
    ):
        v = item.get(key)
        if v is not None and str(v).strip():
            s = str(v).strip()
            if s.upper().endswith(".0") and s.replace(".", "", 1).isdigit():
                s = s.split(".", 1)[0]
            return s
    return None


def _item_isin(item: dict[str, Any]) -> str | None:
    """Real ISIN only (INE…) — never Finance Instrument ID / BSE scrip code."""
    import re

    for key in ("isin_number", "isin"):
        v = item.get(key)
        if v is not None and str(v).strip():
            s = str(v).strip().upper()
            if re.fullmatch(r"IN[A-Z0-9]{10}", s):
                return s
    return None


def _item_symbol(item: dict[str, Any]) -> str | None:
    for key in ("symbol", "ticker"):
        v = item.get(key)
        if v is not None and str(v).strip():
            return str(v).strip().upper()
    return None


def _item_company(item: dict[str, Any]) -> str | None:
    for key in ("trade_company", "trade company", "company_name", "company"):
        v = item.get(key)
        if v is not None and str(v).strip():
            return str(v).strip()
    return None


def _resolve_holding(db: Session, row: dict[str, Any]) -> dict[str, Any]:
    isin = str(row.get("isin") or "").strip().upper()
    if not isin:
        raise ValueError("holding.isin is required")
    qty = float(row["quantity"])
    avg = float(row["avg_buy_price"])
    if qty <= 0 or avg <= 0:
        raise ValueError("holding quantity and avg_buy_price must be positive")

    master = db.query(MasterStock).filter(MasterStock.isin == isin).first()
    ticker = (row.get("ticker") or row.get("symbol") or (master.symbol if master else None))
    ticker = str(ticker).strip().upper() if ticker else None
    company = row.get("company_name") or row.get("company") or (master.name if master else None)
    exchange = str(row.get("exchange") or (master.exchange if master else "NSE")).upper()

    return {
        "isin": isin,
        "ticker": ticker,
        "company_name": company,
        "exchange": exchange,
        "quantity": qty,
        "avg_buy_price": avg,
        "invested": qty * avg,
        "notes": row.get("notes"),
        "sector": row.get("sector") or (master.sector if master else None),
        "industry": master.industry if master else None,
        "market_cap": master.market_cap if master else None,
        "needs_confirmation": master is None,
        "status": "REVIEW" if master else "UNAVAILABLE",
    }


def sync_users_from_config(
    db: Session,
    config: dict[str, Any],
    *,
    source_label: str = "yaml",
) -> dict[str, Any]:
    summary: dict[str, Any] = {
        "users_created": 0,
        "users_updated": 0,
        "holdings_added": 0,
        "holdings_updated": 0,
        "holdings_removed": 0,
        "watchlist_items_added": 0,
        "watchlist_items_skipped": 0,
        "errors": [],
    }

    for entry in config["users"]:
        if not isinstance(entry, dict):
            summary["errors"].append("Invalid user entry (not a mapping)")
            continue
        try:
            email = str(entry.get("email") or "").lower().strip()
            if not email:
                raise ValueError("user.email is required")
            name = str(entry.get("name") or email.split("@")[0]).strip()
            role = str(entry.get("role") or "user").lower()
            if role not in ("admin", "user"):
                raise ValueError(f"invalid role for {email}")
            is_active = bool(entry.get("is_active", True))

            user = db.query(User).filter(User.email == email).first()
            password = entry.get("password")
            if user:
                user.name = name
                user.role = role
                user.is_active = is_active
                if password and str(password) != UNCHANGED_PASSWORD:
                    user.password_hash = hash_password(str(password))
                summary["users_updated"] += 1
            else:
                if not password or str(password) == UNCHANGED_PASSWORD:
                    raise ValueError(f"password required for new user {email}")
                user = User(
                    id=str(uuid.uuid4()),
                    email=email,
                    name=name,
                    password_hash=hash_password(str(password)),
                    role=role,
                    is_active=is_active,
                )
                db.add(user)
                db.flush()
                summary["users_created"] += 1

            portfolio = ensure_user_workspace(db, user)
            pf_cfg = entry.get("portfolio") or {}
            if isinstance(pf_cfg, dict) and "cash" in pf_cfg:
                portfolio.cash = float(pf_cfg["cash"])

            replace_holdings = bool(pf_cfg.get("replace_holdings", False))
            replace_watchlists = bool(pf_cfg.get("replace_watchlists", False))

            if replace_holdings:
                hids = [
                    h.id
                    for h in db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all()
                ]
                if hids:
                    db.query(Recommendation).filter(Recommendation.holding_id.in_(hids)).delete(
                        synchronize_session=False
                    )
                removed = (
                    db.query(Holding)
                    .filter(Holding.portfolio_id == portfolio.id)
                    .delete(synchronize_session=False)
                )
                summary["holdings_removed"] += removed

            holdings_cfg = pf_cfg.get("holdings") or []
            if isinstance(holdings_cfg, list):
                for row in holdings_cfg:
                    if not isinstance(row, dict):
                        continue
                    parsed = _resolve_holding(db, row)
                    existing = (
                        db.query(Holding)
                        .filter(
                            Holding.portfolio_id == portfolio.id,
                            Holding.isin == parsed["isin"],
                        )
                        .first()
                    )
                    if existing:
                        existing.ticker = parsed["ticker"]
                        existing.company_name = parsed["company_name"]
                        existing.exchange = parsed["exchange"]
                        existing.quantity = parsed["quantity"]
                        existing.avg_buy_price = parsed["avg_buy_price"]
                        existing.invested = parsed["invested"]
                        existing.notes = parsed.get("notes")
                        if parsed.get("sector"):
                            existing.sector = parsed["sector"]
                        summary["holdings_updated"] += 1
                    else:
                        db.add(
                            Holding(
                                id=str(uuid.uuid4()),
                                portfolio_id=portfolio.id,
                                **parsed,
                            )
                        )
                        summary["holdings_added"] += 1

            if replace_watchlists:
                for wl in db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio.id).all():
                    db.query(WatchlistItem).filter(WatchlistItem.watchlist_id == wl.id).delete(
                        synchronize_session=False
                    )
                    db.delete(wl)

            watchlists_cfg = pf_cfg.get("watchlists") or []
            if isinstance(watchlists_cfg, list):
                for wl_entry in watchlists_cfg:
                    if not isinstance(wl_entry, dict):
                        continue
                    wl_name = str(wl_entry.get("name") or "Default").strip()
                    wl = (
                        db.query(Watchlist)
                        .filter(
                            Watchlist.portfolio_id == portfolio.id,
                            Watchlist.name == wl_name,
                        )
                        .first()
                    )
                    if not wl:
                        wl = Watchlist(
                            id=str(uuid.uuid4()),
                            portfolio_id=portfolio.id,
                            name=wl_name,
                        )
                        db.add(wl)
                        db.flush()

                    items = wl_entry.get("items") or []
                    if not isinstance(items, list):
                        continue
                    for item in items:
                        if not isinstance(item, dict):
                            continue
                        fid = _item_finance_id(item)
                        isin = _item_isin(item)
                        symbol = _item_symbol(item)
                        company = _item_company(item)
                        if not symbol or not company or (not fid and not isin):
                            summary["errors"].append(
                                f"{email}: watchlist item needs symbol, company, and "
                                "finance_instrument_id and/or isin_number"
                            )
                            continue
                        dup = (
                            db.query(WatchlistItem)
                            .filter(
                                WatchlistItem.watchlist_id == wl.id,
                                WatchlistItem.ticker == symbol,
                            )
                            .first()
                        )
                        if dup:
                            summary["watchlist_items_skipped"] += 1
                            continue
                        if (
                            db.query(WatchlistItem)
                            .filter(WatchlistItem.watchlist_id == wl.id)
                            .count()
                            >= MAX_WATCHLIST_BUCKET
                        ):
                            summary["errors"].append(f"{email}: bucket {wl_name} full")
                            break
                        # Symbol-first master identity; fill real ISIN when missing
                        master = (
                            db.query(MasterStock).filter(MasterStock.symbol == symbol).first()
                            or (
                                db.query(MasterStock).filter(MasterStock.isin == isin).first()
                                if isin
                                else None
                            )
                        )
                        if master:
                            isin = (master.isin or isin or "").upper() or None
                            symbol = (master.symbol or symbol).upper()
                            if not company:
                                company = master.name
                        exchange = str(
                            item.get("exchange") or (master.exchange if master else "NSE")
                        ).upper()
                        db.add(
                            WatchlistItem(
                                id=str(uuid.uuid4()),
                                watchlist_id=wl.id,
                                ticker=symbol,
                                finance_instrument_id=fid,
                                isin=isin,
                                company_name=company,
                                exchange=exchange,
                                notes=item.get("notes"),
                                alert_buy_price=item.get("alert_buy_price"),
                                alert_sell_price=item.get("alert_sell_price"),
                            )
                        )
                        summary["watchlist_items_added"] += 1

        except Exception as e:
            summary["errors"].append(str(e))

    log = ImportLog(
        id=str(uuid.uuid4()),
        type="users_yaml",
        filename=source_label,
        total_rows=len(config["users"]),
        success_rows=summary["users_created"] + summary["users_updated"],
        failed_rows=len(summary["errors"]),
        message=f"YAML sync: +{summary['users_created']} users, "
        f"{summary['holdings_added']} holdings, {summary['watchlist_items_added']} watch items",
    )
    db.add(log)
    db.commit()
    return summary


def sync_users_yaml_file(db: Session, path: Path | None = None) -> dict[str, Any]:
    p = path or resolve_users_yaml_path()
    config = load_yaml_file(p)
    return sync_users_from_config(db, config, source_label=str(p))


def export_users_to_config(db: Session) -> dict[str, Any]:
    users_out: list[dict[str, Any]] = []
    for user in db.query(User).order_by(User.created_at.asc()).all():
        portfolio = db.query(Portfolio).filter(Portfolio.user_id == user.id).first()
        pf_block: dict[str, Any] = {"cash": 0, "holdings": [], "watchlists": []}
        if portfolio:
            pf_block["cash"] = portfolio.cash or 0
            for h in db.query(Holding).filter(Holding.portfolio_id == portfolio.id).all():
                pf_block["holdings"].append(
                    {
                        "isin": h.isin,
                        "ticker": h.ticker,
                        "quantity": h.quantity,
                        "avg_buy_price": h.avg_buy_price,
                        "exchange": h.exchange,
                        "notes": h.notes,
                        "sector": h.sector,
                    }
                )
            for wl in db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio.id).all():
                items = []
                for item in wl.items:
                    items.append(
                        {
                            "finance_instrument_id": item.finance_instrument_id,
                            "symbol": item.ticker,
                            "isin_number": item.isin,
                            "trade_company": item.company_name,
                            "exchange": item.exchange,
                            "notes": item.notes,
                            "alert_buy_price": item.alert_buy_price,
                            "alert_sell_price": item.alert_sell_price,
                        }
                    )
                pf_block["watchlists"].append({"name": wl.name, "items": items})

        users_out.append(
            {
                "email": user.email,
                "name": user.name,
                "password": UNCHANGED_PASSWORD,
                "role": user.role,
                "is_active": user.is_active,
                "portfolio": pf_block,
            }
        )

    return {"version": 1, "users": users_out}


def export_users_yaml_text(db: Session) -> str:
    data = export_users_to_config(db)
    return yaml.dump(
        data,
        default_flow_style=False,
        allow_unicode=True,
        sort_keys=False,
        width=120,
    )


def config_status(db: Session) -> dict[str, Any]:
    path = resolve_users_yaml_path()
    last = (
        db.query(ImportLog)
        .filter(ImportLog.type == "users_yaml")
        .order_by(ImportLog.created_at.desc())
        .first()
    )
    return {
        "path": str(path),
        "exists": path.is_file(),
        "example_path": str(ROOT / "config" / "users.example.yaml"),
        "user_count": db.query(User).count(),
        "last_sync": (
            {
                "created_at": last.created_at.isoformat() if last.created_at else None,
                "message": last.message,
                "filename": last.filename,
            }
            if last
            else None
        ),
    }
