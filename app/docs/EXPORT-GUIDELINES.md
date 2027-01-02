# Export Guidelines — Focus Workout Tracker (authoritative contract)

This document is the single source of truth for all export behavior.
Read it before changing any export button, modal, generator, filename,
styling, or test. Keep it in sync with the implementation.

Scope: JSON Backup, My Workouts JSON, Excel Workbook, PDF Annual Report,
Workouts CSV, Measurements CSV. Offline only — no network, no server.

### Localization contract

- Human-visible Excel sheet names/headers, CSV headers, import/export
  feedback and PDF text follow the active language (`en` or `es`). The
  English names in this document are the English labels; Spanish uses its
  localized equivalents (for example `Resumen`, `Entrenamientos`,
  `Mediciones`, `Resumen mensual`, `Resumen anual`, `Analítica`).
- Never localize machine contracts: export filenames, the `_AppData` sheet
  name or contents, API options/fields, stored canonical values/types and JSON
  backup payloads stay stable. Import accepts English **and** Spanish human
  sheets/headers and maps them back to canonical internal types.
- Localization never changes calculations, units, column order, dates/numbers
  storage, privacy rules or report section order. See
  `app/docs/LOCALIZATION.md` for dictionaries, catalog rules and validation.

## 1. Architecture

| Piece | File | Role |
|---|---|---|
| Data + backup | `app/js/store.js` | `exportBackup()`, `exportMyWorkouts()`, `detectJsonKind()`, `importBackup()`, `importMyWorkouts()`, `planImport()`, `planBackupSettings()` |
| Calculations | `app/js/stats.js` | `yearlyStats`, `monthlyStats`, `typeBreakdown`, `compareYears`, `workoutReportAnalytics`, `compareYearsEquivalent`, `normalizeMeasurementRecords`, `measurementStats`, `bodyCompositionSnapshot`, insights, formatters. `Focus.ProgressEngine` for view BMI/body-fat |
| Excel + CSV | `app/js/excel.js` | `exportExcel()`, `exportCsv(kind)`, `parseWorkbook()`. SheetJS bundled |
| PDF | `app/js/pdf.js` + `app/js/pdf/*` | `Focus.Pdf.exportPdf({year, compareYear, includeWorkoutLog, debug})` → `Promise<{blob, filename, debug?}>` only, never downloads. Modules: options, theme, loader, report-data, charts, layout, document |
| UI | `app/js/ui/views/data.js` | Buttons + `showPdfModal()` (year, comparison, optional log) + `showImportPreview()` + `showMyWorkoutsImportPreview()` |
| Wiring + download | `app/js/app.js` | `data-action` handlers + `downloadBlob(blob, filename)` + PDF busy/loading/error state |
| Libs | `app/lib/`, `app/vendor/pdfmake/0.3.16/` | `xlsx.full.min.js`; local pdfmake 0.3.16 (`pdfmake.min.js`, `fonts_barlow.js`, Barlow TTFs + OFL, licenses). No jsPDF |
| Tests | `app/tests/smoke-test.html` | Round-trip, filenames, PDF model/privacy/units/comparison/charts/lazy-loading/recovery scenarios |

Flow (always): button (`data-action`) → validate params / modal (PDF only)
→ snapshot data (`slice()` arrays) → generator returns Blob (PDF: await the
lazy local pdfmake runtime) → validate `blob.size > 0` → `downloadBlob` →
update timestamp only on success → toast → cleanup URL. Generators never
call download themselves.

`downloadBlob`: create object URL, temp `<a download>`, click, revoke +
remove after 800ms. Works on `file://`. Never claim a save directory.

## 2. Filenames (do not change without updating tests + docs)

```text
focus-workout-YYYY-MM-DD.json
focus-myworkouts-YYYY-MM-DD.json
focus-export-YYYY-MM-DD.xlsx
focus-workouts-YYYY-MM-DD.csv
focus-measurements-YYYY-MM-DD.csv
Focus-Annual-Report-YYYY.pdf
Focus-Annual-Report-YYYY-vs-YYYY.pdf
```

