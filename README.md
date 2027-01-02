# 💪 Focus — Workout & Fitness Tracker

<p align="center">
  <a href="https://focus-fitness.pages.dev/"><strong>🌐 Try Focus online</strong></a><br>
  <sub>Open Focus in your browser and start tracking in seconds.</sub>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/offline-ready-brightgreen" alt="Offline ready">
  <img src="https://img.shields.io/badge/accounts-none-blue" alt="No accounts">
  <img src="https://img.shields.io/badge/cloud%20sync-none-blue" alt="No cloud sync">
  <img src="https://img.shields.io/badge/tracking-none-blue" alt="No tracking">
  <img src="https://img.shields.io/badge/built_with-vanilla%20JS-yellow" alt="Vanilla JavaScript">
  <img src="https://img.shields.io/badge/license-GPLv3-lightgrey" alt="GPL v3">
</p>

**Your training. Your data. Your device.**

Focus is a private, local-first fitness tracker designed to help you manage workouts, training plans, body measurements and fitness progress. Your personal records stay in your browser, on your device — not in a Focus account or cloud database.

⭐ **Enjoying Focus? Leave the project a star on GitHub — it helps more people discover it!**

## 🖼️ Screenshots

*All screenshots use synthetic demonstration data for illustrative purposes.*

| | |
|---|---|
| ![Dashboard](app/screenshots/dashboard-dark.png) | ![Analytics](app/screenshots/analytics-dark.png) |
| ![Body Progress](app/screenshots/progress-dark.png) | ![My Workouts](app/screenshots/myworkouts-dark.png) |
| ![Data](app/screenshots/data-dark.png) | ![Settings](app/screenshots/settings-dark.png) |
| ![Calendar](app/screenshots/calendar-dark.png) | ![Tools](app/screenshots/tools-dark.png) |

## ✨ Features

- 📊 **Dashboard & Calendar** — activity overview, yearly statistics, streaks, personal records, calendar and activity heatmap.
- 🏋️ **Workouts & Planning** — workout logging, exercise library, reusable workout groups and customizable weekly training plans.
- 📈 **Analytics & Body Progress** — training trends, monthly and yearly comparisons, body measurements and progress estimates.
- 🎯 **Goals & Recovery** — daily and weekly targets, weight goals and planned rest days.
- 🧰 **Fitness Tools** — BMI and body-fat estimates, TDEE calculator and weight converter.
- ⚙️ **Personalization** — up to five local profiles, dark/light themes, six color palettes, English and Spanish, and customizable settings.
- 💾 **Data & Reports** — JSON backups and restoration, Excel workbooks, CSV exports and locally generated annual PDF reports.

## 🚀 Getting Started

### 🌐 Use Focus online

Use the **Try Focus online** link at the top of this README.

The first visit requires an internet connection. Once the application has successfully cached its resources, Focus can reopen and work offline. Installing it as a PWA is optional.

### 💻 Run locally

1. Download or clone this repository.
2. Open **`index.html`** in a compatible browser.
3. Start tracking — no server, build step or installation required.

The local copy works offline from the first launch. Browser storage is separate between the hosted application, local copies, browsers and devices. Use JSON backup and import to move your records between them.

## 🔒 Privacy & Data

- 💾 **Stored locally.** Workouts, measurements, goals and settings are saved in your browser's IndexedDB on your device.
- ☁️ **No cloud sync.** Focus does not require accounts, upload personal records or synchronize your data to a remote database.
- 🌐 **Static hosting.** The hosted website delivers application files only. It is not a database for your personal fitness records.
- 📱 **Your data, your environments.** Each browser, device and application address has separate local storage. There is no automatic synchronization.
- 📥 **Your backups matter.** Export a JSON backup to protect or transfer your data. Clearing browser storage without a backup can result in data loss.
- 🔒 **No in-app tracking.** Focus includes no analytics or telemetry.

## 📚 Documentation

- 📖 [Documentation index](app/docs/README.md) — guides and references.
- 🏋️ [How workouts work](app/docs/WORKOUTS.md) — workout logging, calendar, goals, recovery and tools.
- 📋 [My Workouts guide](app/docs/MY-WORKOUTS.md) — exercises, groups and weekly plans.
- 👤 [Local profiles](app/docs/PROFILES.md) — profile management and data isolation.
- 📲 [PWA & offline behavior](app/docs/PWA-OFFLINE.md) — caching, updates and offline functionality.
- 🏗️ [Architecture](app/docs/ARCHITECTURE.md) — application structure and technical overview.
- 🔀 [Git workflow](app/docs/GIT-WORKFLOW.md) — branches, pull requests and releases.

---

<p align="center">
  Built with ❤️ using vanilla HTML, CSS and JavaScript.<br>
  Licensed under the <a href="LICENSE">GNU General Public License v3.0</a>.
</p>
