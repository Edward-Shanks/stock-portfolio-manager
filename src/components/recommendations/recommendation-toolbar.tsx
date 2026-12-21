"use client";

import { useState } from "react";
import { LayoutGrid, SlidersHorizontal, Table2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  CHIP_FILTERS,
  filterLabel,
  type RecommendationFilter,
  type RecommendationSortField,
  type RecommendationViewMode,
} from "@/lib/recommendation-view";

const selectClass =
  "h-9 rounded-xl border border-border/60 bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const SORT_OPTIONS: { value: RecommendationSortField; label: string }[] = [
  { value: "company_name", label: "Company name" },
  { value: "quantity", label: "Quantity" },
  { value: "avg_buy_price", label: "Avg buy" },
  { value: "current_price", label: "LTP" },
  { value: "invested", label: "Invested" },
  { value: "pnl", label: "Return amount" },
  { value: "pnl_percent", label: "Return %" },
  { value: "rsi", label: "RSI" },
];

export function RecommendationToolbar({
  search,
  onSearch,
  filter,
  onFilter,
  counts,
  sectors,
  sector,
  onSector,
  sortField,
  onSortField,
  sortDir,
  onSortDir,
  view,
  onView,
  grouped,
  onGrouped,
  activeChips,
  onClearChip,
}: {
  search: string;
  onSearch: (value: string) => void;
  filter: RecommendationFilter;
  onFilter: (value: RecommendationFilter) => void;
  counts: Record<string, number>;
  sectors: string[];
  sector: string | null;
  onSector: (value: string | null) => void;
  sortField: RecommendationSortField;
  onSortField: (value: RecommendationSortField) => void;
  sortDir: "asc" | "desc";
  onSortDir: () => void;
  view: RecommendationViewMode;
  onView: (value: RecommendationViewMode) => void;
  grouped: boolean;
  onGrouped: (value: boolean) => void;
  activeChips: { id: string; label: string }[];
  onClearChip: (id: string) => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const controls = (
    <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {CHIP_FILTERS.map((chip) => {
          const selected = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={selected}
              aria-label={`${chip.label}, ${counts[chip.id] ?? 0}`}
              onClick={() => onFilter(chip.id)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-primary bg-primary/10 text-foreground" : "border-border/70 text-muted-foreground hover:bg-accent/50"
              )}
            >
              {chip.label}
              <span className="ml-1 tabular-nums">{counts[chip.id] ?? 0}</span>
            </button>
          );
        })}
      </div>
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
        aria-label="Sort recommendations"
        value={sortField}
        onChange={(e) => onSortField(e.target.value as RecommendationSortField)}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            Sort: {option.label}
          </option>
        ))}
      </select>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={onSortDir} aria-label={sortDir === "asc" ? "Sort ascending" : "Sort descending"}>
        {sortDir === "asc" ? "Asc" : "Desc"}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9"
        aria-pressed={grouped}
        onClick={() => onGrouped(!grouped)}
      >
        {grouped ? "Grouped" : "Group by status"}
      </Button>
      <div className="hidden items-center gap-1 md:flex" role="group" aria-label="View">
        <Button type="button" variant={view === "cards" ? "default" : "outline"} size="sm" className="h-9" aria-pressed={view === "cards"} onClick={() => onView("cards")}>
          <LayoutGrid className="h-4 w-4" /> Cards
        </Button>
        <Button type="button" variant={view === "table" ? "default" : "outline"} size="sm" className="h-9" aria-pressed={view === "table"} onClick={() => onView("table")}>
          <Table2 className="h-4 w-4" /> Table
        </Button>
      </div>
    </>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder="Search ticker, company, ISIN, sector…"
          aria-label="Search recommendations"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        <div className="hidden flex-wrap items-center gap-2 md:flex">{controls}</div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 md:hidden"
          aria-expanded={sheetOpen}
          aria-controls="recommendations-filter-sheet"
          onClick={() => setSheetOpen(true)}
        >
          <SlidersHorizontal className="h-4 w-4" /> Filters
        </Button>
      </div>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Active filters">
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onClearChip(chip.id)}
              aria-label={`Remove filter ${chip.label}`}
            >
              {chip.label}
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}

      {sheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close filters" onClick={() => setSheetOpen(false)} />
          <div
            id="recommendations-filter-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Recommendation filters"
            className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-card p-4 pb-6 shadow-2xl"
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
            <div className="flex flex-col gap-3">{controls}</div>
            <p className="mt-3 text-xs text-muted-foreground">Current status filter: {filterLabel(filter)}</p>
          </div>
        </div>
      )}
    </div>
  );
}
