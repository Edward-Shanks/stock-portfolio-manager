"use client";

import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { Moon, Sun, RefreshCw, Search } from "lucide-react";
import { formatINR, formatPct, pnlClass, cn } from "@/lib/utils";
import { usePortfolioSummary, useRefreshPrices } from "@/hooks/use-portfolio";
import { api } from "@/lib/api";
import { useUIStore } from "@/store/ui-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type MarketStatus = {
  available?: boolean;
  state?: string;
  message?: string;
  source?: string;
  raw_status?: string;
};

export function Header() {
  const { data, isLoading } = usePortfolioSummary();
  const refresh = useRefreshPrices();
  const { theme, setTheme } = useTheme();
  const searchQuery = useUIStore((s) => s.searchQuery);
  const setSearchQuery = useUIStore((s) => s.setSearchQuery);
  const lastRefreshed = useUIStore((s) => s.lastRefreshed);

  const market = useQuery({
    queryKey: ["market-status"],
    queryFn: () => api.get<MarketStatus>("/market/status"),
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
  });

  const stats = [
    { label: "Portfolio Value", value: data?.portfolio_value, format: "inr" },
    { label: "Today's Gain", value: data?.today_pnl, pct: data?.today_return_pct, format: "pnl" },
    { label: "Overall Gain", value: data?.overall_pnl, pct: data?.overall_return_pct, format: "pnl" },
    { label: "Cash", value: data?.cash, format: "inr" },
  ];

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
      <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:px-6">
        <div className="grid flex-1 grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{s.label}</p>
              {isLoading ? (
                <Skeleton className="mt-1 h-6 w-24" />
              ) : (
                <p
                  className={cn(
                    "truncate font-sans text-lg font-semibold tabular-nums",
                    s.format === "pnl" && pnlClass(s.value)
                  )}
                >
                  {formatINR(s.value ?? 0, 0, true)}
                  {s.pct !== undefined && (
                    <span className="ml-1 text-xs font-medium">{formatPct(s.pct)}</span>
                  )}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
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
          <div className="relative hidden md:block">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="w-56 pl-8"
              placeholder="Search ticker, ISIN…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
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
      </div>
      {lastRefreshed && (
        <p className="px-6 pb-2 text-[11px] text-muted-foreground">
          Last updated {new Date(lastRefreshed).toLocaleString("en-IN")}
        </p>
      )}
    </header>
  );
}
