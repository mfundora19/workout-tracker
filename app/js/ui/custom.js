/* =========================================================================
 * Focus.Custom — centralized color system + Custom theme palette
 * -------------------------------------------------------------------------
 * Single source of truth for user-defined colors. Other modules must NOT
 * read settings.customPalette directly or invent their own color math:
 * resolve through Focus.Custom and consume CSS variables downstream.
 *
 * Custom palette shape (persisted under settings.customPalette):
 *   { version, interface: {primary, secondary, tertiary, quaternary},
 *     surfaces: {background, backgroundSecondary, surface, elevated,
 *                border, textPrimary, textSecondary, textMuted},
 *     charts: {workouts, calories, duration,
 *              recoveryWorkout, recoveryRest, recoveryMissed},
 *     rest: {accent} }
 * Derived values (hover, soft, heat, rest tints, contrast ink) are
 * computed here so every consumer gets the same result.
 * ========================================================================= */
(function () {
  "use strict";

  var VERSION = 1;

  /* Blaze (dark canonical) values — the Custom starting point, so upgrading
   * never changes what the user sees until they edit the palette. */
  var DEFAULT_CUSTOM_PALETTE = {
    version: VERSION,
    interface: {
      primary: "#D6333C",
      secondary: "#E8845C",
      tertiary: "#FBBF24",
      quaternary: "#7CB7D9"
    },
    surfaces: {
      background: "#1E1315",
      backgroundSecondary: "#291A1D",
      surface: "#332026",
      elevated: "#422A30",
      border: "#5D3640",
      textPrimary: "#FBEDEB",
      textSecondary: "#D8ACA6",
      textMuted: "#99726C"
    },
    charts: {
      workouts: "#D6333C",
      calories: "#34D399",
      duration: "#7CB7D9",
      recoveryWorkout: "#F97316",
      recoveryRest: "#0EA5E9",
      recoveryMissed: "#94A3B8"
    },
    rest: { accent: "#4EA8A0" }
  };

  /* Semantic chart roles → CSS variables. Charts must reference these
   * (via chartVar) instead of hardcoding a color per component. */
  var CHART_VAR = {
    workouts: "--chart-workouts",
    calories: "--chart-calories",
    duration: "--chart-duration",
    recoveryWorkout: "--chart-recovery-workout",
    recoveryRest: "--chart-recovery-rest",
    recoveryMissed: "--chart-recovery-missed"
  };

  /* ---------------- validation + conversion ---------------- */

  /** Normalize user input to "#RRGGBB" (uppercase), or null when invalid.
   *  Accepts with/without "#", 3 or 6 digits, any case. Never throws. */
  function normalizeHex(v) {
    if (typeof v !== "string") return null;
    var s = v.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(s)) {
      s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return "#" + s.toUpperCase();
  }
  function isValidHex(v) { return normalizeHex(v) !== null; }

  function hexToRgb(hex) {
    var n = normalizeHex(hex);
    if (!n) return null;
    return {
      r: parseInt(n.slice(1, 3), 16),
      g: parseInt(n.slice(3, 5), 16),
      b: parseInt(n.slice(5, 7), 16)
    };
  }
  function rgbToHex(r, g, b) {
    var c = function (x) {
      var n = Math.max(0, Math.min(255, Math.round(x)));
      return (n < 16 ? "0" : "") + n.toString(16).toUpperCase();
    };
    return "#" + c(r) + c(g) + c(b);
  }
  /** Mix two hex colors; t=0 keeps a, t=1 keeps b. Invalid input → null. */
  function mixHex(a, b, t) {
    var ca = hexToRgb(a), cb = hexToRgb(b);
    if (!ca || !cb) return null;
    return rgbToHex(
      ca.r + (cb.r - ca.r) * t,
      ca.g + (cb.g - ca.g) * t,
      ca.b + (cb.b - ca.b) * t
    );
  }
  function rgbaString(hex, alpha) {
    var c = hexToRgb(hex);
    if (!c) return null;
    return "rgba(" + c.r + ", " + c.g + ", " + c.b + ", " + alpha + ")";
  }
  /** Relative luminance (0..1) per WCAG. Invalid input → null. */
  function luminance(hex) {
    var c = hexToRgb(hex);
    if (!c) return null;
    var f = function (x) {
      x /= 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  /** Readable ink for a background: dark ink on light fills, white on dark. */
  function inkFor(hex) {
    var l = luminance(hex);
    if (l == null) return "#FFFFFF";
    return l > 0.4 ? "#14181D" : "#FFFFFF";
  }
  /** Hover tone: lighten dark colors, darken light ones. */
  function hoverFor(hex) {
    var l = luminance(hex);
    if (l == null) return hex;
    return l < 0.45 ? mixHex(hex, "#FFFFFF", 0.14) : mixHex(hex, "#000000", 0.12);
  }

  /* ---------------- palette resolution ---------------- */

  function clonePalette(p) { return JSON.parse(JSON.stringify(p)); }

  /** Merge a stored palette over the defaults. Unknown sections, missing
   *  fields and invalid colors all fall back to safe defaults. */
  function resolveCustomPalette(stored) {
    var out = clonePalette(DEFAULT_CUSTOM_PALETTE);
    out.version = VERSION;
    if (!stored || typeof stored !== "object") return out;
    ["interface", "surfaces", "charts", "rest"].forEach(function (section) {
      var src = stored[section];
      if (!src || typeof src !== "object") return;
      Object.keys(out[section]).forEach(function (key) {
        var norm = normalizeHex(src[key]);
        if (norm) out[section][key] = norm;
      });
    });
    return out;
  }

  /* ---------------- application ---------------- */

  /* Palette path → CSS variables it drives. Inline styles win over the
   * theme block, so overrides apply without touching the stylesheet. */
  var APPLIED_VARS = [];
  function track(name) { APPLIED_VARS.push(name); return name; }

  function applyCustomPalette(palette) {
    var p = resolveCustomPalette(palette);
    var root = document.documentElement.style;
    var set = function (name, value) {
      if (value == null) return;
      root.setProperty(track(name), value);
    };
    var I = p.interface, S = p.surfaces, C = p.charts, R = p.rest;

    // Interface accents (+ hover, soft, contrast, shadow).
    var pHover = hoverFor(I.primary);
    set("--color-primary", I.primary);
    set("--accent", I.primary);
    set("--color-primary-hover", pHover);
    set("--accent-hover", pHover);
    set("--color-primary-soft", rgbaString(I.primary, 0.16));
    set("--accent-soft", rgbaString(I.primary, 0.16));
    set("--accent-contrast", inkFor(I.primary));
    set("--accent-shadow", rgbaString(I.primary, 0.4));
    set("--focus-ring", I.primary);
    set("--color-secondary-accent", I.secondary);
    set("--accent-2", I.secondary);
    set("--color-tertiary", I.tertiary);
    set("--color-quaternary", I.quaternary);

    // Surfaces + text.
    set("--color-background", S.background);
    set("--bg", S.background);
    set("--color-background-secondary", S.backgroundSecondary);
    set("--bg-secondary", S.backgroundSecondary);
    set("--color-surface", S.surface);
    set("--surface", S.surface);
    set("--surface-2", S.backgroundSecondary);
    set("--color-surface-elevated", S.elevated);
    set("--surface-3", S.elevated);
    set("--surface-elevated", S.elevated);
    set("--color-border", S.border);
    set("--border", S.border);
    set("--border-strong", mixHex(S.border, S.textPrimary, 0.3));
    set("--color-text-primary", S.textPrimary);
    set("--text", S.textPrimary);
    set("--color-text-secondary", S.textSecondary);
    set("--text-dim", S.textSecondary);
    set("--color-text-muted", S.textMuted);
    set("--text-faint", S.textMuted);
    set(
      "--bg-grad",
      "radial-gradient(1200px 600px at 85% -10%, " + rgbaString(I.primary, 0.12) + ", transparent 60%)," +
      "radial-gradient(900px 500px at -10% 110%, " + rgbaString(I.secondary, 0.06) + ", transparent 55%)"
    );

    // Heat follows the primary accent (same alphas as the designed themes).
    set("--heat-1", rgbaString(I.primary, 0.18));
    set("--heat-2", rgbaString(I.primary, 0.4));
    set("--heat-3", rgbaString(I.primary, 0.65));
    set("--heat-4", rgbaString(I.primary, 0.92));

    // Chart roles (+ positional palette kept as a fallback).
    set("--chart-workouts", C.workouts);
    set("--chart-calories", C.calories);
    set("--chart-duration", C.duration);
    set("--chart-recovery-workout", C.recoveryWorkout);
    set("--chart-recovery-rest", C.recoveryRest);
    set("--chart-recovery-missed", C.recoveryMissed);
    set("--chart-1", C.workouts);
    set("--chart-2", C.calories);
    set("--chart-3", C.duration);
    set("--chart-4", I.tertiary);
    set("--chart-5", I.quaternary);

    // REST: stored accent drives the full complementary set.
    var rHover = hoverFor(R.accent);
    set("--color-rest-accent", R.accent);
    set("--rest", R.accent);
    set("--color-rest-hover", rHover);
    set("--rest-hover", rHover);
    set("--color-rest-background", mixHex(R.accent, S.surface, 0.8));
    set("--rest-background", mixHex(R.accent, S.surface, 0.8));
    set("--color-rest-muted", mixHex(R.accent, S.surface, 0.88));
    set("--rest-muted", mixHex(R.accent, S.surface, 0.88));
    set("--color-rest-border", mixHex(R.accent, S.surface, 0.4));
    set("--rest-border", mixHex(R.accent, S.surface, 0.4));
    set("--color-rest-foreground", inkFor(R.accent));
    set("--rest-foreground", inkFor(R.accent));
    set("--rest-soft", mixHex(R.accent, S.surface, 0.8));
    return p;
  }

  /** Remove every inline override so the theme block shows through again. */
  function clearCustomPalette() {
    var root = document.documentElement.style;
    APPLIED_VARS.forEach(function (name) { root.removeProperty(name); });
    APPLIED_VARS = [];
  }

  /** The CSS variable carrying a semantic chart role (for fill/background). */
  function chartVar(role) {
    return CHART_VAR[role] ? "var(" + CHART_VAR[role] + ")" : null;
  }

  window.Focus = window.Focus || {};
  window.Focus.Custom = {
    VERSION: VERSION,
    DEFAULT_CUSTOM_PALETTE: DEFAULT_CUSTOM_PALETTE,
    CHART_VAR: CHART_VAR,
    normalizeHex: normalizeHex,
    isValidHex: isValidHex,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    mixHex: mixHex,
    rgbaString: rgbaString,
    luminance: luminance,
    inkFor: inkFor,
    hoverFor: hoverFor,
    clonePalette: clonePalette,
    resolveCustomPalette: resolveCustomPalette,
    applyCustomPalette: applyCustomPalette,
    clearCustomPalette: clearCustomPalette,
    chartVar: chartVar
  };
})();
