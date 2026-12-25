(function () {
  if (!window.SWLayout.mount("settings")) return;
  const root = document.getElementById("page-content");
  const { esc } = window.SWFmt;
  const user = window.SWStore.getUser();
  const isAdmin = user && user.role === "admin";
  let settings = {};
  let users = [];
  let editingId = null;

  function render() {
    const f = (k, label, type = "number") => `
      <div class="field"><label class="label">${label}</label><input class="input" data-sf="${k}" type="${type}" value="${esc(settings[k] ?? "")}"/></div>
    `;
    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">Settings</h1>
          <p class="page-sub">Defaults for targets, cache TTL, theme, cash balance, and admin controls</p>
        </div>
      </div>
      <div class="grid ${isAdmin ? "grid-2" : ""}">
        <div class="card">
          <div class="card-header"><div class="card-title">Recommendation Defaults</div></div>
          <div class="card-body grid grid-2">
            ${f("target_gain_pct", "Default Target %")}
            ${f("stop_loss_pct", "Stop Loss %")}
            ${f("dip_threshold_pct", "Dip Threshold %")}
            ${f("watch_band_pct", "Watch Band %")}
            ${f("cache_ttl_seconds", "LTP Cache TTL (s)")}
            ${f("decimal_precision", "Decimal Precision")}
            ${f("cash_balance", "Cash Balance (₹)")}
            ${f("default_exchange", "Default Exchange", "text")}
            ${f("currency", "Currency", "text")}
            ${f("theme", "Theme (dark/light)", "text")}
            <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" id="st-save">Save Settings</button></div>
          </div>
        </div>

        ${isAdmin ? `
          <div class="card">
            <div class="card-header"><div class="card-title">Users Management</div></div>
            <div class="card-body flex flex-col gap-3">
              <div class="flex flex-col gap-2">
                ${users.map((u) => `
                  <div class="mover-row">
                    <div class="min-w-0"><p class="font-semibold text-sm truncate">${esc(u.name)}</p><p class="text-xs text-muted truncate">${esc(u.email)} · ${esc(u.role)}</p></div>
                    <div class="flex gap-1">
                      <button class="btn btn-ghost btn-sm" data-eu="${esc(u.id)}">Edit</button>
                      <button class="btn btn-ghost btn-sm text-loss" data-du="${esc(u.id)}" ${u.id === user.id ? "disabled" : ""}>Del</button>
                    </div>
                  </div>
                `).join("")}
              </div>
              <div class="grid grid-2" style="border-top:1px solid var(--border);padding-top:12px">
                <div class="field"><label class="label">Name</label><input class="input input-sm" id="u-name"/></div>
                <div class="field"><label class="label">Email</label><input class="input input-sm" id="u-email" type="email"/></div>
                <div class="field"><label class="label">Password</label><input class="input input-sm" id="u-pass" type="password" placeholder="${editingId ? "Leave blank to keep" : "Min 6 chars"}"/></div>
                <div class="field"><label class="label">Role</label><select class="select input-sm" id="u-role"><option value="user">user</option><option value="admin">admin</option></select></div>
                <div class="flex gap-2" style="grid-column:1/-1">
                  <button class="btn btn-primary btn-sm" id="u-save">${editingId ? "Update User" : "Create User"}</button>
                  ${editingId ? `<button class="btn btn-outline btn-sm" id="u-cancel">Cancel</button>` : ""}
                </div>
              </div>
            </div>
          </div>
        ` : ""}
      </div>

      ${isAdmin ? `
        <div class="card">
          <div class="card-header"><div><div class="card-title">Backup, Restore &amp; YAML Config</div><div class="card-sub">Data is stored locally in this browser's IndexedDB. Export regularly to back up across devices.</div></div></div>
          <div class="card-body flex flex-wrap gap-2">
            <button class="btn btn-outline btn-sm" id="yaml-sync">YAML Help</button>
            <button class="btn btn-outline btn-sm" id="yaml-export">Export users.yaml</button>
            <label class="btn btn-outline btn-sm" style="cursor:pointer">Upload YAML<input type="file" id="yaml-upload" accept=".yaml,.yml" hidden/></label>
            <button class="btn btn-primary btn-sm" id="json-backup">Full JSON Backup</button>
            <label class="btn btn-outline btn-sm" style="cursor:pointer">Restore JSON<input type="file" id="json-restore" accept=".json" hidden/></label>
          </div>
        </div>
      ` : ""}

      <div class="card border-loss">
        <div class="card-header"><div class="card-title text-loss">Danger Zone</div></div>
        <div class="card-body grid grid-3">
          ${[
            ["holdings", "Delete Holdings", "Removes all holdings and linked recommendations."],
            ["watchlists", "Delete Watchlists", "Removes all buckets and stocks."],
            ["recommendations", "Delete Recommendations", "Clears recommendation statuses only."],
          ].map(([scope, title, desc]) => `
            <div class="metric-box flex flex-col gap-2">
              <div class="font-semibold text-sm">${title}</div>
              <div class="text-xs text-muted">${desc}</div>
              <input class="input input-sm" placeholder="Type DELETE" data-conf="${scope}"/>
              <button class="btn btn-destructive btn-sm" data-danger="${scope}">${title}</button>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    document.getElementById("st-save").onclick = async () => {
      const payload = {};
      root.querySelectorAll("[data-sf]").forEach((el) => {
        payload[el.dataset.sf] = el.type === "number" ? Number(el.value) : el.value;
      });
      try {
        settings = await window.SWApi.patch("/settings", payload);
        if (payload.theme === "dark" || payload.theme === "light") window.SWStore.applyTheme(payload.theme);
        window.SWStore.toast("Settings saved", "success");
      } catch (err) { window.SWStore.toast(err.message, "error"); }
    };

    if (isAdmin) {
      root.querySelectorAll("[data-eu]").forEach((b) => {
        b.onclick = () => {
          const u = users.find((x) => x.id === b.dataset.eu);
          if (!u) return;
          editingId = u.id; render();
          document.getElementById("u-name").value = u.name;
          document.getElementById("u-email").value = u.email;
          document.getElementById("u-role").value = u.role;
        };
      });
      const cancel = document.getElementById("u-cancel");
      if (cancel) cancel.onclick = () => { editingId = null; render(); };
      document.getElementById("u-save").onclick = async () => {
        const body = { name: document.getElementById("u-name").value.trim(), email: document.getElementById("u-email").value.trim(), role: document.getElementById("u-role").value };
        const pw = document.getElementById("u-pass").value.trim();
        if (pw) body.password = pw;
        try {
          if (editingId) await window.SWApi.patch(`/auth/users/${encodeURIComponent(editingId)}`, body);
          else await window.SWApi.post("/auth/users", body);
          editingId = null;
          users = await window.SWApi.get("/auth/users");
          window.SWStore.toast("User saved", "success");
          render();
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
      root.querySelectorAll("[data-du]").forEach((b) => {
        b.onclick = async () => {
          if (!confirm("Delete this user?")) return;
          try { await window.SWApi.del(`/auth/users/${encodeURIComponent(b.dataset.du)}`); users = await window.SWApi.get("/auth/users"); window.SWStore.toast("User deleted", "success"); render(); }
          catch (err) { window.SWStore.toast(err.message, "error"); }
        };
      });
      document.getElementById("yaml-sync").onclick = async () => {
        window.SWStore.toast("In GitHub Pages mode, use 'Upload YAML' to import a saved users.yaml file.", "info");
      };
      document.getElementById("yaml-export").onclick = async () => {
        try {
          const yamlText = await window.SWYaml.exportYaml();
          const blob = new Blob([yamlText], { type: "text/yaml" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a"); a.href = url; a.download = "stock-watcher-users.yaml"; a.click(); URL.revokeObjectURL(url);
          window.SWStore.toast("YAML exported (passwords/PINs excluded)", "success");
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
      document.getElementById("yaml-upload").onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const text = await file.text();
          const prev = await window.SWYaml.previewImport(text);
          if (!prev.valid) throw new Error(prev.errors.join("; "));
          const ok = confirm(`Import ${prev.summary.users_total} profile(s) (${prev.summary.users_new} new, ${prev.summary.users_duplicate} existing), ${prev.summary.holdings} holding(s), ${prev.summary.watchlists} watchlist(s)?`);
          if (!ok) return;
          const res = await window.SWYaml.commitImport(text);
          users = await window.SWApi.get("/auth/users");
          window.SWStore.toast(`Imported: ${res.users_synced} profile(s), ${res.holdings_added} holding(s), ${res.watchlist_items_added} watchlist item(s)`, "success");
          render();
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
      document.getElementById("json-backup").onclick = async () => {
        try { await window.SWStorage.downloadFullBackup(); window.SWStore.toast("Full JSON backup downloaded", "success"); }
        catch (err) { window.SWStore.toast(err.message, "error"); }
      };
      document.getElementById("json-restore").onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (!confirm("Restore full backup? Existing local data will be replaced.")) return;
        try { await window.SWStorage.restoreFullBackup(file); window.SWStore.toast("Backup restored — reloading…", "success"); setTimeout(() => location.reload(), 600); }
        catch (err) { window.SWStore.toast(err.message, "error"); }
      };
    }

    root.querySelectorAll("[data-danger]").forEach((b) => {
      b.onclick = async () => {
        const scope = b.dataset.danger;
        const val = root.querySelector(`[data-conf="${scope}"]`).value.trim();
        if (val !== "DELETE") return window.SWStore.toast("Type DELETE to confirm", "error");
        try {
          await window.SWApi.del(`/portfolio/data/${scope}`);
          window.SWStore.toast(`Deleted ${scope}`, "success");
          root.querySelector(`[data-conf="${scope}"]`).value = "";
        } catch (err) { window.SWStore.toast(err.message, "error"); }
      };
    });
  }

  async function load() {
    try {
      settings = (await window.SWApi.get("/settings")) || {};
      if (isAdmin) users = (await window.SWApi.get("/auth/users").catch(() => [])) || [];
      render();
    } catch (err) {
      root.innerHTML = `<div class="card border-loss"><div class="card-body text-loss">${esc(err.message)}</div></div>`;
    }
  }
  load();
})();
