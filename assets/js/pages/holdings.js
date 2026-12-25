(function () {
  if (!window.SWLayout.mount("holdings", { onRefresh: load })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, num, pnlCls, statusBadge } = window.SWFmt;

  let holdings = [];
  let search = window.SWStore.getUI().searchQuery || "";
  let statusFilter = window.SWStore.getUI().statusFilter || "";
  let sectorFilter = window.SWStore.getUI().sectorFilter || "";
  let sortField = "company_name";
  let sortDir = "asc";
  let density = "comfortable";
  let addOpen = false;

  function hVal(h) {
    if (h.current_value != null && !Number.isNaN(Number(h.current_value))) return Number(h.current_value);
    return (Number(h.quantity) || 0) * (Number(h.current_price) || 0);
  }
  function sectorOf(h) { return (h.sector || "").trim() || "Uncategorized"; }

  function sortVal(h, f) {
    switch (f) {
      case "company_name": return (h.company_name || h.ticker || "").toLowerCase();
      case "ticker": return (h.ticker || "").toLowerCase();
      case "quantity": return Number(h.quantity) || 0;
      case "avg_cost": return Number(h.avg_buy_price) || 0;
      case "ltp": return Number(h.current_price) || 0;
      case "invested": return Number(h.invested) || 0;
      case "current_value": return hVal(h);
      case "pnl": return Number(h.pnl) || 0;
      case "pnl_percent": return Number(h.pnl_percent) || 0;
      case "status": return (h.status || "").toLowerCase();
      default: return hVal(h);
    }
  }

  function filtered() {
    const q = search.trim().toLowerCase();
    return holdings
      .filter((h) => {
        if (statusFilter && h.status !== statusFilter) return false;
        if (sectorFilter && sectorOf(h) !== sectorFilter) return false;
        if (!q) return true;
        return [h.ticker, h.company_name, h.isin, h.sector].some((v) => String(v || "").toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const av = sortVal(a, sortField), bv = sortVal(b, sortField);
        const cmp = typeof av === "string" ? av.localeCompare(bv) : av - bv;
        return sortDir === "asc" ? cmp : -cmp;
      });
  }

  function exportCsv(rows) {
    const headers = ["ticker", "company_name", "isin", "exchange", "sector", "quantity", "avg_buy_price", "current_price", "invested", "current_value", "pnl", "pnl_percent", "status"];
    window.SWReports.downloadBlob(window.SWReports.rowsToCsv(headers, rows), "holdings.csv", "text/csv");
    window.SWStore.toast("Holdings CSV downloaded", "success");
  }

  function openSellModal(h) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop";
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <div><div class="card-title">Record Sell — ${esc(h.ticker)}</div><div class="card-sub">Open qty: ${num(h.quantity, 0)} · Avg buy ${inr(h.avg_buy_price)}</div></div>
          <button class="btn btn-ghost btn-icon-sm" id="m-close">✕</button>
        </div>
        <div class="modal-body grid grid-2">
          <div class="field"><label class="label">Sell quantity</label><input class="input" type="number" id="s-qty" step="any" min="0.0001" max="${h.quantity}" value="${h.quantity}"/></div>
          <div class="field"><label class="label">Sell price (₹)</label><input class="input" type="number" id="s-price" step="any" value="${h.current_price ?? h.avg_buy_price ?? ""}"/></div>
          <div class="field" style="grid-column:1/-1"><label class="label">Notes (optional)</label><input class="input" id="s-notes" placeholder="Booked profit / rebalance"/></div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-outline btn-sm" id="m-cancel">Cancel</button>
          <button class="btn btn-primary btn-sm" id="s-submit">Confirm Sell</button>
        </div>
      </div>
    `;
    document.body.appendChild(bd);
    const close = () => bd.remove();
    bd.querySelector("#m-close").onclick = close;
    bd.querySelector("#m-cancel").onclick = close;
    bd.querySelector("#s-submit").onclick = async () => {
      try {
        await window.SWApi.post(`/holdings/${encodeURIComponent(h.id)}/sell`, {
          quantity: Number(bd.querySelector("#s-qty").value),
          price: Number(bd.querySelector("#s-price").value),
          notes: bd.querySelector("#s-notes").value.trim() || null,
        });
        window.SWStore.toast("Sell recorded", "success");
        close();
        load();
      } catch (err) {
        window.SWStore.toast(err.message || "Sell failed", "error");
      }
    };
  }

  function render() {
    const rows = filtered();
    const totalInvested = holdings.reduce((s, h) => s + (Number(h.invested) || 0), 0);
    const totalCurrent = holdings.reduce((s, h) => s + hVal(h), 0);
    const totalPnl = totalCurrent - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;
    const todayPnl = holdings.reduce((s, h) => s + (Number(h.day_change) || 0) * (Number(h.quantity) || 0), 0);
    const sectors = [...new Set(holdings.map(sectorOf))].sort();

    const th = (label, field, cls = "") => {
      const arrow = sortField === field ? (sortDir === "asc" ? " ▲" : " ▼") : "";
      return `<th class="sortable ${cls}" data-sort="${field}">${label}${arrow}</th>`;
    };

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Holdings</h1>
          <p class="page-sub">Positions, weights, and decision status · Weight = current value ÷ portfolio value</p>
        </div>
        <div class="flex gap-2">
          <button class="btn btn-outline btn-sm" id="btn-export">Export CSV</button>
          <button class="btn ${addOpen ? "btn-primary" : "btn-outline"} btn-sm" id="btn-toggle-add">${addOpen ? "Close form" : "+ Add holding"}</button>
        </div>
      </div>

      ${addOpen ? `
        <form class="card" id="add-holding-form">
          <div class="card-header"><div class="card-title">Add holding / buy more</div></div>
          <div class="card-body grid grid-4">
            <div class="field"><label class="label">Ticker *</label><input class="input" id="ah-ticker" required placeholder="RELIANCE"/></div>
            <div class="field"><label class="label">Quantity *</label><input class="input" id="ah-qty" type="number" step="any" min="0.0001" required/></div>
            <div class="field"><label class="label">Avg Buy Price (₹) *</label><input class="input" id="ah-price" type="number" step="any" min="0.01" required/></div>
            <div class="field"><label class="label">Exchange</label><select class="select" id="ah-exch"><option value="NSE">NSE</option><option value="BSE">BSE</option></select></div>
            <div class="field"><label class="label">Sector (optional)</label><input class="input" id="ah-sector" placeholder="IT / Energy"/></div>
            <div class="field"><label class="label">Notes (optional)</label><input class="input" id="ah-notes"/></div>
            <div class="flex items-end gap-2" style="grid-column:span 2">
              <button type="submit" class="btn btn-primary btn-sm">Save holding</button>
            </div>
          </div>
        </form>
      ` : ""}

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Current Value</div><div class="kpi-val">${inr(totalCurrent, 0)}</div><div class="kpi-hint">${holdings.length} positions</div></div>
        <div class="kpi-card"><div class="kpi-label">Invested</div><div class="kpi-val">${inr(totalInvested, 0)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total P&amp;L</div><div class="kpi-val ${pnlCls(totalPnl)}">${inr(totalPnl, 0)}</div><div class="kpi-hint ${pnlCls(totalPnlPct)}">${pct(totalPnlPct)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Day P&amp;L</div><div class="kpi-val ${pnlCls(todayPnl)}">${inr(todayPnl, 0)}</div></div>
      </div>

      <div class="card">
        <div class="card-body flex flex-wrap items-center gap-2">
          <input class="input input-sm" id="h-search" placeholder="Search ticker, company, ISIN, sector…" value="${esc(search)}" style="max-width:260px"/>
          <select class="select input-sm" id="h-sector" style="max-width:180px">
            <option value="">All sectors</option>
            ${sectors.map((s) => `<option value="${esc(s)}" ${sectorFilter === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
          </select>
          <select class="select input-sm" id="h-status" style="max-width:170px">
            <option value="">All statuses</option>
            ${Object.entries(window.SWFmt.STATUS_META).map(([k, v]) => `<option value="${k}" ${statusFilter === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
          </select>
          <button class="btn btn-outline btn-sm" id="h-density">${density === "compact" ? "Comfortable" : "Compact"}</button>
          <button class="btn btn-outline btn-sm" id="h-wl-add">Add filtered to Watchlist</button>
          <span class="text-xs text-muted" style="margin-left:auto">${rows.length} shown</span>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table ${density === "compact" ? "compact" : ""}">
            <thead>
              <tr>
                ${th("Stock", "company_name")}
                ${th("Qty", "quantity", "num")}
                ${th("Avg Cost", "avg_cost", "num")}
                ${th("LTP", "ltp", "num")}
                ${th("Invested", "invested", "num")}
                ${th("Value", "current_value", "num")}
                ${th("Weight", "current_value", "num")}
                ${th("P&L", "pnl", "num")}
                ${th("P&L %", "pnl_percent", "num")}
                ${th("Status", "status")}
                <th class="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map((h) => {
                const v = hVal(h);
                const w = totalCurrent > 0 ? (v / totalCurrent) * 100 : 0;
                return `<tr>
                  <td>
                    <a class="link font-semibold" href="./stock.html?ticker=${encodeURIComponent(h.ticker || "")}">${esc(h.ticker || "—")}</a>
                    <div class="text-xs text-muted truncate" style="max-width:200px">${esc(h.company_name || "")}</div>
                  </td>
                  <td class="num">${num(h.quantity, 0)}</td>
                  <td class="num">${inr(h.avg_buy_price)}</td>
                  <td class="num">${inr(h.current_price)}</td>
                  <td class="num">${inr(h.invested, 0)}</td>
                  <td class="num">${inr(v, 0)}</td>
                  <td class="num">${w.toFixed(1)}%</td>
                  <td class="num ${pnlCls(h.pnl)}">${inr(h.pnl, 0)}</td>
                  <td class="num ${pnlCls(h.pnl_percent)}">${pct(h.pnl_percent)}</td>
                  <td>${statusBadge(h.status)}</td>
                  <td class="num">
                    <div class="flex justify-end gap-1">
                      <button class="btn btn-outline btn-sm" data-sell="${esc(h.id)}">Sell</button>
                      <button class="btn btn-ghost btn-sm text-loss" data-del="${esc(h.id)}">✕</button>
                    </div>
                  </td>
                </tr>`;
              }).join("") : `<tr><td colspan="11" class="text-center text-muted" style="padding:32px">No holdings found. Click “+ Add holding” or import a CSV in Reports → Import.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><div class="card-title">Buy More / Average Down Calculator</div></div>
          <div class="card-body grid grid-2">
            <div class="field"><label class="label">Current Qty</label><input class="input" id="bc-qty" type="number" step="any" value="10"/></div>
            <div class="field"><label class="label">Current Avg (₹)</label><input class="input" id="bc-avg" type="number" step="any" value="1000"/></div>
            <div class="field"><label class="label">Current LTP (₹)</label><input class="input" id="bc-ltp" type="number" step="any" value="850"/></div>
            <div class="field"><label class="label">Budget (₹)</label><input class="input" id="bc-budget" type="number" step="any" value="10000"/></div>
            <div style="grid-column:1/-1" class="flex items-center gap-3">
              <button class="btn btn-primary btn-sm" id="bc-run">Calculate</button>
              <span class="text-sm text-muted" id="bc-out"></span>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Sell & Tax Estimator</div></div>
          <div class="card-body grid grid-2">
            <div class="field"><label class="label">Held Qty</label><input class="input" id="sc-qty" type="number" step="any" value="10"/></div>
            <div class="field"><label class="label">Avg Buy (₹)</label><input class="input" id="sc-avg" type="number" step="any" value="1000"/></div>
            <div class="field"><label class="label">Sell Price (₹)</label><input class="input" id="sc-sell" type="number" step="any" value="1250"/></div>
            <div class="field"><label class="label">Sell Qty</label><input class="input" id="sc-sqty" type="number" step="any" value="10"/></div>
            <div style="grid-column:1/-1" class="flex items-center gap-3">
              <button class="btn btn-primary btn-sm" id="sc-run">Calculate</button>
              <span class="text-sm text-muted" id="sc-out"></span>
            </div>
          </div>
        </div>
      </div>
    `;

    // Bindings
    document.getElementById("btn-toggle-add").onclick = () => { addOpen = !addOpen; render(); };
    document.getElementById("btn-export").onclick = () => exportCsv(rows);
    document.getElementById("h-search").oninput = (e) => { search = e.target.value; window.SWStore.setUI({ searchQuery: search }); render(); const el = document.getElementById("h-search"); el.focus(); el.setSelectionRange(search.length, search.length); };
    document.getElementById("h-sector").onchange = (e) => { sectorFilter = e.target.value; window.SWStore.setUI({ sectorFilter: sectorFilter || null }); render(); };
    document.getElementById("h-status").onchange = (e) => { statusFilter = e.target.value; window.SWStore.setUI({ statusFilter: statusFilter || null }); render(); };
    document.getElementById("h-density").onclick = () => { density = density === "compact" ? "comfortable" : "compact"; render(); };
    document.getElementById("h-wl-add").onclick = async () => {
      const tickers = rows.map((h) => h.ticker).filter(Boolean);
      if (!tickers.length) return window.SWStore.toast("No tickers to add", "error");
      try {
        await window.SWApi.post("/watchlist/bulk-add", { tickers });
        window.SWStore.toast(`Added ${tickers.length} tickers to watchlist`, "success");
      } catch (err) {
        window.SWStore.toast(err.message || "Bulk add failed", "error");
      }
    };

    root.querySelectorAll("th[data-sort]").forEach((el) => {
      el.onclick = () => {
        const f = el.dataset.sort;
        if (sortField === f) sortDir = sortDir === "asc" ? "desc" : "asc";
        else { sortField = f; sortDir = f === "company_name" || f === "status" ? "asc" : "desc"; }
        render();
      };
    });

    root.querySelectorAll("[data-sell]").forEach((el) => {
      el.onclick = () => { const h = holdings.find((x) => x.id === el.dataset.sell); if (h) openSellModal(h); };
    });
    root.querySelectorAll("[data-del]").forEach((el) => {
      el.onclick = async () => {
        if (!confirm("Delete this holding?")) return;
        try {
          await window.SWApi.del(`/holdings/${encodeURIComponent(el.dataset.del)}`);
          window.SWStore.toast("Holding deleted", "success");
          load();
        } catch (err) {
          window.SWStore.toast(err.message || "Delete failed", "error");
        }
      };
    });

    const addForm = document.getElementById("add-holding-form");
    if (addForm) {
      addForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await window.SWApi.post("/holdings", {
            ticker: document.getElementById("ah-ticker").value.trim().toUpperCase(),
            quantity: Number(document.getElementById("ah-qty").value),
            avg_buy_price: Number(document.getElementById("ah-price").value),
            exchange: document.getElementById("ah-exch").value,
            sector: document.getElementById("ah-sector").value.trim() || null,
            notes: document.getElementById("ah-notes").value.trim() || null,
          });
          window.SWStore.toast("Holding saved", "success");
          addOpen = false;
          load();
        } catch (err) {
          window.SWStore.toast(err.message || "Save failed", "error");
        }
      };
    }

    document.getElementById("bc-run").onclick = async () => {
      try {
        const res = await window.SWApi.post("/calculate/buy", {
          current_qty: Number(document.getElementById("bc-qty").value),
          avg_price: Number(document.getElementById("bc-avg").value),
          current_price: Number(document.getElementById("bc-ltp").value),
          budget: Number(document.getElementById("bc-budget").value),
        });
        document.getElementById("bc-out").textContent = `Buy ${res.suggested_qty} → New avg ${inr(res.new_avg)} · Cost ${inr(res.investment_required)}`;
      } catch (err) {
        window.SWStore.toast(err.message || "Calculation failed", "error");
      }
    };
    document.getElementById("sc-run").onclick = async () => {
      try {
        const res = await window.SWApi.post("/calculate/sell", {
          current_qty: Number(document.getElementById("sc-qty").value),
          avg_price: Number(document.getElementById("sc-avg").value),
          sell_price: Number(document.getElementById("sc-sell").value),
          sell_qty: Number(document.getElementById("sc-sqty").value),
        });
        document.getElementById("sc-out").textContent = `Proceeds ${inr(res.proceeds)} · Profit ${inr(res.profit)} (${pct(res.profit_pct)}) · Net ${inr(res.net_profit)}`;
      } catch (err) {
        window.SWStore.toast(err.message || "Calculation failed", "error");
      }
    };
  }

  async function load() {
    root.innerHTML = `<div class="skeleton" style="height:260px"></div>`;
    try {
      holdings = (await window.SWApi.get("/holdings")) || [];
      render();
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }

  load();
})();
