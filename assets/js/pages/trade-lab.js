(function () {
  if (!window.SWLayout.mount("trade-lab")) return;
  const root = document.getElementById("page-content");
  const { esc, inr, pct, num, pnlCls, biasBadge } = window.SWFmt;
  const TL = window.SWTradeLab;

  const urlParams = new URLSearchParams(window.location.search);
  let stage = urlParams.get("stage");
  if (!["discover", "plan", "track"].includes(stage)) stage = TL.getState().stage || "discover";

  let buckets = [];
  let screening = false;
  let building = false;
  let stopPct = 2.5;
  let maxHold = 7;
  let bias = "";

  function openPlanModal(draft) {
    const bd = document.createElement("div");
    bd.className = "modal-backdrop drawer";
    bd.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <div><div class="card-title">Plan Trade — ${esc(draft.ticker)}</div><div class="card-sub">${esc(draft.company || "")}</div></div>
          <button class="btn btn-ghost btn-icon-sm" id="p-close">✕</button>
        </div>
        <div class="modal-body flex flex-col gap-3">
          <div class="grid grid-2">
            <div class="field"><label class="label">Entry (₹)</label><input class="input" id="pl-entry" type="number" step="any" value="${draft.entry ?? ""}"/></div>
            <div class="field"><label class="label">Stop Loss (₹)</label><input class="input" id="pl-stop" type="number" step="any" value="${draft.stop ?? ""}"/></div>
            <div class="field"><label class="label">Target (₹)</label><input class="input" id="pl-target" type="number" step="any" value="${draft.target ?? ""}"/></div>
            <div class="field"><label class="label">Quantity</label><input class="input" id="pl-qty" type="number" step="1" min="1" value="10"/></div>
          </div>
          <div class="metric-box" id="pl-math"></div>
          <button class="btn btn-primary" id="pl-save">Save to Track Board</button>
        </div>
      </div>
    `;
    document.body.appendChild(bd);
    const updateMath = () => {
      const e = Number(bd.querySelector("#pl-entry").value), s = Number(bd.querySelector("#pl-stop").value), t = Number(bd.querySelector("#pl-target").value), q = Number(bd.querySelector("#pl-qty").value);
      const m = TL.riskMath(e, s, t, q);
      bd.querySelector("#pl-math").innerHTML = `Risk/share: <b>${inr(m.perShare)}</b> · Total Risk: <b class="text-loss">${inr(m.rupeeRisk)}</b> · R:R <b>${m.rr != null ? m.rr.toFixed(2) : "—"}</b>`;
    };
    ["#pl-entry", "#pl-stop", "#pl-target", "#pl-qty"].forEach((id) => bd.querySelector(id).oninput = updateMath);
    updateMath();
    bd.querySelector("#p-close").onclick = () => bd.remove();
    bd.querySelector("#pl-save").onclick = () => {
      const entry = Number(bd.querySelector("#pl-entry").value), stop = Number(bd.querySelector("#pl-stop").value), target = Number(bd.querySelector("#pl-target").value), quantity = Number(bd.querySelector("#pl-qty").value);
      if (![entry, stop, target, quantity].every((v) => Number.isFinite(v) && v > 0)) return window.SWStore.toast("Enter valid positive numbers", "error");
      if (stop >= entry || target <= entry) return window.SWStore.toast("Stop must be below entry and target above entry", "error");
      const st = TL.getState();
      const risk = TL.riskMath(entry, stop, target, quantity).rupeeRisk;
      TL.update({
        plans: [{ id: `${draft.ticker}-${Date.now()}`, ticker: draft.ticker, company: draft.company || "", entry, stop, target, quantity, riskRupees: risk, stage: "watching", createdAt: new Date().toISOString(), ltp: draft.ltp ?? null }, ...st.plans],
        stage: "track",
      });
      stage = "track";
      bd.remove();
      window.SWStore.toast(`${draft.ticker} saved to Track`, "success");
      render();
    };
  }

  function render() {
    const st = TL.getState();
    const visible = st.results.filter((r) => TL.matchesPreset(r, st.preset)).slice(0, st.top);
    const swingMap = Object.fromEntries(st.swing.map((c) => [c.ticker, c]));
    const planned = st.plans.filter((p) => p.stage === "watching").length;
    const active = st.plans.filter((p) => p.stage === "in_position").length;
    const trigToday = st.plans.filter((p) => p.stage === "triggered" && TL.isToday(p.triggeredAt)).length;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Trade Lab</h1>
          <p class="page-sub">Discover candidates, plan the swing setup, then track the trade.</p>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Candidates</div><div class="kpi-val">${visible.length}</div><div class="kpi-hint">Current shortlist</div></div>
        <div class="kpi-card"><div class="kpi-label">Planned</div><div class="kpi-val">${planned}</div><div class="kpi-hint">Watching</div></div>
        <div class="kpi-card"><div class="kpi-label">Active</div><div class="kpi-val">${active}</div><div class="kpi-hint">In position</div></div>
        <div class="kpi-card"><div class="kpi-label">Triggered Today</div><div class="kpi-val">${trigToday}</div><div class="kpi-hint">Today's triggers</div></div>
      </div>

      <div class="tabs">
        ${["discover", "plan", "track"].map((s) => `<button class="tab-btn ${stage === s ? "active" : ""}" data-stage="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join("")}
      </div>

      ${stage === "discover" ? `
        <div class="card">
          <div class="card-header"><div class="card-title">Screen Tickers</div></div>
          <div class="card-body flex flex-col gap-3">
            <div class="flex flex-wrap gap-2">
              <select class="select input-sm" id="tl-bucket" style="max-width:220px">
                <option value="">Load from watchlist bucket…</option>
                ${buckets.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}
              </select>
              <select class="select input-sm" id="tl-preset" style="max-width:170px">
                <option value="" ${!st.preset ? "selected" : ""}>All results</option>
                <option value="momentum" ${st.preset === "momentum" ? "selected" : ""}>Momentum</option>
                <option value="oversold" ${st.preset === "oversold" ? "selected" : ""}>Oversold (RSI≤35)</option>
                <option value="near-low" ${st.preset === "near-low" ? "selected" : ""}>Near 52W low</option>
              </select>
              <input class="input input-sm" id="tl-top" type="number" min="1" max="50" value="${st.top}" style="max-width:90px" title="Top N"/>
            </div>
            <textarea class="textarea" id="tl-universe" placeholder="RELIANCE, TCS, INFY, HDFCBANK, ITC">${esc(st.universe)}</textarea>
            <div class="flex gap-2">
              <button class="btn btn-primary btn-sm" id="tl-run" ${screening ? "disabled" : ""}>${screening ? "Screening…" : "Run Screener"}</button>
              <button class="btn btn-outline btn-sm" id="tl-ex">Use examples</button>
            </div>
            ${st.disclaimer ? `<p class="text-xs text-muted">${esc(st.disclaimer)}</p>` : ""}
          </div>
        </div>
        <div class="card"><div class="table-wrap"><table class="data-table">
          <thead><tr><th>Ticker</th><th class="num">Score</th><th class="num">Close</th><th>Trend</th><th class="num">RSI</th><th class="num">1M</th><th class="num">3M</th><th class="num">Action</th></tr></thead>
          <tbody>
            ${visible.length ? visible.map((r) => `<tr>
              <td><a class="link font-semibold" href="./stock.html?ticker=${encodeURIComponent(r.ticker)}">${esc(r.ticker)}</a><div class="text-xs text-muted">${esc(r.company || "")}</div></td>
              <td class="num font-semibold">${r.score != null ? r.score : "—"}</td>
              <td class="num">${inr(r.close)}</td>
              <td>${esc(r.trend || "—")}</td>
              <td class="num">${num(r.rsi_14, 1)}</td>
              <td class="num ${pnlCls(r.return_1m_pct)}">${pct(r.return_1m_pct)}</td>
              <td class="num ${pnlCls(r.return_3m_pct)}">${pct(r.return_3m_pct)}</td>
              <td class="num"><button class="btn btn-outline btn-sm" data-plan="${esc(r.ticker)}">Plan</button></td>
            </tr>`).join("") : `<tr><td colspan="8" class="text-center text-muted" style="padding:28px">Run the screener to rank tickers.</td></tr>`}
          </tbody>
        </table></div></div>
      ` : ""}

      ${stage === "plan" ? `
        <div class="card">
          <div class="card-header"><div class="card-title">Swing Desk Builder</div></div>
          <div class="card-body flex flex-wrap items-end gap-3">
            <div class="field"><label class="label">Stop %</label><input class="input input-sm" id="sw-stop" type="number" step="0.5" value="${stopPct}" style="width:90px"/></div>
            <div class="field"><label class="label">Max Hold (days)</label><input class="input input-sm" id="sw-hold" type="number" value="${maxHold}" style="width:110px"/></div>
            <div class="field"><label class="label">Bias filter</label><select class="select input-sm" id="sw-bias" style="width:120px"><option value="">All</option><option value="LONG" ${bias === "LONG" ? "selected" : ""}>LONG</option><option value="WAIT" ${bias === "WAIT" ? "selected" : ""}>WAIT</option></select></div>
            <button class="btn btn-primary btn-sm" id="sw-build" ${building ? "disabled" : ""}>${building ? "Building…" : "Build Swing Plans"}</button>
          </div>
        </div>
        <div class="grid grid-3">
          ${st.swing.length ? st.swing.map((c) => `
            <div class="card">
              <div class="card-header">
                <div><a class="link font-bold" href="./stock.html?ticker=${encodeURIComponent(c.ticker)}">${esc(c.ticker)}</a><div class="card-sub">${esc(c.company || "")}</div></div>
                ${biasBadge(c.bias)}
              </div>
              <div class="card-body flex flex-col gap-2 text-xs">
                <div class="flex justify-between"><span class="text-muted">LTP</span><span class="tabular font-semibold">${inr(c.ltp)}</span></div>
                <div class="flex justify-between"><span class="text-muted">Entry</span><span class="tabular font-semibold">${inr(c.planned_entry)}</span></div>
                <div class="flex justify-between"><span class="text-muted">Stop</span><span class="tabular font-semibold text-loss">${inr(c.stop_loss)}</span></div>
                <div class="flex justify-between"><span class="text-muted">Targets</span><span class="tabular text-gain">${(c.targets || []).map((t) => inr(t.price, 0)).join(" / ")}</span></div>
                <button class="btn btn-outline btn-sm mt-2" data-plan-sw="${esc(c.ticker)}">Save Plan</button>
              </div>
            </div>
          `).join("") : `<div class="card" style="grid-column:1/-1"><div class="card-body text-muted text-center">Screen tickers in Discover, then click Build Swing Plans.</div></div>`}
        </div>
      ` : ""}

      ${stage === "track" ? `
        <div class="kanban-grid">
          ${TL.TRACK_COLUMNS.map((col) => {
            const colPlans = st.plans.filter((p) => p.stage === col.id);
            return `
              <div class="kanban-col">
                <div class="flex justify-between items-center"><span class="font-semibold text-sm">${col.label}</span><span class="badge badge-muted">${colPlans.length}</span></div>
                ${colPlans.map((p) => {
                  const prog = TL.progressToTarget(p.ltp, p.stop, p.target);
                  return `
                    <div class="kanban-card">
                      <div class="flex justify-between items-center">
                        <a class="link font-bold text-sm" href="./stock.html?ticker=${encodeURIComponent(p.ticker)}">${esc(p.ticker)}</a>
                        <button class="btn btn-ghost btn-icon-sm text-loss" data-rm-plan="${esc(p.id)}">✕</button>
                      </div>
                      <div class="text-xs text-muted tabular">Entry ${inr(p.entry)} · Stop ${inr(p.stop)} · Tgt ${inr(p.target)}</div>
                      <div class="text-xs tabular">Qty ${p.quantity} · Risk <span class="text-loss">${inr(p.riskRupees, 0)}</span></div>
                      <div class="progress-track"><div class="progress-fill" style="width:${prog}%"></div></div>
                      <select class="select input-sm" data-move="${esc(p.id)}">
                        ${TL.TRACK_COLUMNS.map((c) => `<option value="${c.id}" ${c.id === p.stage ? "selected" : ""}>${c.label}</option>`).join("")}
                      </select>
                    </div>
                  `;
                }).join("")}
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    `;

    root.querySelectorAll("[data-stage]").forEach((b) => {
      b.onclick = () => {
        stage = b.dataset.stage;
        TL.update({ stage });
        history.replaceState(null, "", `?stage=${stage}`);
        render();
      };
    });

    if (stage === "discover") {
      document.getElementById("tl-bucket").onchange = async (e) => {
        if (!e.target.value) return;
        try {
          const full = await window.SWApi.get(`/watchlist/${encodeURIComponent(e.target.value)}`);
          const tickers = (full.items || []).map((i) => i.ticker).filter(Boolean);
          TL.update({ universe: tickers.join(", "), bucketName: full.name });
          render();
          window.SWStore.toast(`Loaded ${tickers.length} tickers from ${full.name}`, "success");
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
      document.getElementById("tl-preset").onchange = (e) => { TL.update({ preset: e.target.value }); render(); };
      document.getElementById("tl-top").onchange = (e) => { TL.update({ top: Number(e.target.value) || 15 }); render(); };
      document.getElementById("tl-universe").oninput = (e) => { TL.update({ universe: e.target.value }); };
      document.getElementById("tl-ex").onclick = () => { TL.update({ universe: TL.EXAMPLE_TICKERS }); render(); };
      document.getElementById("tl-run").onclick = async () => {
        const tickers = TL.parseTickers(document.getElementById("tl-universe").value);
        if (!tickers.length) return window.SWStore.toast("Enter at least one ticker", "error");
        screening = true; render();
        try {
          const res = await window.SWApi.post("/research/screen", { tickers: tickers.slice(0, 50), exchange: "NSE", top: null });
          TL.update({ results: res.results || [], disclaimer: res.disclaimer || "" });
          window.SWStore.toast(`Screened ${res.count || 0} symbols`, "success");
        } catch (err) { window.SWStore.toast(err.message || "Screen failed", "error"); }
        finally { screening = false; render(); }
      };
      root.querySelectorAll("[data-plan]").forEach((b) => {
        b.onclick = () => {
          const row = visible.find((r) => r.ticker === b.dataset.plan);
          if (!row) return;
          const lv = TL.planLevels(row, swingMap[row.ticker]);
          openPlanModal({ ticker: row.ticker, company: row.company, entry: lv.entry, stop: lv.stop, target: lv.target, ltp: row.close });
        };
      });
    }

    if (stage === "plan") {
      document.getElementById("sw-stop").oninput = (e) => { stopPct = Number(e.target.value) || 2.5; };
      document.getElementById("sw-hold").oninput = (e) => { maxHold = Number(e.target.value) || 7; };
      document.getElementById("sw-bias").onchange = (e) => { bias = e.target.value; };
      document.getElementById("sw-build").onclick = async () => {
        const tickers = visible.map((r) => r.ticker).filter(Boolean).slice(0, 40);
        if (!tickers.length) return window.SWStore.toast("Run screener in Discover first", "error");
        building = true; render();
        try {
          const res = await window.SWApi.post("/research/swing", { tickers, stop_pct: stopPct, max_hold_days: maxHold, take_profit_pcts: [2, 3, 5], bias_filter: bias || null });
          TL.update({ swing: res.results || [], disclaimer: res.disclaimer || "" });
          window.SWStore.toast(`Swing plans ready — ${res.count || 0} cards`, "success");
        } catch (err) { window.SWStore.toast(err.message || "Swing build failed", "error"); }
        finally { building = false; render(); }
      };
      root.querySelectorAll("[data-plan-sw]").forEach((b) => {
        b.onclick = () => {
          const c = swingMap[b.dataset.planSw];
          if (!c) return;
          const t = (c.targets && (c.targets.find((i) => i.pct === 3) || c.targets[0])) || {};
          openPlanModal({ ticker: c.ticker, company: c.company, entry: c.planned_entry, stop: c.stop_loss, target: t.price, ltp: c.ltp });
        };
      });
    }

    if (stage === "track") {
      root.querySelectorAll("[data-move]").forEach((sel) => {
        sel.onchange = () => {
          const cur = TL.getState();
          TL.update({ plans: cur.plans.map((p) => p.id === sel.dataset.move ? Object.assign({}, p, { stage: sel.value, triggeredAt: sel.value === "triggered" ? (p.triggeredAt || new Date().toISOString()) : p.triggeredAt }) : p) });
          render();
        };
      });
      root.querySelectorAll("[data-rm-plan]").forEach((b) => {
        b.onclick = () => {
          const cur = TL.getState();
          TL.update({ plans: cur.plans.filter((p) => p.id !== b.dataset.rmPlan) });
          render();
        };
      });
    }
  }

  window.SWApi.get("/watchlist").then((b) => { buckets = b || []; render(); }).catch(() => render());
})();
