(function () {
  if (!window.SWLayout.mount("reports")) return;
  const root = document.getElementById("page-content");
  const { esc, num, inr, pnlCls } = window.SWFmt;

  async function runPreviewAndCommit(kind, file) {
    const out = document.getElementById("imp-result");
    out.innerHTML = `<div class="card"><div class="card-body text-muted">Previewing ${esc(file.name)}…</div></div>`;
    try {
      const previewUrl =
        kind === "holdings" ? "/import/holdings/preview"
          : kind === "watchlist" ? "/import/watchlist/preview"
            : "/broker-trades/preview";
      const commitUrl =
        kind === "holdings" ? "/import/holdings"
          : kind === "watchlist" ? "/import/watchlist"
            : "/broker-trades/commit-upload";
      const prev = await window.SWApi.upload(previewUrl, file);
      const total = prev.total ?? prev.total_rows ?? 0;
      const matched = prev.matched ?? prev.valid_rows ?? 0;
      const dups = prev.duplicates ?? prev.duplicate_rows ?? 0;
      out.innerHTML = `
        <div class="card border-primary">
          <div class="card-header"><div><div class="card-title">Preview — ${esc(file.name)} (${esc(kind)})</div><div class="card-sub">Total ${total} · Matched/Valid ${matched} · Duplicates ${dups}</div></div></div>
          <div class="card-body flex gap-2">
            <button class="btn btn-primary btn-sm" id="imp-commit">Confirm &amp; Import</button>
            <button class="btn btn-outline btn-sm" id="imp-cancel">Cancel</button>
          </div>
        </div>
      `;
      document.getElementById("imp-cancel").onclick = () => { out.innerHTML = ""; };
      document.getElementById("imp-commit").onclick = async () => {
        try {
          const res = await window.SWApi.upload(commitUrl, file);
          window.SWReports.recordActivity({ kind: "import", name: `${kind} · ${file.name}`, records: res.imported ?? res.imported_rows ?? matched, status: "success" });
          window.SWStore.toast("Import completed", "success");
          out.innerHTML = `<div class="card"><div class="card-body text-gain font-semibold">Import completed successfully!</div></div>`;
          load();
        } catch (err) {
          window.SWReports.recordActivity({ kind: "error", name: `${kind} · ${file.name}`, records: null, status: "failed", detail: err.message });
          window.SWStore.toast(err.message || "Import failed", "error");
        }
      };
    } catch (err) {
      out.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }

  async function load() {
    root.innerHTML = `${window.SWLayout.reportsTabsHtml("import")}<div class="skeleton" style="height:200px"></div>`;
    const [master, instruments] = await Promise.all([
      window.SWApi.get("/import/master/status").catch(() => ({})),
      window.SWApi.get("/broker-trades/instruments").catch(() => []),
    ]);

    root.innerHTML = `
      ${window.SWLayout.reportsTabsHtml("import")}
      <div class="card">
        <div class="card-header">
          <div><div class="card-title">NSE Master Database</div><div class="card-sub">Status: ${master.ready ? `Ready (${num(master.count, 0)} symbols)` : "Not loaded"}</div></div>
          <div class="flex gap-2 flex-wrap">
            <button class="btn btn-outline btn-sm" id="ms-local">Sync Local</button>
            <button class="btn btn-outline btn-sm" id="ms-azure">Sync Azure</button>
            <label class="btn btn-primary btn-sm" style="cursor:pointer">Upload CSV<input type="file" id="ms-file" accept=".csv" hidden/></label>
          </div>
        </div>
      </div>

      <div id="imp-result"></div>

      <div class="grid grid-3">
        <div class="card">
          <div class="card-header"><div class="card-title">Broker Holdings</div></div>
          <div class="card-body flex flex-col gap-3">
            <p class="text-xs text-muted">Required: ISIN, Quantity, Average Buy Price (CSV or Excel).</p>
            <div class="flex gap-2">
              <label class="btn btn-primary btn-sm" style="cursor:pointer">Upload file<input type="file" data-imp="holdings" accept=".csv,.xlsx,.xls" hidden/></label>
              <a href="../assets/samples/holdings-sample.csv" download class="btn btn-outline btn-sm">Template</a>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Watchlist Stocks</div></div>
          <div class="card-body flex flex-col gap-3">
            <p class="text-xs text-muted">Required: Symbol, Trade Company. Preferred: isin_number.</p>
            <div class="flex gap-2">
              <label class="btn btn-primary btn-sm" style="cursor:pointer">Upload file<input type="file" data-imp="watchlist" accept=".csv,.xlsx,.xls" hidden/></label>
              <a href="../assets/samples/watchlist-sample.csv" download class="btn btn-outline btn-sm">Template</a>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Trade History</div></div>
          <div class="card-body flex flex-col gap-3">
            <p class="text-xs text-muted">Groww-style order report with Symbol, Type, Quantity, Value.</p>
            <label class="btn btn-primary btn-sm" style="cursor:pointer;width:fit-content">Import trade history<input type="file" data-imp="trades" accept=".csv,.xlsx,.xls" hidden/></label>
          </div>
        </div>
      </div>

      ${(instruments || []).length ? `
        <div class="card">
          <div class="card-header"><div class="card-title">Imported Broker Instruments (${instruments.length})</div></div>
          <div class="table-wrap"><table class="data-table compact">
            <thead><tr><th>Symbol</th><th class="num">Open Qty</th><th class="num">Avg Buy</th><th class="num">Avg Sell</th><th class="num">Realized P&amp;L</th><th class="num">Trades</th></tr></thead>
            <tbody>
              ${instruments.map((it) => `<tr>
                <td><a class="link font-semibold" href="./trading-detail.html?key=${encodeURIComponent(it.instrument_key)}">${esc(it.symbol || it.instrument_key)}</a><div class="text-xs text-muted">${esc(it.stock_name || "")}</div></td>
                <td class="num">${num(it.open_qty, 0)}</td>
                <td class="num">${inr(it.avg_buy_price)}</td>
                <td class="num">${inr(it.avg_sell_price)}</td>
                <td class="num ${pnlCls(it.realized_pnl)}">${inr(it.realized_pnl, 0)}</td>
                <td class="num">${it.trade_count}</td>
              </tr>`).join("")}
            </tbody>
          </table></div>
        </div>
      ` : ""}
    `;

    document.getElementById("ms-local").onclick = async () => {
      try { await window.SWApi.post("/import/master/sync-local"); window.SWStore.toast("NSE master synced locally", "success"); load(); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    document.getElementById("ms-azure").onclick = async () => {
      try { await window.SWApi.post("/import/master/sync"); window.SWStore.toast("NSE master synced from Azure", "success"); load(); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    document.getElementById("ms-file").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { await window.SWApi.upload("/import/master", f); window.SWStore.toast("NSE master uploaded", "success"); load(); }
      catch (err) { window.SWStore.toast(err.message, "error"); }
    };
    root.querySelectorAll("[data-imp]").forEach((inp) => {
      inp.onchange = (e) => { const f = e.target.files[0]; if (f) runPreviewAndCommit(inp.dataset.imp, f); };
    });
  }

  load();
})();
