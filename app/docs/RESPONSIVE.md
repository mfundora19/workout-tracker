# Responsive design: constraints, decisions and testing

This document records the responsive design contract for Focus — Workout &
Fitness Tracker. It is the permanent public reference for future responsive
work.

> **Status:** Phase 0 (baseline, contracts and guardrails) is complete.
> **No responsive redesign has been implemented yet.** Every layout decision
> below is an approved direction for future phases, not a description of the
> current interface. The current application still uses the existing
> desktop-first shell and the legacy `app/css/responsive.css` sheet.

## 1. Single codebase, single application

Focus uses one shared codebase for every environment:

- `localhost` — primary development and testing environment.
- `file://` — standalone local copy, which must remain compatible.
- HTTPS/PWA — hosted application, installed and offline-capable.

There is one `index.html`, one DOM structure, one render path, one
`Focus.Store` and one set of view modules. Mobile differences are presentation
(CSS) and small interaction behaviour only. Do not create a separate mobile
site, a "view desktop version" mode, a second render path or a mobile-only
data store.

The stack stays vanilla HTML, CSS and JavaScript with classic scripts,
relative paths and no build step, framework, runtime dependency or backend.

## 2. Confirmed current constraints

These facts were verified against the source and existing tests during
Phase 0 and must be protected by later responsive work.

| Area | Confirmed constraint |
|---|---|
| Views | 8 destinations: Dashboard, Body Progress, Calendar, Analytics, My Workouts, Tools, Data, Settings. |
| Navigation | 8 `.nav-item` buttons with `data-view`, `aria-label` and `data-i18n-aria-label`; `VIEW_META`; `App.showView`; `#/view` hash navigation; `#yearSelect`, `#quickAddBtn`, `#themeToggle`, `#profileSwitcherBtn`, `#profilePopover`. |
| Tour | 26 onboarding steps: 24 targeted steps use 14 `data-tour-target` attributes and 10 IDs. Restoring focus depends on `.nav-item[data-view]`. |
| Actions | 106 verified `data-action` names: 101 literal attribute values (including 2 direct-listener actions), 5 switch-only names, 104 cases in the global switch. Literal values are counted after decoding JavaScript string escapes, so attributes emitted from JS templates count as literal; dynamically generated values only use names already in the switch. |
| Tests | `app/scripts/quick-check.mjs`, `check-i18n.mjs`, `run-smoke.mjs`, `run-pwa-test.mjs`; smoke includes desktop geometry assertions; the PWA test encodes the current compact navigation at 7 widths and the mobile tour at 390×844. |
| Localization | English and Spanish through `Focus.I18n`; all user-facing text uses dictionary keys; Spanish must not be clipped or ambiguous. |
| Themes | 6 colour palettes (Ember, Focus Classic, Monokai, Pulse, Forest, Cyan) × light and dark modes. |
| Storage | IndexedDB `focus-tracker` v4 with `workouts`, `measurements`, `settings`, `rests`, `rests_p`, `profiles`, `appmeta`; profile isolation through `Focus.Store`; backups version 2 and My Workouts export version 1. |
| PWA | `manifest.webmanifest` with 3 local icons; `sw.js` `PRECACHE` and `CACHE_VERSION`; `?v=N` query strings are part of the cache key; any asset or version change must be coordinated across HTML, CSS imports, lazy loaders, tests and `sw.js`. |
| Modals | One shared `#modalBackdrop` / `#modal` host (`openModal` / `closeModal`), single active modal, focus trap, Escape, backdrop close, body scroll lock; 28 call sites. |
| Current CSS | 20 CSS modules; `app/css/responsive.css` is the legacy desktop-down sheet with `@media` queries at 1200, 1100, 1024, 720 and 520 px; view-local legacy `max-width` media queries use 360, 420, 480, 560, 600, 640, 700 and 900 px (13 distinct legacy media-query widths in total). |
| Current gaps | No `dvh`/`svh` units, no safe-area insets; charts use a fixed 640-unit viewBox and mouse-only tooltips; several shared controls are smaller than 44 px; 14 px inputs can trigger zoom on iOS. |

