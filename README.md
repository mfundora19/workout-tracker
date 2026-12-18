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

**No installation. No accounts. No tracking.** Open the local file, or use the hosted HTTPS version and optionally install it as an app. 🔥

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
- 💪 **My Workouts** — a 71-exercise starter library grouped by muscle, reusable workout groups with sets/reps/weight and per-exercise notes, favorites, and weekly plan templates with expandable day cards and two-card pickers.
- 📝 **Rich notes** — `**bold**`, `*italic*` and `==highlight==` in exercise, group, plan and calendar notes; formatting renders automatically everywhere notes appear.
- 🧰 **Tools** — BMI + body-fat estimator, TDEE calculator and unit converter.
- 🎯 **Goals** — daily calorie and duration targets, weekly active days and a rest-day quota.
- ⚙️ **Settings** — dark/light mode, six color themes, week start, units, reminders, language and more.
- 🌐 **English & Español** — switch in **Settings → Profile**. Changes apply immediately, persist across reloads and offline installs, and never change your data, notes, units or calculations. Built-in exercises and workouts are localized; custom content stays exactly as you wrote it.
- 💾 **Data & Backup** — full backups, Excel and PDF reports, CSV exports and safe imports.

## 🚀 Getting started

### Option 1 — Local copy (`file://`)

1. Put the folder anywhere you like (laptop, desktop, USB stick).
2. Double-click **`index.html`** — it opens in Chrome, Edge, Firefox or Safari.
3. Start training. No server, no build step, no terminal, no install.

The local copy skips Service Worker registration and works as before.

### Option 2 — Hosted HTTPS web app (PWA)

1. Serve this repository from any static HTTPS host (Cloudflare Pages
   compatible, no build step, no backend) and open the HTTPS address in a
   modern browser. The service worker and installable app need HTTPS;
   `localhost` also works for development.
2. The first visit downloads the app and caches its files. After that Focus
   opens and works offline, including exports and reports, even after
   closing the browser or losing the connection.
3. Installing it as an app is optional (browser install menu/icon).
4. When a newer version is published, a small **New version ready** notice
   offers **Later** or **Reload**; updates never interrupt a session or touch
   your data.

> 💡 Your workouts, measurements and settings stay in your browser's IndexedDB
> on this device. Each address/browser has separate storage: the local
> `file://` copy, a hosted HTTPS domain and another browser/device do not
> sync automatically. To move data, use **Data → Export JSON backup** and
> **Import** on the other side.
>
> 📖 Technical details, cache rules and deployment checklist:
> [`app/docs/PWA-OFFLINE.md`](app/docs/PWA-OFFLINE.md).
> Localization architecture, adding a language and the Spanish glossary:
> [`app/docs/LOCALIZATION.md`](app/docs/LOCALIZATION.md).

## 💾 Data & backups

Everything lives in your browser's **IndexedDB** — a real local database on
this device. Every change saves automatically and nothing is ever sent
anywhere, online or offline. Keep the folder/address stable: browser storage
is separate for `file://` vs HTTPS, different domains and different browser
profiles, so export a backup before moving or clearing browser data.

- 📦 **Backup:** Data → Export JSON backup. This restores *everything*.
- 📥 **Restore:** Data → Import JSON backup. Accepts a full JSON backup or a My Workouts JSON file and restores the matching data. Imports only add or update — they never delete.
- 📊 **Excel** export opens cleanly in Google Sheets, and re-imports exactly. Human sheet names/headers and CSV headers follow the selected language; `_AppData` and import round-trips keep canonical internal values.
- 📄 **PDF annual report** with charts, comparisons and key takeaways, built locally. Report text follows the selected language; filenames stay stable.
- ⏰ A friendly **backup reminder** nudges you when your last backup goes stale.

<details>
<summary><b>PDF report — what’s inside</b></summary>

A locally generated annual performance report built with the bundled
pdfmake runtime. It follows your active app color theme and light/dark
mode (including the theme background) and uses the bundled Barlow typeface:
designed cover, contents with PDF bookmarks, executive
overview, training performance, monthly charts and table, consistency
heatmap and patterns, normalized body-progress trends and estimates,
equivalent-period year-over-year comparison when available, evidence-based
insights, an optional chronological workout log (personal notes are never
included), and a methodology/data-quality section. Every statement is
backed by your data; missing values are never treated as zero.

