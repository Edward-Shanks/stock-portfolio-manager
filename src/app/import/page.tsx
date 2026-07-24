"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Upload } from "lucide-react";
import {
  useImportMaster,
  useImportHoldings,
  usePreviewHoldings,
  useRefreshPrices,
} from "@/hooks/use-portfolio";
import type { ImportPreviewRow } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const STEPS = ["Upload", "Validate", "Match ISIN", "Preview", "Import"];

export default function ImportPage() {
  const [step, setStep] = useState(0);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [meta, setMeta] = useState({ total: 0, matched: 0, unmatched: 0, duplicates: 0 });
  const preview = usePreviewHoldings();
  const commit = useImportHoldings();
  const master = useImportMaster();
  const refresh = useRefreshPrices();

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

  const onMasterFile = async (file: File) => {
    try {
      const res = await master.mutateAsync(file);
      toast.success(`Master imported: ${res.success}/${res.total}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Master import failed");
    }
  };

  const doImport = async () => {
    try {
      setStep(4);
      const res = await commit.mutateAsync(rows);
      toast.success(`Imported ${res.success} holdings`);
      refresh.mutate();
      setStep(4);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    }
  };

  const validRows = useMemo(() => rows.filter((r) => r.status !== "error"), [rows]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">Import</h1>
        <p className="text-sm text-muted-foreground">
          Upload NSE master + broker holdings CSV. Required: ISIN, Quantity, Average Buy Price.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <div
            key={s}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
              i <= step ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground"
            )}
          >
            {i < step ? <Check className="h-3 w-3" /> : <span>{i + 1}</span>}
            {s}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">1. NSE Master Database</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Columns: SYMBOL, NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT,
              ISIN NUMBER, FACE VALUE
            </p>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-8 hover:bg-accent/40">
              <Upload className="h-6 w-6 text-primary" />
              <span className="text-sm">Upload NSE master CSV</span>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onMasterFile(e.target.files[0])}
              />
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">2. Broker Holdings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Required: ISIN, Quantity, Average Buy Price. Optional: Exchange, Notes, Sector.
            </p>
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
      </div>

      {rows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-foreground">Preview</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {meta.total} rows · {meta.matched} matched · {meta.unmatched} unmatched ·{" "}
                {meta.duplicates} duplicates
              </p>
            </div>
            <Button onClick={doImport} disabled={commit.isPending || validRows.length === 0}>
              {commit.isPending ? "Importing…" : `Import ${validRows.length} rows`}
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
    </div>
  );
}
