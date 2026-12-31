/* =========================================================================
 * Focus.Charts — dependency-free SVG chart library
 * -------------------------------------------------------------------------
 * Charts read their colors from CSS custom properties so light/dark themes
 * need no chart re-configuration. All charts are responsive (viewBox) and
 * expose hover tooltips through a single shared tooltip element.
 * ========================================================================= */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  let gradientSeq = 0;

  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => { const i = I(); return i ? i.t(key, params) : key; };

  /* ---------------- helpers ---------------- */

  function el(tag, attrs, children) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    (children || []).forEach((c) => {
      if (c == null) return;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return n;
  }

  function cssVar(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }
  /* Read the theme colors once per chart render - a single
   * getComputedStyle call instead of one forced style recalc per color.
   * Re-read on every render call so theme switches stay correct. */
  function themeVars() {
    const cs = getComputedStyle(document.documentElement);
    const get = (n, f) => cs.getPropertyValue(n).trim() || f;
    const v = {
      accent: get("--accent", "#6366f1"),
      accent2: get("--accent-2", "#8b5cf6"),
      success: get("--success", "#10b981"),
      info: get("--info", "#0ea5e9"),
      warn: get("--warn", "#f59e0b"),
      grid: get("--chart-grid", "#e8eaf3"),
      textFaint: get("--text-faint", "#9499ab")
    };
    v.chart1 = get("--chart-1", v.accent);
    v.chart2 = get("--chart-2", v.accent2);
    v.chart3 = get("--chart-3", v.success);
    v.chart4 = get("--chart-4", v.info);
    v.chart5 = get("--chart-5", v.warn);
    return v;
  }

  /* Draw-in animations are gated by the Settings toggle and reduced-motion. */
  const animsOn = () =>
    !document.documentElement.classList.contains("no-anim") &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function compact(n) {
    if (n == null || !isFinite(n)) return "—";
    const abs = Math.abs(n);
    const i = I();
    const num = (value, maxDp) => (i && i.formatNumber)
      ? i.formatNumber(value, { maximumFractionDigits: maxDp })
      : null;
    if (abs >= 1e6) {
      const s = num ? num(n / 1e6, 1) : (n / 1e6).toFixed(1).replace(/\.0$/, "");
      return s + "M";
    }
    if (abs >= 1e4) {
      const s = num ? num(n / 1e3, 1) : (n / 1e3).toFixed(1).replace(/\.0$/, "");
      return s + "k";
    }
    if (abs >= 1e3) {
      const s = num ? num(n / 1e3, 2) : (n / 1e3).toFixed(2).replace(/\.0+$/, "").replace(/\.$/, "");
      return s + "k";
    }
    return num ? num(Math.round(n), 0) : String(Math.round(n));
  }

  /* Phone charts can pass padLeft: "fit" so the y-axis tick labels start at
   * the chart's left edge, matching the card text margin. */
  function fitPadLeft(labels, fontAxis) {
    let maxW = 0;
    for (const label of labels) {
      let w = 0;
      for (const ch of String(label)) {
        w += /[.,:;'’]/.test(ch) ? 0.3 : ch === " " ? 0.28 : /[0-9]/.test(ch) ? 0.58 : 0.56;
      }
      maxW = Math.max(maxW, w * fontAxis);
    }
    return Math.ceil(maxW) + 9;
  }
  function resolvePadLeft(option, labels, fontAxis) {
    if (option === "fit") return phoneViewport() ? fitPadLeft(labels, fontAxis) : 44;
    return Number.isFinite(Number(option)) ? Number(option) : 44;
  }

  const tooltipEl = () => document.getElementById("chartTooltip");

  function phoneViewport() {
    try { return !!(window.matchMedia && window.matchMedia("(max-width: 767px)").matches); }
    catch (e) { return false; }
  }

  /* Real container width on phones keeps labels at their declared px size;
   * desktop containers keep the original 640-unit viewBox untouched. */
  function chartWidth(container) {
    // Only phones use the real container width. Tablets and desktop keep the
    // original 640 viewBox, even when a desktop two-column card is narrower
    // than 560px.
    if (!phoneViewport()) return 640;
    const cw = container && container.clientWidth ? Math.round(container.clientWidth) : 0;
    return cw > 0 ? Math.max(220, cw) : 640;
  }

  const chartRegistry = [];
  function rememberChart(container, draw, W) {
    container._chartW = W;
    container._chartPhone = phoneViewport();
    container._chartDraw = draw;
    if (!chartRegistry.includes(container)) chartRegistry.push(container);
  }
  let chartResizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(chartResizeTimer);
    chartResizeTimer = setTimeout(() => {
      const phone = phoneViewport();
      for (let i = chartRegistry.length - 1; i >= 0; i--) {
        const c = chartRegistry[i];
        if (!c || !c.isConnected) { chartRegistry.splice(i, 1); continue; }
        if (!c.clientWidth) continue;
        const want = chartWidth(c);
        // Redraw when the width changes OR when crossing the phone/desktop
        // breakpoint (axis label formats depend on the viewport, not width).
        if ((phone !== !!c._chartPhone || Math.abs(want - (c._chartW || 0)) >= 20) && typeof c._chartDraw === "function") {
          try { c._chartDraw(); } catch (e) { /* best-effort redraw */ }
        }
      }
    }, 160);
  }, { passive: true });

  function showTip(html, x, y) {
    const t = tooltipEl();
    if (!t) return;
    t.innerHTML = html;
    t.hidden = false;
    t.style.left = "0px";
    t.style.top = "0px";
    const r = t.getBoundingClientRect();
    const pad = 14, edge = 8;
    const vw = window.innerWidth, vh = window.innerHeight;
    let tx = x + pad;
    let ty = y - r.height - 10;
    if (tx + r.width > vw - edge) tx = x - r.width - pad;
    if (tx < edge) tx = edge;
    if (tx + r.width > vw - edge) tx = Math.max(edge, vw - edge - r.width);
    if (ty < edge) ty = y + pad;
    if (ty + r.height > vh - edge) ty = Math.max(edge, vh - edge - r.height);
    t.style.left = tx + "px";
    t.style.top = ty + "px";
  }
  // Node whose tooltip was opened by a touch/pen tap. Compatibility mouse
  // events after a tap must not dismiss it; a real mouse move, outside tap,
  // scroll or Escape clears it normally.
  let touchTipNode = null;

  function hideTip() {
    touchTipNode = null;
    const t = tooltipEl();
    if (t) t.hidden = true;
  }

  let tipDismissBound = false;
  function bindTipDismiss() {
    if (tipDismissBound) return;
    tipDismissBound = true;
    document.addEventListener("pointerdown", hideTip);
    window.addEventListener("scroll", hideTip, { passive: true, capture: true });
  }

  function bindTip(node, html, keyboard) {
    // Keyboard focus shows the tooltip anchored to the element's centre.
    const centerTip = () => {
      const r = node.getBoundingClientRect ? node.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      touchTipNode = null;
      showTip(html, r.left + r.width / 2, r.top + Math.min(r.height / 2, 24));
    };
    // A real mouse movement takes ownership back from a previous touch tap.
    node.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse" && touchTipNode) touchTipNode = null;
    });
    node.addEventListener("mousemove", (e) => {
      if (touchTipNode === node) return;
      showTip(html, e.clientX, e.clientY);
    });
    node.addEventListener("mouseleave", () => {
      if (touchTipNode) return;
      hideTip();
    });
    node.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      e.stopPropagation();
      touchTipNode = node;
      showTip(html, e.clientX, e.clientY);
    });
    node.addEventListener("pointercancel", hideTip);
    // Only keyboard controls receive focus/blur/key listeners. Decorative
    // shapes stay pointer-only and never become stray tab stops.
    if (!keyboard) return;
    node.addEventListener("focus", () => {
      if (touchTipNode === node) return; // touch tap keeps its own position
      centerTip();
    });
    node.addEventListener("blur", () => { hideTip(); });
    node.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        centerTip();
      } else if (e.key === "Escape") {
        hideTip();
      }
    });
  }

  function plainText(html) {
    return String(html == null ? "" : html).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  /** Full accessible description: chart title plus every visible series value. */
  function chartAriaLabel(labels, series, opts) {
    const fmt = opts.valueFmt || ((x) => x);
    const title = opts.title ? String(opts.title) : "";
    const base = title || series.map((s) => s.name).join(tr("views1.chart.vs"));
    const details = series.map((s) => {
      const vals = labels.map((lb, i) => {
        const v = s.values ? s.values[i] : null;
        if (v == null || !Number.isFinite(Number(v))) return null;
        return `${lb} ${fmt(v)}`;
      }).filter(Boolean);
      return vals.length ? `${s.name}: ${vals.join(", ")}` : s.name;
    }).join("; ");
    return details ? `${base} — ${details}` : base;
  }

  function slotAriaLabel(opts, tipHTML) {
    const text = plainText(tipHTML);
    return opts.title ? `${opts.title} — ${text}` : text;
  }

  function emptyChart(container, msg) {
    const text = msg || tr("views1.chart.empty");
    container.innerHTML = '<div class="chart-empty"><span>📭</span><div>' + text + "</div></div>";
  }

  /* Faint minor grid: splits every major y-interval in four so small changes
   * read against something without adding label noise. Same grid color as
   * the majors, only more transparent. */
  function minorGrid(svg, pad, W, plotH, majors, grid, minorPer) {
    const per = minorPer || 4;
    for (let i = 0; i < majors; i++) {
      for (let k = 1; k < per; k++) {
        const y = pad.t + plotH - (plotH * (i + k / per)) / majors;
        svg.appendChild(el("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: grid, "stroke-width": 1, opacity: 0.35, class: "grid-minor" }));
      }
    }
  }

  /* ---------------- bar chart ---------------- */

  /* Bar with rounded top corners that always stays inside its own box:
   * the radius shrinks for narrow or very short bars, so zero/tiny months
   * never spill below the baseline. */
  function topRoundedBarPath(x, y, w, h, r) {
    if (!(h > 0) || !(w > 0)) return "";
    const base = y + h;
    const rr = Math.max(0, Math.min(r == null ? 5 : r, w / 2, h));
    if (rr <= 0) return `M${x} ${base}L${x} ${y}L${x + w} ${y}L${x + w} ${base}Z`;
    return `M${x} ${base}L${x} ${y + rr}Q${x} ${y} ${x + rr} ${y}L${x + w - rr} ${y}Q${x + w} ${y} ${x + w} ${y + rr}L${x + w} ${base}Z`;
  }

  /**
   * opts: { labels[], series: [{name, values[], color}], height, unit,
   *         valueFmt(v), yFmt, highlight: [idx...], gridLines: 4,
   *         stacked: bool — stack the series bottom-up per label (one bar
   *           per label, segments in series order) with the axis scaled to
   *           the tallest stack; stackTotals: bool — print the stack total
   *           above each bar; stackTip(i, label, series, colors) — custom
   *           hover HTML for a whole stacked column (e.g. counts +
      *         percentages for every segment); without it each segment
   *           shows only its own value; yFmt(v) — custom y-axis tick labels
   *           (default: compact numbers, e.g. hours with one decimal);
   *         currentColumn: idx — highlight one stacked column (bar) with a
   *           soft blurred primary-color glow and accent its x label (e.g. today);
   *         xLabels: [axis strings] — optional shorter axis text (tooltips keep
   *           labels); allXLabels: bool — keep every x label in dense mode }
   */
  function barChart(container, labels, series, opts = {}) {
    if (!labels.length) { emptyChart(container); return; }
    const H = opts.height || 240;
    const W = chartWidth(container);
    const dense = W < 560;
    const fontAxis = dense ? 11 : 10.5;
    const stackSum = (i) => series.reduce((a, s) => a + (Number(s.values[i]) || 0), 0);
    const max = opts.stacked
      ? Math.max(1, ...labels.map((_, i) => stackSum(i)))
      : Math.max(1, ...series.flatMap((s) => s.values), 1);
    const nice = niceMax(max);
    const gridLines = 4;
    const yFmt = opts.yFmt || compact;
    const yTickLabels = [];
    for (let i = 0; i <= gridLines; i++) yTickLabels.push(String(yFmt((nice * i) / gridLines)));
    const padLeft = resolvePadLeft(opts.padLeft, yTickLabels, fontAxis);
    const pad = { t: 14, r: 8, b: 26, l: padLeft };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;
    const n = labels.length;
    const rawXLabels = typeof opts.xLabels === "function" ? opts.xLabels() : opts.xLabels;
    const axisLabels = Array.isArray(rawXLabels) && rawXLabels.length === labels.length ? rawXLabels : labels;
    // An empty highlight array means "nothing is excluded": treat it as no
    // dimming so December (no future months) renders every bar at full opacity.
    const hl = Array.isArray(opts.highlight) && opts.highlight.length ? opts.highlight : null;
    const groupW = plotW / n;
    const barGap = dense ? (series.length > 1 ? 1.5 : 0) : 3;
    const barW = dense
      ? Math.min(34, series.length > 1
        ? Math.max(3, (groupW - 2) / series.length - barGap)
        : Math.max(4, groupW * 0.62))
      : Math.min(34, ((groupW - 6) / series.length) - barGap);

    const t = themeVars();
    const accent = t.accent;
    const grid = t.grid;
    const textFaint = t.textFaint;
    // Theme chart palette: each theme paints its own 5 series colors.
    const palette = [t.chart1, t.chart2, t.chart3, t.chart4, t.chart5];
    // Hoisted: matchMedia re-queries on every bar when left inline.
    const anim = animsOn();

    const colors = series.map((s, i) => s.color || palette[i % palette.length]);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": chartAriaLabel(labels, series, opts) });

    // grid + y labels (a caller-supplied yFmt renders converted units —
    // e.g. hours — while the bars keep their own scale)
    for (let i = 0; i <= gridLines; i++) {
      const y = pad.t + plotH - (plotH * i) / gridLines;
      svg.appendChild(el("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: grid, "stroke-width": 1, class: "grid-major" }));
      const label = yTickLabels[i];
      const t = el("text", { x: pad.l - 8, y: y + 4, "text-anchor": "end", "font-size": fontAxis, fill: textFaint });
      t.textContent = label;
      svg.appendChild(t);
    }
    minorGrid(svg, pad, W, plotH, gridLines, grid);

    // bars (grouped side-by-side, or one bottom-up stack per label)
    labels.forEach((lb, i) => {
      if (opts.stacked) {
        const total = series.reduce((a, s) => a + (Number(s.values[i]) || 0), 0);
        const bw = Math.min(38, groupW * 0.55);
        const x = pad.l + i * groupW + groupW / 2 - bw / 2;
        const baseY = pad.t + plotH;
        const firstBarIndex = svg.childNodes.length;
        let y = baseY;
        let topSi = -1;
        series.forEach((s, si) => { if (Number(s.values[i]) > 0) topSi = si; });
        series.forEach((s, si) => {
          const v = Number(s.values[i]) || 0;
          if (!(v > 0)) return;
          const bh = Math.max(2, (v / nice) * plotH);
          y -= bh;
          const dim = hl && !hl.includes(i) ? 0.4 : 0.88;
          const delay = anim ? `--bd:${Math.min(i * 35, 420)}ms` : "";
          // Only the topmost segment gets rounded top corners (and only
          // when it is tall enough for the curve to fit inside it).
          const bar = (si === topSi && bh > 6)
            ? el("path", {
              d: topRoundedBarPath(x, y, bw, bh, 5),
              fill: colors[si], opacity: dim, style: delay,
              tabindex: "-1", "aria-hidden": "true", focusable: "false"
            })
            : el("rect", {
              x, y, width: bw, height: bh, fill: colors[si], opacity: dim, style: delay,
              tabindex: "-1", "aria-hidden": "true", focusable: "false"
            });
          bindTip(bar, opts.stackTip ? opts.stackTip(i, lb, series, colors) : tipForSeries(s, lb, v, opts, accent));
          svg.appendChild(bar);
        });
        if (opts.stackTotals && total > 0) {
          const t = el("text", { x: x + bw / 2, y: y - 6, "text-anchor": "middle", "font-size": fontAxis, "font-weight": 700, fill: textFaint });
          t.textContent = compact(total);
          svg.appendChild(t);
        }
        // Current column (e.g. today's weekday): a faint blurred glow in the
        // primary color behind the bar — no hard border. Empty stacks keep a
        // small soft baseline glow so the current day stays visible.
        if (Number.isInteger(opts.currentColumn) && opts.currentColumn === i) {
          const topY = total > 0 ? y : baseY - 5;
          const glow = el("rect", {
            x: x - 3, y: topY - 2, width: bw + 6, height: Math.max(4, baseY - topY) + 2,
            rx: 8, ry: 8, fill: accent, stroke: "none", opacity: 0.28,
            style: "filter: blur(5px)", "pointer-events": "none", class: "bar-current-day", "data-column": i
          });
          const anchor = svg.childNodes[firstBarIndex] || null;
          svg.insertBefore(glow, anchor);
        }
        return;
      }
      series.forEach((s, si) => {
        const v = s.values[i];
        if (v == null) return;
        const bh = Math.max(v > 0 ? 2 : 0, (v / nice) * plotH);
        if (!(bh > 0)) return; // zero month: no bar, never a stray shape under the axis
        const x = pad.l + i * groupW + groupW / 2 - (series.length * barW + (series.length - 1) * barGap) / 2 + si * (barW + barGap);
        const y = pad.t + plotH - bh;
        const bar = el("path", {
          d: topRoundedBarPath(x, y, barW, bh, 5),
          fill: colors[si],
          opacity: hl && !hl.includes(i) ? 0.4 : 0.88,
          style: anim ? `--bd:${Math.min((i + si) * 35, 420)}ms` : "",
          tabindex: "-1", "aria-hidden": "true", focusable: "false"
        });
        bindTip(bar, tipForSeries(s, lb, v, opts, accent));
        svg.appendChild(bar);
      });
    });
    if (anim) svg.setAttribute("class", "anim-bars");

    // Keyboard data points: one named, focusable slot per category. Decorative
    // bars stay out of the tab order; focusing a slot exposes category+values.
    labels.forEach((lb, i) => {
      let slotHTML;
      if (typeof opts.stackTip === "function") {
        slotHTML = opts.stackTip(i, lb, series, colors);
      } else {
        const rows = series.map((s, si) => {
          const v = s.values[i];
          if (v == null) return "";
          const color = colors[si];
          const val = (opts.valueFmt || ((x) => x))(v);
          return `<div class="row"><span class="sw" style="background:${color}"></span>${s.name}: <strong>${val}</strong></div>`;
        }).join("");
        slotHTML = `<b>${lb}</b>${rows}`;
      }
      const a11yLabel = slotAriaLabel(opts, slotHTML);
      // Stacked columns already expose their segments as visual path/rect
      // marks, so their keyboard slot is a small circle at the column centre;
      // this keeps data-shape queries (paths/rects) free of extra overlay
      // shapes. Grouped bar charts keep the full-column transparent rect.
      const slot = opts.stacked
        ? el("circle", {
          cx: pad.l + i * groupW + groupW / 2, cy: pad.t + plotH / 2,
          r: Math.min(9, Math.max(2, groupW / 3)),
          fill: "transparent", class: "bar-slot", tabindex: "0", role: "img", "aria-label": a11yLabel
        })
        : el("rect", {
          x: pad.l + i * groupW, y: pad.t, width: Math.max(1, groupW), height: plotH,
          fill: "transparent", class: "bar-slot", tabindex: "0", role: "img", "aria-label": a11yLabel
        });
      bindTip(slot, slotHTML, true);
      svg.appendChild(slot);
    });

    // x labels
    const every = opts.allXLabels ? 1 : (dense
      ? Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 28))))
      : (n > 24 ? 3 : n > 12 ? 2 : 1));
    const axisMaxLen = Math.max(1, ...axisLabels.map((lb) => String(lb).length));
    const minLabelGap = opts.allXLabels ? Math.max(10, axisMaxLen * 7 + 4) : 20;
    let lastLabelX = -Infinity;
    axisLabels.forEach((lb, i) => {
      const isCurrent = Number.isInteger(opts.currentColumn) && opts.currentColumn === i;
      if (i % every !== 0 && i !== n - 1 && !isCurrent) return;
      const x = pad.l + i * groupW + groupW / 2;
      if (dense && x - lastLabelX < minLabelGap && !isCurrent) return;
      lastLabelX = x;
      const attrs = { x, y: H - 8, "text-anchor": "middle", "font-size": fontAxis, fill: isCurrent ? accent : textFaint };
      if (isCurrent) { attrs["font-weight"] = 600; attrs.class = "bar-current-label"; }
      const t = el("text", attrs);
      t.textContent = String(lb);
      svg.appendChild(t);
    });

    container.innerHTML = "";
    container.appendChild(svg);
    rememberChart(container, () => barChart(container, labels, series, opts), W);
  }

  function tipForSeries(s, label, v, opts, fallbackColor) {
    const color = s.color || fallbackColor;
    const val = (opts.valueFmt || ((x) => x))(v);
    return `<b>${label}</b><div class="row"><span class="sw" style="background:${color}"></span>${s.name}: <strong>${val}</strong></div>`;
  }

  function niceMax(v) {
    if (v <= 5) return 5;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    // Finer steps (1,1.2,1.5,2,2.5,3,4,5,6,8,10) keep the axis close to the
    // data so lines/bars fill the chart instead of hugging the bottom — e.g.
    // 61,000 kcal caps at 80k, not 100k.
    const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    return (steps.find((s) => f <= s) || 10) * p;
  }

  /* ---------------- line / area chart ---------------- */

  /**
   * opts: { height, area: bool, unit, valueFmt, colors[], fillId, yFmt,
   *         xLabels[], xValues[], projectionFrom, dashedSeries[],
   *         tipFmt(i, label, series, colors, fmt) — custom hover rows }
   * Per-series display hints (both optional, both default to full prominence):
   *   s.opacity (0-1) — stroke + dot opacity for that series only.
   *   s.points (bool)  — draw a filled dot at every non-null value.
   *   hoverSlot (bool) — replace the small per-point hit circles with one
   *     invisible hit area per index covering the full column height, so the
   *     tip shows anywhere over the month — never just on the wavy line.
   *     Unchanged: only indexes with a value get a hit area, and the
   *     tooltip content is identical.
   */
  function lineChart(container, labels, series, opts = {}) {
    if (!labels.length) { emptyChart(container); return; }
    const rawXLabels = typeof opts.xLabels === "function" ? opts.xLabels() : opts.xLabels;
    const xLabels = Array.isArray(rawXLabels) && rawXLabels.length === labels.length ? rawXLabels : labels;
    const projectionFrom = Number.isInteger(opts.projectionFrom) ? opts.projectionFrom : null;
    const dashedSeries = new Set(opts.dashedSeries || []);
    const rawX = Array.isArray(opts.xValues) && opts.xValues.length === labels.length ? opts.xValues.map(Number) : null;
    const xDomain = Array.isArray(opts.xDomain) && opts.xDomain.length === 2 && opts.xDomain.every(Number.isFinite) ? opts.xDomain : null;
    const xMin = xDomain ? xDomain[0] : rawX ? Math.min(...rawX) : 0;
    const xMax = xDomain ? xDomain[1] : rawX ? Math.max(...rawX) : Math.max(1, labels.length - 1);
    const H = opts.height || 240;
    const W = chartWidth(container);
    const dense = W < 560;
    const fontAxis = dense ? 11 : 10.5;
    const finiteValues = series.flatMap((s) => s.values).filter((v) => v != null && Number.isFinite(v));
    const dataMax = finiteValues.length ? Math.max(...finiteValues) : 1;
    const dataMin = finiteValues.length ? Math.min(...finiteValues) : 0;
    const domainMin = Number.isFinite(Number(opts.yMin)) ? Math.min(Number(opts.yMin), dataMin) : Math.min(0, dataMin);
    const rawMax = Number.isFinite(Number(opts.yMax)) ? Math.max(Number(opts.yMax), dataMax) : dataMax;
    const domainMax = Math.max(domainMin + 1, rawMax);
    const nice = niceMax(domainMax - domainMin);
    const yTickLabels = [];
    for (let i = 0; i <= 4; i++) yTickLabels.push(String(compact(domainMin + (nice * i) / 4)));
    const padLeft = resolvePadLeft(opts.padLeft, yTickLabels, fontAxis);
    const pad = { t: 14, r: 10, b: 26, l: padLeft };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;
    const n = labels.length;
    const step = plotW / Math.max(1, n - 1);
    const t = themeVars();
    const accent = t.accent;
    const grid = t.grid;
    const textFaint = t.textFaint;
    // Theme chart palette: each theme paints its own 5 series colors.
    const palette = [t.chart1, t.chart2, t.chart3, t.chart4, t.chart5];

    const colors = series.map((s, i) => s.color || palette[i % palette.length]);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": chartAriaLabel(labels, series, opts) });

    for (let i = 0; i <= 4; i++) {
      const y = pad.t + plotH - (plotH * i) / 4;
      svg.appendChild(el("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: grid, "stroke-width": 1, class: "grid-major" }));
      const t = el("text", { x: pad.l - 8, y: y + 4, "text-anchor": "end", "font-size": fontAxis, fill: textFaint });
      t.textContent = yTickLabels[i];
      svg.appendChild(t);
    }
    minorGrid(svg, pad, W, plotH, 4, grid);

    const xAt = (value) => pad.l + ((value - xMin) / Math.max(1e-9, xMax - xMin)) * plotW;
    const xOf = (i) => rawX ? xAt(rawX[i]) : pad.l + (n === 1 ? plotW / 2 : (i / Math.max(1, n - 1)) * plotW);
    const yOf = (v) => pad.t + plotH - ((v - domainMin) / nice) * plotH;
    if (rawX && Number.isFinite(opts.currentX) && opts.currentX >= xMin && opts.currentX <= xMax) {
      const x = xAt(opts.currentX);
      svg.appendChild(el("line", { x1: x, y1: pad.t, x2: x, y2: pad.t + plotH, stroke: accent, "stroke-width": 1.5, "stroke-dasharray": "3 4", opacity: 0.7, class: "chart-current-marker" }));
    }

    const defs = el("defs", {});
    const hasNull = series.some((s) => s.values.some((v) => v == null));
    const gradientBase = (opts.fillId || "chart") + "-" + (++gradientSeq);
    series.forEach((s, si) => {
      const gid = "grad-" + gradientBase + "-" + si;
      const g = el("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
      g.appendChild(el("stop", { offset: "0%", "stop-color": colors[si], "stop-opacity": 0.28 }));
      g.appendChild(el("stop", { offset: "100%", "stop-color": colors[si], "stop-opacity": 0.01 }));
      defs.appendChild(g);
      if (opts.area !== false && !hasNull) {
        const pts = s.values.map((v, i) => `${xOf(i)},${yOf(v)}`);
        const area = el("path", {
          d: `M${xOf(0)},${pad.t + plotH}L${pts.join("L")}L${xOf(n - 1)},${pad.t + plotH}Z`,
          fill: `url(#${gid})`, stroke: "none", class: "area", "aria-hidden": "true"
        });
        svg.appendChild(area);
      }
    });
    svg.appendChild(defs);

    series.forEach((s, si) => {
      // Split the series at null values so missing data shows a gap,
      // not a NaN path or a misleading dip to zero.
      const seriesOpacity = Number.isFinite(s.opacity) ? Math.max(0, Math.min(1, s.opacity)) : 1;
      const seriesWidth = Number.isFinite(s.width) ? s.width : (dashedSeries.has(si) ? 2 : 2.5);
      const pointR = Number.isFinite(s.pointR) ? s.pointR : 3;
      let seg = [];
      const flush = () => {
        if (!seg.length) return;
        if (seg.length === 1) {
          svg.appendChild(el("circle", { cx: seg[0][0], cy: seg[0][1], r: pointR + 1, fill: colors[si], opacity: seriesOpacity, "aria-hidden": "true" }));
        } else {
          svg.appendChild(el("path", { d: smoothPath(seg), fill: "none", stroke: colors[si], opacity: seriesOpacity, "stroke-width": seriesWidth, "stroke-dasharray": dashedSeries.has(si) ? "7 5" : null, "stroke-linecap": "round", "stroke-linejoin": "round", class: "ln" + (dashedSeries.has(si) ? " ln-projection" : ""), pathLength: 1000, "aria-hidden": "true" }));
        }
        seg = [];
      };
      s.values.forEach((v, i) => {
        if (v == null) { flush(); return; }
        seg.push([xOf(i), yOf(v)]);
      });
      flush();

      // Dots mark real readings; secondary series normally omit them so the
      // primary series stays visually dominant.
      if (s.points) {
        s.values.forEach((v, i) => {
          if (v == null) return;
          svg.appendChild(el("circle", { cx: xOf(i), cy: yOf(v), r: pointR, fill: colors[si], opacity: seriesOpacity, class: "pt", "aria-hidden": "true" }));
        });
      }

      // hover nodes (only where a value exists) — skipped when hoverSlot
      // covers the whole column with a single generous hit area instead.
      if (!opts.hoverSlot) {
        s.values.forEach((v, i) => {
          if (v == null) return;
          const html = typeof opts.tipFmt === "function"
            ? opts.tipFmt(i, labels[i], series, colors, opts.valueFmt || ((x) => x))
            : series.map((ss, ssI) => {
              const vv = ss.values[i];
              return `<div class="row"><span class="sw" style="background:${colors[ssI]}"></span>${ss.name}: <strong>${(opts.valueFmt || ((x) => x))(vv)}</strong></div>`;
            }).join("");
          const tipHTML = `<b>${labels[i]}</b>${html}`;
          const hit = el("circle", {
            cx: xOf(i), cy: yOf(v), r: 11, fill: "transparent", class: "point-slot",
            tabindex: "0", role: "img", "aria-label": slotAriaLabel(opts, tipHTML)
          });
          // tipFmt(i, label, series, colors, fmt) lets a caller add per-point
          // context (e.g. a sample count) to the shared tooltip style.
          bindTip(hit, tipHTML, true);
          svg.appendChild(hit);
        });
      }
    });

    // hoverSlot: one invisible hit area per index with data, spanning the
    // full plot height between neighboring column midpoints — hovering
    // anywhere in the month column shows the same tooltip as hovering the
    // point itself, so a steep or wavy line stays easy to read.
    if (opts.hoverSlot) {
      const xs = labels.map((_, i) => xOf(i));
      labels.forEach((lb, i) => {
        if (!series.some((s) => s.values[i] != null)) return;
        const lo = i === 0 ? pad.l : (xs[i - 1] + xs[i]) / 2;
        const hi = i === xs.length - 1 ? W - pad.r : (xs[i] + xs[i + 1]) / 2;
        const html = typeof opts.tipFmt === "function"
          ? opts.tipFmt(i, labels[i], series, colors, opts.valueFmt || ((x) => x))
          : series.map((ss, ssI) => {
            const vv = ss.values[i];
            return `<div class="row"><span class="sw" style="background:${colors[ssI]}"></span>${ss.name}: <strong>${(opts.valueFmt || ((x) => x))(vv)}</strong></div>`;
          }).join("");
        const tipHTML = `<b>${labels[i]}</b>${html}`;
        const hit = el("rect", {
          x: lo, y: pad.t, width: Math.max(1, hi - lo), height: plotH, fill: "transparent",
          class: "hover-slot", tabindex: "0", role: "img", "aria-label": slotAriaLabel(opts, tipHTML)
        });
        bindTip(hit, tipHTML, true);
        svg.appendChild(hit);
      });
    }

    if (animsOn()) svg.setAttribute("class", "anim-line");

    // Fixed x ticks support calendar axes; otherwise thin dense point labels to ~7.
    // xMinorTicks (optional): faint vertical grid lines without labels for
    // weekly divisions between labeled months. xTickGrid (optional): draw
    // faint vertical grid lines behind labeled major ticks too.
    if (Array.isArray(opts.xMinorTicks)) {
      opts.xMinorTicks.forEach((value) => {
        if (!Number.isFinite(value) || value < xMin || value > xMax) return;
        svg.insertBefore(el("line", { x1: xAt(value), y1: pad.t, x2: xAt(value), y2: pad.t + plotH, stroke: grid, "stroke-width": 1, opacity: 0.45, class: "grid-x-minor" }), svg.firstChild);
      });
    }
    if (Array.isArray(opts.xTicks)) {
      if (opts.xTickGrid) {
        opts.xTicks.forEach((tick) => {
          if (!tick || !Number.isFinite(tick.value) || tick.value < xMin || tick.value > xMax) return;
          svg.insertBefore(el("line", { x1: xAt(tick.value), y1: pad.t, x2: xAt(tick.value), y2: pad.t + plotH, stroke: grid, "stroke-width": 1, opacity: 0.8, class: "grid-x-major" }), svg.firstChild);
        });
      }
      let lastTickX = -Infinity;
      opts.xTicks.forEach((tick) => {
        if (!tick || !Number.isFinite(tick.value) || tick.value < xMin || tick.value > xMax) return;
        const x = xAt(tick.value);
        if (dense && x - lastTickX < 42) return;
        lastTickX = x;
        const anchor = dense && x > W - pad.r - 24 ? "end" : (dense && x < pad.l + 24 ? "start" : "middle");
        const t = el("text", { x, y: H - 8, "text-anchor": anchor, "font-size": dense ? 11 : 10, fill: textFaint });
        t.textContent = String(tick.label);
        svg.appendChild(t);
      });
    } else {
      const maxLabels = dense ? Math.max(2, Math.min(7, Math.floor(plotW / 46))) : 7;
      const every = opts.allXLabels ? 1 : Math.max(1, Math.ceil(n / maxLabels));
      const axisMaxLen = Math.max(1, ...xLabels.map((lb) => String(lb).length));
      const minLabelGap = opts.allXLabels ? Math.max(10, axisMaxLen * 7 + 4) : 36;
      let lastLabelX = -Infinity;
      xLabels.forEach((lb, i) => {
        if (i % every !== 0 && i !== n - 1) return;
        const x = xOf(i);
        if (dense && x - lastLabelX < minLabelGap) return;
        lastLabelX = x;
        const t = el("text", { x, y: H - 8, "text-anchor": "middle", "font-size": fontAxis, fill: textFaint });
        t.textContent = String(lb);
        svg.appendChild(t);
      });
    }

    container.innerHTML = "";
    container.appendChild(svg);
    rememberChart(container, () => lineChart(container, labels, series, opts), W);
  }

  /** Catmull-Rom → cubic Bézier smoothing. */
  function smoothPath(pts) {
    if (pts.length < 3) return "M" + pts.map((p) => p.join(",")).join(" L");
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0]},${p2[1]}`;
    }
    return d;
  }

  /* ---------------- lollipop (stem-and-dot) chart ---------------- */

  /**
   * One stem + dot per non-null value; months without data render nothing —
   * an honest gap, never a zero. Suits per-month averages, where a bar would
   * imply volume and a line would imply a continuous trend. Values are
   * expected to be >= 0 (baseline is 0, like the bar chart).
   * opts: { height, valueFmt, tipFmt(i, label, value, fmt) — per-point rows }
   * series: [{ name, values[], color }] (a single series is expected).
   */
  function lollipopChart(container, labels, series, opts = {}) {
    if (!labels.length) { emptyChart(container); return; }
    const s = (series && series[0]) || { name: "", values: [] };
    const H = opts.height || 240;
    const W = chartWidth(container);
    const dense = W < 560;
    const fontAxis = dense ? 11 : 10.5;
    const finite = s.values.filter((v) => v != null && Number.isFinite(v));
    const nice = niceMax(Math.max(1, finite.length ? Math.max(...finite) : 1));
    const yTickLabels = [];
    for (let i = 0; i <= 4; i++) yTickLabels.push(String(compact((nice * i) / 4)));
    const padLeft = resolvePadLeft(opts.padLeft, yTickLabels, fontAxis);
    const pad = { t: 14, r: 8, b: 26, l: padLeft };
    const plotW = W - pad.l - pad.r;
    const plotH = H - pad.t - pad.b;
    const n = labels.length;
    const rawXLabels = typeof opts.xLabels === "function" ? opts.xLabels() : opts.xLabels;
    const axisLabels = Array.isArray(rawXLabels) && rawXLabels.length === labels.length ? rawXLabels : labels;
    const slotW = plotW / n;
    const xOf = (i) => pad.l + (i + 0.5) * slotW;
    const base = pad.t + plotH;
    const yOf = (v) => base - (Math.max(0, v) / nice) * plotH;

    const t = themeVars();
    const color = s.color || t.chart1;
    const grid = t.grid;
    const textFaint = t.textFaint;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": chartAriaLabel(labels, series, opts) });

    for (let i = 0; i <= 4; i++) {
      const y = pad.t + plotH - (plotH * i) / 4;
      svg.appendChild(el("line", { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: grid, "stroke-width": 1, class: "grid-major" }));
      const t = el("text", { x: pad.l - 8, y: y + 4, "text-anchor": "end", "font-size": fontAxis, fill: textFaint });
      t.textContent = yTickLabels[i];
      svg.appendChild(t);
    }
    minorGrid(svg, pad, W, plotH, 4, grid);

    const fmt = opts.valueFmt || ((x) => x);
    s.values.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) return;
      const x = xOf(i), y = yOf(v);
      const delay = `--bd:${Math.min(i * 35, 420)}ms`;
      svg.appendChild(el("line", { x1: x, y1: base, x2: x, y2: y, stroke: color, "stroke-width": 2.5, "stroke-linecap": "round", class: "stem", style: delay, "aria-hidden": "true" }));
      svg.appendChild(el("circle", { cx: x, cy: y, r: 5.5, fill: color, class: "pop", style: delay, "aria-hidden": "true" }));
      const html = typeof opts.tipFmt === "function"
        ? opts.tipFmt(i, labels[i], v, fmt)
        : `<div class="row"><span class="sw" style="background:${color}"></span>${s.name}: <strong>${fmt(v)}</strong></div>`;
      // Full-slot invisible hit area: hovering anywhere in the month column
      // (stem, dot or the empty space around them) shows the same tip, so the
      // info never depends on hitting the small dot.
      const tipHTML = `<b>${labels[i]}</b>${html}`;
      const hit = el("rect", {
        x: pad.l + i * slotW, y: pad.t, width: slotW, height: plotH, fill: "transparent",
        class: "pop-slot", tabindex: "0", role: "img", "aria-label": slotAriaLabel(opts, tipHTML)
      });
      bindTip(hit, tipHTML, true);
      svg.appendChild(hit);
    });

    const every = opts.allXLabels ? 1 : (dense
      ? Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 28))))
      : (n > 24 ? 3 : n > 12 ? 2 : 1));
    const axisMaxLen = Math.max(1, ...axisLabels.map((lb) => String(lb).length));
    const minLabelGap = opts.allXLabels ? Math.max(10, axisMaxLen * 7 + 4) : 24;
    let lastLabelX = -Infinity;
    axisLabels.forEach((lb, i) => {
      if (i % every !== 0 && i !== n - 1) return;
      const x = xOf(i);
      if (dense && x - lastLabelX < minLabelGap) return;
      lastLabelX = x;
      const t = el("text", { x, y: H - 8, "text-anchor": "middle", "font-size": fontAxis, fill: textFaint });
      t.textContent = String(lb);
      svg.appendChild(t);
    });

    if (animsOn()) svg.setAttribute("class", "anim-pops");
    container.innerHTML = "";
    container.appendChild(svg);
    rememberChart(container, () => lollipopChart(container, labels, series, opts), W);
  }

  /* ---------------- paired-dot comparison (dumbbell) ---------------- */

  /**
   * One row per metric: up to 3 readings as dots in chronological order —
   * oldest muted on the left, latest in accent on the right — joined by a
   * subtle line. Position encodes time order (even slots), never value, so
   * a falling metric still reads oldest -> latest; the numeric change is
   * carried by `delta` text and each dot's hover tip (date · value). The
   * caption under the line names the first, middle (when 3 readings), and
   * latest reading, so the middle date is visible without hovering.
   * rows: [{ label, icon, points: [{ value, note }] (oldest first),
   *          delta: string | null, empty: string }]
   * opts: { height (svg row height, default 44) }
   * The joining line is inset from both edges so the end dots never touch
   * the card border.
   */
  function dumbbellChart(container, rows, opts = {}) {
    if (!container) return;
    const H = opts.height || 44;
    const W = chartWidth(container);
    const pad = { l: 16, r: 16 };
    const plotW = W - pad.l - pad.r;
    const t = themeVars();
    const muted = t.textFaint;
    const track = t.grid;
    const accent = t.accent;
    const wrap = document.createElement("div");
    wrap.className = "dumbbell";
    (rows || []).forEach((row) => {
      const box = document.createElement("div");
      box.className = "db-row";
      const head = document.createElement("div");
      head.className = "db-head";
      head.innerHTML = `<span class="db-label">${row.icon || ""} ${row.label}</span>` +
        (row.delta != null ? `<span class="delta flat">${row.delta}</span>` : "");
      box.appendChild(head);
      if (row.points && row.points.length >= 2) {
        // Chronological slots: dot i sits at an even position left to right,
        // so oldest is always first and the latest (accent) always last —
        // no matter which way the values move.
        const n = row.points.length;
        const inset = 48;
        const x = (i) => pad.l + inset + (i / (n - 1)) * (plotW - inset * 2);
        const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": row.label });
        svg.appendChild(el("line", { x1: x(0), y1: H / 2, x2: x(n - 1), y2: H / 2, stroke: track, "stroke-width": 4, "stroke-linecap": "round" }));
        row.points.forEach((p, i) => {
          const last = i === n - 1;
          const dot = el("circle", { cx: x(i), cy: H / 2, r: last ? 8 : 7, fill: last ? accent : muted, opacity: last ? 1 : 0.55 + (0.25 * i) / Math.max(1, n - 1) });
          bindTip(dot, `<b>${row.label}</b><div class="row">${p.note}</div>`);
          svg.appendChild(dot);
        });
        box.appendChild(svg);
      } else if (row.points && row.points.length === 1) {
        // A single reading: a centered dot, no line, so no fake
        // distance is implied.
        const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": row.label });
        svg.appendChild(el("circle", { cx: W / 2, cy: H / 2, r: 8, fill: accent }));
        box.appendChild(svg);
      }
      const meta = document.createElement("div");
      meta.className = "db-meta";
      const side = (r, cls, fallback) => {
        if (!r) return `<span class="${cls}">${fallback}</span>`;
        const compact = r.compactNote || r.note;
        return `<span class="${cls} db-full">${r.note}</span><span class="${cls} db-compact">${compact}</span>`;
      };
      const pts = row.points || [];
      meta.innerHTML = pts.length >= 3
        ? side(pts[0], "db-prev", row.empty) + side(pts[1], "db-mid", row.empty) + side(pts[pts.length - 1], "db-cur", row.empty)
        : pts.length >= 2
          ? side(pts[0], "db-prev", row.empty) + side(pts[pts.length - 1], "db-cur", row.empty)
          : pts.length === 1
            ? side(pts[0], "db-cur", row.empty)
            : `<span class="db-empty">${row.empty}</span>`;
      box.appendChild(meta);
      wrap.appendChild(box);
    });
    container.innerHTML = "";
    container.appendChild(wrap);
    rememberChart(container, () => dumbbellChart(container, rows, opts), W);
  }

  /* ---------------- HTML comparison bars (year A vs B per month) ---------------- */

  /**
   * HTML comparison bars — one pair of horizontal bars per month.
   * months: [{ label, a, b }] with NUMERIC a/b values (year-over-year workout
   * counts, etc.). opts: { a, b (legend labels), colorA, colorB, valueFmt }.
   */
  function compareBars(container, months, { a, b, colorA, colorB, valueFmt }) {
    const fmt = valueFmt || ((v) => v);
    const rows = months.map((m) => ({
      label: m.label,
      a: Number(m.a) || 0,
      b: Number(m.b) || 0
    }));
    const maxOverall = Math.max(1, ...rows.map((r) => Math.max(r.a, r.b)));
    const wrap = document.createElement("div");
    wrap.className = "bars-compare";
    const swatch = `<div class="row" style="margin-bottom:10px;gap:14px"><div class="row"><span class="sw" style="background:${colorA}"></span>${a}</div><div class="row"><span class="sw" style="background:${colorB}"></span>${b}</div></div>`;
    wrap.insertAdjacentHTML("beforeend", swatch);
    rows.forEach((r) => {
      const row = document.createElement("div");
      row.className = "bars-row";
      row.innerHTML = `<div class="bl">${r.label}</div>
        <div class="bars-track">
          <div class="bt"><div class="bw"><span style="background:${colorA};width:${(r.a / maxOverall) * 100}%" data-tip="${r.label} ${a}: ${fmt(r.a)}"></span></div><small>${fmt(r.a)}</small></div>
          <div class="bt"><div class="bw"><span style="background:${colorB};width:${(r.b / maxOverall) * 100}%" data-tip="${r.label} ${b}: ${fmt(r.b)}"></span></div><small>${fmt(r.b)}</small></div>
        </div>`;
      const spans = row.querySelectorAll("span[data-tip]");
      spans.forEach((s) => bindTip(s, `<b>${s.dataset.tip}</b>`));
      wrap.appendChild(row);
    });
    container.innerHTML = "";
    container.appendChild(wrap);
  }

  window.Focus = window.Focus || {};
  // showTipHTML is the public entry point for non-chart hover tips (e.g. the
  // dashboard delta pills), so tooltip positioning lives in exactly one place.
  bindTipDismiss();
  window.Focus.Charts = { barChart, lineChart, lollipopChart, dumbbellChart, compareBars, showTipHTML: showTip, hideTip, compact };
})();
