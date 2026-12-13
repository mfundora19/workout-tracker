# Dashboard — Focus Workout Tracker — Complete Reference

> Reference for an LLM or a new developer.
> Describes what the Dashboard view shows, what each metric means, how it is
> calculated, where each piece of code/CSS/HTML lives, and which edge cases exist.
> Everything is local with no network: IndexedDB + pure in-memory calculation.

Last review: 2026-12-13. Example data year in comments/tests: 2026.

---

## 1. What the Dashboard is

- Entry view (`#/dashboard`, `App.currentView = "dashboard"`).
- Topbar title: `Dashboard` / subtitle `Your year at a glance` (`app/js/app.js` → `VIEW_META`).
- Goal: answer “how is my year going?” on one screen.
- Everything recalculates on each render (`renderCurrent()` → `Focus.UI.renderDashboard()`).
  No calculation cache: `Focus.Stats` and `Focus.Insights` are pure over in-memory arrays.

DOM structure (see `Focus-Workout-Tracker.html`):

```html
<section id="view-dashboard">
  <div id="dashGreeting"></div>
  <div id="backupBanner"></div>
  <div id="dashGrid"></div>
</section>
```

`renderDashboard()` (`app/js/ui/views/dashboard.js`) fills `dashGreeting` + `dashGrid`.

Vertical order of `dashGrid` (top to bottom):

1. `Quick add` (wide card `big-card`)
2. `Personal Records & Milestones` (single full-width `big-card records-card`)
3. KPI row: `.dash-stats` with 3 or 4 cards:
   `"{year} totals"` + `"Streaks"` + (`"{year} vs {prevYear}"` only when the prior year has data) + `"Goals"`
4. `.dash-compare` with 2 large cards: `"This week"` + `"This month"`
5. `.dash-charts` with 2 cards: current-month calendar + `"Body Measurements"`
6. `"Recent activity"` (wide card with the last 3 training days)

CSS layout: `app/css/dashboard.css` (`#dashGrid { display:grid; gap:16px }`,
`.dash-stats` 4 columns, `.cols-3` when no prior year,
`.dash-compare` and `.dash-charts` 2 columns → 1 column at `max-width:1200px`
in `app/css/responsive.css`). Staggered entrance only on view enter
(`state.dashEnter`, `markDashEnter()` in `app/js/ui/core.js`,
animation in `app/css/motion.css`, class `.dash-enter`). Data re-renders do not re-animate.

---

## 2. Input data and global state

### 2.1. Workouts — `Focus.Store.workouts`

In-memory array loaded from IndexedDB (`focus-tracker`, stores `workouts`,
`measurements`, `settings`, see `app/js/store.js`).

Workout schema (created by `makeWorkout()`):

```js
{
  id: "id-...",          // uid(), IndexedDB keyPath
  date: "YYYY-MM-DD",   // local ISO, validated with validISODate()
  type: "Back, Biceps", // string normalized by normalizeTypes(), or "Other"
  duration: 45 | null,  // minutes, Number >= 0, null when empty
  calories: 420 | null, // kcal, Number >= 0, null when empty
  notes: "",
  createdAt, updatedAt   // ISO timestamps
}
```

Critical rule: **one calendar date = one Active Training Day**.
Several logs on the same day count as 1 active day, but sum calories/duration.
See `dayAggregates()`, `workoutDays()` in `app/js/stats.js` and
`activeDaySet()` in `app/js/insightsEngine.js`.

Types: `type` can hold several comma-separated types (`"Back, Biceps"`).
Each type counts separately in distributions. Known types + colors/emoji
in `TYPE_STYLES` (`app/js/ui/core.js`): Back, Chest, Legs, Biceps, Triceps,
Forearms, Abs, Walk, Bike, Cardio, HIIT + legacy (Strength, Arms, Running,
Walking, Cycling, Swimming, Sports, Other). Unknown → hash color from
`PALETTE`, emoji `🔹`.

Duration storage is minutes. Missing, null, non-finite or negative
durations/calories are never treated as zero.

### 2.2. Measurements — `Focus.Store.measurements`

```js
{ id, date:"YYYY-MM-DD", type:"Weight"|"Waist"|..., value:Number, unit:"lb"|"kg"|"cm"|"in"|..., notes }
```

