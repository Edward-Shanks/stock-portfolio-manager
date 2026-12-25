// Zero-dependency YAML serializer & parser for Stock Watcher user/portfolio/watchlist backup & restore.
// Never writes passwords, PIN hashes, or JWT secrets into YAML exports.
window.SWYaml = (function () {
  function scalar(v) {
    if (v === null || v === undefined) return "null";
    if (typeof v === "boolean" || typeof v === "number") return String(v);
    const s = String(v);
    if (s === "" || /[:#\[\]{},&*!|>'"%@`]|^\s|\s$|^(true|false|null|yes|no)$/i.test(s)) {
      return JSON.stringify(s);
    }
    return s;
  }

  function dump(obj, indent = 0) {
    const pad = "  ".repeat(indent);
    if (obj === null || obj === undefined) return "null";
    if (typeof obj !== "object") return scalar(obj);
    if (Array.isArray(obj)) {
      if (!obj.length) return "[]";
      return obj.map((item) => {
        if (item !== null && typeof item === "object" && !Array.isArray(item)) {
          const entries = Object.entries(item);
          if (!entries.length) return `${pad}- {}`;
          const [firstK, firstV] = entries[0];
          const firstStr = (firstV !== null && typeof firstV === "object")
            ? `${pad}- ${firstK}:\n${dump(firstV, indent + 2)}`
            : `${pad}- ${firstK}: ${scalar(firstV)}`;
          const rest = entries.slice(1).map(([k, v]) => {
            if (v !== null && typeof v === "object") {
              if (Array.isArray(v) && !v.length) return `${pad}  ${k}: []`;
              return `${pad}  ${k}:\n${dump(v, indent + 2)}`;
            }
            return `${pad}  ${k}: ${scalar(v)}`;
          });
          return [firstStr, ...rest].join("\n");
        }
        return `${pad}- ${scalar(item)}`;
      }).join("\n");
    }
    const entries = Object.entries(obj);
    if (!entries.length) return "{}";
    return entries.map(([k, v]) => {
      if (v !== null && typeof v === "object") {
        if (Array.isArray(v) && !v.length) return `${pad}${k}: []`;
        if (!Array.isArray(v) && !Object.keys(v).length) return `${pad}${k}: {}`;
        return `${pad}${k}:\n${dump(v, indent + 1)}`;
      }
      return `${pad}${k}: ${scalar(v)}`;
    }).join("\n");
  }

  function parseScalar(raw) {
    const s = raw.trim();
    if (s === "" || s === "null" || s === "~") return null;
    if (s === "true") return true;
    if (s === "false") return false;
    if (s === "[]") return [];
    if (s === "{}") return {};
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      try { return s.startsWith('"') ? JSON.parse(s) : s.slice(1, -1); } catch { return s.slice(1, -1); }
    }
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    return s;
  }

  // Indentation-based YAML parser supporting nested maps, lists, list-of-maps, scalars
  function parse(text) {
    // Prefer js-yaml CDN if loaded
    if (window.jsyaml && typeof window.jsyaml.load === "function") {
      return window.jsyaml.load(text);
    }
    const lines = String(text || "")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .filter((l) => l.trim() !== "" && !l.trim().startsWith("#"))
      .map((l) => ({ indent: l.match(/^ */)[0].length, text: l.trim() }));

    let i = 0;
    function parseBlock(minIndent) {
      if (i >= lines.length) return null;
      const isArray = lines[i].text.startsWith("- ");
      if (isArray) {
        const arr = [];
        while (i < lines.length && lines[i].indent >= minIndent && lines[i].text.startsWith("- ")) {
          const itemIndent = lines[i].indent;
          const rest = lines[i].text.slice(2).trim();
          i++;
          if (rest.includes(": ") || rest.endsWith(":")) {
            const ci = rest.indexOf(":");
            const k = rest.slice(0, ci).trim();
            const vRaw = rest.slice(ci + 1).trim();
            const obj = {};
            if (vRaw === "") obj[k] = i < lines.length && lines[i].indent > itemIndent ? parseBlock(itemIndent + 1) : null;
            else obj[k] = parseScalar(vRaw);
            while (i < lines.length && lines[i].indent > itemIndent) {
              const ln = lines[i].text;
              const ci2 = ln.indexOf(":");
              if (ci2 === -1) { i++; continue; }
              const k2 = ln.slice(0, ci2).trim();
              const v2 = ln.slice(ci2 + 1).trim();
              const curInd = lines[i].indent;
              i++;
              if (v2 === "") obj[k2] = i < lines.length && lines[i].indent > curInd ? parseBlock(curInd + 1) : [];
              else obj[k2] = parseScalar(v2);
            }
            arr.push(obj);
          } else {
            arr.push(parseScalar(rest));
          }
        }
        return arr;
      }
      const obj = {};
      while (i < lines.length && lines[i].indent >= minIndent) {
        if (lines[i].text.startsWith("- ")) break;
        const ci = lines[i].text.indexOf(":");
        if (ci === -1) { i++; continue; }
        const k = lines[i].text.slice(0, ci).trim();
        const vRaw = lines[i].text.slice(ci + 1).trim();
        const curInd = lines[i].indent;
        i++;
        if (vRaw === "") obj[k] = i < lines.length && lines[i].indent > curInd ? parseBlock(curInd + 1) : {};
        else obj[k] = parseScalar(vRaw);
      }
      return obj;
    }
    return parseBlock(0);
  }

  async function buildExportPayload(onlyUserId = null) {
    const allUsers = await window.SWDB.getAll("users");
    const users = onlyUserId ? allUsers.filter((u) => u.id === onlyUserId) : allUsers;
    const result = [];
    for (const u of users) {
      const pf = await window.SWDB.getOneByIndex("portfolios", "user_id", u.id);
      const settings = await window.SWDB.get("settings", u.id);
      const holdings = pf ? await window.SWDB.getByIndex("holdings", "portfolio_id", pf.id) : [];
      const wls = pf ? await window.SWDB.getByIndex("watchlists", "portfolio_id", pf.id) : [];
      const wlExport = [];
      for (const w of wls) {
        const items = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", w.id);
        wlExport.push({
          name: w.name,
          stocks: items.map((it) => ({ ticker: it.ticker, exchange: it.exchange || "NSE", isin: it.isin || null })),
        });
      }
      result.push({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role || "user",
        settings: settings ? {
          target_gain_pct: settings.target_gain_pct,
          stop_loss_pct: settings.stop_loss_pct,
          dip_threshold_pct: settings.dip_threshold_pct,
          watch_band_pct: settings.watch_band_pct,
          cache_ttl_seconds: settings.cache_ttl_seconds,
          theme: settings.theme,
          currency: settings.currency,
          decimal_precision: settings.decimal_precision,
          default_exchange: settings.default_exchange,
        } : {},
        portfolio: {
          cash_balance: settings ? Number(settings.cash_balance || 0) : Number(pf?.cash || 0),
          holdings: holdings.map((h) => ({
            ticker: h.ticker,
            exchange: h.exchange || "NSE",
            isin: h.isin || null,
            quantity: Number(h.quantity),
            avg_buy_price: Number(h.avg_buy_price),
            sector: h.sector || null,
            notes: h.notes || null,
          })),
          watchlists: wlExport,
        },
      });
    }
    return {
      version: 1,
      application: "stock-watcher",
      exported_at: window.SWDB.nowIso(),
      note: "Passwords, PIN hashes, and secrets are intentionally excluded.",
      users: result,
    };
  }

  async function exportYaml(onlyUserId = null) {
    const payload = await buildExportPayload(onlyUserId);
    return dump(payload);
  }

  function validatePayload(parsed) {
    const errors = [];
    if (!parsed || typeof parsed !== "object") return { valid: false, errors: ["YAML must be an object."] };
    if (!Array.isArray(parsed.users)) errors.push("Missing 'users' list.");
    else {
      parsed.users.forEach((u, idx) => {
        if (!u || !u.email) errors.push(`User #${idx + 1}: missing 'email'.`);
        if (!u || !u.name) errors.push(`User #${idx + 1}: missing 'name'.`);
      });
    }
    return { valid: errors.length === 0, errors };
  }

  async function previewImport(yamlText) {
    const parsed = parse(yamlText);
    const val = validatePayload(parsed);
    if (!val.valid) return { valid: false, errors: val.errors, summary: null, parsed: null };
    const existingUsers = await window.SWDB.getAll("users");
    const existingEmails = new Set(existingUsers.map((u) => String(u.email).toLowerCase()));
    let usersNew = 0, usersDup = 0, holdingsCount = 0, watchlistsCount = 0;
    for (const u of parsed.users) {
      if (existingEmails.has(String(u.email).toLowerCase())) usersDup++; else usersNew++;
      const pf = u.portfolio || {};
      holdingsCount += (pf.holdings || []).length;
      watchlistsCount += (pf.watchlists || []).length;
    }
    return {
      valid: true, errors: [], parsed,
      summary: { users_total: parsed.users.length, users_new: usersNew, users_duplicate: usersDup, holdings: holdingsCount, watchlists: watchlistsCount },
    };
  }

  async function commitImport(yamlText) {
    const prev = await previewImport(yamlText);
    if (!prev.valid) throw new Error(prev.errors.join("; "));
    const now = window.SWDB.nowIso();
    let usersSynced = 0, holdingsAdded = 0, wlItemsAdded = 0;

    for (const u of prev.parsed.users) {
      const email = String(u.email).trim().toLowerCase();
      let user = await window.SWDB.getOneByIndex("users", "email", email);
      if (!user) {
        user = { id: u.id || window.SWDB.uuid(), email, name: String(u.name).trim(), role: u.role === "admin" ? "admin" : "user", pin_hash: null, is_active: true, created_at: now, updated_at: now };
        await window.SWDB.put("users", user);
      } else {
        user.name = String(u.name).trim();
        user.updated_at = now;
        await window.SWDB.put("users", user);
      }
      usersSynced++;
      const pf = await window.SWAuth.ensureWorkspace(user);
      const pfData = u.portfolio || {};
      if (u.settings && typeof u.settings === "object") {
        const cur = (await window.SWDB.get("settings", user.id)) || { id: user.id };
        await window.SWDB.put("settings", Object.assign({}, cur, u.settings, { cash_balance: Number(pfData.cash_balance ?? cur.cash_balance ?? 0), updated_at: now }));
      }
      const existingHoldings = await window.SWDB.getByIndex("holdings", "portfolio_id", pf.id);
      const hKeys = new Set(existingHoldings.map((h) => `${String(h.ticker || "").toUpperCase()}:${h.exchange || "NSE"}`));
      for (const h of pfData.holdings || []) {
        const tk = String(h.ticker || "").toUpperCase();
        const ex = String(h.exchange || "NSE").toUpperCase();
        if (!tk || hKeys.has(`${tk}:${ex}`)) continue;
        const qty = Number(h.quantity) || 0, avg = Number(h.avg_buy_price) || 0;
        if (qty <= 0 || avg <= 0) continue;
        await window.SWDB.put("holdings", {
          id: window.SWDB.uuid(), portfolio_id: pf.id, ticker: tk, isin: h.isin || null,
          company_name: h.company_name || tk, exchange: ex, asset_type: "EQUITY",
          quantity: qty, avg_buy_price: avg, invested: qty * avg,
          current_price: null, current_value: null, pnl: null, pnl_percent: null,
          day_change: 0, day_change_percent: 0, sector: h.sector || null, notes: h.notes || null,
          needs_confirmation: false, status: "REVIEW", created_at: now, updated_at: now,
        });
        hKeys.add(`${tk}:${ex}`);
        holdingsAdded++;
      }
      const existingWls = await window.SWDB.getByIndex("watchlists", "portfolio_id", pf.id);
      for (const w of pfData.watchlists || []) {
        let wl = existingWls.find((x) => x.name.toLowerCase() === String(w.name || "Default").toLowerCase());
        if (!wl) {
          wl = { id: window.SWDB.uuid(), portfolio_id: pf.id, name: String(w.name || "Default"), created_at: now };
          await window.SWDB.put("watchlists", wl);
          existingWls.push(wl);
        }
        const curItems = await window.SWDB.getByIndex("watchlist_items", "watchlist_id", wl.id);
        const tkSet = new Set(curItems.map((i) => String(i.ticker).toUpperCase()));
        for (const s of w.stocks || []) {
          const tk = String(typeof s === "string" ? s : s.ticker || "").toUpperCase();
          if (!tk || tkSet.has(tk)) continue;
          await window.SWDB.put("watchlist_items", {
            id: window.SWDB.uuid(), watchlist_id: wl.id, ticker: tk,
            isin: (typeof s === "object" && s.isin) || null,
            company_name: tk, exchange: (typeof s === "object" && s.exchange) || "NSE",
            notes: null, alert_buy_price: null, alert_sell_price: null, created_at: now,
          });
          tkSet.add(tk);
          wlItemsAdded++;
        }
      }
    }
    return { ok: true, users_synced: usersSynced, holdings_added: holdingsAdded, watchlist_items_added: wlItemsAdded };
  }

  return { dump, parse, buildExportPayload, exportYaml, validatePayload, previewImport, commitImport };
})();
