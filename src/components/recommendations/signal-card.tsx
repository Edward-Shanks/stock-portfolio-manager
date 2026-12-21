"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PriceBand } from "@/components/recommendations/price-band";
import {
  STATUS_PILL,
  STATUS_STRIPE,
  extraNumber,
  statusLabel,
} from "@/lib/recommendation-view";
import { isPennyHolding, loadBucketPrefs, suggestedBucket } from "@/lib/watchlist-bucket-pref";
import { formatINR, formatNumber, formatPct, pnlClass, cn } from "@/lib/utils";
import type { Holding, Recommendation, Watchlist } from "@/types";

export async function addRecommendationToWatchlist(rec: Recommendation, holding?: Holding) {
  const ticker = rec.ticker || "";
  if (!ticker) {
    toast.error("This holding has no ticker");
    return;
  }
  try {
    const lists = await api.get<Watchlist[]>("/watchlist");
    const bucket = suggestedBucket(
      ticker,
      isPennyHolding(holding?.current_price, holding?.avg_buy_price),
      lists.map((list) => list.name),
      loadBucketPrefs()
    );
    const res = await api.post<{ added: number; skipped: { reason: string; bucket: string }[] }>(
      "/watchlist/bulk-add",
      { items: [{ ticker, bucket }] }
    );
    if (res.added) toast.success(`${ticker} added to ${bucket}`);
    else toast.message(`${ticker} already in ${res.skipped[0]?.bucket || "watchlist"}`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Could not add to watchlist");
  }
}

export function SignalCard({
  rec,
  holding,
  onOpen,
}: {
  rec: Recommendation;
  holding?: Holding;
  onOpen: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const rsi = extraNumber(rec, "rsi");
  const sma20 = extraNumber(rec, "sma20");
  const chartHref = rec.ticker
    ? `/stock/${encodeURIComponent(rec.ticker)}?exchange=${encodeURIComponent(holding?.exchange || "NSE")}`
    : null;

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };

  const stop = (event: MouseEvent) => event.stopPropagation();

  return (
    <article
      tabIndex={0}
      aria-label={`${rec.ticker || "Holding"} ${statusLabel(rec.status)} recommendation`}
      onClick={onOpen}
      onKeyDown={onKey}
      className="relative flex min-h-[292px] cursor-pointer flex-col overflow-hidden rounded-r-2xl rounded-l-none bg-card/70 shadow-sm shadow-black/5 transition-colors hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={cn("absolute inset-y-0 left-0 w-[3px]", STATUS_STRIPE[rec.status] || "bg-zinc-400")} />
      <div className="flex flex-1 flex-col gap-3 p-4 pl-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-heading text-base font-semibold leading-tight">{rec.ticker || "—"}</p>
            <p className="truncate text-xs text-muted-foreground">{rec.company_name || "—"}</p>
          </div>
          <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_PILL[rec.status] || STATUS_PILL.UNAVAILABLE)}>
            {statusLabel(rec.status)}
          </span>
        </div>

        <div>
          <p className={cn("text-sm leading-5 text-muted-foreground", !expanded && "line-clamp-2 min-h-10")}>
            {rec.reasoning || "No reasoning recorded."}
          </p>
          {(rec.reasoning || "").length > 110 && (
            <button
              type="button"
              className="mt-1 text-xs font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={(event) => {
                stop(event);
                setExpanded((value) => !value);
              }}
            >
              {expanded ? "Show less" : "Expand"}
            </button>
          )}
        </div>

        <PriceBand buy={rec.recommended_buy_price} ltp={holding?.current_price ?? null} sell={rec.recommended_sell_price} />

        <div className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs">
          <Metric label="Qty" value={holding ? formatNumber(holding.quantity, 0) : "—"} />
          <Metric label="Avg Buy" value={holding ? formatINR(holding.avg_buy_price) : "—"} />
          <Metric label="LTP" value={formatINR(holding?.current_price)} className="text-blue-500 dark:text-blue-400" />
          <Metric label="Return %" value={formatPct(holding?.pnl_percent)} className={pnlClass(holding?.pnl_percent)} />
          <Metric label="RSI" value={rsi != null ? formatNumber(rsi, 1) : "—"} />
          <Metric label="SMA20" value={sma20 != null ? formatINR(sma20) : "—"} />
        </div>

        {rec.status === "ACCUMULATE" && rec.suggested_buy_qty != null && (
          <p className="text-xs font-medium tabular-nums">
            Buy ~{formatNumber(rec.suggested_buy_qty, 0)} shares · new avg {formatINR(rec.new_avg_price)}
          </p>
        )}

        <div className="mt-auto flex flex-wrap gap-2" onClick={stop} onKeyDown={(event) => event.stopPropagation()}>
          <Button type="button" size="sm" variant="outline" onClick={onOpen}>
            View details
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => addRecommendationToWatchlist(rec, holding)}>
            Add to watchlist
          </Button>
          {chartHref ? (
            <Link
              href={chartHref}
              className="inline-flex h-7 items-center rounded-2xl px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open chart
            </Link>
          ) : (
            <Button type="button" size="sm" variant="ghost" disabled>
              Open chart
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function Metric({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <p className="whitespace-nowrap text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("whitespace-nowrap font-medium tabular-nums", className)}>{value}</p>
    </div>
  );
}
