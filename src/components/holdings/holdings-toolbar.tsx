"use client";

import { useState } from "react";
import { Download, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type HoldingsSortField =
  | "company_name"
  | "ticker"
  | "quantity"
  | "avg_cost"
  | "ltp"
  | "invested"
  | "pnl"
  | "pnl_percent"
  | "current_value"
  | "day_change"
  | "weight"
  | "status";

export type HoldingsDensity = "comfortable" | "compact";
export type HoldingsGroupBy = "none" | "status" | "sector";

const STATUSES = [
  "SELL_NOW",
  "WATCH",
  "HOLD",
  "ACCUMULATE",
  "AVOID_ADDING",
  "REVIEW",
  "UNAVAILABLE",
];

const SORT_OPTIONS: { value: HoldingsSortField; label: string }[] = [
  { value: "company_name", label: "Company name" },
  { value: "ticker", label: "Ticker" },
  { value: "quantity", label: "Quantity" },
  { value: "avg_cost", label: "Avg cost" },
  { value: "ltp", label: "LTP" },
  { value: "invested", label: "Invested" },
  { value: "current_value", label: "Current value" },
  { value: "pnl", label: "P&L amount" },
  { value: "pnl_percent", label: "P&L %" },
  { value: "day_change", label: "Day change" },
  { value: "weight", label: "Weight" },
  { value: "status", label: "Status" },
];

const selectClass =
  "h-9 rounded-lg border border-border/60 bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function HoldingsToolbar({
  search,
  onSearch,
  sectors,
  sector,
  onSector,
  status,
  onStatus,
  sortField,
  onSortField,
  sortDir,
  onSortDir,
  density,
  onDensity,
  groupBy,
  onGroupBy,
  onExport,
  onAddWatchlist,
  watchlistDisabled,
}: {
  search: string;
  onSearch: (value: string) => void;
  sectors: string[];
  sector: string | null;
  onSector: (value: string | null) => void;
  status: string | null;
  onStatus: (value: string | null) => void;
  sortField: HoldingsSortField;
  onSortField: (value: HoldingsSortField) => void;
  sortDir: "asc" | "desc";
  onSortDir: () => void;
  density: HoldingsDensity;
  onDensity: (value: HoldingsDensity) => void;
  groupBy: HoldingsGroupBy;
  onGroupBy: (value: HoldingsGroupBy) => void;
  onExport: () => void;
  onAddWatchlist: () => void;
  watchlistDisabled: boolean;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const filters = (
    <>
      <select
        className={selectClass}
        aria-label="Filter by sector"
        value={sector || ""}
        onChange={(e) => onSector(e.target.value || null)}
      >
        <option value="">All sectors</option>
        {sectors.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <select
        className={selectClass}
        aria-label="Filter by status"
        value={status || ""}
        onChange={(e) => onStatus(e.target.value || null)}
      >
        <option value="">All statuses</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <select
        className={selectClass}
        aria-label="Sort holdings"
        value={sortField}
        onChange={(e) => onSortField(e.target.value as HoldingsSortField)}
      >
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            Sort: {o.label}
          </option>
        ))}
      </select>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={onSortDir} aria-label={sortDir === "asc" ? "Sort ascending" : "Sort descending"}>
        {sortDir === "asc" ? "Asc" : "Desc"}
      </Button>
      <select
        className={selectClass}
        aria-label="Group holdings"
        value={groupBy}
        onChange={(e) => onGroupBy(e.target.value as HoldingsGroupBy)}
      >
        <option value="none">No grouping</option>
        <option value="status">Group by status</option>
        <option value="sector">Group by sector</option>
      </select>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9"
        aria-pressed={density === "compact"}
        onClick={() => onDensity(density === "compact" ? "comfortable" : "compact")}
      >
        {density === "compact" ? "Compact" : "Comfortable"}
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={onExport}>
        <Download className="h-4 w-4" /> Export
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9"
        disabled={watchlistDisabled}
        onClick={onAddWatchlist}
      >
        Add holdings to watchlist
      </Button>
    </>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder="Search ticker, company, ISIN, sector…"
          aria-label="Search holdings"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        <div className="hidden flex-wrap items-center gap-2 md:flex">{filters}</div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 md:hidden"
          aria-expanded={sheetOpen}
          aria-controls="holdings-filter-sheet"
          onClick={() => setSheetOpen(true)}
        >
          <SlidersHorizontal className="h-4 w-4" /> Filters
        </Button>
      </div>

      {sheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close filters"
            onClick={() => setSheetOpen(false)}
          />
          <div
            id="holdings-filter-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Holdings filters"
            className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-card p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-heading text-sm font-semibold">Filters</p>
              <button
                type="button"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Close filters"
                onClick={() => setSheetOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className={cn("flex flex-col gap-2")}>{filters}</div>
          </div>
        </div>
      )}
    </div>
  );
}
