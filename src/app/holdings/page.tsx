"use client";

import { LayoutGrid, Table2 } from "lucide-react";
import { useHoldings } from "@/hooks/use-portfolio";
import { useUIStore } from "@/store/ui-store";
import { HoldingCard } from "@/components/holdings/holding-card";
import { HoldingsTable } from "@/components/holdings/holdings-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BuyMoreCalculator, SellCalculator } from "@/components/calculators/buy-sell-calculators";

const STATUSES = [
  "SELL_NOW",
  "WATCH",
  "HOLD",
  "ACCUMULATE",
  "AVOID_ADDING",
  "REVIEW",
  "UNAVAILABLE",
];

export default function HoldingsPage() {
  const view = useUIStore((s) => s.holdingsView);
  const setView = useUIStore((s) => s.setHoldingsView);
  const search = useUIStore((s) => s.searchQuery);
  const setSearch = useUIStore((s) => s.setSearchQuery);
  const status = useUIStore((s) => s.statusFilter);
  const setStatus = useUIStore((s) => s.setStatusFilter);

  const { data, isLoading } = useHoldings({ q: search || undefined, status });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl tracking-tight">
            Holdings
          </h1>
          <p className="text-sm text-muted-foreground">
            Card and dense table views with live P&L and recommendations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={view === "cards" ? "default" : "outline"}
            size="sm"
            onClick={() => setView("cards")}
          >
            <LayoutGrid className="h-4 w-4" /> Cards
          </Button>
          <Button
            variant={view === "table" ? "default" : "outline"}
            size="sm"
            onClick={() => setView("table")}
          >
            <Table2 className="h-4 w-4" /> Table
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-sm"
          placeholder="Search ticker, company, ISIN, sector…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          value={status || ""}
          onChange={(e) => setStatus(e.target.value || null)}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      )}

      {!isLoading && view === "cards" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(data || []).map((h, i) => (
            <HoldingCard key={h.id} holding={h} index={i} />
          ))}
        </div>
      )}

      {!isLoading && view === "table" && <HoldingsTable data={data || []} />}

      {!isLoading && (data || []).length === 0 && (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
          No holdings yet. Import a broker CSV from the Import page.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <BuyMoreCalculator />
        <SellCalculator />
      </div>
    </div>
  );
}
