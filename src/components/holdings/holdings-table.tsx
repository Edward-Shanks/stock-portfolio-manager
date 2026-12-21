"use client";

import { Fragment, useMemo, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Power } from "lucide-react";
import type { Holding } from "@/types";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { HoldingDetailPanel } from "@/components/holdings/holding-detail-panel";
import { RecordSellDialog } from "@/components/holdings/record-sell-dialog";
import { ValueFlash } from "@/components/holdings/value-flash";
import { holdingValue, portfolioWeight, sectorName, WEIGHT_LOGIC, weightLogicDetail } from "@/lib/holdings-metrics";
import { formatINR, formatNumber, formatPct, pnlClass, cn } from "@/lib/utils";
import type { HoldingsDensity, HoldingsGroupBy, HoldingsSortField } from "@/components/holdings/holdings-toolbar";

function signedInr(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = formatINR(Math.abs(value), 0);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

type Group = {
  key: string;
  label: string;
  rows: Holding[];
  invested: number;
  current: number;
  pnl: number;
};

function columnActive(field: HoldingsSortField, sortField?: HoldingsSortField) {
  if (!sortField) return false;
  if (sortField === field) return true;
  if (field === "ticker" && sortField === "company_name") return true;
  if (field === "pnl" && sortField === "pnl_percent") return true;
  return false;
}

function SortHead({
  label,
  field,
  align,
  sticky,
  sortField,
  sortDir,
  onSort,
  title,
}: {
  label: string;
  field: HoldingsSortField;
  align: "left" | "right";
  sticky?: boolean;
  sortField?: HoldingsSortField;
  sortDir?: "asc" | "desc";
  onSort?: (field: HoldingsSortField) => void;
  title?: string;
}) {
  const active = columnActive(field, sortField);
  const ariaSort = active ? (sortDir === "asc" ? "ascending" : "descending") : "none";
  return (
    <th
      aria-sort={onSort ? ariaSort : undefined}
      title={title}
      className={cn(
        "whitespace-nowrap px-3 py-2.5 font-semibold",
        align === "right" ? "text-right" : "text-left",
        sticky && "sticky left-0 z-30 bg-card/95"
      )}
    >
      {onSort ? (
        <button
          type="button"
          className={cn(
            "inline-flex w-full items-center gap-1 whitespace-nowrap uppercase tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            align === "right" ? "justify-end" : "justify-start",
            active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => onSort(field)}
        >
          {label}
          {active ? (
            sortDir === "asc" ? (
              <ArrowUp className="h-3 w-3" aria-hidden />
            ) : (
              <ArrowDown className="h-3 w-3" aria-hidden />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden />
          )}
        </button>
      ) : (
        label
      )}
    </th>
  );
}

export function HoldingsTable({
  data,
  loading,
  density,
  groupBy,
  portfolioValue,
  sortField,
  sortDir,
  onSort,
  emptyAction,
}: {
  data: Holding[];
  loading?: boolean;
  density: HoldingsDensity;
  groupBy: HoldingsGroupBy;
  portfolioValue: number;
  sortField?: HoldingsSortField;
  sortDir?: "asc" | "desc";
  onSort?: (field: HoldingsSortField) => void;
  emptyAction?: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [sellHolding, setSellHolding] = useState<Holding | null>(null);
  const pad = density === "compact" ? "px-3 py-1.5" : "px-3 py-2.5";

  const groups = useMemo<Group[]>(() => {
    if (groupBy === "none") {
      return [{ key: "all", label: "", rows: data, invested: 0, current: 0, pnl: 0 }];
    }
    const map = new Map<string, Holding[]>();
    for (const h of data) {
      const key = groupBy === "status" ? h.status || "UNAVAILABLE" : sectorName(h);
      const list = map.get(key) || [];
      list.push(h);
      map.set(key, list);
    }
    return [...map.entries()].map(([key, rows]) => {
      const invested = rows.reduce((s, h) => s + (Number(h.invested) || 0), 0);
      const current = rows.reduce((s, h) => s + holdingValue(h), 0);
      return { key, label: key, rows, invested, current, pnl: current - invested };
    });
  }, [data, groupBy]);

  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id));

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(id);
    }
  };

  if (loading) {
    return (
      <div className="overflow-hidden rounded-2xl bg-card/70 shadow-sm shadow-black/5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex gap-3 border-b border-border/30 px-4 py-3">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 flex-1" />
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </div>
    );
  }

  if (!data.length) {
    return (
      <div className="rounded-2xl bg-card/70 px-6 py-12 text-center shadow-sm shadow-black/5">
        <p className="font-heading text-base font-semibold">No holdings to show</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Clear filters, add a holding, or import a broker file from Reports.
        </p>
        {emptyAction ? (
          <button
            type="button"
            className="mt-4 rounded-2xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={emptyAction}
          >
            Add holding
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="max-h-[70vh] overflow-auto rounded-2xl bg-card/70 shadow-sm shadow-black/5">
      <RecordSellDialog holding={sellHolding} open={!!sellHolding} onClose={() => setSellHolding(null)} />
      <table className="w-full min-w-[1080px] border-collapse text-sm">
        <thead className="sticky top-0 z-20 bg-card/95 backdrop-blur">
          <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
            <SortHead label="Ticker" field="ticker" align="left" sticky sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Qty" field="quantity" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Avg Cost" field="avg_cost" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="LTP" field="ltp" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Invested" field="invested" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Current Value" field="current_value" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="P&L" field="pnl" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Day Change" field="day_change" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} />
            <SortHead label="Weight" field="weight" align="right" sortField={sortField} sortDir={sortDir} onSort={onSort} title={WEIGHT_LOGIC} />
            <SortHead label="Status" field="status" align="left" sortField={sortField} sortDir={sortDir} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const closed = !!collapsed[group.key];
            return (
              <Fragment key={group.key}>
                {groupBy !== "none" && (
                  <tr className="bg-muted/40">
                    <td colSpan={10} className="px-3 py-2">
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-expanded={!closed}
                        onClick={() => setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                      >
                        <span className="inline-flex items-center gap-2 font-medium">
                          <ChevronDown className={cn("h-4 w-4 transition-transform", closed && "-rotate-90")} />
                          {group.label}
                          <span className="text-xs text-muted-foreground">{group.rows.length}</span>
                        </span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {formatINR(group.invested, 0)} → {formatINR(group.current, 0)}
                          <span className={cn("ml-2", pnlClass(group.pnl))}>{signedInr(group.pnl)}</span>
                        </span>
                      </button>
                    </td>
                  </tr>
                )}
                {!closed &&
                  group.rows.map((h) => {
                    const open = expanded === h.id;
                    const weight = portfolioWeight(h, portfolioValue);
                    const dayAmt =
                      h.day_change != null ? Number(h.day_change) * (Number(h.quantity) || 0) : null;
                    return (
                      <Fragment key={h.id}>
                        <tr
                          tabIndex={0}
                          aria-expanded={open}
                          aria-label={`${h.ticker || "Holding"} details`}
                          className="cursor-pointer border-t border-border/30 hover:bg-accent/30 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          onClick={() => toggle(h.id)}
                          onKeyDown={(e) => onRowKey(e, h.id)}
                        >
                          <td className={cn("sticky left-0 z-10 bg-card", pad)}>
                            <p className="font-heading text-[12px] font-semibold leading-tight">
                              {h.ticker || "—"}
                            </p>
                            <p className="max-w-[180px] truncate text-[11px] text-muted-foreground">
                              {h.company_name || "—"}
                            </p>
                            <p className="text-[10px] text-muted-foreground">{sectorName(h)}</p>
                          </td>
                          <td className={cn("text-right tabular-nums", pad)}>{formatNumber(h.quantity, 0)}</td>
                          <td className={cn("text-right tabular-nums", pad)}>{formatINR(h.avg_buy_price)}</td>
                          <td className={cn("text-right tabular-nums", pad)}>
                            <ValueFlash value={h.current_price}>{formatINR(h.current_price)}</ValueFlash>
                          </td>
                          <td className={cn("text-right tabular-nums", pad)}>{formatINR(h.invested, 0)}</td>
                          <td className={cn("text-right tabular-nums", pad)}>
                            <ValueFlash value={h.current_value}>{formatINR(h.current_value, 0)}</ValueFlash>
                          </td>
                          <td className={cn("text-right", pad)}>
                            <div className="flex items-center justify-end gap-1.5">
                            <ValueFlash value={h.pnl} className={cn("tabular-nums", pnlClass(h.pnl))}>
                              {signedInr(h.pnl)}
                            </ValueFlash>
                            <span
                              className={cn(
                                "ml-1 inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                                (h.pnl_percent || 0) > 0
                                  ? "bg-gain/15 text-gain"
                                  : (h.pnl_percent || 0) < 0
                                    ? "bg-loss/15 text-loss"
                                    : "bg-muted text-muted-foreground"
                              )}
                            >
                              {formatPct(h.pnl_percent)}
                            </span>
                            </div>
                          </td>
                          <td className={cn("text-right tabular-nums", pad, pnlClass(dayAmt))}>
                            <ValueFlash value={dayAmt}>
                              <span className="inline-flex items-center justify-end gap-1.5">
                                {signedInr(dayAmt)}
                                <span className="text-[11px]">{formatPct(h.day_change_percent)}</span>
                              </span>
                            </ValueFlash>
                          </td>
                          <td className={cn("text-right", pad)} title={weightLogicDetail(h, portfolioValue)}>
                            <div className="ml-auto w-[9.5rem]">
                              <p className="text-right text-[11px] tabular-nums">{weight.toFixed(1)}%</p>
                              <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, weight)}%` }} />
                              </div>
                              <p className="mt-1 text-right text-[9px] leading-tight text-muted-foreground">
                                {WEIGHT_LOGIC}
                              </p>
                              <p className="text-right text-[9px] leading-tight tabular-nums text-muted-foreground">
                                {formatINR(holdingValue(h))} ÷ {formatINR(portfolioValue)}
                              </p>
                            </div>
                          </td>
                          <td className={pad}>
                            <StatusBadge status={h.status} />
                          </td>
                        </tr>
                        {open && (
                          <tr className="border-t border-border/20 bg-muted/20">
                            <td colSpan={10} className="p-0">
                              <HoldingDetailPanel holding={h} />
                              <div className="flex justify-end px-4 pb-3">
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-loss hover:bg-loss/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSellHolding(h);
                                  }}
                                >
                                  <Power className="h-3.5 w-3.5" />
                                  Record sell
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function exportHoldingsCsv(rows: Holding[]) {
  const headers = [
    "ticker",
    "company_name",
    "sector",
    "quantity",
    "avg_buy_price",
    "current_price",
    "invested",
    "current_value",
    "pnl",
    "pnl_percent",
    "day_change",
    "status",
  ] as const;
  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers
        .map((key) => {
          const val = row[key];
          const s = val == null ? "" : String(val).replaceAll('"', '""');
          return `"${s}"`;
        })
        .join(",")
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "holdings.csv";
  a.click();
  URL.revokeObjectURL(url);
}
