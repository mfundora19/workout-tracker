# Focus — Localization Guide (English & Español)

Focus is one bilingual application. English (`en`) is the canonical fallback
language and Spanish (`es`) is the second enabled language. There is no
separate Spanish build, backend, translation service or network request. All
dictionaries are local classic scripts so the same code works on localhost,
`file://` and the offline PWA.

At the time this system was introduced, each language has **2,676 keys** in
11 namespace files (22 dictionary files total), including 87 plural bases and
330 built-in catalog keys. `check-i18n.mjs` prints the current totals.

## 1. Architecture

| Piece | File(s) | Responsibility |
|---|---|---|
| Engine | `app/js/i18n/i18n.js` | `window.Focus.I18n`: language metadata, dictionary registration, lookup, English fallback, pluralization, interpolation, `Intl` formatting helpers, DOM translation, missing-key diagnostics. |
| Catalog resolver | `app/js/i18n/catalog.js` | Display-time localization for built-in My Workouts content and canonical workout/measurement/muscle labels. Stored records are never rewritten. |
| Dictionaries | `app/js/i18n/en/*.js`, `app/js/i18n/es/*.js` | Flat namespaced key/value objects registered with `I18n.register(lang, entries)`. |
| Boot + persistence | `app/js/app.js`, `app/js/store.js`, `index.html` | Restores `Store.settings.language`, initializes `Focus.I18n`, persists changes, refreshes the current view without losing unsaved form input, and sets `<html lang>` before first paint. |
| Selector | `app/js/ui/views/settings.js` | Settings → Profile → **Language / Idioma** with the native names `English` and `Español`. There is no separate Language tab. |
| Validation | `app/scripts/check-i18n.mjs` | Headless completeness, catalog and static-reference checks (also run by `quick-check.mjs`). |

### Runtime behavior

- First visit defaults to English. The saved preference lives in
  `Focus.Store.settings.language` (IndexedDB settings record). A validated
  mirror in `localStorage["focus:prefs"]` lets the inline `<head>` snippet set
  `<html lang>` before paint and lets the early boot notice use the right
  language.
- Switching languages is immediate. `syncLanguageUI()` re-applies static
  `data-i18n` text/attributes, re-renders the current view and modal, and
  restores typed-but-unsaved form values. It does not change the current view,
  selected records, stored data, units, calculations or `weekStartsOn`.
- The preference persists across reload, browser restart, offline reopen and
  PWA update. JSON backup sanitization only accepts enabled language codes;
  invalid values fall back to English.
- `t(key, params)` uses `{param}` interpolation and plural keys
  (`key.one`, `key.other`) when `params.count` is a number. A missing key in
  the active language falls back to English and is recorded by
  `getMissingKeys()`; a key missing everywhere returns the key itself for
  visibility instead of throwing.
- Static DOM translation supports `data-i18n` (text), `data-i18n-html`
  (trusted dictionary markup), `data-i18n-title`, `data-i18n-aria-label`,
  `data-i18n-placeholder`, `data-i18n-alt`, `data-i18n-content` and
  `data-i18n-attr="attr:key; ..."`.
- Formatting helpers (`formatNumber`, `formatPercent`, `formatDate`,
  `monthShort`, `monthLong`, `weekdayShort`, `weekdayLong`, `weekdayLabels`)
  use `Intl` with the locale metadata (`en-US`, `es-ES`). They change display
  formatting only; measurement units, conversions, calculations and
  `weekStartsOn` stay unchanged.

## 2. Dictionary structure

Each language directory contains the same 11 files. Keep identical file names
and identical key sets in every enabled language:

| File | Namespace / content |
|---|---|
| `terms.js` | Canonical terms: workout types, measurement types, muscles, equipment. |
| `core.js` | Shared app strings, navigation, common buttons, language selector, dialogs. |
| `shell.js` | Boot/PWA notices, onboarding, reminders, app-shell errors and shell toasts. |
| `views1.js` | Dashboard, Calendar, Progress, charts and shared view strings. |
| `views2.js` | Tools, Data, Settings and import/export UI strings. |
| `myworkouts.js` | My Workouts tabs, forms, pickers, cards and actions. |
| `domain1.js` | Store errors and My Workouts domain validation/service/date strings. |
| `domain2.js` | Stats, progress, recovery, TDEE and insights output strings. |
| `excel.js` | Human-visible Excel/CSV sheet names, headers, notes and import feedback. |
| `pdf.js` | PDF report titles, labels, methodology, charts, tables and diagnostics. |
| `content.js` | Built-in catalog: exercises, groups, group item notes and default plan. |

