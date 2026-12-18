# Focus — Agent Architecture Guide

Short map for agents. Read this before touching code. Vanilla JS, no build,
no dependencies, offline-first. Private file rules live in `AGENTS.md`.

## Entry point and boot order

1. `index.html` — shell, sidebar, sections (`section.view`, all but one `hidden`).
   Head links: favicon, `manifest.webmanifest`, apple-touch icon, theme-color.
   Head snippet reads `localStorage["focus:prefs"]` and sets theme attrs and
   `<html lang>` pre-paint. One CSS link: `app/css/app.css?v=N`. Then blocking
   classic scripts: i18n engine + `en/` and `es/` dictionaries + catalog,
   domain/UI modules, `pwa.js` before `app.js`; `app.js` calls `boot()`.
2. `app/js/app.js` → `boot()` (line ~136): `Focus.Store.init()` →
   restore and apply `Focus.I18n` language (persist handler + `onChange`
   refresh hook) → `seedIfNeeded()` → `initTheme/initNav/initYearControl/
   initQuickAdd/initGlobalDelegation` → `showView(dashboard)` → reminder timer
   → `Focus.Pwa.init()` (non-blocking SW registration; skipped on `file://`) →
   onboarding `setTimeout(600)`. Storage-blocked tabs get a notice, not a hang.
   Offline/PWA architecture, cache rules and update lifecycle live in
   `app/docs/PWA-OFFLINE.md`; `sw.js` at the repo root owns the app-shell cache.
3. `Focus.Store.init()` (`store.js`): `openDB()` (v3, `focus-tracker`), then one
   parallel `Promise.all` of `getAll(workouts, measurements, rests)` +
   `loadSettings()` + `loadMwRecords()`. Then the one-time My Workouts starter
   package (71 exercises, 9 groups, default Workouts plan), guarded by
   `settings.myWorkoutsStarterSeeded`, plus idempotent normalize/migrate
   (writes only when something actually changed). `deleteAllMwConfiguration()`
   and `resetAll({ deleteMyWorkouts })` keep that marker set so deleted
   starter content never returns. No loading screen exists;
   the shell shows once the first render runs.

## Namespace map (`window.Focus.*`)

| Owner | File |
|---|---|
| `Store` | `app/js/store.js` (only file touching IndexedDB) |
| `App` | `app/js/app.js` (boot, nav, delegation, year, quick-add) |
| `UI` (+`state`) | `app/js/ui.js`, `app/js/ui/core.js`, `shared/*`, `views/*` |
| `Stats`, `Insights` | `app/js/stats.js`, `insightsEngine.js` |
| `Recovery` | `app/js/recoveryEngine.js` |
| `ProgressEngine`, `TDEEEngine` | `progressEngine.js`, `tdeeEngine.js` |
| `Charts` | `app/js/charts.js` (hand-rolled SVG, no lib) |
| `MyWorkouts`, `MyWorkoutsModels`, `MyWorkoutsValidation`, `MyWorkoutsDates` | `app/js/myWorkouts/*`, `app/js/ui/views/myworkouts.js` |
| `Excel`, `Pdf` (+ `PdfOptions`, `PdfTheme`, `PdfLoader`, `PdfReportData`, `PdfCharts`, `PdfLayout`, `PdfDocument`), `Onboarding` | `excel.js`, `pdf.js`, `pdf/*`, `onboarding.js` (Driver.js vendored) |
| `Pwa` | `app/js/pwa.js` (SW registration, update notice, optional storage protection) + root `sw.js` (app-shell cache) |
| `I18n` | `app/js/i18n/i18n.js` (engine + `Intl` formatting + missing-key diagnostics), `app/js/i18n/catalog.js` (built-in content/display resolver), `app/js/i18n/{en,es}/*.js` dictionaries. See `app/docs/LOCALIZATION.md`. |

Heavy vendor libs (`app/lib/xlsx*`, `app/vendor/pdfmake/0.3.16/*`, `seed-data.js`) load lazily via `Focus.App.ensureLibs()` / `Focus.PdfLoader` — never add them to `index.html`. PDF modules are lazy-loaded by `data.js` when the Data view opens; pdfmake itself loads only on export confirmation. Every lazy URL used offline must stay in `sw.js` `PRECACHE` with its exact `?v=`; bump `CACHE_VERSION` when any cached file changes.

