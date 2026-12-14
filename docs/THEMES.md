# Focus Themes — Canonical Palettes & REST Accents

Six color themes. Single source of truth: `app/css/tokens.css`.
JS registries (`app/js/ui/core.js`, `app/js/store.js`, `app/js/app.js`)
only hold ids, order and previews — never colors.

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
`--color-secondary-accent`, plus status (`--success`, `--warn`,
`--danger`, `--info`), `--disabled-*`, `--focus-ring`, heat
(`--heat-1..4`), charts (`--chart-1..5`) and REST (below).
Legacy names (`--bg`, `--surface`, `--accent`, …) map to the same
values so old code keeps working.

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

## Add a new theme

1. Append `{ id, name, tag, preview }` to `COLOR_THEMES` in
   `app/js/ui/core.js` (order = picker order).
2. Add the id to `CTHEMES` (`store.js`) and `COLOR_THEME_IDS`
   (`app.js`).
3. Add `html[data-ctheme="<id>"]` + `[data-theme="dark"]` blocks in
   `tokens.css` with the full contract above, including `--rest-*`.
4. Add smoke coverage (order, primary, rest accent).
