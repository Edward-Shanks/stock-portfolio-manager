"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileUp, AlertTriangle, Loader2, Search } from "lucide-react";
import {
  searchMasterStocks,
  useCommitBrokerTrades,
  useMapBrokerInstrumentToMaster,
  usePreviewBrokerTrades,
  type MasterSearchHit,
} from "@/hooks/use-broker-trades";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type {
  BrokerInstrumentSummary,
  BrokerTradePreview,
  BrokerTradePreviewRow,
} from "@/types";
import { InstrumentSummaryTable } from "@/components/broker-trades/instrument-summary-table";
import { cn } from "@/lib/utils";

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function applyMasterToPreview(
  preview: BrokerTradePreview,
  oldKey: string,
  hit: MasterSearchHit
): BrokerTradePreview {
  const remap = (r: BrokerTradePreviewRow): BrokerTradePreviewRow => {
    if (r.instrument_key !== oldKey) return r;
    return {
      ...r,
      isin: hit.isin,
      symbol: hit.symbol,
      stock_name: hit.name,
      instrument_key: hit.isin,
      match_method: "master",
      master_matched: true,
    };
  };
  const rows_json = (preview.rows_json || []).map(remap);
  const unmatchedByKey = new Map<string, BrokerTradePreviewRow>();
  for (const r of rows_json) {
    if (r.match_method === "unmatched") {
      unmatchedByKey.set(r.instrument_key, r);
    }
  }
  return {
    ...preview,
    rows_json,
    rows: (preview.rows || []).map(remap),
    unmatched: [...unmatchedByKey.values()],
    unmatched_count: unmatchedByKey.size,
  };
}

/** Lightweight per-instrument rollup from the current preview file (cross-check only). */
function summarizePreviewInstruments(
  rows: BrokerTradePreviewRow[]
): BrokerInstrumentSummary[] {
  type Acc = {
    instrument_key: string;
    symbol: string | null;
    isin: string | null;
    stock_name: string | null;
    buy_qty: number;
    sell_qty: number;
    buy_value: number;
    sell_value: number;
    trade_count: number;
    match_method?: string;
  };
  const byKey = new Map<string, Acc>();
  for (const r of rows) {
    const key = r.instrument_key;
    if (!key) continue;
    let acc = byKey.get(key);
    if (!acc) {
      acc = {
        instrument_key: key,
        symbol: r.symbol || null,
        isin: r.isin || null,
        stock_name: r.stock_name || null,
        buy_qty: 0,
        sell_qty: 0,
        buy_value: 0,
        sell_value: 0,
        trade_count: 0,
        match_method: r.match_method,
      };
      byKey.set(key, acc);
    }
    const side = (r.side || "").toUpperCase();
    const qty = Number(r.quantity) || 0;
    const value = Number(r.value) || 0;
    if (side === "BUY") {
      acc.buy_qty += qty;
      acc.buy_value += value;
    } else if (side === "SELL") {
      acc.sell_qty += qty;
      acc.sell_value += value;
    }
    acc.trade_count += 1;
    acc.match_method = r.match_method || acc.match_method;
    if (r.symbol) acc.symbol = r.symbol;
    if (r.isin) acc.isin = r.isin;
    if (r.stock_name) acc.stock_name = r.stock_name;
  }

  return [...byKey.values()]
    .map((a) => {
      const open_qty = a.buy_qty - a.sell_qty;
      const avg_buy = a.buy_qty > 0 ? a.buy_value / a.buy_qty : null;
      const avg_sell = a.sell_qty > 0 ? a.sell_value / a.sell_qty : null;
      return {
        instrument_key: a.instrument_key,
        symbol: a.symbol,
        isin: a.isin,
        stock_name: a.stock_name,
        buy_qty: a.buy_qty,
        sell_qty: a.sell_qty,
        avg_buy_price: avg_buy,
        avg_sell_price: avg_sell,
        open_qty,
        open_avg_cost: avg_buy,
        open_invested: avg_buy != null && open_qty > 0 ? avg_buy * open_qty : null,
        realized_pnl: 0,
        trade_count: a.trade_count,
        match_method: a.match_method,
      } satisfies BrokerInstrumentSummary;
    })
    .sort((a, b) => (a.symbol || a.instrument_key).localeCompare(b.symbol || b.instrument_key));
}

