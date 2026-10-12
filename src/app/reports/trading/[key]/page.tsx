"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useBrokerInstrument } from "@/hooks/use-broker-trades";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR, formatNumber, pnlClass, cn } from "@/lib/utils";

export default function BrokerTradingInstrumentPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key: rawKey } = use(params);
  const key = decodeURIComponent(rawKey);
  const { data, isLoading, isError, error } = useBrokerInstrument(key);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/reports?tab=import"
          className="inline-flex h-7 items-center gap-1 rounded-2xl px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to import data
        </Link>
      </div>

      <div>
        <h1 className="font-heading text-3xl tracking-tight">
          {data?.symbol || key}
        </h1>
        <p className="text-sm text-muted-foreground">
          {data?.stock_name || "Broker trade history"} · {data?.isin || key}
        </p>
      </div>

      {isLoading && <p className="text-muted-foreground">Loading timeline…</p>}
      {isError && (
        <p className="text-loss">
          {error instanceof Error ? error.message : "Failed to load"}
        </p>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Open qty" value={formatNumber(data.open_qty, 0)} />
            <Metric label="Avg buy" value={formatINR(data.avg_buy_price)} />
            <Metric label="Avg sell" value={formatINR(data.avg_sell_price)} />
            <Metric
              label="Realized P&L"
              value={formatINR(data.realized_pnl, 0)}
              tone={data.realized_pnl}
            />
            <Metric label="Open cost" value={formatINR(data.open_avg_cost)} />
            <Metric label="Open invested" value={formatINR(data.open_invested, 0)} />
            <Metric label="Buy qty" value={formatNumber(data.buy_qty, 0)} />
            <Metric label="Sell qty" value={formatNumber(data.sell_qty, 0)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Suggestions from past trades</CardTitle>
              <p className="text-xs text-muted-foreground">
                {data.recommendations.disclaimer}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.recommendations.suggestions.map((s, i) => (
                <div key={i} className="rounded-xl border border-border/50 bg-muted/20 px-3 py-3">
                  <p className="text-sm font-semibold">
                    {s.label}
                    {s.price != null && (
                      <span className="ml-2 font-normal tabular-nums text-muted-foreground">
                        ~{formatINR(s.price)}
                        {s.low != null && s.high != null
                          ? ` (${formatINR(s.low)}–${formatINR(s.high)})`
                          : ""}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{s.reasoning}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Trade timeline</CardTitle>
            </CardHeader>
            <CardContent className="overflow-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2">When</th>
                    <th className="px-2 py-2">Side</th>
                    <th className="px-2 py-2">Exch</th>
                    <th className="px-2 py-2">Qty</th>
                    <th className="px-2 py-2">Price</th>
                    <th className="px-2 py-2">Pos</th>
                    <th className="px-2 py-2">Avg cost</th>
                    <th className="px-2 py-2">Realized</th>
                  </tr>
                </thead>
                <tbody>
                  {data.timeline.map((p, i) => (
                    <tr key={`${p.exchange_order_id}-${i}`} className="border-t border-border/40">
                      <td className="px-2 py-2 text-xs tabular-nums text-muted-foreground">
                        {new Date(p.executed_at).toLocaleString("en-IN")}
                      </td>
                      <td className="px-2 py-2">
                        <span
                          className={cn(
                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                            p.side === "SELL" ? "bg-loss/15 text-loss" : "bg-gain/15 text-gain"
                          )}
                        >
                          {p.side}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-xs">{p.exchange}</td>
                      <td className="px-2 py-2 tabular-nums">{formatNumber(p.quantity, 0)}</td>
                      <td className="px-2 py-2 tabular-nums">{formatINR(p.price)}</td>
                      <td className="px-2 py-2 tabular-nums">{formatNumber(p.position_after, 0)}</td>
                      <td className="px-2 py-2 tabular-nums">{formatINR(p.avg_cost_after)}</td>
                      <td className={cn("px-2 py-2 tabular-nums", pnlClass(p.realized_pnl))}>
                        {p.realized_pnl != null ? formatINR(p.realized_pnl, 0) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: number | null;
}) {
  return (
    <div className="rounded-xl border border-border/50 bg-card/60 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("font-semibold tabular-nums", tone != null && pnlClass(tone))}>{value}</p>
    </div>
  );
}
