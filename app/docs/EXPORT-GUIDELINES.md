# Export Guidelines — Focus Workout Tracker (authoritative contract)

This document is the single source of truth for all export behavior.
Read it before changing any export button, modal, generator, filename,
styling, or test. Keep it in sync with the implementation.

Scope: JSON Backup, Excel Workbook, PDF Annual Report, Workouts CSV,
Measurements CSV. Offline only — no network, no server.

## 1. Architecture

| Piece | File | Role |
|---|---|---|
| Data + backup | `app/js/store.js` | `exportBackup()`, `planImport()`, `importBackup()`, `planBackupSettings()` |
| Calculations | `app/js/stats.js` | `yearlyStats`, `monthlyStats`, `typeBreakdown`, `compareYears`, insights, formatters. `Focus.ProgressEngine` for BMI/body-fat |
| Excel + CSV | `app/js/excel.js` | `exportExcel()`, `exportCsv(kind)`, `parseWorkbook()`. SheetJS bundled |
| PDF | `app/js/pdf.js` | `Focus.Pdf.exportPdf({year, compareYear, debug})` → `{blob, filename}` only, never downloads |
| UI | `app/js/ui/views/data.js` | Buttons + `showPdfModal()` + `showImportPreview()` |
| Wiring + download | `app/js/app.js` | `data-action` handlers + `downloadBlob(blob, filename)` |
| Libs | `app/lib/` | `xlsx.full.min.js`, `jspdf.umd.min.js`, `fonts/fonts.js` (`FocusFonts.dejavu_sans/_bold`) |
| Tests | `app/tests/smoke-test.html` | Round-trip, filenames, layout telemetry |

Flow (always): button (`data-action`) → validate params / modal (PDF only)
→ snapshot data (`slice()` arrays) → generator returns Blob → validate
`blob.size > 0` → `downloadBlob` → update timestamp only on success →
toast → cleanup URL. Generators never call download themselves.

`downloadBlob`: create object URL, temp `<a download>`, click, revoke +
remove after 800ms. Works on `file://`. Never claim a save directory.

## 2. Filenames (do not change without updating tests + docs)

```text
focus-workout-YYYY-MM-DD.json
focus-export-YYYY-MM-DD.xlsx
focus-workouts-YYYY-MM-DD.csv
focus-measurements-YYYY-MM-DD.csv
focus-report-YYYY.pdf
focus-report-YYYY-vs-YYYY.pdf
```

`YYYY-MM-DD` = `Stats.todayISO()`. PDF year = selected report year (number);
compare suffix only when compare year is valid (different, in
`availableYears`, has ≥1 workout).

## 3. Timestamps + toasts

- JSON → `lastBackupAt`; Excel → `lastExcelExportAt`; PDF → `lastPdfExportAt`.
  Set only after Blob validated + download initiated.
- CSV updates no timestamp (simple file, no reminder logic).
- Success toast only on success; error toast `"<Export> failed: <msg>"`,
  never a success toast on failure, never raw stack to users.
- Duplicate-click guard: `App._exportBusy` flag per action; disable the
  triggering button while busy; always release in `finally`.

## 4. JSON Backup (full fidelity)

`exportBackup()` returns
`{app:"focus", kind:"backup", version:1, exportedAt, settings(cloned),
workouts[copies], measurements[copies]}`. Pretty-print `JSON.stringify(...,2)`.
Never round, stringify, drop IDs/units/notes/timestamps, or zero-fill missing.
Import accepts `app "focus"|"pulse"`, dedups (ID → identical content →
partial key), never deletes. `selectedYear`, reminder/import timestamps,
`seedVersion` stay local on restore.

## 5. Excel Workbook

Sheets in order, `_AppData` always last:
`Overview | Workouts | Measurements | Monthly Summary | Yearly Summary |
Analytics | _AppData`. `SCHEMA_VERSION = "1.0"`.

- Overview: title + `Year: Y · Exported <prettyDate>`, Metric|Value KPIs,
  By-Year block, About block (editable vs generated vs internal).
- Workouts: `Date|Workout Type|Duration (min)|Calories|Notes`. Real Excel
  dates (`t:"d"`, `mmm d, yyyy`), freeze 1, autofilter.
- Measurements: `Date|Measurement|Value|Unit|Notes`. `Value 0.0`.
- Monthly: `Year|Month|Workouts|Workout Days|Rest Days|Calories|Duration…`.
- Yearly: one row per year ascending.
- Analytics: titled blocks (Calories/Workouts/Duration by month, Cumulative,
  Type distribution with literal `0.0"%"`, Measurement trends, Year
  comparison). Merges computed from tracked row indexes.
- `_AppData`: `INTERNAL…DO NOT EDIT`, Schema/Application/Export Date,
  `[Workouts]` + full columns with IDs + timestamps, `[Measurements]` same.
  Authoritative for import. Never rename fields without migration.
