/* =========================================================================
 * Focus Service Worker — offline application shell (Cache API only)
 * -------------------------------------------------------------------------
 * IndexedDB is the only store for personal data. This worker never touches
 * IndexedDB: it caches the static application files listed in PRECACHE so
 * Focus can open and run without a network connection after the first visit.
 *
 * Updating the app:
 *   1. Bump CACHE_VERSION (v1 -> v2 ...). Never reuse a version name.
 *   2. Update the exact URLs below (including every ?v= query string) to
 *      match index.html, app/css/app.css and the lazy loaders in
 *      app/js/app.js, app/js/onboarding.js and app/js/ui/views/data.js.
 *   3. Commit sw.js. The browser installs the new worker in the background,
 *      the page shows a small "New version ready" notice, and only reloads
 *      after the user accepts. Old focus-app-* caches are deleted on
 *      activation; personal data in IndexedDB is never touched.
 *
 * Every entry must exist. If one precache request fails, installation fails
 * (the old working version stays active) instead of advertising a broken
 * offline cache.
 * ========================================================================= */
"use strict";

const CACHE_PREFIX = "focus-app-";
const CACHE_VERSION = "v128";
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// Application shell precache list — keep in sync with index.html and lazy
// loaders. Paths are relative to the worker scope (origin-root hosting was
// tested; subdirectory hosting has not been verified yet).
const PRECACHE = [
  "./index.html",
  "./manifest.webmanifest",
  "./app/shortcut-icon.ico",
  "./app/icons/icon-192.png",
  "./app/icons/icon-512.png",
  "./app/icons/icon-512-maskable.png",
  "./app/icons/apple-touch-icon.png",

  // Built-in profile avatars (local SVG illustrations, stored by stable id).
  "./app/icons/avatars/avatar-01-dumbbell.svg",
  "./app/icons/avatars/avatar-02-trophy.svg",
  "./app/icons/avatars/avatar-03-running.svg",
  "./app/icons/avatars/avatar-04-barbell.svg",
  "./app/icons/avatars/avatar-05-kettlebell.svg",
  "./app/icons/avatars/avatar-06-squat.svg",
  "./app/icons/avatars/avatar-07-pushup.svg",
  "./app/icons/avatars/avatar-08-stopwatch.svg",
  "./app/icons/avatars/avatar-09-shaker.svg",
  "./app/icons/avatars/avatar-10-weight-plate.svg",

  "./app/css/app.css?v=172",
  "./app/css/tokens.css?v=37",
  "./app/css/base.css?v=36",
  "./app/css/controls.css?v=38",
  "./app/css/components.css?v=51",
  "./app/css/calendar.css?v=64",
  "./app/css/lists.css?v=37",
  "./app/css/overlays.css?v=40",
  "./app/css/analytics.css?v=38",
  "./app/css/data.css?v=40",
  "./app/css/tools.css?v=43",
  "./app/css/progress.css?v=45",
  "./app/css/settings.css?v=46",
  "./app/css/myworkouts.css?v=59",
  "./app/css/dashboard.css?v=41",
  "./app/css/responsive.css?v=38",
  "./app/css/milestones.css?v=1",
  "./app/css/motion.css?v=36",
  "./app/css/onboarding.css?v=2",
  "./app/css/pwa.css?v=2",
  "./app/css/mobile-nav.css?v=4",

  "./app/js/onboarding.js?v=7",
  "./app/js/version.js?v=28",
  "./app/js/myWorkouts/exercise-library.js?v=7",
  "./app/js/i18n/i18n.js?v=1",
  "./app/js/i18n/en/terms.js?v=1",
  "./app/js/i18n/es/terms.js?v=1",
  "./app/js/i18n/en/core.js?v=2",
  "./app/js/i18n/es/core.js?v=2",
  "./app/js/i18n/en/shell.js?v=10",
  "./app/js/i18n/es/shell.js?v=10",
  "./app/js/i18n/en/profiles.js?v=7",
  "./app/js/i18n/es/profiles.js?v=7",
  "./app/js/i18n/en/views1.js?v=17",
  "./app/js/i18n/es/views1.js?v=17",
  "./app/js/i18n/en/views2.js?v=12",
  "./app/js/i18n/es/views2.js?v=12",
  "./app/js/i18n/en/myworkouts.js?v=5",
  "./app/js/i18n/es/myworkouts.js?v=5",
  "./app/js/i18n/en/domain1.js?v=4",
  "./app/js/i18n/es/domain1.js?v=4",
  "./app/js/i18n/en/domain2.js?v=4",
  "./app/js/i18n/es/domain2.js?v=4",
  "./app/js/i18n/en/excel.js?v=2",
  "./app/js/i18n/es/excel.js?v=2",
  "./app/js/i18n/en/pdf.js?v=2",
  "./app/js/i18n/es/pdf.js?v=2",
  "./app/js/i18n/en/content.js?v=1",
  "./app/js/i18n/es/content.js?v=1",
  "./app/js/i18n/catalog.js?v=2",
  "./app/js/myWorkouts/dateUtils.js?v=2",
  "./app/js/myWorkouts/validation.js?v=8",
  "./app/js/myWorkouts/models.js?v=6",
  "./app/js/recoveryEngine.js?v=6",
  "./app/js/store.js?v=47",
  "./app/js/avatars.js?v=1",
  "./app/js/profiles.js?v=4",
  "./app/js/myWorkouts/service.js?v=8",
  "./app/js/myWorkouts/index.js?v=1",
  "./app/js/stats.js?v=27",
  "./app/js/insightsEngine.js?v=6",
  "./app/js/progressEngine.js?v=13",
  "./app/js/tdeeEngine.js?v=2",
  "./app/js/charts.js?v=40",
  "./app/js/ui/core.js?v=11",
  "./app/js/ui/shared/components.js?v=9",
  "./app/js/ui/shared/dialogs.js?v=5",
  "./app/js/ui/shared/forms.js?v=20",
  "./app/js/ui/views/dashboard.js?v=27",
  "./app/js/ui/views/calendar.js?v=34",
  "./app/js/ui/views/tools.js?v=13",
  "./app/js/ui/views/settings.js?v=16",
  "./app/js/ui/views/profiles.js?v=10",
  "./app/js/ui/views/progress.js?v=18",
  "./app/js/ui/views/data.js?v=18",
  "./app/js/ui/views/analytics.js?v=14",
  "./app/js/ui/views/myworkouts.js?v=58",
  "./app/js/ui.js?v=45",
  "./app/js/pwa.js?v=5",
  "./app/js/app.js?v=90",

  // Lazy-loaded local libraries and modules (optional features offline).
  "./app/lib/xlsx.full.min.js",
  "./app/js/excel.js?v=3",
  "./app/js/pdf/pdf-options.js?v=1",
  "./app/js/pdf/pdf-theme.js?v=3",
  "./app/js/pdf/pdf-loader.js?v=3",
  "./app/js/pdf/pdf-report-data.js?v=3",
  "./app/js/pdf/pdf-charts.js?v=4",
  "./app/js/pdf/pdf-layout.js?v=4",
  "./app/js/pdf/pdf-document.js?v=5",
  "./app/js/pdf.js?v=6",
  "./app/vendor/pdfmake/0.3.16/pdfmake.min.js",
  "./app/vendor/pdfmake/0.3.16/fonts_barlow.js",
  "./app/vendor/driver.js/driver.css",
  "./app/vendor/driver.js/driver.js.iife.js"
];

