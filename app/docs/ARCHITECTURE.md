# Focus — Agent Architecture Guide

Short map for agents. Read this before touching code. Vanilla JS, no build,
no dependencies, offline-first. Private file rules live in `AGENTS.md`.

## Entry point and boot order

1. `index.html` — shell: desktop sidebar, mobile/tablet top app bar and bottom navigation, shared profile popover, sections (`section.view`, all but one `hidden`).
   Head links: favicon, `manifest.webmanifest`, apple-touch icon, theme-color.
   Head snippet reads `localStorage["focus:prefs"]` and sets theme attrs and
   `<html lang>` pre-paint. One CSS link: `app/css/app.css?v=N`. Then blocking
   classic scripts: i18n engine + `en/` and `es/` dictionaries + catalog,
   domain/UI modules, `pwa.js` before `app.js`; `app.js` calls `boot()`.
2. `app/js/app.js` → `boot()` (line ~136): `Focus.Store.init()` → if
   `needsProfileSetup` (`"new"` or `"migration"`), init i18n with
   `setupLanguage` and show `Focus.UI.openProfileSetup()` before any view or
   tour, then stop (finish reloads the app) → restore and apply `Focus.I18n`
   language (persist handler + `onChange` refresh hook) →
   `initProfilesUI/renderProfileSwitcher`, `initTheme/initNav/initYearControl/
   initQuickAdd/initGlobalDelegation` → `showView(lastView || dashboard)` →
   reminder timer → `Focus.Pwa.init()` (non-blocking SW registration; skipped
   on `file://`) → onboarding `setTimeout(600)`. Storage-blocked tabs get a
   notice, not a hang. Multi-profile architecture (schema v4, migration,
   isolation, switcher, deletion, backups and rules) lives in
   `app/docs/PROFILES.md`.
   Offline/PWA architecture, cache rules and update lifecycle live in
   `app/docs/PWA-OFFLINE.md`; `sw.js` at the repo root owns the app-shell cache.
3. `Focus.Store.init()` (`store.js`): `openDB()` (v4, `focus-tracker`), load
   `profiles` + `appmeta`; with no profile and legacy data →
   `needsProfileSetup = "migration"`, no profile and no legacy data → `"new"`
   (returns before loading profile data). Otherwise `_loadProfileData()` reads
   only the active profile: one parallel `getAll` of `workouts`,
   `measurements`, `rests_p` + profile settings + profile-prefixed
   `mw:<profileId>:*` keys, filtered by `profileId`. Then the one-time My
   Workouts starter package (71 exercises, 9 groups, default Workouts plan),
   guarded by the profile's `settings.myWorkoutsStarterSeeded`, plus idempotent
   normalize/migrate (writes only when something actually changed). `deleteAllMwConfiguration()`
   and `resetAll({ deleteMyWorkouts })` keep that marker set so deleted
   starter content never returns. No loading screen exists;
   the shell shows once the first render runs.

## Namespace map (`window.Focus.*`)

| Owner | File |
|---|---|
| `Store` | `app/js/store.js` (only file touching IndexedDB) |
| `Profiles` | `app/js/profiles.js` (profile business rules, limit 5, delete word) |
| `Avatars` | `app/js/avatars.js` (avatar registry: 10 stable ids, local SVG paths in `app/icons/avatars/`, label keys, legacy aliases, safe display fallback) |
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

Heavy vendor libs (`app/lib/xlsx*`, `app/vendor/pdfmake/0.3.16/*`) load lazily via `Focus.App.ensureLibs()` / `Focus.PdfLoader` — never add them to `index.html`. PDF modules are lazy-loaded by `data.js` when the Data view opens; pdfmake itself loads only on export confirmation. Every lazy URL used offline must stay in `sw.js` `PRECACHE` with its exact `?v=`; bump `CACHE_VERSION` when any cached file changes.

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
- Schema v4: `profiles{id}` (holds profile `settings`), `appmeta{k}`
  (`activeProfileId`, `legacyMigrated`), `workouts{id}` + `profileId` index,
  `measurements{id}` + `profileId` index, `rests_p{key = profileId|date}` +
  `profileId` index, `settings{k}` (legacy `app` record kept as migration
  source + per-profile MW keys `mw:<profileId>:<code>:<id>`), and the legacy
  `rests{date}` store kept frozen as migration source. MW planning data is
  never training records. Reads are `getAll` + in-memory filter on the active
  profile's slice — do not add stores/indexes or bump the version without a
  data-safe migration. See `app/docs/PROFILES.md`.

## Rendering and events

- `showView(name)` toggles sections, saves the profile's `lastView` (valid
  regular views only), sets localized titles, calls `renderCurrent()`.
  `App.primaryView` keeps the selected primary destination (dashboard,
  calendar, progress, analytics, myworkouts) when a secondary view (tools,
  settings, data) opens; `initNav()` syncs the bottom navigation and app bar
  active states. `App.refreshAfterProfileChange()` applies the new profile's
  preferences and restores its `lastView` (fallback `dashboard`, primary
  fallback when needed) after a switch/delete. `I18n.onChange` re-renders the
  current view/modal in place and restores unsaved form input; it does not
  change units or calculations.
- Theme: `initTheme()` and `applyPreferences()` fall back to dark when no
  valid saved mode exists; explicit `light`/`dark`/`system` preferences are
  preserved. Theme mode and palettes are selected only in Settings →
  Preferences (no standalone toggle).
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
