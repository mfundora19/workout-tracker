/* =========================================================================
 * Focus.TDEEEngine — pure TDEE / calorie-target calculation engine
 * -------------------------------------------------------------------------
 * A dedicated, UI-free module for the Tools › TDEE Calculator. It never
 * touches the DOM, IndexedDB, settings or measurements: the caller passes
 * normalized metric inputs and receives a structured result. All math
 * details, bounds and multipliers are documented in
 * app/docs/TDEE-CALCULATOR.md — this file implements exactly that spec.
 *
 * Energy model: Mifflin-St Jeor (1990) for resting expenditure (BMR),
 * multiplied by a user-selected activity factor for TDEE. Maintenance
 * equals TDEE; lose/gain targets add a fixed daily deficit or surplus.
 * Results are estimates, never medical advice.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params, fallback) {
    const i = I();
    if (i && typeof i.t === "function") {
      const out = i.t(key, params);
      if (out !== key) return out;
    }
    return fallback != null ? fallback : key;
  }
  function activeLocale() {
    const i = I();
    return i && typeof i.getLocale === "function" ? i.getLocale() : undefined;
  }

  /* ---------------- constants (spec §5, §8) ---------------- */

  /** The five activity levels. Multipliers are fixed — never change them. */
  const ACTIVITY_BASE = [
    { id: "sedentary", key: "sedentary", multiplier: 1.2, label: "Sedentary", freq: "Little or no exercise", desc: "Little or no exercise." },
    { id: "lightly-active", key: "lightlyActive", multiplier: 1.375, label: "Lightly Active", freq: "1–3 days / week", desc: "Light exercise 1–3 days per week." },
    { id: "moderately-active", key: "moderatelyActive", multiplier: 1.55, label: "Moderately Active", freq: "3–5 days / week", desc: "Moderate exercise 3–5 days per week." },
    { id: "very-active", key: "veryActive", multiplier: 1.725, label: "Very Active", freq: "6–7 days / week", desc: "Intense exercise 6–7 days per week." },
    { id: "extremely-active", key: "extremelyActive", multiplier: 1.9, label: "Extremely Active", freq: "Daily intense work", desc: "Very intense training or physically demanding work." }
  ];
  const ACTIVITY_LEVELS = ACTIVITY_BASE.map((a) => {
    const out = { id: a.id, multiplier: a.multiplier };
    Object.defineProperty(out, "label", { enumerable: true, get() { return tr("domain2.tdee.activity." + a.key + ".label", null, a.label); } });
    Object.defineProperty(out, "freq", { enumerable: true, get() { return tr("domain2.tdee.activity." + a.key + ".freq", null, a.freq); } });
    Object.defineProperty(out, "desc", { enumerable: true, get() { return tr("domain2.tdee.activity." + a.key + ".desc", null, a.desc); } });
    return out;
  });

  /** Fixed daily adjustments (kcal) behind the named paces. */
  const GOAL_ADJUSTMENTS = {
    loseGradual: -250,
    loseModerate: -500,
    loseAggressive: -1000,
    gainGradual: 250,
    gainModerate: 500,
    gainAggressive: 1000
  };

  /**
   * Input bounds. These are typo-catchers (a 1750 cm height, a 0 kg
   * weight), not medical judgments — documented in TDEE-CALCULATOR.md.
   */
  const BOUNDS = {
    weightKg: { min: 20, max: 500 },
    heightCm: { min: 100, max: 250 },
    age: { min: 10, max: 120 },
    customAdjustment: { min: 0, max: 2000 }
  };

  /** Original Mifflin-St Jeor validation range (adults 19–78). */
  const STUDY_AGE_MIN = 19;
  const STUDY_AGE_MAX = 78;

  /** A stored weight older than this many days counts as stale (warning only). */
  const STALE_WEIGHT_DAYS = 60;

  const GOALS = ["maintain", "lose", "gain"];
  const PACES = ["gradual", "moderate", "aggressive", "custom"];

  /* ---------------- small helpers ---------------- */

  function isNum(v) {
    return typeof v === "number" && isFinite(v);
  }

  function activityById(id) {
    return ACTIVITY_LEVELS.find((a) => a.id === id) || null;
  }

  /* ---------------- BMR ---------------- */

  /**
   * Mifflin-St Jeor resting expenditure from metric inputs.
   * Returns the exact (unrounded) value, or null when inputs are unusable.
   */
  function calcBMR(sex, weightKg, heightCm, age) {
    const w = Number(weightKg), h = Number(heightCm), a = Number(age);
    if (!isNum(w) || !isNum(h) || !isNum(a) || w <= 0 || h <= 0) return null;
    if (sex !== "male" && sex !== "female") return null;
    const base = 10 * w + 6.25 * h - 5 * a;
    return sex === "male" ? base + 5 : base - 161;
  }

  /* ---------------- validation ---------------- */

  /**
   * Validate raw metric inputs. Returns { valid, fieldErrors, normalized }.
   * `normalized` holds finite numbers (or null) for every field so the
   * caller can show per-field messages without re-parsing.
   */
  function validate(input) {
    const src = input || {};
    const fieldErrors = {};
    const normalized = {
      sex: null,
      age: null,
      weightKg: null,
      heightCm: null,
      activityLevel: null,
      goal: "maintain",
      pace: "gradual",
      customAdjustment: null
    };

    // Sex — no silent default: the equation depends on it.
    if (src.sex === "male" || src.sex === "female") {
      normalized.sex = src.sex;
    } else {
      fieldErrors.sex = tr("domain2.tdee.err.sex", null, "Select the sex used by the metabolic formula.");
    }

    // Age — whole years; the app profile accepts 10–120.
    const age = Number(src.age);
    if (src.age === "" || src.age == null || !isNum(age) || Math.floor(age) !== age) {
      fieldErrors.age = tr("domain2.tdee.err.ageWhole", null, "Enter your age in whole years.");
    } else if (age < BOUNDS.age.min || age > BOUNDS.age.max) {
      fieldErrors.age = tr("domain2.tdee.err.ageRange", { min: BOUNDS.age.min, max: BOUNDS.age.max }, "Enter a realistic age (" + BOUNDS.age.min + "–" + BOUNDS.age.max + ").");
    } else {
      normalized.age = age;
    }

    // Weight — metric kg, typo-bounded.
    const w = Number(src.weightKg);
    if (src.weightKg === "" || src.weightKg == null || !isNum(w)) {
      fieldErrors.weightKg = tr("domain2.tdee.err.weightRequired", null, "Enter your current weight.");
    } else if (w <= 0) {
      fieldErrors.weightKg = tr("domain2.tdee.err.weightPositive", null, "Weight must be greater than zero.");
    } else if (w < BOUNDS.weightKg.min || w > BOUNDS.weightKg.max) {
      fieldErrors.weightKg = tr("domain2.tdee.err.weightRange", { min: BOUNDS.weightKg.min, max: BOUNDS.weightKg.max }, "Enter a realistic weight (" + BOUNDS.weightKg.min + "–" + BOUNDS.weightKg.max + " kg).");
    } else {
      normalized.weightKg = w;
    }

    // Height — metric cm, typo-bounded.
    const h = Number(src.heightCm);
    if (src.heightCm === "" || src.heightCm == null || !isNum(h)) {
      fieldErrors.heightCm = tr("domain2.tdee.err.heightRequired", null, "Height is required to calculate TDEE.");
    } else if (h <= 0) {
      fieldErrors.heightCm = tr("domain2.tdee.err.heightPositive", null, "Height must be greater than zero.");
    } else if (h < BOUNDS.heightCm.min || h > BOUNDS.heightCm.max) {
      fieldErrors.heightCm = tr("domain2.tdee.err.heightRange", { min: BOUNDS.heightCm.min, max: BOUNDS.heightCm.max }, "Enter a realistic height (" + BOUNDS.heightCm.min + "–" + BOUNDS.heightCm.max + " cm).");
    } else {
      normalized.heightCm = h;
    }

    // Activity — the user must pick; workouts never auto-select it.
    if (activityById(src.activityLevel)) {
      normalized.activityLevel = src.activityLevel;
    } else {
      fieldErrors.activityLevel = tr("domain2.tdee.err.activity", null, "Choose your activity level.");
    }

    // Goal + pace — default to maintain/gradual; reject unknown ids.
    if (GOALS.indexOf(src.goal) !== -1) normalized.goal = src.goal;
    else if (src.goal != null && src.goal !== "") fieldErrors.goal = tr("domain2.tdee.err.goal", null, "Unknown goal.");
    if (PACES.indexOf(src.pace) !== -1) normalized.pace = src.pace;
    else if (src.pace != null && src.pace !== "") fieldErrors.pace = tr("domain2.tdee.err.pace", null, "Unknown pace.");

    // Custom adjustment — a non-negative magnitude in kcal.
    if (normalized.pace === "custom") {
      const c = Number(src.customAdjustment);
      if (src.customAdjustment === "" || src.customAdjustment == null || !isNum(c)) {
        fieldErrors.customAdjustment = tr("domain2.tdee.err.customRequired", null, "Enter the daily calorie adjustment.");
      } else if (c < 0) {
        fieldErrors.customAdjustment = tr("domain2.tdee.err.customNegative", null, "Use a positive number — the goal decides minus or plus.");
      } else if (c > BOUNDS.customAdjustment.max) {
        fieldErrors.customAdjustment = tr("domain2.tdee.err.customMax", { max: BOUNDS.customAdjustment.max }, "That adjustment is too large (max " + BOUNDS.customAdjustment.max + " kcal/day).");
      } else {
        normalized.customAdjustment = c;
      }
    }

    return { valid: Object.keys(fieldErrors).length === 0, fieldErrors, normalized };
  }

  /* ---------------- main calculation ---------------- */

  /**
   * Full pipeline: validate → BMR → TDEE → goal targets → warnings.
   * Never throws on user input; invalid input yields { valid: false } with
   * per-field errors and no numbers.
   */
  function calculate(input) {
    const checked = validate(input);
    const n = checked.normalized;
    const result = {
      valid: false,
      fieldErrors: checked.fieldErrors,
      errors: Object.keys(checked.fieldErrors).map((k) => checked.fieldErrors[k]),
      bmr: null,
      activity: null,
      tdee: null,
      maintenance: null,
      targets: { maintain: null, loseGradual: null, loseModerate: null, loseAggressive: null, gainGradual: null, gainModerate: null, gainAggressive: null },
      goal: n.goal,
      pace: n.pace,
      customAdjustment: n.customAdjustment,
      primaryTarget: null,
      primaryLabel: null,
      warnings: [],
      under18: false,
      ageNote: null,
      explain: null
    };
    if (!checked.valid) return result;

    const bmrExact = calcBMR(n.sex, n.weightKg, n.heightCm, n.age);
    if (bmrExact == null || !isNum(bmrExact)) {
      result.errors.push(tr("domain2.tdee.err.calcFailed", null, "Could not calculate with these inputs."));
      return result;
    }
    const activity = activityById(n.activityLevel);
    const bmr = Math.round(bmrExact);
    const tdee = Math.round(bmrExact * activity.multiplier);

    result.bmr = bmr;
    result.activity = { id: activity.id, label: activity.label, multiplier: activity.multiplier, desc: activity.desc };
    result.tdee = tdee;
    result.maintenance = tdee;
    result.explain = { sex: n.sex, age: n.age, weightKg: n.weightKg, heightCm: n.heightCm, bmrExact };

    // Under 18: BMR/TDEE are shown for context, but no weight targets —
    // the formula is not validated for minors.
    if (n.age < 18) {
      result.under18 = true;
      result.warnings.push({
        code: "under-18",
        message: tr("domain2.tdee.warn.under18", null, "This calculator is intended for adults. No weight-loss or weight-gain targets are shown — talk to a qualified professional for guidance under 18.")
      });
      result.targets.maintain = tdee;
      result.valid = true;
      return result;
    }

    // Outside the original study range: still an estimate, say so quietly.
    if (n.age < STUDY_AGE_MIN || n.age > STUDY_AGE_MAX) {
      result.ageNote = tr("domain2.tdee.ageNote", { min: STUDY_AGE_MIN, max: STUDY_AGE_MAX },
        "Your age is outside the formula's original study range (" +
        STUDY_AGE_MIN + "–" + STUDY_AGE_MAX + ") — treat the result as a rough estimate.");
    }

    // Fixed-pace targets, kept at full precision until the final rounding.
    const t = result.targets;
    t.maintain = tdee;
    t.loseGradual = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.loseGradual);
    t.loseModerate = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.loseModerate);
    t.loseAggressive = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.loseAggressive);
    t.gainGradual = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.gainGradual);
    t.gainModerate = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.gainModerate);
    t.gainAggressive = Math.round(bmrExact * activity.multiplier + GOAL_ADJUSTMENTS.gainAggressive);

    // Selected goal → the one highlighted target.
    let primary = tdee, label = tr("domain2.tdee.primary.maintain", { kcal: fmtKcal(tdee) }, "Maintenance · " + fmtKcal(tdee) + " kcal/day");
    if (n.goal === "lose") {
      if (n.pace === "custom") {
        primary = Math.round(bmrExact * activity.multiplier - n.customAdjustment);
        label = tr("domain2.tdee.primary.loseCustom", { kcal: fmtKcal(n.customAdjustment) }, "Weight loss · custom deficit (−" + fmtKcal(n.customAdjustment) + " kcal)");
      } else if (n.pace === "moderate") {
        primary = t.loseModerate;
        label = tr("domain2.tdee.primary.loseModerate", { kcal: fmtKcal(500) }, "Weight loss · moderate deficit (−500 kcal)");
      } else if (n.pace === "aggressive") {
        primary = t.loseAggressive;
        label = tr("domain2.tdee.primary.loseAggressive", { kcal: fmtKcal(1000) }, "Weight loss · aggressive deficit (−1,000 kcal)");
      } else {
        primary = t.loseGradual;
        label = tr("domain2.tdee.primary.loseGradual", { kcal: fmtKcal(250) }, "Weight loss · gradual deficit (−250 kcal)");
      }
    } else if (n.goal === "gain") {
      if (n.pace === "custom") {
        primary = Math.round(bmrExact * activity.multiplier + n.customAdjustment);
        label = tr("domain2.tdee.primary.gainCustom", { kcal: fmtKcal(n.customAdjustment) }, "Weight gain · custom surplus (+" + fmtKcal(n.customAdjustment) + " kcal)");
      } else if (n.pace === "moderate") {
        primary = t.gainModerate;
        label = tr("domain2.tdee.primary.gainModerate", { kcal: fmtKcal(500) }, "Weight gain · moderate surplus (+500 kcal)");
      } else if (n.pace === "aggressive") {
        primary = t.gainAggressive;
        label = tr("domain2.tdee.primary.gainAggressive", { kcal: fmtKcal(1000) }, "Weight gain · aggressive surplus (+1,000 kcal)");
      } else {
        primary = t.gainGradual;
        label = tr("domain2.tdee.primary.gainGradual", { kcal: fmtKcal(250) }, "Weight gain · gradual surplus (+250 kcal)");
      }
    }
    if (primary <= 0) {
      result.errors.push(tr("domain2.tdee.err.adjustmentTooLarge", null, "That adjustment is larger than your TDEE — pick a smaller one."));
      result.fieldErrors.customAdjustment = result.errors[result.errors.length - 1];
      return result;
    }
    result.primaryTarget = primary;
    result.primaryLabel = label;

    // Safety: a target at or below resting needs deserves a clear warning,
    // not a silent swap — the number stays, the caution is explicit.
    if (primary < bmr) {
      result.warnings.push({
        code: "below-bmr",
        message: tr("domain2.tdee.warn.belowBmr", { bmr: fmtKcal(bmr) }, "This target is below your estimated resting needs (" + fmtKcal(bmr) + " kcal). Very low intakes can be risky — consider professional guidance.")
      });
    }
    result.valid = true;
    return result;
  }

  function fmtKcal(v) {
    const n = Math.round(v);
    try {
      const loc = activeLocale();
      if (loc) return new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(n);
    } catch (e) { /* fall through */ }
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  /* ---------------- public ---------------- */

  window.Focus = window.Focus || {};
  window.Focus.TDEEEngine = {
    ACTIVITY_LEVELS,
    GOAL_ADJUSTMENTS,
    BOUNDS,
    STUDY_AGE_MIN,
    STUDY_AGE_MAX,
    STALE_WEIGHT_DAYS,
    calcBMR,
    validate,
    calculate,
    activityById
  };
})();
