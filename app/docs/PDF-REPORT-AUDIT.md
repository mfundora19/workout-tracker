# Focus PDF Report — Audit and Migration Record

> Historical audit of the pre-migration jsPDF exporter. The current
> implementation is documented in `app/js/pdf/README.md` and
> `app/docs/EXPORT-GUIDELINES.md` §7.

This document records the actual state of the PDF exporter before the pdfmake
migration and the decisions taken during the redesign. It is a durable
reference for future maintenance.

## 1. Existing implementation (audited before changes)

- Renderer: `app/js/pdf.js` (single file, 1,484 lines), exposing
  `Focus.Pdf.exportPdf({ year, compareYear, debug })` and returning
  `{ blob, filename }` synchronously.
- Engine: bundled jsPDF 2.5.1 (`app/lib/jspdf.umd.min.js`).
- Fonts: bundled DejaVu Sans normal and bold as base64 in
  `app/lib/fonts/fonts.js` (`FocusFonts.dejavu_sans[_bold]`). The font check
  ran once when `pdf.js` loaded, so the normal lazy load order could silently
  fall back to Helvetica.
- Loading: `app/js/ui/views/data.js` lazy-loads `app/js/pdf.js` when the Data
  view opens. `app/js/app.js` lazy-loads jsPDF and fonts through
  `Focus.App.ensureLibs(["pdf"])` when the export is confirmed.
- Export flow: Data → PDF Report opens `showPdfModal()`. Confirm closes the
  modal, sets the busy flag, loads wrappers and jsPDF, calls `exportPdf()`,
  downloads the blob, updates `lastPdfExportAt`, and shows a toast.
- Filename: `focus-report-YYYY.pdf` or `focus-report-YYYY-vs-YYYY.pdf`.
- Layout: custom page-flow engine with manual `ensure()` height checks, A4
  portrait, running header/footer, fixed print palette, hand-drawn jsPDF
  bars/lines/donut/heatmap. Tables were drawn atomically (no split across
  pages) and `Page N` had no total count. No bookmarks or table of contents.

### Existing report sections

| Section | Content | Main limitations found |
|---|---|---|
| Cover | Brand, year title, generation date, reporting period, comparison year | Executive paragraphs, KPIs and top insights shared the cover page; cover was not visually distinct enough from analytical pages |
| Executive Summary | Narrative paragraphs plus volume/consistency/monthly/measurement insights | Reused formulas that treated missing duration/calories as zero; body composition assumed missing sex meant male |
| Key Performance Indicators | 8 KPI cards, training type donut | Averages divided by all workouts, including records without the optional field; current streak was global even for a past-year report |
| Progress Analysis | Monthly workouts, calories and duration bar charts with captions | Calories/duration charts plotted missing data as zero; no field-coverage disclosure |
| Monthly Performance | 12-month table plus busiest/quietest/climb highlights | Averages divided by all workouts; missing values shown as `—` only when falsy; no consistency rate; table could not split |
| Year-over-Year | 4 KPI cards, grouped bars, cumulative calories, insights | Compared full current/incomplete year against full previous year; `diffPct` reported +100% for zero baseline |
| Measurements | Per-type stats, line chart, singles note, BMI snapshot | Mixed kg/lb and cm/in directly; BMI treated lb as kg; `bodyCompClass(..., null)` produced a body-fat classification without body-fat; no explicit min/max/count cards |
| Consistency & Streaks | Year heatmap, insights, stat strip | Active-day percentage used full calendar year even for an incomplete year; no weekday distribution chart |
| Key Takeaways | Numbered insight cards | Comparison takeaway used full-year comparison; generic opportunity sentence could be added for partial years |
| Methodology | Definitions and disclaimers | Described some behavior that did not match the code (e.g. claim about units and averages) |

## 2. Calculation and data issues found

1. `Stats.measurementStats()` grouped records by type and compared raw values
   without checking `unit`; mixed `kg`/`lb` or `cm`/`in` records were invalid.
2. `Stats.measurementInsights()` inherited the same mixed-unit problem.
3. The old PDF BMI snapshot passed the raw weight value to `calcBMI()` as
   kilograms, so weights stored in pounds produced incorrect BMI.
4. The old PDF called `bodyCompClass(sex, bmi, null)`; because `null <= ...`
   comparisons are false, it fell through to a high body-fat label. It also
   defaulted missing `sex` to male.
5. `yearlyStats().avgCal` and `avgDur` divided by every workout, not by
   workouts with a valid recorded value. Monthly averages had the same issue.
6. `monthlyStats()` summed missing calories/duration as zero, making missing
   data indistinguishable from a real zero.
7. `compareYears()` and the old PDF compared full-year totals, including
   comparing an in-progress year with a complete previous year.
8. `consistencyInsights()` computed annual activity percentage against 365
   days even when the year is incomplete.
9. The old PDF created month-over-month jumps by filtering out zero-workout
   months first, so changes across gaps could be misleading.
10. The old heatmap treated a workout day with zero/missing calories as level 0
    but still rendered it; the distinction had to be preserved explicitly.

## 3. Tests audited

`app/tests/smoke-test.html` covered:
- PDF blob creation and filename with/without comparison.
- Full synthetic year page count and zero layout warnings.
- Empty year, no-measurements year, and single-workout scenario.
- Stats calculations, measurement insights, comparison insights, and chart
  output.

Missing coverage before migration:
- Mixed measurement units.
- Missing calorie/duration values in averages and monthly tables.
- Incomplete-year comparison against equivalent elapsed period.
- Personal notes exclusion from the optional workout log.
- Table of contents/bookmarks and repeated table headers.
- Lazy loading and offline runtime loading of pdfmake.
- Empty/one-point/large numeric chart datasets.
- Detailed workout log off/on behavior.

## 4. Target architecture

- `app/js/pdf/pdf-options.js` — one definition of export options, defaults,
  validation, and filename construction.
- `app/js/pdf/pdf-theme.js` — centralized visual tokens, typography, spacing,
  table and chart palette.
- `app/js/pdf/pdf-loader.js` — lazy local pdfmake + vfs loader with cached
  promise and error recovery.
- `app/js/pdf/pdf-report-data.js` — pure report model preparation from Store
  data and Stats; no pdfmake dependency.
- `app/js/pdf/pdf-charts.js` — pure SVG chart generators (bars, lines, donut,
  heatmap) with escaping and empty-data safety.
- `app/js/pdf/pdf-layout.js` — reusable pdfmake layout primitives (section
  headings, KPI cards, insight callouts, tables, chart wrappers).
- `app/js/pdf/pdf-document.js` — pdfmake document definition and section
  composition, header/footer, bookmarks and table of contents.
- `app/js/pdf.js` — public export orchestrator: validate options, load local
  runtime, read data, prepare model, compose document, generate blob, return
  filename and diagnostics.
- `Focus.Stats` — central calculations, including unit normalization,
  valid-field coverage, equivalent-period year comparison, and consistent
  measurement analytics. No pdfmake dependency.
- `app/vendor/pdfmake/0.3.16/` — pinned local runtime, bundled Barlow fonts
  (`fonts_barlow.js` + `fonts/`), and licenses.

Personal workout notes are never placed in the report model or document
definition. The detailed workout log is optional and is not built when
disabled.
