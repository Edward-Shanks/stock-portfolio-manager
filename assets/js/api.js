// Browser-side SWApi router replacing Python FastAPI network calls.
// Every existing page controller continues calling SWApi.get/post/patch/del/upload,
// which now executes directly against IndexedDB and JavaScript service modules.
window.SWApi = (function () {
  function parseUrl(rawPath) {
    const [pathPart, qs] = String(rawPath || "").split("?");
    const path = pathPart.replace(/\/+$/, "") || "/";
    const query = new URLSearchParams(qs || "");
    return { path, query };
  }

  async function ctx() {
    const user = await window.SWAuth.getCurrentUser();
    const pf = user ? await window.SWAuth.ensureWorkspace(user) : null;
    return { user, userId: user ? user.id : null, portfolioId: pf ? pf.id : null };
  }

  async function dispatch(method, rawPath, body, file) {
    const { path, query } = parseUrl(rawPath);
    const M = String(method || "GET").toUpperCase();

    // --- Health & Market ---
    if (path === "/health") return { status: "ok", mode: "browser-static" };
    if (path === "/market/status") return window.SWPricing.getMarketStatus();

    // --- Auth / Local Profiles ---
    if (M === "POST" && path === "/auth/login") return window.SWAuth.login(body || {});
    if (M === "POST" && path === "/auth/register") return window.SWAuth.register(body || {});
    if (M === "GET" && path === "/auth/me") {
      const { user } = await ctx();
      if (!user) throw new Error("Not signed in");
      return { id: user.id, email: user.email, name: user.name, role: user.role, is_active: true };
    }
    if (M === "GET" && path === "/auth/users") return window.SWAuth.listUsers();
    if (M === "POST" && path === "/auth/users") return window.SWAuth.createUser(body || {});
    let m;
    if ((m = path.match(/^\/auth\/users\/([^/]+)$/))) {
      const uid = decodeURIComponent(m[1]);
      if (M === "PATCH") return window.SWAuth.updateUser(uid, body || {});
      if (M === "DELETE") return window.SWAuth.deleteUser(uid);
    }

    // --- Users YAML Config ---
    if (path === "/auth/users/config/status") return { ok: true, mode: "browser-yaml" };
    if (M === "GET" && path === "/auth/users/config/export") return window.SWYaml.exportYaml();
    if (M === "POST" && path === "/auth/users/config/sync") {
      throw new Error("On GitHub Pages, upload a YAML file directly using 'Upload YAML' or export your current workspace.");
    }
    if (M === "POST" && path === "/auth/users/config/sync/upload") {
      const text = file ? await file.text() : String(body || "");
      return window.SWYaml.commitImport(text);
    }

    const { userId, portfolioId } = await ctx();
    if (!userId || !portfolioId) throw new Error("No active local profile.");

    // --- Settings & Reports ---
    if (path === "/settings") {
      if (M === "GET") return (await window.SWDB.get("settings", userId)) || { id: userId };
      if (M === "PATCH") {
        const cur = (await window.SWDB.get("settings", userId)) || { id: userId };
        const next = Object.assign({}, cur, body || {}, { updated_at: window.SWDB.nowIso() });
        await window.SWDB.put("settings", next);
        return next;
      }
    }
    if (M === "GET" && path === "/reports") return window.SWReportsSvc.getReportsBundle(portfolioId, userId);

    // --- Portfolio & Calculators ---
    if (M === "GET" && path === "/portfolio/summary") return window.SWPortfolio.summary(portfolioId, userId);
    if (M === "DELETE" && path === "/portfolio/data") return window.SWPortfolio.deleteScope(portfolioId, userId, "all");
    if ((m = path.match(/^\/portfolio\/data\/(holdings|watchlists|recommendations)$/))) {
      return window.SWPortfolio.deleteScope(portfolioId, userId, m[1]);
    }
    if (M === "POST" && path === "/calculate/buy") return window.SWCalc.calculateBuy(body || {});
    if (M === "POST" && path === "/calculate/sell") return window.SWCalc.calculateSell(body || {});

    // --- Prices & Recommendations ---
    if (M === "POST" && path === "/prices/refresh") return window.SWPortfolio.refreshPricesAndRecs(portfolioId, userId, true);
    if ((m = path.match(/^\/prices\/([^/]+)$/))) {
      return (await window.SWPricing.getQuote(decodeURIComponent(m[1]), query.get("exchange") || "NSE")) || { ltp: null };
    }
    if (M === "GET" && path === "/recommendations") return window.SWPortfolio.getRecommendations(portfolioId);
    if (M === "POST" && path === "/recommendations/refresh") return window.SWPortfolio.refreshPricesAndRecs(portfolioId, userId, false);

    // --- Holdings & Trades ---
    if (path === "/holdings") {
      if (M === "GET") return window.SWHoldings.list(portfolioId);
      if (M === "POST") return window.SWHoldings.add(portfolioId, userId, body || {});
    }
    if ((m = path.match(/^\/holdings\/([^/]+)\/sell$/)) && M === "POST") {
      return window.SWHoldings.sell(portfolioId, userId, decodeURIComponent(m[1]), body || {});
    }
    if ((m = path.match(/^\/holdings\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === "GET") return window.SWHoldings.get(id);
      if (M === "PATCH") return window.SWHoldings.update(id, userId, body || {});
      if (M === "DELETE") return window.SWHoldings.remove(id);
    }
    if (M === "GET" && path === "/trades") return window.SWTrades.list(portfolioId, Number(query.get("limit")) || 500);

    // --- Imports ---
    if (M === "GET" && path === "/import/master/status") return window.SWReportsSvc.getMasterStatus();
    if (M === "POST" && path === "/import/master/sync-local") {
      const base = (window.SW_CONFIG && window.SW_CONFIG.BASE_PATH) || "";
      const res = await fetch(`${base}/assets/samples/nse-master-sample.csv`);
      if (!res.ok) throw new Error("Sample NSE master CSV not found.");
      return window.SWReportsSvc.importMasterCsvText(await res.text(), "nse-master-sample.csv");
    }
    if (M === "POST" && path === "/import/master/sync") {
      throw new Error("Azure Blob sync requires the Python backend. Use 'Upload CSV' or 'Sync Local' in GitHub Pages mode.");
    }
    if (M === "POST" && path === "/import/master") {
      if (!file) throw new Error("No CSV file provided.");
      return window.SWReportsSvc.importMasterCsvText(await file.text(), file.name);
    }
    if (M === "POST" && path === "/import/holdings/preview") return window.SWHoldings.previewImport(portfolioId, file);
    if (M === "POST" && path === "/import/holdings") return window.SWHoldings.commitImport(portfolioId, userId, file);
    if (M === "POST" && path === "/import/watchlist/preview") return window.SWWatchlist.previewImport(portfolioId, file);
    if (M === "POST" && path === "/import/watchlist") return window.SWWatchlist.commitImport(portfolioId, file);

    // --- Broker Trades ---
    if (M === "POST" && path === "/broker-trades/preview") return window.SWBrokerTrades.preview(portfolioId, file);
    if (M === "POST" && path === "/broker-trades/commit-upload") return window.SWBrokerTrades.commitUpload(portfolioId, file);
    if (M === "GET" && path === "/broker-trades/instruments") return window.SWBrokerTrades.listInstruments(portfolioId);
    if ((m = path.match(/^\/broker-trades\/instruments\/([^/]+)$/))) {
      return window.SWBrokerTrades.getInstrument(portfolioId, decodeURIComponent(m[1]));
    }
    if (M === "GET" && path === "/broker-trades/imports") return window.SWDB.getByIndex("broker_trade_imports", "portfolio_id", portfolioId);

    // --- Watchlist ---
    if (path === "/watchlist") {
      if (M === "GET") return window.SWWatchlist.listBuckets(portfolioId);
      if (M === "POST") return window.SWWatchlist.createBucket(portfolioId, body?.name);
    }
    if (M === "POST" && path === "/watchlist/bulk-add") return window.SWWatchlist.bulkAdd(portfolioId, body?.tickers || []);
    if (M === "GET" && path === "/watchlist/search") return window.SWWatchlist.search(portfolioId, query.get("q") || "");
    if (M === "GET" && path === "/watchlist/alerts/triggered") return window.SWWatchlist.triggeredAlerts(portfolioId);
    if ((m = path.match(/^\/watchlist\/items\/([^/]+)\/alerts$/)) && M === "POST") {
      return window.SWWatchlist.addAlert(decodeURIComponent(m[1]), body || {});
    }
    if ((m = path.match(/^\/watchlist\/items\/([^/]+)$/))) {
      if (M === "DELETE") return window.SWWatchlist.removeItem(decodeURIComponent(m[1]));
    }
    if ((m = path.match(/^\/watchlist\/alerts\/([^/]+)$/))) {
      if (M === "DELETE") return window.SWWatchlist.deleteAlert(decodeURIComponent(m[1]));
    }
    if ((m = path.match(/^\/watchlist\/([^/]+)\/items$/)) && M === "POST") {
      return window.SWWatchlist.addItem(decodeURIComponent(m[1]), body || {});
    }
    if ((m = path.match(/^\/watchlist\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === "GET") return window.SWWatchlist.getBucket(id);
      if (M === "PATCH") return window.SWWatchlist.renameBucket(id, body?.name);
      if (M === "DELETE") return window.SWWatchlist.deleteBucket(id);
    }

    // --- Research ---
    if (M === "POST" && path === "/research/screen") return window.SWResearch.screen(body || {});
    if (M === "POST" && path === "/research/swing") return window.SWResearch.swing(body || {});
    if ((m = path.match(/^\/research\/analyst\/([^/]+)$/))) {
      return window.SWResearch.analyst(decodeURIComponent(m[1]), query.get("exchange") || "NSE");
    }

    throw new Error(`Endpoint not available in static GitHub Pages mode: ${M} ${path}`);
  }

  return {
    getApiBase: () => "",
    get: (path) => dispatch("GET", path),
    post: (path, body) => dispatch("POST", path, body),
    patch: (path, body) => dispatch("PATCH", path, body),
    del: (path) => dispatch("DELETE", path),
    upload: (path, file, extra) => dispatch("POST", path, extra || {}, file),
  };
})();
