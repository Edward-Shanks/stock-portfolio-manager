"use client";

import { useMasterStatus, useReports } from "@/hooks/use-portfolio";
import { useReportsHistory } from "@/hooks/use-reports-history";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/reports/status-chip";
import { formatCount, formatTimestamp } from "@/lib/reports-format";
import { type ReactNode } from "react";

export function DataHealthCard() {
  const master = useMasterStatus();
  const reports = useReports();
  const history = useReportsHistory();
  const lastImport = history.rows.find((e) => e.kind === "import")?.at || null;

  const holdings = (reports.data?.holdings as { status?: string; isin?: string | null }[]) || [];
  const unmatched = holdings.filter(
    (h) => !h.isin || (h.status || "").toUpperCase() === "UNAVAILABLE"
  ).length;

  return (
    <section className="rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm transition-shadow hover:shadow-md">
      <h2 className="font-heading text-lg font-semibold">Data health</h2>
      <p className="mt-1 text-xs text-muted-foreground">NSE master, imports, and unmatched ISINs</p>
      {master.isLoading || reports.isLoading ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-2/3" />
        </div>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <HealthItem label="NSE Master" value={<StatusChip status={master.data?.ready ? "ready" : "failed"} label={master.data?.ready ? "Ready" : "Not loaded"} />} />
          <HealthItem label="Stock count" value={formatCount(master.data?.count)} />
          <HealthItem label="Last sync" value={formatTimestamp(master.data?.last_import?.created_at)} />
          <HealthItem label="Unmatched ISINs" value={formatCount(unmatched)} />
          <HealthItem label="Last import" value={formatTimestamp(lastImport)} />
        </dl>
      )}
    </section>
  );
}

function HealthItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}
