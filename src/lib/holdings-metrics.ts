import type { Holding, TradeHistory } from "@/types";

export type SectorSlice = {
  name: string;
  value: number;
  pct: number;
  count: number;
};

export function holdingValue(h: Holding): number {
  if (h.current_value != null && !Number.isNaN(Number(h.current_value))) {
    return Number(h.current_value);
  }
  const qty = Number(h.quantity) || 0;
  const ltp = h.current_price;
  if (ltp != null && !Number.isNaN(Number(ltp))) return qty * Number(ltp);
  return 0;
}

export function sectorName(h: Holding): string {
  return (h.sector || "").trim() || "Uncategorized";
}

export function sectorAllocation(holdings: Holding[]): SectorSlice[] {
  const totals = new Map<string, { value: number; count: number }>();
  let sum = 0;
  for (const h of holdings) {
    const name = sectorName(h);
    const value = Math.max(0, holdingValue(h));
    const prev = totals.get(name) || { value: 0, count: 0 };
    totals.set(name, { value: prev.value + value, count: prev.count + 1 });
    sum += value;
  }
  return [...totals.entries()]
    .map(([name, row]) => ({
      name,
      value: row.value,
      count: row.count,
      pct: sum > 0 ? (row.value / sum) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

export const WEIGHT_LOGIC = "Weight = current value ÷ portfolio value";

export function portfolioWeight(h: Holding, totalValue: number): number {
  if (totalValue <= 0) return 0;
  return (holdingValue(h) / totalValue) * 100;
}

export function weightLogicDetail(h: Holding, totalValue: number): string {
  const value = holdingValue(h);
  if (totalValue <= 0) return `${WEIGHT_LOGIC}. Portfolio value is unavailable.`;
  return `${WEIGHT_LOGIC}: ${formatWeightAmount(value)} ÷ ${formatWeightAmount(totalValue)}`;
}

function formatWeightAmount(value: number): string {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

type CashFlow = { date: Date; amount: number };

function xnpv(rate: number, flows: CashFlow[], origin: Date): number {
  return flows.reduce((sum, flow) => {
    const years = (flow.date.getTime() - origin.getTime()) / (365.25 * 24 * 3600 * 1000);
    return sum + flow.amount / Math.pow(1 + rate, years);
  }, 0);
}

function solveXirr(flows: CashFlow[]): number | null {
  if (flows.length < 2) return null;
  const hasNeg = flows.some((f) => f.amount < 0);
  const hasPos = flows.some((f) => f.amount > 0);
  if (!hasNeg || !hasPos) return null;

  flows.sort((a, b) => a.date.getTime() - b.date.getTime());
  const origin = flows[0].date;
  let low = -0.999999999;
  let high = 100;
  let lowVal = xnpv(low, flows, origin);
  const highVal = xnpv(high, flows, origin);
  if (!Number.isFinite(lowVal) || !Number.isFinite(highVal) || lowVal * highVal > 0) return null;

  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    const midVal = xnpv(mid, flows, origin);
    if (!Number.isFinite(midVal)) return null;
    if (Math.abs(midVal) < 1e-6) return mid * 100;
    if (lowVal * midVal <= 0) {
      high = mid;
    } else {
      low = mid;
      lowVal = midVal;
    }
  }
  return ((low + high) / 2) * 100;
}

/**
 * Money-weighted return for the open book.
 * Uses dated buys/sells when the ledger covers current invested capital;
 * otherwise uses each holding's created date and cost, marked to current value.
 */
export function portfolioXirr(trades: TradeHistory[], holdings: Holding[]): number | null {
  const openTickers = new Set(
    holdings.map((h) => (h.ticker || "").trim().toUpperCase()).filter(Boolean)
  );
  const datedTickers = new Set(
    trades
      .map((trade) => (trade.ticker || "").trim().toUpperCase())
      .filter((ticker) => openTickers.has(ticker))
  );
  const tradeFlows: CashFlow[] = [];
  for (const trade of trades) {
    const ticker = (trade.ticker || "").trim().toUpperCase();
    if (!datedTickers.has(ticker) || !trade.created_at) continue;
    const date = new Date(trade.created_at);
    if (Number.isNaN(date.getTime())) continue;
    const qty = Number(trade.quantity) || 0;
    const price = Number(trade.price) || 0;
    const side = (trade.side || "").toUpperCase();
    if (side === "BUY") tradeFlows.push({ date, amount: -(qty * price) });
    else if (side === "SELL") {
      const proceeds = trade.proceeds != null ? Number(trade.proceeds) : qty * price;
      tradeFlows.push({ date, amount: proceeds });
    }
  }
  const datedValue = holdings
    .filter((h) => datedTickers.has((h.ticker || "").trim().toUpperCase()))
    .reduce((sum, h) => sum + holdingValue(h), 0);
  if (!tradeFlows.length || datedValue <= 0) return null;
  tradeFlows.push({ date: new Date(), amount: datedValue });
  return solveXirr(tradeFlows);
}
