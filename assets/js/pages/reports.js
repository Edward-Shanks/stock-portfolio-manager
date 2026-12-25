(function () {
  if (!window.SWLayout.mount("reports", { onRefresh: load })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, pnlCls, dateTime } = window.SWFmt;

  async function load() {
    root.innerHTML = `${window.SWLayout.reportsTabsHtml("overview")}<div class="skeleton" style="height:200px"></div>`;
    try {
      const [rep, master] = await Promise.all([
        window.SWApi.get("/reports"),
        window.SWApi.get("/import/master/status").catch(() => ({})),
      ]);
      const s = rep.summary || {};
      const activity = window.SWReports.loadActivity().slice(0, 5);
      root.innerHTML = `
        ${window.SWLayout.reportsTabsHtml("overview")}
        <div class="card">
          <div class="card-header"><div><div class="card-title">Portfolio report snapshot</div><div class="card-sub">Latest valuation used by exports</div></div></div>
          <div class="card-body grid grid-3">
            <div class="metric-box"><div class="k">Total value</div><div class="v">${inr(s.current_value ?? s.portfolio_value)}</div></div>
            <div class="metric-box"><div class="k">Invested</div><div class="v">${inr(s.invested_amount)}</div></div>
            <div class="metric-box"><div class="k">Unrealised P&amp;L</div><div class="v ${pnlCls(s.overall_pnl)}">${inr(s.overall_pnl)} <span class="text-xs">${pct(s.overall_return_pct)}</span></div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Data Health</div></div>
          <div class="card-body grid grid-3">
            <div class="metric-box"><div class="k">NSE Master</div><div class="v">${master.ready ? "Ready" : "Not loaded"}</div><div class="text-xs text-muted">${master.count ?? 0} instruments</div></div>
            <div class="metric-box"><div class="k">Holdings</div><div class="v">${(rep.holdings || []).length}</div></div>
            <div class="metric-box"><div class="k">Quick actions</div><div class="flex gap-2 mt-1"><a href="./reports-import.html" class="btn btn-outline btn-sm">Import</a><a href="./reports-export.html" class="btn btn-primary btn-sm">Export</a></div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Recent History</div><a href="./reports-history.html" class="link text-sm">View full history →</a></div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>When</th><th>Kind</th><th>Name</th><th class="num">Records</th><th>Status</th></tr></thead>
            <tbody>
              ${activity.length ? activity.map((a) => `<tr><td class="text-xs">${dateTime(a.at)}</td><td><span class="badge badge-muted">${esc(a.kind)}</span></td><td>${esc(a.name)}</td><td class="num">${a.records ?? "—"}</td><td><span class="badge ${a.status === "success" ? "badge-acc" : "badge-watch"}">${esc(a.status)}</span></td></tr>`).join("") : `<tr><td colspan="5" class="text-center text-muted" style="padding:24px">No import/export activity yet.</td></tr>`}
            </tbody>
          </table></div>
        </div>
      `;
    } catch (err) {
      root.innerHTML = `${window.SWLayout.reportsTabsHtml("overview")}<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }
  load();
})();