The Dashboard only uses `Weight` and `Waist` for the Body Measurements card.
Validity: real ISO date, finite value > 0, convertible to display unit
(see `latestNOfType()` in `app/js/stats.js`).

### 2.3. Relevant settings — `Focus.Store.settings`

Defaults in `Store.init()` (`app/js/store.js`):

```js
{
  selectedYear: null,       // visible year, chosen in topbar year-picker
  weekStartsOn: "monday",   // or "sunday" — affects This week + calendar + milestones
  weightUnit: "lb",         // display unit for Weight
  goals: {
    calPerDay: null,        // kcal/day, e.g. 600
    durPerDay: null,        // min/day, e.g. 45
    workoutsPerWeek: null,  // active days/week, e.g. 4
    weight, goalWeightUnit   // not used in Dashboard
  },
  theme, ctheme:"ember", animations:true, ...
}
```

`goals` is edited in Settings (`action save-goals` in `app/js/app.js`).
When `calPerDay` and `durPerDay` are `null`, `dailyGoalStatus()` returns an empty `Map`.

### 2.4. Year and “today”

- Visible year: `Focus.App.year()` = `Number(settings.selectedYear)`.
- Today: `Stats.todayISO()` (local `YYYY-MM-DD`, tz-safe with `parse()`/`toISO()`).
- This week / This month are computed against `todayISO()`, but filtered to the visible year:
  `yearWk = all.filter(w => yearOf(w.date) === year)`.
- Milestones use `refISO = todayISO()` for the current year; past/future years use calendar totals.

---

## 3. Block by block

### 3.1. Greeting — `#dashGreeting`

Code: `renderDashboard()` in `app/js/ui/views/dashboard.js`.

- Local hour: `<12 Good morning`, `<18 Good afternoon`, else Good evening.
- With data: `"You've logged <b>N active days</b> in YEAR — X kcal burned so far."`
  - days = `yearlyStats(all, year).days` (distinct dates)
  - kcal = annual sum with `toLocaleString()`.
- Without data: `"No workouts recorded in YEAR yet. Start by adding your first one."`

### 3.2. Quick add — `.card.quick-add.big-card`

Code: `quickAddCardHTML()` + wiring in `app/js/app.js` (`initQuickAdd()`).
UI state: `state.qaMode` (`"workout"` | `"measurement"`), `state.qaMeasTypes` (e.g. `["Weight"]`).
REST is the first Quick Add activity (`openRestForm()` in `forms.js`, validated by
`Recovery.canRegisterRest` at the store layer; duration/calories hidden and
ignored, optional notes kept). Full rules: `docs/RECOVERY-SYSTEM.md`.

### 3.3. Personal Records & Milestones — `.card.big-card.records-card`

Single full-width card directly below Quick Add. Same horizontal bounds as
Recent Activity. Two internal sections, no fixed height. Theme tokens only.
Stacks on narrow screens (`.rec-grid` 4→2→1, `.mile-grid` 3→1).

Code:

- Engine: `app/js/insightsEngine.js` (`Focus.Insights`) — pure, no DOM.
- Card: `recordsMilestonesCardHTML(year, today, all, weekStartsOn)` in `dashboard.js`.
- Styles: `.records-card`, `.rec-grid`, `.mile-grid`, `.mile-bar` in `app/css/dashboard.css`.

#### Personal Records (full history)

Uses every valid workout ever stored, not only the selected year.

| Record | Formula | Display | Empty state |
|---|---|---|---|
| Longest session | max valid `duration > 0`; tie = earliest date, then smallest id | `fmtDuration()` + `prettyDate()` | `Not available` + `No duration recorded yet.` |
| Best week · time | max weekly `sum(duration)` grouped by `weekStartOf(date)`; tie = earliest week | `fmtDuration()` + week range | `Not available` + `No duration recorded yet.` |
| Peak intensity | max `calories / duration` (kcal/min) over sessions with both values valid; tie = earliest date, then smallest id | `12.4 kcal/min` + date + `kcal / duration` | `Not available` + `Needs calories + duration.` |
| Best session · calories | max valid `calories > 0`; missing never zero; tie = earliest | `850 kcal` + `prettyDate()` | `Not available` + `No calorie data recorded yet.` |

Week grouping respects `weekStartsOn` (Monday default, Sunday optional).
Week range format: `Jun 8–14, 2026` (same month) or `Jun 28 – Jul 4, 2026`.

#### Annual Milestones (selected year)

