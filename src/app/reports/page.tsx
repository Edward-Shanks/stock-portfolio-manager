"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useReports } from "@/hooks/use-portfolio";
import { filterHistory, useReportsHistory, type HistoryFilter } from "@/hooks/use-reports-history";
import { DataHealthCard } from "@/components/reports/data-health-card";
import { HistoryTable } from "@/components/reports/history-table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatPct, pnlClass } from "@/lib/utils";
import { cn } from "@/lib/utils";

const FILTERS: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "imports", label: "Imports" },
  { id: "exports", label: "Exports" },
  { id: "errors", label: "Errors" },
  { id: "sync", label: "Sync logs" },
];

function OverviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const { data, isLoading } = useReports();
  const history = useReportsHistory();
  const [open, setOpen] = useState(true);
  const filter = (searchParams.get("filter") as HistoryFilter) || "all";

  useEffect(() => {
    if (tab === "import" || tab === "trading") router.replace("/reports/import");
    if (tab === "exports") router.replace("/reports/export");
  }, [tab, router]);

  const summary = data?.summary as Record<string, number> | undefined;
  const pnl = summary?.overall_pnl;
  const rows = useMemo(
    () => filterHistory(history.rows, { filter }).slice(0, 5),
    [history.rows, filter]
  );

  const setFilter = (next: HistoryFilter) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("filter");
    else params.set("filter", next);
    const qs = params.toString();
    router.replace(qs ? `/reports?${qs}` : "/reports");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-12 gap-6">
        <section className="col-span-12 rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm transition-shadow hover:shadow-md">
          <h2 className="font-heading text-lg font-semibold">Portfolio report snapshot</h2>
          <p className="mt-1 text-xs text-muted-foreground">Latest valuation used by exports</p>
          {isLoading ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Metric label="Total value" value={formatINR(summary?.current_value ?? summary?.portfolio_value)} />
              <Metric label="Invested" value={formatINR(summary?.invested_amount)} />
              <Metric
                label="Unrealised P&L"
                value={formatINR(pnl)}
                hint={formatPct(summary?.overall_return_pct)}
                className={pnlClass(pnl)}
              />
            </div>
          )}
          {!isLoading && (
            <p className={cn("mt-3 text-xs", pnlClass(pnl))}>
              Trend {pnl != null && pnl >= 0 ? "up" : "down"} · {formatPct(summary?.overall_return_pct)} vs invested
            </p>
          )}
        </section>

        <div className="col-span-12">
          <DataHealthCard />
        </div>
      </div>

      <section className="rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm">
        <button
          type="button"
          className="flex w-full items-center justify-between text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="font-heading text-lg font-semibold">History</span>
          <span className="text-xs text-muted-foreground">{open ? "Collapse" : "Expand"}</span>
        </button>
        {open && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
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
            <HistoryTable rows={rows} />
            <Link href="/reports/history" className="inline-flex text-sm font-medium text-primary hover:underline">
              View full history
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-lg font-semibold tabular-nums", className)}>{value}</p>
      {hint && <p className={cn("text-xs", className)}>{hint}</p>}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <OverviewContent />
    </Suspense>
  );
}
