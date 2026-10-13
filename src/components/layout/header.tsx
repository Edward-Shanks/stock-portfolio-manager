"use client";

import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { Moon, Sun, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRefreshPrices } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";
import { GlobalWatchlistSearch } from "@/components/layout/global-watchlist-search";
import { AlertsBell } from "@/components/layout/alerts-bell";

type MarketStatus = {
  available?: boolean;
  state?: string;
  message?: string;
  source?: string;
  raw_status?: string;
};

export function Header() {
  const refresh = useRefreshPrices();
  const { theme, setTheme } = useTheme();
  const lastRefreshed = useUIStore((s) => s.lastRefreshed);

  const market = useQuery({
    queryKey: ["market-status"],
    queryFn: () => api.get<MarketStatus>("/market/status"),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
  });

  const mState = (market.data?.state || "UNKNOWN").toUpperCase();
  const marketLabel =
    mState === "OPEN"
      ? "NSE Open"
      : mState === "CLOSED"
        ? "NSE Closed"
        : market.data?.available
          ? market.data.raw_status || "NSE"
          : "NSE —";

  return (
    <header className="sticky top-0 z-10 border-b border-border/50 bg-background/70 backdrop-blur-xl">
      <div className="flex items-center justify-end gap-2 px-4 py-3 lg:px-6">
        <span
          title={market.data?.message || "NSE market status"}
          className={cn(
            "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex",
            mState === "OPEN" &&
              "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
            mState === "CLOSED" &&
              "border-border bg-muted/50 text-muted-foreground",
            mState !== "OPEN" &&
              mState !== "CLOSED" &&
              "border-border bg-muted/40 text-muted-foreground"
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              mState === "OPEN" ? "bg-emerald-500" : "bg-muted-foreground"
            )}
          />
          {market.isLoading ? "NSE…" : marketLabel}
        </span>
        <GlobalWatchlistSearch className="hidden md:block" />
        <AlertsBell />
        <Button
          variant="outline"
          size="sm"
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
        >
          <RefreshCw className={cn("h-4 w-4", refresh.isPending && "animate-spin")} />
          Refresh
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label="Toggle theme"
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </Button>
      </div>
      {lastRefreshed && (
        <p className="px-6 pb-2 text-[11px] text-muted-foreground">
          Last updated {new Date(lastRefreshed).toLocaleString("en-IN")}
        </p>
      )}
    </header>
  );
}