See [`app/js/pdf/README.md`](app/js/pdf/README.md) for the architecture and
maintenance guide.

</details>

## 🔒 Privacy

**Focus never sends data anywhere.** No accounts, analytics, telemetry or
external requests — the entire app (including the Excel and PDF libraries and
every chart) is bundled in this folder. The hosted version downloads these
same static files from your host and caches them for offline use; personal
records stay in your browser's IndexedDB and are never uploaded. Disconnect
the internet completely after the first load and everything keeps working.

---

## How workouts work

- **Multiple workouts per day** are allowed — a day with 2 workouts shows both as compact cards, and daily totals are summed automatically.
- **A workout can have several types** — pick as many as you want (e.g. **Back + Biceps**); each gets its own colored badge and Analytics counts them separately. Preset types: **Back, Chest, Legs, Biceps, Triceps, Shoulders, Forearms, Abs, Walk, Bike, Cardio, HIIT, Other** plus **➕ custom** types (each with an emoji you choose). Old "Other"/"Strength" records keep their styling.
- A **workout day** = a calendar day with at least one workout; for streaks, 2 workouts on the same day still count as **one** day.
- **Current streak**: consecutive workout days ending today — or yesterday if today has none yet (the streak stays alive until today ends).
- Entry requires only **date + type**; duration, calories and notes are optional. Negative values and invalid dates are rejected. Quick-add notes clear after saving, and any note shows in the calendar day panel.
- Notes and calendar day notes accept simple formatting markers (`**bold**`, `*italic*`, `==highlight==`) and display with that formatting.
- Use **⚡ Quick add** on the Dashboard (switch to the 📏 Measurement tab for weight/waist/etc. — **Add another** stacks a second row on the same date, Weight suggesting Waist, with ✕ to drop it again; saving with a row left blank asks whether to add only the filled one, and saving nothing reminds you to enter at least one value), the **+ Add Workout** button anywhere, or click a day on the calendar.

## How My Workouts work

- **Starter package** — a fresh install ships with a prebuilt My Workouts setup: 71 curated exercises, 9 workout groups (Cindy Challenge, Abs - A, Abs - B, Abs - C, Back - A, Biceps - 3/7 Method, Chest - A, Legs - A and Triceps - A) and the default weekly plan **Workouts** (Monday–Sunday with groups and timed cardio). It is seeded once for new installs; if you delete it, it never returns on reload or after app updates. User edits are never overwritten. The exercise list is grouped in alphabetical sections by primary muscle, with `Uncategorized` last. Search, A–Z / Z–A sort (inside each section), muscle filter and archived filter are on top; `Show favorites` filters to starred exercises.
- **Expandable cards** — exercise and workout-group cards stay compact (name, muscles, difficulty, equipment, usage count) and expand on click, Enter or Space to show description, instructions, personal notes, video link, notes, set/rep/duration/weight settings and usage inline. Sets, reps or duration and weight are highlighted in the theme accent color. Animations respect Settings → Animations and reduced motion.
- **Workout groups** — reusable combinations of exercises ordered with ↑/↓ buttons (drag-and-drop is not used). Each entry can store sets, a mode (reps or duration, mutually exclusive), weight with a kg/lb unit and an optional note (📝 button in the editor). The group editor splits **Exercises to add** from **Selected exercises** with a count badge; removing moves an exercise back to the available list. Groups are grouped by primary target muscle (or **Mixed**), can be starred and filtered with `Show favorites`. Duplicates inside a group are blocked, and deleting a group used by a plan is blocked. The starter package includes nine prebuilt groups, including **Cindy Challenge** (5 Pull Up, 10 Push Up, 15 Squat).
- **Weekly plans** — the first plan becomes the default automatically and only `Set as main plan` in the gear menu changes it; Daily Plans itself shows no `Default` label or star. All seven days render as horizontal, expandable cards: today is highlighted and starts expanded, other days start collapsed. Group copies inside a day are expandable subcards; days with temporary current-week tweaks keep a hover tooltip instead of a `This week` label. Add groups with a multi-select picker (groups already in the day show `✓ Added` and toggle off on click) or add standalone exercises with the two-card `Workouts` / `Selected` picker. Customize group copy in the same two-card layout with icon row actions (↑, ↓, trash) and letter-jump search. Day entries move freely with the ↑/↓ arrows (no dialog); removing an entry still asks for confirmation. Planned rest days stay exclusive with training entries, and a duplicate group in one day is rejected (`PLAN_GROUP_DUPLICATE`).
- **Plan menu** — the current plan name sits in a compact pill at the top right. Tapping it opens an app-styled list of plans with a check on the current one; the gear beside it opens New plan, Edit plan, Duplicate plan, Set as main plan (when needed) and Delete plan. Escape and outside clicks close both menus.
- **Delete or start fresh** — Data → Advanced has **Delete all local data** (keeps My Workouts by default; tick *Also delete My Workouts* to erase exercises, groups and plans too; type `delete` to confirm) and **Delete all workout configuration** (erases only My Workouts). Once deleted, prebuilt starter content never returns.
- **Rich notes** — the same markers work in exercise description, instructions and personal notes, group and plan descriptions, day notes and the calendar day note. A small formatting help icon lists the three markers. Saved notes are rendered with bold, italic and accent highlight in cards, the calendar day panel, the measurement table and group/plan details.
- Full behavior and constraints live in [`app/docs/MY-WORKOUTS.md`](app/docs/MY-WORKOUTS.md).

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

