"use client";

import { useEffect, useState } from "react";
import { ExportCard } from "@/components/reports/export-card";
import { loadExportStamps } from "@/lib/reports-activity";
import {
  exportCapitalGains,
  exportCharges,
  exportCustom,
  exportDividends,
  exportHoldingsStatement,
  exportPnl,
  exportRealisedGains,
  exportTrades,
  exportValuation,
  HOLDING_COLUMNS,
  type ExportFormat,
} from "@/lib/reports-export";
import { Button } from "@/components/ui/button";

const GROUPS = [
  {
    title: "Portfolio reports",
    items: [
      {
        id: "holdings-statement",
        name: "Holdings statement",
        description: "Open positions with quantity, cost, and status.",
        run: exportHoldingsStatement,
      },
      {
        id: "portfolio-valuation",
        name: "Valuation",
        description: "Current value of each holding against invested amount.",
        run: exportValuation,
      },
      {
        id: "portfolio-pnl",
        name: "P&L",
        description: "Unrealised profit and loss by position.",
        run: exportPnl,
      },
    ],
  },
  {
    title: "Transaction reports",
    items: [
      {
        id: "trades",
        name: "Trades",
        description: "Portal buys and sells recorded in the trade ledger.",
        run: (format: ExportFormat) => exportTrades(format),
      },
      {
        id: "realised-gains",
        name: "Realised gains",
        description: "Sell trades with proceeds and realised P&L.",
        run: (format: ExportFormat) => exportRealisedGains(format),
      },
      {
        id: "charges",
        name: "Charges",
        description: "Trade list noting that charges are not stored on portal trades.",
        run: exportCharges,
      },
    ],
  },
  {
    title: "Tax packs",
    items: [
      {
        id: "capital-gains",
        name: "Capital gains",
        description: "Realised gains from sells, ready for tax review.",
        run: (format: ExportFormat) => exportCapitalGains(format),
      },
      {
        id: "dividend-summary",
        name: "Dividend summary",
        description: "Dividend records when present; otherwise an empty pack.",
        run: exportDividends,
      },
    ],
  },
] as const;

export default function ReportsExportPage() {
  const [stamps, setStamps] = useState<Record<string, string>>({});
  const [format, setFormat] = useState<ExportFormat>("CSV");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [columns, setColumns] = useState<string[]>([...HOLDING_COLUMNS]);

  useEffect(() => {
    setStamps(loadExportStamps());
  }, []);

  const refreshStamps = () => setStamps(loadExportStamps());

  return (
    <div className="space-y-8">
      {GROUPS.map((group) => (
        <section key={group.title} className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">{group.title}</h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {group.items.map((item) => (
              <ExportCard
                key={item.id}
                name={item.name}
                description={item.description}
                formats={["CSV", "XLSX", "PDF"]}
                lastGenerated={stamps[item.id]}
                onGenerate={async (fmt) => {
                  await item.run(fmt);
                  refreshStamps();
                }}
              />
            ))}
          </div>
        </section>
      ))}

      <section className="rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm">
        <h2 className="font-heading text-lg font-semibold">Custom export</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a date range, format, and columns. Holdings exports use current positions; the date
          range applies when the report is trade-based.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <label className="text-xs text-muted-foreground">
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
            />
          </label>
          <label className="text-xs text-muted-foreground">
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Format
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
              className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
            >
              <option>CSV</option>
              <option>XLSX</option>
              <option>PDF</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {HOLDING_COLUMNS.map((col) => {
            const on = columns.includes(col);
            return (
              <button
                key={col}
                type="button"
                onClick={() =>
                  setColumns((prev) => (on ? prev.filter((c) => c !== col) : [...prev, col]))
                }
                className={
                  on
                    ? "rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px]"
                    : "rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground"
                }
              >
                {col}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Last generated {stamps["custom-export"] ? new Date(stamps["custom-export"]).toLocaleString("en-IN") : "—"}
        </p>
        <Button
          className="mt-4 bg-amber-600 text-white hover:bg-amber-600/90"
          onClick={async () => {
            await exportCustom({ format, columns, from, to });
            refreshStamps();
          }}
        >
          Generate
        </Button>
      </section>
    </div>
  );
}
