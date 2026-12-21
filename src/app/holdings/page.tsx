"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { useHoldings, useTrades } from "@/hooks/use-portfolio";
import { useUIStore } from "@/store/ui-store";
import { AddHoldingForm } from "@/components/holdings/add-holding-form";
import { AddHoldingsToWatchlistDialog } from "@/components/holdings/add-holdings-to-watchlist-dialog";
import { HoldingCard } from "@/components/holdings/holding-card";
import { HoldingsAllocationStrip } from "@/components/holdings/holdings-allocation-strip";
import { HoldingsSummary, computeHoldingsTotals } from "@/components/holdings/holdings-summary";
import { exportHoldingsCsv, HoldingsTable } from "@/components/holdings/holdings-table";
import {
  HoldingsToolbar,
  type HoldingsDensity,
  type HoldingsGroupBy,
  type HoldingsSortField,
} from "@/components/holdings/holdings-toolbar";
import { BuyMoreCalculator, SellCalculator } from "@/components/calculators/buy-sell-calculators";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { holdingValue, portfolioXirr, sectorName } from "@/lib/holdings-metrics";
import type { Holding } from "@/types";

const GROUP_KEY = "stock-watcher-holdings-group";

function subscribeGroup(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("holdings-group", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("holdings-group", onStoreChange);
  };
}

function readGroup(): HoldingsGroupBy {
  const raw = window.localStorage.getItem(GROUP_KEY);
  if (raw === "status" || raw === "sector" || raw === "none") return raw;
  return "none";
}

function sortValue(h: Holding, field: HoldingsSortField): string | number {
  switch (field) {
    case "company_name":
      return (h.company_name || h.ticker || "").toLowerCase();
    case "ticker":
      return (h.ticker || "").toLowerCase();
    case "quantity":
      return h.quantity ?? 0;
    case "avg_cost":
      return h.avg_buy_price ?? 0;
    case "ltp":
      return h.current_price ?? 0;
    case "invested":
      return h.invested ?? 0;
    case "pnl":
      return h.pnl ?? 0;
    case "pnl_percent":
      return h.pnl_percent ?? 0;
    case "current_value":
      return h.current_value ?? holdingValue(h);
    case "day_change":
      return (Number(h.day_change) || 0) * (Number(h.quantity) || 0);
    case "weight":
      return holdingValue(h);
    case "status":
      return (h.status || "").toLowerCase();
  }
}

export default function HoldingsPage() {
  const search = useUIStore((s) => s.searchQuery);
  const setSearch = useUIStore((s) => s.setSearchQuery);
  const status = useUIStore((s) => s.statusFilter);
  const setStatus = useUIStore((s) => s.setStatusFilter);
  const sector = useUIStore((s) => s.sectorFilter);
  const setSector = useUIStore((s) => s.setSectorFilter);
  const [sortField, setSortField] = useState<HoldingsSortField>("company_name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [density, setDensity] = useState<HoldingsDensity>("comfortable");
  const [addOpen, setAddOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [compact, setCompact] = useState(false);

  const groupBy = useSyncExternalStore(subscribeGroup, readGroup, () => "none" as HoldingsGroupBy);

  const { data: allHoldings, isLoading } = useHoldings();
  const trades = useTrades();

  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    const onScroll = () => setCompact(main.scrollTop > 72);
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);

  const totals = useMemo(() => computeHoldingsTotals(allHoldings || []), [allHoldings]);
  const xirr = portfolioXirr(trades.data || [], allHoldings || []);

  const sectors = useMemo(() => {
    const names = new Set((allHoldings || []).map(sectorName));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [allHoldings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (allHoldings || []).filter((h) => {
      if (status && h.status !== status) return false;
      if (sector && sectorName(h) !== sector) return false;
      if (!q) return true;
      return (
        (h.ticker || "").toLowerCase().includes(q) ||
        (h.company_name || "").toLowerCase().includes(q) ||
        (h.isin || "").toLowerCase().includes(q) ||
        (h.sector || "").toLowerCase().includes(q)
      );
    });
  }, [allHoldings, search, status, sector]);

  const sorted = useMemo(() => {
    const list = [...filtered];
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
  }, [filtered, sortField, sortDir]);

  const onHeaderSort = (field: HoldingsSortField) => {
    const textSort = field === "ticker" || field === "company_name" || field === "status";
    const sameColumn =
      sortField === field ||
      (field === "ticker" && sortField === "company_name") ||
      (field === "pnl" && sortField === "pnl_percent");
    if (sameColumn) {
      if (sortField !== field) setSortField(field);
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
      return;
    }
    setSortField(field);
    setSortDir(textSort ? "asc" : "desc");
  };

  const setGroupBy = (value: HoldingsGroupBy) => {
    window.localStorage.setItem(GROUP_KEY, value);
    window.dispatchEvent(new Event("holdings-group"));
  };

  return (
    <div className="space-y-4">
      {compact ? (
        <HoldingsSummary holdings={allHoldings || []} loading={isLoading} compact />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl tracking-tight">Holdings</h1>
          <p className="text-sm text-muted-foreground">Positions, weights, and decision status</p>
          <p className="text-xs text-muted-foreground">Weight = current value ÷ portfolio value</p>
        </div>
        <Button variant={addOpen ? "default" : "outline"} size="sm" onClick={() => setAddOpen((v) => !v)}>
          <Plus className="h-4 w-4" /> Add holding
        </Button>
      </div>

      <AddHoldingForm open={addOpen} onClose={() => setAddOpen(false)} />
      {watchlistOpen && (
        <AddHoldingsToWatchlistDialog holdings={allHoldings || []} onClose={() => setWatchlistOpen(false)} />
      )}

      {!compact && (
        <HoldingsSummary
          holdings={allHoldings || []}
          loading={isLoading}
          xirr={xirr}
          xirrLoading={trades.isLoading}
        />
      )}

      {!isLoading && (allHoldings?.length || 0) > 0 && (
        <HoldingsAllocationStrip holdings={allHoldings || []} activeSector={sector} onSelect={setSector} />
      )}

      <HoldingsToolbar
        search={search}
        onSearch={setSearch}
        sectors={sectors}
        sector={sector}
        onSector={setSector}
        status={status}
        onStatus={setStatus}
        sortField={sortField}
        onSortField={setSortField}
        sortDir={sortDir}
        onSortDir={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
        density={density}
        onDensity={setDensity}
        groupBy={groupBy}
        onGroupBy={setGroupBy}
        onExport={() => exportHoldingsCsv(sorted)}
        onAddWatchlist={() => setWatchlistOpen(true)}
        watchlistDisabled={!allHoldings?.length}
      />

      <div className="hidden md:block">
        <HoldingsTable
          data={sorted}
          loading={isLoading}
          density={density}
          groupBy={groupBy}
          portfolioValue={totals.current}
          sortField={sortField}
          sortDir={sortDir}
          onSort={onHeaderSort}
          emptyAction={() => setAddOpen(true)}
        />
      </div>

      <div className="space-y-2 md:hidden">
        {isLoading &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
        {!isLoading &&
          sorted.map((h) => (
            <HoldingCard key={h.id} holding={h} portfolioValue={totals.current} />
          ))}
        {!isLoading && sorted.length === 0 && (
          <HoldingsTable
            data={[]}
            density={density}
            groupBy="none"
            portfolioValue={0}
            emptyAction={() => setAddOpen(true)}
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <BuyMoreCalculator />
        <SellCalculator />
      </div>
    </div>
  );
}
