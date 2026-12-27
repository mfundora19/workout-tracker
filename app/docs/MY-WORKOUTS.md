# My Workouts — reusable planning system

My Workouts is a **planning system** between Analytics and Data. It never
creates training records: a Weekly Plan is not evidence of training, and a
Planned Rest Day is not a registered REST record. Logging a workout still
happens only through Quick Add and the workout records.

Internal tabs (Settings-style chips): **Daily Plans** (default) →
**Workout Groups** → **Exercises**. The data dependency runs the other way:
Exercises → Workout Groups → Daily Plans.

## 1. Exercises — personal exercise library

Each exercise is created once and reused everywhere. Only **Name** is
required; description, target muscle groups, difficulty (1–10), equipment,
instructions and personal notes are optional.

- **Uniqueness:** names are normalized (trim, collapse whitespace, Unicode
  NFKC, case-fold) into a stable key. `Pull Ups`, `pull ups` and `PULL UPS`
  are the same exercise. Enforced in the service layer for create and edit
  (the edited record is never a duplicate of itself).
- **Library tools:** case-insensitive search, A–Z / Z–A sort inside each
  category, muscle filter (multi-muscle exercises appear under each muscle),
  `Uncategorized` filter, equipment shown as metadata. The list is grouped by
  the primary muscle (first tag) in alphabetical sections, with `Uncategorized`
  last; exercises appear only in their primary section.
- **Favorites:** each exercise has a star toggle. `Show favorites` sits next to
  `Show archived` and filters the list to marked exercises only.
- **Editing** updates the exercise everywhere it is referenced, but never
  touches group- or plan-level sets/reps/duration/weight.
- **Deleting** a referenced exercise is blocked with the list of places that
  use it; archiving keeps all references working.
- **Starter package:** a fresh install starts with a prebuilt My Workouts
  setup from `app/js/myWorkouts/exercise-library.js`: all **71 curated exercises** (incl.
  outdoor walk, outdoor cycling, elliptical, rowing machine and full body
  HIIT), **9 workout groups** (Cindy Challenge, Abs - A, Abs - B, Abs - C,
  Back - A, Biceps - 3/7 Method, Chest - A, Legs - A, Triceps - A) and the
  default weekly plan **Workouts**. `Store.seedMyWorkoutsStarter()` seeds it
  once and sets `settings.myWorkoutsStarterSeeded`; existing names and user
  edits are never overwritten. Entries are matched by normalized name and
  stable ids. If the user deletes starter content, the marker stays set so it
  never returns on reload or after app updates. Covered by smoke tests.
- **Built-in content localization:** starter exercises, groups, group item
  notes and the default plan keep canonical English values in storage and
  stable IDs, and localize at display time from `app/js/i18n/<lang>/content.js`
  through `Focus.I18n.catalog`. Edited starter fields and all custom exercises,
  groups, plans and notes are shown exactly as stored. Editing a built-in
  record in another language remaps unchanged localized values back to the
  canonical English stored value before saving. See
  `app/docs/LOCALIZATION.md`.

## 2. Workout Groups — reusable combinations

Groups bundle library exercises with their own per-exercise configuration.
Multiple groups may target the same muscle; names are user-defined.

- Each entry stores: exercise reference, order, optional sets, measurement
  mode (**reps or duration, mutually exclusive**), optional weight with a
  kg/lb unit, and an optional note.
- In the Group editor, each exercise row has an emoji-only notes button (📝).
  It opens a note field for instructions specific to that exercise in the
  group; saved notes appear on the group card under the exercise.
- **Sets** must be a positive integer when given; empty means `Not configured`.
- **Duration** is stored in seconds and formatted for display (`45s`, `2 min`). Durations over 90 seconds show in minutes, with one decimal when needed (`100` → `1.7 min`).
- **Weight** is optional with a kg/lb unit (defaults to your Settings weight
  unit); empty means unset.
- Reorder with the Up/Down arrow buttons only; drag-and-drop is disabled.
  Order persists after reload.
- The Group editor separates **Exercises to add** (library search results,
  with an inline eye preview) from **Selected exercises** (chosen rows with a
  count badge, settings, notes, reorder and remove controls). Adding moves an
  exercise into Selected exercises; removing frees it back into Exercises to
  add. Duplicates inside one group are prevented; nothing is ever duplicated
  or auto-created.
