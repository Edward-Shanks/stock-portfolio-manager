"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { api } from "@/lib/api";
import { cn, formatINR } from "@/lib/utils";
import type { WatchlistAlert } from "@/types";
import { Button } from "@/components/ui/button";

export function AlertsBell() {
  const qc = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const triggered = useQuery({
    queryKey: ["watchlist-alerts-triggered"],
    queryFn: () => api.get<WatchlistAlert[]>("/watchlist/alerts/triggered"),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const items = triggered.data || [];
  const buyCount = items.filter((a) => (a.side || "").toUpperCase() === "BUY").length;
  const sellCount = items.filter((a) => (a.side || "").toUpperCase() === "SELL").length;
  const count = items.length;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const dismiss = async (id: string) => {
    try {
      await api.patch(`/watchlist/alerts/${id}`, { status: "dismissed" });
      void qc.invalidateQueries({ queryKey: ["watchlist-alerts-triggered"] });
      void qc.invalidateQueries({ queryKey: ["watchlist-bucket"] });
    } catch {
      /* ignore — badge will refresh */
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="relative"
        aria-label={count ? `${count} triggered alerts` : "Alerts"}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className={cn("h-4 w-4", count > 0 && "text-primary")} />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-loss px-1 text-[10px] font-semibold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[320px] overflow-hidden rounded-xl border border-border/70 bg-card shadow-2xl sm:w-[360px]">
          <div className="border-b border-border/50 px-3 py-2">
            <p className="text-sm font-medium">Triggered alerts</p>
            <p className="text-[11px] text-muted-foreground">
              {count === 0
                ? "No buy/sell zones hit yet"
                : `${buyCount} buy · ${sellCount} sell — sticky until dismissed`}
            </p>
          </div>
          <ul className="max-h-[360px] overflow-y-auto">
            {items.length === 0 && (
              <li className="px-3 py-6 text-center text-xs text-muted-foreground">
                When LTP crosses a watchlist alert, it shows up here.
              </li>
            )}
            {items.map((a) => {
              const side = (a.side || "").toUpperCase();
              const href =
                a.watchlist_id && a.ticker
                  ? `/watchlist?bucket=${encodeURIComponent(a.watchlist_id)}&ticker=${encodeURIComponent(a.ticker)}`
                  : "/watchlist";
              return (
                <li
                  key={a.id}
                  className="flex items-start gap-2 border-b border-border/40 px-3 py-2.5 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={href}
                      className="font-heading text-sm font-semibold hover:text-primary"
                      onClick={() => setOpen(false)}
                    >
                      {a.ticker || "—"}
                    </Link>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {a.watchlist_name || "Watchlist"}
                      {a.company_name ? ` · ${a.company_name}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums">
                      <span
                        className={cn(
                          "font-medium",
                          side === "BUY" ? "text-gain" : "text-loss"
                        )}
                      >
                        {side} @ {formatINR(a.price)}
                      </span>
                      {a.ltp != null && (
                        <span className="text-muted-foreground">
                          {" "}
                          · LTP {formatINR(a.ltp)}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                    onClick={() => void dismiss(a.id)}
                  >
                    Done
                  </button>
                </li>
              );
            })}
          </ul>
          {count > 0 && (
            <div className="border-t border-border/50 px-3 py-2">
              <Link
                href="/watchlist?filter=triggered"
                className="text-[11px] font-medium text-primary hover:underline"
                onClick={() => setOpen(false)}
              >
                View all on Watchlist →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