**Focus never sends data anywhere.** No accounts, analytics, telemetry or
external requests — the entire app (including the Excel and PDF libraries and
every chart) is bundled in this folder. The hosted version downloads these
same static files from your host and caches them for offline use; personal
records stay in your browser's IndexedDB and are never uploaded. Disconnect
the internet completely after the first load and everything keeps working.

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
human sheets clean (`Date, Workout Type, Duration (min), Calories, Notes` in
English; localized names/headers in Spanish) and moves internal fields (IDs,
timestamps, schema version) into the unlocalized `_AppData` sheet, so
export → import round-trips are byte-for-byte identical (verified by the
automated smoke test). Imports accept both English and Spanish human sheets.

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
- [x] Day panel shows multiple workouts as horizontal cards, with quick-add notes
- [x] My Workouts: search, muscle filter, favorites, expandable exercise and group cards
- [x] My Workouts: group editor (two-card picker, notes button, weight kg/lb, arrows)
- [x] My Workouts: Daily Plans horizontal day cards, plan pill/gear menu, multi-select group picker
- [x] Rich note markers (`**bold**`, `*italic*`, `==highlight==`) render in cards and calendar
- [x] Compare any two years in Analytics
- [x] Export Excel — opens in Excel & Google Sheets; re-import → "0 new"
- [x] Export PDF report for a year with data
- [x] Export JSON backup, reset, import backup → everything restored
- [x] Backup reminder: banner on the Dashboard every N days since the last JSON backup (default 10) only after at least 1 logged record exists; never on the first app launch; "Back up now" exports and restarts the countdown, ✕ dismisses for the day; interval + toggle in Settings → Notifications
- [x] Dark / light / system mode plus six color themes (remembered between sessions); ambient glows, card highlights and chart draw-ins turn off with the toggle or reduced motion
- [x] Close the browser, reopen `index.html` → data is still there
- [x] Works with the network cable unplugged
- [x] Hosted HTTPS PWA: first visit caches the shell, offline reload/navigation/records/exports work, update waits for Reload and keeps data (`app/scripts/run-pwa-test.mjs`)
- [x] Local `file://` copy skips the Service Worker and still uses IndexedDB

A repeatable automated smoke test lives at `app/tests/smoke-test.html` — open
it in a browser and it prints pass/fail for dozens of checks against the core
logic, including the exact Excel round-trip and bilingual localization checks.
The PWA/offline browser test is `app/scripts/run-pwa-test.mjs` (see
`app/docs/PWA-OFFLINE.md`). Fast checks: `"$FREEBUFF_BUN"
app/scripts/quick-check.mjs` (syntax, refs, precache and `check-i18n.mjs`)
and `"$FREEBUFF_BUN" app/scripts/run-smoke.mjs`. Exports and imports live in
the **`app/data/`** folder — see `app/data/README.md`.

Localization details: [`app/docs/LOCALIZATION.md`](app/docs/LOCALIZATION.md).

### UI architecture

UI code lives in `app/js/ui/` as classic scripts (no modules, no bundler, so
`file://` keeps working). Each file extends the `Focus.UI` namespace in place;
`app/js/ui.js` loads last and only re-exports the historic API. Script order
is explicit in `index.html` (and mirrored in
`app/tests/smoke-test.html`): `i18n/*` dictionaries + catalog → domain engines →
`ui/core.js` → `ui/shared/*` → `ui/views/*` →
`app/js/ui.js` → `app/js/app.js`.

