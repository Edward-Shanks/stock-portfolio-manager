"use client";

import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";
import type { PortfolioSummary } from "@/types";

export function KpiCards({
  data,
  loading,
}: {
  data?: PortfolioSummary;
  loading?: boolean;
}) {
  const items = [
    { label: "Portfolio Value", value: formatINR(data?.portfolio_value, 0, true) },
    {
      label: "Today's P&L",
      value: formatINR(data?.today_pnl, 0, true),
      sub: formatPct(data?.today_return_pct),
      tone: data?.today_pnl,
    },
    {
      label: "Overall P&L",
      value: formatINR(data?.overall_pnl, 0, true),
      sub: formatPct(data?.overall_return_pct),
      tone: data?.overall_pnl,
    },
    { label: "Invested Amount", value: formatINR(data?.invested_amount, 0, true) },
    { label: "Current Value", value: formatINR(data?.current_value, 0, true) },
    {
      label: "Overall Return %",
      value: formatPct(data?.overall_return_pct),
      tone: data?.overall_return_pct,
    },
    {
      label: "Today's Return %",
      value: formatPct(data?.today_return_pct),
      tone: data?.today_return_pct,
    },
    { label: "Total Holdings", value: String(data?.total_holdings ?? 0) },
    { label: "Winning Stocks", value: String(data?.winning_stocks ?? 0), tone: 1 },
    { label: "Losing Stocks", value: String(data?.losing_stocks ?? 0), tone: -1 },
    { label: "Cash", value: formatINR(data?.cash, 0, true) },
    {
      label: "Average CAGR",
      value: data?.average_cagr != null ? formatPct(data.average_cagr) : "—",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
      {items.map((item, i) => (
        <motion.div
          key={item.label}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.03, duration: 0.35 }}
        >
          <Card className="overflow-hidden transition-shadow hover:shadow-md hover:shadow-emerald-950/10">
            <CardHeader className="pb-1">
              <CardTitle>{item.label}</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-7 w-20" />
              ) : (
                <p
                  className={cn(
                    "font-sans text-2xl tabular-nums tracking-tight",
                    pnlClass(item.tone)
                  )}
                >
                  {item.value}
                  {item.sub && (
                    <span className="ml-2 text-sm font-sans font-medium">{item.sub}</span>
                  )}
                </p>
              )}
            </CardContent>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}
