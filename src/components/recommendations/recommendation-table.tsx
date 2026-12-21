"use client";

import type { Holding, Recommendation } from "@/types";
import { STATUS_PILL, extraNumber, statusLabel } from "@/lib/recommendation-view";
import { formatINR, formatNumber, formatPct, pnlClass, cn } from "@/lib/utils";

export function RecommendationTable({
  rows,
  holdingById,
  onOpen,
}: {
  rows: Recommendation[];
  holdingById: Record<string, Holding>;
  onOpen: (holdingId: string) => void;
}) {
  return (
    <div className="hidden overflow-auto rounded-2xl bg-card/70 shadow-sm shadow-black/5 md:block">
      <table className="w-full min-w-[920px] border-collapse text-sm">
        <thead className="sticky top-0 bg-card/95 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 text-left font-semibold">Ticker</th>
            <th className="px-3 py-2.5 text-left font-semibold">Status</th>
            <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
            <th className="px-3 py-2.5 text-right font-semibold">Avg Buy</th>
            <th className="px-3 py-2.5 text-right font-semibold">LTP</th>
            <th className="px-3 py-2.5 text-right font-semibold">Return %</th>
            <th className="px-3 py-2.5 text-right font-semibold">RSI</th>
            <th className="px-3 py-2.5 text-right font-semibold">SMA20</th>
            <th className="px-3 py-2.5 text-left font-semibold">Signal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((rec) => {
            const holding = holdingById[rec.holding_id];
            const rsi = extraNumber(rec, "rsi");
            const sma20 = extraNumber(rec, "sma20");
            return (
              <tr
                key={rec.holding_id}
                tabIndex={0}
                aria-label={`${rec.ticker || "Holding"} details`}
                className="cursor-pointer border-t border-border/30 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => onOpen(rec.holding_id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpen(rec.holding_id);
                  }
                }}
              >
                <td className="px-3 py-2.5">
                  <p className="font-heading text-xs font-semibold">{rec.ticker || "—"}</p>
                  <p className="max-w-[180px] truncate text-[11px] text-muted-foreground">{rec.company_name || "—"}</p>
                </td>
                <td className="px-3 py-2.5">
                  <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_PILL[rec.status])}>
                    {statusLabel(rec.status)}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{holding ? formatNumber(holding.quantity, 0) : "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{holding ? formatINR(holding.avg_buy_price) : "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-blue-500 dark:text-blue-400">{formatINR(holding?.current_price)}</td>
                <td className={cn("px-3 py-2.5 text-right tabular-nums", pnlClass(holding?.pnl_percent))}>
                  {formatPct(holding?.pnl_percent)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{rsi != null ? formatNumber(rsi, 1) : "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{sma20 != null ? formatINR(sma20) : "—"}</td>
                <td className="max-w-[280px] truncate px-3 py-2.5 text-xs text-muted-foreground">{rec.reasoning || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
