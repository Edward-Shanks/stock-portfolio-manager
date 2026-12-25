// Lightweight zero-dependency SVG chart library for Stock Watcher HTML Portal
window.SWCharts = (function () {
  const PALETTE = [
    "#10b981", "#0ea5e9", "#f59e0b", "#8b5cf6", "#ec4899",
    "#14b8a6", "#f97316", "#6366f1", "#84cc16", "#ef4444",
    "#06b6d4", "#a855f7", "#eab308", "#22c55e", "#64748b",
  ];

  function esc(v) { return window.SWFmt.esc(v); }

  function renderDonut(container, slices, opts = {}) {
    if (!container) return;
    const rows = (slices || []).filter((s) => Number(s.value ?? s.current_value ?? 0) > 0);
    if (!rows.length) {
      container.innerHTML = `<p class="text-sm text-muted">No allocation data yet</p>`;
      return;
    }
    const size = opts.size || 156;
    const stroke = opts.stroke || 26;
    const radius = (size - stroke) / 2;
    const circ = 2 * Math.PI * radius;
    const total = rows.reduce((sum, r) => sum + Number(r.value ?? r.current_value ?? 0), 0) || 1;
    let offset = 0;

    const arcs = rows.map((r, i) => {
      const val = Number(r.value ?? r.current_value ?? 0);
      const frac = val / total;
      const dash = Math.max(0, frac * circ);
      const color = r.color || PALETTE[i % PALETTE.length];
      const pct = (frac * 100).toFixed(1);
      const title = `${r.name}: ${window.SWFmt.inr(val, 0)} (${pct}%)`;
      const svg = `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(title)}</title></circle>`;
      offset += dash;
      return { svg, color, name: r.name, val, pct };
    });

    container.innerHTML = `
      <div class="chart-row">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="margin:0 auto;display:block">
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="${stroke}"/>
          ${arcs.map((a) => a.svg).join("")}
          <text x="50%" y="48%" text-anchor="middle" fill="currentColor" font-size="11" opacity="0.65">Total</text>
          <text x="50%" y="59%" text-anchor="middle" fill="currentColor" font-size="12" font-weight="700">${esc(window.SWFmt.inr(total, 0, true))}</text>
        </svg>
        <div class="legend-list">
          ${arcs.map((a) => `
            <div class="legend-item">
              <div class="flex items-center gap-2 min-w-0">
                <span class="legend-swatch" style="background:${a.color}"></span>
                <span class="truncate" title="${esc(a.name)}">${esc(a.name)}</span>
              </div>
              <span class="tabular text-muted shrink-0">${a.pct}%</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  function renderAreaChart(container, points, opts = {}) {
    if (!container) return;
    const rows = (points || []).filter((p) => p && Number.isFinite(Number(p.close)));
    if (rows.length < 2) {
      container.innerHTML = `<p class="text-sm text-muted">Not enough price history for chart</p>`;
      return;
    }
    const width = opts.width || 720;
    const height = opts.height || 240;
    const padL = 56, padR = 16, padT = 16, padB = 28;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const values = rows.map((r) => Number(r.close));
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) { min -= 1; max += 1; }
    const range = max - min;
    const color = values[values.length - 1] >= values[0] ? "#10b981" : "#f43f5e";
    const xOf = (i) => padL + (i / (rows.length - 1)) * innerW;
    const yOf = (v) => padT + (1 - (v - min) / range) * innerH;

    const linePath = rows.map((r, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(Number(r.close)).toFixed(1)}`).join(" ");
    const areaPath = `${linePath} L${xOf(rows.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${padL},${(padT + innerH).toFixed(1)} Z`;

    const gridYs = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const y = padT + t * innerH;
      const val = max - t * range;
      return `
        <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="currentColor" opacity="0.6" font-size="10">${val.toFixed(0)}</text>
      `;
    }).join("");

    const labelIdx = [0, Math.floor((rows.length - 1) / 2), rows.length - 1];
    const xLabels = labelIdx.map((idx) => {
      const d = rows[idx].date || "";
      return `<text x="${xOf(idx)}" y="${height - 8}" text-anchor="${idx === 0 ? "start" : idx === rows.length - 1 ? "end" : "middle"}" fill="currentColor" opacity="0.6" font-size="10">${esc(d)}</text>`;
    }).join("");

    const gradId = "sw-area-" + Math.random().toString(36).slice(2, 8);
    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="${color}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${gridYs}
        <path d="${areaPath}" fill="url(#${gradId})"/>
        <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        ${xLabels}
      </svg>
    `;
  }

  return { PALETTE, renderDonut, renderAreaChart };
})();