## 3. Approved design direction

The following decisions are approved for implementation in later phases.
They are not active in the current application.

### 3.1 Principles

1. **Mobile-first:** base CSS targets phones; tablet and desktop enhancements
   are layered with `min-width` media queries. Desktop-down override sheets
   are retired progressively.
2. **Same Focus identity:** reuse `tokens.css`, existing icons, typography,
   radii, borders, shadows, amber accent, charts and terminology. No new brand
   or generic visual language.
3. **Feature parity:** every view, tab, field, filter, chart, export, import,
   profile, theme, language and tour step remains available on every device.
4. **No hidden data:** nothing important depends on hover; collapsed content
   stays reachable by touch.
5. **Evidence-driven:** every phase is measured, tested and independently
   shippable.

### 3.2 Device layouts

| Device | Layout |
|---|---|
| Phone (<768 px) | Compact top app bar (brand/title, Add, overflow/account button) + fixed bottom tab bar with 5 labelled destinations. One sticky bar only. |
| Tablet (768–1023 px) | Labelled left rail (icon + label), topbar with title, year picker and Add; no bottom bar. |
| Desktop (≥1024 px) | Existing 232 px labelled sidebar and multi-column layouts preserved; dense pairings stay at ≥1200 px. |

Approved phone navigation decisions:

- **Pattern:** bottom tab bar with 5 primary destinations + top app bar with an
  overflow/account sheet. A drawer is not used.
- **Tab order:** Dashboard · Calendar · Body Progress · Analytics · My
  Workouts.
- **Mobile labels:** short mobile-only i18n label keys for the 5 tabs, so
  labels stay readable at 320 px in English and Spanish. Accessible names keep
  the full view names (`nav.*` keys).
- **Overflow sheet order:** profile switcher (profile list, Manage profiles),
  Tools, Data, Settings, then the light/dark theme toggle.
- **Language switching:** stays in Settings → Profile. No language shortcut is
  added to the overflow sheet.
- **Data and backup:** Data is reachable from the overflow sheet and from the
  existing Dashboard backup banner.
- **Year picker:** not in the global phone chrome. On phones it appears in the
  content headers of the year-based views (Dashboard, Calendar, Body Progress,
  Analytics). Tablet and desktop keep it in the topbar.
- **Hash navigation:** keep `#/view` behaviour so browser/Android Back works
  as today.

### 3.3 Breakpoints

| Name | Value | Role |
|---|---|---|
| `base` | 0–479 px | Phones: mobile shell, single-column content, 44 px targets, 16 px inputs, sheets/full-screen modals. |
| `sm` | ≥480 px | Two-column micro-grids (KPI, tiles, quick-add fields, theme grid, export buttons, year month cards). |
| `md` | ≥768 px | Tablet: labelled rail, centred dialogs, two-column forms and settings rows, inline filters. |
| `lg` | ≥1024 px | Desktop: full 232 px sidebar, desktop topbar, desktop grids. |
| `xl` | ≥1200 px | Dense pairings: Analytics two columns, Calendar month + day panel, Body Progress two columns. |

Keep the existing container queries where cards adapt to their own width. Add
`(pointer: coarse)` rules for touch targets and `(max-height: 480px)` rules
for short landscape viewports.

Existing legacy media-query widths in the current CSS are 360, 420, 480, 520,
560, 600, 640, 700, 720, 900, 1024, 1100 and 1200 px (13 distinct `max-width`
values across the CSS files; `responsive.css` contains five: 520, 720, 1024,
1100 and 1200). These are existing legacy values, not new responsive
breakpoints. Map them to the approved breakpoints above as each view is
migrated (480 px coincides with the approved `sm` breakpoint); do not add new
one-off widths.

