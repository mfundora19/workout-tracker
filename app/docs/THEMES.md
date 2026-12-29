# Focus Themes — Canonical Palettes & REST Accents

Six designed color themes. Single source of truth for colors:
`app/css/tokens.css`. JS registries (`app/js/ui/core.js`,
`app/js/store.js`, `app/js/app.js`) only hold ids, order and
previews — never colors. There is no user-editable palette: every
color ships with the theme.

## Order & default

1. Ember (default)
2. Focus Classic
3. Monokai
4. Pulse (pink/rose)
5. Forest
6. Cyan (cool cyan)

New installs, missing or invalid saved `ctheme` values fall back to
Ember. A valid saved choice is never overwritten. The retired `blaze`
and `custom` ids migrate to `cyan`.

Light/dark/system mode defaults to dark when no valid saved preference
exists. An explicitly saved `light`, `dark` or `system` preference is never
overwritten. Theme mode and all six palettes are selected only in
Settings → Preferences; there is no standalone theme toggle in the shell,
sidebar, app bar or views.

## Canonical dark palettes

| Theme | Background | Surface | Text | Primary | Primary hover | Secondary |
|---|---|---|---|---|---|---|
| Ember | `#171411` | `#29231D` | `#F4EBDD` | `#E6A04B` | `#F2B565` | `#C8753D` |
| Focus Classic | `#0F1720` | `#182535` | `#F3F6FA` | `#5B8DEF` | `#74A3F7` | `#7CB7D9` |
| Monokai | `#272822` | `#272822` | `#F8F8F2` | `#A6E22E` | `#B8ED45` | `#AE81FF` |
| Pulse | `#201318` | `#352028` | `#FCEBF2` | `#E974A9` | `#F25CA3` | `#F9A8D0` |
| Forest | `#101A16` | `#1F3027` | `#E8F1EA` | `#78B889` | `#8ACA9A` | `#A3BE8C` |
| Cyan | `#0B1D25` | `#14313B` | `#E9F6FA` | `#22D3EE` | `#67E8F9` | `#2DD4BF` |

Monokai's main UI accent is green. Pink (`#F92672`),
orange (`#FD971F`), cyan (`#66D9EF`), purple (`#AE81FF`) and yellow
(`#E6DB74`) stay available for semantic/secondary uses only. `--success`
uses the palette orange (`#FD971F` dark, readable `#B45309` companion in
light) so comparison series B stays visually distinct from the green
workouts series.

## Semantic token contract

Every theme defines: `--color-background`,
`--color-background-secondary`, `--color-surface`,
`--color-surface-elevated`, `--color-border`, `--color-text-primary`,
`--color-text-secondary`, `--color-text-muted`, `--color-primary`,
`--color-primary-hover`, `--color-primary-soft`,
`--color-secondary-accent`, `--color-tertiary`, `--color-quaternary`,
plus status (`--success`, `--warn`, `--danger`, `--info`), `--disabled-*`,
`--focus-ring`, heat (`--heat-1..4`), charts (below) and REST (below).
Legacy names (`--bg`, `--surface`, `--accent`, …) map to the same
values so old code keeps working.

Status colors keep their meaning in every theme: success is never
red, errors are never green. Components must use status tokens for
status and accent tokens for emphasis — never swap them.

`--color-tertiary` defaults to a warm supporting tone (each theme's
chart-5 family); `--color-quaternary` defaults to the secondary hue.

## Semantic chart roles (one metric, one color)

Charts never invent colors per component. Every series references a
CSS variable defined by every theme:

| Role | Variable | Used for |
|---|---|---|
| Workouts | `--chart-workouts` | Workouts per Month, compare series A |
| Calories | `--chart-calories` | Calories per Month (distinct green) |
| Duration | `--chart-duration` | Workout Duration (soft blue) |
| Recovery workout | `--chart-recovery-workout` | Recovery dow: workout (orange) |
| Recovery rest | `--chart-recovery-rest` | Recovery dow: rest (blue) |
| Recovery missed | `--chart-recovery-missed` | Recovery dow: missed (gray) |

Per-theme values (dark canonical):

| Theme | Workouts | Calories | Duration |
|---|---|---|---|
| Ember | `#E6A04B` (primary) | `#34d399` | `#7CB7D9` |
| Focus Classic | `#5B8DEF` (primary) | `#34d399` | `#38bdf8` |
| Monokai | `#A6E22E` (primary) | `#34D399` | `#66D9EF` |
| Pulse | `#E1438B` | `#34D399` | `#7CB7D9` |
| Forest | `#78B889` (primary) | `#A3E635` | `#7CB7D9` |
| Cyan | `#22D3EE` (primary) | `#34D399` | `#7CB7D9` |