- Empty store: export a valid workbook with headers + About note; never
  throw (`Math.max(...[])` guarded). Numbers stay numbers, dates stay dates,
  no formulas. Only SheetJS features actually bundled.

Import: `_AppData` valid → `source:"appdata"` exact; else human sheets with
tolerant header aliases (EN/ES), date normalization, `errors[]` per bad row.
Blank rows never close a block.

## 6. CSV

UTF-8 + BOM `\ufeff`, CRLF `\r\n`, header first row, ISO dates `YYYY-MM-DD`,
raw numbers (no thousands separators), `""` for missing, quote fields
containing `,"` `\r` `\n`, `""` escapes quotes. Same column order as Excel
human sheets. Header-only file on empty store is valid. Document any safety
transform; never alter canonical data silently.

## 7. PDF Report — Design and Quality Standard

### 7.1 Page + grid

```js
PAGE = { width:595.28, height:841.89, marginLeft:44, marginRight:44,
  marginTop:42, marginBottom:42, footerHeight:56 }
CW = 507.28. Unit pt. A4 portrait.
```

No content outside safe bounds. Always `measure → ensure → draw → track`.
`ensure(h)` opens `"<title> — continued"` page when `y+h > H-footerHeight`.
Footer exclusion reserved before drawing, never drawn over.

### 7.2 Standard page

Running header: short title + year + section tag + 2.5pt accent rule.
Body: section title + subtitle + charts/tables/insights + whitespace.
Footer 7.5pt: `Focus - generated locally on this device | Page X`
(`Page X of Y` only if jsPDF supports total reliably). Cover may differ but
follows same grid. Body never enters footer zone.

### 7.3 Palette (print-friendly, white paper)

```js
REPORT_COLORS = { paper:"#FFFFFF", surface:"#F7F8FC", ink:"#202437",
  secondary:"#596174", muted:"#838A9A", accent:"#6366F1",
  accentSoft:"#EEF0FF", border:"#E3E6EF", grid:"#E9EBF2",
  positive:"#15845D", negative:"#C94A4A", warning:"#B7791F",
  info:"#087FA8" }
```

White/very light surfaces dominate. Accent sparingly. Never bind to app
dark themes (Custom/Monokai/Ember/Pulse). Max one dark band (cover only, slim).
Contrast over color alone (prints in grayscale).

### 7.4 Typography (DejaVu Sans bundled, helvetica fallback)

Cover title 28–32, cover subtitle 11–12, section 17–20, subsection 11–12,
KPI value 17–21, KPI label 8–9, body 9.5–10, insight title 9.5–10, insight
body 8.5–9, table header 8–8.5, table body 8–9, axis 7–8, footnote/footer
7–7.5. Bold sparingly via `**`. No fake italics. Never shrink type to force
fit — paginate instead. `pdfSafe()` keeps ASCII + `©®°·` + safe set
`– — ‘ ’ “ ” • → ↑ ↓ ★ ✓ ✗ ⚠ ♥ ◆`; drops the rest and counts
`fontFallbacks`; never emits hollow boxes or mojibake.

### 7.5 Spacing scale

`4, 6, 8, 12, 16, 24, 32`. All major blocks align to `M / M+CW`.
Headings use reusable constants, not ad-hoc numbers.

### 7.6 Cover

Brand small, `ANNUAL PROGRESS REPORT`, big year, app name, generated date,
actual coverage `min–max` dates (not Jan–Dec when data starts later),
compare year if valid. Middle: concise executive paragraphs (no wall).
KPI row: 4 valid metrics only (Workouts, Calories, Duration, Longest streak
or Avg/workout — never duplicate sessions vs days, never zero-fill).
Bottom: top-3 `keyTakeaways`. Empty state: honest 2-page report; still show
Body Progress when measurements exist (see 7.7).

### 7.7 Sections + conditional rules

Year boundaries: report year = calendar year; distinguish reporting window,
actual coverage, generation date, compare year. Never pull future-year
records into a past-year report.

- §1 Executive Summary (Volume, Consistency, Monthly, Body top + full list
  in detail sections; no duplicate sentences).
- §2 Performance Overview: 8 KPIs max + donut `type mentions` (top 6 + Other
  folded once, never double Other; show `N mentions across M workouts`).
- §3 Monthly charts: Workouts / Calories / Duration bars + captions from
  `chartCaptions()`; no duplicate charts to pad length.
- §4 Monthly table: Month|Workouts|Days|Calories|Duration|Avg + Total row;
  highlights Busiest/Quietest/Biggest climb; `—` for missing, never 0-fill.
- §5 YoY: only when compare valid; grouped bars + cumulative line (noFill);
  `unchanged` when diff 0; no % when baseline 0-undefined; closing synthesis.
- §6 Body Progress (independent of workouts): every type with ≥2 readings
  (count, Initial/Latest/Change/±%/range, min/max, vector line with real
  points dominant + faint trend; correct units per chart, never mixed axes);
  1 reading → value + date + "not enough history"; composition snapshot
  (BMI WHO, Navy BF ±3–4% + category, lean/fat mass, WHtR) dated from latest
  profile + records, labeled estimate + non-diagnosis disclaimer.