- Group difficulty is user-defined, never derived from exercises. Existing
  groups named `Abs - A`, `Abs - B`, `Abs - C`, `Back - A`,
  `Biceps - 3/7 Method`, `Chest - A`, `Legs - A` and `Triceps - A` ship in the
  starter package with descriptions, difficulty and target muscles. Legacy
  installs with matching names receive a short default description and
  difficulty on load only when those fields are empty; existing values, items
  and ids are never overwritten.
- **Favorites:** each group has a star toggle. `Show favorites` sits next to
  `Show archived` and filters the list to marked groups only.
- Groups can target one or more muscles, or **Mixed** when they cover several
  muscle groups (the starter Cindy Challenge group uses Mixed).
- The Workout Groups list is grouped by primary target muscle, with headings
  only for categories that contain at least one group.
- Group cards stay compact (name, exercise count, target muscles) and expand
  on click or keyboard to show notes, difficulty/usage, and the ordered
  exercise list with configs, notes and how-to instructions. Sets, reps or
  duration, and weight are highlighted in the theme accent color.
- Exercise cards use the same expandable pattern: the compact header shows
  name, target muscles, difficulty, equipment and usage count; clicking or
  pressing Enter/Space expands description, instructions, personal notes,
  video link and full usage inline instead of opening a modal.
- Card expand/collapse animations are smooth by default and become instant
  when Settings turns Animations off or the system requests reduced motion.
- Deleting a group used by plans is blocked with an explanation; archiving
  keeps plan copies working.

## 3. Weekly Plan templates — Daily Plans

A plan is a reusable seven-day template (Monday–Sunday), not a calendar
assignment. Days hold group references, standalone exercises, a planned-rest
flag and notes; empty days are allowed.

- **Prebuilt plan:** new installs ship with the default plan **Workouts**
  (id `mw-mxqpx8ak-esnve7r`), Monday–Sunday: Mon/Thu Back - A + Triceps - A +
  Abs - A + Treadmill Walk; Tue/Fri/Sat Chest - A + Biceps - 3/7 Method +
  Abs - B + Stationary Bike; Wed Legs - A + Abs - C + Treadmill Walk; Sun
  Outdoor Walk (90 min). Each group entry is copied into the plan with its
  exact sets/reps/duration/weight/notes configuration.
- **Default plan:** the first plan becomes default automatically; at most one
  default exists. Entering Daily Plans loads the default; switching plans in
  the UI never changes the saved default (`Set as main plan` in the gear menu
  is explicit). Daily Plans shows no `Default` label or star symbol, and the
  plan name and gear icon stay centered in their containers.
- **Top-right plan menu:** Daily Plans shows no plan card. The current weekly
  plan name sits in a compact pill at the top right; tapping it opens an
  app-styled dropdown menu that lists the plans with a check on the current one
  (no native select popup). A gear button beside it opens the plan options menu
  with New plan, Edit plan, Duplicate plan, Set as main plan (when needed) and
  Delete plan.
- Deleting the default requires choosing a replacement (or clears the
  default when it was the last plan). Deleting a plan removes its
  current-week tweaks but never touches exercises, groups or other plans.
- **Duplicate** copies structure with fresh ids (no shared mutable state,
  no copied overrides, never default).
- All seven days always render as horizontal, expandable cards with the day's
  date number for the current week (for example `16`) and the weekday name
  (for example `Wednesday`) on the left, a compact summary, and a chevron to open
  the day's notes, items and controls. The current weekday gets a `Today`
  badge, an accent mark and a highlighted border, and starts expanded; the
  other days start collapsed. On that day, the `Today` badge sits to the left
  of the nickname badge so the nickname stays next to the chevron.
- **Day nicknames:** each day can carry a short plain-text quick-reference
  nickname (up to 30 characters, for example `Backday`). It appears as a badge
  in the day header, immediately before the chevron; on the current weekday the
  `Today` badge sits to its left. Set it from the `Nickname` control in the
  day's control row. Once a day has a nickname, that control disappears and the
  header badge itself opens the dialog to edit it; saving an empty value
  removes the nickname and brings the `Nickname` control back. Nicknames are
  user content and are never translated. Saving follows the normal scope:
  permanent in the plan template by default, or current week only when the
  scope checkbox is unchecked.