Rules for keys and values:

- Keys are flat strings such as `views1.dashboard.totals.title`; never nest
  objects inside `register()`. Allowed characters are enforced by the engine
  (`^[a-z][A-Za-z0-9-]*(\.[A-Za-z0-9_-]+)+$`).
- Every English key must exist in every other enabled language. No empty
  strings, duplicate keys or non-string values.
- Use plural pairs `.one` / `.other` (plus any category your language needs)
  and keep all plural pairs balanced across languages.
- Do not concatenate translated fragments when word order can differ; use one
  full message with `{params}`.
- Never put user-created text, user notes or stored record values into a
  dictionary.

## 3. Built-in content and user data

Built-in My Workouts content ships in `app/js/myWorkouts/exercise-library.js` with stable
IDs and English source values. `content.js` mirrors those values under keys
derived from the stable IDs:

```text
content.exercise.<exerciseId>.<field>       (name, description, instructions,
                                             notes, equipment, ...)
content.group.<groupId>.<field>             (name, description, ...)
content.group.<groupId>.item.<exerciseId>.notes
content.plan.<planId>.<field>               (name, description)
```

`Focus.I18n.catalog` localizes built-in fields at display time only when the
record has a known catalog ID **and** its stored value still equals the
shipped English value. If the user edited a built-in record, or created custom
content, the stored value is returned verbatim. For example, stored workout
type `Back` displays as `Espalda` in Spanish, while a custom note or edited
name is shown exactly as entered. Editing a built-in record in Spanish remaps
unchanged localized field values back to the canonical English storage value
before saving, so opening and saving a form cannot corrupt stored data.

User-created workouts, measurements, exercises, groups, plans, notes and day
notes are never translated or rewritten. Language changes only affect
application-owned text and catalog-backed display labels.

## 4. Adding a translation key

1. Add the key and English text to the matching file in `app/js/i18n/en/`.
2. Add the same key with natural Spanish text to the same file in
   `app/js/i18n/es/` (or your new language directory).
3. Use the key from code with `t("...")` / the module's `tr(...)` helper, or
   from static HTML with a `data-i18n*` attribute.
4. Run `"$FREEBUFF_BUN" app/scripts/check-i18n.mjs` (or `quick-check.mjs`).
5. Bump the changed dictionary files' `?v=1` references in `index.html`,
   `sw.js` `PRECACHE` and `app/tests/smoke-test.html` together, bump
   `CACHE_VERSION`, and run the smoke/PWA checks described below.

### Adding or changing built-in content

1. Add/update the source item in `app/js/myWorkouts/exercise-library.js` with a **new
   stable ID** (never reuse an old ID for different content).
2. Add the matching `content.exercise.*` / `content.group.*` /
   `content.plan.*` keys to every language's `content.js`. English must match
   the source text exactly.
3. Run `check-i18n.mjs`; it validates catalog coverage and exact English text
   against the source and rejects stale `content.*` keys.

## 5. Adding a future language (for example French)

The engine and resolver are language-agnostic; adding a language does not
create a second application version. Step-by-step:

1. **Metadata:** add the language to `LANGUAGES` in
   `app/js/i18n/i18n.js`, for example
   `fr: { code: "fr", name: "French", nativeName: "Français", locale: "fr-FR" }`,
   and make sure its dictionary is initialized. Alternatively call
   `Focus.I18n.registerLanguage({ code: "fr", name: "French", nativeName:
   "Français", locale: "fr-FR" })` before registering French dictionaries.
2. **Dictionaries:** create `app/js/i18n/fr/` with all 11 namespace files,
   copying the key set from English and translating every value (including
   `content.js` for built-in catalog IDs and plural keys for French grammar).
3. **Scripts and offline cache:** add the 11 French script tags next to the
   English/Spanish tags in `index.html` and `app/tests/smoke-test.html`, add
   them to `sw.js` `PRECACHE`, and bump `CACHE_VERSION`.
4. **Allowlists and boot:** extend the current `en`/`es` allowlists in:
   - `app/js/store.js` (`defaultSettings`, initialization normalization,
     `cachePrefs`, `sanitizeBackupSettings` `putEnum("language", ...)`),
   - `app/js/app.js` (boot restore, early cached language, `setLanguage`,
     `applyPreferences`, `set-language` action),
   - `index.html` inline pre-paint `r.lang` logic.
   The Settings → Profile selector already renders every entry from
   `Focus.I18n.getSupportedLanguages()` with its native name.
