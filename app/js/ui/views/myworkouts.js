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

  /* ---------------- Groups / Exercises tabs (Stage 1: lists) ---------------- */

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

  function exercisesHTML() {
    var list = MW().searchExercises("", {});
    if (!list.length) {
      return "<div class=\"empty-state card big-card\">\n        <div class=\"es-icon\">" + icon("zap") + "</div>\n        <h3>No exercises yet</h3>\n        <p>Build your personal library one name at a time — “Pull Ups”, “Plank”, “Bicep Curl”.</p>\n      </div>";
    }
    return "<div class=\"mw-list\">" + list.map(function (e) {
      return "<div class=\"card mw-row\"><div><b>" + esc(e.name) + "</b><p class=\"desc\">" +
        ((e.muscles || []).length ? esc(e.muscles.join(", ")) : "Uncategorized") + "</p></div></div>";
    }).join("") + "</div>";
  }

  Object.assign(Focus.UI, {
    renderMyWorkouts: renderMyWorkouts, mwCurrentTab: currentTab, mwCurrentPlan: currentPlan
  });
})(window.Focus);
