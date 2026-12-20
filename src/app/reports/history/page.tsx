"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HistoryTable } from "@/components/reports/history-table";
import { filterHistory, useReportsHistory, type HistoryFilter } from "@/hooks/use-reports-history";
import { cn } from "@/lib/utils";

const FILTERS: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "imports", label: "Imports" },
  { id: "exports", label: "Exports" },
  { id: "errors", label: "Errors" },
  { id: "sync", label: "Sync logs" },
];

const PAGE = 20;

function HistoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const history = useReportsHistory();
  const filter = (searchParams.get("filter") as HistoryFilter) || "all";
  const query = searchParams.get("q") || "";
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";
  const [page, setPage] = useState(1);

  const setParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (!value || value === "all") params.delete(key);
    else params.set(key, value);
    const qs = params.toString();
    router.replace(qs ? `/reports/history?${qs}` : "/reports/history");
    setPage(1);
  };

  const filtered = useMemo(
    () => filterHistory(history.rows, { filter, query, from, to }),
    [history.rows, filter, query, from, to]
  );
  const visible = filtered.slice(0, page * PAGE);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setParam("filter", f.id)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              filter === f.id
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border text-muted-foreground"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-xs text-muted-foreground">
          Search file or report
          <input
            value={query}
            onChange={(e) => setParam("q", e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
            placeholder="Filename or report"
          />
        </label>
        <label className="text-xs text-muted-foreground">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setParam("from", e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
          />
        </label>
        <label className="text-xs text-muted-foreground">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setParam("to", e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
          />
        </label>
      </div>
      <HistoryTable
        rows={visible}
        showErrorDetails
        emptyTitle="No matching history"
        emptyDescription="Try another filter, or import a file to create the first entry."
      />
      {visible.length < filtered.length && (
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => setPage((p) => p + 1)}
        >
          Load more
        </button>
      )}
    </div>
  );
}

export default function ReportsHistoryPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <HistoryContent />
    </Suspense>
  );
}
