from __future__ import annotations

from pathlib import Path

from sqlalchemy import create_engine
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
    from sqlalchemy import text

    from backend.database import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _migrate_sqlite_columns()
    db = SessionLocal()
    try:
        from backend.database.models import Portfolio, Settings

        if not db.get(Settings, "default"):
            db.add(Settings(id="default"))
        if not db.query(Portfolio).first():
            db.add(Portfolio(id="primary", name="Primary", cash=0.0))
        db.commit()
    finally:
        db.close()


def _migrate_sqlite_columns() -> None:
    """Add new columns to existing SQLite tables without wiping data."""
    from sqlalchemy import text

    alterations = {
        "watchlist_items": [
            ("alert_buy_price", "FLOAT"),
            ("alert_sell_price", "FLOAT"),
        ],
    }
    with engine.begin() as conn:
        for table, cols in alterations.items():
            existing = {
                row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_type in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))
