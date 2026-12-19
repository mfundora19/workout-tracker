# Weekly Recovery System — Focus Workout Tracker — Complete Reference

> Reference for an LLM or a new developer.
> Describes what the recovery system tracks, how each date is classified, how
> the engine, storage, Quick Add, Calendar, Dashboard and Analytics fit
> together, where each piece of code lives, and which edge cases exist.
> Everything is local with no network: IndexedDB + pure in-memory calculation.

Last review: 2026-12-13. Example data year in comments/tests: 2026.

---

## 1. What the system is

- Planned **Rest Days** with a weekly allowance (default 3, configurable 0–6).
- **Missed Days** derived from the absence of records — never stored as fake workouts.
- A **Missed Days Streak** that only a workout resets. REST never hides it.
- One source of truth: `app/js/recoveryEngine.js` (`window.Focus.Recovery`).
  UI layers (Quick Add, Calendar, Dashboard, Goals, Analytics) never re-implement
  the rules; they call the engine and render the result.

Key files:

| Area | File |
|---|---|
| Engine (pure, DOM-free) | `app/js/recoveryEngine.js` |
| Storage, migration, `rests` store | `app/js/store.js` |
| Quick Add REST + notes + conversions | `app/js/ui/shared/forms.js`, `app/js/ui/views/dashboard.js` (Quick Add card), `app/js/app.js` (delegation) |
| Settings tab | `app/js/ui/views/settings.js` |
| Calendars | `app/js/ui/views/calendar.js`, `app/css/calendar.css` |
| Dashboard metrics | `app/js/ui/views/dashboard.js` |
| Analytics chart | `app/js/ui/views/analytics.js` |
| Chart hook | `app/js/charts.js` (`stackTip`) |
| Tests | `app/tests/smoke-test.html`, runner `app/scripts/run-smoke.mjs` |

---

## 2. Daily states

| State | Meaning |
|---|---|
| `WORKOUT` | A valid training session exists for the date. |
| `REST` | A valid, permitted Rest record exists for the date. |
| `MISSED` | The day ended with no valid Workout or Rest record. |
| `PENDING` | Temporary: the date has not finished (today without a record, or a future date). Never stored, never charted. |

Rules:

- One canonical state per local calendar date (`YYYY-MM-DD`, local time, no UTC).
- One or more training components on one date = one `WORKOUT` day.
- REST is a separate daily activity state, **not** a workout type. It is stored
  in its own `rests` object store, never as `workoutType: "REST"`.
- Future dates are never `MISSED`. Today without a record is `PENDING`.
- Dates before the activation date are outside tracking (`PRE` internally).

Definitions:

- **Active Training Day** = a date with a valid workout. Workout-only.
- **Rest Day** = a date with a valid recovery record accepted by the engine.
- **Missed Day** = an eligible, completed date with neither record.
- **Activity Day** = `WORKOUT` or valid `REST`. Used for consistency/frequency only.
- **Active Week** = a week with ≥1 Active Training Day.
- **Consistent Week** = a week with ≥1 Workout or valid Rest.

`Activity Day = Workout Day + Valid Rest Day`, but
`Active Training Day = Workout Day only`.

---

## 3. Activation and migration

- First run after the feature ships persists a permanent activation date
  (`settings.recovery.activationDate`, local `YYYY-MM-DD`) plus
  `allowedRestPerWeek: 1`, an empty policy `history`, and a schema version.
- The timestamp is generated once and never reset on later starts.
- IndexedDB migrates v2 → v3: creates the `rests` store (`keyPath: "date"`),
  preserves every workout/measurement, stays idempotent, never clears data.
- Nothing before activation is reclassified: no retroactive REST/MISSED, no
  workout rewrites, no streak recalculation. Days before activation inside the
  activation week count as outside tracking, not as `MISSED`.

---

## 4. Weekly allowance and policy history

- `Allowed Rest Days per Week`: integer 0–6 (default 3). Always leaves room
  for ≥1 required workout day (0→7 workouts … 6→1 workout).
- **Linked to Weekly workouts:** the allowance is the complement of the
  weekly workouts goal (`rest days = 7 − weekly workouts`). Saving 5 weekly
  workouts in Settings → Goals sets a 2-rest-day allowance; changing the
  allowance in Settings → Recovery sets `workoutsPerWeek` to `7 − allowance`.
  On startup and backup restore, a saved weekly workouts goal reconciles the
  current and future allowance; completed weeks keep their history.
- The number is a **maximum allowance**, not a requirement.
- Changing it affects the current and future weeks only. Completed weeks keep
  the limit that applied to them via the policy `history`
  (`[{ weekId, limit, changedAt }]`), looked up per week
  (`getPolicyForWeek`). Existing valid rests are grandfathered and never
  silently invalidated; if the new limit is already exhausted, further REST is
  blocked with the remaining quota shown as 0.
