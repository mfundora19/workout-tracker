# Focus Themes — Canonical Palettes & REST Accents

Six color themes. Single source of truth for designed colors:
`app/css/tokens.css`. The user-editable palette of the Custom theme
comes from `settings.customPalette` and is applied by
`app/js/ui/custom.js`. JS registries (`app/js/ui/core.js`,
`app/js/store.js`, `app/js/app.js`) only hold ids, order and
previews — never colors.

## Order & default

1. Ember (default)
2. Focus Classic
3. Monokai
4. Pulse
5. Forest
6. Custom (your colors, Blaze defaults)

New installs, missing or invalid saved `ctheme` values fall back to
Ember. A valid saved choice is never overwritten.

## Canonical dark palettes

| Theme | Background | Surface | Text | Primary | Primary hover | Secondary |
|---|---|---|---|---|---|---|
| Ember | `#171411` | `#29231D` | `#F4EBDD` | `#E6A04B` | `#F2B565` | `#C8753D` |
| Focus Classic | `#0F1720` | `#182535` | `#F3F6FA` | `#5B8DEF` | `#74A3F7` | `#7CB7D9` |
| Custom | `#1E1315` | `#332026` | `#FBEDEB` | `#D6333C` | `#E5484D` | `#E8845C` |
| Monokai | `#272822` | `#272822` | `#F8F8F2` | `#A6E22E` | `#B8ED45` | `#AE81FF` |
| Pulse | `#201318` | `#352028` | `#FCEBF2` | `#CE3372` | `#E64980` | `#F783AC` |
| Forest | `#101A16` | `#1F3027` | `#E8F1EA` | `#78B889` | `#8ACA9A` | `#A3BE8C` |

Monokai's main UI accent is green. Pink (`#F92672`),
orange (`#FD971F`), cyan (`#66D9EF`), purple (`#AE81FF`) and yellow
(`#E6DB74`) stay available for semantic/secondary uses only.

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
chart-5 family); `--color-quaternary` defaults to the secondary hue
(accents it complements). The Custom editor exposes both so users
can diverge them into fully independent accents.

## Semantic chart roles (one metric, one color)

Charts never invent colors per component. Every series references a
role via `Focus.Custom.chartVar(role)`, which resolves to a CSS
variable defined by every theme:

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
| Custom | `#D6333C` (primary) | `#34D399` | `#7CB7D9` |
| Monokai | `#A6E22E` (primary) | `#34D399` | `#66D9EF` |
| Pulse | `#CE3372` (primary) | `#34D399` | `#7CB7D9` |
| Forest | `#78B889` (primary) | `#A3E635` | `#7CB7D9` |

Workouts always follows the theme primary. Calories is a green that
stays distinguishable from the primary (Monokai and Forest pick a
green outside their primary family). Duration is a soft blue. The
recovery triple is `#f97316` / `#0ea5e9` / `#94a3b8` in every theme.

## Central color module (`Focus.Custom`)

`app/js/ui/custom.js` is the one place that turns color values into
CSS. It owns: HEX validation/normalization
(`normalizeHex` accepts `#RGB`/`#RRGGBB`, any case, with or without
`#`; anything else → `null` and is never written to CSS), color math
(`mixHex`, `luminance`, `inkFor`, `hoverFor`), the Custom defaults
(Blaze values, `DEFAULT_CUSTOM_PALETTE`), palette resolution
(`resolveCustomPalette` merges stored values over defaults, drops
invalid entries) and application (`applyCustomPalette` sets inline
CSS overrides; `clearCustomPalette` removes them). Components read
live tokens via `Focus.UI.cssColor`; charts reference roles via
`chartVar`. No component reads `settings.customPalette` directly.

## REST complementary colors

| Theme | Primary | REST accent |
|---|---|---|
| Ember | Amber `#E6A04B` | Soft blue `#78A9D6` |
| Focus Classic | Blue `#5B8DEF` | Muted amber `#D4A04F` |
| Custom | Red `#D6333C` | Muted teal `#4EA8A0` |
| Monokai | Green `#A6E22E` | Purple `#AE81FF` |
| Pulse | Rose `#CE3372` | Muted green `#7FB685` |
| Forest | Green `#78B889` | Muted mauve `#B48EAD` |

