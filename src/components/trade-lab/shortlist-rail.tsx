"use client";

import { Button } from "@/components/ui/button";
import { formatINR, formatNumber } from "@/lib/utils";
import type { ScreenerResult } from "@/types";

export function ShortlistRail({
  rows,
  onPlan,
}: {
  rows: ScreenerResult[];
  onPlan: (row: ScreenerResult) => void;
}) {
  return (
    <aside className="rounded-2xl bg-card/70 p-3 shadow-sm shadow-black/5" aria-label="Current shortlist">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-heading text-sm font-semibold">Shortlist</h2>
        <span className="text-xs tabular-nums text-muted-foreground">{rows.length}</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Run a screen to pin candidates here.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row, index) => (
            <li key={row.ticker} className="rounded-xl bg-muted/30 px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    <span className="mr-1 tabular-nums text-muted-foreground">{index + 1}</span>
                    {row.ticker}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">{row.company || "—"}</p>
                </div>
                <span className="text-xs tabular-nums">{row.score ?? "—"}</span>
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                RSI {formatNumber(row.rsi_14, 1)} · {formatINR(row.close)}
              </p>
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => onPlan(row)} disabled={!!row.error}>
                Plan setup
              </Button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
