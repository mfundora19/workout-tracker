/* =========================================================================
 * Focus.I18n — lightweight local localization engine
 * -------------------------------------------------------------------------
 * Classic script (works on file:// and HTTP), no dependencies, offline.
 * Dictionaries are registered by local language scripts through
 * I18n.register(lang, { "namespace.key": "value", ... }). English is the
 * canonical fallback; any additional language only needs its own scripts
 * plus registerLanguage() metadata.
 * ========================================================================= */
(function (root) {
  "use strict";

  var F = root.Focus = root.Focus || {};
  var LANGUAGES = {
    en: { code: "en", name: "English", nativeName: "English", locale: "en-US" },
    es: { code: "es", name: "Spanish", nativeName: "Español", locale: "es-ES" }
  };
  var DEFAULT_LANGUAGE = "en";
  var KEY_RE = /^[a-z][A-Za-z0-9-]*(\.[A-Za-z0-9_-]+)+$/;

  var dictionaries = {};
  var current = DEFAULT_LANGUAGE;
  var duplicates = [];
  var invalidKeys = [];
  var emptyValues = [];
  var missing = Object.create(null);
  var persistHandler = null;
  var changeHandlers = [];

  function ensureDict(lang) {
    if (!dictionaries[lang]) dictionaries[lang] = {};
    return dictionaries[lang];
  }
  ensureDict(DEFAULT_LANGUAGE);
  ensureDict("es");

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function isSupported(lang) { return typeof lang === "string" && has(LANGUAGES, lang); }

  function registerLanguage(meta) {
    if (!meta || typeof meta.code !== "string" || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(meta.code)) {
      throw new Error("Focus.I18n: invalid language metadata");
    }
    LANGUAGES[meta.code] = {
      code: meta.code,
      name: String(meta.name || meta.code),
      nativeName: String(meta.nativeName || meta.name || meta.code),
      locale: String(meta.locale || meta.code)
    };
    ensureDict(meta.code);
    return LANGUAGES[meta.code];
  }

  function register(lang, entries) {
    if (!isSupported(lang)) throw new Error("Focus.I18n: unsupported language " + lang);
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
      throw new Error("Focus.I18n: dictionary for " + lang + " must be an object");
    }
    var dict = ensureDict(lang);
    Object.keys(entries).forEach(function (key) {
      if (!KEY_RE.test(key)) invalidKeys.push({ lang: lang, key: key });
      if (has(dict, key)) duplicates.push({ lang: lang, key: key });
      var value = entries[key];
      if (typeof value !== "string") {
        invalidKeys.push({ lang: lang, key: key, reason: "not-a-string" });
        return;
      }
      if (!value.trim()) emptyValues.push({ lang: lang, key: key });
      dict[key] = value;
    });
  }

  function getSupportedLanguages() {
    return Object.keys(LANGUAGES).map(function (code) {
      var m = LANGUAGES[code];
      return { code: m.code, name: m.name, nativeName: m.nativeName, locale: m.locale };
    });
  }

  function getLanguage() { return current; }
  function getLocale(lang) {
    var code = lang && isSupported(lang) ? lang : current;
    return LANGUAGES[code].locale;
  }
  function locale() { return getLocale(current); }

  function hasKey(key, lang) {
    var code = lang && isSupported(lang) ? lang : current;
    return has(ensureDict(code), key);
  }

  function applyDocumentLang() {
    try {
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.lang = current;
      }
    } catch (e) { /* non-DOM context */ }
  }

  function dispatchChange() {
    changeHandlers.forEach(function (fn) {
      try { fn(current); } catch (e) { /* a listener must not break switching */ }
    });
    try {
      if (typeof document !== "undefined" && typeof CustomEvent === "function") {
        document.dispatchEvent(new CustomEvent("focus:languagechange", { detail: { language: current } }));
      }
    } catch (e) { /* older browsers */ }
  }

  /** Set the active language. Persistence is delegated to the registered
   *  handler (Store-backed) unless opts.persist === false. */
  function setLanguage(lang, opts) {
    if (!isSupported(lang)) return false;
    var changed = current !== lang;
    current = lang;
    applyDocumentLang();
    if (persistHandler && (!opts || opts.persist !== false)) {
      try { persistHandler(lang); } catch (e) { /* storage failure must not block UI */ }
    }
    if (changed) dispatchChange();
    return true;
  }

  /** Initial boot hook: sets the active language without persisting or
   *  re-rendering (the app renders once after Store.init). */
  function init(lang) {
    current = isSupported(lang) ? lang : DEFAULT_LANGUAGE;
    applyDocumentLang();
    return current;
  }

  function setPersistHandler(fn) { persistHandler = typeof fn === "function" ? fn : null; }
  function onChange(fn) { if (typeof fn === "function") changeHandlers.push(fn); }

  function pluralCategory(count, lang) {
    try {
      return new Intl.PluralRules(getLocale(lang)).select(Number(count));
    } catch (e) {
      return Number(count) === 1 ? "one" : "other";
    }
  }

  function recordMissing(lang, key) {
    if (!missing[lang]) missing[lang] = {};
    missing[lang][key] = true;
  }

  function pluralKey(lang, key, count) {
    var cat = pluralCategory(count, lang);
    var candidates = [key + "." + cat, key + ".other"];
    for (var i = 0; i < candidates.length; i++) {
      if (has(ensureDict(lang), candidates[i])) return candidates[i];
    }
    return null;
  }

  function lookup(lang, key, count) {
    var dict = ensureDict(lang);
    if (count != null && typeof count === "number") {
      var pk = pluralKey(lang, key, count);
      if (pk) return { key: pk, value: dict[pk] };
    }
    if (has(dict, key)) return { key: key, value: dict[key] };
    return null;
  }

  function interpolate(template, params) {
    if (template == null) return "";
    if (!params) return String(template);
    return String(template).replace(/\{([A-Za-z0-9_]+)\}/g, function (match, name) {
      return params[name] != null ? String(params[name]) : match;
    });
  }

  /** Translate a key. `params.count` enables plural keys (`key.one`,
   *  `key.other`, ...). Missing Spanish keys fall back to English and are
   *  recorded for diagnostics/tests; a key missing everywhere is returned
   *  for visibility instead of crashing. */
  function t(key, params, opts) {
    if (typeof key !== "string" || !key) return "";
    var count = params && typeof params.count === "number" ? params.count : null;
    var hit = lookup(current, key, count);
    if (!hit && current !== DEFAULT_LANGUAGE) {
      recordMissing(current, key);
      hit = lookup(DEFAULT_LANGUAGE, key, count);
    }
    if (!hit) {
      recordMissing(current, key);
      return key;
    }
    return interpolate(hit.value, params);
  }

  /** Apply translations to static DOM nodes.
   *  data-i18n="key"                    -> textContent
   *  data-i18n-html="key"               -> innerHTML (trusted dictionary)
   *  data-i18n-title / -aria-label /
   *  -placeholder / -alt / -content     -> attribute value
   *  data-i18n-attr="attr:key; attr:key" -> multiple attributes */
  function applyTranslations(rootNode) {
    if (typeof document === "undefined") return;
    var scope = rootNode || document;
    var q = function (sel) {
      if (scope.matches && scope.matches(sel)) return [scope];
      return Array.prototype.slice.call(scope.querySelectorAll(sel));
    };
    q("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    q("[data-i18n-html]").forEach(function (el) { el.innerHTML = t(el.getAttribute("data-i18n-html")); });
    [["data-i18n-title", "title"], ["data-i18n-aria-label", "aria-label"],
     ["data-i18n-placeholder", "placeholder"], ["data-i18n-alt", "alt"],
     ["data-i18n-content", "content"]].forEach(function (pair) {
      q("[" + pair[0] + "]").forEach(function (el) {
        el.setAttribute(pair[1], t(el.getAttribute(pair[0])));
      });
    });
    q("[data-i18n-attr]").forEach(function (el) {
      String(el.getAttribute("data-i18n-attr") || "").split(";").forEach(function (pair) {
        var parts = pair.split(":");
        if (parts.length < 2) return;
        var attr = parts[0].trim();
        var key = parts.slice(1).join(":").trim();
        if (attr && key) el.setAttribute(attr, t(key));
      });
    });
  }

  /* ---------------- localized formatting ---------------- */
  function toDate(iso) {
    if (iso instanceof Date) return iso;
    var s = String(iso == null ? "" : iso);
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  function formatNumber(value, opts) {
    if (value == null || !isFinite(Number(value))) return "—";
    try {
      return new Intl.NumberFormat(locale(), opts || {}).format(Number(value));
    } catch (e) { return String(value); }
  }
  function formatPercent(fraction, digits) {
    if (fraction == null || !isFinite(Number(fraction))) return "—";
    try {
      return new Intl.NumberFormat(locale(), {
        style: "percent",
        minimumFractionDigits: digits || 0,
        maximumFractionDigits: digits || 0
      }).format(Number(fraction));
    } catch (e) { return Math.round(Number(fraction) * 100) + "%"; }
  }
  function formatDate(iso, opts) {
    var d = toDate(iso);
    if (!d) return "—";
    try {
      return new Intl.DateTimeFormat(locale(), opts || { year: "numeric", month: "long", day: "numeric" }).format(d);
    } catch (e) { return String(iso); }
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function monthShort(monthIndex) {
    try {
      return cap(new Intl.DateTimeFormat(locale(), { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, monthIndex, 15))));
    } catch (e) { return ""; }
  }
  function monthLong(monthIndex) {
    try {
      return cap(new Intl.DateTimeFormat(locale(), { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, monthIndex, 15))));
    } catch (e) { return ""; }
  }
  function weekdayShort(dayIndex) {
    try {
      // 2024-01-07 is a Sunday (dayIndex 0).
      return cap(new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + dayIndex))));
    } catch (e) { return ""; }
  }
  function weekdayLong(dayIndex) {
    try {
      return cap(new Intl.DateTimeFormat(locale(), { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + dayIndex))));
    } catch (e) { return ""; }
  }
  function weekdayLabels(weekStartsOn) {
    var order = weekStartsOn === "sunday" ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
    return order.map(weekdayShort);
  }

  /* ---------------- diagnostics ---------------- */
  function getMissingKeys() {
    var out = {};
    Object.keys(missing).forEach(function (lang) {
      out[lang] = Object.keys(missing[lang]).sort();
    });
    return out;
  }
  function clearMissingKeys() { missing = Object.create(null); }

  function checkCompleteness() {
    var codes = Object.keys(LANGUAGES);
    var enKeys = Object.keys(ensureDict(DEFAULT_LANGUAGE));
    var report = {
      languages: codes,
      englishKeys: enKeys.length,
      missing: {},
      extra: {},
      empty: emptyValues.slice(),
      duplicates: duplicates.slice(),
      invalidKeys: invalidKeys.slice(),
      unresolvedAtRuntime: getMissingKeys()
    };
    codes.forEach(function (lang) {
      if (lang === DEFAULT_LANGUAGE) return;
      var dict = ensureDict(lang);
      var keys = Object.keys(dict);
      report.missing[lang] = enKeys.filter(function (k) { return !has(dict, k); });
      report.extra[lang] = keys.filter(function (k) { return !has(ensureDict(DEFAULT_LANGUAGE), k); });
    });
    return report;
  }

  F.I18n = {
    DEFAULT_LANGUAGE: DEFAULT_LANGUAGE,
    registerLanguage: registerLanguage,
    register: register,
    t: t,
    hasKey: hasKey,
    getLanguage: getLanguage,
    getLocale: getLocale,
    locale: locale,
    getSupportedLanguages: getSupportedLanguages,
    setLanguage: setLanguage,
    init: init,
    setPersistHandler: setPersistHandler,
    onChange: onChange,
    applyTranslations: applyTranslations,
    applyDocumentLang: applyDocumentLang,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    formatDate: formatDate,
    monthShort: monthShort,
    monthLong: monthLong,
    weekdayShort: weekdayShort,
    weekdayLong: weekdayLong,
    weekdayLabels: weekdayLabels,
    pluralCategory: pluralCategory,
    getMissingKeys: getMissingKeys,
    clearMissingKeys: clearMissingKeys,
    checkCompleteness: checkCompleteness
  };
})(typeof window !== "undefined" ? window : globalThis);
