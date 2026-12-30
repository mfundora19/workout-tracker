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
  var I18n = function () { return window.Focus && window.Focus.I18n; };
  function T(key, params) {
    var i = I18n();
    return i && typeof i.t === "function" ? i.t(key, params) : key;
  }
  function locale() {
    var i = I18n();
    return i && typeof i.getLocale === "function" ? i.getLocale() : undefined;
  }
  function cat() {
    var i = I18n();
    return i && i.catalog ? i.catalog : null;
  }
  function optSpan() { return "<span class=\"mw-opt\">" + T("myworkouts.common.optional") + "</span>"; }

  function mwFieldFor(f, field) {
    if (!f || !field) return null;
    var map = {
      name: ["#mwExName", "#mwGrName", "#mwPlanName"],
      difficulty: ["#mwExDifficulty", "#mwGrDifficulty", "#mwPlanDiff"],
      videoUrl: ["#mwExVideo"],
      weight: ["#mwDayEditWeight", '#mwDayExEntries [data-f="weight"]', '#mwInstEntries [data-f="weight"]', '#mwGrEntries [data-f="weight"]'],
      sets: ["#mwDayEditSets", '#mwDayExEntries [data-f="sets"]', '#mwInstEntries [data-f="sets"]', '#mwGrEntries [data-f="sets"]'],
      reps: ["#mwDayEditReps", '#mwDayExEntries [data-f="measure"]', '#mwInstEntries [data-f="reps"]', '#mwGrEntries [data-f="measure"]'],
      durationSec: ["#mwDayEditDur", '#mwDayExEntries [data-f="measure"]', '#mwInstEntries [data-f="durationSec"]', '#mwGrEntries [data-f="measure"]'],
      mode: ["#mwDayEditMode", '#mwDayExEntries [data-f="mode"]', '#mwInstEntries [data-f="mode"]', '#mwGrEntries [data-f="mode"]'],
      itemId: ["#mwDayCopySource"],
      exerciseId: ['#mwDayExEntries [data-f="ex"]', '#mwInstEntries [data-f="ex"]', '#mwGrAddSearch'],
      items: ["#mwGrEntries .mw-entry input", "#mwGrEntries .mw-entry select"]
    };
    var sels = map[field] || [];
    for (var i = 0; i < sels.length; i++) {
      var el = f.querySelector(sels[i]);
      if (el) return el;
    }
    return null;
  }

  function showMwError(f, err, msg, field, fallbackSel) {
    if (!err) return;
    if (f) {
      var errIds = {};
      Array.from(f.querySelectorAll(".form-error")).forEach(function (e) { if (e.id) errIds[e.id] = true; });
      Array.from(f.querySelectorAll('[aria-invalid="true"]')).forEach(function (el) {
        el.removeAttribute("aria-invalid");
        var ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter(function (id) { return id && !errIds[id]; });
        if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
        else el.removeAttribute("aria-describedby");
      });
    }
    err.textContent = msg || "";
    err.hidden = false;
    err.setAttribute("role", "alert");
    err.setAttribute("aria-live", "assertive");
    var target = mwFieldFor(f, field) || (fallbackSel && f ? f.querySelector(fallbackSel) : null);
    if (!target && f) target = f.querySelector("#mwExName, #mwGrName, #mwPlanName, input:not([type=hidden]), select, textarea");
    if (target) {
      target.setAttribute("aria-invalid", "true");
      if (err.id) {
        var desc = (target.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
        if (desc.indexOf(err.id) === -1) desc.push(err.id);
        target.setAttribute("aria-describedby", desc.join(" "));
      }
      try { target.focus(); } catch (e) { /* focus best-effort */ }
    }
  }

  function clearMwError(err) {
    if (!err) return;
    err.textContent = "";
    err.hidden = true;
  }

  /* Display-time localization helpers. Stored records and IDs never change. */
  function exName(ex) {
    if (!ex) return "";
    var c = cat();
    return c ? c.exerciseName(ex) : ex.name;
  }
  function exDesc(ex) {
    if (!ex) return "";
    var c = cat();
    return c ? c.exerciseDescription(ex) : ex.description;
  }
  function exInstr(ex) {
    if (!ex) return "";
    var c = cat();
    return c ? c.exerciseInstructions(ex) : ex.instructions;
  }
  function exNotes(ex) {
    if (!ex) return "";
    var c = cat();
    return c ? c.exerciseNotes(ex) : ex.notes;
  }
  function exEquip(ex) {
    if (!ex) return "";
    var c = cat();
    return c ? c.exerciseEquipment(ex) : ex.equipment;
  }
  function exMuscles(ex) {
    if (!ex) return [];
    var c = cat();
    var list = c ? c.exerciseMuscles(ex) : (ex.muscles || []);
    return (list || []).slice();
  }
  function groupName(g) {
    if (!g) return "";
    var c = cat();
    return c ? c.groupName(g) : g.name;
  }
  function groupDesc(g) {
    if (!g) return "";
    var c = cat();
    return c ? c.groupDescription(g) : g.description;
  }
  function planName(plan) {
    if (!plan) return "";
    var i = I18n();
    return i && i.planName ? i.planName(plan) : plan.name;
  }
  function planDesc(plan) {
    if (!plan) return "";
    var c = cat();
    return c ? c.planDescription(plan) : plan.description;
  }
  function planGroupName(it) {
    if (!it) return "";
    var i = I18n();
    var stored = it.instance ? it.instance.groupName : "";
    return i && i.planGroupName ? i.planGroupName(it) : stored;
  }
  function muscleLabel(m) {
    if (!m) return T("myworkouts.common.uncategorized");
    if (m === "Uncategorized" || m === "__none__") return T("myworkouts.common.uncategorized");
    var i = I18n();
    return i && i.muscleLabel ? i.muscleLabel(m) : m;
  }
  function muscleList(list) { return (list || []).map(muscleLabel); }
  function dayName(idx) {
    var i = I18n();
    if (i) return i.weekdayLong((idx + 1) % 7);
    return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][idx];
  }
  function dayShort(idx) {
    var i = I18n();
    if (i) return i.weekdayShort((idx + 1) % 7);
    return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][idx];
  }
  function fmtNum(n) {
    var i = I18n();
    return i && typeof i.formatNumber === "function" ? i.formatNumber(n) : String(n);
  }
  function itemNote(prefix, groupId, exerciseId, note) {
    if (!note) return note;
    var c = cat();
    if (prefix === "groupItem") return c ? c.groupItemNote(groupId, exerciseId, note) : note;
    return note;
  }

  function richTextHelpHTML() {
    return "<b>" + T("myworkouts.richtext.title") + "</b>" +
      "<div class=\"rt-help-list\">" +
      "<div class=\"rt-help-row\"><span>" + T("myworkouts.richtext.bold") + "</span><code>**text**</code></div>" +
      "<div class=\"rt-help-row\"><span>" + T("myworkouts.richtext.italic") + "</span><code>*text*</code></div>" +
      "<div class=\"rt-help-row\"><span>" + T("myworkouts.richtext.highlight") + "</span><code>==text==</code></div>" +
      "</div>" +
      "<p>" + T("myworkouts.richtext.help") + "</p>";
  }
  function wireRichText(root, opts) { Focus.UI.wireRichText(root, RICH_TEXTAREA_SELECTOR, opts); }

  function tabs() {
    return [
      ["daily", "📅 " + T("myworkouts.tabs.daily")],
      ["groups", "🗂️ " + T("myworkouts.tabs.groups")],
      ["exercises", "💪 " + T("myworkouts.tabs.exercises")]
    ];
  }

  function currentTab() {
    return ["daily", "groups", "exercises"].indexOf(state.mwTab) !== -1 ? state.mwTab : "daily";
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
    body.innerHTML = "\n      <div class=\"chip-row mw-tabs\" role=\"tablist\" data-tour-target=\"mw-tabs\" aria-label=\"" + esc(T("myworkouts.tabs.aria")) + "\">\n        " + tabs().map(function (t) {
          var active = tab === t[0];
          return "<button type=\"button\" class=\"chip" + (active ? " is-active" : "") + "\" role=\"tab\" id=\"mwTab-" + t[0] + "\" aria-selected=\"" + active + "\" aria-controls=\"mwTabBody\" tabindex=\"" + (active ? "0" : "-1") + "\" data-action=\"mw-tab\" data-tab=\"" + t[0] + "\">" + t[1] + "</button>";
        }).join("") + "\n      </div>\n      <div id=\"mwTabBody\" role=\"tabpanel\" tabindex=\"0\" aria-labelledby=\"mwTab-" + tab + "\">" + (tab === "daily" ? dailyHTML() : tab === "groups" ? groupsHTML() : exercisesHTML()) + "</div>";
  }

  /* ---------------- Daily Plans (read-only overview in Stage 1) ---------------- */

  function dailyHTML() {
    var plans = MW().plans();
    if (!plans.length) {
      return "<div class=\"empty-state card big-card\">\n        <div class=\"es-icon\">" + icon("calendar") + "</div>\n        <h2>" + esc(T("myworkouts.plan.emptyTitle")) + "</h2>\n        <p>" + esc(T("myworkouts.plan.emptyDesc")) + "</p>\n        <p><button class=\"btn btn-primary\" data-action=\"mw-plan-create\">" + icon("plus") + " " + esc(T("myworkouts.plan.emptyCta")) + "</button></p>\n      </div>";
    }
    var plan = currentPlan() || plans[0];
    var weekId = MW().weekIdNow();
    var eff = MW().effectiveWeek(plan.id, weekId);
    var todayIdx = weekdayToday();
    var isDefault = MW().getDefaultPlanId() === plan.id;
    var planPicks = plans.map(function (p) {
      return "<button type=\"button\" class=\"mw-plan-menu-item mw-plan-pick-item\" role=\"menuitemradio\" aria-checked=\"" + (p.id === plan.id ? "true" : "false") + "\" data-action=\"mw-plan-pick\" data-id=\"" + esc(p.id) + "\"><span class=\"mw-plan-pick-name\">" + esc(planName(p)) + "</span>" + (p.id === plan.id ? icon("check") : "") + "</button>";
    }).join("");
    var week = "";
    for (var di = 0; di < 7; di++) week += dayCardHTML(plan, di, MW().effectiveDay(plan.id, di, weekId), di === todayIdx);
    var days = week;
    return "\n      <div class=\"mw-daily-head\">\n        <div class=\"mw-plan-switcher\">\n          <div class=\"mw-plan-select-wrap\">\n            <details class=\"mw-plan-picker\" id=\"mwPlanPicker\">\n              <summary class=\"mw-plan-select\" id=\"mwPlanSelect\" aria-label=\"" + esc(T("myworkouts.plan.currentAria", { name: planName(plan) })) + "\" title=\"" + esc(T("myworkouts.plan.switch")) + "\"><span class=\"mw-plan-select-label\" id=\"mwPlanSelectLabel\"><span class=\"mw-plan-select-text\">" + esc(planName(plan)) + "</span></span><span class=\"mw-plan-select-caret\" aria-hidden=\"true\">" + ICONS.chevron + "</span></summary>\n              <div class=\"mw-plan-menu mw-plan-picker-menu\" role=\"menu\" aria-label=\"" + esc(T("myworkouts.plan.weeklyPlans")) + "\">\n                <div class=\"mw-plan-menu-head\"><span>" + esc(T("myworkouts.plan.weeklyPlans")) + "</span></div>\n                " + planPicks + "\n              </div>\n            </details>\n          </div>\n          <details class=\"mw-plan-options\" id=\"mwPlanOptions\">\n            <summary class=\"mw-gear-btn\" title=\"" + esc(T("myworkouts.plan.options")) + "\" aria-label=\"" + esc(T("myworkouts.plan.options")) + "\">" + ICONS.gear + "</summary>\n            <div class=\"mw-plan-menu\" role=\"menu\">\n              <div class=\"mw-plan-menu-head\"><span>" + esc(T("myworkouts.plan.options")) + "</span></div>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-create\">" + icon("plus") + " " + esc(T("myworkouts.plan.new")) + "</button>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-edit\" data-id=\"" + esc(plan.id) + "\">" + icon("pencil") + " " + esc(T("myworkouts.plan.edit")) + "</button>\n              <button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-plan-duplicate\" data-id=\"" + esc(plan.id) + "\">⧉ " + esc(T("myworkouts.plan.duplicate")) + "</button>\n              " + (!isDefault ? "<button type=\"button\" class=\"mw-plan-menu-item\" role=\"menuitem\" data-action=\"mw-set-default\" data-id=\"" + esc(plan.id) + "\">" + icon("check") + " " + esc(T("myworkouts.plan.setMain")) + "</button>" : "") + "\n              <div class=\"mw-plan-menu-sep\" role=\"separator\"></div>\n              <button type=\"button\" class=\"mw-plan-menu-item danger\" role=\"menuitem\" data-action=\"mw-plan-delete\" data-id=\"" + esc(plan.id) + "\">" + icon("trash") + " " + esc(T("myworkouts.plan.delete")) + "</button>\n            </div>\n          </details>\n        </div>\n      </div>\n      <div class=\"mw-week\">" + days + "</div>";
  }

  function weekdayToday() {
    try {
      var D = Focus.MyWorkoutsDates;
      return D.todayDayIndex();
    } catch (e) { return (new Date().getDay() + 6) % 7; }
  }

  /* ---------------- Daily Plans composition (Stage 5: manage days) ---------------- */

  function daySummaryText(day) {
    if (day.rest) return T("myworkouts.day.plannedRest");
    var items = day.items || [];
    if (!items.length) return T("myworkouts.day.nothingPlanned");
    if (items.length === 1) {
      if (items[0].kind === "group") {
        var n = ((items[0].instance && items[0].instance.items) || []).length;
        return T("myworkouts.common.groupCount", { count: 1 }) + " · " + T("myworkouts.common.exerciseCount", { count: n });
      }
      return T("myworkouts.common.exerciseCount", { count: 1 });
    }
    var total = 0;
    items.forEach(function (it) {
      total += it.kind === "group" ? ((it.instance && it.instance.items) || []).length : 1;
    });
    return T("myworkouts.common.blockCount", { count: items.length }) + " · " + T("myworkouts.common.exerciseCount", { count: total });
  }

  function dayCardHTML(plan, idx, eff, isToday) {
    var day = eff.day;
    var D = Focus.MyWorkoutsDates;
    var name = dayName(idx);
    var shortName = dayShort(idx);
    var dateISO = D && D.dayDateISO ? D.dayDateISO(idx) : null;
    var markText = dateISO ? String(Number(dateISO.slice(8, 10))) : shortName;
    var key = plan.id + ":" + idx;
    var openMap = state.mwDayOpen || {};
    var open = Object.prototype.hasOwnProperty.call(openMap, key) ? openMap[key] === true : isToday;
    var detailsId = "mwDayDetails-" + idx;
    var temp = eff.overridesApplied > 0;
    var nick = day.nickname ? String(day.nickname) : "";
    var head = "<div class=\"mw-row-main mw-day-head\" data-action=\"mw-day-toggle\" data-day-key=\"" + esc(key) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div class=\"mw-day-title\"><span class=\"mw-day-mark\" aria-hidden=\"true\">" + esc(markText) + "</span>" +
      "<div class=\"mw-day-title-text\"><b class=\"mw-day-name\">" + esc(name) + "</b>" +
      "<p class=\"desc mw-day-summary\">" + esc(daySummaryText(day)) + (day.notes ? " <span class=\"mw-day-flag\" title=\"" + esc(T("myworkouts.day.hasNotes")) + "\" aria-label=\"" + esc(T("myworkouts.day.hasNotes")) + "\">📝</span>" : "") + "</p></div></div>" +
      "</div>";
    var actions = "<div class=\"mw-row-actions mw-day-head-actions\">" +
      (isToday ? "<span class=\"badge mw-today-badge\">" + esc(T("myworkouts.day.today")) + "</span>" : "") +
      (nick ? "<button type=\"button\" class=\"badge mw-nick-badge\" data-action=\"mw-day-nickname\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.nicknameBadgeTitle", { nickname: nick })) + "\">" + esc(nick) + "</button>" : "") +
      icon("chevron", "mw-day-chev") +
      "</div>";
    var body;
    if (day.rest) {
      body = "<div class=\"mw-restday\">" + esc(T("myworkouts.day.plannedRest")) + "</div>" +
        (day.notes ? "<p class=\"mw-day-notes\">" + richText(day.notes) + "</p>" : "");
    } else {
      var items = (day.items || []).slice().sort(function (a, b) { return a.order - b.order; });
      body = items.length ? "<div class=\"mw-day-items\">" + items.map(function (it) { return dayItemHTML(plan, idx, it, isToday); }).join("") + "</div>" :
        "<p class=\"mw-empty-day\">" + esc(T("myworkouts.day.emptyDay")) + "</p>";
      if (day.notes) body += "<p class=\"mw-day-notes\">" + richText(day.notes) + "</p>";
    }
    var ctrls = "<div class=\"mw-day-controls\">" +
      "<div class=\"mw-day-actions\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-add-group\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.addGroupTitle")) + "\">+ " + esc(T("myworkouts.common.group")) + "</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-add-ex\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.addExTitle")) + "\">+ " + esc(T("myworkouts.common.exercise")) + "</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-copy\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.copyTitle")) + "\">" + esc(T("myworkouts.day.copy")) + "</button>" +
      (day.rest
        ? "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-rest\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" data-rest=\"0\" title=\"" + esc(T("myworkouts.day.clearRestTitle")) + "\">" + esc(T("myworkouts.day.clearRest")) + "</button>"
        : "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-rest\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" data-rest=\"1\" title=\"" + esc(T("myworkouts.day.restTitle")) + "\">" + esc(T("myworkouts.day.rest")) + "</button>") +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-notes\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.notesTitle")) + "\">" + esc(T("myworkouts.day.notes")) + "</button>" +
      "</div>" +
      "<div class=\"mw-day-controls-end\">" +
      (nick ? "" : "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-nickname\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.nicknameTitle")) + "\">" + esc(T("myworkouts.day.nickname")) + "</button>") +
      "<button type=\"button\" class=\"mini-btn danger mw-day-clear\" data-action=\"mw-day-clear\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + idx + "\" title=\"" + esc(T("myworkouts.day.clearTitle")) + "\">" + esc(T("myworkouts.day.clear")) + "</button>" +
      "</div></div>";
    return "<div class=\"card mw-row mw-day" + (isToday ? " is-today" : "") + (temp ? " has-temp" : "") + (day.rest ? " is-rest" : "") + (open ? " is-open" : "") + "\" data-tour-target=\"mw-day\" data-mw-day=\"" + idx + "\" data-day-key=\"" + esc(key) + "\"" + (temp ? " title=\"" + esc(T("myworkouts.day.tempTitle")) + "\"" : "") + ">" +
      head + actions +
      "<div class=\"mw-day-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"" + (open ? "" : " inert") + "><div class=\"mw-day-details-inner\">" + body + ctrls + "</div></div></div>";
  }

  function dayItemHTML(plan, dayIdx, it, isToday) {
    var ctrls = "<div class=\"mw-item-controls\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-move\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-dir=\"-1\" data-order=\"" + it.order + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"" + esc(T("myworkouts.common.moveUp")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveUp")) + "\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-move\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-dir=\"1\" data-order=\"" + it.order + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"" + esc(T("myworkouts.common.moveDown")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveDown")) + "\">↓</button>" +
      (it.kind === "exercise"
        ? "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-edit-ex\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\">" + esc(T("myworkouts.common.edit")) + "</button>"
        : "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-customize\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" title=\"" + esc(T("myworkouts.day.customizeTitle")) + "\">" + esc(T("myworkouts.common.customize")) + "</button>") +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-day-remove\" data-plan=\"" + esc(plan.id) + "\" data-day=\"" + dayIdx + "\" data-item=\"" + esc(it.itemId) + "\" data-name=\"" + esc(itemLabel(it)) + "\" title=\"" + esc(T("myworkouts.common.remove")) + "\" aria-label=\"" + esc(T("myworkouts.common.remove")) + "\">" + icon("trash") + "</button>" +
      "</div>";
    if (it.kind === "group") {
      var gname = planGroupName(it) || T("myworkouts.common.group");
      var entries = (it.instance && it.instance.items ? it.instance.items : []).slice().sort(function (a, b) { return a.order - b.order; });
      var gKey = plan.id + ":" + dayIdx + ":" + it.itemId;
      var gOpenMap = state.mwDayGroupOpen || {};
      var gOpen = Object.prototype.hasOwnProperty.call(gOpenMap, gKey) ? gOpenMap[gKey] === true : isToday === true;
      var gDetailsId = "mwDayGroupDetails-" + esc(it.itemId) + "-" + dayIdx;
      var groupIdForNotes = it.instance && it.instance.groupId ? it.instance.groupId : it.refId;
      var detail = entries.length ? "<ul class=\"mw-day-inst-list\">" + entries.map(function (e) {
        var ex = MW().getExercise(e.exerciseId);
        var note = cat() ? cat().groupItemNote(groupIdForNotes, e.exerciseId, e.notes || "") : e.notes;
        return "<li><span class=\"mw-day-inst-name\">" + esc(ex ? exName(ex) : T("myworkouts.common.missing")) + "</span><span class=\"mw-day-inst-cfg\">" + groupItemConfigHTML(e) + "</span>" +
          (e.notes ? "<p class=\"mw-day-inst-note\"><b>" + esc(T("myworkouts.common.note")) + ":</b> " + richText(note || e.notes) + "</p>" : "") + "</li>";
      }).join("") + "</ul>" : "<p class=\"mw-empty-day\">" + esc(T("myworkouts.day.emptyGroupCopy")) + "</p>";
      return "<div class=\"mw-day-item\"><div class=\"mw-day-item-card mw-day-group-card" + (gOpen ? " is-open" : "") + "\" data-group-key=\"" + esc(gKey) + "\">" +
        "<div class=\"mw-day-group-head\" data-action=\"mw-day-group-toggle\" data-group-key=\"" + esc(gKey) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (gOpen ? "true" : "false") + "\" aria-controls=\"" + gDetailsId + "\">" +
        "<span class=\"mw-item-name\">" + esc(gname) + "</span>" + icon("chevron", "mw-day-group-chev") + "</div>" +
        "<div class=\"mw-day-group-details\" id=\"" + gDetailsId + "\" aria-hidden=\"" + (gOpen ? "false" : "true") + "\"" + (gOpen ? "" : " inert") + "><div class=\"mw-day-group-details-inner\">" + detail + "</div></div>" +
        "</div>" + ctrls + "</div>";
    }
    var ex = MW().getExercise(it.refId);
    return "<div class=\"mw-day-item\"><div class=\"mw-day-item-card\">" +
      "<div class=\"mw-item mw-item-ex\"><span class=\"mw-item-kind\">" + esc(T("myworkouts.common.exercise")) + "</span><span class=\"mw-item-name\">" + esc(ex ? exName(ex) : T("myworkouts.common.missing")) + "</span><span class=\"mw-item-sub\">" + groupItemConfigHTML(it.config || {}) + "</span></div>" +
      "</div>" + ctrls + "</div>";
  }

  function itemLabel(it) {
    if (it.kind === "group") return planGroupName(it) || T("myworkouts.common.group");
    var ex = MW().getExercise(it.refId);
    return ex ? exName(ex) : T("myworkouts.common.exercise");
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
    return "<label class=\"mw-check mw-perm\"><input type=\"checkbox\" id=\"mwPermBox\" checked> <span><b>" + esc(T("myworkouts.scope.permanent")) + "</b><br><span class=\"mw-scope-hint\">" + esc(T("myworkouts.scope.hint")) + "</span></span></label>";
  }

  function scopeShellHTML(inner, confirmLabel) {
    return inner + permBoxHTML() +
      "<div id=\"mwScopeConfirm\" class=\"mw-confirm-warn\" hidden><p id=\"mwScopeConfirmMsg\"></p>" +
      "<button type=\"button\" class=\"btn btn-danger btn-sm\" id=\"mwScopeConfirmBtn\">" + esc(T("myworkouts.common.confirm")) + "</button></div>" +
      "<p class=\"form-error\" id=\"mwScopeError\" role=\"alert\" aria-live=\"assertive\" hidden></p>" +
      "<div class=\"modal-actions\"><button type=\"button\" class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>" +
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
    var form = err ? err.closest("form") : null;
    if (confirmed) mut = Object.assign({}, mut, { confirmed: true });
    clearMwError(err);
    MW().saveDayMutation(planId, dayIndex, mut, permanent).then(function (res) {
      if (!res.ok && res.needsConfirm) {
        pendingScope = { planId: planId, dayIndex: dayIndex, mut: mut, ctl: ctl, opts: opts };
        var msg = document.getElementById("mwScopeConfirmMsg");
        var warn = document.getElementById("mwScopeConfirm");
        if (msg) msg.textContent = res.message;
        if (warn) warn.hidden = false;
        return;
      }
      if (!res.ok) { showMwError(form, err, res.message, res.field, "#mwDayExEntries [data-f='weight'], #mwInstEntries [data-f='weight']"); return; }
      if (!opts.stayOpen) ctl.close();
      Focus.UI.toast(opts.toast || (res.permanent ? T("myworkouts.day.savedPermanent") : T("myworkouts.day.savedWeek")));
      if (typeof opts.onSuccess === "function") opts.onSuccess(res);
    });
  }

  function submitDayMutations(planId, dayIndex, muts, ctl, confirmed, opts) {
    opts = opts || {};
    muts = muts || [];
    var box = document.getElementById("mwPermBox");
    var permanent = !!(box && box.checked);
    var err = document.getElementById("mwScopeError");
    var form = err ? err.closest("form") : null;
    clearMwError(err);
    if (confirmed) muts = muts.map(function (m) { return Object.assign({}, m, { confirmed: true }); });
    var total = muts.length;
    var doneCount = 0;
    function run(i) {
      if (i >= total) {
        if (!opts.stayOpen) ctl.close();
        Focus.UI.toast(opts.toast || (permanent ? T("myworkouts.day.savedPermanent") : T("myworkouts.day.savedWeek")));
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
          showMwError(form, err, res.message, res.field, "#mwDayExEntries [data-f='weight'], #mwInstEntries [data-f='weight']");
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
    var dn = dayShort(Number(dayIndex));
    return (p ? planName(p) : T("myworkouts.common.plan")) + " - " + dn;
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
    var modalTitle = isGroup ? T("myworkouts.dayAdd.groupTitle") : T("myworkouts.dayAdd.exTitle");
    var modalSub = esc(scopeDayName(planId, dayIndex)) + (isGroup
      ? T("myworkouts.dayAdd.groupSub")
      : T("myworkouts.dayAdd.exSub"));
    var body = isGroup
      ? "\n        <div class=\"field\"><label for=\"mwDayAddSearch\">" + esc(T("myworkouts.common.search")) + "</label>\n          <input class=\"input\" id=\"mwDayAddSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.common.typeToFilter")) + "\" autocomplete=\"off\"></div>\n        <div id=\"mwDayAddResults\" class=\"mw-addresults\"></div>"
      : "\n        <div class=\"field mw-gr-section mw-inst-add-section\"><label for=\"mwDayAddSearch\">" + esc(T("myworkouts.dayAdd.workoutsLabel")) + "</label>\n          <div class=\"mw-exbox mw-gr-addbox mw-inst-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwDayAddSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.dayAdd.findWorkout")) + "\" aria-label=\"" + esc(T("myworkouts.dayAdd.findWorkout")) + "\" autocomplete=\"off\">\n            <div id=\"mwDayAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-inst-sel-section\"><label>" + esc(T("myworkouts.common.selected")) + " <span class=\"mw-gr-selcount\" id=\"mwDayAddSelCount\">0</span></label>\n          <div class=\"mw-exbox mw-gr-selbox mw-inst-selbox\">\n            <div id=\"mwDayExEntries\"></div>\n            <p class=\"mw-hint\" id=\"mwDayAddEmptyHint\">" + esc(T("myworkouts.dayAdd.emptyHint")) + "</p>\n          </div>\n        </div>";
    Focus.UI.openModal("\n      <h2>" + modalTitle + "</h2>\n      <p class=\"modal-sub\">" + modalSub + "</p>\n      <form id=\"mwDayAddForm\" data-plan=\"" + esc(planId) + "\" data-day=\"" + dayIndex + "\">\n        " + body + "\n        " +
        scopeShellHTML("", isGroup ? T("myworkouts.common.done") : T("myworkouts.dayAdd.addExercises")) + "\n      </form>", {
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
          if (!selectedIds.length) { showMwError(f, err, T("myworkouts.dayAdd.pickGroups"), "items", "#mwDayAddSearch"); return; }
          var muts = [];
          for (var gi = 0; gi < selectedIds.length; gi++) {
            var gitem = MW().buildGroupDayItem(selectedIds[gi]);
            if (!gitem) { showMwError(f, err, T("myworkouts.dayAdd.groupGone"), "items", "#mwDayAddSearch"); return; }
            muts.push({ op: "add-item", payload: { item: gitem }, target: "day" });
          }
          var searchEl = f.querySelector("#mwDayAddSearch");
          submitDayMutations(planId, dayIndex, muts, ctl, false, {
            toast: T("myworkouts.dayAdd.groupsAdded", { count: muts.length }),
            onSuccess: function (res) {
              dayAddGroupSelection = [];
              if (res && res.partial) refreshDayAddResults(planId, dayIndex, true, searchEl ? searchEl.value : "");
            }
          });
          return;
        }
        var rows = Array.from(f.querySelectorAll("#mwDayExEntries .mw-entry"));
        if (!rows.length) { showMwError(f, err, T("myworkouts.dayAdd.pickExercises"), "items", "#mwDayAddSearch"); return; }
        var exMuts = [];
        for (var ri = 0; ri < rows.length; ri++) {
          var cfg = readDayExRow(rows[ri]);
          if (!cfg.exerciseId) { showMwError(f, err, T("myworkouts.dayAdd.pickExerciseEveryRow"), "exerciseId", "#mwDayAddSearch"); return; }
          var eitem = MW().buildExerciseDayItem(cfg.exerciseId, cfg);
          if (!eitem) { showMwError(f, err, T("myworkouts.dayAdd.exerciseGone"), "exerciseId", "#mwDayAddSearch"); return; }
          exMuts.push({ op: "add-item", payload: { item: eitem }, target: "day" });
        }
        submitDayMutations(planId, dayIndex, exMuts, ctl, false, {
          toast: T("myworkouts.dayAdd.exercisesAdded", { count: exMuts.length }),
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
    var rows = MW().groups().filter(function (g) { return !query || groupName(g).toLowerCase().indexOf(query) !== -1 || String(g.name || "").toLowerCase().indexOf(query) !== -1; })
      .map(function (g) {
        var isAdded = !!added[g.id];
        var selected = !isAdded && selectedIds.indexOf(g.id) !== -1;
        var active = isAdded || selected;
        var gn = groupName(g);
        var names = (g.items || []).slice().sort(function (a, b) { return a.order - b.order; }).map(function (it) {
          var ex = MW().getExercise(it.exerciseId);
          return ex ? exName(ex) : null;
        }).filter(Boolean);
        var preview = names.length
          ? names.map(function (n) { return "<p>" + esc(n) + "</p>"; }).join("")
          : "<p>" + esc(T("myworkouts.groups.emptyGroup")) + "</p>";
        return '<div class="mw-addrow-wrap">' +
          '<button type="button" class="mw-addrow' + (isAdded ? " is-added" : "") + (active ? " is-selected" : "") + '"' +
          ' data-action="mw-day-pick" data-kind="group" data-ref="' + esc(g.id) + '" data-name="' + esc(gn) + '" data-added="' + (isAdded ? "1" : "0") + '" aria-pressed="' + (active ? "true" : "false") + '"' +
          (isAdded ? ' title="' + esc(T("myworkouts.dayAdd.removeGroupTitle")) + '"' : (selected ? ' title="' + esc(T("myworkouts.dayAdd.deselectTitle")) + '"' : '')) +
          '><b>' + esc(gn) + '</b><span>' + esc(groupMetaHTML(g)) + '</span><span class="mw-add">' + (isAdded ? "✓ " + esc(T("myworkouts.common.added")) : selected ? "✓ " + esc(T("myworkouts.common.selectedState")) : esc(T("myworkouts.common.select"))) + "</span></button>" +
          '<button type="button" class="mini-btn" data-action="mw-gr-view" title="' + esc(T("myworkouts.groups.viewExercises")) + '" aria-label="' + esc(T("myworkouts.groups.viewExercisesIn", { name: gn })) + '" aria-expanded="false">' + icon("eye") + '</button>' +
          '<div class="mw-adddesc" hidden>' + preview + '</div></div>';
      });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">" + esc(T("myworkouts.common.noMatches")) + "</p>";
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
      var locName = exName(e).toLowerCase();
      var rawName = String(e.name || "").toLowerCase();
      return !present[e.id] && (!query || locName.indexOf(query) !== -1 || rawName.indexOf(query) !== -1 ||
        (e.muscles || []).some(function (m) { return String(m || "").toLowerCase().indexOf(query) !== -1 || muscleLabel(m).toLowerCase().indexOf(query) !== -1; }));
    }).map(function (e) {
      var en = exName(e);
      return "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-day-pick\" data-kind=\"exercise\" data-ref=\"" + esc(e.id) + "\" data-name=\"" + esc(en) + "\"><b>" + esc(en) + "</b><span>" + esc(T("myworkouts.common.select")) + "</span></button>";
    });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">" + esc(query ? T("myworkouts.dayAdd.noMatches") : T("myworkouts.dayAdd.allSelected")) + "</p>";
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
    var measureLabel = mode === "duration" ? T("myworkouts.common.seconds") : T("myworkouts.common.reps");
    var measurePlaceholder = mode === "duration" ? T("myworkouts.placeholder.seconds") : T("myworkouts.placeholder.reps");
    var opts = (lib || []).map(function (x) {
      return "<option value=\"" + esc(x.id) + "\"" + (x.id === e.exerciseId ? " selected" : "") + ">" + esc(exName(x)) + "</option>";
    }).join("");
    return "<div class=\"mw-entry\" data-ref=\"" + esc(e.refId || "") + "\" data-gr-mode=\"" + mode + "\">" +
      "<div class=\"mw-entry-main\">" +
      "<select class=\"select input-sm mw-exsel\" data-f=\"ex\" aria-label=\"" + esc(T("myworkouts.common.exercise")) + "\" title=\"" + esc(T("myworkouts.ex.typeToJump")) + "\">" + opts + "</select>" +
      "<div class=\"mw-entry-grid mw-gr-grid\">" +
      "<label class=\"mw-entry-field mw-gr-sets\"><span class=\"mw-gr-label\">" + esc(T("myworkouts.common.sets")) + "</span><input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"\u2014\" value=\"" + (e.sets == null ? "" : e.sets) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-mode\"><span class=\"mw-gr-label\">" + esc(T("myworkouts.common.mode")) + "</span>" +
      "<div class=\"mw-radio-row\" role=\"radiogroup\" aria-label=\"" + esc(T("myworkouts.common.mode")) + "\">" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"reps\"" + (mode === "reps" ? " checked" : "") + "><span>" + esc(T("myworkouts.common.reps")) + "</span></label>" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"duration\"" + (mode === "duration" ? " checked" : "") + "><span>" + esc(T("myworkouts.common.duration")) + "</span></label>" +
      "</div></div>" +
      "<label class=\"mw-entry-field mw-gr-measure\" data-gr-measure" + (mode ? "" : " hidden") + "><span class=\"mw-gr-label\" data-gr-measure-label>" + esc(measureLabel) + "</span>" +
      "<input class=\"input input-sm\" data-f=\"measure\" type=\"number\" min=\"1\" max=\"" + (mode === "duration" ? "43200" : "1000") + "\" step=\"1\" placeholder=\"" + esc(measurePlaceholder) + "\" value=\"" + (measure == null ? "" : measure) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-weight\">" +
      "<label class=\"mw-check mw-gr-weight-check\"><span>" + esc(T("myworkouts.common.weight")) + "</span><input type=\"checkbox\" data-f=\"weightOn\"" + (hasWeight ? " checked" : "") + "></label>" +
      "<div class=\"input-with-unit mw-gr-weight-box\" data-gr-weight-box" + (hasWeight ? "" : " hidden") + ">" +
      "<input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0.1\" max=\"2205\" data-max-digits=\"4\" step=\"any\" placeholder=\"" + esc(T("myworkouts.placeholder.weight")) + "\" value=\"" + (e.weight == null ? "" : e.weight) + "\">" +
      "<select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"" + esc(T("myworkouts.common.weightUnit")) + "\">" + weightUnitOpts(weightUnitDefault(e)) + "</select>" +
      "</div></div>" +
      "</div>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-ex-move\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"-1\" title=\"" + esc(T("myworkouts.common.moveUp")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveUp")) + "\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-day-ex-move\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"1\" title=\"" + esc(T("myworkouts.common.moveDown")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveDown")) + "\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-day-ex-remove\" data-ref=\"" + esc(e.refId || "") + "\" title=\"" + esc(T("myworkouts.common.remove")) + "\" aria-label=\"" + esc(T("myworkouts.common.remove")) + "\">" + icon("trash") + "</button>" +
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
          Focus.UI.toast(T("myworkouts.dayAdd.groupRemoved"));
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
      "<label>" + esc(T("myworkouts.common.sets")) + "<input class=\"input input-sm\" id=\"" + prefix + "Sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"-\" value=\"" + (cfg.sets == null ? "" : cfg.sets) + "\"></label>" +
      "<label>" + esc(T("myworkouts.common.mode")) + "<select class=\"select input-sm\" id=\"" + prefix + "Mode\"><option value=\"\">" + esc(T("myworkouts.common.notSet")) + "</option><option value=\"reps\"" + (mode === "reps" ? " selected" : "") + ">" + esc(T("myworkouts.common.reps")) + "</option><option value=\"duration\"" + (mode === "duration" ? " selected" : "") + ">" + esc(T("myworkouts.common.duration")) + "</option></select></label>" +
      "<label data-for=\"reps\"" + (mode === "reps" ? "" : " hidden") + ">" + esc(T("myworkouts.common.reps")) + "<input class=\"input input-sm\" id=\"" + prefix + "Reps\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"" + esc(T("myworkouts.placeholder.reps")) + "\" value=\"" + (cfg.reps == null ? "" : cfg.reps) + "\"></label>" +
      "<label data-for=\"duration\"" + (mode === "duration" ? "" : " hidden") + ">" + esc(T("myworkouts.common.seconds")) + "<input class=\"input input-sm\" id=\"" + prefix + "Dur\" type=\"number\" min=\"1\" step=\"1\" placeholder=\"" + esc(T("myworkouts.placeholder.seconds")) + "\" value=\"" + (cfg.durationSec == null ? "" : cfg.durationSec) + "\"></label>" +
      "<label>" + esc(T("myworkouts.common.weight")) + "<div class=\"input-with-unit\"><input class=\"input input-sm\" id=\"" + prefix + "Weight\" type=\"number\" min=\"0\" step=\"any\" placeholder=\"-\" value=\"" + (cfg.weight == null ? "" : cfg.weight) + "\"><select class=\"select input-sm\" id=\"" + prefix + "WeightUnit\" aria-label=\"" + esc(T("myworkouts.common.weightUnit")) + "\">" + weightUnitOpts(weightUnitDefault(cfg)) + "</select></div></label>" +
      "</div><div class=\"field\" style=\"margin-top:8px\"><label for=\"" + prefix + "Notes\">" + esc(T("myworkouts.ex.planNotes")) + " " + optSpan() + "</label>" +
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
    if (!it || it.kind !== "exercise") { Focus.UI.toast(T("myworkouts.toast.entryGone"), "warn"); return; }
    var ex = MW().getExercise(it.refId);
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.editExTitle")) + "</h2>\n      <p class=\"modal-sub\">" + esc((ex ? exName(ex) : T("myworkouts.common.exercise")) + " - " + scopeDayName(planId, dayIndex)) + esc(T("myworkouts.day.editExSub")) + "</p>\n      <form id=\"mwDayEditForm\">" + exConfigFieldsHTML("mwDayEdit", it.config || {}) +
        scopeShellHTML("", esc(T("myworkouts.day.saveSettings"))) + "\n      </form>", {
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
      if (!res || !res.ok) { Focus.UI.toast((res && res.message) || T("myworkouts.toast.moveFailed"), "warn"); return; }
      Focus.UI.toast(permanent ? T("myworkouts.toast.movedPermanent") : T("myworkouts.toast.movedWeek"));
    });
  }

  function openDayRemove(planId, dayIndex, itemId, name) {
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.removeTitle")) + "</h2>\n      <form id=\"mwDayRemoveForm\">\n        <p class=\"modal-sub\">" + esc(T("myworkouts.day.removeDesc", { day: scopeDayName(planId, dayIndex) })) + "</p>" +
        scopeShellHTML("", esc(T("myworkouts.common.remove"))) + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "remove-item", payload: { itemId: itemId }, target: "day" }, ctl);
      }
    });
  }

  function openDayRest(planId, dayIndex, toRest) {
    Focus.UI.openModal("\n      <h2>" + esc(toRest ? T("myworkouts.day.restSetTitle") : T("myworkouts.day.restClearTitle")) + "</h2>\n      <form id=\"mwDayRestForm\">\n        <p class=\"modal-sub\">" + (toRest
          ? esc(T("myworkouts.day.restSetDesc", { day: scopeDayName(planId, dayIndex) }))
          : esc(T("myworkouts.day.restClearDesc", { day: scopeDayName(planId, dayIndex) }))) + "</p>" +
        scopeShellHTML("", esc(toRest ? T("myworkouts.day.restSetCta") : T("myworkouts.day.clearRest"))) + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "set-rest", payload: { rest: toRest }, target: "day" }, ctl);
      }
    });
  }

  function openDayCopy(planId, dayIndex) {
    var srcOpts = [];
    for (var i = 0; i < 7; i++) {
      if (i === dayIndex) continue;
      var eff = MW().effectiveDay(planId, i);
      srcOpts.push("<option value=\"" + i + "\">" + esc(dayName(i)) + " — " + esc(daySummaryText(eff.day)) + "</option>");
    }
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.copy")) + "</h2>\n      <p class=\"modal-sub\">" + esc(T("myworkouts.day.copyDesc", { day: scopeDayName(planId, dayIndex) })) + "</p>\n      <form id=\"mwDayCopyForm\" data-plan=\"" + esc(planId) + "\" data-day=\"" + dayIndex + "\">\n        <div class=\"field\"><label for=\"mwDayCopySource\">" + esc(T("myworkouts.day.copyFrom")) + "</label>\n          <select class=\"select\" id=\"mwDayCopySource\">" + srcOpts.join("") + "</select></div>\n        <p class=\"mw-hint\">" + esc(T("myworkouts.day.copyHint")) + "</p>\n        " +
        scopeShellHTML("", esc(T("myworkouts.day.copyCta"))) + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        var sel = f.querySelector("#mwDayCopySource");
        var sourceIndex = sel ? Number(sel.value) : NaN;
        if (!isFinite(sourceIndex) || sourceIndex < 0 || sourceIndex > 6 || sourceIndex === dayIndex) {
          var err = f.querySelector("#mwScopeError");
          if (err) { err.textContent = T("myworkouts.day.copyPickDay"); err.hidden = false; }
          return;
        }
        var sourceDay = MW().effectiveDay(planId, sourceIndex).day;
        var name = dayName(sourceIndex) || T("myworkouts.common.anotherDay");
        var snapshot = JSON.parse(JSON.stringify(sourceDay));
        submitDayMutation(planId, dayIndex, { op: "copy-day", payload: { sourceDay: sourceIndex, day: snapshot }, target: "day" }, ctl, false, { toast: T("myworkouts.day.copiedFrom", { day: name }) });
      }
    });
  }

  function openDayClear(planId, dayIndex) {
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.clearDayTitle")) + "</h2>\n      <p class=\"modal-sub\">" + esc(T("myworkouts.day.clearDayDesc", { day: scopeDayName(planId, dayIndex) })) + "</p>\n      <form id=\"mwDayClearForm\">" +
        scopeShellHTML("", esc(T("myworkouts.day.clearDayTitle"))) + "\n      </form>", {
      onOpen: function () { wireScopeConfirm(); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "clear-day", payload: {}, target: "day" }, ctl, false, { toast: T("myworkouts.toast.dayCleared") });
      }
    });
  }

  function openDayNotes(planId, dayIndex) {
    var eff = MW().effectiveDay(planId, dayIndex);
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.notesHeading")) + "</h2>\n      <form id=\"mwDayNotesForm\">\n        <p class=\"modal-sub\">" + esc(scopeDayName(planId, dayIndex)) + ".</p>\n        <div class=\"field\"><label for=\"mwDayNotesText\">" + esc(T("myworkouts.day.notes")) + "</label>\n          <textarea class=\"textarea\" id=\"mwDayNotesText\" rows=\"3\" maxlength=\"1000\" placeholder=\"" + esc(T("myworkouts.day.notesPlaceholder")) + "\">" + esc(eff.day.notes || "") + "</textarea></div>" +
        scopeShellHTML("", esc(T("myworkouts.day.saveNotes"))) + "\n      </form>", {
      onOpen: function (m) { wireScopeConfirm(); wireRichText(m); },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "set-notes", payload: { notes: f.querySelector("#mwDayNotesText").value }, target: "day" }, ctl);
      }
    });
  }

  function openDayNickname(planId, dayIndex) {
    var eff = MW().effectiveDay(planId, dayIndex);
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.day.nicknameHeading")) + "</h2>\n      <form id=\"mwDayNicknameForm\">\n        <p class=\"modal-sub\">" + esc(scopeDayName(planId, dayIndex)) + ".</p>\n        <div class=\"field\"><label for=\"mwDayNicknameText\">" + esc(T("myworkouts.day.nickname")) + "</label>\n          <input class=\"input\" id=\"mwDayNicknameText\" type=\"text\" maxlength=\"30\" autocomplete=\"off\" placeholder=\"" + esc(T("myworkouts.day.nicknamePlaceholder")) + "\" value=\"" + esc(eff.day.nickname || "") + "\"></div>\n        <p class=\"mw-hint\">" + esc(T("myworkouts.day.nicknameHint")) + "</p>" +
        scopeShellHTML("", esc(T("myworkouts.day.saveNickname"))) + "\n      </form>", {
      onOpen: function () {
        wireScopeConfirm();
        var inp = document.getElementById("mwDayNicknameText");
        if (inp) inp.focus();
      },
      onSubmit: function (f, ctl) {
        submitDayMutation(planId, dayIndex, { op: "set-nickname", payload: { nickname: f.querySelector("#mwDayNicknameText").value }, target: "day" }, ctl);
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
      return "<option value=\"" + esc(x.id) + "\"" + (x.id === e.exerciseId ? " selected" : "") + ">" + esc(exName(x)) + "</option>";
    }).join("");
    return "<div class=\"mw-entry\" data-ref=\"" + esc(e.refId || "") + "\"" + (e._new ? " data-new=\"1\"" : "") + ">" +
      "<div class=\"mw-entry-main\">" +
      "<select class=\"select input-sm mw-exsel\" data-f=\"ex\" aria-label=\"" + esc(T("myworkouts.common.exercise")) + "\" title=\"" + esc(T("myworkouts.ex.typeToJump")) + "\">" + opts + "</select>" +
      "<div class=\"mw-entry-grid\">" +
      "<label>" + esc(T("myworkouts.common.sets")) + "<input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"-\" value=\"" + (e.sets == null ? "" : e.sets) + "\"></label>" +
      "<label>" + esc(T("myworkouts.common.mode")) + "<select class=\"select input-sm\" data-f=\"mode\"><option value=\"\">" + esc(T("myworkouts.common.notSet")) + "</option><option value=\"reps\"" + (mode === "reps" ? " selected" : "") + ">" + esc(T("myworkouts.common.reps")) + "</option><option value=\"duration\"" + (mode === "duration" ? " selected" : "") + ">" + esc(T("myworkouts.common.duration")) + "</option></select></label>" +
      "<label data-for=\"reps\"" + (mode === "reps" ? "" : " hidden") + ">" + esc(T("myworkouts.common.reps")) + "<input class=\"input input-sm\" data-f=\"reps\" type=\"number\" min=\"1\" max=\"1000\" step=\"1\" placeholder=\"" + esc(T("myworkouts.placeholder.reps")) + "\" value=\"" + (e.reps == null ? "" : e.reps) + "\"></label>" +
      "<label data-for=\"duration\"" + (mode === "duration" ? "" : " hidden") + ">" + esc(T("myworkouts.common.seconds")) + "<input class=\"input input-sm\" data-f=\"durationSec\" type=\"number\" min=\"1\" max=\"43200\" step=\"1\" placeholder=\"" + esc(T("myworkouts.placeholder.seconds")) + "\" value=\"" + (e.durationSec == null ? "" : e.durationSec) + "\"></label>" +
      "<label>" + esc(T("myworkouts.common.weight")) + "<div class=\"input-with-unit\"><input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0.1\" max=\"2205\" data-max-digits=\"4\" step=\"any\" placeholder=\"-\" value=\"" + (e.weight == null ? "" : e.weight) + "\"><select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"" + esc(T("myworkouts.common.weightUnit")) + "\">" + weightUnitOpts(weightUnitDefault(e)) + "</select></div></label>" +
      "</div>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"" + moveAction + "\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"-1\" title=\"" + esc(T("myworkouts.common.moveUp")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveUp")) + "\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"" + moveAction + "\" data-ref=\"" + esc(e.refId || "") + "\" data-dir=\"1\" title=\"" + esc(T("myworkouts.common.moveDown")) + "\" aria-label=\"" + esc(T("myworkouts.common.moveDown")) + "\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"" + removeAction + "\" data-ref=\"" + esc(e.refId || "") + "\" title=\"" + esc(T("myworkouts.common.remove")) + "\" aria-label=\"" + esc(T("myworkouts.common.remove")) + "\">" + icon("trash") + "</button>" +
      "</div></div></div>";
  }

  function instanceExerciseChoices(extraIds) {
    var list = MW().exercises().slice();
    var have = {};
    list.forEach(function (e) { have[e.id] = true; });
    (extraIds || []).forEach(function (id) {
      if (!id || have[id]) return;
      var ex = MW().getExercise(id);
      if (ex) { list.push(ex); have[id] = true; }
    });
    return list.sort(function (a, b) { return exName(a).localeCompare(exName(b), locale()); });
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
      var locName = exName(e).toLowerCase();
      var rawName = String(e.name || "").toLowerCase();
      return !present[e.id] && (!query || locName.indexOf(query) !== -1 || rawName.indexOf(query) !== -1 ||
        (e.muscles || []).some(function (m) { return String(m || "").toLowerCase().indexOf(query) !== -1 || muscleLabel(m).toLowerCase().indexOf(query) !== -1; }));
    }).map(function (e) {
        var en = exName(e);
        return "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-inst-add\" data-exid=\"" + esc(e.id) + "\" data-name=\"" + esc(en) + "\"><b>" + esc(en) + "</b><span>" + esc(T("myworkouts.common.select")) + "</span></button>";
      });
    box.innerHTML = rows.length ? rows.join("") : "<p class=\"mw-hint\">" + esc(T("myworkouts.inst.noMatches")) + "</p>";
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
    if (!it || it.kind !== "group" || !it.instance) { Focus.UI.toast(T("myworkouts.toast.entryGone"), "warn"); return; }
    var entries = it.instance.items.slice().sort(function (a, b) { return a.order - b.order; });
    var lib = instanceExerciseChoices(entries.map(function (e) { return e.exerciseId; }));
    var copyName = planGroupName(it) || T("myworkouts.common.group");
    Focus.UI.openModal("\n      <h2>" + esc(T("myworkouts.inst.title")) + "</h2>\n      <p class=\"modal-sub\">" + esc(copyName + " - " + scopeDayName(planId, dayIndex)) + esc(T("myworkouts.inst.sub")) + "</p>\n      <form id=\"mwInstForm\">\n        <div class=\"field mw-gr-section mw-inst-add-section\"><label for=\"mwInstAddSearch\">" + esc(T("myworkouts.dayAdd.workoutsLabel")) + "</label>\n          <div class=\"mw-exbox mw-gr-addbox mw-inst-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwInstAddSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.dayAdd.findWorkout")) + "\" aria-label=\"" + esc(T("myworkouts.dayAdd.findWorkout")) + "\" autocomplete=\"off\">\n            <div id=\"mwInstAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-inst-sel-section\"><label>" + esc(T("myworkouts.common.selected")) + " <span class=\"mw-gr-selcount\" id=\"mwInstSelCount\">" + entries.length + "</span></label>\n          <div class=\"mw-exbox mw-gr-selbox mw-inst-selbox\">\n            <div id=\"mwInstEntries\">" + entries.map(function (e) { return instanceRowHTML(e, lib); }).join("") + "</div>\n            <p class=\"mw-hint\" id=\"mwInstEmptyHint\"" + (entries.length ? " hidden" : "") + ">" + esc(T("myworkouts.inst.emptyHint")) + "</p>\n          </div>\n        </div>" +
        scopeShellHTML("", esc(T("myworkouts.inst.saveCta"))) + "\n      </form>", {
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
    if (f._mwBusy) return;
    var eff = MW().effectiveDay(planId, dayIndex);
    var it = (eff.day.items || []).filter(function (x) { return x.itemId === itemId; })[0];
    var err = f.querySelector("#mwScopeError");
    if (!it || !it.instance) { showMwError(f, err, T("myworkouts.toast.entryGone"), "items", "#mwInstEntries"); return; }
    var permanent = !!((document.getElementById("mwPermBox") || {}).checked);
    var base = {};
    it.instance.items.forEach(function (b) { base[b.refId] = b; });
    var rows = Array.from(f.querySelectorAll("#mwInstEntries .mw-entry"));
    var chosen = {};
    for (var pi = 0; pi < rows.length; pi++) {
      var sel = rows[pi].querySelector('[data-f="ex"]');
      var exId = sel ? sel.value : "";
      if (!exId) { showMwError(f, err, T("myworkouts.dayAdd.pickExerciseEveryRow"), "exerciseId", "#mwInstEntries"); return; }
      if (chosen[exId]) { showMwError(f, err, T("myworkouts.inst.duplicateExercise"), "exerciseId", "#mwInstEntries"); return; }
      chosen[exId] = true;
    }
    clearMwError(err);
    f._mwBusy = true;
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
    if (!changed) { f._mwBusy = false; ctl.close(); Focus.UI.toast(T("myworkouts.toast.noChanges")); return; }
    var seq = Promise.resolve(true);
    ops.forEach(function (o) {
      seq = seq.then(function (go) {
        if (!go) return false;
        return MW().saveDayMutation(planId, dayIndex, { op: o.op, payload: o.payload, target: o.target }, permanent).then(function (res) {
          if (!res.ok) {
            f._mwBusy = false;
            showMwError(f, err, res.message, res.field, "#mwInstEntries [data-f='weight'], #mwInstEntries [data-f='ex']");
            return false;
          }
          return true;
        });
      });
    });
    seq.then(function (go) {
      f._mwBusy = false;
      if (!go) return;
      ctl.close();
      Focus.UI.toast(permanent ? T("myworkouts.toast.planCopyUpdated") : T("myworkouts.toast.customizedWeek"));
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
    var muscleOpts = ["<option value=\"\">" + esc(T("myworkouts.ex.allMuscles")) + "</option>"]
      .concat(facets.muscles.map(function (m) {
        return "<option value=\"" + esc(m) + "\"" + (muscle === m ? " selected" : "") + ">" + esc(muscleLabel(m)) + " (" + facets.counts[m] + ")</option>";
      }))
      .concat(["<option value=\"__none__\"" + (muscle === "__none__" ? " selected" : "") + ">" + esc(T("myworkouts.ex.uncategorizedOption", { count: facets.uncategorized })) + "</option>"])
      .join("");
    return "\n      <div class=\"mw-toolbar\">\n        <input class=\"input search\" id=\"mwExSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.ex.searchPlaceholder")) + "\" value=\"" + esc(search) + "\" aria-label=\"" + esc(T("myworkouts.ex.searchAria")) + "\">\n        <select class=\"select\" id=\"mwExSort\" aria-label=\"" + esc(T("myworkouts.ex.sortAria")) + "\">\n          <option value=\"az\"" + (sort === "az" ? " selected" : "") + ">A–Z</option>\n          <option value=\"za\"" + (sort === "za" ? " selected" : "") + ">Z–A</option>\n        </select>\n        <select class=\"select\" id=\"mwExMuscle\" aria-label=\"" + esc(T("myworkouts.ex.filterAria")) + "\">" + muscleOpts + "</select>\n        <button class=\"btn btn-primary\" data-action=\"mw-ex-create\">" + icon("plus") + " " + esc(T("myworkouts.ex.new")) + "</button>\n      </div>\n      <div class=\"mw-filter-checks\"><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwExArchived\"" + (showArch ? " checked" : "") + "> " + esc(T("myworkouts.common.showArchived")) + "</label><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwExFavorites\"" + (showFav ? " checked" : "") + "> " + esc(T("myworkouts.common.showFavorites")) + "</label></div>\n      <div class=\"mw-list mw-ex-groups\" id=\"mwExList\">" + exerciseRowsHTML() + "</div>";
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
    var displayName = exName(e);
    var favLabel = e.favorite ? T("myworkouts.common.removeFavorite") : T("myworkouts.common.addFavorite");
    var favAria = e.favorite ? T("myworkouts.row.removeFavoriteOf", { name: displayName }) : T("myworkouts.row.addFavoriteOf", { name: displayName });
    var editAria = T("myworkouts.row.editOf", { name: displayName });
    var archAria = e.archived ? T("myworkouts.row.unarchiveOf", { name: displayName }) : T("myworkouts.row.archiveOf", { name: displayName });
    var delAria = T("myworkouts.row.deleteOf", { name: displayName });
    return "<div class=\"card mw-row mw-ex-card" + (e.archived ? " is-archived" : "") + (open ? " is-open" : "") + "\" data-ex-id=\"" + esc(e.id) + "\">" +
      "<div class=\"mw-row-main mw-ex-head\" data-action=\"mw-ex-toggle\" data-id=\"" + esc(e.id) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div><b>" + esc(displayName) + "</b>" +
      (e.archived ? " <span class=\"badge mw-arch-badge\">" + esc(T("myworkouts.common.archived")) + "</span>" : "") +
      "<p class=\"desc\">" + exerciseMetaHTML(e) + (refs ? esc(T("myworkouts.ex.usedInPlaces", { count: refs })) : "") + "</p></div>" +
      "<div class=\"mw-row-actions\">" +
      "<button class=\"mini-btn mw-fav-btn" + (e.favorite ? " is-fav" : "") + "\" data-action=\"mw-ex-favorite\" data-id=\"" + esc(e.id) + "\" title=\"" + esc(favLabel) + "\" aria-label=\"" + esc(favAria) + "\" aria-pressed=\"" + (e.favorite ? "true" : "false") + "\">" + icon("star") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-ex-edit\" data-id=\"" + esc(e.id) + "\" title=\"" + esc(T("myworkouts.common.edit")) + "\" aria-label=\"" + esc(editAria) + "\">" + icon("pencil") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-ex-archive\" data-id=\"" + esc(e.id) + "\" title=\"" + esc(e.archived ? T("myworkouts.common.unarchive") : T("myworkouts.common.archive")) + "\" aria-label=\"" + esc(archAria) + "\">" + (e.archived ? "↩" : "📦") + "</button>" +
      "<button class=\"mini-btn danger\" data-action=\"mw-ex-delete\" data-id=\"" + esc(e.id) + "\" title=\"" + esc(T("myworkouts.common.delete")) + "\" aria-label=\"" + esc(delAria) + "\">" + icon("trash") + "</button>" +
      icon("chevron", "mw-ex-chev") +
      "</div></div>" +
      "<div class=\"mw-ex-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"" + (open ? "" : " inert") + "><div class=\"mw-ex-details-inner\">" + exerciseDetailsHTML(e, use) + "</div></div>" +
      "</div>";
  }

  function usageRefs(use) {
    var refs = [];
    (use && use.groups || []).forEach(function (u) {
      var g = MW().getGroup(u.id) || u;
      refs.push(T("myworkouts.usage.group", { name: groupName(g) }));
    });
    var planNames = {};
    (use && use.plans || []).forEach(function (u) {
      var p = u.planId ? MW().getPlan(u.planId) : null;
      var nm = p ? planName(p) : u.planName;
      if (nm) planNames[nm] = true;
    });
    Object.keys(planNames).forEach(function (nm) { refs.push(T("myworkouts.usage.plan", { name: nm })); });
    return refs;
  }

  function exerciseDetailsHTML(e, use) {
    var refs = usageRefs(use);
    var out = "<p class=\"mw-gr-detail-meta\">" + (refs.length ? esc(T("myworkouts.ex.usedIn", { refs: refs.join(" · ") })) : esc(T("myworkouts.ex.notUsed"))) + "</p>";
    var desc = exDesc(e), instr = exInstr(e), notes = exNotes(e);
    out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.ex.description")) + "</h3>" +
      (desc ? "<p class=\"mw-gr-notes\">" + richText(desc) + "</p>" : "<p class=\"mw-gr-notes mw-empty-note\">" + esc(T("myworkouts.ex.noDescription")) + "</p>") + "</section>";
    if (instr) {
      out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.ex.instructions")) + "</h3><p class=\"mw-gr-notes\">" + richText(instr) + "</p></section>";
    }
    if (notes) {
      out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.ex.personalNotes")) + "</h3><p class=\"mw-gr-notes\">" + richText(notes) + "</p></section>";
    }
    if (e.videoUrl) {
      out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.ex.video")) + "</h3><div class=\"mw-video-cell\">" +
        "<a href=\"" + esc(e.videoUrl) + "\" target=\"_blank\" rel=\"noopener\" class=\"mw-video-link\">" + esc(e.videoUrl) + "</a>" +
        " <button type=\"button\" class=\"mini-btn\" data-action=\"mw-ex-copy-video\" data-id=\"" + esc(e.id) + "\" title=\"" + esc(T("myworkouts.ex.copyVideoTitle")) + "\">" + esc(T("myworkouts.common.copy")) + "</button></div></section>";
    }
    return out;
  }

  function exerciseListForUI() {
    var query = String(state.mwExSearch || "").trim().toLowerCase();
    var list = MW().exercises(state.mwExArchived === true).slice();
    if (query) {
      list = list.filter(function (e) {
        var ln = exName(e).toLowerCase();
        var rn = String(e.name || "").toLowerCase();
        if (ln.indexOf(query) !== -1 || rn.indexOf(query) !== -1) return true;
        return (e.muscles || []).some(function (m) {
          return String(m || "").toLowerCase().indexOf(query) !== -1 || muscleLabel(m).toLowerCase().indexOf(query) !== -1;
        });
      });
    }
    if (state.mwExMuscle === "__none__") list = list.filter(function (e) { return !(e.muscles || []).length; });
    else if (state.mwExMuscle) list = list.filter(function (e) { return (e.muscles || []).indexOf(state.mwExMuscle) !== -1; });
    if (state.mwExFavorites === true) list = list.filter(function (e) { return e.favorite === true; });
    var dir = state.mwExSort === "za" ? -1 : 1;
    var loc = locale();
    return list.sort(function (a, b) { return exName(a).localeCompare(exName(b), loc) * dir; });
  }

  function exerciseRowsHTML() {
    var list = exerciseListForUI();
    if (!list.length) {
      return "<div class=\"empty-state card\"><h2>" + esc(T("myworkouts.common.noMatches")) + "</h2><p>" + esc(T("myworkouts.ex.noMatchDesc")) + "</p></div>";
    }
    var openMap = state.mwExOpen || {};
    var groups = {};
    list.forEach(function (e) {
      var category = primaryMuscle(e);
      if (!groups[category]) groups[category] = [];
      groups[category].push(e);
    });
    var loc = locale();
    var categories = Object.keys(groups).sort(function (a, b) {
      if (a === "Uncategorized") return 1;
      if (b === "Uncategorized") return -1;
      return muscleLabel(a).localeCompare(muscleLabel(b), loc);
    });
    return categories.map(function (category) {
      var rows = groups[category];
      return "<section class=\"mw-ex-group\" data-category=\"" + esc(category) + "\">" +
        "<h2 class=\"mw-ex-group-title\">" + esc(muscleLabel(category)) + " <span class=\"mw-ex-group-count\">" + rows.length + "</span></h2>" +
        "<div class=\"mw-list\">" + rows.map(function (e) { return exerciseRowHTML(e, openMap); }).join("") + "</div></section>";
    }).join("");
  }

  function exerciseMetaHTML(e) {
    var bits = [];
    bits.push((e.muscles || []).length ? esc(muscleList(e.muscles).join(", ")) : esc(T("myworkouts.common.uncategorized")));
    if (e.difficulty != null) bits.push(esc(T("myworkouts.ex.metaDifficulty", { n: e.difficulty })));
    var eq = exEquip(e);
    if (eq) bits.push(esc(eq));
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
    var loc = locale();
    sugg.sort(function (a, b) { return muscleLabel(a).localeCompare(muscleLabel(b), loc); });
    var extra = (selected || []).filter(function (m) { return sugg.indexOf(m) === -1; });
    var customId = opts.customId || "mwExMusclesCustom";
    return "<div class=\"mw-checkgrid\">" + sugg.map(function (m) {
      return "<label class=\"mw-check\"><input type=\"checkbox\" name=\"muscles\" value=\"" + esc(m) + "\"" + (sel[m] ? " checked" : "") + "> " + esc(muscleLabel(m)) + "</label>";
    }).join("") + "</div>" +
      "<input class=\"input\" id=\"" + esc(customId) + "\" type=\"text\" placeholder=\"" + esc(opts.placeholder || T("myworkouts.ex.otherMusclesPlaceholder")) + "\" value=\"" + esc(extra.join(", ")) + "\">";
  }

  function readMusclesFromForm(f, customId, previous) {
    var current = Array.from(f.querySelectorAll('input[name="muscles"]:checked')).map(function (c) { return c.value; });
    var customInput = f.querySelector("#" + (customId || "mwExMusclesCustom"));
    var custom = customInput ? customInput.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : [];
    custom.forEach(function (m) { if (current.indexOf(m) === -1) current.push(m); });
    var ordered = [];
    (previous || []).forEach(function (m) {
      if (current.indexOf(m) !== -1 && ordered.indexOf(m) === -1) ordered.push(m);
    });
    current.forEach(function (m) { if (ordered.indexOf(m) === -1) ordered.push(m); });
    return ordered;
  }

  function optField(title, bodyHTML, isOpen) {
    return "<details class=\"mw-coll mw-form-coll\"" + (isOpen ? " open" : "") + "><summary><span>" + title + "</span><span class=\"mw-plus\" aria-hidden=\"true\"></span></summary><div class=\"mw-coll-body\">" + bodyHTML + "</div></details>";
  }

  function diffRangeHTML(inputId, current) {
    var n = Number(current) || 0;
    if (n < 0 || n > 5) n = 0;
    var label = n === 0 ? T("myworkouts.common.notSet") : n + " / 5";
    return "<div class=\"mw-range-row\"><input class=\"mw-range\" type=\"range\" id=\"" + inputId + "\" min=\"0\" max=\"5\" step=\"1\" value=\"" + n + "\" aria-label=\"" + esc(T("myworkouts.ex.difficulty")) + "\"><span class=\"mw-range-val\" id=\"" + inputId + "Val\">" + esc(label) + "</span></div>";
  }
  function wireDiffRange(root, inputId) {
    var r = root.querySelector("#" + inputId);
    if (!r) return;
    r.addEventListener("input", function () {
      var n = Number(r.value) || 0;
      var v = root.querySelector("#" + inputId + "Val");
      if (v) v.textContent = n === 0 ? T("myworkouts.common.notSet") : n + " / 5";
    });
  }
  function rangeOrEmpty(form, inputId) {
    var r = form.querySelector("#" + inputId);
    if (!r || r.value === "0" || r.value === "") return "";
    return r.value;
  }

  function exerciseFormHTML(values) {
    values = values || {};
    return "\n      <div class=\"mw-modal-title-row\"><h2>" + esc(values.id ? T("myworkouts.ex.editTitle") : T("myworkouts.ex.newTitle")) + "</h2><button type=\"button\" class=\"info-btn\" data-rt-help aria-label=\"" + esc(T("myworkouts.richtext.helpAria")) + "\" title=\"" + esc(T("myworkouts.richtext.title")) + "\">" + ICONS.info + "</button></div>\n      <p class=\"modal-sub\">" + esc(values.id ? T("myworkouts.ex.editSub") : T("myworkouts.ex.newSub")) + "</p>\n      <form id=\"mwExForm\">\n        <div class=\"field\"><label for=\"mwExName\">" + esc(T("myworkouts.ex.nameLabel")) + " *</label>\n          <input class=\"input\" id=\"mwExName\" name=\"name\" type=\"text\" maxlength=\"120\" required value=\"" + esc(values.name || "") + "\" placeholder=\"" + esc(T("myworkouts.ex.namePlaceholder")) + "\"></div>\n        " + optField(T("myworkouts.ex.targetMuscles") + " " + optSpan(), "<div class=\"field\">" + muscleCheckboxesHTML(values.muscles) + "</div>", (values.muscles || []).length) + "\n        <div class=\"field\"><label for=\"mwExDifficulty\">" + esc(T("myworkouts.ex.difficulty")) + " " + optSpan() + "</label>\n            " + diffRangeHTML("mwExDifficulty", values.difficulty) + "</div>\n        " + optField(T("myworkouts.ex.equipment") + " " + optSpan(), "<div class=\"field\"><label for=\"mwExEquipment\">" + esc(T("myworkouts.ex.equipment")) + "</label>\n            <input class=\"input\" id=\"mwExEquipment\" name=\"equipment\" type=\"text\" maxlength=\"200\" value=\"" + esc(values.equipment || "") + "\" placeholder=\"" + esc(T("myworkouts.ex.equipmentPlaceholder")) + "\"></div>", values.equipment) + "\n        " + optField(T("myworkouts.ex.videoLink") + " " + optSpan(), "<div class=\"field\"><label for=\"mwExVideo\">" + esc(T("myworkouts.ex.videoLink")) + "</label>\n          <input class=\"input\" id=\"mwExVideo\" name=\"videoUrl\" type=\"url\" inputmode=\"url\" maxlength=\"2000\" value=\"" + esc(values.videoUrl || "") + "\" placeholder=\"https://youtube.com/watch?v=...\"></div>", values.videoUrl) + "\n\n        " + optField(T("myworkouts.ex.description") + " " + optSpan(), "<div class=\"field\"><label for=\"mwExDesc\">" + esc(T("myworkouts.ex.description")) + "</label>\n          <textarea class=\"textarea\" id=\"mwExDesc\" name=\"description\" rows=\"2\" maxlength=\"2000\" placeholder=\"" + esc(T("myworkouts.ex.descPlaceholder")) + "\">" + esc(values.description || "") + "</textarea></div>", values.description) + "\n        " + optField(T("myworkouts.ex.instructions") + " " + optSpan(), "<div class=\"field\"><label for=\"mwExInstr\">" + esc(T("myworkouts.ex.instructions")) + "</label>\n          <textarea class=\"textarea\" id=\"mwExInstr\" name=\"instructions\" rows=\"3\" maxlength=\"5000\" placeholder=\"" + esc(T("myworkouts.ex.instrPlaceholder")) + "\">" + esc(values.instructions || "") + "</textarea></div>", values.instructions) + "\n        " + optField(T("myworkouts.ex.personalNotes") + " " + optSpan(), "<div class=\"field\"><label for=\"mwExNotes\">" + esc(T("myworkouts.ex.personalNotes")) + "</label>\n          <textarea class=\"textarea\" id=\"mwExNotes\" name=\"notes\" rows=\"2\" maxlength=\"5000\" placeholder=\"" + esc(T("myworkouts.ex.notesPlaceholder")) + "\">" + esc(values.notes || "") + "</textarea></div>", values.notes) + "\n        <p class=\"form-error\" id=\"mwExError\" role=\"alert\" aria-live=\"assertive\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + esc(values.id ? T("myworkouts.ex.saveChanges") : T("myworkouts.ex.create")) + "</button>\n        </div>\n      </form>";
  }

  function readExerciseForm(f, previousMuscles) {
    var muscles = readMusclesFromForm(f, "mwExMusclesCustom", previousMuscles);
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

  function localizedExerciseForForm(rec) {
    var out = Object.assign({}, rec || {});
    var c = cat();
    if (!rec || !c) return out;
    out.name = c.exerciseName(rec) || "";
    out.description = c.exerciseDescription(rec) || "";
    out.instructions = c.exerciseInstructions(rec) || "";
    out.notes = c.exerciseNotes(rec) || "";
    out.equipment = c.exerciseEquipment(rec) || "";
    return out;
  }

  /* Built-in records show localized text in the edit form; unchanged fields
   * map back to their canonical stored value on save so editing never writes
   * a translation into IndexedDB or corrupts user data. */
  function mapLocalizedExerciseBack(data, source) {
    if (!source || !cat()) return data;
    var c = cat();
    var pairs = {
      name: "exerciseName", description: "exerciseDescription",
      instructions: "exerciseInstructions", notes: "exerciseNotes", equipment: "exerciseEquipment"
    };
    Object.keys(pairs).forEach(function (k) {
      var shown = c[pairs[k]](source) || "";
      var raw = source[k] == null ? "" : source[k];
      if (data[k] === shown && shown !== raw) data[k] = raw;
    });
    return data;
  }

  function openExerciseForm(values) {
    var source = values && values.id ? (MW().getExercise(values.id) || values) : null;
    var display = source ? localizedExerciseForForm(source) : {};
    Focus.UI.openModal(exerciseFormHTML(display), {
      onOpen: function (m) {
        wireDiffRange(m, "mwExDifficulty");
        wireRichText(m, { toolbar: false });
        var help = m.querySelector("[data-rt-help]");
        if (help) help.addEventListener("click", function (e) {
          e.stopPropagation();
          if (Focus.UI.openInfoPop) Focus.UI.openInfoPop(help, richTextHelpHTML());
        });
      },
      onClose: function () {
        if (Focus.UI.closeInfoPopover) Focus.UI.closeInfoPopover();
      },
      onSubmit: function (f, ctl) {
        if (f._mwBusy) return;
        var err = f.querySelector("#mwExError");
        clearMwError(err);
        var data = mapLocalizedExerciseBack(readExerciseForm(f, source && source.muscles), source);
        f._mwBusy = true;
        var done = function (res) {
          f._mwBusy = false;
          if (!res.ok) { showMwError(f, err, res.message, res.field, "#mwExName"); return; }
          ctl.close();
          Focus.UI.toast(values && values.id ? T("myworkouts.ex.updated") : T("myworkouts.ex.created"));
        };
        if (values && values.id) MW().updateExercise(values.id, data).then(done);
        else MW().createExercise(data).then(done);
      }
    });
  }


  function focusRowAction(action, id) {
    var btns = document.querySelectorAll('[data-action="' + action + '"]');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].dataset && btns[i].dataset.id === id) { try { btns[i].focus(); } catch (e) { /* ignore */ } return; }
    }
  }

  function toggleExerciseFavorite(id) {
    var ex = MW().getExercise(id);
    if (!ex) return Promise.resolve(null);
    return MW().setExerciseFavorite(id, !ex.favorite).then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return res; }
      Focus.UI.toast(res.exercise.favorite ? T("myworkouts.toast.addedFavorite") : T("myworkouts.toast.removedFavorite"));
      focusRowAction("mw-ex-favorite", id);
      return res;
    });
  }

  function copyExerciseVideo(id) {
    var ex = MW().getExercise(id);
    if (!ex || !ex.videoUrl) { Focus.UI.toast(T("myworkouts.toast.noVideo"), "warn"); return; }
    var done = function () { Focus.UI.toast(T("myworkouts.toast.videoCopied")); };
    var fail = function () { Focus.UI.toast(T("myworkouts.toast.copyFailed"), "warn"); };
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
    var refs = usageRefs(use);
    var nm = exName(e);
    if (refs.length) {
      // Blocked: explain where it is used and offer archive instead.
      Focus.UI.openModal("\n        <h2>" + esc(T("myworkouts.ex.cantDeleteTitle", { name: nm })) + "</h2>\n        <p class=\"modal-sub\">" + esc(T("myworkouts.ex.cantDeleteDesc", { refs: refs.join(" · ") })) + "</p>\n        <div class=\"modal-actions\">\n          <button class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n          <button class=\"btn btn-primary\" data-action=\"mw-ex-archive\" data-id=\"" + esc(e.id) + "\" data-from-modal=\"1\">📦 " + esc(T("myworkouts.common.archiveInstead")) + "</button>\n        </div>");
      return;
    }
    Focus.UI.confirmDialog({
      title: T("myworkouts.ex.deleteTitle"),
      message: T("myworkouts.ex.deleteMsg", { name: nm }),
      onConfirm: function () { MW().deleteExercise(id).then(function () { Focus.UI.toast(T("myworkouts.ex.deleted")); }); }
    });
  }

  function archiveExerciseFlow(id, fromModal) {
    var e = MW().getExercise(id);
    if (!e) return;
    MW().archiveExercise(id, !e.archived).then(function () {
      if (fromModal) Focus.UI.closeModal();
      Focus.UI.toast(e.archived ? T("myworkouts.toast.exUnarchived") : T("myworkouts.toast.exArchived"));
    });
  }

  /* ---------------- Workout Groups tab (Stage 3: reusable groups) ---------------- */

  function groupsHTML() {
    var search = state.mwGrSearch || "";
    var showArch = state.mwGrArchived === true;
    var showFav = state.mwGrFavorites === true;
    return "\n      <div class=\"mw-toolbar\">\n        <input class=\"input search\" id=\"mwGrSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.groups.searchPlaceholder")) + "\" value=\"" + esc(search) + "\" aria-label=\"" + esc(T("myworkouts.groups.searchAria")) + "\">\n        <button class=\"btn btn-primary\" data-action=\"mw-gr-create\">" + icon("plus") + " " + esc(T("myworkouts.groups.new")) + "</button>\n      </div>\n      <div class=\"mw-filter-checks\"><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwGrArchived\"" + (showArch ? " checked" : "") + "> " + esc(T("myworkouts.common.showArchived")) + "</label><label class=\"mw-check\"><input type=\"checkbox\" id=\"mwGrFavorites\"" + (showFav ? " checked" : "") + "> " + esc(T("myworkouts.common.showFavorites")) + "</label></div>\n      <div class=\"mw-list mw-ex-groups\" id=\"mwGrList\">" + groupRowsHTML() + "</div>";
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
    var displayName = groupName(g);
    var favLabel = g.favorite ? T("myworkouts.common.removeFavorite") : T("myworkouts.common.addFavorite");
    var favAria = g.favorite ? T("myworkouts.row.removeFavoriteOf", { name: displayName }) : T("myworkouts.row.addFavoriteOf", { name: displayName });
    var openAria = T("myworkouts.row.openEditorOf", { name: displayName });
    var archAria = g.archived ? T("myworkouts.row.unarchiveOf", { name: displayName }) : T("myworkouts.row.archiveOf", { name: displayName });
    var delAria = T("myworkouts.row.deleteOf", { name: displayName });
    return "<div class=\"card mw-row mw-gr-card" + (g.archived ? " is-archived" : "") + (open ? " is-open" : "") + "\" data-gr-id=\"" + esc(g.id) + "\">" +
      "<div class=\"mw-row-main mw-gr-head\" data-action=\"mw-gr-toggle\" data-id=\"" + esc(g.id) + "\" role=\"button\" tabindex=\"0\" aria-expanded=\"" + (open ? "true" : "false") + "\" aria-controls=\"" + detailsId + "\">" +
      "<div><b>" + esc(displayName) + "</b>" +
      (g.archived ? " <span class=\"badge mw-arch-badge\">" + esc(T("myworkouts.common.archived")) + "</span>" : "") +
      "<p class=\"desc\">" + groupMetaHTML(g) + "</p></div>" +
      "<div class=\"mw-row-actions\">" +
      "<button class=\"mini-btn mw-fav-btn" + (g.favorite ? " is-fav" : "") + "\" data-action=\"mw-gr-favorite\" data-id=\"" + esc(g.id) + "\" title=\"" + esc(favLabel) + "\" aria-label=\"" + esc(favAria) + "\" aria-pressed=\"" + (g.favorite ? "true" : "false") + "\">" + icon("star") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-gr-open\" data-id=\"" + esc(g.id) + "\" title=\"" + esc(T("myworkouts.groups.openEditor")) + "\" aria-label=\"" + esc(openAria) + "\">" + icon("pencil") + "</button>" +
      "<button class=\"mini-btn\" data-action=\"mw-gr-archive\" data-id=\"" + esc(g.id) + "\" title=\"" + esc(g.archived ? T("myworkouts.common.unarchive") : T("myworkouts.common.archive")) + "\" aria-label=\"" + esc(archAria) + "\">" + (g.archived ? "↩" : "📦") + "</button>" +
      "<button class=\"mini-btn danger\" data-action=\"mw-gr-delete\" data-id=\"" + esc(g.id) + "\" title=\"" + esc(T("myworkouts.common.delete")) + "\" aria-label=\"" + esc(delAria) + "\">" + icon("trash") + "</button>" +
      icon("chevron", "mw-gr-chev") +
      "</div></div>" +
      "<div class=\"mw-gr-details\" id=\"" + detailsId + "\" aria-hidden=\"" + (open ? "false" : "true") + "\"" + (open ? "" : " inert") + "><div class=\"mw-gr-details-inner\">" + groupDetailsHTML(g, items, use) + "</div></div>" +
      "</div>";
  }

  function groupRowsHTML() {
    var q = (state.mwGrSearch || "").trim().toLowerCase();
    var list = MW().groups(state.mwGrArchived === true);
    if (state.mwGrFavorites === true) list = list.filter(function (g) { return g.favorite === true; });
    if (q) list = list.filter(function (g) { return groupName(g).toLowerCase().indexOf(q) !== -1 || String(g.name || "").toLowerCase().indexOf(q) !== -1; });
    var loc = locale();
    list = list.slice().sort(function (a, b) { return groupName(a).localeCompare(groupName(b), loc); });
    if (!list.length) {
      return "<div class=\"empty-state card\"><h2>" + esc(T("myworkouts.common.noMatches")) + "</h2><p>" + esc(T("myworkouts.groups.noMatchDesc")) + "</p></div>";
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
      return muscleLabel(a).localeCompare(muscleLabel(b), loc);
    });
    return categories.map(function (category) {
      var rows = grouped[category];
      return "<section class=\"mw-ex-group mw-gr-group\" data-category=\"" + esc(category) + "\">" +
        "<h2 class=\"mw-ex-group-title\">" + esc(muscleLabel(category)) + " <span class=\"mw-ex-group-count\">" + rows.length + "</span></h2>" +
        "<div class=\"mw-list\">" + rows.map(function (g) { return groupRowHTML(g, openMap); }).join("") + "</div></section>";
    }).join("");
  }

  function groupMetaHTML(g) {
    var bits = [T("myworkouts.common.exerciseCount", { count: (g.items || []).length })];
    if ((g.muscles || []).length) bits.push(muscleList(g.muscles).join(", "));
    return bits.map(esc).join(" · ");
  }

  function groupItemConfigHTML(it) {
    var parts = [];
    if (it.sets != null) parts.push("<span class=\"mw-gr-step-val\">" + esc(T("myworkouts.config.sets", { count: Number(it.sets) })) + "</span>");
    if (it.mode === "reps" && it.reps != null) {
      parts.push("<span class=\"mw-gr-step-reps\">" + esc(T("myworkouts.config.reps", { count: Number(it.reps) })) + "</span>");
    } else if (it.mode === "duration" && it.durationSec != null) {
      parts.push("<span class=\"mw-gr-step-val\">× " + esc(Focus.MyWorkoutsModels.formatDuration(it.durationSec)) + "</span>");
    }
    if (it.weight != null) {
      var w = Math.round(Number(it.weight) * 100) / 100;
      parts.push("<span class=\"mw-gr-step-val\">" + esc(fmtNum(w) + " " + (it.weightUnit || "kg")) + "</span>");
    }
    return parts.length ? parts.join(" · ") : esc(T("myworkouts.config.notConfigured"));
  }

  function groupDetailsHTML(g, items, use) {
    var meta = [];
    if (g.difficulty != null) meta.push(T("myworkouts.ex.detailDifficulty", { n: g.difficulty }));
    if (use && use.plans.length) meta.push(T("myworkouts.groups.usedInPlans", { count: use.plans.length }));
    var out = "";
    if (meta.length) out += "<p class=\"mw-gr-detail-meta\">" + esc(meta.join(" · ")) + "</p>";
    var desc = groupDesc(g);
    if (desc) {
      out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.groups.notes")) + "</h3><p class=\"mw-gr-notes\">" + richText(desc) + "</p></section>";
    }
    if (items.length) {
      out += "<section class=\"mw-gr-detail-section\"><h3 class=\"mw-gr-detail-title\">" + esc(T("myworkouts.groups.exercisesInOrder")) + "</h3><ol class=\"mw-gr-steps\">";
      items.forEach(function (it, idx) {
        var ex = MW().getExercise(it.exerciseId);
        var name = ex ? exName(ex) : T("myworkouts.common.missingExercise");
        var cfg = groupItemConfigHTML(it);
        var note = cat() ? cat().groupItemNote(g.id, it.exerciseId, it.notes || "") : it.notes;
        var eDesc = ex ? exDesc(ex) : "";
        var eInstr = ex ? exInstr(ex) : "";
        out += "<li class=\"mw-gr-step\">" +
          "<div class=\"mw-gr-step-head\"><span class=\"mw-gr-step-num\">" + (idx + 1) + "</span><span class=\"mw-gr-step-name\">" + esc(name) + "</span><span class=\"mw-gr-step-config\">" + cfg + "</span></div>" +
          (it.notes ? "<p class=\"mw-gr-step-note\"><b>" + esc(T("myworkouts.common.note")) + ":</b> " + richText(note || it.notes) + "</p>" : "") +
          (eDesc ? "<p class=\"mw-gr-step-desc\">" + richText(eDesc) + "</p>" : "") +
          (eInstr ? "<p class=\"mw-gr-step-how\"><b>" + esc(T("myworkouts.common.how")) + ":</b> " + richText(eInstr) + "</p>" : "") +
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
      if (details) {
        details.setAttribute("aria-hidden", String(!open));
        if (open) details.removeAttribute("inert");
        else details.setAttribute("inert", "");
      }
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
      if (details) {
        details.setAttribute("aria-hidden", String(!open));
        if (open) details.removeAttribute("inert");
        else details.setAttribute("inert", "");
      }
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
      if (details) {
        details.setAttribute("aria-hidden", String(!open));
        if (open) details.removeAttribute("inert");
        else details.setAttribute("inert", "");
      }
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
      if (details) {
        details.setAttribute("aria-hidden", String(!open));
        if (open) details.removeAttribute("inert");
        else details.setAttribute("inert", "");
      }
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
    return "\n      <h2>" + esc(g.id ? T("myworkouts.groups.editTitle") : T("myworkouts.groups.newTitle")) + "</h2>\n      <p class=\"modal-sub\">" + esc(T("myworkouts.groups.editorSub")) + "</p>\n      <form id=\"mwGrForm\">\n        <div class=\"field\"><label for=\"mwGrName\">" + esc(T("myworkouts.groups.nameLabel")) + " *</label>\n          <input class=\"input\" id=\"mwGrName\" name=\"name\" type=\"text\" maxlength=\"120\" required value=\"" + esc(g.name || "") + "\" placeholder=\"" + esc(T("myworkouts.groups.namePlaceholder")) + "\"></div>\n        " + optField(T("myworkouts.ex.targetMuscles") + " " + optSpan(), "<div class=\"field\">" + muscleCheckboxesHTML(g.muscles, { includeMixed: true, customId: "mwGrMusclesCustom", placeholder: T("myworkouts.ex.otherMusclesPlaceholder") }) + "<p class=\"mw-hint\">" + esc(T("myworkouts.groups.mixedHint")) + "</p></div>", (g.muscles || []).length) + "\n        <div class=\"field\"><label for=\"mwGrDifficulty\">" + esc(T("myworkouts.ex.difficulty")) + " " + optSpan() + "</label>\n            " + diffRangeHTML("mwGrDifficulty", g.difficulty) + "</div>\n        <div class=\"field\"><label for=\"mwGrDesc\">" + esc(T("myworkouts.ex.description")) + " " + optSpan() + "</label>\n          <textarea class=\"textarea\" id=\"mwGrDesc\" rows=\"2\" maxlength=\"2000\" placeholder=\"" + esc(T("myworkouts.groups.descPlaceholder")) + "\">" + esc(g.description || "") + "</textarea></div>\n        <div class=\"field mw-gr-section mw-gr-add-section\"><label for=\"mwGrAddSearch\">" + esc(T("myworkouts.groups.exercisesToAdd")) + "</label>\n          <div class=\"mw-exbox mw-gr-addbox\">\n            <input class=\"input mw-searchrow\" id=\"mwGrAddSearch\" type=\"search\" placeholder=\"" + esc(T("myworkouts.groups.searchLibraryPlaceholder")) + "\" aria-label=\"" + esc(T("myworkouts.groups.searchLibraryAria")) + "\">\n            <div id=\"mwGrAddResults\" class=\"mw-addresults\"></div>\n          </div>\n        </div>\n        <div class=\"field mw-gr-section mw-gr-sel-section\"><label>" + esc(T("myworkouts.groups.selectedExercises")) + " <span class=\"mw-gr-selcount\" id=\"mwGrSelCount\">" + items.length + "</span></label>\n          <div class=\"mw-exbox mw-gr-selbox\">\n            <div id=\"mwGrEntries\" class=\"mw-exentries\">" + items.map(entryRowHTML).join("") + "</div>\n            <p class=\"mw-hint\" id=\"mwGrEmptyHint\"" + (items.length ? " hidden" : "") + ">" + esc(T("myworkouts.groups.emptyEditorHint")) + " <button type=\"button\" class=\"linkbtn\" data-action=\"mw-goto-exercises\">" + esc(T("myworkouts.groups.emptyEditorLink")) + "</button>.</p>\n          </div>\n        </div>\n        <p class=\"form-error\" id=\"mwGrError\" role=\"alert\" aria-live=\"assertive\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + esc(g.id ? T("myworkouts.groups.saveBtn") : T("myworkouts.groups.createBtn")) + "</button>\n        </div>\n      </form>";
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
    if (label) label.textContent = valid === "duration" ? T("myworkouts.common.seconds") : T("myworkouts.common.reps");
    var input = row.querySelector('[data-f="measure"]');
    if (input) {
      input.max = valid === "duration" ? "43200" : "1000";
      input.placeholder = valid === "duration" ? T("myworkouts.placeholder.seconds") : T("myworkouts.placeholder.reps");
    }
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
    var name = ex ? exName(ex) : T("myworkouts.common.missingExercise");
    var mode = it.mode === "reps" || it.mode === "duration" ? it.mode : "";
    var measure = mode === "reps" ? it.reps : (mode === "duration" ? it.durationSec : null);
    var hasWeight = it.weight != null;
    var note = it.notes || "";
    var hasNote = !!String(note).trim();
    var radioName = "mwGrMode-" + esc(it.exerciseId);
    var measureLabel = mode === "duration" ? T("myworkouts.common.seconds") : T("myworkouts.common.reps");
    var measurePlaceholder = mode === "duration" ? T("myworkouts.placeholder.seconds") : T("myworkouts.placeholder.reps");
    return "<div class=\"mw-entry\" data-exid=\"" + esc(it.exerciseId) + "\" data-gr-mode=\"" + mode + "\">" +
      "<div class=\"mw-entry-main\">" +
      "<b>" + esc(name) + "</b>" +
      "<div class=\"mw-entry-grid mw-gr-grid\">" +
      "<label class=\"mw-entry-field mw-gr-sets\"><span class=\"mw-gr-label\">" + esc(T("myworkouts.common.sets")) + "</span><input class=\"input input-sm\" data-f=\"sets\" type=\"number\" min=\"1\" max=\"100\" step=\"1\" placeholder=\"—\" value=\"" + (it.sets == null ? "" : it.sets) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-mode\"><span class=\"mw-gr-label\">" + esc(T("myworkouts.common.mode")) + "</span>" +
      "<div class=\"mw-radio-row\" role=\"radiogroup\" aria-label=\"" + esc(T("myworkouts.groups.modeFor", { name: name })) + "\">" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"reps\"" + (mode === "reps" ? " checked" : "") + "><span>" + esc(T("myworkouts.common.reps")) + "</span></label>" +
      "<label class=\"mw-radio\"><input type=\"radio\" name=\"" + radioName + "\" data-f=\"mode\" value=\"duration\"" + (mode === "duration" ? " checked" : "") + "><span>" + esc(T("myworkouts.common.duration")) + "</span></label>" +
      "</div></div>" +
      "<label class=\"mw-entry-field mw-gr-measure\" data-gr-measure" + (mode ? "" : " hidden") + "><span class=\"mw-gr-label\" data-gr-measure-label>" + esc(measureLabel) + "</span>" +
      "<input class=\"input input-sm\" data-f=\"measure\" type=\"number\" min=\"1\" max=\"" + (mode === "duration" ? "43200" : "1000") + "\" step=\"1\" placeholder=\"" + esc(measurePlaceholder) + "\" value=\"" + (measure == null ? "" : measure) + "\"></label>" +
      "<div class=\"mw-entry-field mw-gr-weight\">" +
      "<label class=\"mw-check mw-gr-weight-check\"><span>" + esc(T("myworkouts.common.weight")) + "</span><input type=\"checkbox\" data-f=\"weightOn\"" + (hasWeight ? " checked" : "") + "></label>" +
      "<div class=\"input-with-unit mw-gr-weight-box\" data-gr-weight-box" + (hasWeight ? "" : " hidden") + ">" +
      "<input class=\"input input-sm\" data-f=\"weight\" type=\"number\" min=\"0.1\" max=\"2205\" data-max-digits=\"4\" step=\"any\" placeholder=\"" + esc(T("myworkouts.placeholder.weight")) + "\" value=\"" + (it.weight == null ? "" : it.weight) + "\">" +
      "<select class=\"select input-sm\" data-f=\"weightUnit\" aria-label=\"" + esc(T("myworkouts.common.weightUnit")) + "\">" + weightUnitOpts(weightUnitDefault(it)) + "</select>" +
      "</div></div>" +
      "</div>" +
      "<textarea class=\"textarea input-sm mw-entry-note\" data-f=\"notes\" rows=\"2\" maxlength=\"1000\" placeholder=\"" + esc(T("myworkouts.ex.notePlaceholder")) + "\" aria-label=\"" + esc(T("myworkouts.groups.noteFor", { name: name })) + "\"" + (hasNote ? "" : " hidden") + ">" + esc(note) + "</textarea>" +
      "<div class=\"mw-entry-foot\">" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-move\" data-exid=\"" + esc(it.exerciseId) + "\" data-dir=\"-1\" title=\"" + esc(T("myworkouts.common.moveUp")) + "\">↑</button>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-move\" data-exid=\"" + esc(it.exerciseId) + "\" data-dir=\"1\" title=\"" + esc(T("myworkouts.common.moveDown")) + "\">↓</button>" +
      "<button type=\"button\" class=\"mini-btn mw-note-btn" + (hasNote ? " is-active" : "") + "\" data-action=\"mw-gr-toggle-note\" aria-expanded=\"" + (hasNote ? "true" : "false") + "\" title=\"" + esc(T("myworkouts.common.notes")) + "\" aria-label=\"" + esc(T("myworkouts.groups.notesFor", { name: name })) + "\">📝</button>" +
      "<button type=\"button\" class=\"mini-btn danger\" data-action=\"mw-gr-remove-entry\" data-exid=\"" + esc(it.exerciseId) + "\" title=\"" + esc(T("myworkouts.common.remove")) + "\">" + icon("trash") + "</button>" +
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
    if (q) cands = cands.filter(function (e) {
      var ln = exName(e).toLowerCase();
      return ln.indexOf(q) !== -1 || String(e.name || "").toLowerCase().indexOf(q) !== -1 || (e.muscles || []).some(function (m) { return String(m || "").toLowerCase().indexOf(q) !== -1 || muscleLabel(m).toLowerCase().indexOf(q) !== -1; });
    });
    box.innerHTML = cands.length ? cands.map(function (e) {
      var en = exName(e);
      return "<div class=\"mw-addrow-wrap\">" +
        "<button type=\"button\" class=\"mw-addrow\" data-action=\"mw-gr-add\" data-exid=\"" + esc(e.id) + "\"><b>" + esc(en) + "</b><span>" + ((e.muscles || []).length ? esc(muscleList(e.muscles).join(", ")) : esc(T("myworkouts.common.uncategorized"))) + "</span><span class=\"mw-add\">+ " + esc(T("myworkouts.common.add")) + "</span></button>" +
        "<button type=\"button\" class=\"mini-btn\" data-action=\"mw-gr-view\" data-exid=\"" + esc(e.id) + "\" title=\"" + esc(T("myworkouts.ex.viewDescription")) + "\" aria-label=\"" + esc(T("myworkouts.ex.viewDescriptionOf", { name: en })) + "\" aria-expanded=\"false\">" + icon("eye") + "</button>" +
        "<div class=\"mw-adddesc\" hidden>" + grAddDescHTML(e) + "</div></div>";
    }).join("") : "<p class=\"mw-hint\">" + esc(q ? T("myworkouts.groups.noAddMatches") : T("myworkouts.groups.allInGroup")) + "</p>";
  }

  /** Read-only inline preview for the group-editor add list: description
   *  without leaving the editor (a modal would replace it and drop edits). */
  function grAddDescHTML(e) {
    var out = "";
    var meta = [];
    if ((e.muscles || []).length) meta.push(esc(muscleList(e.muscles).join(", ")));
    if (e.difficulty != null) meta.push(esc(T("myworkouts.ex.metaDifficulty", { n: e.difficulty })));
    var eq = exEquip(e);
    if (eq) meta.push(esc(eq));
    if (meta.length) out += "<p>" + meta.join(" · ") + "</p>";
    var desc = exDesc(e), instr = exInstr(e);
    if (desc) out += "<p>" + richText(desc) + "</p>";
    if (instr) out += "<p><b>" + esc(T("myworkouts.common.how")) + ":</b> " + richText(instr) + "</p>";
    if (!out) out = "<p>" + esc(T("myworkouts.ex.noDescriptionAdd")) + "</p>";
    return out;
  }

  function toggleGrPreview(btn) {
    var wrap = btn ? btn.closest(".mw-addrow-wrap") : null;
    var desc = wrap ? wrap.querySelector(".mw-adddesc") : null;
    if (!desc) return;
    desc.hidden = !desc.hidden;
    btn.setAttribute("aria-expanded", String(!desc.hidden));
  }

  function localizedGroupForForm(rec) {
    var out = Object.assign({}, rec || {});
    var c = cat();
    if (!rec || !c) return out;
    out.name = c.groupName(rec) || "";
    out.description = c.groupDescription(rec) || "";
    out.items = (rec.items || []).map(function (it) {
      var copy = Object.assign({}, it);
      copy.notes = c.groupItemNote(rec.id, it.exerciseId, it.notes || "") || "";
      return copy;
    });
    return out;
  }

  function mapGroupPayloadBack(payload, source) {
    if (!source || !cat()) return payload;
    var c = cat();
    var shownName = c.groupName(source) || "";
    if (payload.name === shownName && shownName !== (source.name || "")) payload.name = source.name || "";
    var shownDesc = c.groupDescription(source) || "";
    if (payload.description === shownDesc && shownDesc !== (source.description || "")) payload.description = source.description || "";
    var rawByEx = {};
    (source.items || []).forEach(function (it) { rawByEx[it.exerciseId] = it; });
    payload.items.forEach(function (it) {
      var raw = rawByEx[it.exerciseId];
      if (!raw) return;
      var rawNote = raw.notes || "";
      var shownNote = c.groupItemNote(source.id, it.exerciseId, rawNote) || "";
      if (it.notes === shownNote && shownNote !== rawNote) it.notes = rawNote;
    });
    return payload;
  }

  function openGroupEditor(id) {
    var source = id ? MW().getGroup(id) : null;
    if (id && !source) { Focus.UI.toast(T("myworkouts.toast.groupGone"), "warn"); return; }
    editingGroupId = id || null;
    var display = source ? localizedGroupForForm(source) : null;
    Focus.UI.openModal(groupEditorHTML(display), {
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
        if (f._mwBusy) return;
        var err = f.querySelector("#mwGrError");
        clearMwError(err);
        var muscles = readMusclesFromForm(f, "mwGrMusclesCustom", source && source.muscles);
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
        var payload = mapGroupPayloadBack({
          name: f.querySelector("#mwGrName").value,
          description: f.querySelector("#mwGrDesc").value,
          muscles: muscles,
          difficulty: rangeOrEmpty(f, "mwGrDifficulty"),
          items: items
        }, source);
        f._mwBusy = true;
        var done = function (res) {
          f._mwBusy = false;
          if (!res.ok) { showMwError(f, err, res.message, res.field, "#mwGrName, #mwGrEntries .mw-entry input"); return; }
          ctl.close();
          Focus.UI.toast(editingGroupId ? T("myworkouts.groups.updated") : T("myworkouts.groups.created"));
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
    var nm = groupName(g);
    if (use.plans.length) {
      var names = {};
      use.plans.forEach(function (u) {
        var p = u.planId ? MW().getPlan(u.planId) : null;
        var pn = p ? planName(p) : u.planName;
        if (pn) names[pn] = true;
      });
      Focus.UI.openModal("\n        <h2>" + esc(T("myworkouts.groups.cantDeleteTitle", { name: nm })) + "</h2>\n        <p class=\"modal-sub\">" + esc(T("myworkouts.groups.cantDeleteDesc", { refs: Object.keys(names).join(" · ") })) + "</p>\n        <div class=\"modal-actions\">\n          <button class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n          <button class=\"btn btn-primary\" data-action=\"mw-gr-archive\" data-id=\"" + esc(g.id) + "\" data-from-modal=\"1\">📦 " + esc(T("myworkouts.common.archiveInstead")) + "</button>\n        </div>");
      return;
    }
    Focus.UI.confirmDialog({
      title: T("myworkouts.groups.deleteTitle"),
      message: T("myworkouts.groups.deleteMsg", { name: nm }),
      onConfirm: function () { MW().deleteGroup(id).then(function () { Focus.UI.toast(T("myworkouts.groups.deleted")); }); }
    });
  }

  function toggleGroupFavorite(id) {
    var g = MW().getGroup(id);
    if (!g) return Promise.resolve(null);
    return MW().setGroupFavorite(id, !g.favorite).then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return res; }
      Focus.UI.toast(res.group.favorite ? T("myworkouts.toast.addedFavorite") : T("myworkouts.toast.removedFavorite"));
      focusRowAction("mw-gr-favorite", id);
      return res;
    });
  }

  function archiveGroupFlow(id, fromModal) {
    var g = MW().getGroup(id);
    if (!g) return;
    MW().archiveGroup(id, !g.archived).then(function () {
      if (fromModal) Focus.UI.closeModal();
      Focus.UI.toast(g.archived ? T("myworkouts.toast.groupUnarchived") : T("myworkouts.toast.groupArchived"));
    });
  }

  /* ---------------- Weekly plan templates (Stage 4: CRUD + default) ---------------- */

  function planFormHTML(values) {
    values = values || {};
    return "\n      <h2>" + esc(values.id ? T("myworkouts.plan.editTitle") : T("myworkouts.plan.newTitle")) + "</h2>\n      <p class=\"modal-sub\">" + esc(T("myworkouts.plan.formSub")) + "</p>\n      <form id=\"mwPlanForm\">\n        <div class=\"field\"><label for=\"mwPlanName\">" + esc(T("myworkouts.plan.nameLabel")) + " *</label>\n          <input class=\"input\" id=\"mwPlanName\" type=\"text\" maxlength=\"120\" required value=\"" + esc(values.name || "") + "\" placeholder=\"" + esc(T("myworkouts.plan.namePlaceholder")) + "\"></div>\n        <div class=\"field\"><label for=\"mwPlanDiff\">" + esc(T("myworkouts.plan.generalDifficulty")) + " " + optSpan() + "</label>\n          " + diffRangeHTML("mwPlanDiff", values.difficulty) + "</div>\n        <div class=\"field\"><label for=\"mwPlanDesc\">" + esc(T("myworkouts.ex.description")) + " " + optSpan() + "</label>\n          <textarea class=\"textarea\" id=\"mwPlanDesc\" rows=\"2\" maxlength=\"2000\" placeholder=\"" + esc(T("myworkouts.plan.descPlaceholder")) + "\">" + esc(values.description || "") + "</textarea></div>\n        <p class=\"form-error\" id=\"mwPlanError\" role=\"alert\" aria-live=\"assertive\" hidden></p>\n        <div class=\"modal-actions\">\n          <button type=\"button\" class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n          <button type=\"submit\" class=\"btn btn-primary\">" + esc(values.id ? T("myworkouts.plan.saveBtn") : T("myworkouts.plan.createBtn")) + "</button>\n        </div>\n      </form>";
  }

  function localizedPlanForForm(rec) {
    var out = Object.assign({}, rec || {});
    if (!rec) return out;
    out.name = planName(rec) || "";
    out.description = planDesc(rec) || "";
    return out;
  }

  function mapPlanPayloadBack(payload, source) {
    if (!source) return payload;
    var shownName = planName(source) || "";
    if (payload.name === shownName && shownName !== (source.name || "")) payload.name = source.name || "";
    var shownDesc = planDesc(source) || "";
    if (payload.description === shownDesc && shownDesc !== (source.description || "")) payload.description = source.description || "";
    return payload;
  }

  function openPlanForm(values) {
    var source = values && values.id ? (MW().getPlan(values.id) || values) : null;
    var display = source ? localizedPlanForForm(source) : {};
    Focus.UI.openModal(planFormHTML(display), {
      onOpen: function (m) { wireDiffRange(m, "mwPlanDiff"); wireRichText(m); },
      onSubmit: function (f, ctl) {
        if (f._mwBusy) return;
        var err = f.querySelector("#mwPlanError");
        clearMwError(err);
        var payload = mapPlanPayloadBack({
          name: f.querySelector("#mwPlanName").value,
          description: f.querySelector("#mwPlanDesc").value,
          difficulty: rangeOrEmpty(f, "mwPlanDiff")
        }, source);
        f._mwBusy = true;
        var done = function (res) {
          f._mwBusy = false;
          if (!res.ok) { showMwError(f, err, res.message, res.field, "#mwPlanName"); return; }
          ctl.close();
          if (!values || !values.id) state.mwPlanId = res.plan.id;
          if (Focus.App && typeof Focus.App.renderCurrent === "function") Focus.App.renderCurrent();
          Focus.UI.toast(values && values.id ? T("myworkouts.plan.updated") : (res.isDefault ? T("myworkouts.plan.createdDefault") : T("myworkouts.plan.created")));
        };
        if (values && values.id) MW().updatePlan(values.id, payload).then(done);
        else MW().createPlan(payload).then(done);
      }
    });
  }

  function deletePlanFlow(id) {
    var p = MW().getPlan(id);
    if (!p) return;
    var pn = planName(p);
    var others = MW().plans().filter(function (x) { return x.id !== id; });
    var isDefault = MW().getDefaultPlanId() === id;
    if (isDefault && others.length) {
      var opts = others.map(function (o) { return "<option value=\"" + esc(o.id) + "\">" + esc(planName(o)) + "</option>"; }).join("");
      Focus.UI.openModal("\n        <h2>" + esc(T("myworkouts.plan.deleteDefaultTitle")) + "</h2>\n        <p class=\"modal-sub\">" + esc(T("myworkouts.plan.deleteDefaultDesc", { name: pn })) + "</p>\n        <form id=\"mwPlanDelForm\">\n          <div class=\"field\"><label for=\"mwPlanDelNext\">" + esc(T("myworkouts.plan.newDefault")) + "</label>\n            <select class=\"select\" id=\"mwPlanDelNext\">" + opts + "</select></div>\n          <p class=\"form-error\" id=\"mwPlanDelError\" role=\"alert\" aria-live=\"assertive\" hidden></p>\n          <div class=\"modal-actions\">\n            <button type=\"button\" class=\"btn btn-ghost\" data-close>" + esc(T("myworkouts.common.cancel")) + "</button>\n            <button type=\"submit\" class=\"btn btn-danger\">" + esc(T("myworkouts.plan.deleteSwitch")) + "</button>\n          </div>\n        </form>", {
        onSubmit: function (f, ctl) {
          var next = f.querySelector("#mwPlanDelNext").value;
          MW().deletePlan(id, { newDefaultId: next }).then(function (res) {
            if (!res.ok) { var e2 = f.querySelector("#mwPlanDelError"); e2.textContent = res.message; e2.hidden = false; return; }
            ctl.close();
            state.mwPlanId = next;
            if (Focus.App && typeof Focus.App.renderCurrent === "function") Focus.App.renderCurrent();
            Focus.UI.toast(T("myworkouts.plan.deletedDefaultMoved"));
          });
        }
      });
      return;
    }
    Focus.UI.confirmDialog({
      title: T("myworkouts.plan.deleteTitle"),
      message: isDefault
        ? T("myworkouts.plan.deleteOnlyMsg", { name: pn })
        : T("myworkouts.plan.deleteMsg", { name: pn }),
      danger: true,
      onConfirm: function () {
        MW().deletePlan(id).then(function () {
          if (state.mwPlanId === id) state.mwPlanId = null;
          if (Focus.App && typeof Focus.App.renderCurrent === "function") Focus.App.renderCurrent();
          Focus.UI.toast(T("myworkouts.plan.deleted"));
        });
      }
    });
  }

  function duplicatePlanFlow(id) {
    var p = MW().getPlan(id);
    if (!p) return Promise.resolve(null);
    return MW().duplicatePlan(id).then(function (res) {
      if (!res.ok) { Focus.UI.toast(res.message, "warn"); return; }
      state.mwPlanId = res.plan.id;
      if (Focus.App && typeof Focus.App.renderCurrent === "function") Focus.App.renderCurrent();
      Focus.UI.toast(T("myworkouts.plan.duplicated"));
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
    mwOpenDayNickname: openDayNickname, mwOpenDayCopy: openDayCopy, mwOpenDayClear: openDayClear,
    mwOpenInstanceEditor: openInstanceEditor, mwInstBlankRowHTML: blankInstanceRowHTML, mwInstMoveRow: moveInstRow,
    mwRefreshInstAddResults: refreshInstAddResults,
    mwDayExBlankRowHTML: blankDayExRowHTML, mwDayExMove: moveDayExRow, mwDayExRemove: removeDayExRow,
    mwRefreshDayExAddResults: refreshDayExAddResults
  });
})(window.Focus);