The approved breakpoints are mobile-first `min-width` rules. Legacy
`max-width` rules at the 480 and 1200 boundaries also apply at the boundary
value itself: the legacy 480 rule also applies at exactly 480 px, and the
legacy 1200 rules also apply at exactly 1200 px. Each legacy rule is converted
to its `min-width` equivalent only in the stage that owns that view, and the
boundary value is verified.

### 3.4 Shared components

- **Touch and forms:** ≥44×44 px hit areas on coarse pointers and phones;
  16 px input text on phones; full-width fields and selects; no overlaid small
  steppers on phones.
- **Modals:** short dialogs become bottom sheets on phones; long, wide or
  editor dialogs become full-screen with scrollable body and sticky actions.
  Keep the existing focus trap, Escape, backdrop rule and scroll lock.
- **Menus and popovers:** contained in the viewport, closable by outside tap
  and Escape, with focus return. On phones, profile, plan-picker and
  "More" menus use a sheet.
- **Tables:** stacked row presentation on phones; import previews scroll
  inside a bounded region with a visible hint.
- **Charts:** drawn at the real container width, labels at least 11 px on
  phones, pointer/tap tooltips clamped to the viewport; chart types, colours
  and data stay unchanged.
- **Toasts and banners:** offset above the bottom bar and safe area; no
  overlap with each other.
- **Tabs and chips:** wrap for short sets; a single scrollable row with
  snap and edge fade for the 8 Settings tabs and other long sets.

## 4. Desktop preservation

Desktop layouts (≥1024 px, dense pairings ≥1200 px) must stay functionally
and visually equivalent to the current baseline. Later phases may apply only
documented cleanups, such as removing the 1024/1025 navigation cliff and the
empty half-grid in Settings. Verify desktop changes against the Phase 0
baseline at 1024, 1280 and 1440 px before merging.

## 5. Themes and localization

- Use tokens only; no raw colours in new layout rules.
- Check every new surface in all 6 palettes × light/dark.
- Every new string uses `Focus.I18n` with English and Spanish entries and
  passes `check-i18n.mjs` and `quick-check.mjs`.
- Layouts must tolerate Spanish expansion at 320 px without ellipsis hiding
  meaning or breaking controls.
- User-created content is never translated.

## 6. Accessibility

- Preserve semantic buttons, `aria-label`s, accessible names, focus-visible
  rings and the dialog focus trap.
- Nothing important is available only on hover; touch and keyboard paths must
  exist.
- Maintain readable text sizes (including chart labels and metadata on
  phones) and sufficient contrast in every theme.
- Keep the tour usable with focus restoration and reduced-motion support.
- Before release, verify keyboard operation, focus order, screen-reader names
  and touch target sizes at phone, tablet and desktop widths.

## 7. PWA, offline and `file://`

- Responsive work must not break the manifest, Service Worker install, offline
  reload, update banner flow, cache cleanup or `file://` boot.
- Any changed or added asset/version must be updated together in
  `index.html`, CSS imports, lazy loaders, test HTML, `sw.js` `PRECACHE`,
  `CACHE_VERSION` and required `?v=N` references.
- No new runtime dependency, remote font, CDN asset or backend.
- Safe-area padding and `dvh` fallbacks must degrade gracefully in browsers
  without support.
- The Service Worker never touches IndexedDB; keep IndexedDB v4 and profile
  isolation unchanged.

## 8. Responsive testing

Every phase must keep the four existing suites green and add the responsive
checks that cover its changes:

```bash
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
"$FREEBUFF_BUN" app/scripts/check-i18n.mjs
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs
```

`app/scripts/responsive-diagnostic.mjs` is the responsive measurement tool.
It starts a local server on `127.0.0.1`, uses a temporary Chrome profile and
synthetic data, and checks 8 widths (320, 360, 390, 480, 768, 1024, 1280,
1440) across the 8 views and the Calendar, My Workouts, Tools and Settings
subviews. It records window, document and body sizes, the active view and
subview, theme, language and overflowing elements, and classifies overflow as
document-level, clipped internal or intentional internal scroll. Baseline runs
record existing defects and do not fail; use `--compare` (and optionally
`--fail-on-regression`) against a saved baseline to detect regressions.