`YYYY-MM-DD` = `Stats.todayISO()`. PDF year = selected report year (number);
compare suffix only when compare year is valid (different, in
`availableYears`, has ≥1 workout).

## 3. Timestamps + toasts

- JSON → `lastBackupAt`; Excel → `lastExcelExportAt`; PDF → `lastPdfExportAt`.
  Set only after Blob validated + download initiated.
- CSV updates no timestamp (simple file, no reminder logic).
- My Workouts JSON updates no timestamp (it is not a full backup).
- Success toast only on success; localized error toast
  `"<Export> failed: <msg>"` pattern, never a success toast on failure,
  never raw stack to users.
- Duplicate-click guard: `App._exportBusy` flag per action; disable the
  triggering button while busy; always release in `finally`.
- PDF loading state is honest: confirm button disabled + `aria-busy` +
  `Generating report…`; modal stays open on failure and the button is
  restored for retry.

## 4. JSON Backup (full fidelity)

`exportBackup()` returns `version:2` with the top-level keys
`{app:"focus", kind:"backup", version:2, exportedAt, profile, settings(cloned),
workouts[copies], measurements[copies], rests[copies], myworkouts}` where
`profile` is `{name, avatar}` for the active profile (or `null`), and
`myworkouts` carries `{exercises[copies], groups[copies], plans[copies with
day items], overrides[copies]}`. Pretty-print `JSON.stringify(...,2)`.
Never round, stringify, drop IDs/units/notes/timestamps, or zero-fill missing.
Import accepts `app "focus"|"pulse"`, dedups (ID → identical content →
partial key), never deletes. Workouts and measurements are persisted together
with rest-day changes in one IndexedDB transaction: a failed write aborts the
whole record batch, leaving storage and the UI at the pre-import state.

Rest days restore for the active profile and match by date: new dates are
added, an existing rest day with different notes is updated, and a rest day
that shares a date with an existing workout (or a workout added by the same
backup) is skipped as a conflict. Imported `profile` metadata does not rename
the active profile. `myworkouts` merges by ID after preferences and the
exported `myWorkoutsDefaultPlanId` is restored only when that plan exists
after the merge. Import validation/conflict reasons are localized in the
active language. The preview counts and lists rest-day additions, updates,
invalid rows and conflicts alongside workouts and measurements, and counts
them in the import total; an import with no valid rows, no rest changes and
no settings changes offers no enabled import action and reports no success.

`selectedYear`, reminder/import timestamps, `seedVersion` stay local on
restore. The single Data → Import "Restore JSON backup" control detects the
file first via `detectJsonKind()`: a full backup opens the records/settings
preview, while a My Workouts JSON opens the My Workouts preview and calls
`importMyWorkouts()`. `importBackup()` also routes a My Workouts JSON to
`importMyWorkouts()` for direct callers.

## 4.1 My Workouts JSON (My Workouts only)

`exportMyWorkouts()` returns
`{app:"focus", kind:"myworkouts", version:1, exportedAt,
myworkouts:{defaultPlanId, exercises[copies], groups[copies], plans[copies
with day items], overrides[copies]}}`. It never includes workouts,
measurements, rests, settings or reminder timestamps. Pretty-print
`JSON.stringify(...,2)`, filename `focus-myworkouts-YYYY-MM-DD.json`, toast
`"My Workouts JSON downloaded"`. Empty My Workouts still exports a valid
file with empty arrays. In the Data view it is the first button of the
Simple data files row, aligned with Workouts CSV and Measurements CSV.
Restoring a My Workouts JSON through "Restore JSON backup" merges exercises,
groups, plans and overrides by ID (never deletes), restores `defaultPlanId`
when that plan exists after the merge, and leaves workouts, measurements,
rests and settings untouched.

## 5. Excel Workbook

