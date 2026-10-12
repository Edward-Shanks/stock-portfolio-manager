"use client";

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpWideNarrow } from "lucide-react";
import { useHoldings, useRecommendations } from "@/hooks/use-portfolio";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatINR, formatNumber } from "@/lib/utils";
import type { Holding, Recommendation } from "@/types";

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
  | "avg_buy_price"
  | "current_price"
  | "invested"
  | "pnl"
  | "pnl_percent";

type SortDir = "asc" | "desc";

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: "company_name", label: "Company name" },
  { value: "quantity", label: "Total qty" },
  { value: "avg_buy_price", label: "Avg buy" },
  { value: "current_price", label: "LTP" },
  { value: "invested", label: "Invested amount" },
  { value: "pnl", label: "Return amount" },
  { value: "pnl_percent", label: "Return %" },
];

function sortValue(
  r: Recommendation,
  h: Holding | undefined,
  field: SortField
): string | number {
  switch (field) {
    case "company_name":
      return (r.company_name || r.ticker || "").toLowerCase();
    case "quantity":
      return h?.quantity ?? 0;
    case "avg_buy_price":
      return h?.avg_buy_price ?? 0;
    case "current_price":
      return h?.current_price ?? 0;
    case "invested":
      return h?.invested ?? 0;
    case "pnl":
      return h?.pnl ?? 0;
    case "pnl_percent":
      return h?.pnl_percent ?? 0;
  }
}

export default function RecommendationsPage() {
  const { data, isLoading } = useRecommendations();
  const { data: holdings } = useHoldings();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>("company_name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const holdingById = useMemo(
    () => Object.fromEntries((holdings || []).map((h) => [h.id, h])),
    [holdings]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = [...(data || [])];

    if (status) {
      list = list.filter((r) => r.status === status);
    }
    if (q) {
      list = list.filter((r) => {
        const h = holdingById[r.holding_id];
        return (
          (r.ticker || "").toLowerCase().includes(q) ||
          (r.company_name || "").toLowerCase().includes(q) ||
          (h?.isin || "").toLowerCase().includes(q) ||
          (h?.sector || "").toLowerCase().includes(q) ||
          (r.reasoning || "").toLowerCase().includes(q)
        );
      });
    }

    list.sort((a, b) => {
      const av = sortValue(a, holdingById[a.holding_id], sortField);
      const bv = sortValue(b, holdingById[b.holding_id], sortField);
      let cmp = 0;
      if (typeof av === "string" && typeof bv === "string") {
        cmp = av.localeCompare(bv, "en", { sensitivity: "base" });
      } else {
        cmp = (av as number) - (bv as number);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [data, holdingById, search, status, sortField, sortDir]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">
          Recommendations
        </h1>
        <p className="text-sm text-muted-foreground">
          Rule-based hold / sell / accumulate signals with reasoning
        </p>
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

      {isLoading && <p className="text-muted-foreground">Loading…</p>}

      <div className="space-y-3">
        {filtered.map((r) => {
          const h = holdingById[r.holding_id];
          return (
            <Card key={r.holding_id}>
              <CardContent className="flex flex-col gap-3 p-5 md:flex-row md:items-start md:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <p className="font-heading text-xl">
                      {r.ticker || "—"}
                    </p>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">{r.company_name}</p>
                  <p className="max-w-3xl text-sm leading-relaxed">{r.reasoning}</p>
                </div>
                <div className="grid min-w-[240px] grid-cols-2 gap-2 text-sm sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Qty</p>
                    <p className="font-medium tabular-nums">
                      {h ? formatNumber(h.quantity, 0) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Avg Buy</p>
                    <p className="font-medium tabular-nums">
                      {h ? formatINR(h.avg_buy_price) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">LTP</p>
                    <p className="font-medium tabular-nums">
                      {h ? formatINR(h.current_price) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Sell</p>
                    <p className="font-medium tabular-nums">
                      {formatINR(r.recommended_sell_price)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Buy</p>
                    <p className="font-medium tabular-nums">
                      {formatINR(r.recommended_buy_price)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Sug. Qty</p>
                    <p className="font-medium tabular-nums">
                      {r.suggested_buy_qty != null
                        ? formatNumber(r.suggested_buy_qty, 0)
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">New Avg</p>
                    <p className="font-medium tabular-nums">
                      {formatINR(r.new_avg_price)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">RSI</p>
                    <p className="font-medium tabular-nums">
                      {r.extras?.rsi != null ? formatNumber(Number(r.extras.rsi), 1) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">SMA20</p>
                    <p className="font-medium tabular-nums">
                      {r.extras?.sma20 != null ? formatINR(Number(r.extras.sma20)) : "—"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
        {!isLoading && filtered.length === 0 && (
          <p className="text-muted-foreground">
            {(data || []).length === 0
              ? "No recommendations yet. Import holdings and refresh prices."
              : "No recommendations match your filters."}
          </p>
        )}
      </div>
    </div>
  );
}
