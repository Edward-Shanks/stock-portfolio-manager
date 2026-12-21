"use client";

import { Button } from "@/components/ui/button";
import { BUILTIN_BUCKETS, type SavedPreset } from "@/lib/trade-lab";
import { cn } from "@/lib/utils";
import type { Watchlist } from "@/types";

const FILTERS = [
  { id: "", label: "All setups" },
  { id: "momentum", label: "Momentum" },
  { id: "oversold", label: "Oversold" },
  { id: "near-low", label: "Near 52-week low" },
];

export function DiscoverPanel({
  buckets,
  bucketName,
  onBucket,
  universe,
  onUniverse,
  top,
  onTop,
  preset,
  onPreset,
  customPresets,
  screening,
  onRun,
  onSavePreset,
}: {
  buckets: Watchlist[];
  bucketName: string;
  onBucket: (name: string) => void;
  universe: string;
  onUniverse: (value: string) => void;
  top: number;
  onTop: (value: number) => void;
  preset: string;
  onPreset: (value: string) => void;
  customPresets: SavedPreset[];
  screening: boolean;
  onRun: () => void;
  onSavePreset: () => void;
}) {
  const chips = [
    ...BUILTIN_BUCKETS,
    ...buckets.map((bucket) => bucket.name).filter((name) => !BUILTIN_BUCKETS.some((item) => item.toLowerCase() === name.toLowerCase())),
  ];

  return (
    <section className="space-y-4 rounded-2xl bg-card/70 p-4 shadow-sm shadow-black/5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Universe</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Watchlist buckets">
          {chips.map((name) => {
            const bucket = buckets.find((item) => item.name.toLowerCase() === name.toLowerCase());
            const selected = bucketName.toLowerCase() === name.toLowerCase();
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected}
                aria-label={`Load ${name} watchlist`}
                disabled={!bucket}
                onClick={() => onBucket(bucket?.name || name)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                  selected ? "border-primary bg-primary/10 text-foreground" : "border-border/70 text-muted-foreground hover:bg-accent/50"
                )}
              >
                {name}
                {bucket?.item_count != null ? ` ${bucket.item_count}` : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label htmlFor="trade-lab-tickers" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Paste tickers
        </label>
        <textarea
          id="trade-lab-tickers"
          aria-label="Paste tickers"
          className="mt-2 min-h-20 w-full rounded-xl border border-border/70 bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={universe}
          onChange={(event) => onUniverse(event.target.value)}
          placeholder="RELIANCE, TCS, INFY"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor="trade-lab-top" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Top N · {top}
          </label>
          <input
            id="trade-lab-top"
            aria-label="Top N results"
            type="range"
            min={1}
            max={50}
            value={top}
            onChange={(event) => onTop(Number(event.target.value))}
            className="mt-2 w-full accent-[var(--primary)]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Screen presets">
          {FILTERS.map((filter) => (
            <button
              key={filter.id || "all"}
              type="button"
              aria-pressed={preset === filter.id}
              onClick={() => onPreset(filter.id)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                preset === filter.id ? "border-primary bg-primary/10" : "border-border/70 text-muted-foreground"
              )}
            >
              {filter.label}
            </button>
          ))}
          {customPresets.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={preset === item.id}
              onClick={() => onPreset(item.id)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                preset === item.id ? "border-primary bg-primary/10" : "border-border/70 text-muted-foreground"
              )}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onRun} disabled={screening}>
          {screening ? "Screening…" : "Run screen"}
        </Button>
        <Button type="button" variant="outline" onClick={onSavePreset}>
          Save as preset
        </Button>
      </div>
    </section>
  );
}