```bash
# Run and save measurements outside the public repository
"$FREEBUFF_BUN" app/scripts/responsive-diagnostic.mjs --out <dir> --tag <label>

# Capture baseline screenshots (viewport PNGs with size verification)
"$FREEBUFF_BUN" app/scripts/responsive-diagnostic.mjs --out <dir> --tag <label> --screenshots <dir>

# Compare with a saved baseline
"$FREEBUFF_BUN" app/scripts/responsive-diagnostic.mjs --out <dir> --tag <label> --compare <previous-measurements.json>
```

Testing rules:

- Use temporary browser profiles and synthetic data only. Never test against a
  real user profile or real IndexedDB data.
- Keep baseline measurements and screenshots outside the public repository.
- Existing tests that encode the old desktop or compact-navigation layout may
  be rewritten only in the phase that changes that layout, in the same pull
  request, with equivalent or better coverage. Do not delete coverage or
  weaken assertions to make a phase pass.
- New responsive checks should cover: no unintended horizontal page overflow,
  touch target size, dialog/menu containment, chart readability and tooltips,
  Spanish labels at 320 px, theme contrast and the tour at phone widths.
- Pull-request builds are available on Cloudflare previews for the permanent
  branches (`main` is production; `develop`, `feature` and `fix` are
  previews). Use the deployment-specific preview URL for the exact PR commit,
  not the moving branch URL, and use synthetic data only: preview URLs are
  public. Record the app version and Service Worker cache version served by
  the preview. See `app/docs/GIT-WORKFLOW.md` §12.
- Record the exact commit, date, commands and results in the phase report.

## 9. Browser support policy

**Actual testing in Phase 0:** headless Chrome 159 on Windows only, through
the existing scripts and the responsive diagnostic. No Safari, iOS, Firefox,
Edge, Android, Samsung Internet, physical-device, screen-reader or real
install testing was executed.

**Source-code compatibility assessment:** the application uses CSS
`color-mix()`, `:has()`, container queries and `scrollbar-gutter`, plus modern
JavaScript syntax (optional chaining, nullish coalescing). It does not use
`dvh`/`svh` units or `env(safe-area-inset-*)` today.

**Approved target support (unverified in Phase 0):** current Chromium-based
browsers (Chrome/Edge 111+) on desktop and Android, Firefox 121+ and Safari
16.5+ on macOS/iOS. These versions cover the CSS features in use. This is a
policy target based on source assessment, not a claim of testing. Verify iOS
Safari and Android Chrome on real devices or emulators before production
promotion, and state any remaining gaps honestly in release notes.

## 10. Protected contracts and maintenance

- Keep the IDs, `data-view` attributes, tour targets, action names, modal
  host IDs and test hooks listed in Section 2 unless the same pull request
  updates every affected view, test and tour step.
- Keep `Focus.Store` as the only data boundary; views never open IndexedDB
  directly.
- Update this document when a responsive decision changes or a phase changes
  the layout.
- Work stays on the permanent working branches and enters `develop` through a
  pull request, following `app/docs/GIT-WORKFLOW.md`. Merge commits only;
  squash and rebase merges are never used (GitHub enforcement is pending the
  owner action described in `GIT-WORKFLOW.md` §10). Never commit private
  audit reports, private screenshots or personal data to this repository.

## 11. Related documents

- [Architecture](ARCHITECTURE.md)
- [Themes](THEMES.md)
- [Localization guide](LOCALIZATION.md)
- [Local profiles](PROFILES.md)
- [Onboarding tour](ONBOARDING.md)
- [PWA and offline behavior](PWA-OFFLINE.md)
- [How My Workouts work](MY-WORKOUTS.md)
- [Git workflow](GIT-WORKFLOW.md)
