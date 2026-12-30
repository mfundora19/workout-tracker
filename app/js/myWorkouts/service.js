/* =========================================================================
 * Focus.MyWorkouts — service layer: business logic + persistence calls
 * -------------------------------------------------------------------------
 * Owns every rule: uniqueness, referential integrity, default-plan policy,
 * plan-instance isolation and the template + override effective view.
 * UI code calls these async functions; pure helpers stay in validation.js,
 * models.js and dateUtils.js. Nothing here touches the DOM.
 *
 * Result convention: { ok, code, message, ...data }. Permanent template
 * writes return { ..., permanent: true }; temporary week overrides return
 * { ..., permanent: false, override }.
 * ========================================================================= */
(function () {
  "use strict";

  var S = function () { return window.Focus.Store; };
  var V = function () { return window.Focus.MyWorkoutsValidation; };
  var M = function () { return window.Focus.MyWorkoutsModels; };
  var DD = function () { return window.Focus.MyWorkoutsDates; };
  var I18n = function () { return (window.Focus && window.Focus.I18n) || null; };
  function tr(key, params, fallback) {
    var i = I18n();
    if (!i || typeof i.t !== "function") return fallback;
    var value = i.t(key, params);
    return value === key ? fallback : value;
  }
  function displayExerciseName(e) {
    var i = I18n();
    if (e && i && i.catalog && typeof i.catalog.exerciseName === "function") return i.catalog.exerciseName(e);
    return e ? e.name : "";
  }
  function displayMuscleLabel(m) {
    var i = I18n();
    if (i && typeof i.muscleLabel === "function") return i.muscleLabel(m);
    return m;
  }
  function displayGroupNameById(id, fallback) {
    var g = id ? getGroup(id) : null;
    var i = I18n();
    if (g && i && i.catalog && typeof i.catalog.groupName === "function") return i.catalog.groupName(g);
    return fallback;
  }
  function displayPlanNameById(id, fallback) {
    var p = id ? getPlan(id) : null;
    var i = I18n();
    if (p && i && i.catalog && typeof i.catalog.planName === "function") return i.catalog.planName(p);
    return fallback;
  }

  function fail(code, message, extra) {
    return Object.assign({ ok: false, code: code, message: message }, extra || {});
  }
  function pass(data) {
    return Object.assign({ ok: true, code: "OK" }, data || {});
  }
  function stamp(rec) {
    rec.updatedAt = new Date().toISOString();
    return rec;
  }

  /* Serialize planning writes so uniqueness checks and saves are atomic even
   * when two calls start before the first one finishes. */
  var mwWriteChain = Promise.resolve();
  function runLocked(fn) {
    var run = mwWriteChain.then(fn, fn);
    mwWriteChain = run.then(function () {}, function () {});
    return run;
  }

  /* ---------------- lookups (synchronous, off the Store cache) ---------------- */

  function exercises(includeArchived) {
    var list = S().mwExercises || [];
    return includeArchived ? list.slice() : list.filter(function (e) { return !e.archived; });
  }
  function groups(includeArchived) {
    var list = S().mwGroups || [];
    return includeArchived ? list.slice() : list.filter(function (g) { return !g.archived; });
  }
  function plans() { return (S().mwPlans || []).slice(); }
  function getExercise(id) { return S().mwGetExercise(id); }
  function getGroup(id) { return S().mwGetGroup(id); }
  function getPlan(id) { return S().mwGetPlan(id); }

  function exerciseNameTaken(norm, excludeId) {
    return (S().mwExercises || []).some(function (e) {
      return e.norm === norm && e.id !== excludeId;
    });
  }

  function searchExercises(query, opts) {
    var q = String(query || "").trim().toLowerCase();
    var list = exercises(opts && opts.includeArchived);
    if (q) {
      list = list.filter(function (e) {
        return String(e.name || "").toLowerCase().indexOf(q) !== -1 ||
          String(displayExerciseName(e) || "").toLowerCase().indexOf(q) !== -1 ||
          (e.muscles || []).some(function (m) {
            return String(m).toLowerCase().indexOf(q) !== -1 ||
              String(displayMuscleLabel(m) || "").toLowerCase().indexOf(q) !== -1;
          });
      });
    }
    if (opts && opts.muscle) {
      list = list.filter(function (e) { return (e.muscles || []).indexOf(opts.muscle) !== -1; });
    }
    if (opts && opts.uncategorized) {
      list = list.filter(function (e) { return !(e.muscles || []).length; });
    }
    if (opts && opts.favorites) {
      list = list.filter(function (e) { return e.favorite === true; });
    }
    var dir = (opts && opts.sort === "za") ? -1 : 1;
    var i18n = I18n();
    var locale = (i18n && typeof i18n.getLanguage === "function" && i18n.getLanguage() !== "en" && typeof i18n.locale === "function") ? i18n.locale() : undefined;
    return list.sort(function (a, b) {
      return String(displayExerciseName(a)).localeCompare(String(displayExerciseName(b)), locale) * dir;
    });
  }

  function muscleFacets() {
    var map = {};
    (S().mwExercises || []).forEach(function (e) {
      (e.muscles || []).forEach(function (m) { map[m] = (map[m] || 0) + 1; });
    });
    var uncategorized = (S().mwExercises || []).filter(function (e) { return !(e.muscles || []).length; }).length;
    return { muscles: Object.keys(map).sort(), counts: map, uncategorized: uncategorized };
  }

  /* ---------------- exercises ---------------- */

  async   function createExercise(input) {
    return runLocked(async function () {
      var r = V().validateExercise(input, { isDuplicate: exerciseNameTaken });
      if (!r.ok) return r;
      var rec = M().newExercise(r.value);
      await S().mwSaveExercise(rec);
      return pass({ exercise: rec });
    });
  }

  function updateExercise(id, patch) {
    return runLocked(async function () {
      var cur = getExercise(id);
      if (!cur) return fail("EXERCISE_NOT_FOUND", tr("domain1.service.exerciseNotFound", null, "This exercise no longer exists."));
      var merged = Object.assign({}, cur, patch, { id: cur.id });
      var r = V().validateExercise(merged, { isDuplicate: exerciseNameTaken });
      if (!r.ok) return r;
      var rec = stamp(Object.assign({}, cur, r.value, {
        norm: r.value.norm, archived: cur.archived,
        createdAt: cur.createdAt
      }));
      await S().mwSaveExercise(rec);
      // References resolve the updated metadata live; per-group and per-plan
      // configs are stored on the relationship, so they are untouched.
      return pass({ exercise: rec });
    });
  }

  /** Where an exercise is used: groups + plans (with day + item context). */
  function exerciseUsage(exerciseId) {
    var inGroups = (S().mwGroups || []).filter(function (g) {
      return (g.items || []).some(function (it) { return it.exerciseId === exerciseId; });
    }).map(function (g) { return { id: g.id, name: g.name, archived: !!g.archived }; });
    var inPlans = [];
    (S().mwPlans || []).forEach(function (p) {
      (p.days || []).forEach(function (d, di) {
        (d.items || []).forEach(function (it) {
          if (it.kind === "exercise" && it.refId === exerciseId) {
            inPlans.push({ planId: p.id, planName: p.name, dayIndex: di, itemId: it.itemId, via: "direct" });
          } else if (it.kind === "group" && it.instance && (it.instance.items || []).some(function (e) { return e.exerciseId === exerciseId; })) {
            inPlans.push({ planId: p.id, planName: p.name, dayIndex: di, itemId: it.itemId, via: it.instance.groupName || "group" });
          }
        });
      });
    });
    return { groups: inGroups, plans: inPlans };
  }

  async function archiveExercise(id, archived) {
    var cur = getExercise(id);
    if (!cur) return fail("EXERCISE_NOT_FOUND", tr("domain1.service.exerciseNotFound", null, "This exercise no longer exists."));
    var rec = stamp(Object.assign({}, cur, { archived: archived !== false }));
    await S().mwSaveExercise(rec);
    return pass({ exercise: rec });
  }

  async function setExerciseFavorite(id, favorite) {
    var cur = getExercise(id);
    if (!cur) return fail("EXERCISE_NOT_FOUND", tr("domain1.service.exerciseNotFound", null, "This exercise no longer exists."));
    var rec = stamp(Object.assign({}, cur, { favorite: favorite === true }));
    await S().mwSaveExercise(rec);
    return pass({ exercise: rec });
  }

  async function deleteExercise(id) {
    var cur = getExercise(id);
    if (!cur) return fail("EXERCISE_NOT_FOUND", tr("domain1.service.exerciseNotFound", null, "This exercise no longer exists."));
    var use = exerciseUsage(id);
    if (use.groups.length || use.plans.length) {
      return fail("EXERCISE_IN_USE", tr("domain1.service.exerciseInUse", null, "This exercise is still used and cannot be deleted."), { usage: use });
    }
    await S().mwDeleteExercise(id);
    return pass({});
  }

  /* ---------------- groups ---------------- */

  function groupNameTaken(norm, excludeId) {
    return (S().mwGroups || []).some(function (g) {
      return g.id !== excludeId && V().normalizeExerciseName(g.name) === norm;
    });
  }
  function planNameTaken(norm, excludeId) {
    return (S().mwPlans || []).some(function (p) {
      return p.id !== excludeId && V().normalizeExerciseName(p.name) === norm;
    });
  }

  function createGroup(input) {
    return runLocked(async function () {
      var r = V().validateGroup(input, { exerciseExists: function (eid) { return !!getExercise(eid); }, isDuplicate: groupNameTaken });
      if (!r.ok) return r;
      var rec = M().newGroup(r.value);
      await S().mwSaveGroup(rec);
      return pass({ group: rec });
    });
  }

  function updateGroup(id, patch) {
    return runLocked(async function () {
      var cur = getGroup(id);
      if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
      var merged = Object.assign({}, cur, patch, { id: cur.id });
      if (!patch || patch.items === undefined) merged.items = entryInputs(cur.items);
      var r = V().validateGroup(merged, { exerciseExists: function (eid) { return !!getExercise(eid); }, isDuplicate: groupNameTaken });
      if (!r.ok) return r;
            var items = r.value.items.map(function (cfg, i) {
        var prev = (cur.items || []).find(function (it) { return it.exerciseId === cfg.exerciseId; });
        return {
          refId: prev ? prev.refId : M().uid(), exerciseId: cfg.exerciseId, order: i,
          sets: cfg.sets, mode: cfg.mode, reps: cfg.reps,
          durationSec: cfg.durationSec, weight: cfg.weight,
          weightUnit: cfg.weightUnit, notes: cfg.notes || ""
        };
      });
      var rec = stamp(Object.assign({}, cur, r.value, {
        items: items, archived: cur.archived, createdAt: cur.createdAt
      }));
      await S().mwSaveGroup(rec);
      // Plan instances hold their own copies — they intentionally do NOT follow.
      return pass({ group: rec });
    });
  }

  function entryInputs(items) {
    return (items || []).map(function (it) {
      return {
        exerciseId: it.exerciseId, sets: it.sets, mode: it.mode, reps: it.reps,
        durationSec: it.durationSec, weight: it.weight,
        weightUnit: it.weightUnit, notes: it.notes
      };
    });
  }

  async function moveGroupEntry(groupId, refId, toIndex, opts) {
    var cur = getGroup(groupId);
    if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
    var items = (cur.items || []).slice().sort(function (a, b) { return a.order - b.order; });
    var from = items.findIndex(function (it) { return it.refId === refId; });
    if (from === -1) return fail("GROUP_EXERCISE_REFERENCE_INVALID", tr("domain1.service.entryNotInGroup", null, "This entry is not in the group."));
    var bounded = Math.max(0, Math.min(items.length - 1, Number(toIndex)));
    var moved = items.splice(from, 1)[0];
    items.splice(bounded, 0, moved);
    items.forEach(function (it, i) { it.order = i; });
    var rec = stamp(Object.assign({}, cur, { items: items }));
    await S().mwSaveGroup(rec);
    return pass({ group: rec });
  }

  async function removeGroupEntry(groupId, refId) {
    var cur = getGroup(groupId);
    if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
    if (!(cur.items || []).some(function (it) { return it.refId === refId; })) {
      return fail("GROUP_EXERCISE_REFERENCE_INVALID", tr("domain1.service.entryNotInGroup", null, "This entry is not in the group."));
    }
    var items = (cur.items || []).filter(function (it) { return it.refId !== refId; })
      .map(function (it, i) { it.order = i; return it; });
    var rec = stamp(Object.assign({}, cur, { items: items }));
    await S().mwSaveGroup(rec);
    return pass({ group: rec });
  }

  function groupUsage(groupId) {
    var inPlans = [];
    (S().mwPlans || []).forEach(function (p) {
      (p.days || []).forEach(function (d, di) {
        (d.items || []).forEach(function (it) {
          if (it.kind === "group" && it.refId === groupId) {
            inPlans.push({ planId: p.id, planName: p.name, dayIndex: di, itemId: it.itemId });
          }
        });
      });
    });
    return { plans: inPlans };
  }

  async function archiveGroup(id, archived) {
    var cur = getGroup(id);
    if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
    var rec = stamp(Object.assign({}, cur, { archived: archived !== false }));
    await S().mwSaveGroup(rec);
    return pass({ group: rec });
  }

  async function setGroupFavorite(id, favorite) {
    var cur = getGroup(id);
    if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
    var rec = stamp(Object.assign({}, cur, { favorite: favorite === true }));
    await S().mwSaveGroup(rec);
    return pass({ group: rec });
  }

  async function deleteGroup(id) {
    var cur = getGroup(id);
    if (!cur) return fail("GROUP_NOT_FOUND", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
    var use = groupUsage(id);
    if (use.plans.length) {
      return fail("GROUP_IN_USE", tr("domain1.service.groupInUse", null, "This group is still used by weekly plans."), { usage: use });
    }
    await S().mwDeleteGroup(id);
    return pass({});
  }

  /* ---------------- weekly plans ---------------- */

  function createPlan(input) {
    return runLocked(async function () {
      var r = V().validatePlan(input, { isDuplicate: planNameTaken });
      if (!r.ok) return r;
      var rec = M().newPlan(r.value);
      var first = (S().mwPlans || []).length === 0;
      await S().mwSavePlan(rec);
      // First plan becomes the default automatically.
      if (first) await S().setMwDefaultPlanId(rec.id);
      return pass({ plan: rec, isDefault: getDefaultPlanId() === rec.id });
    });
  }

  function updatePlan(id, patch) {
    return runLocked(async function () {
      var cur = getPlan(id);
      if (!cur) return fail("PLAN_NOT_FOUND", tr("domain1.service.planNotFound", null, "This weekly plan no longer exists."));
      var merged = Object.assign({}, cur, patch, { id: cur.id });
      var r = V().validatePlan(merged, { isDuplicate: planNameTaken });
      if (!r.ok) return r;
      var rec = stamp(Object.assign({}, cur, r.value, { days: cur.days, createdAt: cur.createdAt }));
      await S().mwSavePlan(rec);
      return pass({ plan: rec });
    });
  }

  function duplicatePlan(id) {
    return runLocked(async function () {
      var cur = getPlan(id);
      if (!cur) return fail("PLAN_NOT_FOUND", tr("domain1.service.planNotFound", null, "This weekly plan no longer exists."));
      var copy = JSON.parse(JSON.stringify(cur));
      copy.id = M().uid();
      var builtIn = (typeof window !== "undefined" && window.FocusExerciseLibrary && window.FocusExerciseLibrary.defaultPlan) || null;
      var isBuiltIn = !!(builtIn && cur.id === builtIn.id && cur.name === builtIn.name);
      var suffix = isBuiltIn ? " (copy)" : tr("domain1.service.copySuffix", null, " (copy)");
      copy.name = uniquePlanName(cur.name, suffix);
      var t = new Date().toISOString();
      copy.createdAt = t; copy.updatedAt = t;
      // Fresh ids for every nested item so the copy never shares mutable state.
      var reid = function (prefix) { return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); };
      (copy.days || []).forEach(function (d) {
        (d.items || []).forEach(function (it) {
          it.itemId = reid("pi");
          if (it.instance && Array.isArray(it.instance.items)) {
            it.instance.items.forEach(function (e) { e.refId = reid("ge"); });
          }
        });
      });
      await S().mwSavePlan(copy);
      return pass({ plan: copy });
    });
  }

  function uniquePlanName(base, suffix) {
    var names = new Set((S().mwPlans || []).map(function (p) { return p.name; }));
    suffix = suffix == null ? "" : String(suffix);
    var rawBase = String(base == null ? "" : base);
    // When the name is near the 120-char limit, trim the base once while
    // reserving room for the numeric suffix so repeated copies keep a
    // stable prefix and still fit.
    var maxBase = rawBase.length + suffix.length > 120
      ? Math.max(1, 120 - (suffix + " 99").length)
      : rawBase.length;
    var compose = function (tail) {
      var limit = Math.min(maxBase, Math.max(1, 120 - tail.length));
      return rawBase.slice(0, limit) + tail;
    };
    var cand = compose(suffix);
    if (!names.has(cand)) return cand;
    var n = 2;
    cand = compose(suffix + " " + n);
    while (names.has(cand)) { n++; cand = compose(suffix + " " + n); }
    return cand;
  }

  async function deletePlan(id, opts) {
    var cur = getPlan(id);
    if (!cur) return fail("PLAN_NOT_FOUND", tr("domain1.service.planNotFound", null, "This weekly plan no longer exists."));
    var remaining = (S().mwPlans || []).filter(function (p) { return p.id !== id; });
    var isDefault = getDefaultPlanId() === id;
    if (isDefault && remaining.length) {
      var next = (opts && opts.newDefaultId) || null;
      if (!next || !remaining.some(function (p) { return p.id === next; })) {
        return fail("PLAN_DEFAULT_REQUIRED",
          tr("domain1.service.planDefaultRequired", null, "Choose which plan becomes the default before deleting the current default."),
          { candidates: remaining.map(function (p) { return { id: p.id, name: p.name }; }) });
      }
      await S().setMwDefaultPlanId(next);
    }
    await S().mwDeletePlan(id);
    return pass({ deletedDefault: isDefault });
  }

  function getDefaultPlanId() {
    try { return S().getMwDefaultPlanId() || null; } catch (e) { return null; }
  }

  function getDefaultPlan() {
    var id = getDefaultPlanId();
    var p = id ? getPlan(id) : null;
    if (p) return p;
    // Self-heal: default points nowhere (or is empty) — fall back to first.
    var all = plans();
    return all.length ? all[0] : null;
  }

  async function setDefaultPlan(id) {
    var cur = getPlan(id);
    if (!cur) return fail("PLAN_NOT_FOUND", tr("domain1.service.planNotFound", null, "This weekly plan no longer exists."));
    await S().setMwDefaultPlanId(id);
    return pass({ plan: cur });
  }

  /* ---------------- plan day editing (template vs override) ---------------- */

  function weekIdNow() {
    var weekStartsOn = "monday";
    try { weekStartsOn = S().settings.weekStartsOn || "monday"; } catch (e) { /* default */ }
    return DD().currentWeekId(weekStartsOn);
  }

  function planDayOverrides(planId, weekId, dayIndex) {
    return (S().mwOverrides || [])
      .map(function (o, i) { return { o: o, i: i }; })
      .filter(function (x) { return x.o.planId === planId && x.o.weekId === weekId && x.o.dayIndex === dayIndex; })
      .sort(function (a, b) {
        if (a.o.createdAt === b.o.createdAt) return a.i - b.i;
        return a.o.createdAt < b.o.createdAt ? -1 : 1;
      })
      .map(function (x) { return x.o; });
  }

  /** Template day (no overrides applied). */
  function templateDay(planId, dayIndex) {
    var p = getPlan(planId);
    if (!p || !p.days || !p.days[dayIndex]) return null;
    return JSON.parse(JSON.stringify(p.days[dayIndex]));
  }

  /** Day nickname: plain quick-reference text, single-spaced, max 30 chars. */
  function normNick(v) {
    return String(v == null ? "" : v).trim().replace(/\s+/g, " ").slice(0, 30);
  }

  /**
   * Effective day = template with this week's overrides applied in order.
   * Returns { day, overridesApplied, weekId }.
   */
  function effectiveDay(planId, dayIndex, weekId) {
    var wid = weekId || weekIdNow();
    var base = templateDay(planId, dayIndex) || { rest: false, notes: "", nickname: "", items: [] };
    var ops = planDayOverrides(planId, wid, dayIndex);
    var day = base;
    ops.forEach(function (o) { day = applyOp(day, o); });
    day.nickname = normNick(day.nickname);
    normalizeOrder(day);
    return { day: day, overridesApplied: ops.length, weekId: wid };
  }

  /** Effective week: seven effective days for the plan. */
  function effectiveWeek(planId, weekId) {
    var wid = weekId || weekIdNow();
    var out = [];
    for (var d = 0; d < 7; d++) out.push(effectiveDay(planId, d, wid));
    return { days: out.map(function (r) { return r.day; }), weekId: wid };
  }

  function normalizeOrder(day) {
    (day.items || []).forEach(function (it, i) { it.order = i; });
    (day.items || []).forEach(function (it) {
      if (it.instance && Array.isArray(it.instance.items)) {
        it.instance.items.forEach(function (e, i) { e.order = i; });
      }
    });
  }

  function findItem(day, itemId) {
    return (day.items || []).find(function (it) { return it.itemId === itemId; }) || null;
  }

  /**
   * Apply one override op to a day object (mutates and returns it).
   * Unknown ops and dangling targets are ignored — never crash a render.
   */
  function applyOp(day, o) {
    var p = o.payload || {};
    switch (o.op) {
      case "set-rest": {
        day.rest = p.rest === true;
        if (day.rest) day.items = [];
        break;
      }
      case "set-notes": {
        day.notes = String(p.notes || "").slice(0, 1000);
        break;
      }
      case "set-nickname": {
        day.nickname = normNick(p.nickname);
        break;
      }
      case "clear-day": {
        day.rest = false;
        day.notes = "";
        day.nickname = "";
        day.items = [];
        break;
      }
      case "copy-day": {
        var src = p.day || {};
        day.rest = src.rest === true;
        day.notes = String(src.notes || "").slice(0, 1000);
        day.nickname = normNick(src.nickname);
        day.items = day.rest ? [] : JSON.parse(JSON.stringify(src.items || []));
        break;
      }
      case "add-item": {
        if (p.item && p.item.itemId && !findItem(day, p.item.itemId)) {
          day.rest = false;
          day.items.push(JSON.parse(JSON.stringify(p.item)));
        }
        break;
      }
      case "remove-item": {
        day.items = (day.items || []).filter(function (it) { return it.itemId !== p.itemId; });
        break;
      }
      case "update-item": {
        var it = findItem(day, p.itemId);
        if (it && p.patch) {
          if (p.patch.config) it.config = Object.assign({}, it.config, p.patch.config);
          if (p.patch.notes !== undefined && it.config) it.config.notes = String(p.patch.notes).slice(0, 1000);
        }
        break;
      }
      case "move-item": {
        var arr = (day.items || []).slice().sort(function (a, b) { return a.order - b.order; });
        var from = arr.findIndex(function (x) { return x.itemId === p.itemId; });
        if (from !== -1) {
          var mv = arr.splice(from, 1)[0];
          arr.splice(Math.max(0, Math.min(arr.length, Number(p.toIndex) || 0)), 0, mv);
          day.items = arr;
        }
        break;
      }
      case "add-instance-item": {
        var host = findItem(day, p.itemId);
        if (host && host.instance && p.entry && p.entry.refId) {
          var has = host.instance.items.some(function (e) { return e.exerciseId === p.entry.exerciseId; });
          if (!has) host.instance.items.push(JSON.parse(JSON.stringify(p.entry)));
        }
        break;
      }
      case "remove-instance-item": {
        var host2 = findItem(day, p.itemId);
        if (host2 && host2.instance) {
          host2.instance.items = host2.instance.items.filter(function (e) { return e.refId !== p.refId; });
        }
        break;
      }
      case "update-instance-item": {
        var host3 = findItem(day, p.itemId);
        if (host3 && host3.instance && p.patch) {
          var ent = host3.instance.items.find(function (e) { return e.refId === p.refId; });
          if (ent) {
            Object.keys(p.patch).forEach(function (k) {
              if (k === "refId" || k === "exerciseId" || k === "order") return;
              ent[k] = p.patch[k];
            });
          }
        }
        break;
      }
      case "move-instance-item": {
        var host4 = findItem(day, p.itemId);
        if (host4 && host4.instance) {
          var list = host4.instance.items.slice().sort(function (a, b) { return a.order - b.order; });
          var fi = list.findIndex(function (e) { return e.refId === p.refId; });
          if (fi !== -1) {
            var me = list.splice(fi, 1)[0];
            list.splice(Math.max(0, Math.min(list.length, Number(p.toIndex) || 0)), 0, me);
            host4.instance.items = list;
          }
        }
        break;
      }
      case "replace-instance-item": {
        var host5 = findItem(day, p.itemId);
        if (host5 && host5.instance && p.newExerciseId) {
          var ent5 = host5.instance.items.find(function (e) { return e.refId === p.refId; });
          if (ent5) ent5.exerciseId = p.newExerciseId;
        }
        break;
      }
      default: break; // ignore unknown ops
    }
    return day;
  }

  /** Fresh copy of a day snapshot with new item/entry ids so the copy is
   *  independent from the source day. */
  function copiedDaySnapshot(src) {
    src = src || {};
    var rest = src.rest === true;
    var items = rest || !Array.isArray(src.items) ? [] : src.items.map(function (it) {
      var copy = JSON.parse(JSON.stringify(it));
      copy.itemId = M().uid();
      if (copy.instance && Array.isArray(copy.instance.items)) {
        copy.instance.items.forEach(function (e) { e.refId = M().uid(); });
      }
      return copy;
    });
    return { rest: rest, notes: String(src.notes || "").slice(0, 1000), nickname: normNick(src.nickname), items: items };
  }

  /**
   * Save a day mutation either permanently (template) or as a current-week
   * override. `mut` describes the change; `permanent` is the checkbox state.
   * Supported mut kinds: set-rest, set-notes, set-nickname, copy-day, clear-day, add-item, remove-item,
   * update-item, move-item, add-instance-item, remove-instance-item,
   * update-instance-item, move-instance-item, replace-instance-item.
   */
  async function saveDayMutation(planId, dayIndex, mut, permanent) {
    var plan = getPlan(planId);
    if (!plan) return fail("PLAN_NOT_FOUND", tr("domain1.service.planNotFound", null, "This weekly plan no longer exists."));
    if (dayIndex < 0 || dayIndex > 6) return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.service.weekdaysInvalid", null, "Pick one of the seven weekdays."));
    // Store canonical numbers, not form strings, for plan exercise configs.
    if (mut && mut.op === "update-item" && mut.payload && mut.payload.patch && mut.payload.patch.config) {
      var itemUnit = existingConfigUnit(plan, dayIndex, mut.payload.itemId, null);
      mut = Object.assign({}, mut, {
        payload: Object.assign({}, mut.payload, {
          patch: Object.assign({}, mut.payload.patch, { config: canonPlanConfig(mut.payload.patch.config, itemUnit) })
        })
      });
    }
    if (mut && mut.op === "update-instance-item" && mut.payload && mut.payload.patch) {
      var entryUnit = existingConfigUnit(plan, dayIndex, mut.payload.itemId, mut.payload.refId);
      mut = Object.assign({}, mut, {
        payload: Object.assign({}, mut.payload, { patch: canonPatchNumbers(mut.payload.patch, entryUnit) })
      });
    }
    if (mut && mut.op === "add-instance-item" && mut.payload && mut.payload.entry) {
      mut = Object.assign({}, mut, {
        payload: Object.assign({}, mut.payload, {
          entry: Object.assign({}, mut.payload.entry, canonPlanConfig(mut.payload.entry))
        })
      });
    }
    if (mut && mut.op === "add-item" && mut.payload && mut.payload.item) {
      var addItem = mut.payload.item;
      if (addItem.kind === "exercise" && addItem.config) {
        addItem = Object.assign({}, addItem, { config: canonPlanConfig(addItem.config) });
      } else if (addItem.kind === "group" && addItem.instance && Array.isArray(addItem.instance.items)) {
        addItem = Object.assign({}, addItem, {
          instance: Object.assign({}, addItem.instance, {
            items: addItem.instance.items.map(function (en) { return Object.assign({}, en, canonPlanConfig(en)); })
          })
        });
      }
      mut = Object.assign({}, mut, { payload: Object.assign({}, mut.payload, { item: addItem }) });
    }
    if (mut && mut.op === "copy-day" && mut.payload && mut.payload.day) {
      mut = Object.assign({}, mut, {
        payload: Object.assign({}, mut.payload, { day: copiedDaySnapshot(mut.payload.day) })
      });
    }
    var vr = V().validateOverride({ planId: planId, weekId: weekIdNow(), dayIndex: dayIndex, op: mut.op, payload: mut.payload || {} });
    if (!vr.ok) return vr;

    // Guard rails before writing anything.
    var guard = guardMutation(plan, dayIndex, mut, permanent);
    if (!guard.ok) return guard;

    if (permanent) {
      var next = JSON.parse(JSON.stringify(plan.days));
      var probe = JSON.parse(JSON.stringify(next[dayIndex] || { rest: false, notes: "", nickname: "", items: [] }));
      var opRec = M().newOverride(planId, weekIdNow(), dayIndex, mut.op, mut.payload || {}, mut.target || "day");
      applyOp(probe, opRec);
      var dv = V().validatePlanDay(probe);
      if (!dv.ok) return dv;
      normalizeOrder(probe);
      next[dayIndex] = probe;
      var rec = stamp(Object.assign({}, plan, { days: next }));
      await S().mwSavePlan(rec);
      // The template now says what the override used to say: drop the
      // current-week overrides this change supersedes (same target scope),
      // keep every unrelated override intact.
      await dropSuperseded(planId, weekIdNow(), dayIndex, mut.target || "day", mut.op, mut.payload || {});
      return pass({ permanent: true, plan: rec });
    }

    var op = M().newOverride(planId, weekIdNow(), dayIndex, mut.op, mut.payload || {}, mut.target || "day");
    await S().mwSaveOverride(op);
    return pass({ permanent: false, override: op });
  }

  /**
   * Pre-write checks: rest exclusivity, reference validity, config validity.
   * `effective` is the current visible day so warnings match what the user sees.
   */
  function guardMutation(plan, dayIndex, mut, permanent) {
    var eff = effectiveDay(plan.id, dayIndex).day;
    var p = mut.payload || {};
    switch (mut.op) {
      case "set-rest": {
        if (p.rest === true && (eff.items || []).length) {
          if (!mut.confirmed) {
            var restScope = tr(permanent ? "domain1.service.scopePlan" : "domain1.service.scopeWeek", null, permanent ? "this plan" : "this week");
            return fail("PLANNED_REST_CONFLICT",
              tr("domain1.service.restSwitchConflict", { scope: restScope },
                "This day already holds planned training. Switching to planned rest removes those entries for " +
                (permanent ? "this plan." : "this week.")),
              { needsConfirm: true });
          }
        }
        // validateOverride already ran in saveDayMutation with identical inputs.
        return pass({});
      }
      case "copy-day": {
        if (!p.day || !Array.isArray(p.day.items)) {
          return fail("WEEKLY_OVERRIDE_INVALID", tr("domain1.service.copyDayPick", null, "Pick a day to copy."), "day");
        }
        for (var ci = 0; ci < p.day.items.length; ci++) {
          var cit = p.day.items[ci];
          if (!cit || (cit.kind !== "group" && cit.kind !== "exercise")) {
            return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.copiedDayInvalid", null, "The copied day holds an invalid entry."));
          }
          if (cit.kind === "group" && !getGroup(cit.refId)) {
            return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.copiedDayGroupMissing", null, "A group in the copied day no longer exists."));
          }
          if (cit.kind === "exercise" && !getExercise(cit.refId)) {
            return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.copiedDayExerciseMissing", null, "An exercise in the copied day no longer exists."));
          }
        }
        if ((eff.items || []).length && !mut.confirmed) {
          var copyScope = tr(permanent ? "domain1.service.scopePlan" : "domain1.service.scopeWeek", null, permanent ? "this plan" : "this week");
          return fail("PLAN_DAY_COPY_CONFLICT",
            tr("domain1.service.copyDayConflict", { scope: copyScope },
              "This day already holds planned training. Copying another day replaces those entries for " +
              (permanent ? "this plan." : "this week.")),
            { needsConfirm: true });
        }
        return pass({});
      }
      case "clear-day": {
        if ((eff.items || []).length || eff.rest === true || String(eff.notes || "").trim() || String(eff.nickname || "").trim()) {
          if (!mut.confirmed) {
            var clearScope = tr(permanent ? "domain1.service.scopePlan" : "domain1.service.scopeWeek", null, permanent ? "this plan" : "this week");
            return fail("PLAN_DAY_CLEAR_CONFLICT",
              tr("domain1.service.clearDayConflict", { scope: clearScope },
                "This day has planned training, planned rest or notes. Clearing removes them for " +
                (permanent ? "this plan." : "this week.")),
              { needsConfirm: true });
          }
        }
        return pass({});
      }
      case "add-item": {
        if (eff.rest && !mut.confirmed) {
          return fail("PLANNED_REST_CONFLICT",
            tr("domain1.service.addOnRestConflict", null, "This day is a planned rest day. Adding training switches it back to a training day."),
            { needsConfirm: true });
        }
        if (!p.item || (p.item.kind !== "group" && p.item.kind !== "exercise")) {
          return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.pickGroupOrExercise", null, "Pick a workout group or an individual exercise."));
        }
        if (p.item.kind === "group" && !getGroup(p.item.refId)) {
          return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.groupNotFound", null, "This group no longer exists."));
        }
        if (p.item.kind === "group") {
          var gid = p.item.refId || (p.item.instance && p.item.instance.groupId);
          var duplicate = (eff.items || []).some(function (it) {
            return it.kind === "group" && (it.refId === gid || !!(it.instance && it.instance.groupId === gid));
          });
          if (duplicate) {
            return fail("PLAN_GROUP_DUPLICATE", tr("domain1.service.groupAlreadyInDay", null, "This group is already in this day."));
          }
        }
        if (p.item.kind === "exercise" && !getExercise(p.item.refId)) {
          return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.exerciseNotFound", null, "This exercise no longer exists."));
        }
        if (p.item.kind === "exercise") {
          var cfgAdd = V().validateGroupEntry(Object.assign({ exerciseId: p.item.refId }, p.item.config || {}));
          if (!cfgAdd.ok) return cfgAdd;
        }
        if (p.item.kind === "group" && p.item.instance && Array.isArray(p.item.instance.items)) {
          for (var gi = 0; gi < p.item.instance.items.length; gi++) {
            var entryChk = V().validateGroupEntry(p.item.instance.items[gi]);
            if (!entryChk.ok) return entryChk;
          }
        }
        return pass({});
      }
      case "update-item":
      case "update-instance-item": {
        var cfg = (p.patch && (p.patch.config || p.patch)) || {};
        var baseUnit = null;
        if (mut.op === "update-instance-item") {
          var hostCfg = findItem(eff, p.itemId);
          var entCfg = hostCfg && hostCfg.instance && hostCfg.instance.items
            ? hostCfg.instance.items.find(function (e) { return e.refId === p.refId; }) : null;
          baseUnit = entCfg ? entCfg.weightUnit : null;
        } else {
          var itemCfg = findItem(eff, p.itemId);
          baseUnit = itemCfg && itemCfg.config ? itemCfg.config.weightUnit : null;
        }
        var unitForCheck = cfg.weightUnit !== undefined ? cfg.weightUnit : baseUnit;
        for (var k of ["sets", "reps", "durationSec", "weight", "weightUnit"]) {
          if (cfg[k] === undefined) continue;
          var chk;
          if (k === "sets") chk = V().checkSets(cfg[k]);
          else if (k === "reps") chk = V().checkReps(cfg[k]);
          else if (k === "durationSec") chk = V().checkDurationSec(cfg[k]);
          else if (k === "weight") chk = V().checkWeight(cfg[k], unitForCheck);
          else chk = V().checkWeightUnit(cfg[k]);
          if (!chk.ok) return chk;
        }
        if (cfg.mode === "reps" && cfg.durationSec != null) {
          return fail("REPS_AND_DURATION_CONFLICT", tr("domain1.validation.repsAndDurationConflict", null, "Use repetitions or duration — not both — for one exercise."));
        }
        if (cfg.mode === "duration" && cfg.reps != null) {
          return fail("REPS_AND_DURATION_CONFLICT", tr("domain1.validation.repsAndDurationConflict", null, "Use repetitions or duration — not both — for one exercise."));
        }
        return pass({});
      }
      case "replace-instance-item": {
        if (!getExercise(p.newExerciseId)) {
          return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.replacementExerciseMissing", null, "The replacement exercise no longer exists."));
        }
        var hostRep = findItem(eff, p.itemId);
        if (hostRep && hostRep.instance && Array.isArray(hostRep.instance.items)) {
          var currentEnt = hostRep.instance.items.find(function (e) { return e.refId === p.refId; });
          if (currentEnt && currentEnt.exerciseId !== p.newExerciseId &&
              hostRep.instance.items.some(function (e) { return e.refId !== p.refId && e.exerciseId === p.newExerciseId; })) {
            return fail("GROUP_EXERCISE_DUPLICATE", tr("domain1.validation.groupExerciseDuplicate", null, "An exercise can appear only once in a group."), "exerciseId");
          }
        }
        return pass({});
      }
      case "add-instance-item": {
        if (!p.entry || !getExercise(p.entry.exerciseId)) {
          return fail("PLAN_ITEM_REFERENCE_INVALID", tr("domain1.service.pickExistingExercise", null, "Pick an existing exercise from the library."));
        }
        var hostAdd = findItem(eff, p.itemId);
        if (hostAdd && hostAdd.instance && Array.isArray(hostAdd.instance.items) &&
            hostAdd.instance.items.some(function (e) { return e.exerciseId === p.entry.exerciseId; })) {
          return fail("GROUP_EXERCISE_DUPLICATE", tr("domain1.validation.groupExerciseDuplicate", null, "An exercise can appear only once in a group."), "exerciseId");
        }
        var entryCheck = V().validateGroupEntry(p.entry);
        if (!entryCheck.ok) return entryCheck;
        return pass({});
      }
      default: return pass({});
    }
  }

  /**
   * After a permanent write, remove only the current-week overrides that the
   * template change actually supersedes. Unrelated temporary tweaks on the
   * same day stay intact.
   */
  async function dropSuperseded(planId, weekId, dayIndex, target, op, payload) {
    var all = planDayOverrides(planId, weekId, dayIndex);
    payload = payload || {};
    var itemIdOf = function (o) {
      var ids = [];
      var p = (o && o.payload) || {};
      if (p.itemId) ids.push(p.itemId);
      if (p.item && p.item.itemId) ids.push(p.item.itemId);
      var t = String((o && o.target) || "");
      if (t.indexOf("item:") === 0) ids.push(t.slice(5).split(":")[0]);
      if (t.indexOf("instance:") === 0) {
        var rest = t.slice(9);
        var idx = rest.indexOf(":");
        if (idx > 0) ids.push(rest.slice(0, idx));
      }
      return ids;
    };
    var refIdOf = function (o) {
      var refs = [];
      var p = (o && o.payload) || {};
      if (p.refId) refs.push(p.refId);
      if (p.entry && p.entry.refId) refs.push(p.entry.refId);
      var t = String((o && o.target) || "");
      if (t.indexOf("instance:") === 0) {
        var rest = t.slice(9);
        var idx = rest.indexOf(":");
        if (idx > 0) refs.push(rest.slice(idx + 1));
      }
      return refs;
    };
    var trainOps = ["add-item", "remove-item", "update-item", "move-item",
      "add-instance-item", "remove-instance-item", "update-instance-item",
      "move-instance-item", "replace-instance-item"];
    var pItemId = payload.itemId || (payload.item && payload.item.itemId) || null;
    var pRefId = payload.refId || (payload.entry && payload.entry.refId) || null;
    var drop = all.filter(function (o) {
      if (op === "set-notes") return o.op === "set-notes" || o.op === "clear-day" || o.op === "copy-day";
      if (op === "set-nickname") return o.op === "set-nickname" || o.op === "clear-day" || o.op === "copy-day";
      if (op === "set-rest") {
        if (o.op === "set-rest" || o.op === "clear-day" || o.op === "copy-day") return true;
        return payload.rest === true && trainOps.indexOf(o.op) !== -1;
      }
      if (op === "clear-day" || op === "copy-day") return true;
      if (op === "move-item") return o.op === "move-item";
      if (op === "move-instance-item") return o.op === "move-instance-item" && itemIdOf(o).indexOf(pItemId) !== -1;
      if (op === "remove-item" || op === "update-item" || op === "add-item") {
        return !!pItemId && itemIdOf(o).indexOf(pItemId) !== -1;
      }
      if (op === "replace-instance-item" || op === "remove-instance-item" || op === "update-instance-item") {
        return !!pRefId && refIdOf(o).indexOf(pRefId) !== -1;
      }
      if (op === "add-instance-item") {
        return !!pRefId && refIdOf(o).indexOf(pRefId) !== -1;
      }
      if (target === "day") return o.target === "day";
      return o.target === target;
    });
    for (var i = 0; i < drop.length; i++) {
      try { await S().mwDeleteOverride(drop[i].id); } catch (e) { /* keep going */ }
    }
    return drop.length;
  }

  /* ---------------- factories for UI mutations ---------------- */

  function buildGroupDayItem(groupId) {
    var g = getGroup(groupId);
    if (!g) return null;
    return M().newPlanGroupItem(g);
  }

  function existingConfigUnit(plan, dayIndex, itemId, refId) {
    if (!plan || !itemId) return null;
    try {
      var eff = effectiveDay(plan.id, dayIndex).day;
      var it = findItem(eff, itemId);
      if (!it) return null;
      var cfg = refId
        ? (it.instance && (it.instance.items || []).find(function (e) { return e.refId === refId; }))
        : it.config;
      var u = cfg && cfg.weightUnit;
      return u === "lb" || u === "kg" ? u : null;
    } catch (e) { return null; }
  }

  function canonPlanConfig(c, fallbackUnit) {
    c = c || {};
    var unit = c.weightUnit === "lb" || c.weightUnit === "kg"
      ? c.weightUnit
      : (fallbackUnit === "lb" || fallbackUnit === "kg" ? fallbackUnit : "kg");
    var canon = function (v, check) {
      if (v == null || v === "") return null;
      var r = check(v);
      return r.ok ? r.value : v;
    };
    var mode = c.mode === "reps" || c.mode === "duration" ? c.mode : null;
    var wRaw = canon(c.weight, function (v) { return V().checkWeight(v, unit); });
    return {
      sets: canon(c.sets, V().checkSets),
      mode: mode,
      reps: mode === "reps" ? canon(c.reps, V().checkReps) : null,
      durationSec: mode === "duration" ? canon(c.durationSec, V().checkDurationSec) : null,
      weight: wRaw,
      weightUnit: wRaw == null ? null : (c.weightUnit === "lb" || c.weightUnit === "kg" ? c.weightUnit : unit),
      notes: c.notes != null ? String(c.notes).slice(0, 1000) : ""
    };
  }

  function canonPatchNumbers(patch, fallbackUnit) {
    var out = Object.assign({}, patch);
    var unit = out.weightUnit === "lb" || out.weightUnit === "kg"
      ? out.weightUnit
      : (fallbackUnit === "lb" || fallbackUnit === "kg" ? fallbackUnit : undefined);
    var checks = {
      sets: V().checkSets, reps: V().checkReps,
      durationSec: V().checkDurationSec,
      weight: function (v) { return V().checkWeight(v, unit); },
      weightUnit: V().checkWeightUnit
    };
    Object.keys(checks).forEach(function (k) {
      if (out[k] === undefined) return;
      if (out[k] == null || out[k] === "") out[k] = null;
      else { var r = checks[k](out[k]); if (r.ok) out[k] = r.value; }
    });
    if (out.weight === null && out.weightUnit !== undefined) out.weightUnit = null;
    else if (out.weight != null && out.weightUnit === null) out.weightUnit = "kg";
    return out;
  }

  function buildExerciseDayItem(exerciseId, cfg) {
    if (!getExercise(exerciseId)) return null;
    return M().newPlanExerciseItem(exerciseId, canonPlanConfig(cfg));
  }

  function describeUsage(usage) {
    var bits = [];
    (usage.groups || []).forEach(function (g) {
      var gn = displayGroupNameById(g.id, g.name);
      bits.push(tr("domain1.service.usageGroup", { name: gn }, "group “" + g.name + "”"));
    });
    var planNames = {};
    (usage.plans || []).forEach(function (u) {
      var pn = displayPlanNameById(u.planId, u.planName);
      if (!planNames[pn]) {
        planNames[pn] = true;
        bits.push(tr("domain1.service.usagePlan", { name: pn }, "plan “" + pn + "”"));
      }
    });
    return bits;
  }

  var api = {
    exercises: exercises, groups: groups, plans: plans,
    getExercise: getExercise, getGroup: getGroup, getPlan: getPlan,
    searchExercises: searchExercises, muscleFacets: muscleFacets,
    createExercise: createExercise, updateExercise: updateExercise,
    exerciseUsage: exerciseUsage, describeUsage: describeUsage,
    archiveExercise: archiveExercise, setExerciseFavorite: setExerciseFavorite, deleteExercise: deleteExercise,
    createGroup: createGroup, updateGroup: updateGroup,
    moveGroupEntry: moveGroupEntry, removeGroupEntry: removeGroupEntry,
    groupUsage: groupUsage, archiveGroup: archiveGroup, setGroupFavorite: setGroupFavorite, deleteGroup: deleteGroup,
    createPlan: createPlan, updatePlan: updatePlan, duplicatePlan: duplicatePlan,
    deletePlan: deletePlan, getDefaultPlanId: getDefaultPlanId,
    getDefaultPlan: getDefaultPlan, setDefaultPlan: setDefaultPlan,
    weekIdNow: weekIdNow,
    effectiveDay: effectiveDay, effectiveWeek: effectiveWeek,
    templateDay: templateDay, planDayOverrides: planDayOverrides,
    saveDayMutation: saveDayMutation,
    buildGroupDayItem: buildGroupDayItem, buildExerciseDayItem: buildExerciseDayItem
  };

  window.Focus = window.Focus || {};
  window.Focus.MyWorkouts = api;
  if (typeof globalThis !== "undefined") globalThis.FocusMyWorkouts = api;
})();
