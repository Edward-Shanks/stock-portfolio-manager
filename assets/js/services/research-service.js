// Browser-side research service (screener, swing desk, analyst report).
// Uses public snapshot / cached IndexedDB quotes. Never fabricates live market data.
window.SWResearch = (function () {
  function buildScore(quote) {
    let score = 50;
    const breakdown = [];
    if (quote && quote.rsi_14 != null) {
      const rsi = Number(quote.rsi_14);
      const pts = rsi <= 35 ? 15 : rsi >= 70 ? -10 : 5;
      score += pts;
      breakdown.push({ factor: "RSI (14)", points: pts, meaning: `RSI is ${rsi.toFixed(1)}` });
    }
    if (quote && quote.sma_20 != null && quote.ltp != null) {
      const above = Number(quote.ltp) >= Number(quote.sma_20);
      const pts = above ? 15 : -10;
      score += pts;
      breakdown.push({ factor: "SMA (20)", points: pts, meaning: above ? "Trading above SMA20" : "Trading below SMA20" });
    }
    if (!breakdown.length) breakdown.push({ factor: "Price Data", points: 0, meaning: "Limited historical data in static browser mode (no Yahoo Finance CORS)." });
    score = Math.max(0, Math.min(100, score));
    return { score, max: 100, label: score >= 70 ? "Constructive" : score <= 40 ? "Cautious" : "Neutral", breakdown };
  }

  async function screen({ tickers = [], exchange = "NSE" }) {
    const results = [];
    for (const raw of tickers) {
      const sym = String(raw || "").trim().toUpperCase();
      if (!sym) continue;
      const q = await window.SWPricing.getQuote(sym, exchange);
      const master = await window.SWHoldings.lookupMaster(null, sym);
      const ltp = q && q.ltp != null ? Number(q.ltp) : null;
      const sc = buildScore(q);
      results.push({
        symbol: sym, ticker: sym, exchange, company: (master && master.name) || sym,
        score: ltp != null ? sc.score : null, close: ltp,
        trend: q && q.sma_20 && ltp ? (ltp >= q.sma_20 ? "Uptrend" : "Downtrend") : "No snapshot",
        rsi_14: q?.rsi_14 ?? null, return_1m_pct: q?.return_1m_pct ?? null, return_3m_pct: q?.return_3m_pct ?? null,
        week52_low: q?.week52_low ?? null, week52_high: q?.week52_high ?? null,
        suggested_entry_near: ltp ? Math.round(ltp * 0.99 * 100) / 100 : null,
        suggested_stop_loss: ltp ? Math.round(ltp * 0.975 * 100) / 100 : null,
        suggested_target: ltp ? Math.round(ltp * 1.05 * 100) / 100 : null,
      });
    }
    return {
      count: results.length, results,
      disclaimer: "Static GitHub Pages mode: uses cached/snapshot quotes only. Live Yahoo/NSE screening requires the Python backend or scheduled market-data.yml snapshot.",
    };
  }

  async function swing({ tickers = [], stop_pct = 2.5, max_hold_days = 7, take_profit_pcts = [2, 3, 5], bias_filter = null }) {
    const results = [];
    for (const raw of tickers) {
      const sym = String(raw || "").trim().toUpperCase();
      const q = await window.SWPricing.getQuote(sym, "NSE");
      const master = await window.SWHoldings.lookupMaster(null, sym);
      const ltp = q && q.ltp != null ? Number(q.ltp) : null;
      const bias = ltp == null ? "WAIT" : (q.sma_20 && ltp >= q.sma_20 ? "LONG" : "WAIT");
      if (bias_filter && bias !== bias_filter) continue;
      results.push({
        symbol: sym, ticker: sym, exchange: "NSE", company: (master && master.name) || sym,
        ltp, bias, setup_score: ltp ? buildScore(q).score : null,
        planned_entry: ltp,
        stop_loss: ltp ? Math.round(ltp * (1 - stop_pct / 100) * 100) / 100 : null,
        targets: ltp ? take_profit_pcts.map((p) => ({ label: `+${p}%`, pct: p, price: Math.round(ltp * (1 + p / 100) * 100) / 100 })) : [],
        max_hold_days,
      });
    }
    return { count: results.length, results, disclaimer: "Calculated from cached/snapshot LTP. Educational decision support only." };
  }

  async function analyst(ticker, exchange = "NSE") {
    const sym = String(ticker || "").trim().toUpperCase();
    const q = await window.SWPricing.getQuote(sym, exchange);
    const master = await window.SWHoldings.lookupMaster(null, sym);
    const ltp = q && q.ltp != null ? Number(q.ltp) : null;
    const tech = buildScore(q);
    const fund = { score: 50, max: 100, label: "Snapshot Limited", breakdown: [{ factor: "Fundamentals", points: 0, meaning: "Full live Yahoo fundamentals require the Python backend or snapshot data." }] };
    const overall = Math.round((tech.score + fund.score) / 2);
    return {
      ticker: sym, company: (master && master.name) || sym,
      sector: (master && master.sector) || q?.sector || null,
      industry: (master && master.industry) || q?.industry || null,
      ltp,
      disclaimer: "Static GitHub Pages mode: displays cached/snapshot data only. No fabricated live quotes.",
      decision: {
        bias: ltp ? (overall >= 60 ? "LONG" : overall <= 40 ? "AVOID" : "WAIT") : "WAIT",
        overall_score: overall, overall_label: tech.label,
        summary: ltp ? `${sym} last cached/snapshot price is ₹${ltp.toFixed(2)}.` : `No cached or snapshot quote available for ${sym} yet.`,
        buy_zone_low: ltp ? Math.round(ltp * 0.97 * 100) / 100 : null,
        buy_zone_high: ltp ? Math.round(ltp * 0.99 * 100) / 100 : null,
        planned_entry: ltp,
        stop_loss: ltp ? Math.round(ltp * 0.975 * 100) / 100 : null,
        targets: ltp ? [2, 3, 5].map((p) => ({ label: `+${p}%`, pct: p, price: Math.round(ltp * (1 + p / 100) * 100) / 100 })) : [],
        when_to_buy: "Near support / dip into buy zone with confirmation.",
        when_to_sell: "Scale out at +2% / +3% / +5% targets or exit below stop loss.",
        why_buy_or_wait: ltp ? ["Based on latest available snapshot/cached quote."] : ["Import or update market snapshot data to enable full scoring."],
        cautions: ["Live NSE/Yahoo feeds are blocked by browser CORS on GitHub Pages."],
      },
      technicals: { indicators: { rsi_14: q?.rsi_14 ?? null, sma_20: q?.sma_20 ?? null, sma_50: q?.sma_50 ?? null }, returns_pct: { "1w": null, "1m": q?.return_1m_pct ?? null, "3m": q?.return_3m_pct ?? null }, levels: {}, score: tech },
      fundamentals: { metrics: { pe_ratio: null, pb_ratio: null, roe_pct: null, debt_to_equity: null, dividend_yield_pct: null, market_cap_cr: q?.market_cap ? q.market_cap / 1e7 : null }, score: fund },
      peers: [], news: [], chart: (q && Array.isArray(q.chart)) ? q.chart : [],
    };
  }

  return { screen, swing, analyst };
})();
