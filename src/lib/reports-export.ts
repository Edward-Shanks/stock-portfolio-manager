import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import { recordActivity, stampExport } from "@/lib/reports-activity";
import type { TradeHistory } from "@/types";

export type HoldingExportRow = {
  ticker?: string | null;
  company_name?: string | null;
  isin?: string | null;
  quantity?: number | null;
  avg_buy_price?: number | null;
  current_price?: number | null;
  invested?: number | null;
  current_value?: number | null;
  pnl?: number | null;
  pnl_percent?: number | null;
  status?: string | null;
  reasoning?: string | null;
  sector?: string | null;
};

export type ExportFormat = "CSV" | "XLSX" | "PDF";

const HOLDING_COLUMNS = [
  "ticker",
  "company_name",
  "isin",
  "quantity",
  "avg_buy_price",
  "current_price",
  "invested",
  "current_value",
  "pnl",
  "pnl_percent",
  "status",
] as const;

function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: unknown): string {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function rowsToCsv(headers: string[], rows: Record<string, unknown>[]): string {
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(",")),
  ].join("\n");
}

function downloadTable(
  filenameBase: string,
  format: ExportFormat,
  headers: string[],
  rows: Record<string, unknown>[],
  title: string
) {
  if (format === "CSV") {
    downloadBlob(rowsToCsv(headers, rows), `${filenameBase}.csv`, "text/csv");
    return;
  }
  if (format === "XLSX") {
    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, `${filenameBase}.xlsx`);
    return;
  }
  const doc = new jsPDF({ orientation: headers.length > 6 ? "landscape" : "portrait" });
  doc.setFontSize(14);
  doc.text(title, 14, 16);
  autoTable(doc, {
    startY: 22,
    head: [headers],
    body: rows.map((r) => headers.map((h) => String(r[h] ?? ""))),
  });
  doc.save(`${filenameBase}.pdf`);
}

function finish(reportId: string, name: string, records: number) {
  stampExport(reportId);
  recordActivity({
    kind: "export",
    name,
    records,
    status: "success",
  });
}

export async function loadReportsBundle() {
  return api.get<{
    summary?: Record<string, number>;
    holdings?: HoldingExportRow[];
    profit_report?: Record<string, number>;
  }>("/reports");
}

export async function loadTrades(): Promise<TradeHistory[]> {
  return api.get<TradeHistory[]>("/trades?limit=500");
}

function inRange(iso: string | null | undefined, from?: string, to?: string) {
  if (!iso) return !from && !to;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return true;
  if (from && t < new Date(from).getTime()) return false;
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (t > end.getTime()) return false;
  }
  return true;
}

export async function exportHoldingsStatement(format: ExportFormat) {
  const data = await loadReportsBundle();
  const holdings = data.holdings || [];
  const rows = holdings.map((h) => {
    const row: Record<string, unknown> = {};
    for (const k of HOLDING_COLUMNS) row[k] = h[k];
    return row;
  });
  downloadTable("holdings-statement", format, [...HOLDING_COLUMNS], rows, "Holdings statement");
  finish("holdings-statement", `Holdings statement · ${format}`, holdings.length);
}

export async function exportValuation(format: ExportFormat) {
  const data = await loadReportsBundle();
  const holdings = data.holdings || [];
  const headers = ["ticker", "quantity", "current_price", "current_value", "invested"];
  const rows = holdings.map((h) => ({
    ticker: h.ticker,
    quantity: h.quantity,
    current_price: h.current_price,
    current_value: h.current_value,
    invested: h.invested,
  }));
  downloadTable("portfolio-valuation", format, headers, rows, "Portfolio valuation");
  finish("portfolio-valuation", `Portfolio valuation · ${format}`, holdings.length);
}

