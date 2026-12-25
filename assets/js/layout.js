// Shared app shell: sidebar, header, auth guard, market status, global search, alerts bell, refresh
window.SWLayout = (function () {
  const ICONS = {
    logo: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5v4"/><rect x="7" y="9" width="4" height="6" rx="1"/><path d="M9 15v4"/><path d="M17 3v2"/><rect x="15" y="5" width="4" height="8" rx="1"/><path d="M17 13v8"/></svg>`,
    overview: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
    holdings: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>`,
    recommendations: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
    tradelab: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/></svg>`,
    watchlist: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`,
    reports: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 18v-2"/><path d="M12 18v-4"/><path d="M16 18v-6"/></svg>`,
    settings: `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
    bell: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
    search: `<svg class="search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    refresh: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
    sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
    moon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
    logout: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>`,
    menu: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/></svg>`,
  };

  function inPages() {
    return window.location.pathname.includes("/pages/");
  }

  function href(target) {
    if (target === "index.html") return inPages() ? "../index.html" : "./index.html";
    return inPages() ? `./${target}` : `./pages/${target}`;
  }

  const NAV = [
    { key: "overview", label: "Overview", file: "index.html", icon: ICONS.overview },
    { key: "holdings", label: "Holdings", file: "holdings.html", icon: ICONS.holdings },
    { key: "recommendations", label: "Recommendations", file: "recommendations.html", icon: ICONS.recommendations },
    { key: "trade-lab", label: "Trade Lab", file: "trade-lab.html", icon: ICONS.tradelab },
    { key: "watchlist", label: "Watchlist", file: "watchlist.html", icon: ICONS.watchlist },
    { key: "reports", label: "Reports", file: "reports.html", icon: ICONS.reports },
    { key: "settings", label: "Settings", file: "settings.html", icon: ICONS.settings },
  ];

  function requireAuth() {
    if (!window.SWStore.getToken()) {
      window.location.href = href("login.html");
      return false;
    }
    return true;
  }

  function mount(activeKey, opts = {}) {
    if (!requireAuth()) return false;
    const esc = window.SWFmt.esc;
    const ui = window.SWStore.getUI();
    const user = window.SWStore.getUser();
    const pageRoot = document.getElementById("page-content");
    if (!pageRoot) return true;

    const shell = document.createElement("div");
    shell.className = "app-shell";

    shell.innerHTML = `
      <aside class="sidebar ${ui.sidebarCollapsed ? "collapsed" : ""}" id="sw-sidebar">
        <a href="${href("index.html")}" class="sidebar-brand">
          <div class="brand-mark">${ICONS.logo}</div>
          <div class="brand-text">
            <p class="brand-title">Stock Watcher</p>
            <p class="brand-sub">Decision Support</p>
          </div>
        </a>
        <nav class="sidebar-nav">
          ${NAV.map((n) => `
            <a href="${href(n.file)}" class="nav-item ${activeKey === n.key ? "active" : ""}">
              ${n.icon}
              <span class="nav-label">${esc(n.label)}</span>
            </a>
          `).join("")}
        </nav>
        <div class="sidebar-footer">
          ${user ? `
            <div class="user-meta">
              <p class="name">${esc(user.name || "")}</p>
              <p class="email">${esc(user.email || "")}</p>
              <p class="role">${esc(user.role || "")}</p>
            </div>
          ` : ""}
          <button type="button" class="btn btn-ghost btn-sm w-full" id="sw-logout" style="justify-content:flex-start">
            ${ICONS.logout}
            <span class="logout-label">Log out</span>
          </button>
          <button type="button" class="btn btn-ghost btn-sm w-full" id="sw-collapse" title="Toggle sidebar">
            ${ui.sidebarCollapsed ? "»" : "«"}
          </button>
        </div>
      </aside>
      <div class="app-main-col">
        <header class="app-header">
          <div class="header-row">
            <button type="button" class="btn btn-ghost btn-icon mobile-menu-btn" id="sw-mobile-menu" aria-label="Menu">
              ${ICONS.menu}
            </button>
            <span class="market-pill" id="sw-market-pill" title="NSE market status">
              <span class="dot"></span>
              <span id="sw-market-label">NSE…</span>
            </span>
            <div class="global-search" id="sw-global-search">
              ${ICONS.search}
              <input type="text" id="sw-search-input" placeholder="Search watchlist…" autocomplete="off"/>
              <div class="dropdown-panel hidden" id="sw-search-results"></div>
            </div>
            <div class="bell-wrap">
              <button type="button" class="btn btn-ghost btn-icon" id="sw-bell-btn" aria-label="Alerts">
                ${ICONS.bell}
              </button>
              <span class="bell-count hidden" id="sw-bell-count">0</span>
              <div class="dropdown-panel hidden" id="sw-bell-dropdown"></div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="sw-refresh-btn">
              ${ICONS.refresh}
              <span>Refresh</span>
            </button>
            <button type="button" class="btn btn-ghost btn-icon" id="sw-theme-btn" aria-label="Toggle theme">
              ${window.SWStore.getTheme() === "dark" ? ICONS.sun : ICONS.moon}
            </button>
          </div>
          <div class="header-sub ${ui.lastRefreshed ? "" : "hidden"}" id="sw-last-refreshed">
            ${ui.lastRefreshed ? "Last updated " + new Date(ui.lastRefreshed).toLocaleString("en-IN") : ""}
          </div>
        </header>
        <main class="app-content" id="sw-main">
          <div class="page-wrap" id="sw-page-wrap"></div>
        </main>
      </div>
    `;

    const wrap = shell.querySelector("#sw-page-wrap");
    wrap.appendChild(pageRoot);
    document.body.innerHTML = "";
    document.body.appendChild(shell);

    // Wire events
    const sidebar = document.getElementById("sw-sidebar");
    document.getElementById("sw-collapse").onclick = () => {
      const collapsed = sidebar.classList.toggle("collapsed");
      window.SWStore.setUI({ sidebarCollapsed: collapsed });
      document.getElementById("sw-collapse").textContent = collapsed ? "»" : "«";
    };
    document.getElementById("sw-mobile-menu").onclick = () => {
      sidebar.classList.toggle("mobile-open");
    };
    document.getElementById("sw-logout").onclick = () => {
      window.SWStore.clearSession();
      window.location.href = href("login.html");
    };
    document.getElementById("sw-theme-btn").onclick = () => {
      window.SWStore.toggleTheme();
      document.getElementById("sw-theme-btn").innerHTML =
        window.SWStore.getTheme() === "dark" ? ICONS.sun : ICONS.moon;
    };
    document.getElementById("sw-refresh-btn").onclick = async () => {
      const btn = document.getElementById("sw-refresh-btn");
      btn.disabled = true;
      btn.querySelector("span").textContent = "Refreshing…";
      try {
        await window.SWApi.post("/prices/refresh");
        await window.SWApi.post("/recommendations/refresh").catch(() => {});
        const now = new Date().toISOString();
        window.SWStore.setUI({ lastRefreshed: now });
        const sub = document.getElementById("sw-last-refreshed");
        sub.textContent = "Last updated " + new Date(now).toLocaleString("en-IN");
        sub.classList.remove("hidden");
        window.SWStore.toast("Prices & recommendations refreshed", "success");
        window.dispatchEvent(new CustomEvent("sw:refresh"));
        if (typeof opts.onRefresh === "function") opts.onRefresh();
      } catch (err) {
        window.SWStore.toast(err.message || "Refresh failed", "error");
      } finally {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Refresh";
      }
    };

    // Market status polling
    async function loadMarket() {
      try {
        const m = await window.SWApi.get("/market/status");
        const state = String(m?.state || "UNKNOWN").toUpperCase();
        const pill = document.getElementById("sw-market-pill");
        const label = document.getElementById("sw-market-label");
        pill.className = "market-pill" + (state === "OPEN" ? " open" : "");
        pill.title = m?.message || "NSE market status";
        label.textContent =
          state === "OPEN" ? "NSE Open" : state === "CLOSED" ? "NSE Closed" : m?.raw_status || "NSE —";
      } catch {
        document.getElementById("sw-market-label").textContent = "NSE —";
      }
    }
    loadMarket();
    setInterval(loadMarket, 60000);

    // Alerts bell
    const bellBtn = document.getElementById("sw-bell-btn");
    const bellCount = document.getElementById("sw-bell-count");
    const bellDrop = document.getElementById("sw-bell-dropdown");

    async function loadAlerts() {
      try {
        const alerts = await window.SWApi.get("/watchlist/alerts/triggered");
        const rows = Array.isArray(alerts) ? alerts : alerts?.alerts || [];
        if (rows.length > 0) {
          bellCount.textContent = String(rows.length);
          bellCount.classList.remove("hidden");
          bellDrop.innerHTML = rows.map((a) => `
            <div class="dropdown-item" data-bucket="${esc(a.watchlist_id || "")}" data-ticker="${esc(a.ticker || "")}">
              <div class="min-w-0">
                <p class="font-semibold text-xs">${esc(a.ticker || "—")} <span class="badge ${a.side === "SELL" ? "badge-sell" : "badge-acc"}">${esc(a.side || "")}</span></p>
                <p class="text-xs text-muted truncate">${esc(a.watchlist_name || "")} · Alert ${window.SWFmt.inr(a.price)}</p>
              </div>
              <span class="tabular text-xs font-semibold">${window.SWFmt.inr(a.ltp)}</span>
            </div>
          `).join("");
          bellDrop.querySelectorAll(".dropdown-item").forEach((el) => {
            el.onclick = () => {
              const b = el.getAttribute("data-bucket");
              const t = el.getAttribute("data-ticker");
              window.location.href = href(`watchlist.html?bucket=${encodeURIComponent(b)}&ticker=${encodeURIComponent(t)}&filter=triggered`);
            };
          });
        } else {
          bellCount.classList.add("hidden");
          bellDrop.innerHTML = `<p class="text-xs text-muted p-4 text-center">No triggered alerts</p>`;
        }
      } catch {
        bellCount.classList.add("hidden");
        bellDrop.innerHTML = `<p class="text-xs text-muted p-4 text-center">Unable to load alerts</p>`;
      }
    }
    loadAlerts();
    bellBtn.onclick = (e) => {
      e.stopPropagation();
      bellDrop.classList.toggle("hidden");
      document.getElementById("sw-search-results").classList.add("hidden");
      loadAlerts();
    };

    // Global watchlist search
    const sInput = document.getElementById("sw-search-input");
    const sDrop = document.getElementById("sw-search-results");
    let sTimer = null;
    sInput.oninput = () => {
      clearTimeout(sTimer);
      const q = sInput.value.trim();
      if (!q) { sDrop.classList.add("hidden"); return; }
      sTimer = setTimeout(async () => {
        try {
          const hits = await window.SWApi.get(`/watchlist/search?q=${encodeURIComponent(q)}`);
          const rows = Array.isArray(hits) ? hits : hits?.results || [];
          if (!rows.length) {
            sDrop.innerHTML = `<p class="text-xs text-muted p-4 text-center">No matches in watchlists</p>`;
          } else {
            sDrop.innerHTML = rows.slice(0, 12).map((r) => `
              <div class="dropdown-item" data-bucket="${esc(r.watchlist_id || "")}" data-ticker="${esc(r.ticker || "")}">
                <div class="min-w-0">
                  <p class="font-semibold text-xs">${esc(r.ticker)}</p>
                  <p class="text-xs text-muted truncate">${esc(r.company_name || "")} · ${esc(r.watchlist_name || "")}</p>
                </div>
                <span class="tabular text-xs">${window.SWFmt.inr(r.ltp)}</span>
              </div>
            `).join("");
            sDrop.querySelectorAll(".dropdown-item").forEach((el) => {
              el.onclick = () => {
                window.location.href = href(`watchlist.html?bucket=${encodeURIComponent(el.dataset.bucket)}&ticker=${encodeURIComponent(el.dataset.ticker)}`);
              };
            });
          }
          sDrop.classList.remove("hidden");
        } catch {
          sDrop.classList.add("hidden");
        }
      }, 220);
    };

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".bell-wrap")) bellDrop.classList.add("hidden");
      if (!e.target.closest(".global-search")) sDrop.classList.add("hidden");
    });

    return true;
  }

  function reportsTabsHtml(active) {
    const tabs = [
      { id: "overview", label: "Overview", file: "reports.html" },
      { id: "import", label: "Import", file: "reports-import.html" },
      { id: "export", label: "Export", file: "reports-export.html" },
      { id: "history", label: "History", file: "reports-history.html" },
    ];
    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Reports & Data</h1>
          <p class="page-sub">Portfolio snapshots, NSE master sync, CSV/Excel imports, and exports</p>
        </div>
      </div>
      <div class="tabs">
        ${tabs.map((t) => `<a href="${href(t.file)}" class="tab-btn ${active === t.id ? "active" : ""}">${t.label}</a>`).join("")}
      </div>
    `;
  }

  return { mount, href, inPages, reportsTabsHtml, ICONS };
})();
