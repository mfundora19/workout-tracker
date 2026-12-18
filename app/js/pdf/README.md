# Focus PDF Reporting System

This folder contains the local, offline annual report generator for **Focus — Workout & Fitness Tracker**. It replaces the old single-file jsPDF exporter with a modular `pdfmake` pipeline that separates data preparation, statistics, document composition, charts, and export orchestration.

## Quick facts

- **Engine:** pdfmake **0.3.16** (pinned, vendored locally).
- **Vendor folder:** `app/vendor/pdfmake/0.3.16/`.
- **Fonts:** bundled Barlow Regular / SemiBold / Bold / Italic in `fonts_barlow.js` (generated from `fonts/*.ttf`); Barlow is licensed under the SIL Open Font License 1.1 (`fonts/OFL.txt`). The report uses `Barlow` for body text and `BarlowDisplay` (Bold) for cover/section titles and KPI values.
- **Theme:** every export reads the active app color theme (`data-ctheme`) and light/dark mode (`data-theme`) from the live CSS tokens in `app/css/tokens.css`. Every page uses the active `--color-background`; cards, tables and charts follow the same palette. In light mode the cover and table headers use the theme's dark palette; in dark mode they use the dark elevated surface with light text. `Focus.PdfTheme.refresh()` runs before each document build.
- **Licenses:** pdfmake MIT (`LICENSE`), Barlow SIL OFL 1.1 (`fonts/OFL.txt`). The upstream Roboto bundle (`vfs_fonts.js`, Apache 2.0) is kept unmodified but not loaded.
- **Runtime files:** `pdfmake.min.js` and `fonts_barlow.js` only. No CDN, npm, build step, remote font, or runtime download.
- **Loading:** lazy and cached. `index.html` does not load pdfmake; `Focus.PdfLoader.ensureRuntime()` loads the two local vendor scripts the first time the user confirms a PDF export.
- **Public API:** `Focus.Pdf.exportPdf(options)` returns `Promise<{ blob, filename, debug? }>`. It never downloads, never mutates stored records, and never includes personal workout notes.
- **Localization:** report text, labels, tables, chart titles, insights and methodology come from `Focus.I18n` (`pdf.*` keys) and follow the selected language. Filenames, section order, calculations and units stay identical. The bundled Barlow fonts cover Spanish characters (`á`, `é`, `í`, `ó`, `ú`, `ñ`, `¿`, `¡`). See `app/docs/LOCALIZATION.md`.

## Architecture

| Module | Responsibility |
|---|---|
| `app/js/pdf.js` | Export orchestrator. Validates options, awaits the local runtime, snapshots `Focus.Store` arrays, builds the report model and document definition, calls `pdfMake.createPdf(...).getBlob()`, and returns the blob + filename. |
| `app/js/pdf/pdf-options.js` | Single definition of export options (`year`, `compareYear`, `includeWorkoutLog`, `debug`) and filenames (`Focus-Annual-Report-YYYY.pdf`, `Focus-Annual-Report-YYYY-vs-YYYY.pdf`). |
| `app/js/pdf/pdf-loader.js` | Lazy, cached loader for `app/vendor/pdfmake/0.3.16/pdfmake.min.js` and `fonts_barlow.js`. Resolves paths from the module location so it works from `index.html` and nested test pages. Verifies the Barlow VFS files and font families are present before resolving. |
| `app/js/pdf/pdf-theme.js` | Print visual identity derived from the active app theme and mode: resolves the live CSS tokens into a print-safe palette (active page background, surfaces, cover/table-header colors, categorical chart palette), page grid, typography (Barlow/BarlowDisplay), spacing, chart roles and tone colors. |
| `app/js/pdf/pdf-report-data.js` | Pure report model preparation. Calls `Focus.Stats` for analytics, normalizes measurements, builds insights, comparison, body-composition snapshot, optional workout log (safe fields only), and the section list. No pdfmake dependency and no IndexedDB access. |
| `app/js/pdf/pdf-charts.js` | Pure SVG generators: grouped bar chart, line chart with gaps/negatives, donut chart, annual heatmap. Escapes text, guards missing/NaN values, and returns safe placeholders for empty data. |
| `app/js/pdf/pdf-layout.js` | Reusable pdfmake primitives: rich text (`**bold**`), section headers, KPI grids/cards, stat strips, insight/callout cards, styled data tables, chart cards, bullet lists. |
| `app/js/pdf/pdf-document.js` | Builds the pdfmake document definition: cover, contents, sections, bookmarks/outlines, headers/footers with `Page X of Y`, SVG charts, tables, methodology, and PDF metadata. Receives the prepared report model; never queries storage. |
| `app/js/stats.js` | Shared calculations: `workoutReportAnalytics`, `compareYearsEquivalent`, `normalizeMeasurementRecords`, unit-aware `measurementStats`, `bodyCompositionSnapshot`, and existing stats helpers. |
| `app/js/ui/views/data.js` | Lazy-loads the PDF modules when the Data view opens, renders the export modal (year, comparison year, optional detailed workout log checkbox), and keeps the checkbox off by default. |
| `app/js/app.js` | Export button handler: busy guard, honest loading state (`Generating report…`), async export, local download, timestamp update, toast, and error recovery that leaves the modal open. |

