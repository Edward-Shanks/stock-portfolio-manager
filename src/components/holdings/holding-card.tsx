"use client";

import { useState, type KeyboardEvent } from "react";
import type { Holding } from "@/types";
import { StatusBadge } from "@/components/ui/status-badge";
import { HoldingDetailPanel } from "@/components/holdings/holding-detail-panel";
import { ValueFlash } from "@/components/holdings/value-flash";
import { holdingValue, portfolioWeight, weightLogicDetail } from "@/lib/holdings-metrics";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";

function signedInr(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = formatINR(Math.abs(value), 0);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

export function HoldingCard({
  holding,
  portfolioValue,
}: {
  holding: Holding;
  index?: number;
  portfolioValue: number;
}) {
  const [open, setOpen] = useState(false);
  const weight = portfolioWeight(holding, portfolioValue);
  const dayAmt =
    holding.day_change != null ? Number(holding.day_change) * (Number(holding.quantity) || 0) : null;

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen((v) => !v);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={open}
      aria-label={`${holding.ticker || "Holding"} details`}
      onClick={() => setOpen((v) => !v)}
      onKeyDown={onKey}
      className="rounded-2xl bg-card/80 p-4 shadow-sm shadow-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-heading text-base font-semibold">{holding.ticker || "—"}</p>
          <p className="text-xs text-muted-foreground">{holding.company_name || "—"}</p>
        </div>
        <div className="text-right">
          <ValueFlash value={holding.pnl} className={cn("text-sm font-semibold tabular-nums", pnlClass(holding.pnl))}>
            {signedInr(holding.pnl)}
          </ValueFlash>
          <p className={cn("text-xs tabular-nums", pnlClass(holding.pnl_percent))}>
            {formatPct(holding.pnl_percent)}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3 text-sm">
        <div>
          <p className="text-[11px] text-muted-foreground">Value</p>
          <ValueFlash value={holdingValue(holding)} className="font-medium tabular-nums">
            {formatINR(holdingValue(holding), 0)}
          </ValueFlash>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-muted-foreground">Day change</p>
          <p className={cn("font-medium tabular-nums", pnlClass(dayAmt))}>
            {signedInr(dayAmt)} · {formatPct(holding.day_change_percent)}
          </p>
        </div>
        <StatusBadge status={holding.status} />
      </div>
      <div className="mt-3" title={weightLogicDetail(holding, portfolioValue)}>
        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
          <span>Weight</span>
          <span className="tabular-nums">{weight.toFixed(1)}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, weight)}%` }} />
        </div>
        <p className="mt-1 text-[10px] leading-snug text-muted-foreground">{weightLogicDetail(holding, portfolioValue)}</p>
      </div>
      {open ? (
        <div className="mt-3 border-t border-border/30 pt-2" onClick={(e) => e.stopPropagation()}>
          <HoldingDetailPanel holding={holding} />
        </div>
      ) : null}
    </div>
  );
}
