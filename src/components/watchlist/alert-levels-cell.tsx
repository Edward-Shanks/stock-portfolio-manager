"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn, formatINR } from "@/lib/utils";
import type { WatchlistAlert, WatchlistItem } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MAX_PER_SIDE = 5;

export function AlertLevelsCell({
  item,
  side,
}: {
  item: WatchlistItem;
  side: "BUY" | "SELL";
}) {
  const qc = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);

  const levels = useMemo(() => {
    const fromApi = (item.alerts || []).filter(
      (a) => (a.side || "").toUpperCase() === side && a.status !== "dismissed"
    );
    if (fromApi.length) {
      return [...fromApi].sort((a, b) =>
        side === "BUY" ? b.price - a.price : a.price - b.price
      );
    }
    // Legacy single-price fallback before migration lands in response
    const legacy = side === "BUY" ? item.alert_buy_price : item.alert_sell_price;
    if (legacy == null) return [] as WatchlistAlert[];
    const triggered =
      side === "BUY" ? !!item.alert_buy_triggered : !!item.alert_sell_triggered;
    return [
      {
        id: `legacy-${side}`,
        watchlist_item_id: item.id,
        side,
        price: legacy,
        status: triggered ? "triggered" : "active",
      } satisfies WatchlistAlert,
    ];
  }, [item, side]);

  const triggeredCount = levels.filter((a) => a.status === "triggered").length;
  const primary = levels.find((a) => a.status === "triggered") || levels[0];
  const extra = Math.max(0, levels.length - (primary ? 1 : 0));

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
    void qc.invalidateQueries({ queryKey: ["watchlist-bucket-shell"] });
    void qc.invalidateQueries({ queryKey: ["watchlist-alerts-triggered"] });
  };

  const addLevel = async () => {
    const parsed = Number(price);
    if (!price.trim() || Number.isNaN(parsed) || parsed <= 0) {
      toast.error("Enter a valid alert price");
      return;
    }
    if (levels.length >= MAX_PER_SIDE) {
      toast.error(`Max ${MAX_PER_SIDE} ${side.toLowerCase()} alerts`);
      return;
    }
    setBusy(true);
    try {
      await api.post(`/watchlist/items/${item.id}/alerts`, {
        side,
        price: parsed,
      });
      setPrice("");
      invalidate();
      toast.success(`${side === "BUY" ? "Buy" : "Sell"} alert added`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add alert");
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async (alertId: string) => {
    if (alertId.startsWith("legacy-")) return;
    setBusy(true);
    try {
      await api.patch(`/watchlist/alerts/${alertId}`, { status: "dismissed" });
      invalidate();
      toast.success("Alert dismissed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to dismiss");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (alertId: string) => {
    if (alertId.startsWith("legacy-")) {
      // Clear via legacy patch
      const field = side === "BUY" ? "alert_buy_price" : "alert_sell_price";
      setBusy(true);
      try {
        await api.patch(`/watchlist/items/${item.id}`, { [field]: null });
        invalidate();
        toast.success("Alert cleared");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to clear");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await api.delete(`/watchlist/alerts/${alertId}`);
      invalidate();
      toast.success("Alert removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to remove");
    } finally {
      setBusy(false);
    }
  };

  const rearm = async (alertId: string) => {
    if (alertId.startsWith("legacy-")) return;
    setBusy(true);
    try {
      await api.patch(`/watchlist/alerts/${alertId}`, { status: "active" });
      invalidate();
      toast.success("Alert re-armed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to re-arm");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={rootRef} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={cn(
          "inline-flex h-7 max-w-full items-center gap-1 rounded-md border px-1.5 text-[11px] tabular-nums",
          triggeredCount > 0
            ? side === "BUY"
              ? "border-gain/50 bg-gain/15 text-gain"
              : "border-loss/50 bg-loss/15 text-loss"
            : "border-border/70 bg-muted/40 text-foreground"
        )}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${side} alerts for ${item.ticker}`}
      >
        <span className="min-w-[42px] text-left font-medium">
          {primary ? formatINR(primary.price, 0) : "Set"}
        </span>
        {extra > 0 && (
          <span className="rounded bg-background/50 px-1 text-[10px] text-muted-foreground">
            +{extra}
          </span>
        )}
        <Bell
          className={cn(
            "h-3 w-3 shrink-0",
            triggeredCount > 0
              ? side === "BUY"
                ? "fill-gain text-gain"
                : "fill-loss text-loss"
              : "text-muted-foreground"
          )}
        />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1 w-[240px] rounded-xl border border-border/70 bg-card p-2 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {side === "BUY" ? "Buy zones" : "Sell zones"}
            </p>
            <button
              type="button"
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {levels.length === 0 && (
              <li className="px-1 py-2 text-[11px] text-muted-foreground">
                No {side.toLowerCase()} alerts yet.
              </li>
            )}
            {levels.map((a) => (
              <li
                key={a.id}
                className={cn(
                  "flex items-center gap-1 rounded-lg px-1.5 py-1",
                  a.status === "triggered" &&
                    (side === "BUY" ? "bg-gain/10" : "bg-loss/10")
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium tabular-nums">
                    {formatINR(a.price)}
                  </p>
                  <p className="text-[10px] capitalize text-muted-foreground">
                    {a.status}
                    {a.label ? ` · ${a.label}` : ""}
                  </p>
                </div>
                {a.status === "triggered" && (
                  <button
                    type="button"
                    className="rounded px-1 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
                    disabled={busy}
                    onClick={() => void dismiss(a.id)}
                  >
                    Done
                  </button>
                )}
                {a.status === "triggered" && (
                  <button
                    type="button"
                    className="rounded px-1 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
                    disabled={busy}
                    onClick={() => void rearm(a.id)}
                  >
                    Re-arm
                  </button>
                )}
                <button
                  type="button"
                  className="rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                  disabled={busy}
                  onClick={() => void remove(a.id)}
                  aria-label="Delete alert"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>

          {levels.length < MAX_PER_SIDE && (
            <div className="mt-2 flex items-center gap-1 border-t border-border/50 pt-2">
              <Input
                className="h-7 text-xs"
                type="number"
                placeholder="Price"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void addLevel()}
              />
              <Button
                type="button"
                size="sm"
                className="h-7 shrink-0 px-2"
                disabled={busy}
                onClick={() => void addLevel()}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