## Data: in-memory write-through cache

- `Store.init()` loads everything once; views read `Store.workouts`,
  `Store.measurements`, `Store.rests`, `Store.mw*`, `Store.settings`
  synchronously. Never query IndexedDB from a view.
- `settings.language` is a validated enum (`en`/`es`, default `en`);
  `setSetting("language")` mirrors it to `focus:prefs`. Stored records keep
  canonical English values/types and stable IDs; localization happens at
  display time through `Focus.I18n.t()` and `Focus.I18n.catalog`.
- Mutations (`add/update/delete*`, `mwSave*`, `setSetting(s)`) persist first
  (single `put`, batched `bulkPut` for imports), then update memory, then
  `notify()`. `setSetting/setSettings` do NOT notify (discrete UI refresh).
- `onChange(cb)` has ONE consumer: `boot()` → `renderCurrent()`, deferred
  while a modal is open. Do not add render loops.
- Schema v3: `workouts{id}`, `measurements{id}`, `settings{k}`,
  `rests{date}`. MW planning data = per-record keys in `settings`
  (`mw:ex|gr|pl|ov:<id>`), never training records. Date/type indexes exist
  but reads are `getAll` + in-memory filter — do not add indexes or bump the
  version without a data-safe migration.

## Rendering and events

- `showView(name)` toggles sections, sets localized titles, calls
  `renderCurrent()`. `I18n.onChange` re-renders the current view/modal in place
  and restores unsaved form input; it does not change units or calculations.
- All application-owned UI strings come from dictionaries; never add
  hardcoded user-facing text. Built-in content uses `Focus.I18n.catalog`;
  user-created content is shown verbatim.
- Views rebuild their own `innerHTML`; per-render listeners die with old
  nodes. Persistent-node listeners must be bound-once guarded
  (see `prevTipBound` in dashboard).
- Global clicks go through `initGlobalDelegation` + `data-action` switch in
  `app.js`. New buttons: use `data-action="<verb>"` + `data-*` params, add a
  `case` there — not a per-node `addEventListener`.
- Search inputs debounce 120 ms (`app.js`). Charts: read theme vars once per
  render; reuse is manual (no chart lib to dispose, SVG is replaced).

## Cache-busting (`?v=`)

`index.html` script tags and `app/css/app.css` `@import`s carry `?v=N`.
When you edit a file, bump ONLY that file's `?v`, update the matching
`PRECACHE` entry in `sw.js` (and lazy `DATA_WRAPPER_URLS` in
`app/js/ui/views/data.js` for PDF modules), keep `smoke-test.html` refs in
sync, and bump `sw.js` `CACHE_VERSION`. Run `quick-check.mjs` to catch stale
refs and precache omissions. Dictionary files are versioned the same way;
see `app/docs/LOCALIZATION.md` for adding keys or languages.

## Checks

- Standalone localization check: `"$FREEBUFF_BUN" app/scripts/check-i18n.mjs`
  Validates dictionary loading, key parity, plurals, catalog coverage and
  static key references; `quick-check.mjs` runs it automatically.
- Fast pre-check (seconds, no browser): `"$FREEBUFF_BUN" app/scripts/quick-check.mjs`
  Builds changed JS, verifies every `?v` ref resolves to a real file, and
  validates the manifest, icons, `sw.js` `PRECACHE` coverage and i18n.
- Full suite (Windows + Chrome, ~1-2 min): `"$FREEBUFF_BUN" app/scripts/run-smoke.mjs`
  Must be green (`fail=0`) before each commit.
- PWA browser check (Windows + Chrome): `"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs`
  Tests first visit, offline operation, server outage, update lifecycle and
  `file://` startup. See `app/docs/PWA-OFFLINE.md`.
- Order: quick-check after every edit, smoke suite before each commit.

## Perf notes (measured scale: hundreds–low-thousands of records)

- Boot cost ≈ script parse (~1 MB). Keep `index.html` scripts lean; lazy-load
  via `ensureLibs`, never eagerly.
- Renders are O(history) in-memory passes. Share one aggregate per render
  (e.g. one `dayAggregates` for calendar+dashboard) instead of recomputing
  per month/chart. No pagination/virtualization — unjustified at this scale.
- One small Service Worker (`sw.js`, native Cache API) serves only the static app shell; no Web Workers, no new deps without measured need.
