"use client";

import { StatusStrip } from "@/components/reports/status-strip";

export function ReportsPageHeader() {
  return (
    <div className="min-w-0 space-y-2">
      <h1 className="font-heading text-3xl tracking-tight">Reports & Data</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Import broker files, manage your NSE master, and export portfolio reports.
      </p>
      <StatusStrip />
    </div>
  );
}
