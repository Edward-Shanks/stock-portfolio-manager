"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { usePreviewHoldings, usePreviewWatchlist, useRefreshPrices } from "@/hooks/use-portfolio";
import {
  useCommitBrokerTrades,
  usePreviewBrokerTrades,
} from "@/hooks/use-broker-trades";
import { runHoldingsImport, runWatchlistImport } from "@/lib/import-runner";
import { autoMapColumns, parseCsv, remapCsvFile } from "@/lib/reports-csv";
import { recordActivity } from "@/lib/reports-activity";
import { formatFileSize } from "@/lib/reports-format";
import { cn } from "@/lib/utils";
import type { ImportPreviewRow, WatchlistImportPreviewRow } from "@/types";
import { getImportProgressStore } from "@/store/import-progress-store";

export type ImportKind = "holdings" | "watchlist" | "trades";

const STEPS = ["Upload", "Map columns", "Validate", "Preview", "Confirm"] as const;

const HOLDING_FIELDS = [
  { key: "isin", label: "ISIN", canonical: "ISIN", aliases: ["isin", "isin number", "isin_number"], required: true },
  { key: "quantity", label: "Quantity", canonical: "Quantity", aliases: ["quantity", "qty", "shares", "units"], required: true },
  { key: "avg", label: "Average Buy Price", canonical: "Average Buy Price", aliases: ["average buy price", "avg buy price", "avg price", "average price"], required: true },
  { key: "exchange", label: "Exchange", canonical: "Exchange", aliases: ["exchange"], required: false },
  { key: "notes", label: "Notes", canonical: "Notes", aliases: ["notes"], required: false },
  { key: "sector", label: "Sector", canonical: "Sector", aliases: ["sector"], required: false },
];

const WATCHLIST_FIELDS = [
  { key: "symbol", label: "Symbol", canonical: "Symbol", aliases: ["symbol", "ticker"], required: true },
  { key: "company", label: "Trade Company", canonical: "Trade Company", aliases: ["trade company", "company", "company name", "name"], required: true },
  { key: "isin", label: "ISIN", canonical: "isin_number", aliases: ["isin_number", "isin", "isin number"], required: false },
  { key: "fid", label: "Finance Instrument ID", canonical: "Finance Instrument ID", aliases: ["finance instrument id", "fid", "bse code"], required: false },
  { key: "exchange", label: "Exchange", canonical: "Exchange", aliases: ["exchange"], required: false },
];

const TRADE_FIELDS = [
  { key: "stock", label: "Stock name", canonical: "Stock name", aliases: ["stock name", "name"], required: false },
  { key: "symbol", label: "Symbol", canonical: "Symbol", aliases: ["symbol"], required: false },
  { key: "isin", label: "ISIN", canonical: "ISIN", aliases: ["isin"], required: false },
  { key: "type", label: "Type", canonical: "Type", aliases: ["type", "side"], required: true },
  { key: "qty", label: "Quantity", canonical: "Quantity", aliases: ["quantity", "qty"], required: true },
  { key: "value", label: "Value", canonical: "Value", aliases: ["value"], required: false },
  { key: "exchange", label: "Exchange", canonical: "Exchange", aliases: ["exchange"], required: false },
  { key: "order", label: "Exchange Order Id", canonical: "Exchange Order Id", aliases: ["exchange order id", "order id"], required: false },
  { key: "executed", label: "Execution date and time", canonical: "Execution date and time", aliases: ["execution date and time", "execution date"], required: false },
  { key: "status", label: "Order status", canonical: "Order status", aliases: ["order status", "status"], required: false },
];

function fieldsFor(kind: ImportKind) {
  if (kind === "holdings") return HOLDING_FIELDS;
  if (kind === "watchlist") return WATCHLIST_FIELDS;
  return TRADE_FIELDS;
}

async function readHeaders(file: File): Promise<{ headers: string[]; text: string | null }> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") {
    const text = await file.text();
    return { headers: parseCsv(text).headers, text };
  }
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false });
  const headers = (rows[0] || []).map((h) => String(h ?? "").trim()).filter(Boolean);
  const text = XLSX.utils.sheet_to_csv(sheet);
  return { headers, text };
}

