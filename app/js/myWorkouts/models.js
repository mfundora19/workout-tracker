/* =========================================================================
 * Focus.MyWorkouts — domain models and factories (pure, DOM-free)
 * -------------------------------------------------------------------------
 * Ownership recap:
 * - Exercise: global metadata only (name, muscles, difficulty, …).
 * - WorkoutGroup: reusable combination + group-level exercise configs.
 * - WeeklyPlan: seven-day template; group instances carry their own copy
 *   of the group composition so plan edits never touch the original group.
 * - WeeklyOverride: one granular op scoped to (plan, week, day).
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
  function formatNumber(value, opts, fallback) {
    var i = I18n();
    if (i && typeof i.formatNumber === "function") return i.formatNumber(value, opts);
    return fallback;
  }

  var uid = function () {
    return "mw-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  };
  var nowIso = function () { return new Date().toISOString(); };

  /** Suggested muscle tags. Free-form tags are allowed; these are shortcuts. */
  var MUSCLE_SUGGESTIONS = [
    "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Forearms",
    "Legs", "Glutes", "Calves", "Core", "Abs", "Cardio"
  ];

  var DAY_COUNT = 7;

  function newExercise(clean) {
    var t = nowIso();
    return {
      id: uid(),
      name: clean.name, norm: clean.norm,
      description: clean.description || "", muscles: clean.muscles || [],
      difficulty: clean.difficulty == null ? null : clean.difficulty,
      equipment: clean.equipment || "", instructions: clean.instructions || "",
      notes: clean.notes || "", videoUrl: clean.videoUrl || "",
      favorite: clean.favorite === true,
      archived: false, createdAt: t, updatedAt: t
    };
  }

  /** One reusable group↔exercise relationship (the group owns the config). */
  function newGroupEntry(cfg, order) {
    return {
      refId: uid(),
      exerciseId: cfg.exerciseId,
      order: order,
      sets: cfg.sets == null ? null : cfg.sets,
      mode: cfg.mode || null,
      reps: cfg.reps == null ? null : cfg.reps,
      durationSec: cfg.durationSec == null ? null : cfg.durationSec,
      weight: cfg.weight == null ? null : cfg.weight,
      weightUnit: cfg.weight == null ? null : (cfg.weightUnit || "kg"),
      notes: cfg.notes || ""
    };
  }

  function newGroup(clean) {
    var t = nowIso();
    var items = (clean.items || []).map(function (cfg, i) { return newGroupEntry(cfg, i); });
    return {
      id: uid(),
      name: clean.name, description: clean.description || "",
      muscles: clean.muscles || [],
      difficulty: clean.difficulty == null ? null : clean.difficulty,
      items: items,
      favorite: clean.favorite === true,
      archived: false, createdAt: t, updatedAt: t
    };
  }

  function emptyDay() {
    return { rest: false, notes: "", nickname: "", items: [] };
  }

  function newPlan(clean) {
    var t = nowIso();
    var days = [];
    for (var i = 0; i < DAY_COUNT; i++) days.push(emptyDay());
    return {
      id: uid(),
      name: clean.name, description: clean.description || "",
      difficulty: clean.difficulty == null ? null : clean.difficulty,
      days: days, createdAt: t, updatedAt: t
    };
  }

  /** Standalone exercise entry on a plan day (plan owns the config). */
  function newPlanExerciseItem(exerciseId, cfg) {
    cfg = cfg || {};
    return {
      itemId: uid(),
      kind: "exercise", refId: exerciseId, order: 0,
      config: {
        sets: cfg.sets == null ? null : cfg.sets,
        mode: cfg.mode || null,
        reps: cfg.reps == null ? null : cfg.reps,
        durationSec: cfg.durationSec == null ? null : cfg.durationSec,
        weight: cfg.weight == null ? null : cfg.weight,
        weightUnit: cfg.weight == null ? null : (cfg.weightUnit || "kg"),
        notes: cfg.notes || ""
      },
      instance: null
    };
  }

  /**
   * Group reference on a plan day. The instance carries a deep copy of the
   * group's composition at add time — editing it never mutates the group.
   */
  function newPlanGroupItem(group) {
    return {
      itemId: uid(),
      kind: "group", refId: group.id, order: 0,
      config: null,
      instance: {
        groupId: group.id,
        groupName: group.name,
        items: (group.items || []).map(function (e) {
          return {
            refId: uid(), exerciseId: e.exerciseId, order: e.order,
            sets: e.sets, mode: e.mode, reps: e.reps,
            durationSec: e.durationSec, weight: e.weight,
            weightUnit: e.weightUnit, notes: e.notes || ""
          };
        })
      }
    };
  }

  /** One granular temporary change scoped to (plan, week, day). */
  function newOverride(planId, weekId, dayIndex, op, payload, target) {
    var t = nowIso();
    return {
      id: uid(), planId: planId, weekId: weekId, dayIndex: dayIndex,
      op: op, payload: payload || {}, target: target || "day",
      createdAt: t, updatedAt: t
    };
  }

  /** Human-readable short target for one exercise config. */
  function configSummary(cfg) {
    if (!cfg) return tr("domain1.models.notConfigured", null, "Not configured");
    var parts = [];
    if (cfg.sets != null) parts.push(tr("domain1.models.sets", { count: cfg.sets }, cfg.sets + " sets"));
    if (cfg.mode === "reps" && cfg.reps != null) parts.push(tr("domain1.models.reps", { count: cfg.reps }, "× " + cfg.reps + " reps"));
    else if (cfg.mode === "duration" && cfg.durationSec != null) parts.push("× " + formatDuration(cfg.durationSec));
    if (cfg.weight != null) {
      var w = formatNumber(Math.round(Number(cfg.weight) * 100) / 100, null, String(Math.round(Number(cfg.weight) * 100) / 100));
      parts.push(w + " " + (cfg.weightUnit || "kg"));
    }
    return parts.length ? parts.join(" · ") : tr("domain1.models.notConfigured", null, "Not configured");
  }

  function formatDuration(sec) {
    var s = Math.round(Number(sec));
    if (!isFinite(s) || s < 0) return "—";
    if (s < 60) return tr("domain1.duration.seconds", { value: formatNumber(s, null, String(s)) }, s + "s");
    if (s > 90) {
      var mins = Math.round(s / 6) / 10;
      var num = mins % 1 === 0 ? String(mins) : formatNumber(mins, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, mins.toFixed(1));
      return tr("domain1.duration.minutes", { value: num }, num + " min");
    }
    var m = Math.floor(s / 60), r = s % 60;
    if (r) {
      return tr("domain1.duration.minutesSeconds", { m: formatNumber(m, null, String(m)), s: formatNumber(r, null, String(r)) }, m + "m " + r + "s");
    }
    return tr("domain1.duration.minutes", { value: formatNumber(m, null, String(m)) }, m + " min");
  }

  var api = {
    uid: uid,
    MUSCLE_SUGGESTIONS: MUSCLE_SUGGESTIONS, DAY_COUNT: DAY_COUNT,
    newExercise: newExercise, newGroupEntry: newGroupEntry, newGroup: newGroup,
    emptyDay: emptyDay, newPlan: newPlan,
    newPlanExerciseItem: newPlanExerciseItem, newPlanGroupItem: newPlanGroupItem,
    newOverride: newOverride,
    configSummary: configSummary, formatDuration: formatDuration
  };

  window.Focus = window.Focus || {};
  window.Focus.MyWorkoutsModels = api;
  if (typeof globalThis !== "undefined") globalThis.FocusMyWorkoutsModels = api;
})();
