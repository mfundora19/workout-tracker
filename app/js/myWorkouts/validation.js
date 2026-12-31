/* =========================================================================
 * Focus.MyWorkouts — centralized validation (pure, DOM-free)
 * -------------------------------------------------------------------------
 * Every business rule for exercises, groups, plans and overrides lives
 * here. UI layers call these and render the returned { ok, code, message }
 * results; persistence layers re-check them so rules hold even if the UI
 * is bypassed. Error codes are stable strings for tests and messages.
 * ========================================================================= */
(function () {
  "use strict";

  function I18n() {
    if (typeof window !== "undefined" && window.Focus && window.Focus.I18n) return window.Focus.I18n;
    if (typeof globalThis !== "undefined" && globalThis.Focus && globalThis.Focus.I18n) return globalThis.Focus.I18n;
    return null;
  }
  function tr(key, params, fallback) {
    var i = I18n();
    if (!i || typeof i.t !== "function") return fallback;
    var value = i.t(key, params);
    return value === key ? fallback : value;
  }

  var D = function () {
    if (typeof window !== "undefined" && window.Focus && window.Focus.MyWorkoutsDates) {
      return window.Focus.MyWorkoutsDates;
    }
    return (typeof globalThis !== "undefined" && globalThis.FocusMyWorkoutsDates) || null;
  };

  /* ---------------- exercise name normalization ---------------- */

  /**
   * Stable comparison key: Unicode-normalize, trim, collapse repeated
   * internal whitespace, locale-independent case fold. Display spelling is
   * preserved separately — only this key is compared.
   */
  function normalizeExerciseName(name) {
    var s = String(name == null ? "" : name);
    if (s.normalize) s = s.normalize("NFKC");
    s = s.trim().replace(/\s+/g, " ");
    return s.toLocaleLowerCase("en-US");
  }

  function fail(code, message, field) {
    return { ok: false, code: code, message: message, field: field || null };
  }

  function pass(value) {
    return { ok: true, code: "OK", value: value === undefined ? null : value };
  }

  /* ---------------- shared field checks ---------------- */

  function checkDifficulty(v) {
    if (v == null || v === "") return pass(null);
    var n = Number(v);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 5) {
      return fail("INVALID_DIFFICULTY", tr("domain1.validation.invalidDifficulty", null, "Difficulty must be a whole number from 1 to 5."), "difficulty");
    }
    return pass(n);
  }

  function checkMuscles(v) {
    if (v == null) return pass([]);
    var list = Array.isArray(v) ? v : String(v).split(",");
    var out = [];
    list.forEach(function (m) {
      var t = String(m == null ? "" : m).trim().replace(/\s+/g, " ");
      if (t && out.indexOf(t) === -1) out.push(t);
    });
    return pass(out);
  }

  function checkSets(v) {
    if (v == null || v === "") return pass(null);
    var n = Number(v);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 100) {
      return fail("INVALID_SET_COUNT", tr("domain1.validation.invalidSetCount", null, "Sets must be a whole number from 1 to 100."), "sets");
    }
    return pass(n);
  }

  function checkReps(v) {
    if (v == null || v === "") return pass(null);
    var n = Number(v);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 1000) {
      return fail("INVALID_REPETITION_COUNT", tr("domain1.validation.invalidReps", null, "Reps must be a whole number from 1 to 1000."), "reps");
    }
    return pass(n);
  }

  function checkDurationSec(v) {
    if (v == null || v === "") return pass(null);
    var n = Number(v);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 12 * 3600) {
      return fail("INVALID_DURATION", tr("domain1.validation.invalidDuration", null, "Duration must be a whole number of seconds from 1 to 43200 (max 12h)."), "durationSec");
    }
    return pass(n);
  }

  function checkVideoUrl(v) {
    var s = String(v == null ? "" : v).trim();
    if (!s) return pass("");
    if (s.length > 2000) {
      return fail("INVALID_VIDEO_URL", tr("domain1.validation.invalidVideoUrlTooLong", null, "Video link is too long (max 2000 characters)."), "videoUrl");
    }
    if (!/^https?:\/\//i.test(s)) {
      return fail("INVALID_VIDEO_URL", tr("domain1.validation.invalidVideoUrlScheme", null, "Video link must start with http:// or https://."), "videoUrl");
    }
    return pass(s);
  }

  function checkWeight(v, unit) {
    if (v == null || v === "") return pass(null);
    var n = Number(v);
    var isLb = unit != null && String(unit).toLowerCase() === "lb";
    var max = isLb ? 2205 : 1000;
    var unitLabel = isLb ? "lb" : "kg";
    if (!isFinite(n) || n < 0.1 || n > max) {
      return fail("INVALID_WEIGHT", tr("domain1.validation.invalidWeight", { min: 0.1, max: max, unit: unitLabel }, "Weight must be a positive number from 0.1 to " + max + " " + unitLabel + "."), "weight");
    }
    return pass(Math.round(n * 100) / 100);
  }

  function checkWeightUnit(v) {
    if (v == null || v === "") return pass(null);
    var s = String(v).toLowerCase();
    if (s !== "kg" && s !== "lb") {
      return fail("INVALID_WEIGHT_UNIT", tr("domain1.validation.invalidWeightUnit", null, "Weight unit must be kg or lb."), "weightUnit");
    }
    return pass(s);
  }

  /* ---------------- exercises ---------------- */

  /**
   * Validate exercise fields. `isDuplicate(norm, excludeId)` is injected by
   * the caller (service layer) so this module stays persistence-free.
   */
  function validateExercise(input, opts) {
    opts = opts || {};
    var name = String((input && input.name) == null ? "" : input.name).trim().replace(/\s+/g, " ");
    if (!name) return fail("EXERCISE_NAME_REQUIRED", tr("domain1.validation.exerciseNameRequired", null, "Give the exercise a name."), "name");
    if (name.length > 120) return fail("EXERCISE_NAME_TOO_LONG", tr("domain1.validation.exerciseNameTooLong", null, "Exercise names are limited to 120 characters."), "name");
    var norm = normalizeExerciseName(name);
    if (!norm) return fail("EXERCISE_NAME_REQUIRED", tr("domain1.validation.exerciseNameRequired", null, "Give the exercise a name."), "name");
    if (typeof opts.isDuplicate === "function" && opts.isDuplicate(norm, input && input.id)) {
      return fail("EXERCISE_NAME_DUPLICATE", tr("domain1.validation.exerciseNameDuplicate", null, "An exercise with this name already exists."), "name");
    }
    var diff = checkDifficulty(input && input.difficulty);
    if (!diff.ok) return diff;
    var vu = checkVideoUrl(input && input.videoUrl);
    if (!vu.ok) return vu;
    var muscles = checkMuscles(input && input.muscles);
    var clean = {
      name: name,
      norm: norm,
      description: String((input && input.description) || "").trim().slice(0, 2000),
      muscles: muscles.value,
      difficulty: diff.value,
      videoUrl: vu.value,
      equipment: String((input && input.equipment) || "").trim().slice(0, 200),
      instructions: String((input && input.instructions) || "").trim().slice(0, 5000),
      notes: String((input && (input.notes != null ? input.notes : input.personalNotes)) || "").trim().slice(0, 5000),
      favorite: !!(input && input.favorite === true)
    };
    return { ok: true, code: "OK", value: clean };
  }

  /* ---------------- group exercise configs ---------------- */

  /**
   * Validate one per-group exercise configuration. Reps and duration are
   * mutually exclusive: `mode` is "reps", "duration" or null (not configured).
   */
  function validateGroupEntry(input) {
    if (!input || typeof input.exerciseId !== "string" || !input.exerciseId) {
      return fail("GROUP_EXERCISE_REFERENCE_INVALID", tr("domain1.validation.groupEntryExerciseInvalid", null, "Each group entry must reference an existing exercise."), "exerciseId");
    }
    var sets = checkSets(input.sets);
    if (!sets.ok) return sets;
    var mode = input.mode == null || input.mode === "" ? null : String(input.mode);
    if (mode !== null && mode !== "reps" && mode !== "duration") {
      return fail("INVALID_MEASUREMENT_MODE", tr("domain1.validation.invalidMeasurementMode", null, "Measurement mode must be repetitions or duration."), "mode");
    }
    var reps = pass(null), durationSec = pass(null);
    if (mode === "reps") {
      reps = checkReps(input.reps);
      if (!reps.ok) return reps;
      if (input.durationSec != null && input.durationSec !== "") {
        return fail("REPS_AND_DURATION_CONFLICT", tr("domain1.validation.repsAndDurationConflict", null, "Use repetitions or duration — not both — for one exercise."), "durationSec");
      }
    } else if (mode === "duration") {
      durationSec = checkDurationSec(input.durationSec);
      if (!durationSec.ok) return durationSec;
      if (input.reps != null && input.reps !== "") {
        return fail("REPS_AND_DURATION_CONFLICT", tr("domain1.validation.repsAndDurationConflict", null, "Use repetitions or duration — not both — for one exercise."), "reps");
      }
    } else {
      // No mode: neither target may be set silently.
      if (input.reps != null && input.reps !== "") {
        return fail("REPS_WITHOUT_MODE", tr("domain1.validation.repsWithoutMode", null, "Choose the repetitions mode to set a rep target."), "reps");
      }
      if (input.durationSec != null && input.durationSec !== "") {
        return fail("DURATION_WITHOUT_MODE", tr("domain1.validation.durationWithoutMode", null, "Choose the duration mode to set a time target."), "durationSec");
      }
    }
    var weight = checkWeight(input.weight, input.weightUnit);
    if (!weight.ok) return weight;
    var wUnit = checkWeightUnit(input.weightUnit);
    if (!wUnit.ok) return wUnit;
    return {
      ok: true, code: "OK",
      value: {
        exerciseId: input.exerciseId,
        sets: sets.value, mode: mode,
        reps: reps.value, durationSec: durationSec.value,
        weight: weight.value,
        weightUnit: weight.value == null ? null : (wUnit.value || "kg"),
        notes: String(input.notes || "").trim().slice(0, 1000)
      }
    };
  }

  function validateGroup(input, opts) {
    opts = opts || {};
    var name = String((input && input.name) == null ? "" : input.name).trim().replace(/\s+/g, " ");
    if (!name) return fail("GROUP_NAME_REQUIRED", tr("domain1.validation.groupNameRequired", null, "Give the group a name."), "name");
    if (name.length > 120) return fail("GROUP_NAME_TOO_LONG", tr("domain1.validation.groupNameTooLong", null, "Group names are limited to 120 characters."), "name");
    var nameNorm = normalizeExerciseName(name);
    if (typeof opts.isDuplicate === "function" && opts.isDuplicate(nameNorm, input && input.id)) {
      return fail("GROUP_NAME_DUPLICATE", tr("domain1.validation.groupNameDuplicate", null, "A group with this name already exists."), "name");
    }
    var diff = checkDifficulty(input && input.difficulty);
    if (!diff.ok) return diff;
    var muscles = checkMuscles(input && input.muscles);
    var items = Array.isArray(input && input.items) ? input.items : [];
    var seen = {};
    for (var i = 0; i < items.length; i++) {
      var r = validateGroupEntry(items[i]);
      if (!r.ok) return r;
      if (seen[r.value.exerciseId]) {
        return fail("GROUP_EXERCISE_DUPLICATE", tr("domain1.validation.groupExerciseDuplicate", null, "An exercise can appear only once in a group."), "items");
      }
      seen[r.value.exerciseId] = true;
      if (typeof opts.exerciseExists === "function" && !opts.exerciseExists(r.value.exerciseId)) {
        return fail("GROUP_EXERCISE_REFERENCE_INVALID", tr("domain1.validation.groupExerciseMissing", null, "One entry references an exercise that no longer exists."), "items");
      }
    }
    return {
      ok: true, code: "OK",
      value: {
        name: name,
        description: String((input && input.description) || "").trim().slice(0, 2000),
        muscles: muscles.value, difficulty: diff.value, items: items.map(function (it) { return validateGroupEntry(it).value; }),
        favorite: !!(input && input.favorite === true)
      }
    };
  }

  /* ---------------- weekly plans ---------------- */

  function validatePlan(input, opts) {
    opts = opts || {};
    var name = String((input && input.name) == null ? "" : input.name).trim().replace(/\s+/g, " ");
    if (!name) return fail("PLAN_NAME_REQUIRED", tr("domain1.validation.planNameRequired", null, "Give the weekly plan a name."), "name");
    if (name.length > 120) return fail("PLAN_NAME_TOO_LONG", tr("domain1.validation.planNameTooLong", null, "Plan names are limited to 120 characters."), "name");
    var nameNorm = normalizeExerciseName(name);
    if (typeof opts.isDuplicate === "function" && opts.isDuplicate(nameNorm, input && input.id)) {
      return fail("PLAN_NAME_DUPLICATE", tr("domain1.validation.planNameDuplicate", null, "A weekly plan with this name already exists."), "name");
    }
    var diff = checkDifficulty(input && input.difficulty);
    if (!diff.ok) return diff;
    return {
      ok: true, code: "OK",
      value: {
        name: name,
        description: String((input && input.description) || "").trim().slice(0, 2000),
        difficulty: diff.value
      }
    };
  }

  /**
   * A day is either planned rest (exclusive) or a training day. Returns the
   * normalized day or a PLANNED_REST_CONFLICT failure.
   */
  function validatePlanDay(day) {
    var d = day || {};
    var rest = d.rest === true;
    var notes = String(d.notes || "").trim().slice(0, 1000);
    var nickname = String(d.nickname || "").trim().replace(/\s+/g, " ").slice(0, 30);
    var items = Array.isArray(d.items) ? d.items : [];
    if (rest && items.length) {
      return fail("PLANNED_REST_CONFLICT", tr("domain1.validation.plannedRestConflict", null, "A planned rest day cannot hold groups or exercises. Remove them first, or switch the day back to training."), "rest");
    }
    return { ok: true, code: "OK", value: { rest: rest, notes: notes, nickname: nickname, items: items } };
  }

  /* ---------------- overrides ---------------- */

  var OVERRIDE_OPS = [
    "add-item", "remove-item", "update-item", "move-item",
    "set-rest", "set-notes", "set-nickname", "copy-day", "clear-day",
    "add-instance-item", "remove-instance-item", "update-instance-item",
    "move-instance-item", "replace-instance-item"
  ];

  function validateOverride(input, weekStartsOn) {
    if (!input || typeof input.planId !== "string" || !input.planId) {
      return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverridePlanRequired", null, "An override must belong to a weekly plan."), "planId");
    }
    var dd = D();
    var weekId = String(input.weekId || "");
    if (!dd || !dd.validISO(weekId)) {
      return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverrideWeekInvalid", null, "An override needs a valid local week identifier."), "weekId");
    }
    var dayIndex = Number(input.dayIndex);
    if (!isFinite(dayIndex) || Math.floor(dayIndex) !== dayIndex || dayIndex < 0 || dayIndex > 6) {
      return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverrideDayInvalid", null, "An override must target one of the seven weekdays."), "dayIndex");
    }
    if (OVERRIDE_OPS.indexOf(input.op) === -1) {
      return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverrideUnknownOp", null, "Unknown override operation."), "op");
    }
    if (input.op === "set-rest") {
      var v = input.payload && input.payload.rest;
      if (v !== true && v !== false) return fail("PLANNED_REST_CONFLICT", tr("domain1.validation.weeklyOverrideRestBool", null, "A rest change must be true or false."), "rest");
    }
    if (input.op === "set-nickname") {
      var nick = input.payload && input.payload.nickname;
      if (nick != null && typeof nick !== "string") {
        return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverrideNicknameInvalid", null, "A day nickname must be text."), "nickname");
      }
    }
    if (input.op === "copy-day") {
      var src = input.payload && input.payload.day;
      if (!src || typeof src !== "object" || typeof src.rest !== "boolean" || !Array.isArray(src.items)) {
        return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.validation.weeklyOverrideCopyDayInvalid", null, "Copy day needs a valid source day."), "day");
      }
    }
    return pass(true);
  }

  var api = {
    normalizeExerciseName: normalizeExerciseName,
    validateExercise: validateExercise,
    validateGroupEntry: validateGroupEntry,
    validateGroup: validateGroup,
    validatePlan: validatePlan,
    validatePlanDay: validatePlanDay,
    validateOverride: validateOverride,
    OVERRIDE_OPS: OVERRIDE_OPS,
    checkDifficulty: checkDifficulty, checkMuscles: checkMuscles, checkVideoUrl: checkVideoUrl,
    checkSets: checkSets, checkReps: checkReps,
    checkDurationSec: checkDurationSec, checkWeight: checkWeight,
    checkWeightUnit: checkWeightUnit
  };

  window.Focus = window.Focus || {};
  window.Focus.MyWorkoutsValidation = api;
  if (typeof globalThis !== "undefined") globalThis.FocusMyWorkoutsValidation = api;
})();
