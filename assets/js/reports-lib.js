// Reports activity log, export stamps, and CSV/XLSX/PDF export helpers
window.SWReports = (function () {
  const ACT_KEY = "stock-watcher-reports-activity";
  const EXP_KEY = "stock-watcher-reports-exports";
  const HOLDING_COLUMNS = [
    "ticker", "company_name", "isin", "quantity", "avg_buy_price",
    "current_price", "invested", "current_value", "pnl", "pnl_percent", "status",
  ];

  function readJson(k, fb) {
    try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; }
  }

  function loadActivity() {
    const rows = readJson(ACT_KEY, []);
    return Array.isArray(rows) ? rows : [];
  }

  function recordActivity(ev) {
    const next = Object.assign({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
    }, ev);
    const rows = [next, ...loadActivity()].slice(0, 200);
    localStorage.setItem(ACT_KEY, JSON.stringify(rows));
    window.dispatchEvent(new Event("reports-activity"));
    return next;
  }

  function loadExportStamps() { return readJson(EXP_KEY, {}); }
  function stampExport(id) {
    const s = loadExportStamps();
    s[id] = new Date().toISOString();
    localStorage.setItem(EXP_KEY, JSON.stringify(s));
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  function csvEscape(v) { return `"${String(v ?? "").replace(/"/g, '""')}"`; }
  function rowsToCsv(headers, rows) {
    return [headers.join(","), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(","))].join("\n");
  }

  function downloadTable(filenameBase, format, headers, rows, title) {
    if (format === "XLSX" && window.XLSX) {
      const ws = window.XLSX.utils.json_to_sheet(rows, { header: headers });
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, "Report");
      window.XLSX.writeFile(wb, `${filenameBase}.xlsx`);
      return;
    }
    if (format === "PDF" && window.jspdf && window.jspdf.jsPDF) {
      const doc = new window.jspdf.jsPDF({ orientation: headers.length > 6 ? "landscape" : "portrait" });
      doc.setFontSize(14);
      doc.text(title, 14, 16);
      if (typeof doc.autoTable === "function") {
        doc.autoTable({ startY: 22, head: [headers], body: rows.map((r) => headers.map((h) => String(r[h] ?? ""))) });
      }
      doc.save(`${filenameBase}.pdf`);
      return;
    }
    if (format !== "CSV") {
      window.SWStore.toast(`${format} library not loaded (offline?) — downloaded CSV instead`, "info");
    }
    downloadBlob(rowsToCsv(headers, rows), `${filenameBase}.csv`, "text/csv");
  }

  function finish(id, name, records) {
    stampExport(id);
    recordActivity({ kind: "export", name, records, status: "success" });
    window.SWStore.toast(`Exported ${name}`, "success");
  }

  function inRange(iso, from, to) {
    if (!iso) return !from && !to;
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return true;
    if (from && t < new Date(from).getTime()) return false;
    if (to) {
      const end = new Date(to); end.setHours(23, 59, 59, 999);
      if (t > end.getTime()) return false;
    }
    return true;
  }

  async function loadReportsBundle() { return window.SWApi.get("/reports"); }
  async function loadTrades() { return window.SWApi.get("/trades?limit=500"); }

  async function exportHoldingsStatement(format) {
    const data = await loadReportsBundle();
    const holdings = data.holdings || [];
    const rows = holdings.map((h) => {
      const row = {};
      HOLDING_COLUMNS.forEach((k) => { row[k] = h[k]; });
      return row;
    });
    downloadTable("holdings-statement", format, HOLDING_COLUMNS, rows, "Holdings statement");
    finish("holdings-statement", `Holdings statement · ${format}`, holdings.length);
  }

  async function exportValuation(format) {
    const data = await loadReportsBundle();
    const holdings = data.holdings || [];
    const headers = ["ticker", "quantity", "current_price", "current_value", "invested"];
    const rows = holdings.map((h) => ({ ticker: h.ticker, quantity: h.quantity, current_price: h.current_price, current_value: h.current_value, invested: h.invested }));
    downloadTable("portfolio-valuation", format, headers, rows, "Portfolio valuation");
    finish("portfolio-valuation", `Portfolio valuation · ${format}`, holdings.length);
  }

  async function exportPnl(format) {
    const data = await loadReportsBundle();
    const holdings = data.holdings || [];
    const headers = ["ticker", "invested", "current_value", "pnl", "pnl_percent", "status"];
    const rows = holdings.map((h) => ({ ticker: h.ticker, invested: h.invested, current_value: h.current_value, pnl: h.pnl, pnl_percent: h.pnl_percent, status: h.status }));
    downloadTable("portfolio-pnl", format, headers, rows, "Portfolio P&L");
    finish("portfolio-pnl", `Portfolio P&L · ${format}`, holdings.length);
  }

  async function exportTrades(format, from, to) {
    const trades = (await loadTrades()).filter((t) => inRange(t.created_at, from, to));
    const headers = ["created_at", "side", "ticker", "isin", "quantity", "price", "pnl", "notes"];
    const rows = trades.map((t) => ({ created_at: t.created_at, side: t.side, ticker: t.ticker, isin: t.isin, quantity: t.quantity, price: t.price, pnl: t.pnl, notes: t.notes }));
    downloadTable("trades", format, headers, rows, "Trades");
    finish("trades", `Trades · ${format}`, trades.length);
  }

  async function exportRealisedGains(format, from, to) {
    const trades = (await loadTrades()).filter((t) => String(t.side || "").toUpperCase() === "SELL" && inRange(t.created_at, from, to));
    const headers = ["created_at", "ticker", "quantity", "price", "avg_buy_price", "proceeds", "pnl"];
    const rows = trades.map((t) => ({ created_at: t.created_at, ticker: t.ticker, quantity: t.quantity, price: t.price, avg_buy_price: t.avg_buy_price, proceeds: t.proceeds, pnl: t.pnl }));
    downloadTable("realised-gains", format, headers, rows, "Realised gains");
    finish("realised-gains", `Realised gains · ${format}`, trades.length);
  }

  async function exportCharges(format) {
    const trades = await loadTrades();
    const headers = ["created_at", "side", "ticker", "quantity", "price", "notes"];
    const rows = trades.map((t) => ({ created_at: t.created_at, side: t.side, ticker: t.ticker, quantity: t.quantity, price: t.price, notes: "Charges not stored on portal trades" }));
    downloadTable("charges", format, headers, rows, "Charges");
    finish("charges", `Charges · ${format}`, trades.length);
  }

  async function exportCapitalGains(format, from, to) {
    await exportRealisedGains(format, from, to);
    stampExport("capital-gains");
  }

  async function exportDividends(format) {
    downloadTable("dividend-summary", format, ["ticker", "amount", "note"], [{ ticker: "", amount: "", note: "No dividend records stored." }], "Dividend summary");
    finish("dividend-summary", `Dividend summary · ${format}`, 0);
  }

  async function exportCustom(opts) {
    const data = await loadReportsBundle();
    const holdings = data.holdings || [];
    const cols = opts.columns && opts.columns.length ? opts.columns : HOLDING_COLUMNS;
    const rows = holdings.map((h) => {
      const r = {};
      cols.forEach((c) => { r[c] = h[c]; });
      return r;
    });
    downloadTable("custom-export", opts.format, cols, rows, "Custom export");
    finish("custom-export", `Custom export · ${opts.format}`, holdings.length);
  }

  return {
    HOLDING_COLUMNS, loadActivity, recordActivity, loadExportStamps, stampExport,
    downloadBlob, rowsToCsv, exportHoldingsStatement, exportValuation, exportPnl,
    exportTrades, exportRealisedGains, exportCharges, exportCapitalGains, exportDividends, exportCustom,
  };
})();
