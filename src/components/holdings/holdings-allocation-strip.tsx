"use client";

import { sectorAllocation } from "@/lib/holdings-metrics";
import { cn } from "@/lib/utils";
import type { Holding } from "@/types";

const TONES = [
  "bg-primary",
  "bg-primary/80",
  "bg-primary/65",
  "bg-primary/50",
  "bg-primary/40",
  "bg-primary/30",
  "bg-muted-foreground/50",
  "bg-muted-foreground/35",
];

export function HoldingsAllocationStrip({
  holdings,
  activeSector,
  onSelect,
}: {
  holdings: Holding[];
  activeSector: string | null;
  onSelect: (sector: string | null) => void;
}) {
  const slices = sectorAllocation(holdings);
  if (!slices.length) return null;

  return (
    <section className="rounded-2xl bg-card/70 px-4 py-3 shadow-sm shadow-black/5" aria-label="Sector allocation">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
        {slices.map((slice, index) => (
          <button
            key={slice.name}
            type="button"
            aria-label={`Filter by ${slice.name}, ${slice.pct.toFixed(1)} percent`}
            aria-pressed={activeSector === slice.name}
            title={`${slice.name} · ${slice.pct.toFixed(1)}%`}
            className={cn(
              "h-full min-w-1 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              TONES[index % TONES.length],
              activeSector && activeSector !== slice.name && "opacity-35"
            )}
            style={{ width: `${Math.max(slice.pct, 1.5)}%` }}
            onClick={() => onSelect(activeSector === slice.name ? null : slice.name)}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {slices.map((slice, index) => (
          <button
            key={slice.name}
            type="button"
            aria-pressed={activeSector === slice.name}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeSector === slice.name && "text-foreground"
            )}
            onClick={() => onSelect(activeSector === slice.name ? null : slice.name)}
          >
            <span className={cn("h-2 w-2 rounded-full", TONES[index % TONES.length])} />
            {slice.name}
            <span className="tabular-nums">{slice.pct.toFixed(0)}%</span>
          </button>
        ))}
      </div>
    </section>
  );
}
