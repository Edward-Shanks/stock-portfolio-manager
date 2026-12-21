import type { Holding, Recommendation } from "@/types";

export type RecommendationFilter =
  | "ALL"
  | "ACT_NOW"
  | "ON_WATCH"
  | "CAPITAL"
  | "SELL_NOW"
  | "REVIEW"
  | "ACCUMULATE"
  | "HOLD"
  | "WATCH"
  | "AVOID_ADDING"
  | "UNAVAILABLE";

export type RecommendationSortField =
  | "company_name"
  | "quantity"
  | "avg_buy_price"
  | "current_price"
  | "invested"
  | "pnl"
  | "pnl_percent"
  | "rsi";

export type RecommendationViewMode = "cards" | "table";

export const STATUS_ORDER = [
  "SELL_NOW",
  "REVIEW",
  "ACCUMULATE",
  "AVOID_ADDING",
  "WATCH",
  "HOLD",
  "UNAVAILABLE",
] as const;

export const STATUS_SEVERITY: Record<string, number> = {
  SELL_NOW: 0,
  REVIEW: 1,
  AVOID_ADDING: 2,
  ACCUMULATE: 3,
  WATCH: 4,
  HOLD: 5,
  UNAVAILABLE: 6,
};

export const STATUS_LABEL: Record<string, string> = {
  SELL_NOW: "Sell Now",
  REVIEW: "Review",
  ACCUMULATE: "Accumulate",
  HOLD: "Hold",
  WATCH: "Watch",
  AVOID_ADDING: "Avoid Adding",
  UNAVAILABLE: "Unavailable",
};

export const STATUS_STRIPE: Record<string, string> = {
  SELL_NOW: "bg-red-500",
  REVIEW: "bg-amber-500",
  ACCUMULATE: "bg-emerald-500",
  HOLD: "bg-blue-500",
  WATCH: "bg-slate-400",
  AVOID_ADDING: "bg-orange-500",
  UNAVAILABLE: "bg-zinc-400",
};

export const STATUS_PILL: Record<string, string> = {
  SELL_NOW: "border-red-500/30 bg-red-500/15 text-red-600 dark:text-red-400",
  REVIEW: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-400",
  ACCUMULATE: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  HOLD: "border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-400",
  WATCH: "border-slate-400/40 bg-slate-500/15 text-slate-600 dark:text-slate-300",
  AVOID_ADDING: "border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-400",
  UNAVAILABLE: "border-zinc-400/40 bg-zinc-500/15 text-zinc-600 dark:text-zinc-300",
};

export const CHIP_FILTERS: { id: RecommendationFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "SELL_NOW", label: "Sell" },
  { id: "REVIEW", label: "Review" },
  { id: "ACCUMULATE", label: "Accumulate" },
  { id: "HOLD", label: "Hold" },
  { id: "WATCH", label: "Watch" },
  { id: "AVOID_ADDING", label: "Avoid" },
];

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] || status;
}

export function sectorOf(holding?: Holding): string {
  return (holding?.sector || "").trim() || "Uncategorized";
}

export function extraNumber(rec: Recommendation, key: string): number | null {
  const value = rec.extras?.[key];
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function extraFlag(rec: Recommendation, key: string): boolean {
  return rec.extras?.[key] === true;
}

export function suggestedCapital(rec: Recommendation, holding?: Holding): number {
  const qty = Number(rec.suggested_buy_qty);
  const ltp = holding?.current_price;
  if (!Number.isFinite(qty) || qty <= 0 || ltp == null || !Number.isFinite(Number(ltp))) return 0;
  return qty * Number(ltp);
}

export function matchesFilter(rec: Recommendation, holding: Holding | undefined, filter: RecommendationFilter): boolean {
  if (filter === "ALL") return true;
  if (filter === "ACT_NOW") return rec.status === "SELL_NOW" || rec.status === "REVIEW";
  if (filter === "ON_WATCH") return rec.status === "WATCH" || rec.status === "HOLD";
  if (filter === "CAPITAL") return suggestedCapital(rec, holding) > 0;
  return rec.status === filter;
}

export function filterLabel(filter: RecommendationFilter): string {
  if (filter === "ACT_NOW") return "Act Now";
  if (filter === "ON_WATCH") return "On Watch";
  if (filter === "CAPITAL") return "Capital suggested";
  if (filter === "ALL") return "All";
  return statusLabel(filter);
}

export function sortValue(
  rec: Recommendation,
  holding: Holding | undefined,
  field: RecommendationSortField
): string | number {
  switch (field) {
    case "company_name":
      return (rec.company_name || rec.ticker || "").toLowerCase();
    case "quantity":
      return holding?.quantity ?? 0;
    case "avg_buy_price":
      return holding?.avg_buy_price ?? 0;
    case "current_price":
      return holding?.current_price ?? 0;
    case "invested":
      return holding?.invested ?? 0;
    case "pnl":
      return holding?.pnl ?? 0;
    case "pnl_percent":
      return holding?.pnl_percent ?? 0;
    case "rsi":
      return extraNumber(rec, "rsi") ?? -1;
  }
}

export function ruleTriggers(rec: Recommendation, holding?: Holding): string[] {
  const triggers: string[] = [];
  const ltp = holding?.current_price ?? null;
  const rsi = extraNumber(rec, "rsi");
  const sma20 = extraNumber(rec, "sma20");
  const stop = extraNumber(rec, "stop_price");
  const target = extraNumber(rec, "target_price") ?? rec.recommended_sell_price;
  const pnl = extraNumber(rec, "pnl_pct") ?? holding?.pnl_percent ?? null;

  triggers.push(`${statusLabel(rec.status)} signal`);
  if (holding?.needs_confirmation) triggers.push("Holding flagged for confirmation");
  if (pnl != null) triggers.push(`Return ${pnl > 0 ? "+" : ""}${pnl.toFixed(2)}% versus average buy`);
  if (stop != null && ltp != null) {
    triggers.push(ltp <= stop ? `LTP is at or below stop-loss ${stop.toFixed(2)}` : `Stop-loss sits at ${stop.toFixed(2)}`);
  }
  if (target != null && ltp != null) {
    triggers.push(ltp >= target ? `LTP has reached the sell level ${target.toFixed(2)}` : `Sell level sits at ${target.toFixed(2)}`);
  }
  if (rec.recommended_buy_price != null && ltp != null) {
    triggers.push(
      ltp <= rec.recommended_buy_price
        ? `LTP is inside the buy zone at ${rec.recommended_buy_price.toFixed(2)}`
        : `Buy level sits at ${rec.recommended_buy_price.toFixed(2)}`
    );
  }
  if (extraFlag(rec, "near_resistance")) triggers.push("Price is near the 52-week high band");
  if (extraFlag(rec, "near_support")) triggers.push("Price is near the 52-week low band");
  if (rsi != null) {
    if (rsi >= 70) triggers.push(`RSI ${rsi.toFixed(1)} is overbought`);
    else if (rsi <= 30) triggers.push(`RSI ${rsi.toFixed(1)} is oversold`);
    else triggers.push(`RSI ${rsi.toFixed(1)}`);
  }
  if (sma20 != null && ltp != null) {
    triggers.push(ltp >= sma20 ? `Trading above SMA20 ${sma20.toFixed(2)}` : `Trading below SMA20 ${sma20.toFixed(2)}`);
  }
  return triggers;
}