Sheets in order, `_AppData` always last. English labels:
`Overview | Workouts | Measurements | Monthly Summary | Yearly Summary |
Analytics | _AppData`; Spanish labels follow the active language (see §1).
`SCHEMA_VERSION = "1.0"` and `_AppData` stay fixed.

- Overview: localized title, `Year: Y · Exported <prettyDate>` labels,
  Metric|Value KPIs, By-Year block, About block (editable vs generated vs
  internal).
- Workouts: localized headers for `Date|Workout Type|Duration (min)|Calories|
  Notes`. Real Excel dates (`t:"d"`, `mmm d, yyyy`), freeze 1, autofilter.
- Measurements: localized headers for `Date|Measurement|Value|Unit|Notes`.
  `Value 0.0`.
- Month names, analytics titles and human-sheet strings come from the
  active language dictionary; canonical raw values remain stored in
  `_AppData`.
- Monthly: `Year|Month|Workouts|Workout Days|Rest Days|Calories|Duration…`.
- Yearly: one row per year ascending.
- Analytics: titled blocks (Calories/Workouts/Duration by month, Cumulative,
  Type distribution with literal `0.0"%"`, Measurement trends, Year
  comparison). Merges computed from tracked row indexes.
- `_AppData`: `INTERNAL…DO NOT EDIT`, Schema/Application/Export Date,
  `[Workouts]` + full columns with IDs + timestamps, `[Measurements]` same.
  Authoritative for import. Never rename fields without migration.
- Empty store or zero measurements/workouts: export a valid 7-sheet workbook
  with empty tables and the About note; never throw (`Math.max(...[])`
  guarded and `_AppData` rows/styles are guarded). Numbers stay numbers,
  dates stay dates, no formulas. Only SheetJS features actually bundled.

Import: `_AppData` valid → `source:"appdata"` exact; else human sheets with
tolerant localized sheet names and header aliases (EN/ES), date
normalization, `errors[]` per bad row. Blank rows never close a block.

## 6. CSV

UTF-8 + BOM `\ufeff`, CRLF `\r\n`, header first row (localized column labels
from the active language), ISO dates `YYYY-MM-DD`, raw numbers (no thousands
separators), `""` for missing, quote fields containing `,` `"` `\r` `\n`,
`""` escapes quotes. Same column order as Excel human sheets; filenames stay
stable. Header-only file on empty store is valid. Document any safety
transform; never alter canonical data silently.

## 7. PDF Report — Design and Quality Standard

### 7.1 Engine + architecture

- Engine: **pdfmake 0.3.16**, pinned and vendored at
  `app/vendor/pdfmake/0.3.16/` (`pdfmake.min.js`, `fonts_barlow.js`, `fonts/`
  Barlow TTFs + OFL, `LICENSE`, `ROBOTO-LICENSE.txt`, `VERSION.md`,
  `README.md`). No CDN, npm, build step, remote font, or runtime download.
- Fonts: bundled Barlow (Regular/SemiBold/Bold/Italic, SIL OFL 1.1) in
  `fonts_barlow.js`, generated from local TTFs. The upstream Roboto bundle
  (`vfs_fonts.js`, Apache 2.0) is kept unmodified but not loaded.
- Runtime is lazy and cached: `Focus.PdfLoader.ensureRuntime()` loads the two
  local vendor scripts only after the user confirms an export. Repeated
  exports reuse the same runtime.
- Modules: `pdf-options.js`, `pdf-theme.js`, `pdf-loader.js`,
  `pdf-report-data.js`, `pdf-charts.js`, `pdf-layout.js`, `pdf-document.js`;
  `app/js/pdf.js` orchestrates. See `app/js/pdf/README.md`.
- `Focus.Pdf.exportPdf(options)` is async and returns
  `{ blob, filename, debug? }`. It never downloads or mutates stored data.
- Statistics live in `Focus.Stats`; report preparation lives in
  `pdf-report-data.js`; document composition lives in `pdf-document.js` and
  `pdf-layout.js`. Layout modules never query IndexedDB and never calculate
  statistics.

### 7.2 Page + grid

