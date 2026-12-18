# Onboarding Tour — Focus

## 1. Overview

- **What:** a short first-time tour (about 1 minute, 8 steps) that introduces
  Dashboard, Body Progress, Calendar, Analytics, My Workouts, Tools, Data
  and Settings, in sidebar order.
- **Why Driver.js:** interactive step-by-step highlights, vanilla JS, no
  runtime dependencies, MIT license, works fully offline when vendored.
- **First visit:** after boot renders the dashboard, `Focus.Onboarding`
  starts the tour once per browser profile, then marks it seen immediately —
  so Skip and Close also prevent it from showing again.
- **Replay:** Settings → Preferences → **Replay App Tour** starts the tour
  any time, as often as wanted, without touching data or prefs.
- **My Workouts stop:** tells the user they can go to Data and delete all
  workouts to leave it like new.

## 2. Architecture

| Piece | Path |
|---|---|
| Driver.js JS (pinned 1.14.0) | `app/vendor/driver.js/driver.js.iife.js` (47,077 bytes) |
| Driver.js CSS | `app/vendor/driver.js/driver.css` (7,539 bytes) |
| Driver.js license (MIT, Kamran Ahmed) | `app/vendor/driver.js/LICENSE` (1,067 bytes) |
| Tour logic (steps + storage + start) | `app/js/onboarding.js` |
| Tour styling (tokens only) | `app/css/onboarding.css` (imported in `app/css/app.css`) |
| Wiring | `index.html` (vendor `<link>` + `<script>` tags), `app/js/app.js` (`replay-tour` case + boot hook) |
| Replay button | `app/js/ui/views/settings.js` (Preferences tab) |
| Seen flag | existing settings object: `Focus.Store.setSetting("onboardingSeen", true)` — no migration, no new keys |

Boot flow: `boot()` → `showView(...)` → 600 ms `setTimeout` →
`Focus.Onboarding.maybeAutoStart()`. The delay lets the dashboard render
first. If Driver.js fails to load, `driverFactory()` returns null and the
app works normally without a tour.

All tour targets are visible from the dashboard (sidebar nav buttons and
`#dashGrid`), so the tour never highlights hidden sections. Step copy never
says "Focus" and never repeats the highlighted section's name in its own
text — the highlight already shows which section it is.

## 3. Updating the tour

- **Add a step:** append `{ element, title, text }` (plus optional
  `fallback`) to `buildSteps()` in `app/js/onboarding.js`. Use a stable
  selector (ID or `.nav-item[data-view="..."]`), visible from the dashboard.
- **Remove a step:** delete its entry from `buildSteps()`.
- **Change a description:** edit the corresponding localized key(s) in all
  enabled dictionaries. Keep it to 1–2 short sentences, plain language, no
  technical internals, no "Focus", and never repeat the highlighted
  section's name in its own text.
- **Change a target selector:** edit `element` (and `fallback` if set).
  Prefer IDs; never use styling-only classes or element positions.
- **Layout changed:** update the affected `element` selector, reload, and
  run the first-visit test below.
- **New app section:** add a step only if the section is real and finished;
  otherwise omit it or describe exactly what works today.
- **Removed feature:** delete its step in the same commit that removes the
  feature.

## 4. Updating Driver.js

- **Pinned version:** 1.14.0. Official source: https://driverjs.com,
  GitHub: https://github.com/kamranahmedse/driver.js (new: `nilbuild/driver.js`).
  License: MIT (`app/vendor/driver.js/LICENSE`).
- **Update steps:**
  1. Download `driver.js.iife.js` + `driver.css` for the new pinned version
     from `https://cdn.jsdelivr.net/npm/driver.js@<version>/dist/`.
  2. Replace the two files in `app/vendor/driver.js/`; keep the directory.
  3. Refresh `LICENSE` from the repo's `license` file if it changed.
  4. Update the version + byte sizes in this README and in `index.html`
     cache-busters if needed.
  5. Reload the app offline (no network) and run the tour end-to-end.
- Never introduce npm, a build step, or a CDN `<script>` for Driver.js.

## 5. Persistence and testing

- **Key:** `onboardingSeen` (boolean) inside the existing settings record.
- **Marked seen:** as soon as the tour starts (`startTour`), and again on
  destroy — Finish, Skip and Close all count. Never before the tour can start.
- **Manual replay:** `startTour({ manual: true })`; keeps the flag true and
  never clears data. Overlapping runs are guarded (`isActive`/`destroy`).
- **First-visit test:** fresh browser profile (or clear site data) → open
  `index.html` → tour appears after ~1 s → Skip → reload → no tour.
- **Finish test:** fresh profile → Next through all steps → Finish → reload → no tour.
- **Replay test:** Settings → Preferences → Replay App Tour → tour starts →
  works repeatedly, data untouched.
- **Safe testing:** use a throwaway browser profile. Never clear the real
  profile's storage — that would delete real workouts.

## 6. Maintenance rule

**Whenever a new app section, major feature, or significant navigation
change is introduced, review this tour and update its steps, selectors and
descriptions.** Read this README before modifying the onboarding.

Tour titles, body copy and Driver.js button labels come from the localization
engine (English and Spanish dictionaries); changing visible tour copy means
updating both languages and running `check-i18n.mjs`. See
`app/docs/LOCALIZATION.md`.
