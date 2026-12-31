# Onboarding Tour — Focus

## 1. Overview

Focus has a section-by-section interactive tour built on a local copy of
Driver.js 1.14.0. It runs after the app has booted and the first profile is
ready, and introduces the real features inside each application section.

- **Structure:** welcome → 8 application sections (2–3 highlights each) →
  completion (26 stops with normal data).
- **Navigation:** the tour opens each section with `App.showView(view,
  { forTour: true })`, switches tabs through the real `Focus.UI.state`, and
  waits for the app to render before highlighting a real target.
- **Skip / close / finish:** users can leave at any time. Skip (`Skip tour` /
  `Saltar el tour`) is a visible footer button on every step except the
  completion step; ×, Escape, overlay click and the final Finish button also
  end the tour.
- **Restore:** the original view, active tab/UI state and focus are restored
  on every exit path. The saved `lastView` and URL hash are never overwritten
  by tour navigation.
- **Seen state:** `onboardingSeen` lives in the active profile's existing
  settings record. It is marked true when the tour starts and on destroy, so
  Skip, Close and Finish all prevent auto-start on later loads. Manual replay
  does not reset data, preferences or the seen flag.
- **Offline / `file://`:** Driver.js and its stylesheet stay local in
  `app/vendor/driver.js/` and are lazily loaded only when the tour starts.
  Profiles that already saw the tour never fetch or parse Driver.js.
- **Profile setup wizard:** `openProfileSetup` is a separate onboarding flow
  and is untouched by the tour. Creating a profile from Settings activates it,
  opens the optional setup steps (About, Goals, Rest days, Review) and reloads
  on Finish; because new profiles start with `onboardingSeen = false`, the
  tour auto-starts on that first load and its Skip/Close/Finish flows mark it
  as seen.

## 2. Included sections and highlights

All eight current views are included. Goals and Food/Challenges are not
separate views in the current app (goals live inside Settings and the
dashboard/onboarding data model), so they are not given separate stops. Data
deletion is intentionally not taught in the tour.

| Section | View | Highlights | Stable targets | Why |
|---|---|---|---|---|
| Welcome | — | 1 step | centered (no target) | Explains the tour and that it can be skipped |
| Dashboard | `dashboard` | Quick Add; Records & milestones; Year at a glance | `[data-tour-target="dash-quick-add"]`, `[data-tour-target="dash-records"]`, `[data-tour-target="dash-stats"]` | Core entry point: logging, records and annual stats |
| Body Progress | `progress` | Measurements; Body composition; History | `#progressHead`, `#progressCompCard`, `#progressTable` | Adding readings and understanding indicators/history |
| Calendar | `calendar` | Year & month views; Calendar legend; Training calendar | `#calModeSeg`, `#calLegend`, `#calendarBody` | Finding days and reading intensity/rest/missed states |
| Analytics | `analytics` | Monthly charts; Workout types; Training days | `#acMonthly`, `#acTypeBars`, `#acDayOfWeek` | Where trends and breakdowns live |
| My Workouts | `myworkouts` | Plans, groups & exercises; Weekly plans; Plan your days | `[data-tour-target="mw-tabs"]`, `#mwPlanPicker`, `[data-tour-target="mw-day"]` | Reusable training plans and daily planning |
| Tools | `tools` | BMI & body fat; TDEE calculator; Weight converter | `[data-tour-target="tools-bmi"]`, `[data-tour-target="tools-tdee"]`, `[data-tour-target="tools-conv"]` | The three available calculators/converters (tab switches are real) |
| Data | `data` | Your data & backup status; Export backups; Restore a backup | `[data-tour-target="data-overview"]`, `[data-tour-target="data-export"]`, `[data-tour-target="data-import"]` | Backups and safe import preview; no destructive deletion stop |
| Settings | `settings` | Settings tabs; Preferences & replay; Reminders | `[data-tour-target="settings-tabs"]`, `[data-tour-target="settings-preferences"]`, `[data-tour-target="settings-notifications"]` | Profile/preferences/reminder controls and manual replay |
| Completion | — | 1 step | centered (no target) | Ends the tour and points to Settings › Preferences |

