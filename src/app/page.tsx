"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Upload } from "lucide-react";
import { usePortfolioSummary, useHoldings } from "@/hooks/use-portfolio";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { AllocationCharts } from "@/components/charts/allocation-charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR, formatPct, pnlClass, formatMarketCap } from "@/lib/utils";

export default function OverviewPage() {
  const { data, isLoading, isError } = usePortfolioSummary();
  const holdings = useHoldings();

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-3"
      >
        <div>
          <h1 className="font-heading text-3xl tracking-tight md:text-4xl">Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Portfolio pulse, Yahoo-backed sector / industry / market-cap mix, and top movers
          </p>
        </div>
        {(!holdings.data || holdings.data.length === 0) && (
          <Link
            href="/reports?tab=import"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-2xl bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/80"
          >
            <Upload className="h-4 w-4" /> Import Holdings
          </Link>
        )}
      </motion.div>

      {isError && (
        <Card className="border-amber-500/40">
          <CardContent className="p-4 text-sm text-amber-400">
            Backend unreachable. Start FastAPI (`npm run backend`, port from .env).
          </CardContent>
        </Card>
      )}

      <KpiCards data={data} loading={isLoading} />
      <AllocationCharts data={data} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Movers title="Top Gainers" rows={data?.top_gainers || []} />
        <Movers title="Top Losers" rows={data?.top_losers || []} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Investment Distribution</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(holdings.data || []).length === 0 && (
            <p className="text-sm text-muted-foreground">No holdings yet</p>
          )}
          {(holdings.data || [])
            .slice()
            .sort((a, b) => (b.current_value || 0) - (a.current_value || 0))
            .slice(0, 12)
            .map((h) => {
              const total = data?.current_value || 1;
              const pct = ((h.current_value || 0) / total) * 100;
              return (
                <div key={h.id} className="space-y-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium">{h.ticker}</span>
                      {(h.sector || h.industry) && (
                        <p className="truncate text-xs text-muted-foreground">
                          {[h.sector, h.industry].filter(Boolean).join(" · ")}
                          {h.market_cap != null ? ` · ${formatMarketCap(h.market_cap)}` : ""}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatINR(h.current_value, 0)} · {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(pct, 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
        </CardContent>
      </Card>
    </div>
  );
}

function Movers({
  title,
  rows,
}: {
  title: string;
  rows: {
    ticker: string | null;
    pnl_percent: number | null;
    status: string;
    current_value: number | null;
  }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">No data yet</p>
        )}
        {rows.map((r, i) => (
          <div
            key={`${r.ticker}-${i}`}
            className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2"
          >
            <div>
              <p className="font-medium">{r.ticker || "—"}</p>
              <p className="text-xs text-muted-foreground">{formatINR(r.current_value, 0)}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`tabular-nums text-sm font-semibold ${pnlClass(r.pnl_percent)}`}>
                {formatPct(r.pnl_percent)}
              </span>
              <StatusBadge status={r.status} />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
