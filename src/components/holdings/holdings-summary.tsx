"use client";

import { useMemo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ValueFlash } from "@/components/holdings/value-flash";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";
import type { Holding } from "@/types";

function signedInr(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const abs = formatINR(Math.abs(value), decimals);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

/** Derive portfolio totals from holdings rows: LTP×qty, avg×qty, and returns. */
export function computeHoldingsTotals(holdings: Holding[]) {
  let invested = 0;
  let current = 0;
  let dayPnl = 0;

  for (const h of holdings) {
    const qty = Number(h.quantity) || 0;
    const avg = Number(h.avg_buy_price) || 0;
    invested += qty * avg;

    const ltp = h.current_price;
    if (ltp != null && !Number.isNaN(Number(ltp))) {
      current += qty * Number(ltp);
    }

    if (h.day_change != null && !Number.isNaN(Number(h.day_change))) {
      dayPnl += Number(h.day_change) * qty;
    }
  }

  const totalPnl = current - invested;
  const totalPct = invested > 0 ? (totalPnl / invested) * 100 : 0;
  const prior = current - dayPnl;
  const dayPct = prior > 0 ? (dayPnl / prior) * 100 : 0;

  return {
    count: holdings.length,
    invested,
    current,
    dayPnl,
    dayPct,
    totalPnl,
    totalPct,
  };
}

export function HoldingsSummary({
  holdings,
  loading,
  xirr,
  xirrLoading,
  compact,
}: {
  holdings: Holding[];
  loading?: boolean;
  xirr?: number | null;
  xirrLoading?: boolean;
  compact?: boolean;
}) {
  const totals = useMemo(() => computeHoldingsTotals(holdings), [holdings]);
  const sectors = useMemo(() => {
    const names = new Set(holdings.map((h) => (h.sector || "").trim() || "Uncategorized"));
    return names.size;
  }, [holdings]);

  if (compact) {
    return (
      <div className="sticky top-0 z-40 -mx-4 mb-2 border-b border-border/40 bg-background px-4 py-2 shadow-sm lg:-mx-6 lg:px-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-muted-foreground">Total P&L</p>
          {loading ? (
            <Skeleton className="h-5 w-32" />
          ) : (
            <ValueFlash value={totals.totalPnl} className={cn("text-sm font-semibold tabular-nums", pnlClass(totals.totalPnl))}>
              {signedInr(totals.totalPnl)} · {formatPct(totals.totalPct)}
            </ValueFlash>
          )}
        </div>
      </div>
    );
  }

  const cards = [
    { label: "Invested", value: formatINR(totals.invested, 0), tone: null as number | null, raw: totals.invested },
    { label: "Current Value", value: formatINR(totals.current, 0), tone: null, raw: totals.current },
    {
      label: "Unrealised P&L",
      value: `${signedInr(totals.totalPnl)} · ${formatPct(totals.totalPct)}`,
      tone: totals.totalPnl,
      raw: totals.totalPnl,
    },
    {
      label: "Day Change",
      value: `${signedInr(totals.dayPnl)} · ${formatPct(totals.dayPct)}`,
      tone: totals.dayPnl,
      raw: totals.dayPnl,
    },
  ];

  return (
    <section className="space-y-2">
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl bg-card/80 px-4 py-3 shadow-sm shadow-black/5"
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {card.label}
            </p>
            {loading ? (
              <Skeleton className="mt-2 h-7 w-28" />
            ) : (
              <ValueFlash
                value={card.raw}
                className={cn(
                  "mt-1 block font-heading text-lg font-semibold tabular-nums tracking-tight",
                  card.tone != null && pnlClass(card.tone)
                )}
              >
                {card.value}
              </ValueFlash>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-xs text-muted-foreground">
        <p>
          XIRR{" "}
          <span className={cn("font-medium tabular-nums", xirr != null && pnlClass(xirr))}>
            {xirrLoading ? "…" : xirr == null ? "—" : formatPct(xirr, 1)}
          </span>
        </p>
        <p>
          Holdings{" "}
          <span className="font-medium tabular-nums text-foreground">
            {loading ? "…" : totals.count}
          </span>
        </p>
        <p>
          Sectors{" "}
          <span className="font-medium tabular-nums text-foreground">
            {loading ? "…" : sectors}
          </span>
        </p>
      </div>
    </section>
  );
}
