"use client";

import { StatusChip } from "@/components/reports/status-chip";
import { EmptyState } from "@/components/reports/empty-state";
import type { ActivityEvent } from "@/lib/reports-activity";
import { formatCount, formatTimestamp } from "@/lib/reports-format";

export function HistoryTable({
  rows,
  showErrorDetails = false,
  emptyTitle = "No history yet",
  emptyDescription = "Imports, exports, and NSE master syncs will appear here after you run them.",
}: {
  rows: ActivityEvent[];
  showErrorDetails?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-border/60">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Timestamp</th>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">File / Report</th>
            <th className="px-3 py-2 font-medium">Records</th>
            <th className="px-3 py-2 font-medium">Status</th>
            {showErrorDetails && <th className="px-3 py-2 font-medium">Error details</th>}
            <th className="px-3 py-2 font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-border/40">
              <td className="px-3 py-2 tabular-nums text-muted-foreground">
                {formatTimestamp(row.at)}
              </td>
              <td className="px-3 py-2 capitalize">{row.kind}</td>
              <td className="px-3 py-2">{row.name}</td>
              <td className="px-3 py-2 tabular-nums">{formatCount(row.records)}</td>
              <td className="px-3 py-2">
                <StatusChip status={row.status} />
              </td>
              {showErrorDetails && (
                <td className="max-w-[240px] truncate px-3 py-2 text-xs text-muted-foreground">
                  {row.detail || "—"}
                </td>
              )}
              <td className="px-3 py-2 text-xs text-muted-foreground">
                {row.kind === "export" ? "Download again from Export" : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
