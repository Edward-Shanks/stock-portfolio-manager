from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.connection import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    name: Mapped[str] = mapped_column(String)
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String, default="user", index=True)  # admin | user
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    portfolios = relationship("Portfolio", back_populates="user", cascade="all, delete-orphan")


class Portfolio(Base):
    __tablename__ = "portfolios"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str | None] = mapped_column(String, ForeignKey("users.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String, default="Primary")
    cash: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="portfolios")
    holdings = relationship("Holding", back_populates="portfolio", cascade="all, delete-orphan")
    watchlists = relationship("Watchlist", back_populates="portfolio", cascade="all, delete-orphan")


class MasterStock(Base):
    __tablename__ = "master_stocks"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    symbol: Mapped[str] = mapped_column(String, index=True)
    name: Mapped[str] = mapped_column(String)
    series: Mapped[str | None] = mapped_column(String, nullable=True)
    date_of_listing: Mapped[str | None] = mapped_column(String, nullable=True)
    paid_up_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    market_lot: Mapped[int | None] = mapped_column(Integer, nullable=True)
    isin: Mapped[str] = mapped_column(String, unique=True, index=True)
    face_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    exchange: Mapped[str] = mapped_column(String, default="NSE")
    sector: Mapped[str | None] = mapped_column(String, nullable=True)
    industry: Mapped[str | None] = mapped_column(String, nullable=True)
    market_cap: Mapped[float | None] = mapped_column(Float, nullable=True)
    asset_type: Mapped[str] = mapped_column(String, default="EQUITY")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class Holding(Base):
    __tablename__ = "holdings"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    portfolio_id: Mapped[str] = mapped_column(String, ForeignKey("portfolios.id"), index=True)
    ticker: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    isin: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    scheme_code: Mapped[str | None] = mapped_column(String, nullable=True)
    company_name: Mapped[str | None] = mapped_column(String, nullable=True)
    exchange: Mapped[str] = mapped_column(String, default="NSE")
    asset_type: Mapped[str] = mapped_column(String, default="EQUITY")
    quantity: Mapped[float] = mapped_column(Float)
    avg_buy_price: Mapped[float] = mapped_column(Float)
    invested: Mapped[float] = mapped_column(Float)
    current_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    current_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    pnl: Mapped[float | None] = mapped_column(Float, nullable=True)
    pnl_percent: Mapped[float | None] = mapped_column(Float, nullable=True)
    day_change: Mapped[float | None] = mapped_column(Float, nullable=True)
    day_change_percent: Mapped[float | None] = mapped_column(Float, nullable=True)
    sector: Mapped[str | None] = mapped_column(String, nullable=True)
    industry: Mapped[str | None] = mapped_column(String, nullable=True)
    market_cap: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    needs_confirmation: Mapped[bool] = mapped_column(Boolean, default=False)
    target_gain_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    stop_loss_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    dip_threshold_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    watch_band_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String, default="REVIEW", index=True)
    recommended_sell: Mapped[float | None] = mapped_column(Float, nullable=True)
    recommended_buy: Mapped[float | None] = mapped_column(Float, nullable=True)
    suggested_buy_qty: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_avg_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    reasoning: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    portfolio = relationship("Portfolio", back_populates="holdings")


class PriceCache(Base):
    __tablename__ = "price_cache"
    __table_args__ = (UniqueConstraint("ticker", "exchange", name="uq_price_ticker_exch"),)

    id: Mapped[str] = mapped_column(String, primary_key=True)
    ticker: Mapped[str] = mapped_column(String, index=True)
    exchange: Mapped[str] = mapped_column(String, default="NSE")
    ltp: Mapped[float] = mapped_column(Float)
    previous_close: Mapped[float | None] = mapped_column(Float, nullable=True)
    open: Mapped[float | None] = mapped_column(Float, nullable=True)
    high: Mapped[float | None] = mapped_column(Float, nullable=True)
    low: Mapped[float | None] = mapped_column(Float, nullable=True)
    week52_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    week52_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume: Mapped[float | None] = mapped_column(Float, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Recommendation(Base):
    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    holding_id: Mapped[str] = mapped_column(String, unique=True)
    recommended_sell_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    recommended_buy_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    suggested_buy_qty: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_avg_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    new_breakeven_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String)
    reasoning: Mapped[str | None] = mapped_column(Text, nullable=True)
    extras: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class Settings(Base):
    __tablename__ = "settings"

    id: Mapped[str] = mapped_column(String, primary_key=True, default="default")
    target_gain_pct: Mapped[float] = mapped_column(Float, default=25.0)
    stop_loss_pct: Mapped[float] = mapped_column(Float, default=10.0)
    dip_threshold_pct: Mapped[float] = mapped_column(Float, default=8.0)
    watch_band_pct: Mapped[float] = mapped_column(Float, default=5.0)
    cache_ttl_seconds: Mapped[int] = mapped_column(Integer, default=25)
    theme: Mapped[str] = mapped_column(String, default="dark")
    currency: Mapped[str] = mapped_column(String, default="INR")
    decimal_precision: Mapped[int] = mapped_column(Integer, default=2)
    default_exchange: Mapped[str] = mapped_column(String, default="NSE")
    cash_balance: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class ImportLog(Base):
    __tablename__ = "import_logs"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    type: Mapped[str] = mapped_column(String)
    filename: Mapped[str | None] = mapped_column(String, nullable=True)
    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    success_rows: Mapped[int] = mapped_column(Integer, default=0)
    failed_rows: Mapped[int] = mapped_column(Integer, default=0)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Watchlist(Base):
    __tablename__ = "watchlists"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    portfolio_id: Mapped[str] = mapped_column(String, ForeignKey("portfolios.id"))
    name: Mapped[str] = mapped_column(String, default="Default")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    portfolio = relationship("Portfolio", back_populates="watchlists")
    items = relationship("WatchlistItem", back_populates="watchlist", cascade="all, delete-orphan")


class WatchlistItem(Base):
    __tablename__ = "watchlist_items"
    __table_args__ = (UniqueConstraint("watchlist_id", "ticker", name="uq_watch_ticker"),)

    id: Mapped[str] = mapped_column(String, primary_key=True)
    watchlist_id: Mapped[str] = mapped_column(String, ForeignKey("watchlists.id"))
    ticker: Mapped[str] = mapped_column(String)
    isin: Mapped[str | None] = mapped_column(String, nullable=True)
    company_name: Mapped[str | None] = mapped_column(String, nullable=True)
    exchange: Mapped[str] = mapped_column(String, default="NSE")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    alert_buy_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    alert_sell_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    watchlist = relationship("Watchlist", back_populates="items")
