"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  filterLedgerRows,
  ledgerToCsv,
  sortLedgerRows,
  type LedgerRow,
  type LedgerSortKey,
  type TradeSource,
} from "@/lib/trade-analytics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/watchlist/stock-detail/empty-state";
import { cn, formatINR, formatNumber, pnlClass } from "@/lib/utils";

export function TradeLedgerTable({
  rows,
  loading,
}: {
  rows: LedgerRow[];
  loading?: boolean;
}) {
  const [type, setType] = useState<"ALL" | "BUY" | "SELL">("ALL");
  const [source, setSource] = useState<"ALL" | TradeSource>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortKey, setSortKey] = useState<LedgerSortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filtered = useMemo(() => {
    const f = filterLedgerRows(rows, {
      type,
      source,
      from: from || null,
      to: to || null,
    });
    return sortLedgerRows(f, sortKey, sortDir);
  }, [rows, type, source, from, to, sortKey, sortDir]);

  const toggleSort = (key: LedgerSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "desc");
    }
  };

  const exportCsv = () => {
    const csv = ledgerToCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trade-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Trade Ledger
        </h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-xs"
          onClick={exportCsv}
          disabled={filtered.length === 0}
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <FilterSelect
          label="Type"
          value={type}
          onChange={(v) => setType(v as "ALL" | "BUY" | "SELL")}
          options={[
            { value: "ALL", label: "All" },
            { value: "BUY", label: "Buy" },
            { value: "SELL", label: "Sell" },
          ]}
        />
        <FilterSelect
          label="Source"
          value={source}
          onChange={(v) => setSource(v as "ALL" | TradeSource)}
          options={[
            { value: "ALL", label: "All" },
            { value: "broker", label: "Broker file" },
            { value: "manual", label: "Manual holding" },
            { value: "portal", label: "Portal sell" },
          ]}
        />
        <div>
          <p className="mb-1 text-[10px] uppercase text-muted-foreground">From</p>
          <Input
            type="date"
            className="h-8 w-[140px] text-xs"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div>
          <p className="mb-1 text-[10px] uppercase text-muted-foreground">To</p>
          <Input
            type="date"
            className="h-8 w-[140px] text-xs"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-muted/40" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No trades in this view"
          description={
            rows.length === 0
              ? "Import a trading file, Add holding on Holdings, or record a sell to populate the ledger."
              : "Try clearing filters or widening the date range."
          }
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border/50">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-muted/90 text-[10px] uppercase tracking-wide text-muted-foreground backdrop-blur">
              <tr>
                <SortTh label="Date" active={sortKey === "date"} dir={sortDir} onClick={() => toggleSort("date")} />
                <th className="px-2 py-2 font-medium">Type</th>
                <SortTh label="Qty" active={sortKey === "quantity"} dir={sortDir} onClick={() => toggleSort("quantity")} />
                <SortTh label="Price" active={sortKey === "price"} dir={sortDir} onClick={() => toggleSort("price")} />
                <SortTh label="Value" active={sortKey === "value"} dir={sortDir} onClick={() => toggleSort("value")} />
                <SortTh
                  label="Realized P&L"
                  active={sortKey === "realizedPnl"}
                  dir={sortDir}
                  onClick={() => toggleSort("realizedPnl")}
                />
                <th className="px-2 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  className={cn(
                    "border-t border-border/40",
                    r.duplicateSuspect && "bg-amber-500/5",
                    r.side === "SELL" &&
                      r.realizedPnl != null &&
                      r.realizedPnl > 0 &&
                      "bg-gain/[0.04]",
                    r.side === "SELL" &&
                      r.realizedPnl != null &&
                      r.realizedPnl < 0 &&
                      "bg-loss/[0.04]"
                  )}
                >
                  <td className="px-2 py-2 text-xs tabular-nums text-muted-foreground">
                    {r.executedAt
                      ? r.executedAt.toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })
                      : "—"}
                    <p className="mt-0.5 text-[10px] uppercase">
                      {r.source === "broker"
                        ? "Broker"
                        : r.source === "manual"
                          ? "Manual"
                          : "Portal"}
                      {r.duplicateSuspect ? " · dup?" : ""}
                    </p>
                  </td>
                  <td className="px-2 py-2">
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                        r.side === "SELL" ? "bg-loss/15 text-loss" : "bg-gain/15 text-gain"
                      )}
                    >
                      {r.side}
                    </span>
                  </td>
                  <td className="px-2 py-2 tabular-nums">{formatNumber(r.quantity, 2)}</td>
                  <td className="px-2 py-2 tabular-nums">{formatINR(r.price)}</td>
                  <td className="px-2 py-2 tabular-nums">{formatINR(r.tradeValue, 0)}</td>
                  <td
                    className={cn(
                      "px-2 py-2 tabular-nums",
                      r.realizedPnl != null && pnlClass(r.realizedPnl)
                    )}
                  >
                    {r.realizedPnl != null ? formatINR(r.realizedPnl, 0) : "—"}
                  </td>
                  <td className="px-2 py-2 text-xs text-muted-foreground">
                    <p>
                      Pos {formatNumber(r.runningQty, 0)}
                      {r.runningAvgCost != null
                        ? ` · avg ${formatINR(r.runningAvgCost)}`
                        : ""}
                    </p>
                    {r.notes && <p className="mt-0.5">{r.notes}</p>}
                    {r.duplicateSuspect && (
                      <p className="mt-0.5 text-amber-400">Possible duplicate of broker sell</p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <p className="mb-1 text-[10px] uppercase text-muted-foreground">{label}</p>
      <select
        className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function SortTh({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
}) {
  return (
    <th className="px-2 py-2 font-medium">
      <button
        type="button"
        className={cn(
          "inline-flex items-center gap-1 hover:text-foreground",
          active && "text-foreground"
        )}
        onClick={onClick}
      >
        {label}
        {active && <span className="text-[9px]">{dir === "asc" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}
