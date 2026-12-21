"use client";

import type { Holding, Recommendation } from "@/types";
import { STATUS_PILL, STATUS_STRIPE, statusLabel } from "@/lib/recommendation-view";
import { formatINR, cn } from "@/lib/utils";

export function AttentionStrip({
  items,
  holdingById,
  onOpen,
}: {
  items: Recommendation[];
  holdingById: Record<string, Holding>;
  onOpen: (holdingId: string) => void;
}) {
  if (!items.length) return null;

  return (
    <section aria-label="Needs attention" className="space-y-2">
      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <h2 className="shrink-0 whitespace-nowrap font-heading text-sm font-semibold">Needs attention</h2>
        <p className="text-xs text-muted-foreground">Ranked by urgency, then invested amount</p>
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
        {items.map((rec) => {
          const holding = holdingById[rec.holding_id];
          return (
            <button
              key={rec.holding_id}
              type="button"
              onClick={() => onOpen(rec.holding_id)}
              className="relative overflow-hidden rounded-r-2xl rounded-l-none bg-card/70 py-3 pl-4 pr-3 text-left shadow-sm shadow-black/5 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={cn("absolute inset-y-0 left-0 w-[3px]", STATUS_STRIPE[rec.status] || "bg-zinc-400")} />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-heading text-sm font-semibold">{rec.ticker || "—"}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{rec.company_name || "—"}</p>
                </div>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium", STATUS_PILL[rec.status])}>
                  {statusLabel(rec.status)}
                </span>
              </div>
              <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                Invested {formatINR(holding?.invested, 0)}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
