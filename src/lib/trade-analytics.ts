/**
 * Shared trade analytics for Watchlist stock popup, Holdings, and Reports.
 * Default cost basis: quantity-weighted average (FIFO optional).
 */

export type CostBasisMethod = "weighted_average" | "fifo";

export type TradeSource = "broker" | "portal" | "manual";

export type NormalizedTrade = {
  id: string;
  source: TradeSource;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  value: number;
  executedAt: Date | null;
  exchange?: string | null;
  notes?: string | null;
  orderId?: string | null;
  /** Excluded from KPI aggregates (possible duplicate across sources) */
  duplicateSuspect?: boolean;
};

export type LedgerRow = NormalizedTrade & {
  tradeValue: number;
  realizedPnl: number | null;
  runningQty: number;
  runningAvgCost: number | null;
  runningRealizedPnl: number;
};

export type StockTradeKpis = {
  lastBuyPrice: number | null;
  lastSellPrice: number | null;
  buyQty: number;
  buyValue: number;
  avgBuyPrice: number | null;
  buyTradeCount: number;
  sellQty: number;
  sellValue: number;
  avgSellPrice: number | null;
  sellTradeCount: number;
  openQty: number;
  openAvgCost: number | null;
  realizedPnl: number;
  unrealizedPnl: number | null;
  totalPnl: number | null;
  costBasisMethod: CostBasisMethod;
  reconciliationWarnings: string[];
  includedTradeCount: number;
  excludedDuplicateCount: number;
};

export type AiAction = "Buy" | "Add" | "Hold" | "Reduce" | "Sell";

export type AiRecommendation = {
  action: AiAction;
  rationale: string;
  buyLow: number | null;
  buyHigh: number | null;
  sellLow: number | null;
  sellHigh: number | null;
};

function parseDate(raw: string | Date | null | undefined): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Map broker timeline + portal/manual Holdings trades into a normalized list. */
export function normalizeCombinedTrades(input: {
  brokerTimeline?: {
    side: string;
    quantity: number;
    value?: number;
    price: number;
    exchange?: string;
    exchange_order_id?: string;
    executed_at: string;
    realized_pnl?: number | null;
  }[];
  /** Holdings trade_history (portal sells + manual buys) */
  portalTrades?: {
    id: string;
    side?: string;
    quantity: number;
    price: number;
    created_at: string | null;
    exchange?: string;
    notes?: string | null;
    pnl?: number | null;
    source?: string | null;
  }[];
  /** @deprecated use portalTrades */
  portalSells?: {
    id: string;
    side?: string;
    quantity: number;
    price: number;
    created_at: string | null;
    exchange?: string;
    notes?: string | null;
    pnl?: number | null;
    source?: string | null;
  }[];
}): NormalizedTrade[] {
  const out: NormalizedTrade[] = [];

  for (const p of input.brokerTimeline || []) {
    const side = (p.side || "").toUpperCase();
    if (side !== "BUY" && side !== "SELL") continue;
    const qty = Number(p.quantity) || 0;
    const price = Number(p.price) || 0;
    const value = p.value != null ? Number(p.value) : qty * price;
    out.push({
      id: `broker-${p.exchange_order_id || ""}-${p.executed_at}-${side}-${qty}-${price}`,
      source: "broker",
      side,
      quantity: qty,
      price,
      value,
      executedAt: parseDate(p.executed_at),
      exchange: p.exchange,
      orderId: p.exchange_order_id || null,
    });
  }

  const holdingsTrades = input.portalTrades || input.portalSells || [];
  for (const t of holdingsTrades) {
    const side = ((t.side || "SELL") as string).toUpperCase() === "BUY" ? "BUY" : "SELL";
    const qty = Number(t.quantity) || 0;
    const price = Number(t.price) || 0;
    const rawSrc = (t.source || "").toLowerCase();
    const source: TradeSource =
      rawSrc === "manual" || (side === "BUY" && rawSrc !== "portal")
        ? "manual"
        : "portal";
    out.push({
      id: `${source}-${t.id}`,
      source,
      side,
      quantity: qty,
      price,
      value: qty * price,
      executedAt: parseDate(t.created_at),
      exchange: t.exchange,
      notes: t.notes,
    });
  }

  return flagDuplicateSuspects(out);
}