const SCOPE_URL = self.registration.scope;
const SHELL_URL = new URL("./index.html", SCOPE_URL).href;
const PRECACHE_URLS = new Set(PRECACHE.map((path) => new URL(path, SCOPE_URL).href));

// Updates intentionally wait after install until the page asks to activate
// them. First installations activate immediately (no previous worker exists).
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(
        PRECACHE.map((path) => new Request(new URL(path, SCOPE_URL).href, { cache: "reload" }))
      )
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Delete only Focus app caches from older versions. Never touch IndexedDB
    // or unrelated caches that belong to other apps/paths on this origin.
    await Promise.all(
      keys
        .filter((key) => key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstShell(request));
    return;
  }

  // Serve only known app shell files from the versioned cache. Unknown or
  // new-version URLs go to the network by default and are never cached.
  if (!PRECACHE_URLS.has(request.url)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => cached || fetch(request))
    )
  );
});

/** Network-first navigation with the cached Focus shell as offline fallback.
 *  Only a successful same-origin HTML response is used for this load; HTTP
 *  errors, non-HTML replies, redirects away from this origin (common captive
 *  portals/proxies) and offline failures fall back to the cache. */
async function networkFirstShell(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    const type = response.headers.get("content-type") || "";
    let sameOrigin = true;
    try {
      sameOrigin = !response.url || new URL(response.url).origin === self.location.origin;
    } catch (e) { sameOrigin = false; }
    if (response.ok && sameOrigin && type.indexOf("text/html") !== -1) return response;
    const cached = await cache.match(SHELL_URL);
    return cached || response;
  } catch (e) {
    const cached = await cache.match(SHELL_URL);
    return cached || Response.error();
  }
}
