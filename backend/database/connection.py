from __future__ import annotations

import uuid
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "stock_watcher.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from backend.database import models  # noqa: F401
    from backend.auth.security import hash_password
    from backend.database.models import Portfolio, Settings, User, Watchlist

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite_columns()
    _migrate_legacy_watchlist_alerts()
    _backfill_manual_holding_buys()

    db = SessionLocal()
    try:
        admin = (
            db.query(User).filter(User.email.in_(["admin@example.com", "admin@local"])).first()
        )
        if not admin:
            # Prefer first existing user; else create default admin
            admin = db.query(User).filter(User.role == "admin").first()
        if not admin and db.query(User).count() == 0:
            admin = User(
                id=str(uuid.uuid4()),
                email="admin@example.com",
                name="Admin",
                password_hash=hash_password("admin123"),
                role="admin",
                is_active=True,
            )
            db.add(admin)
            db.flush()

        if admin:
            # Attach legacy "primary" portfolio / default settings to admin
            primary = db.get(Portfolio, "primary")
            if primary and not primary.user_id:
                primary.user_id = admin.id
            elif not db.query(Portfolio).filter(Portfolio.user_id == admin.id).first():
                if primary:
                    primary.user_id = admin.id
                else:
                    db.add(
                        Portfolio(id=f"pf_{admin.id}", user_id=admin.id, name="Primary", cash=0.0)
                    )

            if not db.get(Settings, admin.id):
                legacy = db.get(Settings, "default")
                if legacy:
                    # Re-key legacy settings to admin id if possible
                    db.add(
                        Settings(
                            id=admin.id,
                            target_gain_pct=legacy.target_gain_pct,
                            stop_loss_pct=legacy.stop_loss_pct,
                            dip_threshold_pct=legacy.dip_threshold_pct,
                            watch_band_pct=legacy.watch_band_pct,
                            cache_ttl_seconds=legacy.cache_ttl_seconds,
                            theme=legacy.theme,
                            currency=legacy.currency,
                            decimal_precision=legacy.decimal_precision,
                            default_exchange=legacy.default_exchange,
                            cash_balance=legacy.cash_balance,
                        )
                    )
                else:
                    db.add(Settings(id=admin.id))

            admin_pf = db.query(Portfolio).filter(Portfolio.user_id == admin.id).first()
            if admin_pf and not db.query(Watchlist).filter(Watchlist.portfolio_id == admin_pf.id).first():
                db.add(Watchlist(id=str(uuid.uuid4()), portfolio_id=admin_pf.id, name="Default"))

        db.commit()
    finally:
        db.close()


def _migrate_sqlite_columns() -> None:
    """Add new columns to existing SQLite tables without wiping data."""
    alterations = {
        "watchlist_items": [
            ("alert_buy_price", "FLOAT"),
            ("alert_sell_price", "FLOAT"),
            ("finance_instrument_id", "VARCHAR"),
        ],
        "portfolios": [
            ("user_id", "VARCHAR"),
        ],
        "holdings": [
            ("industry", "VARCHAR"),
            ("market_cap", "FLOAT"),
        ],
        "master_stocks": [
            ("industry", "VARCHAR"),
            ("market_cap", "FLOAT"),
        ],
        "price_cache": [
            ("range_json", "TEXT"),
            ("range_updated_at", "DATETIME"),
        ],
        "trade_history": [
            ("source", "VARCHAR"),
        ],
    }
    with engine.begin() as conn:
        tables = {
            row[0]
            for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='table'")
            ).fetchall()
        }
        for table, cols in alterations.items():
            if table not in tables:
                continue
            existing = {
                row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_type in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))


