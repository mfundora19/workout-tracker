# Responsive design: constraints, decisions and testing

This document records the responsive design contract for Focus — Workout &
Fitness Tracker. It is the permanent public reference for future responsive
work.

> **Status:** Phase 0 (baseline, contracts and guardrails) is complete.
> Phase 1 mobile/tablet shell and theme-control centralization and Phase 2
> phone-first mobile UX are implemented on `fix` (pending review and merge).
> Below `1024px` the application uses the new top app bar and fixed bottom
> navigation; at `1024px` and wider it keeps the existing 232px desktop
> sidebar. Phase 2 applies phone layouts below `768px` to charts, dashboard
> cards, measurements, Calendar, Body Progress, Analytics, My Workouts, Tools,
> Data, Settings and modals; desktop (`>=1024px`) stays visually unchanged
> except the global Tools wrench icon. The rest of this document records the
> contracts, decisions and remaining direction.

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
| Navigation | 8 desktop `.nav-item` buttons plus 5 primary `.bottom-nav-item` buttons with `data-view`, `aria-label` and `data-i18n-aria-label`; `.mobile-appbar` (profile, Tools, Settings); `VIEW_META`; `App.showView` and `App.primaryView`; `#/view` hash navigation; `#yearSelect`, `#quickAddBtn`, `#profileSwitcherBtn`, `#appbarProfileBtn`, `#profilePopover`. Tools uses a wrench icon in the desktop sidebar and the mobile/tablet top app bar. No standalone `#themeToggle`. |
| Tour | 26 onboarding steps: 24 targeted steps use 14 `data-tour-target` attributes and 10 IDs. Targets are centered in the viewport so the fixed bars do not cover them; focus restoration prefers the original control, then the active visible nav button (`.bottom-nav-item` on mobile/tablet). |
| Actions | 106 verified `data-action` names: 101 literal attribute values (including 2 direct-listener actions), 5 switch-only names, 104 cases in the global switch. Literal values are counted after decoding JavaScript string escapes, so attributes emitted from JS templates count as literal; dynamically generated values only use names already in the switch. |
| Tests | `app/scripts/quick-check.mjs`, `check-i18n.mjs`, `run-smoke.mjs`, `run-pwa-test.mjs`; smoke includes desktop geometry, dark-default, shell assertions and Phase 2 phone regressions (wrench Tools icon and app-bar wiring, scoped phone CSS, Calendar day cells and dated day selection, Intl compact measurement labels, 44px shared controls, scrollable Settings/Tools tabs, stacked modal actions, dashboard card visibility and Spanish phone-width overflow); the PWA test covers the desktop shell at 1440/1280/1024, the mobile/tablet shell at 12 widths from 320 to 1023, navigation, themes, Spanish, landscape, touch and 320px overlays. |
| Localization | English and Spanish through `Focus.I18n`; all user-facing text uses dictionary keys; Spanish must not be clipped or ambiguous. |
| Themes | 6 colour palettes (Ember, Focus Classic, Monokai, Pulse, Forest, Cyan) × light and dark modes. |
| Storage | IndexedDB `focus-tracker` v4 with `workouts`, `measurements`, `settings`, `rests`, `rests_p`, `profiles`, `appmeta`; profile isolation through `Focus.Store`; backups version 2 and My Workouts export version 1. |
| PWA | `manifest.webmanifest` with 3 local icons; `sw.js` `PRECACHE` and `CACHE_VERSION`; `?v=N` query strings are part of the cache key; any asset or version change must be coordinated across HTML, CSS imports, lazy loaders, tests and `sw.js`. |
| Modals | One shared `#modalBackdrop` / `#modal` host (`openModal` / `closeModal`), single active modal, focus trap, Escape, backdrop close, body scroll lock; 28 call sites. |
| Current CSS | 21 CSS modules; `app/css/mobile-nav.css` owns the `<1024px` top app bar, bottom navigation, safe-area offsets, shared touch targets and secondary-screen layout rules. View modules own their `<=767px` phone layouts; `dashboard.css` switches measurement chart labels to their compact form at `<=560px`. `app/css/responsive.css` is the remaining legacy desktop-down sheet (`1200`, `1100`, `720`, `520` px); view-local legacy `max-width` media queries remain in their own modules. |
| Current gaps | Phase 2 closes the fixed chart viewBox, mouse-only tooltip, sub-44px shared control and cramped phone view gaps on the supported target browsers. Remaining follow-up work is real-device and non-Chromium browser verification, plus progressive migration of legacy desktop-down media queries to mobile-first rules. |

## 3. Approved design direction

The shell decisions in 3.2 are active as of Phase 1 and the phone-first view
and component rules are active below 768px as of Phase 2; the remaining
broader content rules stay the direction for later phases.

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
| Phone (<768 px) | New top app bar with the profile avatar on the left and Tools (wrench icon) then Settings on the right (no logo, no theme toggle) + fixed bottom tab bar with 5 labelled primary destinations. |
| Tablet (768–1023 px) | The same top app bar and fixed bottom navigation with balanced tablet spacing and sizing in portrait and landscape. |
| Desktop (≥1024 px) | Existing 232 px labelled sidebar and multi-column layouts preserved; dense pairings stay at ≥1200 px. The standalone theme toggle is removed globally. |

Implemented mobile/tablet navigation decisions:

- **Pattern:** bottom tab bar with 5 primary destinations + top app bar with
  profile (left), Tools and Settings (right). No drawer is used.
