"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, pnlClass, cn } from "@/lib/utils";
import type { Holding } from "@/types";

function signedInr(value: number | null | undefined, decimals = 2): string {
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
  // 1D % vs prior close approximation: current / (current - dayPnl) - 1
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
}: {
  holdings: Holding[];
  loading?: boolean;
}) {
  const totals = useMemo(() => computeHoldingsTotals(holdings), [holdings]);

  return (
    <section className="rounded-2xl border border-border/60 bg-card/60 px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Holdings ({loading ? "…" : totals.count})
            <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
          </p>
          {loading ? (
            <Skeleton className="mt-2 h-9 w-36" />
          ) : (
            <p className="mt-1 font-heading text-3xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatINR(totals.current, 0)}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 border-t border-dashed border-border/70 pt-4 sm:grid-cols-3">
        <div>
          <p className="text-[11px] text-muted-foreground">Invested value</p>
          {loading ? (
            <Skeleton className="mt-1 h-6 w-24" />
          ) : (
            <p className="mt-0.5 text-base font-semibold tabular-nums">
              {formatINR(totals.invested, 0)}
            </p>
          )}
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">1D returns</p>
          {loading ? (
            <Skeleton className="mt-1 h-6 w-28" />
          ) : (
            <p className={cn("mt-0.5 text-base font-semibold tabular-nums", pnlClass(totals.dayPnl))}>
              {signedInr(totals.dayPnl)}
              <span className="ml-1 text-sm font-medium">
                ({Math.abs(totals.dayPct).toFixed(2)}%)
              </span>
            </p>
          )}
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Total returns</p>
          {loading ? (
            <Skeleton className="mt-1 h-6 w-28" />
          ) : (
            <p
              className={cn(
                "mt-0.5 text-base font-semibold tabular-nums",
                pnlClass(totals.totalPnl)
              )}
            >
              {signedInr(totals.totalPnl)}
              <span className="ml-1 text-sm font-medium">
                ({Math.abs(totals.totalPct).toFixed(2)}%)
              </span>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