Targets use IDs or explicit `data-tour-target` attributes added to the view
markup. They are not based on DOM order, styling classes or deep nesting.

Note: the Calendar stops use the real year mode (`calMode = "year"`); Tools
uses the real `toolsTab` (`bmi`, `tdee`, `conv`); Settings uses real
`settingsTab` (`profile`, `preferences`, `notifications`); My Workouts uses
the real `mwTab` (`daily`). The preflight switches these tabs and restores the
user's previous selection afterwards.

## 3. Architecture

| Piece | Path |
|---|---|
| Driver.js JS (pinned 1.14.0) | `app/vendor/driver.js/driver.js.iife.js` (47,077 bytes) |
| Driver.js CSS | `app/vendor/driver.js/driver.css` (7,539 bytes) |
| Driver.js license (MIT, Kamran Ahmed) | `app/vendor/driver.js/LICENSE` (1,067 bytes) |
| Tour definition, preflight, orchestration, lifecycle | `app/js/onboarding.js` |
| Tour styling (tokens only) | `app/css/onboarding.css` (imported in `app/css/app.css`) |
| View navigation hook | `app/js/app.js` (`showView(name, { forTour: true })`, `App.showView`, `App.renderCurrent`) |
| Replay button | `app/js/ui/views/settings.js` (Preferences tab, `[data-action="replay-tour"]`) |
| Localization | `app/js/i18n/en/shell.js`, `app/js/i18n/es/shell.js` (`shell.onboarding.*`) |
| Targeted markup | `data-tour-target` attributes in `dashboard.js`, `myworkouts.js`, `tools.js`, `data.js`, `settings.js` |
| Tests | `app/tests/smoke-test.html`, `app/scripts/run-pwa-test.mjs` |
| Seen flag | existing settings property `onboardingSeen` (no migration, no new keys) |

### Boot and auto-start

`boot()` renders the current view, then after 600 ms calls
`Focus.Onboarding.maybeAutoStart()`. `maybeAutoStart()` is a no-op when
`onboardingSeen` is true, when a tour is already active/loading, or when
Driver.js cannot load. It never blocks app startup and never throws.

The tour loads `driver.css` and `driver.js.iife.js` on demand from the local
vendor folder, so profiles that skip or already completed the tour never pay
for those resources. Both files are in the service worker precache for
offline use.

### Navigation and orchestration

`STEP_SPECS` in `app/js/onboarding.js` is the single source of truth: each
stop has an `id`, `section`, optional `view`/`tab`/`mode`, one or more stable
`targets`, and localized title/text keys.

1. `runTour()` captures a snapshot of the current view, focus and relevant
   UI state (`settingsTab`, `toolsTab`, `mwTab`, `mwPlanId`, `calMode`,
   `calMonth`, `calDay`, `progType`, `progHorizon`, `anaA`, `anaB`, `qaMode`,
   `dashEnter`).
2. **Preflight:** for each section stop it calls `prepareStep(def)`, which
   opens the real view via `App.showView(view, { forTour: true })` and sets
   the real tab/mode state (re-rendering with `App.renderCurrent()` when the
   view is already open). It then checks that a target is connected and has
   measurable client rects (`pickTarget`). Only steps with a valid visible
   target are kept; missing features are skipped safely without crashing or
   leaving an overlay over a hidden element. A section with no valid steps is
   skipped automatically.
3. The original view/UI state is restored immediately after preflight.
4. A single Driver.js instance is created with `STEP_SPECS` translated to
   Driver steps. Welcome and completion have no `element` so Driver centers
   their popover.
5. `onNextClick` / `onPrevClick` are custom handlers (Driver.js does not
   auto-advance when these callbacks are defined): they prepare the target
   section before calling `moveNext()` / `movePrevious()`, and call
   `destroy()` on Finish. On the completion step the original view is
   restored before the popover appears; going Back re-opens the previous
   section.
