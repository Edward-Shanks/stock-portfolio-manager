import type { RecommendationStatus } from "@/types";

export const STATUS_META: Record<
  RecommendationStatus,
  { label: string; className: string; description: string }
> = {
  SELL_NOW: {
    label: "Sell Now",
    className: "bg-loss/15 text-loss border-loss/30",
    description: "Target hit near resistance",
  },
  WATCH: {
    label: "Watch",
    className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    description: "Near resistance or sideways",
  },
  HOLD: {
    label: "Hold",
    className: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    description: "Healthy trend",
  },
  ACCUMULATE: {
    label: "Accumulate",
    className: "bg-gain/15 text-gain border-gain/30",
    description: "Dip buy opportunity",
  },
  AVOID_ADDING: {
    label: "Avoid Adding",
    className: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
    description: "Extended / overbought",
  },
  REVIEW: {
    label: "Review",
    className: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    description: "Needs confirmation",
  },
  UNAVAILABLE: {
    label: "Unavailable",
    className: "bg-muted text-muted-foreground border-border",
    description: "No master / price match",
  },
};

export function statusMeta(status: string) {
  return (
    STATUS_META[status as RecommendationStatus] || {
      label: status,
      className: "bg-muted text-muted-foreground border-border",
      description: "",
    }
  );
}
