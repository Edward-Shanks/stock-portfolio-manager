"use client";

import Link from "next/link";
import type { BrokerInstrumentSummary } from "@/types";
import { formatINR, formatNumber, pnlClass, cn } from "@/lib/utils";

export function InstrumentSummaryTable({
  instruments,
}: {
  instruments: BrokerInstrumentSummary[];
}) {
  if (!instruments.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No broker trades imported yet.
      </p>
    );
  }

  return (
    <div className="overflow-auto rounded-xl border border-border/50">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Symbol</th>
            <th className="px-3 py-2">Open qty</th>
            <th className="px-3 py-2">Avg buy</th>
            <th className="px-3 py-2">Avg sell</th>
            <th className="px-3 py-2">Realized P&amp;L</th>
            <th className="px-3 py-2">Trades</th>
            <th className="px-3 py-2">Match</th>
          </tr>
        </thead>
        <tbody>
          {instruments.map((i) => (
            <tr key={i.instrument_key} className="border-t border-border/40 hover:bg-muted/20">
              <td className="px-3 py-2">
                <Link
                  href={`/reports/trading/${encodeURIComponent(i.instrument_key)}`}
                  className="font-medium text-primary hover:underline"
                >
                  {i.symbol || i.instrument_key}
                </Link>
                <p className="truncate text-[11px] text-muted-foreground">
                  {i.stock_name || i.isin || "—"}
                </p>
              </td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(i.open_qty, 0)}</td>
              <td className="px-3 py-2 tabular-nums">{formatINR(i.avg_buy_price)}</td>
              <td className="px-3 py-2 tabular-nums">{formatINR(i.avg_sell_price)}</td>
              <td className={cn("px-3 py-2 tabular-nums", pnlClass(i.realized_pnl))}>
                {formatINR(i.realized_pnl, 0)}
              </td>
              <td className="px-3 py-2 tabular-nums">{i.trade_count}</td>
              <td className="px-3 py-2 text-xs text-muted-foreground">
                {i.match_method || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