Three independent metrics, sequential and dynamic:

- Active Training Days: `count(distinct dates in year)`
- Training Hours: `sum(valid minutes in year) / 60`
- Active Weeks: `count(distinct weekStarts with ≥1 active day in year)`

Sequences (initial, not fixed goals):

```js
DAYS:  [10,25,50,75,100,125,150,175,200,225,250,275,300,325,350,365]
HOURS: [8,15,25,40,60,80,100,125,150,175,200,225,250,275,300]
WEEKS: [2,4,6,8,10,12,16,20,24,28,32,36,40,44,48,52]
```

Selection rule: `next = first sequence value > current`. Never shows a
completed threshold as next. Completed year shows completed state.

Dynamic annual maximum:

- Days: `current + remaining eligible dates`.
  Remaining = dates in year, not yet active, not in the past, including today
  when today is still open. Current year uses real local dates.
  Past/future year caps at `daysInYear` (365/366). Example: Dec 10, 100 days,
  today counted, 21 dates left → max 121, target capped from 125 to 121.
- Weeks: `current + remaining eligible weeks`.
  Weeks are distinct `weekStart` buckets intersecting the year.
  Remaining = buckets with `weekEnd >= today` and not yet counted.
  Past/future caps at `weeksInYear` (52/53, Monday or Sunday convention).
- Hours: no calendar maximum. Adaptive pace strategy (see below).

Hours adaptive target (deterministic, stable):

1. Past/future year: plain next standard (or completed).
2. Current year with `<14` elapsed days or `current <= 0`: next standard.
3. Else: `pace = current / (elapsedDays/7)`,
   `estimated = current + pace * remainingWeeks`.
4. When `next <= estimated * 1.25`: keep `next`.
5. Else adapt down to `ceil((current+0.001)/5)*5` (next 5-hour mark above
   current). When even that exceeds `estimated*1.25 + 5`, fall back to
   `floor(current)+1` (next whole hour). Target always `> current`.

Stability: target moves forward monotonically; it changes only when the
milestone is hit, data is edited/deleted, the year changes, or the standard
becomes clearly unreachable. Never oscillates backward.

Progress display per milestone:

```js
Progress = current / target * 100  // clamped 0..100
```

Shows `current / target`, `remaining to go`, and a compact bar
(`.mile-bar` + `.mile-fill`, `.done` = success color when completed).
Hours use one decimal when needed; days/weeks are integers.
January resets automatically because every value derives from the selected
year's records; history is never deleted.

Formulas live in `Focus.Insights`:

- `personalRecords(workouts, {weekStartsOn})`
- `activeDaySet(workouts, year)`, `trainingHours(workouts, year)`,
  `activeWeekMapForYear(workouts, year, weekStartsOn)`
- `weeksInYear()`, `weekStartOf()`, `maxReachableDays()`, `maxReachableWeeks()`
- `selectDaysMilestone()`, `selectHoursMilestone()`, `selectWeeksMilestone()`,
  `annualMilestones()`, `nextInSeq()`, `progressFor()`

### 3.4. Card `{YEAR} totals` — `statCard({title: year+" totals"})`

Source: `Stats.yearlyStats(workouts, year)`. Activity counts use active days,
not log counts (one-session-per-day rule).

| Row | Definition |
|---|---|
| Active days | distinct dates in year · ⓘ one day counts once, no matter how many exercises or types it holds |
| Avg session duration | `sum(valid minutes) / active days`, `fmtDuration()` rounded to the minute, `—` when no valid duration · ⓘ average time per active training day |
| Duration | annual minutes (`fmtDuration()`) |
| Avg active days / month | `days / 12`, 1 decimal |
| Best month | month with most `days`, `"Jan (12d)"`, `—` when empty |
| Rest days | valid REST dates in year within the recovery tracking period · ⓘ planned recovery, starts at activation |
| Missed days | completed eligible dates with no workout or rest · ⓘ tracking starts at activation, today/future excluded |

### 3.5. Card `Streaks`

Source: `Stats.streaks(all)` (full history) + `Insights.consistencyRate(all, year)` + YTD frequency.
Current streak ends today (or yesterday when today is still open).
Frequency = activity-day (workout + valid rest) share of elapsed days since
Jan 1 or the recovery activation date (see `docs/RECOVERY-SYSTEM.md`).
Consistency rate = consistent weeks (≥1 workout or valid rest) over eligible
elapsed weeks. Training-only metrics (records, milestones, hours) never count rest.
Rows with ⓘ open the shared info popover (click, hover, keyboard focus; Esc/outside-click/blur closes).

