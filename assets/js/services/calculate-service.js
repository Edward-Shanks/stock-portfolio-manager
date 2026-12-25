// Exact port of backend/services/calculate_service.py
window.SWCalc = (function () {
  const r = (v, d = 2) => {
    const f = Math.pow(10, d);
    return Math.round((Number(v) + Number.EPSILON) * f) / f;
  };

  function calculateBuy({ current_qty, avg_price, current_price, desired_avg, additional_qty, budget }) {
    const q = Number(current_qty) || 0;
    const avg = Number(avg_price) || 0;
    const cur = Number(current_price) || 0;
    let qty;
    if (additional_qty != null && Number(additional_qty) > 0) {
      qty = Number(additional_qty);
    } else if (budget != null && Number(budget) > 0 && cur > 0) {
      qty = Number(budget) / cur;
    } else if (desired_avg != null && Number(desired_avg) > 0 && Number(desired_avg) < avg && cur > 0) {
      const denom = cur - Number(desired_avg);
      qty = denom <= 0 ? Math.max(1, q * 0.25) : Math.max(0, (Number(desired_avg) * q - q * avg) / denom);
    } else {
      qty = Math.max(1, Math.round(q * 0.25));
    }
    const totalQty = q + qty;
    const totalInv = q * avg + qty * cur;
    const newAvg = totalQty ? totalInv / totalQty : avg;
    const breakeven = cur ? ((newAvg - cur) / cur) * 100 : 0;
    return {
      suggested_qty: r(qty, 4),
      new_avg: r(newAvg, 4),
      breakeven_pct: r(breakeven, 4),
      investment_required: r(qty * cur, 2),
      total_qty: r(totalQty, 4),
      total_invested: r(totalInv, 2),
    };
  }

  function calculateSell({ current_qty, quantity, avg_price, sell_price, sell_qty, stcg_rate = 0.20, ltcg_rate = 0.125, is_long_term = false }) {
    const q = Number(quantity ?? current_qty) || 0;
    const avg = Number(avg_price) || 0;
    const sp = Number(sell_price) || 0;
    const sq = Math.min(Math.max(sell_qty != null ? Number(sell_qty) : q, 0), q);
    const proceeds = sq * sp;
    const costBasis = sq * avg;
    const profit = proceeds - costBasis;
    const profitPct = costBasis ? (profit / costBasis) * 100 : 0;
    const rate = is_long_term ? Number(ltcg_rate) : Number(stcg_rate);
    const tax = Math.max(0, profit) * rate;
    return {
      sell_qty: r(sq, 4),
      remaining_qty: r(q - sq, 4),
      proceeds: r(proceeds, 2),
      cost_basis: r(costBasis, 2),
      profit: r(profit, 2),
      profit_pct: r(profitPct, 4),
      tax_estimate: r(tax, 2),
      net_profit: r(profit - tax, 2),
    };
  }

  return { calculateBuy, calculateSell };
})();