### Data flow

```text
Export modal (year, compareYear, includeWorkoutLog)
  -> Focus.Pdf.exportPdf(options)
  -> Focus.PdfOptions.normalize()
  -> Focus.PdfLoader.ensureRuntime()          (local pdfmake + VFS, cached)
  -> snapshot Focus.Store.workouts / measurements / settings
  -> Focus.PdfReportData.build()              (pure model + Stats)
  -> Focus.PdfDocument.build()                (pdfmake document definition)
  -> pdfMake.createPdf(doc).getBlob()
  -> { blob, filename, debug? }
  -> app.js validates blob, downloads locally, closes modal, updates lastPdfExportAt
```

## Report structure

Sections are included only when meaningful data exists:

1. **Cover** — Focus branding, year, title, reporting period, generation date, data coverage, comparison status, headline stats, and an honest empty-state note when needed.
2. **Contents** — automatic pdfmake table of contents with page numbers and matching PDF bookmarks (populated reports with at least two sections).
3. **01 Executive Overview** — deterministic narrative paragraphs and KPI cards (workouts, active days, training time, recorded calories, averages, frequency, longest streak).
4. **02 Training Performance** — KPI cards, stat strip, longest session, training-type donut, weekday distribution.
5. **03 Monthly Performance** — chronological monthly charts (workouts, duration when recorded, calories when recorded), monthly table (month, active days, consistency, calories, duration, avg duration) with repeated headers, highlights, and current-year elapsed-period note.
6. **04 Consistency & Activity Patterns** — active/inactive days, average sessions per week, longest streak, annual heatmap, consistency definitions, weekday distribution, monthly consistency.
7. **05 Body Progress** — normalized measurement trends (first/latest/change/percentage/min/max/count/unit), single-reading table when applicable, excluded-reading disclosure, and a dated body-composition snapshot (BMI, optional U.S. Navy body-fat estimate, lean/fat mass, waist-to-height) with explicit estimate/non-diagnosis notes.
8. **06 Year-over-Year Comparison** — only when a previous year with workouts is selected; equivalent elapsed periods for an in-progress year, side-by-side monthly bars, cumulative line, totals table, coverage notes, and neutral descriptive deltas.
9. **07 Key Insights & Takeaways** — deterministic evidence cards with title, explanation, period, and tone.
10. **08 Detailed Workout Log** — optional (default off); chronological table with date, workout type, duration, and calories only. Personal notes are never included.
11. **09 Methodology & Data Quality** — reporting period, definitions, measurement normalization, comparison rules, coverage/privacy notes, and non-medical disclaimer.

An empty reporting period produces a compact 2-page report: cover + **About This Report** with period/coverage/privacy notes. A measurements-only year omits workout sections and still shows Body Progress, insights, and methodology.

## Export options and UI