Workouts always follows the theme primary. Calories is a green that
stays distinguishable from the primary. Duration is a soft blue. The
recovery triple is `#C2410C` / `#0369A1` / `#64748B` in light appearance
and `#f97316` / `#0ea5e9` / `#94a3b8` in dark appearance across every
theme, so each role keeps at least 3:1 non-text contrast on its surface.

Chart roles are plain CSS: in rendering code, pass the
`var(--chart-*)` string as the series `color` — never a literal hex
value.

## REST complementary colors

| Theme | Primary | REST accent |
|---|---|---|
| Ember | Amber `#E6A04B` | Soft blue `#78A9D6` |
| Focus Classic | Blue `#5B8DEF` | Muted amber `#D4A04F` |
| Monokai | Green `#A6E22E` | Purple `#AE81FF` |
| Pulse | Pink `#E974A9` | Jade green `#6FD3A0` |
| Forest | Green `#78B889` | Muted mauve `#B48EAD` |
| Cyan | Cyan `#22D3EE` | Orange `#FB923C` |

Tokens per theme: `--rest` (= accent), `--rest-hover`,
`--rest-background`, `--rest-muted`, `--rest-border`,
`--rest-foreground`. Calendar cells use a `--rest` tint;
Quick Add (`[data-qamode="rest"]`, `#quickRestForm .btn-primary`)
uses the solid token with hover/active/focus-visible/disabled states.

## Fixed semantic chart colors (not themed)

Analytics `Active / Rest / Missed` keeps its semantic orange / blue /
gray meaning in every theme: `#C2410C` / `#0369A1` / `#64748B` on light
surfaces and `#f97316` / `#0ea5e9` / `#94a3b8` on dark surfaces, so the
meaning never flips and the contrast stays at least 3:1.

## PDF report theme

The annual PDF report follows the active color theme and light/dark mode.
`app/js/pdf/pdf-theme.js` reads the live tokens above at export time
(`data-ctheme` and `data-theme`):

- every page uses the active `--color-background` as its page background;
- cards, tables, text and charts use the active mode's `--color-surface`,
  `--color-background-secondary`, `--color-surface-elevated`,
  `--color-text-*`, `--color-primary`, `--color-secondary-accent`, status
  colors, `--chart-*`, `--chart-grid` and `--color-rest-accent`;
- in light mode, the cover and table headers use the theme's dark palette; in
  dark mode, they use the dark `--color-surface-elevated` with light text;
- the training-type donut builds a categorical palette of up to 8 distinct
  colors by farthest-point sampling from theme tokens (chart roles,
  primary/secondary/tertiary/quaternary accents, status colors and rest
  accent), so slices stay related to the theme without near-duplicate hues.

Changing the app theme or light/dark mode changes the next export; there is
no PDF-specific color registry to update.

## Add a new chart metric

1. Add the CSS variable (e.g. `--chart-<role>`) to **every** theme
   block in `tokens.css` (both light and dark) with a color that fits
   that theme.
2. In the rendering code, pass the `var(--chart-<role>)` string as
   the series `color` — never a literal hex value.
3. Add smoke coverage (role present and distinct in every theme).

## Add a new theme

1. Append `{ id, name, tag, preview }` to `COLOR_THEMES` in
   `app/js/ui/core.js` (order = picker order).
2. Add the id to `CTHEMES` (`store.js`) and `COLOR_THEME_IDS`
   (`app.js`).
3. Add `html[data-ctheme="<id>"]` + `[data-theme="dark"]` blocks in
   `tokens.css` with the full contract above: accents (primary,
   secondary, tertiary, quaternary), surfaces/text, status, heat,
   chart roles (`--chart-workouts`, `--chart-calories`,
   `--chart-duration`, `--chart-recovery-*`) and `--rest-*`.
   Do not redefine chart colors inside components.
4. Add smoke coverage (order, primary, rest accent, chart roles).

## Cache busting

`focus.` scripts and styles carry `?v=N` query strings. When a JS or
CSS module changes, bump its `?v` in `index.html`
(and the matching `@import` in `app/css/app.css` or the `version`
numbers in `app/tests/smoke-test.html` if the test depends on them).

The `preview` runner used during development is a temporary helper
and is not part of the app.
