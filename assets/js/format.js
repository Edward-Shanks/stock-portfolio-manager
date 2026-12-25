// Shared formatting, status metadata, and HTML escaping helpers
window.SWFmt = (function () {
  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function inr(value, decimals = 2, compact = false) {
    if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return "—";
    const num = Number(value);
    if (compact && Math.abs(num) >= 10000000) return "₹" + (num / 10000000).toFixed(2) + " Cr";
    if (compact && Math.abs(num) >= 100000) return "₹" + (num / 100000).toFixed(2) + " L";
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(num);
  }

  function pct(value, decimals = 2) {
    if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return "—";
    const num = Number(value);
    return (num > 0 ? "+" : "") + num.toFixed(decimals) + "%";
  }

  function num(value, decimals = 2) {
    if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return "—";
    return new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(Number(value));
  }

  function marketCap(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value)) || Number(value) <= 0) return "—";
    const n = Number(value);
    if (n >= 10000000) return "₹" + (n / 10000000).toFixed(1) + " Cr";
    if (n >= 100000) return "₹" + (n / 100000).toFixed(1) + " L";
    return inr(n, 0);
  }

  function pnlCls(value) {
    if (value === null || value === undefined || Number(value) === 0 || Number.isNaN(Number(value))) return "text-muted";
    return Number(value) > 0 ? "text-gain" : "text-loss";
  }

  function dateTime(value) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const STATUS_META = {
    SELL_NOW: { label: "Sell Now", cls: "badge-sell", stripe: "#dc2626", desc: "Target hit near resistance" },
    WATCH: { label: "Watch", cls: "badge-watch", stripe: "#d97706", desc: "Near resistance or sideways" },
    HOLD: { label: "Hold", cls: "badge-hold", stripe: "#0284c7", desc: "Healthy trend" },
    ACCUMULATE: { label: "Accumulate", cls: "badge-acc", stripe: "#059669", desc: "Dip buy opportunity" },
    AVOID_ADDING: { label: "Avoid Adding", cls: "badge-avoid", stripe: "#64748b", desc: "Extended / overbought" },
    REVIEW: { label: "Review", cls: "badge-review", stripe: "#ea580c", desc: "Needs confirmation" },
    UNAVAILABLE: { label: "Unavailable", cls: "badge-muted", stripe: "#94a3b8", desc: "No master / price match" },
  };

  function statusMeta(status) {
    return STATUS_META[status] || { label: status || "—", cls: "badge-muted", stripe: "#94a3b8", desc: "" };
  }

  function statusBadge(status) {
    const m = statusMeta(status);
    return `<span class="badge ${m.cls}" title="${esc(m.desc)}">${esc(m.label)}</span>`;
  }

  function biasBadge(bias) {
    const b = String(bias || "").toUpperCase();
    const cls = b === "LONG" ? "badge-acc" : b === "WAIT" ? "badge-watch" : b === "AVOID" ? "badge-sell" : "badge-muted";
    return `<span class="badge ${cls}">${esc(b || "—")}</span>`;
  }

  return { esc, inr, pct, num, marketCap, pnlCls, dateTime, statusMeta, statusBadge, biasBadge, STATUS_META };
})();