/** Mark Holdings rows that closely match broker trades (possible double-count). */
function flagDuplicateSuspects(trades: NormalizedTrade[]): NormalizedTrade[] {
  const brokerSells = trades.filter((t) => t.source === "broker" && t.side === "SELL");
  const brokerBuys = trades.filter((t) => t.source === "broker" && t.side === "BUY");
  return trades.map((t) => {
    if (t.source === "portal" && t.side === "SELL") {
      const match = brokerSells.find((b) => nearMatch(b, t));
      return match ? { ...t, duplicateSuspect: true } : t;
    }
    if (t.source === "manual" && t.side === "BUY") {
      const match = brokerBuys.find((b) => nearMatch(b, t));
      return match ? { ...t, duplicateSuspect: true } : t;
    }
    return t;
  });
}

function nearMatch(a: NormalizedTrade, b: NormalizedTrade): boolean {
  if (Math.abs(a.quantity - b.quantity) > 0.011) return false;
  if (a.price <= 0) return false;
  if (Math.abs(a.price - b.price) / a.price > 0.02) return false;
  if (!a.executedAt || !b.executedAt) return false;
  const days =
    Math.abs(a.executedAt.getTime() - b.executedAt.getTime()) / (1000 * 60 * 60 * 24);
  return days <= 2;
}

