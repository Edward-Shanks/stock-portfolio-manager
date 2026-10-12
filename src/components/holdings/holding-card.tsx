"use client";

import { motion } from "framer-motion";
import type { Holding } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { BrokerHistoryLink } from "@/components/broker-trades/broker-history-link";
import { formatINR, formatPct, formatNumber, pnlClass, cn } from "@/lib/utils";

export function HoldingCard({ holding, index = 0 }: { holding: Holding; index?: number }) {
  const tone =
    holding.status === "SELL_NOW"
      ? "border-loss/40"
      : holding.status === "ACCUMULATE"
        ? "border-gain/40"
        : holding.status === "WATCH"
          ? "border-amber-500/40"
          : "border-border/60";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.4) }}
      whileHover={{ y: -4 }}
    >
      <Card className={cn("h-full transition-shadow hover:shadow-xl hover:shadow-black/20", tone)}>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-heading text-xl tracking-tight">
                {holding.ticker || "—"}
              </p>
              <p className="line-clamp-1 text-sm text-muted-foreground">
                {holding.company_name || "Unknown company"}
              </p>
              <p className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                {holding.sector || "Uncategorized"} · {holding.exchange} · {holding.asset_type}
              </p>
              <div className="mt-1">
                <BrokerHistoryLink isin={holding.isin} symbol={holding.ticker} />
              </div>
            </div>
            <StatusBadge status={holding.status} />
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <Metric label="Qty" value={formatNumber(holding.quantity, 0)} />
            <Metric label="Avg Buy" value={formatINR(holding.avg_buy_price)} />
            <Metric label="LTP" value={formatINR(holding.current_price)} />
            <Metric label="Invested" value={formatINR(holding.invested, 0)} />
            <Metric label="Value" value={formatINR(holding.current_value, 0)} />
            <Metric
              label="Overall P&L"
              value={`${formatINR(holding.pnl, 0)} (${formatPct(holding.pnl_percent)})`}
              className={pnlClass(holding.pnl)}
            />
            <Metric
              label="Today"
              value={formatPct(holding.day_change_percent)}
              className={pnlClass(holding.day_change_percent)}
            />
            <Metric label="Target Sell" value={formatINR(holding.recommended_sell)} />
            <Metric label="Target Buy" value={formatINR(holding.recommended_buy)} />
            <Metric
              label="Suggested Qty"
              value={holding.suggested_buy_qty != null ? formatNumber(holding.suggested_buy_qty, 0) : "—"}
            />
          </div>

          {holding.reasoning && (
            <p className="rounded-xl bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              {holding.reasoning}
            </p>
          )}
          {holding.notes && (
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Notes:</span> {holding.notes}
            </p>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function Metric({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("font-medium tabular-nums", className)}>{value}</p>
    </div>
  );
}
