// Watchlist buckets, multi-level sticky alerts, global search, and import
window.SWWatchlist = (function () {
  const MAX_ITEMS = 100;

  async function enrichItem(item) {
    const q = await window.SWPricing.getQuote(item.ticker, item.exchange || "NSE");
    const alerts = await window.SWDB.getByIndex("watchlist_alerts", "watchlist_item_id", item.id);
    const ltp = q && q.ltp != null ? Number(q.ltp) : null;
    let buyTrig = false, sellTrig = false;
    for (const a of alerts) {
      if (a.status === "active" && ltp != null) {
        if (String(a.side).toUpperCase() === "BUY" && ltp <= Number(a.price)) {
          a.status = "triggered"; a.triggered_at = window.SWDB.nowIso();
          await window.SWDB.put("watchlist_alerts", a);
        } else if (String(a.side).toUpperCase() === "SELL" && ltp >= Number(a.price)) {
          a.status = "triggered"; a.triggered_at = window.SWDB.nowIso();
          await window.SWDB.put("watchlist_alerts", a);
        }
      }
      if (a.status === "triggered") {
        if (String(a.side).toUpperCase() === "BUY") buyTrig = true;
        if (String(a.side).toUpperCase() === "SELL") sellTrig = true;
      }
    }
    return Object.assign({}, item, {
      ltp, day_change_percent: q?.day_change_percent ?? null,
      day_high: q?.high ?? q?.day_high ?? null, day_low: q?.low ?? q?.day_low ?? null,
      high_3m: q?.high_3m ?? null, low_3m: q?.low_3m ?? null,
      high_6m: q?.high_6m ?? null, low_6m: q?.low_6m ?? null,
      high_1y: q?.high_1y ?? q?.week52_high ?? null, low_1y: q?.low_1y ?? q?.week52_low ?? null,
      recommended_buy_price: ltp ? Math.round(ltp * 0.92 * 100) / 100 : null,
      recommended_sell_price: ltp ? Math.round(ltp * 1.15 * 100) / 100 : null,
      alert_buy_triggered: buyTrig, alert_sell_triggered: sellTrig,
      alerts,
    });
  }

  async function listBuckets(portfolioId) {
    const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", portfolioId);
    const out = [];
    for (const w of wls) {
      const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
      out.push(Object.assign({}, w, { item_count: items.length, max_items: MAX_ITEMS, items: [] }));
    }
    return out;
  }

  async function getBucket(id) {
    const w = await window.SWDB.get("watchlists", id);
    if (!w) throw new Error("Watchlist bucket not found.");
    const rawItems = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
    const items = [];
    for (const it of rawItems) items.push(await enrichItem(it));
    return Object.assign({}, w, { item_count: items.length, max_items: MAX_ITEMS, items });
  }

  async function createBucket(portfolioId, name) {
    const rec = { id: window.SWDB.uuid(), portfolio_id: portfolioId, name: String(name || "New Bucket").trim(), created_at: window.SWDB.nowIso() };
    await window.SWDB.put("watchlists", rec);
    return Object.assign({}, rec, { item_count: 0, max_items: MAX_ITEMS, items: [] });
  }

  async function renameBucket(id, name) {
    const w = await window.SWDB.get("watchlists", id);
    if (!w) throw new Error("Watchlist not found.");
    w.name = String(name || w.name).trim();
    await window.SWDB.put("watchlists", w);
    return w;
  }

  async function deleteBucket(id) {
    const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", id);
    for (const it of items) await removeItem(it.id);
    await window.SWDB.remove("watchlists", id);
    return { ok: true };
  }

  async function addItem(watchlistId, body) {
    const cur = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", watchlistId);
    if (cur.length >= MAX_ITEMS) throw new Error(`Limit is ${MAX_ITEMS} stocks per bucket.`);
    const tk = String(body.ticker || "").trim().toUpperCase();
    if (!tk) throw new Error("Ticker required.");
    if (cur.some((i) => String(i.ticker).toUpperCase() === tk)) throw new Error(`${tk} is already in this bucket.`);
    const master = await window.SWHoldings.lookupMaster(body.isin, tk);
    const item = {
      id: window.SWDB.uuid(), watchlist_id: watchlistId,
      ticker: master ? master.symbol : tk,
      isin: body.isin || (master && master.isin) || null,
      company_name: body.company_name || (master && master.name) || tk,
      exchange: String(body.exchange || "NSE").toUpperCase(),
      notes: body.notes || null, alert_buy_price: null, alert_sell_price: null,
      created_at: window.SWDB.nowIso(),
    };
    await window.SWDB.put("watchlist_items", item);
    return enrichItem(item);
  }

  async function removeItem(itemId) {
    const alerts = await window.SWDB.getByIndex("watchlist_alerts", "watchlist_item_id", itemId);
    for (const a of alerts) await window.SWDB.remove("watchlist_alerts", a.id);
    await window.SWDB.remove("watchlist_items", itemId);
    return { ok: true };
  }

  async function addAlert(itemId, body) {
    const rec = {
      id: window.SWDB.uuid(), watchlist_item_id: itemId,
      side: String(body.side || "BUY").toUpperCase(),
      price: Number(body.price), label: body.label || null,
      status: "active", triggered_at: null, dismissed_at: null,
      created_at: window.SWDB.nowIso(),
    };
    if (!Number.isFinite(rec.price) || rec.price <= 0) throw new Error("Valid price required.");
    await window.SWDB.put("watchlist_alerts", rec);
    return rec;
  }

  async function deleteAlert(alertId) {
    await window.SWDB.remove("watchlist_alerts", alertId);
    return { ok: true };
  }

  async function triggeredAlerts(portfolioId) {
    const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", portfolioId);
    const out = [];
    for (const w of wls) {
      const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
      for (const it of items) {
        const enriched = await enrichItem(it);
        for (const a of enriched.alerts || []) {
          if (a.status === "triggered") {
            out.push(Object.assign({}, a, { ticker: it.ticker, company_name: it.company_name, watchlist_id: w.id, watchlist_name: w.name, ltp: enriched.ltp }));
          }
        }
      }
    }
    return out;
  }

  async function search(portfolioId, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", portfolioId);
    const hits = [];
    for (const w of wls) {
      const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
      for (const it of items) {
        if ([it.ticker, it.company_name, it.isin].some((v) => String(v || "").toLowerCase().includes(q))) {
          const quote = await window.SWPricing.getQuote(it.ticker, it.exchange);
          hits.push({ watchlist_id: w.id, watchlist_name: w.name, ticker: it.ticker, company_name: it.company_name, ltp: quote?.ltp ?? null });
        }
      }
    }
    return hits;
  }

  async function bulkAdd(portfolioId, tickers) {
    const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", portfolioId);
    let target = wls[0];
    if (!target) target = await createBucket(portfolioId, "Default");
    let added = 0;
    for (const t of tickers || []) {
      try { await addItem(target.id, { ticker: t, exchange: "NSE" }); added++; } catch { /* skip dups */ }
    }
    return { added, watchlist_id: target.id };
  }

  async function previewImport(portfolioId, file) {
    const { rows } = await window.SWHoldings.readTabularFile(file);
    const out = rows.map((r, i) => {
      const sym = String(r.symbol || r.ticker || "").trim().toUpperCase();
      return { row: i + 1, ticker: sym, isin: r.isin_number || r.isin || null, company_name: r.trade_company || r.company_name || sym, exchange: String(r.exchange || "NSE").toUpperCase(), matched: !!sym, duplicate: false };
    });
    return { total: rows.length, matched: out.filter((x) => x.matched).length, unmatched: out.filter((x) => !x.matched).length, duplicates: 0, rows: out };
  }

  async function commitImport(portfolioId, file) {
    const prev = await previewImport(portfolioId, file);
    const res = await bulkAdd(portfolioId, prev.rows.filter((r) => r.ticker).map((r) => r.ticker));
    await window.SWDB.put("import_logs", { id: window.SWDB.uuid(), type: "watchlist", filename: file.name, total_rows: prev.total, success_rows: res.added, failed_rows: 0, message: `Added ${res.added} watchlist items`, created_at: window.SWDB.nowIso() });
    return { imported: res.added, total: prev.total };
  }

  return { listBuckets, getBucket, createBucket, renameBucket, deleteBucket, addItem, removeItem, addAlert, deleteAlert, triggeredAlerts, search, bulkAdd, previewImport, commitImport };
})();
