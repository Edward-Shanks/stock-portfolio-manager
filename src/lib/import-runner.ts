import { api } from "@/lib/api";
import { queryClient } from "@/lib/query-client";
import { getImportProgressStore } from "@/store/import-progress-store";
import { useUIStore } from "@/store/ui-store";
import type { ImportPreviewRow, WatchlistImportPreviewRow } from "@/types";

const BATCH_SIZE = 5;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function postRows<T>(path: string, rows: unknown[], extra: Record<string, string>): Promise<T> {
  const form = new FormData();
  form.append("rows_json", JSON.stringify(rows));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return api.post<T>(path, form);
}

/** Batched holdings commit — progress survives page navigation via Zustand. */
export async function runHoldingsImport(rows: ImportPreviewRow[]): Promise<void> {
  const valid = rows.filter((r) => r.status !== "error");
  const store = getImportProgressStore();
  const jobId = store.startJob({
    kind: "holdings",
    label: "Broker Holdings",
    total: valid.length,
  });

  if (valid.length === 0) {
    store.patchJob(jobId, {
      status: "error",
      message: "No valid rows to import",
      finishedAt: Date.now(),
    });
    return;
  }

  let done = 0;
  let failed = 0;

  try {
    for (const batch of chunk(valid, BATCH_SIZE)) {
      try {
        const res = await postRows<{ success: number; failed: number }>(
          "/import/holdings",
          batch,
          { merge_duplicates: "true" }
        );
        done += res.success ?? 0;
        failed += res.failed ?? 0;
      } catch {
        failed += batch.length;
      }
      store.patchJob(jobId, { done, failed });
    }

    store.patchJob(jobId, {
      status: failed && !done ? "error" : "completed",
      done,
      failed,
      message:
        failed > 0
          ? `Imported ${done} of ${valid.length} (${failed} failed)`
          : `Imported ${done} holdings`,
      finishedAt: Date.now(),
    });
    // New imports land as REVIEW — clear HOLD (etc.) so the table isn't empty.
    useUIStore.getState().setStatusFilter(null);
    useUIStore.getState().setSearchQuery("");

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["holdings"] }),
      queryClient.invalidateQueries({ queryKey: ["portfolio-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["recommendations"] }),
    ]);
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ["holdings"] }),
      queryClient.refetchQueries({ queryKey: ["portfolio-summary"] }),
    ]);
  } catch (e) {
    store.patchJob(jobId, {
      status: "error",
      done,
      failed: valid.length - done,
      message: e instanceof Error ? e.message : "Import failed",
      finishedAt: Date.now(),
    });
  }
}

/** Batched watchlist commit — progress survives page navigation via Zustand. */
export async function runWatchlistImport(rows: WatchlistImportPreviewRow[]): Promise<void> {
  const valid = rows.filter((r) => r.status !== "error" && !r.duplicate);
  const store = getImportProgressStore();
  const jobId = store.startJob({
    kind: "watchlist",
    label: "Watchlist Stocks",
    total: valid.length,
  });

  if (valid.length === 0) {
    store.patchJob(jobId, {
      status: "error",
      message: "No valid rows to import",
      finishedAt: Date.now(),
    });
    return;
  }

  let done = 0;
  let failed = 0;
  let skipped = 0;
  let bucketsCreated = 0;
  const bucketNames = new Set<string>();

  try {
    for (const batch of chunk(valid, BATCH_SIZE)) {
      try {
        const res = await postRows<{
          success: number;
          failed: number;
          skipped: number;
          watchlist_name: string;
          buckets_created?: number;
          buckets?: { id: string; name: string; added: number }[];
        }>("/import/watchlist", batch, { skip_duplicates: "true" });
        done += res.success ?? 0;
        failed += res.failed ?? 0;
        skipped += res.skipped ?? 0;
        bucketsCreated += res.buckets_created ?? 0;
        for (const b of res.buckets ?? []) {
          if (b.name) bucketNames.add(b.name);
        }
        if (!res.buckets?.length && res.watchlist_name) bucketNames.add(res.watchlist_name);
      } catch {
        failed += batch.length;
      }
      store.patchJob(jobId, { done, failed, skipped });
    }

    const names = [...bucketNames].join(", ") || "watchlist";
    const extra =
      [
        skipped > 0 ? `${skipped} skipped (duplicates)` : "",
        bucketsCreated > 0 ? `${bucketsCreated} new bucket(s)` : "",
      ]
        .filter(Boolean)
        .join(" · ") || "";

    store.patchJob(jobId, {
      status: failed && !done ? "error" : "completed",
      done,
      failed,
      skipped,
      message: extra ? `Added ${done} → ${names} (${extra})` : `Added ${done} → ${names}`,
      finishedAt: Date.now(),
    });
    await queryClient.invalidateQueries({ queryKey: ["watchlists"] });
    await queryClient.invalidateQueries({ queryKey: ["watchlist-bucket"] });
  } catch (e) {
    store.patchJob(jobId, {
      status: "error",
      done,
      failed: valid.length - done,
      message: e instanceof Error ? e.message : "Watchlist import failed",
      finishedAt: Date.now(),
    });
  }
}
