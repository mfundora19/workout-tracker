# TDEE Calculator — engine & tool contract

The Tools › **TDEE Calculator** estimates daily calorie needs from data the
app already holds. The math lives in one pure module,
`app/js/tdeeEngine.js` (`window.Focus.TDEEEngine`); the view in
`app/js/ui/views/tools.js` only collects inputs and renders results.

## Model

- **BMR** (resting expenditure) uses **Mifflin-St Jeor (1990)** with metric
  inputs:
  - Male: `(10 × weightKg) + (6.25 × heightCm) − (5 × age) + 5`
  - Female: `(10 × weightKg) + (6.25 × heightCm) − (5 × age) − 161`
- **TDEE = BMR × activity multiplier**; maintenance calories equal TDEE.
- Targets: lose = TDEE − deficit, gain = TDEE + surplus.

## Activity levels (multipliers are fixed)

| Level | × | Meaning |
|---|---|---|
| Sedentary | 1.2 | Little or no exercise |
| Lightly Active | 1.375 | Light exercise 1–3 days/week |
| Moderately Active | 1.55 | Moderate exercise 3–5 days/week |
| Very Active | 1.725 | Intense exercise 6–7 days/week |
| Extremely Active | 1.9 | Very intense training or demanding work |

The user always picks the level. Workouts never auto-select it (they
cannot account for occupation, daily movement or intensity). The selector
defaults to Moderately Active and shows each level's weekly frequency
(e.g. “3–5 days / week”); the numeric multiplier appears next to the
results, not in the picker.

## Goal adjustments (kcal/day)

Maintain: TDEE. Lose gradual −250, lose moderate −500, lose aggressive
−1000; gain gradual +250, gain moderate +500, gain aggressive +1000.
A custom magnitude (0–2000) feeds both the custom lose
and gain rows. The results table always shows exactly three rows for the
selected pace — Maintain / Lose / Gain — with Maintain as the reference
row; there is no separate goal picker. Display rounds to whole kcal; internals
keep full precision. Inputs are never rounded before the formula.

## Engine API

```js
Focus.TDEEEngine.calculate({
  sex: "male", age: 30, weightKg: 70, heightCm: 175,
  activityLevel: "moderately-active",
  goal: "lose", pace: "gradual", customAdjustment: 300
});
```

Returns `{ valid, bmr, activity, tdee, maintenance, targets, goal, pace,
customAdjustment, primaryTarget, primaryLabel, warnings, under18, ageNote,
explain, fieldErrors, errors }`. `targets` always carries all five
fixed-pace scenarios; `primaryTarget` is the selected goal's highlight.
Invalid input yields `valid: false` with per-field messages — never numbers.

Validation bounds (typo-catchers, not medical judgments): weight 20–500 kg,
height 100–250 cm, age 10–120 whole years, custom 0–2000 kcal. Rejects
empty, non-numeric, negative, NaN, Infinity, unknown activity ids. Sex has
no silent default — the equation depends on it.

Safety rules:

- **Under 18**: BMR/TDEE shown for context, but no weight targets and an
  explicit guidance notice (formula not validated for minors).
- **Target below BMR**: kept as calculated, with a warning to seek
  professional guidance — never silently swapped.
- **Age outside 19–78** (original study range): quiet limitation note.
- Stored weight older than 60 days (`STALE_WEIGHT_DAYS`): UI warning with
  its date, never treated as today's weight.

## Defaults (editable, never written back)

- Weight: latest **valid** Weight record (finite, positive, convertible to
  the preferred unit; newest date wins, id breaks ties), shown with its
  recorded date. Empty when none exists.
- Height: Settings › Profile first, then latest valid Height record.
- Age / sex: Settings › Profile. Missing values stay empty and block
  calculation with a specific message.
- Activity: always starts unselected — the user must choose.
- Edits live in a per-session draft; the profile, measurements and history
  are never modified. “Use profile values” reloads the defaults.
- Drafts survive tab switches and re-renders, but are discarded when their
  sources change (a Settings edit or new records), so panels never show
  stale defaults.

## Units

UI shows kg/lb and cm/in (converting the typed value on unit switch so the
measurement stays physically identical); the engine receives kg/cm only.
`1 lb = 0.45359237 kg`, `1 inch = 2.54 cm`.

## Tests

- Bun harness (engine math): fixtures A
  (`male/30/70kg/175cm/moderate → BMR 1649, TDEE 2556`) and B
  (`female/35/62kg/165cm/moderate → BMR 1315, TDEE 2039`), all five
  multipliers, goals, custom, validation rejects, under-18, below-BMR.
- `app/tests/smoke-test.html`: engine fixtures, multiplier table, goal
  math, invalid/edge inputs, kg/lb equivalence, plus UI cases — tab
  navigation (single visible panel, `tablist` semantics), prefill,
  activity-required prompt, recalculation, tab-switch state preservation,
  custom pace, under-18 notice, profile/reset behavior.

## Limitations

Estimates, not measurements; activity factors are approximations; needs
vary individually. Not medical advice. Pregnancy, breastfeeding, medical
conditions and athletic contexts need individualized assessment. Offline,
no dependencies.
