/* =========================================================================
 * Focus.Pwa — service worker registration and safe update notice
 * -------------------------------------------------------------------------
 * Registers sw.js on HTTPS (and secure localhost) only. It is skipped for
 * file:// pages and for browsers without Service Worker support, so the
 * local GitHub copy keeps working unchanged.
 *
 * Updates never swap the worker under an active session automatically: a
 * new worker waits, the page shows a small notice, and the user chooses
 * when to reload. Personal data lives in IndexedDB and is never touched.
 * ========================================================================= */
(function () {
  "use strict";

  const SW_URL = "sw.js";
  const UPDATE_BANNER_ID = "pwaUpdateBanner";
  const t = (key, params) => {
    const tr = typeof window !== "undefined" && window.Focus && window.Focus.I18n;
    return tr ? tr.t(key, params) : key;
  };

  const status = {
    supported: false,
    registered: false,
    offlineReady: false,
    updateReady: false,
    dismissed: false,
    error: null
  };

  let initPromise = null;
  let registration = null;
  let hadController = false;
  let reloadRequested = false;
  let reloadFallback = null;

  /** Service Worker registration is only valid in a secure context over
   *  http(s). file:// and insecure hosts are intentionally excluded.
   *  isSecureContext lives on window (not location). Optional arguments make
   *  the rule testable without a browser. */
  function canRegister(loc, nav, secureContext) {
    const locationObj = loc || (typeof location !== "undefined" ? location : null);
    const navigatorObj = nav || (typeof navigator !== "undefined" ? navigator : null);
    if (!locationObj || !navigatorObj) return false;
    if (locationObj.protocol !== "https:" && locationObj.protocol !== "http:") return false;
    const secure = typeof secureContext === "boolean"
      ? secureContext
      : (typeof window !== "undefined" && window.isSecureContext === true);
    if (!secure) return false;
    return !!(navigatorObj.serviceWorker && typeof navigatorObj.serviceWorker.register === "function");
  }

  function isControlled() {
    try {
      return !!(typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.controller);
    } catch (e) { return false; }
  }

  function removeUpdateBanner() {
    const el = typeof document !== "undefined" ? document.getElementById(UPDATE_BANNER_ID) : null;
    if (el) el.remove();
  }

  function showUpdateBanner() {
    if (status.dismissed || typeof document === "undefined" || !document.body) return;
    status.updateReady = true;
    if (document.getElementById(UPDATE_BANNER_ID)) return;
    const el = document.createElement("div");
    el.id = UPDATE_BANNER_ID;
    el.className = "pwa-update";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-label", t("shell.pwa.updateAria"));
    el.innerHTML =
      '<span class="pwa-update-icon" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>' +
      '</span>' +
      '<div class="pwa-update-body">' +
        '<b>' + t("shell.pwa.updateTitle") + '</b>' +
        '<span>' + t("shell.pwa.updateBody") + '</span>' +
      '</div>' +
      '<div class="pwa-update-actions">' +
        '<button type="button" class="btn btn-sm btn-ghost" data-pwa-action="later">' + t("shell.pwa.later") + '</button>' +
        '<button type="button" class="btn btn-sm btn-primary" data-pwa-action="reload">' + t("shell.pwa.reload") + '</button>' +
      '</div>';
    document.body.appendChild(el);
    const later = el.querySelector('[data-pwa-action="later"]');
    if (later) later.addEventListener("click", () => {
      status.dismissed = true;
      removeUpdateBanner();
    });
    const reload = el.querySelector('[data-pwa-action="reload"]');
    if (reload) reload.addEventListener("click", applyUpdate);
  }

  /** Re-render an already visible update notice in the active language. */
  function refreshUpdateBanner() {
    if (typeof document === "undefined") return;
    const el = document.getElementById(UPDATE_BANNER_ID);
    if (!el) return;
    removeUpdateBanner();
    showUpdateBanner();
  }

  /** Ask the waiting worker to activate; controllerchange reloads the page. */
  function applyUpdate() {
    if (!registration || !registration.waiting) {
      if (typeof location !== "undefined") location.reload();
      return;
    }
    reloadRequested = true;
    removeUpdateBanner();
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
    if (reloadFallback) clearTimeout(reloadFallback);
    reloadFallback = setTimeout(() => {
      if (reloadRequested && typeof location !== "undefined") location.reload();
    }, 1500);
  }

  function onControllerChange() {
    status.offlineReady = true;
    if (!reloadRequested) return;
    reloadRequested = false;
    if (reloadFallback) { clearTimeout(reloadFallback); reloadFallback = null; }
    if (typeof location !== "undefined") location.reload();
  }

  function watchForUpdates(reg) {
    if (!reg) return;
    // A waiting worker always means an active/previous worker exists, even on
    // a hard reload where navigator.serviceWorker.controller is briefly null.
    if (reg.waiting) showUpdateBanner();
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && (hadController || reg.active)) showUpdateBanner();
      });
    });
  }

  function getStatus() {
    return {
      supported: status.supported,
      registered: status.registered,
      offlineReady: status.offlineReady || isControlled(),
      updateReady: status.updateReady,
      error: status.error
    };
  }

  /* ---------------- optional storage protection (Storage Manager) ----------------
   * Feature-detected and only called from a user action in Settings, so it
   * can never block startup or prompt on first visit. Browsers may deny it;
   * IndexedDB and offline caches keep working either way. */
  function storageApi(storage) {
    try {
      if (storage) return storage;
      return typeof navigator !== "undefined" && navigator.storage ? navigator.storage : null;
    } catch (e) { return null; }
  }

  function storageSupported(storage) {
    const api = storageApi(storage);
    return !!(api && typeof api.persist === "function");
  }

  function storageEstimateSupported(storage) {
    const api = storageApi(storage);
    return !!(api && typeof api.estimate === "function");
  }

  async function storageInfo(storage) {
    const api = storageApi(storage);
    const supported = storageSupported(api) || storageEstimateSupported(api);
    if (!supported) return { supported: false, persisted: false, usage: null, quota: null };
    let persisted = false;
    try {
      if (typeof api.persisted === "function") persisted = !!(await api.persisted());
    } catch (e) { /* optional API */ }
    let usage = null;
    let quota = null;
    try {
      if (typeof api.estimate === "function") {
        const est = await api.estimate();
        if (est && typeof est.usage === "number") usage = est.usage;
        if (est && typeof est.quota === "number") quota = est.quota;
      }
    } catch (e) { /* optional API */ }
    return { supported: true, persisted, usage, quota };
  }

  async function requestPersistence(storage) {
    const api = storageApi(storage);
    if (!storageSupported(api)) return { supported: false, persisted: false, granted: false };
    try {
      if (typeof api.persisted === "function" && (await api.persisted())) {
        return { supported: true, persisted: true, granted: true };
      }
      const granted = await api.persist();
      return { supported: true, persisted: !!granted, granted: !!granted };
    } catch (err) {
      return {
        supported: true,
        persisted: false,
        granted: false,
        error: err && err.message ? err.message : String(err)
      };
    }
  }

  /** Short honest label for Settings → About. */
  function offlineStatusText() {
    if (typeof location === "undefined") return t("shell.pwa.status.unavailable");
    if (location.protocol === "file:") return t("shell.pwa.status.localFile");
    if (!canRegister()) {
      if (location.protocol === "http:" && (typeof window === "undefined" || window.isSecureContext !== true)) return t("shell.pwa.status.https");
      return t("shell.pwa.status.unavailable");
    }
    if (status.offlineReady || isControlled()) return t("shell.pwa.status.ready");
    if (status.registered) return t("shell.pwa.status.caching");
    if (status.error) return t("shell.pwa.status.error");
    return t("shell.pwa.status.auto");
  }

  async function register() {
    const reg = await navigator.serviceWorker.register(SW_URL, {
      scope: "./",
      updateViaCache: "none"
    });
    registration = reg;
    status.registered = true;
    status.offlineReady = isControlled();
    watchForUpdates(reg);
    return reg;
  }

  /** Call once from app boot. Never throws; failures only log a diagnostic
   *  and leave the app fully usable online or over file://. */
  function init() {
    if (initPromise) return initPromise;
    status.supported = canRegister();
    if (!status.supported) {
      initPromise = Promise.resolve(getStatus());
      return initPromise;
    }
    hadController = isControlled();
    status.offlineReady = hadController;
    try {
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    } catch (e) { /* older browsers */ }
    initPromise = register()
      .then(() => getStatus())
      .catch((err) => {
        status.error = err && err.message ? err.message : String(err);
        console.warn("[Focus] Service worker registration failed:", err);
        return getStatus();
      });
    // When connectivity returns, check only for a newer application version.
    // Personal records are already in IndexedDB and are never re-sent.
    window.addEventListener("online", () => {
      if (!registration) return;
      registration.update().catch((err) => {
        console.warn("[Focus] Service worker update check failed:", err);
      });
    });
    return initPromise;
  }

  window.Focus = window.Focus || {};
  window.Focus.Pwa = {
    SW_URL,
    canRegister,
    init,
    getStatus,
    applyUpdate,
    refreshUpdateBanner,
    offlineStatusText,
    storageSupported,
    storageInfo,
    requestPersistence
  };
})();