- §7 Consistency: heatmap (every workout day visible even with null
  calories; level 0 ≠ empty; week start respected; leap years; Less/More
  legend) + streaks + Active days / Avg per week / Longest streak.
- §8 Key Takeaways: 3–7 distinct `{title, body, values}`, no filler, no
  repeat of executive summary.
- §9 Methodology & Data Notes: definitions (workout vs day vs mention,
  averages, optional fields, measurement change, projections, BF estimate
  limits).

Rules: workouts and measurements are independent — measurements-only year
still yields §6+§8; workouts-only yields training sections; neither yields
concise empty report. Never empty chart placeholders. Never fabricate,
estimate-as-record, or confuse sessions/days/mentions/calories/duration.

### 7.8 Insight component

Light neutral bg, thin tone bar left, bold title, concise body with `**`
values, optional supporting label, 12pt padding. Tone colors from palette
(positive/negative/warning/info). No saturated cards, no noisy icons.

### 7.9 Tables

Dark restrained header + white text, zebra rows, hairline separators,
consistent padding, numeric right-align, one date format (`Aug 7, 2026`
body / `Aug 7` compact), bold Total row, clear titles. Dynamic row heights
(wrap, never overlap); if continued: new page + repeated header + title
context, never split a row, never cover footer. Widths sum validated ≤ CW.

### 7.10 Charts (vector only)

Title + unit + readable axes + balanced plot + grid + legend outside plot +
correct scaling + non-overlapping labels + caption gap. If it does not fit,
new page. Bars proportional, small bars visible, values omitted when no
room. Lines: real points dominant, gaps for missing (never connect across),
trend faint/secondary, projections dashed + labeled estimate. Donut:
proportional, center total readable, legend no collision. Heatmap per 7.7.

### 7.11 Pagination

`insightH` must equal `addInsight` drawing (same wrap/font/spacing).
Keep-with-next for headings (section title + ≥60pt following content move
together). Chart + caption atomic. Table title + header + ≥2 rows atomic.
No lone heading at page bottom, no caption without chart, no title without
body. Continuation pages repeat running header + section context.

### 7.12 Diagnostics (`debug:true`)

Track every element `{page,x,y,width,height,name,type}` with real bounds.
Detect: left/right/top overflow, footer overlap, bottom overflow, text
outside container, chart/table outside allocation, negative sizes, sibling
overlap (parent-child containment allowed, independent overlap not),
missing required elements, empty chart regions. Return
`{pages, pageSize, bounds, pageYUsed, elements, warnings, collisions,
missing, fontFallbacks}`. Valid report: zero unexpected warnings. Tests
fail on unexpected warnings — fix layout, never suppress.

## 8. Stress scenarios (must pass + visual check)

A full year; B measurements-only; C workouts-only; D empty; E sparse
(1/2/irregular); F missing duration/calories; G leap year; H compare
(valid/same-year/empty/zero-baseline/partial); I long bodies/names/values/
accents; J high density multi-page; K large/extreme numbers. Each: generate
+ diagnostics zero warnings + content check + page inspection.

## 9. Export workflow — required procedure

1. Click `data-action` → validate params (PDF: year + compare via modal).
2. Set busy guard + disable button.
3. Snapshot `workouts.slice()`, `measurements.slice()`, needed settings.
4. Generate locally (no network).
5. Validate `blob && blob.size > 0`.
6. `downloadBlob(blob, filename)` (sanitized).
7. Update timestamp only now.
8. Success toast; `catch` → error toast, no success, no timestamp.
9. Revoke URL, remove anchor, release busy, re-render if needed.
10. Leave Store records unmutated.

## 10. Modification checklist (follow every time)

1. Read this file.
2. Identify files (table §1) + tests affected.
3. Inspect current `Stats`/`ProgressEngine` shapes (no new formulas in
   `pdf.js`; no presentation math in `stats.js`).
4. Change one component/section at a time.
5. No build step exists (classic `<script>` files, no bundler, no `package.json`)
   — reload `Focus-Workout-Tracker.html` and confirm zero console errors.
6. Regenerate affected files (JSON/Excel/CSV/PDF incl. compare + empty +
   dense cases).
7. Run `debug:true` diagnostics → zero unexpected warnings.
8. Open files visually (PDF every page, Excel in Sheets/Excel, CSV quoting).
9. Test button → modal → download → timestamp → toast + double-click guard.
10. Test round-trip import (Excel `_AppData` exact, JSON non-destructive).
11. Update this doc + README if contract changed (filenames, sheets,
    columns, sections, calculations).
12. Bump version via `python app/tools/bump-version.py`, commit in English,
    never push without approval.

Synchronization rule: docs describe the shipped code. Stale layouts,
filenames, or calculations in docs are defects — fix before handoff.