- Formula: `Remaining = max(0, CurrentLimit − ValidRestsUsedInWeek)`.
  Remaining quota alone never authorizes REST — the missed-streak rule is
  always checked separately.

---

## 5. Engine API (`window.Focus.Recovery`)

Pure functions over explicit inputs (`recoveryCtx()` supplies
`{ workoutSet, restSet, activationDate, today, weekStartsOn, recovery }`):

- `classifyDay(date, ctx)` → `WORKOUT | REST | MISSED | PENDING | PRE`.
- `canRegisterRest(date, ctx, opts)` → `{ ok, code, message, remaining, … }`.
  Codes: `REST_ALLOWED`, `BEFORE_ACTIVATION`, `FUTURE_DATE`,
  `WORKOUT_ALREADY_EXISTS`, `REST_ALREADY_EXISTS`, `WEEKLY_LIMIT_REACHED`,
  `MISSED_STREAK_ACTIVE`, `INVALID_DATE`. When quota and streak both block,
  the streak code wins — the user must see the streak explanation, never
  just the quota.
- `getWeeklyRestUsed(restSet, weekId, weekStartsOn)`, `weekIdOf(date, weekStartsOn)`,
  `getPolicyForWeek(date, recovery, weekStartsOn)`.
- `computeMissedStreak(ctx)` → `{ streak, … }` (see §6).
- `yearRecoveryStats(year, ctx)` → `{ restDays, missedDays }` (tracking period only).
- `weekdayBreakdown(year, ctx, weekStartsOn)` → `{ days, per, order }` for Analytics.
- `consistentWeeks(workouts, restSet, year, …)` → consistent-week stats.
- `Store.addWorkout`/`updateWorkout` never create a second state for a date:
  saving a workout form on a rest date converts the rest (notes kept); moving
  a workout onto a rest date converts that rest too. Moving a workout *off*
  a date runs `impactOfWorkoutRemoval` first — same block-or-confirm-with-
  resolution rule as deletes (§7.5), never silent invalidation.
- Imports (`planImport`/`importRecords`) never stack a workout onto a rest
  date: such rows become `plan.workouts.conflicts` (shown with ⛔ in the
  preview, counted in totals, skipped on execute). Convert the rest day in
  the Calendar first, then import again.

Persistence validates through the same engine: `Store.addRest` runs
`canRegisterRest` at the data layer, so UI disabling alone is never trusted.

---

## 6. Missed Days Streak (definitive)

The streak = the uninterrupted run of `MISSED` days after the most recent
`WORKOUT`.

- **A** — a completed day with no record starts/increases the streak.
- **B** — only a valid `WORKOUT` resets it.
- **C** — `REST` never counts as missed and never clears an active streak.
- **D** — REST is blocked while a streak is active, even with quota left.
- **E** — REST *before* the first missed day is valid (Mon workout, Tue+Wed rest
  with allowance 2, Thu missed → both rests stand, streak starts Thu).
- **F** — week/month/year boundaries never reset the streak (5 missed days,
  new week starts, Monday REST is still blocked).
- **G** — after a workout the streak resets and REST is allowed again (subject
  to quota).

Valid rests do not increment the count and are eligible only before an active
missed run begins. Retroactive REST on an older missed date is validated
chronologically: allowed only if no earlier missed day sits between the latest
prior workout and the requested date (second consecutive missed day → blocked).

---

## 7. Quick Add, notes, conversions

- REST is the **first** Quick Add option. With REST selected, duration/calories
  are hidden and ignored; only optional notes are kept. Workout types keep
  optional notes via a Notes button next to Calories (popup, length-limited,
  saved on the record, preserved across conversions and edits).
- Blocked REST shows the concrete reason (quota exhausted with used/allowed
  counts, or active missed streak with the reset-a-workout-first explanation).
- REST → WORKOUT: register a workout on the date; the rest record is removed,
  notes transfer, usage counts and streaks recalculate. Never two states/day.
- WORKOUT → REST: allowed only if every eligibility rule passes; when the
  workout holds training data, an explicit confirmation explains what is
  removed. Notes survive. All changes are atomic at the store layer.

---

## 8. Calendars

Main Calendar and Dashboard Calendar share the same engine classification:

