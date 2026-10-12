"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { Download, Power } from "lucide-react";
import type { Holding } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { RecordSellDialog } from "@/components/holdings/record-sell-dialog";
import { BrokerHistoryLink } from "@/components/broker-trades/broker-history-link";
import { formatINR, formatPct, formatNumber, pnlClass, cn } from "@/lib/utils";

export function HoldingsTable({ data }: { data: Holding[] }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({
    isin: false,
    notes: false,
  });
  const [sellHolding, setSellHolding] = useState<Holding | null>(null);

  const columns = useMemo<ColumnDef<Holding>[]>(
    () => [
      {
        accessorKey: "ticker",
        header: "Ticker",
        enableHiding: false,
        cell: ({ row }) => {
          const h = row.original;
          const initials = (h.ticker || "?").slice(0, 2).toUpperCase();
          return (
            <div className="flex min-w-0 max-w-[220px] items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted font-heading text-[10px] font-semibold text-foreground">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate font-heading text-[12px] font-semibold leading-tight">
                  {h.ticker || "—"}
                  {h.exchange ? (
                    <span className="ml-1.5 text-[10px] font-normal uppercase text-muted-foreground">
                      {h.exchange}
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {h.company_name || "—"}
                </p>
                <BrokerHistoryLink isin={h.isin} symbol={h.ticker} className="mt-0.5" />
              </div>
            </div>
          );
        },
      },
      { accessorKey: "sector", header: "Sector", cell: ({ getValue }) => (getValue() as string) || "—" },
      { accessorKey: "isin", header: "ISIN" },
      {
        accessorKey: "quantity",
        header: "Qty",
        cell: ({ getValue }) => formatNumber(getValue() as number, 0),
      },
      {
        accessorKey: "avg_buy_price",
        header: "Avg Buy",
        cell: ({ getValue }) => formatINR(getValue() as number),
      },
      {
        accessorKey: "current_price",
        header: "LTP",
        cell: ({ getValue }) => formatINR(getValue() as number | null),
      },
      {
        accessorKey: "invested",
        header: "Invested",
        cell: ({ getValue }) => formatINR(getValue() as number, 0),
      },
      {
        accessorKey: "current_value",
        header: "Value",
        cell: ({ getValue }) => formatINR(getValue() as number | null, 0),
      },
      {
        accessorKey: "pnl",
        header: "Profit",
        cell: ({ row }) => (
          <span className={pnlClass(row.original.pnl)}>{formatINR(row.original.pnl, 0)}</span>
        ),
      },
      {
        accessorKey: "pnl_percent",
        header: "Profit %",
        cell: ({ row }) => (
          <span className={pnlClass(row.original.pnl_percent)}>
            {formatPct(row.original.pnl_percent)}
          </span>
        ),
      },
      {
        accessorKey: "recommended_sell",
        header: "Target Sell",
        cell: ({ getValue }) => formatINR(getValue() as number | null),
      },
      {
        accessorKey: "recommended_buy",
        header: "Target Buy",
        cell: ({ getValue }) => formatINR(getValue() as number | null),
      },
      {
        accessorKey: "suggested_buy_qty",
        header: "Sug. Qty",
        cell: ({ getValue }) => {
          const v = getValue() as number | null;
          return v != null ? formatNumber(v, 0) : "—";
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusBadge status={getValue() as string} />,
      },
      {
        id: "sell",
        header: "Sell",
        enableHiding: false,
        cell: ({ row }) => (
          <button
            type="button"
            title={`Record sell for ${row.original.ticker || "holding"}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-loss hover:bg-loss/10"
            onClick={(e) => {
              e.stopPropagation();
              setSellHolding(row.original);
            }}
          >
            <Power className="h-4 w-4" />
          </button>
        ),
      },
      {
        accessorKey: "notes",
        header: "Notes",
        cell: ({ getValue }) => (
          <span className="line-clamp-1 max-w-[140px] text-muted-foreground">
            {(getValue() as string) || "—"}
          </span>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  const exportCsv = () => {
    const headers = [
      "ticker",
      "company_name",
      "exchange",
      "sector",
      "isin",
      "quantity",
      "avg_buy_price",
      "current_price",
      "invested",
      "current_value",
      "pnl",
      "pnl_percent",
      "recommended_sell",
      "recommended_buy",
      "suggested_buy_qty",
      "status",
      "notes",
    ] as const;
    const lines = [
      headers.join(","),
      ...data.map((row) =>
        headers
          .map((h) => {
            const val = row[h];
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
  };

  return (
    <div className="space-y-3">
      <RecordSellDialog
        holding={sellHolding}
        open={!!sellHolding}
        onClose={() => setSellHolding(null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Filter table…"
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={exportCsv}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
        <div className="ml-auto flex flex-wrap gap-1">
          {table
            .getAllLeafColumns()
            .filter((col) => col.getCanHide())
            .map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={col.getToggleVisibilityHandler()}
                className={cn(
                  "rounded-md border px-2 py-1 text-[10px] uppercase",
                  col.getIsVisible() ? "border-primary/40 text-primary" : "text-muted-foreground"
                )}
              >
                {col.id}
              </button>
            ))}
        </div>
      </div>

      <div className="overflow-auto rounded-2xl border border-border/60 bg-card/50">
        <table className="w-full min-w-[1200px] border-collapse text-sm">
          <thead className="sticky top-0 z-[1] bg-muted/90 backdrop-blur">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    className="cursor-pointer whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {{ asc: " ↑", desc: " ↓" }[header.column.getIsSorted() as string] ?? null}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-t border-border/40 hover:bg-accent/40">
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={cn(
                      "px-3 py-2.5 tabular-nums",
                      cell.column.id === "ticker" ? "whitespace-normal" : "whitespace-nowrap"
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <p className="text-muted-foreground">
          Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount() || 1}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
