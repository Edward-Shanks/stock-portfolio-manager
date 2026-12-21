"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, cn } from "@/lib/utils";
import type { RecommendationFilter } from "@/lib/recommendation-view";

export function RecommendationSummary({
  loading,
  actNow,
  accumulate,
  onWatch,
  capital,
  active,
  onSelect,
}: {
  loading?: boolean;
  actNow: number;
  accumulate: number;
  onWatch: number;
  capital: number;
  active: RecommendationFilter;
  onSelect: (filter: RecommendationFilter) => void;
}) {
  const tiles: { id: RecommendationFilter; label: string; value: string; hint: string }[] = [
    { id: "ACT_NOW", label: "Act Now", value: String(actNow), hint: "Sell now and review" },
    { id: "ACCUMULATE", label: "Accumulate", value: String(accumulate), hint: "Dip-buy signals" },
    { id: "ON_WATCH", label: "On Watch", value: String(onWatch), hint: "Watch and hold" },
    { id: "CAPITAL", label: "Capital Suggested", value: formatINR(capital, 0), hint: "Suggested qty × LTP" },
  ];

  if (loading) {
    return (
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((tile) => {
        const selected = active === tile.id;
        return (
          <button
            key={tile.id}
            type="button"
            aria-pressed={selected}
            aria-label={`${tile.label}: ${tile.value}. ${tile.hint}`}
            onClick={() => onSelect(selected ? "ALL" : tile.id)}
            className={cn(
              "rounded-2xl bg-card/70 px-4 py-3 text-left shadow-sm shadow-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "ring-2 ring-primary" : "hover:bg-accent/40"
            )}
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{tile.label}</p>
            <p className="mt-1 font-heading text-2xl tabular-nums tracking-tight">{tile.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
          </button>
        );
      })}
    </div>
  );
}
