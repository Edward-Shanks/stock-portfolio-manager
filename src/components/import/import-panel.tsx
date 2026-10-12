"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, CloudDownload, Download, Upload } from "lucide-react";
import {
  useImportMaster,
  useMasterStatus,
  usePreviewHoldings,
  usePreviewWatchlist,
  useRefreshPrices,
  useSyncMasterFromAzure,
  useSyncMasterFromLocal,
} from "@/hooks/use-portfolio";
import { runHoldingsImport, runWatchlistImport } from "@/lib/import-runner";
import type { ImportPreviewRow, WatchlistImportPreviewRow } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { useImportProgressStore } from "@/store/import-progress-store";
import { TradingFileUpload } from "@/components/broker-trades/trading-file-upload";

const STEPS = ["Upload", "Validate", "Match ISIN", "Preview", "Import"];

export function ImportPanel() {
  const [step, setStep] = useState(0);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [meta, setMeta] = useState({ total: 0, matched: 0, unmatched: 0, duplicates: 0 });
  const [wlStep, setWlStep] = useState(0);
  const [wlRows, setWlRows] = useState<WatchlistImportPreviewRow[]>([]);
  const [wlMeta, setWlMeta] = useState({
    total: 0,
    matched: 0,
    unmatched: 0,
    duplicates: 0,
    file_duplicates: 0,
    portal_duplicates: 0,
    importable: 0,
    buckets_needed: 0,
  });

  const preview = usePreviewHoldings();
  const wlPreview = usePreviewWatchlist();
  const master = useImportMaster();
  const syncMaster = useSyncMasterFromAzure();
  const syncLocal = useSyncMasterFromLocal();
  const { data: masterStatus } = useMasterStatus();
  const refresh = useRefreshPrices();
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");
  const importJobs = useImportProgressStore((s) => s.jobs);
  const holdingsImporting = importJobs.some(
    (j) => j.kind === "holdings" && j.status === "running"
  );
  const watchlistImporting = importJobs.some(
    (j) => j.kind === "watchlist" && j.status === "running"
  );

  const onHoldingsFile = async (file: File) => {
    try {
      setStep(1);
      const res = await preview.mutateAsync(file);
      setRows(res.rows);
      setMeta({
        total: res.total,
        matched: res.matched,
        unmatched: res.unmatched,
        duplicates: res.duplicates,
      });
      setStep(3);
      toast.success("Validated & matched ISINs");
    } catch (e) {
      setStep(0);
      toast.error(e instanceof Error ? e.message : "Validation failed");
    }
  };

  const onWatchlistFile = async (file: File) => {
    try {
      setWlStep(1);
      const res = await wlPreview.mutateAsync(file);
      setWlRows(res.rows);
      setWlMeta({
        total: res.total,
        matched: res.matched,
        unmatched: res.unmatched,
        duplicates: res.duplicates,
        file_duplicates: res.file_duplicates ?? 0,
        portal_duplicates: res.portal_duplicates ?? 0,
        importable: res.importable ?? res.rows.filter((r) => r.status !== "error" && !r.duplicate).length,
        buckets_needed: res.buckets_needed ?? 0,
      });
      setWlStep(3);
      const skipped = (res.file_duplicates ?? 0) + (res.portal_duplicates ?? 0);
      toast.success(
        skipped
          ? `Validated — ${res.importable ?? 0} to import, ${skipped} duplicates skipped`
          : "Watchlist CSV validated"
      );
    } catch (e) {
      setWlStep(0);
      toast.error(e instanceof Error ? e.message : "Watchlist validation failed");
    }
  };

  const onMasterFile = async (file: File) => {
    try {
      const res = await master.mutateAsync(file);
      toast.success(`Master imported: ${res.success}/${res.total}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Master import failed");
    }
  };

  const onSyncAzure = async () => {
    try {
      const res = await syncMaster.mutateAsync(true);
      if (res.skipped) {
        toast.message(`Master already loaded (${res.success} stocks)`);
      } else {
        toast.success(`Synced from Azure: ${res.success}/${res.total}`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Azure sync failed");
    }
  };

  const onSyncLocal = async () => {
    try {
      const res = await syncLocal.mutateAsync(true);
      if (res.skipped) {
        toast.message(`Master already loaded (${res.success} stocks)`);
      } else {
        toast.success(
          `Reloaded from stock_list_database.csv: ${res.success}/${res.total}`
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Local master reload failed");
    }
  };

  const doImport = () => {
    if (holdingsImporting) {
      toast.message("Holdings import already in progress — see the progress card");
      return;
    }
    setStep(4);
    toast.message("Import started — you can navigate away; progress stays visible");
    void runHoldingsImport(rows).then(() => refresh.mutate());
  };

  const doWatchlistImport = () => {
    if (watchlistImporting) {
      toast.message("Watchlist import already in progress — see the progress card");
      return;
    }
    setWlStep(4);
    toast.message("Import started — you can navigate away; progress stays visible");
    void runWatchlistImport(wlRows);
  };

  const validRows = useMemo(() => rows.filter((r) => r.status !== "error"), [rows]);
  const validWlRows = useMemo(
    () => wlRows.filter((r) => r.status !== "error" && !r.duplicate),
    [wlRows]
  );

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        NSE master (`data/stock_list_database.csv`) is the ISIN ↔ symbol source of truth for
        holdings, watchlist, and trading-file imports. Broker company names are ignored for
        identity.
      </p>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-foreground">NSE Master Database</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Canonical ISIN → symbol / company mapping. Prefer{" "}
            <code className="text-[11px]">data/stock_list_database.csv</code> (auto-loaded on
            startup if empty). Broker names vary — matching uses ISIN, then symbol.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span
              className={cn(
                "rounded-md px-2 py-0.5 text-[11px] uppercase tracking-wider",
                masterStatus?.ready
                  ? "bg-gain/15 text-gain"
                  : "bg-amber-500/15 text-amber-400"
              )}
            >
              {masterStatus?.ready ? "Ready" : "Not loaded"}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {masterStatus?.count?.toLocaleString("en-IN") ?? "—"} stocks
            </span>
            {masterStatus?.local_csv_exists === false && (
              <span className="text-xs text-amber-400">Local CSV missing</span>
            )}
            {masterStatus?.configured === false && (
              <span className="text-xs text-muted-foreground">Azure optional</span>
            )}
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                disabled={syncLocal.isPending || masterStatus?.local_csv_exists === false}
                onClick={onSyncLocal}
              >
                <Download className={cn("h-4 w-4", syncLocal.isPending && "animate-pulse")} />
                {syncLocal.isPending ? "Reloading…" : "Reload stock_list_database.csv"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={syncMaster.isPending || masterStatus?.configured === false}
                onClick={onSyncAzure}
              >
                <CloudDownload className={cn("h-4 w-4", syncMaster.isPending && "animate-pulse")} />
                {syncMaster.isPending ? "Syncing…" : "Sync from Azure"}
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground hover:bg-accent/40">
                <Upload className="h-3.5 w-3.5" />
                CSV fallback
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && onMasterFile(e.target.files[0])}
                />
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Broker Holdings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Required: ISIN, Quantity, Average Buy Price. Optional: Exchange, Notes, Sector.
            </p>
            <a
              href="/samples/holdings-sample.csv"
              download
              className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download example template
            </a>
            <div className="flex flex-wrap gap-2">
              {STEPS.map((s, i) => (
                <div
                  key={s}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
                    i <= step
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "text-muted-foreground"
                  )}
                >
                  {i < step ? <Check className="h-3 w-3" /> : <span>{i + 1}</span>}
                  {s}
                </div>
              ))}
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-8 hover:bg-accent/40">
              <Upload className="h-6 w-6 text-primary" />
              <span className="text-sm">Upload holdings CSV</span>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onHoldingsFile(e.target.files[0])}
              />
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Watchlist Stocks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Required: Symbol, Trade Company. Preferred:{" "}
              <code className="text-[11px]">isin_number</code>. Optional: Finance Instrument ID
              (BSE code — not every stock has one) and Exchange. LTP uses Symbol/ISIN first; BSE
              code only if those fail.
            </p>
            <a
              href="/samples/watchlist-sample.csv"
              download
              className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download example template
            </a>
            <div className="flex flex-wrap gap-2">
              {STEPS.map((s, i) => (
                <div
                  key={s}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
                    i <= wlStep
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "text-muted-foreground"
                  )}
                >
                  {i < wlStep ? <Check className="h-3 w-3" /> : <span>{i + 1}</span>}
                  {s}
                </div>
              ))}
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-8 hover:bg-accent/40">
              <Upload className="h-6 w-6 text-primary" />
              <span className="text-sm">Upload watchlist CSV</span>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onWatchlistFile(e.target.files[0])}
              />
            </label>
          </CardContent>
        </Card>
      </div>

      <TradingFileUpload />

      {rows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-foreground">Holdings preview</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {meta.total} rows · {meta.matched} matched · {meta.unmatched} unmatched ·{" "}
                {meta.duplicates} duplicates
              </p>
            </div>
            <Button onClick={doImport} disabled={holdingsImporting || validRows.length === 0}>
              {holdingsImporting ? "Importing…" : `Import ${validRows.length} rows`}
            </Button>
          </CardHeader>
          <CardContent>
            <div className="max-h-[420px] overflow-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {["Row", "ISIN", "Ticker", "Company", "Qty", "Avg", "Match", "Msg"].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-[11px] uppercase">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.row} className="border-t border-border/40">
                      <td className="px-3 py-2">{r.row}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.isin}</td>
                      <td className="px-3 py-2">{r.ticker || "—"}</td>
                      <td className="px-3 py-2">{r.company_name || "—"}</td>
                      <td className="px-3 py-2 tabular-nums">{r.quantity}</td>
                      <td className="px-3 py-2 tabular-nums">{r.avg_buy_price}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[10px] uppercase",
                            r.matched
                              ? "bg-gain/15 text-gain"
                              : "bg-amber-500/15 text-amber-400"
                          )}
                        >
                          {r.matched ? "Matched" : "Unavailable"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{r.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {wlRows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-foreground">Watchlist preview</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {wlMeta.total} rows · {wlMeta.importable} importable · {wlMeta.matched} in master ·{" "}
                {wlMeta.file_duplicates} dup in file · {wlMeta.portal_duplicates} already on portal
                {wlMeta.buckets_needed > 1
                  ? ` · will use ~${wlMeta.buckets_needed} buckets (max 100 each)`
                  : ""}
              </p>
            </div>
            <Button
              onClick={doWatchlistImport}
              disabled={watchlistImporting || validWlRows.length === 0}
            >
              {watchlistImporting
                ? "Importing…"
                : `Add ${validWlRows.length} to watchlist`}
            </Button>
          </CardHeader>
          <CardContent>
            <div className="max-h-[420px] overflow-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {[
                      "Row",
                      "Finance Instrument ID",
                      "Symbol",
                      "ISIN",
                      "Trade Company",
                      "Match",
                      "Msg",
                    ].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-[11px] uppercase">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {wlRows.map((r) => (
                    <tr key={r.row} className="border-t border-border/40">
                      <td className="px-3 py-2">{r.row}</td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {r.finance_instrument_id || "—"}
                      </td>
                      <td className="px-3 py-2">{r.ticker || "—"}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.isin || "—"}</td>
                      <td className="px-3 py-2">{r.company_name || "—"}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[10px] uppercase",
                            r.status === "error"
                              ? "bg-loss/15 text-loss"
                              : r.duplicate
                                ? "bg-amber-500/15 text-amber-400"
                                : r.matched
                                  ? "bg-gain/15 text-gain"
                                  : "bg-muted text-muted-foreground"
                          )}
                        >
                          {r.status === "error"
                            ? "Error"
                            : r.duplicate_in_file
                              ? "Dup in file"
                              : r.duplicate_on_portal || r.duplicate
                                ? "On portal"
                                : r.matched
                                  ? "Matched"
                                  : "OK"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{r.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
