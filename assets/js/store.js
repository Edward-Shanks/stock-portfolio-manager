// Auth/UI state, theme manager, and toast notifications (vanilla JS)
window.SWStore = (function () {
  const AUTH_KEY = "stock-watcher-auth";
  const UI_KEY = "stock-watcher-ui";
  const THEME_KEY = "stock-watcher-theme";

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function getAuthRaw() {
    const raw = readJson(AUTH_KEY, null);
    // Compatible with previous Zustand persist format { state: { token, user } }
    if (raw && raw.state) return raw.state;
    return raw || { token: null, user: null };
  }

  function setSession(token, user) {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ state: { token, user }, version: 0 }));
  }

  function clearSession() {
    localStorage.removeItem(AUTH_KEY);
  }

  function getToken() {
    return getAuthRaw().token || null;
  }

  function getUser() {
    return getAuthRaw().user || null;
  }

  function getUI() {
    const raw = readJson(UI_KEY, null);
    const data = raw && raw.state ? raw.state : raw || {};
    return {
      sidebarCollapsed: !!data.sidebarCollapsed,
      holdingsView: data.holdingsView || "table",
      searchQuery: data.searchQuery || "",
      statusFilter: data.statusFilter || null,
      sectorFilter: data.sectorFilter || null,
      lastRefreshed: data.lastRefreshed || null,
    };
  }

  function setUI(patch) {
    const next = Object.assign({}, getUI(), patch);
    localStorage.setItem(UI_KEY, JSON.stringify({ state: next, version: 0 }));
    return next;
  }

  function applyTheme(theme) {
    const t = theme || localStorage.getItem(THEME_KEY) || "dark";
    document.documentElement.classList.toggle("dark", t === "dark");
    localStorage.setItem(THEME_KEY, t);
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.contains("dark");
    applyTheme(isDark ? "light" : "dark");
  }

  function getTheme() {
    return document.documentElement.classList.contains("dark") ? "dark" : "light";
  }

  // Apply theme immediately on script load
  applyTheme();

  function toast(message, type = "info", duration = 3500) {
    let wrap = document.querySelector(".toast-container");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "toast-container";
      document.body.appendChild(wrap);
    }
    const el = document.createElement("div");
    el.className = "toast " + (type === "success" ? "success" : type === "error" ? "error" : "");
    el.textContent = String(message || "");
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  return {
    getToken,
    getUser,
    setSession,
    clearSession,
    getUI,
    setUI,
    applyTheme,
    toggleTheme,
    getTheme,
    toast,
  };
})();
