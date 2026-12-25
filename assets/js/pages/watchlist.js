(function () {
  if (!window.SWLayout.mount("watchlist", { onRefresh: loadBuckets })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, num, pnlCls, dateTime } = window.SWFmt;
  const params = new URLSearchParams(window.location.search);

  let buckets = [];
  let activeId = params.get("bucket") || null;
  let focusTicker = params.get("ticker") ? params.get("ticker").toUpperCase() : null;
  let triggeredOnly = params.get("filter") === "triggered";
  let bucketData = null;

  function hasTriggered(item) {
    if (item.alert_buy_triggered || item.alert_sell_triggered) return true;
    return (item.alerts || []).some((a) => a.status === "triggered");
  }

  function openAlertsModal(item) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop";
    const alerts = item.alerts || [];
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <div><div class="card-title">Alerts — ${esc(item.ticker)}</div><div class="card-sub">LTP ${inr(item.ltp)}</div></div>
          <button class="btn btn-ghost btn-icon-sm" id="al-close">✕</button>
        </div>
        <div class="modal-body flex flex-col gap-3">
          ${alerts.length ? alerts.map((a) => `
            <div class="mover-row">
              <div><span class="badge ${a.side === "SELL" ? "badge-sell" : "badge-acc"}">${esc(a.side)}</span> <b class="tabular">${inr(a.price)}</b> <span class="text-xs text-muted">${esc(a.status)}</span></div>
              <button class="btn btn-ghost btn-sm text-loss" data-del-al="${esc(a.id)}">Delete</button>
            </div>
          `).join("") : `<p class="text-sm text-muted">No alerts set for this stock.</p>`}
          <div class="grid grid-3" style="border-top:1px solid var(--border);padding-top:12px">
            <select class="select input-sm" id="al-side"><option value="BUY">BUY</option><option value="SELL">SELL</option></select>
            <input class="input input-sm" id="al-price" type="number" step="any" placeholder="Target price" value="${item.ltp ?? ""}"/>
            <button class="btn btn-primary btn-sm" id="al-add">+ Add Alert</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(bd);
    bd.querySelector("#al-close").onclick = () => bd.remove();
    bd.querySelector("#al-add").onclick = async () => {
      try {
        await window.SWApi.post(`/watchlist/items/${encodeURIComponent(item.id)}/alerts`, {
          side: bd.querySelector("#al-side").value,
          price: Number(bd.querySelector("#al-price").value),
        });
        window.SWStore.toast("Alert added", "success");
        bd.remove();
        loadBucket();
      } catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    bd.querySelectorAll("[data-del-al]").forEach((b) => {
      b.onclick = async () => {
        try {
          await window.SWApi.del(`/watchlist/alerts/${encodeURIComponent(b.dataset.delAl)}`);
          window.SWStore.toast("Alert deleted", "success");
          bd.remove();
          loadBucket();
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
    });
  }

  async function openHistoryModal(item) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop";
    bd.innerHTML = `<div class="modal-box wide"><div class="modal-head"><div><div class="card-title">${esc(item.ticker)} — Trade History & Analytics</div><div class="card-sub">${esc(item.company_name || "")}</div></div><button class="btn btn-ghost btn-icon-sm" id="ht-close">✕</button></div><div class="modal-body" id="ht-body"><p class="text-muted">Loading trade history…</p></div></div>`;
    document.body.appendChild(bd);
    bd.querySelector("#ht-close").onclick = () => bd.remove();
    try {
      const [portalAll, brokerDetail] = await Promise.all([
        window.SWApi.get("/trades?limit=500").catch(() => []),
        window.SWApi.get(`/broker-trades/instruments/${encodeURIComponent(item.isin || item.ticker)}`).catch(() => null),
      ]);
      const portalTrades = (portalAll || []).filter((t) => String(t.ticker || "").toUpperCase() === item.ticker.toUpperCase());
      const norm = window.SWTradeAnalytics.normalizeCombinedTrades({
        brokerTimeline: (brokerDetail && brokerDetail.timeline) || [],
        portalTrades,
      });
      const { ledger, kpis } = window.SWTradeAnalytics.analyzeStockTrades(norm, { ltp: item.ltp });
      const ai = window.SWTradeAnalytics.buildAiRecommendation({
        ltp: item.ltp, avgBuyPrice: kpis.avgBuyPrice, openQty: kpis.openQty,
        recommendedBuy: item.recommended_buy_price, recommendedSell: item.recommended_sell_price,
      });
      bd.querySelector("#ht-body").innerHTML = `
        <div class="metric-box"><div class="k">Suggested Action</div><div class="v">${esc(ai.action)} — <span class="text-muted font-medium text-xs">${esc(ai.rationale)}</span></div></div>
        <div class="grid grid-4">
          <div class="metric-box"><div class="k">Open Qty</div><div class="v">${num(kpis.openQty, 0)}</div></div>
          <div class="metric-box"><div class="k">Avg Buy</div><div class="v">${inr(kpis.avgBuyPrice)}</div></div>
          <div class="metric-box"><div class="k">Realized P&amp;L</div><div class="v ${pnlCls(kpis.realizedPnl)}">${inr(kpis.realizedPnl, 0)}</div></div>
          <div class="metric-box"><div class="k">Unrealized P&amp;L</div><div class="v ${pnlCls(kpis.unrealizedPnl)}">${inr(kpis.unrealizedPnl, 0)}</div></div>
        </div>
        ${ledger.length ? `<div class="table-wrap"><table class="data-table compact"><thead><tr><th>Date</th><th>Side</th><th>Source</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Realized</th></tr></thead><tbody>
          ${ledger.map((r) => `<tr><td class="text-xs">${dateTime(r.executedAt)}</td><td><span class="badge ${r.side === "SELL" ? "badge-sell" : "badge-acc"}">${r.side}</span></td><td class="text-xs text-muted">${r.source}${r.duplicateSuspect ? " (dup)" : ""}</td><td class="num">${num(r.quantity, 0)}</td><td class="num">${inr(r.price)}</td><td class="num ${pnlCls(r.realizedPnl)}">${r.realizedPnl != null ? inr(r.realizedPnl, 0) : "—"}</td></tr>`).join("")}
        </tbody></table></div>` : `<p class="text-sm text-muted">No recorded trades for ${esc(item.ticker)}.</p>`}
      `;
    } catch (err) {
      bd.querySelector("#ht-body").innerHTML = `<p class="text-loss">${esc(err.message)}</p>`;
    }
  }

  function render() {
    const items = (bucketData && bucketData.items) || [];
    const display = triggeredOnly ? items.filter(hasTriggered) : items;
    const hl = (h, l) => `<div class="tabular text-xs"><div class="text-gain">${inr(h, 0)}</div><div class="text-loss">${inr(l, 0)}</div></div>`;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Watchlist</h1>
          <p class="page-sub">Buckets, multi-timeframe H/L ranges, and price alerts</p>
        </div>
        <div class="flex gap-2">
          <button class="btn btn-outline btn-sm" id="wl-new-bucket">+ New Bucket</button>
          <button class="btn btn-primary btn-sm" id="wl-add-stock" ${!activeId ? "disabled" : ""}>+ Add Stock</button>
        </div>
      </div>

      <div class="watchlist-layout">
        <div class="card">
          <div class="card-header"><div class="card-title">Buckets (${buckets.length})</div></div>
          <div class="card-body flex flex-col gap-1">
            ${buckets.map((b) => `
              <button class="bucket-btn ${b.id === activeId ? "active" : ""}" data-b="${esc(b.id)}">
                <span class="truncate">${esc(b.name)}</span>
                <span class="badge badge-muted">${b.item_count ?? (b.items ? b.items.length : 0)}</span>
              </button>
            `).join("") || `<p class="text-xs text-muted">No buckets yet</p>`}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">${esc((bucketData && bucketData.name) || "Select a bucket")}</div>
              <div class="card-sub">${items.length} / ${(bucketData && bucketData.max_items) || 100} stocks</div>
            </div>
            <div class="flex gap-2 flex-wrap">
              <button class="chip ${triggeredOnly ? "active" : ""}" id="wl-trig-toggle">Triggered only (${items.filter(hasTriggered).length})</button>
              <button class="btn btn-outline btn-sm" id="wl-rename" ${!activeId ? "disabled" : ""}>Rename</button>
              <button class="btn btn-ghost btn-sm text-loss" id="wl-del-bucket" ${!activeId ? "disabled" : ""}>Delete</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table compact">
              <thead><tr><th>Stock</th><th class="num">LTP</th><th class="num">1D %</th><th class="num">Day H/L</th><th class="num">3M H/L</th><th class="num">1Y H/L</th><th class="num">Rec Buy</th><th class="num">Rec Sell</th><th>Alerts</th><th class="num">Actions</th></tr></thead>
              <tbody>
                ${display.length ? display.map((i) => `
                  <tr class="${focusTicker === i.ticker.toUpperCase() ? "highlight-row" : ""}">
                    <td>
                      <div class="flex items-center gap-2">
                        <span class="avatar">${esc(i.ticker.slice(0, 2))}</span>
                        <div>
                          <a class="link font-semibold" href="./stock.html?ticker=${encodeURIComponent(i.ticker)}">${esc(i.ticker)}</a>
                          <div class="text-xs text-muted truncate" style="max-width:150px">${esc(i.company_name || "")}</div>
                        </div>
                      </div>
                    </td>
                    <td class="num font-semibold">${inr(i.ltp)}</td>
                    <td class="num ${pnlCls(i.day_change_percent)}">${pct(i.day_change_percent)}</td>
                    <td class="num">${hl(i.day_high, i.day_low)}</td>
                    <td class="num">${hl(i.high_3m, i.low_3m)}</td>
                    <td class="num">${hl(i.high_1y, i.low_1y)}</td>
                    <td class="num text-gain">${inr(i.recommended_buy_price)}</td>
                    <td class="num text-loss">${inr(i.recommended_sell_price)}</td>
                    <td><button class="btn btn-outline btn-sm" data-al="${esc(i.id)}">${hasTriggered(i) ? "🔔 Triggered" : "Alerts"} (${(i.alerts || []).length})</button></td>
                    <td class="num">
                      <div class="flex justify-end gap-1">
                        <button class="btn btn-ghost btn-sm" data-hist="${esc(i.id)}" title="Trade History">History</button>
                        <button class="btn btn-ghost btn-sm text-loss" data-rm="${esc(i.id)}" title="Remove">✕</button>
                      </div>
                    </td>
                  </tr>
                `).join("") : `<tr><td colspan="10" class="text-center text-muted" style="padding:28px">No stocks in this bucket.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-b]").forEach((b) => { b.onclick = () => { activeId = b.dataset.b; focusTicker = null; loadBucket(); }; });
    document.getElementById("wl-trig-toggle").onclick = () => { triggeredOnly = !triggeredOnly; render(); };
    document.getElementById("wl-new-bucket").onclick = async () => {
      const name = prompt("New bucket name:");
      if (!name || !name.trim()) return;
      try {
        const c = await window.SWApi.post("/watchlist", { name: name.trim() });
        activeId = c.id;
        await loadBuckets();
        window.SWStore.toast("Bucket created", "success");
      } catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    document.getElementById("wl-rename").onclick = async () => {
      const name = prompt("Rename bucket:", (bucketData && bucketData.name) || "");
      if (!name || !name.trim() || !activeId) return;
      try { await window.SWApi.patch(`/watchlist/${encodeURIComponent(activeId)}`, { name: name.trim() }); await loadBuckets(); window.SWStore.toast("Bucket renamed", "success"); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    document.getElementById("wl-del-bucket").onclick = async () => {
      if (!activeId || !confirm("Delete this bucket and all its stocks?")) return;
      try { await window.SWApi.del(`/watchlist/${encodeURIComponent(activeId)}`); activeId = null; bucketData = null; await loadBuckets(); window.SWStore.toast("Bucket deleted", "success"); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    document.getElementById("wl-add-stock").onclick = async () => {
      const ticker = prompt("Enter NSE ticker (e.g. RELIANCE):");
      if (!ticker || !ticker.trim() || !activeId) return;
      try { await window.SWApi.post(`/watchlist/${encodeURIComponent(activeId)}/items`, { ticker: ticker.trim().toUpperCase(), exchange: "NSE" }); await loadBucket(); window.SWStore.toast("Stock added", "success"); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    root.querySelectorAll("[data-al]").forEach((b) => { b.onclick = () => { const it = items.find((x) => x.id === b.dataset.al); if (it) openAlertsModal(it); }; });
    root.querySelectorAll("[data-hist]").forEach((b) => { b.onclick = () => { const it = items.find((x) => x.id === b.dataset.hist); if (it) openHistoryModal(it); }; });
    root.querySelectorAll("[data-rm]").forEach((b) => {
      b.onclick = async () => {
        try { await window.SWApi.del(`/watchlist/items/${encodeURIComponent(b.dataset.rm)}`); window.SWStore.toast("Stock removed", "success"); loadBucket(); }
        catch (err) { window.SWStore.toast(err.message, "error"); }
      };
    });
  }

  async function loadBucket() {
    if (!activeId) { render(); return; }
    try { bucketData = await window.SWApi.get(`/watchlist/${encodeURIComponent(activeId)}`); }
    catch { bucketData = null; }
    render();
  }

  async function loadBuckets() {
    root.innerHTML = `<div class="skeleton" style="height:240px"></div>`;
    try {
      buckets = (await window.SWApi.get("/watchlist")) || [];
      if (!activeId && buckets.length) activeId = buckets[0].id;
      await loadBucket();
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }

  loadBuckets();
})();
