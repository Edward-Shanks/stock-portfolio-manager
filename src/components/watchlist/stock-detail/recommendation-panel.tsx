"use client";

import type { AiRecommendation } from "@/lib/trade-analytics";
import { cn, formatINR } from "@/lib/utils";
import { Sparkles } from "lucide-react";

const ACTION_STYLES: Record<string, string> = {
  Buy: "bg-gain/15 text-gain border-gain/30",
  Add: "bg-gain/10 text-gain border-gain/25",
  Hold: "bg-muted text-muted-foreground border-border/60",
  Reduce: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  Sell: "bg-loss/15 text-loss border-loss/30",
};

export function RecommendationPanel({
  ai,
  loading,
}: {
  ai: AiRecommendation | null;
  loading?: boolean;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          AI Recommendation
        </h3>
      </div>

      {loading || !ai ? (
        <div className="h-28 animate-pulse rounded-xl bg-muted/40" />
      ) : (
        <div className="space-y-3 rounded-xl border border-border/50 bg-muted/15 p-3">
          <div className="grid grid-cols-2 gap-2">
            <RangeCard
              label="Recommended buy range"
              low={ai.buyLow}
              high={ai.buyHigh}
              tone="buy"
            />
            <RangeCard
              label="Recommended sell range"
              low={ai.sellLow}
              high={ai.sellHigh}
              tone="sell"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-md border px-2.5 py-1 text-sm font-semibold",
                ACTION_STYLES[ai.action] || ACTION_STYLES.Hold
              )}
            >
              {ai.action}
            </span>
            <span className="text-[10px] text-muted-foreground">
              Live market + range analytics + your history
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{ai.rationale}</p>
          <p className="text-[10px] italic text-muted-foreground/80">
            Decision support only. Not investment advice.
          </p>
        </div>
      )}
    </section>
  );
}

function RangeCard({
  label,
  low,
  high,
  tone,
}: {
  label: string;
  low: number | null;
  high: number | null;
  tone: "buy" | "sell";
}) {
  const text =
    low != null && high != null && Math.abs(low - high) > 0.01
      ? `${formatINR(low)} – ${formatINR(high)}`
      : low != null
        ? formatINR(low)
        : high != null
          ? formatINR(high)
          : "—";
  return (
    <div
      className={cn(
        "rounded-lg border px-2.5 py-2",
        tone === "buy" ? "border-gain/25 bg-gain/5" : "border-loss/25 bg-loss/5"
      )}
    >
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-sm font-semibold tabular-nums",
          tone === "buy" ? "text-gain" : "text-loss"
        )}
      >
        {text}
      </p>
    </div>
  );
}
