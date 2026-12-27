# Focus PWA & Offline Behavior

This document explains how Focus's offline/PWA layer is built, how the local
`file://` copy keeps working from the same source code, and how the hosted
HTTPS Progressive Web App operates. It also gives maintainers the rules for
updating the offline cache and testing offline behavior safely.

> **Status:** the hosted HTTPS version is live at
> <https://focus-fitness.pages.dev/> (Cloudflare Pages, deployed from `main`).
> The PWA/offline code is tested on localhost, and the local `file://` copy
> remains supported.

## 1. User-facing behavior

- Focus shares one codebase across these environments:
  1. **Local copy:** download the repository and open `index.html` directly
     (`file://`). No server, build step or install is needed. The local copy
     skips Service Worker registration and works offline.
  2. **Hosted HTTPS web app:** open <https://focus-fitness.pages.dev/> in a
     modern browser. Installation as an app is optional (browser menu or
     install icon where supported). The service worker and installable app
     need HTTPS; `localhost` also works for development only.
- **First visit (online):** the browser downloads the app, Focus opens its
  IndexedDB database, and the Service Worker (`sw.js`) caches the complete
  application shell and lazy local libraries. The first load needs the
  network; after it succeeds, Focus is ready offline.
- **Later visits:** Focus loads the saved data from IndexedDB and checks for
  a newer application version when appropriate.
- **Offline / hosting outage:** after the first successful load, open Focus
  again without Internet or with the host unavailable. The interface and
  every supported feature load from the local cache. Workouts, measurements,
  goals, settings, Recovery, My Workouts, Dashboard, Calendar, Analytics,
  Body Progress, Tools, Excel/PDF/JSON exports and imports keep working.
  Saving is never blocked or conditioned on connectivity, and no offline
  warning interrupts normal use.
- **Installation is optional:** Focus works fully in a normal browser tab.
  No aggressive install prompt is shown.
- **Language (English / Español):** switch in **Settings → Profile**. The
  choice applies immediately, survives closing/reopening the app offline and
  survives app updates. All 22 dictionary files and the catalog resolver are
  precached, so switching languages offline works without a network or
  translation API. Built-in content and exports follow the selected language;
  user notes and custom content stay unchanged. See
  `app/docs/LOCALIZATION.md`.
- **Updates:** when a newer version is published, a small notice appears in
  the app style and in the selected language, with **Later** and **Reload**
  (for example `Más tarde` / `Recargar` in Spanish). The open session is not
  interrupted; the new version is applied only when the user chooses
  **Reload** (or the next normal launch). Saved records are never touched by
  an update.
- **Internet returns:** Focus checks only for a newer application version.
  It never re-sends, re-inserts or uploads personal records.

## 2. Data and storage limits

- **Personal data lives in IndexedDB on the user's device**, in the browser
  profile that opened Focus. It is not stored on Cloudflare, on the hosting
  server, or in any remote database.
- **Application files live in Cache Storage / Service Worker cache.** The
  cache holds only static app resources (HTML, CSS, JS, icons, vendored
  libraries). It is completely separate from IndexedDB and never used as a
  database.
- **Separate origins mean separate databases:**
  - `file://` copy → its own browser storage.
  - `https://focus-fitness.pages.dev` → its own IndexedDB and cache.
  - Another HTTPS domain, another browser, or another browser profile →
    separate storage.
  - Changing the hosted hostname creates a new empty IndexedDB; it is not a
    harmless rename. Choose one stable canonical HTTPS origin and keep it.
- **No automatic synchronization or migration exists** between `file://` and
  HTTPS, or between devices. To move data manually, use **Data → Export JSON
  backup** in the old environment and **Data → Import** in the new one. Excel
  and CSV files also work for moving records.
- **Backups remain essential.** Browsers can evict site data under storage
  pressure or when the user clears site data. Focus can request persistent
  storage from Settings → Data & Privacy → **Storage protection** when the
  browser supports the Storage Manager API, but browsers decide whether to
  grant it and may still apply their own policies. The backup reminder and
  JSON export are the reliable safety net.
- **Internet restoration never uploads personal records.** Focus has no
  backend API, no accounts, no cloud sync and no telemetry; the hosted version
  makes static GET requests for app files only.

## 3. Architecture

### Files

