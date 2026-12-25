(function () {
  if (!window.SWLayout.mount("reports")) return;
  const root = document.getElementById("page-content");
  const { esc, inr, num, pnlCls, dateTime } = window.SWFmt;
  const key = new URLSearchParams(window.location.search).get("key") || "";

  async function load() {
    if (!key) {
      root.innerHTML = `<div class="card"><div class="card-body text-muted">Missing instrument key. <a href="./reports-import.html" class="link">Back to Import</a></div></div>`;
      return;
    }
    root.innerHTML = `<div class="skeleton" style="height:220px"></div>`;
    try {
      const d = await window.SWApi.get(`/broker-trades/instruments/${encodeURIComponent(key)}`);
      root.innerHTML = `
        <div class="page-head">
          <div>
            <a href="./reports-import.html" class="btn btn-ghost btn-sm" style="padding-left:0">← Back to import data</a>
            <h1 class="page-title">${esc(d.symbol || key)}</h1>
            <p class="page-sub">${esc(d.stock_name || "Broker trade history")} · ${esc(d.isin || key)}</p>
          </div>
        </div>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Open Qty</div><div class="kpi-val">${num(d.open_qty, 0)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Avg Buy</div><div class="kpi-val">${inr(d.avg_buy_price)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Avg Sell</div><div class="kpi-val">${inr(d.avg_sell_price)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Realized P&amp;L</div><div class="kpi-val ${pnlCls(d.realized_pnl)}">${inr(d.realized_pnl, 0)}</div></div>
        </div>
        ${d.recommendations && (d.recommendations.suggestions || []).length ? `
          <div class="card">
            <div class="card-header"><div><div class="card-title">Suggestions from past trades</div><div class="card-sub">${esc(d.recommendations.disclaimer || "")}</div></div></div>
            <div class="card-body flex flex-col gap-2">
              ${d.recommendations.suggestions.map((s) => `<div class="metric-box"><p class="font-semibold text-sm">${esc(s.label)} ${s.price != null ? `<span class="text-muted tabular">~${inr(s.price)}</span>` : ""}</p><p class="text-xs text-muted mt-1">${esc(s.reasoning)}</p></div>`).join("")}
            </div>
          </div>
        ` : ""}
        <div class="card">
          <div class="card-header"><div class="card-title">Trade Timeline</div></div>
          <div class="table-wrap"><table class="data-table compact">
            <thead><tr><th>When</th><th>Side</th><th>Exch</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Pos</th><th class="num">Avg Cost</th><th class="num">Realized</th></tr></thead>
            <tbody>
              ${(d.timeline || []).map((p) => `<tr>
                <td class="text-xs">${dateTime(p.executed_at)}</td>
                <td><span class="badge ${p.side === "SELL" ? "badge-sell" : "badge-acc"}">${esc(p.side)}</span></td>
                <td class="text-xs">${esc(p.exchange)}</td>
                <td class="num">${num(p.quantity, 0)}</td>
                <td class="num">${inr(p.price)}</td>
                <td class="num">${num(p.position_after, 0)}</td>
                <td class="num">${inr(p.avg_cost_after)}</td>
                <td class="num ${pnlCls(p.realized_pnl)}">${p.realized_pnl != null ? inr(p.realized_pnl, 0) : "—"}</td>
              </tr>`).join("")}
            </tbody>
          </table></div>
        </div>
      `;
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }
  load();
})();
