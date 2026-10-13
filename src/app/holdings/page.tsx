"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  LayoutGrid,
  Plus,
  Table2,
} from "lucide-react";
import { useHoldings } from "@/hooks/use-portfolio";
import { useUIStore } from "@/store/ui-store";
import { AddHoldingForm } from "@/components/holdings/add-holding-form";
import { HoldingCard } from "@/components/holdings/holding-card";
import { HoldingsSummary } from "@/components/holdings/holdings-summary";
import { HoldingsTable } from "@/components/holdings/holdings-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BuyMoreCalculator, SellCalculator } from "@/components/calculators/buy-sell-calculators";
import type { Holding } from "@/types";

const STATUSES = [
  "SELL_NOW",
  "WATCH",
  "HOLD",
  "ACCUMULATE",
  "AVOID_ADDING",
  "REVIEW",
  "UNAVAILABLE",
];

type SortField =
  | "company_name"
  | "quantity"
  | "invested"
  | "pnl"
  | "pnl_percent";

type SortDir = "asc" | "desc";

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: "company_name", label: "Company name" },
  { value: "quantity", label: "Total qty" },
  { value: "invested", label: "Invested amount" },
  { value: "pnl", label: "Return amount" },
  { value: "pnl_percent", label: "Return %" },
];

function sortValue(h: Holding, field: SortField): string | number {
  switch (field) {
    case "company_name":
      return (h.company_name || h.ticker || "").toLowerCase();
    case "quantity":
      return h.quantity ?? 0;
    case "invested":
      return h.invested ?? 0;
    case "pnl":
      return h.pnl ?? 0;
    case "pnl_percent":
      return h.pnl_percent ?? 0;
  }
}

export default function HoldingsPage() {
  const view = useUIStore((s) => s.holdingsView);
  const setView = useUIStore((s) => s.setHoldingsView);
  const search = useUIStore((s) => s.searchQuery);
  const setSearch = useUIStore((s) => s.setSearchQuery);
  const status = useUIStore((s) => s.statusFilter);
  const setStatus = useUIStore((s) => s.setStatusFilter);
  const [sortField, setSortField] = useState<SortField>("company_name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [addOpen, setAddOpen] = useState(false);

  // Unfiltered list drives the summary card (LTP×qty / avg×qty), independent of table filters.
  const { data: allHoldings, isLoading: allLoading } = useHoldings();
  const { data, isLoading } = useHoldings({ q: search || undefined, status });

  const sorted = useMemo(() => {
    const list = [...(data || [])];
    list.sort((a, b) => {
      const av = sortValue(a, sortField);
      const bv = sortValue(b, sortField);
      let cmp = 0;
      if (typeof av === "string" && typeof bv === "string") {
        cmp = av.localeCompare(bv, "en", { sensitivity: "base" });
      } else {
        cmp = (av as number) - (bv as number);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [data, sortField, sortDir]);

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
            variant={addOpen ? "default" : "outline"}
            size="sm"
            onClick={() => setAddOpen((v) => !v)}
          >
            <Plus className="h-4 w-4" /> Add holding
          </Button>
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

      <AddHoldingForm open={addOpen} onClose={() => setAddOpen(false)} />

      <HoldingsSummary holdings={allHoldings || []} loading={allLoading} />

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
        <select
          className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
          value={sortField}
          onChange={(e) => setSortField(e.target.value as SortField)}
          aria-label="Sort by"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              Sort: {o.label}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5"
          onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
          aria-label={sortDir === "asc" ? "Ascending" : "Descending"}
        >
          {sortDir === "asc" ? (
            <ArrowUpWideNarrow className="h-4 w-4" />
          ) : (
            <ArrowDownWideNarrow className="h-4 w-4" />
          )}
          {sortDir === "asc" ? "Asc" : "Desc"}
        </Button>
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
          {sorted.map((h, i) => (
            <HoldingCard key={h.id} holding={h} index={i} />
          ))}
        </div>
      )}

      {!isLoading && view === "table" && <HoldingsTable data={sorted} />}

      {!isLoading && sorted.length === 0 && (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
          {status
            ? `No holdings with status ${status}. Clear the status filter or choose “All statuses” to see imported rows.`
            : "No holdings yet. Use Add holding above, or import a broker CSV from Reports."}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <BuyMoreCalculator />
        <SellCalculator />
      </div>
    </div>
  );
}