- Each group copy inside a day is its own expandable subcard. Its header shows
  only the group name and a chevron; expanding it lists all exercises in the
  group copy with their settings and notes. Group subcards in today's card
  start expanded; group subcards in other days start collapsed.
- Days with temporary current-week tweaks do not show a `This week` label
  and do not add a border highlight; only the current weekday is highlighted.
  The card keeps a hover tooltip for temporary tweaks.

## 4. Day composition

- Add complete **groups** (the plan stores a private deep copy of the group
  composition) and **standalone exercises** side by side on any day.
- The standalone exercise picker mirrors Customize group copy: a dashed
  `Workouts` card lists every remaining library exercise (A–Z, searchable),
  and an accent-bordered `Selected` card holds the chosen rows with a live
  count. Clicking exercises adds configurable rows with the same layout as
the group editor (Sets, Mode radios with one shared Reps/Seconds field,
Weight checkbox with its field and unit; arrows and trash to
reorder/remove), so several
  exercises can be selected and added to the day together. Both dialogs use
  larger section headings and extra spacing between cards.
- The group picker supports selecting several groups at once without a
  separate `Selected group` summary card. Selected rows are highlighted with
  an accent border, background, left bar and `✓ Selected`; clicking a
  highlighted row again deselects it and removes the highlight. Adding submits
  all selected groups together and closes the picker. Groups already in
  that day stay visible as highlighted `✓ Added` rows; clicking one removes it
  from that day and removes the highlight. The service rejects a duplicate
  group in one day with `PLAN_GROUP_DUPLICATE`. Each group row has an eye
  button that shows only the names of the exercises in that group.
- Entries in a day move freely with the ↑/↓ arrows: the move applies
  immediately with no dialog and no confirmation. A day without
  current-week tweaks updates the plan template; a day with tweaks keeps the
  move in the current week so those tweaks stay intact. Removing an entry
  still opens a confirmation dialog with the scope checkbox.
- Group copies can be customized per plan: replace/add/remove/reorder
  exercises and edit sets, reps/duration and weight — the reusable group and
  every other plan stay untouched. Row actions use icons (`↑`, `↓`, trash)
  instead of words. The exercise selector is alphabetically ordered and
  supports keyboard letter jumps: typing a letter moves to the first exercise
  whose name starts with that letter. Each key is a fresh jump — fast keys
  never combine into a prefix, so F then A lands on the first A name. The Customize group copy dialog separates
  selectable exercises into a dashed `Workouts` card with the search field and
  result rows, and the exercises already in the copy into an accent-bordered
  `Selected` card with a live count. The `Workouts` card lists every remaining
  library exercise in A–Z order (no row cap), filtered by name or muscle.
- Day cards offer the controls `+ Group`, `+ Exercise`, `Day copy`, `Rest`,
  `Notes`, `Nickname` and `Clear`; each control shows a short explanation on
  hover. `Nickname` appears only on days without a nickname and sits at the
  right end, immediately left of `Clear`. `Day copy` opens a dialog to pick any other day of the plan and copies
  its workout into the current day (groups, exercises with their settings,
  planned rest, notes and nickname), replacing the current contents. It uses
  the same permanent/this-week scope checkbox and asks for confirmation when the
  target day already has entries; copied entries get new item ids so the copy is
  independent from the source. `Clear` sits at the right end of the same
  control row, with the same size and padding, and empties the day quickly: it
  removes groups, exercises, planned rest, notes and nickname. It uses the same
  scope checkbox and asks for confirmation when the day has training, planned
  rest, notes or a nickname.
- **Planned Rest Day** is a label only: no REST record, no quota use, no
  statistics. It is exclusive with training entries — setting rest over
  entries (or adding training to a rest day) asks for confirmation first.

## 5. Temporary vs permanent changes

Every day mutation carries a scope checkbox,
`Save to the Weekly Plan permanently` (checked by default; uncheck it to
apply the change only to the current week).

