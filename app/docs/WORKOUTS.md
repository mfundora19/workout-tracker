# How workouts work

Focus logs training as simple daily workout records. Everything lives in your
browser's IndexedDB on this device, works offline, and never sends data
anywhere.

## Logging workouts

- **Multiple workouts per day** are allowed. A day with two sessions shows both
  as compact cards, and daily totals are summed automatically.
- **Each workout can have several types** — pick as many as you want (for
  example **Back + Biceps**). Every type gets its own colored badge, and
  Analytics counts each type separately. Preset types are **Back, Chest, Legs,
  Biceps, Triceps, Shoulders, Forearms, Abs, Walk, Bike, Cardio, HIIT, Other**,
  plus **➕ custom** types with an emoji you choose. Older "Other"/"Strength"
  records keep their styling.
- **Only date and type are required.** Duration, calories and notes are
  optional. Negative values, invalid dates and future dates are rejected.
- **Notes** use simple formatting markers — `**bold**`, `*italic*` and
  `==highlight==` — and render automatically everywhere notes appear: workout
  and calendar notes, My Workouts cards, the calendar day panel, measurement
  tables and group/plan details. A small toolbar and help icon list the three
  markers. User notes are never translated.

## Workout days, active days and streaks

- A **workout day** is a calendar day with at least one workout. Multiple
  workouts on the same day still count as **one** day.
- An **active day** is a calendar day with at least one workout or a logged
  **Rest Day**. Rest days count as active days and never break a streak.
- **Current streak**: consecutive active days ending today — or yesterday if
  today has no record yet, so the streak stays alive until today ends. Only a
  day with neither a workout nor a Rest Day (missed) breaks it.
- **Longest streak** covers your whole history and counts active days.
- The same active-day rule applies everywhere streaks or active-day totals are
  calculated: **Dashboard** (Active days, Best month, weekly/monthly comparisons,
  consistency and streak tiles), **Calendar** (year heatmap best month, month
  summary best workout streak), **Analytics** (monthly and year-over-year
  stats), and the **PDF/Excel reports** (longest/current streak, active days,
  consistency, best month and year comparison). Logged Rest Days count; a day
  with neither a workout nor a Rest Day breaks the streak. **Avg session
  duration** and workout totals stay workout-only. The Dashboard also shows
  consistency rate, frequency (YTD), and this week vs last week / this month vs
  last month comparisons.

## Quick add and adding workouts

- **⚡ Quick add** on the Dashboard has three tabs: **Workout**, **Rest** and
  **Measurement**.
  - *Workout*: date, one or more types, optional duration, calories and notes.
    Notes clear after saving.
  - *Rest*: logs a planned Rest Day (see Recovery below).
  - *Measurement*: use **Add another** to stack a second row on the same date.
    Weight suggests Waist next, and each row has ✕ to remove it. Saving with a
    row left blank asks whether to add only the filled one; saving nothing
    reminds you to enter at least one value.
- Use **+ Add Workout** anywhere, or click a day in the Calendar to open its
  day panel and add, edit or delete workouts.
- Notes on a calendar day can also be stored as a **day note** from the
  Calendar day panel.

## Calendar

- **Year view** shows a GitHub-style heatmap of the whole selected year, with
  monthly cards, best month, calorie goal hits and duration goal hits.
- **Month view** shows each day colored by intensity and recovery state.
  Clicking a day opens the **day panel** with its workouts, notes, rest day,
  measurements and quick actions.
- With no day selected, the **month summary card** shows six tiles in this
  order: **workout days**, **Ave Kcal/Day** (average calories per workout
  day), rest vs missed days, calories, duration, and best workout streak
  (consecutive active days: workouts + logged Rest Days, broken by a missed
  day), centred. The best streak tile shows the number of days above the
  `BEST · WORKOUT STREAK` label. Below them it shows goal days, best training
  day, and buttons to add a workout or measurement. Selecting a day keeps its
  day panel open when you click inside that panel; the month summary returns
  when you click outside the day panel.
- Calendar days use these states: workout (heat intensity), **planned
  recovery** (Rest Day), **Missed** (ended with no workout or rest), and future
  days (not classified yet). Legend entries explain every color.

## Weekly Recovery (planned Rest Days)

- **Rest Days** are planned recovery days with a weekly allowance (default 3,
  configurable 0–6 in **Settings → Recovery**). Unused days are fine — the
  allowance is a maximum, not a requirement. Changing it affects the current
  and future weeks; completed weeks keep their old limit.
- **Missed days** are derived from the absence of a workout or rest record;
  they are never stored as fake workouts. Today never counts as missed.
- A **Missed Days Streak** only a workout resets. Rest days never hide it, and
  logging a Rest Day while a missed run is active is blocked.
- A calendar day is either a workout day or a Rest Day, never both — the day
  panel can convert one into the other with confirmation. Deleting or moving a
  workout that would invalidate a later Rest Day asks to remove that rest day
  too.
- The weekly rest-day allowance is linked to the **Weekly workouts** goal
  (7 days = weekly workouts + rest days): saving 5 weekly workouts allows 2
  rest days, and choosing 2 rest days sets the weekly goal to 5.
- Recovery appears in the Dashboard (Rest days, Missed days, Missed days
  streak, weekly rest allowance), the Calendar (planned recovery legend and
  day panel) and Analytics (Active / Rest / Missed chart).
