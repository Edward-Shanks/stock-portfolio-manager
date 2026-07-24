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
import { Download } from "lucide-react";
import type { Holding } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatINR, formatPct, formatNumber, pnlClass, cn } from "@/lib/utils";

export function HoldingsTable({ data }: { data: Holding[] }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({
    isin: false,
    notes: false,
  });

  const columns = useMemo<ColumnDef<Holding>[]>(
    () => [
      { accessorKey: "ticker", header: "Ticker", cell: ({ row }) => row.original.ticker || "—" },
      {
        accessorKey: "company_name",
        header: "Company",
        cell: ({ row }) => (
          <span className="line-clamp-1 max-w-[180px]">{row.original.company_name || "—"}</span>
        ),
      },
      { accessorKey: "sector", header: "Sector", cell: ({ getValue }) => (getValue() as string) || "—" },
      { accessorKey: "isin", header: "ISIN" },
      { accessorKey: "exchange", header: "Exch" },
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
    const headers = columns
      .map((c) => ("accessorKey" in c ? String(c.accessorKey) : ""))
      .filter(Boolean);
    const lines = [
      headers.join(","),
      ...data.map((row) =>
        headers
          .map((h) => {
            const val = row[h as keyof Holding];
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
          {table.getAllLeafColumns().map((col) => (
            <button
              key={col.id}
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
                  <td key={cell.id} className="whitespace-nowrap px-3 py-2.5 tabular-nums">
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
