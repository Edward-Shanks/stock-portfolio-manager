export type RecommendationStatus =
  | "SELL_NOW"
  | "WATCH"
  | "HOLD"
  | "ACCUMULATE"
  | "AVOID_ADDING"
  | "REVIEW"
  | "UNAVAILABLE";

export type AssetType =
  | "EQUITY"
  | "ETF"
  | "MF"
  | "GOLD"
  | "BOND"
  | "REIT"
  | "INVIT"
  | "OTHER";

export interface Holding {
  id: string;
  portfolio_id: string;
  ticker: string | null;
  isin: string | null;
  scheme_code: string | null;
  company_name: string | null;
  exchange: string;
  asset_type: string;
  quantity: number;
  avg_buy_price: number;
  invested: number;
  current_price: number | null;
  current_value: number | null;
  pnl: number | null;
  pnl_percent: number | null;
  day_change: number | null;
  day_change_percent: number | null;
  sector: string | null;
  industry: string | null;
  market_cap: number | null;
  notes: string | null;
  needs_confirmation: boolean;
  target_gain_pct: number | null;
  stop_loss_pct: number | null;
  dip_threshold_pct: number | null;
  watch_band_pct: number | null;
  status: RecommendationStatus | string;
  recommended_sell: number | null;
  recommended_buy: number | null;
  suggested_buy_qty: number | null;
  new_avg_price: number | null;
  reasoning: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AllocationSlice {
  name: string;
  count: number;
  current_value: number;
  invested: number;
  allocation_pct: number;
  pnl: number;
  pnl_percent: number;
  color?: string | null;
  value?: number | null;
}

export interface PortfolioSummary {
  portfolio_value: number;
  invested_amount: number;
  current_value: number;
  overall_pnl: number;
  overall_return_pct: number;
  today_pnl: number;
  today_return_pct: number;
  cash: number;
  total_holdings: number;
  winning_stocks: number;
  losing_stocks: number;
  average_cagr: number | null;
  sector_allocation: AllocationSlice[];
  industry_allocation: AllocationSlice[];
  market_cap_allocation: AllocationSlice[];
  asset_allocation: { name: string; value: number; current_value?: number }[];
  top_gainers: {
    id: string;
    ticker: string | null;
    company_name: string | null;
    pnl: number | null;
    pnl_percent: number | null;
    day_change_percent: number | null;
    current_value: number | null;
    status: string;
  }[];
  top_losers: PortfolioSummary["top_gainers"];
  last_updated: string | null;
}

export interface AppSettings {
  id: string;
  target_gain_pct: number;
  stop_loss_pct: number;
  dip_threshold_pct: number;
  watch_band_pct: number;
  cache_ttl_seconds: number;
  theme: string;
  currency: string;
  decimal_precision: number;
  default_exchange: string;
  cash_balance: number;
}

export interface ImportPreviewRow {
  row: number;
  isin: string | null;
  quantity: number | null;
  avg_buy_price: number | null;
  exchange: string | null;
  notes: string | null;
  sector: string | null;
  ticker: string | null;
  company_name: string | null;
  asset_type: string | null;
  matched: boolean;
  status: string;
  message: string | null;
  duplicate: boolean;
}

export interface ImportPreviewResponse {
  total: number;
  matched: number;
  unmatched: number;
  duplicates: number;
  rows: ImportPreviewRow[];
}

export interface BuyCalcResponse {
  suggested_qty: number;
  new_avg: number;
  breakeven_pct: number;
  investment_required: number;
  total_qty: number;
  total_invested: number;
}

export interface SellCalcResponse {
  sell_qty: number;
  remaining_qty: number;
  proceeds: number;
  cost_basis: number;
  profit: number;
  profit_pct: number;
  tax_estimate: number;
  net_profit: number;
}

export interface WatchlistItem {
  id: string;
  ticker: string;
  isin: string | null;
  company_name: string | null;
  exchange: string;
  notes: string | null;
  alert_buy_price: number | null;
  alert_sell_price: number | null;
  ltp: number | null;
  day_change_percent: number | null;
  day_high: number | null;
  day_low: number | null;
  high_3m: number | null;
  low_3m: number | null;
  high_6m: number | null;
  low_6m: number | null;
  high_1y: number | null;
  low_1y: number | null;
  high_3y: number | null;
  low_3y: number | null;
  high_5y: number | null;
  low_5y: number | null;
  high_all: number | null;
  low_all: number | null;
  recommended_buy_price: number | null;
  recommended_sell_price: number | null;
  alert_buy_triggered?: boolean;
  alert_sell_triggered?: boolean;
}

export interface Watchlist {
  id: string;
  name: string;
  item_count?: number;
  max_items?: number;
  items: WatchlistItem[];
}

export interface Recommendation {
  holding_id: string;
  ticker: string | null;
  company_name: string | null;
  recommended_sell_price: number | null;
  recommended_buy_price: number | null;
  suggested_buy_qty: number | null;
  new_avg_price: number | null;
  new_breakeven_pct: number | null;
  status: string;
  reasoning: string | null;
  extras?: Record<string, unknown> | null;
}

export interface ScreenerResult {
  symbol: string;
  ticker: string;
  exchange: string;
  company?: string | null;
  score: number | null;
  close?: number | null;
  trend?: string | null;
  rsi_14?: number | null;
  return_1m_pct?: number | null;
  return_3m_pct?: number | null;
  suggested_entry_near?: number | null;
  suggested_stop_loss?: number | null;
  suggested_target?: number | null;
  reasons?: string;
  risk_flags?: string;
  error?: string;
}

export interface ScreenerResponse {
  count: number;
  results: ScreenerResult[];
  disclaimer: string;
}

export interface SwingTarget {
  label: string;
  pct: number;
  price: number;
}

export interface SwingCard {
  symbol?: string;
  ticker: string;
  exchange?: string;
  company?: string | null;
  ltp?: number | null;
  bias: "LONG" | "WAIT" | "AVOID" | string;
  setup_score?: number | null;
  action?: string;
  buy_zone_low?: number | null;
  buy_zone_high?: number | null;
  planned_entry?: number | null;
  stop_loss?: number | null;
  stop_pct?: number | null;
  targets?: SwingTarget[];
  hold_days_hint?: string;
  max_hold_days?: number;
  trend?: string | null;
  rsi_14?: number | null;
  return_1m_pct?: number | null;
  reasons?: string[];
  risk_flags?: string[];
  error?: string;
}

export interface SwingDeskResponse {
  count: number;
  style: string;
  take_profit_pcts: number[];
  stop_pct: number;
  max_hold_days: number;
  results: SwingCard[];
  disclaimer: string;
}
