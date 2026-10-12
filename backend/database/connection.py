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