6. `onPopoverRender` updates the progress text and injects/updates the real
   Skip button in the popover footer. `onDestroyed` marks
   `onboardingSeen = true`, restores the original view if it had not been
   restored yet, and restores focus (original control, or the active visible
   nav item as a safe fallback: `.bottom-nav-item` on mobile/tablet, otherwise
   `.nav-item`).

`showView(name, { forTour: true })` skips three side effects during tour
navigation: it does not write the URL hash, does not persist `lastView`, and
does not trigger the daily backup reminder. No view is faked by DOM
manipulation; all rendering goes through the normal app path.

### Driver.js APIs used (verified against the vendored 1.14.0 bundle)

Config: `animate`, `smoothScroll`, `scrollIntoView: { block: "center", inline: "nearest" }` (centers targets between the fixed top app bar and bottom navigation), `allowClose`, `allowKeyboardControl`,
`overlayClickBehavior: "close"`, `overlayColor`, `overlayOpacity`,
`stagePadding`, `stageRadius`, `showProgress`, `showButtons`, `popoverClass`,
`progressText`, `nextBtnText`, `prevBtnText`, `doneBtnText`, `closeBtnLabel`,
`disableActiveInteraction`, `skipMissingElement`, `onNextClick`,
`onPrevClick`, `onPopoverRender`, `onDestroyed`.

API: `setSteps`, `drive`, `moveNext`, `movePrevious`, `isLastStep`,
`getActiveIndex`, `isActive`, `destroy`.

The vendor uses `driver-active-element` / `driver-active-element-raised` for
the highlighted target, a single `.driver-overlay` SVG with a hole, and
`driver-popover-*` classes for the popover. Driver's own event filter in the
popover ignores clicks on controls that are not its next/prev/close buttons,
which lets the injected Skip button work normally.

### Progress calculation

Progress uses only the valid steps kept by preflight:

- Welcome and completion: `{current} of {total}` (localized keys
  `shell.onboarding.stepCounter`).
- Section steps: `<section title> · {current} of {total}` (localized key
  `shell.onboarding.sectionCounter`; section title comes from
  `view.<view>.title`).

Driver's `progressText` option uses `shell.onboarding.progress`
(`{{current}} of {{total}}`) as initial text, and `onPopoverRender` overwrites
it with the localized section-aware text. Totals never include skipped stops.

### Skip, Close, Finish and Escape

- **Skip tour:** a real button `.focus-tour-skip-btn` is added to the Driver
  popover footer on every step except completion. Clicking it calls
  `stopTour()` → `destroy()`, removing overlay/popover, marking seen,
  restoring the original view/state and focus. It is localized
  (`shell.onboarding.skip` / `skipAria`) and remains visible on small screens
  on its own footer row.
- **Close (×), overlay click, Escape:** Driver is configured with
  `allowClose: true` and `overlayClickBehavior: "close"`; keyboard control is
  enabled and the vendor handles Escape on keyup. All paths trigger
  `onDestroyed`, which runs the same seen mark and restore logic.
- **Finish:** on the last step the Next button becomes Finish
  (`shell.onboarding.done`); the custom next handler sees `isLastStep()` and
  calls `destroy()`.
- **Previous/Next:** Previous is disabled on the welcome step (Driver button
  state); Next steps forward through every valid stop.

### Manual replay

Settings → Preferences → **Replay App Tour** / **Repetir el tour de la app**
calls `Focus.Onboarding.startTour()` (the same path used by auto-start).
`startTour()` checks for an active instance first and refuses to create a
second Driver instance; it returns the in-flight loading promise if Driver.js
is still loading. Replay works with `onboardingSeen === true`, never clears
data or preferences, and restores whichever view/tab the user was on when the
tour ends. The original replay button receives focus again when possible.

### Multiple profiles

`onboardingSeen` is stored inside each profile's existing settings object.
The first profile created by the setup wizard starts with `false`; additional
profiles created from Settings keep the existing `true` default. Switching
profiles does not corrupt or share the flag. As before, auto-start runs on
boot only; it never starts unexpectedly during a profile switch.