- **Report year** — selected from years available in the app.
- **Compare with** — optional previous year; the comparison section appears only when that year has workout data.
- **Include detailed workout log** — unchecked by default. The modal states that personal notes are never included.
- **Loading state** — the confirm button is disabled, marked `aria-busy`, and changes to `Generating report…`; duplicate clicks are blocked by `App._exportBusy.pdf`.
- **Failure recovery** — on error the modal stays open, the button is restored, and an error toast is shown. A later export can retry.
- **Download** — local Blob + temporary object URL via `downloadBlob`; the URL is revoked after the download starts.

## pdfmake integration

- **Version:** 0.3.16, release commit `48b49b60891c840227859f2a4d39c59955b802cf` from `https://github.com/bpampuch/pdfmake`.
- **Vendor files:** `app/vendor/pdfmake/0.3.16/pdfmake.min.js`, `fonts_barlow.js`, `fonts/` (Barlow TTFs + OFL), `LICENSE`, `ROBOTO-LICENSE.txt`, `vfs_fonts.js` (upstream Roboto bundle, not loaded), `VERSION.md`, `README.md`.
- **SHA-256:** recorded in `VERSION.md`; do not edit vendor files.
- **Fonts:** bundled Barlow family from `fonts_barlow.js`. `Barlow` maps Regular (normal), SemiBold (bold), Italic and SemiBold (bold italics); `BarlowDisplay` maps Bold for cover/section titles and KPI values. No remote font URLs are used.
- **Theme:** `pdf-theme.js` reads the live CSS tokens for the active `data-ctheme` (Ember, Focus Classic, Monokai, Pulse, Forest, Cyan) and `data-theme` mode (light/dark). Every page uses the active `--color-background`; cards use `--color-surface`, alternating rows use `--color-background-secondary`, and elevated surfaces use `--color-surface-elevated`. In light mode the cover and table headers use the theme's dark palette; in dark mode they use the dark elevated surface with light text. Chart colors follow the app's semantic roles (`--chart-workouts`, `--chart-calories`, `--chart-duration`, `--chart-1..5`, `--chart-grid`); the comparison second series uses success green or the most distinct theme chart hue when they are too close. The training-type donut builds `CHART.colors`, a categorical palette of up to 8 distinct colors sampled from theme tokens (chart roles, accent roles, status colors and rest accent), so slices vary while staying related to the theme. No colors are duplicated in layout/document/chart modules.
- **Lazy loading:** `Focus.PdfLoader` injects two local scripts with `data-focus-pdf-lib` markers, caches the loading promise, and reuses the runtime for later exports. `isReady()` checks `createPdf`, the Barlow VFS files (`window.FocusPdfFonts`) and the registered `Barlow`/`BarlowDisplay` families.
- **Offline:** all runtime assets are committed in the repository. No network request is needed after the app files are available.

## Testing

Run the repository checks from the project root:

```bash
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs
```

Smoke tests cover both English and Spanish report models/exports and verify
the same calculations and privacy rules in each language.

`app/tests/smoke-test.html` covers:

- lazy loading and cached runtime scripts;
- async export, filenames, PDF header, page count, ToC/bookmarks, Barlow fonts;
- active app color theme and light/dark mode resolution for all six themes, page background matching the app's active background, varied categorical donut palette, export following the active theme and returning to the previous one;
- default log off, optional log on, chronological order, safe fields only;
- personal notes excluded from the report model in every case;
- missing vs zero optional fields, future-date cutoff, same-day active-day counting;
- mixed kg/lb and cm/in normalization, incompatible-unit exclusion;
- body composition without assumed sex, and estimates only with explicit sex + required readings;
- equivalent-period comparison and unavailable comparison when prior data is missing;
- empty, single-workout, no-measurements, mixed-unit/notes, and failure/recovery scenarios;
- SVG chart edge cases (empty, one point, gaps, negatives, long/escaped labels, large values, multi-series, donut, heatmap).

For visual verification, generate a PDF and inspect representative pages (cover, overview, monthly charts/table, consistency, body progress, comparison, insights, log, methodology, final page) with a PDF viewer or PyMuPDF. The current implementation was visually inspected in light and dark modes for the full seed report, detailed log, empty report, a synthetic mixed-unit/comparison dataset, and a multi-type donut dataset.

