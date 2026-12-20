# 💪 Focus — Workout & Fitness Tracker

![100% offline](https://img.shields.io/badge/offline-100%25-brightgreen)
![No accounts](https://img.shields.io/badge/accounts-none-blue)
![No cloud](https://img.shields.io/badge/cloud-none-blue)
![Vanilla JS](https://img.shields.io/badge/built_with-vanilla_JS-yellow)
![GPLv3](https://img.shields.io/badge/license-GPLv3-lightgrey)

> **Your training. Your data. Your device.**
>
> Focus is a private, local-first fitness companion that tracks your workouts,
> calories, body measurements and yearly progress — all on your own computer,
> with no accounts, no cloud and no internet needed.

**No installation. No accounts. No tracking.** Open `index.html` in your browser and start training. 🔥

⭐ If Focus keeps your training private, local, and fully yours, [drop a star on GitHub ⭐](https://github.com/mfundora19/workout-tracker) to support a local-first project built on no accounts, no clouds, and no tracking — just you, your data, and a little community love! 💪✨

- ✨ [Features](#-features)
- 🚀 [Getting started](#-getting-started)
- 📖 [How workouts work](#-how-workouts-work)
- 💪 [How My Workouts work](#-how-my-workouts-work)
- 💾 [Data & backups](#-data--backups)
- 🔒 [Privacy](#-privacy)
- 📚 [Documentation](app/docs/README.md)

## Screenshots

| | |
|---|---|
| ![Dashboard](app/screenshots/dashboard-dark.png) | ![Analytics](app/screenshots/analytics-dark.png) |
| ![Body Progress](app/screenshots/progress-dark.png) | ![My Workouts](app/screenshots/myworkouts-dark.png) |
| ![Data](app/screenshots/data-dark.png) | ![Settings](app/screenshots/settings-dark.png) |
| ![Calendar](app/screenshots/calendar-dark.png) | ![Tools](app/screenshots/tools-dark.png) |

## ✨ Features

- 📊 **Dashboard** — your year at a glance: totals, streaks, this week vs last week, this month vs last month, personal records, annual milestones, goals, body measurements, recent activity and a mini calendar.
- ⚡ **Quick add** — log a workout, a planned rest day or one or more measurements (stack rows on the same date) straight from the Dashboard.
- 📅 **Calendar** — year heatmap and month view with a day panel, planned rest and missed-day states, formatted notes and day notes, goal markers, best training day and a monthly summary card.
- 📏 **Body Progress** — any measurement, any frequency, with trend charts (1M / 3M / 6M / 1Y), projections, insights, body composition (BMI, estimated body fat, lean/fat mass, waist-to-height) and full reading history.
- 📈 **Analytics** — monthly workouts, duration and calories, averages, day-of-week mix, workout types, Active / Rest / Missed chart, daily goal hit rates and year-over-year comparison for any two years.
- 💪 **My Workouts** — a 71-exercise starter library, reusable workout groups with sets, reps or duration, weight and notes, favorites and archive, and weekly plans with expandable days, day nicknames, pickers, day copy and temporary week tweaks.
- 🛌 **Weekly Recovery** — planned rest days with a weekly allowance (0–6) linked to your weekly workouts goal, derived missed days and a missed-days streak that only a workout resets.
- 🎯 **Goals** — daily calories, daily duration, weekly workouts (linked to rest days: 5 workout days = 2 rest days) and target weight.
- 🧰 **Tools** — BMI + body-fat estimator, TDEE calculator (Mifflin-St Jeor) and weight converter.
- 📝 **Rich notes** — `**bold**`, `*italic*` and `==highlight==` in exercise, group, plan and calendar notes; formatting renders automatically everywhere notes appear.
- ⚙️ **Settings** — dark / light / system mode, six color themes, animations, week start, units, profile, goals, recovery, reminders, storage protection, about and tour replay.
- 🌐 **English & Español** — switch in **Settings → Profile**. Changes apply immediately, persist offline and never change your data, notes, units or calculations. Built-in exercises and workouts are localized; custom content stays as you wrote it.
- 💾 **Data & Backup** — full JSON backups, My Workouts JSON, Excel workbook, PDF annual report, CSV exports, safe imports and backup status.

## 🚀 Getting started

### Local copy (`file://`) — available now

1. Put the folder anywhere you like (laptop, desktop, USB stick).
2. Double-click **`index.html`** — it opens in Chrome, Edge, Firefox or Safari.
3. Start training. No server, build step, terminal or install needed.

The local copy skips Service Worker registration and works fully offline. Your
records stay in this browser's IndexedDB on this device.

### Hosted HTTPS web app — planned for the future

A hosted HTTPS version is **not available yet**; no public site is deployed.
The codebase already includes the optional offline/PWA layer, and it is tested
on localhost, but hosted HTTPS remains future work.

When it ships, it will be a second optional way to use the same codebase: open
an HTTPS address in a modern browser, use it as a website or install it as an
app, and keep working offline after the first visit. Updates will wait for
**Reload** and never touch saved records.

> 💡 Each address and browser has separate IndexedDB storage: the local
> `file://` copy, a future HTTPS domain and another browser/device do not sync
> automatically. To move data, use **Data → Export JSON backup** and **Import**
> on the other side.
>
> 📖 Technical details: [`app/docs/PWA-OFFLINE.md`](app/docs/PWA-OFFLINE.md).
> Localization architecture, adding a language and the Spanish glossary:
> [`app/docs/LOCALIZATION.md`](app/docs/LOCALIZATION.md).

## 📖 How workouts work

- **Multiple workouts per day** are allowed. **A workout can have several types** (for example **Back + Biceps**); each type gets its own colored badge and Analytics counts it separately. Preset types cover Back, Chest, Legs, Biceps, Triceps, Shoulders, Forearms, Abs, Walk, Bike, Cardio, HIIT and Other, plus **custom types** with an emoji you choose.
- **Only date + type are required.** Duration, calories and notes are optional. A **workout day** is a day with at least one workout; the **current streak** counts consecutive workout days ending today (or yesterday if today has none yet).
- Use **⚡ Quick add** on the Dashboard (Workout, Rest or Measurement — measurements support several rows on one date), **+ Add Workout** anywhere, or click a day in the Calendar.
- **Planned Rest Days** pause training without breaking consistency. Only a workout resets a missed-day run; a Rest Day never hides one. The weekly rest-day allowance is linked to your **Weekly workouts** goal: 5 weekly workouts = 2 rest days, and changing the allowance updates the goal.
- Notes accept `**bold**`, `*italic*` and `==highlight==` and display with that formatting in every view and table. Notes are always yours and are never translated.

📖 **Full guide:** [`app/docs/WORKOUTS.md`](app/docs/WORKOUTS.md) — workout
types, streaks, Quick add, Calendar, Weekly Recovery, goals, measurements,
Body Progress, BMI and body fat, Tools, yearly views and comparisons.

## 💪 How My Workouts work

- **Three tabs:** **Daily Plans** (weekly plan templates), **Workout Groups** (reusable exercise combinations) and **Exercises** (your library).
- **Starter package:** a fresh install ships with **71 curated exercises**, **9 starter workout groups** and the default weekly plan **Workouts**. It is seeded once; user edits are never overwritten, and deleted starter content never returns.
- **Workout plans** are seven-day templates with expandable day cards. Give any day a short nickname (for example **Backday**) that shows in the day header next to the chevron, to the right of the **Today** badge on the current weekday. Tap the nickname to edit or remove it. Add groups or standalone exercises with pickers, customize group copies per plan, and move, copy, clear or mark days as planned rest. Changes are permanent by default, or temporary for the current week only.
- **Workout groups** store their own sets, reps or duration, weight (kg/lb) and per-exercise notes. Exercises, groups and plans support search, filters, favorites, archive and rich notes.

📖 **Full guide:** [`app/docs/MY-WORKOUTS.md`](app/docs/MY-WORKOUTS.md) — every
tab, the starter package, pickers, scope rules, storage, backup behavior and
constraints.

## 💾 Data & backups

Everything lives in your browser's **IndexedDB** — a real local database on
this device. Every change saves automatically and nothing is ever sent
anywhere, online or offline. Keep the folder/address stable: browser storage
is separate for `file://` vs HTTPS, different domains and different browser
profiles, so export a backup before moving or clearing browser data.

- 📦 **Backup:** Data → Export JSON backup. This restores *everything*.
- 📥 **Restore:** Data → Import → Restore JSON backup. Accepts a full JSON backup or a My Workouts JSON file and restores the matching data. Imports only add or update — they never delete.
- 📊 **Excel workbook** opens cleanly in Google Sheets and re-imports exactly. Human sheet names, headers and CSV headers follow the selected language; `_AppData` and import round-trips keep canonical internal values.
- 📄 **PDF annual report** with charts, comparisons and key takeaways, built locally. Report text follows the selected language; filenames stay stable.
- ⏰ A friendly **backup reminder** nudges you when your last backup goes stale (only after you have logged data).
- 🗂️ **Advanced:** **Delete all local data** (keeps My Workouts unless you tick *Also delete My Workouts*; tick *Also delete my profile* to delete only the current profile and all of its data while other profiles stay intact, then type `eliminar` to confirm) or **Delete all workout configuration**.
- 🧾 **Fresh installs start empty.** Focus ships with no personal workout or body-measurement records. Data enters only through your own entries or an explicit import of a backup you choose; deleting a profile or local data removes the profile's records and migration leftovers.
- 🛡️ **Import safety:** JSON and Excel imports are checked for file type, size (up to 10 MB), structure and a 20,000-record limit before anything is applied; existing backups remain restorable.

<details>
<summary><b>PDF report — what’s inside</b></summary>

A locally generated annual performance report built with the bundled
pdfmake runtime. It follows your active app color theme and light/dark
mode (including the theme background) and uses the bundled Barlow typeface:
designed cover, contents with PDF bookmarks, executive overview, training
performance, monthly charts and table, consistency heatmap and patterns,
normalized body-progress trends and estimates, equivalent-period year-over-year
comparison when available, evidence-based insights, an optional chronological
workout log (personal notes are never included), and a methodology/data-quality
section. Every statement is backed by your data; missing values are never
treated as zero.

See [`app/js/pdf/README.md`](app/js/pdf/README.md) for the architecture and
maintenance guide.

</details>

## 🔒 Privacy

**Focus never sends data anywhere.** No accounts, analytics, telemetry or
external requests — the entire app (including the Excel and PDF libraries and
every chart) is bundled in this folder. The local copy needs no network at all.
The future hosted HTTPS version would download these same static files from
your host and cache them for offline use; personal records stay in your
browser's IndexedDB and are never uploaded.

## 📚 Documentation

- [`app/docs/README.md`](app/docs/README.md) — index of all guides and references.
- [`app/docs/WORKOUTS.md`](app/docs/WORKOUTS.md) — how workouts, Calendar, Recovery, goals, measurements and Tools work.
- [`app/docs/MY-WORKOUTS.md`](app/docs/MY-WORKOUTS.md) — how My Workouts works.
- [`app/docs/PROFILES.md`](app/docs/PROFILES.md) — local profiles: up to 5 people per device, migration, isolation and backups.
- [`app/docs/ARCHITECTURE.md`](app/docs/ARCHITECTURE.md) — code map, boot order, rendering rules and checks.

---

<details>
<summary><b>Data model, checks and project layout</b></summary>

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
human sheets clean and moves internal fields (IDs, timestamps, schema version)
into the unlocalized `_AppData` sheet, so export → import round-trips are exact
(verified by the automated smoke test). Imports accept both English and Spanish
human sheets. See [`app/docs/EXPORT-GUIDELINES.md`](app/docs/EXPORT-GUIDELINES.md)
for the full export contract.

### Checks

```bash
"$FREEBUFF_BUN" app/scripts/quick-check.mjs    # syntax, ?v refs, precache, i18n
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs      # full browser smoke suite
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs   # offline/PWA + file:// check
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs     # localization completeness
```

The smoke suite also lives at `app/tests/smoke-test.html` — open it in a
browser to see pass/fail for dozens of core logic, UI, export and
localization checks. Exports and imports live in the **`app/data/`** folder —
see [`app/data/README.md`](app/data/README.md). Keep personal backups out of
Git; the repository ignores backup files in `app/data/` and root `data/`.

### Project layout

```text
.
├── index.html                    ← open this
├── manifest.webmanifest          ← future PWA manifest (relative paths, local icons)
├── sw.js                         ← offline app-shell cache (localhost/HTTPS only)
├── README.md · LICENSE
└── app/
    ├── css/                      ← layered styles; app.css is the @import manifest
    │   ├── app.css
    │   └── tokens / base / controls / components / … .css
    ├── data/                     ← local export and import files (README here)
    ├── docs/                     ← documentation (index: docs/README.md)
    │   ├── WORKOUTS.md           ← How workouts work
    │   ├── MY-WORKOUTS.md        ← How My Workouts work
    │   ├── ARCHITECTURE.md · EXPORT-GUIDELINES.md · LOCALIZATION.md · PWA-OFFLINE.md
    │   ├── RECOVERY-SYSTEM.md · TDEE-CALCULATOR.md · THEMES.md · ONBOARDING.md
    │   ├── PDF-REPORT-AUDIT.md
    │   └── planning/             ← saved proposals, not implemented
    ├── icons/                    ← local app icons (192, 512, maskable, apple-touch, SVG)
    │   └── avatars/              ← 10 built-in profile avatar SVG illustrations (precached)
    ├── js/
    │   ├── app.js                ← bootstrap and wiring
    │   ├── charts.js             ← SVG charts (zero dependencies)
    │   ├── stats.js · store.js · excel.js · pdf.js
    │   ├── i18n/                 ← engine, catalog resolver, en/ and es/ dictionaries
    │   ├── myWorkouts/           ← domain (dateUtils, validation, models, service) + exercise-library.js
    │   ├── pdf/                  ← PDF report modules and module README
    │   ├── ui/                   ← core, shared/, views/
    │   ├── version.js            ← app version (managed by app/tools/bump-version.py)
    │   ├── onboarding.js · pwa.js · ui.js
    │   ├── insightsEngine.js · progressEngine.js · recoveryEngine.js · tdeeEngine.js
    ├── lib/                      ← bundled SheetJS (xlsx.full.min.js)
    ├── screenshots/              ← images used in this README
    ├── scripts/                  ← quick-check, smoke runner, PWA test, i18n check
    ├── tests/                    ← smoke-test.html
    ├── tools/                    ← bump-version.py
    └── vendor/                   ← pdfmake 0.3.16 (fonts, licenses) and tour assets
```

Architecture details, script load order and namespace map:
[`app/docs/ARCHITECTURE.md`](app/docs/ARCHITECTURE.md).

</details>

## Version bumping

Settings → About shows the app version (`app/js/version.js`). Bump the version
when the change deserves it: **minor** for features or noticeable changes,
**patch** for small fixes, and **major** only by hand for an important feature
or a new deploy. Do not bump for trivial edits such as a color tweak or README
wording.

```bash
python app/tools/bump-version.py
```

The script fingerprints the source files, compares them with the last run and
classifies the combined change itself — **minor** for any bigger change
(a feature, a noticeable change, a rework), **patch** for a small touch-up —
then updates `app/js/version.js` and prints what it found. Automatic bumps
never go above minor. A **major** bump is only done by hand, for an important
feature or a new deploy:

```bash
python app/tools/bump-version.py --major
```

The **patch** digit never passes 100; at that ceiling the next bump rolls
into a minor.
