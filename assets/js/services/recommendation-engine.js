// Exact port of backend/recommendation_engine/engine.py
window.SWRecEngine = (function () {
  function round2(v) { return Math.round((Number(v) + Number.EPSILON) * 100) / 100; }

  function buyMoreMath(currentQty, avgPrice, currentPrice, desiredAvg) {
    let qty;
    if (desiredAvg >= avgPrice || desiredAvg <= 0 || currentPrice <= 0) {
      qty = Math.max(1, Math.round((currentQty * avgPrice * 0.25) / (currentPrice || 1)));
    } else {
      const denom = currentPrice - desiredAvg;
      if (denom <= 0) qty = Math.max(1, Math.round(currentQty * 0.25));
      else qty = Math.max(1, Math.round((desiredAvg * currentQty - currentQty * avgPrice) / denom));
    }
    const totalQty = currentQty + qty;
    const newAvg = (currentQty * avgPrice + qty * currentPrice) / totalQty;
    const breakeven = currentPrice ? ((newAvg - currentPrice) / currentPrice) * 100 : 0;
    return { qty, newAvg: round2(newAvg), breakeven: round2(breakeven) };
  }

  function evaluate({
    avg_buy, current_price, quantity,
    target_gain_pct = 25, stop_loss_pct = 10, dip_threshold_pct = 8, watch_band_pct = 5,
    week52_high = null, week52_low = null, previous_close = null,
    sma20 = null, rsi = null, needs_confirmation = false, ticker = null,
  }) {
    const avg = Number(avg_buy) || 0;
    const ltp = current_price != null ? Number(current_price) : null;
    const qty = Number(quantity) || 0;

    if (ltp == null || ltp <= 0 || avg <= 0) {
      return {
        status: ticker == null ? "UNAVAILABLE" : "REVIEW",
        recommended_sell_price: null,
        recommended_buy_price: null,
        suggested_buy_qty: null,
        new_avg_price: null,
        new_breakeven_pct: null,
        reasoning: "Missing price or average buy data. Update LTP or refresh snapshot.",
        extras: {},
      };
    }

    if (needs_confirmation) {
      return {
        status: "REVIEW",
        recommended_sell_price: round2(avg * (1 + target_gain_pct / 100)),
        recommended_buy_price: round2(avg * (1 - dip_threshold_pct / 100)),
        suggested_buy_qty: null,
        new_avg_price: null,
        new_breakeven_pct: null,
        reasoning: "Holding flagged for confirmation. Review ISIN match and quantity.",
        extras: {},
      };
    }

    const pnlPct = ((ltp - avg) / avg) * 100;
    const targetPrice = avg * (1 + target_gain_pct / 100);
    const stopPrice = avg * (1 - stop_loss_pct / 100);
    const buyZone = avg * (1 - dip_threshold_pct / 100);
    const nearResistance = !!(week52_high && week52_high > 0 && ltp >= week52_high * (1 - watch_band_pct / 100));
    const nearSupport = !!(week52_low && week52_low > 0 && ltp <= week52_low * (1 + watch_band_pct / 100));
    const sideways = !!(previous_close && previous_close > 0 && Math.abs((ltp - previous_close) / previous_close) * 100 < 0.5 && Math.abs(pnlPct) < watch_band_pct);
    const overbought = rsi != null && rsi >= 70;
    const oversold = rsi != null && rsi <= 30;
    const aboveSma = sma20 != null && ltp >= sma20;

    let status = "HOLD";
    let suggestedQty = null, newAvg = null, breakeven = null;
    const reasons = [];

    if (ltp <= stopPrice) {
      status = "REVIEW";
      reasons.push(`Price below stop-loss zone (₹${stopPrice.toFixed(2)}).`);
      reasons.push("Abnormal drawdown — review thesis before adding.");
    } else if (pnlPct >= target_gain_pct && (nearResistance || overbought)) {
      status = "SELL_NOW";
      reasons.push(`Target gain of ${target_gain_pct.toFixed(1)}% achieved (now ${pnlPct.toFixed(1)}%).`);
      if (nearResistance) reasons.push("Trading near 52-week high / resistance.");
      if (overbought) reasons.push(`RSI elevated (${Math.round(rsi)}) — consider partial profit booking.`);
      reasons.push("Suggested: book partial or full profits.");
    } else if (nearResistance || sideways) {
      status = "WATCH";
      if (nearResistance) reasons.push("Near resistance — wait for breakout or rejection.");
      if (sideways) reasons.push("Sideways price action — no strong edge.");
      reasons.push("Monitor closely; avoid chasing.");
    } else if (ltp < avg && pnlPct <= -dip_threshold_pct * 0.5) {
      if (pnlPct >= -dip_threshold_pct * 1.5) {
        status = "ACCUMULATE";
        reasons.push(`Price below average by ${Math.abs(pnlPct).toFixed(1)}%.`);
        reasons.push(`Within dip threshold (${dip_threshold_pct.toFixed(1)}%).`);
        if (oversold) reasons.push(`RSI oversold (${Math.round(rsi)}).`);
        if (nearSupport) reasons.push("Near support / 52-week low zone.");
        const m = buyMoreMath(qty, avg, ltp, (avg + ltp) / 2);
        suggestedQty = m.qty; newAvg = m.newAvg; breakeven = m.breakeven;
        reasons.push(`Suggested buy ~${Math.round(suggestedQty)} shares to avg down toward ₹${newAvg.toFixed(2)}.`);
      } else {
        status = "AVOID_ADDING";
        reasons.push(`Deep drawdown (${pnlPct.toFixed(1)}%) beyond dip threshold.`);
        reasons.push("Avoid averaging until thesis reconfirmed.");
      }
    } else if (pnlPct > target_gain_pct * 0.7 && !nearResistance) {
      status = "AVOID_ADDING";
      reasons.push(`Extended from cost (+${pnlPct.toFixed(1)}%).`);
      reasons.push("Avoid adding at stretched valuations; trail stop.");
    } else if (aboveSma || pnlPct > 0) {
      status = "HOLD";
      reasons.push("Healthy trend / positive momentum vs cost.");
      if (aboveSma) reasons.push("Trading above short-term moving average.");
      reasons.push("Continue holding; reassess at target.");
    } else {
      status = "HOLD";
      reasons.push("No strong sell or accumulate signal.");
      reasons.push("Maintain position and monitor.");
    }

    const recBuy = status === "ACCUMULATE" ? round2(Math.min(buyZone, ltp)) : round2(buyZone);

    return {
      status,
      recommended_sell_price: round2(targetPrice),
      recommended_buy_price: recBuy,
      suggested_buy_qty: suggestedQty,
      new_avg_price: newAvg,
      new_breakeven_pct: breakeven,
      reasoning: reasons.join(" "),
      extras: {
        pnl_pct: round2(pnlPct),
        target_price: round2(targetPrice),
        stop_price: round2(stopPrice),
        near_resistance: nearResistance,
        near_support: nearSupport,
        rsi, sma20,
      },
    };
  }

  return { evaluate, buyMoreMath };
})();