function sortChronological(trades: NormalizedTrade[]): NormalizedTrade[] {
  return [...trades].sort((a, b) => {
    const ta = a.executedAt?.getTime() ?? 0;
    const tb = b.executedAt?.getTime() ?? 0;
    if (ta !== tb) return ta - tb;
    // Buys before sells on same timestamp helps cost basis
    if (a.side !== b.side) return a.side === "BUY" ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Build ledger rows + KPIs from combined trades.
 * Duplicate-suspect portal sells appear in the ledger but are excluded from KPI aggregates.
 */
export function analyzeStockTrades(
  trades: NormalizedTrade[],
  opts?: {
    ltp?: number | null;
    costBasis?: CostBasisMethod;
  }
): { ledger: LedgerRow[]; kpis: StockTradeKpis } {
  const method: CostBasisMethod = opts?.costBasis || "weighted_average";
  const chronological = sortChronological(trades);
  const forKpis = chronological.filter((t) => !t.duplicateSuspect);
  const warnings: string[] = [];
  const dupCount = chronological.length - forKpis.length;
  if (dupCount > 0) {
    warnings.push(
      `${dupCount} portal sell(s) look like duplicates of broker executions and were excluded from KPI totals (still shown in the ledger).`
    );
  }

  const ledger: LedgerRow[] = [];
  let position = 0;
  let avgCost = 0;
  let realizedTotal = 0;
  let buyQty = 0;
  let buyValue = 0;
  let sellQty = 0;
  let sellValue = 0;
  let buyTradeCount = 0;
  let sellTradeCount = 0;
  let lastBuyPrice: number | null = null;
  let lastSellPrice: number | null = null;
  // FIFO lots: { qty, price }[]
  const lots: { qty: number; price: number }[] = [];

  for (const t of chronological) {
    const includeInKpi = !t.duplicateSuspect;
    let realized: number | null = null;
    let runningQty = position;
    let runningAvg: number | null = position > 0 ? avgCost : null;

    if (t.side === "BUY") {
      if (includeInKpi) {
        if (method === "fifo") {
          lots.push({ qty: t.quantity, price: t.price });
          position += t.quantity;
          const invested = lots.reduce((s, l) => s + l.qty * l.price, 0);
          avgCost = position > 0 ? invested / position : 0;
        } else {
          const newPos = position + t.quantity;
          avgCost =
            newPos > 0
              ? position > 0
                ? (position * avgCost + t.value) / newPos
                : t.price
              : 0;
          position = newPos;
        }
        buyQty += t.quantity;
        buyValue += t.value;
        buyTradeCount += 1;
        lastBuyPrice = t.price;
        runningQty = position;
        runningAvg = position > 0 ? avgCost : null;
      }
    } else {
      // SELL
      if (includeInKpi) {
        let sellFrom = Math.min(t.quantity, Math.max(position, 0));
        if (method === "fifo") {
          let remaining = t.quantity;
          let costTaken = 0;
          let qtyTaken = 0;
          while (remaining > 1e-12 && lots.length > 0) {
            const lot = lots[0];
            const take = Math.min(lot.qty, remaining);
            costTaken += take * lot.price;
            qtyTaken += take;
            lot.qty -= take;
            remaining -= take;
            if (lot.qty <= 1e-12) lots.shift();
          }
          sellFrom = qtyTaken;
          realized = sellFrom > 0 ? t.price * sellFrom - costTaken : 0;
          position = lots.reduce((s, l) => s + l.qty, 0);
          const invested = lots.reduce((s, l) => s + l.qty * l.price, 0);
          avgCost = position > 0 ? invested / position : 0;
        } else {
          realized = sellFrom > 0 ? (t.price - avgCost) * sellFrom : 0;
          position -= t.quantity;
          if (position <= 1e-12) {
            position = 0;
            avgCost = 0;
          }
        }
        realizedTotal += realized ?? 0;
        sellQty += t.quantity;
        sellValue += t.value;
        sellTradeCount += 1;
        lastSellPrice = t.price;
        if (t.quantity > sellFrom + 1e-6) {
          warnings.push(
            `Sell of ${t.quantity} on ${t.executedAt?.toLocaleDateString("en-IN") || "unknown date"} exceeds open quantity — check reconciliation.`
          );
        }
        runningQty = position;
        runningAvg = position > 0 ? avgCost : null;
      }
    }

    ledger.push({
      ...t,
      tradeValue: t.value,
      realizedPnl: t.side === "SELL" ? realized : null,
      runningQty: includeInKpi ? runningQty : position,
      runningAvgCost: includeInKpi ? runningAvg : position > 0 ? avgCost : null,
      runningRealizedPnl: realizedTotal,
    });
  }

  // Ledger display: newest first
  const ledgerNewestFirst = [...ledger].reverse();

  const openQty = position;
  const openAvgCost = openQty > 0 ? avgCost : null;
  const ltp = opts?.ltp;
  const unrealizedPnl =
    ltp != null && openQty > 0 && openAvgCost != null
      ? (ltp - openAvgCost) * openQty
      : openQty === 0
        ? 0
        : null;
  const totalPnl =
    unrealizedPnl != null ? realizedTotal + unrealizedPnl : null;

  const kpis: StockTradeKpis = {
    lastBuyPrice,
    lastSellPrice,
    buyQty,
    buyValue,
    avgBuyPrice: buyQty > 0 ? buyValue / buyQty : null,
    buyTradeCount,
    sellQty,
    sellValue,
    avgSellPrice: sellQty > 0 ? sellValue / sellQty : null,
    sellTradeCount,
    openQty,
    openAvgCost,
    realizedPnl: realizedTotal,
    unrealizedPnl,
    totalPnl,
    costBasisMethod: method,
    reconciliationWarnings: [...new Set(warnings)],
    includedTradeCount: forKpis.length,
    excludedDuplicateCount: dupCount,
  };

  return { ledger: ledgerNewestFirst, kpis };
}

export function buildAiRecommendation(input: {
  ltp: number | null | undefined;
  avgBuyPrice: number | null | undefined;
  openQty: number;
  recommendedBuy: number | null | undefined;
  recommendedSell: number | null | undefined;
  historyBuyLow?: number | null;
  historyBuyHigh?: number | null;
  historySellLow?: number | null;
  historySellHigh?: number | null;
}): AiRecommendation {
  const ltp = input.ltp ?? null;
  const avg = input.avgBuyPrice ?? null;
  const recBuy = input.recommendedBuy ?? null;
  const recSell = input.recommendedSell ?? null;

  const buyLow =
    recBuy != null && input.historyBuyLow != null
      ? Math.min(recBuy, input.historyBuyLow)
      : recBuy ?? input.historyBuyLow ?? null;
  const buyHigh =
    recBuy != null && input.historyBuyHigh != null
      ? Math.max(recBuy, input.historyBuyHigh)
      : recBuy ?? input.historyBuyHigh ?? null;
  const sellLow =
    recSell != null && input.historySellLow != null
      ? Math.min(recSell, input.historySellLow)
      : recSell ?? input.historySellLow ?? null;
  const sellHigh =
    recSell != null && input.historySellHigh != null
      ? Math.max(recSell, input.historySellHigh)
      : recSell ?? input.historySellHigh ?? null;

  if (ltp == null) {
    return {
      action: "Hold",
      rationale: "Live LTP is unavailable, so no actionable bias can be formed yet.",
      buyLow,
      buyHigh,
      sellLow,
      sellHigh,
    };
  }

  let action: AiAction = "Hold";
  const parts: string[] = [];

  if (recSell != null && ltp >= recSell) {
    action = "Sell";
    parts.push(`LTP ₹${ltp.toFixed(2)} is at/above the range sell target ₹${recSell.toFixed(2)}.`);
  } else if (avg != null && input.openQty > 0 && ltp >= avg * 1.08 && recSell != null && ltp >= recSell * 0.97) {
    action = "Reduce";
    parts.push(
      `Position is ~${(((ltp - avg) / avg) * 100).toFixed(1)}% above avg cost ₹${avg.toFixed(2)} and near the sell zone.`
    );
  } else if (recBuy != null && ltp <= recBuy) {
    action = input.openQty > 0 ? "Add" : "Buy";
    parts.push(`LTP is at/below the suggested buy zone around ₹${recBuy.toFixed(2)}.`);
  } else if (avg != null && input.openQty > 0 && ltp < avg * 0.97) {
    action = "Add";
    parts.push(
      `Trading below avg buy ₹${avg.toFixed(2)} (${(((ltp - avg) / avg) * 100).toFixed(1)}%); a staged add may average down if thesis holds.`
    );
  } else if (avg != null && input.openQty > 0 && ltp > avg) {
    action = "Hold";
    parts.push(`Above avg cost ₹${avg.toFixed(2)} but not yet at a clear sell trigger.`);
  } else {
    action = "Hold";
    parts.push("Price sits between buy and sell zones without a strong edge signal.");
  }

  if (input.openQty <= 0 && action === "Hold") {
    parts.push("No open quantity from trade history.");
  }

  return {
    action,
    rationale: parts.join(" "),
    buyLow,
    buyHigh,
    sellLow,
    sellHigh,
  };
}

export function filterLedgerRows(
  rows: LedgerRow[],
  filters: {
    type?: "ALL" | "BUY" | "SELL";
    source?: "ALL" | TradeSource;
    from?: string | null; // yyyy-mm-dd
    to?: string | null;
  }
): LedgerRow[] {
  return rows.filter((r) => {
    if (filters.type && filters.type !== "ALL" && r.side !== filters.type) return false;
    if (filters.source && filters.source !== "ALL" && r.source !== filters.source) return false;
    if (filters.from && r.executedAt) {
      const from = new Date(filters.from);
      from.setHours(0, 0, 0, 0);
      if (r.executedAt < from) return false;
    }
    if (filters.to && r.executedAt) {
      const to = new Date(filters.to);
      to.setHours(23, 59, 59, 999);
      if (r.executedAt > to) return false;
    }
    if ((filters.from || filters.to) && !r.executedAt) return false;
    return true;
  });
}

export type LedgerSortKey = "date" | "quantity" | "price" | "value" | "realizedPnl";

export function sortLedgerRows(
  rows: LedgerRow[],
  key: LedgerSortKey,
  dir: "asc" | "desc"
): LedgerRow[] {
  const mul = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    let av = 0;
    let bv = 0;
    switch (key) {
      case "date":
        av = a.executedAt?.getTime() ?? 0;
        bv = b.executedAt?.getTime() ?? 0;
        break;
      case "quantity":
        av = a.quantity;
        bv = b.quantity;
        break;
      case "price":
        av = a.price;
        bv = b.price;
        break;
      case "value":
        av = a.tradeValue;
        bv = b.tradeValue;
        break;
      case "realizedPnl":
        av = a.realizedPnl ?? Number.NEGATIVE_INFINITY;
        bv = b.realizedPnl ?? Number.NEGATIVE_INFINITY;
        break;
    }
    if (av === bv) return 0;
    return av < bv ? -1 * mul : 1 * mul;
  });
}

export function ledgerToCsv(rows: LedgerRow[]): string {
  const headers = [
    "Date",
    "Type",
    "Source",
    "Quantity",
    "Price",
    "Trade Value",
    "Realized P&L",
    "Running Qty",
    "Running Avg Cost",
    "Notes",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    const date = r.executedAt ? r.executedAt.toISOString() : "";
    const cells = [
      date,
      r.side,
      r.source,
      String(r.quantity),
      String(r.price),
      String(r.tradeValue),
      r.realizedPnl != null ? String(r.realizedPnl) : "",
      String(r.runningQty),
      r.runningAvgCost != null ? String(r.runningAvgCost) : "",
      (r.notes || "").replaceAll('"', '""'),
    ];
    lines.push(cells.map((c) => `"${c}"`).join(","));
  }
  return lines.join("\n");
}
