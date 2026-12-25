(function () {
  if (!window.SWLayout.mount("recommendations", { onRefresh: load })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, num, pnlCls, statusBadge, statusMeta } = window.SWFmt;

  let recs = [];
  let holdings = [];
  let search = "";
  let filter = "ALL";
  let view = "cards";

  function openDrawer(rec, h) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop drawer";
    const rsi = rec.extras && rec.extras.rsi != null ? Number(rec.extras.rsi) : null;
    const sma20 = rec.extras && rec.extras.sma20 != null ? Number(rec.extras.sma20) : null;
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <div>
            <div class="flex items-center gap-2"><span class="card-title">${esc(rec.ticker || "—")}</span>${statusBadge(rec.status)}</div>
            <div class="card-sub">${esc(rec.company_name || "")}</div>
          </div>
          <button class="btn btn-ghost btn-icon-sm" id="d-close">✕</button>
        </div>
        <div class="modal-body">
          <p class="text-sm">${esc(rec.reasoning || "No detailed reasoning provided.")}</p>
          <div class="grid grid-2">
            <div class="metric-box"><div class="k">LTP</div><div class="v">${inr(h?.current_price)}</div></div>
            <div class="metric-box"><div class="k">Avg Buy</div><div class="v">${inr(h?.avg_buy_price)}</div></div>
            <div class="metric-box"><div class="k">Suggested Buy</div><div class="v text-gain">${inr(rec.recommended_buy_price)}</div></div>
            <div class="metric-box"><div class="k">Suggested Sell</div><div class="v text-loss">${inr(rec.recommended_sell_price)}</div></div>
            <div class="metric-box"><div class="k">Suggested Qty</div><div class="v">${num(rec.suggested_buy_qty, 0)}</div></div>
            <div class="metric-box"><div class="k">New Avg Price</div><div class="v">${inr(rec.new_avg_price)}</div></div>
            <div class="metric-box"><div class="k">RSI (14)</div><div class="v">${rsi != null ? rsi.toFixed(1) : "—"}</div></div>
            <div class="metric-box"><div class="k">SMA 20</div><div class="v">${sma20 != null ? inr(sma20) : "—"}</div></div>
          </div>
          <a href="./stock.html?ticker=${encodeURIComponent(rec.ticker || "")}" class="btn btn-primary btn-sm">Open Full Analyst Report →</a>
        </div>
      </div>
    `;
    document.body.appendChild(bd);
    bd.querySelector("#d-close").onclick = () => bd.remove();
    bd.onclick = (e) => { if (e.target === bd) bd.remove(); };
  }

  function render() {
    const hMap = Object.fromEntries(holdings.map((h) => [h.id, h]));
    const counts = { ALL: recs.length };
    recs.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
    const actNow = (counts.SELL_NOW || 0) + (counts.REVIEW || 0);
    const acc = counts.ACCUMULATE || 0;
    const onWatch = (counts.WATCH || 0) + (counts.HOLD || 0);
    const capital = recs.reduce((s, r) => s + ((Number(r.suggested_buy_qty) || 0) * (Number(hMap[r.holding_id]?.current_price) || 0)), 0);

    const rows = recs.filter((r) => {
      const h = hMap[r.holding_id];
      if (filter === "ACT_NOW" && r.status !== "SELL_NOW" && r.status !== "REVIEW") return false;
      if (filter === "ON_WATCH" && r.status !== "WATCH" && r.status !== "HOLD") return false;
      if (filter !== "ALL" && filter !== "ACT_NOW" && filter !== "ON_WATCH" && r.status !== filter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return [r.ticker, r.company_name, r.reasoning, h?.sector, h?.isin].some((v) => String(v || "").toLowerCase().includes(q));
    });

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Recommendations</h1>
          <p class="page-sub">Rule-based hold, sell, and accumulate signals</p>
        </div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card clickable ${filter === "ACT_NOW" ? "active" : ""}" data-f="ACT_NOW"><div class="kpi-label">Act Now</div><div class="kpi-val text-loss">${actNow}</div><div class="kpi-hint">Sell / Review</div></div>
        <div class="kpi-card clickable ${filter === "ACCUMULATE" ? "active" : ""}" data-f="ACCUMULATE"><div class="kpi-label">Accumulate</div><div class="kpi-val text-gain">${acc}</div><div class="kpi-hint">Dip opportunities</div></div>
        <div class="kpi-card clickable ${filter === "ON_WATCH" ? "active" : ""}" data-f="ON_WATCH"><div class="kpi-label">On Watch</div><div class="kpi-val">${onWatch}</div><div class="kpi-hint">Hold / Watch</div></div>
        <div class="kpi-card"><div class="kpi-label">Suggested Capital</div><div class="kpi-val">${inr(capital, 0)}</div><div class="kpi-hint">Across add signals</div></div>
      </div>

      <div class="card">
        <div class="card-body flex flex-wrap items-center gap-2">
          <input class="input input-sm" id="r-search" placeholder="Search ticker, sector, reason…" value="${esc(search)}" style="max-width:240px"/>
          ${["ALL", "SELL_NOW", "REVIEW", "ACCUMULATE", "HOLD", "WATCH", "AVOID_ADDING"].map((id) => `
            <button class="chip ${filter === id ? "active" : ""}" data-chip="${id}">${id === "ALL" ? "All" : statusMeta(id).label} (${counts[id] || 0})</button>
          `).join("")}
          <div class="tabs" style="margin-left:auto">
            <button class="tab-btn ${view === "cards" ? "active" : ""}" id="v-cards">Cards</button>
            <button class="tab-btn ${view === "table" ? "active" : ""}" id="v-table">Table</button>
          </div>
        </div>
      </div>

      ${!rows.length ? `<div class="card"><div class="card-body text-center text-muted" style="padding:36px">No recommendations match these filters.</div></div>` :
        view === "cards" ? `
          <div class="grid grid-2">
            ${rows.map((r) => {
              const h = hMap[r.holding_id];
              const m = statusMeta(r.status);
              return `
                <div class="signal-card" data-open="${esc(r.holding_id)}">
                  <div class="signal-stripe" style="background:${m.stripe}"></div>
                  <div class="flex justify-between items-start gap-2">
                    <div>
                      <p class="font-heading font-bold text-base">${esc(r.ticker || "—")}</p>
                      <p class="text-xs text-muted">${esc(r.company_name || "")}</p>
                    </div>
                    ${statusBadge(r.status)}
                  </div>
                  <p class="text-xs text-muted mt-2">${esc(r.reasoning || "")}</p>
                  <div class="grid grid-4 mt-3">
                    <div><div class="kpi-label">LTP</div><div class="tabular text-sm font-semibold">${inr(h?.current_price)}</div></div>
                    <div><div class="kpi-label">P&amp;L %</div><div class="tabular text-sm font-semibold ${pnlCls(h?.pnl_percent)}">${pct(h?.pnl_percent)}</div></div>
                    <div><div class="kpi-label">Buy Zone</div><div class="tabular text-sm font-semibold text-gain">${inr(r.recommended_buy_price)}</div></div>
                    <div><div class="kpi-label">Sell Target</div><div class="tabular text-sm font-semibold text-loss">${inr(r.recommended_sell_price)}</div></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        ` : `
          <div class="card"><div class="table-wrap"><table class="data-table">
            <thead><tr><th>Ticker</th><th>Status</th><th class="num">LTP</th><th class="num">P&amp;L %</th><th class="num">Buy Zone</th><th class="num">Sell Target</th><th>Reasoning</th></tr></thead>
            <tbody>
              ${rows.map((r) => {
                const h = hMap[r.holding_id];
                return `<tr class="clickable" data-open="${esc(r.holding_id)}" style="cursor:pointer">
                  <td class="font-semibold">${esc(r.ticker || "—")}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td class="num">${inr(h?.current_price)}</td>
                  <td class="num ${pnlCls(h?.pnl_percent)}">${pct(h?.pnl_percent)}</td>
                  <td class="num text-gain">${inr(r.recommended_buy_price)}</td>
                  <td class="num text-loss">${inr(r.recommended_sell_price)}</td>
                  <td class="text-xs text-muted truncate" style="max-width:300px">${esc(r.reasoning || "")}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table></div></div>
        `
      }
    `;

    document.getElementById("r-search").oninput = (e) => { search = e.target.value; render(); const el = document.getElementById("r-search"); el.focus(); el.setSelectionRange(search.length, search.length); };
    root.querySelectorAll("[data-chip]").forEach((b) => { b.onclick = () => { filter = b.dataset.chip; render(); }; });
    root.querySelectorAll("[data-f]").forEach((b) => { b.onclick = () => { filter = filter === b.dataset.f ? "ALL" : b.dataset.f; render(); }; });
    document.getElementById("v-cards").onclick = () => { view = "cards"; render(); };
    document.getElementById("v-table").onclick = () => { view = "table"; render(); };
    root.querySelectorAll("[data-open]").forEach((el) => {
      el.onclick = () => { const rec = recs.find((x) => x.holding_id === el.dataset.open); if (rec) openDrawer(rec, hMap[rec.holding_id]); };
    });
  }

  async function load() {
    root.innerHTML = `<div class="skeleton" style="height:260px"></div>`;
    try {
      const [r, h] = await Promise.all([window.SWApi.get("/recommendations"), window.SWApi.get("/holdings")]);
      recs = r || [];
      holdings = h || [];
      render();
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }

  load();
})();
