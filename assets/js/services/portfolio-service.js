// Portfolio summary, allocation charts, price refresh, and scoped deletes
window.SWPortfolio = (function () {
  const MCAP_COLORS = { "Large cap": "#3B4A9A", "Mid cap": "#7EB8DA", "Small cap": "#2DD4A8", "Others": "#94A3B8" };
  const SECTOR_COLORS = ["#2DD4A8","#A3E635","#FACC15","#FB923C","#F97316","#60A5FA","#A78BFA","#F472B6","#34D399","#F87171","#38BDF8","#C084FC"];

  async function refreshPricesAndRecs(portfolioId, userId, force = true) {
    const holdings = await window.SWHoldings.list(portfolioId);
    const settings = await window.SWDB.get("settings", userId);
    let updated = 0, failed = 0;
    for (const h of holdings) {
      try {
        const res = await window.SWHoldings.evaluateHolding(h, settings, force);
        if (res.matchedQuote) updated++; else failed++;
      } catch {
        failed++;
      }
    }
    return { updated, failed, total: holdings.length };
  }

  async function getRecommendations(portfolioId) {
    const holdings = await window.SWHoldings.list(portfolioId);
    const out = [];
    for (const h of holdings) {
      const rec = await window.SWDB.getOneByIndex("recommendations", "holding_id", h.id).catch(() => null);
      if (rec) {
        let extras = null;
        try { extras = rec.extras ? JSON.parse(rec.extras) : null; } catch { extras = null; }
        out.push({
          holding_id: h.id, ticker: h.ticker, company_name: h.company_name,
          recommended_sell_price: rec.recommended_sell_price, recommended_buy_price: rec.recommended_buy_price,
          suggested_buy_qty: rec.suggested_buy_qty, new_avg_price: rec.new_avg_price,
          new_breakeven_pct: rec.new_breakeven_pct, status: rec.status, reasoning: rec.reasoning, extras,
        });
      } else {
        out.push({
          holding_id: h.id, ticker: h.ticker, company_name: h.company_name,
          recommended_sell_price: h.recommended_sell ?? null, recommended_buy_price: h.recommended_buy ?? null,
          suggested_buy_qty: h.suggested_buy_qty ?? null, new_avg_price: h.new_avg_price ?? null,
          new_breakeven_pct: null, status: h.status || "REVIEW", reasoning: h.reasoning || "Run Refresh to evaluate.", extras: null,
        });
      }
    }
    return out;
  }

  async function summary(portfolioId, userId) {
    const holdings = await window.SWHoldings.list(portfolioId);
    const settings = await window.SWDB.get("settings", userId);
    const pf = await window.SWDB.get("portfolios", portfolioId);

    const invested = holdings.reduce((s, h) => s + (Number(h.invested) || 0), 0);
    const current = holdings.reduce((s, h) => s + Number(h.current_value ?? h.invested ?? 0), 0);
    const overallPnl = current - invested;
    const todayPnl = holdings.reduce((s, h) => s + (Number(h.day_change) || 0), 0);
    const cash = Number(settings?.cash_balance || pf?.cash || 0);
    const winners = holdings.filter((h) => (Number(h.pnl) || 0) > 0).length;
    const losers = holdings.filter((h) => (Number(h.pnl) || 0) < 0).length;

    const addBucket = (map, key, val, inv, pnl) => {
      if (!map[key]) map[key] = { count: 0, current: 0, invested: 0, pnl: 0 };
      map[key].count++; map[key].current += val; map[key].invested += inv; map[key].pnl += pnl;
    };
    const secB = {}, indB = {}, mcB = {}, assetB = {};
    for (const h of holdings) {
      const val = Number(h.current_value ?? h.invested ?? 0);
      const inv = Number(h.invested || 0);
      const pnl = h.pnl != null ? Number(h.pnl) : val - inv;
      addBucket(secB, h.sector || "Unknown", val, inv, pnl);
      addBucket(indB, h.industry || "Unknown", val, inv, pnl);
      addBucket(mcB, window.SWMarketCap.classify(h.ticker, h.asset_type, h.market_cap), val, inv, pnl);
      const at = h.asset_type || "EQUITY";
      assetB[at] = (assetB[at] || 0) + val;
    }

    const breakdown = (buckets, colors, order) => {
      const keys = order ? [...order.filter((k) => buckets[k]), ...Object.keys(buckets).filter((k) => !order.includes(k))]
        : Object.keys(buckets).sort((a, b) => buckets[b].current - buckets[a].current);
      return keys.map((name, i) => {
        const b = buckets[name];
        return {
          name, count: b.count, current_value: Math.round(b.current * 100) / 100,
          invested: Math.round(b.invested * 100) / 100,
          allocation_pct: current ? Math.round((b.current / current) * 10000) / 100 : 0,
          pnl: Math.round(b.pnl * 100) / 100,
          pnl_percent: b.invested ? Math.round((b.pnl / b.invested) * 10000) / 100 : 0,
          color: Array.isArray(colors) ? colors[i % colors.length] : colors[name],
          value: Math.round(b.current * 100) / 100,
        };
      });
    };

    const byPnl = [...holdings].sort((a, b) => (Number(b.pnl_percent) || 0) - (Number(a.pnl_percent) || 0));
    const short = (h) => ({ id: h.id, ticker: h.ticker, company_name: h.company_name, pnl: h.pnl, pnl_percent: h.pnl_percent, day_change_percent: h.day_change_percent, current_value: h.current_value, status: h.status });

    return {
      portfolio_value: current + cash, invested_amount: invested, current_value: current,
      overall_pnl: overallPnl, overall_return_pct: invested ? (overallPnl / invested) * 100 : 0,
      today_pnl: todayPnl, today_return_pct: current ? (todayPnl / current) * 100 : 0,
      cash, total_holdings: holdings.length, winning_stocks: winners, losing_stocks: losers,
      average_cagr: null,
      sector_allocation: breakdown(secB, SECTOR_COLORS),
      industry_allocation: breakdown(indB, SECTOR_COLORS),
      market_cap_allocation: breakdown(mcB, MCAP_COLORS, ["Large cap", "Mid cap", "Small cap", "Others"]),
      asset_allocation: Object.entries(assetB).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100, current_value: Math.round(value * 100) / 100 })),
      top_gainers: byPnl.slice(0, 5).filter((h) => (Number(h.pnl_percent) || 0) > 0).map(short),
      top_losers: byPnl.slice(-5).reverse().filter((h) => (Number(h.pnl_percent) || 0) < 0).map(short),
      last_updated: holdings.reduce((m, h) => (!m || (h.updated_at && h.updated_at > m) ? h.updated_at : m), null),
    };
  }

  async function deleteScope(portfolioId, userId, scope) {
    if (scope === "holdings" || scope === "all") {
      const hs = await window.SWHoldings.list(portfolioId);
      for (const h of hs) await window.SWHoldings.remove(h.id);
      const pf = await window.SWDB.get("portfolios", portfolioId);
      if (pf) { pf.cash = 0; await window.SWDB.put("portfolios", pf); }
      const st = await window.SWDB.get("settings", userId);
      if (st) { st.cash_balance = 0; await window.SWDB.put("settings", st); }
    }
    if (scope === "recommendations") {
      const hs = await window.SWHoldings.list(portfolioId);
      for (const h of hs) {
        const rec = await window.SWDB.getOneByIndex("recommendations", "holding_id", h.id).catch(() => null);
        if (rec) await window.SWDB.remove("recommendations", rec.id);
      }
    }
    if (scope === "watchlists" || scope === "all") {
      const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", portfolioId);
      for (const w of wls) {
        const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
        for (const it of items) {
          const alerts = await window.SWDB.getByIndex("watchlist_alerts", "watchlist_item_id", it.id);
          for (const a of alerts) await window.SWDB.remove("watchlist_alerts", a.id);
          await window.SWDB.remove("watchlist_items", it.id);
        }
        await window.SWDB.remove("watchlists", w.id);
      }
      await window.SWDB.put("watchlists", { id: window.SWDB.uuid(), portfolio_id: portfolioId, name: "Default", created_at: window.SWDB.nowIso() });
    }
    return { ok: true };
  }

  return { refreshPricesAndRecs, getRecommendations, summary, deleteScope };
})();
