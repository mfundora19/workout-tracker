/* =========================================================================
 * Focus.UI — My Workouts section shell
 * -------------------------------------------------------------------------
 * Planning section between Analytics and Data. Internal tabs (Settings-style
 * chips): Daily Plans (default) → Workout Groups → Exercises. Each tab's
 * full management UI lives in later stages; this shell owns the tab bar,
 * the selected-plan routing and the read-only weekly overview.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/myworkouts.js.");
  var Store = function () { return Focus.Store; };
  var MW = function () { return Focus.MyWorkouts; };
  var state = Focus.UI.state;
  var esc = Focus.UI.esc;
  var icon = Focus.UI.icon;

  var TABS = [
    ["daily", "📅 Daily Plans"],
    ["groups", "🗂️ Workout Groups"],
    ["exercises", "💪 Exercises"]
  ];

  function currentTab() {
    return TABS.some(function (t) { return t[0] === state.mwTab; }) ? state.mwTab : "daily";
  }

  /** Plan shown in Daily Plans: explicit selection, else the default plan. */
  function currentPlan() {
    var sel = state.mwPlanId ? MW().getPlan(state.mwPlanId) : null;
    if (sel) return sel;
    return MW().getDefaultPlan();
  }

  function renderMyWorkouts() {
    var tab = currentTab();
    state.mwTab = tab;
    var body = document.getElementById("myWorkoutsBody");
    if (!body) return;
    body.innerHTML = "\n      <div class=\"chip-row mw-tabs\" role=\"tablist\" aria-label=\"My Workouts sections\">\n        " + TABS.map(function (t) {
          return "<button type=\"button\" class=\"chip" + (tab === t[0] ? " is-active" : "") + "\" role=\"tab\" aria-selected=\"" + (tab === t[0]) + "\" data-action=\"mw-tab\" data-tab=\"" + t[0] + "\">" + t[1] + "</button>";
        }).join("") + "\n      </div>\n      <div id=\"mwTabBody\">" + (tab === "daily" ? dailyHTML() : tab === "groups" ? groupsHTML() : exercisesHTML()) + "</div>";
  }

  /* ---------------- Daily Plans (read-only overview in Stage 1) ---------------- */

  function dailyHTML() {
    var plans = MW().plans();
    if (!plans.length) {
      return "<div class=\"empty-state card big-card\">\n        <div class=\"es-icon\">" + icon("calendar") + "</div>\n        <h3>No weekly plans yet</h3>\n        <p>Create your first reusable week — for example “Typical Week” — then fill its seven days with groups and exercises.</p>\n      </div>";
    }
    var plan = currentPlan() || plans[0];
    var weekId = MW().weekIdNow();
    var eff = MW().effectiveWeek(plan.id, weekId);
    var todayIdx = weekdayToday();
    var isDefault = MW().getDefaultPlanId() === plan.id;
    var opts = plans.map(function (p) {
      return "<option value=\"" + esc(p.id) + "\"" + (p.id === plan.id ? " selected" : "") + ">" + esc(p.name) + (MW().getDefaultPlanId() === p.id ? " ★" : "") + "</option>";
    }).join("");
    var days = eff.days.map(function (day, i) { return dayCardHTML(plan, i, day, i === todayIdx); }).join("");
    return "\n      <div class=\"card mw-planbar\">\n        <div class=\"mw-planbar-row\">\n          <label class=\"field\" style=\"margin:0;flex:1;min-width:180px\"><span>Weekly Plan</span>\n            <select class=\"select\" id=\"mwPlanSelect\">" + opts + "</select>\n          </label>\n          " + (isDefault
            ? "<span class=\"badge mw-default-badge\">★ Default</span>"
            : "<button class=\"btn btn-ghost btn-sm\" data-action=\"mw-set-default\" data-id=\"" + esc(plan.id) + "\">Set as Default</button>") + "\n        </div>\n        " + (plan.description ? "<p class=\"desc\">" + esc(plan.description) + "</p>" : "") + "\n      </div>\n      <div class=\"mw-week\">" + days + "</div>";
  }

  function weekdayToday() {
    try {
      var D = Focus.MyWorkoutsDates;
      return D.todayDayIndex();
    } catch (e) { return (new Date().getDay() + 6) % 7; }
  }

  function dayCardHTML(plan, idx, day, isToday) {
    var D = Focus.MyWorkoutsDates;
    var name = D ? D.DAY_NAMES[idx] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][idx];
    var head = "<div class=\"mw-day-head\"><b>" + esc(name) + "</b>" + (isToday ? "<span class=\"badge mw-today-badge\">Today</span>" : "") + "</div>";
    if (day.rest) {
      return "<div class=\"card mw-day" + (isToday ? " is-today" : "") + "\">" + head + "<div class=\"mw-restday\">🛌 Planned rest</div>" +
        (day.notes ? "<p class=\"mw-day-notes\">" + esc(day.notes) + "</p>" : "") + "</div>";
    }
    var items = (day.items || []).slice().sort(function (a, b) { return a.order - b.order; });
    var list = items.length ? items.map(function (it) { return dayItemHTML(it); }).join("") :
      "<div class=\"mw-empty-day\">Nothing planned.</div>";
    return "<div class=\"card mw-day" + (isToday ? " is-today" : "") + "\">" + head + list +
      (day.notes ? "<p class=\"mw-day-notes\">" + esc(day.notes) + "</p>" : "") + "</div>";
  }

  function dayItemHTML(it) {
    if (it.kind === "group") {
      var gname = (it.instance && it.instance.groupName) || "Group";
      var n = it.instance && it.instance.items ? it.instance.items.length : 0;
      return "<div class=\"mw-item mw-item-group\"><span class=\"mw-item-kind\">🗂️</span><span class=\"mw-item-name\">" + esc(gname) + "</span><span class=\"mw-item-sub\">" + n + " exercise" + (n === 1 ? "" : "s") + "</span></div>";
    }
    var ex = MW().getExercise(it.refId);
    return "<div class=\"mw-item mw-item-ex\"><span class=\"mw-item-kind\">💪</span><span class=\"mw-item-name\">" + esc(ex ? ex.name : "Missing exercise") + "</span></div>";
  }

  /* ---------------- Exercises tab (Stage 2: full library) ---------------- */

  function exercisesHTML() {
    var facets = MW().muscleFacets();
    var search = state.mwExSearch || "";
    var sort = state.mwExSort === "za" ? "za" : "az";
    var muscle = state.mwExMuscle || "";
    var showArch = state.mwExArchived === true;
    var muscleOpts = ["<option value=\"\">All muscles</option>"]
      .concat(facets.muscles.map(function (m) {
        return "<option value=\"" + esc(m) + "\"" + (muscle === m ? " selected" : "") + ">" + esc(m) + " (" + facets.counts[m] + ")</option>";
      }))
      .concat(["<option value=\"__none__\"" + (muscle === "__none__" ? " selected" : "") + ">Uncategorized (" + facets.uncategorized + ")</option>"])
      .join("");
    return "\n      <div class=\"mw-toolbar\">\n        <input class=\"input search\" id=\"mwExSearch\" type=\"search\" placeholder=\"Search exercises…\" value=\"" + esc(search) + "\" aria-label=\"Search exercises\">\n        <select class=\"select\" id=\"mwExSort\" aria-label=\"Sort exercises\">\n          <option value=\"az\"" + (sort === "az" ? " selected" : "") + ">A–Z</option>\n          <option value=\"za\"" + (sort === "za" ? " selected" : "") + ">Z–A</option>\n        </select>\n        <select class=\"select\" id=\"mwExMuscle\" aria-label=\"Filter by muscle\">" + muscleOpts + "</select>\n        <button class=\"btn btn-primary\" data-action=\"mw-ex-create\">" + icon("plus") + " New exercise</button>\n      </div>\n      <label class=\"mw-check\"><input type=\"checkbox\" id=\"mwExArchived\"" + (showArch ? " checked" : "") + "> Show archived</label>\n      <div class=\"mw-list\" id=\"mwExList\">" + exerciseRowsHTML() + "</div>";
  }

  function exerciseRowsHTML() {
    var opts = { sort: state.mwExSort === "za" ? "za" : "az" };
    if (state.mwExMuscle === "__none__") opts.uncategorized = true;
    else if (state.mwExMuscle) opts.muscle = state.mwExMuscle;
    if (state.mwExArchived === true) opts.includeArchived = true;
    var list = MW().searchExercises(state.mwExSearch || "", opts);
    if (!list.length) {
      return "<div class=\"empty-state card\"><h3>No matches</h3><p>No exercises match this search. Clear the filters or create a new exercise.</p></div>";
    }
    return list.map(function (e) {
      var use = MW().exerciseUsage(e.id);
      var refs = use.groups.length + use.plans.length;
      return "<div class=\"card mw-row" + (e.archived ? " is-archived\"" : "\"") + ">" +
        "<div class=\"mw-row-main\"><div><b>" + esc(e.name) + "</b>" +
        (e.archived ? " <span class=\"badge mw-arch-badge\">Archived</span>" : "") +
        "<p class=\"desc\">" + exerciseMetaHTML(e) + (refs ? " · used in " + refs + " place" + (refs === 1 ? "" : "s") : "") + "</p></div>" +
        "<div class=\"mw-row-actions\">" +
        "<button class=\"mini-btn\" data-action=\"mw-ex-detail\" data-id=\"" + esc(e.id) + "\" title=\"Details\">" + icon("eye") + "</button>" +
        "<button class=\"mini-btn\" data-action=\"mw-ex-edit\" data-id=\"" + esc(e.id) + "\" title=\"Edit\">" + icon("pencil") + "</button>" +
        "<button class=\"mini-btn\" data-action=\"mw-ex-archive\" data-id=\"" + esc(e.id) + "\" title=\"" + (e.archived ? "Unarchive" : "Archive") + "\">" + (e.archived ? "↩" : "📦") + "</button>" +
        "<button class=\"mini-btn danger\" data-action=\"mw-ex-delete\" data-id=\"" + esc(e.id) + "\" title=\"Delete\">" + icon("trash") + "</button>" +
        "</div></div></div>";
    }).join("");
  }

  function exerciseMetaHTML(e) {
    var bits = [];
    bits.push((e.muscles || []).length ? esc(e.muscles.join(", ")) : "Uncategorized");
    if (e.difficulty != null) bits.push("difficulty " + e.difficulty + "/10");
    if (e.equipment) bits.push(esc(e.equipment));
    return bits.join(" · ");
  }

  /** Re-render only the exercise list (keeps search focus while typing). */
  function refreshExList() {
    var el = document.getElementById("mwExList");
    if (el) el.innerHTML = exerciseRowsHTML();
  }

  function muscleCheckboxesHTML(selected) {
    var sel = {};
    (selected || []).forEach(function (m) { sel[m] = true; });
    var sugg = Focus.MyWorkoutsModels.MUSCLE_SUGGESTIONS;
    var extra = (selected || []).filter(function (m) { return sugg.indexOf(m) === -1; });
    return "<div class=\"mw-checkgrid\">" + sugg.map(function (m) {
      return "<label class=\"mw-check\"><input type=\"checkbox\" name=\"muscles\" value=\"" + esc(m) + "\"" + (sel[m] ? " checked" : "") + "> " + esc(m) + "</label>";
    }).join("") + "</div>" +
      "<input class=\"input\" id=\"mwExMusclesCustom\" type=\"text\" placeholder=\"Other muscles, comma-separated\" value=\"" + esc(extra.join(", ")) + "\">";
  }

  function exerciseFormHTML(values) {
    values = values || {};
    var diffOpts = ["<option value=\"\">Not set</option>"]
      .concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) {
        return "<option value=\"" + n + "\"" + (Number(values.difficulty) === n ? " selected" : "") + ">" + n + " / 10</option>";
      })).join("");
    return "\n      <h2>" + (values.id ? "Edit exercise" : "New exercise") + "</h2>\n      <p class=\"modal-sub\">" + (values.id ? "References across groups and plans pick up the new details automatically." : "Only the name is required — everything else is optional.") + "</p>\n      <form id=\"mwExForm\">\n        <div class=\"field\"><label for=\"mwExName\">Name *</label>\n          <input class=\"input\" id=\"mwExName\" name=\"name\" type=\"text\" maxlength=\"120\" required value=\"" + esc(values.name || "") + "\" placeholder=\"e.g. Pull Ups\"></div>\n        <div class=\"field\"><label>Target muscle groups <span class=\"mw-opt\">(optional)</span></label>" + muscleCheckboxesHTML(values.muscles) + "</div>\n        <div class=\"form-grid\">\n          <div class=\"field\"><label for=\"mwExDifficulty\">Difficulty <span class=\"mw-opt\">(optional)</span></label>\n            <select class=\"select\" id=\"mwExDifficulty\" name=\"difficulty\">" + diffOpts + "</select></div>\n          <div class=\"field\"><label for=\"mwExEquipment\">Equipment <span class=\"mw-opt\">(optional)</span></label>\n            <input class=\"input\" id=\"mwExEquipment\" name=\"equipment\" type=\"text\" maxlength=\"200\" value=\"" + esc(values.equipment || "") + "\" placeholder=\"e.g. Pull-up bar\"></div>\n        </div>\n        <div class=\"field\"><label for=\"mwExDesc\">Description <span class=\"mw-opt\">(optional)</span></label>\n          <textarea class=\"textarea\" id=\"mwExDesc\" name=\"description\" rows=\"2\" maxlength=\"2000\" placeholder=\"Short explanation…\">" + esc(values.description || "") + "</textarea></div>\n        <div class=\"field\"><label for=\"mwExInstr\">Instructions <span class=\"mw-opt\">(optional)</span></label>\n          <textarea class=\"textarea\" id=\"mwExInstr\" name=\"instructions\" rows=\"3\" maxlength=\"5000\" placeholder=\"How to perform it…\">" + esc(values.instructions || "") + "</textarea></div>\n        <div class=\"field\"><label for=\"mwExNotes\">Personal notes <span class=\"mw-opt\">(optional)</span></label>\n          <textarea class=\"textarea\" id=\"mwExNotes\" name=\"notes\" rows=\"2\" maxlength=\"5000\" placeholder=\"Anything only you need to remember…\">" + esc(values.notes || "") + "</textarea></div>\n        <p class=\"form-error\" id=\"mwExError\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + (values.id ? "Save changes" : "Create exercise") + "</button>\n        </div>\n      </form>";
  }

  function readExerciseForm(f) {
    var muscles = Array.from(f.querySelectorAll('input[name="muscles"]:checked')).map(function (c) { return c.value; });
    var custom = f.querySelector("#mwExMusclesCustom").value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    custom.forEach(function (m) { if (muscles.indexOf(m) === -1) muscles.push(m); });
    return {
      name: f.querySelector("#mwExName").value,
      description: f.querySelector("#mwExDesc").value,
      muscles: muscles,
      difficulty: f.querySelector("#mwExDifficulty").value,
      equipment: f.querySelector("#mwExEquipment").value,
      instructions: f.querySelector("#mwExInstr").value,
      notes: f.querySelector("#mwExNotes").value
    };
  }

  function openExerciseForm(values) {
    Focus.UI.openModal(exerciseFormHTML(values || {}), {
      onSubmit: function (f, ctl) {
        var err = f.querySelector("#mwExError");
        var data = readExerciseForm(f);
        var done = function (res) {
          if (!res.ok) { err.textContent = res.message; err.hidden = false; return; }
          ctl.close();
          Focus.UI.toast(values && values.id ? "Exercise updated" : "Exercise created 💪");
        };
        if (values && values.id) MW().updateExercise(values.id, data).then(done);
        else MW().createExercise(data).then(done);
      }
    });
  }

  function openExerciseDetail(id) {
    var e = MW().getExercise(id);
    if (!e) { Focus.UI.toast("This exercise no longer exists.", "warn"); return; }
    var use = MW().exerciseUsage(id);
    var refs = MW().describeUsage(use);
    var rows = [];
    if (e.description) rows.push(["Description", esc(e.description)]);
    rows.push(["Muscles", (e.muscles || []).length ? esc(e.muscles.join(", ")) : "Uncategorized"]);
    if (e.difficulty != null) rows.push(["Difficulty", e.difficulty + " / 10"]);
    if (e.equipment) rows.push(["Equipment", esc(e.equipment)]);
    if (e.instructions) rows.push(["Instructions", esc(e.instructions)]);
    if (e.notes) rows.push(["Personal notes", esc(e.notes)]);
    Focus.UI.openModal("\n      <h2>💪 " + esc(e.name) + "</h2>\n      <p class=\"modal-sub\">" + (refs.length ? "Used in " + esc(refs.join(" · ")) : "Not used in any group or plan yet.") + "</p>\n      <dl class=\"mw-dl\">" + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>\n      <div class=\"modal-actions\">\n        <button class=\"btn btn-ghost\" data-close>Close</button>\n        <button class=\"btn btn-ghost\" data-action=\"mw-ex-edit\" data-id=\"" + esc(e.id) + "\">Edit</button>\n      </div>");
  }

  function deleteExerciseFlow(id) {
    var e = MW().getExercise(id);
    if (!e) return;
    var use = MW().exerciseUsage(id);
    var refs = MW().describeUsage(use);
    if (refs.length) {
      // Blocked: explain where it is used and offer archive instead.
      Focus.UI.openModal("\n        <h2>Can't delete “" + esc(e.name) + "”</h2>\n        <p class=\"modal-sub\">This exercise is still used in " + esc(refs.join(" · ")) + ". Deleting it would break those references, so the delete is blocked. Archive it instead — existing groups and plans keep working.</p>\n        <div class=\"modal-actions\">\n          <button class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button class=\"btn btn-primary\" data-action=\"mw-ex-archive\" data-id=\"" + esc(e.id) + "\" data-from-modal=\"1\">📦 Archive instead</button>\n        </div>");
      return;
    }
    Focus.UI.confirmDialog({
      title: "Delete exercise?",
      message: "“" + e.name + "” will be permanently removed from your library.",
      onConfirm: function () { MW().deleteExercise(id).then(function () { Focus.UI.toast("Exercise deleted"); }); }
    });
  }

  function archiveExerciseFlow(id, fromModal) {
    var e = MW().getExercise(id);
    if (!e) return;
    MW().archiveExercise(id, !e.archived).then(function () {
      if (fromModal) Focus.UI.closeModal();
      Focus.UI.toast(e.archived ? "Exercise unarchived" : "Exercise archived 📦 — groups and plans keep working");
    });
  }

  function groupsHTML() {
    var list = MW().groups();
    if (!list.length) {
      return "<div class=\"empty-state card big-card\">\n        <div class=\"es-icon\">" + icon("database") + "</div>\n        <h3>No workout groups yet</h3>\n        <p>Bundle exercises from your library into reusable groups — “Back A”, “Legs A”, “Upper Body A”.</p>\n      </div>";
    }
    return "<div class=\"mw-list\">" + list.map(function (g) {
      return "<div class=\"card mw-row\"><div><b>" + esc(g.name) + "</b><p class=\"desc\">" +
        (g.items || []).length + " exercise" + ((g.items || []).length === 1 ? "" : "s") +
        (g.description ? " · " + esc(g.description) : "") + "</p></div></div>";
    }).join("") + "</div>";
  }

  Object.assign(Focus.UI, {
    renderMyWorkouts: renderMyWorkouts, mwCurrentTab: currentTab, mwCurrentPlan: currentPlan,
    refreshMwExList: refreshExList,
    mwOpenExerciseForm: openExerciseForm, mwOpenExerciseDetail: openExerciseDetail,
    mwDeleteExercise: deleteExerciseFlow, mwArchiveExercise: archiveExerciseFlow
  });
})(window.Focus);
