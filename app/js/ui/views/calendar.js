/* =========================================================================
 * Focus.UI — calendar view
 * -------------------------------------------------------------------------
 * Year heatmap, month view and day panel. monthCellsHTML is shared
 * with the dashboard embed through Focus.UI.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/calendar.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const richText = Focus.UI.richText;
  const richPlain = Focus.UI.richPlain;
  const ICONS = Focus.UI.ICONS;
  const typeBadgesHTML = Focus.UI.typeBadgesHTML;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => { const i = I(); return i ? i.t(key, params) : key; };
  const monthName = (month) => (I() && I().monthLong) ? I().monthLong(month - 1) : St().MONTHS_LONG[month - 1];
  const workoutCountText = (n) => tr("views1.workoutCount", { count: Number(n), n: St().fmtNum(n) });

  /* =====================================================================
   * CALENDAR
   * =================================================================== */

  function renderCalendar() {
    const year = Focus.App.year();
    const all = Store().workouts;
    const seg = document.querySelectorAll("#calModeSeg .seg-btn");
    seg.forEach((b) => {
      const active = b.dataset.calMode === state.calMode;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const todayBtn = document.getElementById("calTodayBtn");
    if (todayBtn) {
      const todayISO = St().todayISO();
      const inCurrentMonth = state.calMode === "month" && Number(year) === St().yearOf(todayISO) && Number(state.calMonth) === St().monthOf(todayISO);
      todayBtn.hidden = inCurrentMonth;
    }
    document.getElementById("calLegend").innerHTML = `
      <span>${esc(tr("views1.calendar.legend.noWorkout"))}</span>
      ${[1, 2, 3, 4].map((l) => `<span class="lvl lvl-${l}"></span>`).join("")}
      <span>${esc(tr("views1.calendar.legend.moreIntense"))}</span>
      <span class="lvl lvl-rest" title="${esc(tr("views1.calendar.legend.plannedRecovery"))}"></span><span>${esc(tr("views1.calendar.legend.rest"))}</span>
      <span class="lvl lvl-missed" title="${esc(tr("views1.calendar.legend.endedNoWorkout"))}"></span><span>${esc(tr("views1.calendar.legend.missed"))}</span>`;

    const body = document.getElementById("calendarBody");
    if (state.calMode === "year") {
      body.innerHTML = yearHeatGrid(all, year, true);
    } else {
      renderMonthView();
    }
  }

  /* Empty year: no month cards at all, just the call to action. Used by the
   * year heatmap; Month mode keeps its toolbar and day grid. */
  function emptyYearHTML(year) {
    return `<div class="empty-state card big-card">
      <div class="es-icon">${ICONS.calendar}</div>
      <h2>${esc(tr("views1.calendar.empty.title", { year }))}</h2>
      <p>${esc(tr("views1.calendar.empty.body"))}</p>
      <button class="btn btn-primary" data-action="quick-add">${ICONS.plus} ${esc(tr("views1.calendar.empty.cta"))}</button>
    </div>`;
  }

  /* One shared day aggregation per render: month maps and goal statuses
   * derive from it instead of rescanning the full history per month.
   * Output is identical to Stats.monthDayMap / Stats.dailyGoalStatus. */
  function monthMapFromAgg(agg, year, month) {
    const map = new Map();
    for (let d = 1; d <= St().daysInMonth(year, month); d++) {
      const iso = year + "-" + String(month).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      const a = agg.get(iso);
      if (a) map.set(d, { level: St().intensityForCalories(a.calories), calories: a.calories, count: a.count, duration: a.duration });
    }
    return map;
  }
  function goalStatusFromAgg(agg, goals) {
    const g = goals || {};
    const hasCal = g.calPerDay != null;
    const hasTime = g.durPerDay != null;
    const out = new Map();
    if (!hasCal && !hasTime) return out;
    agg.forEach((a, iso) => {
      out.set(iso, {
        calHit: hasCal && a.calories >= g.calPerDay,
        timeHit: hasTime && a.duration >= g.durPerDay
      });
    });
    return out;
  }
  function yearHeatGrid(all, year, interactive) {
    const restSetNow = (Store().restDateSet) ? Store().restDateSet() : new Set();
    const ms = St().monthlyStats(all, year, restSetNow);
    // No active days this year: no month cards, just the empty state.
    if (ms.reduce((s, m) => s + m.activeDays, 0) === 0) return emptyYearHTML(year);
    const R = window.Focus && window.Focus.Recovery;
    const recCtx = (R && Store().recoveryCtx) ? Store().recoveryCtx() : null;
    const g = Store().settings.goals || {};
    // Independent per-day goal statuses (🔥 calories and ⏱️ time evaluated separately).
    const agg = St().dayAggregates(all);
    const gs = goalStatusFromAgg(agg, g);
    // Hoisted out of the 365-cell loop: today never changes mid-render.
    const todayISO = St().todayISO();
    const curYear = St().yearOf(todayISO);
    const curMonth = St().monthOf(todayISO);
    const curDay = St().dayOf(todayISO);
    // Index of the year's most consistent month (most active days) for the 🔥 badge.
    const bestIdx = ms.reduce((bi, m, i2) => (m.activeDays > ms[bi].activeDays ? i2 : bi), 0);
    // The single most intense day of the year (most calories) gets a subtle dot.
    let bestDayISO = null, bestCal = -1;
    for (let mo = 1; mo <= 12; mo++) {
      monthMapFromAgg(agg, year, mo).forEach((info, d) => {
        if (info.calories > bestCal) {
          bestCal = info.calories;
          bestDayISO = St().isoDate(year, mo, d);
        }
      });
    }
    const cards = ms.map((m, i) => {
      const map = monthMapFromAgg(agg, year, i + 1);
      let calCnt = 0, durCnt = 0;
      let firstHeatCell = false;
      const cells = [];
      const monthStart = St().isoDate(year, i + 1, 1);
      for (let pad = 0; pad < St().weekStartOffset(monthStart, Store().settings.weekStartsOn); pad++) {
        cells.push('<div class="day empty" aria-hidden="true"></div>');
      }
      for (let d = 1; d <= St().daysInMonth(year, i + 1); d++) {
        const info = map.get(d);
        const iso = St().isoDate(year, i + 1, d);
        const dayState = (R && recCtx) ? R.classifyDay(iso, recCtx) : (info ? "WORKOUT" : "EMPTY");
        const lvl = info ? info.level : 0;
        const hits = gs.get(iso);
        if (hits) { if (hits.calHit) calCnt++; if (hits.timeHit) durCnt++; }
        const isTodayCell = year === curYear && i + 1 === curMonth && d === curDay;
        const stateCls = dayState === "REST" ? "has-rest" : dayState === "MISSED" ? "is-missed" : "";
        const stateTitle = dayState === "REST" ? " · " + tr("views1.calendar.dayState.rest") : dayState === "MISSED" ? " · " + tr("views1.calendar.dayState.missed") : "";
        const dayTitle = info
          ? tr("views1.calendar.dayTitle.workout", { day: d, kcal: St().fmtNum(info.calories), workouts: workoutCountText(info.count) })
          : `${d}${stateTitle}`;
        const clickable = !!(info || dayState === "REST" || dayState === "MISSED");
        const heatAria = clickable ? (info
          ? tr("views1.calendar.heatDay.workout", { date: St().prettyDate(iso), workouts: workoutCountText(info.count), kcal: St().fmtNum(info.calories) })
          : tr(dayState === "REST" ? "views1.calendar.heatDay.rest" : "views1.calendar.heatDay.missed", { date: St().prettyDate(iso) })
        ) : "";
        const cellCls = `day ${lvl ? "has-workout lvl-" + lvl : ""} ${stateCls} ${isTodayCell ? "today" : ""} ${info && interactive && iso === bestDayISO ? "best-day" : ""}`.replace(/\s+/g, " ").trim();
        if (clickable) {
          const tabAttr = firstHeatCell ? ' tabindex="-1"' : ' tabindex="0"';
          firstHeatCell = true;
          cells.push(`<button type="button" class="${cellCls}" data-day="${iso}" data-calinfo="1" aria-label="${esc(heatAria)}" title="${esc(dayTitle)}"${tabAttr}>${d}</button>`);
        } else {
          cells.push(`<div class="${cellCls}" title="${esc(dayTitle)}">${d}</div>`);
        }
      }
      // Interactive grids (the real calendar) highlight the current month with
      // a colored border only; the analytics heatmap reuses this renderer.
      const isCur = interactive && year === curYear && i + 1 === curMonth;
      // The 🏆 Best badge marks the year's most consistent month and shows in
      // both the calendar and the analytics heatmap. The two goal chips
      // (calories 🔥 / time ⏱️) count days that hit each goal separately.
      const isBest = m.activeDays > 0 && i === bestIdx;
      const foot = [
        isBest ? `<span class="best-chip" title="${esc(tr("views1.calendar.month.bestTitle"))}">🏆 ${esc(tr("views1.calendar.month.best"))}</span>` : "",
        g.calPerDay != null && calCnt ? `<span class="goal-chip cal" title="${esc(tr("views1.calendar.month.calGoalTitle"))}">🔥 ${St().fmtNum(calCnt)}</span>` : "",
        g.durPerDay != null && durCnt ? `<span class="goal-chip time" title="${esc(tr("views1.calendar.month.durGoalTitle"))}">⏱️ ${St().fmtNum(durCnt)}</span>` : ""
      ].filter(Boolean).join("");
      const summaryLabel = m.days ? tr("views1.calendar.month.summary", { days: St().fmtNum(m.days), kcal: St().fmtNum(m.calories) }) : tr("views1.calendar.month.rest");
      const cardLabel = `${monthName(i + 1)} ${year} — ${summaryLabel} — ${tr("views1.dashboard.openInCalendar")}`;
      return `
        <div class="card month-card ${isCur ? "is-current" : ""}" data-month="${i + 1}">
          <button type="button" class="month-open" data-action="openmonth" data-month="${i + 1}" aria-label="${esc(cardLabel)}"></button>
          <div class="month-head"><strong>${esc(m.label)}</strong><span class="${m.days ? "" : "rest"}">${m.days ? esc(tr("views1.calendar.month.summary", { days: St().fmtNum(m.days), kcal: St().fmtNum(m.calories) })) : esc(tr("views1.calendar.month.rest"))}</span></div>
          <div class="heat">${cells.join("")}</div>
          <div class="month-foot">${foot}</div>
        </div>`;
    });
    return `<div class="month-grid">${cards.join("")}</div>`;
  }

  /** Day cells for one month — the same heat levels, goal badges, kcal lines
   *  and best-day ring the Calendar month view shows. `selectable` adds the
   *  day-picker hooks (data-calday, selected state) the Calendar needs;
   *  `linkDays` instead tags every day with the day-jump hooks (data-calinfo)
   *  so the Dashboard embed opens that day in the Calendar's day panel —
   *  including empty days, so a workout can be added there too. */
  function monthCellsHTML(year, month, { selected = null, selectable = false, linkDays = false } = {}) {
    const all = Store().workouts;
    const R = window.Focus && window.Focus.Recovery;
    // Shared daily classification (same engine as the year heatmap and the
    // dashboard embed): WORKOUT wins over REST on conflict; PRE / FUTURE /
    // PENDING days render as plain empty cells, never as missed.
    const recCtx = (R && Store().recoveryCtx) ? Store().recoveryCtx() : null;
    const stateOf = (iso) => {
      if (!R || !recCtx) {
        const has = all.some((w) => w.date === iso);
        return has ? "WORKOUT" : "EMPTY";
      }
      return R.classifyDay(iso, recCtx);
    };
    const agg = St().dayAggregates(all);
    const map = monthMapFromAgg(agg, year, month);
    const weekStartsOn = Store().settings.weekStartsOn;
    const firstWeekday = St().weekStartOffset(St().isoDate(year, month, 1), weekStartsOn);
    const dim = St().daysInMonth(year, month);
    const today = St().todayISO();
    const g = Store().settings.goals || {};
    // Independent per-day goal statuses (🔥 calories and ⏱️ time evaluated separately).
    const gs = goalStatusFromAgg(agg, g);

    // The month's most intense day (most calories) gets a subtle accent ring.
    let bestD = -1, bestCal = -1;
    map.forEach((info, d) => { if (info.calories > bestCal) { bestCal = info.calories; bestD = d; } });

    let cells = "";
    for (let i = 0; i < firstWeekday; i++) cells += `<div class="day-cell empty" aria-hidden="true"></div>`;
    for (let d = 1; d <= dim; d++) {
      const iso = St().isoDate(year, month, d);
      const info = map.get(d);
      const dayState = stateOf(iso);
      const isRest = dayState === "REST";
      const isMissed = dayState === "MISSED";
      const isToday = iso === today;
      const isSel = selectable && iso === selected;
      const hits = gs.get(iso);
      const calHit = !!(hits && hits.calHit);
      const durHit = !!(hits && hits.timeHit);
      const goalHit = !!hits && (g.calPerDay == null || calHit) && (g.durPerDay == null || durHit); // gold ring only when every configured goal is met
      // Badges only appear on workout days (the status map only holds those);
      // an empty day has nothing to evaluate against its goals.
      const badges = [];
      if (hits) {
        if (g.calPerDay != null) badges.push(`<span class="goal-badge cal ${calHit ? "met" : ""}" title="${esc(calHit ? tr("views1.calendar.goal.calMet") : tr("views1.calendar.goal.calNotMet"))}">🔥</span>`);
        if (g.durPerDay != null) badges.push(`<span class="goal-badge time ${durHit ? "met" : ""}" title="${esc(durHit ? tr("views1.calendar.goal.durMet") : tr("views1.calendar.goal.durNotMet"))}">⏱️</span>`);
      }
      const badgesHTML = badges.length ? `<span class="goal-badges">${badges.join("")}</span>` : "";
      const daySuffix = info
        ? ", " + workoutCountText(info.count)
        : isRest ? ", " + tr("views1.calendar.dayState.rest")
          : isMissed ? ", " + tr("views1.calendar.dayState.missed") : "";
      const linkTitleSuffix = isRest ? " · " + tr("views1.calendar.dayState.rest")
        : isMissed ? " · " + tr("views1.calendar.dayState.missedLog") : "";
      const pretty = St().prettyDate(iso);
      const hooks = selectable
        ? ` data-day="${iso}" data-calday="1" role="button" tabindex="0" aria-label="${esc(pretty + daySuffix)}" aria-pressed="${isSel ? "true" : "false"}"${isToday ? ' aria-current="date"' : ""}`
        : linkDays
          ? ` data-day="${iso}" data-calinfo="1" role="button" tabindex="0" aria-label="${esc(tr("views1.calendar.openDayTitle", { date: pretty, suffix: daySuffix }))}" title="${esc(tr("views1.calendar.openDayTitle", { date: pretty, suffix: linkTitleSuffix }))}"`
          : "";
      const restMark = isRest ? `<span class="rest-mark" aria-hidden="true">🛌</span>` : "";
      cells += `
        <div class="day-cell ${info ? "has-wk lvl-" + info.level : ""} ${isRest ? "has-rest" : ""} ${isMissed ? "is-missed" : ""} ${isToday ? "today" : ""} ${isSel ? "selected" : ""} ${goalHit ? "goal-hit" : ""} ${d === bestD ? "best-day" : ""}"${hooks}>
          <span class="dnum">${d}</span>
          ${badgesHTML}
          ${restMark}
          ${info ? `<span class="kcal">${St().fmtNum(info.calories)} kcal</span><span class="mini-bar" style="background:var(--heat-${info.level});width:${20 + info.level * 20}%"></span>` : ""}
        </div>`;
    }
    return cells;
  }

  function renderMonthView() {
    const year = Focus.App.year();
    const month = state.calMonth;
    const all = Store().workouts;
    const restSetNow = (Store().restDateSet) ? Store().restDateSet() : new Set();
    const body = document.getElementById("calendarBody");
    // Month mode always keeps its toolbar, seven-column grid and day panel,
    // including years with no active days; the empty year gets an in-grid note.
    const yearStats = St().monthlyStats(all, year, restSetNow);
    const emptyYear = yearStats.reduce((s, m) => s + m.activeDays, 0) === 0;
    const mStats = yearStats[month - 1];
    const weekStartsOn = Store().settings.weekStartsOn;
    const today = St().todayISO();
    // A selected day is valid only inside the displayed year and month.
    let sel = state.calDay;
    if (sel && (St().yearOf(sel) !== year || St().monthOf(sel) !== month)) {
      state.calDay = null;
      sel = null;
    }
    const g = Store().settings.goals || {};
    // Independent per-day goal statuses (🔥 calories and ⏱️ time evaluated separately).
    const gs = St().dailyGoalStatus(all, g);

    // Month-scoped goal-day counts for the summary line (the shared cell
    // renderer above only returns markup).
    let calHits = 0, durHits = 0;
    gs.forEach((s, iso) => {
      if (St().yearOf(iso) === year && St().monthOf(iso) === month) {
        if (s.calHit) calHits++;
        if (s.timeHit) durHits++;
      }
    });
    const cells = monthCellsHTML(year, month, { selected: sel, selectable: true });

    const prevM = month === 1 ? 12 : month - 1;
    const nextM = month === 12 ? 1 : month + 1;
    const prevY = month === 1 ? year - 1 : year;
    const nextY = month === 12 ? year + 1 : year;
    // Month arrows follow the same picker-year window as the top-bar control:
    // never cross into a year the picker cannot visit (e.g. 2024/2028).
    const pickerYears = St().yearPickerYears ? St().yearPickerYears(all, Store().measurements) : null;
    const canPrevMonth = month !== 1 || !pickerYears || pickerYears.includes(prevY);
    const canNextMonth = month !== 12 || !pickerYears || pickerYears.includes(nextY);

    const gParts = [];
    if (g.calPerDay != null) gParts.push(`<b class="goal-hit-count cal">🔥 ${esc(tr("views1.calendar.goalSummary.cal", { count: calHits, n: St().fmtNum(calHits) }))}</b>`);
    if (g.durPerDay != null) gParts.push(`<b class="goal-hit-count time">⏱️ ${esc(tr("views1.calendar.goalSummary.dur", { count: durHits, n: St().fmtNum(durHits) }))}</b>`);
    const gLine = gParts.length
      ? `<div class="goal-summary">${gParts.join("")}</div>`
      : "";
    const dayPanel = sel ? dayPanelHTML(sel) : `
      <div class="card month-summary">
        <h2 style="margin-top:0">${esc(monthName(month))} ${esc(String(year))}</h2>
        <div class="day-total" style="margin:12px 0">
          <div class="t"><b>${St().fmtNum(mStats.days)}</b><span>${esc(tr("views1.calendar.summary.workoutDays"))}</span></div>
          <div class="t"><b>${mStats.avgCalPerDay != null ? St().fmtNum(mStats.avgCalPerDay) : "—"}</b><span>${esc(tr("views1.calendar.summary.avgKcalDay"))}</span></div>
          <div class="t"><b>${monthRecoveryCounts(year, month)}</b><span>${esc(tr("views1.calendar.summary.restMissed"))}</span></div>
          <div class="t"><b>${St().fmtNum(mStats.calories)}</b><span>kcal</span></div>
          <div class="t"><b>${mStats.duration ? St().fmtDuration(mStats.duration) : "—"}</b><span>${esc(tr("views1.calendar.summary.duration"))}</span></div>
          <div class="t"><b>${mStats.bestStreak ? esc(tr("views1.calendar.summary.bestStreakDays", { count: Number(mStats.bestStreak), n: St().fmtNum(mStats.bestStreak) })) : "—"}</b><span>${esc(tr("views1.calendar.summary.bestStreak"))}</span></div>
        </div>
        ${gLine}        ${(() => { const range = St().monthRange(year, month); const top = St().bestTrainingDay(all, range.start, range.end); const topTxt = top
          ? tr("views1.calendar.bestTrainingDay.value", { date: St().prettyDate(top.date), workouts: tr("views1.calendar.bestTrainingDay.workouts", { count: Number(top.workouts), n: St().fmtNum(top.workouts) }), kcal: St().fmtNum(top.calories) })
          : tr("views1.calendar.bestTrainingDay.none"); return `<div class="month-training-highlight"><div><b>🏅 ${esc(tr("views1.calendar.bestTrainingDay.label"))}</b> <span>${esc(topTxt)}</span></div></div>`; })()}
        <div style="font-size:13px;color:var(--text-dim)">${esc(tr("views1.calendar.clickDayHint"))}</div>
        <div class="day-actions">
          <button class="btn btn-primary" data-action="quick-add">${ICONS.plus} ${esc(tr("views1.calendar.actions.addWorkout"))}</button>
          <button class="btn btn-ghost" data-action="add-measurement">${ICONS.scale} ${esc(tr("views1.calendar.actions.addMeasurement"))}</button>
        </div>
      </div>`;

    body.innerHTML = `
      <div class="cal-toolbar" style="justify-content:space-between;margin-top:0">
        <div class="year-picker" style="padding:3px">
          <button class="icon-btn" id="calMonthPrev" title="${esc(tr("views1.calendar.prevMonth"))}" aria-label="${esc(tr("views1.calendar.prevMonth"))}"${canPrevMonth ? "" : " disabled"}>${ICONS.back}</button>
          <span class="cal-month-label" id="calMonthLabel" tabindex="-1" style="font-weight:700;min-width:130px;text-align:center">${esc(monthName(month))} ${esc(String(year))}</span>
          <button class="icon-btn" id="calMonthNext" title="${esc(tr("views1.calendar.nextMonth"))}" aria-label="${esc(tr("views1.calendar.nextMonth"))}"${canNextMonth ? "" : " disabled"}>${ICONS.back.replace('M15 18l-6-6 6-6', 'M9 6l6 6-6 6')}</button>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="cal-year">${esc(tr("views1.calendar.backToYear"))}</button>
      </div>
      <div class="month-detail">
        <div>
          <div class="weekdays">${St().weekdayLabels(weekStartsOn).map((d) => `<span>${esc(d)}</span>`).join("")}</div>
          ${emptyYear ? `<div class="month-empty-note chart-empty" role="status">${esc(tr("views1.calendar.empty.month", { month: monthName(month), year }))}</div>` : ""}
          <div class="days-grid">${cells}</div>
        </div>
        <div id="dayPanel">${dayPanel}</div>
      </div>`;

    body.querySelector("#calMonthPrev").onclick = async () => {
      if (!canPrevMonth) return;
      state.calMonth = prevM;
      state.calDay = null;
      if (month === 1) await Focus.App.setYear(prevY); else renderCalendar();
      focusMonthNav("prev");
      announceCalendar(tr("views1.calendar.live.month", { month: monthName(state.calMonth) + " " + Focus.App.year() }));
    };
    body.querySelector("#calMonthNext").onclick = async () => {
      if (!canNextMonth) return;
      state.calMonth = nextM;
      state.calDay = null;
      if (month === 12) await Focus.App.setYear(nextY); else renderCalendar();
      focusMonthNav("next");
      announceCalendar(tr("views1.calendar.live.month", { month: monthName(state.calMonth) + " " + Focus.App.year() }));
    };
    syncWorkoutCardLayout(body);
  }

  /** One-line workout cards keep edit/delete side by side; cards whose type
   *  badges wrap (or that show a note) stack them vertically to save width.
   *  Measurements run after the panel is in the DOM so they use real widths. */
  function syncWorkoutCardLayout(root) {
    const scope = root || document;
    scope.querySelectorAll(".day-wk-list .wk-item").forEach((item) => {
      const badges = item.querySelector(".type-badges");
      let multi = false;
      if (badges && badges.children.length > 1) {
        const firstTop = badges.children[0].getBoundingClientRect().top;
        multi = Array.from(badges.children).some((c) =>
          Math.abs(c.getBoundingClientRect().top - firstTop) > 1
        );
      }
      item.classList.toggle("is-multiline", multi);
    });
  }


  /** Month recovery counts: valid REST days and missed days (tracking period
   *  only). Falls back to the legacy elapsed rest-day count when the
   *  recovery engine is unavailable. */
  function monthRecoveryCounts(year, month) {
    const R = window.Focus && window.Focus.Recovery;
    if (!R || !Store().recoveryCtx) {
      const r = St().trainingRecoveryMonthStats(Store().workouts, year, month, St().todayISO());
      return r.elapsedDays ? St().fmtNum(r.restDays) : "—";
    }
    const ctx = Store().recoveryCtx();
    const range = St().monthRange(year, month);
    let rest = 0, missed = 0;
    for (let d = range.start; d <= range.end; d = R.addDays(d, 1)) {
      const s = R.classifyDay(d, ctx);
      if (s === "REST") rest++;
      else if (s === "MISSED") missed++;
    }
    return `${St().fmtNum(rest)} · ${St().fmtNum(missed)}`;
  }


  /** Progress vs daily goals for a single day ('' when no goals are set).
   *  `hits` comes from Stats.dailyGoalStatus so calorie/time completion uses
   *  the same independent logic everywhere. */
  function dayGoalsHTML(calories, duration, hits) {
    const g = Store().settings.goals || {};
    const rows = [];
    if (g.calPerDay != null) {
      const met = !!(hits && hits.calHit);
      rows.push(`<div class="goal-row ${met ? "ok" : ""}"><span>🔥 ${esc(tr("views1.calendar.calories"))}</span><b>${St().fmtNum(calories)} / ${St().fmtNum(g.calPerDay)} kcal ${met ? "✅" : "⏳"}</b></div>`);
    }
    if (g.durPerDay != null) {
      const met = !!(hits && hits.timeHit);
      rows.push(`<div class="goal-row ${met ? "ok" : ""}"><span>⏱️ ${esc(tr("views1.calendar.duration"))}</span><b>${St().fmtNum(duration)} / ${St().fmtNum(g.durPerDay)} min ${met ? "✅" : "⏳"}</b></div>`);
    }
    return rows.length ? `<div class="goal-block">${rows.join("")}</div>` : "";
  }

  /** One-line note preview: first line only, plus "..." when more follows. */
  function notePreview(text) {
    const lines = String(text || "").split(/\r?\n/);
    const first = lines[0].trim();
    const more = lines.slice(1).join("\n").trim().length > 0;
    return more ? first + " . . ." : first;
  }

  function dayPanelHTML(iso) {
    const all = Store().workouts.filter((w) => w.date === iso);
    const rest = Store().rests ? Store().rests.find((r) => r.date === iso) : null;
    const cal = all.reduce((s, w) => ({ calories: s.calories + (w.calories || 0), duration: s.duration + (w.duration || 0) }), { calories: 0, duration: 0 });
    const hits = St().dailyGoalStatus(Store().workouts, Store().settings.goals || {}).get(iso);
    // A date with both records classifies as WORKOUT (workout wins); the
    // rest entry stays stored but inactive until the workout is removed.
    const restBlock = rest ? `
      <div class="goal-block" style="margin-top:8px">
        <div class="goal-row ok"><span>🛌 ${esc(tr("views1.calendar.restDay.title"))}</span><b>${esc(all.length ? tr("views1.calendar.restDay.inactive") : tr("views1.calendar.restDay.planned"))}</b></div>
        ${rest.notes ? `<div class="goal-row"><span>${esc(tr("views1.calendar.notes"))}</span><b class="rest-note-preview" title="${esc(richPlain(rest.notes))}">${richText(notePreview(rest.notes))}</b></div>` : ""}
      </div>` : "";
    // One path to train on a rest day: "Add workout" opens the workout form
    // and saving converts the rest (notes kept) — no duplicate button.
    const restActions = rest
      ? `<button class="btn btn-ghost" data-action="delete-rest" data-date="${iso}">${esc(tr("views1.calendar.removeRest"))}</button>`
      : (!all.length ? `<button class="btn btn-ghost" data-action="quick-rest" data-date="${iso}">🛌 ${esc(tr("views1.calendar.addRestDay"))}</button>` : "");
    const convertAction = all.length ? `<button class="btn btn-ghost" data-action="convert-workout-rest" data-date="${iso}">🛌 ${esc(tr("views1.calendar.convertToRest"))}</button>` : "";
    const dayNote = Store().getDayNote ? Store().getDayNote(iso) : "";
    const future = iso > St().todayISO();
    const dateLabel = St().prettyDate(iso);
    const typeCounts = {};
    all.forEach((w) => { const key = String(w.type || ""); typeCounts[key] = (typeCounts[key] || 0) + 1; });
    const typeSeen = {};
    return `
      <div class="card day-panel">
        <div>
          <h2>${St().weekdayName(iso)}</h2>
          <span style="font-size:13px;color:var(--text-dim)">${St().prettyDate(iso)}</span>
        </div>
        <div class="day-total">
          <div class="t"><b>${St().fmtNum(all.length)}</b><span>${esc(tr("views1.calendar.dayPanel.workouts"))}</span></div>
          <div class="t"><b>${cal.calories ? St().fmtNum(cal.calories) : "—"}</b><span>kcal</span></div>
          <div class="t"><b>${cal.duration ? St().fmtDuration(cal.duration) : "—"}</b><span>${esc(tr("views1.calendar.dayPanel.time"))}</span></div>
        </div>
        ${dayGoalsHTML(cal.calories, cal.duration, hits)}
        ${restBlock}
        <div class="day-wk-list">
          ${all.map((w) => {
            const note = w.notes ? String(w.notes).trim() : "";
            const typeKey = String(w.type || "");
            const typeLabel = (I() && I().workoutTypesLabel) ? I().workoutTypesLabel(typeKey) : ((I() && I().workoutTypeLabel) ? I().workoutTypeLabel(typeKey) : typeKey);
            const typeName = typeLabel || tr("views1.calendar.workoutFallback");
            const sameTotal = typeCounts[typeKey] || 1;
            const ord = (typeSeen[typeKey] = (typeSeen[typeKey] || 0) + 1);
            const editAria = sameTotal > 1
              ? tr("views1.calendar.editWorkoutNamedOrdinal", { type: typeName, index: ord, total: sameTotal, date: dateLabel })
              : tr("views1.calendar.editWorkoutNamed", { type: typeName, date: dateLabel });
            const deleteAria = sameTotal > 1
              ? tr("views1.calendar.deleteWorkoutNamedOrdinal", { type: typeName, index: ord, total: sameTotal, date: dateLabel })
              : tr("views1.calendar.deleteWorkoutNamed", { type: typeName, date: dateLabel });
            return `
            <div class="wk-item">
              <div class="wk-main">
                <span class="type-badges">${typeBadgesHTML(w.type)}</span>
                ${note ? `<span class="wk-note-preview" title="${esc(richPlain(note))}">${richText(notePreview(note))}</span>` : ""}
              </div>
              <div class="wk-actions">
                <button class="mini-btn" data-action="edit-workout" data-id="${w.id}" title="${esc(editAria)}" aria-label="${esc(editAria)}">${ICONS.pencil}</button>
                <button class="mini-btn danger" data-action="delete-workout" data-id="${w.id}" title="${esc(deleteAria)}" aria-label="${esc(deleteAria)}">${ICONS.trash}</button>
              </div>
            </div>`;
          }).join("") || (rest ? "" : `<div class="chart-empty">${esc(tr("views1.calendar.dayPanel.empty"))}</div>`)}
        </div>
        ${future ? `<div class="chart-empty">${esc(tr("views1.calendar.dayPanel.future"))}</div>` : `
        <div class="day-note-row">
          ${dayNote ? `<span class="day-note-preview" title="${esc(richPlain(dayNote))}">${richText(notePreview(dayNote))}</span>` : ""}
          <button class="btn btn-ghost btn-sm day-note-btn" data-action="open-day-note" data-date="${iso}">📝 ${esc(dayNote ? tr("views1.calendar.notes") : tr("views1.calendar.addNote"))}</button>
        </div>
        <div class="day-actions day-actions-trio">
          <div class="day-actions-pair">
            <button class="btn btn-primary" data-action="quick-add" data-date="${iso}">${ICONS.plus} ${esc(tr("views1.calendar.actions.addWorkout"))}</button>
            ${restActions}
            ${convertAction}
          </div>
          <button class="btn btn-ghost day-actions-full" data-action="add-measurement" data-date="${iso}">${ICONS.scale} ${esc(tr("views1.calendar.actions.addMeasurement"))}</button>
        </div>`}
      </div>`;
  }


  /** Full day note in a popup: the day card only shows a one-line preview. */
  function openDayNote(iso) {
    const note = Store().getDayNote ? Store().getDayNote(iso) : "";
    Focus.UI.openModal(`
      <h2>📝 ${esc(tr("views1.calendar.dayNotes.title"))}</h2>
      <p class="modal-sub">${esc(St().prettyDate(iso))} · ${esc(tr("views1.calendar.dayNotes.sub"))}</p>
      <form id="dayNoteForm">
        <div class="field">
          <label for="dayNoteFull">${esc(tr("views1.calendar.notes"))}</label>
          <textarea class="textarea" id="dayNoteFull" data-rich="1" name="note" rows="6" maxlength="1000" placeholder="${esc(tr("views1.calendar.dayNotes.placeholder"))}">${esc(note)}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>${esc(tr("views1.calendar.dayNotes.cancel"))}</button>
          <button type="submit" class="btn btn-primary">${esc(tr("views1.calendar.dayNotes.save"))}</button>
        </div>
      </form>`, {
      onOpen: (m) => Focus.UI.wireRichText(m),
      onSubmit: (f, { close }) => {
        Store().setDayNote(iso, f.querySelector("#dayNoteFull").value).then((saved) => {
          close();
          Focus.UI.toast(saved ? tr("views1.calendar.dayNotes.saved") : tr("views1.calendar.dayNotes.removed"));
          if (Focus.App && Focus.App.currentView === "calendar") Focus.UI.renderCalendar();
        });
      }
    });
  }

  /** Prepare Calendar state for a dated jump (Dashboard row/embed, heat click,
   *  Today button): switch the selected year to the target date's year as well
   *  as month/day and Month mode. Returns the target year when selectable. */
  function prepareDayJump(iso) {
    const value = String(iso || "");
    const year = Number(value.slice(0, 4));
    const years = St().yearPickerYears(Store().workouts, Store().measurements);
    if (!year || !years.includes(year)) return null;
    Store().settings.selectedYear = year;
    if (Store().setSetting) Promise.resolve(Store().setSetting("selectedYear", year)).catch(() => {});
    state.calMode = "month";
    state.calMonth = Number(value.slice(5, 7));
    state.calDay = value;
    return year;
  }

  /** On phones, bring the selected day panel beneath the app bar so a day tap
   *  shows its details immediately. Desktop/tablet keep the current scroll. */
  function revealDayPanel() {
    if (window.innerWidth >= 768) return;
    if (!Focus.App || Focus.App.currentView !== "calendar") return;
    const panel = document.getElementById("dayPanel");
    if (!panel) return;
    const bar = document.getElementById("mobileAppbar");
    const barBottom = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    const y = panel.getBoundingClientRect().top + window.scrollY - barBottom - 10;
    const calm = document.documentElement.classList.contains("no-anim")
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try { window.scrollTo({ top: Math.max(0, y), behavior: calm ? "auto" : "smooth" }); }
    catch (e) { window.scrollTo(0, Math.max(0, y)); }
  }

  function focusCalendarEl(el) {
    if (!el || !el.focus) return false;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { return false; } }
    return document.activeElement === el;
  }
  function focusCalendarDay(iso) {
    return focusCalendarEl(document.querySelector(`#calendarBody .day-cell[data-calday][data-day="${iso}"]`));
  }
  function focusMonthNav(which) {
    const id = which === "prev" ? "calMonthPrev" : "calMonthNext";
    const altId = which === "prev" ? "calMonthNext" : "calMonthPrev";
    const primary = document.getElementById(id);
    if (primary && !primary.disabled) return focusCalendarEl(primary);
    const alt = document.getElementById(altId);
    if (alt && !alt.disabled) return focusCalendarEl(alt);
    return focusCalendarEl(document.getElementById("calMonthLabel"));
  }
  function focusYearMonthCard(month) {
    const card = document.querySelector(`#calendarBody .month-card[data-month="${Number(month)}"]`);
    const target = card ? (card.querySelector('[data-action="openmonth"]') || card) : null;
    if (target && focusCalendarEl(target)) return true;
    return focusCalendarEl(document.querySelector('#calModeSeg [data-cal-mode="year"]'));
  }
  let announceTimer = null;
  function announceCalendar(message) {
    const live = document.getElementById("calLive");
    if (!live || !message) return;
    if (announceTimer) clearTimeout(announceTimer);
    live.textContent = "";
    announceTimer = setTimeout(() => { live.textContent = message; announceTimer = null; }, 30);
  }

  /** After a Calendar mutation re-renders the day panel, keep keyboard focus
   *  inside the Calendar instead of dropping it to <body>. Only moves focus
   *  when focus is not already on a live control in the Calendar view. */
  function refocusCalendarAfterMutation(mode, targetDate) {
    const App = window.Focus && window.Focus.App;
    if (!App || App.currentView !== "calendar") return false;
    const view = document.getElementById("view-calendar") || document.getElementById("calendarBody");
    if (!view || view.hidden) return false;
    const activeNow = document.activeElement;
    if (activeNow && activeNow !== document.body && activeNow.isConnected && view.contains(activeNow)) return true;
    const visible = (el) => !!(el && el.isConnected && typeof el.getClientRects === "function" && el.getClientRects().length > 0);
    const pick = (sel) => {
      const list = Array.from(view.querySelectorAll(sel));
      return list.find(visible) || null;
    };
    let target = null;
    if (mode === "workout-moved" && targetDate) {
      const dest = view.querySelector(`#calendarBody .day-cell[data-calday][data-day="${targetDate}"]`);
      if (visible(dest)) target = dest;
    }
    if (!target && mode === "rest-added") target = pick('#dayPanel [data-action="delete-rest"]');
    if (!target && mode === "rest-removed") target = pick('#dayPanel [data-action="quick-rest"]') || pick('#dayPanel [data-action="quick-add"]');
    if (!target && mode === "workout-deleted") {
      target = pick('#dayPanel .day-wk-list [data-action="edit-workout"]') ||
        pick('#dayPanel .day-wk-list [data-action="delete-workout"]') ||
        pick('#dayPanel [data-action="quick-add"]');
    }
    if (!target && mode === "workout-moved") target = pick('#dayPanel .day-wk-list [data-action="edit-workout"]') || pick('#dayPanel [data-action="quick-add"]');
    if (!target && state.calDay) {
      const cell = view.querySelector(`#calendarBody .day-cell[data-calday][data-day="${state.calDay}"]`);
      if (visible(cell)) target = cell;
    }
    if (!target) target = pick("#calMonthLabel") || pick('#calModeSeg [data-cal-mode="month"]') || pick('#calModeSeg [data-cal-mode="year"]');
    if (!visible(target)) return false;
    return focusCalendarEl(target);
  }

  function openMonthCard(month) {
    state.calMode = "month";
    state.calMonth = Number(month);
    state.calDay = null;
    renderCalendar();
    const label = document.getElementById("calMonthLabel");
    if (label) { try { label.focus({ preventScroll: true }); } catch (e) { label.focus(); } }
  }
  // Roving arrow-key navigation across the interactive days of each month heat
  // grid in Year mode. Only one heat day per month is in the Tab sequence.
  document.addEventListener("keydown", (e) => {
    const cell = e.target && e.target.closest && e.target.closest(".heat button.day[data-calinfo]");
    if (!cell || cell !== e.target) return;
    const grid = cell.closest(".heat");
    const all = grid ? Array.from(grid.children) : [];
    const pos = all.indexOf(cell);
    if (pos < 0) return;
    const isCell = (el) => !!(el && el.matches && el.matches("button.day[data-calinfo]"));
    let target = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const step = e.key === "ArrowLeft" ? -1 : 1;
      for (let p = pos + step; p >= 0 && p < all.length; p += step) { if (isCell(all[p])) { target = all[p]; break; } }
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const step = e.key === "ArrowUp" ? -7 : 7;
      for (let p = pos + step; p >= 0 && p < all.length; p += step) { if (isCell(all[p])) { target = all[p]; break; } }
    } else if (e.key === "Home" || e.key === "End") {
      const step = e.key === "Home" ? 1 : -1;
      for (let p = e.key === "Home" ? 0 : all.length - 1; p >= 0 && p < all.length; p += step) { if (isCell(all[p])) { target = all[p]; break; } }
    } else {
      return;
    }
    e.preventDefault();
    if (!target || target === cell) return;
    Array.from(grid.querySelectorAll("button.day[data-calinfo]")).forEach((b) => { b.tabIndex = b === target ? 0 : -1; });
    try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
  });
  window.addEventListener("resize", () => {
    if (state.calMode === "month" && state.calDay) syncWorkoutCardLayout(document.getElementById("dayPanel"));
  }, { passive: true });

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderCalendar, yearHeatGrid, monthCellsHTML,
    renderMonthView, dayPanelHTML, openDayNote, openMonthCard, revealDayPanel, prepareDayJump,
    focusCalendarDay, focusMonthNav, focusYearMonthCard, announceCalendar, refocusCalendarAfterMutation
  });
})(window.Focus);