- **Tab order:** Dashboard · Calendar · Body Progress · Analytics · My
  Workouts.
- **Mobile labels:** short i18n label keys (`nav.short.*`) keep the 5 tabs
  readable at 320px in English and Spanish. Accessible names keep the full
  view names (`nav.*` keys).
- **Secondary views:** Tools and Settings open from the top app bar without
  changing the selected primary bottom-navigation destination; tapping the
  active secondary icon returns to that primary destination. Data remains
  reachable from Settings → Profile (`Open Data`) and the existing Dashboard
  backup banner.
- **Profile switcher:** the app bar avatar reuses the shared
  `#profilePopover`, profile list and Manage Profiles flow. The desktop sidebar
  footer keeps `#profileSwitcherBtn`.
- **Language switching:** stays in Settings → Profile.
- **Theme controls:** theme mode (light/dark/system) and all 6 palettes live
  only in Settings → Preferences. There is no standalone theme toggle in any
  view, app bar, sidebar or shared component. The fallback mode is dark when
  no valid saved preference exists; explicit saved preferences are preserved.
- **Year picker:** not in the global mobile chrome; it stays in the content
  headers of the year-based views.
- **Hash navigation:** keep `#/view` behaviour so browser/Android Back works
  as today.
- **Tools icon:** the wrench icon is the single global desktop-visible change;
  the desktop sidebar no longer uses the old Tools icon.

Implemented phone-first mobile UX decisions (Phase 2):

- **Scope:** phone layouts are limited to `<=767px`, shared touch/controls and
  secondary screens to `<=1023px`, and compact measurement labels to
  `<=560px`. Rules at `>=1024px` are unchanged apart from the Tools wrench
  icon; no frameworks, dependencies, state, persistence or render paths were
  added.
- **Charts and measurements:** charts draw at the real container width with
  viewport-clamped tap tooltips. Measurement dumbbell labels are paired per
  point as compact locale-aware dates (`Intl`, units and precision kept) on
  phones and full dates on desktop, without stacked vertical labels.
- **Dashboard:** cards stay visible inside the phone viewport with 44px
  controls. Measurement charts pair one compact label per point with the full
  label retained for desktop.
- **Calendar:** phone month cells show indicators only (no event titles or
  calorie text), are near-square, evenly sized, at least 44px, and work for
  5/6-week months. Tapping a day marks it and reveals a dated detail panel;
  desktop day cells keep their event text.
- **Body Progress, Analytics, My Workouts:** phone controls, filters,
  comparison selectors and totals are grouped or stacked with 44px targets;
  My Workouts wraps card actions below the title and sizes tabs, picker, gear,
  day headers, expanded day controls and collapsible summaries.
- **Tools, Data, Settings, modals:** Settings (8 tabs) and Tools tabs use one
  scrollable row that keeps the active tab in view; shared buttons, chips,
  inputs, segments, selects and rich-text tools meet 44px on touch layouts
  with 16px input text; number steppers hide on phones outside setup; modal
  actions stack full width at 44px; info buttons keep their 24px look with a
  44px hit area; Data export/import/advanced rows become full-width card
  controls.

### 3.3 Breakpoints

| Name | Value | Role |
|---|---|---|
| `base` | 0–479 px | Phones: new mobile shell, single-column content, 44 px targets, 16 px inputs, sheets/full-screen modals. |
| `sm` | ≥480 px | Two-column micro-grids (KPI, tiles, quick-add fields, theme grid, export buttons, year month cards). |
| `md` | ≥768 px | Tablet: same mobile shell with balanced spacing, centred dialogs, two-column forms and settings rows, inline filters. |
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
and visually equivalent to the current baseline. The only global desktop
changes are removal of the standalone theme toggle in Phase 1 (theme
selection stays in Settings → Preferences) and the wrench Tools icon in
Phase 2. Later phases may apply only documented cleanups, such as the empty
half-grid in Settings. Verify desktop changes against the Phase 0 baseline at
1024, 1280 and 1440 px before merging.

## 5. Themes and localization

- Use tokens only; no raw colours in new layout rules.
- Check every new surface in all 6 palettes × light/dark.
- Theme mode (light/dark/system) and palette selection live only in
  Settings → Preferences. Mode defaults to dark when no valid saved preference
  exists; explicit saved `light`, `dark` or `system` values are preserved per
  profile.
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
- Safe-area padding (`env(safe-area-inset-top/bottom)`) and `100dvh` fallbacks
  in `app/css/mobile-nav.css` must degrade gracefully in browsers without
  support.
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
synthetic data, and checks 8 default widths (320, 360, 390, 480, 768, 1024,
1280, 1440; `--widths` accepts others such as 375, 414 and 900) across the 8
views and the Calendar, My Workouts, Tools and Settings subviews. It records window, document and body sizes, the active view and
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

**Actual testing in Phase 0, Phase 1 and Phase 2:** headless Chrome 159 on
Windows only, through the existing scripts and the responsive diagnostic
(including viewport emulation for touch and landscape, 11 widths from 320 to
1440, English and Spanish, light and dark modes and the six palettes). No
Safari, iOS, Firefox, Edge, Android, Samsung Internet, physical-device,
screen-reader or real install testing was executed.

**Source-code compatibility assessment:** the application uses CSS
`color-mix()`, `:has()`, container queries and `scrollbar-gutter`, plus modern
JavaScript syntax (optional chaining, nullish coalescing). The Phase 1 shell
also uses `100dvh` and `env(safe-area-inset-*)`, which are covered by the
approved target browser versions below.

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
