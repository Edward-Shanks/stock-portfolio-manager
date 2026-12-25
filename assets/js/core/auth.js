// Local profile management (NOT server-side authentication).
// GitHub Pages has no backend server; profiles isolate data inside this browser's IndexedDB.
// Optional PINs use SHA-256 hashing via Web Crypto API for casual privacy only.
window.SWAuth = (function () {
  async function hashPin(pin) {
    if (!pin) return null;
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const data = new TextEncoder().encode("sw-local:" + String(pin));
      const digest = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return "pin:" + btoa(String(pin));
  }

  async function ensureWorkspace(user) {
    await window.SWDB.open();
    let pf = await window.SWDB.getOneByIndex("portfolios", "user_id", user.id);
    const now = window.SWDB.nowIso();
    if (!pf) {
      pf = { id: `pf_${user.id}`, user_id: user.id, name: "Primary", cash: 0, created_at: now, updated_at: now };
      await window.SWDB.put("portfolios", pf);
    }
    const settings = await window.SWDB.get("settings", user.id);
    if (!settings) {
      await window.SWDB.put("settings", {
        id: user.id, target_gain_pct: 25, stop_loss_pct: 10, dip_threshold_pct: 8, watch_band_pct: 5,
        cache_ttl_seconds: 60, theme: "dark", currency: "INR", decimal_precision: 2,
        default_exchange: "NSE", cash_balance: 0, updated_at: now,
      });
    }
    const wls = await window.SWDB.getByIndex("watchlists", "portfolio_id", pf.id);
    if (!wls.length) {
      await window.SWDB.put("watchlists", { id: window.SWDB.uuid(), portfolio_id: pf.id, name: "Default", created_at: now });
    }
    return pf;
  }

  async function getCurrentUser() {
    await window.SWDB.seedDefaults();
    const saved = window.SWStore.getUser();
    if (saved && saved.id) {
      const found = await window.SWDB.get("users", saved.id);
      if (found) return found;
    }
    const all = await window.SWDB.getAll("users");
    return all[0] || null;
  }

  async function getCurrentPortfolio() {
    const user = await getCurrentUser();
    if (!user) throw new Error("No local profile selected.");
    return ensureWorkspace(user);
  }

  async function login({ email, password }) {
    await window.SWDB.seedDefaults();
    const e = String(email || "").trim().toLowerCase();
    const user = await window.SWDB.getOneByIndex("users", "email", e);
    if (!user) {
      throw new Error("Local profile not found. Choose an existing profile or create one on Register.");
    }
    if (user.pin_hash) {
      const check = await hashPin(password || "");
      if (check !== user.pin_hash) throw new Error("Incorrect local PIN.");
    }
    await ensureWorkspace(user);
    const token = `local-profile:${user.id}`;
    const safeUser = { id: user.id, email: user.email, name: user.name, role: user.role, is_active: true };
    return { access_token: token, user: safeUser };
  }

  async function register({ name, email, password }) {
    await window.SWDB.seedDefaults();
    const e = String(email || "").trim().toLowerCase();
    if (!e || !name) throw new Error("Name and email are required.");
    const exists = await window.SWDB.getOneByIndex("users", "email", e);
    if (exists) throw new Error("A local profile with this email already exists.");
    const now = window.SWDB.nowIso();
    const user = {
      id: window.SWDB.uuid(), email: e, name: String(name).trim(),
      role: "admin", pin_hash: password ? await hashPin(password) : null,
      is_active: true, created_at: now, updated_at: now,
    };
    await window.SWDB.put("users", user);
    await ensureWorkspace(user);
    const safeUser = { id: user.id, email: user.email, name: user.name, role: user.role, is_active: true };
    return { access_token: `local-profile:${user.id}`, user: safeUser };
  }

  async function listUsers() {
    await window.SWDB.seedDefaults();
    const all = await window.SWDB.getAll("users");
    return all.map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, is_active: u.is_active !== false }));
  }

  async function createUser({ name, email, password, role }) {
    const e = String(email || "").trim().toLowerCase();
    if (await window.SWDB.getOneByIndex("users", "email", e)) throw new Error("Email already exists.");
    const now = window.SWDB.nowIso();
    const u = { id: window.SWDB.uuid(), email: e, name: String(name).trim(), role: role === "admin" ? "admin" : "user", pin_hash: password ? await hashPin(password) : null, is_active: true, created_at: now, updated_at: now };
    await window.SWDB.put("users", u);
    await ensureWorkspace(u);
    return { id: u.id, email: u.email, name: u.name, role: u.role, is_active: true };
  }

  async function updateUser(id, body) {
    const u = await window.SWDB.get("users", id);
    if (!u) throw new Error("Profile not found.");
    if (body.name) u.name = String(body.name).trim();
    if (body.email) u.email = String(body.email).trim().toLowerCase();
    if (body.role) u.role = body.role === "admin" ? "admin" : "user";
    if (body.password) u.pin_hash = await hashPin(body.password);
    u.updated_at = window.SWDB.nowIso();
    await window.SWDB.put("users", u);
    return { id: u.id, email: u.email, name: u.name, role: u.role, is_active: true };
  }

  async function deleteUser(id) {
    const pf = await window.SWDB.getOneByIndex("portfolios", "user_id", id);
    if (pf) {
      await window.SWPortfolio.deleteScope(pf.id, id, "holdings");
      await window.SWPortfolio.deleteScope(pf.id, id, "watchlists");
      await window.SWDB.remove("portfolios", pf.id);
    }
    await window.SWDB.remove("settings", id);
    await window.SWDB.remove("users", id);
    return { ok: true };
  }

  return { hashPin, ensureWorkspace, getCurrentUser, getCurrentPortfolio, login, register, listUsers, createUser, updateUser, deleteUser };
})();
