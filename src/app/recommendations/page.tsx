"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useHoldings, useRecommendations } from "@/hooks/use-portfolio";
import { AttentionStrip } from "@/components/recommendations/attention-strip";
import { RecommendationDrawer } from "@/components/recommendations/recommendation-drawer";
import { RecommendationSummary } from "@/components/recommendations/recommendation-summary";
import { RecommendationTable } from "@/components/recommendations/recommendation-table";
import { RecommendationToolbar } from "@/components/recommendations/recommendation-toolbar";
import { SignalCard } from "@/components/recommendations/signal-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  STATUS_ORDER,
  STATUS_SEVERITY,
  filterLabel,
  matchesFilter,
  sectorOf,
  sortValue,
  suggestedCapital,
  type RecommendationFilter,
  type RecommendationSortField,
  type RecommendationViewMode,
} from "@/lib/recommendation-view";
import { formatINR, cn } from "@/lib/utils";
import type { Recommendation } from "@/types";

export default function RecommendationsPage() {
  const { data, isLoading } = useRecommendations();
  const { data: holdings, isLoading: holdingsLoading } = useHoldings();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<RecommendationFilter>("ALL");
  const [sector, setSector] = useState<string | null>(null);
  const [sortField, setSortField] = useState<RecommendationSortField>("company_name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [view, setView] = useState<RecommendationViewMode>("cards");
  const [grouped, setGrouped] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  const holdingById = useMemo(
    () => Object.fromEntries((holdings || []).map((holding) => [holding.id, holding])),
    [holdings]
  );

  const loading = isLoading || holdingsLoading;

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data || []).filter((rec) => {
      const holding = holdingById[rec.holding_id];
      if (sector && sectorOf(holding) !== sector) return false;
      if (!q) return true;
      return (
        (rec.ticker || "").toLowerCase().includes(q) ||
        (rec.company_name || "").toLowerCase().includes(q) ||
        (holding?.isin || "").toLowerCase().includes(q) ||
        (holding?.sector || "").toLowerCase().includes(q) ||
        (rec.reasoning || "").toLowerCase().includes(q)
      );
    });
  }, [data, holdingById, search, sector]);

  const counts = useMemo(() => {
    const next: Record<string, number> = { ALL: searched.length };
    for (const rec of searched) next[rec.status] = (next[rec.status] || 0) + 1;
    return next;
  }, [searched]);

  const filtered = useMemo(() => {
    const list = searched.filter((rec) => matchesFilter(rec, holdingById[rec.holding_id], filter));
    list.sort((a, b) => {
      const av = sortValue(a, holdingById[a.holding_id], sortField);
      const bv = sortValue(b, holdingById[b.holding_id], sortField);
      const cmp =
        typeof av === "string" && typeof bv === "string"
          ? av.localeCompare(bv, "en", { sensitivity: "base" })
          : (av as number) - (bv as number);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [searched, holdingById, filter, sortField, sortDir]);

  const summary = useMemo(() => {
    const rows = data || [];
    return {
      actNow: rows.filter((rec) => rec.status === "SELL_NOW" || rec.status === "REVIEW").length,
      accumulate: rows.filter((rec) => rec.status === "ACCUMULATE").length,
      onWatch: rows.filter((rec) => rec.status === "WATCH" || rec.status === "HOLD").length,
      capital: rows.reduce((sum, rec) => sum + suggestedCapital(rec, holdingById[rec.holding_id]), 0),
    };
  }, [data, holdingById]);

  const attention = useMemo(() => {
    const ranked = [...(data || [])].sort((a, b) => {
      const severity = (STATUS_SEVERITY[a.status] ?? 9) - (STATUS_SEVERITY[b.status] ?? 9);
      if (severity !== 0) return severity;
      return (holdingById[b.holding_id]?.invested || 0) - (holdingById[a.holding_id]?.invested || 0);
    });
    const urgent = ranked.filter((rec) => (STATUS_SEVERITY[rec.status] ?? 9) <= 3);
    return (urgent.length >= 3 ? urgent : ranked).slice(0, 5);
  }, [data, holdingById]);

  const sectors = useMemo(() => {
    const names = new Set((data || []).map((rec) => sectorOf(holdingById[rec.holding_id])));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [data, holdingById]);

  const groups = useMemo(() => {
    if (!grouped) return [{ status: "", rows: filtered }];
    const map = new Map<string, Recommendation[]>();
    for (const status of STATUS_ORDER) map.set(status, []);
    for (const rec of filtered) {
      const list = map.get(rec.status) || [];
      list.push(rec);
      map.set(rec.status, list);
    }
    return [...map.entries()]
      .filter(([, rows]) => rows.length > 0)
      .map(([status, rows]) => ({ status, rows }));
  }, [filtered, grouped]);

  const activeChips = [
    search.trim() ? { id: "search", label: `Search: ${search.trim()}` } : null,
    filter !== "ALL" ? { id: "filter", label: filterLabel(filter) } : null,
    sector ? { id: "sector", label: sector } : null,
  ].filter((chip): chip is { id: string; label: string } => chip != null);

  const resetFilters = () => {
    setSearch("");
    setFilter("ALL");
    setSector(null);
  };

  const openRec = (data || []).find((rec) => rec.holding_id === openId) || null;
  const fadeKey = `${filter}|${sector}|${search}|${sortField}|${sortDir}|${view}|${grouped}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl tracking-tight">Recommendations</h1>
        <p className="text-sm text-muted-foreground">Rule-based hold, sell, and accumulate signals</p>
      </div>

      <RecommendationSummary
        loading={loading}
        actNow={summary.actNow}
        accumulate={summary.accumulate}
        onWatch={summary.onWatch}
        capital={summary.capital}
        active={filter}
        onSelect={setFilter}
      />

      {!loading && <AttentionStrip items={attention} holdingById={holdingById} onOpen={setOpenId} />}

      <RecommendationToolbar
        search={search}
        onSearch={setSearch}
        filter={filter}
        onFilter={setFilter}
        counts={counts}
        sectors={sectors}
        sector={sector}
        onSector={setSector}
        sortField={sortField}
        onSortField={setSortField}
        sortDir={sortDir}
        onSortDir={() => setSortDir((dir) => (dir === "asc" ? "desc" : "asc"))}
        view={view}
        onView={setView}
        grouped={grouped}
        onGrouped={setGrouped}
        activeChips={activeChips}
        onClearChip={(id) => {
          if (id === "search") setSearch("");
          if (id === "filter") setFilter("ALL");
          if (id === "sector") setSector(null);
        }}
      />

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-card/70 px-6 py-12 text-center shadow-sm shadow-black/5">
          <p className="font-heading text-base font-semibold">
            {(data || []).length === 0 ? "No recommendations yet" : "No recommendations match these filters"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {(data || []).length === 0
              ? "Import holdings and refresh prices to generate signals."
              : "Clear search, status, or sector to see the full list."}
          </p>
          {(data || []).length > 0 && (
            <button
              type="button"
              className="mt-4 rounded-2xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={resetFilters}
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div key={fadeKey} className="rec-fade space-y-4">
          {groups.map((group) => {
            const invested = group.rows.reduce((sum, rec) => sum + (holdingById[rec.holding_id]?.invested || 0), 0);
            const closed = !!collapsed[group.status];
            return (
              <section key={group.status || "all"} className="space-y-3">
                {grouped && (
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-2xl bg-muted/40 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-expanded={!closed}
                    onClick={() => setCollapsed((prev) => ({ ...prev, [group.status]: !prev[group.status] }))}
                  >
                    <span className="inline-flex items-center gap-2 text-sm font-medium">
                      <ChevronDown className={cn("h-4 w-4 transition-transform", closed && "-rotate-90")} />
                      {filterLabel(group.status as RecommendationFilter)}
                      <span className="text-xs text-muted-foreground">{group.rows.length}</span>
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">Invested {formatINR(invested, 0)}</span>
                  </button>
                )}
                {!closed && view === "table" && (
                  <RecommendationTable rows={group.rows} holdingById={holdingById} onOpen={setOpenId} />
                )}
                {!closed && (
                  <div className={cn("grid gap-3", view === "table" ? "md:hidden" : "md:grid-cols-2")}>
                    {group.rows.map((rec) => (
                      <SignalCard
                        key={rec.holding_id}
                        rec={rec}
                        holding={holdingById[rec.holding_id]}
                        onOpen={() => setOpenId(rec.holding_id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <RecommendationDrawer
        key={openId || "closed"}
        rec={openRec}
        holding={openRec ? holdingById[openRec.holding_id] : undefined}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