| File | Purpose |
|---|---|
| `manifest.webmanifest` | Web App Manifest: name, short name, description, relative `start_url`/`scope`, `standalone` display, theme/background colors and local icons. The manifest is one static file: brand name `Focus` and its description stay static metadata; runtime app/PWA UI is localized. |
| `sw.js` | Root Service Worker: precache install, versioned cache cleanup, navigation fallback and cache-first serving for known shell assets. Never touches IndexedDB. |
| `app/js/pwa.js` | `Focus.Pwa`: secure-context registration guard, update detection/notice, optional Storage Manager helpers, offline status label. |
| `app/css/pwa.css` | Update notice and Storage protection row styling using existing design tokens. |
| `app/icons/` | Local PWA icons: `icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`, and `icon.svg` source. |
| `app/scripts/run-pwa-test.mjs` | Headless Chrome offline/update/local `file://` verification script. |
| `app/scripts/quick-check.mjs` | Also validates the manifest, precache files and that every shell script/CSS `?v=` reference is in `PRECACHE`. |

### IndexedDB stays unchanged

The database is still `focus-tracker`, version **3**, with object stores
`workouts{id}`, `measurements{id}`, `settings{k}` and `rests{date}`. The PWA
layer does not rename the database, bump its version, add stores or migrate
data. `localStorage["focus:prefs"]` remains only a small appearance cache for
the pre-paint theme snippet in `index.html`.

### Service Worker registration

- `app.js` calls `Focus.Pwa.init()` once during `boot()`, after the first
  view renders. It is non-blocking and never throws into boot.
- Registration uses `navigator.serviceWorker.register("sw.js", { scope: "./",
  updateViaCache: "none" })`, so relative paths work at the deployment root.
- Registration runs only when:
  - the page protocol is `http:` or `https:`,
  - `window.isSecureContext === true` (HTTPS or secure localhost), and
  - `navigator.serviceWorker.register` exists.
- `file://`, insecure HTTP hosts and unsupported browsers skip registration
  silently. Focus boots normally, IndexedDB initializes normally, and no
  fatal startup error is shown.
- Registration failures are caught, logged with `console.warn("[Focus] ...")`
  and exposed in `Focus.Pwa.getStatus().error`; the app stays usable.
- The `online` event triggers only `registration.update()` to look for a newer
  application version.
- `Focus.Pwa.storageInfo()` / `requestPersistence()` are feature-detected.
  `persist()` is only called from the Settings button, never during boot.

### Cache strategy

| Request | Strategy |
|---|---|
| Navigation (`mode === "navigate"`, same origin) | Network-first. Only a successful same-origin `text/html` response is used for that load (so online users see the current shell). Network failure, non-2xx/non-HTML responses and redirects away from this origin (common captive portals/proxies) fall back to the cached `./index.html`. No separate offline app exists. |
| Known same-origin precached assets | Cache-first from the current versioned cache (`cache.match` exact URL, including `?v=` query strings). Cache miss falls back to `fetch(request)` without storing arbitrary responses. |
| Unknown same-origin requests, cross-origin requests, non-GET requests | Not intercepted by the Service Worker; normal browser behavior. |

The Service Worker does not cache runtime API data, arbitrary navigations,
personal records or cross-origin traffic. Query strings are matched exactly,
so a new `?v=` asset is never served with stale content.

### Cache versioning and precache maintenance

`sw.js` has `CACHE_VERSION` (for example `"v3"`) and `PRECACHE`, an explicit
list of every required local resource with its exact `?v=` query string.
`cache.addAll()` runs during `install` with `cache: "reload"`; every entry
must exist. **If any precache request fails, installation fails and the old
working version stays active.** Focus never claims a broken cache is ready.

When changing the app:

1. Bump the `?v=` query string only for the files you edit (existing project
   rule; `quick-check.mjs` verifies index/CSS references resolve).
2. Update `PRECACHE` in `sw.js`:
   - update changed `?v=` URLs,
   - add new required assets, including any new lazy-loaded script or vendor
     file (for example a new PDF module),
   - remove deleted assets.
   The precache covers `index.html`, the manifest, icons, `app.css` and all
   its CSS imports, every blocking script in `index.html` (including the
   `app/js/i18n/` engine, catalog and every language dictionary), and the lazy
   loaders used by `app.js` (`xlsx.full.min.js`), `data.js`
   (`excel.js`, PDF modules), `pdf-loader.js` (`pdfmake.min.js`,
   `fonts_barlow.js`) and `onboarding.js` (`driver.js.iife.js`, `driver.css`).
   When adding a language, add its dictionary scripts to `index.html` and this
   list. Do not add docs, source maps, development scripts or unused vendor
   files.
3. Bump `CACHE_VERSION` in `sw.js` whenever any precached file or URL
   changes. Never reuse an old version name. `sw.js` itself must change so
   browsers detect the new worker.
4. Run `quick-check.mjs`, `run-smoke.mjs` and `run-pwa-test.mjs` (see §5).
5. Update user-facing docs when behavior changes.