def _migrate_legacy_watchlist_alerts() -> None:
    """Seed watchlist_alerts from legacy single buy/sell columns (one-time per item/side)."""
    import uuid

    from backend.database.models import WatchlistAlert, WatchlistItem, utcnow

    db = SessionLocal()
    try:
        items = db.query(WatchlistItem).all()
        for item in items:
            existing_sides = {
                (a.side or "").upper()
                for a in (item.alerts or [])
                if (a.status or "") != "dismissed"
            }
            if item.alert_buy_price is not None and "BUY" not in existing_sides:
                db.add(
                    WatchlistAlert(
                        id=str(uuid.uuid4()),
                        watchlist_item_id=item.id,
                        side="BUY",
                        price=float(item.alert_buy_price),
                        status="active",
                        created_at=utcnow(),
                    )
                )
            if item.alert_sell_price is not None and "SELL" not in existing_sides:
                db.add(
                    WatchlistAlert(
                        id=str(uuid.uuid4()),
                        watchlist_item_id=item.id,
                        side="SELL",
                        price=float(item.alert_sell_price),
                        status="active",
                        created_at=utcnow(),
                    )
                )
        db.commit()
    finally:
        db.close()

def _backfill_manual_holding_buys() -> None:
    """
    Seed trade_history BUY for holdings whose qty is not explained by broker_trades net.
    gap = holding.qty − (broker buys − broker sells). Skips if holding already has
    any linked trade_history row. Idempotent via gap check + linked-row skip.
    """
    import uuid

    from backend.database.models import Holding, TradeHistory, utcnow

    sync_note = "Manual holding entry (synced from Holdings)"
    db = SessionLocal()
    try:
        # Dedupe accidental double-syncs
        dups = db.execute(
            text(
                """
                SELECT holding_id FROM trade_history
                WHERE side = 'BUY' AND notes = :note AND holding_id IS NOT NULL
                GROUP BY holding_id HAVING COUNT(*) > 1
                """
            ),
            {"note": sync_note},
        ).fetchall()
        for (holding_id,) in dups:
            ids = [
                r[0]
                for r in db.execute(
                    text(
                        """
                        SELECT id FROM trade_history
                        WHERE holding_id = :hid AND side = 'BUY' AND notes = :note
                        ORDER BY created_at ASC
                        """
                    ),
                    {"hid": holding_id, "note": sync_note},
                ).fetchall()
            ]
            for extra_id in ids[1:]:
                db.execute(text("DELETE FROM trade_history WHERE id = :id"), {"id": extra_id})

        holdings = db.query(Holding).all()
        for h in holdings:
            linked = (
                db.query(TradeHistory.id)
                .filter(TradeHistory.holding_id == h.id)
                .limit(1)
                .first()
            )
            if linked:
                continue
            qty = float(h.quantity or 0)
            price = float(h.avg_buy_price or 0)
            if qty <= 0 or price <= 0:
                continue
            ticker = (h.ticker or "").strip().upper()
            if not ticker:
                continue
            isin = (h.isin or "").strip().upper()
            broker_net = db.execute(
                text(
                    """
                    SELECT
                      COALESCE(SUM(CASE WHEN UPPER(side)='BUY' THEN quantity ELSE 0 END), 0)
                      - COALESCE(SUM(CASE WHEN UPPER(side)='SELL' THEN quantity ELSE 0 END), 0)
                    FROM broker_trades
                    WHERE portfolio_id = :pid
                      AND (
                        UPPER(COALESCE(symbol,'')) = :ticker
                        OR (:isin != '' AND UPPER(COALESCE(isin,'')) = :isin)
                      )
                    """
                ),
                {"pid": h.portfolio_id, "ticker": ticker, "isin": isin},
            ).scalar()
            gap = qty - float(broker_net or 0)
            if gap <= 0.011:
                continue
            db.add(
                TradeHistory(
                    id=str(uuid.uuid4()),
                    portfolio_id=h.portfolio_id,
                    holding_id=h.id,
                    side="BUY",
                    ticker=ticker,
                    isin=h.isin,
                    company_name=h.company_name,
                    exchange=h.exchange or "NSE",
                    quantity=gap,
                    price=price,
                    avg_buy_price=price,
                    invested=round(gap * price, 4),
                    proceeds=None,
                    pnl=None,
                    notes=sync_note,
                    source="manual",
                    created_at=h.created_at or utcnow(),
                )
            )
        db.commit()
    finally:
        db.close()