```js
PAGE = { width: 595.28, height: 841.89, margins: [46, 66, 46, 58],
  contentWidth: 503.28 } // A4 portrait, points
```

Every page is filled with the active theme mode's `--color-background`. Cover
uses a dark brand band in light mode and the dark elevated surface in dark
mode; analytical pages use the standard header/footer. Header: `FOCUS` +
`Annual Performance Report · YYYY` + `Local report` with a hairline rule.
Footer: `Focus - generated locally on this device` + `Page X of Y`. No content
enters the footer zone.

### 7.3 Palette (derived from the active app theme)

`pdf-theme.js` reads the live CSS tokens in `app/css/tokens.css` for the
active color theme (`data-ctheme`: Ember, Focus Classic, Monokai, Pulse,
Forest, Cyan) and light/dark mode (`data-theme`) at export time and maps them
to print roles: `pageBg`, `paper`, `rowAlt`, `ink`, `inkSoft`, `muted`,
`faint`, `accent`, `accent2`, `accentDark`, `accentSoft`, status colors
(`positive`, `negative`, `warning`, `info`), `border`, `surface`, `surface2`,
`tableHeaderBg`, `tableHeaderText`, `coverBg`, `coverText`, `coverMuted`,
`coverAccent`, `coverAccent2`, `coverBorder`, chart roles (`colors`,
`workouts`, `calories`, `duration`, `compareB`, `heat`) and tone colors.

The PDF follows the active mode: every page is filled with the active
`--color-background` (`pageBg`), cards use `--color-surface` (`paper`),
alternating table rows use `--color-background-secondary` (`rowAlt`), and
elevated surfaces use `--color-surface-elevated` (`surface2`). In light mode
the cover and table headers use the theme's dark palette (`coverBg` = dark
background, white header text); in dark mode they use the dark
`--color-surface-elevated` with light text. Every export calls
`Focus.PdfTheme.refresh()` before building, so changing the app theme or mode
changes the next PDF. Fallback colors (Ember) are used only when CSS tokens
are unavailable. Never duplicate theme hex values in layout, document or chart
modules.

Tone colors are semantic: `positive`, `negative`, `warning`, `info`,
`accent`, `accent2`, `neutral`. Do not automatically treat every increase as
good or every decrease as bad; comparison deltas are neutral descriptive
text, and measurement trends stay neutral.

### 7.4 Typography (bundled Barlow)

Barlow Regular / SemiBold / Bold / Italic, bundled in `fonts_barlow.js` from
local TTFs (`fonts/`, SIL OFL 1.1). `Barlow` is used for body text (Regular
normal, SemiBold bold, Italic italics) and `BarlowDisplay` (Bold) for cover
brand/year/title, section titles and KPI values. No remote fonts. Sizes:
cover title 34, cover subtitle 13,
section title 18, section number 10, subsection 11.5, body 9.5, note 7.8,
KPI value 18 (15 in comparison cards), KPI label 7.5, KPI unit 8, table
header 8, table body 8.5, chart title 10, chart subtitle 8, caption 8,
footer/header 7.5. Bold via `**` rich-text markers. Never shrink type to
force fit — paginate instead.

### 7.5 Spacing scale

`4, 6, 8, 12, 16, 24, 32`. Major blocks align to the page grid. Shared
primitives in `pdf-layout.js` own spacing and padding.

### 7.6 Cover

Brand small, big year, `Annual Performance Report`, short description,
reporting period, generation date, data coverage, comparison status,
headline stats (only valid meaningful values), and an honest empty-state
note when no records exist. No invented name, demographics, achievements,
or goals.

### 7.7 Sections + conditional rules

Sections are included only when meaningful data exists:

1. **Cover**
2. **Contents** — automatic pdfmake ToC with page numbers + matching PDF
   bookmarks (populated reports with ≥2 sections).
3. **01 Executive Overview** — deterministic narrative + KPI cards
   (workouts, active days, training time, recorded calories, averages,
   frequency, longest streak).