## How to modify the report

| Task | Files to change |
|---|---|
| Add/remove/reorder a section | `pdf-report-data.js` (`sections` list and model fields), `pdf-document.js` (`renderers` map and section function). |
| Add a KPI card | `pdf-report-data.js` (model/KPI values) and the relevant `section*` function in `pdf-document.js` using `L.kpiGrid` / `L.statStrip`. |
| Add a chart | `pdf-charts.js` (pure SVG generator), then call it from a section in `pdf-document.js` via `L.chartCard`. |
| Add a table | `pdf-layout.js` (`dataTable`), then call it from a section in `pdf-document.js` with widths summing to `PAGE.contentWidth` (503.28pt). Numeric widths are final column widths; `dataTable` subtracts cell padding automatically. |
| Change visual theme | `pdf-theme.js` only (type sizes, spacing, tone mapping, print palette mapping). Colors come from the active app theme tokens in `app/css/tokens.css`; never duplicate hex values in layout/document/chart modules. |
| Change fonts | Add licensed local TTFs under `app/vendor/pdfmake/0.3.16/fonts/`, regenerate `fonts_barlow.js`, update `VERSION.md` hashes, `pdf-theme.js` `TYPE` font names, and `pdf-loader.js` readiness checks. |
| Add a statistical calculation | `app/js/stats.js` (pure, tested), then consume it in `pdf-report-data.js`. Never calculate statistics inside layout/document modules. |
| Change export options | `pdf-options.js`, `data.js` modal, `app.js` handler, and smoke tests. |
| Modify the optional workout log | `pdf-report-data.js` (safe field mapping; never add notes), `pdf-document.js` (`sectionLog`), and tests. |
| Change filenames | `pdf-options.js` (`filename`) and update tests/docs. |
| Upgrade pdfmake | Add a new versioned vendor folder, update `pdf-loader.js` `VERSION`/paths and `VERSION.md`, verify fonts/licenses, and run all PDF tests + visual inspection. Do not silently switch versions. |

## Maintenance rules

1. **Never place statistics in document layout modules.** Calculations belong in `Focus.Stats`; report preparation belongs in `pdf-report-data.js`; layout only renders prepared values.
2. **Never introduce remote dependencies.** No CDN, remote fonts, remote images, npm, or runtime downloads. Keep all runtime assets in `app/vendor/pdfmake/<version>/`.
3. **Preserve the local pdfmake distribution and licenses.** Do not edit vendor files or remove copyright/license notices.
4. **Never include personal workout notes** in any report section, metadata, or the optional detailed log.
5. **Validate every new metric** for missing data, zero baselines, unit compatibility, sample size, and misleading interpretations. Do not assume demographics or sex.
6. **Keep missing data distinct from zero.** Use `—` for unavailable values and disclose coverage.
7. **Compare incomplete years over equivalent elapsed periods** and show the compared date ranges.
8. **Test pagination after content changes.** Check for orphaned headings, clipped tables, repeated table headers, blank pages, and page-number/ToC correctness.
9. **Inspect rendered PDF pages after layout changes.** A successful blob is not visual validation.
10. **Update this README, `app/docs/EXPORT-GUIDELINES.md`, and README references** whenever the architecture, sections, options, filenames, or calculations change.
11. **Bump only edited `?v=` references** and run `quick-check` + `smoke` before committing.

## Known limitations

- The report uses the bundled Barlow family only; custom fonts are not supported without adding licensed local font files.
- The report mirrors the app's light/dark mode at export time. A dark-mode report uses the dark theme background on every page, so it uses more ink when printed than a light-mode report.
- Charts are SVG generated in `pdf-charts.js`; there is no interactive chart layer in the PDF.
- Body-composition values are estimates from dated readings and are not medical conclusions; body-fat estimation requires an explicitly supplied sex and the required circumference readings.
- PDF generation is CPU-bound in the browser; very large logs take longer, but the UI shows a loading state and blocks duplicate exports.
- `debug:true` returns structural diagnostics (pages, fonts, outline/ToC flags, model summary, warnings), not per-element bounds telemetry; visual inspection remains required for layout changes.