- `WORKOUT` — full theme intensity; `REST` — theme-derived complementary color
  (`color-mix` from the active theme's `--rest` token, ~42–45%), readable date/ink,
  no blanket `opacity`; `MISSED` — muted, distinct from future/pre-activation.
- Dates before activation are never marked; future dates stay neutral.
- Shared legend + tooltips; selecting REST shows notes, selecting MISSED offers
  the retroactive workout/rest correction flow (validated by the engine).

---

## 9. Dashboard

- **This Week / This Month**: first tile is `Missed days streak` (engine value,
  no comparison pill, tooltip explains the rule). The old rest-streak logic is gone.
- **Year Totals** gains `Rest Days` and `Missed Days` (eligible completed dates
  only; conversions adjust both directions; selected-year aware).
- **Streaks card**: Consistency Rate counts consistent weeks (workout or valid
  rest within the selected year, up to today and since activation) over
  eligible elapsed weeks; Frequency counts activity days (workout + valid rest)
  over elapsed days since Jan 1 or activation, up to today.
- **Training-only metrics stay workout-only**: Active Training Days/Weeks,
  Training Hours/Duration, Calories, Personal Records, milestones.
- **Goals card**: `Rest days (this week)` as `used / allowed` plus remaining —
  a quota indicator, shown even with no training goals; limit 0 is stated.

---

## 10. Analytics

- Chart directly below Daily Goals: **Active / Rest / Missed** — stacked bars Mon–Sun in the configured week order.
- Fixed semantic colors: workout `#f97316` orange, rest `#0ea5e9` blue,
  missed `#94a3b8` gray (identical in legend, segments and tooltip swatches).
- Stack totals = eligible days per weekday; hovering any segment shows the
  whole column: workout/rest/missed counts + rates and the eligible denominator.
- Today is included once it is already classified as `WORKOUT` or `REST`;
  an unfinished `PENDING` today stays out.
- Year filter applies; years fully before activation (or with zero eligible
  days) render an empty state naming the year and the tracking start.
- Implemented via a `stackTip(i, label, series, colors)` hook in
  `Charts.barChart` (`app/js/charts.js`).

---

## 11. Refresh and lifecycle

- `Store.notify()` re-renders the current view after every mutation, so
  Quick Add, Calendar, Dashboard, Goals and Analytics never go stale and no
  full reload is needed. A mutation that fires while a modal is open defers
  its refresh (`renderPending`) and the modal shell flushes it on close, so
  the page behind a rest/workout dialog is always current afterwards.
  No duplicate listeners, no cached metrics.
- Day rollover while open: `app/js/app.js` re-renders on `visibilitychange` /
  `window focus` when the local date changed (skipped while a modal is open),
  so newly finished days derive their `MISSED` state on return.
- Conversions and deletions that affect later rests go through
  `impactOfWorkoutRemoval`: block or confirm, never silently delete.

---

## 12. Testing

Run: `"$FREEBUFF_BUN" app/scripts/run-smoke.mjs` (serves the repo on
`127.0.0.1:8931`, drives headless Chrome, posts `PULSE-SMOKE-RESULT pass=N
fail=M`). Fixed smoke date `2026-08-12T12:00:00`; seed 92 workouts /
58 measurements stays intact; remove `smoke-result.log` afterwards.

Coverage (all in `app/tests/smoke-test.html`, engine tests DOM-free):

- Settings/migration: first activation, default 3, bounds 0–6, invalid values,
  mid-week changes, grandfathering, restart persistence, workout preservation.
- Classification: before/on/after activation, future, today PENDING/WORKOUT/REST,
  completed WORKOUT/REST/MISSED, duplicates, workout/rest conflict.
- Weekly limits: 0–6, exhaustion, consecutive rests, conversion effects,
  raise/lower mid-week behavior.
- Streak scenarios A–G (§6) incl. week/month/year/activation boundaries and
  app-reopen derivation.
- Retroactive: missed→workout, first-missed→rest valid / second→blocked,
  historical policy lookup, deletion impact, notes preservation, rollback.
- Quick Add: REST first and separate, no duration/calories stored, notes for all
  types, limit/streak feedback, both conversions, no double state.
- Calendars: both views, three states, theme-derived color, legend, correction actions.
- Dashboard: streak tiles, year totals, consistency/frequency with rest,
  training-only invariants, goals quota, tooltips.
- Analytics: placement, order, colors, legend, totals, current-day workout/rest inclusion, pending-today exclusion, tooltip counts/rates,
  year filter, pre-activation empty state, responsive viewBox charts.
- Regression: full existing suite (imports, exports, PDF, themes, body
  measurements, progress engine) runs unchanged.

---

## 13. Known limitations

- No background jobs: a fully closed app derives missed days on next
  start/focus instead of at midnight.
- Recovery stats begin at activation; earlier history contributes only to
  training metrics.
- REST notes length follows the shared notes cap; rest records carry no
  duration, calories, or exercise data by design.