- **Unchecked → current week only:** a granular override row is stored for
  (plan, local week, day). It survives reloads and navigation, is isolated
  per plan, and stops applying when the next local week begins (compared on
  load — no timers). The week identity is the Monday-first local date
  (`YYYY-MM-DD`), honoring Settings → Week starts on.
- **Checked → template:** the plan template updates and the current view
  reflects it immediately. Only the same-scope current-week overrides are
  dropped; unrelated ones stay intact.
- Group-instance edits use entry-level targets, so a permanent fix on one
  exercise drops only that entry's temp override.

## 6. Storage (IndexedDB v4, per-profile records)

Planning data lives in the existing `settings` store, one record per key:
`mw:<profileId>:ex:<id>`, `mw:<profileId>:gr:<id>`,
`mw:<profileId>:pl:<id>`, `mw:<profileId>:ov:<id>`. One record per key means
two tabs editing different records never overwrite each other, and each
profile owns its own planning data. The database schema is v4 (the version
introduced with local profiles); opening an existing database performs the
standard profile migration without changing the planning key format. The
default plan id lives in `settings.myWorkoutsDefaultPlanId`. Legacy keys
(`mw:<code>:<id>`), a single `myworkouts` key and schema v4 `mw_*` preview
stores are imported once into the per-profile per-record keys.
- **Delete/reset:** `Store.deleteAllMwConfiguration()` clears every planning
  record, override and the default plan pointer; logged workouts,
  measurements, rests and settings stay. `Store.resetAll()` deletes logged
  workouts, measurements and rests and resets user settings to defaults while
  keeping My Workouts; pass `{ deleteMyWorkouts: true }` to clear planning data
  too. Both keep `myWorkoutsStarterSeeded = true`, so deleted starter content
  never returns and an empty app stays empty after reloads and app updates.
  Data → Advanced exposes both actions. Delete all local data requires typing
  `delete` and offers a checkbox (unchecked by default) to also delete My
  Workouts, plus an unchecked *Also delete my profile* checkbox that deletes
  only the active profile with all of its data (other profiles stay intact).
  With the profile checkbox ticked the confirmation word becomes `eliminar`,
  `Profiles.deleteProfile` performs the deletion, and the option is disabled
  for the last remaining profile.

- **Backup:** planning data travels in the JSON backup under the
  `myworkouts` key and restores by id (add/update, never delete), verified by
  a round-trip smoke test. The My Workouts JSON export restores through the
  same Data → Import "Restore JSON backup" control: the file is detected as
  My Workouts JSON and opens a planning-only preview; only exercises, groups,
  plans, overrides and the default plan pointer are restored.
- **Integrity:** stable ids everywhere; renames never break references;
  plan saves run as whole-record writes; service results are
  `{ ok, code, message }` with codes like `EXERCISE_NAME_DUPLICATE`,
  `PLANNED_REST_CONFLICT`, `PLAN_GROUP_DUPLICATE`, `GROUP_IN_USE`,
  `PLAN_DEFAULT_REQUIRED`.

## 7. Module responsibilities

- `app/js/myWorkouts/dateUtils.js` — local dates, Monday-first week math.
- `app/js/myWorkouts/validation.js` — centralized rules and error codes.
- `app/js/myWorkouts/models.js` — factories (incl. instance-copy items) and
  config summaries; `MUSCLE_SUGGESTIONS` taxonomy.
- `app/js/myWorkouts/service.js` — business logic: CRUD, guards, effective
  template+override view, canonical numeric configs.
- `app/js/myWorkouts/index.js` — module presence check.
- `app/js/store.js` — sanitizers, CRUD on per-record `mw:*` keys, backup/restore.
- `app/js/ui/views/myworkouts.js` — tabs, Daily/Groups/Exercises UI, modals.
- `app/js/app.js` — nav item, view routing, `mw-*` action delegation.

## 8. Testing

`app/tests/smoke-test.html` extends the suite: engine tests (validation,
uniqueness, ranges, exclusivity, seven-day templates, default policy,
override expiry across a simulated week boundary, supersede rules,
referential blocks, backup round-trip, training-stat isolation) plus UI
tests per tab (search/sort/filter, blocked deletes, editor reorder, plan
bar and default flows, day composition, scope checkbox behavior, instance
customization). Run: `"$FREEBUFF_BUN" app/scripts/run-smoke.mjs`.