### Update lifecycle and cleanup

- No automatic `skipWaiting()` happens during install. A new worker waits
  after installation so an open session keeps using its matching cached
  files.
- `pwa.js` listens for `updatefound`. When the installing worker reaches
  `installed` and the page was already controlled by a previous worker, it
  shows the small **New version ready** notice (once per page load; **Later**
  hides it). The first install never shows the notice.
- **Reload** posts `{ type: "SKIP_WAITING" }` to the waiting worker; on
  `controllerchange` the page reloads (with a 1.5 s fallback reload). The
  user chooses the reload, so no save is interrupted.
- On `activate`, the worker deletes only caches whose names start with
  `focus-app-` and are not the current cache. It never deletes unrelated
  browser caches and never opens, clears or deletes IndexedDB. Then
  `clients.claim()` lets the active worker control open pages.
- With multiple Focus tabs open, accepting the update applies to the reloading
  tab; other tabs pick up the new version on their next reload.

### Storage errors

- `app/js/store.js` maps low-level DOMExceptions into actionable messages
  while keeping the original error as `cause`:
  - `QuotaExceededError` → storage full; export a backup and free space.
  - `SecurityError` → storage blocked; allow site data / leave private mode.
  - `InvalidStateError` / `UnknownError` / `AbortError` → storage unavailable;
    close other Focus tabs and retry.
- Messages state that saved data was not changed. Focus never clears or resets
  records to recover from a storage failure. Boot shows the storage error in
  the page subtitle and an error toast and logs it to the console.
- Transactions in `store.js` also attach an `onabort` handler with the same
  user-facing error path.

## 4. Local `file://` compatibility

- Both environments use the same `index.html`, scripts, CSS and `Store`.
- Under `file://`, `Focus.Pwa.canRegister()` is false, so `sw.js` is never
  registered and the PWA cache is never requested. The manifest link may
  remain in the HTML; that does not affect operation.
- Focus starts with the existing boot sequence and IndexedDB works in the
  tested browser (Chrome). Some browsers restrict or disable IndexedDB on
  `file://`; that is a browser limitation, not a regression. If a browser
  blocks IndexedDB for local files, use a local static server or an HTTPS
  host, and move data with JSON backup/import.
- No local web server is required just to compensate for this implementation.

## 5. Testing

### Automated checks

Run from the project root (Git Bash on Windows):

```bash
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs
```

- `quick-check.mjs`: JS syntax, `?v=` refs, manifest fields/icons, every
  `PRECACHE` file exists, and every required shell, head-asset and
  lazy-loader URL (Excel, PDF modules/runtime, onboarding Driver.js)
  is precached exactly.
- `run-smoke.mjs`: existing logic/UI suite (must be `fail=0`), now including
  PWA registration guardrails, About offline status and Storage protection UI.
- `run-pwa-test.mjs`: starts a static server on `127.0.0.1:8932` (a secure
  context) and a fresh temporary Chrome profile, then checks:
  1. First visit: boot, manifest MIME/content, Service Worker registration and
     scope, cache contents (shell + lazy libraries), IndexedDB v4 stores.
  2. Offline (DevTools offline emulation plus stopped server): cached reload,
     all views render, unknown files are not served, add/edit/delete workouts
     and measurements, settings changes, dashboard refresh, JSON backup, Excel
     and PDF generation, close/reopen persistence, immediate IndexedDB writes.
     Offline localization: Spanish switching/persistence, localized exports,
     and English user notes remain raw and visible in the Spanish Calendar
     day panel.
  3. Reconnection: records remain and are not duplicated; server sees only
     static GET requests.
  4. Hosting outage (server stopped, network emulation online): app reopens
     from cache and local writes persist.
  5. Update: `sw.js` served as the next cache version waits, both caches exist,
     notice appears, IndexedDB is untouched, clicking Reload switches to the
     new shell, deletes only the old Focus cache and keeps all data;
     post-update offline reopen works.
  6. `file://`: app boots in English, IndexedDB writes work, switching to
     Spanish works with classic local dictionaries, and reloads keep the saved
     record and the selected language (Spanish and English), while Service
     Worker registration is skipped.
  It always removes its temporary profile. The script uses the same fixed
  Chrome path as `run-smoke.mjs` (`C:\Program Files\Google\Chrome\Application\chrome.exe`).

### Manual browser test (safe procedure)

Use a throwaway browser profile or a dedicated test origin. **Never clear
site data in a profile that holds real workouts.**

1. Serve the project root locally, for example:
   `python -m http.server 8080 --bind 127.0.0.1` (or use a real HTTPS host).
