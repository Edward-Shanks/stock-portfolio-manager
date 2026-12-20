"use client";

import { useEffect, useMemo, useState } from "react";
import { useBrokerTradeImports } from "@/hooks/use-broker-trades";
import { useMasterStatus } from "@/hooks/use-portfolio";
import {
  loadActivity,
  type ActivityEvent,
  type ActivityKind,
} from "@/lib/reports-activity";

export type HistoryFilter = "all" | "imports" | "exports" | "errors" | "sync";

export function useReportsHistory() {
  const master = useMasterStatus();
  const broker = useBrokerTradeImports();
  const [local, setLocal] = useState<ActivityEvent[]>([]);

  useEffect(() => {
    const read = () => setLocal(loadActivity());
    read();
    window.addEventListener("reports-activity", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("reports-activity", read);
      window.removeEventListener("storage", read);
    };
  }, []);

  const rows = useMemo(() => {
    const merged: ActivityEvent[] = [...local];
    const seen = new Set(local.map((e) => `${e.kind}|${e.name}|${e.at}`));

    if (master.data?.last_import?.created_at) {
      const ev: ActivityEvent = {
        id: `master-${master.data.last_import.created_at}`,
        at: master.data.last_import.created_at,
        kind: "sync",
        name: master.data.last_import.filename || "NSE master sync",
        records: master.data.last_import.success_rows ?? master.data.count ?? null,
        status:
          (master.data.last_import.failed_rows || 0) > 0 ? "partial" : "success",
        detail: master.data.last_import.message,
      };
      const key = `${ev.kind}|${ev.name}|${ev.at}`;
      if (!seen.has(key)) merged.push(ev);
    }

    for (const item of broker.data || []) {
      const ev: ActivityEvent = {
        id: `broker-${item.id}`,
        at: item.created_at || new Date(0).toISOString(),
        kind: "import",
        name: item.filename || "Trading file",
        records: item.imported_rows,
        status: item.duplicate_rows > 0 ? "partial" : "success",
        detail: item.duplicate_rows ? `${item.duplicate_rows} duplicate(s) skipped` : null,
      };
      const key = `${ev.kind}|${ev.name}|${ev.at}`;
      if (!seen.has(key)) merged.push(ev);
    }

    return merged.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [local, master.data, broker.data]);

  return {
    rows,
    isLoading: master.isLoading || broker.isLoading,
  };
}

export function filterHistory(
  rows: ActivityEvent[],
  opts: {
    filter: HistoryFilter;
    query?: string;
    from?: string;
    to?: string;
  }
): ActivityEvent[] {
  const q = (opts.query || "").trim().toLowerCase();
  return rows.filter((row) => {
    if (opts.filter === "imports" && row.kind !== "import") return false;
    if (opts.filter === "exports" && row.kind !== "export") return false;
    if (opts.filter === "errors" && row.kind !== "error" && row.status !== "failed") return false;
    if (opts.filter === "sync" && row.kind !== "sync") return false;
    if (q && !row.name.toLowerCase().includes(q) && !(row.detail || "").toLowerCase().includes(q)) {
      return false;
    }
    if (opts.from && new Date(row.at).getTime() < new Date(opts.from).getTime()) return false;
    if (opts.to) {
      const end = new Date(opts.to);
      end.setHours(23, 59, 59, 999);
      if (new Date(row.at).getTime() > end.getTime()) return false;
    }
    return true;
  });
}

export function kindLabel(kind: ActivityKind) {
  return kind;
}
