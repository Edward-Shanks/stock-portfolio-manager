"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { BrokerHistoryLink } from "@/components/broker-trades/broker-history-link";
import { formatINR, cn } from "@/lib/utils";
import {
  isPennyHolding,
  loadBucketPrefs,
  suggestedBucket,
} from "@/lib/watchlist-bucket-pref";
import type { Holding, Watchlist } from "@/types";

type AnalystChart = {
  chart?: { date: string; close: number }[];
};

export function HoldingDetailPanel({ holding }: { holding: Holding }) {
  const ticker = holding.ticker || "";
  const chart = useQuery({
    queryKey: ["holding-sparkline", ticker, holding.exchange],
    queryFn: () =>
      api.get<AnalystChart>(
        `/research/analyst/${encodeURIComponent(ticker)}?exchange=${encodeURIComponent(holding.exchange || "NSE")}`
      ),
    enabled: !!ticker,
    staleTime: 5 * 60_000,
    retry: 0,
  });

  const points = (chart.data?.chart || []).slice(-30).map((p) => ({ close: p.close }));
  const invested = Number(holding.invested) || 0;
  const current = Number(holding.current_value) || 0;
  const maxBar = Math.max(invested, current, 1);

  const addToWatchlist = async () => {
    if (!ticker) {
      toast.error("This holding has no ticker");
      return;
    }
    try {
      const lists = await api.get<Watchlist[]>("/watchlist");
      const bucket = suggestedBucket(
        ticker,
        isPennyHolding(holding.current_price, holding.avg_buy_price),
        lists.map((l) => l.name),
        loadBucketPrefs()
      );
      const res = await api.post<{ added: number; skipped: { reason: string; bucket: string }[] }>(
        "/watchlist/bulk-add",
        { items: [{ ticker, bucket }] }
      );
      if (res.added) toast.success(`${ticker} added to ${bucket}`);
      else toast.message(`${ticker} already in ${res.skipped[0]?.bucket || "watchlist"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add to watchlist");
    }
  };

  return (
    <div className="grid gap-4 px-4 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">30-day price</p>
        <div className="mt-1 h-16">
          {chart.isLoading ? (
            <p className="text-xs text-muted-foreground">Loading sparkline…</p>
          ) : points.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points}>
                <Area
                  type="monotone"
                  dataKey="close"
                  stroke="var(--primary)"
                  fill="var(--primary)"
                  fillOpacity={0.15}
                  strokeWidth={1.5}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-muted-foreground">Price history unavailable</p>
          )}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Cost vs value</p>
        <Bar label="Invested" value={invested} max={maxBar} />
        <Bar label="Current" value={current} max={maxBar} accent />
        {holding.notes ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Notes: </span>
            {holding.notes}
          </p>
        ) : null}
        <BrokerHistoryLink isin={holding.isin} symbol={holding.ticker} />
      </div>
      <div className="flex flex-wrap items-start gap-2 md:flex-col">
        <Button type="button" size="sm" variant="outline" onClick={() => void addToWatchlist()}>
          Add to watchlist
        </Button>
        <Link
          href="/recommendations"
          className="inline-flex h-7 items-center rounded-2xl border border-border px-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View recommendations
        </Link>
        {ticker ? (
          <Link
            href={`/stock/${encodeURIComponent(ticker)}`}
            className="inline-flex h-7 items-center rounded-2xl border border-border px-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open report
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function Bar({
  label,
  value,
  max,
  accent,
}: {
  label: string;
  value: number;
  max: number;
  accent?: boolean;
}) {
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">{formatINR(value, 0)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", accent ? "bg-primary" : "bg-muted-foreground/50")}
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
    </div>
  );
}
