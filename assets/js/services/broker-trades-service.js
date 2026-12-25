// Browser-side broker order-report parser, dedupe, running weighted-average timeline, and suggestions
window.SWBrokerTrades = (function () {
  function parseDate(raw) {
    const s = String(raw || "").trim();
    if (!s) return new Date().toISOString();
    // DD-MM-YYYY hh:mm AM/PM (Groww format)
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?/i);
    if (m) {
      let hh = Number(m[4] || 0);
      const mm = Number(m[5] || 0);
      const ampm = (m[6] || "").toUpperCase();
      if (ampm === "PM" && hh < 12) hh += 12;
      if (ampm === "AM" && hh === 12) hh = 0;
      const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hh, mm);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }

  function normRow(r, idx) {
    const sym = String(r.symbol || r.ticker || "").trim().toUpperCase();
    const isin = String(r.isin || r.isin_number || "").trim().toUpperCase() || null;
    const side = String(r.type || r.side || "").trim().toUpperCase().includes("SELL") ? "SELL" : "BUY";
    const qty = Number(r.quantity ?? r.qty ?? 0);
    const value = Number(r.value ?? r.amount ?? 0);
    const price = Number(r.price) || (qty > 0 ? value / qty : 0);
    const exch = String(r.exchange || "NSE").trim().toUpperCase();
    const orderId = String(r.exchange_order_id || r.order_id || `row-${idx}-${sym}-${qty}`).trim();
    const execAt = parseDate(r.execution_date_and_time || r.executed_at || r.date);
    return {
      stock_name: r.stock_name || r.company_name || sym,
      symbol: sym, isin, side, quantity: qty, value: value || qty * price, price,
      exchange: exch, exchange_order_id: orderId, executed_at: execAt,
      order_status: r.order_status || "EXECUTED",
      instrument_key: isin || sym,
    };
  }

  async function preview(portfolioId, file) {
    const { rows } = await window.SWHoldings.readTabularFile(file);
    const existing = await window.SWDB.getByIndex("broker_trades", "portfolio_id", portfolioId);
    const existingIds = new Set(existing.map((t) => `${t.exchange}:${t.exchange_order_id}`));
    const parsed = [], errors = [];
    let dupes = 0;

    rows.forEach((raw, i) => {
      const r = normRow(raw, i + 1);
      if (!r.symbol || r.quantity <= 0) { errors.push({ row: i + 1, error: "Missing symbol or invalid quantity" }); return; }
      const isDup = existingIds.has(`${r.exchange}:${r.exchange_order_id}`);
      if (isDup) dupes++;
      parsed.push(Object.assign({}, r, { already_imported: isDup }));
    });
    return { filename: file.name, total_rows: rows.length, valid_rows: parsed.length, error_rows: errors.length, duplicate_rows: dupes, errors, rows: parsed, rows_json: parsed };
  }

  async function commitUpload(portfolioId, file) {
    const prev = await preview(portfolioId, file);
    const importId = window.SWDB.uuid();
    let imported = 0, dupes = 0;
    for (const r of prev.rows) {
      if (r.already_imported) { dupes++; continue; }
      await window.SWDB.put("broker_trades", Object.assign({ id: window.SWDB.uuid(), portfolio_id: portfolioId, import_id: importId, match_method: "symbol", created_at: window.SWDB.nowIso() }, r));
      imported++;
    }
    await window.SWDB.put("broker_trade_imports", {
      id: importId, portfolio_id: portfolioId, filename: file.name, broker_label: "groww-csv",
      total_rows: prev.total_rows, imported_rows: imported, skipped_rows: 0, error_rows: prev.error_rows, duplicate_rows: dupes, created_at: window.SWDB.nowIso(),
    });
    return { import_id: importId, imported_rows: imported, duplicate_rows: dupes, error_rows: prev.error_rows };
  }

  function buildInstrumentDetail(key, trades) {
    const sorted = [...trades].sort((a, b) => new Date(a.executed_at) - new Date(b.executed_at));
    let pos = 0, avg = 0, realized = 0, buyQty = 0, buyVal = 0, sellQty = 0, sellVal = 0;
    const timeline = [];
    for (const t of sorted) {
      let rp = null;
      if (t.side === "BUY") {
        const np = pos + t.quantity;
        avg = np > 0 ? (pos * avg + t.value) / np : t.price;
        pos = np; buyQty += t.quantity; buyVal += t.value;
      } else {
        const from = Math.min(t.quantity, Math.max(pos, 0));
        rp = from > 0 ? (t.price - avg) * from : 0;
        realized += rp;
        pos = Math.max(0, pos - t.quantity);
        if (pos <= 1e-9) avg = 0;
        sellQty += t.quantity; sellVal += t.value;
      }
      timeline.push(Object.assign({}, t, { position_after: pos, avg_cost_after: pos > 0 ? avg : null, realized_pnl: rp, running_realized_pnl: realized }));
    }
    const sample = sorted[0] || {};
    const avgBuy = buyQty > 0 ? buyVal / buyQty : null;
    const avgSell = sellQty > 0 ? sellVal / sellQty : null;
    const suggestions = [];
    if (avgBuy != null) suggestions.push({ action: "BUY_ZONE", label: "Historical Buy Zone", price: avgBuy, reasoning: `Derived from average executed buy price across ${buyQty} shares.` });
    if (avgSell != null) suggestions.push({ action: "SELL_ZONE", label: "Historical Profit-Booking Level", price: avgSell, reasoning: `Derived from average executed sell price across ${sellQty} shares.` });
    return {
      instrument_key: key, symbol: sample.symbol || key, isin: sample.isin || null, stock_name: sample.stock_name || null,
      buy_qty: buyQty, sell_qty: sellQty, buy_value: buyVal, sell_value: sellVal,
      avg_buy_price: avgBuy, avg_sell_price: avgSell, open_qty: pos, open_avg_cost: pos > 0 ? avg : null,
      open_invested: pos > 0 ? pos * avg : 0, realized_pnl: realized, trade_count: sorted.length,
      timeline, recommendations: { disclaimer: "Derived strictly from imported execution history.", suggestions, pattern: {} },
    };
  }

  async function listInstruments(portfolioId) {
    const all = await window.SWDB.getByIndex("broker_trades", "portfolio_id", portfolioId);
    const byKey = {};
    for (const t of all) {
      const k = t.instrument_key || t.isin || t.symbol;
      if (!byKey[k]) byKey[k] = [];
      byKey[k].push(t);
    }
    return Object.entries(byKey).map(([k, ts]) => buildInstrumentDetail(k, ts));
  }

  async function getInstrument(portfolioId, key) {
    const all = await window.SWDB.getByIndex("broker_trades", "portfolio_id", portfolioId);
    const needle = String(key || "").toUpperCase();
    const match = all.filter((t) => [t.instrument_key, t.isin, t.symbol].some((v) => String(v || "").toUpperCase() === needle));
    return buildInstrumentDetail(key, match);
  }

  return { preview, commitUpload, listInstruments, getInstrument };
})();
