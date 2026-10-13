from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class RecommendationStatus(str, Enum):
    SELL_NOW = "SELL_NOW"
    WATCH = "WATCH"
    HOLD = "HOLD"
    ACCUMULATE = "ACCUMULATE"
    AVOID_ADDING = "AVOID_ADDING"
    REVIEW = "REVIEW"
    UNAVAILABLE = "UNAVAILABLE"


class HoldingOut(BaseModel):
    id: str
    portfolio_id: str
    ticker: str | None = None
    isin: str | None = None
    scheme_code: str | None = None
    company_name: str | None = None
    exchange: str = "NSE"
    asset_type: str = "EQUITY"
    quantity: float
    avg_buy_price: float
    invested: float
    current_price: float | None = None
    current_value: float | None = None
    pnl: float | None = None
    pnl_percent: float | None = None
    day_change: float | None = None
    day_change_percent: float | None = None
    sector: str | None = None
    industry: str | None = None
    market_cap: float | None = None
    notes: str | None = None
    needs_confirmation: bool = False
    target_gain_pct: float | None = None
    stop_loss_pct: float | None = None
    dip_threshold_pct: float | None = None
    watch_band_pct: float | None = None
    status: str = "REVIEW"
    recommended_sell: float | None = None
    recommended_buy: float | None = None
    suggested_buy_qty: float | None = None
    new_avg_price: float | None = None
    reasoning: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class HoldingCreate(BaseModel):
    """Manual one-at-a-time holding entry (Symbol → ISIN/company from master)."""

    ticker: str
    quantity: float
    avg_buy_price: float
    isin: str | None = None
    company_name: str | None = None
    exchange: str = "NSE"
    sector: str | None = None
    notes: str | None = None


class HoldingUpdate(BaseModel):
    quantity: float | None = None
    avg_buy_price: float | None = None
    notes: str | None = None
    sector: str | None = None
    target_gain_pct: float | None = None
    stop_loss_pct: float | None = None
    dip_threshold_pct: float | None = None
    watch_band_pct: float | None = None
    needs_confirmation: bool | None = None
    exchange: str | None = None
    ticker: str | None = None
    company_name: str | None = None


class PriceQuote(BaseModel):
    ticker: str
    exchange: str = "NSE"
    ltp: float
    previous_close: float | None = None
    open: float | None = None
    high: float | None = None
    low: float | None = None
    week52_high: float | None = None
    week52_low: float | None = None
    volume: float | None = None
    timestamp: datetime
    source: str = "yfinance"
    cached: bool = False


class RecommendationOut(BaseModel):
    holding_id: str
    ticker: str | None = None
    company_name: str | None = None
    recommended_sell_price: float | None = None
    recommended_buy_price: float | None = None
    suggested_buy_qty: float | None = None
    new_avg_price: float | None = None
    new_breakeven_pct: float | None = None
    status: str
    reasoning: str | None = None
    extras: dict[str, Any] | None = None


class BuyCalcRequest(BaseModel):
    current_qty: float = Field(gt=0)
    avg_price: float = Field(gt=0)
    current_price: float = Field(gt=0)
    desired_avg: float | None = None
    additional_qty: float | None = None
    budget: float | None = None


class BuyCalcResponse(BaseModel):
    suggested_qty: float
    new_avg: float
    breakeven_pct: float
    investment_required: float
    total_qty: float
    total_invested: float


class SellCalcRequest(BaseModel):
    quantity: float = Field(gt=0)
    avg_price: float = Field(gt=0)
    sell_price: float = Field(gt=0)
    sell_qty: float | None = None
    stcg_rate: float = 0.20
    ltcg_rate: float = 0.125
    is_long_term: bool = False


class SellCalcResponse(BaseModel):
    sell_qty: float
    remaining_qty: float
    proceeds: float
    cost_basis: float
    profit: float
    profit_pct: float
    tax_estimate: float
    net_profit: float


class SettingsOut(BaseModel):
    id: str = "default"
    target_gain_pct: float = 25.0
    stop_loss_pct: float = 10.0
    dip_threshold_pct: float = 8.0
    watch_band_pct: float = 5.0
    cache_ttl_seconds: int = 25
    theme: str = "dark"
    currency: str = "INR"
    decimal_precision: int = 2
    default_exchange: str = "NSE"
    cash_balance: float = 0.0

    model_config = {"from_attributes": True}