4. **02 Training Performance** — KPI cards, stat strip, longest session,
   training-type donut, weekday distribution.
5. **03 Monthly Performance** — chronological monthly charts (workouts,
   duration when recorded, calories when recorded), monthly table (month,
   active days, consistency, calories, duration, avg duration) with
   repeated headers, highlights, current-year elapsed-period note.
6. **04 Consistency & Activity Patterns** — active/inactive days, average
   sessions/week, longest streak, annual heatmap, consistency definitions,
   weekday distribution, monthly consistency.
7. **05 Body Progress** — normalized measurement trends (first/latest/
   change/percentage/min/max/count/unit), single-reading table when
   applicable, excluded-reading disclosure, dated body-composition snapshot
   (BMI, optional U.S. Navy body-fat estimate, lean/fat mass, waist-to-height)
   with explicit estimate/non-diagnosis notes.
8. **06 Year-over-Year Comparison** — only when a previous year with
   workouts is selected; equivalent elapsed periods for an in-progress year,
   side-by-side monthly bars, cumulative line, totals table, coverage notes,
   neutral descriptive deltas.
9. **07 Key Insights & Takeaways** — deterministic evidence cards with
   title, explanation, period, and tone.
10. **08 Detailed Workout Log** — optional (default off); chronological table
    with date, workout type, duration, calories only. Personal notes are
    never included.
11. **09 Methodology & Data Quality** — reporting period, definitions,
    measurement normalization, comparison rules, coverage/privacy notes,
    non-medical disclaimer.

Rules:

- **Empty period:** compact 2-page report — cover + **About This Report**
  with period/coverage/privacy notes. No empty analytical pages.
- **Measurements-only year:** omit workout sections; keep Body Progress,
  insights, methodology.
- **Workouts-only year:** omit Body Progress; keep training sections.
- **Missing vs zero:** missing optional fields are never zero-filled; use
  `—` and disclose coverage. Zero calories are valid recorded values.
- **Units:** measurements are normalized to the latest valid reading's
  display unit before differences, percentages, min/max, charts, or
  comparisons. Incompatible/invalid readings are excluded and disclosed.
- **Body composition:** never assume sex or demographics. Body-fat estimate
  and classification appear only when sex is explicitly supplied and all
  required readings exist.
- **Incomplete years:** compare equivalent elapsed periods and show both
  date ranges; do not compare a partial year against a full previous year.
- **Privacy:** personal workout notes are never included in any section,
  metadata, or the optional detailed log.
- **No fabrication:** never invent historical data, achievements, or
  medical conclusions.

### 7.8 Insight component

Theme-tinted neutral surface, thin tone bar left, bold title, concise body with
`**` values, optional period footnote, compact padding. Tone colors from the
central palette. No saturated cards or noisy icons.

### 7.9 Tables

Theme dark header + white text, zebra rows, hairline separators,
consistent padding, numeric right-align, one date format (`Aug 7, 2026`
body / `Aug 7` compact), bold Total row, clear titles. Numeric widths in
`dataTable` are final column widths; the layout subtracts cell padding
automatically. Widths must sum to `PAGE.contentWidth` (503.28pt). Dynamic
row heights wrap; headers repeat when a table spans pages; rows never split;
tables never cover the footer.

### 7.10 Charts (vector only)

Pure SVG in `pdf-charts.js`: grouped bar, line with gaps/negatives, donut,
annual heatmap. Every chart has title, optional subtitle, readable axes,
correct units, theme chart-role colors, legend when multi-series, caption, and
whitespace. Escape text, guard missing/NaN values, return safe placeholders
for empty data, and never crash document generation. Use line charts for
time, bars for categorical comparisons, heatmaps for activity distribution,
and donuts only for simple part-to-whole with few categories.

The training-type donut uses `CHART.colors`, a categorical palette of up to 8
distinct colors sampled from theme tokens (chart roles, accent roles, status
colors and rest accent). `pdf-report-data.js` keeps the top 6 types plus an
`Other` slice for the tail; `pdf-document.js` sorts slices largest-first and
assigns palette colors. The donut draws a subtle track ring, small gaps
between slices, up to 8 legend rows, and contrast-aware labels inside bars.

