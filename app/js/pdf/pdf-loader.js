/* =========================================================================
 * Focus.PdfLoader — lazy, cached loader for the local pdfmake runtime.
 * No network request is made beyond the local vendor files.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params) {
    const i = I();
    return i ? i.t("pdf." + key, params) : key;
  }

  const VERSION = "0.3.16";
  // Resolve from this module's location so the loader works both from the
  // app root (index.html) and from nested pages (tests, docs previews).
  const BASE = (function () {
    try {
      const s = document.currentScript;
      if (s && s.src) return new URL("../../../", s.src).href;
    } catch (e) { /* fall through to root-relative paths */ }
    return "";
  })();
  const PDFMAKE_URL = BASE + "app/vendor/pdfmake/" + VERSION + "/pdfmake.min.js";
  const FONTS_URL = BASE + "app/vendor/pdfmake/" + VERSION + "/fonts_barlow.js";
  let loading = null;

  function vfsKeys() {
    const pm = window.pdfMake;
    if (!pm) return [];
    // fonts_barlow.js registers its files with addVirtualFileSystem and keeps
    // a reference on window.FocusPdfFonts; pdfmake may also expose the VFS.
    const vfs = pm.vfs || pm.virtualfs || pm.virtualFileSystem ||
      (window.vfs && typeof window.vfs === "object" ? window.vfs : null) ||
      (window.FocusPdfFonts && typeof window.FocusPdfFonts === "object" ? window.FocusPdfFonts : null);
    return vfs && typeof vfs === "object" ? Object.keys(vfs) : [];
  }

  function fontsReady() {
    const pm = window.pdfMake;
    if (!pm || typeof pm.createPdf !== "function") return false;
    const keys = vfsKeys();
    const hasFiles = keys.some((k) => /Barlow-Regular\.ttf$/i.test(k)) &&
      keys.some((k) => /Barlow-Bold\.ttf$/i.test(k));
    const hasFonts = !!(pm.fonts && pm.fonts.Barlow && pm.fonts.BarlowDisplay);
    return hasFiles && hasFonts;
  }

  function isReady() {
    return !!(window.pdfMake && typeof window.pdfMake.createPdf === "function" && fontsReady());
  }

  function loadScript(src, marker) {
    return new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts || []).find((s) => s.dataset && s.dataset.focusPdfLib === marker);
      if (existing) {
        if (existing.dataset.loaded === "1") { resolve(); return; }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error(tr("loader.loadFailed", { src }))), { once: true });
        return;
      }
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      el.dataset.focusPdfLib = marker;
      el.onload = () => {
        el.dataset.loaded = "1";
        resolve();
      };
      el.onerror = () => {
        el.remove();
        reject(new Error(tr("loader.loadFailed", { src })));
      };
      document.head.appendChild(el);
    });
  }

  async function ensureRuntime() {
    if (isReady()) return window.pdfMake;
    if (loading) return loading;
    loading = (async () => {
      await loadScript(PDFMAKE_URL, "pdfmake");
      if (!window.pdfMake || typeof window.pdfMake.createPdf !== "function") {
        throw new Error(tr("loader.runtimeInit"));
      }
      await loadScript(FONTS_URL, "pdfmake-fonts");
      if (!isReady()) {
        const keys = vfsKeys();
        throw new Error(tr("loader.fontsInit") + (keys.length ? tr("loader.fontsMissing") : tr("loader.fontsEmpty")));
      }
      return window.pdfMake;
    })().catch((e) => {
      loading = null;
      throw e;
    });
    return loading;
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfLoader = {
    VERSION,
    PDFMAKE_URL,
    FONTS_URL,
    ensureRuntime,
    isReady
  };
})();