- `ui/core.js` — shared state, HTML helpers, rich-text notes renderer/helpers
  (cached `richText`, `richPlain`, `wireRichText`), icons, workout-type
  styles, color themes.
- `ui/shared/components.js` — number-stepper inputs (app-wide).
- `ui/shared/dialogs.js` — modal, toast, confirm, backup-reminder banner.
- `ui/shared/forms.js` — workout type picker, workout + measurement forms.
- `ui/views/<name>.js` — one file per view: dashboard, calendar, tools,
  settings, progress, analytics, data, myworkouts.
- `myWorkouts/` — My Workouts domain layer (`dateUtils.js`, `validation.js`,
  `models.js`, `service.js`, `index.js`); `exercise-library.js` holds the
  starter exercises, groups and default Workouts plan; `recoveryEngine.js` holds recovery math;
  `onboarding.js` holds the tour.

Rule: new view-specific code belongs in that view's module; reusable UI goes
in the matching `shared/` module; data and calculations stay out of `ui/`
(`store.js`, `stats.js`, `progressEngine.js`, `charts.js`). CSS lives in `app/css/` as layered modules (`tokens.css`, `base.css`,
`controls.css`, `components.css`, `calendar.css`, `lists.css`, `overlays.css`,
`analytics.css`, `data.css`, `tools.css`, `progress.css`, `settings.css`,
`myworkouts.css`, `dashboard.css`, `responsive.css`, `motion.css`,
`milestones.css`, `onboarding.css`) centralized through `app.css`
(a manifest of `@import`s in cascade order) — deliberately split by layer,
not per view.

### Project layout

```
WorkoutTracker/
├── index.html  ← open this
├── manifest.webmanifest   ← PWA manifest (relative paths, local icons)
├── sw.js                  ← Service Worker: offline app shell cache + safe cleanup
├── README.md
├── LICENSE
├── app/                    ← everything else lives here
│   ├── css/                ← design system in layered modules, centralized via app.css
│   │   ├── app.css         ← manifest (@import in cascade order)
│   │   └── tokens/base/controls/components/calendar/lists/overlays/…css
│   ├── js/                 ← application source
│   │   ├── app.js          ← bootstrap & wiring
│   │   ├── charts.js       ← SVG charts (zero dependencies)
│   │   ├── i18n/           ← Focus.I18n engine, catalog resolver, en/ and es/ dictionaries
│   │   ├── myWorkouts/     ← My Workouts domain (models, validation, service, dates)
│   │   │   └── exercise-library.js ← starter exercises, groups and Workouts plan
│   │   ├── onboarding.js   ← first-run tour
│   │   ├── pwa.js          ← Service Worker registration, update notice, storage helpers
│   │   ├── excel.js        ← .xlsx/.csv import & export (styled workbook)
│   │   ├── pdf.js          ← PDF export orchestrator (pdfmake)
│   │   ├── pdf/            ← report options, theme, loader, data model, charts, layout, document + README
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
│   │   │                      progress, analytics, data, myworkouts
│   │   └── version.js      ← app version (auto-managed by app/tools/bump-version.py)
│   ├── lib/                ← bundled locally, no CDN
│   │   └── xlsx.full.min.js ← SheetJS
│   ├── vendor/pdfmake/0.3.16/ ← pinned local pdfmake runtime + Barlow fonts + licenses
│   ├── shortcut-icon.ico   ← app icon (browser tab favicon + desktop shortcut)
│   ├── icons/              ← local PWA icons (192, 512, maskable, apple-touch, SVG source)
│   ├── screenshots/        ← images used in this README
│   └── tests/              ← optional automated checks
│       └── smoke-test.html
│   ├── tools/              ← development tools
│   │   └── bump-version.py ← auto-bumps the app version after changes
│   ├── scripts/            ← development scripts
│   │   ├── run-smoke.mjs   ← headless smoke-test runner
│   │   ├── run-pwa-test.mjs ← headless offline/update/file:// PWA check
│   │   ├── check-i18n.mjs  ← dictionary parity, catalog + key reference checks
│   │   └── quick-check.mjs ← syntax, ?v refs, manifest, precache + i18n validation
│   ├── data/               ← keep your Excel/JSON exports & imports here
│   └── docs/               ← section guides, localization guide + glossary, notes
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
