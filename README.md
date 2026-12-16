# 💪 Focus — Workout & Fitness Tracker

![100% offline](https://img.shields.io/badge/offline-100%25-brightgreen)
![No accounts](https://img.shields.io/badge/accounts-none-blue)
![No cloud](https://img.shields.io/badge/cloud-none-blue)
![Vanilla JS](https://img.shields.io/badge/built_with-vanilla_JS-yellow)
![GPLv3](https://img.shields.io/badge/license-GPLv3-lightgrey)

> **Your training. Your data. Your device.**
>
> Focus is a private fitness companion that tracks your workouts, calories,
> body measurements and yearly progress — all on your own computer, with no
> accounts, no cloud and no internet needed.

**No installation. No accounts. No tracking.** Just open the file and train. 🔥

✨ [Features](#-features) · 🚀 [Getting started](#-getting-started) · 💾 [Data & Backups](#-data--backups) · 🔒 [Privacy](#-privacy) · 📖 [Guides](#how-workouts-work)

## Screenshots

| | |
|---|---|
| ![Dashboard](app/screenshots/dashboard-dark.png) | ![Calendar](app/screenshots/calendar-dark.png) |
| ![Analytics](app/screenshots/analytics-dark.png) | ![Progress](app/screenshots/progress-dark.png) |
| ![Tools](app/screenshots/tools-dark.png) | ![Data](app/screenshots/data-dark.png) |
| ![Settings](app/screenshots/settings-dark.png) | |

## ✨ Features

- 📊 **Dashboard** — your year at a glance: totals, streaks, goals, this week vs last, and recent activity.
- 📅 **Calendar** — a GitHub-style heatmap with month and day views to log, edit and review.
- 📏 **Body Progress** — any measurement, any frequency, with trend charts, future projections and smart insights.
- 📈 **Analytics** — monthly stats, averages, workout mix, recovery breakdown and year-over-year comparison.
- 💪 **My Workouts** — an exercise library, reusable workout groups and weekly plan templates.
- 🧰 **Tools** — BMI + body-fat estimator, TDEE calculator and unit converter.
- 🎯 **Goals** — daily calorie and duration targets, weekly active days and a rest-day quota.
- ⚙️ **Settings** — dark/light mode, six color themes, week start, units, reminders and more.
- 💾 **Data & Backup** — full backups, Excel and PDF reports, CSV exports and safe imports.

## 🚀 Getting started

1. Put the folder anywhere you like (laptop, desktop, USB stick).
2. Double-click **`index.html`** — it opens in Chrome, Edge, Firefox or Safari.
3. Start training. No server, no build step, no terminal, no install.

> 💡 Keep the folder somewhere permanent: your data lives in the
> browser alongside it. Before moving computers or clearing browser data,
> export a backup (see below) and import it on the other side.

## 💾 Data & backups

Everything lives in your browser's **IndexedDB** — a real local database.
Every change saves automatically and nothing is ever sent anywhere.

- 📦 **Backup:** Data → Export JSON backup. This restores *everything*.
- 📥 **Restore:** Data → Import JSON backup. Imports only add or update — they never delete.
- 📊 **Excel** export opens cleanly in Google Sheets, and re-imports exactly.
- 📄 **PDF annual report** with charts, comparisons and key takeaways, built locally.
- ⏰ A friendly **backup reminder** nudges you when your last backup goes stale.

<details>
<summary><b>PDF report — what’s inside</b></summary>

Cover + plain-language summary, KPI cards with year-over-year deltas,
monthly charts with written interpretations, a monthly performance table,
year-over-year comparison, per-measurement trends, a full-year consistency
heatmap with streaks, and closing takeaways — every statement backed by
your data, nothing invented.

</details>

## 🔒 Privacy

**Focus never sends data anywhere.** No analytics, no telemetry, no external
requests — the entire app (including the Excel and PDF libraries and every
chart) is bundled in this folder and runs from your own files. Disconnect the
internet completely and everything keeps working.

---

## How workouts work

- **Multiple workouts per day** are allowed — a day with 2 workouts shows both as compact cards, and daily totals are summed automatically.
- **A workout can have several types** — pick as many as you want (e.g. **Back + Biceps**); each gets its own colored badge and Analytics counts them separately. Preset types: **Back, Chest, Legs, Biceps, Triceps, Shoulders, Forearms, Abs, Walk, Bike, Cardio, HIIT, Other** plus **➕ custom** types (each with an emoji you choose). Old "Other"/"Strength" records keep their styling.
- A **workout day** = a calendar day with at least one workout; for streaks, 2 workouts on the same day still count as **one** day.
- **Current streak**: consecutive workout days ending today — or yesterday if today has none yet (the streak stays alive until today ends).
- Entry requires only **date + type**; duration, calories and notes are optional. Negative values and invalid dates are rejected.
- Use **⚡ Quick add** on the Dashboard (switch to the 📏 Measurement tab for weight/waist/etc. — **Add another** stacks a second row on the same date, Weight suggesting Waist, with ✕ to drop it again; saving with a row left blank asks whether to add only the filled one, and saving nothing reminds you to enter at least one value), the **+ Add Workout** button anywhere, or click a day on the calendar.

## How measurements work

- Measurements are **completely date-based** — record them daily, weekly or monthly, whenever you like.
- Built-in types: Weight, Body Fat %, Height, Neck, Waist, Chest, Hips, Arm, Thigh — plus **custom measurements** and custom units.
- For each type the app computes First, Latest, Change, % Change, Average, Lowest, Highest and a trend — **only from records that actually exist** (no fake "monthly" assumptions).

## How BMI & body fat work

- **BMI** = weight (kg) ÷ height (m)², categorized with the WHO bands. It needs only height and weight. **Height lives in Settings** (it barely changes) — a recorded Height measurement is only a fallback.
- **Estimated body fat** uses the **U.S. Navy / Hodgdon circumference method** (men: waist & neck; women: waist, hips & neck — all vs height). It appears only when every required measurement is present; until then the UI tells you exactly which one to add. It's an estimate (±3–4%), never a diagnosis.
- The two are read together: body fat is the primary signal and BMI modulates the wording, so a high BMI with low body fat reads **"Very Athletic / Muscular"** rather than overweight.
- The **Tools** calculator prefills from your latest records, and the **Body Progress** view's *Body composition* card computes the same numbers from stored data — you never enter the same value twice.

## Yearly comparisons

- The year picker (‹ 2026 ›) switches any view to any year — past or future, with or without data. **Settings → Week starts on** controls Monday/Sunday alignment for weekly summaries and calendar layouts; new and existing installs default to Monday.
- **Dashboard** shows your year vs the previous year; **Analytics** lets you compare **any two years** (per-month bars, cumulative workout lines, totals with differences) — the comparison only appears when both years actually have data.

## Privacy

**Focus never sends data anywhere.** No analytics, no telemetry, no external
requests — the entire app (including the Excel and PDF libraries and every
chart) is bundled in this folder and runs from your own files. Disconnect the
internet completely and everything keeps working.

---

<details>
<summary><b>Data model, historical data & project layout</b></summary>

### Data model

Each record has a stable `id` that survives edits, backups, exports and restores.

```javascript
// Workout — type holds one or more comma-separated types
{ id: "id-…", date: "2026-08-07", type: "Back, Biceps",
  duration: 45, calories: 420, notes: "", createdAt: "…", updatedAt: "…" }

// Measurement
{ id: "id-…", date: "2026-08-01", type: "Weight",
  value: 79.8, unit: "kg", notes: "", createdAt: "…", updatedAt: "…" }
```

Years are discovered automatically from the data. The exported Excel keeps the
human sheets clean (`Date, Workout Type, Duration (min), Calories, Notes`) and
moves internal fields (IDs, timestamps, schema version) into the `_AppData`
sheet, so export → import round-trips are byte-for-byte identical (verified by
the automated smoke test).

### Your historical data (Workout Calendar.xlsx)

On **first launch** the app automatically loads your history — **92 workouts
(61,005 kcal, Jan–Aug 2026)** and **58 body measurements** — so the dashboard
lights up with real data immediately. Re-import it any time via *Data →
Restore built-in historical data* (fully deduplicated). The workbook stores
calories by overwriting a day cell in a yearly grid, so the import assumed:

1. Each calendar day with a calorie number = **one workout** (no type/duration
   recorded, so all are typed **"Other"** — editable later).
2. The "Workout Calendar" template sheet (all zeros) was ignored; data came
   from the **"2026"** sheet.
3. Measurements (waist in cm, weight in lb) are weekly, noted by "week number +
   month", so dates were mapped to the **1st, 8th, 15th, 22nd** of each month.
4. Calories verified against the workbook's own totals:
   `92 days · 61,005 kcal · monthly sums all match`.

### Offline test checklist

- [x] Dashboard renders with your year's stats
- [x] Add a workout (also 2+ on the same day, also with multiple types) → totals update instantly
- [x] Edit / delete a workout (delete asks for confirmation)
- [x] Add a historical workout from a previous year
- [x] Add, edit and delete a measurement
- [x] Switch years, view calendar, drill into a month and a day
- [x] Verify Data workout/rest-day counts
- [x] Day panel shows multiple workouts as horizontal cards
- [x] Compare any two years in Analytics
- [x] Export Excel — opens in Excel & Google Sheets; re-import → "0 new"
- [x] Export PDF report for a year with data
- [x] Export JSON backup, reset, import backup → everything restored
- [x] Backup reminder: banner on the Dashboard every N days since the last JSON backup (default 10); "Back up now" exports and restarts the countdown, ✕ dismisses for the day; interval + toggle in Settings → Notifications
- [x] Dark / light / system mode plus six color themes (remembered between sessions); ambient glows, card highlights and chart draw-ins turn off with the toggle or reduced motion
- [x] Close the browser, reopen `index.html` → data is still there
- [x] Works with the network cable unplugged

A repeatable automated smoke test lives at `app/tests/smoke-test.html` — open
it in a browser and it prints pass/fail for dozens of checks against the core
logic, including the exact Excel round-trip. Exports and imports live in the
**`app/data/`** folder — see `app/data/README.md`.

### UI architecture

UI code lives in `app/js/ui/` as classic scripts (no modules, no bundler, so
`file://` keeps working). Each file extends the `Focus.UI` namespace in place;
`app/js/ui.js` loads last and only re-exports the historic API. Script order
is explicit in `index.html` (and mirrored in
`app/tests/smoke-test.html`): `ui/core.js` → `ui/shared/*` → `ui/views/*` →
`app/js/ui.js` → `app/js/app.js`.

- `ui/core.js` — shared state, HTML helpers, icons, workout-type styles,
  color themes.
- `ui/shared/components.js` — number-stepper inputs (app-wide).
- `ui/shared/dialogs.js` — modal, toast, confirm, backup-reminder banner.
- `ui/shared/forms.js` — workout type picker, workout + measurement forms.
- `ui/views/<name>.js` — one file per view: dashboard, calendar, tools,
  settings, progress, analytics, data.

Rule: new view-specific code belongs in that view's module; reusable UI goes
in the matching `shared/` module; data and calculations stay out of `ui/`
(`store.js`, `stats.js`, `progressEngine.js`, `charts.js`). CSS lives in `app/css/` as layered modules (`tokens.css`, `base.css`,
`controls.css`, `components.css`, `calendar.css`, `lists.css`, `overlays.css`,
`analytics.css`, `data.css`, `tools.css`, `progress.css`, `settings.css`,
`dashboard.css`, `responsive.css`, `motion.css`) centralized through `app.css`
(a manifest of `@import`s in cascade order) — deliberately split by layer,
not per view.

### Project layout

```
WorkoutTracker/
├── index.html  ← open this
├── README.md
├── LICENSE
├── app/                    ← everything else lives here
│   ├── css/                ← design system in layered modules, centralized via app.css
│   │   ├── app.css         ← manifest (@import in cascade order)
│   │   └── tokens/base/controls/components/calendar/lists/overlays/…css
│   ├── js/                 ← application source
│   │   ├── app.js          ← bootstrap & wiring
│   │   ├── charts.js       ← SVG charts (zero dependencies)
│   │   ├── excel.js        ← .xlsx/.csv import & export (styled workbook)
│   │   ├── pdf.js          ← local PDF annual report builder
│   │   ├── progressEngine.js ← pure body-measurement analysis (view-dependent Trend + view-independent Projection, daily/temporal medians, sqrt-coverage weights, reliability tiers, gated projections with growing intervals)
│   │   ├── seed-data.js    ← your historical data, embedded
│   │   ├── stats.js        ← streaks, monthly/yearly, comparisons, insights
│   │   ├── store.js        ← IndexedDB persistence + dedup + multi-type normalize
│   │   ├── tdeeEngine.js   ← pure TDEE / calorie-target math (Tools calculator)
│   │   ├── ui.js           ← compatibility manifest (re-exports core UI API)
│   │   ├── ui/             ← UI modules (classic scripts, load in this order)
│   │   │   ├── core.js     ← Focus.UI bootstrap: state, helpers, icons, themes
│   │   │   ├── shared/     ← components, dialogs, forms
│   │   │   └── views/      ← dashboard, calendar, tools, settings,
│   │   │                      progress, analytics, data
│   │   └── version.js      ← app version (auto-managed by app/tools/bump-version.py)
│   ├── lib/                ← bundled locally, no CDN
│   │   ├── jspdf.umd.min.js ← PDF library
│   │   ├── xlsx.full.min.js ← SheetJS
│   │   └── fonts/fonts.js   ← embedded Unicode font for the PDF report
│   ├── shortcut-icon.ico   ← app icon (browser tab favicon + desktop shortcut)
│   ├── screenshots/        ← images used in this README
│   └── tests/              ← optional automated checks
│       └── smoke-test.html
│   ├── tools/              ← development tools
│   │   └── bump-version.py ← auto-bumps the app version after changes
│   ├── scripts/            ← development scripts
│   │   └── run-smoke.mjs   ← headless smoke-test runner
│   ├── data/               ← keep your Excel/JSON exports & imports here
│   └── docs/               ← section guides & planning notes
```

</details>

## Version bumping

Settings → About shows the app version (`app/js/version.js`). After you change
the program, bump it with:

```
python app/tools/bump-version.py
```

The script fingerprints the source files, compares them with the last run and
classifies the combined change itself — **minor** for any bigger change
(a feature, a noticeable change, a rework), **patch** for a small touch-up —
then updates `app/js/version.js` and prints what it found. Automatic bumps
never go above minor. A **major** bump is only done by hand, for an important
feature or a new deploy:

```
python app/tools/bump-version.py --major
```

The **patch** digit never passes 100; at that ceiling the next bump rolls
into a minor.