### 3.6. Card `{YEAR} vs {PREV}` — only when `prev.workouts > 0`

- Active days: `"cur vs prev"` + `deltaPill(diff)`.
- Calories, Duration: same pattern (duration uses `fmtDuration`).
- Longest streak: text only, no pill.
- `.dash-stats.cols-3` when hidden.

### 3.7. Card `Goals`

Only configured rows (non-null). Daily calories/duration come from
`dayAggregates(today)` + `dailyGoalStatus()`. Weekly target uses active days:

- `Active days (this week)` = `weeklyStats(...).cur.days` vs `goals.workoutsPerWeek`.
- `Rest days (this week)` = valid rests used vs the current weekly allowance
  (`weeklyRestRow()`), always shown — a quota, not a requirement.

### 3.8. Large cards `This week` / `This month` — `.period-card`

Hero shows active days (not log counts):

- Week: `weeklyStats(yearWk, today, weekStartsOn)` → `value = cur.days`,
  `pct = pctVsPrev(cur.days, prev.days)`, tip `"Last week: N active days"`.
- Month: `monthlyStats(all, year)[month-1]` → `value = mStats.days`,
  `pct = pctVsPrev(cur.days, prev.days)`.

Nine tiles each (same order):

1. `Missed days streak` (centralized engine value, no pill, tooltip explains the reset rule)
2. `Calories`
3. `Duration`
4. `Avg kcal / active day` (`calories/days`, null → `—`)
5. `Avg time / active day` (`duration/days`, null → `—`)
6. `Calories / day` (`calories/daysInPeriod`)
7. `Week streak` / `Current streak` (no pill)
8. `Best day` (date only; kcal comparison on hover)
9. `Best streak`

`metricTile()` rules: `null` or empty → `—` without pill; hover 0.3s reveals
`data-prev` via `Charts.showTipHTML()`.

### 3.9. Month calendar — `.dash-month`

Reuses `UI.monthCellsHTML(year, month, {linkDays:true})` — the Calendar's own
renderer, so heat, goal badges and best-day ring always match.

### 3.10. Body Measurements

`Weight` + `Waist`, last 3 valid readings each (`latestNOfType(...,3)`),
drawn by `dumbbellChart()` as dots in chronological order (oldest left,
latest right in accent; position encodes time, values live in the hover
tips). Full analysis lives in Body Progress.

### 3.11. Recent activity

`recentDays(all,3)` + `recentRows()`. Tapping a row opens that day in Calendar.

---

## 4. Formatting and utilities

In `app/js/stats.js`:

- `fmtNum(n, dp=0)`, `fmtDuration(min)`, `fmtDelta(n)`, `pctVsPrev(cur,prev)`
- `shortDate()`, `prettyDate()`, `weekdayName()`
- `dayAggregates()`, `longestRestStreak()`, `longestStreakInSet()`
- `addDays()`, `monthRange()`, `daysInMonth()`, `dayOfYear()`, `validISODate()`

In `app/js/insightsEngine.js`:

- `fmtHours()` is local to the card (hours display only).

---

## 5. File map

| What | File | Symbol |
|---|---|---|
| Shell HTML, `#dashGreeting`, `#dashGrid`, script order | `Focus-Workout-Tracker.html` | `view-dashboard` |
| Dashboard render + records/milestones card + pills + hover | `app/js/ui/views/dashboard.js` | `renderDashboard()`, `recordsMilestonesCardHTML()`, `periodCard()`, `metricTile()`, `goalsCardHTML()` |
| Pure stats (streaks, weekly, monthly, yearly, rest, formats) | `app/js/stats.js` | `yearlyStats()`, `weeklyStats()`, `streaks()`, `dayAggregates()`, `latestNOfType()` |
| Pure records + milestones engine (no DOM) | `app/js/insightsEngine.js` | `Focus.Insights.personalRecords()`, `annualMilestones()` |
| Persistence, workout/measurement schema, settings | `app/js/store.js` | `Store.workouts`, `makeWorkout()`, `normalizeTypes()` |
| Navigation, year-picker, quick-add, `openDayISO` | `app/js/app.js` | `VIEW_META`, `showView()`, `renderCurrent()` |
| Shared state, type styles, themes | `app/js/ui/core.js` | `state`, `TYPE_STYLES`, `markDashEnter()` |
| Dumbbell chart + shared tooltip | `app/js/charts.js` | `dumbbellChart()`, `showTipHTML()` |
| Month cells renderer reused by Dashboard | `app/js/ui/views/calendar.js` | `monthCellsHTML()` |
| Dashboard layout + records/milestones styles | `app/css/dashboard.css` | `#dashGrid`, `.records-card`, `.rec-grid`, `.mile-grid`, `.mile-bar` |
| Responsive + entrance animation | `app/css/responsive.css`, `app/css/motion.css` | `@media 1200px`, `.dash-enter` |
| CSS manifest + `?v=` | `app/css/app.css` | `@import` chain |
| Contract tests (engine + 9 tiles + order + responsive hooks) | `app/tests/smoke-test.html` | `Focus.Insights` asserts, `records-card`, `period-card` |

