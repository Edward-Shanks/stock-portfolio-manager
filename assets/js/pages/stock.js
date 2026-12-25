(function () {
  if (!window.SWLayout.mount("trade-lab", { onRefresh: load })) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, num, pnlCls, biasBadge } = window.SWFmt;
  const params = new URLSearchParams(window.location.search);
  const ticker = (params.get("ticker") || "").trim().toUpperCase();
  const exchange = (params.get("exchange") || "NSE").trim().toUpperCase();

  function scoreCard(title, block) {
    if (!block) return "";
    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">${esc(title)}</div>
            <div class="card-sub">${esc(block.label || "")}</div>
          </div>
          <span class="font-heading font-bold text-primary tabular">${block.score ?? "—"}<span class="text-xs text-muted">/${block.max ?? 100}</span></span>
        </div>
        <div class="card-body flex flex-col gap-2">
          ${(block.breakdown || []).map((b) => `
            <div class="metric-box">
              <div class="flex justify-between gap-2 text-sm">
                <span class="font-semibold">${esc(b.factor)}</span>
                <span class="tabular font-semibold ${b.points > 0 ? "text-gain" : b.points < 0 ? "text-loss" : "text-muted"}">${b.points > 0 ? "+" + b.points : b.points}</span>
              </div>
              <p class="text-xs text-muted mt-1">${esc(b.meaning)}</p>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  async function load() {
    if (!ticker) {
      root.innerHTML = `<div class="card"><div class="card-body"><p class="text-muted">Missing ticker parameter.</p><a href="./trade-lab.html" class="btn btn-outline btn-sm mt-3">Go to Trade Lab</a></div></div>`;
      return;
    }
    root.innerHTML = `<div class="card"><div class="card-body text-muted">Building analyst report for ${esc(ticker)}…</div></div>`;
    try {
      const data = await window.SWApi.get(`/research/analyst/${encodeURIComponent(ticker)}?exchange=${encodeURIComponent(exchange)}`);
      const d = data.decision || {};
      const m = (data.fundamentals && data.fundamentals.metrics) || {};
      const ind = (data.technicals && data.technicals.indicators) || {};
      const rets = (data.technicals && data.technicals.returns_pct) || {};

      root.innerHTML = `
        <div class="page-head">
          <div>
            <a href="./trade-lab.html?stage=plan" class="btn btn-ghost btn-sm" style="padding-left:0">← Trade Lab</a>
            <div class="flex items-center gap-2 mt-1">
              <h1 class="page-title">${esc(data.ticker)}</h1>
              ${biasBadge(d.bias)}
            </div>
            <p class="page-sub">${esc(data.company || "")}${data.sector || data.industry ? " · " + esc([data.sector, data.industry].filter(Boolean).join(" / ")) : ""}</p>
          </div>
          <div class="text-right">
            <div class="kpi-label">LTP</div>
            <div class="font-heading text-2xl font-bold tabular">${inr(data.ltp)}</div>
            <div class="text-xs text-muted">Overall ${d.overall_score ?? "—"}/100 · ${esc(d.overall_label || "")}</div>
          </div>
        </div>
        ${data.disclaimer ? `<p class="text-xs text-warn">${esc(data.disclaimer)}</p>` : ""}

        <div class="card border-primary">
          <div class="card-header"><div class="card-title">Analyst decision</div></div>
          <div class="card-body flex flex-col gap-4">
            <p class="text-sm">${esc(d.summary || "")}</p>
            <div class="grid grid-4">
              <div class="metric-box"><div class="k">Buy zone</div><div class="v">${inr(d.buy_zone_low)} – ${inr(d.buy_zone_high)}</div></div>
              <div class="metric-box"><div class="k">Plan entry</div><div class="v">${inr(d.planned_entry)}</div></div>
              <div class="metric-box"><div class="k">Stop loss</div><div class="v text-loss">${inr(d.stop_loss)}</div></div>
              <div class="metric-box"><div class="k">Targets</div><div class="v">${(d.targets || []).map((t) => esc(t.label)).join(" · ") || "—"}</div></div>
            </div>
            <div class="flex flex-wrap gap-2">
              ${(d.targets || []).map((t) => `<div class="metric-box" style="background:var(--gain-bg)"><div class="k">${esc(t.label)}</div><div class="v text-gain">${inr(t.price)}</div></div>`).join("")}
            </div>
            <div class="grid grid-2">
              <div><div class="kpi-label mb-2">When to buy</div><p class="text-sm text-muted">${esc(d.when_to_buy || "—")}</p></div>
              <div><div class="kpi-label mb-2">When to sell</div><p class="text-sm text-muted">${esc(d.when_to_sell || "—")}</p></div>
            </div>
            ${(d.why_buy_or_wait || []).length ? `<div><div class="kpi-label mb-2">Key points</div><ul style="margin:0;padding-left:18px" class="text-sm">${d.why_buy_or_wait.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
            ${(d.cautions || []).length ? `<div><div class="kpi-label mb-2 text-warn">Cautions</div><ul style="margin:0;padding-left:18px" class="text-sm text-warn">${d.cautions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">Price Chart</div></div>
          <div class="card-body" id="stock-chart"></div>
        </div>

        <div class="grid grid-2">
          ${scoreCard("Technical Score", data.technicals && data.technicals.score)}
          ${scoreCard("Fundamental Score", data.fundamentals && data.fundamentals.score)}
        </div>

        <div class="grid grid-2">
          <div class="card">
            <div class="card-header"><div class="card-title">Technicals & Returns</div></div>
            <div class="card-body grid grid-3">
              <div class="metric-box"><div class="k">RSI (14)</div><div class="v">${num(ind.rsi_14, 1)}</div></div>
              <div class="metric-box"><div class="k">SMA 20</div><div class="v">${inr(ind.sma_20)}</div></div>
              <div class="metric-box"><div class="k">SMA 50</div><div class="v">${inr(ind.sma_50)}</div></div>
              <div class="metric-box"><div class="k">1W Return</div><div class="v ${pnlCls(rets["1w"])}">${pct(rets["1w"])}</div></div>
              <div class="metric-box"><div class="k">1M Return</div><div class="v ${pnlCls(rets["1m"])}">${pct(rets["1m"])}</div></div>
              <div class="metric-box"><div class="k">3M Return</div><div class="v ${pnlCls(rets["3m"])}">${pct(rets["3m"])}</div></div>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><div class="card-title">Fundamentals</div></div>
            <div class="card-body grid grid-3">
              <div class="metric-box"><div class="k">P/E</div><div class="v">${num(m.pe_ratio, 1)}</div></div>
              <div class="metric-box"><div class="k">P/B</div><div class="v">${num(m.pb_ratio, 1)}</div></div>
              <div class="metric-box"><div class="k">ROE</div><div class="v">${m.roe_pct != null ? pct(m.roe_pct) : "—"}</div></div>
              <div class="metric-box"><div class="k">D/E</div><div class="v">${num(m.debt_to_equity, 2)}</div></div>
              <div class="metric-box"><div class="k">Div Yield</div><div class="v">${m.dividend_yield_pct != null ? pct(m.dividend_yield_pct) : "—"}</div></div>
              <div class="metric-box"><div class="k">Market Cap</div><div class="v">${m.market_cap_cr != null ? num(m.market_cap_cr, 0) + " Cr" : "—"}</div></div>
            </div>
          </div>
        </div>

        ${(data.peers || []).length ? `
          <div class="card">
            <div class="card-header"><div class="card-title">Peers</div></div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>Ticker</th><th>Company</th><th class="num">LTP</th><th class="num">P/E</th><th class="num">1M</th><th class="num">3M</th><th class="num">MCap (Cr)</th></tr></thead>
              <tbody>
                ${data.peers.map((p) => `<tr>
                  <td><a class="link font-semibold" href="./stock.html?ticker=${encodeURIComponent(p.ticker)}">${esc(p.ticker)}</a></td>
                  <td>${esc(p.company || "—")}</td>
                  <td class="num">${inr(p.ltp)}</td>
                  <td class="num">${num(p.pe_ratio, 1)}</td>
                  <td class="num ${pnlCls(p.return_1m_pct)}">${pct(p.return_1m_pct)}</td>
                  <td class="num ${pnlCls(p.return_3m_pct)}">${pct(p.return_3m_pct)}</td>
                  <td class="num">${num(p.market_cap_cr, 0)}</td>
                </tr>`).join("")}
              </tbody>
            </table></div>
          </div>
        ` : ""}

        ${(data.news || []).length ? `
          <div class="card">
            <div class="card-header"><div class="card-title">Recent News</div></div>
            <div class="card-body flex flex-col gap-2">
              ${data.news.map((n) => `
                <div class="metric-box">
                  <div class="flex justify-between gap-2">
                    ${n.link ? `<a href="${esc(n.link)}" target="_blank" rel="noreferrer" class="link text-sm font-semibold">${esc(n.title)}</a>` : `<span class="text-sm font-semibold">${esc(n.title)}</span>`}
                    ${n.tone_hint ? `<span class="badge badge-muted">${esc(n.tone_hint)}</span>` : ""}
                  </div>
                  <p class="text-xs text-muted mt-1">${esc([n.source, n.published].filter(Boolean).join(" · "))}</p>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}
      `;
      window.SWCharts.renderAreaChart(document.getElementById("stock-chart"), data.chart || []);
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body"><p class="text-loss">${esc(err.message)}</p><a href="./trade-lab.html?stage=plan" class="btn btn-outline btn-sm mt-3">Back to Trade Lab</a></div></div>`;
    }
  }

  load();
})();
