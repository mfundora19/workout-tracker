/* =========================================================================
 * Focus.PdfTheme — print visual identity derived from the active app theme.
 *
 * The palette is read from the live CSS tokens in app/css/tokens.css for the
 * current color theme (data-ctheme) and the current light/dark mode
 * (data-theme). Every page uses the theme's background color; cards, text,
 * tables and charts follow the same active palette. The cover uses a dark
 * brand panel in light mode and an elevated surface panel in dark mode.
 * Call refresh() before building a document so every export matches the
 * theme in use at that time.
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

  /* Fallback palettes (Ember) used only when CSS tokens are unavailable,
   * for example in a non-DOM context. The live tokens are the source of truth. */
  const FALLBACK_LIGHT = {
    background: "#FAF3E9",
    backgroundSecondary: "#F1E4D0",
    surface: "#FFFFFF",
    surfaceElevated: "#EDDCC2",
    border: "#E4D2B4",
    borderStrong: "#D3B98F",
    textPrimary: "#2C1E10",
    textSecondary: "#6E5A44",
    textMuted: "#705F4E",
    primary: "#94591A",
    primarySoft: "rgba(230, 164, 75, .18)",
    secondary: "#A05A2E",
    tertiary: "#B45309",
    quaternary: "#A05A2E",
    success: "#047252",
    danger: "#B91C1C",
    warn: "#A94E08",
    info: "#0369A1",
    disabledText: "#A08B6F",
    chartGrid: "#E4D2B4",
    chart1: "#B06A1F",
    chart2: "#A05A2E",
    chart3: "#047857",
    chart4: "#0369A1",
    chart5: "#B45309",
    chartWorkouts: "#94591A",
    chartCalories: "#047857",
    chartDuration: "#0369A1",
    restAccent: "#497AA4"
  };

  const FALLBACK_DARK = {
    background: "#171411",
    backgroundSecondary: "#211C18",
    surface: "#29231D",
    surfaceElevated: "#342A21",
    border: "#493A2D",
    borderStrong: "#5E4A36",
    textPrimary: "#F4EBDD",
    textSecondary: "#BAA991",
    textMuted: "#9E9182",
    primary: "#E6A04B",
    primarySoft: "#4A3422",
    secondary: "#C8753D",
    tertiary: "#FBBF24",
    quaternary: "#C8753D",
    success: "#34D399",
    danger: "#F87171",
    warn: "#FBBF24",
    info: "#7CB7D9",
    disabledText: "#6E6259",
    chartGrid: "#33291F",
    chart1: "#E6A04B",
    chart2: "#C8753D",
    chart3: "#34D399",
    chart4: "#7CB7D9",
    chart5: "#F2B565",
    chartWorkouts: "#E6A04B",
    chartCalories: "#34D399",
    chartDuration: "#7CB7D9",
    restAccent: "#78A9D6"
  };

  const COLORS = {};
  const CHART = {};
  const TONE_COLORS = {};
  const THEME = { id: "ember", name: "Ember", mode: "light", source: "fallback" };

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

  /**
   * Build a varied categorical palette from theme tokens. Starts with the
   * theme's workout hue, then repeatedly picks the candidate farthest from
   * all colors already chosen. This keeps every slice related to the theme
   * while avoiding near-duplicate neighboring colors.
   */
  function buildCategorical(base, candidates, extras) {
    const pool = [];
    [base].concat(candidates || []).forEach((c) => {
      if (!c) return;
      if (pool.some((p) => distance(p, c) < 14)) return;
      pool.push(c);
    });
    const picked = [base];
    const remaining = pool.filter((c) => distance(c, base) > 14);
    while (picked.length < 8 && remaining.length) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < remaining.length; i++) {
        let minDist = Infinity;
        for (let j = 0; j < picked.length; j++) {
          const d = distance(remaining[i], picked[j]);
          if (d < minDist) minDist = d;
        }
        if (minDist > bestScore) { bestScore = minDist; bestIdx = i; }
      }
      if (bestScore < 22) break;
      picked.push(remaining[bestIdx]);
      remaining.splice(bestIdx, 1);
    }
    (extras || []).forEach((c) => {
      if (picked.length < 5 && c && !picked.some((p) => distance(p, c) < 8)) picked.push(c);
    });
    return picked;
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

  function currentMode() {
    try {
      return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    } catch (e) {
      return "light";
    }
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
        surfaceElevated: pick("--color-surface-elevated"),
        border: pick("--color-border"),
        borderStrong: pick("--border-strong"),
        textPrimary: pick("--color-text-primary"),
        textSecondary: pick("--color-text-secondary"),
        textMuted: pick("--color-text-muted"),
        primary: pick("--color-primary"),
        primarySoft: pick("--color-primary-soft"),
        secondary: pick("--color-secondary-accent"),
        tertiary: pick("--color-tertiary"),
        quaternary: pick("--color-quaternary"),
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
        chartDuration: pick("--chart-duration"),
        restAccent: pick("--color-rest-accent")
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
    const mode = currentMode();
    let current = null;
    let dark = null;
    try {
      if (typeof document !== "undefined" && document.documentElement && typeof window.getComputedStyle === "function") {
        current = readTokens(id, mode);
        dark = mode === "dark" ? current : readTokens(id, "dark");
      }
    } catch (e) {
      current = null;
      dark = null;
    }

    const fb = mode === "dark" ? FALLBACK_DARK : FALLBACK_LIGHT;
    const fbDark = FALLBACK_DARK;
    const hasTheme = !!(current && parseColor(current.primary) && parseColor(current.background) && parseColor(current.textPrimary));

    const pick = (tokens, key, fallback) => {
      const parsed = tokens ? parseColor(tokens[key]) : null;
      return parsed || parseColor(fallback);
    };

    const pageBg = pick(current, "background", fb.background);
    const backgroundSecondary = pick(current, "backgroundSecondary", fb.backgroundSecondary);
    const surface = pick(current, "surface", fb.surface);
    const surfaceElevated = pick(current, "surfaceElevated", fb.surfaceElevated);
    const ink = pick(current, "textPrimary", fb.textPrimary);
    const inkSoft = pick(current, "textSecondary", fb.textSecondary);
    const muted = pick(current, "textMuted", fb.textMuted);
    const faintBase = pick(current, "disabledText", fb.disabledText);
    const faint = mode === "dark" ? mix(faintBase, ink, 0.55) : faintBase;
    const accent = pick(current, "primary", fb.primary);
    const accent2 = pick(current, "secondary", fb.secondary);
    const tertiary = pick(current, "tertiary", fb.tertiary);
    const quaternary = pick(current, "quaternary", fb.quaternary);
    const positive = pick(current, "success", fb.success);
    const negative = pick(current, "danger", fb.danger);
    const warning = pick(current, "warn", fb.warn);
    const info = pick(current, "info", fb.info);
    const border = pick(current, "border", fb.border);
    const borderStrong = pick(current, "borderStrong", fb.borderStrong);
    const grid = pick(current, "chartGrid", fb.chartGrid);
    const chart1 = pick(current, "chart1", fb.chart1);
    const chart2 = pick(current, "chart2", fb.chart2);
    const chart3 = pick(current, "chart3", fb.chart3);
    const chart4 = pick(current, "chart4", fb.chart4);
    const chart5 = pick(current, "chart5", fb.chart5);
    const chartWorkouts = pick(current, "chartWorkouts", fb.chartWorkouts);
    const chartCalories = pick(current, "chartCalories", fb.chartCalories);
    const chartDuration = pick(current, "chartDuration", fb.chartDuration);
    const restAccent = pick(current, "restAccent", fb.restAccent);

    const primarySoftRaw = current ? parseColor(current.primarySoft) : null;
    let accentSoft;
    if (primarySoftRaw && primarySoftRaw.a < 0.999) accentSoft = over(primarySoftRaw, surface);
    else if (primarySoftRaw) accentSoft = primarySoftRaw;
    else accentSoft = over(withAlpha(accent, 0.14), surface);

    // Comparison series B matches the app (success green) unless it is too
    // close to series A in this theme; then use the most distinct chart hue.
    let compareB = positive;
    if (distance(chartWorkouts, positive) < 60) {
      const chartList = [chart2, chart3, chart4, chart5];
      compareB = chartList.reduce((best, c) => (distance(c, chartWorkouts) > distance(best, chartWorkouts) ? c : best), chart2);
    }

    const categorical = buildCategorical(
      chartWorkouts,
      [chart1, chart2, chart3, chart4, chart5, accent, accent2, tertiary, quaternary, positive, info, warning, negative, restAccent],
      [chart1, chart2, chart3, chart4, chart5, accent2, info, positive]
    );

    // Cover and table headers use dark-palette contrast. In dark mode the
    // page is already dark, so use the elevated surface instead of the page.
    const darkBg = pick(dark, "background", fbDark.background);
    const darkSurfaceElevated = pick(dark, "surfaceElevated", fbDark.surfaceElevated);
    const darkText = pick(dark, "textPrimary", fbDark.textPrimary);
    const darkMuted = pick(dark, "textSecondary", fbDark.textSecondary);
    const darkAccent = pick(dark, "primary", fbDark.primary);
    const darkAccent2 = pick(dark, "secondary", fbDark.secondary);
    const darkBorder = pick(dark, "border", fbDark.border);

    const coverBg = mode === "dark" ? darkSurfaceElevated : darkBg;
    const tableHeaderBg = mode === "dark" ? darkSurfaceElevated : darkBg;
    const tableHeaderText = mode === "dark" ? darkText : { r: 255, g: 255, b: 255, a: 1 };

    const heat = [
      backgroundSecondary,
      over(withAlpha(accent, 0.18), pageBg),
      over(withAlpha(accent, 0.38), pageBg),
      over(withAlpha(accent, 0.62), pageBg),
      over(withAlpha(accent, 0.82), pageBg),
      accent
    ];

    Object.assign(COLORS, {
      pageBg: toHex(pageBg),
      paper: toHex(surface),
      ink: toHex(ink),
      inkSoft: toHex(inkSoft),
      muted: toHex(muted),
      faint: toHex(faint),
      accent: toHex(accent),
      accentDark: toHex(mix(accent, { r: 0, g: 0, b: 0, a: 1 }, 0.78)),
      accentSoft: toHex(accentSoft),
      accent2: toHex(accent2),
      accent2Soft: toHex(over(withAlpha(accent2, 0.12), surface)),
      positive: toHex(positive),
      positiveSoft: toHex(over(withAlpha(positive, 0.12), surface)),
      negative: toHex(negative),
      negativeSoft: toHex(over(withAlpha(negative, 0.12), surface)),
      warning: toHex(warning),
      warningSoft: toHex(over(withAlpha(warning, 0.12), surface)),
      info: toHex(info),
      infoSoft: toHex(over(withAlpha(info, 0.12), surface)),
      neutral: toHex(muted),
      neutralSoft: toHex(surfaceElevated),
      border: toHex(border),
      borderStrong: toHex(borderStrong),
      grid: toHex(grid),
      surface: toHex(surface),
      surface2: toHex(surfaceElevated),
      rowAlt: toHex(backgroundSecondary),
      dark: toHex(darkBg),
      coverBg: toHex(coverBg),
      coverText: toHex(darkText),
      coverMuted: toHex(darkMuted),
      coverAccent: toHex(darkAccent),
      coverAccent2: toHex(darkAccent2),
      coverBorder: toHex(darkBorder),
      tableHeaderBg: toHex(tableHeaderBg),
      tableHeaderText: toHex(tableHeaderText),
      white: "#FFFFFF"
    });

    Object.assign(CHART, {
      colors: categorical.map(toHex),
      grid: toHex(grid),
      axis: toHex(muted),
      ink: toHex(ink),
      muted: toHex(muted),
      surface: toHex(surface),
      pageBg: toHex(pageBg),
      track: toHex(surfaceElevated),
      onBright: toHex(coverBg),
      accent: toHex(accent),
      accent2: toHex(accent2),
      workouts: toHex(chartWorkouts),
      calories: toHex(chartCalories),
      duration: toHex(chartDuration),
      compareB: toHex(compareB),
      heat: heat.map(toHex)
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
    THEME.mode = mode;
    THEME.source = hasTheme ? "app-theme" : "fallback";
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
    currentMode,
    refresh,
    toneColor
  };
})();
