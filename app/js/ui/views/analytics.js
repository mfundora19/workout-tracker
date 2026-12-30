/* =========================================================================
 * Focus.UI — analytics view
 * -------------------------------------------------------------------------
 * Year comparison, heatmap, distribution and cumulative charts.
 * The year heatmap renderer is owned by the calendar module.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/analytics.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const C = () => Focus.Charts;
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;
  const typeStyle = Focus.UI.typeStyle;
  const fmtTypePct = Focus.UI.fmtTypePct;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => { const i = I(); return i ? i.t(key, params) : key; };
  const typeLabel = (type) => {
    const i = I();
    return i && i.workoutTypeLabel ? i.workoutTypeLabel(type) : type;
  };
  const workoutCountText = (v) => tr("views1.workoutCount", { count: Number(v), n: St().fmtNum(v) });
  const workoutWord = (v) => tr("views1.analytics.workoutWord", { count: Number(v), n: St().fmtNum(v) });
  const pctText = (fraction, digits) => {
    const i = I();
    return i && i.formatPercent ? i.formatPercent(fraction, digits || 0) : Math.round(fraction * 100) + "%";
  };
  const pctSuffix = () => tr("views1.percentSuffix");

  /* =====================================================================
   * ANALYTICS
   * =================================================================== */

  function setAnalyticsYear(side, value) {
    const y = Number(value);
    if (!isFinite(y)) return false;
    const a = state.anaA, b = state.anaB;
    if (side === "A") {
      // Choosing the year already on side B swaps the two sides so both last
      // in the pair and the same final selections keep the same order.
      if (b === y && a !== y) { state.anaA = y; state.anaB = a; }
      else state.anaA = y;
    } else if (side === "B") {
      if (a === y && b !== y) { state.anaB = y; state.anaA = b; }
      else state.anaB = y;
    } else {
      return false;
    }
    return true;
  }

  function renderAnalytics() {
    const all = Store().workouts;
    const curYear = new Date().getFullYear();
    // The comparison only offers years with actual workout data (never future or
    // empty years) and only appears once a second comparable year exists.
    const cmpYears = St().workoutYears(all);
    const hasCmp = cmpYears.length >= 2;
    if (hasCmp) {
      // Default comparison: the current year vs the previous year (when present),
      // otherwise the two most recent years with data.
      if (state.anaA == null || !cmpYears.includes(state.anaA)) state.anaA = cmpYears.includes(curYear) ? curYear : cmpYears[0];
      if (state.anaB == null || state.anaB === state.anaA || !cmpYears.includes(state.anaB)) {
        state.anaB = cmpYears.includes(curYear - 1) && curYear - 1 !== state.anaA ? curYear - 1 : cmpYears.find((y) => y !== state.anaA) || state.anaA;
      }
    }
    const a = state.anaA, b = state.anaB;
    const year = Focus.App.year();
    const restSetNow = (Store().restDateSet) ? Store().restDateSet() : new Set();
    const ms = St().monthlyStats(all, year, restSetNow);
    const hasYearWorkouts = all.some((w) => St().yearOf(w.date) === year);
    const hasCalData = ms.some((m) => m.avgCal != null);
    const emptyHTML = (msg) => `<div class="chart-empty">${esc(msg)}</div>`;
    // An in-progress current year compares equal elapsed ranges (Jan 1 through
    // today) on both sides; two completed years compare full calendar years.
    const cmpCurrent = a === curYear || b === curYear;
    const cmp = hasCmp ? (cmpCurrent ? St().compareYearsEquivalent(all, a, b, null, restSetNow) : St().compareYears(all, a, b, restSetNow)) : null;

    const cmpWrap = document.getElementById("analyticsCompare");
    const cmpDelta = hasCmp ? St().fmtDelta(cmp.totals.workouts.diff) : "";
    const cmpDeltaLabel = hasCmp ? tr("views1.analytics.compareSub", { a: St().fmtNum(cmp.totals.workouts.a), b: St().fmtNum(cmp.totals.workouts.b), delta: cmpDelta }) : "";
    cmpWrap.hidden = !hasCmp;
    cmpWrap.innerHTML = hasCmp ? `
      <div class="ana-cmp-controls">
        <span class="lbl">${esc(tr("views1.analytics.compare"))}</span>
        <div class="ana-cmp-pair">
          <select class="select" id="anaA" aria-label="${esc(tr("views1.analytics.yearA"))}">
            ${cmpYears.map((y) => `<option value="${y}" ${y === a ? "selected" : ""}>${y}</option>`).join("")}
          </select>
          <span class="ana-cmp-vs">${esc(tr("views1.analytics.vs"))}</span>
          <select class="select" id="anaB" aria-label="${esc(tr("views1.analytics.yearB"))}">
            ${cmpYears.map((y) => `<option value="${y}" ${y === b ? "selected" : ""}>${y}</option>`).join("")}
          </select>
        </div>
      </div>
      <span class="ana-cmp-sum"><span class="ana-cmp-year">${a}: <strong>${St().fmtNum(cmp.totals.workouts.a)}</strong> ${esc(workoutWord(cmp.totals.workouts.a))} · <strong>${St().fmtNum(cmp.totals.calories.a)}</strong> kcal</span> <span class="ana-cmp-sep">&nbsp;·&nbsp;</span> <span class="ana-cmp-year">${b}: <strong>${St().fmtNum(cmp.totals.workouts.b)}</strong> ${esc(workoutWord(cmp.totals.workouts.b))} · <strong>${St().fmtNum(cmp.totals.calories.b)}</strong> kcal <span class="ana-cmp-delta" aria-label="${esc(cmpDeltaLabel)}">(${esc(cmpDelta)})</span></span></span>` : "";

    const wrap = document.getElementById("analyticsCharts");
    // Year-over-year comparison: A keeps the Workouts metric color, B stays
    // success-green so the two years never merge into one hue.
    const colorA = "var(--chart-workouts)", colorB = "var(--success)";
    // Future months of the current year are dimmed so charts don't end in a
    // wall of empty space — the eye reads only the months that have elapsed.
    // `hl` lists the active (elapsed) month indices; the chart dims the rest.
    // (null means "no dimming" — an empty array would dim everything.)
    const curYearNow = year === curYear;
    // Localized long name of today's weekday, matched against the chart labels
    // (which follow the configured week order). Only the current year has a
    // "today" column to mark.
    const todayDowName = (() => {
      const i18n = I();
      const jsDow = new Date().getDay();
      if (i18n && typeof i18n.weekdayLong === "function") return i18n.weekdayLong(jsDow);
      return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][jsDow];
    })();
    const elapsedMonths = curYearNow ? ms.map((m, i) => i).filter((i) => i <= new Date().getMonth()) : [];
    const hl = elapsedMonths.length ? elapsedMonths : null;
    const tb = St().typeBreakdown(all, year);
    // Distinct workouts in the year — NOT the sum of breakdown counts, which
    // counts each type tag (a "Back, Biceps" workout counts twice).
    const tbWorkouts = all.filter((w) => St().yearOf(w.date) === year).length;

    // Daily-goal hit rate — calorie and time goals counted independently, as
    // a share of the year's workout days.
    const gA = Store().settings.goals || {};
    const gsA = St().dailyGoalStatus(all, gA);
    const yearDays = new Set(all.filter((w) => St().yearOf(w.date) === year).map((w) => w.date));
    let calHitsY = 0, durHitsY = 0;
    yearDays.forEach((iso) => {
      const s = gsA.get(iso);
      if (!s) return;
      if (s.calHit) calHitsY++;
      if (s.timeHit) durHitsY++;
    });
    const hitRow = (icon, label, hits, color, denominator) => {
      const total = denominator == null ? yearDays.size : denominator;
      const pct = total ? Math.round((hits / total) * 100) : null;
      // 0% (or no denominator) is an empty track; positive rates keep a
      // visible minimum segment.
      const barPct = pct == null || pct <= 0 ? 0 : Math.max(pct, 2.5);
      return `<div class="type-bar-row">
        <div class="tbr-head"><span>${icon} ${esc(label)}</span><span class="tbr-meta"><b class="pct" style="color:${color}">${pct == null ? "—" : esc(pctText(pct / 100, 0))}</b><span class="cnt">· ${St().fmtNum(hits)} / ${St().fmtNum(total)} ${esc(tr(denominator == null ? "views1.analytics.workoutDays" : "views1.analytics.loggedDays"))}</span></span></div>
        <div class="tbr-track"><span${barPct === 0 ? ' class="is-zero"' : ""} style="width:${barPct}%;background:${color}"></span></div>
      </div>`;
    };
    const goalRows = [];
    if (gA.calPerDay != null) goalRows.push(hitRow("🔥", tr("views1.analytics.calorieGoal"), calHitsY, "var(--warn)"));
    if (gA.durPerDay != null) goalRows.push(hitRow("⏱️", tr("views1.analytics.durationGoal"), durHitsY, "var(--info)"));
    const goalCardHTML = goalRows.length
      ? `<div class="card">
          <div class="card-title"><h2>${esc(tr("views1.analytics.dailyGoals.title"))}</h2><span class="sub">${esc(tr("views1.analytics.workoutDaysCount", { count: yearDays.size, days: tr("views1.analytics.workoutDaysWord", { count: yearDays.size, n: St().fmtNum(yearDays.size) }) }))}</span></div>
          <div class="goal-hits">${goalRows.join("")}</div>
        </div>`
      : "";

    // Active / Rest / Missed — stacked recovery breakdown in
    // the configured week order. Colors come from the centralized recovery
    // roles: a fixed orange/blue/gray triple in every designed theme, so the
    // meaning never flips.
    // Only eligible dates count: no pre-activation days, no future days, and
    // no unfinished today. Today is included once it has a workout or rest.
    const R = window.Focus && window.Focus.Recovery;
    const recCtx = (R && Store().recoveryCtx) ? Store().recoveryCtx() : null;
    const recBd = (R && recCtx) ? R.weekdayBreakdown(year, recCtx, Store().settings.weekStartsOn) : null;
    const recPer = (recBd ? recBd.order : []).map((d) => recBd.per[d]);
    const recEligible = recPer.reduce((a, p) => a + p.eligible, 0);
    const REC_COLORS = { workout: "var(--chart-recovery-workout)", rest: "var(--chart-recovery-rest)", missed: "var(--chart-recovery-missed)" };
    const recoveryTitle = tr("views1.analytics.recovery.title");
    const recActivation = (recCtx && recCtx.activationDate) || (Store().getRecovery ? Store().getRecovery().activationDate : null);
    const recStartLabel = recActivation ? St().prettyDate(recActivation) : "";
    const recoveryDowCardHTML = (!recBd || !recEligible)
      ? `<div class="card">
          <div class="card-title"><h2>${esc(recoveryTitle)}</h2><span class="sub">${esc(String(year))}</span></div>
          <div class="chart-empty">${esc(tr("views1.analytics.recovery.empty", { year, date: recStartLabel }))}</div>
        </div>`
      : `<div class="card">
          <div class="card-title"><h2>${esc(recoveryTitle)}</h2><span class="sub">${esc(tr("views1.analytics.recovery.eligibleDays", { count: recEligible, days: tr("views1.analytics.eligibleDaysCount", { count: recEligible, n: St().fmtNum(recEligible) }) }))}</span></div>
          <div class="stack-legend">
            <span class="stk"><span class="sw" style="background:${REC_COLORS.workout}"></span>${esc(tr("views1.analytics.recovery.workout"))}</span>
            <span class="stk"><span class="sw" style="background:${REC_COLORS.rest}"></span>${esc(tr("views1.analytics.recovery.rest"))}</span>
            <span class="stk"><span class="sw" style="background:${REC_COLORS.missed}"></span>${esc(tr("views1.analytics.recovery.missed"))}</span>
          </div>
          <div class="chart-wrap" id="acRecoveryDow"></div>
        </div>`;

    // Workout types lives in the right column so it follows the card above it
    // with the usual 16px gap; without goal cards it spans the full width
    // instead of leaving a half-empty row.
    const typesBody = `
          <div class="card-title"><h2>${esc(tr("views1.analytics.types.title", { year }))}</h2><span class="sub">${esc(workoutCountText(tbWorkouts))}</span></div>
          <div id="acTypeBars"></div>`;
    const typesCard = goalRows.length ? `<div class="card">${typesBody}</div>` : "";
    const typesWide = goalRows.length ? "" : `
      <div class="grid-2" style="margin-top:16px">
        <div class="card" style="grid-column:1 / -1">${typesBody}</div>
      </div>`;

    wrap.innerHTML = `
      <div class="ana-cols">
        <div class="ana-col">
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.monthly.title", { year }))}</h2><span class="sub">${esc(tr("views1.analytics.monthly.sub"))}</span></div>
            <div class="chart-wrap" id="acMonthly"></div>
          </div>
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.duration.title", { year }))}</h2><span class="sub">${esc(tr("views1.analytics.duration.sub"))}</span></div>
            <div class="chart-wrap" id="acDuration"></div>
          </div>
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.dow.title", { year }))}</h2><span class="sub"><button type="button" class="info-btn" data-dow-info aria-label="${esc(tr("views1.analytics.dow.aria"))}" aria-expanded="false">${ICONS.info}</button></span></div>
            <div class="chart-wrap" id="acDayOfWeek"></div>
          </div>
          ${goalCardHTML}
          ${recoveryDowCardHTML}
        </div>
        <div class="ana-col">
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.calories.title", { year }))}</h2><span class="sub">kcal</span></div>
            <div class="chart-wrap" id="acCalories"></div>
          </div>
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.avgCal.title", { year }))}</h2><span class="sub">${esc(tr("views1.analytics.avgCal.sub"))}</span></div>
            <div class="chart-wrap" id="acAvgCal"></div>
          </div>
          <div class="card">
            <div class="card-title"><h2>${esc(tr("views1.analytics.avgDur.title", { year }))}</h2><span class="sub">${esc(tr("views1.analytics.avgDur.sub"))}</span></div>
            <div class="chart-wrap" id="acAvgDur"></div>
          </div>
          ${typesCard}
        </div>
      </div>
      ${typesWide}


      ${hasCmp ? `
      <div class="grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-title"><h2>${esc(tr("views1.analytics.compareMonthly", { a: String(a), b: String(b) }))}</h2><span class="sub">${esc(tr("views1.analytics.compareSub", { a: St().fmtNum(cmp.totals.workouts.a), b: St().fmtNum(cmp.totals.workouts.b), delta: St().fmtDelta(cmp.totals.workouts.diff) }))}</span></div>
          <div class="chart-wrap" id="acCompareWk"></div>
        </div>
        <div class="card">
          <div class="card-title"><h2>${esc(tr("views1.analytics.compareCumulative", { a: String(a), b: String(b) }))}</h2><span class="sub">${esc(tr("views1.analytics.compareSub", { a: St().fmtNum(cmp.totals.workouts.a), b: St().fmtNum(cmp.totals.workouts.b), delta: St().fmtDelta(cmp.totals.workouts.diff) }))}</span></div>
          <div class="chart-wrap" id="acCompareCum"></div>
        </div>
      </div>` : ""}
    `;

    const labels = ms.map((m) => m.label);
    // Phone axes stay compact so every month fits: single-letter months and
    // 3-letter weekdays. The getters are evaluated on every chart draw, so a
    // resize across the 767px breakpoint recomputes the labels without a reload.
    const phoneAxis = () => {
      try { return !!(window.matchMedia && window.matchMedia("(max-width: 767px)").matches); }
      catch (e) { return false; }
    };
    const monthAxis = () => (phoneAxis() ? labels.map((lb) => String(lb).charAt(0)) : labels);
    const weekdayAxis = (days) => () => (phoneAxis() ? days.map((d) => String(d).slice(0, 3)) : days);
    const axisOpts = { xLabels: monthAxis, allXLabels: true, padLeft: "fit" };
    // Monthly metric charts reference the centralized chart roles, so one
    // metric keeps one color everywhere (averages included).
    const monthlyEl = document.getElementById("acMonthly");
    if (!hasYearWorkouts) monthlyEl.innerHTML = emptyHTML(tr("views1.analytics.empty.year", { year }));
    else C().barChart(monthlyEl, labels, [{ name: tr("views1.analytics.series.workouts"), values: ms.map((m) => m.workouts), color: "var(--chart-workouts)" }], { height: 180, title: tr("views1.analytics.monthly.title", { year }), valueFmt: (v) => workoutCountText(v), highlight: hl, ...axisOpts });
    const caloriesEl = document.getElementById("acCalories");
    if (!hasYearWorkouts) caloriesEl.innerHTML = emptyHTML(tr("views1.analytics.empty.year", { year }));
    else if (!hasCalData) caloriesEl.innerHTML = emptyHTML(tr("views1.analytics.empty.noCalories", { year }));
    else C().barChart(caloriesEl, labels, [{ name: "kcal", values: ms.map((m) => m.calories), color: "var(--chart-calories)" }], { height: 180, title: tr("views1.analytics.calories.title", { year }), valueFmt: (v) => St().fmtNum(v) + " kcal", highlight: hl, ...axisOpts });
    // Monthly training time reads in hours on both the axis and the hover —
    // minutes pile up into unreadable 4-digit ticks over a full year.
    const trimH = (h) => {
      const value = Math.round(h * 10) / 10;
      const i = I();
      return i && i.formatNumber ? i.formatNumber(value, { maximumFractionDigits: 1 }) : String(value);
    };
    C().barChart(document.getElementById("acDuration"), labels, [{ name: tr("views1.analytics.series.hours"), values: ms.map((m) => m.duration / 60), color: "var(--chart-duration)" }], { height: 180, title: tr("views1.analytics.duration.title", { year }), valueFmt: (v) => trimH(v) + " " + tr("views1.unit.h"), yFmt: (v) => trimH(v), highlight: hl, ...axisOpts });
    // Only a null average is a gap; a recorded 0 kcal average is a real point.
    const avgCalEl = document.getElementById("acAvgCal");
    if (!hasYearWorkouts) avgCalEl.innerHTML = emptyHTML(tr("views1.analytics.empty.year", { year }));
    else if (!hasCalData) avgCalEl.innerHTML = emptyHTML(tr("views1.analytics.empty.noCalories", { year }));
    else     C().lineChart(avgCalEl, labels, [{ name: tr("views1.analytics.series.kcalPerWorkout"), values: ms.map((m) => (m.avgCal == null ? null : Math.round(m.avgCal))), color: "var(--chart-calories)" }], { height: 180, title: tr("views1.analytics.avgCal.title", { year }), valueFmt: (v) => St().fmtNum(v) + " kcal", hoverSlot: true, ...axisOpts });

    // workout types — clean horizontal bars instead of the donut
    document.getElementById("acTypeBars").innerHTML = tb.length
      ? tb.map((t) => {
        const st = typeStyle(t.type);
        const pctLabel = fmtTypePct(t.pct, t.count);
        const barPct = t.pct > 0 ? Math.max(t.pct, 2.5) : 0;
        return `<div class="type-bar-row">
          <div class="tbr-head"><span>${esc(st.emoji)} ${esc(typeLabel(t.type))}</span><span class="tbr-meta"><span class="cnt">${St().fmtNum(t.count)} ·</span><b class="pct">${esc(pctLabel)}</b></span></div>
          <div class="tbr-track"><span${barPct === 0 ? ' class="is-zero"' : ""} style="width:${barPct}%;background:${st.color}"></span></div>
        </div>`;
      }).join("")
      : `<div class="chart-empty">${esc(tr("views1.analytics.empty.year", { year }))}</div>`;

    // workouts by day of week (session counts, in the configured week order)
    // workouts by day of week — stacked bars: the year's top 5 types per
    // weekday (type colors match the Workout types card) plus an "Other"
    // remainder, with the day total on top. Mentions count like the types
    // card, so a "Back, Biceps" session counts once for each type.
    const dws = St().weekdayTypeStacks(all, year, Store().settings.weekStartsOn, 5);
    const dowEl = document.getElementById("acDayOfWeek");
    if (!all.some((w) => St().yearOf(w.date) === year)) {
      dowEl.innerHTML = `<div class="chart-empty">${esc(tr("views1.analytics.empty.year", { year }))}</div>`;
    } else {
      const stackSeries = dws.series.map((s) => ({ ...s, style: typeStyle(s.type), label: typeLabel(s.type) }));
      dowEl.innerHTML = `<div id="acDayOfWeekChart"></div>`;
      C().barChart(document.getElementById("acDayOfWeekChart"), dws.days, stackSeries.map((s) => ({
        name: s.label, values: s.counts, color: s.style.color
      })), {
        height: 280, stacked: true, stackTotals: true, title: tr("views1.analytics.dow.title", { year }), valueFmt: (v) => workoutCountText(v),
        currentColumn: curYearNow ? dws.days.indexOf(todayDowName) : -1,
        xLabels: weekdayAxis(dws.days), allXLabels: true, padLeft: "fit"
      });
    }

    // average session duration (valid recorded durations only — months without
    // any read as gaps, never as zero; an empty year gets an empty state)
    const ad = St().monthlyAvgDuration(all, year);
    const avgDurEl = document.getElementById("acAvgDur");
    if (ad.every((m) => m.avg == null)) {
      avgDurEl.innerHTML = `<div class="chart-empty">${esc(all.some((w) => St().yearOf(w.date) === year) ? tr("views1.analytics.empty.noDurations", { year }) : tr("views1.analytics.empty.year", { year }))}</div>`;
    } else {
      C().lollipopChart(avgDurEl, labels, [{
        name: tr("views1.analytics.series.avgMinutes"), values: ad.map((m) => m.avg), color: "var(--chart-duration)"
      }], {
        height: 180,
        title: tr("views1.analytics.avgDur.title", { year }),
        ...axisOpts,
        valueFmt: (v) => St().fmtNum(Math.round(v)) + " min",
        tipFmt: (i, label, v, fmt) => {
          const m = ad[i];
          return `<div class="row"><span class="sw" style="background:${"var(--chart-duration)"}"></span>${esc(tr("views1.analytics.avgDur.tipTitle"))}: <strong>${fmt(v)}</strong></div>` +
            `<div class="row tip-sub">${esc(tr("views1.analytics.avgDur.tipBasedOn", { count: m.count, n: St().fmtNum(m.count), durations: tr("views1.analytics.avgDur.durations", { count: m.count, n: St().fmtNum(m.count) }) }))}</div>`;
        }
      });
    }

    // recovery breakdown chart (below the goals card in the left column)
    const recEl = document.getElementById("acRecoveryDow");
    if (recEl && recBd && recEligible) {
      const recNames = [tr("views1.analytics.recovery.workout"), tr("views1.analytics.recovery.rest"), tr("views1.analytics.recovery.missed")];
      C().barChart(recEl, recBd.days, [
        { name: recNames[0], values: recPer.map((p) => p.workout), color: REC_COLORS.workout },
        { name: recNames[1], values: recPer.map((p) => p.rest), color: REC_COLORS.rest },
        { name: recNames[2], values: recPer.map((p) => p.missed), color: REC_COLORS.missed }
      ], {
        height: 280,
        title: tr("views1.analytics.recovery.title"),
        stacked: true,
        stackTotals: true,
        currentColumn: curYearNow ? recBd.days.indexOf(todayDowName) : -1,
        xLabels: weekdayAxis(recBd.days), allXLabels: true, padLeft: "fit",
        stackTip: (i, label, series, colors) => {
          const p = recPer[i];
          const pct1 = (v) => {
            if (!p.eligible) return "—";
            const i18n = I();
            const val = Math.round((v / p.eligible) * 1000) / 10;
            return (i18n && i18n.formatNumber ? i18n.formatNumber(val, { maximumFractionDigits: 1 }) : String(val)) + pctSuffix();
          };
          const row = (name, v, c) => `<div class="row"><span class="sw" style="background:${c}"></span>${esc(name)}: <strong>${St().fmtNum(v)}</strong><span class="tip-sub">${esc(pct1(v))}</span></div>`;
          return `<b>${esc(label)}</b>`
            + row(recNames[0], p.workout, colors[0])
            + row(recNames[1], p.rest, colors[1])
            + row(recNames[2], p.missed, colors[2])
            + `<div class="row tip-sub">${esc(tr("views1.analytics.recovery.eligibleDay", { day: label, n: St().fmtNum(p.eligible) }))}</div>`;
        }
      });
    }

    // day-of-week info: the shared popover used by Dashboard/Tools, so the
    // hint works on click, hover, keyboard focus and touch — not just on
    // desktop hover like a native title tooltip. Bound after every render
    // because the card HTML is recreated each time.
    const dowInfo = wrap.querySelector("[data-dow-info]");
    if (dowInfo && Focus.UI.openInfoPop) {
      const html = `<b>${esc(tr("views1.analytics.dow.infoTitle"))}</b><p>${esc(tr("views1.analytics.dow.infoBody"))}</p>`;
      let hoverOpen = false;
      dowInfo.addEventListener("click", (e) => { e.stopPropagation(); hoverOpen = false; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("mouseenter", () => { hoverOpen = true; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("mouseleave", () => { if (hoverOpen) Focus.UI.closeInfoPopover(); hoverOpen = false; });
      dowInfo.addEventListener("focus", () => { hoverOpen = false; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("blur", () => { Focus.UI.closeInfoPopover(); });
    }

    // comparison (only rendered when both years actually have workouts)
    if (hasCmp) {
      const cmpLabels = cmp.months.map((m) => m.label);
      const cmpAxis = () => (phoneAxis() ? cmpLabels.map((lb) => String(lb).charAt(0)) : cmpLabels);
      C().barChart(document.getElementById("acCompareWk"), cmpLabels, [
        { name: String(a), values: cmp.months.map((m) => m.a.workouts), color: "var(--chart-workouts)" },
        { name: String(b), values: cmp.months.map((m) => m.b.workouts), color: colorB }
      ], { height: 200, title: tr("views1.analytics.compareMonthly", { a: String(a), b: String(b) }), valueFmt: (v) => workoutCountText(v), xLabels: cmpAxis, allXLabels: true, padLeft: "fit" });
      C().lineChart(document.getElementById("acCompareCum"), cmpLabels, [
        { name: tr("views1.analytics.yearWorkouts", { year: String(a) }), values: cmp.months.map((m) => m.cumA.workouts), color: "var(--chart-workouts)" },
        { name: tr("views1.analytics.yearWorkouts", { year: String(b) }), values: cmp.months.map((m) => m.cumB.workouts), color: colorB }
      ], { height: 200, area: false, title: tr("views1.analytics.compareCumulative", { a: String(a), b: String(b) }), valueFmt: (v) => workoutCountText(v), hoverSlot: true, xLabels: cmpAxis, allXLabels: true, padLeft: "fit" });
    }
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderAnalytics,
    setAnalyticsYear
  });
})(window.Focus);
