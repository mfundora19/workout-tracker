# My Workouts — reusable planning system

My Workouts is a **planning system** between Analytics and Data. It never
creates training records: a Weekly Plan is not evidence of training, and a
Planned Rest Day is not a registered REST record.

## Layers

| Layer | Owns | Lives in |
|---|---|---|
| Exercises | Name, description, muscles, difficulty, equipment, instructions, notes | `mw_exercises` store |
| Workout Groups | Name, muscles, difficulty, ordered exercise configs (sets, reps/duration, rest) | `mw_groups` store |
| Weekly Plans | Name, seven-day template; per-day group references (with private instance copies) and standalone exercises | `mw_plans` store + `settings.myWorkoutsDefaultPlanId` |
| Weekly Overrides | Granular current-week patches scoped to (plan, week, day) | `mw_overrides` store |

Business rules live in `app/js/myWorkouts/` (`dateUtils.js`, `validation.js`,
`models.js`, `service.js`); persistence extensions live in `app/js/store.js`
(DB v4); the section UI lives in `app/js/ui/views/myworkouts.js`.

## Key rules

- Exercise names are unique case-insensitively (Unicode-normalized key).
- Reps and duration are mutually exclusive per exercise config.
- Groups reference exercises; plans reference groups (private instance copy)
  and standalone exercises. Renames never break references (stable ids).
- Temporary edits (checkbox unchecked) become `mw_overrides` rows for the
  current local week (Monday-first, honoring Settings → Week starts on).
  They expire automatically when the next week begins.
- Permanent edits (checkbox checked) update the plan template and drop only
  the superseded current-week overrides.
- Deleting an exercise/group that is still referenced is blocked with an
  explanation; the UI shows where it is used.
- All planning data is included in the JSON backup (`myworkouts` key) and
  restored by id (add/update, never delete).
