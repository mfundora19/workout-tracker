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

  /* =====================================================================
   * ANALYTICS
   * =================================================================== */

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
    const ms = St().monthlyStats(all, year);
    const cmp = hasCmp ? St().compareYears(all, a, b) : null;

    document.getElementById("analyticsCompare").innerHTML = hasCmp ? `
      <span class="lbl">Compare</span>
      <select class="select" id="anaA" aria-label="Year A">
        ${cmpYears.map((y) => `<option value="${y}" ${y === a ? "selected" : ""}>${y}</option>`).join("")}
      </select>
      <span style="color:var(--text-faint)">vs</span>
      <select class="select" id="anaB" aria-label="Year B">
        ${cmpYears.map((y) => `<option value="${y}" ${y === b ? "selected" : ""}>${y}</option>`).join("")}
      </select>
      <span style="color:var(--text-dim);font-size:13px">
        ${a}: <strong>${cmp.totals.workouts.a}</strong> workouts · <strong>${St().fmtNum(cmp.totals.calories.a)}</strong> kcal
        &nbsp;·&nbsp; ${b}: <strong>${cmp.totals.workouts.b}</strong> workouts · <strong>${St().fmtNum(cmp.totals.calories.b)}</strong> kcal
      </span>` : "";

    const wrap = document.getElementById("analyticsCharts");
    // Year-over-year comparison: A keeps the Workouts metric color, B stays
    // success-green so the two years never merge into one hue.
    const colorA = "var(--chart-workouts)", colorB = "var(--success)";
    // Future months of the current year are dimmed so charts don't end in a
    // wall of empty space — the eye reads only the months that have elapsed.
    // (null means "no dimming" — an empty array would dim everything.)
    const curYearNow = year === curYear;
    const hl = curYearNow ? ms.map((m, i) => i).filter((i) => i >= new Date().getMonth() + 1) : null;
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
      return `<div class="type-bar-row">
        <div class="tbr-head"><span>${icon} ${label}</span><span class="tbr-meta"><b class="pct" style="color:${color}">${pct == null ? "—" : pct + "%"}</b><span class="cnt">· ${hits} / ${total} ${denominator == null ? "workout days" : "logged days"}</span></span></div>
        <div class="tbr-track"><span style="width:${pct == null ? 0 : Math.max(pct, 2.5)}%;background:${color}"></span></div>
      </div>`;
    };
    const goalRows = [];
    if (gA.calPerDay != null) goalRows.push(hitRow("🔥", "Calorie goal", calHitsY, "var(--warn)"));
    if (gA.durPerDay != null) goalRows.push(hitRow("⏱️", "Duration goal", durHitsY, "var(--info)"));
    const goalCardHTML = goalRows.length
      ? `<div class="card">
          <div class="card-title"><h3>Daily goals · hit rate</h3><span class="sub">${yearDays.size} workout day${yearDays.size === 1 ? "" : "s"}</span></div>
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
    const recoveryDowCardHTML = (!recBd || !recEligible)
      ? `<div class="card">
          <div class="card-title"><h3>Active / Rest / Missed</h3><span class="sub">${year}</span></div>
          <div class="chart-empty">No recovery data in ${year} yet.</div>
        </div>`
      : `<div class="card">
          <div class="card-title"><h3>Active / Rest / Missed</h3><span class="sub">${recEligible} eligible day${recEligible === 1 ? "" : "s"}</span></div>
          <div class="stack-legend">
            <span class="stk"><span class="sw" style="background:${REC_COLORS.workout}"></span>Workout</span>
            <span class="stk"><span class="sw" style="background:${REC_COLORS.rest}"></span>Rest</span>
            <span class="stk"><span class="sw" style="background:${REC_COLORS.missed}"></span>Missed</span>
          </div>
          <div class="chart-wrap" id="acRecoveryDow"></div>
        </div>`;

    // Workout types lives in the right column so it follows the card above it
    // with the usual 16px gap; without goal cards it spans the full width
    // instead of leaving a half-empty row.
    const typesBody = `
          <div class="card-title"><h3>Workout types · ${year}</h3><span class="sub">${tbWorkouts} workouts</span></div>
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
            <div class="card-title"><h3>Workouts per month · ${year}</h3><span class="sub">frequency</span></div>
            <div class="chart-wrap" id="acMonthly"></div>
          </div>
          <div class="card">
            <div class="card-title"><h3>Workout duration · ${year}</h3><span class="sub">hours</span></div>
            <div class="chart-wrap" id="acDuration"></div>
          </div>
          <div class="card">
            <div class="card-title"><h3>Workouts by day of week · ${year}</h3><span class="sub"><button type="button" class="info-btn" data-dow-info aria-label="About workouts by day of week">${ICONS.info}</button></span></div>
            <div class="chart-wrap" id="acDayOfWeek"></div>
          </div>
          ${goalCardHTML}
          ${recoveryDowCardHTML}
        </div>
        <div class="ana-col">
          <div class="card">
            <div class="card-title"><h3>Calories per month · ${year}</h3><span class="sub">kcal</span></div>
            <div class="chart-wrap" id="acCalories"></div>
          </div>
          <div class="card">
            <div class="card-title"><h3>Average calories / workout · ${year}</h3><span class="sub">intensity trend</span></div>
            <div class="chart-wrap" id="acAvgCal"></div>
          </div>
          <div class="card">
            <div class="card-title"><h3>Average workout duration · ${year}</h3><span class="sub">minutes per session</span></div>
            <div class="chart-wrap" id="acAvgDur"></div>
          </div>
          ${typesCard}
        </div>
      </div>
      ${typesWide}


      ${hasCmp ? `
      <div class="grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-title"><h3>${a} vs ${b} · monthly workouts</h3><span class="sub">${St().fmtNum(cmp.totals.workouts.a)} vs ${St().fmtNum(cmp.totals.workouts.b)} (${St().fmtDelta(cmp.totals.workouts.diff)})</span></div>
          <div class="chart-wrap" id="acCompareWk"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>${a} vs ${b} · cumulative workouts</h3><span class="sub">${St().fmtNum(cmp.totals.workouts.a)} vs ${St().fmtNum(cmp.totals.workouts.b)} (${St().fmtDelta(cmp.totals.workouts.diff)})</span></div>
          <div class="chart-wrap" id="acCompareCum"></div>
        </div>
      </div>` : ""}
    `;

    const labels = ms.map((m) => m.label);
    // Monthly metric charts reference the centralized chart roles, so one
    // metric keeps one color everywhere (averages included).
    C().barChart(document.getElementById("acMonthly"), labels, [{ name: "Workouts", values: ms.map((m) => m.workouts), color: "var(--chart-workouts)" }], { height: 180, valueFmt: (v) => v + " workouts", highlight: hl });
    C().barChart(document.getElementById("acCalories"), labels, [{ name: "kcal", values: ms.map((m) => m.calories), color: "var(--chart-calories)" }], { height: 180, valueFmt: (v) => St().fmtNum(v) + " kcal", highlight: hl });
    // Monthly training time reads in hours on both the axis and the hover —
    // minutes pile up into unreadable 4-digit ticks over a full year.
    const trimH = (h) => String(Math.round(h * 10) / 10);
    C().barChart(document.getElementById("acDuration"), labels, [{ name: "hours", values: ms.map((m) => m.duration / 60), color: "var(--chart-duration)" }], { height: 180, valueFmt: (v) => trimH(v) + " h", yFmt: (v) => trimH(v), highlight: hl });
    C().lineChart(document.getElementById("acAvgCal"), labels, [{ name: "kcal / workout", values: ms.map((m) => (m.avgCal ? Math.round(m.avgCal) : null)), color: "var(--chart-calories)" }], { height: 180, valueFmt: (v) => St().fmtNum(v) + " kcal", hoverSlot: true });

    // workout types — clean horizontal bars instead of the donut
    document.getElementById("acTypeBars").innerHTML = tb.length
      ? tb.map((t) => {
        const st = typeStyle(t.type);
        const pctLabel = fmtTypePct(t.pct, t.count);
        return `<div class="type-bar-row">
          <div class="tbr-head"><span>${st.emoji} ${esc(t.type)}</span><span class="tbr-meta"><span class="cnt">${t.count} ·</span><b class="pct">${pctLabel}</b></span></div>
          <div class="tbr-track"><span style="width:${Math.max(t.pct, 2.5)}%;background:${st.color}"></span></div>
        </div>`;
      }).join("")
      : `<div class="chart-empty">No workouts in ${year}.</div>`;

    // workouts by day of week (session counts, in the configured week order)
    // workouts by day of week — stacked bars: the year's top 5 types per
    // weekday (type colors match the Workout types card) plus an "Other"
    // remainder, with the day total on top. Mentions count like the types
    // card, so a "Back, Biceps" session counts once for each type.
    const dws = St().weekdayTypeStacks(all, year, Store().settings.weekStartsOn, 5);
    const dowEl = document.getElementById("acDayOfWeek");
    if (!all.some((w) => St().yearOf(w.date) === year)) {
      dowEl.innerHTML = `<div class="chart-empty">No workouts in ${year}.</div>`;
    } else {
      const stackSeries = dws.series.map((s) => ({ ...s, style: typeStyle(s.type) }));
      dowEl.innerHTML = `<div id="acDayOfWeekChart"></div>`;
      C().barChart(document.getElementById("acDayOfWeekChart"), dws.days, stackSeries.map((s) => ({
        name: s.type, values: s.counts, color: s.style.color
      })), { height: 280, stacked: true, stackTotals: true, valueFmt: (v) => v + (v === 1 ? " workout" : " workouts") });
    }

    // average session duration (valid recorded durations only — months without
    // any read as gaps, never as zero; an empty year gets an empty state)
    const ad = St().monthlyAvgDuration(all, year);
    const avgDurEl = document.getElementById("acAvgDur");
    if (ad.every((m) => m.avg == null)) {
      avgDurEl.innerHTML = `<div class="chart-empty">${all.some((w) => St().yearOf(w.date) === year) ? `No recorded durations in ${year}.` : `No workouts in ${year}.`}</div>`;
    } else {
      C().lollipopChart(avgDurEl, labels, [{
        name: "Avg minutes", values: ad.map((m) => m.avg), color: "var(--chart-duration)"
      }], {
        height: 180,
        valueFmt: (v) => Math.round(v) + " min",
        tipFmt: (i, label, v, fmt) => {
          const m = ad[i];
          const plural = m.count === 1 ? "duration" : "durations";
          return `<div class="row"><span class="sw" style="background:${"var(--chart-duration)"}"></span>Avg minutes: <strong>${fmt(v)}</strong></div>` +
            `<div class="row tip-sub">Based on ${m.count} recorded ${plural}</div>`;
        }
      });
    }

    // recovery breakdown chart (below the goals card in the left column)
    const recEl = document.getElementById("acRecoveryDow");
    if (recEl && recBd && recEligible) {
      C().barChart(recEl, recBd.days, [
        { name: "Workout", values: recPer.map((p) => p.workout), color: REC_COLORS.workout },
        { name: "Rest", values: recPer.map((p) => p.rest), color: REC_COLORS.rest },
        { name: "Missed", values: recPer.map((p) => p.missed), color: REC_COLORS.missed }
      ], {
        height: 280,
        stacked: true,
        stackTotals: true,
        stackTip: (i, label, series, colors) => {
          const p = recPer[i];
          const pct1 = (v) => p.eligible ? (Math.round((v / p.eligible) * 1000) / 10) + "%" : "—";
          const row = (name, v, c) => `<div class="row"><span class="sw" style="background:${c}"></span>${name}: <strong>${v}</strong><span class="tip-sub">${pct1(v)}</span></div>`;
          return `<b>${label}</b>`
            + row("Workout", p.workout, colors[0])
            + row("Rest", p.rest, colors[1])
            + row("Missed", p.missed, colors[2])
            + `<div class="row tip-sub">Eligible ${label}s: ${p.eligible}</div>`;
        }
      });
    }

    // day-of-week info: the shared popover used by Dashboard/Tools, so the
    // hint works on click, hover, keyboard focus and touch — not just on
    // desktop hover like a native title tooltip. Bound after every render
    // because the card HTML is recreated each time.
    const dowInfo = wrap.querySelector("[data-dow-info]");
    if (dowInfo && Focus.UI.openInfoPop) {
      const html = `<b>Workouts by day of week</b><p>Stacked bars show the year's top 5 workout types per weekday, plus an Other remainder. Bar colors match the Workout types card. A "Back, Biceps" session counts once for each listed type.</p>`;
      let hoverOpen = false;
      dowInfo.addEventListener("click", (e) => { e.stopPropagation(); hoverOpen = false; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("mouseenter", () => { hoverOpen = true; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("mouseleave", () => { if (hoverOpen) Focus.UI.closeInfoPopover(); hoverOpen = false; });
      dowInfo.addEventListener("focus", () => { hoverOpen = false; Focus.UI.openInfoPop(dowInfo, html); });
      dowInfo.addEventListener("blur", () => { Focus.UI.closeInfoPopover(); });
    }

    // comparison (only rendered when both years actually have workouts)
    if (hasCmp) {
      C().barChart(document.getElementById("acCompareWk"), cmp.months.map((m) => m.label), [
        { name: String(a), values: cmp.months.map((m) => m.a.workouts), color: "var(--chart-workouts)" },
        { name: String(b), values: cmp.months.map((m) => m.b.workouts), color: colorB }
      ], { height: 200, valueFmt: (v) => v + " workouts" });
      C().lineChart(document.getElementById("acCompareCum"), cmp.months.map((m) => m.label), [
        { name: String(a) + " workouts", values: cmp.months.map((m) => m.cumA.workouts), color: "var(--chart-workouts)" },
        { name: String(b) + " workouts", values: cmp.months.map((m) => m.cumB.workouts), color: colorB }
      ], { height: 200, area: false, valueFmt: (v) => v + " workouts", hoverSlot: true });
    }
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderAnalytics
  });
})(window.Focus);
