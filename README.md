# 💪 Focus — Workout & Fitness Tracker

### 🌐 [Open the Focus web app — Start Tracking](https://focus-fitness.pages.dev/)

**Focus is available online at [focus-fitness.pages.dev](https://focus-fitness.pages.dev/).**
Open the website in your browser and start tracking right away — no install
needed.

[![Offline-ready](https://img.shields.io/badge/offline-ready-brightgreen)](app/docs/PWA-OFFLINE.md)
[![No accounts](https://img.shields.io/badge/accounts-none-blue)](#-privacy--data)
[![No cloud sync](https://img.shields.io/badge/cloud%20sync-none-blue)](#-privacy--data)
[![No tracking](https://img.shields.io/badge/tracking-none-blue)](#-privacy--data)
[![Vanilla JS](https://img.shields.io/badge/built%20with-vanilla%20JS-yellow)](app/docs/ARCHITECTURE.md)
[![GPLv3](https://img.shields.io/badge/license-GPLv3-lightgrey)](LICENSE)

**Your training. Your data. Your device.**

Focus is a private, local-first fitness tracker for your workouts, body
measurements and yearly progress. It has no accounts and no cloud sync: your
records stay in your own browser, on your own device.

Enjoying Focus? [Drop a ⭐ on GitHub](https://github.com/mfundora19/workout-tracker) — it helps the project grow.

## 🖼️ Screenshots

| | |
|---|---|
| ![Dashboard](app/screenshots/dashboard-dark.png) | ![Analytics](app/screenshots/analytics-dark.png) |
| ![Body Progress](app/screenshots/progress-dark.png) | ![My Workouts](app/screenshots/myworkouts-dark.png) |
| ![Data](app/screenshots/data-dark.png) | ![Settings](app/screenshots/settings-dark.png) |
| ![Calendar](app/screenshots/calendar-dark.png) | ![Tools](app/screenshots/tools-dark.png) |

## ✨ Features

- 📊 **Dashboard** — yearly totals, streaks, week/month comparisons, personal
  records, milestones, recent activity and a mini calendar.
- 📅 **Calendar** — year heatmap and month view with day details, planned rest
  and missed-day states, notes, goal markers and a monthly summary.
- 🏋️ **Workout logging** — log one or more workouts per day, each with several
  types (preset or custom), duration, calories and formatted notes. Use
  **Quick add** on the Dashboard or add directly from the Calendar.
- 📋 **Workout planning (My Workouts)** — a 71-exercise starter library,
  reusable workout groups with sets, reps or duration, weight and notes, and
  weekly plans with day nicknames, group/exercise pickers, day copy and
  temporary week tweaks. Search, favorites and archive included.
- 📈 **Analytics & Body Progress** — monthly workout, duration and calorie
  charts, workout-type mix, day-of-week patterns and year-over-year
  comparison. Track any body measurement with trends (1M / 3M / 6M / 1Y),
  projections and body composition estimates.
- 🎯 **Goals & Recovery** — daily calories and duration, weekly workouts, target
  weight, and planned Rest Days with a weekly allowance linked to your weekly
  goal. Rest days keep your streak alive; only a workout resets a missed-day
  run.
- 🧰 **Tools** — BMI and body-fat estimator, TDEE calculator and weight converter.
- ⚙️ **Personalization** — up to 5 local profiles per device, dark / light /
  system mode, six color themes, English and Español, units, week start,
  animations and an optional first-run tour. Built-in content is localized;
  your own notes and custom content stay exactly as you wrote them.
- 💾 **Data & reports** — full JSON backups and restore, My Workouts JSON, Excel
  workbooks, CSV exports, a locally generated PDF annual report, a backup
  reminder and optional storage protection.

## 🚀 Getting started

### 🌐 Use Focus online

Open **[focus-fitness.pages.dev](https://focus-fitness.pages.dev/)** in a
modern browser (Chrome, Edge, Firefox or Safari).

- The first visit needs an internet connection to download the application.
- After that first load, Focus works offline: the service worker caches the
  application files so the app keeps opening without a network.
- Installing Focus as an app (PWA) is optional. It works fully in a normal
  browser tab.

### 💻 Run locally

1. Download or clone this repository (or copy the project folder to a USB
   stick).
2. Double-click **`index.html`** — it opens in your browser.
3. Start training. No server, build step, terminal or install is needed.

The local copy skips the service worker and works offline from the first
launch. Keep in mind that browser storage is separate for each address: the
online version, the local `file://` copy, other domains and other browsers
each have their own data. Use **Data → Export JSON backup** and **Import** to
move records between them.

📖 Technical details: [PWA and offline behavior](app/docs/PWA-OFFLINE.md).

## 🔒 Privacy & Data

- 💾 **Local storage only.** Workouts, measurements, rests, goals and settings
  are stored in your browser's IndexedDB on your device. Focus has no user
  accounts and never syncs personal records to a cloud service.
- 🌐 **Static hosting only.** The website serves the application files (HTML,
  CSS, JavaScript, icons). It is not a database: personal fitness records are
  never uploaded to it, and Focus includes no analytics or telemetry.
- 📱 **Separate storage per browser and device.** Each browser, device and
  address has its own local data, and there is no automatic synchronization
  between them.
- 📥 **Backups are in your hands.** Create JSON backups and restore them when
  needed. Clearing browser storage, or moving to another device without a
  backup, can mean data loss.

## 📚 Documentation

- 📖 [Documentation index](app/docs/README.md) — all guides and references.
- 🏋️ [How workouts work](app/docs/WORKOUTS.md) — logging, Quick add, Calendar,
  Recovery, goals, measurements, Body Progress and Tools.
- 📋 [How My Workouts work](app/docs/MY-WORKOUTS.md) — exercises, groups, weekly
  plans and the starter package.
- 👤 [Local profiles](app/docs/PROFILES.md) — multiple people per device,
  isolation and backups.
- 📲 [PWA and offline behavior](app/docs/PWA-OFFLINE.md) — caching, updates and
  `file://` compatibility.
- 🏗️ [Architecture](app/docs/ARCHITECTURE.md) — code map and boot order.
- 🔀 [Git workflow](app/docs/GIT-WORKFLOW.md) — branches, pull requests and
  releases.

## 📄 Technology & License

Built with vanilla HTML, CSS and JavaScript — no frameworks, no dependencies,
no build step. Export libraries are bundled locally in the repository. Focus
is free software, licensed under the [GNU GPL v3](LICENSE).