### 7.11 Pagination + navigation

- A4 portrait, consistent margins, dynamic `Page X of Y`.
- Section starts on a new page; no orphaned section/subsection headings.
- Chart + caption atomic; table title/header/rows kept together where
  appropriate; long tables repeat headers and continue cleanly.
- No clipped/overlapping content, no unnecessary blank pages.
- PDF bookmarks/outlines mirror sections and measurement trends; ToC page
  numbers are generated by pdfmake after layout.
- Representative pages must be visually inspected after layout changes.

### 7.12 Diagnostics (`debug:true`)

`exportPdf({ ..., debug: true })` returns:

```js
{
  pages, bytes, pdfHeader, fonts, theme, hasOutline, hasToc,
  filename, options, model, sections, empty, warnings
}
```

`warnings` must be empty for valid reports (including the expected empty
period). `model` summarizes year, comparison, data flags, log rows,
measurement types/series, insight count, and section keys. Structural
diagnostics do not replace visual inspection.

### 7.13 Privacy + data integrity

- Export reads a snapshot of `Focus.Store` arrays; it never mutates or
  resets stored records or IndexedDB.
- No external requests, uploads, or remote assets.
- Personal notes are excluded from the report model and the optional log.
- PDF metadata contains only report title/author/subject/keywords/creator.

## 8. Stress scenarios (must pass + visual check)

A full year; B measurements-only; C workouts-only; D empty; E sparse
(1/2/irregular); F missing duration/calories; G leap year; H compare
(valid/same-year/empty/zero-baseline/partial); I long bodies/names/values/
accents; J high density multi-page; K large/extreme numbers. Each: generate
+ diagnostics zero warnings + content check + page inspection. Automated
coverage lives in `app/tests/smoke-test.html`; visual inspection is required
for representative pages after layout changes.

## 9. Export workflow — required procedure

1. Click `data-action` → validate params (PDF: year + comparison + optional
   log via modal).
2. Set busy guard + disable button (PDF: `Generating report…` + `aria-busy`).
3. Snapshot `workouts.slice()`, `measurements.slice()`, needed settings.
4. Generate locally (no network; PDF awaits lazy local pdfmake runtime).
5. Validate `blob && blob.size > 0`.
6. `downloadBlob(blob, filename)` (sanitized).
7. Update timestamp only now.
8. Success toast; `catch` → error toast, no success, no timestamp; PDF modal
   stays open and button is restored.
9. Revoke URL, remove anchor, release busy, re-render if needed.
10. Leave Store records unmutated.

## 10. Modification checklist (follow every time)

1. Read this file and `app/js/pdf/README.md`.
2. Identify files (table §1) + tests affected.
3. Inspect current `Stats`/`ProgressEngine` shapes (no new formulas in
   `pdf-document.js`/`pdf-layout.js`; no presentation math in `stats.js`).
4. Change one component/section at a time.
5. No build step exists (classic `<script>` files, no bundler, no `package.json`)
   — reload `index.html` and confirm zero console errors.
6. Regenerate affected files (JSON/Excel/CSV/PDF incl. compare + empty +
   dense cases).
7. Run `debug:true` diagnostics → zero unexpected warnings.
8. Open files visually (PDF every page, Excel in Sheets/Excel, CSV quoting).
9. Test button → modal → loading → download → timestamp → toast +
   double-click guard + failure recovery.
10. Test round-trip import (Excel `_AppData` exact, JSON non-destructive).
11. Update this doc + README + `app/js/pdf/README.md` if contract changed
    (filenames, sheets, columns, sections, calculations, options).
12. Bump only edited `?v=` references, run `quick-check` + `smoke`, commit
    in English, never push without approval.

Synchronization rule: docs describe the shipped code. Stale layouts,
filenames, or calculations in docs are defects — fix before handoff.