## 4. Styling and accessibility

`app/css/onboarding.css` only overrides Driver.js vendor styles using Focus
tokens:

- Surface/text/border/radius/shadow for the popover and arrow.
- `--accent`, `--accent-2`, `--accent-contrast`, `--accent-shadow` for Next,
  the focus ring and the highlighted-target ring.
- `color-mix` fallback around `--accent` for the highlight glow.
- Works in light and dark modes and every color theme because no palette is
  hardcoded.
- No background is placed on `.driver-overlay`; Driver's SVG hole stays clear.
- Responsive width `min(360px, calc(100vw - 40px))`, and
  `calc(100vw - 24px)` below 520px; footer wraps, progress/section text uses
  `overflow-wrap: anywhere`, Skip has its own row.
- Touch targets: buttons are at least 36px tall, 44px on coarse pointers;
  close button gets a 40px hit area on coarse pointers.
- Visible `:focus-visible` outlines on Next/Back/Close/Skip use `--accent`.
- `prefers-reduced-motion: reduce` disables animations/transitions and
  `animate` is set to false when the user prefers reduced motion.

## 5. Localization

All visible tour strings live in `shell.onboarding.*` in both dictionaries
(`app/js/i18n/en/shell.js` and `app/js/i18n/es/shell.js`). English fallbacks
are kept in `onboarding.js` only as safety nets for boot before dictionaries
load. Keys cover:

- buttons: `next`, `prev`, `done`, `close`, `skip`, `skipAria`;
- progress: `progress` (Driver initial), `stepCounter`, `sectionCounter`;
- welcome/completion: `welcome.title`, `welcome.text`, `done.title`,
  `done.text`;
- each stop: `steps.<id>.title` and `steps.<id>.text`.

The old `shell.onboarding.steps.<section>.text` keys were replaced. When
adding or changing copy, update both `en` and `es` with matching keys and
placeholders, then run:

```bash
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
```

## 6. Updating the tour

### Add a feature highlight

1. Ensure the target is stable and visible in the real section. Prefer an
   existing ID. If none exists, add `data-tour-target="<section>-<feature>"`
   to the element in the relevant view module.
2. Add an entry to `STEP_SPECS` in `app/js/onboarding.js` in the right
   section/order:
   ```js
   {
     id: "settings-goals",
     section: "settings", view: "settings", tab: "goals",
     targets: ['[data-tour-target="settings-goals"]'],
     titleKey: "shell.onboarding.steps.settingsGoals.title", titleFallback: "Goals",
     textKey: "shell.onboarding.steps.settingsGoals.text", textFallback: "Set daily and weekly targets."
   }
   ```
3. Add `shell.onboarding.steps.settingsGoals.title` / `.text` to both
   `en/shell.js` and `es/shell.js`. Keep copy to one or two short sentences,
   plain language, no technical internals, and only verified functionality.
4. If the step needs state, use `tab` (settings/tools/myworkouts) or `mode`
   (calendar); `prepareStep` applies it through real UI state before
   rendering.
5. Run the checks and the PWA walkthrough test.

### Remove or rename

Delete the `STEP_SPECS` entry and its localization keys in both languages.
If a whole section disappears, remove its entries; preflight would skip
missing targets, but stale copy should not remain.

### Update selectors safely

Prefer IDs, then explicit `data-tour-target` attributes. Avoid styling
classes, DOM order, deep descendant chains or text selectors. Multiple
selectors in `targets` are fallbacks for the same feature, resolved in order
to the first visible match. A target that is not connected or has zero size
is skipped safely during preflight and never displayed over an empty element.

### Update translations

Edit both `app/js/i18n/en/shell.js` and `app/js/i18n/es/shell.js` with
matching keys. Use natural Spanish (not word-for-word English), keep
terminology consistent with existing Focus labels (`Ajustes`, `Panel`,
`Progreso corporal`, `Mis entrenamientos`, `Registro rápido`, etc.), and keep
the same `{current}` / `{total}` / `{section}` placeholders.

