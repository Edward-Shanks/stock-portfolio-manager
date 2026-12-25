(function () {
  if (!window.SWLayout.mount("reports")) return;
  const root = document.getElementById("page-content");
  const { esc, dateTime } = window.SWFmt;
  let filter = "all";
  let query = "";

  function render() {
    const rows = window.SWReports.loadActivity().filter((r) => {
      if (filter !== "all" && r.kind !== filter) return false;
      if (query && !String(r.name || "").toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });

    root.innerHTML = `
      ${window.SWLayout.reportsTabsHtml("history")}
      <div class="card"><div class="card-body flex flex-wrap gap-2 items-center">
        ${["all", "import", "export", "error", "sync"].map((id) => `<button class="chip ${filter === id ? "active" : ""}" data-f="${id}">${id[0].toUpperCase() + id.slice(1)}</button>`).join("")}
        <input class="input input-sm" id="hq" placeholder="Search file or report…" value="${esc(query)}" style="max-width:240px;margin-left:auto"/>
      </div></div>
      <div class="card"><div class="table-wrap"><table class="data-table">
        <thead><tr><th>When</th><th>Kind</th><th>Name</th><th class="num">Records</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>
          ${rows.length ? rows.map((r) => `<tr>
            <td class="text-xs">${dateTime(r.at)}</td>
            <td><span class="badge badge-muted">${esc(r.kind)}</span></td>
            <td>${esc(r.name)}</td>
            <td class="num">${r.records ?? "—"}</td>
            <td><span class="badge ${r.status === "success" ? "badge-acc" : r.status === "failed" ? "badge-sell" : "badge-watch"}">${esc(r.status)}</span></td>
            <td class="text-xs text-muted">${esc(r.detail || "—")}</td>
          </tr>`).join("") : `<tr><td colspan="6" class="text-center text-muted" style="padding:28px">No matching history entries.</td></tr>`}
        </tbody>
      </table></div></div>
    `;

    root.querySelectorAll("[data-f]").forEach((b) => { b.onclick = () => { filter = b.dataset.f; render(); }; });
    document.getElementById("hq").oninput = (e) => { query = e.target.value; render(); const el = document.getElementById("hq"); el.focus(); el.setSelectionRange(query.length, query.length); };
  }
  render();
})();
