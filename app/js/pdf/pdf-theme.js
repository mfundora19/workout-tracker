/* =========================================================================
 * Focus.PdfTheme — print visual identity derived from the active app theme.
 *
 * The palette is read from the live CSS tokens in app/css/tokens.css for the
 * current color theme (data-ctheme). Interior pages use that theme's light
 * palette so the report stays readable and print-friendly; the cover and
 * table headers use its dark palette for contrast. Call refresh() before
 * building a document so every export matches the theme in use at that time.
 * ========================================================================= */
(function () {
  "use strict";

  const THEME_IDS = ["ember", "focus-classic", "monokai", "pulse", "forest", "cyan"];
  const THEME_NAMES = {
    ember: "Ember",
    "focus-classic": "Focus Classic",
    monokai: "Monokai",
    pulse: "Pulse",
    forest: "Forest",
    cyan: "Cyan"
  };

  const PAGE = {
    width: 595.28,
    height: 841.89,
    margins: [46, 66, 46, 58],
    headerMargin: [46, 26, 46, 0],
    footerMargin: [46, 22, 46, 0],
    contentWidth: 503.28
  };

  const TYPE = {
    font: "Barlow",
    displayFont: "BarlowDisplay",
    coverBrand: 9,
    coverTitle: 34,
    coverSubtitle: 13,
    coverBody: 10,
    sectionTitle: 18,
    sectionNumber: 10,
    sectionSubtitle: 9,
    subsection: 11.5,
    body: 9.5,
    bodySmall: 8.5,
    note: 7.8,
    kpiValue: 18,
    kpiLabel: 7.5,
    kpiUnit: 8,
    tableHeader: 8,
    tableBody: 8.5,
    chartTitle: 10,
    chartSubtitle: 8,
    chartLabel: 7.5,
    caption: 8,
    footer: 7.5,
    header: 7.5
  };

  const SPACE = {
    xs: 4,
    sm: 6,
    md: 8,
    lg: 12,
    xl: 16,
    xxl: 24,
    section: 18
  };

  /* Fallback palette (Ember) used only when CSS tokens are unavailable,
   * for example in a non-DOM context. The live tokens are the source of truth. */
  const FALLBACK = {
    paper: "#FFFFFF",
    ink: "#2C1E10",
    inkSoft: "#6E5A44",
    muted: "#705F4E",
    faint: "#A08B6F",
    accent: "#94591A",
    accent2: "#A05A2E",
    positive: "#047252",
    negative: "#B91C1C",
    warning: "#A94E08",
    info: "#0369A1",
    border: "#E4D2B4",
    borderStrong: "#D3B98F",
    grid: "#E4D2B4",
    surface: "#FAF3E9",
    surface2: "#F1E4D0",
    dark: "#171411",
    coverText: "#F4EBDD",
    coverMuted: "#BAA991",
    coverAccent: "#E6A04B",
    coverAccent2: "#C8753D",
    coverBorder: "#493A2D",
    chart1: "#B06A1F",
    chart2: "#A05A2E",
    chart3: "#047857",
    chart4: "#0369A1",
    chart5: "#B45309",
    chartWorkouts: "#94591A",
    chartCalories: "#047857",
    chartDuration: "#0369A1"
  };

  const COLORS = {};
  const CHART = {};
  const TONE_COLORS = {};
  const THEME = { id: "ember", name: "Ember", source: "fallback" };

  /* ---------------- color helpers ---------------- */

  function parseColor(input) {
    const s = String(input == null ? "" : input).trim();
    if (!s) return null;
    let m = /^#([0-9a-f]{3,8})$/i.exec(s);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split("").map((ch) => ch + ch).join("");
      if (h.length === 6 || h.length === 8) {
        return {
          r: parseInt(h.slice(0, 2), 16),
          g: parseInt(h.slice(2, 4), 16),
          b: parseInt(h.slice(4, 6), 16),
          a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
        };
      }
      return null;
    }
    m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(s);
    if (m) {
      let a = 1;
      if (m[4] != null) a = /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: isFinite(a) ? Math.max(0, Math.min(1, a)) : 1
      };
    }
    return null;
  }

  function toHex(c) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return "#" + [clamp(c.r), clamp(c.g), clamp(c.b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }

  function withAlpha(c, a) {
    return { r: c.r, g: c.g, b: c.b, a: a };
  }

  function over(fg, bg, alpha) {
    const a = alpha == null ? (fg.a == null ? 1 : fg.a) : alpha;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1
    };
  }

  function mix(a, b, t) {
    return {
      r: a.r * t + b.r * (1 - t),
      g: a.g * t + b.g * (1 - t),
      b: a.b * t + b.b * (1 - t),
      a: 1
    };
  }

  function distance(a, b) {
    const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  /* ---------------- live theme tokens ---------------- */

  function currentThemeId() {
    try {
      const attr = document.documentElement.getAttribute("data-ctheme");
      if (THEME_IDS.indexOf(attr) !== -1) return attr;
    } catch (e) { /* no DOM */ }
    try {
      if (window.Focus && window.Focus.UI && typeof window.Focus.UI.currentCtheme === "function") {
        const id = window.Focus.UI.currentCtheme();
        if (THEME_IDS.indexOf(id) !== -1) return id;
      }
    } catch (e) { /* no UI */ }
    return "ember";
  }

  function readTokens(themeId, mode) {
    const root = document.documentElement;
    const prevCtheme = root.getAttribute("data-ctheme");
    const prevTheme = root.getAttribute("data-theme");
    try {
      root.setAttribute("data-ctheme", themeId);
      root.setAttribute("data-theme", mode);
      const cs = window.getComputedStyle(root);
      const pick = (name) => cs.getPropertyValue(name).trim();
      return {
        background: pick("--color-background"),
        backgroundSecondary: pick("--color-background-secondary"),
        surface: pick("--color-surface"),
        border: pick("--color-border"),
        borderStrong: pick("--border-strong"),
        textPrimary: pick("--color-text-primary"),
        textSecondary: pick("--color-text-secondary"),
        textMuted: pick("--color-text-muted"),
        primary: pick("--color-primary"),
        primarySoft: pick("--color-primary-soft"),
        secondary: pick("--color-secondary-accent"),
        success: pick("--success"),
        danger: pick("--danger"),
        warn: pick("--warn"),
        info: pick("--info"),
        disabledText: pick("--disabled-text"),
        chartGrid: pick("--chart-grid"),
        chart1: pick("--chart-1"),
        chart2: pick("--chart-2"),
        chart3: pick("--chart-3"),
        chart4: pick("--chart-4"),
        chart5: pick("--chart-5"),
        chartWorkouts: pick("--chart-workouts"),
        chartCalories: pick("--chart-calories"),
        chartDuration: pick("--chart-duration")
      };
    } finally {
      if (prevCtheme == null) root.removeAttribute("data-ctheme");
      else root.setAttribute("data-ctheme", prevCtheme);
      if (prevTheme == null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", prevTheme);
    }
  }

  function refresh() {
    const id = currentThemeId();
    let light = null;
    let dark = null;
    try {
      if (typeof document !== "undefined" && document.documentElement && typeof window.getComputedStyle === "function") {
        light = readTokens(id, "light");
        dark = readTokens(id, "dark");
      }
    } catch (e) {
      light = null;
      dark = null;
    }

    const pick = (tokens, key, fallback) => {
      const parsed = tokens ? parseColor(tokens[key]) : null;
      return parsed || parseColor(fallback);
    };

    const paper = pick(light, "surface", FALLBACK.paper);
    const ink = pick(light, "textPrimary", FALLBACK.ink);
    const inkSoft = pick(light, "textSecondary", FALLBACK.inkSoft);
    const muted = pick(light, "textMuted", FALLBACK.muted);
    const faint = pick(light, "disabledText", FALLBACK.faint);
    const accent = pick(light, "primary", FALLBACK.accent);
    const accent2 = pick(light, "secondary", FALLBACK.accent2);
    const positive = pick(light, "success", FALLBACK.positive);
    const negative = pick(light, "danger", FALLBACK.negative);
    const warning = pick(light, "warn", FALLBACK.warning);
    const info = pick(light, "info", FALLBACK.info);
    const border = pick(light, "border", FALLBACK.border);
    const borderStrong = pick(light, "borderStrong", FALLBACK.borderStrong);
    const grid = pick(light, "chartGrid", FALLBACK.grid);
    const surface = pick(light, "background", FALLBACK.surface);
    const surface2 = pick(light, "backgroundSecondary", FALLBACK.surface2);

    const darkBg = pick(dark, "background", FALLBACK.dark);
    const darkText = pick(dark, "textPrimary", FALLBACK.coverText);
    const darkMuted = pick(dark, "textSecondary", FALLBACK.coverMuted);
    const darkAccent = pick(dark, "primary", FALLBACK.coverAccent);
    const darkAccent2 = pick(dark, "secondary", FALLBACK.coverAccent2);
    const darkBorder = pick(dark, "border", FALLBACK.coverBorder);

    const chart1 = pick(light, "chart1", FALLBACK.chart1);
    const chart2 = pick(light, "chart2", FALLBACK.chart2);
    const chart3 = pick(light, "chart3", FALLBACK.chart3);
    const chart4 = pick(light, "chart4", FALLBACK.chart4);
    const chart5 = pick(light, "chart5", FALLBACK.chart5);
    const chartWorkouts = pick(light, "chartWorkouts", FALLBACK.chartWorkouts);
    const chartCalories = pick(light, "chartCalories", FALLBACK.chartCalories);
    const chartDuration = pick(light, "chartDuration", FALLBACK.chartDuration);
    // Comparison series B matches the app (success green) unless it is too
    // close to series A in this theme; then use the most distinct chart hue.
    let compareB = positive;
    if (distance(chartWorkouts, positive) < 60) {
      const chartList = [chart2, chart3, chart4, chart5];
      compareB = chartList.reduce((best, c) => (distance(c, chartWorkouts) > distance(best, chartWorkouts) ? c : best), chart2);
    }

    const primarySoftRaw = light ? parseColor(light.primarySoft) : null;
    const accentSoft = primarySoftRaw
      ? over(primarySoftRaw, paper)
      : over(withAlpha(accent, 0.14), paper);

    Object.assign(COLORS, {
      paper: toHex(paper),
      ink: toHex(ink),
      inkSoft: toHex(inkSoft),
      muted: toHex(muted),
      faint: toHex(faint),
      accent: toHex(accent),
      accentDark: toHex(mix(accent, { r: 0, g: 0, b: 0, a: 1 }, 0.78)),
      accentSoft: toHex(accentSoft),
      accent2: toHex(accent2),
      accent2Soft: toHex(over(withAlpha(accent2, 0.12), paper)),
      positive: toHex(positive),
      positiveSoft: toHex(over(withAlpha(positive, 0.12), paper)),
      negative: toHex(negative),
      negativeSoft: toHex(over(withAlpha(negative, 0.12), paper)),
      warning: toHex(warning),
      warningSoft: toHex(over(withAlpha(warning, 0.12), paper)),
      info: toHex(info),
      infoSoft: toHex(over(withAlpha(info, 0.12), paper)),
      neutral: toHex(muted),
      neutralSoft: toHex(surface2),
      border: toHex(border),
      borderStrong: toHex(borderStrong),
      grid: toHex(grid),
      surface: toHex(surface),
      surface2: toHex(surface2),
      dark: toHex(darkBg),
      coverText: toHex(darkText),
      coverMuted: toHex(darkMuted),
      coverAccent: toHex(darkAccent),
      coverAccent2: toHex(darkAccent2),
      coverBorder: toHex(darkBorder),
      white: "#FFFFFF"
    });

    Object.assign(CHART, {
      colors: [
        toHex(chart1),
        toHex(chart2),
        toHex(chart3),
        toHex(chart4),
        toHex(chart5),
        toHex(accent),
        toHex(muted)
      ],
      grid: toHex(grid),
      axis: toHex(muted),
      ink: toHex(ink),
      muted: toHex(muted),
      surface: toHex(surface),
      accent: toHex(accent),
      accent2: toHex(accent2),
      workouts: toHex(chartWorkouts),
      calories: toHex(chartCalories),
      duration: toHex(chartDuration),
      compareB: toHex(compareB),
      heat: [
        toHex(surface2),
        toHex(over(withAlpha(accent, 0.18), paper)),
        toHex(over(withAlpha(accent, 0.38), paper)),
        toHex(over(withAlpha(accent, 0.62), paper)),
        toHex(over(withAlpha(accent, 0.82), paper)),
        toHex(accent)
      ]
    });

    Object.assign(TONE_COLORS, {
      positive: COLORS.positive,
      negative: COLORS.negative,
      warn: COLORS.warning,
      warning: COLORS.warning,
      info: COLORS.info,
      accent: COLORS.accent,
      accent2: COLORS.accent2,
      neutral: COLORS.muted
    });

    THEME.id = id;
    THEME.name = THEME_NAMES[id] || "Ember";
    THEME.source = light && parseColor(light.primary) ? "app-theme" : "fallback";
    return THEME;
  }

  function toneColor(tone) {
    return TONE_COLORS[tone] || COLORS.muted;
  }

  refresh();

  window.Focus = window.Focus || {};
  window.Focus.PdfTheme = {
    THEME_IDS,
    THEME_NAMES,
    THEME,
    COLORS,
    PAGE,
    TYPE,
    SPACE,
    CHART,
    TONE_COLORS,
    currentThemeId,
    refresh,
    toneColor
  };
})();