## 7. Cache and offline versioning

When changing any precached source file:

1. Bump its cache-busting query (`?v=N`) in `index.html`, `sw.js` `PRECACHE`
   (and in `app/css/app.css` for `onboarding.css`). Keep `app/tests/smoke-test.html`
   script/style versions in sync.
2. Increment `CACHE_VERSION` in `sw.js` (currently `v35` after this tour
   change).
3. Run quick-check: it verifies every required reference is covered by the
   precache list and every referenced asset exists.
4. Confirm `app/vendor/driver.js/driver.js.iife.js` and
   `app/vendor/driver.js/driver.css` remain in `PRECACHE` and are not
   modified. Never introduce a CDN, npm, or a build step.

## 8. Updating Driver.js (owner authorized only)

- Pinned version: 1.14.0. Official source: https://driverjs.com,
  GitHub: https://github.com/kamranahmedse/driver.js. License: MIT
  (`app/vendor/driver.js/LICENSE`).
- Do not modify the vendored files for tour work; extend `onboarding.js` /
  `onboarding.css` instead.
- If the owner authorizes an update:
  1. Download `driver.js.iife.js` + `driver.css` for the new pinned version
     from the official npm package.
  2. Replace the two files in `app/vendor/driver.js/`; keep the directory and
     `LICENSE` (refresh if changed).
  3. Re-verify the APIs and CSS classes listed in section 3 against the new
     bundle before changing callbacks.
  4. Update the version/byte sizes in this doc, bump cache-busters and
     `CACHE_VERSION`, and run the full checks plus the offline/`file://` tour
     tests.
- Never introduce npm, a build step, or a CDN `<script>` for Driver.js.

## 9. Testing

Run the project's package-free checks:

```bash
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs
```

`smoke-test.html` statically verifies the tour structure (eight sections,
2–3 highlights each, welcome/completion, real My Workouts selectors, EN/ES
copy). `run-pwa-test.mjs` drives the real Driver.js UI through CDP on a
disposable Chrome profile:

- auto-start on a fresh profile after the setup wizard, welcome step, full
  Next walkthrough through all sections, target ownership/visibility,
  section-aware progress, Skip visibility, Finish, view/focus restoration and
  data preservation;
- reload after seen (no auto-start, Driver.js not loaded);
- manual replay from Settings › Preferences: Next/Previous, Skip midway
  restoration, repeated replay with one popover/overlay, × close and Escape;
- `lastView` and tab state preservation;
- offline replay after precaching (Spanish copy and Skip);
- `file://` auto-start with local Driver.js and working Skip;
- profile switching keeps per-profile onboarding state and never starts a
  duplicate tour.

Use a throwaway browser profile for manual checks; never clear or overwrite
the real application data. Manual visual checks still recommended for every
theme/light-dark combination, mobile widths and reduced motion.

### Manual test checklist

1. Fresh browser profile → complete the setup wizard → welcome appears after
   the dashboard is ready.
2. Advance with Next through every section; each section opens, switches the
   relevant tab, highlights a real visible control and shows correct
   `<section> · n of total`.
3. Use Back on several sections (including from the completion step) and
   Finish.
4. Start again via Settings › Preferences › Replay App Tour; use Skip midway;
   confirm return to Settings › Preferences with focus on the replay button.
5. Replay again; test ×, Escape and clicking the overlay.
6. Reload; confirm no auto-start and that Driver.js is not loaded for a seen
   profile.
7. Test light/dark themes, all accent themes, 360px width and
   `prefers-reduced-motion`.

## 10. Maintenance rule

**Whenever a new app section, major feature, renamed control or navigation
change is introduced, review this tour and update its `STEP_SPECS` entries,
selectors, and EN/ES copy.** Keep this doc consistent with the actual
implementation. Tour titles, body copy and Driver.js button labels come from
the localization engine; changing visible copy means updating both languages
and running `check-i18n.mjs`. See `app/docs/LOCALIZATION.md`.
