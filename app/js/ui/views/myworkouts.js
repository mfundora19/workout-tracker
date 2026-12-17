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
  var ICONS = Focus.UI.ICONS;
  var richText = Focus.UI.richText;
  var RICH_TEXTAREA_SELECTOR = "#mwExDesc, #mwExInstr, #mwExNotes, #mwGrDesc, #mwPlanDesc, #mwDayNotesText";
  var RICH_TEXT_HELP_HTML = "<b>Text formatting</b>" +
    "<div class=\"rt-help-list\">" +
    "<div class=\"rt-help-row\"><span>Bold</span><code>**text**</code></div>" +
    "<div class=\"rt-help-row\"><span>Italic</span><code>*text*</code></div>" +
    "<div class=\"rt-help-row\"><span>Highlight</span><code>==text==</code></div>" +
    "</div>" +
    "<p>Type these symbols directly in Description, Instructions or Personal notes. Saved text renders the formatting automatically.</p>";
  function wireRichText(root, opts) { Focus.UI.wireRichText(root, RICH_TEXTAREA_SELECTOR, opts); }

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
      return "<div class=\"empty-state card big-card\">\n        <div class=\"es-icon\">" + icon("calendar") + "</div>\n        <h3>No weekly plans yet</h3>\n        <p>Create your first reusable week — for example “Typical Week” — then fill its seven days with groups and exercises. The first plan automatically becomes your default.</p>\n        <p><button class=\"btn btn-primary\" data-action=\"mw-plan-create\">" + icon("plus") + " Create my first plan</button></p>\n      </div>";
    }
    var plan = currentPlan() || plans[0];
    var weekId = MW().weekIdNow();
    var eff = MW().effectiveWeek(plan.id, weekId);
    var todayIdx = weekdayToday();
    var isDefault = MW().getDefaultPlanId() === plan.id;
    var planPicks = plans.map(function (p) {
      return "<button type=\"button\" class=\"mw-plan-menu-item mw-plan-pick-item\" role=\"menuitemradio\" aria-checked=\"" + (p.id === plan.id ? "true" : "false") + "\" data-action=\"mw-plan-pick\" data-id=\"" + esc(p.id) + "\"><span class=\"mw-plan-pick-name\">" + esc(p.name) + "</span>" + (p.id === plan.id ? icon("check") : "") + "</button>";
    }).join("");
    var week = "";
    for (var di = 0; di < 7; di++) week += dayCardHTML(plan, di, MW().effectiveDay(plan.id, di, weekId), di === todayIdx);
    var days = week;
    return "\n      <div class=\"mw-daily-head\">\n        <div class=\"mw-plan-switcher\">\n          <div class=\"mw-plan-select-wrap\">\n            <details class=\"mw-plan-picker\" id=\"mwPlanPicker\">\n              <summary class=\"mw-plan-select\" id=\"mwPlanSelect\" aria-label=\"Weekly plan: " + esc(plan.name) + "\" title=\"Switch weekly plan\"><span class=\"mw-plan-select-label\" id=\"mwPlanSelectLabel\"><span class=\"mw-plan-select-text\">" + esc(plan.name) + "</span></span><span class=\"mw-plan-select-caret\" aria-hidden=\"true\">" + ICONS.chevron + "</span></summary>\n              <div class=\"mw-plan-menu mw-plan-picker-menu\" role=\"menu\" aria-label=\"Weekly plans\">\n                <div class=\"mw-plan-menu-head\"><span>Weekly plans</span></div>\n                " + planPicks + "\n              </div>\n            </details>\n          </div>\n          <details class=\"mw-plan-options\" id=\"mwPlanOptions\">\n            <summary class=\"mw-gear-btn\" title=\"Weekly plan options\" aria-label=\"Weekly plan options\">" + ICONS.gear + "</summary>\n            <div class=\"mw-plan-menu\" role=\"menu\">\n              <div class=\"mw-plan-menu-head\"><span>Plan options</span></div>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-create\">" + icon("plus") + " New plan</button>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-edit\" data-id=\"" + esc(plan.id) + "\">" + icon("pencil") + " Edit plan</button>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-duplicate\" data-id=\"" + esc(plan.id) + "\">⧉ Duplicate plan</button>\n              " + (!isDefault ? "<button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-set-default\" data-id=\"" + esc(plan.id) + "\">" + icon("check") + " Set as main plan</button>" : "") + "\n              <div class=\"mw-plan-menu-sep\" role=\"separator\"></div>\n              <button type=\"button\" class=\"mw-plan-menu-item danger\" role=\"menuitem\" data-action=\"mw-plan-delete\" data-id=\"" + esc(plan.id) + "\">" + icon("trash") + " Delete plan</button>\n            </div>\n          </details>\n        </div>\n      </div>\n      <div class=\"mw-week\">" + days + "</div>";
  }

  function weekdayToday() {
    try {
      var D = Focus.MyWorkoutsDates;
      return D.todayDayIndex();
    } catch (e) { return (new Date().getDay() + 6) % 7; }
  }

  /* ---------------- Daily Plans composition (Stage 5: manage days) ---------------- */

  function daySummaryText(day) {
    if (day.rest) return "Planned rest";
    var items = day.items || [];
    if (!items.length) return "Nothing planned";
    if (items.length === 1) {
      if (items[0].kind === "group") {
        var n = ((items[0].instance && items[0].instance.items) || []).length;
        return "1 group · " + n + " exercise" + (n === 1 ? "" : "s");
      }
      return "1 exercise";
    }
    var total = 0;
    items.forEach(function (it) {
      total += it.kind === "group" ? ((it.instance && it.instance.items) || []).length : 1;
    });
    return items.length + " blocks · " + total + " exercise" + (total === 1 ? "" : "s");
  }

  function dayCardHTML(plan, idx, eff, isToday) {
    var day = eff.day;
    var D = Focus.MyWorkoutsDates;
    var name = D ? D.DAY_NAMES[idx] : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][idx];
    var shortName = D ? D.DAY_SHORT[idx] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][idx];
    var dateISO = D && D.dayDateISO ? D.dayDateISO(idx) : null;
    var markText = dateISO ? String(Number(dateISO.slice(8, 10))) : shortName;
    var key = plan.id + ":" + idx;
    var openMap = state.mwDayOpen || {};
    var open = Object.prototype.hasOwnProperty.call(openMap, key) ? openMap[key] === true : isToday;
    var detailsId = "mwDayDetails-" + idx;
    var temp = eff.overridesApplied > 0;
    var head = "<div class=\"mw-row-main mw-day-head\" data-action=\"mw-day-toggle\" data-day-key=\"" + esc(key) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div class=\"mw-day-title\"><span class=\"mw-day-mark\" aria-hidden=\"true\">" + esc(markText) + "</span>" +
      "<div class=\"mw-day-title-text\"><b class=\"mw-day-name\">" + esc(name) + "</b>" +
      "<p class=\"desc mw-day-summary\">" + esc(daySummaryText(day)) + (day.notes ? " <span class=\"mw-day-flag\" title=\"Has day notes\" aria-label=\"Has day notes\">📝</span>" : "") + "</p></div></div>" +
      "<div class=\"mw-row-actions mw-day-head-actions\">" +
      (isToday ? "<span class=\"badge mw-today-badge\">Today</span>" : "") +
      icon("chevron", "mw-day-chev") +
      "</div></div>";
    var body;
    if (day.rest) {
      body = "<div class=\"mw-restday\">Planned rest</div>" +
        (day.notes ? "<p class=\"mw-day-notes\">" + richText(day.notes) + "</p>" : "");
    } else {
      var items = (day.items || []).slice().sort(function (a, b) { return a.order - b.order; });
      body = items.length ? "<div class=\"mw-day-items\">" + items.map(function (it) { return dayItemHTML(plan, idx, it, isToday); }).join("") + "</div>" :
        "<p class=\"mw-empty-day\">Nothing planned yet. Add a group or an exercise below.</p>";
      if (day.notes) body += "<p class=\"mw-day-notes\">" + richText(day.notes) + "</p>";
    }
    var ctrls = "<div class=\"mw-day-controls\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-add-group\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"Add a workout group to this day\">+ Group</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-add-ex\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"Add individual exercises to this day\">+ Exercise</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-copy\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"Copy the workout from another day into this day\">Day copy</button>" +
      (day.rest
        ? "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-rest\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" data-rest=\"0\" title=\"Turn this day back into a training day\">Clear rest</button>"
        : "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-rest\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" data-rest=\"1\" title=\"Mark this day as planned rest\">Rest</button>") +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-notes\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"Add or edit notes for this day\">Notes</button>" +
      "<button type=\"button\" class=\"mini-btn danger mw-day-clear\" data-action=\"mw-day-clear\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"Clear everything from this day\">Clear</button>" +
      "</div>";
    return "<div class=\"card mw-row mw-day" + (isToday ? " is-today" : "") + (temp ? " has-temp" : "") + (day.rest ? " is-rest" : "") + (open ? " is-open" : "") + "\" data-mw-day=\"" + idx + "\" data-day-key=\"" + esc(key) + "\"" + (temp ? " title=\"Temporary tweaks for this week only.\"" : "") + ">" +
      head +
      "<div class=\"mw-day-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"><div class=\"mw-day-details-inner\">" + body + ctrls + "</div></div></div>";
  }

  function dayItemHTML(plan, dayIdx, it, isToday) {
    var ctrls = "<div class=\"mw-item-controls\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-move\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-dir=\"-1\" data-order=\"" + it.order + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"Move up\" aria-label=\"Move up\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-move\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-dir=\"1\" data-order=\"" + it.order + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"Move down\" aria-label=\"Move down\">↓</button>" +
      (it.kind === "exercise"
        ? "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-edit-ex\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\">Edit</button>"
        : "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-customize\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" title=\"Customize this plan copy\">Customize</button>") +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-day-remove\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"Remove\" aria-label=\"Remove\">" + icon("trash") + "</button>" +
      "</div>";
    if (it.kind === "group") {
      var gname = (it.instance && it.instance.groupName) || "Group";
      var entries = (it.instance && it.instance.items ? it.instance.items : []).slice().sort(function (a, b) { return a.order - b.order; });
      var gKey = plan.id + ":" + dayIdx + ":" + it.itemId;
      var gOpenMap = state.mwDayGroupOpen || {};
      var gOpen = Object.prototype.hasOwnProperty.call(gOpenMap, gKey) ? gOpenMap[gKey] === true : isToday === true;
      var gDetailsId = "mwDayGroupDetails-" + esc(it.itemId) + "-" + dayIdx;
      var detail = entries.length ? "<ul class=\"mw-day-inst-list\">" + entries.map(function (e) {
        var ex = MW().getExercise(e.exerciseId);
        return "<li><span class=\"mw-day-inst-name\">" + esc(ex ? ex.name : "Missing") + "</span><span class=\"mw-day-inst-cfg\">" + groupItemConfigHTML(e) + "</span>" +
          (e.notes ? "<p class=\"mw-day-inst-note\"><b>Note:</b> " + richText(e.notes) + "</p>" : "") + "</li>";
      }).join("") + "</ul>" : "<p class=\"mw-empty-day\">No exercises in this group copy.</p>";
      return "<div class=\"mw-day-item\"><div class=\"mw-day-item-card mw-day-group-card" + (gOpen ? " is-open" : "") + "\" data-group-key=\"" + esc(gKey) + "\">" +
        "<div class=\"mw-day-group-head\" data-action=\"mw-day-group-toggle\" data-group-key=\"" + esc(gKey) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (gOpen ? "true" : "false") + "\" aria-controls=\"" + gDetailsId + "\">" +
        "<span class=\"mw-item-name\">" + esc(gname) + "</span>" + icon("chevron", "mw-day-group-chev") + "</div>" +
        "<div class=\"mw-day-group-details\" id=\"" + gDetailsId + "\" aria-hidden=\"" + (gOpen ? "false" : "true") + "\"><div class=\"mw-day-group-details-inner\">" + detail + "</div></div>" +
        "</div>" + ctrls + "</div>";
    }
    var ex = MW().getExercise(it.refId);
    return "<div class=\"mw-day-item\"><div class=\"mw-day-item-card\">" +
      "<div class=\"mw-item mw-item-ex\"><span class=\"mw-item-kind\">Exercise</span><span class=\"mw-item-name\">" + esc(ex ? ex.name : "Missing") + "</span><span class=\"mw-item-sub\">" + groupItemConfigHTML(it.config || {}) + "</span></div>" +
      "</div>" + ctrls + "</div>";
  }

  function itemLabel(it) {
    if (it.kind === "group") return (it.instance && it.instance.groupName) || "Group";
    var ex = MW().getExercise(it.refId);
    return ex ? ex.name : "Exercise";
  }

  /* Weight unit for a config row: stored unit wins, otherwise the user's
   * own weight unit from Settings (kg or lb). Never throws when the
   * store is not ready (smoke boot order). */
  function weightUnitDefault(cfg) {
    if (cfg && (cfg.weightUnit === "kg" || cfg.weightUnit === "lb")) return cfg.weightUnit;
    try { return Store().settings.weightUnit === "kg" ? "kg" : "lb"; }
    catch (e) { return "lb"; }
  }
  function weightUnitOpts(sel) {
    return "<option value=\"kg\"" + (sel === "kg" ? " selected" : "") + ">kg</option>" +
      "<option value=\"lb\"" + (sel === "lb" ? " selected" : "") + ">lb</option>";
  }

  var pendingScope = null;
  var dayAddGroupSelection = [];

  function permBoxHTML() {
    return "<label class=\"mw-check mw-perm\"><input type=\"checkbox\" id=\"mwPermBox\" checked> <span><b>Save to the Weekly Plan permanently</b><br><span class=\"mw-scope-hint\">Checked: this week and future uses. Unchecked: only this week.</span></span></label>";
  }

  function scopeShellHTML(inner, confirmLabel) {
    return inner + permBoxHTML() +
      "<div id=\"mwScopeConfirm\" class=\"mw-confirm-warn\" hidden><p id=\"mwScopeConfirmMsg\"></p>" +
      "<button type=\"button\" class=\"btn btn-danger btn-sm\" id=\"mwScopeConfirmBtn\">Confirm</button></div>" +
      "<p class=\"form-error\" id=\"mwScopeError\" hidden></p>" +
      "<div class=\"modal-actions\"><button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>" +
      "<button type=\"submit\" class=\"btn btn-primary\">" + confirmLabel + "</button></div>";
  }

  function wireScopeConfirm() {
    var btn = document.getElementById("mwScopeConfirmBtn");
    if (btn) btn.addEventListener("click", function () {
      if (!pendingScope) return;
      var box = document.getElementById("mwScopeConfirm");
      if (box) box.hidden = true;
      if (pendingScope.muts) submitDayMutations(pendingScope.planId, pendingScope.dayIndex, pendingScope.muts, pendingScope.ctl, true, pendingScope.opts);
      else submitDayMutation(pendingScope.planId, pendingScope.dayIndex, pendingScope.mut, pendingScope.ctl, true, pendingScope.opts);
      pendingScope = null;
    });
  }

  function submitDayMutation(planId, dayIndex, mut, ctl, confirmed, opts) {
    opts = opts || {};
    var box = document.getElementById("mwPermBox");
    var permanent = !!(box && box.checked);
    var err = document.getElementById("mwScopeError");
    if (confirmed) mut = Object.assign({}, mut, { confirmed: true });
    MW().saveDayMutation(planId, dayIndex, mut, permanent).then(function (res) {
      if (!res.ok && res.needsConfirm) {
        pendingScope = { planId: planId, dayIndex: dayIndex, mut: mut, ctl: ctl, opts: opts };
        var msg = document.getElementById("mwScopeConfirmMsg");
        var warn = document.getElementById("mwScopeConfirm");
        if (msg) msg.textContent = res.message;
        if (warn) warn.hidden = false;
        return;
      }
      if (!res.ok) { if (err) { err.textContent = res.message; err.hidden = false; } return; }
      if (!opts.stayOpen) ctl.close();
      Focus.UI.toast(opts.toast || (res.permanent ? "Saved to the Weekly Plan" : "Saved for this week only"));
      if (typeof opts.onSuccess === "function") opts.onSuccess(res);
    });
  }

  function submitDayMutations(planId, dayIndex, muts, ctl, confirmed, opts) {
    opts = opts || {};
    muts = muts || [];
    var box = document.getElementById("mwPermBox");
    var permanent = !!(box && box.checked);
    var err = document.getElementById("mwScopeError");
    if (confirmed) muts = muts.map(function (m) { return Object.assign({}, m, { confirmed: true }); });
    var total = muts.length;
    var doneCount = 0;
    function run(i) {
      if (i >= total) {
        if (!opts.stayOpen) ctl.close();
        Focus.UI.toast(opts.toast || (permanent ? "Saved to the Weekly Plan" : "Saved for this week only"));
        if (typeof opts.onSuccess === "function") opts.onSuccess({ ok: true, permanent: permanent, count: total });
        return;
      }
      return MW().saveDayMutation(planId, dayIndex, muts[i], permanent).then(function (res) {
        if (!res.ok && res.needsConfirm) {
          pendingScope = { planId: planId, dayIndex: dayIndex, muts: muts.slice(i), ctl: ctl, opts: opts };
          var msg = document.getElementById("mwScopeConfirmMsg");
          var warn = document.getElementById("mwScopeConfirm");
          if (msg) msg.textContent = res.message;
          if (warn) warn.hidden = false;
          return;
        }
        if (!res.ok) {
          if (err) { err.textContent = res.message; err.hidden = false; }
          if (doneCount > 0 && typeof opts.onSuccess === "function") opts.onSuccess({ ok: true, partial: true, permanent: permanent, count: doneCount });
          return;
        }
        doneCount++;
        return run(i + 1);
      });
    }
    return run(0);
  }

  function scopeDayName(planId, dayIndex) {
    var p = MW().getPlan(planId);
    var D = Focus.MyWorkoutsDates;
    var dn = D ? D.DAY_NAMES[dayIndex] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][dayIndex];
    return (p ? p.name : "Plan") + " - " + dn;
  }

  function findDayGroupItem(planId, dayIndex, refId) {
    try {
      var eff = MW().effectiveDay(planId, Number(dayIndex)).day;
      var items = (eff && eff.items) || [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.kind === "group" && (it.refId === refId || !!(it.instance && it.instance.groupId === refId))) return it;
      }
    } catch (e) { /* keep the picker usable */ }
    return null;
  }

  function openDayAdd(planId, dayIndex, kind) {
    var isGroup = kind === "group";
    var modalTitle = isGroup ? "Add a workout group" : "Add standalone exercises";
    var modalSub = esc(scopeDayName(planId, dayIndex)) + (isGroup
      ? ". Click groups to select or deselect them for adding, or click a highlighted group to remove it from this day."
      : ". Pick exercises from the library and set sets, reps or duration, and weight. This adds them only to this day.");
    var body = isGroup
      ? "\n        <div class=\"field\"><label for=\"mwDayAddSearch\">Search</label>\n          <input class=\"input\" id=\"mwDayAddSearch\" type=\"search\" placeholder=\"Type to filter\" autocomplete=\"off\"></div>\n        <div id=\"mwDayAddResults\" class=\"mw-addresults\"></div>"
      : "\n        <div class=\"field mw-gr-section mw-inst-add-section\"><label for=\"mwDayAddSearch\">Workouts</label>\n          <div class=\"mw-exbox mw-gr-addbox mw-inst-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwDayAddSearch\" type=\"search\" placeholder=\"Find a workout to add\" aria-label=\"Find a workout to add\" autocomplete=\"off\">\n            <div id=\"mwDayAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-inst-sel-section\"><label>Selected <span class=\"mw-gr-selcount\" id=\"mwDayAddSelCount\">0</span></label>\n          <div class=\"mw-exbox mw-gr-selbox mw-inst-selbox\">\n            <div id=\"mwDayExEntries\"></div>\n            <p class=\"mw-hint\" id=\"mwDayAddEmptyHint\">Pick one or more exercises above to add them to this day.</p>\n          </div>\n        </div>";
    Focus.UI.openModal("\n      <h2>" + modalTitle + "</h2>\n      <p class=\"modal-sub\">" + modalSub + "</p>\n      <form id=\"mwDayAddForm\" data-plan=\"" + esc(planId) + "\" data-day=\"" + dayIndex + "\">\n        " + body + "\n        " +
        scopeShellHTML("", isGroup ? "Done" : "Add exercises") + "\n      </form>", {
      wide: !isGroup, // exercise rows need the roomy layout; the group picker stays compact
      onOpen: function () {
        var search = document.getElementById("mwDayAddSearch");
        if (isGroup) {
          dayAddGroupSelection = [];
          refreshDayAddResults(planId, dayIndex, true, "");
          search.addEventListener("input", function (e) { refreshDayAddResults(planId, dayIndex, true, e.target.value); });
        } else {
          refreshDayExAddResults("");
          search.addEventListener("input", function (e) { refreshDayExAddResults(e.target.value); });
          var dayEntries = document.getElementById("mwDayExEntries");
          if (dayEntries) {
            // Mode radios: one active at a time; clicking the active one clears it.
            dayEntries.addEventListener("click", function (e) {
              var radio = e.target.closest ? e.target.closest('input[data-f="mode"]') : null;
              if (!radio) return;
              var row = radio.closest(".mw-entry");
              if (!row) return;
              var next = row.dataset.grMode === radio.value ? "" : radio.value;
              syncGroupModeRow(row, next);
            });
            dayEntries.addEventListener("change", function (e) {
              if (e.target.matches && e.target.matches('[data-f="ex"]')) {
                refreshDayExAddResults(search ? search.value : "");
                return;
              }
              if (!e.target.matches) return;
              var row = e.target.closest(".mw-entry");
              if (!row) return;
              if (e.target.matches('input[data-f="mode"]')) {
                if (e.target.checked) syncGroupModeRow(row, e.target.value);
              } else if (e.target.matches('input[data-f="weightOn"]')) {
                syncGroupWeightRow(row, e.target.checked);
              }
            });
          }
          var dayForm = document.getElementById("mwDayAddForm");
          if (dayForm) dayForm.addEventListener("keydown", function (e) {
            if (e.target && e.target.matches && e.target.matches('select[data-f="ex"]')) typeAheadExercise(e.target, e);
          });
        }
        wireScopeConfirm();
      },
      onSubmit: function (f, ctl) {
        var err = f.querySelector("#mwScopeError");
        if (isGroup) {
          var selectedIds = dayAddGroupSelection.slice();
          if (!selectedIds.length) { err.textContent = "Pick one or more groups from the list first."; err.hidden = false; return; }
          var muts = [];
          for (var gi = 0; gi < selectedIds.length; gi++) {
            var gitem = MW().buildGroupDayItem(selectedIds[gi]);
            if (!gitem) { err.textContent = "One of the selected groups no longer exists."; err.hidden = false; return; }
            muts.push({ op: "add-item", payload: { item: gitem }, target: "day" });
          }
          var searchEl = f.querySelector("#mwDayAddSearch");
          submitDayMutations(planId, dayIndex, muts, ctl, false, {
            toast: muts.length === 1 ? "Group added to this day" : (muts.length + " groups added to this day"),
            onSuccess: function (res) {
              dayAddGroupSelection = [];
              if (res && res.partial) refreshDayAddResults(planId, dayIndex, true, searchEl ? searchEl.value : "");
            }
          });
          return;
        }
        var rows = Array.from(f.querySelectorAll("#mwDayExEntries .mw-entry"));
        if (!rows.length) { err.textContent = "Pick one or more exercises from the list first."; err.hidden = false; return; }
        var exMuts = [];
        for (var ri = 0; ri < rows.length; ri++) {
          var cfg = readDayExRow(rows[ri]);
          if (!cfg.exerciseId) { err.textContent = "Pick an exercise for every selected row."; err.hidden = false; return; }
          var eitem = MW().buildExerciseDayItem(cfg.exerciseId, cfg);
          if (!eitem) { err.textContent = "One of the selected exercises no longer exists."; err.hidden = false; return; }
          exMuts.push({ op: "add-item", payload: { item: eitem }, target: "day" });
        }
        submitDayMutations(planId, dayIndex, exMuts, ctl, false, {
          toast: exMuts.length === 1 ? "Exercise added to this day" : (exMuts.length + " exercises added to this day"),
          onSuccess: function (res) {
            if (res && res.partial) {
              var entries = document.getElementById("mwDayExEntries");
              if (entries) Array.from(entries.querySelectorAll(".mw-entry")).slice(0, res.count || 0).forEach(function (r) { r.remove(); });
              var partialSearch = f.querySelector("#mwDayAddSearch");
              refreshDayExAddResults(partialSearch ? partialSearch.value : "");
            }
          }
        });
      }
    });
  }

  function refreshDayAddResults(planId, dayIndex, isGroup, q) {
    if (!isGroup) { refreshDayExAddResults(q); return; }
    var box = document.getElementById("mwDayAddResults");
    if (!box) return;
    var query = (q || "").trim().toLowerCase();
    var added = {};
    if (planId) {
      try {
        var effDay = MW().effectiveDay(planId, Number(dayIndex)).day;
        ((effDay && effDay.items) || []).forEach(function (it) {
          if (it.kind === "group") {
            if (it.refId) added[it.refId] = true;
            if (it.instance && it.instance.groupId) added[it.instance.groupId] = true;
          }
        });
      } catch (e) { /* keep the picker usable */ }
    }
    var selectedIds = dayAddGroupSelection;
    var rows = MW().groups().filter(function (g) { return !query || g.name.toLowerCase().indexOf(query) !== -1; })
      .map(function (g) {
        var isAdded = !!added[g.id];
        var selected = !isAdded && selectedIds.indexOf(g.id) !== -1;
        var active = isAdded || selected;
        var names = (g.items || []).slice().sort(function (a, b) { return a.order - b.order; }).map(function (it) {
          var ex = MW().getExercise(it.exerciseId);
          return ex ? ex.name : null;
        }).filter(Boolean);
        var preview = names.length
          ? names.map(function (n) { return "<p>" + esc(n) + "</p>"; }).join("")
          : "<p>No exercises in this group.</p>";
        return '<div class="mw-addrow-wrap">' +
          '<button type="button" class="mw-addrow' + (isAdded ? " is-added" : "") + (active ? " is-selected" : "") + '"' +
          ' data-action="mw-day-pick" data-kind="group" data-ref="' + esc(g.id) + '" data-name="' + esc(g.name) + '" data-added="' + (isAdded ? "1" : "0") + '" aria-pressed="' + (active ? "true" : "false") + '"' +
          (isAdded ? ' title="Click to remove this group from the day"' : (selected ? ' title="Click to deselect"' : '')) +
          '><b>' + esc(g.name) + '</b><span>' + esc(groupMetaHTML(g)) + '</span><span class="mw-add">' + (isAdded ? "✓ Added" : selected ? "✓ Selected" : "Select") + "</span></button>" +
          '<button type="button" class="mini-btn" data-action="mw-gr-view" title="View exercises" aria-label="View exercises in ' + esc(g.name) + '" aria-expanded="false">' + icon("eye") + '</button>' +
          '<div class="mw-adddesc" hidden>' + preview + '</div></div>';
      });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">No matches.</p>";
  }

  function refreshDayExSelectionMeta() {
    var entries = document.getElementById("mwDayExEntries");
    var count = entries ? entries.querySelectorAll(".mw-entry").length : 0;
    var countEl = document.getElementById("mwDayAddSelCount");
    if (countEl) countEl.textContent = String(count);
    var hint = document.getElementById("mwDayAddEmptyHint");
    if (hint) hint.hidden = count > 0;
  }

  function refreshDayExAddResults(q) {
    refreshDayExSelectionMeta();
    var box = document.getElementById("mwDayAddResults");
    if (!box) return;
    var query = String(q || "").trim().toLowerCase();
    var present = {};
    Array.from(document.querySelectorAll("#mwDayExEntries .mw-entry")).forEach(function (r) {
      var sel = r.querySelector('[data-f="ex"]');
      if (sel) present[sel.value] = true;
    });
    var rows = instanceExerciseChoices().filter(function (e) {
      return !present[e.id] && (!query || e.name.toLowerCase().indexOf(query) !== -1 ||
        (e.muscles || []).some(function (m) { return String(m || "").toLowerCase().indexOf(query) !== -1; }));
    }).map(function (e) {
      return "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-day-pick\" data-kind=\"exercise\" data-ref=\"" + esc(e.id) + "\" data-name=\"" + esc(e.name) + "\"><b>" + esc(e.name) + "</b><span>Select</span></button>";
    });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">" + (query ? "No matches — try another search." : "Every library exercise is already selected.") + "</p>";
  }

  /* Standalone exercise row in the Daily Plans "Add standalone exercises"
   * picker: same configuration layout as the group editor (Sets, Mode
   * radios with one shared Reps/Seconds field, Weight checkbox with its
   * field and unit), plus the exercise selector and picker row actions. */
  function dayExRowHTML(e, lib) {
    var mode = e.mode === "reps" || e.mode === "duration" ? e.mode : "";
    var measure = mode === "reps" ? e.reps : (mode === "duration" ? e.durationSec : null);
    var hasWeight = e.weight != null;
    var radioName = "mwDayExMode-" + esc(e.refId || Focus.MyWorkoutsModels.uid());
    var measureLabel = mode === "duration" ? "Seconds" : "Reps";
    var measurePlaceholder = mode === "duration" ? "e.g. 60" : "e.g. 8";
    var opts = (lib || []).map(function (x) {
      return "<option value=\"" + esc(x.id) + "\"" + (x.id === e.exerciseId ? " selected" : "") + ">" + esc(x.name) + "</option>";
    }).join("");
    return "<div class=\"mw-entry\" data-ref=\"" + esc(e.refId || "") + "\" data-gr-mode=\"" + mode + "\">" +
      "<div class=\"mw-entry-main\">" +
      "<select class=\"select input-sm mw-exsel\" data-f=\"ex\" aria-label=\"Exercise\" title=\"Type a letter to jump to an exercise\">" + opts + "</select>" +
      "<div class=\"mw-entry-grid mw-gr-grid\">" +
      "<label class=\"mw-entry-field mw-gr-sets\"><span class=\"mw-gr-label\">Sets</span><input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"\u2014\" value=\"" + (e.sets == null ? "" : e.sets) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-mode\"><span class=\"mw-gr-label\">Mode</span>" +
      "<div class=\"mw-radio-row\" role=\"radiogroup\" aria-label=\"Mode\">" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"reps\"" + (mode === "reps" ? " checked" : "") + "><span>Reps</span></label>" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"duration\"" + (mode === "duration" ? " checked" : "") + "><span>Duration</span></label>" +
      "</div></div>" +
      "<label class=\"mw-entry-field mw-gr-measure\" data-gr-measure" + (mode ? "" : " hidden") + "><span class=\"mw-gr-label\" data-gr-measure-label>" + measureLabel + "</span>" +
      "<input class=\"input input-sm\" data-f=\"measure\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"" + measurePlaceholder + "\" value=\"" + (measure == null ? "" : measure) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-weight\">" +
      "<label class=\"mw-check mw-gr-weight-check\"><span>Weight</span><input type=\"checkbox\" data-f=\"weightOn\"" + (hasWeight ? " checked" : "") + "></label>" +
      "<div class=\"input-with-unit mw-gr-weight-box\" data-gr-weight-box" + (hasWeight ? "" : " hidden") + ">" +
      "<input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0.1\" step=\"any\" placeholder=\"e.g. 60\" value=\"" + (e.weight == null ? "" : e.weight) + "\">" +
      "<select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"Weight unit\">" + weightUnitOpts(weightUnitDefault(e)) + "</select>" +
      "</div></div>" +
      "</div>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-ex-move\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"-1\" title=\"Move up\" aria-label=\"Move up\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-ex-move\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"1\" title=\"Move down\" aria-label=\"Move down\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-day-ex-remove\" data-ref=\"" + esc(e.refId || "") + "\" title=\"Remove\" aria-label=\"Remove\">" + icon("trash") + "</button>" +
      "</div></div></div>";
  }

  function blankDayExRowHTML(exerciseId) {
    return dayExRowHTML({
      refId: Focus.MyWorkoutsModels.uid(), exerciseId: exerciseId,
      sets: null, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null
    }, instanceExerciseChoices());
  }

  function readDayExRow(row) {
    var val = function (k) { var input = row.querySelector('[data-f="' + k + '"]'); return input ? input.value : ""; };
    var mode = row.dataset.grMode === "reps" || row.dataset.grMode === "duration" ? row.dataset.grMode : null;
    var amount = val("measure");
    var weightOn = row.querySelector('[data-f="weightOn"]');
    var hasWeight = !!(weightOn && weightOn.checked);
    return {
      exerciseId: val("ex"),
      sets: val("sets"),
      mode: mode,
      reps: mode === "reps" ? amount : "",
      durationSec: mode === "duration" ? amount : "",
      weight: hasWeight ? val("weight") : "",
      weightUnit: hasWeight ? val("weightUnit") : ""
    };
  }

  function moveDayExRow(ref, dir) {
    moveRowInBox("mwDayExEntries", ref, dir);
  }

  function removeDayExRow(ref) {
    var box = document.getElementById("mwDayExEntries");
    if (!box) return;
    var row = Array.from(box.querySelectorAll(".mw-entry")).filter(function (r) { return r.dataset.ref === ref; })[0];
    if (row) row.remove();
    var search = document.getElementById("mwDayAddSearch");
    refreshDayExAddResults(search ? search.value : "");
  }

  function pickDayAdd(kind, refId, name) {
    if (kind === "group") {
      var form = document.getElementById("mwDayAddForm");
      var planId = form ? form.dataset.plan : null;
      var dayIndex = form ? Number(form.dataset.day) : 0;
      if (!planId) return;
      var search = document.getElementById("mwDayAddSearch");
      var box = document.getElementById("mwDayAddResults");
      var existing = findDayGroupItem(planId, dayIndex, refId);
      if (existing) {
        if (box && box._mwBusy) return;
        if (box) box._mwBusy = true;
        var perm = !!((document.getElementById("mwPermBox") || {}).checked);
        MW().saveDayMutation(planId, dayIndex, { op: "remove-item", payload: { itemId: existing.itemId }, target: "day" }, perm).then(function (res) {
          if (box) box._mwBusy = false;
          var err = document.getElementById("mwScopeError");
          if (!res.ok) { if (err) { err.textContent = res.message; err.hidden = false; } return; }
          dayAddGroupSelection = dayAddGroupSelection.filter(function (id) { return id !== refId; });
          Focus.UI.toast("Group removed from this day");
          refreshDayAddResults(planId, dayIndex, true, search ? search.value : "");
          if (err) { err.hidden = true; err.textContent = ""; }
        });
        return;
      }
      var pos = dayAddGroupSelection.indexOf(refId);
      if (pos !== -1) dayAddGroupSelection.splice(pos, 1);
      else dayAddGroupSelection.push(refId);
      refreshDayAddResults(planId, dayIndex, true, search ? search.value : "");
      return;
    }
    var entries = document.getElementById("mwDayExEntries");
    if (!entries) return;
    var already = Array.from(entries.querySelectorAll('.mw-entry [data-f="ex"]')).some(function (sel) { return sel.value === refId; });
    if (!already) entries.insertAdjacentHTML("beforeend", blankDayExRowHTML(refId));
    var daySearch = document.getElementById("mwDayAddSearch");
    refreshDayExAddResults(daySearch ? daySearch.value : "");
  }

  function exConfigFieldsHTML(prefix, cfg) {
    cfg = cfg || {};
    var mode = cfg.mode === "reps" || cfg.mode === "duration" ? cfg.mode : "";
    return "<div class=\"mw-entry-grid\">" +
      "<label>Sets<input class=\"input input-sm\" id=\"" + prefix + "Sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"-\" value=\"" + (cfg.sets == null ? "" : cfg.sets) + "\"></label>" +
      "<label>Mode<select class=\"select input-sm\" id=\"" + prefix + "Mode\"><option value=\"\">Not set</option><option value=\"reps\"" + (mode === "reps" ? " selected" : "") + ">Reps</option><option value=\"duration\"" + (mode === "duration" ? " selected" : "") + ">Duration</option></select></label>" +
      "<label data-for=\"reps\"" + (mode === "reps" ? "" : " hidden") + ">Reps<input class=\"input input-sm\" id=\"" + prefix + "Reps\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"e.g. 8\" value=\"" + (cfg.reps == null ? "" : cfg.reps) + "\"></label>" +
      "<label data-for=\"duration\"" + (mode === "duration" ? "" : " hidden") + ">Seconds<input class=\"input input-sm\" id=\"" + prefix + "Dur\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"e.g. 60\" value=\"" + (cfg.durationSec == null ? "" : cfg.durationSec) + "\"></label>" +
      "<label>Weight<div class=\"input-with-unit\"><input class=\"input input-sm\" id=\"" + prefix + "Weight\" type=\"number\" min=\"0\" step=\"any\" placeholder=\"-\" value=\"" + (cfg.weight == null ? "" : cfg.weight) + "\"><select class=\"select input-sm\" id=\"" + prefix + "WeightUnit\" aria-label=\"Weight unit\">" + weightUnitOpts(weightUnitDefault(cfg)) + "</select></div></label>" +
      "</div><div class=\"field\" style=\"margin-top:8px\"><label for=\"" + prefix + "Notes\">Plan notes <span class=\"mw-opt\">(optional)</span></label>" +
      "<input class=\"input\" id=\"" + prefix + "Notes\" type=\"text\" maxlength=\"1000\" value=\"" + esc(cfg.notes || "") + "\"></div>";
  }

  function readExConfig(f, prefix) {
    var g = function (id) { var el = f.querySelector("#" + prefix + id); return el ? el.value : ""; };
    var mode = g("Mode") || null;
    return {
      sets: g("Sets"), mode: mode,
      reps: mode === "reps" ? g("Reps") : "",
      durationSec: mode === "duration" ? g("Dur") : "",
      weight: g("Weight"), weightUnit: g("WeightUnit"), notes: g("Notes")
    };
  }

  function wireExModeToggle(prefix) {
    var sel = document.getElementById(prefix + "Mode");
    if (sel) sel.addEventListener("change", function () {
      var form = sel.closest("form");
      form.querySelector('[data-for=\"reps\"]').hidden = sel.value !== "reps";
      form.querySelector('[data-for=\"duration\"]').hidden = sel.value !== "duration";
    });
  }

  function openDayEditExercise(planId, dayIndex, itemId) {
    var eff = MW().effectiveDay(planId, dayIndex);
    var it = (eff.day.items || []).filter(function (x) { return x.itemId === itemId; })[0];
    if (!it || it.kind !== "exercise") { Focus.UI.toast("This entry no longer exists.", "warn"); return; }
    var ex = MW().getExercise(it.refId);
    Focus.UI.openModal("\n      <h2>Edit plan exercise</h2>\n      <p class=\"modal-sub\">" + esc((ex ? ex.name : "Exercise") + " - " + scopeDayName(planId, dayIndex)) + ". Library stays untouched.</p>\n      <form id=\"mwDayEditForm\">" + exConfigFieldsHTML("mwDayEdit", it.config || {}) +
        scopeShellHTML("", "Save settings") + "\n      </form>", {
      wide: true, // plan exercise settings need the roomy row layout
      onOpen: function () { wireExModeToggle("mwDayEdit"); wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        var cfg = readExConfig(f, "mwDayEdit");
        submitDayMutation(planId, dayIndex, { op: "update-item", payload: { itemId: itemId, patch: { config: cfg } }, target: "item:" + itemId }, ctl);
      }
    });
  }

  /* Arrows in Daily Plans move an entry right away — no dialog and no
   * confirmation. Days without current-week tweaks update the plan itself;
   * days with tweaks keep the move in the current week so those tweaks
   * stay intact. Removing an entry still opens the confirmation dialog. */
  function openDayMove(planId, dayIndex, itemId, dir, order) {
    var dayIdx = Number(dayIndex);
    var cur = Number(order);
    var toIndex = cur + Number(dir);
    var count = 0;
    try { count = ((MW().effectiveDay(planId, dayIdx).day || {}).items || []).length; } catch (e) { /* keep going */ }
    if (!isFinite(toIndex) || toIndex < 0 || toIndex === cur || (count && toIndex >= count)) return;
    var tweaks = 0;
    try { tweaks = MW().planDayOverrides(planId, MW().weekIdNow(), dayIdx).length; } catch (e) { /* keep going */ }
    var permanent = tweaks === 0;
    MW().saveDayMutation(planId, dayIdx, { op: "move-item", payload: { itemId: itemId, toIndex: toIndex }, target: "day" }, permanent).then(function (res) {
      if (!res || !res.ok) { Focus.UI.toast((res && res.message) || "Could not move this entry.", "warn"); return; }
      Focus.UI.toast(permanent ? "Moved in the Weekly Plan" : "Moved for this week only");
    });
  }

  function openDayRemove(planId, dayIndex, itemId, name) {
    Focus.UI.openModal("\n      <h2>Remove from day?</h2>\n      <form id=\"mwDayRemoveForm\">\n        <p class=\"modal-sub\">Remove the entry from " + esc(scopeDayName(planId, dayIndex)) + "? Library entries stay.</p>" +
        scopeShellHTML("", "Remove") + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "remove-item", payload: { itemId: itemId }, target: "day" }, ctl);
      }
    });
  }

  function openDayRest(planId, dayIndex, toRest) {
    Focus.UI.openModal("\n      <h2>" + (toRest ? "Planned rest day" : "Back to training day") + "</h2>\n      <form id=\"mwDayRestForm\">\n        <p class=\"modal-sub\">" + (toRest
          ? "Mark " + esc(scopeDayName(planId, dayIndex)) + " as planned rest. Never a recovery record — only a plan label."
          : "Turn " + esc(scopeDayName(planId, dayIndex)) + " back into a training day?") + "</p>" +
        scopeShellHTML("", toRest ? "Set planned rest" : "Clear rest") + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "set-rest", payload: { rest: toRest }, target: "day" }, ctl);
      }
    });
  }

  function openDayCopy(planId, dayIndex) {
    var D = Focus.MyWorkoutsDates;
    var dayNames = D ? D.DAY_NAMES : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    var srcOpts = [];
    for (var i = 0; i < 7; i++) {
      if (i === dayIndex) continue;
      var eff = MW().effectiveDay(planId, i);
      srcOpts.push("<option value=\"" + i + "\">" + esc(dayNames[i]) + " — " + esc(daySummaryText(eff.day)) + "</option>");
    }
    Focus.UI.openModal("\n      <h2>Day copy</h2>\n      <p class=\"modal-sub\">Copy the workout from another day into " + esc(scopeDayName(planId, dayIndex)) + ". This replaces what this day has now.</p>\n      <form id=\"mwDayCopyForm\" data-plan=\"" + esc(planId) + "\" data-day=\"" + dayIndex + "\">\n        <div class=\"field\"><label for=\"mwDayCopySource\">Copy workout from</label>\n          <select class=\"select\" id=\"mwDayCopySource\">" + srcOpts.join("") + "</select></div>\n        <p class=\"mw-hint\">Copies groups, exercises with their settings, planned rest and notes from the selected day.</p>\n        " +
        scopeShellHTML("", "Copy day") + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        var sel = f.querySelector("#mwDayCopySource");
        var sourceIndex = sel ? Number(sel.value) : NaN;
        if (!isFinite(sourceIndex) || sourceIndex < 0 || sourceIndex > 6 || sourceIndex === dayIndex) {
          var err = f.querySelector("#mwScopeError");
          if (err) { err.textContent = "Pick another day to copy from."; err.hidden = false; }
          return;
        }
        var sourceDay = MW().effectiveDay(planId, sourceIndex).day;
        var name = dayNames[sourceIndex] || "another day";
        var snapshot = JSON.parse(JSON.stringify(sourceDay));
        submitDayMutation(planId, dayIndex, { op: "copy-day", payload: { sourceDay: sourceIndex, day: snapshot }, target: "day" }, ctl, false, { toast: "Workout copied from " + name });
      }
    });
  }

  function openDayClear(planId, dayIndex) {
    Focus.UI.openModal("\n      <h2>Clear day</h2>\n      <p class=\"modal-sub\">Remove all groups, exercises, planned rest and notes from " + esc(scopeDayName(planId, dayIndex)) + ". Library entries stay.</p>\n      <form id=\"mwDayClearForm\">" +
        scopeShellHTML("", "Clear day") + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "clear-day", payload: {}, target: "day" }, ctl, false, { toast: "Day cleared" });
      }
    });
  }

  function openDayNotes(planId, dayIndex) {
    var eff = MW().effectiveDay(planId, dayIndex);
    Focus.UI.openModal("\n      <h2>Day notes</h2>\n      <form id=\"mwDayNotesForm\">\n        <p class=\"modal-sub\">" + esc(scopeDayName(planId, dayIndex)) + ".</p>\n        <div class=\"field\"><label for=\"mwDayNotesText\">Notes</label>\n          <textarea class=\"textarea\" id=\"mwDayNotesText\" rows=\"3\" maxlength=\"1000\" placeholder=\"Anything to remember…\">" + esc(eff.day.notes || "") + "</textarea></div>" +
        scopeShellHTML("", "Save notes") + "\n      </form>", {
      onOpen: function (m) { wireScopeConfirm(); wireRichText(m); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "set-notes", payload: { notes: f.querySelector("#mwDayNotesText").value }, target: "day" }, ctl);
      }
    });
  }

  /* ---------------- Plan group-instance customization (Stage 6) ---------------- */

  function normNum(v) {
    if (v == null || v === "") return null;
    var n = Number(v);
    return isFinite(n) ? n : v;
  }

  function instanceRowHTML(e, lib, actions) {
    actions = actions || {};
    var moveAction = actions.move || "mw-inst-move";
    var removeAction = actions.remove || "mw-inst-remove-entry";
    var mode = e.mode === "reps" || e.mode === "duration" ? e.mode : "";
    var opts = (lib || []).map(function (x) {
      return "<option value=\"" + esc(x.id) + "\"" + (x.id === e.exerciseId ? " selected" : "") + ">" + esc(x.name) + "</option>";
    }).join("");
    return "<div class=\"mw-entry\" data-ref=\"" + esc(e.refId || "") + "\"" + (e._new ? " data-new=\"1\"" : "") + ">" +
      "<div class=\"mw-entry-main\">" +
      "<select class=\"select input-sm mw-exsel\" data-f=\"ex\" aria-label=\"Exercise\" title=\"Type a letter to jump to an exercise\">" + opts + "</select>" +
      "<div class=\"mw-entry-grid\">" +
      "<label>Sets<input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"-\" value=\"" + (e.sets == null ? "" : e.sets) + "\"></label>" +
      "<label>Mode<select class=\"select input-sm\" data-f=\"mode\"><option value=\"\">Not set</option><option value=\"reps\"" + (mode === "reps" ? " selected" : "") + ">Reps</option><option value=\"duration\"" + (mode === "duration" ? " selected" : "") + ">Duration</option></select></label>" +
      "<label data-for=\"reps\"" + (mode === "reps" ? "" : " hidden") + ">Reps<input class=\"input input-sm\" data-f=\"reps\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"e.g. 8\" value=\"" + (e.reps == null ? "" : e.reps) + "\"></label>" +
      "<label data-for=\"duration\"" + (mode === "duration" ? "" : " hidden") + ">Seconds<input class=\"input input-sm\" data-f=\"durationSec\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"e.g. 60\" value=\"" + (e.durationSec == null ? "" : e.durationSec) + "\"></label>" +
      "<label>Weight<div class=\"input-with-unit\"><input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0\" step=\"any\" placeholder=\"-\" value=\"" + (e.weight == null ? "" : e.weight) + "\"><select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"Weight unit\">" + weightUnitOpts(weightUnitDefault(e)) + "</select></div></label>" +
      "</div>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"" + moveAction + "\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"-1\" title=\"Move up\" aria-label=\"Move up\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"" + moveAction + "\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"1\" title=\"Move down\" aria-label=\"Move down\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"" + removeAction + "\" data-ref=\"" + esc(e.refId || "") + "\" title=\"Remove\" aria-label=\"Remove\">" + icon("trash") + "</button>" +
      "</div></div></div>";
  }

  function instanceExerciseChoices() {
    return MW().exercises().slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  }

  function blankInstanceRowHTML(exerciseId) {
    return instanceRowHTML({ refId: "", exerciseId: exerciseId, sets: null, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, _new: true }, instanceExerciseChoices());
  }

  function refreshInstSelectionMeta() {
    var entries = document.getElementById("mwInstEntries");
    var count = entries ? entries.querySelectorAll(".mw-entry").length : 0;
    var countEl = document.getElementById("mwInstSelCount");
    if (countEl) countEl.textContent = String(count);
    var hint = document.getElementById("mwInstEmptyHint");
    if (hint) hint.hidden = count > 0;
  }

  function refreshInstAddResults(itemId, q) {
    refreshInstSelectionMeta();
    var box = document.getElementById("mwInstAddResults");
    if (!box) return;
    var query = (q || "").trim().toLowerCase();
    var present = {};
    Array.from(document.querySelectorAll("#mwInstEntries .mw-entry")).forEach(function (r) {
      var sel = r.querySelector('[data-f="ex"]');
      if (sel) present[sel.value] = true;
    });
    var rows = instanceExerciseChoices().filter(function (e) {
      return !present[e.id] && (!query || e.name.toLowerCase().indexOf(query) !== -1 ||
        (e.muscles || []).some(function (m) { return String(m || "").toLowerCase().indexOf(query) !== -1; }));
    }).map(function (e) {
        return "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-inst-add\" data-exid=\"" + esc(e.id) + "\" data-name=\"" + esc(e.name) + "\"><b>" + esc(e.name) + "</b><span>Select</span></button>";
      });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">No matches — every library exercise is already in this copy, or try another search.</p>";
  }

  function moveRowInBox(boxId, ref, dir) {
    var box = document.getElementById(boxId);
    if (!box) return;
    var rows = Array.from(box.querySelectorAll(".mw-entry"));
    var i = rows.findIndex(function (r) { return r.dataset.ref === ref; });
    if (i === -1) return;
    var j = Math.max(0, Math.min(rows.length - 1, i + Number(dir)));
    if (i === j) return;
    box.insertBefore(rows[i], j > i ? rows[j].nextSibling : rows[j]);
  }

  function moveInstRow(ref, dir) {
    moveRowInBox("mwInstEntries", ref, dir);
  }

  /* Single-letter jump for exercise selectors. Each key press goes to the
   * first exercise whose name starts with that letter; keys never combine
   * into a prefix, so pressing F then A still lands on the first A name. */
  function typeAheadExercise(sel, e) {
    if (!sel || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.key || e.key.length !== 1 || e.key === " ") return;
    var letter = e.key.toLowerCase();
    var opts = Array.prototype.slice.call(sel.options || []);
    var match = null;
    for (var i = 0; i < opts.length; i++) {
      if (String(opts[i].textContent || "").trim().toLowerCase().indexOf(letter) === 0) { match = opts[i]; break; }
    }
    if (!match) return;
    e.preventDefault();
    if (sel.value !== match.value) {
      sel.value = match.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function openInstanceEditor(planId, dayIndex, itemId) {
    var eff = MW().effectiveDay(planId, dayIndex);
    var it = (eff.day.items || []).filter(function (x) { return x.itemId === itemId; })[0];
    if (!it || it.kind !== "group" || !it.instance) { Focus.UI.toast("This entry no longer exists.", "warn"); return; }
    var lib = instanceExerciseChoices();
    var entries = it.instance.items.slice().sort(function (a, b) { return a.order - b.order; });
    Focus.UI.openModal("\n      <h2>Customize group copy</h2>\n      <p class=\"modal-sub\">" + esc((it.instance.groupName || "Group") + " - " + scopeDayName(planId, dayIndex)) + ". This edits only this plan's copy — the reusable group stays untouched.</p>\n      <form id=\"mwInstForm\">\n        <div class=\"field mw-gr-section mw-inst-add-section\"><label for=\"mwInstAddSearch\">Workouts</label>\n          <div class=\"mw-exbox mw-gr-addbox mw-inst-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwInstAddSearch\" type=\"search\" placeholder=\"Find a workout to add\" aria-label=\"Find a workout to add\" autocomplete=\"off\">\n            <div id=\"mwInstAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-inst-sel-section\"><label>Selected <span class=\"mw-gr-selcount\" id=\"mwInstSelCount\">" + entries.length + "</span></label>\n          <div class=\"mw-exbox mw-gr-selbox mw-inst-selbox\">\n            <div id=\"mwInstEntries\">" + entries.map(function (e) { return instanceRowHTML(e, lib); }).join("") + "</div>\n            <p class=\"mw-hint\" id=\"mwInstEmptyHint\"" + (entries.length ? " hidden" : "") + ">Empty copy — the group shows nothing on this day. Add a workout above.</p>\n          </div>\n        </div>" +
        scopeShellHTML("", "Save customization") + "\n      </form>", {
      wide: true, // exercise rows need the roomy layout
      onOpen: function () {
        refreshInstAddResults(itemId, "");
        document.getElementById("mwInstAddSearch").addEventListener("input", function (e) { refreshInstAddResults(itemId, e.target.value); });
        var instForm = document.getElementById("mwInstForm");
        if (instForm) instForm.addEventListener("keydown", function (e) {
          if (e.target && e.target.matches && e.target.matches('select[data-f="ex"]')) typeAheadExercise(e.target, e);
        });
        document.getElementById("mwInstEntries").addEventListener("change", function (e) {
          if (!e.target.matches('[data-f="mode"]')) return;
          var row = e.target.closest(".mw-entry");
          row.querySelector('[data-for="reps"]').hidden = e.target.value !== "reps";
          row.querySelector('[data-for="duration"]').hidden = e.target.value !== "duration";
        });
        wireScopeConfirm();
      },
      onSubmit: function (f, ctl) { saveInstanceForm(planId, dayIndex, itemId, f, ctl); }
    });
  }

  function readInstRow(row) {
    var g = function (k) { var el = row.querySelector('[data-f="' + k + '"]'); return el ? el.value : ""; };
    var mode = g("mode") || null;
    return {
      exerciseId: g("ex"),
      sets: normNum(g("sets")), mode: mode,
      reps: mode === "reps" ? normNum(g("reps")) : null,
      durationSec: mode === "duration" ? normNum(g("durationSec")) : null,
      weight: normNum(g("weight")), weightUnit: g("weightUnit") || null
    };
  }

  function saveInstanceForm(planId, dayIndex, itemId, f, ctl) {
    var eff = MW().effectiveDay(planId, dayIndex);
    var it = (eff.day.items || []).filter(function (x) { return x.itemId === itemId; })[0];
    var err = f.querySelector("#mwScopeError");
    if (!it || !it.instance) { err.textContent = "This entry no longer exists."; err.hidden = false; return; }
    var permanent = !!((document.getElementById("mwPermBox") || {}).checked);
    var base = {};
    it.instance.items.forEach(function (b) { base[b.refId] = b; });
    var rows = Array.from(f.querySelectorAll("#mwInstEntries .mw-entry"));
    var ops = [];
    var seen = {};
    var changed = false;
    rows.forEach(function (row) {
      var ref = row.dataset.ref || "";
      var cfg = readInstRow(row);
      if (row.dataset.new === "1" || !ref) {
        ref = Focus.MyWorkoutsModels.uid();
        row.dataset.ref = ref; row.dataset.new = "";
        ops.push({ op: "add-instance-item", payload: { itemId: itemId, entry: Object.assign({ refId: ref, order: 0 }, cfg) }, target: "instance:" + itemId + ":" + ref });
        changed = true;
      } else {
        var orig = base[ref];
        if (!orig) return;
        if (cfg.exerciseId !== orig.exerciseId) {
          ops.push({ op: "replace-instance-item", payload: { itemId: itemId, refId: ref, newExerciseId: cfg.exerciseId }, target: "instance:" + itemId + ":" + ref });
          changed = true;
        }
        var diff = {};
        ["sets", "mode", "reps", "durationSec", "weight", "weightUnit"].forEach(function (k) {
          if (cfg[k] !== orig[k]) diff[k] = cfg[k];
        });
        if (Object.keys(diff).length) {
          ops.push({ op: "update-instance-item", payload: { itemId: itemId, refId: ref, patch: diff }, target: "instance:" + itemId + ":" + ref });
          changed = true;
        }
      }
      seen[ref] = true;
    });
    Object.keys(base).forEach(function (ref) {
      if (!seen[ref]) {
        ops.push({ op: "remove-instance-item", payload: { itemId: itemId, refId: ref }, target: "instance:" + itemId + ":" + ref });
        changed = true;
      }
    });
    var orderNow = it.instance.items.slice().sort(function (a, b) { return a.order - b.order; }).map(function (e) { return e.refId; }).join(",");
    var orderNew = rows.map(function (r) { return r.dataset.ref; }).join(",");
    if (orderNow !== orderNew) {
      rows.forEach(function (row, i) {
        ops.push({ op: "move-instance-item", payload: { itemId: itemId, refId: row.dataset.ref, toIndex: i }, target: "item:" + itemId });
      });
      changed = true;
    }
    if (!changed) { ctl.close(); Focus.UI.toast("No changes"); return; }
    var seq = Promise.resolve(true);
    ops.forEach(function (o) {
      seq = seq.then(function (go) {
        if (!go) return false;
        return MW().saveDayMutation(planId, dayIndex, { op: o.op, payload: o.payload, target: o.target }, permanent).then(function (res) {
          if (!res.ok) { err.textContent = res.message; err.hidden = false; return false; }
          return true;
        });
      });
    });
    seq.then(function (go) {
      if (!go) return;
      ctl.close();
      Focus.UI.toast(permanent ? "Plan copy updated" : "Customized for this week only");
    });
  }

  /* ---------------- Exercises tab (Stage 2: full library) ---------------- */

  function exercisesHTML() {
    var facets = MW().muscleFacets();
    var search = state.mwExSearch || "";
    var sort = state.mwExSort === "za" ? "za" : "az";
    var muscle = state.mwExMuscle || "";
    var showArch = state.mwExArchived === true;
    var showFav = state.mwExFavorites === true;
    var muscleOpts = ["<option value=\"\">All muscles</option>"]
      .concat(facets.muscles.map(function (m) {
        return "<option value=\"" + esc(m) + "\"" + (muscle === m ? " selected" : "") + ">" + esc(m) + " (" + facets.counts[m] + ")</option>";
      }))
      .concat(["<option value=\"__none__\"" + (muscle === "__none__" ? " selected" : "") + ">Uncategorized (" + facets.uncategorized + ")</option>"])
      .join("");
    return "\n      <div class=\"mw-toolbar\">\n        <input class=\"input search\" id=\"mwExSearch\" type=\"search\" placeholder=\"Search exercises…\" value=\"" + esc(search) + "\" aria-label=\"Search exercises\">\n        <select class=\"select\" id=\"mwExSort\" aria-label=\"Sort exercises\">\n          <option value=\"az\"" + (sort === "az" ? " selected" : "") + ">A–Z</option>\n          <option value=\"za\"" + (sort === "za" ? " selected" : "") + ">Z–A</option>\n        </select>\n        <select class=\"select\" id=\"mwExMuscle\" aria-label=\"Filter by muscle\">" + muscleOpts + "</select>\n        <button class=\"btn btn-primary\" data-action=\"mw-ex-create\">" + icon("plus") + " New exercise</button>\n      </div>\n      <div class=\"mw-filter-checks\"><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwExArchived\"" + (showArch ? " checked" : "") + "> Show archived</label><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwExFavorites\"" + (showFav ? " checked" : "") + "> Show favorites</label></div>\n      <div class=\"mw-list mw-ex-groups\" id=\"mwExList\">" + exerciseRowsHTML() + "</div>";
  }

  function primaryMuscle(e) {
    var m = e && e.muscles && e.muscles.length ? String(e.muscles[0]).trim() : "";
    return m || "Uncategorized";
  }

  function exerciseRowHTML(e, openMap) {
    var use = MW().exerciseUsage(e.id);
    var refs = use.groups.length + use.plans.length;
    var open = !!(openMap && openMap[e.id] === true);
    var detailsId = "mwExDetails-" + esc(e.id);
    return "<div class=\"card mw-row mw-ex-card" + (e.archived ? " is-archived" : "") + (open ? " is-open" : "") + "\" data-ex-id=\"" + esc(e.id) + "\">" +
      "<div class=\"mw-row-main mw-ex-head\" data-action=\"mw-ex-toggle\" data-id=\"" + esc(e.id) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div><b>" + esc(e.name) + "</b>" +
      (e.archived ? " <span class=\"badge mw-arch-badge\">Archived</span>" : "") +
      "<p class=\"desc\">" + exerciseMetaHTML(e) + (refs ? " · used in " + refs + " place" + (refs === 1 ? "" : "s") : "") + "</p></div>" +
      "<div class=\"mw-row-actions\">" +
      "<button class=\"mini-btn mw-fav-btn" + (e.favorite ? " is-fav" : "") + "\" data-action=\"mw-ex-favorite\" data-id=\"" + esc(e.id) + "\" title=\"" + (e.favorite ? "Remove from favorites" : "Add to favorites") + "\" aria-label=\"" + (e.favorite ? "Remove from favorites" : "Add to favorites") + "\" aria-pressed=\"" + (e.favorite ? "true" : "false") + "\">" + icon("star") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-ex-edit\" data-id=\"" + esc(e.id) + "\" title=\"Edit\">" + icon("pencil") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-ex-archive\" data-id=\"" + esc(e.id) + "\" title=\"" + (e.archived ? "Unarchive" : "Archive") + "\">" + (e.archived ? "↩" : "📦") + "</button>" +
      "<button class=\"mini-btn danger\" data-action=\"mw-ex-delete\" data-id=\"" + esc(e.id) + "\" title=\"Delete\">" + icon("trash") + "</button>" +
      icon("chevron", "mw-ex-chev") +
      "</div></div>" +
      "<div class=\"mw-ex-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"><div class=\"mw-ex-details-inner\">" + exerciseDetailsHTML(e, use) + "</div></div>" +
      "</div>";
  }

  function exerciseDetailsHTML(e, use) {
    var refs = MW().describeUsage(use);
    var out = "<p class=\"mw-gr-detail-meta\">" + (refs.length ? "Used in " + esc(refs.join(" · ")) : "Not used in any group or plan yet.") + "</p>";
    out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Description</h4>" +
      (e.description ? "<p class=\"mw-gr-notes\">" + richText(e.description) + "</p>" : "<p class=\"mw-gr-notes mw-empty-note\">No description yet — edit the exercise to add one.</p>") + "</section>";
    if (e.instructions) {
      out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Instructions</h4><p class=\"mw-gr-notes\">" + richText(e.instructions) + "</p></section>";
    }
    if (e.notes) {
      out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Personal notes</h4><p class=\"mw-gr-notes\">" + richText(e.notes) + "</p></section>";
    }
    if (e.videoUrl) {
      out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Video</h4><div class=\"mw-video-cell\">" +
        "<a href=\"" + esc(e.videoUrl) + "\" target=\"_blank\" rel=\"noopener\" class=\"mw-video-link\">" + esc(e.videoUrl) + "</a>" +
        " <button type=\"button\" class=\"mini-btn\" data-action=\"mw-ex-copy-video\" data-id=\"" + esc(e.id) + "\" title=\"Copy video link\">Copy</button></div></section>";
    }
    return out;
  }

  function exerciseRowsHTML() {
    var opts = { sort: state.mwExSort === "za" ? "za" : "az" };
    if (state.mwExMuscle === "__none__") opts.uncategorized = true;
    else if (state.mwExMuscle) opts.muscle = state.mwExMuscle;
    if (state.mwExArchived === true) opts.includeArchived = true;
    if (state.mwExFavorites === true) opts.favorites = true;
    var list = MW().searchExercises(state.mwExSearch || "", opts);
    if (!list.length) {
      return "<div class=\"empty-state card\"><h3>No matches</h3><p>No exercises match this search. Clear the filters or create a new exercise.</p></div>";
    }
    var openMap = state.mwExOpen || {};
    var groups = {};
    list.forEach(function (e) {
      var category = primaryMuscle(e);
      if (!groups[category]) groups[category] = [];
      groups[category].push(e);
    });
    var categories = Object.keys(groups).sort(function (a, b) {
      if (a === "Uncategorized") return 1;
      if (b === "Uncategorized") return -1;
      return a.localeCompare(b);
    });
    return categories.map(function (category) {
      var rows = groups[category];
      return "<section class=\"mw-ex-group\" data-category=\"" + esc(category) + "\">" +
        "<h3 class=\"mw-ex-group-title\">" + esc(category) + " <span class=\"mw-ex-group-count\">" + rows.length + "</span></h3>" +
        "<div class=\"mw-list\">" + rows.map(function (e) { return exerciseRowHTML(e, openMap); }).join("") + "</div></section>";
    }).join("");
  }

  function exerciseMetaHTML(e) {
    var bits = [];
    bits.push((e.muscles || []).length ? esc(e.muscles.join(", ")) : "Uncategorized");
    if (e.difficulty != null) bits.push("difficulty " + e.difficulty + "/5");
    if (e.equipment) bits.push(esc(e.equipment));
    return bits.join(" · ");
  }

  /** Re-render only the exercise list (keeps search focus while typing). */
  function refreshExList() {
    var el = document.getElementById("mwExList");
    if (el) el.innerHTML = exerciseRowsHTML();
  }

  function muscleCheckboxesHTML(selected, opts) {
    opts = opts || {};
    var sel = {};
    (selected || []).forEach(function (m) { sel[m] = true; });
    var sugg = Focus.MyWorkoutsModels.MUSCLE_SUGGESTIONS.slice();
    if (opts.includeMixed) sugg.push("Mixed");
    sugg.sort(function (a, b) { return a.localeCompare(b); });
    var extra = (selected || []).filter(function (m) { return sugg.indexOf(m) === -1; });
    var customId = opts.customId || "mwExMusclesCustom";
    return "<div class=\"mw-checkgrid\">" + sugg.map(function (m) {
      return "<label class=\"mw-check\"><input type=\"checkbox\" name=\"muscles\" value=\"" + esc(m) + "\"" + (sel[m] ? " checked" : "") + "> " + esc(m) + "</label>";
    }).join("") + "</div>" +
      "<input class=\"input\" id=\"" + esc(customId) + "\" type=\"text\" placeholder=\"" + esc(opts.placeholder || "Other muscles, comma-separated") + "\" value=\"" + esc(extra.join(", ")) + "\">";
  }

  function readMusclesFromForm(f, customId) {
    var muscles = Array.from(f.querySelectorAll('input[name="muscles"]:checked')).map(function (c) { return c.value; });
    var customInput = f.querySelector("#" + (customId || "mwExMusclesCustom"));
    var custom = customInput ? customInput.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : [];
    custom.forEach(function (m) { if (muscles.indexOf(m) === -1) muscles.push(m); });
    return muscles;
  }

  function optField(title, bodyHTML, isOpen) {
    return "<details class=\"mw-coll mw-form-coll\"" + (isOpen ? " open" : "") + "><summary><span>" + title + "</span><span class=\"mw-plus\" aria-hidden=\"true\"></span></summary><div class=\"mw-coll-body\">" + bodyHTML + "</div></details>";
  }

  function diffRangeHTML(inputId, current) {
    var n = Number(current) || 0;
    if (n < 0 || n > 5) n = 0;
    var label = n === 0 ? "Not set" : n + " / 5";
    return "<div class=\"mw-range-row\"><input class=\"mw-range\" type=\"range\" id=\"" + inputId + "\" min=\"0\" max=\"5\" step=\"1\" value=\"" + n + "\" aria-label=\"Difficulty\"><span class=\"mw-range-val\" id=\"" + inputId + "Val\">" + label + "</span></div>";
  }
  function wireDiffRange(root, inputId) {
    var r = root.querySelector("#" + inputId);
    if (!r) return;
    r.addEventListener("input", function () {
      var n = Number(r.value) || 0;
      var v = root.querySelector("#" + inputId + "Val");
      if (v) v.textContent = n === 0 ? "Not set" : n + " / 5";
    });
  }
  function rangeOrEmpty(form, inputId) {
    var r = form.querySelector("#" + inputId);
    if (!r || r.value === "0" || r.value === "") return "";
    return r.value;
  }

  function exerciseFormHTML(values) {
    values = values || {};
    return "\n      <div class=\"mw-modal-title-row\"><h2>" + (values.id ? "Edit exercise" : "New exercise") + "</h2><button type=\"button\" class=\"info-btn\" data-rt-help aria-label=\"How to format notes\" title=\"Text formatting\">" + ICONS.info + "</button></div>\n      <p class=\"modal-sub\">" + (values.id ? "References across groups and plans pick up the new details automatically." : "Only the name is required — everything else is optional.") + "</p>\n      <form id=\"mwExForm\">\n        <div class=\"field\"><label for=\"mwExName\">Name *</label>\n          <input class=\"input\" id=\"mwExName\" name=\"name\" type=\"text\" maxlength=\"120\" required value=\"" + esc(values.name || "") + "\" placeholder=\"e.g. Pull Ups\"></div>\n        " + optField("Target muscle groups <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\">" + muscleCheckboxesHTML(values.muscles) + "</div>", (values.muscles || []).length) + "\n        <div class=\"field\"><label for=\"mwExDifficulty\">Difficulty <span class=\"mw-opt\">(optional)</span></label>\n            " + diffRangeHTML("mwExDifficulty", values.difficulty) + "</div>\n        " + optField("Equipment <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\"><label for=\"mwExEquipment\">Equipment</label>\n            <input class=\"input\" id=\"mwExEquipment\" name=\"equipment\" type=\"text\" maxlength=\"200\" value=\"" + esc(values.equipment || "") + "\" placeholder=\"e.g. Pull-up bar\"></div>", values.equipment) + "\n        " + optField("Video link <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\"><label for=\"mwExVideo\">Video link</label>\n          <input class=\"input\" id=\"mwExVideo\" name=\"videoUrl\" type=\"url\" inputmode=\"url\" maxlength=\"2000\" value=\"" + esc(values.videoUrl || "") + "\" placeholder=\"https://youtube.com/watch?v=...\"></div>", values.videoUrl) + "\n\n        " + optField("Description <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\"><label for=\"mwExDesc\">Description</label>\n          <textarea class=\"textarea\" id=\"mwExDesc\" name=\"description\" rows=\"2\" maxlength=\"2000\" placeholder=\"Short explanation…\">" + esc(values.description || "") + "</textarea></div>", values.description) + "\n        " + optField("Instructions <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\"><label for=\"mwExInstr\">Instructions</label>\n          <textarea class=\"textarea\" id=\"mwExInstr\" name=\"instructions\" rows=\"3\" maxlength=\"5000\" placeholder=\"How to perform it…\">" + esc(values.instructions || "") + "</textarea></div>", values.instructions) + "\n        " + optField("Personal notes <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\"><label for=\"mwExNotes\">Personal notes</label>\n          <textarea class=\"textarea\" id=\"mwExNotes\" name=\"notes\" rows=\"2\" maxlength=\"5000\" placeholder=\"Anything only you need to remember…\">" + esc(values.notes || "") + "</textarea></div>", values.notes) + "\n        <p class=\"form-error\" id=\"mwExError\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + (values.id ? "Save changes" : "Create exercise") + "</button>\n        </div>\n      </form>";
  }

  function readExerciseForm(f) {
    var muscles = readMusclesFromForm(f, "mwExMusclesCustom");
    return {
      name: f.querySelector("#mwExName").value,
      description: f.querySelector("#mwExDesc").value,
      muscles: muscles,
      difficulty: rangeOrEmpty(f, "mwExDifficulty"),
      equipment: f.querySelector("#mwExEquipment").value,
      videoUrl: (f.querySelector("#mwExVideo") || {}).value || "",
      instructions: f.querySelector("#mwExInstr").value,
      notes: f.querySelector("#mwExNotes").value
    };
  }

  function openExerciseForm(values) {
    Focus.UI.openModal(exerciseFormHTML(values || {}), {
      onOpen: function (m) {
        wireDiffRange(m, "mwExDifficulty");
        wireRichText(m, { toolbar: false });
        var help = m.querySelector("[data-rt-help]");
        if (help) help.addEventListener("click", function (e) {
          e.stopPropagation();
          if (Focus.UI.openInfoPop) Focus.UI.openInfoPop(help, RICH_TEXT_HELP_HTML);
        });
      },
      onClose: function () {
        if (Focus.UI.closeInfoPopover) Focus.UI.closeInfoPopover();
      },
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


  function toggleExerciseFavorite(id) {
    var ex = MW().getExercise(id);
    if (!ex) return Promise.resolve(null);
    return MW().setExerciseFavorite(id, !ex.favorite).then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return res; }
      Focus.UI.toast(res.exercise.favorite ? "Added to favorites ★" : "Removed from favorites");
      return res;
    });
  }

  function copyExerciseVideo(id) {
    var ex = MW().getExercise(id);
    if (!ex || !ex.videoUrl) { Focus.UI.toast("No video link saved.", "warn"); return; }
    var done = function () { Focus.UI.toast("Video link copied"); };
    var fail = function () { Focus.UI.toast("Copy failed \u2014 select the link manually.", "warn"); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ex.videoUrl).then(done, fail);
      } else {
        var ta = document.createElement("textarea");
        ta.value = ex.videoUrl;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy") ? done() : fail(); } catch (e) { fail(); }
        document.body.removeChild(ta);
      }
    } catch (e) { fail(); }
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

  /* ---------------- Workout Groups tab (Stage 3: reusable groups) ---------------- */

  function groupsHTML() {
    var search = state.mwGrSearch || "";
    var showArch = state.mwGrArchived === true;
    var showFav = state.mwGrFavorites === true;
    return "\n      <div class=\"mw-toolbar\">\n        <input class=\"input search\" id=\"mwGrSearch\" type=\"search\" placeholder=\"Search groups…\" value=\"" + esc(search) + "\" aria-label=\"Search groups\">\n        <button class=\"btn btn-primary\" data-action=\"mw-gr-create\">" + icon("plus") + " New group</button>\n      </div>\n      <div class=\"mw-filter-checks\"><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwGrArchived\"" + (showArch ? " checked" : "") + "> Show archived</label><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwGrFavorites\"" + (showFav ? " checked" : "") + "> Show favorites</label></div>\n      <div class=\"mw-list mw-ex-groups\" id=\"mwGrList\">" + groupRowsHTML() + "</div>";
  }

  function primaryGroupMuscle(g) {
    var m = g && g.muscles && g.muscles.length ? String(g.muscles[0]).trim() : "";
    return m || "Uncategorized";
  }

  function groupRowHTML(g, openMap) {
    var use = MW().groupUsage(g.id);
    var items = (g.items || []).slice().sort(function (a, b) { return a.order - b.order; });
    var open = openMap[g.id] === true;
    var detailsId = "mwGrDetails-" + esc(g.id);
    return "<div class=\"card mw-row mw-gr-card" + (g.archived ? " is-archived" : "") + (open ? " is-open" : "") + "\" data-gr-id=\"" + esc(g.id) + "\">" +
      "<div class=\"mw-row-main mw-gr-head\" data-action=\"mw-gr-toggle\" data-id=\"" + esc(g.id) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div><b>" + esc(g.name) + "</b>" +
      (g.archived ? " <span class=\"badge mw-arch-badge\">Archived</span>" : "") +
      "<p class=\"desc\">" + groupMetaHTML(g) + "</p></div>" +
      "<div class=\"mw-row-actions\">" +
      "<button class=\"mini-btn mw-fav-btn" + (g.favorite ? " is-fav" : "") + "\" data-action=\"mw-gr-favorite\" data-id=\"" + esc(g.id) + "\" title=\"" + (g.favorite ? "Remove from favorites" : "Add to favorites") + "\" aria-label=\"" + (g.favorite ? "Remove from favorites" : "Add to favorites") + "\" aria-pressed=\"" + (g.favorite ? "true" : "false") + "\">" + icon("star") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-gr-open\" data-id=\"" + esc(g.id) + "\" title=\"Open editor\">" + icon("pencil") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-gr-archive\" data-id=\"" + esc(g.id) + "\" title=\"" + (g.archived ? "Unarchive" : "Archive") + "\">" + (g.archived ? "↩" : "📦") + "</button>" +
      "<button class=\"mini-btn danger\" data-action=\"mw-gr-delete\" data-id=\"" + esc(g.id) + "\" title=\"Delete\">" + icon("trash") + "</button>" +
      icon("chevron", "mw-gr-chev") +
      "</div></div>" +
      "<div class=\"mw-gr-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"><div class=\"mw-gr-details-inner\">" + groupDetailsHTML(g, items, use) + "</div></div>" +
      "</div>";
  }

  function groupRowsHTML() {
    var q = (state.mwGrSearch || "").trim().toLowerCase();
    var list = MW().groups(state.mwGrArchived === true);
    if (state.mwGrFavorites === true) list = list.filter(function (g) { return g.favorite === true; });
    if (q) list = list.filter(function (g) { return g.name.toLowerCase().indexOf(q) !== -1; });
    list = list.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!list.length) {
      return "<div class=\"empty-state card\"><h3>No matches</h3><p>No groups match this search. Clear it or create a new group.</p></div>";
    }
    var openMap = state.mwGrOpen || {};
    var grouped = {};
    list.forEach(function (g) {
      var category = primaryGroupMuscle(g);
      if (!grouped[category]) grouped[category] = [];
      grouped[category].push(g);
    });
    var categories = Object.keys(grouped).sort(function (a, b) {
      if (a === "Uncategorized") return 1;
      if (b === "Uncategorized") return -1;
      return a.localeCompare(b);
    });
    return categories.map(function (category) {
      var rows = grouped[category];
      return "<section class=\"mw-ex-group mw-gr-group\" data-category=\"" + esc(category) + "\">" +
        "<h3 class=\"mw-ex-group-title\">" + esc(category) + " <span class=\"mw-ex-group-count\">" + rows.length + "</span></h3>" +
        "<div class=\"mw-list\">" + rows.map(function (g) { return groupRowHTML(g, openMap); }).join("") + "</div></section>";
    }).join("");
  }

  function groupMetaHTML(g) {
    var bits = [(g.items || []).length + " exercise" + ((g.items || []).length === 1 ? "" : "s")];
    if ((g.muscles || []).length) bits.push(esc(g.muscles.join(", ")));
    return bits.join(" · ");
  }

  function groupItemConfigHTML(it) {
    var parts = [];
    if (it.sets != null) parts.push("<span class=\"mw-gr-step-val\">" + esc(String(it.sets) + " sets") + "</span>");
    if (it.mode === "reps" && it.reps != null) {
      parts.push("<span class=\"mw-gr-step-reps\">× " + esc(String(it.reps)) + " reps</span>");
    } else if (it.mode === "duration" && it.durationSec != null) {
      parts.push("<span class=\"mw-gr-step-val\">× " + esc(Focus.MyWorkoutsModels.formatDuration(it.durationSec)) + "</span>");
    }
    if (it.weight != null) {
      var w = Math.round(Number(it.weight) * 100) / 100;
      parts.push("<span class=\"mw-gr-step-val\">" + esc(String(w) + " " + (it.weightUnit || "kg")) + "</span>");
    }
    return parts.length ? parts.join(" · ") : "Not configured";
  }

  function groupDetailsHTML(g, items, use) {
    var meta = [];
    if (g.difficulty != null) meta.push("Difficulty " + g.difficulty + "/5");
    if (use && use.plans.length) meta.push("Used in " + use.plans.length + " plan" + (use.plans.length === 1 ? "" : "s"));
    var out = "";
    if (meta.length) out += "<p class=\"mw-gr-detail-meta\">" + esc(meta.join(" · ")) + "</p>";
    if (g.description) {
      out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Notes</h4><p class=\"mw-gr-notes\">" + richText(g.description) + "</p></section>";
    }
    if (items.length) {
      out += "<section class=\"mw-gr-detail-section\"><h4 class=\"mw-gr-detail-title\">Exercises · in order</h4><ol class=\"mw-gr-steps\">";
      items.forEach(function (it, idx) {
        var ex = MW().getExercise(it.exerciseId);
        var name = ex ? ex.name : "Missing exercise";
        var cfg = groupItemConfigHTML(it);
        out += "<li class=\"mw-gr-step\">" +
          "<div class=\"mw-gr-step-head\"><span class=\"mw-gr-step-num\">" + (idx + 1) + "</span><span class=\"mw-gr-step-name\">" + esc(name) + "</span><span class=\"mw-gr-step-config\">" + cfg + "</span></div>" +
          (it.notes ? "<p class=\"mw-gr-step-note\"><b>Note:</b> " + richText(it.notes) + "</p>" : "") +
          (ex && ex.description ? "<p class=\"mw-gr-step-desc\">" + richText(ex.description) + "</p>" : "") +
          (ex && ex.instructions ? "<p class=\"mw-gr-step-how\"><b>How:</b> " + richText(ex.instructions) + "</p>" : "") +
          "</li>";
      });
      out += "</ol></section>";
    }
    return out;
  }

  function motionEnabled() {
    if (document.documentElement.classList.contains("no-anim")) return false;
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    } catch (e) {}
    return true;
  }

  function animateCardDetails(details, open, current) {
    if (!details) return;
    var token = (details._mwAnim || 0) + 1;
    details._mwAnim = token;
    if (details._mwAnimEnd) {
      details.removeEventListener("transitionend", details._mwAnimEnd);
      details._mwAnimEnd = null;
    }
    if (!motionEnabled()) {
      details.style.maxHeight = "";
      return;
    }
    if (open) {
      details.style.maxHeight = current + "px";
      void details.offsetHeight;
      var inner = details.querySelector(".mw-gr-details-inner, .mw-ex-details-inner, .mw-day-details-inner, .mw-day-group-details-inner");
      var target = (inner ? inner.scrollHeight : 0) + 13;
      details.style.maxHeight = target + "px";
    } else {
      details.style.maxHeight = current + "px";
      void details.offsetHeight;
      details.style.maxHeight = "0px";
    }
    var finish = function () {
      if (details._mwAnim !== token) return;
      details.style.maxHeight = "";
    };
    var onEnd = function (e) {
      if (e.target !== details || e.propertyName !== "max-height") return;
      details.removeEventListener("transitionend", onEnd);
      if (details._mwAnimEnd === onEnd) details._mwAnimEnd = null;
      finish();
    };
    details._mwAnimEnd = onEnd;
    details.addEventListener("transitionend", onEnd);
    setTimeout(function () {
      if (details._mwAnim !== token) return;
      if (details._mwAnimEnd === onEnd) {
        details.removeEventListener("transitionend", onEnd);
        details._mwAnimEnd = null;
      }
      finish();
    }, 360);
  }

  function toggleGroupDetails(id) {
    if (!id) return;
    state.mwGrOpen = state.mwGrOpen || {};
    var open = !state.mwGrOpen[id];
    state.mwGrOpen[id] = open;
    var cards = document.querySelectorAll(".mw-gr-card");
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].dataset.grId !== id) continue;
      var head = cards[i].querySelector(".mw-gr-head");
      var details = cards[i].querySelector(".mw-gr-details");
      var current = details ? details.getBoundingClientRect().height : 0;
      cards[i].classList.toggle("is-open", open);
      if (head) head.setAttribute("aria-expanded", String(open));
      if (details) details.setAttribute("aria-hidden", String(!open));
      animateCardDetails(details, open, current);
      return;
    }
    refreshGrList();
  }

  function toggleDayDetails(key) {
    if (!key) return;
    state.mwDayOpen = state.mwDayOpen || {};
    var cards = document.querySelectorAll(".mw-day");
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].dataset.dayKey !== key) continue;
      var open = !cards[i].classList.contains("is-open");
      state.mwDayOpen[key] = open;
      var head = cards[i].querySelector(".mw-day-head");
      var details = cards[i].querySelector(".mw-day-details");
      var current = details ? details.getBoundingClientRect().height : 0;
      cards[i].classList.toggle("is-open", open);
      if (head) head.setAttribute("aria-expanded", String(open));
      if (details) details.setAttribute("aria-hidden", String(!open));
      animateCardDetails(details, open, current);
      return;
    }
  }

  function toggleDayGroupDetails(key) {
    if (!key) return;
    state.mwDayGroupOpen = state.mwDayGroupOpen || {};
    var cards = document.querySelectorAll(".mw-day-group-card");
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].dataset.groupKey !== key) continue;
      var open = !cards[i].classList.contains("is-open");
      state.mwDayGroupOpen[key] = open;
      var head = cards[i].querySelector(".mw-day-group-head");
      var details = cards[i].querySelector(".mw-day-group-details");
      var current = details ? details.getBoundingClientRect().height : 0;
      cards[i].classList.toggle("is-open", open);
      if (head) head.setAttribute("aria-expanded", String(open));
      if (details) details.setAttribute("aria-hidden", String(!open));
      animateCardDetails(details, open, current);
      return;
    }
  }

  function toggleExerciseDetails(id) {
    if (!id) return;
    state.mwExOpen = state.mwExOpen || {};
    var open = !state.mwExOpen[id];
    state.mwExOpen[id] = open;
    var cards = document.querySelectorAll(".mw-ex-card");
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].dataset.exId !== id) continue;
      var head = cards[i].querySelector(".mw-ex-head");
      var details = cards[i].querySelector(".mw-ex-details");
      var current = details ? details.getBoundingClientRect().height : 0;
      cards[i].classList.toggle("is-open", open);
      if (head) head.setAttribute("aria-expanded", String(open));
      if (details) details.setAttribute("aria-hidden", String(!open));
      animateCardDetails(details, open, current);
      return;
    }
    refreshExList();
  }

  function refreshGrList() {
    var el = document.getElementById("mwGrList");
    if (el) el.innerHTML = groupRowsHTML();
  }

  /* Group editor modal: fields + ordered, configurable exercise rows. */
  var editingGroupId = null;

  function groupEditorHTML(group) {
    var g = group || { name: "", description: "", muscles: [], difficulty: null, items: [] };
    var items = (g.items || []).slice().sort(function (a, b) { return a.order - b.order; });
    return "\n      <h2>" + (g.id ? "Edit group" : "New group") + "</h2>\n      <p class=\"modal-sub\">Groups reuse library exercises. Sets, reps, duration, weight and notes set here belong to the group — not to the exercise.</p>\n      <form id=\"mwGrForm\">\n        <div class=\"field\"><label for=\"mwGrName\">Group name *</label>\n          <input class=\"input\" id=\"mwGrName\" name=\"name\" type=\"text\" maxlength=\"120\" required value=\"" + esc(g.name || "") + "\" placeholder=\"e.g. Back A\"></div>\n        " + optField("Target muscle groups <span class=\"mw-opt\">(optional)</span>", "<div class=\"field\">" + muscleCheckboxesHTML(g.muscles, { includeMixed: true, customId: "mwGrMusclesCustom", placeholder: "Other muscles, comma-separated" }) + "<p class=\"mw-hint\">Choose Mixed when the group targets several muscle groups.</p></div>", (g.muscles || []).length) + "\n        <div class=\"field\"><label for=\"mwGrDifficulty\">Difficulty <span class=\"mw-opt\">(optional)</span></label>\n            " + diffRangeHTML("mwGrDifficulty", g.difficulty) + "</div>\n        <div class=\"field\"><label for=\"mwGrDesc\">Description <span class=\"mw-opt\">(optional)</span></label>\n          <textarea class=\"textarea\" id=\"mwGrDesc\" rows=\"2\" maxlength=\"2000\" placeholder=\"What is this group for…\">" + esc(g.description || "") + "</textarea></div>\n        <div class=\"field mw-gr-section mw-gr-add-section\"><label for=\"mwGrAddSearch\">Exercises to add</label>\n          <div class=\"mw-exbox mw-gr-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwGrAddSearch\" type=\"search\" placeholder=\"Search the exercise library…\" aria-label=\"Search exercises to add\">\n            <div id=\"mwGrAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-gr-sel-section\"><label>Selected exercises <span class=\"mw-gr-selcount\" id=\"mwGrSelCount\">" + items.length + "</span></label>\n          <div class=\"mw-exbox mw-gr-selbox\">\n            <div id=\"mwGrEntries\" class=\"mw-exentries\">" + items.map(entryRowHTML).join("") + "</div>\n            <p class=\"mw-hint\" id=\"mwGrEmptyHint\"" + (items.length ? " hidden" : "") + ">No exercises yet — add at least one to complete the group. Missing an exercise? <button type=\"button\" class=\"linkbtn\" data-action=\"mw-goto-exercises\">Create it in Exercises</button>.</p>\n          </div>\n        </div>\n        <p class=\"form-error\" id=\"mwGrError\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + (g.id ? "Save group" : "Create group") + "</button>\n        </div>\n      </form>";
  }

  /** Sync a group-editor row's measurement radios and shared number field. */
  function syncGroupModeRow(row, mode) {
    if (!row) return;
    var valid = mode === "reps" || mode === "duration" ? mode : "";
    row.dataset.grMode = valid;
    Array.prototype.forEach.call(row.querySelectorAll('input[data-f="mode"]'), function (radio) {
      radio.checked = radio.value === valid;
    });
    var field = row.querySelector("[data-gr-measure]");
    if (field) field.hidden = !valid;
    var label = row.querySelector("[data-gr-measure-label]");
    if (label) label.textContent = valid === "duration" ? "Seconds" : "Reps";
    var input = row.querySelector('[data-f="measure"]');
    if (input) input.placeholder = valid === "duration" ? "e.g. 60" : "e.g. 8";
  }

  /** Sync a group-editor row's Weight checkbox and its weight + unit field. */
  function syncGroupWeightRow(row, on) {
    if (!row) return;
    var box = row.querySelector("[data-gr-weight-box]");
    if (box) box.hidden = !on;
    var check = row.querySelector('[data-f="weightOn"]');
    if (check) check.checked = !!on;
  }

  function entryRowHTML(it) {
    var ex = MW().getExercise(it.exerciseId);
    var name = ex ? ex.name : "Missing exercise";
    var mode = it.mode === "reps" || it.mode === "duration" ? it.mode : "";
    var measure = mode === "reps" ? it.reps : (mode === "duration" ? it.durationSec : null);
    var hasWeight = it.weight != null;
    var note = it.notes || "";
    var hasNote = !!String(note).trim();
    var radioName = "mwGrMode-" + esc(it.exerciseId);
    var measureLabel = mode === "duration" ? "Seconds" : "Reps";
    var measurePlaceholder = mode === "duration" ? "e.g. 60" : "e.g. 8";
    return "<div class=\"mw-entry\" data-exid=\"" + esc(it.exerciseId) + "\" data-gr-mode=\"" + mode + "\">" +
      "<div class=\"mw-entry-main\">" +
      "<b>" + esc(name) + "</b>" +
      "<div class=\"mw-entry-grid mw-gr-grid\">" +
      "<label class=\"mw-entry-field mw-gr-sets\"><span class=\"mw-gr-label\">Sets</span><input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"—\" value=\"" + (it.sets == null ? "" : it.sets) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-mode\"><span class=\"mw-gr-label\">Mode</span>" +
      "<div class=\"mw-radio-row\" role=\"radiogroup\" aria-label=\"Mode for " + esc(name) + "\">" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"reps\"" + (mode === "reps" ? " checked" : "") + "><span>Reps</span></label>" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"duration\"" + (mode === "duration" ? " checked" : "") + "><span>Duration</span></label>" +
      "</div></div>" +
      "<label class=\"mw-entry-field mw-gr-measure\" data-gr-measure" + (mode ? "" : " hidden") + "><span class=\"mw-gr-label\" data-gr-measure-label>" + measureLabel + "</span>" +
      "<input class=\"input input-sm\" data-f=\"measure\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"" + measurePlaceholder + "\" value=\"" + (measure == null ? "" : measure) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-weight\">" +
      "<label class=\"mw-check mw-gr-weight-check\"><span>Weight</span><input type=\"checkbox\" data-f=\"weightOn\"" + (hasWeight ? " checked" : "") + "></label>" +
      "<div class=\"input-with-unit mw-gr-weight-box\" data-gr-weight-box" + (hasWeight ? "" : " hidden") + ">" +
      "<input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0.1\" step=\"any\" placeholder=\"e.g. 60\" value=\"" + (it.weight == null ? "" : it.weight) + "\">" +
      "<select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"Weight unit\">" + weightUnitOpts(weightUnitDefault(it)) + "</select>" +
      "</div></div>" +
      "</div>" +
      "<textarea class=\"textarea input-sm mw-entry-note\" data-f=\"notes\" rows=\"2\" maxlength=\"1000\" placeholder=\"How to do this exercise…\" aria-label=\"Note for " + esc(name) + "\"" + (hasNote ? "" : " hidden") + ">" + esc(note) + "</textarea>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-move\" data-exid=\"" + esc(it.exerciseId) + "\" data-dir=\"-1\" title=\"Move up\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-move\" data-exid=\"" + esc(it.exerciseId) + "\" data-dir=\"1\" title=\"Move down\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn mw-note-btn" + (hasNote ? " is-active" : "") + "\" data-action=\"mw-gr-toggle-note\" aria-expanded=\"" + (hasNote ? "true" : "false") + "\" title=\"Notes\" aria-label=\"Notes for " + esc(name) + "\">📝</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-gr-remove-entry\" data-exid=\"" + esc(it.exerciseId) + "\" title=\"Remove\">" + icon("trash") + "</button>" +
      "</div></div></div>";
  }

  function toggleEntryNote(btn) {
    var row = btn ? btn.closest(".mw-entry") : null;
    var note = row ? row.querySelector('[data-f="notes"]') : null;
    if (!note) return;
    var show = note.hidden;
    note.hidden = !show;
    btn.setAttribute("aria-expanded", String(show));
    btn.classList.toggle("is-active", show || !!note.value.trim());
    if (show) note.focus();
  }

  function blankEntry(exerciseId) {
    return { exerciseId: exerciseId, sets: null, mode: null, reps: null, durationSec: null, weight: null, weightUnit: null, notes: "" };
  }

  function refreshGrSelectionMeta() {
    var entries = document.getElementById("mwGrEntries");
    var count = entries ? entries.querySelectorAll(".mw-entry").length : 0;
    var countEl = document.getElementById("mwGrSelCount");
    if (countEl) countEl.textContent = String(count);
    var hint = document.getElementById("mwGrEmptyHint");
    if (hint) hint.hidden = count > 0;
  }

  function refreshGrAddResults() {
    refreshGrSelectionMeta();
    var box = document.getElementById("mwGrAddResults");
    var search = document.getElementById("mwGrAddSearch");
    if (!box) return;
    var present = {};
    Array.from(document.querySelectorAll("#mwGrEntries .mw-entry")).forEach(function (r) { present[r.dataset.exid] = true; });
    var q = search ? search.value.trim().toLowerCase() : "";
    var cands = MW().exercises().filter(function (e) { return !present[e.id]; });
    if (q) cands = cands.filter(function (e) { return e.name.toLowerCase().indexOf(q) !== -1 || (e.muscles || []).some(function (m) { return String(m || '').toLowerCase().indexOf(q) !== -1; }); });
    box.innerHTML = cands.length ? cands.map(function (e) {
      return "<div class=\"mw-addrow-wrap\">" +
        "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-gr-add\" data-exid=\"" + esc(e.id) + "\"><b>" + esc(e.name) + "</b><span>" + (((e.muscles || []).length ? esc(e.muscles.join(", ")) : "Uncategorized")) + "</span><span class=\"mw-add\">+ Add</span></button>" +
        "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-view\" data-exid=\"" + esc(e.id) + "\" title=\"View description\" aria-label=\"View description of " + esc(e.name) + "\" aria-expanded=\"false\">" + icon("eye") + "</button>" +
        "<div class=\"mw-adddesc\" hidden>" + grAddDescHTML(e) + "</div></div>";
    }).join("") : "<p class=\"mw-hint\">" + (q ? "No matches — clear the search or create the exercise in Exercises first." : "All library exercises are already in this group.") + "</p>";
  }

  /** Read-only inline preview for the group-editor add list: description
   *  without leaving the editor (a modal would replace it and drop edits). */
  function grAddDescHTML(e) {
    var out = "";
    var meta = [];
    if ((e.muscles || []).length) meta.push(esc(e.muscles.join(", ")));
    if (e.difficulty != null) meta.push("difficulty " + e.difficulty + "/5");
    if (e.equipment) meta.push(esc(e.equipment));
    if (meta.length) out += "<p>" + meta.join(" · ") + "</p>";
    if (e.description) out += "<p>" + richText(e.description) + "</p>";
    if (e.instructions) out += "<p><b>How:</b> " + richText(e.instructions) + "</p>";
    if (!out) out = "<p>No description yet — add one in Exercises.</p>";
    return out;
  }

  function toggleGrPreview(btn) {
    var wrap = btn ? btn.closest(".mw-addrow-wrap") : null;
    var desc = wrap ? wrap.querySelector(".mw-adddesc") : null;
    if (!desc) return;
    desc.hidden = !desc.hidden;
    btn.setAttribute("aria-expanded", String(!desc.hidden));
  }

  function openGroupEditor(id) {
    var g = id ? MW().getGroup(id) : null;
    if (id && !g) { Focus.UI.toast("This group no longer exists.", "warn"); return; }
    editingGroupId = id || null;
    Focus.UI.openModal(groupEditorHTML(g), {
      wide: true, // exercise rows (sets/mode/reps-or-seconds/weight+unit) need the room
      onOpen: function (m) {
        wireRichText(m);
        wireDiffRange(document, "mwGrDifficulty");
        refreshGrAddResults();
        var search = document.getElementById("mwGrAddSearch");
        if (search) search.addEventListener("input", refreshGrAddResults);
        var entries = document.getElementById("mwGrEntries");
        // Mode radios: one active at a time; clicking the active one clears it.
        entries.addEventListener("click", function (e) {
          var radio = e.target.closest ? e.target.closest('input[data-f="mode"]') : null;
          if (!radio) return;
          var row = radio.closest(".mw-entry");
          if (!row) return;
          var next = row.dataset.grMode === radio.value ? "" : radio.value;
          syncGroupModeRow(row, next);
        });
        entries.addEventListener("change", function (e) {
          if (!e.target.matches) return;
          var row = e.target.closest(".mw-entry");
          if (!row) return;
          if (e.target.matches('input[data-f="mode"]')) {
            if (e.target.checked) syncGroupModeRow(row, e.target.value);
          } else if (e.target.matches('input[data-f="weightOn"]')) {
            syncGroupWeightRow(row, e.target.checked);
          }
        });
        entries.addEventListener("input", function (e) {
          if (!e.target.matches('[data-f="notes"]')) return;
          var row = e.target.closest(".mw-entry");
          var btn = row && row.querySelector('[data-action="mw-gr-toggle-note"]');
          if (btn) btn.classList.toggle("is-active", !e.target.hidden && !!e.target.value.trim());
        });
      },
      onSubmit: function (f, ctl) {
        var err = f.querySelector("#mwGrError");
        var muscles = readMusclesFromForm(f, "mwGrMusclesCustom");
        var items = Array.from(f.querySelectorAll("#mwGrEntries .mw-entry")).map(function (row) {
          var val = function (k) {
            var input = row.querySelector('[data-f="' + k + '"]');
            return input ? input.value : "";
          };
          var mode = row.dataset.grMode === "reps" || row.dataset.grMode === "duration" ? row.dataset.grMode : null;
          var amount = val("measure");
          var weightOn = row.querySelector('[data-f="weightOn"]');
          var hasWeight = !!(weightOn && weightOn.checked);
          return {
            exerciseId: row.dataset.exid,
            sets: val("sets"), mode: mode,
            reps: mode === "reps" ? amount : "",
            durationSec: mode === "duration" ? amount : "",
            weight: hasWeight ? val("weight") : "",
            weightUnit: hasWeight ? val("weightUnit") : "",
            notes: val("notes")
          };
        });
        var payload = {
          name: f.querySelector("#mwGrName").value,
          description: f.querySelector("#mwGrDesc").value,
          muscles: muscles,
          difficulty: rangeOrEmpty(f, "mwGrDifficulty"),
          items: items
        };
        var done = function (res) {
          if (!res.ok) { err.textContent = res.message; err.hidden = false; return; }
          ctl.close();
          Focus.UI.toast(editingGroupId ? "Group updated" : "Group created 🗂️");
        };
        if (editingGroupId) MW().updateGroup(editingGroupId, payload).then(done);
        else MW().createGroup(payload).then(done);
      }
    });
  }

  function moveEntryRow(exerciseId, dir) {
    var entries = document.getElementById("mwGrEntries");
    if (!entries) return;
    var rows = Array.from(entries.querySelectorAll(".mw-entry"));
    var i = rows.findIndex(function (r) { return r.dataset.exid === exerciseId; });
    if (i === -1) return;
    var j = Math.max(0, Math.min(rows.length - 1, i + Number(dir)));
    if (i === j) return;
    entries.insertBefore(rows[i], j > i ? rows[j].nextSibling : rows[j]);
  }

  function deleteGroupFlow(id) {
    var g = MW().getGroup(id);
    if (!g) return;
    var use = MW().groupUsage(id);
    if (use.plans.length) {
      var names = {};
      use.plans.forEach(function (u) { names[u.planName] = true; });
      Focus.UI.openModal("\n        <h2>Can't delete “" + esc(g.name) + "”</h2>\n        <p class=\"modal-sub\">This group is still used in " + esc(Object.keys(names).join(" · ")) + ". The plan keeps its own customized copy, so deleting the group would leave those days pointing at nothing. Archive it instead.</p>\n        <div class=\"modal-actions\">\n          <button class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button class=\"btn btn-primary\" data-action=\"mw-gr-archive\" data-id=\"" + esc(g.id) + "\" data-from-modal=\"1\">📦 Archive instead</button>\n        </div>");
      return;
    }
    Focus.UI.confirmDialog({
      title: "Delete group?",
      message: "“" + g.name + "” will be permanently removed. The exercises stay in your library.",
      onConfirm: function () { MW().deleteGroup(id).then(function () { Focus.UI.toast("Group deleted"); }); }
    });
  }

  function toggleGroupFavorite(id) {
    var g = MW().getGroup(id);
    if (!g) return Promise.resolve(null);
    return MW().setGroupFavorite(id, !g.favorite).then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return res; }
      Focus.UI.toast(res.group.favorite ? "Added to favorites ★" : "Removed from favorites");
      return res;
    });
  }

  function archiveGroupFlow(id, fromModal) {
    var g = MW().getGroup(id);
    if (!g) return;
    MW().archiveGroup(id, !g.archived).then(function () {
      if (fromModal) Focus.UI.closeModal();
      Focus.UI.toast(g.archived ? "Group unarchived" : "Group archived 📦 — plans keep their copies");
    });
  }

  /* ---------------- Weekly plan templates (Stage 4: CRUD + default) ---------------- */

  function planFormHTML(values) {
    values = values || {};
    return "\n      <h2>" + (values.id ? "Edit weekly plan" : "New weekly plan") + "</h2>\n      <p class=\"modal-sub\">A reusable seven-day template — not a calendar assignment. You fill the days after creating it.</p>\n      <form id=\"mwPlanForm\">\n        <div class=\"field\"><label for=\"mwPlanName\">Plan name *</label>\n          <input class=\"input\" id=\"mwPlanName\" type=\"text\" maxlength=\"120\" required value=\"" + esc(values.name || "") + "\" placeholder=\"e.g. Typical Week\"></div>\n        <div class=\"field\"><label for=\"mwPlanDiff\">General difficulty <span class=\"mw-opt\">(optional)</span></label>\n          " + diffRangeHTML("mwPlanDiff", values.difficulty) + "</div>\n        <div class=\"field\"><label for=\"mwPlanDesc\">Description <span class=\"mw-opt\">(optional)</span></label>\n          <textarea class=\"textarea\" id=\"mwPlanDesc\" rows=\"2\" maxlength=\"2000\" placeholder=\"What is this week for…\">" + esc(values.description || "") + "</textarea></div>\n        <p class=\"form-error\" id=\"mwPlanError\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + (values.id ? "Save plan" : "Create plan") + "</button>\n        </div>\n      </form>";
  }

  function openPlanForm(values) {
    Focus.UI.openModal(planFormHTML(values || {}), {
      onOpen: function (m) { wireDiffRange(m, "mwPlanDiff"); wireRichText(m); },
      onSubmit: function (f, ctl) {
        var err = f.querySelector("#mwPlanError");
        var payload = {
          name: f.querySelector("#mwPlanName").value,
          description: f.querySelector("#mwPlanDesc").value,
          difficulty: rangeOrEmpty(f, "mwPlanDiff")
        };
        var done = function (res) {
          if (!res.ok) { err.textContent = res.message; err.hidden = false; return; }
          ctl.close();
          if (!values || !values.id) state.mwPlanId = res.plan.id;
          Focus.UI.toast(values && values.id ? "Plan updated" : (res.isDefault ? "Plan created — your default week" : "Plan created"));
        };
        if (values && values.id) MW().updatePlan(values.id, payload).then(done);
        else MW().createPlan(payload).then(done);
      }
    });
  }

  function deletePlanFlow(id) {
    var p = MW().getPlan(id);
    if (!p) return;
    var others = MW().plans().filter(function (x) { return x.id !== id; });
    var isDefault = MW().getDefaultPlanId() === id;
    if (isDefault && others.length) {
      var opts = others.map(function (o) { return "<option value=\"" + esc(o.id) + "\">" + esc(o.name) + "</option>"; }).join("");
      Focus.UI.openModal("\n        <h2>Delete default plan?</h2>\n        <p class=\"modal-sub\">“" + esc(p.name) + "” is your default week. Pick which plan becomes the default — its training content stays untouched, and this plan's temporary tweaks for the current week disappear with it.</p>\n        <form id=\"mwPlanDelForm\">\n          <div class=\"field\"><label for=\"mwPlanDelNext\">New default plan</label>\n            <select class=\"select\" id=\"mwPlanDelNext\">" + opts + "</select></div>\n          <p class=\"form-error\" id=\"mwPlanDelError\" hidden></p>\n          <div class=\"modal-actions\">\n            <button type=\"button\" class=\"btn btn-ghost\" data-close>Cancel</button>\n            <button type=\"submit\" class=\"btn btn-danger\">Delete & switch default</button>\n          </div>\n        </form>", {
        onSubmit: function (f, ctl) {
          var next = f.querySelector("#mwPlanDelNext").value;
          MW().deletePlan(id, { newDefaultId: next }).then(function (res) {
            if (!res.ok) { var e2 = f.querySelector("#mwPlanDelError"); e2.textContent = res.message; e2.hidden = false; return; }
            ctl.close();
            state.mwPlanId = next;
            Focus.UI.toast("Plan deleted — default moved");
          });
        }
      });
      return;
    }
    Focus.UI.confirmDialog({
      title: "Delete plan?",
      message: isDefault
        ? "“" + p.name + "” is your only plan. Deleting it clears the default; its current-week tweaks go with it. Groups and exercises stay in the library."
        : "“" + p.name + "” will be removed along with its current-week tweaks. Groups and exercises stay in the library.",
      danger: true,
      onConfirm: function () {
        MW().deletePlan(id).then(function () {
          if (state.mwPlanId === id) state.mwPlanId = null;
          Focus.UI.toast("Plan deleted");
        });
      }
    });
  }

  function duplicatePlanFlow(id) {
    var p = MW().getPlan(id);
    if (!p) return Promise.resolve(null);
    return MW().duplicatePlan(id, p.name + " (copy)").then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return; }
      state.mwPlanId = res.plan.id;
      Focus.UI.toast("Plan duplicated — the copy is not your default");
    });
  }

  Object.assign(Focus.UI, {
    renderMyWorkouts: renderMyWorkouts, mwCurrentTab: currentTab, mwCurrentPlan: currentPlan,
    refreshMwExList: refreshExList, refreshMwGrList: refreshGrList,
    mwOpenExerciseForm: openExerciseForm,
    mwDeleteExercise: deleteExerciseFlow, mwArchiveExercise: archiveExerciseFlow,
    mwToggleExerciseFavorite: toggleExerciseFavorite, mwToggleExerciseDetails: toggleExerciseDetails,
    mwCopyExerciseVideo: copyExerciseVideo, mwToggleDayDetails: toggleDayDetails, mwToggleDayGroupDetails: toggleDayGroupDetails,
    mwOpenGroupEditor: openGroupEditor, mwToggleGroupDetails: toggleGroupDetails, mwDeleteGroup: deleteGroupFlow, mwArchiveGroup: archiveGroupFlow,
    mwToggleGroupFavorite: toggleGroupFavorite,
    mwMoveEntryRow: moveEntryRow, mwGroupBlankEntry: blankEntry, mwGroupEntryRowHTML: entryRowHTML,
    mwToggleEntryNote: toggleEntryNote,
    mwToggleGrPreview: toggleGrPreview,
    mwRefreshGrAddResults: refreshGrAddResults,
    mwOpenPlanForm: openPlanForm, mwDeletePlan: deletePlanFlow, mwDuplicatePlan: duplicatePlanFlow,
    mwOpenDayAdd: openDayAdd, mwPickDayAdd: pickDayAdd, mwOpenDayEditEx: openDayEditExercise,
    mwOpenDayMove: openDayMove, mwOpenDayRemove: openDayRemove, mwOpenDayRest: openDayRest, mwOpenDayNotes: openDayNotes,
    mwOpenDayCopy: openDayCopy, mwOpenDayClear: openDayClear,
    mwOpenInstanceEditor: openInstanceEditor, mwInstBlankRowHTML: blankInstanceRowHTML, mwInstMoveRow: moveInstRow,
    mwRefreshInstAddResults: refreshInstAddResults,
    mwDayExBlankRowHTML: blankDayExRowHTML, mwDayExMove: moveDayExRow, mwDayExRemove: removeDayExRow,
    mwRefreshDayExAddResults: refreshDayExAddResults
  });
})(window.Focus);