- Full rules and engine reference: [`RECOVERY-SYSTEM.md`](RECOVERY-SYSTEM.md).

## Goals

Configure goals in **Settings → Goals**; leave a field empty to skip it.

- **Daily calories** and **daily duration** — progress shows on the Dashboard
  for today, lights up on Calendar days that hit the goal (flame / stopwatch
  markers), and feeds Analytics goal hit rates.
- **Weekly workouts** — shown on the Dashboard Goals card. It is linked with
  the Recovery rest-day allowance: **rest days = 7 − weekly workouts** (5
  weekly workouts → 2 rest days). Saving goals sets the allowance for the
  current and future weeks; changing **Settings → Recovery → Allowed Rest Days
  per Week** updates the weekly workouts goal to 7 − allowance. Leaving weekly
  workouts empty keeps the allowance as it is.
- **Target weight** — used by Body Progress for the projected arrival date.

## Measurements and Body Progress

- Measurements are **completely date-based** — record them daily, weekly or
  monthly, whenever you like.
- Built-in measurement types: **Weight, Body Fat %, Height, Waist, Chest, Hips,
  Arm, Thigh**, plus **custom measurements** and custom units. **Neck** lives
  in **Settings → Profile** and still works as a fallback for older Neck
  records.
- Measurement values accept up to **3 whole digits and 2 decimals** for built-in
  types (for example `123.45`, never `1234`) and up to **4 whole digits and 2
  decimals** for custom measurements (for example `1234.56`, never `12345`).
  Custom measurements also offer a **custom unit** option at the end of the
  unit list.
- **Body Progress** has one tab per measurement type in your data. For each
  type the app computes First, Latest, Change, % Change, Average, Lowest,
  Highest and a trend — only from records that actually exist, with no fake
  monthly assumptions.
- The progress chart offers **1 Month / 3 Months / 6 Months / 1 Year** views
  with a trend line and a projection. Projections are estimates with a
  reliability label, a past-projection accuracy check and an outlook for one
  month, three months, six months, year end and your target weight.
- **Insights** summarize the trend, recent readings vs history, month-over-month
  change and outlook, with a Details view for supporting evidence.
- **Body composition** computes BMI, estimated body fat (U.S. Navy method), lean
  mass, fat mass, waist-to-height ratio and their reference ranges from your
  latest valid readings and profile.
- The records table lists the newest readings first; **View all** opens the full
  history.

## BMI and body fat

- **BMI** = weight (kg) ÷ height (m)², categorized with the WHO bands (severe,
  moderate and mild thinness, normal weight, overweight, obesity classes I–III).
  It needs only height and weight.
- **Height lives in Settings → Profile** (it barely changes); a recorded Height
  measurement is only a fallback.
- **Estimated body fat** uses the **U.S. Navy / Hodgdon circumference method**
  (men: waist and neck; women: waist, hips and neck — all vs height). It appears
  only when every required measurement is present; until then the UI tells you
  exactly which one to add. It is an estimate (±3–4%), never a diagnosis.
- BMI and body fat are read together, so a high BMI with low body fat can read
  as athletic rather than overweight.
- Reference range panels show the full WHO BMI bands, body-fat ranges, lean/fat
  mass notes and waist-to-height guidance.

## Tools

- **BMI & Body Fat** tab — prefills from your latest measurements and profile,
  shows BMI, estimated body fat %, lean mass, fat mass and waist-to-height
  ratio, and updates live as you edit the fields.
- **TDEE Calculator** tab — estimates daily calorie needs with
  **Mifflin-St Jeor** and activity levels, prefilled from your profile and
  latest weight, with Gradual (±250), Moderate (±500), Aggressive (±1000) or
  Custom pace and Maintain / Lose / Gain targets. A "How is this calculated?"
  section shows the formula. Edits stay in the calculator and never change your
  saved data. Full contract: [`TDEE-CALCULATOR.md`](TDEE-CALCULATOR.md).
- **Weight Converter** tab — converts between kilograms, pounds, grams and
  ounces instantly.

## Yearly views and comparisons

- The year picker (‹ 2026 ›) switches every view to any year — past or future,
  with or without data.
- Every time the app opens, the year picker starts on the current calendar
  year, and the Dashboard annual milestones, Analytics, Calendar, Body Progress
  and Data overview use that year by default. Choosing another year lasts only
  until the app is reopened.
- **Settings → Week starts on** controls Monday/Sunday alignment for weekly
  summaries and calendar layouts; new and existing installs default to Monday.
- **Dashboard** compares the selected year with the previous year over the
  same cumulative period: from Jan 1 through the end of the current half-month
  (day 15 or the last day of the month), so the comparison advances quincena by
  quincena and covers the full year at year end; completed years compare full
  calendar years. It also shows annual milestones (active days, training hours,
  active weeks) and personal records (longest session, best week time, peak
  intensity, best session calories).
- **Analytics** shows monthly workout counts, duration and calories, average
  calories per workout, average workout duration, workouts by day of week,
  workout types, Active / Rest / Missed, daily goal hit rates, and lets you
  compare **any two years** (monthly bars, cumulative lines, totals with
  differences). The comparison appears only when both years have data; for an
  in-progress year it compares equivalent elapsed periods.
