"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TickerSparkline } from "@/components/trade-lab/ticker-sparkline";
import { planLevels } from "@/lib/trade-lab";
import { formatINR, formatNumber } from "@/lib/utils";
import type { ScreenerResult, SwingCard } from "@/types";

export function ResultsTable({
  rows,
  swingByTicker,
  loading,
  onPlan,
  onUseExamples,
}: {
  rows: ScreenerResult[];
  swingByTicker: Record<string, SwingCard>;
  loading: boolean;
  onPlan: (row: ScreenerResult) => void;
  onUseExamples: () => void;
}) {
  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Screening">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-12 rounded-xl" />
        ))}
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div className="rounded-2xl bg-card/70 px-6 py-10 text-center shadow-sm shadow-black/5">
        <p className="font-heading text-base font-semibold">No candidates yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Run a screen, or start with these example tickers.</p>
        <button
          type="button"
          onClick={onUseExamples}
          className="mt-4 rounded-2xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Use RELIANCE, TCS, INFY, HDFCBANK, ITC
        </button>
      </div>
    );
  }

  const maxScore = Math.max(1, ...rows.map((row) => Math.abs(row.score ?? 0)));

  return (
    <div className="overflow-x-auto rounded-2xl bg-card/70 shadow-sm shadow-black/5">
      <table className="w-full min-w-[920px] text-left text-sm">
        <thead className="border-b border-border/50 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Rank</th>
            <th className="px-3 py-2">Ticker</th>
            <th className="px-3 py-2">Score</th>
            <th className="px-3 py-2">RSI</th>
            <th className="px-3 py-2">Entry / Stop / Target</th>
            <th className="px-3 py-2">30-day</th>
            <th className="sticky right-0 bg-card px-3 py-2">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const levels = planLevels(row, swingByTicker[row.ticker]);
            const scoreWidth = Math.min(100, (Math.max(row.score ?? 0, 0) / maxScore) * 100);
            return (
              <tr key={`${row.ticker}-${index}`} className="border-b border-border/40 align-middle">
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{index + 1}</td>
                <td className="px-3 py-2">
                  <Link href={`/stock/${encodeURIComponent(row.ticker)}`} className="font-medium hover:underline">
                    {row.ticker}
                  </Link>
                  <p className="text-[11px] text-muted-foreground">{row.company || "—"}</p>
                  {row.error && <p className="text-[11px] text-muted-foreground">{row.error}</p>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 tabular-nums">{row.score ?? "—"}</span>
                    <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${scoreWidth}%` }} />
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <span className="rounded-full border border-border/70 px-2 py-0.5 text-xs tabular-nums">{formatNumber(row.rsi_14, 1)}</span>
                </td>
                <td className="px-3 py-2 text-xs tabular-nums">
                  <span>{formatINR(levels.entry)}</span>
                  <span className="text-muted-foreground"> / </span>
                  <span>{formatINR(levels.stop)}</span>
                  <span className="text-muted-foreground"> / </span>
                  <span>{formatINR(levels.target)}</span>
                </td>
                <td className="px-3 py-2">
                  <TickerSparkline ticker={row.ticker} />
                </td>
                <td className="sticky right-0 bg-card px-3 py-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => onPlan(row)} disabled={!!row.error}>
                    Plan setup
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
