// Reports bundle, NSE master CSV sync, and import log helpers
window.SWReportsSvc = (function () {
  async function getMasterStatus() {
    const cnt = await window.SWDB.count("master_stocks");
    return { ready: cnt > 0, count: cnt, source: "IndexedDB (local browser store)" };
  }

  async function importMasterCsvText(text, filename = "nse-master.csv") {
    const { rows } = window.SWHoldings.parseCsvText(text);
    const batch = [];
    const now = window.SWDB.nowIso();
    for (const r of rows) {
      const symbol = String(r.symbol || r.ticker || "").trim().toUpperCase();
      const isin = String(r.isin_number || r.isin || "").trim().toUpperCase();
      if (!symbol || !isin) continue;
      batch.push({
        id: `ms_${isin}`, symbol, name: r.name_of_company || r.company_name || r.name || symbol,
        series: r.series || "EQ", isin, exchange: "NSE",
        sector: r.sector || null, industry: r.industry || null, market_cap: null,
        asset_type: "EQUITY", created_at: now, updated_at: now,
      });
    }
    if (batch.length) await window.SWDB.bulkPut("master_stocks", batch);
    await window.SWDB.put("import_logs", { id: window.SWDB.uuid(), type: "master", filename, total_rows: rows.length, success_rows: batch.length, failed_rows: rows.length - batch.length, message: `Loaded ${batch.length} master stocks`, created_at: now });
    return { ok: true, imported: batch.length };
  }

  async function getReportsBundle(portfolioId, userId) {
    const summary = await window.SWPortfolio.summary(portfolioId, userId);
    const holdings = await window.SWHoldings.list(portfolioId);
    return {
      summary, holdings,
      profit_report: {
        invested_amount: summary.invested_amount,
        current_value: summary.current_value,
        overall_pnl: summary.overall_pnl,
        overall_return_pct: summary.overall_return_pct,
      },
    };
  }

  return { getMasterStatus, importMasterCsvText, getReportsBundle };
})();