export async function exportPnl(format: ExportFormat) {
  const data = await loadReportsBundle();
  const holdings = data.holdings || [];
  const summary = data.summary;
  const headers = ["ticker", "invested", "current_value", "pnl", "pnl_percent", "status"];
  const rows = holdings.map((h) => ({
    ticker: h.ticker,
    invested: h.invested,
    current_value: h.current_value,
    pnl: h.pnl,
    pnl_percent: h.pnl_percent,
    status: h.status,
  }));
  if (format === "PDF") {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("Stock Watcher — P&L", 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Invested: ${formatINR(summary?.invested_amount)} | Current: ${formatINR(summary?.current_value)} | P&L: ${formatINR(summary?.overall_pnl)}`,
      14,
      26
    );
    autoTable(doc, {
      startY: 32,
      head: [["Ticker", "Invested", "Value", "P&L", "P&L %", "Status"]],
      body: holdings.map((h) => [
        h.ticker || "",
        String(h.invested ?? ""),
        String(h.current_value ?? ""),
        String(h.pnl ?? ""),
        String(h.pnl_percent?.toFixed?.(2) ?? ""),
        h.status || "",
      ]),
    });
    doc.save("portfolio-pnl.pdf");
  } else {
    downloadTable("portfolio-pnl", format, headers, rows, "Portfolio P&L");
  }
  finish("portfolio-pnl", `Portfolio P&L · ${format}`, holdings.length);
}

export async function exportTrades(format: ExportFormat, from?: string, to?: string) {
  const trades = (await loadTrades()).filter((t) => inRange(t.created_at, from, to));
  const headers = ["created_at", "side", "ticker", "isin", "quantity", "price", "pnl", "notes"];
  const rows = trades.map((t) => ({
    created_at: t.created_at,
    side: t.side,
    ticker: t.ticker,
    isin: t.isin,
    quantity: t.quantity,
    price: t.price,
    pnl: t.pnl,
    notes: t.notes,
  }));
  downloadTable("trades", format, headers, rows, "Trades");
  finish("trades", `Trades · ${format}`, trades.length);
}

export async function exportRealisedGains(format: ExportFormat, from?: string, to?: string) {
  const trades = (await loadTrades()).filter(
    (t) => (t.side || "").toUpperCase() === "SELL" && inRange(t.created_at, from, to)
  );
  const headers = ["created_at", "ticker", "quantity", "price", "avg_buy_price", "proceeds", "pnl"];
  const rows = trades.map((t) => ({
    created_at: t.created_at,
    ticker: t.ticker,
    quantity: t.quantity,
    price: t.price,
    avg_buy_price: t.avg_buy_price,
    proceeds: t.proceeds,
    pnl: t.pnl,
  }));
  downloadTable("realised-gains", format, headers, rows, "Realised gains");
  finish("realised-gains", `Realised gains · ${format}`, trades.length);
}

export async function exportCharges(format: ExportFormat) {
  const trades = await loadTrades();
  const headers = ["created_at", "side", "ticker", "quantity", "price", "notes"];
  const rows = trades.map((t) => ({
    created_at: t.created_at,
    side: t.side,
    ticker: t.ticker,
    quantity: t.quantity,
    price: t.price,
    notes: "Charges are not stored on portal trades",
  }));
  downloadTable("charges", format, headers, rows, "Charges");
  finish("charges", `Charges · ${format}`, trades.length);
}

export async function exportCapitalGains(format: ExportFormat, from?: string, to?: string) {
  await exportRealisedGains(format, from, to);
  stampExport("capital-gains");
}

export async function exportDividends(format: ExportFormat) {
  const headers = ["ticker", "amount", "note"];
  const rows = [
    {
      ticker: "",
      amount: "",
      note: "No dividend records are stored in this portfolio.",
    },
  ];
  downloadTable("dividend-summary", format, headers, rows, "Dividend summary");
  finish("dividend-summary", `Dividend summary · ${format}`, 0);
}

export async function exportCustom(opts: {
  format: ExportFormat;
  columns: string[];
  from?: string;
  to?: string;
}) {
  const data = await loadReportsBundle();
  const holdings = data.holdings || [];
  const columns = opts.columns.length ? opts.columns : [...HOLDING_COLUMNS];
  const rows = holdings.map((h) => {
    const row: Record<string, unknown> = {};
    for (const c of columns) row[c] = (h as Record<string, unknown>)[c];
    return row;
  });
  downloadTable("custom-export", opts.format, columns, rows, "Custom export");
  finish("custom-export", `Custom export · ${opts.format}`, holdings.length);
}

export { HOLDING_COLUMNS };