Tokens per theme: `--rest` (= accent), `--rest-hover`,
`--rest-background`, `--rest-muted`, `--rest-border`,
`--rest-foreground`. Calendar cells use a `--rest` tint;
Quick Add (`[data-qamode="rest"]`, `#quickRestForm .btn-primary`)
uses the solid token with hover/active/focus-visible/disabled states.

## Fixed semantic chart colors (not themed)

Analytics `Workout / Rest / Missed by day of week` keeps
`#f97316` / `#0ea5e9` / `#94a3b8` so the meaning never flips with
the theme.

## Custom theme: editor, storage and resolution

Custom is the sixth theme and the only editable one. Its palette
lives in `settings.customPalette` (same IndexedDB settings record):

```js
{
  version: 1,
  interface: { primary, secondary, tertiary, quaternary },
  surfaces:  { background, backgroundSecondary, surface, elevated,
               border, textPrimary, textSecondary, textMuted },
  charts:    { workouts, calories, duration,
               recoveryWorkout, recoveryRest, recoveryMissed },
  rest:      { accent }
}
```

Defaults are the retired Blaze values (`DEFAULT_CUSTOM_PALETTE` in
`app/js/ui/custom.js`), so an upgraded user keeps the same look.
Stored values are normalized on load and on backup restore: unknown
sections are dropped, missing fields take the default, invalid HEX
values are replaced by the default. `version` lets a future shape
change migrate instead of guessing.

Resolution flow:

1. `applyCtheme(id)` (`app/js/app.js`) sets `data-ctheme`.
2. It always calls `Focus.Custom.clearCustomPalette()` first, so no
   override leaks between themes.
3. For `custom` only, it calls `applyCustomPalette(resolveCustomPalette(
   settings.customPalette))`, which writes inline CSS variables over
   the `html[data-ctheme="custom"]` block: accents and their hover/
   soft/contrast/shadow variants, surfaces, text, heat tints, chart
   roles and the full `--rest-*` set (hover, tints and ink are derived
   with `mixHex` / `hoverFor` / `inkFor`).
4. `renderCurrent()` re-renders the view; charts re-read the tokens.

Switching to any other theme clears the overrides and keeps the
saved Custom palette intact, so returning to Custom restores it.

### Editor

Settings › Preferences › **Custom colors** opens the editor:
collapsible sections (main interface, background/surfaces/text,
chart colors, REST) with one row per color. Each row has a native
`input[type=color]` swatch, a HEX text field and twelve preset
swatches across the color families. The HEX field accepts `#RGB`
and `#RRGGBB` in any case (with or without `#`), shows an inline
error and never writes an invalid value into the draft. A live
preview next to the controls shows buttons, a progress bar and the
chart roles. **Save** persists and applies, **Cancel** discards the
draft, **Reset to defaults** restores `DEFAULT_CUSTOM_PALETTE` after
confirmation (and only that palette).

The editor never writes CSS directly: it edits a draft object, and
only the shared color module turns values into CSS.

## Add a new chart metric

1. Add the role to `CHART_VAR` in `app/js/ui/custom.js`.
2. Add the CSS variable to **every** theme block in `tokens.css`
   (both light and dark) with a color that fits that theme.
3. If it belongs to the Custom palette, add the field to
   `DEFAULT_CUSTOM_PALETTE.charts` and to the `charts` section of the
   editor (`CUSTOM_SECTIONS` in `views/settings.js`).
4. In the rendering code, pass `Focus.Custom.chartVar("<role>")` as
   the series `color` — never a literal hex value.

## Add a new theme

1. Append `{ id, name, tag, preview }` to `COLOR_THEMES` in
   `app/js/ui/core.js` (order = picker order; Custom stays last).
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
CSS module changes, bump its `?v` in `Focus-Workout-Tracker.html`
(and the matching `@import` in `app/css/app.css` or the `version`
numbers in `app/tests/smoke-test.html` if the test depends on them).

The `preview` runner used during development is a temporary helper
and is not part of the app.