export function TradingFileUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [includeNonExecuted, setIncludeNonExecuted] = useState(false);
  const [preview, setPreview] = useState<BrokerTradePreview | null>(null);

  const previewMut = usePreviewBrokerTrades();
  const commitMut = useCommitBrokerTrades();
  const mapMut = useMapBrokerInstrumentToMaster();

  const unmatchedEntries = useMemo(() => {
    const byKey = new Map<
      string,
      { instrument_key: string; label: string; symbol?: string | null }
    >();
    for (const u of preview?.unmatched || []) {
      if (!u.instrument_key || byKey.has(u.instrument_key)) continue;
      byKey.set(u.instrument_key, {
        instrument_key: u.instrument_key,
        label: u.symbol || u.stock_name || u.isin || u.instrument_key,
        symbol: u.symbol,
      });
    }
    return [...byKey.values()];
  }, [preview]);

  const sessionInstruments = useMemo(
    () => (preview?.rows_json?.length ? summarizePreviewInstruments(preview.rows_json) : []),
    [preview]
  );

  const runPreview = async () => {
    if (!file) {
      toast.error("Choose a CSV or Excel file");
      return;
    }
    try {
      const res = await previewMut.mutateAsync({
        file,
        includeNonExecuted,
      });
      setPreview(res);
      toast.success(
        `Parsed ${res.valid_rows} valid row(s)` +
          (res.error_rows ? ` · ${res.error_rows} error(s)` : "")
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Preview failed");
    }
  };

  const runCommit = async () => {
    if (!preview?.rows_json?.length) {
      toast.error("Preview a file first");
      return;
    }
    try {
      const res = await commitMut.mutateAsync({
        rows: preview.rows_json.filter((r) => !r.already_imported),
        filename: preview.filename || file?.name,
        include_non_executed: includeNonExecuted,
        broker_label: "Groww-style",
      });
      toast.success(
        `Imported ${res.imported_rows}` +
          (res.duplicate_rows ? ` · ${res.duplicate_rows} duplicate(s) skipped` : "")
      );
      setPreview(null);
      setFile(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    }
  };

  const onMapMaster = async (instrumentKey: string, hit: MasterSearchHit) => {
    try {
      if (preview) {
        setPreview((prev) => (prev ? applyMasterToPreview(prev, instrumentKey, hit) : prev));
      }
      await mapMut.mutateAsync({
        instrument_key: instrumentKey,
        master_isin: hit.isin,
        master_symbol: hit.symbol,
      });
      toast.success(`Mapped to ${hit.symbol}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Map failed");
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Trading file</CardTitle>
          <p className="text-sm text-muted-foreground">
            Groww-style order report (CSV / XLSX). Columns: Stock name, Symbol, ISIN, Type,
            Quantity, Value, Exchange, Exchange Order Id, Execution date and time, Order
            status. Dates: DD-MM-YYYY hh:mm AM/PM. Unmatched rows map to the NSE master
            database (ISIN / symbol).
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <label className="mb-1 block text-xs text-muted-foreground">File</label>
              <Input
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setPreview(null);
                }}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={includeNonExecuted}
                onChange={(e) => setIncludeNonExecuted(e.target.checked)}
              />
              Include non-Executed statuses
            </label>
            <Button
              variant="outline"
              disabled={!file || previewMut.isPending}
              onClick={() => void runPreview()}
            >
              <FileUp className="h-4 w-4" />
              {previewMut.isPending ? "Parsing…" : "Preview"}
            </Button>
            <Button
              disabled={!preview?.rows_json?.length || commitMut.isPending}
              onClick={() => void runCommit()}
            >
              {commitMut.isPending ? "Importing…" : "Import trades"}
            </Button>
          </div>

          {file && (
            <p className="truncate text-xs text-muted-foreground">{file.name}</p>
          )}

          {preview && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Total rows" value={String(preview.total_rows)} />
              <Stat label="Valid" value={String(preview.valid_rows)} />
              <Stat label="Errors" value={String(preview.error_rows)} />
              <Stat label="Already imported" value={String(preview.duplicate_rows)} />
              <Stat label="Skipped status" value={String(preview.skipped_rows)} />
              <Stat label="Unmatched" value={String(preview.unmatched_count)} />
            </div>
          )}

          {preview && preview.errors.length > 0 && (
            <div className="rounded-xl border border-loss/30 bg-loss/5 p-3 text-sm">
              <p className="mb-2 flex items-center gap-2 font-medium text-loss">
                <AlertTriangle className="h-4 w-4" /> Row errors
              </p>
              <ul className="max-h-40 space-y-1 overflow-auto text-xs text-muted-foreground">
                {preview.errors.slice(0, 30).map((e, i) => (
                  <li key={i}>
                    Row {e.row}: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {preview && unmatchedEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Unmatched instruments</CardTitle>
            <p className="text-sm text-muted-foreground">
              Map manually to the NSE master database (ISIN / symbol / name search). Auto-match
              by ISIN or symbol failed.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {unmatchedEntries.slice(0, 20).map((entry) => (
              <UnmatchedMasterRow
                key={entry.instrument_key}
                instrumentKey={entry.instrument_key}
                label={entry.label}
                busy={mapMut.isPending}
                onMap={(hit) => onMapMaster(entry.instrument_key, hit)}
              />
            ))}
          </CardContent>
        </Card>
      )}

      {preview && sessionInstruments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Imported instruments</CardTitle>
            <p className="text-sm text-muted-foreground">
              Cross-check this file before import. Cleared after import completes.
            </p>
          </CardHeader>
          <CardContent>
            <InstrumentSummaryTable instruments={sessionInstruments} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/50 bg-muted/20 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function UnmatchedMasterRow({
  instrumentKey,
  label,
  busy,
  onMap,
}: {
  instrumentKey: string;
  label: string;
  busy: boolean;
  onMap: (hit: MasterSearchHit) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<MasterSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<MasterSearchHit | null>(null);
  const debounced = useDebounced(query.trim(), 220);

  useEffect(() => {
    if (debounced.length < 1) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void searchMasterStocks(debounced, 12)
      .then((res) => {
        if (!cancelled) setHits(res);
      })
      .catch(() => {
        if (!cancelled) setHits([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  return (
    <div className="space-y-2 rounded-xl border border-border/50 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/reports/trading/${encodeURIComponent(instrumentKey)}`}
          className="min-w-[140px] truncate text-sm font-medium text-primary hover:underline"
        >
          {instrumentKey}
        </Link>
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div className="relative flex flex-wrap items-start gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search NSE master (ISIN / symbol / name)…"
            value={selected ? `${selected.symbol} · ${selected.isin}` : query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setSelected(null);
              setQuery(e.target.value);
              setOpen(true);
            }}
          />
          {open && debounced.length >= 1 && !selected && (
            <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-border bg-background shadow-md">
              {loading && (
                <p className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
                </p>
              )}
              {!loading && hits.length === 0 && (
                <p className="px-3 py-2 text-xs text-muted-foreground">No master matches</p>
              )}
              {hits.map((h) => (
                <button
                  key={h.isin}
                  type="button"
                  className={cn(
                    "flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted/60"
                  )}
                  onClick={() => {
                    setSelected(h);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <span className="font-medium">
                    {h.symbol} · {h.isin}
                  </span>
                  <span className="text-xs text-muted-foreground">{h.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !selected}
          onClick={() => selected && void onMap(selected)}
        >
          Save map
        </Button>
      </div>
    </div>
  );
}
