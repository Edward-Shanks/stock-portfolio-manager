(function () {
  if (!window.SWLayout.mount("reports")) return;
  const root = document.getElementById("page-content");
  const R = window.SWReports;
  const { esc, dateTime } = window.SWFmt;

  const GROUPS = [
    {
      title: "Portfolio reports",
      items: [
        { id: "holdings-statement", name: "Holdings statement", desc: "Open positions with quantity, cost, and status.", run: R.exportHoldingsStatement },
        { id: "portfolio-valuation", name: "Valuation", desc: "Current value of each holding against invested amount.", run: R.exportValuation },
        { id: "portfolio-pnl", name: "P&L", desc: "Unrealised profit and loss by position.", run: R.exportPnl },
      ],
    },
    {
      title: "Transaction reports",
      items: [
        { id: "trades", name: "Trades", desc: "Portal buys and sells recorded in the trade ledger.", run: (f) => R.exportTrades(f) },
        { id: "realised-gains", name: "Realised gains", desc: "Sell trades with proceeds and realised P&L.", run: (f) => R.exportRealisedGains(f) },
        { id: "charges", name: "Charges", desc: "Trade list noting charges are not stored.", run: R.exportCharges },
      ],
    },
    {
      title: "Tax packs",
      items: [
        { id: "capital-gains", name: "Capital gains", desc: "Realised gains from sells, ready for tax review.", run: (f) => R.exportCapitalGains(f) },
        { id: "dividend-summary", name: "Dividend summary", desc: "Dividend records when present.", run: R.exportDividends },
      ],
    },
  ];

  let selectedCols = [...R.HOLDING_COLUMNS];

  function render() {
    const stamps = R.loadExportStamps();
    root.innerHTML = `
      ${window.SWLayout.reportsTabsHtml("export")}
      ${GROUPS.map((g) => `
        <div class="flex flex-col gap-3">
          <h2 class="font-heading text-lg font-semibold">${esc(g.title)}</h2>
          <div class="grid grid-3">
            ${g.items.map((it) => `
              <div class="card">
                <div class="card-header"><div><div class="card-title">${esc(it.name)}</div><div class="card-sub">${esc(it.desc)}</div></div></div>
                <div class="card-body flex flex-col gap-3">
                  <div class="text-xs text-muted">Last generated: ${stamps[it.id] ? dateTime(stamps[it.id]) : "—"}</div>
                  <div class="flex gap-2">
                    ${["CSV", "XLSX", "PDF"].map((fmt) => `<button class="btn btn-outline btn-sm" data-exp="${esc(it.id)}" data-fmt="${fmt}">${fmt}</button>`).join("")}
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `).join("")}

      <div class="card">
        <div class="card-header"><div><div class="card-title">Custom Export</div><div class="card-sub">Choose format and columns</div></div></div>
        <div class="card-body flex flex-col gap-3">
          <div class="grid grid-3">
            <div class="field"><label class="label">From</label><input class="input" type="date" id="ce-from"/></div>
            <div class="field"><label class="label">To</label><input class="input" type="date" id="ce-to"/></div>
            <div class="field"><label class="label">Format</label><select class="select" id="ce-fmt"><option>CSV</option><option>XLSX</option><option>PDF</option></select></div>
          </div>
          <div class="flex flex-wrap gap-2">
            ${R.HOLDING_COLUMNS.map((c) => `<button class="chip ${selectedCols.includes(c) ? "active" : ""}" data-col="${c}">${c}</button>`).join("")}
          </div>
          <div><button class="btn btn-amber btn-sm" id="ce-go">Generate</button></div>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-exp]").forEach((b) => {
      b.onclick = async () => {
        const item = GROUPS.flatMap((g) => g.items).find((x) => x.id === b.dataset.exp);
        if (!item) return;
        try { await item.run(b.dataset.fmt); render(); }
        catch (err) { window.SWStore.toast(err.message, "error"); }
      };
    });
    root.querySelectorAll("[data-col]").forEach((b) => {
      b.onclick = () => {
        const c = b.dataset.col;
        selectedCols = selectedCols.includes(c) ? selectedCols.filter((x) => x !== c) : [...selectedCols, c];
        render();
      };
    });
    document.getElementById("ce-go").onclick = async () => {
      try {
        await R.exportCustom({ format: document.getElementById("ce-fmt").value, columns: selectedCols, from: document.getElementById("ce-from").value, to: document.getElementById("ce-to").value });
        render();
      } catch (err) { window.SWStore.toast(err.message, "error"); }
    };
  }
  render();
})();