2. Open `http://localhost:8080/` (localhost/127.0.0.1 are secure contexts).
3. First visit online: DevTools → Application → Manifest shows Focus/icons;
   Service Workers shows `sw.js` activated and running; Cache Storage shows
   `focus-app-<version>` with the shell files and lazy libraries.
4. Register a workout, a measurement and change a setting. They appear
   immediately in DevTools → Application → IndexedDB → `focus-tracker` (v4).
5. DevTools → Network → **Offline** (or stop the server), reload. Focus opens
   from cache; browse every view; add/edit/delete records; generate a PDF or
   Excel export; close the tab and reopen offline. Saved data must remain.
6. Go back online and reload. Records stay once; no duplicates and no data
   upload (Network shows only static app requests).
7. Update test: temporarily change `CACHE_VERSION` in `sw.js` (for example
   `v3` → `v4`) on the test copy or use `run-pwa-test.mjs`; reload online.
   The **New version ready** notice appears, the old cache remains until
   **Reload**, then only the new cache remains and all IndexedDB records are
   intact.
8. Local test: open `index.html` directly from disk. Focus boots, works with
   IndexedDB, and DevTools shows no Service Worker registered for `file://`.

### What was verified vs. not verified

- Verified locally (headless Chrome 159 on Windows, `127.0.0.1` secure
  context and `file://`): the automated checks above, including real server
  shutdown and the two-version update flow.
- **Public HTTPS deployment:** Focus is hosted at
  <https://focus-fitness.pages.dev/> through Cloudflare Pages. The automated
  tests in this repository still cover `localhost` and `file://` only.
- **Not verified in this repository:** production headers, Safari/iOS,
  Firefox, Android installation, subdirectory hosting, or real device storage
  eviction. Localhost/127.0.0.1 tests do not prove every browser or host
  behavior on the production domain.

## 6. Static HTTPS hosting (Cloudflare Pages compatible)

Focus is a static site with no build command, no server runtime and no
external CDN requirement. A standard static HTTPS host works.

Requirements:

- HTTPS in production (Service Workers require a secure context; localhost is
  allowed for development).
- Serve `index.html`, `sw.js` and `manifest.webmanifest` from the deployment
  root (same directory). Do not rewrite `/sw.js` to another file, block it,
  or serve it with an HTML MIME type. It must be reachable with a JavaScript
  MIME type and controlled scope at `/`.
- Serve `.webmanifest` as `application/manifest+json` (or another manifest
  JSON MIME type the browser accepts), `.js` as JavaScript, `.css` as CSS,
  `.json` as JSON, `.png`/`.svg`/`.ico` as images. No special runtime is
  needed.
- Keep `index.html` revalidation sensible (for example `no-cache` or short
  cache) so the browser sees new `?v=` references; versioned assets can be
  cached aggressively. The Service Worker precaches with `cache: "reload"`
  and checks `sw.js` with `updateViaCache: "none"`.
- No server-side routing is required: Focus uses hash fragments (`#/calendar`)
  and has a single HTML entry point. Do not configure a catch-all rewrite
  that intercepts `sw.js`, `manifest.webmanifest` or `app/*` files.
- The site's current paths are relative and the automated test ran at the
  origin root. Subdirectory hosting is not tested in this round: use the
  domain/subdomain root, or verify the subdirectory before relying on it.

Cloudflare Pages configuration (live at <https://focus-fitness.pages.dev/>):

1. The repository is connected to Cloudflare Pages with **no build command**
   and the repository root as the output directory.
2. `index.html`, `sw.js`, `manifest.webmanifest` and `app/` are served from
   the site root. No environment variables, Functions/Workers runtime, KV, D1,
   R2 or other backend binding are needed for this PWA layer.
3. Production deploys come from `main` only. `develop`, `feature` and `fix`
   are intentional preview branches (see `app/docs/GIT-WORKFLOW.md` §12);
   other branches are intended to have no previews. The branch build-control
   list in the Cloudflare dashboard is an owner-verified setting: confirm it
   uses **Custom branches** with `develop`, `feature` and `fix`. Preview URLs
   are public and separate origins; test them only with synthetic data and
   never with real user data.
4. After a deployment that affects hosting, open the live URL in a fresh
   browser profile; check `manifest.webmanifest` returns
   `application/manifest+json` and `sw.js` returns JavaScript, both `200`, at
   the root, then run the manual first-visit, offline, reconnection and update
   tests above.
5. Keep the production hostname stable. Changing the hostname later creates a
   new empty IndexedDB; users must move data manually with JSON export/import.
