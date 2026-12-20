"use client";

import { toast } from "sonner";
import {
  useImportMaster,
  useMasterStatus,
  useSyncMasterFromAzure,
  useSyncMasterFromLocal,
} from "@/hooks/use-portfolio";
import { useAuthStore } from "@/store/auth-store";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/reports/status-chip";
import { recordActivity } from "@/lib/reports-activity";
import { formatCount, formatTimestamp } from "@/lib/reports-format";

export function SystemDataPanel() {
  const master = useMasterStatus();
  const syncLocal = useSyncMasterFromLocal();
  const syncAzure = useSyncMasterFromAzure();
  const importMaster = useImportMaster();
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");

  const onSyncLocal = async () => {
    try {
      const res = await syncLocal.mutateAsync();
      recordActivity({
        kind: "sync",
        name: "Load stock list database",
        records: res.success,
        status: res.skipped ? "partial" : "success",
        detail: res.skipped ? `Already loaded (${res.success})` : null,
      });
      toast[res.skipped ? "message" : "success"](
        res.skipped
          ? `Master already loaded (${res.success} stocks)`
          : `Reloaded from stock_list_database.csv: ${res.success}/${res.total}`
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "Local master reload failed";
      recordActivity({ kind: "error", name: "Load stock list database", records: null, status: "failed", detail: message });
      toast.error(message);
    }
  };

  const onSyncAzure = async () => {
    try {
      const res = await syncAzure.mutateAsync();
      recordActivity({
        kind: "sync",
        name: "Sync from Azure",
        records: res.success,
        status: res.skipped ? "partial" : "success",
      });
      toast[res.skipped ? "message" : "success"](
        res.skipped ? `Master already loaded (${res.success} stocks)` : `Synced from Azure: ${res.success}/${res.total}`
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : "Azure sync failed";
      recordActivity({ kind: "error", name: "Sync from Azure", records: null, status: "failed", detail: message });
      toast.error(message);
    }
  };

  const onMasterFile = async (file: File) => {
    try {
      const res = await importMaster.mutateAsync(file);
      recordActivity({
        kind: "sync",
        name: `CSV fallback · ${file.name}`,
        records: res.success,
        status: res.failed ? "partial" : "success",
      });
      toast.success(`Master imported: ${res.success}/${res.total}`);
      void master.refetch();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Master import failed";
      recordActivity({ kind: "error", name: file.name, records: null, status: "failed", detail: message });
      toast.error(message);
    }
  };

  return (
    <section className="rounded-xl border border-slate-400/30 bg-slate-500/5 px-4 py-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">NSE Master Database</h2>
            {master.isLoading ? (
              <Skeleton className="h-5 w-16" />
            ) : (
              <StatusChip status={master.data?.ready ? "ready" : "failed"} label={master.data?.ready ? "Ready" : "Not loaded"} />
            )}
            {master.isLoading ? (
              <Skeleton className="h-4 w-24" />
            ) : (
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatCount(master.data?.count)} stocks
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              Last synced {formatTimestamp(master.data?.last_import?.created_at)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Canonical ISIN → symbol mapping. Broker company names are ignored for identity.
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-500/25 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 dark:text-sky-200"
              disabled={syncLocal.isPending || master.data?.local_csv_exists === false}
              onClick={() => void onSyncLocal()}
            >
              {syncLocal.isPending ? "Loading…" : "Load stock list database"}
            </button>
            <button
              type="button"
              className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-500/25 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 dark:text-sky-200"
              disabled={syncAzure.isPending || master.data?.configured === false}
              onClick={() => void onSyncAzure()}
            >
              {syncAzure.isPending ? "Syncing…" : "Sync from Azure"}
            </button>
            <label className="cursor-pointer rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-500/25 focus-visible:ring-3 focus-visible:ring-ring/40 dark:text-sky-200">
              CSV fallback
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && void onMasterFile(e.target.files[0])}
              />
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
