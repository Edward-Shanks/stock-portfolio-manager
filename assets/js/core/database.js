// IndexedDB database layer replacing SQLite + SQLAlchemy for GitHub Pages deployment.
// Creates all 15 object stores mirroring backend/database/models.py with indexes,
// transactions, bulk upserts, upgrades (preserving existing data), and backup/restore.
window.SWDB = (function () {
  const DB_NAME = "StockWatcherDB";
  const DB_VERSION = 1;

  const STORES = {
    users: { keyPath: "id", indexes: [{ name: "email", keyPath: "email", unique: true }, { name: "role", keyPath: "role" }] },
    portfolios: { keyPath: "id", indexes: [{ name: "user_id", keyPath: "user_id" }] },
    master_stocks: { keyPath: "id", indexes: [{ name: "symbol", keyPath: "symbol" }, { name: "isin", keyPath: "isin", unique: true }] },
    holdings: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }, { name: "ticker", keyPath: "ticker" }, { name: "isin", keyPath: "isin" }, { name: "status", keyPath: "status" }] },
    price_cache: { keyPath: "id", indexes: [{ name: "ticker", keyPath: "ticker" }, { name: "ticker_exchange", keyPath: ["ticker", "exchange"], unique: true }] },
    recommendations: { keyPath: "id", indexes: [{ name: "holding_id", keyPath: "holding_id", unique: true }] },
    settings: { keyPath: "id", indexes: [] },
    import_logs: { keyPath: "id", indexes: [{ name: "type", keyPath: "type" }] },
    watchlists: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }] },
    watchlist_items: { keyPath: "id", indexes: [{ name: "watchlist_id", keyPath: "watchlist_id" }, { name: "ticker", keyPath: "ticker" }, { name: "isin", keyPath: "isin" }, { name: "wl_ticker", keyPath: ["watchlist_id", "ticker"], unique: true }] },
    watchlist_alerts: { keyPath: "id", indexes: [{ name: "watchlist_item_id", keyPath: "watchlist_item_id" }, { name: "status", keyPath: "status" }, { name: "side", keyPath: "side" }] },
    trade_history: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }, { name: "holding_id", keyPath: "holding_id" }, { name: "ticker", keyPath: "ticker" }, { name: "side", keyPath: "side" }, { name: "source", keyPath: "source" }] },
    broker_trade_imports: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }] },
    broker_trades: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }, { name: "import_id", keyPath: "import_id" }, { name: "symbol", keyPath: "symbol" }, { name: "isin", keyPath: "isin" }, { name: "instrument_key", keyPath: "instrument_key" }, { name: "pf_order", keyPath: ["portfolio_id", "exchange", "exchange_order_id"], unique: true }] },
    broker_trade_manual_maps: { keyPath: "id", indexes: [{ name: "portfolio_id", keyPath: "portfolio_id" }, { name: "pf_key", keyPath: ["portfolio_id", "instrument_key"], unique: true }] },
  };

  let dbPromise = null;

  function uuid() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function handleStorageError(err, action) {
    const msg = err && err.name === "QuotaExceededError"
      ? "Browser storage is full. Please export a backup and free space."
      : `Database error during ${action}: ${(err && err.message) || err}`;
    if (window.SWStore && window.SWStore.toast) window.SWStore.toast(msg, "error", 5000);
    return new Error(msg);
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB is unavailable in this browser."));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        Object.entries(STORES).forEach(([name, spec]) => {
          const store = db.objectStoreNames.contains(name)
            ? e.target.transaction.objectStore(name)
            : db.createObjectStore(name, { keyPath: spec.keyPath });
          (spec.indexes || []).forEach((idx) => {
            if (!store.indexNames.contains(idx.name)) {
              store.createIndex(idx.name, idx.keyPath, { unique: !!idx.unique });
            }
          });
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(handleStorageError(req.error, "open"));
      };
    });
    return dbPromise;
  }

  async function get(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(handleStorageError(req.error, `get(${storeName})`));
    });
  }

  async function getAll(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(handleStorageError(req.error, `getAll(${storeName})`));
    });
  }

  async function getByIndex(storeName, indexName, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).index(indexName).getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(handleStorageError(req.error, `index(${storeName}.${indexName})`));
    });
  }

  async function getOneByIndex(storeName, indexName, value) {
    const rows = await getByIndex(storeName, indexName, value);
    return rows.length ? rows[0] : null;
  }

  async function put(storeName, record) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(handleStorageError(req.error, `put(${storeName})`));
    });
  }

  async function bulkPut(storeName, records) {
    if (!records || !records.length) return [];
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      records.forEach((r) => store.put(r));
      tx.oncomplete = () => resolve(records);
      tx.onerror = () => reject(handleStorageError(tx.error, `bulkPut(${storeName})`));
    });
  }

  async function remove(storeName, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(handleStorageError(req.error, `delete(${storeName})`));
    });
  }

  async function clear(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(handleStorageError(req.error, `clear(${storeName})`));
    });
  }

  async function count(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(handleStorageError(req.error, `count(${storeName})`));
    });
  }

  async function exportAll() {
    const data = {};
    for (const name of Object.keys(STORES)) {
      data[name] = await getAll(name);
    }
    return {
      version: DB_VERSION,
      application: "stock-watcher",
      exported_at: nowIso(),
      stores: data,
    };
  }

  async function restoreAll(snapshot, { merge = false } = {}) {
    if (!snapshot || !snapshot.stores) throw new Error("Invalid backup snapshot format.");
    for (const name of Object.keys(STORES)) {
      if (!merge) await clear(name);
      const rows = snapshot.stores[name];
      if (Array.isArray(rows) && rows.length) {
        await bulkPut(name, rows);
      }
    }
    return { ok: true, restored_at: nowIso() };
  }

  async function seedDefaults() {
    const existingUsers = await getAll("users");
    if (existingUsers.length === 0) {
      const adminId = "user_admin_local";
      const demoId = "user_demo_local";
      await bulkPut("users", [
        { id: adminId, email: "admin@example.com", name: "Admin (Local)", role: "admin", pin_hash: null, is_active: true, created_at: nowIso(), updated_at: nowIso() },
        { id: demoId, email: "demo@example.com", name: "Demo Investor", role: "user", pin_hash: null, is_active: true, created_at: nowIso(), updated_at: nowIso() },
      ]);
      for (const uid of [adminId, demoId]) {
        const pfId = `pf_${uid}`;
        await put("portfolios", { id: pfId, user_id: uid, name: "Primary", cash: 0, created_at: nowIso(), updated_at: nowIso() });
        await put("settings", {
          id: uid, target_gain_pct: 25, stop_loss_pct: 10, dip_threshold_pct: 8, watch_band_pct: 5,
          cache_ttl_seconds: 60, theme: "dark", currency: "INR", decimal_precision: 2,
          default_exchange: "NSE", cash_balance: 0, updated_at: nowIso(),
        });
        await put("watchlists", { id: uuid(), portfolio_id: pfId, name: "Default", created_at: nowIso() });
      }
    }
    // Seed a lightweight master_stocks set if empty so imports & lookups work offline
    if ((await count("master_stocks")) === 0) {
      const seedStocks = [
        ["RELIANCE", "Reliance Industries Ltd", "INE002A01018", "Energy", "Oil & Gas"],
        ["TCS", "Tata Consultancy Services Ltd", "INE467B01029", "IT", "Software"],
        ["INFY", "Infosys Ltd", "INE009A01021", "IT", "Software"],
        ["HDFCBANK", "HDFC Bank Ltd", "INE040A01034", "Financial Services", "Banks"],
        ["ICICIBANK", "ICICI Bank Ltd", "INE090A01021", "Financial Services", "Banks"],
        ["ITC", "ITC Ltd", "INE154A01025", "FMCG", "Diversified FMCG"],
        ["SBIN", "State Bank of India", "INE062A01020", "Financial Services", "Banks"],
        ["BHARTIARTL", "Bharti Airtel Ltd", "INE397D01024", "Telecom", "Telecom Services"],
        ["LT", "Larsen & Toubro Ltd", "INE018A01030", "Industrials", "Engineering"],
        ["WIPRO", "Wipro Ltd", "INE075A01022", "IT", "Software"],
        ["HINDUNILVR", "Hindustan Unilever Ltd", "INE030A01027", "FMCG", "Household Products"],
        ["BAJFINANCE", "Bajaj Finance Ltd", "INE296A01024", "Financial Services", "NBFC"],
        ["HCLTECH", "HCL Technologies Ltd", "INE860A01027", "IT", "Software"],
        ["KOTAKBANK", "Kotak Mahindra Bank Ltd", "INE237A01028", "Financial Services", "Banks"],
        ["AXISBANK", "Axis Bank Ltd", "INE238A01034", "Financial Services", "Banks"],
        ["MARUTI", "Maruti Suzuki India Ltd", "INE585B01010", "Auto", "Automobiles"],
        ["SUNPHARMA", "Sun Pharmaceutical Industries", "INE044A01036", "Healthcare", "Pharma"],
        ["TATAMOTORS", "Tata Motors Ltd", "INE155A01022", "Auto", "Automobiles"],
        ["TATASTEEL", "Tata Steel Ltd", "INE081A01020", "Metals", "Steel"],
        ["NTPC", "NTPC Ltd", "INE733E01010", "Utilities", "Power"],
      ];
      await bulkPut("master_stocks", seedStocks.map(([symbol, name, isin, sector, industry]) => ({
        id: `ms_${symbol}`, symbol, name, series: "EQ", isin, exchange: "NSE",
        sector, industry, market_cap: null, asset_type: "EQUITY",
        created_at: nowIso(), updated_at: nowIso(),
      })));
    }
  }

  return {
    DB_NAME, DB_VERSION, STORES: Object.keys(STORES), uuid, nowIso,
    open, get, getAll, getByIndex, getOneByIndex, put, bulkPut, remove, clear, count,
    exportAll, restoreAll, seedDefaults,
  };
})();
