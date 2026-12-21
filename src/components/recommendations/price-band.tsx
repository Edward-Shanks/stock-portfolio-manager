"use client";

import { formatINR, cn } from "@/lib/utils";

type Level = { key: string; label: string; value: number; tone: string };

function pct(value: number, min: number, max: number) {
  if (max <= min) return 50;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

export function PriceBand({
  buy,
  ltp,
  sell,
  stop,
  target,
  showZones = false,
}: {
  buy: number | null;
  ltp: number | null;
  sell: number | null;
  stop?: number | null;
  target?: number | null;
  showZones?: boolean;
}) {
  const levels: Level[] = [];
  if (showZones && stop != null) levels.push({ key: "stop", label: "Stop", value: stop, tone: "bg-red-500" });
  if (buy != null) levels.push({ key: "buy", label: "Buy", value: buy, tone: "bg-emerald-500" });
  if (ltp != null) levels.push({ key: "ltp", label: "LTP", value: ltp, tone: "bg-blue-500" });
  if (sell != null) levels.push({ key: "sell", label: "Sell", value: sell, tone: "bg-red-400" });
  if (showZones && target != null && target !== sell) {
    levels.push({ key: "target", label: "Target", value: target, tone: "bg-amber-500" });
  }

  if (levels.length < 2) {
    return <p className="text-xs text-muted-foreground">Price band needs a buy level, LTP, or sell level.</p>;
  }

  const values = levels.map((level) => level.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.08 || Math.max(Math.abs(min) * 0.02, 1);
  const low = min - pad;
  const high = max + pad;
  const stopPct = stop != null ? pct(stop, low, high) : null;
  const targetPct = (target ?? sell) != null ? pct((target ?? sell) as number, low, high) : null;

  return (
    <div className="space-y-2">
      <div className="relative h-2 rounded-full bg-muted">
        {showZones && stopPct != null && (
          <div className="absolute inset-y-0 left-0 rounded-l-full bg-red-500/25" style={{ width: `${stopPct}%` }} />
        )}
        {showZones && targetPct != null && (
          <div
            className="absolute inset-y-0 right-0 rounded-r-full bg-emerald-500/20"
            style={{ width: `${100 - targetPct}%` }}
          />
        )}
        {levels.map((level) => (
          <span
            key={level.key}
            title={`${level.label} ${formatINR(level.value)}`}
            className={cn(
              "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full",
              level.key === "ltp" ? "h-3.5 w-3.5 ring-2 ring-background" : "h-2.5 w-2.5",
              level.tone
            )}
            style={{ left: `${pct(level.value, low, high)}%` }}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground sm:grid-cols-4">
        {levels.map((level) => (
          <span key={level.key} className="whitespace-nowrap">
            <span className={cn("font-medium", level.key === "ltp" ? "text-blue-500 dark:text-blue-400" : "text-foreground")}>{level.label}</span>{" "}
            <span className={level.key === "ltp" ? "text-blue-500 dark:text-blue-400" : undefined}>{formatINR(level.value)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
