/* =========================================================================
 * Focus.I18n catalog resolver — display-time localization for built-in
 * content and canonical taxonomy labels.
 * -------------------------------------------------------------------------
 * Stored IndexedDB records stay untouched. A built-in field is localized only
 * when its record has a known catalog id AND the stored value still equals the
 * shipped English default; user-edited or user-created content is returned
 * verbatim. Known built-in workout/measurement type tokens are mapped at the
 * display layer; custom tokens are returned unchanged.
 * ========================================================================= */
(function (root) {
  "use strict";
  var F = root.Focus = root.Focus || {};
  var I = F.I18n;
  if (!I) return;

  var WORKOUT_TYPE_KEYS = {
    Back: "back", Chest: "chest", Legs: "legs", Biceps: "biceps", Triceps: "triceps",
    Shoulders: "shoulders", Forearms: "forearms", Abs: "abs", Walk: "walk", Bike: "bike",
    Cardio: "cardio", HIIT: "hiit", Other: "other",
    Strength: "strength", Arms: "arms", Running: "running", Walking: "walking",
    Cycling: "cycling", Swimming: "swimming", Sports: "sports"
  };
  var MEAS_TYPE_KEYS = {
    "Weight": "weight", "Body Fat %": "bodyFat", "Height": "height", "Neck": "neck",
    "Waist": "waist", "Chest": "chest", "Hips": "hips", "Arm": "arm", "Thigh": "thigh"
  };
  var MUSCLE_KEYS = {
    Chest: "chest", Back: "back", Shoulders: "shoulders", Biceps: "biceps",
    Triceps: "triceps", Forearms: "forearms", Legs: "legs", Glutes: "glutes",
    Calves: "calves", Core: "core", Abs: "abs", Cardio: "cardio", Mixed: "mixed"
  };

  var built = null;
  function norm(s) {
    return String(s == null ? "" : s).trim().replace(/\s+/g, " ").normalize("NFKC").toLowerCase();
  }
  function build() {
    if (built) return built;
    var lib = root.FocusExerciseLibrary || {};
    var exercises = {}, groups = {}, exerciseNames = {};
    (lib.exercises || []).forEach(function (e) {
      if (!e || !e.id) return;
      exercises[e.id] = e;
      exerciseNames[norm(e.name)] = e.id;
    });
    (lib.groups || []).forEach(function (g) {
      if (!g || !g.id) return;
      groups[g.id] = g;
    });
    var plans = {};
    if (lib.defaultPlan && lib.defaultPlan.id) plans[lib.defaultPlan.id] = lib.defaultPlan;
    built = { exercises: exercises, groups: groups, exerciseNames: exerciseNames, plans: plans };
    return built;
  }

  function keyExists(key) { return I.hasKey(key, I.getLanguage()); }
  function tr(key, fallback) {
    if (!key || !keyExists(key)) return fallback;
    return I.t(key);
  }
  function isEnglish() { return I.getLanguage() === "en"; }

  function muscleLabel(tag) {
    var suffix = MUSCLE_KEYS[tag];
    if (!suffix) return tag;
    return tr("term.muscle." + suffix, tag);
  }
  function musclesLabel(list) {
    if (!Array.isArray(list)) return list;
    return list.map(muscleLabel);
  }

  function workoutTypeLabel(value) {
    var suffix = WORKOUT_TYPE_KEYS[value];
    if (!suffix) return value;
    return tr("term.workoutType." + suffix, value);
  }
  function workoutTypesLabel(typeStr) {
    return String(typeStr == null ? "" : typeStr).split(",").map(function (s) {
      return s.trim();
    }).filter(Boolean).map(workoutTypeLabel).join(", ");
  }
  function measurementTypeLabel(type) {
    var suffix = MEAS_TYPE_KEYS[type];
    if (!suffix) return type;
    return tr("term.measurementType." + suffix, type);
  }

  function exerciseField(rec, field) {
    if (!rec) return "";
    var value = rec[field];
    if (value == null) return value;
    if (field === "muscles") return musclesLabel(value);
    if (isEnglish()) return value;
    var def = build().exercises[rec.id];
    if (!def) return value;
    if (value !== def[field]) return value;
    if (!value) return value;
    return tr("content.exercise." + rec.id + "." + field, value);
  }
  function exerciseName(rec) { return exerciseField(rec, "name"); }
  function exerciseDescription(rec) { return exerciseField(rec, "description"); }
  function exerciseInstructions(rec) { return exerciseField(rec, "instructions"); }
  function exerciseNotes(rec) { return exerciseField(rec, "notes"); }
  function exerciseEquipment(rec) { return exerciseField(rec, "equipment"); }
  function exerciseMuscles(rec) { return rec ? musclesLabel(rec.muscles) : []; }

  function groupField(rec, field) {
    if (!rec) return "";
    var value = rec[field];
    if (value == null) return value;
    if (isEnglish()) return value;
    var def = build().groups[rec.id];
    if (!def) return value;
    if (value !== def[field]) return value;
    if (!value) return value;
    return tr("content.group." + rec.id + "." + field, value);
  }
  function groupName(rec) { return groupField(rec, "name"); }
  function groupDescription(rec) { return groupField(rec, "description"); }

  function groupItemNote(groupId, exerciseId, note) {
    if (!note || isEnglish()) return note;
    var def = build().groups[groupId];
    if (!def) return note;
    var exId = exerciseId || null;
    if (!exId) return note;
    var match = (def.items || []).some(function (it) {
      var id = it.exerciseId || build().exerciseNames[norm(it.exerciseName)];
      return id === exId && it.notes === note;
    });
    if (!match) return note;
    return tr("content.group." + groupId + ".item." + exId + ".notes", note);
  }

  function planName(plan) {
    if (!plan || !plan.name) return plan ? plan.name : "";
    if (isEnglish()) return plan.name;
    var def = build().plans[plan.id];
    if (def && plan.name === def.name) return tr("content.plan." + plan.id + ".name", plan.name);
    var plans = build().plans;
    var ids = Object.keys(plans);
    for (var i = 0; i < ids.length; i++) {
      var pd = plans[ids[i]];
      var canonicalCopy = String(pd.name || "") + " (copy)";
      if (plan.name.indexOf(canonicalCopy) !== 0) continue;
      var rest = plan.name.slice(canonicalCopy.length);
      if (rest !== "" && !/^ \d+$/.test(rest)) continue;
      return tr("content.plan." + ids[i] + ".name", pd.name) +
        tr("myworkouts.plan.copySuffix", " (copy)") + rest;
    }
    return plan.name;
  }
  function planDescription(plan) {
    if (!plan) return "";
    var value = plan.description || "";
    if (!value || isEnglish()) return value;
    var def = build().plans[plan.id];
    if (!def || value !== def.description) return value;
    return tr("content.plan." + plan.id + ".description", value);
  }
  function planGroupName(item) {
    if (!item) return "";
    var inst = item.instance || null;
    var groupId = inst && inst.groupId ? inst.groupId : item.refId;
    var stored = inst && inst.groupName ? inst.groupName : "";
    if (!stored || isEnglish()) return stored;
    var def = build().groups[groupId];
    if (!def || stored !== def.name) return stored;
    return tr("content.group." + groupId + ".name", stored);
  }

  var api = {
    muscleLabel: muscleLabel, musclesLabel: musclesLabel,
    workoutTypeLabel: workoutTypeLabel, workoutTypesLabel: workoutTypesLabel,
    measurementTypeLabel: measurementTypeLabel,
    exerciseField: exerciseField, exerciseName: exerciseName,
    exerciseDescription: exerciseDescription, exerciseInstructions: exerciseInstructions,
    exerciseNotes: exerciseNotes, exerciseEquipment: exerciseEquipment,
    exerciseMuscles: exerciseMuscles,
    groupField: groupField, groupName: groupName, groupDescription: groupDescription,
    groupItemNote: groupItemNote,
    planName: planName, planDescription: planDescription, planGroupName: planGroupName
  };
  I.catalog = api;
  I.workoutTypeLabel = workoutTypeLabel;
  I.workoutTypesLabel = workoutTypesLabel;
  I.measurementTypeLabel = measurementTypeLabel;
  I.muscleLabel = muscleLabel;
  I.exerciseField = exerciseField;
  I.groupField = groupField;
  I.planName = planName;
  I.planGroupName = planGroupName;
})(typeof window !== "undefined" ? window : globalThis);
