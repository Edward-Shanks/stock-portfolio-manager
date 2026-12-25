// Shared trade analytics (weighted average & FIFO cost basis, duplicate detection, AI rec)
window.SWTradeAnalytics = (function () {
  function parseDate(raw) {
    if (!raw) return null;
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function nearMatch(a, b) {
    if (Math.abs(a.quantity - b.quantity) > 0.011) return false;
    if (a.price <= 0) return false;
    if (Math.abs(a.price - b.price) / a.price > 0.02) return false;
    if (!a.executedAt || !b.executedAt) return false;
    const days = Math.abs(a.executedAt.getTime() - b.executedAt.getTime()) / (1000 * 60 * 60 * 24);
    return days <= 2;
  }

  function normalizeCombinedTrades(input) {
    const out = [];
    for (const p of input.brokerTimeline || []) {
      const side = String(p.side || "").toUpperCase();
      if (side !== "BUY" && side !== "SELL") continue;
      const qty = Number(p.quantity) || 0;
      const price = Number(p.price) || 0;
      out.push({
        id: `broker-${p.exchange_order_id || ""}-${p.executed_at}-${side}-${qty}-${price}`,
        source: "broker",
        side,
        quantity: qty,
        price,
        value: p.value != null ? Number(p.value) : qty * price,
        executedAt: parseDate(p.executed_at),
        exchange: p.exchange,
        orderId: p.exchange_order_id || null,
      });
    }
    for (const t of input.portalTrades || []) {
      const side = String(t.side || "SELL").toUpperCase() === "BUY" ? "BUY" : "SELL";
      const qty = Number(t.quantity) || 0;
      const price = Number(t.price) || 0;
      const rawSrc = String(t.source || "").toLowerCase();
      const source = rawSrc === "manual" || (side === "BUY" && rawSrc !== "portal") ? "manual" : "portal";
      out.push({
        id: `${source}-${t.id}`,
        source,
        side,
        quantity: qty,
        price,
        value: qty * price,
        executedAt: parseDate(t.created_at),
        exchange: t.exchange,
        notes: t.notes,
      });
    }
    const brokerSells = out.filter((t) => t.source === "broker" && t.side === "SELL");
    const brokerBuys = out.filter((t) => t.source === "broker" && t.side === "BUY");
    return out.map((t) => {
      if (t.source === "portal" && t.side === "SELL") {
        return brokerSells.some((b) => nearMatch(b, t)) ? Object.assign({}, t, { duplicateSuspect: true }) : t;
      }
      if (t.source === "manual" && t.side === "BUY") {
        return brokerBuys.some((b) => nearMatch(b, t)) ? Object.assign({}, t, { duplicateSuspect: true }) : t;
      }
      return t;
    });
  }

  function analyzeStockTrades(trades, opts = {}) {
    const method = opts.costBasis || "weighted_average";
    const chronological = [...trades].sort((a, b) => {
      const ta = a.executedAt ? a.executedAt.getTime() : 0;
      const tb = b.executedAt ? b.executedAt.getTime() : 0;
      if (ta !== tb) return ta - tb;
      if (a.side !== b.side) return a.side === "BUY" ? -1 : 1;
      return String(a.id).localeCompare(String(b.id));
    });
    const forKpis = chronological.filter((t) => !t.duplicateSuspect);
    const warnings = [];
    const dupCount = chronological.length - forKpis.length;
    if (dupCount > 0) {
      warnings.push(`${dupCount} portal row(s) look like duplicates of broker executions and were excluded from KPI totals.`);
    }

    const ledger = [];
    let position = 0, avgCost = 0, realizedTotal = 0;
    let buyQty = 0, buyValue = 0, sellQty = 0, sellValue = 0;
    let buyTradeCount = 0, sellTradeCount = 0;
    let lastBuyPrice = null, lastSellPrice = null;
    const lots = [];

    for (const t of chronological) {
      const inc = !t.duplicateSuspect;
      let realized = null;
      if (t.side === "BUY" && inc) {
        if (method === "fifo") {
          lots.push({ qty: t.quantity, price: t.price });
          position += t.quantity;
          avgCost = position > 0 ? lots.reduce((s, l) => s + l.qty * l.price, 0) / position : 0;
        } else {
          const newPos = position + t.quantity;
          avgCost = newPos > 0 ? (position > 0 ? (position * avgCost + t.value) / newPos : t.price) : 0;
          position = newPos;
        }
        buyQty += t.quantity; buyValue += t.value; buyTradeCount += 1; lastBuyPrice = t.price;
      } else if (t.side === "SELL" && inc) {
        let sellFrom = Math.min(t.quantity, Math.max(position, 0));
        if (method === "fifo") {
          let remaining = t.quantity, costTaken = 0, qtyTaken = 0;
          while (remaining > 1e-12 && lots.length > 0) {
            const lot = lots[0];
            const take = Math.min(lot.qty, remaining);
            costTaken += take * lot.price; qtyTaken += take;
            lot.qty -= take; remaining -= take;
            if (lot.qty <= 1e-12) lots.shift();
          }
          sellFrom = qtyTaken;
          realized = sellFrom > 0 ? t.price * sellFrom - costTaken : 0;
          position = lots.reduce((s, l) => s + l.qty, 0);
          avgCost = position > 0 ? lots.reduce((s, l) => s + l.qty * l.price, 0) / position : 0;
        } else {
          realized = sellFrom > 0 ? (t.price - avgCost) * sellFrom : 0;
          position -= t.quantity;
          if (position <= 1e-12) { position = 0; avgCost = 0; }
        }
        realizedTotal += realized || 0;
        sellQty += t.quantity; sellValue += t.value; sellTradeCount += 1; lastSellPrice = t.price;
      }

      ledger.push(Object.assign({}, t, {
        tradeValue: t.value,
        realizedPnl: t.side === "SELL" ? realized : null,
        runningQty: position,
        runningAvgCost: position > 0 ? avgCost : null,
        runningRealizedPnl: realizedTotal,
      }));
    }

    const openQty = position;
    const openAvgCost = openQty > 0 ? avgCost : null;
    const ltp = opts.ltp;
    const unrealizedPnl = ltp != null && openQty > 0 && openAvgCost != null ? (ltp - openAvgCost) * openQty : openQty === 0 ? 0 : null;
    const totalPnl = unrealizedPnl != null ? realizedTotal + unrealizedPnl : null;

    return {
      ledger: ledger.reverse(),
      kpis: {
        lastBuyPrice, lastSellPrice, buyQty, buyValue,
        avgBuyPrice: buyQty > 0 ? buyValue / buyQty : null,
        buyTradeCount, sellQty, sellValue,
        avgSellPrice: sellQty > 0 ? sellValue / sellQty : null,
        sellTradeCount, openQty, openAvgCost,
        realizedPnl: realizedTotal, unrealizedPnl, totalPnl,
        costBasisMethod: method,
        reconciliationWarnings: [...new Set(warnings)],
        includedTradeCount: forKpis.length,
        excludedDuplicateCount: dupCount,
      },
    };
  }

  function buildAiRecommendation(input) {
    const ltp = input.ltp ?? null;
    const avg = input.avgBuyPrice ?? null;
    const recBuy = input.recommendedBuy ?? null;
    const recSell = input.recommendedSell ?? null;
    if (ltp == null) {
      return { action: "Hold", rationale: "Live LTP is unavailable yet.", buyLow: recBuy, buyHigh: recBuy, sellLow: recSell, sellHigh: recSell };
    }
    let action = "Hold";
    let rationale = "Price sits between buy and sell zones without a strong edge signal.";
    if (recSell != null && ltp >= recSell) {
      action = "Sell";
      rationale = `LTP ₹${ltp.toFixed(2)} is at/above the sell target ₹${recSell.toFixed(2)}.`;
    } else if (avg != null && input.openQty > 0 && ltp >= avg * 1.08 && recSell != null && ltp >= recSell * 0.97) {
      action = "Reduce";
      rationale = `Position is ~${(((ltp - avg) / avg) * 100).toFixed(1)}% above avg cost ₹${avg.toFixed(2)} and near the sell zone.`;
    } else if (recBuy != null && ltp <= recBuy) {
      action = input.openQty > 0 ? "Add" : "Buy";
      rationale = `LTP is at/below the suggested buy zone around ₹${recBuy.toFixed(2)}.`;
    } else if (avg != null && input.openQty > 0 && ltp < avg * 0.97) {
      action = "Add";
      rationale = `Trading below avg buy ₹${avg.toFixed(2)} (${(((ltp - avg) / avg) * 100).toFixed(1)}%).`;
    } else if (avg != null && input.openQty > 0 && ltp > avg) {
      action = "Hold";
      rationale = `Above avg cost ₹${avg.toFixed(2)} but not yet at a clear sell trigger.`;
    }
    return { action, rationale, buyLow: recBuy, buyHigh: recBuy, sellLow: recSell, sellHigh: recSell };
  }

  return { normalizeCombinedTrades, analyzeStockTrades, buildAiRecommendation };
})();
