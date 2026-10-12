"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { useReports } from "@/hooks/use-portfolio";
import { ImportPanel } from "@/components/import/import-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatINR, formatPct } from "@/lib/utils";

type HoldingRow = {
  ticker?: string;
  company_name?: string;
  quantity?: number;
  avg_buy_price?: number;
  current_price?: number;
  invested?: number;
  current_value?: number;
  pnl?: number;
  pnl_percent?: number;
  status?: string;
  reasoning?: string;
};

function ReportsContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  // Legacy ?tab=trading redirects into Import data (trading file lives there now)
  const defaultTab =
    tabParam === "import" || tabParam === "trading" ? "import" : "exports";
  const { data, isLoading } = useReports();
  const holdings = (data?.holdings as HoldingRow[]) || [];
  const summary = data?.summary as Record<string, number> | undefined;
  const profit = data?.profit_report as Record<string, number> | undefined;

  const exportCsv = () => {
    const headers = [
      "ticker",
      "company_name",
      "quantity",
      "avg_buy_price",
      "current_price",
      "invested",
      "current_value",
      "pnl",
      "pnl_percent",
      "status",
    ];
    const lines = [
      headers.join(","),
      ...holdings.map((h) =>
        headers
          .map((k) => `"${String((h as Record<string, unknown>)[k] ?? "").replaceAll('"', '""')}"`)
          .join(",")
      ),
    ];
    downloadBlob(lines.join("\n"), "portfolio-report.csv", "text/csv");
    toast.success("CSV exported");
  };

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(holdings);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Holdings");
    XLSX.writeFile(wb, "portfolio-report.xlsx");
    toast.success("Excel exported");
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("Stock Watcher — Portfolio Report", 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Invested: ${formatINR(summary?.invested_amount)} | Current: ${formatINR(summary?.current_value)} | P&L: ${formatINR(summary?.overall_pnl)}`,
      14,
      26
    );
    autoTable(doc, {
      startY: 32,
      head: [["Ticker", "Qty", "Avg", "LTP", "P&L %", "Status"]],
      body: holdings.map((h) => [
        h.ticker || "",
        String(h.quantity ?? ""),
        String(h.avg_buy_price ?? ""),
        String(h.current_price ?? ""),
        String(h.pnl_percent?.toFixed?.(2) ?? ""),
        h.status || "",
      ]),
    });
    doc.save("portfolio-report.pdf");
    toast.success("PDF exported");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Import holdings, watchlist, trading files / NSE master, and export portfolio reports
        </p>
      </div>

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          <TabsTrigger value="import">Import data</TabsTrigger>
          <TabsTrigger value="exports">Exports & summary</TabsTrigger>
        </TabsList>

        <TabsContent value="import">
          <ImportPanel />
        </TabsContent>

        <TabsContent value="exports" className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv}>
              CSV
            </Button>
            <Button variant="outline" onClick={exportExcel}>
              Excel
            </Button>
            <Button onClick={exportPdf}>PDF</Button>
          </div>

          {isLoading && <p className="text-muted-foreground">Loading reports…</p>}

          <div className="grid gap-4 md:grid-cols-3">
            <Stat
              title="Portfolio Summary"
              lines={[
                `Value ${formatINR(summary?.portfolio_value)}`,
                `Invested ${formatINR(summary?.invested_amount)}`,
                `Return ${formatPct(summary?.overall_return_pct)}`,
              ]}
            />
            <Stat
              title="Profit Report"
              lines={[
                `Overall P&L ${formatINR(profit?.overall_pnl)}`,
                `Winners ${profit?.winners ?? 0}`,
                `Losers ${profit?.losers ?? 0}`,
              ]}
            />
            <Stat
              title="Holdings Report"
              lines={[
                `${holdings.length} positions`,
                `Export CSV / Excel / PDF`,
                `Includes status & reasoning`,
              ]}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Recommendations Snapshot</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {holdings
                .filter((h) => h.status && h.status !== "HOLD")
                .slice(0, 15)
                .map((h, i) => (
                  <div key={i} className="rounded-xl bg-muted/30 px-3 py-2 text-sm">
                    <span className="font-medium">{h.ticker}</span> · {h.status}
                    <p className="text-xs text-muted-foreground">{h.reasoning}</p>
                  </div>
                ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
      <ReportsContent />
    </Suspense>
  );
}

function Stat({ title, lines }: { title: string; lines: string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm text-muted-foreground">
        {lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </CardContent>
    </Card>
  );
}

function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
