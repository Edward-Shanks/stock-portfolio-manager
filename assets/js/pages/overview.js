(function () {
  if (!window.SWLayout.mount("overview", { onRefresh: load })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, pnlCls, marketCap, statusBadge } = window.SWFmt;

  async function load() {
    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Overview</h1>
          <p class="page-sub">Portfolio pulse, sector / industry / market-cap mix, and top movers</p>
        </div>
        <div id="ov-cta"></div>
      </div>
      <div id="ov-error"></div>
      <div class="kpi-grid" id="ov-kpis">${Array(5).fill('<div class="skeleton" style="height:96px"></div>').join("")}</div>
      <div class="grid grid-3" id="ov-charts">
        <div class="card"><div class="card-header"><div class="card-title">Sector Allocation</div></div><div class="card-body" id="chart-sector"></div></div>
        <div class="card"><div class="card-header"><div class="card-title">Industry Allocation</div></div><div class="card-body" id="chart-industry"></div></div>
        <div class="card"><div class="card-header"><div class="card-title">Market Cap Mix</div></div><div class="card-body" id="chart-mcap"></div></div>
      </div>
      <div class="grid grid-2">
        <div class="card"><div class="card-header"><div class="card-title">Top Gainers</div></div><div class="card-body flex flex-col gap-2" id="ov-gainers"></div></div>
        <div class="card"><div class="card-header"><div class="card-title">Top Losers</div></div><div class="card-body flex flex-col gap-2" id="ov-losers"></div></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Investment Distribution</div></div>
        <div class="card-body flex flex-col gap-3" id="ov-dist"></div>
      </div>
    `;

    try {
      const [summary, holdings] = await Promise.all([
        window.SWApi.get("/portfolio/summary"),
        window.SWApi.get("/holdings").catch(() => []),
      ]);

      if (!holdings || holdings.length === 0) {
        document.getElementById("ov-cta").innerHTML = `<a href="./pages/reports-import.html" class="btn btn-primary btn-sm">Import Holdings</a>`;
      }

      document.getElementById("ov-kpis").innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Portfolio Value</div>
          <div class="kpi-val">${inr(summary.portfolio_value, 0)}</div>
          <div class="kpi-hint">Current ${inr(summary.current_value, 0)} · Cash ${inr(summary.cash, 0)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Invested Amount</div>
          <div class="kpi-val">${inr(summary.invested_amount, 0)}</div>
          <div class="kpi-hint">${summary.total_holdings || 0} holdings</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Overall P&amp;L</div>
          <div class="kpi-val ${pnlCls(summary.overall_pnl)}">${inr(summary.overall_pnl, 0)}</div>
          <div class="kpi-hint ${pnlCls(summary.overall_return_pct)}">${pct(summary.overall_return_pct)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Today's P&amp;L</div>
          <div class="kpi-val ${pnlCls(summary.today_pnl)}">${inr(summary.today_pnl, 0)}</div>
          <div class="kpi-hint ${pnlCls(summary.today_return_pct)}">${pct(summary.today_return_pct)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Winners / Losers</div>
          <div class="kpi-val"><span class="text-gain">${summary.winning_stocks || 0}</span> / <span class="text-loss">${summary.losing_stocks || 0}</span></div>
          <div class="kpi-hint">${summary.average_cagr != null ? "Avg CAGR " + pct(summary.average_cagr) : "Live snapshot"}</div>
        </div>
      `;

      window.SWCharts.renderDonut(document.getElementById("chart-sector"), summary.sector_allocation);
      window.SWCharts.renderDonut(document.getElementById("chart-industry"), summary.industry_allocation);
      window.SWCharts.renderDonut(document.getElementById("chart-mcap"), summary.market_cap_allocation);

      const renderMovers = (elId, rows) => {
        const el = document.getElementById(elId);
        if (!rows || !rows.length) { el.innerHTML = `<p class="text-sm text-muted">No data yet</p>`; return; }
        el.innerHTML = rows.map((r) => `
          <a href="./pages/stock.html?ticker=${encodeURIComponent(r.ticker || "")}" class="mover-row">
            <div>
              <p class="font-semibold text-sm">${esc(r.ticker || "—")}</p>
              <p class="text-xs text-muted">${inr(r.current_value, 0)}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="tabular text-sm font-semibold ${pnlCls(r.pnl_percent)}">${pct(r.pnl_percent)}</span>
              ${statusBadge(r.status)}
            </div>
          </a>
        `).join("");
      };
      renderMovers("ov-gainers", summary.top_gainers);
      renderMovers("ov-losers", summary.top_losers);

      const distEl = document.getElementById("ov-dist");
      if (!holdings || !holdings.length) {
        distEl.innerHTML = `<p class="text-sm text-muted">No holdings yet</p>`;
      } else {
        const total = summary.current_value || 1;
        distEl.innerHTML = [...holdings]
          .sort((a, b) => (b.current_value || 0) - (a.current_value || 0))
          .slice(0, 12)
          .map((h) => {
            const p = ((h.current_value || 0) / total) * 100;
            const meta = [h.sector, h.industry].filter(Boolean).join(" · ");
            return `
              <div class="flex flex-col gap-1">
                <div class="flex justify-between gap-3 text-sm">
                  <div class="min-w-0">
                    <a href="./pages/stock.html?ticker=${encodeURIComponent(h.ticker || "")}" class="font-semibold link">${esc(h.ticker || "—")}</a>
                    ${meta ? `<p class="text-xs text-muted truncate">${esc(meta)}${h.market_cap != null ? " · " + marketCap(h.market_cap) : ""}</p>` : ""}
                  </div>
                  <span class="shrink-0 tabular text-muted">${inr(h.current_value, 0)} · ${p.toFixed(1)}%</span>
                </div>
                <div class="progress-track"><div class="progress-fill" style="width:${Math.min(p, 100)}%"></div></div>
              </div>
            `;
          }).join("");
      }
    } catch (err) {
      document.getElementById("ov-error").innerHTML = `
        <div class="card border-warn"><div class="card-body text-sm text-warn">
          Backend unreachable (${esc(err.message)}). Start FastAPI with <code>backend\\.venv\\Scripts\\python.exe -m backend.run_server</code>.
        </div></div>
      `;
    }
  }

  load();
})();
