"use client";

import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/reports/status-chip";
import { EmptyState } from "@/components/reports/empty-state";
import { useReportsHistory } from "@/hooks/use-reports-history";
import { formatTimestamp } from "@/lib/reports-format";

export function RecentActivityCard() {
  const { rows, isLoading } = useReportsHistory();
  const recent = rows.slice(0, 5);

  return (
    <section className="rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-lg font-semibold">Recent activity</h2>
          <p className="mt-1 text-xs text-muted-foreground">Imports, exports, errors, and syncs</p>
        </div>
        <Link
          href="/reports/history"
          className="text-xs font-medium text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          View full history
        </Link>
      </div>
      <div className="mt-4 space-y-2">
        {isLoading && (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </>
        )}
        {!isLoading && recent.length === 0 && (
          <EmptyState
            title="No activity yet"
            description="Import a file or export a report to start the log."
            className="py-8"
          />
        )}
        {!isLoading &&
          recent.map((row) => (
            <div
              key={row.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-border/50 bg-muted/20 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <p className="text-[11px] capitalize text-muted-foreground">
                  {row.kind} · {formatTimestamp(row.at)}
                </p>
              </div>
              <StatusChip status={row.status} />
            </div>
          ))}
      </div>
    </section>
  );
}
