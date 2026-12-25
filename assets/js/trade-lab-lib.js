// Trade Lab state, presets, risk math helpers
window.SWTradeLab = (function () {
  const KEY = "stock-watcher-trade-lab";
  const EXAMPLE_TICKERS = "RELIANCE, TCS, INFY, HDFCBANK, ITC";
  const TRACK_COLUMNS = [
    { id: "watching", label: "Watching" },
    { id: "triggered", label: "Triggered" },
    { id: "in_position", label: "In Position" },
    { id: "closed", label: "Closed" },
  ];
  const DEFAULTS = {
    universe: EXAMPLE_TICKERS,
    top: 15,
    stage: "discover",
    view: "board",
    bucketName: "",
    preset: "",
    customPresets: [],
    results: [],
    swing: [],
    plans: [],
    disclaimer: "",
  };

  function getState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return Object.assign({}, DEFAULTS);
      const p = JSON.parse(raw);
      return Object.assign({}, DEFAULTS, p, {
        customPresets: Array.isArray(p.customPresets) ? p.customPresets : [],
        results: Array.isArray(p.results) ? p.results : [],
        swing: Array.isArray(p.swing) ? p.swing : [],
        plans: Array.isArray(p.plans) ? p.plans : [],
      });
    } catch {
      return Object.assign({}, DEFAULTS);
    }
  }

  function update(patch) {
    const next = Object.assign({}, getState(), patch);
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }

  function parseTickers(raw) {
    return [...new Set(String(raw || "").split(/[\s,;]+/).map((t) => t.trim().toUpperCase().replace(/\.NS$|\.BO$/i, "")).filter(Boolean))];
  }

  function matchesPreset(row, preset) {
    if (!preset || preset === "all") return true;
    if (preset === "momentum") {
      return row.trend === "Uptrend" && (row.return_1m_pct ?? 0) > 0 && (row.rsi_14 ?? 0) >= 40 && (row.rsi_14 ?? 100) <= 70;
    }
    if (preset === "oversold") return row.rsi_14 != null && row.rsi_14 <= 35;
    if (preset === "near-low") {
      if (row.close == null || row.week52_low == null || row.week52_low <= 0) return false;
      return row.close <= row.week52_low * 1.05;
    }
    return true;
  }

  function planLevels(row, swing) {
    const t3 = swing && swing.targets ? swing.targets.find((i) => i.pct === 3) : null;
    const t1 = swing && swing.targets ? swing.targets[1] : null;
    return {
      entry: (swing && swing.planned_entry) ?? row.suggested_entry_near ?? row.close ?? null,
      stop: (swing && swing.stop_loss) ?? row.suggested_stop_loss ?? null,
      target: (t3 && t3.price) ?? (t1 && t1.price) ?? row.suggested_target ?? null,
    };
  }

  function riskMath(entry, stop, target, qty) {
    const perShare = entry - stop;
    const reward = target - entry;
    const rupeeRisk = qty * perShare;
    const rr = perShare > 0 ? reward / perShare : null;
    return { perShare, reward, rupeeRisk, rr };
  }

  function isToday(iso) {
    if (!iso) return false;
    const d = new Date(iso), n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  }

  function progressToTarget(ltp, stop, target) {
    if (ltp == null || target === stop) return 0;
    return Math.min(100, Math.max(0, ((ltp - stop) / (target - stop)) * 100));
  }

  return { EXAMPLE_TICKERS, TRACK_COLUMNS, getState, update, parseTickers, matchesPreset, planLevels, riskMath, isToday, progressToTarget };
})();