5. **Validation and tests:** update `app/scripts/check-i18n.mjs` language
   expectations if needed (it loads every directory under
   `app/js/i18n/`, but explicitly requires `en` and `es`), then add browser
   checks for switching, persistence, offline reload and `file://` in the
   smoke/PWA tests. `Intl` formatting for the new locale works automatically
   once metadata defines its `locale`.
6. **Docs:** add the new language column/notes to this guide and its glossary,
   and document any language-specific plural rules.

## 6. Validation commands

```bash
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs       # standalone i18n checks
"$FREEBUFF_BUN" app/scripts/quick-check.mjs      # syntax, refs, precache + i18n
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs        # core logic + i18n UI/exports
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs     # offline/PWA + Spanish + file://
```

`check-i18n.mjs` verifies valid dictionary loading, key parity, no empty
values, no duplicate or invalid keys, balanced plural pairs, built-in catalog
coverage (English matches source, Spanish complete), catalog resolver behavior
for built-ins vs. custom content, and resolution of static literal keys in the
application source. The smoke test covers switching and persistence, Spanish
views, missing-key checks, user-content preservation, Excel/CSV round-trip
and PDF model/export in Spanish. The PWA test covers offline Spanish
switching/persistence, localized exports offline, update banner strings,
update data preservation, raw English user notes visible unchanged in the
Spanish Calendar day panel, and `file://` reload persistence in both Spanish
and English with saved data preserved.

## 7. Export contracts and localization

- Human-visible Excel sheet names, headers, CSV headers, human-sheet import
  messages and PDF report text follow the selected language.
- Export filenames (`Focus-Annual-Report-YYYY[-vs-YYYY].pdf`,
  `focus-export-...`, `focus-workouts-...`, `focus-measurements-...`),
  `_AppData` sheet name/content, internal keys, stored canonical values and
  JSON backup payloads stay stable and are **never** translated.
- Excel/CSV import accepts both English and Spanish human sheet names/headers
  and maps them back to canonical internal types; `_AppData` remains the
  authoritative canonical import source.
- PDF generation uses the same bundled Barlow fonts for both languages;
  Spanish accents, `ñ`, `¿` and `¡` were verified in generated reports.
- No calculations, units or report section order change with language.

## 8. Spanish terminology glossary

Use this centralized glossary for every new Spanish string. Keep it neutral,
natural fitness Spanish; do not translate literally when it sounds awkward,
and do not introduce variant terms for the same concept.

| English concept | Approved Spanish term | Notes |
|---|---|---|
| Workout / Training | **Entrenamiento** | App title/brand: `Entrenamiento y fitness`; avoid `Workout`. |
| Exercise | **Ejercicio** | |
| Pull-ups | **Dominadas** | Exercise name. |
| Push-ups | **Flexiones** | Exercise name. |
| Squats | **Sentadillas** | Exercise name. |
| Deadlift | **Peso muerto** | Exercise name. |
| Bench press | **Press de banca** | Exercise name. |
| Biceps curl | **Curl de bíceps** | Exercise name. |
| Sets | **Series** | Never `Sets`. |
| Reps / Repetitions | **Repeticiones** | Short chart label may use `Reps` only if space requires it; prefer `Repeticiones`. |
| Rest | **Descanso** | Recovery status and rest days; use `Descanso` consistently. |
| Nickname | **Apodo** | Short quick-reference label for a plan day; user-typed nicknames are never translated. |
| Recovery | **Recuperación** | Recovery system/view. |
| Dashboard | **Panel** | Navigation and page title. |
| Calendar | **Calendario** | Navigation and page title. |
| Progress / Body Progress | **Progreso** / **Progreso corporal** | Navigation label uses `Progreso corporal`; concept = `Progreso`. |
| My Workouts | **Mis entrenamientos** | Navigation and page title. |

Retained loanwords and technical tokens: **Burpee**, **Bird dog**, **HIIT**,
**Focus** (brand), theme names, and unit symbols/abbreviations `kg`, `lb`,
`cm`, `in`, `kcal`, `min`. Stored canonical values and IDs (for example
`Back`, `Chest`, `Weight`, `Body Fat %`, `lib-pull-up`) stay in English; only
their display labels localize (for example `Espalda`, `Pecho`, `Peso`,
`Grasa corporal`).

## 9. Known limitation

`manifest.webmanifest` is a single static manifest. Its install name/short
name (`Focus`) is the brand and its description is static English metadata;
browser install UI is controlled by the browser. All Focus-owned runtime PWA
UI (update notice, offline boot/error notices, settings and dialogs) follows
the selected language.