export function ImportWizardDrawer({
  kind,
  file,
  onClose,
}: {
  kind: ImportKind;
  file: File;
  onClose: () => void;
}) {
  const fields = fieldsFor(kind);
  const [step, setStep] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [holdingRows, setHoldingRows] = useState<ImportPreviewRow[]>([]);
  const [watchRows, setWatchRows] = useState<WatchlistImportPreviewRow[]>([]);
  const [tradeErrors, setTradeErrors] = useState<{ row: number; error: string }[]>([]);
  const [tradeSummary, setTradeSummary] = useState<string>("");
  const [includeNonExecuted, setIncludeNonExecuted] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    skipped: number;
    failed: number;
    errors: string[];
  } | null>(null);

  const previewHoldings = usePreviewHoldings();
  const previewWatchlist = usePreviewWatchlist();
  const previewTrades = usePreviewBrokerTrades();
  const commitTrades = useCommitBrokerTrades();
  const refresh = useRefreshPrices();
  const [tradePreviewRows, setTradePreviewRows] = useState<unknown[]>([]);
  const [tradeFilename, setTradeFilename] = useState(file.name);

  useEffect(() => {
    let cancelled = false;
    void readHeaders(file)
      .then((res) => {
        if (cancelled) return;
        setHeaders(res.headers);
        setCsvText(res.text);
        setMapping(autoMapColumns(res.headers, fields));
      })
      .catch(() => {
        if (!cancelled) setError("Could not read file headers.");
      });
    return () => {
      cancelled = true;
    };
  }, [file, kind]);

  const missingRequired = fields.filter((f) => f.required && !mapping[f.key]);

  const mappedFile = useMemo(() => {
    if (!csvText) return file;
    return remapCsvFile(file, csvText, mapping, fields);
  }, [csvText, file, mapping, fields]);

  const runValidate = async () => {
    if (missingRequired.length) {
      setError(`Map required columns: ${missingRequired.map((f) => f.label).join(", ")}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (kind === "holdings") {
        const res = await previewHoldings.mutateAsync(mappedFile);
        setHoldingRows(res.rows);
      } else if (kind === "watchlist") {
        const res = await previewWatchlist.mutateAsync(mappedFile);
        setWatchRows(res.rows);
      } else {
        const res = await previewTrades.mutateAsync({ file: mappedFile, includeNonExecuted });
        setTradeErrors(res.errors || []);
        setTradePreviewRows((res.rows_json || []).filter((r) => !r.already_imported));
        setTradeFilename(res.filename || file.name);
        setTradeSummary(
          `${res.valid_rows} valid · ${res.error_rows} errors · ${res.duplicate_rows} already imported · ${res.unmatched_count} unmatched`
        );
      }
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Validation failed");
      recordActivity({
        kind: "error",
        name: file.name,
        records: null,
        status: "failed",
        detail: e instanceof Error ? e.message : "Validation failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (kind === "holdings") {
      const dupes = holdingRows.filter((r) => r.duplicate).length;
      if (dupes > 0) {
        const ok = window.confirm(
          `${dupes} holding(s) already exist and will be merged. Continue?`
        );
        if (!ok) return;
      }
    }
    if (kind === "watchlist") {
      const dupes = watchRows.filter((r) => r.duplicate).length;
      if (dupes > 0) {
        const ok = window.confirm(
          `${dupes} watchlist row(s) are duplicates and will be skipped. Continue?`
        );
        if (!ok) return;
      }
    }

    setBusy(true);
    toast.message("Import started — you can leave this page; progress stays visible");
    try {
      if (kind === "holdings") {
        await runHoldingsImport(holdingRows);
        refresh.mutate();
        const job = getImportProgressStore().jobs.find((j) => j.kind === "holdings");
        const imported = job?.done ?? 0;
        const failed = job?.failed ?? 0;
        setResult({ imported, skipped: 0, failed, errors: failed ? [job?.message || "Some rows failed"] : [] });
        recordActivity({
          kind: failed && !imported ? "error" : "import",
          name: `Holdings · ${file.name}`,
          records: imported,
          status: failed ? (imported ? "partial" : "failed") : "success",
          detail: job?.message,
        });
      } else if (kind === "watchlist") {
        await runWatchlistImport(watchRows);
        const job = getImportProgressStore().jobs.find((j) => j.kind === "watchlist");
        const imported = job?.done ?? 0;
        const failed = job?.failed ?? 0;
        const skipped = job?.skipped ?? 0;
        setResult({
          imported,
          skipped,
          failed,
          errors: failed ? [job?.message || "Some rows failed"] : [],
        });
        recordActivity({
          kind: failed && !imported ? "error" : "import",
          name: `Watchlist · ${file.name}`,
          records: imported,
          status: failed ? (imported ? "partial" : "failed") : "success",
          detail: job?.message,
        });
      } else {
        const res = await commitTrades.mutateAsync({
          rows: tradePreviewRows,
          filename: tradeFilename,
          include_non_executed: includeNonExecuted,
          broker_label: "Groww-style",
        });
        setResult({
          imported: res.imported_rows,
          skipped: res.duplicate_rows || 0,
          failed: 0,
          errors: [],
        });
        recordActivity({
          kind: "import",
          name: `Trade history · ${file.name}`,
          records: res.imported_rows,
          status: res.duplicate_rows ? "partial" : "success",
          detail: res.duplicate_rows ? `${res.duplicate_rows} duplicates skipped` : null,
        });
        toast.success(`Imported ${res.imported_rows} trade row(s)`);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Import failed";
      setResult({ imported: 0, skipped: 0, failed: 1, errors: [message] });
      recordActivity({
        kind: "error",
        name: file.name,
        records: 0,
        status: "failed",
        detail: message,
      });
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const downloadErrors = () => {
    const lines = ["row,message"];
    if (kind === "holdings") {
      for (const r of holdingRows.filter((x) => x.status === "error")) {
        lines.push(`${r.row},"${(r.message || "Error").replaceAll('"', '""')}"`);
      }
    } else if (kind === "watchlist") {
      for (const r of watchRows.filter((x) => x.status === "error")) {
        lines.push(`${r.row},"${(r.message || "Error").replaceAll('"', '""')}"`);
      }
    } else {
      for (const e of tradeErrors) {
        lines.push(`${e.row},"${e.error.replaceAll('"', '""')}"`);
      }
    }
    for (const e of result?.errors || []) lines.push(`,"${e.replaceAll('"', '""')}"`);
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const errorRows =
    kind === "holdings"
      ? holdingRows.filter((r) => r.status === "error")
      : kind === "watchlist"
        ? watchRows.filter((r) => r.status === "error")
        : tradeErrors;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/45"
        aria-label="Close import wizard"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-wizard-title"
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-border/60 bg-card shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border/50 px-5 py-4">
          <div>
            <h2 id="import-wizard-title" className="font-heading text-lg font-semibold">
              Import {kind === "holdings" ? "holdings" : kind === "watchlist" ? "watchlist" : "trade history"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {file.name} · {formatFileSize(file.size)}
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <ol className="flex flex-wrap gap-2 border-b border-border/40 px-5 py-3 text-[11px]">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={cn(
                "rounded-full border px-2 py-0.5",
                i <= step ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground"
              )}
            >
              {label}
            </li>
          ))}
        </ol>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm">
          {error && <p className="mb-3 rounded-lg bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}

          {result ? (
            <div className="space-y-3">
              <p className="font-medium">Import finished</p>
              <p>
                Imported {result.imported} · skipped {result.skipped} · failed {result.failed}
              </p>
              <Button variant="outline" onClick={downloadErrors}>
                Download error report
              </Button>
            </div>
          ) : step === 0 ? (
            <div className="space-y-2">
              <p>File received. Next, confirm how columns map to the required fields.</p>
              {kind === "trades" && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={includeNonExecuted}
                    onChange={(e) => setIncludeNonExecuted(e.target.checked)}
                  />
                  Include non-Executed statuses
                </label>
              )}
            </div>
          ) : step === 1 ? (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Columns were auto-matched. Change a dropdown if a header was named differently.
              </p>
              {fields.map((field) => (
                <label key={field.key} className="block text-xs">
                  <span className="text-muted-foreground">
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  <select
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                    value={mapping[field.key] || ""}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, [field.key]: e.target.value }))
                    }
                  >
                    <option value="">Not mapped</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {missingRequired.length > 0 && (
                <p className="text-xs text-loss">
                  Required columns still unmapped: {missingRequired.map((f) => f.label).join(", ")}
                </p>
              )}
            </div>
          ) : step === 2 ? (
            <div className="space-y-2">
              <p>
                {errorRows.length
                  ? `${errorRows.length} row(s) have errors. Fix the file or continue with valid rows only.`
                  : "No blocking row errors."}
              </p>
              {kind === "trades" && <p className="text-xs text-muted-foreground">{tradeSummary}</p>}
              <ul className="max-h-64 space-y-1 overflow-auto text-xs">
                {kind !== "trades" &&
                  (kind === "holdings" ? holdingRows : watchRows)
                    .filter((r) => r.status === "error" || r.message)
                    .slice(0, 40)
                    .map((r) => (
                      <li
                        key={r.row}
                        className={cn(
                          "rounded-md px-2 py-1",
                          r.status === "error" ? "bg-loss/10 text-loss" : "bg-muted/40 text-muted-foreground"
                        )}
                      >
                        Row {r.row}: {r.message || r.status}
                      </li>
                    ))}
                {kind === "trades" &&
                  tradeErrors.slice(0, 40).map((e, i) => (
                    <li key={i} className="rounded-md bg-loss/10 px-2 py-1 text-loss">
                      Row {e.row}: {e.error}
                    </li>
                  ))}
              </ul>
            </div>
          ) : step === 3 ? (
            <PreviewTable kind={kind} holdings={holdingRows} watchlist={watchRows} tradeCount={tradePreviewRows.length} />
          ) : (
            <p>
              Confirm import of valid rows from <span className="font-medium">{file.name}</span>.
              Existing duplicates are merged or skipped, matching the previous import rules.
            </p>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-border/50 px-5 py-3">
          <Button variant="ghost" onClick={onClose}>
            {result ? "Close" : "Cancel"}
          </Button>
          {!result && (
            <div className="flex gap-2">
              {step > 0 && (
                <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                  Back
                </Button>
              )}
              {step < 4 && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (step === 1) void runValidate();
                    else setStep((s) => s + 1);
                  }}
                >
                  {busy ? "Working…" : step === 1 ? "Validate" : "Continue"}
                </Button>
              )}
              {step === 4 && (
                <Button disabled={busy} onClick={() => void confirmImport()}>
                  {busy ? "Importing…" : "Confirm import"}
                </Button>
              )}
            </div>
          )}
        </footer>
      </aside>
    </div>
  );
}

function PreviewTable({
  kind,
  holdings,
  watchlist,
  tradeCount,
}: {
  kind: ImportKind;
  holdings: ImportPreviewRow[];
  watchlist: WatchlistImportPreviewRow[];
  tradeCount: number;
}) {
  if (kind === "trades") {
    return <p>{tradeCount} trade row(s) ready to import. Unmatched instruments can be mapped from the trading history page after import.</p>;
  }
  const rows = kind === "holdings" ? holdings : watchlist;
  return (
    <div className="max-h-80 overflow-auto rounded-xl border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-muted">
          <tr>
            <th className="px-2 py-1 text-left">Row</th>
            <th className="px-2 py-1 text-left">Symbol</th>
            <th className="px-2 py-1 text-left">ISIN</th>
            <th className="px-2 py-1 text-left">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 80).map((r) => (
            <tr key={r.row} className="border-t border-border/40">
              <td className="px-2 py-1">{r.row}</td>
              <td className="px-2 py-1">{r.ticker || "—"}</td>
              <td className="px-2 py-1 font-mono">{r.isin || "—"}</td>
              <td className="px-2 py-1">{r.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
