/* =========================================================================
 * Focus.UI core — namespace bootstrap and shared foundation
 * -------------------------------------------------------------------------
 * This file loads first of the UI modules (classic scripts, no modules, so
 * file:// keeps working). It creates window.Focus.UI and owns what every
 * view needs: shared state, small HTML helpers, workout-type styling and
 * the curated color-theme catalog. Later files extend Focus.UI in place.
 *
 * Inside this folder every module aliases what it uses, e.g.
 *   const UI = () => window.Focus.UI;
 * so cross-module calls always go through the public namespace.
 * ========================================================================= */
(function () {
  "use strict";
  const Store = () => window.Focus.Store;
  const St = () => window.Focus.Stats;
  const I = () => window.Focus && window.Focus.I18n;
  const t = (key, params) => {
    const tr = I();
    return tr ? tr.t(key, params) : key;
  };
  const locale = () => (I() ? I().locale() : "en-US");

  /* ---------------- shared state ---------------- */

  const state = {
    calMode: "year",
    calMonth: new Date().getMonth() + 1,
    calDay: null,
    progType: null,
    progHorizon: "3M",
    progOffset: 0,
    anaA: null,
    anaB: null,
    qaMode: "workout",
    qaMeasTypes: ["Weight"],
    cthemeOpen: false,
    dashEnter: false
  };

  /* Set when the Dashboard view is shown — the next render plays the staggered
   * entrance animation. Data re-renders leave it false, so cards don't re-animate. */
  function markDashEnter() { state.dashEnter = true; }

  /* ---------------- type styles ---------------- */

  const TYPE_STYLES = {
    Back: { color: "#8b5cf6", emoji: "🧗" },
    Chest: { color: "#6366f1", emoji: "🏋️" },
    Legs: { color: "#1e40af", emoji: "🦵" },
    Biceps: { color: "#ec4899", emoji: "💪" },
    Shoulders: { color: "#f59e0b", emoji: "🤷" },
    Triceps: { color: "#0ea5e9", emoji: "🦾" },
    Forearms: { color: "#06b6d4", emoji: "🤜" },
    Abs: { color: "#f97316", emoji: "🧘" },
    Walk: { color: "#84cc16", emoji: "🚶" },
    Bike: { color: "#06b6d4", emoji: "🚴" },
    Cardio: { color: "#f43f5e", emoji: "❤️" },
    HIIT: { color: "#d946ef", emoji: "⚡" },
    // Legacy types — still styled so historical records keep their colors.
    Strength: { color: "#a855f7", emoji: "🏋️‍♂️" },
    Arms: { color: "#0ea5e9", emoji: "🦾" },
    Running: { color: "#eab308", emoji: "🏃" },
    Walking: { color: "#84cc16", emoji: "🚶" },
    Cycling: { color: "#06b6d4", emoji: "🚴" },
    Swimming: { color: "#38bdf8", emoji: "🏊" },
    Sports: { color: "#84cc16", emoji: "🏀" },
    Other: { color: "#64748b", emoji: "✳️" }
  };
  const PALETTE = ["#6366f1", "#10b981", "#f59e0b", "#0ea5e9", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#64748b", "#84cc16", "#f43f5e", "#06b6d4"];

  function typeStyle(type) {
    if (TYPE_STYLES[type]) return TYPE_STYLES[type];
    // User-added types render a user-chosen emoji (settings.customTypeMeta)
    // instead of the default glyph, so one chip never shows two color dots.
    let emoji = "🔹";
    try {
      const S = Store();
      const meta = S.settings.customTypeMeta;
      if (meta && meta[type] && typeof meta[type].emoji === "string" && typeof S.sanitizeTypeEmoji === "function") {
        emoji = S.sanitizeTypeEmoji(meta[type].emoji) || "🔹";
      }
    } catch (e) { /* fall back to the default glyph */ }
    let h = 0;
    for (let i = 0; i < type.length; i++) h = (h * 31 + type.charCodeAt(i)) >>> 0;
    return { color: PALETTE[h % PALETTE.length], emoji };
  }

  /** Share label for the Workout types card: whole % normally, but a type
   *  with at least one workout never reads "0%" — tiny shares show one
   *  decimal (or "<0.1%" when even that would round to zero). */
  function fmtTypePct(pct, count) {
    const rounded = Math.round(pct);
    if (rounded === 0 && count > 0) {
      if (pct < 0.05) {
        try { return "<" + new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(0.1) + "%"; }
        catch (e) { return "<0.1%"; }
      }
      try { return new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(pct) + "%"; }
      catch (e) { return pct.toFixed(1) + "%"; }
    }
    try { return new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(rounded) + "%"; }
    catch (e) { return rounded + "%"; }
  }

  /** Split a stored type string ("Back, Biceps") into individual types. */
  function splitTypes(str) {
    return String(str == null ? "" : str).split(",").map((s) => s.trim()).filter(Boolean);
  }

  function existingTypes() {
    const set = new Set();
    Store().workouts.forEach((w) => splitTypes(w.type).forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }
  // Preferred chip order in Progress. Neck lives in Settings › Profile now —
  // historic Neck records stay stored (exports, body-fat fallback) but are
  // never charted or edited in Progress.
  const MEAS_CHIP_ORDER = ["Weight", "Waist"];
  function existingMeasTypes() {
    const set = new Set(Store().measurements.map((m) => m.type));
    set.delete("Neck");
    const rest = Array.from(set).filter((t) => !MEAS_CHIP_ORDER.includes(t)).sort();
    return [...MEAS_CHIP_ORDER.filter((t) => set.has(t)), ...rest];
  }

  /* ---------------- small helpers ---------------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function el(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }

  /* ---------------- rich text (inline notes formatting) ----------------
     Notes store lightweight **bold**, *italic* and ==accent== markers.
     Render safely and cache the escaped HTML: plain notes use an
     escape-only fast path, and repeated renders reuse the same result. */
  const RICH_CACHE_LIMIT = 250;
  const richCache = new Map();
  function renderRichMarkup(s) {
    let out = "", i = 0;
    while (i < s.length) {
      if (s.substr(i, 3) === "***") {
        const end3 = s.indexOf("***", i + 3);
        if (end3 !== -1) {
          out += "<b><i>" + renderRichMarkup(s.slice(i + 3, end3)) + "</i></b>";
          i = end3 + 3;
          continue;
        }
      }
      if (s.substr(i, 2) === "**" || s.substr(i, 2) === "==") {
        const marker = s.substr(i, 2);
        const end = s.indexOf(marker, i + 2);
        if (end !== -1 && end > i + 2) {
          const inner = renderRichMarkup(s.slice(i + 2, end));
          out += marker === "**" ? "<b>" + inner + "</b>" : '<span class="rt-accent">' + inner + "</span>";
          i = end + 2;
          continue;
        }
      }
      if (s.charAt(i) === "*") {
        const endI = s.indexOf("*", i + 1);
        if (endI !== -1 && endI > i + 1) {
          out += "<i>" + renderRichMarkup(s.slice(i + 1, endI)) + "</i>";
          i = endI + 1;
          continue;
        }
      }
      let next = s.length;
      for (let j = i + 1; j < s.length; j++) {
        const ch = s.charAt(j);
        if (ch === "*" || (ch === "=" && s.charAt(j + 1) === "=")) { next = j; break; }
      }
      out += esc(s.slice(i, next));
      i = next;
    }
    return out;
  }
  function richText(text) {
    const src = String(text == null ? "" : text);
    if (!src) return "";
    const hit = richCache.get(src);
    if (hit !== undefined) return hit;
    const html = src.indexOf("*") === -1 && src.indexOf("==") === -1 ? esc(src) : renderRichMarkup(src);
    if (richCache.size >= RICH_CACHE_LIMIT) richCache.delete(richCache.keys().next().value);
    richCache.set(src, html);
    return html;
  }
  function richPlain(text) {
    const src = String(text == null ? "" : text);
    if (src.indexOf("*") === -1 && src.indexOf("==") === -1) return src;
    return src.replace(/\*\*\*|\*\*|\*|==/g, "");
  }
  function richToolbarHTML() {
    const escAttr = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    return '<div class="rt-toolbar" role="toolbar" aria-label="' + escAttr(t("shell.rich.toolbarAria")) + '">' +
      '<button type="button" class="rt-btn" data-rt="bold" title="' + escAttr(t("shell.rich.boldTitle")) + '" aria-label="' + escAttr(t("shell.rich.boldAria")) + '"><b>B</b></button>' +
      '<button type="button" class="rt-btn" data-rt="italic" title="' + escAttr(t("shell.rich.italicTitle")) + '" aria-label="' + escAttr(t("shell.rich.italicAria")) + '"><i>I</i></button>' +
      '<button type="button" class="rt-btn rt-btn-accent" data-rt="accent" title="' + escAttr(t("shell.rich.accentTitle")) + '" aria-label="' + escAttr(t("shell.rich.accentAria")) + '"><span>A</span></button>' +
      '</div>';
  }
  function enhanceRichTextareas(root, selector, opts) {
    const showToolbar = !opts || opts.toolbar !== false;
    const list = root.querySelectorAll(selector || "textarea[data-rich]");
    Array.prototype.forEach.call(list, (ta) => {
      if (ta._rtEnhanced) return;
      ta._rtEnhanced = true;
      ta.setAttribute("data-rich", "1");
      if (!showToolbar) return;
      const editor = document.createElement("div");
      editor.className = "rt-editor";
      ta.parentNode.insertBefore(editor, ta);
      const tpl = document.createElement("template");
      tpl.innerHTML = richToolbarHTML();
      editor.appendChild(tpl.content.firstChild);
      editor.appendChild(ta);
    });
  }
  function wrapRichSelection(ta, type) {
    if (!ta) return;
    const marks = { bold: "**", italic: "*", accent: "==" }[type];
    if (!marks) return;
    const val = ta.value;
    const start = ta.selectionStart == null ? val.length : ta.selectionStart;
    const end = ta.selectionEnd == null ? val.length : ta.selectionEnd;
    const sel = val.slice(start, end);
    const isItalic = type === "italic";
    if (start >= marks.length && end + marks.length <= val.length &&
        val.slice(start - marks.length, start) === marks &&
        val.slice(end, end + marks.length) === marks &&
        (!isItalic || (val.charAt(start - 2) !== "*" && val.charAt(end + 1) !== "*"))) {
      ta.value = val.slice(0, start - marks.length) + sel + val.slice(end + marks.length);
      ta.selectionStart = start - marks.length;
      ta.selectionEnd = end - marks.length;
    } else {
      const text = sel || t("shell.rich.placeholder");
      ta.value = val.slice(0, start) + marks + text + marks + val.slice(end);
      ta.selectionStart = start + marks.length;
      ta.selectionEnd = start + marks.length + text.length;
    }
    ta.focus();
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function wireRichText(root, selector, opts) {
    if (!root) return;
    enhanceRichTextareas(root, selector, opts);
    if (root._rtWired) return;
    root._rtWired = true;
    root.addEventListener("click", (e) => {
      const btn = e.target.closest ? e.target.closest("[data-rt]") : null;
      if (!btn || !root.contains(btn)) return;
      e.preventDefault();
      const editor = btn.closest(".rt-editor");
      const ta = editor ? editor.querySelector("textarea[data-rich]") : null;
      if (ta) wrapRichSelection(ta, btn.getAttribute("data-rt"));
    });
    root.addEventListener("keydown", (e) => {
      const ta = e.target.closest ? e.target.closest("textarea[data-rich]") : null;
      if (!ta || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const type = { b: "bold", i: "italic", e: "accent" }[String(e.key).toLowerCase()];
      if (!type) return;
      e.preventDefault();
      wrapRichSelection(ta, type);
    });
  }
  const ICONS = {
    pencil: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 3l4 4L8 20l-5 1 1-5L17 3z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg>',
    flame: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 22c4 0 7-2.7 7-7 0-3.5-2.5-6-4-8-.6 1.4-1.5 2.6-2.5 3.5.3-3-1-7-3.5-8.5C9 5 12 8 9 15c-1-1.5-1.5-3-1.5-4.5C5 12.5 5 18 12 22z"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
    zap: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
    dumbbell: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5l11 11M6.5 17.5l11-11"/><circle cx="5" cy="5" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/></svg>',
    scale: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v18M8 21h8M6 7h12M6 7l-3 6a4 4 0 0 0 6 0L6 7zM18 7l-3 6a4 4 0 0 0 6 0l-3-6z"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15V3m0 0L8 7m4-4l4 4M4 21h16"/></svg>',
    database: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>',
    activity: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 13h4l2-6 4 12 2-6h6"/></svg>',
    target: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 18l-6-6 6-6"/></svg>',
    forward: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 18l6-6-6-6"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6L9 17l-5-5"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4zM7 6H4a2 2 0 0 0 2 4M17 6h3a2 2 0 0 1-2 4"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M12 11.5V16"/></svg>'
  };
  function icon(name, cls) {
    return `<span class="${cls || "stat-icon"}">${ICONS[name] || ICONS.activity}</span>`;
  }

  /* ---------------- color themes ---------------- */

  /* Curated color themes (Settings > Appearance). `preview` colors paint the
   * mini mock inside each theme card; the live palette comes from CSS tokens. */
  const COLOR_THEMES = [
    { id: "ember", name: "Ember", get tag() { return t("shell.theme.tag.ember"); }, preview: { bg: "#171411", surface: "#29231D", text: "#F4EBDD", accent: "#E6A04B", accent2: "#C8753D" } },
    { id: "focus-classic", name: "Focus Classic", get tag() { return t("shell.theme.tag.focus-classic"); }, preview: { bg: "#0F1720", surface: "#182535", text: "#F3F6FA", accent: "#5B8DEF", accent2: "#7CB7D9" } },
    { id: "monokai", name: "Monokai", get tag() { return t("shell.theme.tag.monokai"); }, preview: { bg: "#272822", surface: "#414339", text: "#F8F8F2", accent: "#A6E22E", accent2: "#AE81FF" } },
    { id: "pulse", name: "Pulse", get tag() { return t("shell.theme.tag.pulse"); }, preview: { bg: "#201318", surface: "#352028", text: "#FCEBF2", accent: "#CE3372", accent2: "#F783AC" } },
    { id: "forest", name: "Forest", get tag() { return t("shell.theme.tag.forest"); }, preview: { bg: "#101A16", surface: "#1F3027", text: "#E8F1EA", accent: "#78B889", accent2: "#A3BE8C" } },
    { id: "cyan", name: "Cyan", get tag() { return t("shell.theme.tag.cyan"); }, preview: { bg: "#0B1D25", surface: "#14313B", text: "#E9F6FA", accent: "#22D3EE", accent2: "#2DD4BF" } }
  ];

  /** Stored theme id, falling back to Ember (the default) when missing.
   *  Retired Blaze/Custom ids migrate to Cyan. */
  function currentCtheme() {
    const raw = Store().settings.ctheme;
    const rawId = raw === "blaze" || raw === "custom" ? "cyan" : raw;
    const id = rawId;
    return COLOR_THEMES.some((t) => t.id === id) ? id : "ember";
  }

  /** Live theme token reader (charts read the active palette through this). */
  function cssColor(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#6366f1";
  }

  window.Focus = window.Focus || {};
  window.Focus.UI = {
    state, markDashEnter,
    TYPE_STYLES, typeStyle, fmtTypePct, splitTypes, existingTypes, existingMeasTypes,
    esc, el, icon, ICONS,
    richText, richPlain, wireRichText,
    COLOR_THEMES, currentCtheme, cssColor
  };
})();
