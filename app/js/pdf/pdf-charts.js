/* =========================================================================
 * Focus.PdfCharts — pure SVG chart generators for pdfmake.
 * All charts escape text, guard missing/NaN values, tolerate empty data,
 * and read their colors from the active Focus.PdfTheme palette.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params) {
    const i = I();
    return i ? i.t("pdf." + key, params) : key;
  }
  function fmtCompact(n, digits) {
    const i = I();
    if (i && typeof i.formatNumber === "function") {
      return i.formatNumber(n, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }
    return Number(n).toFixed(digits);
  }
  function fmtInt(n) {
    const i = I();
    if (i && typeof i.formatNumber === "function") return i.formatNumber(n, { maximumFractionDigits: 0 });
    return String(Math.round(Number(n)));
  }
  function fmtPctWhole(pct) {
    const i = I();
    if (i && typeof i.formatPercent === "function") return i.formatPercent(Number(pct) / 100, 0);
    return Math.round(Number(pct)) + "%";
  }

  const FONT = "Barlow";

  function pal() {
    const T = window.Focus && window.Focus.PdfTheme;
    const C = (T && T.COLORS) || {};
    const CH = (T && T.CHART) || {};
    return {
      paper: C.paper || "#FFFFFF",
      ink: C.ink || "#172033",
      inkSoft: C.inkSoft || "#334155",
      muted: C.muted || "#64748B",
      faint: C.faint || "#94A3B8",
      accent: C.accent || "#4F46E5",
      border: C.border || "#E2E8F0",
      borderStrong: C.borderStrong || "#CBD5E1",
      surface: C.surface || "#F8FAFC",
      surface2: C.surface2 || "#F1F5F9",
      grid: C.grid || "#E2E8F0",
      pageBg: C.pageBg || C.paper || "#FFFFFF",
      track: CH.track || C.surface2 || "#E2E8F0",
      onBright: CH.onBright || C.coverBg || "#141414",
      white: C.white || "#FFFFFF",
      heat: Array.isArray(CH.heat) && CH.heat.length === 6
        ? CH.heat
        : ["#F1F5F9", "#E0E7FF", "#C7D2FE", "#A5B4FC", "#818CF8", "#4F46E5"]
    };
  }

  /** Pick a readable label color for text placed inside a colored bar. */
  function onColor(hex, P) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return P.white || "#FFFFFF";
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? (P.onBright || "#141414") : (P.white || "#FFFFFF");
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function num(v, fallback) {
    const n = Number(v);
    return isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }

  function r2(v) {
    const n = num(v, 0);
    return Math.round(n * 100) / 100;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function compact(n) {
    if (n == null || !isFinite(n)) return "";
    const a = Math.abs(n);
    if (a >= 1e6) return fmtCompact(n / 1e6, a >= 1e7 ? 0 : 1) + "M";
    if (a >= 1e3) return fmtCompact(n / 1e3, a >= 1e4 ? 0 : 1) + "k";
    const i = I();
    if (i && typeof i.formatNumber === "function") {
      if (a >= 100) return i.formatNumber(n, { maximumFractionDigits: 0 });
      if (a >= 10) return i.formatNumber(n, { maximumFractionDigits: 1 });
      return i.formatNumber(n, { maximumFractionDigits: 2 });
    }
    if (a >= 100) return String(Math.round(n));
    if (a >= 10) return String(Math.round(n * 10) / 10).replace(/\.0$/, "");
    return String(Math.round(n * 100) / 100).replace(/\.0+$/, "");
  }

  function niceStep(range, targetTicks) {
    const rough = range / Math.max(1, targetTicks);
    const pow = Math.pow(10, Math.floor(Math.log10(rough || 1)));
    const f = (rough || 1) / pow;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nice * pow;
  }

  function domain(values, opts) {
    const vals = values.filter((v) => v != null && isFinite(Number(v))).map(Number);
    if (!vals.length) return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (opts && opts.zero) {
      min = Math.min(0, min);
      max = Math.max(0, max);
    }
    if (min === max) {
      if (min === 0) { min = 0; max = 1; }
      else {
        const pad = Math.abs(min) * 0.15 || 1;
        min = min - pad;
        max = max + pad;
        if (opts && opts.zero) min = Math.min(0, min);
      }
    } else {
      const pad = (max - min) * 0.08;
      if (!(opts && opts.zero && min === 0)) min -= pad;
      max += pad;
    }
    if (opts && opts.zero) min = Math.max(min, 0);
    const step = niceStep(max - min, 4);
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 0.001; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min: lo, max: hi, step, ticks };
  }

  function legendSvg(series, x, y, P) {
    let lx = x;
    const out = [];
    series.forEach((s) => {
      const label = esc(s.name || "");
      out.push(`<rect x="${r2(lx)}" y="${r2(y - 7)}" width="7" height="7" rx="1.5" fill="${esc(s.color)}"/>`);
      out.push(`<text x="${r2(lx + 11)}" y="${r2(y)}" font-family="${FONT}" font-size="8" fill="${esc(P.inkSoft)}">${label}</text>`);
      lx += 11 + Math.max(24, String(s.name || "").length * 4.7) + 12;
    });
    return out.join("");
  }

  function placeholder(width, height, message, P) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="4" fill="${esc(P.surface)}" stroke="${esc(P.border)}"/>` +
      `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-family="${FONT}" font-size="9" fill="${esc(P.faint)}">${esc(message || tr("chart.noData"))}</text>` +
      `</svg>`;
  }

  /**
   * Grouped bar chart. Series values may contain null gaps.
   * Config: { width, height, labels, series, valueFormatter, showValues }
   */
  function barChart(cfg) {
    const c = cfg || {};
    const P = pal();
    const width = Math.max(220, Number(c.width) || 480);
    const height = Math.max(110, Number(c.height) || 180);
    const labels = Array.isArray(c.labels) ? c.labels : [];
    const series = Array.isArray(c.series) ? c.series.filter((s) => s && Array.isArray(s.values)) : [];
    if (!labels.length || !series.length) return placeholder(width, height, c.emptyText || tr("chart.emptyPeriod"), P);
    const allValues = series.flatMap((s) => s.values).map((v) => (v == null || !isFinite(Number(v)) ? null : Number(v)));
    if (!allValues.some((v) => v != null)) return placeholder(width, height, c.emptyText || tr("chart.noRecordedValues"), P);
    const fmt = typeof c.valueFormatter === "function" ? c.valueFormatter : compact;
    const multi = series.length > 1;
    const left = 42, right = 10, top = multi ? 28 : 14, bottom = 24;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const dom = domain(allValues, { zero: true });
    const yOf = (v) => top + plotH - ((Number(v) - dom.min) / (dom.max - dom.min || 1)) * plotH;
    const zeroY = yOf(clamp(0, dom.min, dom.max));
    const n = labels.length;
    const groupW = plotW / n;
    const gap = 3;
    const barW = Math.max(2, Math.min(18, (groupW * 0.72 - gap * (series.length - 1)) / series.length));
    const totalGroup = series.length * barW + Math.max(0, series.length - 1) * gap;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
    out.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${esc(P.pageBg)}"/>`);
    if (multi) out.push(legendSvg(series, left, 13, P));
    // grid + y-axis labels
    dom.ticks.forEach((t) => {
      const yy = yOf(t);
      out.push(`<line x1="${left}" y1="${r2(yy)}" x2="${width - right}" y2="${r2(yy)}" stroke="${esc(t === 0 ? P.borderStrong : P.grid)}" stroke-width="0.7"/>`);
      out.push(`<text x="${left - 6}" y="${r2(yy + 2.7)}" text-anchor="end" font-family="${FONT}" font-size="7.2" fill="${esc(P.muted)}">${esc(fmt(t))}</text>`);
    });
    // bars
    series.forEach((s, si) => {
      s.values.forEach((raw, i) => {
        if (raw == null || !isFinite(Number(raw))) return;
        const v = Number(raw);
        const barColor = s.color || P.accent;
        const groupCx = left + i * groupW + groupW / 2;
        const bx = groupCx - totalGroup / 2 + si * (barW + gap);
        const yv = yOf(v);
        const yTop = Math.min(yv, zeroY);
        const bh = Math.max(Math.abs(zeroY - yv), v === 0 ? 0 : 1.2);
        if (bh > 0) out.push(`<rect x="${r2(bx)}" y="${r2(yTop)}" width="${r2(barW)}" height="${r2(bh)}" rx="1.6" fill="${esc(barColor)}"/>`);
        if (!multi && c.showValues !== false && dom.max > 0) {
          const label = fmt(v);
          const small = barW < 10 || v <= 0;
          if (!small && label.length <= 5 && bh >= 13) {
            out.push(`<text x="${r2(bx + barW / 2)}" y="${r2(yTop + 11)}" text-anchor="middle" font-family="${FONT}" font-size="6.6" font-weight="bold" fill="${esc(onColor(barColor, P))}">${esc(label)}</text>`);
          } else if (label.length <= 6) {
            out.push(`<text x="${r2(bx + barW / 2)}" y="${r2(Math.max(top + 7, yTop - 3))}" text-anchor="middle" font-family="${FONT}" font-size="6.4" fill="${esc(P.inkSoft)}">${esc(label)}</text>`);
          }
        }
      });
    });
    // x labels (skip when crowded)
    const every = n > 24 ? 4 : n > 12 ? 2 : 1;
    labels.forEach((lb, i) => {
      if (i % every !== 0 && i !== n - 1) return;
      out.push(`<text x="${r2(left + i * groupW + groupW / 2)}" y="${height - 7}" text-anchor="middle" font-family="${FONT}" font-size="7.2" fill="${esc(P.muted)}">${esc(lb)}</text>`);
    });
    out.push("</svg>");
    return out.join("");
  }

  /**
   * Line chart with missing-value gaps, optional multi-series and negative values.
   * Config: { width, height, labels, series, valueFormatter, showPoints, zero }
   */
  function lineChart(cfg) {
    const c = cfg || {};
    const P = pal();
    const width = Math.max(220, Number(c.width) || 480);
    const height = Math.max(110, Number(c.height) || 180);
    const labels = Array.isArray(c.labels) ? c.labels : [];
    const series = Array.isArray(c.series) ? c.series.filter((s) => s && Array.isArray(s.values)) : [];
    if (!labels.length || !series.length) return placeholder(width, height, c.emptyText || tr("chart.emptyPeriod"), P);
    const allValues = series.flatMap((s) => s.values).map((v) => (v == null || !isFinite(Number(v)) ? null : Number(v)));
    if (!allValues.some((v) => v != null)) return placeholder(width, height, c.emptyText || tr("chart.noRecordedValues"), P);
    const fmt = typeof c.valueFormatter === "function" ? c.valueFormatter : compact;
    const multi = series.length > 1;
    const left = 42, right = 12, top = multi ? 28 : 14, bottom = 24;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const dom = domain(allValues, { zero: c.zero === true });
    const n = labels.length;
    const xOf = (i) => left + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
    const yOf = (v) => top + plotH - ((Number(v) - dom.min) / (dom.max - dom.min || 1)) * plotH;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
    out.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${esc(P.pageBg)}"/>`);
    if (multi) out.push(legendSvg(series, left, 13, P));
    dom.ticks.forEach((t) => {
      const yy = yOf(t);
      out.push(`<line x1="${left}" y1="${r2(yy)}" x2="${width - right}" y2="${r2(yy)}" stroke="${esc(Math.abs(t) < 1e-9 ? P.borderStrong : P.grid)}" stroke-width="0.7"/>`);
      out.push(`<text x="${left - 6}" y="${r2(yy + 2.7)}" text-anchor="end" font-family="${FONT}" font-size="7.2" fill="${esc(P.muted)}">${esc(fmt(t))}</text>`);
    });
    const pointEvery = n > 36 ? 6 : n > 24 ? 4 : n > 14 ? 2 : 1;
    series.forEach((s) => {
      const color = s.color || P.accent;
      let segment = [];
      const flush = () => {
        if (segment.length > 1) {
          const d = segment.map((p, i) => `${i === 0 ? "M" : "L"} ${r2(p[0])} ${r2(p[1])}`).join(" ");
          out.push(`<path d="${d}" fill="none" stroke="${esc(color)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`);
        }
        segment = [];
      };
      s.values.forEach((raw, i) => {
        if (raw == null || !isFinite(Number(raw))) { flush(); return; }
        const p = [xOf(i), yOf(Number(raw))];
        segment.push(p);
      });
      flush();
      if (c.showPoints !== false) {
        s.values.forEach((raw, i) => {
          if (raw == null || !isFinite(Number(raw))) return;
          if (i % pointEvery !== 0 && i !== n - 1) return;
          out.push(`<circle cx="${r2(xOf(i))}" cy="${r2(yOf(Number(raw)))}" r="2.2" fill="${esc(P.pageBg)}" stroke="${esc(color)}" stroke-width="1.6"/>`);
        });
      }
    });
    const every = n > 24 ? 4 : n > 12 ? 2 : 1;
    labels.forEach((lb, i) => {
      if (i % every !== 0 && i !== n - 1) return;
      out.push(`<text x="${r2(xOf(i))}" y="${height - 7}" text-anchor="middle" font-family="${FONT}" font-size="7.2" fill="${esc(P.muted)}">${esc(lb)}</text>`);
    });
    out.push("</svg>");
    return out.join("");
  }

  /** Donut chart with center total, track ring and right-side legend. */
  function donutChart(cfg) {
    const c = cfg || {};
    const P = pal();
    const width = Math.max(260, Number(c.width) || 480);
    const height = Math.max(130, Number(c.height) || 172);
    const slices = (Array.isArray(c.slices) ? c.slices : [])
      .filter((s) => s && Number(s.value) > 0)
      .map((s) => ({ label: String(s.label || ""), value: Number(s.value), color: s.color || P.accent }))
      .sort((a, b) => b.value - a.value);
    const total = slices.reduce((sum, s) => sum + s.value, 0);
    if (!slices.length || total <= 0) return placeholder(width, height, c.emptyText || tr("chart.noTrainingTypes"), P);
    const cx = Math.min(120, Math.round(height * 0.55) + 14);
    const cy = height / 2;
    const r = Math.max(32, Math.min(64, height * 0.36));
    const rIn = r * 0.62;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
    out.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${esc(P.pageBg)}"/>`);
    // Subtle track ring keeps the chart balanced for a single slice or gaps.
    out.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2((r + rIn) / 2)}" fill="none" stroke="${esc(P.track)}" stroke-width="${r2(r - rIn)}"/>`);
    const gap = slices.length > 1 ? 0.028 : 0;
    let angle = -Math.PI / 2;
    slices.forEach((s) => {
      const frac = s.value / total;
      if (frac >= 0.9999) {
        const d = `M ${r2(cx)} ${r2(cy - r)} A ${r} ${r} 0 1 1 ${r2(cx)} ${r2(cy + r)} A ${r} ${r} 0 1 1 ${r2(cx)} ${r2(cy - r)} Z ` +
          `M ${r2(cx)} ${r2(cy - rIn)} A ${r2(rIn)} ${r2(rIn)} 0 1 0 ${r2(cx)} ${r2(cy + rIn)} A ${r2(rIn)} ${r2(rIn)} 0 1 0 ${r2(cx)} ${r2(cy - rIn)} Z`;
        out.push(`<path d="${d}" fill="${esc(s.color)}" fill-rule="evenodd"/>`);
        angle += Math.PI * 2;
        return;
      }
      const sweep = frac * Math.PI * 2;
      const start = angle + gap / 2;
      const end = angle + sweep - gap / 2;
      angle += sweep;
      if (end <= start) return;
      const large = end - start > Math.PI ? 1 : 0;
      const ox0 = cx + r * Math.cos(start), oy0 = cy + r * Math.sin(start);
      const ox1 = cx + r * Math.cos(end), oy1 = cy + r * Math.sin(end);
      const ix1 = cx + rIn * Math.cos(end), iy1 = cy + rIn * Math.sin(end);
      const ix0 = cx + rIn * Math.cos(start), iy0 = cy + rIn * Math.sin(start);
      const d = `M ${r2(ox0)} ${r2(oy0)} A ${r} ${r} 0 ${large} 1 ${r2(ox1)} ${r2(oy1)} ` +
        `L ${r2(ix1)} ${r2(iy1)} A ${r2(rIn)} ${r2(rIn)} 0 ${large} 0 ${r2(ix0)} ${r2(iy0)} Z`;
      out.push(`<path d="${d}" fill="${esc(s.color)}"/>`);
    });
    const centerFmt = typeof c.centerFormatter === "function" ? c.centerFormatter(total) : fmtInt(total);
    out.push(`<text x="${r2(cx)}" y="${r2(cy + 1)}" text-anchor="middle" font-family="${FONT}" font-size="17" font-weight="bold" fill="${esc(P.ink)}">${esc(centerFmt)}</text>`);
    out.push(`<text x="${r2(cx)}" y="${r2(cy + 14)}" text-anchor="middle" font-family="${FONT}" font-size="7.2" fill="${esc(P.muted)}">${esc(c.centerLabel || tr("chart.total"))}</text>`);
    const lx = cx + r + 30;
    const legend = slices.slice(0, 8);
    const rowH = 15;
    let ly = Math.max(24, cy - (legend.length * rowH) / 2 + 9);
    legend.forEach((s) => {
      const pct = Math.round((s.value / total) * 100);
      const label = s.label.length > 22 ? s.label.slice(0, 21) + "…" : s.label;
      out.push(`<rect x="${r2(lx)}" y="${r2(ly - 7)}" width="8.5" height="8.5" rx="2" fill="${esc(s.color)}"/>`);
      out.push(`<text x="${r2(lx + 14)}" y="${r2(ly)}" font-family="${FONT}" font-size="8.4" fill="${esc(P.inkSoft)}">${esc(label)}</text>`);
      out.push(`<text x="${r2(width - 12)}" y="${r2(ly)}" text-anchor="end" font-family="${FONT}" font-size="8.2" fill="${esc(P.muted)}">${esc(fmtInt(s.value))} · ${esc(fmtPctWhole(pct))}</text>`);
      ly += rowH;
    });
    out.push("</svg>");
    return out.join("");
  }

  /**
   * Annual activity heatmap. Cells with workouts are always visible even when
   * calories are missing (lightest active shade); inactive days are neutral.
   */
  function heatmap(cfg) {
    const c = cfg || {};
    const P = pal();
    const width = Math.max(280, Number(c.width) || 480);
    const height = Math.max(120, Number(c.height) || 134);
    const grid = c.grid;
    const weeks = grid && Array.isArray(grid.weeks) ? grid.weeks : [];
    if (!weeks.length) return placeholder(width, height, tr("chart.noActivityDays"), P);
    const left = 28, right = 8, top = 16, bottom = 24, gap = 1.6;
    const nW = weeks.length;
    const cell = Math.max(3.5, Math.min((width - left - right - gap * (nW - 1)) / nW, (height - top - bottom - gap * 6) / 7));
    const heat = P.heat;
    const labels = window.Focus.Stats.weekdayLabels(c.weekStartsOn);
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
    out.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${esc(P.pageBg)}"/>`);
    // month labels
    (grid.monthAtWeek || []).forEach((m, wi) => {
      if (!m) return;
      const prev = wi > 0 ? grid.monthAtWeek[wi - 1] : null;
      if (prev && prev.month === m.month) return;
      const x = left + wi * (cell + gap);
      if (wi > nW - 4) return;
      out.push(`<text x="${r2(x)}" y="10" font-family="${FONT}" font-size="6.8" fill="${esc(P.muted)}">${esc(m.label)}</text>`);
    });
    labels.forEach((lb, di) => {
      out.push(`<text x="${left - 5}" y="${r2(top + di * (cell + gap) + cell - 1.4)}" text-anchor="end" font-family="${FONT}" font-size="6.1" fill="${esc(P.muted)}">${esc(lb)}</text>`);
    });
    weeks.forEach((week, wi) => {
      (week || []).forEach((day, di) => {
        if (!day) return;
        const x = left + wi * (cell + gap);
        const y = top + di * (cell + gap);
        const active = Number(day.workouts) > 0;
        const fill = active ? heat[clamp(Math.max(1, Number(day.level) || 0), 1, 5)] : heat[0];
        out.push(`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(cell)}" height="${r2(cell)}" rx="1.4" fill="${esc(fill)}"/>`);
      });
    });
    const ly = height - 9;
    out.push(`<text x="${left}" y="${ly + 2}" font-family="${FONT}" font-size="6.8" fill="${esc(P.muted)}">${esc(tr("chart.legend.noActivity"))}</text>`);
    let lx = left + 46;
    out.push(`<rect x="${lx}" y="${ly - 6}" width="7" height="7" rx="1.4" fill="${esc(heat[0])}"/>`);
    lx += 11;
    out.push(`<text x="${lx}" y="${ly + 2}" font-family="${FONT}" font-size="6.8" fill="${esc(P.muted)}">${esc(tr("chart.legend.less"))}</text>`);
    lx += 21;
    for (let level = 1; level <= 5; level++) {
      out.push(`<rect x="${lx}" y="${ly - 6}" width="7" height="7" rx="1.4" fill="${esc(heat[level])}"/>`);
      lx += 10;
    }
    out.push(`<text x="${lx + 1}" y="${ly + 2}" font-family="${FONT}" font-size="6.8" fill="${esc(P.muted)}">${esc(tr("chart.legend.more"))}</text>`);
    out.push("</svg>");
    return out.join("");
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfCharts = {
    esc,
    compact,
    barChart,
    lineChart,
    donutChart,
    heatmap
  };
})();