class SettingsUpdate(BaseModel):
    target_gain_pct: float | None = None
    stop_loss_pct: float | None = None
    dip_threshold_pct: float | None = None
    watch_band_pct: float | None = None
    cache_ttl_seconds: int | None = None
    theme: str | None = None
    currency: str | None = None
    decimal_precision: int | None = None
    default_exchange: str | None = None
    cash_balance: float | None = None


class AllocationSlice(BaseModel):
    name: str
    count: int = 0
    current_value: float = 0
    invested: float = 0
    allocation_pct: float = 0
    pnl: float = 0
    pnl_percent: float = 0
    color: str | None = None
    value: float | None = None  # legacy alias for charts


class PortfolioSummary(BaseModel):
    portfolio_value: float
    invested_amount: float
    current_value: float
    overall_pnl: float
    overall_return_pct: float
    today_pnl: float
    today_return_pct: float
    cash: float
    total_holdings: int
    winning_stocks: int
    losing_stocks: int
    average_cagr: float | None = None
    sector_allocation: list[AllocationSlice]
    industry_allocation: list[AllocationSlice] = []
    market_cap_allocation: list[AllocationSlice] = []
    asset_allocation: list[dict[str, Any]]
    top_gainers: list[dict[str, Any]]
    top_losers: list[dict[str, Any]]
    last_updated: datetime | None = None


class ImportPreviewRow(BaseModel):
    row: int
    isin: str | None = None
    quantity: float | None = None
    avg_buy_price: float | None = None
    exchange: str | None = None
    notes: str | None = None
    sector: str | None = None
    ticker: str | None = None
    company_name: str | None = None
    asset_type: str | None = None
    matched: bool = False
    status: str = "ok"
    message: str | None = None
    duplicate: bool = False


class ImportPreviewResponse(BaseModel):
    total: int
    matched: int
    unmatched: int
    duplicates: int
    rows: list[ImportPreviewRow]


class WatchlistImportPreviewRow(BaseModel):
    row: int
    finance_instrument_id: str | None = None  # optional BSE / Groww scrip code
    isin: str | None = None  # real ISIN (isin_number)
    ticker: str | None = None
    company_name: str | None = None
    exchange: str | None = "NSE"
    matched: bool = False
    status: str = "ok"
    message: str | None = None
    duplicate: bool = False
    duplicate_in_file: bool = False
    duplicate_on_portal: bool = False


class WatchlistImportPreviewResponse(BaseModel):
    total: int
    matched: int
    unmatched: int
    duplicates: int
    file_duplicates: int = 0
    portal_duplicates: int = 0
    importable: int = 0
    buckets_needed: int = 0
    rows: list[WatchlistImportPreviewRow]


class WatchlistAlertOut(BaseModel):
    id: str
    watchlist_item_id: str
    side: str  # BUY | SELL
    price: float
    label: str | None = None
    status: str = "active"  # active | triggered | dismissed
    triggered_at: str | None = None
    dismissed_at: str | None = None
    created_at: str | None = None

    model_config = {"from_attributes": True}


class WatchlistItemOut(BaseModel):
    id: str
    ticker: str
    finance_instrument_id: str | None = None  # optional BSE / Finance Instrument ID
    isin: str | None = None
    company_name: str | None = None
    exchange: str = "NSE"
    notes: str | None = None
    alert_buy_price: float | None = None
    alert_sell_price: float | None = None
    ltp: float | None = None
    day_change_percent: float | None = None
    day_high: float | None = None
    day_low: float | None = None
    high_3m: float | None = None
    low_3m: float | None = None
    high_6m: float | None = None
    low_6m: float | None = None
    high_1y: float | None = None
    low_1y: float | None = None
    high_3y: float | None = None
    low_3y: float | None = None
    high_5y: float | None = None
    low_5y: float | None = None
    high_all: float | None = None
    low_all: float | None = None
    recommended_buy_price: float | None = None
    recommended_sell_price: float | None = None
    alert_buy_triggered: bool = False
    alert_sell_triggered: bool = False
    alerts: list[WatchlistAlertOut] = []

    model_config = {"from_attributes": True}


class WatchlistOut(BaseModel):
    id: str
    name: str
    item_count: int = 0
    max_items: int = 100
    items: list[WatchlistItemOut] = []

    model_config = {"from_attributes": True}