Scripts use manual `?v=` (e.g. `insightsEngine.js?v=2`, `dashboard.js?v=3`,
`app.css?v=32`); bump in `Focus-Workout-Tracker.html` and `smoke-test.html`
when Dashboard changes. App version via `python app/tools/bump-version.py`.

---

## 6. Interactions

- Sidebar → `showView()`; entering Dashboard sets `dashEnter` for animation.
- Year-picker → `App.setYear()` → persist `selectedYear` → re-render (milestones reset by year).
- `Add Workout` → workout modal. Quick Add edits/deletes trigger `Store.notify()` → re-render (records + milestones update).
- Pills with `data-prev` → 0.3s hover shows prior value; follows cursor.
- Month days + Recent rows → `openDayISO()` → Calendar day-panel.
- Import/edit/delete (including historical import) recomputes everything; no derived cache.

---

## 7. Edge cases (do not break)

1. Empty year → greeting empty, records `Not available`, milestones at first step (10 / 8h / 2w), heroes `0`, tiles `—`.
2. No prior year → no vs card, `.dash-stats.cols-3`.
3. No goals → Goals card shows the rest-days quota row (or the no-goals message before recovery existed).
4. `Missed days streak = 0` stays visible (`no missed days right now`), never `—`.
5. Averages with no active days → `—` without pill.
6. Best day with no data → `—`; single side → no pill.
7. Jan/Dec cross-year weeks/months use `addDays()` + `monthRange(prevYear,12)`.
8. Future dates never count as rest or missed; today stays pending until recorded.
9. Multi-type `"Back, Biceps"` counts once for active days/weeks, once per type for badges.
10. Invalid measurements/durations/calories ignored, never zero.
11. Duplicate dates (legacy/import) count once for active days.
12. December cap: `target <= maxReachable`; completed year shows completed, never impossible.
13. Hours target never `<= current`; never jumps backward.
14. 52/53-week years handled via real `weeksInYear()` buckets.

---

## 8. Reading example (2026 seed)

- Greeting: `"You've logged 92 active days in 2026 — 61,005 kcal burned so far."`
- Totals: `92 active days / 61,005 / Best month Apr (24d)`.
- Records (seed has no durations): longest `Not available`, peak intensity `Not available` (needs calories + duration), best calories from max day.
- Milestones on Aug 12: days `92 / 100`, hours adapted, weeks from distinct weeks.
- This week hero: `N active days ▲/▼ % vs last week`.

---

## 9. For an LLM: how to extend without breaking

- New period metrics → `periodMetrics()` + one `metricTile()` in `periodCard()`; update “9 tiles” test.
- New record → `personalRecords()` + one `rec-item` in `recordsMilestonesCardHTML()`; update “4 records” test.
- New milestone → add sequence + selector + one `mile-item`; update “3 milestones” test.
- New calculations → pure functions in `stats.js` or `insightsEngine.js` `(workouts,...)`, never read `Store` inside.
- New styles → `dashboard.css` (card) or `lists.css` (reusable tiles); bump `?v=` in `app.css` + HTML/tests.
- Verify with headless Chrome runner → `PULSE-SMOKE-RESULT pass=... fail=0`.
- Never count logs, exercises or types as separate active days/weeks.
- Keep Personal Records on full history; keep milestones year-aware.
- Keep docs in English and in sync with shipped code.
