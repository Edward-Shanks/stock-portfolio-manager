// Holdings CRUD, averaging, price/recommendation refresh, and CSV/XLSX import
window.SWHoldings = (function () {
  function parseCsvText(text) {
    const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return { headers: [], rows: [] };
    const split = (line) => {
      const out = []; let cur = "", q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === "," && !q) { out.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      out.push(cur.trim()); return out;
    };
    const headers = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    return { headers, rows: lines.slice(1).map((l) => { const vals = split(l); const o = {}; headers.forEach((h, i) => o[h] = vals[i] ?? ""); return o; }) };
  }

  async function readTabularFile(file) {
    const name = String(file.name || "").toLowerCase();
    if ((name.endsWith(".xlsx") || name.endsWith(".xls")) && window.XLSX) {
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const raw = window.XLSX.utils.sheet_to_json(ws, { defval: "" });
      const rows = raw.map((r) => {
        const o = {};
        Object.entries(r).forEach(([k, v]) => { o[String(k).toLowerCase().replace(/[^a-z0-9]+/g, "_")] = v; });
        return o;
      });
      return { headers: rows[0] ? Object.keys(rows[0]) : [], rows };
    }
    return parseCsvText(await file.text());
  }

  async function lookupMaster(isin, ticker) {
    if (isin) {
      const byIsin = await window.SWDB.getOneByIndex("master_stocks", "isin", String(isin).trim().toUpperCase()).catch(() => null);
      if (byIsin) return byIsin;
    }
    if (ticker) {
      const bySym = await window.SWDB.getOneByIndex("master_stocks", "symbol", String(ticker).trim().toUpperCase()).catch(() => null);
      if (bySym) return bySym;
    }
    return null;
  }

  async function list(portfolioId) {
    return window.SWDB.getByIndex("holdings", "portfolio_id", portfolioId);
  }

  async function get(id) {
    return window.SWDB.get("holdings", id);
  }

  async function evaluateHolding(h, settings, force = false) {
    const q = await window.SWPricing.getQuote(h.ticker, h.exchange || "NSE", { asset_type: h.asset_type || "EQUITY", scheme_code: h.scheme_code, force });
    const ltp = q && q.ltp != null ? Number(q.ltp) : h.current_price;
    if (ltp != null) {
      h.current_price = ltp;
      h.current_value = ltp * h.quantity;
      h.pnl = h.current_value - h.invested;
      h.pnl_percent = h.invested ? (h.pnl / h.invested) * 100 : 0;
      const prev = q && q.previous_close != null ? Number(q.previous_close) : null;
      h.day_change = prev ? (ltp - prev) * h.quantity : (h.day_change || 0);
      h.day_change_percent = prev ? ((ltp - prev) / prev) * 100 : (h.day_change_percent || 0);
      if (q && q.sector && !h.sector) h.sector = q.sector;
      if (q && q.industry && !h.industry) h.industry = q.industry;
      if (q && q.market_cap != null && h.market_cap == null) h.market_cap = q.market_cap;
    }
    const rec = window.SWRecEngine.evaluate({
      avg_buy: h.avg_buy_price,
      current_price: h.current_price,
      quantity: h.quantity,
      target_gain_pct: h.target_gain_pct ?? settings?.target_gain_pct ?? 25,
      stop_loss_pct: h.stop_loss_pct ?? settings?.stop_loss_pct ?? 10,
      dip_threshold_pct: h.dip_threshold_pct ?? settings?.dip_threshold_pct ?? 8,
      watch_band_pct: h.watch_band_pct ?? settings?.watch_band_pct ?? 5,
      week52_high: q?.week52_high ?? null,
      week52_low: q?.week52_low ?? null,
      previous_close: q?.previous_close ?? null,
      sma20: q?.sma_20 ?? null,
      rsi: q?.rsi_14 ?? null,
      needs_confirmation: !!h.needs_confirmation,
      ticker: h.ticker,
    });
    h.status = rec.status;
    h.recommended_sell = rec.recommended_sell_price;
    h.recommended_buy = rec.recommended_buy_price;
    h.suggested_buy_qty = rec.suggested_buy_qty;
    h.new_avg_price = rec.new_avg_price;
    h.reasoning = rec.reasoning;
    h.updated_at = window.SWDB.nowIso();
    await window.SWDB.put("holdings", h);

    const existingRec = await window.SWDB.getOneByIndex("recommendations", "holding_id", h.id).catch(() => null);
    const recRow = {
      id: existingRec ? existingRec.id : window.SWDB.uuid(),
      holding_id: h.id,
      recommended_sell_price: rec.recommended_sell_price,
      recommended_buy_price: rec.recommended_buy_price,
      suggested_buy_qty: rec.suggested_buy_qty,
      new_avg_price: rec.new_avg_price,
      new_breakeven_pct: rec.new_breakeven_pct,
      status: rec.status,
      reasoning: rec.reasoning,
      extras: JSON.stringify(rec.extras || {}),
      created_at: existingRec ? existingRec.created_at : window.SWDB.nowIso(),
      updated_at: window.SWDB.nowIso(),
    };
    await window.SWDB.put("recommendations", recRow);
    return { holding: h, rec: recRow, matchedQuote: !!q };
  }

  async function add(portfolioId, userId, body) {
    const qty = Number(body.quantity) || 0;
    const price = Number(body.avg_buy_price) || 0;
    if (qty <= 0 || price <= 0) throw new Error("Quantity and average buy price must be positive.");
    const ticker = String(body.ticker || "").trim().toUpperCase();
    if (!ticker) throw new Error("Ticker is required.");
    const exch = String(body.exchange || "NSE").trim().toUpperCase();
    const master = await lookupMaster(body.isin, ticker);
    const settings = await window.SWDB.get("settings", userId);

    const existing = (await list(portfolioId)).find((h) => String(h.ticker || "").toUpperCase() === ticker && String(h.exchange || "NSE").toUpperCase() === exch);
    const now = window.SWDB.nowIso();
    let h;
    if (existing) {
      const totalQty = Number(existing.quantity) + qty;
      const totalInv = Number(existing.invested) + qty * price;
      existing.quantity = totalQty;
      existing.avg_buy_price = totalInv / totalQty;
      existing.invested = totalInv;
      if (body.sector) existing.sector = body.sector;
      if (body.notes) existing.notes = body.notes;
      existing.updated_at = now;
      h = existing;
    } else {
      h = {
        id: window.SWDB.uuid(), portfolio_id: portfolioId,
        ticker: master ? master.symbol : ticker,
        isin: body.isin || (master && master.isin) || null,
        scheme_code: body.scheme_code || null,
        company_name: body.company_name || (master && master.name) || ticker,
        exchange: exch, asset_type: body.asset_type || (master && master.asset_type) || "EQUITY",
        quantity: qty, avg_buy_price: price, invested: qty * price,
        current_price: null, current_value: null, pnl: null, pnl_percent: null,
        day_change: 0, day_change_percent: 0,
        sector: body.sector || (master && master.sector) || null,
        industry: (master && master.industry) || null,
        market_cap: (master && master.market_cap) || null,
        notes: body.notes || null, needs_confirmation: false,
        status: "REVIEW", created_at: now, updated_at: now,
      };
    }
    const { holding } = await evaluateHolding(h, settings);
    await window.SWTrades.record({
      portfolio_id: portfolioId, holding_id: holding.id, side: "BUY",
      ticker: holding.ticker, isin: holding.isin, company_name: holding.company_name,
      exchange: holding.exchange, quantity: qty, price, avg_buy_price: holding.avg_buy_price,
      invested: qty * price, proceeds: null, pnl: null, notes: body.notes || "Manual buy", source: "manual",
    });
    return holding;
  }

  async function update(id, userId, body) {
    const h = await get(id);
    if (!h) throw new Error("Holding not found.");
    Object.assign(h, body, { updated_at: window.SWDB.nowIso() });
    h.invested = Number(h.quantity) * Number(h.avg_buy_price);
    const settings = await window.SWDB.get("settings", userId);
    const { holding } = await evaluateHolding(h, settings);
    return holding;
  }

  async function remove(id) {
    const rec = await window.SWDB.getOneByIndex("recommendations", "holding_id", id).catch(() => null);
    if (rec) await window.SWDB.remove("recommendations", rec.id);
    await window.SWDB.remove("holdings", id);
    return { ok: true };
  }

  async function sell(portfolioId, userId, holdingId, body) {
    const h = await get(holdingId);
    if (!h) throw new Error("Holding not found.");
    const sq = Number(body.quantity) || 0;
    const sp = Number(body.price) || 0;
    if (sq <= 0 || sp <= 0) throw new Error("Quantity and sell price must be positive.");
    if (sq > Number(h.quantity) + 1e-6) throw new Error("Cannot sell more than held quantity.");
    const proceeds = sq * sp;
    const cost = sq * Number(h.avg_buy_price);
    const pnl = proceeds - cost;

    await window.SWTrades.record({
      portfolio_id: portfolioId, holding_id: h.id, side: "SELL",
      ticker: h.ticker, isin: h.isin, company_name: h.company_name,
      exchange: h.exchange, quantity: sq, price: sp, avg_buy_price: h.avg_buy_price,
      invested: cost, proceeds, pnl, notes: body.notes || null, source: "portal",
    });

    const rem = Number(h.quantity) - sq;
    if (rem <= 1e-6) {
      await remove(h.id);
      return { ok: true, remaining_qty: 0, realized_pnl: pnl };
    }
    h.quantity = rem;
    h.invested = rem * Number(h.avg_buy_price);
    const settings = await window.SWDB.get("settings", userId);
    await evaluateHolding(h, settings);
    return { ok: true, remaining_qty: rem, realized_pnl: pnl };
  }

  async function previewImport(portfolioId, file) {
    const { rows } = await readTabularFile(file);
    const existing = await list(portfolioId);
    const exIsins = new Set(existing.map((h) => String(h.isin || "").toUpperCase()).filter(Boolean));
    const exTickers = new Set(existing.map((h) => String(h.ticker || "").toUpperCase()).filter(Boolean));
    const out = [];
    let matched = 0, unmatched = 0, duplicates = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const isin = String(r.isin || r.isin_number || "").trim().toUpperCase();
      const sym = String(r.symbol || r.ticker || "").trim().toUpperCase();
      const qty = Number(r.quantity ?? r.qty ?? 0);
      const avg = Number(r.average_buy_price ?? r.avg_buy_price ?? r.avg_price ?? 0);
      const master = await lookupMaster(isin, sym);
      const isDup = (isin && exIsins.has(isin)) || (sym && exTickers.has(sym));
      if (isDup) duplicates++;
      if (master || sym) matched++; else unmatched++;
      out.push({
        row: i + 1, isin: isin || (master && master.isin) || null,
        ticker: (master && master.symbol) || sym || null,
        company_name: (master && master.name) || r.company_name || sym || null,
        quantity: qty, avg_buy_price: avg, exchange: String(r.exchange || "NSE").toUpperCase(),
        sector: r.sector || (master && master.sector) || null, notes: r.notes || null,
        matched: !!(master || sym), duplicate: !!isDup,
        status: isDup ? "duplicate" : (master || sym ? "matched" : "unmatched"),
      });
    }
    return { total: rows.length, matched, unmatched, duplicates, rows: out };
  }

  async function commitImport(portfolioId, userId, file) {
    const prev = await previewImport(portfolioId, file);
    let imported = 0;
    for (const r of prev.rows) {
      if (!r.ticker || r.quantity <= 0 || r.avg_buy_price <= 0) continue;
      await add(portfolioId, userId, {
        ticker: r.ticker, isin: r.isin, company_name: r.company_name,
        quantity: r.quantity, avg_buy_price: r.avg_buy_price,
        exchange: r.exchange, sector: r.sector, notes: r.notes,
      });
      imported++;
    }
    await window.SWDB.put("import_logs", { id: window.SWDB.uuid(), type: "holdings", filename: file.name, total_rows: prev.total, success_rows: imported, failed_rows: prev.total - imported, message: `Imported ${imported} holdings`, created_at: window.SWDB.nowIso() });
    return { imported, total: prev.total, duplicates: prev.duplicates };
  }

  return { list, get, add, update, remove, sell, evaluateHolding, previewImport, commitImport, readTabularFile, parseCsvText, lookupMaster };
})();
