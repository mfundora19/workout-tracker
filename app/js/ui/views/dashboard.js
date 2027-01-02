/* =========================================================================
 * Focus.UI — dashboard view
 * -------------------------------------------------------------------------
 * Greeting, KPI + comparison cards, month embed, quick add and recent
 * activity. The month grid reuses the calendar cell renderer through
 * Focus.UI (owned by the calendar module).
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/dashboard.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const In = () => Focus.Insights;
  const C = () => Focus.Charts;
  const UI = () => Focus.UI;
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const icon = Focus.UI.icon;
  const ICONS = Focus.UI.ICONS;
  const typePickerHTML = Focus.UI.typePickerHTML;
  const typeBadgesHTML = Focus.UI.typeBadgesHTML;
  const measurementTypes = Focus.UI.measurementTypes;
  const unitDefault = Focus.UI.unitDefault;
  const unitOptsHTML = Focus.UI.unitOptsHTML;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => { const i = I(); return i ? i.t(key, params) : key; };
  const num = (v, dp) => St().fmtNum(v, dp);
  const measLabel = (type) => {
    const i = I();
    return i && i.measurementTypeLabel ? i.measurementTypeLabel(type) : type;
  };
  const fmtPctInt = (pct) => {
    const i = I();
    return i && i.formatPercent ? i.formatPercent((Number(pct) || 0) / 100, 0) : (Math.round(Number(pct) || 0) + "%");
  };
  const daysText = (v) => tr("views1.daysCount", { count: Number(v), n: St().fmtNum(v) });
  const activeDaysPhrase = (count, n) => tr("views1.activeDaysInline", { count: Number(count), n: n != null ? n : St().fmtNum(count) });

  /* =====================================================================
   * DASHBOARD
   * =================================================================== */

  function formatWeekRange(start, end) {
    const i = I();
    const sY = St().yearOf(start);
    const sM = St().monthOf(start);
    const eM = St().monthOf(end);
    const locale = i && i.getLocale ? i.getLocale() : undefined;
    const shortMonth = (month) => i && i.monthShort ? i.monthShort(month - 1).replace(/\.$/, "") : new Date(2000, month - 1, 1).toLocaleDateString(locale, { month: "short" }).replace(/\.$/, "");
    const longMonth = (month) => (i && i.monthLong ? i.monthLong(month - 1) : new Date(2000, month - 1, 1).toLocaleDateString(locale, { month: "long" })).toLocaleLowerCase(locale);
    if (sM === eM) {
      return tr("views1.date.range.same", {
        monthShort: shortMonth(sM), monthLongLower: longMonth(sM),
        startDay: String(St().dayOf(start)), endDay: String(St().dayOf(end)), year: String(sY)
      });
    }
    return tr("views1.date.range.cross", {
      startMonthShort: shortMonth(sM), startMonthLongLower: longMonth(sM),
      endMonthShort: shortMonth(eM), endMonthLongLower: longMonth(eM),
      startDay: String(St().dayOf(start)), endDay: String(St().dayOf(end)), year: String(St().yearOf(end))
    });
  }

  function fmtHours(h) {
    if (h == null || !isFinite(h)) return "—";
    const r = Math.round(h * 10) / 10;
    return tr("views1.hoursCount", { count: r, n: St().fmtNum(r, Number.isInteger(r) ? 0 : 1) });
  }

  function fmtRate(r) {
    if (r == null || !isFinite(r)) return "—";
    const v = Math.round(r * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  /**
   * Full-width Personal Records & Dynamic Annual Milestones card.
   * Single card, two sections. Records use full history; milestones use
   * the selected year and adapt to remaining calendar time.
   */
  /* Last milestone snapshot per year+metric, so the celebration plays once
   * when a target advances (or completes), never on first render or reload. */
  const milestonePrev = new Map();
  function milestoneHits(year, ms) {
    const metrics = ["days", "hours", "weeks"];
    const hits = {};
    let order = 0;
    for (const key of metrics) {
      const m = ms[key];
      const snap = { target: m.target, completed: !!m.completed };
      const prev = milestonePrev.get(year + ":" + key);
      const advanced = !!prev && !prev.completed && !snap.completed &&
        prev.target != null && snap.target != null &&
        snap.target > prev.target && m.current >= prev.target;
      const completed = !!prev && !prev.completed && snap.completed;
      hits[key] = (advanced || completed) ? order++ * 90 : null;
      milestonePrev.set(year + ":" + key, snap);
    }
    return hits;
  }

  function recordsMilestonesCardHTML(year, today, all, weekStartsOn, rests) {
    const rec = In().personalRecords(all, { weekStartsOn });
    const ms = In().annualMilestones(all, year, { weekStartsOn, refISO: today, rests });
    const hits = milestoneHits(year, ms);
    const recItem = (label, value, sub) => `
      <div class="rec-item">
        <div class="rec-label">${esc(label)}</div>
        <div class="rec-value">${value != null ? esc(value) : `<span class="rec-empty">${esc(tr("views1.records.unavailable"))}</span>`}</div>
        <div class="rec-sub">${sub != null ? esc(sub) : ""}</div>
      </div>`;
    const recordsHTML = [
      rec.longest
        ? recItem(tr("views1.records.longest"), St().fmtDuration(rec.longest.duration), St().prettyDate(rec.longest.date))
        : recItem(tr("views1.records.longest"), null, tr("views1.records.noDuration")),
      rec.bestWeekDur
        ? recItem(tr("views1.records.bestWeekTime"), St().fmtDuration(rec.bestWeekDur.duration), formatWeekRange(rec.bestWeekDur.start, rec.bestWeekDur.end))
        : recItem(tr("views1.records.bestWeekTime"), null, tr("views1.records.noDuration")),
      rec.bestIntensity
        ? recItem(tr("views1.records.peakIntensity"), tr("views1.records.rateUnit", { rate: fmtRate(rec.bestIntensity.rate) }), tr("views1.records.peakIntensitySub", {
          date: St().prettyDate(rec.bestIntensity.date), calories: St().fmtNum(rec.bestIntensity.calories), duration: St().fmtDuration(rec.bestIntensity.duration)
        }))
        : recItem(tr("views1.records.peakIntensity"), null, tr("views1.records.needsCalDur")),
      rec.bestCal
        ? recItem(tr("views1.records.bestCalories"), St().fmtNum(rec.bestCal.calories) + " kcal", St().prettyDate(rec.bestCal.date))
        : recItem(tr("views1.records.bestCalories"), null, tr("views1.records.noCalories"))
    ].join("");
    const unitText = (unit, value) => tr("views1.units." + unit, { count: Number(value), n: St().fmtNum(value) });
    const mileItem = (key, label, m, unit) => {
      const pct = Math.max(0, Math.min(100, m.pct || 0));
      const isHours = key === "hours";
      const curFmt = isHours ? fmtHours(m.current) : unitText(unit, m.current);
      const tgtFmt = m.target != null
        ? (isHours ? fmtHours(m.target) : unitText(unit, m.target))
        : "—";
      const remFmt = m.completed
        ? (m.target != null && m.current >= m.target ? tr("views1.milestones.completed") : tr("views1.milestones.yearComplete"))
        : (m.remaining != null ? tr("views1.milestones.toGo", { count: Number(m.remaining), n: St().fmtNum(Math.round(m.remaining * 10) / 10), unit: tr("views1.units." + unit, { count: Number(m.remaining), n: St().fmtNum(Math.round(m.remaining * 10) / 10) }) }) : "");
      const delay = hits[key];
      return `
      <div class="mile-item${delay != null ? " mile-hit" : ""}" data-milestone="${key}"${delay != null ? ` style="--mile-delay:${delay}ms"` : ""}>
        <div class="mile-head"><span class="mile-label">${esc(label)}</span><span class="mile-nums">${esc(curFmt)} / ${esc(tgtFmt)}</span></div>
        <div class="mile-bar" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(tr("views1.milestones.progressAria", { label }))}"><span class="mile-fill${m.completed ? " done" : ""}" style="width:${pct}%"></span></div>
        <div class="mile-sub">${esc(remFmt)}${m.adapted ? " · " + esc(tr("views1.milestones.adapted")) : ""}${m.capped && !m.completed ? " · " + esc(tr("views1.milestones.capped")) : ""}</div>
      </div>`;
    };
    return `
      <div class="card big-card records-card" data-tour-target="dash-records">
        <div class="card-title"><h3>${esc(tr("views1.records.title"))}</h3><span class="sub">${esc(tr("views1.records.sub", { year }))}</span></div>
        <div class="rec-section"><div class="rec-section-title">${esc(tr("views1.records.section"))}</div><div class="rec-grid">${recordsHTML}</div></div>
        <div class="mile-section"><div class="rec-section-title">${esc(tr("views1.milestones.section", { year }))}</div><div class="mile-grid">
          ${mileItem("days", tr("views1.milestones.activeDays"), ms.days, "days")}
          ${mileItem("hours", tr("views1.milestones.trainingHours"), ms.hours, "hours")}
          ${mileItem("weeks", tr("views1.milestones.activeWeeks"), ms.weeks, "weeks")}
        </div></div>
      </div>`;
  }

  /**
   * Body Measurements for the dashboard: Weight and Waist, last 3 valid
   * readings of each as dots in chronological order (oldest left, latest
   * right in accent). A quick visual overview only — the full analysis lives in
   * Body Progress. Returns { sub, rows } where rows feed Charts.dumbbellChart.
   */
  function bodyMeasCompare(year, month, meas) {
    const settings = Store().settings;
    const all = meas || Store().measurements;
    const rows = [
      measTrendRow(measLabel("Weight"), "\u2696\uFE0F", all, "Weight", settings.weightUnit || "lb"),
      measTrendRow(measLabel("Waist"), "\uD83D\uDC4F", all, "Waist", "cm")
    ];
    return { sub: tr("views1.dashboard.bodyMeas.sub"), rows };
  }

  /** One dumbbell row: last 3 valid readings of one type, oldest left and
   *  latest right (accent). The change pill compares the latest vs the one
   *  before it. An honest empty state when there is nothing to show. */
  function measTrendRow(label, icon, all, type, displayUnit) {
    const newest = St().latestNOfType(all, type, displayUnit, 3);
    const fmtV = (r) => `${St().fmtNum(r.value, 1)}${r.unit ? " " + r.unit : ""}`;
    const note = (r) => `${St().shortDate(r.date)} \u00B7 ${fmtV(r)}`;
    const compactDate = (iso) => {
      const i = I();
      const loc = (i && i.getLocale && i.getLocale()) || undefined;
      try {
        const d = new Date(iso + "T12:00:00");
        if (!isFinite(d.getTime())) return St().shortDate(iso);
        return new Intl.DateTimeFormat(loc, { month: "numeric", day: "numeric" }).format(d);
      } catch (e) {
        return St().shortDate(iso);
      }
    };
    if (!newest.length) {
      return { label, icon, points: [], delta: null, current: null, currentDate: null, empty: tr("views1.dashboard.bodyMeas.empty", { type: label.toLocaleLowerCase((I() && I().getLocale()) || undefined) }) };
    }
    const points = newest.slice().reverse().map((r) => ({
      value: r.value,
      note: note(r),
      compactNote: `${compactDate(r.date)} \u00B7 ${fmtV(r)}`
    }));
    let delta = null;
    if (points.length >= 2) {
      const d = newest[0].value - newest[1].value;
      delta = `${d > 0 ? "+" : ""}${St().fmtNum(d, 1)}${newest[0].unit ? " " + newest[0].unit : ""}`;
    }
    return { label, icon, points, delta, current: fmtV(newest[0]), currentDate: St().shortDate(newest[0].date), empty: null };
  }

  function renderDashboard() {
    const year = Focus.App.year();
    const today = St().todayISO();
    const all = Store().workouts;
    const restSetNow = (Store().restDateSet) ? Store().restDateSet() : new Set();
    const yStats = St().yearlyStats(all, year, restSetNow);
    const month = Number(today.slice(5, 7));
    // One monthly pass per render is shared by the month grid and "This month".
    const months = St().monthlyStats(all, year, restSetNow);
    const mStats = months[month - 1];
    const { current: streak, longest } = St().streaks(all, today, restSetNow);
    // Centralized recovery figures (one source of truth). Missed Days Streak
    // is the current uninterrupted MISSED run after the latest workout —
    // REST never clears it, week/month boundaries never reset it, and today
    // is never counted. Falls back to workout-only numbers without the engine.
    const R = window.Focus && window.Focus.Recovery;
    const recCtx = (R && Store().recoveryCtx) ? Store().recoveryCtx() : null;
    const missedNow = (R && recCtx) ? R.computeMissedStreak(recCtx) : { streak: 0 };
    const yearRec = (R && recCtx) ? R.yearRecoveryStats(year, recCtx) : { restDays: 0, missedDays: 0 };
    const recActivation = recCtx ? recCtx.activationDate : null;
    const recWeekStartsOn = Store().settings.weekStartsOn;
    const consistencyR = (R && recCtx) ? R.consistentWeeks(all, restSetNow, year, { weekStartsOn: recWeekStartsOn, refISO: today, activationDate: recActivation }) : null;

    const greeting = document.getElementById("dashGreeting");
    const h = new Date().getHours();
    const greet = h < 12 ? tr("views1.dashboard.greeting.morning") : h < 18 ? tr("views1.dashboard.greeting.afternoon") : tr("views1.dashboard.greeting.evening");
    const hasData = yStats.workouts > 0;
    const activeDays = tr("views1.activeDays", { count: Number(yStats.activeDays), n: St().fmtNum(yStats.activeDays) });
    const caloriesTxt = yStats.workouts
      ? tr("views1.dashboard.greeting.caloriesBurned", { kcal: St().fmtNum(yStats.calories) })
      : tr("views1.dashboard.greeting.noCalories");
    greeting.innerHTML = `
      <h2>${esc(greet)} 👋</h2>
      <p>${hasData
        ? tr("views1.dashboard.greeting.logged", { activeDays, year, calories: caloriesTxt })
        : esc(tr("views1.dashboard.greeting.noData", { year }))}</p>`;

    const grid = document.getElementById("dashGrid");
    const parts = [];

    parts.push(quickAddCardHTML());

    // Personal Records & Dynamic Annual Milestones: full width, right below Quick Add.
    const weekStartsOn = Store().settings.weekStartsOn;
    parts.push(recordsMilestonesCardHTML(year, today, all, weekStartsOn, restSetNow));

    // --- KPI stat cards (4, one row on desktop) ---
    const best = yStats.bestMonth;
    const prevYear = year - 1;
    const prev = St().yearlyStats(all, prevYear, restSetNow);
    const yearCmp = St().compareYearsCumulative(all, year, prevYear, today, restSetNow);
    const cmpActiveA = yearCmp.totals.activeDays.a;
    const cmpActiveB = yearCmp.totals.activeDays.b;
    const cmpDelta = cmpActiveA - cmpActiveB;
    const cmpCalA = yearCmp.totals.calories.a != null ? yearCmp.totals.calories.a : 0;
    const cmpCalB = yearCmp.totals.calories.b != null ? yearCmp.totals.calories.b : 0;
    const cmpDurA = yearCmp.totals.duration.a;
    const cmpDurB = yearCmp.totals.duration.b;
    const avgDur = In().avgSessionDuration(all, year);
    const consistency = (R && recCtx) ? consistencyR : In().consistencyRate(all, year, { weekStartsOn: recWeekStartsOn, refISO: today, rests: restSetNow });
    const freq = recoveryFrequency(all, restSetNow, year, today, recActivation);
    // The year-vs-year card only makes sense when the previous year has
    // workouts; otherwise it would show a wall of zeros.
    const hasPrev = prev.workouts > 0;

    parts.push(`<div class="dash-stats${hasPrev ? "" : " cols-3"}" data-tour-target="dash-stats">
      ${statCard({
        title: tr("views1.dashboard.totals.title", { year }), icon: "trophy", cls: "",
        rows: [
          { label: tr("views1.dashboard.activeDays"), value: St().fmtNum(yStats.activeDays), tip: tr("views1.dashboard.totals.activeDaysTip") },
          { label: tr("views1.dashboard.avgSession"), value: avgDur ? St().fmtDuration(Math.round(avgDur.minutes / avgDur.days)) : "—", tip: tr("views1.dashboard.totals.avgSessionTip") },
          { label: tr("views1.dashboard.duration"), value: yStats.duration ? St().fmtDuration(yStats.duration) : "—" },
          { label: tr("views1.dashboard.avgActiveDaysMonth"), value: St().fmtNum(yStats.activeDays / 12, 1) },
          { label: tr("views1.dashboard.bestMonth"), value: best ? tr("views1.dashboard.bestMonthValue", { month: best.label, days: St().fmtNum(best.activeDays) }) : "—" },
          { label: tr("views1.dashboard.restDays"), value: St().fmtNum(yearRec.restDays), tip: tr("views1.dashboard.totals.restDaysTip", { year }) },
          { label: tr("views1.dashboard.missedDays"), value: St().fmtNum(yearRec.missedDays), tip: tr("views1.dashboard.totals.missedDaysTip", { year }) },
        ]
      })}
      ${statCard({
        title: tr("views1.dashboard.streaks.title"), icon: "flame", cls: "",
        rows: [
          { label: tr("views1.dashboard.currentStreak"), value: streak ? daysText(streak) : daysText(0), emoji: streak ? "🔥" : "", tip: tr("views1.dashboard.streaks.currentTip") },
          { label: tr("views1.dashboard.longestStreak"), value: longest ? daysText(longest) : "—", tip: tr("views1.dashboard.streaks.longestTip") },
          { label: tr("views1.dashboard.consistencyRate"), value: (yStats.activeDays || yearRec.restDays) && consistency ? fmtPctInt(consistency.pct) : "—", tip: tr("views1.dashboard.streaks.consistencyTip") },
          { label: tr("views1.dashboard.frequency"), value: freq != null ? tr("views1.dashboard.pctOfDays", { pct: fmtPctInt(freq) }) : "—", tip: tr("views1.dashboard.streaks.frequencyTip") }
        ]
      })}
      ${hasPrev ? statCard({
        title: tr("views1.dashboard.yearVs", { year, prevYear }), icon: "activity", cls: "",
        tip: tr("views1.dashboard.yearVsTip"),
        rows: [
          { label: tr("views1.dashboard.activeDays"), value: tr("views1.dashboard.compareValue", { a: St().fmtNum(cmpActiveA), b: St().fmtNum(cmpActiveB) }), delta: cmpDelta },
          { label: tr("views1.dashboard.calories"), value: tr("views1.dashboard.compareValue", { a: St().fmtNum(cmpCalA), b: St().fmtNum(cmpCalB) }), delta: cmpCalA - cmpCalB },
          { label: tr("views1.dashboard.duration"), value: tr("views1.dashboard.compareValue", { a: cmpDurA ? St().fmtDuration(cmpDurA) : "—", b: cmpDurB ? St().fmtDuration(cmpDurB) : "—" }) },
          { label: tr("views1.dashboard.longestStreak"), value: tr("views1.dashboard.compareValue", { a: St().fmtNum(yearCmp.totals.longestStreak.a), b: St().fmtNum(yearCmp.totals.longestStreak.b) }) },
        ]
      }) : ""}
      ${goalsCardHTML()}
    </div>`);

    // --- This week / This month (large comparison KPI cards) ---
    // "This week" is scoped to the selected year, matching "This month".
    const yearWk = all.filter((w) => St().yearOf(w.date) === year);
    const yearRests = new Set(Array.from(restSetNow).filter((d) => St().yearOf(d) === year));
    // Historical/future years map today's month/day into the selected year so
    // the week window and the month/year totals all stay in that year.
    const isCurrentYear = Number(year) === St().yearOf(today);
    const todayMonth = St().monthOf(today);
    const mappedToday = isCurrentYear ? today : St().isoDate(year, todayMonth, Math.min(St().dayOf(today), St().daysInMonth(year, todayMonth)));
    const wk = St().weeklyStats(yearWk, mappedToday, weekStartsOn, yearRests);
    const weekEndLabel = (I() && I().weekdayLong) ? I().weekdayLong(weekStartsOn === "sunday" ? 6 : 0) : (weekStartsOn === "sunday" ? "Saturday" : "Sunday");
    const weekSubText = isCurrentYear
      ? tr("views1.dashboard.period.weekSub", { start: St().shortDate(wk.start), end: St().shortDate(wk.end), day: weekEndLabel })
      : tr("views1.dashboard.period.weekSubYear", { range: formatWeekRange(wk.start, wk.end), day: weekEndLabel });
    // Longest run of consecutive active days (workout or logged rest) inside each week window.
    const yearActivity = St().activityDaySet(yearWk, yearRests);
    const wkStreak = (start, end) => St().longestStreakInSet(new Set(Array.from(yearActivity).filter((d) => d >= start && d <= end)));
    const wkStreaks = {
      cur: wkStreak(wk.start, wk.end),
      prev: wkStreak(St().addDays(wk.start, -7), St().addDays(wk.end, -7))
    };
    // Best day = the single day with the most calories in the period (date + kcal).
    const bestDayOf = (rows) => {
      let best = null;
      St().dayAggregates(rows).forEach((a, iso) => {
        if (!best || a.calories > best.calories) best = { date: iso, calories: a.calories };
      });
      return best;
    };
    const wkBest = {
      cur: bestDayOf(yearWk.filter((w) => w.date >= wk.start && w.date <= wk.end)),
      prev: bestDayOf(yearWk.filter((w) => w.date >= St().addDays(wk.start, -7) && w.date <= St().addDays(wk.end, -7)))
    };
    const prevMonth = month > 1 ? months[month - 2] : St().monthlyStats(all, year - 1, restSetNow)[11];
    const curDaysInPeriod = St().daysInMonth(year, month);
    const prevDaysInPeriod = month > 1 ? St().daysInMonth(year, month - 1) : St().daysInMonth(year - 1, 12);
    const prevMonthYear = month > 1 ? year : year - 1;
    const prevMonthNum = month > 1 ? month - 1 : 12;
    const moBest = {
      cur: bestDayOf(all.filter((w) => St().yearOf(w.date) === year && St().monthOf(w.date) === month)),
      prev: bestDayOf(all.filter((w) => St().yearOf(w.date) === prevMonthYear && St().monthOf(w.date) === prevMonthNum))
    };

        const monthName = (I() && I().monthLong) ? I().monthLong(month - 1) : St().MONTHS_LONG[month - 1];
    parts.push(`<div class="dash-compare">
      ${periodCard({
        title: tr("views1.dashboard.thisWeek"),
        sub: weekSubText,
        value: wk.cur.activeDays,
        pct: St().pctVsPrev(wk.cur.activeDays, wk.prev.activeDays),
        vs: tr("views1.dashboard.vs.lastWeek"),
        period: "week",
        cur: periodMetrics(wk.cur, { daysInPeriod: 7, bestStreak: wkStreaks.cur, bestDay: wkBest.cur, currentStreak: wkStreaks.cur }),
        streakLabel: tr("views1.dashboard.weekStreak"),
        missedStreak: missedNow.streak,
        prev: periodMetrics(wk.prev, { daysInPeriod: 7, bestStreak: wkStreaks.prev, bestDay: wkBest.prev })
      })}
      ${periodCard({
        title: tr("views1.dashboard.thisMonth"),
        sub: monthName + " " + year,
        value: mStats.activeDays,
        pct: St().pctVsPrev(mStats.activeDays, prevMonth.activeDays),
        vs: tr("views1.dashboard.vs.lastMonth"),
        period: "month",
        cur: periodMetrics(mStats, { daysInPeriod: curDaysInPeriod, bestDay: moBest.cur, currentStreak: streak }),
        missedStreak: missedNow.streak,
        prev: periodMetrics(prevMonth, { daysInPeriod: prevDaysInPeriod, bestDay: moBest.prev })
      })}
    </div>`);

    // --- This month calendar + Body Measurements (side by side) ---
    // The month grid reuses the Calendar's own cell renderer (with day-jump
    // hooks), so heat levels, goal badges and the best-day ring always
    // match the Calendar view.
    const bodyMeas = bodyMeasCompare(year, month);
    parts.push(`
      <div class="dash-charts">
        <div class="card dash-month">
          <div class="card-title"><h3>${esc(monthName)} ${esc(String(year))}</h3><button class="btn btn-ghost btn-sm" data-action="openmonth" data-month="${month}">${esc(tr("views1.dashboard.openInCalendar"))}</button></div>
          <div class="weekdays">${St().weekdayLabels(weekStartsOn).map((d) => `<span>${esc(d)}</span>`).join("")}</div>
          <div class="days-grid" id="dashMonthGrid">${UI().monthCellsHTML(year, month, { linkDays: true })}</div>
        </div>
        <div class="card">
          <div class="card-title"><h3>${esc(tr("views1.dashboard.bodyMeas.title"))}</h3><span class="sub">${esc(bodyMeas.sub)}</span></div>
          <div class="meas-summary">
            ${bodyMeas.rows.map((r) => `<div class="meas-sum">
              <span class="ms-label">${r.icon} ${esc(r.label)}</span>
              <span class="ms-value">${r.current ? esc(r.current) : "—"}</span>
              <span class="ms-foot">${r.delta != null ? `<span class="delta flat">${esc(r.delta)}</span>` : ""}<span class="ms-date">${r.currentDate ? esc(r.currentDate) : esc(tr("views1.dashboard.bodyMeas.noReadings"))}</span></span>
            </div>`).join("")}
          </div>
          <div class="chart-wrap" id="dashBodyMeas"></div>
        </div>
      </div>`);

    // --- Recent activity (3 most recent workout days) ---
    const recent = recentDays(all, 3);
    parts.push(`
      <div class="card big-card">
        <div class="card-title"><h3>${esc(tr("views1.dashboard.recent.title"))}</h3><span class="sub">${esc(tr("views1.dashboard.recent.sub"))}</span></div>
        <div id="dashRecent">${recent.length ? recentRows(recent) : `<div class="chart-empty">${esc(tr("views1.dashboard.recent.empty"))}</div>`}</div>
      </div>`);

    grid.innerHTML = parts.join("");

    // Explanatory popovers for the totals + streaks info buttons.
    bindStatTips(grid);

    // Staggered entrance plays only when the view was just shown. The class is
    // also removed on plain re-renders so freshly-created children never re-play it.
    if (state.dashEnter) {
      state.dashEnter = false;
      grid.classList.remove("dash-enter");
      void grid.offsetWidth; // reflow so a second visit re-triggers the animation
      grid.classList.add("dash-enter");
    } else {
      grid.classList.remove("dash-enter");
    }

    // Drop any lingering hover tip — the pills were just re-created.
    Focus.Charts.hideTip();

    // One-time delegation: hovering a comparison pill for >0.75s reveals the
    // previous period's actual value (never shown in the card itself).
    if (!prevTipBound) {
      prevTipBound = true;
      bindPrevTipHover(grid);
    }

    // Body Measurements (last 3 valid readings per metric). Pure HTML content —
    // the card sizes itself, so no height-matching is needed here.
    C().dumbbellChart(document.getElementById("dashBodyMeas"), bodyMeas.rows);
  }

  /** Label of the nth quick-add measurement row: "Measurement", "Measurement 2", … */
  function qaMeasRowLabel(index) {
    return index === 0 ? tr("views1.quick.measurement") : tr("views1.quick.measurementN", { n: index + 1 });
  }

  /** Keep the submit button plural in sync with the number of measurement rows. */
  function updateQaMeasSubmit(rowsEl) {
    const submit = document.querySelector('#quickMeasForm button[type="submit"]');
    const count = rowsEl ? rowsEl.children.length : 1;
    if (submit && submit.lastChild && submit.lastChild.nodeType === 3) {
      submit.lastChild.textContent = tr("views1.quick.addMeasurementBtn", { count });
    }
  }

  /** Availability line for the Quick Add rest form (today's week by default).
   *  Remaining quota never overrides the missed-streak block. */
  function quickRestInfoHTML() {
    const R = window.Focus && window.Focus.Recovery;
    const fallback = () => tr("views1.quick.restInfo.fallback");
    if (!R) return fallback();
    try {
      const today = St().todayISO();
      const ctx = Store().recoveryCtx ? Store().recoveryCtx() : null;
      if (!ctx) return fallback();
      const verdict = R.canRegisterRest(today, ctx);
      if (verdict.ok) return tr("views1.quick.restInfo.allowance", {
        used: St().fmtNum(verdict.used), limit: St().fmtNum(verdict.limit), available: St().fmtNum(verdict.remaining + 1)
      });
      if (verdict.code === "WEEKLY_LIMIT_REACHED") return tr("views1.quick.restInfo.weeklyLimit", { used: St().fmtNum(verdict.used), limit: St().fmtNum(verdict.limit) });
      return verdict.message;
    } catch (e) {
      return fallback();
    }
  }

  /** One row of the quick-add measurement form: type + value + unit.
   *  The date is shared above the rows, so every row defaults to it. */
  function quickMeasRowHTML(index, selectedType) {
    const types = measurementTypes();
    const opts = types.map((t) => `<option value="${esc(t)}" ${t === selectedType ? "selected" : ""}>${esc(measLabel(t))}</option>`).join("");
    const id = "qm" + (index === 0 ? "" : index + 1);
    const typeKey = selectedType === "__custom__" ? "" : selectedType;
    const allowCustom = Focus.UI.isCustomMeasurementType ? Focus.UI.isCustomMeasurementType(typeKey) : false;
    const initUnit = unitDefault(typeKey);
    const lim = Focus.UI.measurementLimits ? Focus.UI.measurementLimits(typeKey, initUnit) : { min: 0, max: 100000 };
    const digitLim = Focus.UI.measurementDigitLimits ? Focus.UI.measurementDigitLimits(typeKey) : { maxInt: 4, maxDec: 2 };
    return `<div class="qa-meas-row" data-qa-row="${index}">
      <div class="field">
        <label for="${id}Type">${esc(qaMeasRowLabel(index))}</label>
        <select class="select qm-type" id="${id}Type">${opts}
          <option value="__custom__">➕ ${esc(tr("views1.quick.customOption"))}</option>
        </select>
        <input class="input qm-custom" id="${id}CustomType" type="text" placeholder="${esc(tr("views1.quick.customTypePlaceholder"))}" style="margin-top:8px;display:none">
      </div>
      <div class="field">
        <label for="${id}Value">${esc(tr("views1.quick.value"))}</label>
        <input class="input qm-value" id="${id}Value" type="number" step="any" min="${lim.min}" max="${lim.max}" data-max-int="${digitLim.maxInt}" data-max-dec="${digitLim.maxDec}" placeholder="${esc(tr("views1.quick.valuePlaceholder"))}">
      </div>
      <div class="field">
        <label for="${id}Unit">${esc(tr("views1.quick.unit"))}</label>
        <select class="select qm-unit" id="${id}Unit">${unitOptsHTML(initUnit, allowCustom)}</select>
        <input class="input qm-custom-unit" id="${id}CustomUnit" type="text" maxlength="20" placeholder="${esc(tr("shell.forms.customUnitPlaceholder"))}" aria-label="${esc(tr("shell.forms.customUnit"))}" style="margin-top:8px;display:none">
      </div>
      <button type="button" class="mini-btn danger qa-meas-remove" data-action="remove-meas-row" aria-label="${esc(tr("views1.quick.removeMeasurement"))}" title="${esc(tr("views1.quick.removeMeasurement"))}">✕</button>
    </div>`;
  }

  function quickAddCardHTML() {
    const mode = state.qaMode;
    const measTypes = state.qaMeasTypes && state.qaMeasTypes.length ? state.qaMeasTypes : ["Weight"];
    const restInfo = quickRestInfoHTML();
    return `
      <div class="card quick-add big-card" data-tour-target="dash-quick-add">
        <div class="card-title">
          <h3>⚡ ${esc(tr("views1.quick.title"))}</h3>
          <div class="seg" role="group" aria-label="${esc(tr("views1.quick.typeAria"))}">
            <button type="button" class="seg-btn ${mode === "rest" ? "is-active" : ""}" data-qamode="rest" aria-pressed="${mode === "rest" ? "true" : "false"}">🛌 ${esc(tr("views1.quick.rest"))}</button>
            <button type="button" class="seg-btn ${mode === "workout" ? "is-active" : ""}" data-qamode="workout" aria-pressed="${mode === "workout" ? "true" : "false"}">💪 ${esc(tr("views1.quick.workout"))}</button>
            <button type="button" class="seg-btn ${mode === "measurement" ? "is-active" : ""}" data-qamode="measurement" aria-pressed="${mode === "measurement" ? "true" : "false"}">📏 ${esc(tr("views1.quick.measurementTab"))}</button>
          </div>
        </div>
        <form id="quickRestForm" ${mode === "rest" ? "" : "hidden"}>
          <div class="form-grid">
            <div class="field">
              <label for="qaRestDate">${esc(tr("views1.quick.date"))}</label>
              <input class="input" id="qaRestDate" name="date" type="date" max="${St().todayISO()}" value="${St().todayISO()}">
            </div>
            <div class="field">
              <label for="qaRestNotes">${esc(tr("views1.quick.notes"))}</label>
              <input class="input" id="qaRestNotes" name="notes" type="text" maxlength="500" placeholder="${esc(tr("views1.quick.restNotesPlaceholder"))}">
            </div>
          </div>
          <p class="modal-sub" id="qaRestInfo">${restInfo}</p>
          <div class="quick-actions">
            <button type="submit" class="btn btn-primary">${ICONS.plus} ${esc(tr("views1.quick.addRestDay"))}</button>
          </div>
        </form>
        <form id="quickAddForm" ${mode === "workout" ? "" : "hidden"}>
          <div class="form-grid qa-workout-grid">
            <div class="field">
              <label for="qaDate">${esc(tr("views1.quick.date"))}</label>
              <input class="input" id="qaDate" name="date" type="date" max="${St().todayISO()}" value="${St().todayISO()}">
            </div>
            <div class="field" style="grid-column:1/-1">
              <label for="qaPickerToggle">${esc(tr("views1.quick.type"))}</label>
              ${typePickerHTML("qa", [])}
              <input type="hidden" id="qaType" name="type" value="">
            </div>
            <div class="field">
              <label for="qaDuration">${esc(tr("views1.quick.duration"))}</label>
              <input class="input" id="qaDuration" name="duration" type="number" min="1" max="720" step="1" placeholder="${esc(tr("views1.quick.durationPlaceholder"))}">
            </div>
            <div class="field">
              <label for="qaCalories">${esc(tr("views1.quick.calories"))}</label>
              <div class="qa-calories-row" style="display:flex;gap:8px;align-items:stretch">
                <input class="input" id="qaCalories" name="calories" type="number" min="0" max="10000" step="1" placeholder="${esc(tr("views1.quick.caloriesPlaceholder"))}" style="flex:1;min-width:0">
                <button type="button" class="mini-btn" data-action="toggle-qa-notes" title="${esc(tr("views1.quick.addNotes"))}" aria-label="${esc(tr("views1.quick.addNotes"))}" style="flex:0 0 auto;width:auto;white-space:nowrap;padding:0 12px;height:auto;align-self:stretch;font-size:13px;font-weight:600;gap:6px">${esc(tr("views1.quick.notesBtn"))}</button>
              </div>
            </div>
            <div class="field" id="qaNotesWrap" hidden style="grid-column:1/-1">
              <label for="qaNotes">${esc(tr("views1.quick.notes"))}</label>
              <input class="input" id="qaNotes" name="notes" type="text" maxlength="500" placeholder="${esc(tr("views1.quick.workoutNotesPlaceholder"))}">
            </div>
          </div>
          <div class="quick-actions">
            <button type="submit" class="btn btn-primary">${ICONS.plus} ${esc(tr("views1.quick.addWorkout"))}</button>
          </div>
        </form>
        <form id="quickMeasForm" ${mode === "measurement" ? "" : "hidden"}>
          <div class="field">
            <label for="qmDate">${esc(tr("views1.quick.date"))}</label>
            <input class="input" id="qmDate" name="date" type="date" max="${St().todayISO()}" value="${St().todayISO()}">
          </div>
          <div class="qa-meas-rows" id="qaMeasRows">
            ${measTypes.map((t, i) => quickMeasRowHTML(i, t)).join("")}
          </div>
          <div class="quick-actions">
            <button type="button" class="btn btn-ghost" data-action="add-meas-row">${ICONS.plus} ${esc(tr("views1.quick.addAnother"))}</button>
            <button type="submit" class="btn btn-primary">${ICONS.plus}${esc(tr("views1.quick.addMeasurementBtn", { count: measTypes.length }))}</button>
          </div>
        </form>
      </div>`;
  }

  function statCard({ title, icon: iconName, cls, rows, tip }) {
    const hasStatus = rows.some((r) => r.status);
    return `
      <div class="card stat${hasStatus ? " has-status" : ""}">
        <div class="stat-top">
          <span class="stat-label">${esc(title)}</span>
          ${icon(iconName, "stat-icon " + cls)}
        </div>
        ${rows.map((r) => `
          <div class="stat-row"${r.tip ? ` data-stat-tip data-stat-title="${esc(r.label)}" data-stat-text="${esc(r.tip)}" tabindex="0"` : ""}>
            <span class="l">${r.emoji ? `<span class="sr-emoji" aria-hidden="true">${r.emoji}</span>` : ""}<span class="sr-label">${esc(r.label)}</span></span>
            <span class="v">${r.value != null && r.value !== "" ? `<span class="sr-value">${esc(r.value)}</span>` : ""}${r.status ? ` <span class="sr-status" aria-hidden="true">${r.status}</span>` : ""}${r.delta != null ? ` ${deltaPill(r.delta)}` : ""}</span>
          </div>`).join("")}
        ${tip ? `<div class="stat-foot"><button type="button" class="info-btn" data-stat-tip data-stat-title="${esc(title)}" data-stat-text="${esc(tip)}" aria-label="${esc(tr("views1.info.about", { label: title }))}">${ICONS.info}</button></div>` : ""}
      </div>`;
  }

  /** Explanatory popovers for stat cards. A card-level info button opens on
   *  click, hover, and keyboard focus. A stat row with a tip reveals its
   *  explanation after hovering 0.8s (or on click / keyboard focus), anchored
   *  to that row so the popover never covers its value. Leaving, blurring,
   *  outside click, or Escape closes it. Bound after every render because the
   *  rows are recreated each time. */
  const STAT_TIP_HOVER_MS = 800;
  let statTipTimer = null;

  function bindStatTips(root) {
    clearTimeout(statTipTimer);
    statTipTimer = null;
    root.querySelectorAll("[data-stat-tip]").forEach((el) => {
      const html = `<b>${esc(el.dataset.statTitle || tr("views1.info.aboutMetric"))}</b><p>${esc(el.dataset.statText || "")}</p>`;
      if (el.classList.contains("info-btn")) {
        let hoverOpen = false;
        el.addEventListener("click", (e) => { e.stopPropagation(); hoverOpen = false; UI().openInfoPop(el, html); });
        el.addEventListener("mouseenter", () => { hoverOpen = true; UI().openInfoPop(el, html); });
        el.addEventListener("mouseleave", () => { if (hoverOpen) { UI().closeInfoPopover(); hoverOpen = false; } });
        el.addEventListener("focus", () => { hoverOpen = false; UI().openInfoPop(el, html); });
        el.addEventListener("blur", () => { UI().closeInfoPopover(); });
        return;
      }
      let hoverOpen = false;
      const open = () => { if (el.isConnected) UI().openInfoPop(el, html); };
      el.addEventListener("mouseenter", () => {
        hoverOpen = true;
        clearTimeout(statTipTimer);
        statTipTimer = setTimeout(() => {
          statTipTimer = null;
          if (hoverOpen) open();
        }, STAT_TIP_HOVER_MS);
      });
      el.addEventListener("mouseleave", () => {
        clearTimeout(statTipTimer);
        statTipTimer = null;
        if (hoverOpen) { UI().closeInfoPopover(); hoverOpen = false; }
      });
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        clearTimeout(statTipTimer);
        statTipTimer = null;
        hoverOpen = false;
        open();
      });
      el.addEventListener("focus", () => {
        clearTimeout(statTipTimer);
        statTipTimer = null;
        hoverOpen = false;
        open();
      });
      el.addEventListener("blur", () => { UI().closeInfoPopover(); });
    });
  }

  function deltaPill(v) {
    if (v === 0) return `<span class="delta flat">±0</span>`;
    const cls = v > 0 ? "up" : "down";
    return `<span class="delta ${cls}">${v > 0 ? "▲" : "▼"} ${St().fmtNum(Math.abs(v))}</span>`;
  }

  /**
   * Large comparison KPI card ("This week" / "This month") — a headline
   * workout count + % pill vs the previous period, plus a compact grid of
   * secondary metrics (days, calories, duration, intensity), each with its
   * own delta pill. Shares the large-card tier (title + sub) with the chart
   * cards below it.
   */
  function periodCard({ title, sub, value, pct, vs, period, cur, prev, streakLabel, missedStreak }) {
    // Hover tip (revealed after 2s on a pill): the previous period's actual value.
    const prevDays = prev.activeDays != null ? prev.activeDays : prev.days;
    const tip = prevDays
      ? { label: tr("views1.dashboard.last." + period), value: activeDaysPhrase(prevDays) }
      : null;
    const hasAnyActive = Number(value) > 0 || Number(prevDays) > 0;
    return `
      <div class="card period-card">
        <div class="card-title">
          <h3>${esc(title)}</h3>
          <span class="sub">${esc(sub)}</span>
        </div>
        <div class="period-body">
          <div class="period-hero">
            <div class="period-value">${St().fmtNum(value)}<span>${esc(tr("views1.activeDaysWord", { count: Number(value) }))}</span></div>
            ${hasAnyActive ? pctPill(pct, vs, tip) : ""}
          </div>
          <div class="stat-mini-grid">
            ${metricTile(tr("views1.dashboard.missedDaysStreak"), missedStreak != null ? missedStreak : cur.missedStreak, null, (v) => daysText(v), period, "", { emptyWhenZero: false, tip: tr("views1.dashboard.missedDaysStreakTip") })}
            ${metricTile(tr("views1.dashboard.calories"), cur.calories, prev.calories, (v) => St().fmtNum(v), period, "kcal")}
            ${metricTile(tr("views1.dashboard.duration"), cur.duration, prev.duration, (v) => St().fmtDuration(v), period)}
            ${metricTile(tr("views1.dashboard.avgKcalActiveDay"), cur.avgCal, prev.avgCal, (v) => St().fmtNum(v), period, "kcal")}
            ${metricTile(tr("views1.dashboard.avgTimeActiveDay"), cur.avgDur, prev.avgDur, (v) => St().fmtDuration(v), period)}
            ${metricTile(tr("views1.dashboard.caloriesPerDay"), cur.calPerDay, prev.calPerDay, (v) => St().fmtNum(v), period, "kcal")}
            ${metricTile(streakLabel || tr("views1.dashboard.currentStreak"), cur.curStreak, null, (v) => daysText(v), period, "", { emptyWhenZero: false })}
            ${bestDayTile(cur.bestDay, prev.bestDay, period)}
            ${metricTile(tr("views1.dashboard.bestStreak"), cur.bestStreak, prev.bestStreak, (v) => daysText(v), period)}
          </div>
        </div>
      </div>`;
  }

  /**
   * Normalize a week/month stats object for the metric tiles. Computes the
   * per-workout averages from the raw aggregates so both periods behave
   * identically; opts: { daysInPeriod, bestStreak, bestDay } for
   * metrics that need the period length or a run-of-days computation the
   * stats object lacks.
   */
  function periodMetrics(s, opts) {
    const o = opts || {};
    const activeDays = s.activeDays != null ? s.activeDays : s.days;
    return {
      workouts: s.workouts,
      days: s.days,
      activeDays,
      calories: s.calories,
      duration: s.duration,
      avgCal: activeDays ? s.calories / activeDays : null,
      avgDur: activeDays ? s.duration / activeDays : null,
      calPerDay: o.daysInPeriod ? s.calories / o.daysInPeriod : null,
      curStreak: o.currentStreak != null ? o.currentStreak : null,
      bestDay: o.bestDay != null ? o.bestDay : null,
      bestStreak: o.bestStreak != null ? o.bestStreak : (s.bestStreak != null ? s.bestStreak : null)
    };
  }

  /**
   * Compact stat tile: label + current value + signed % pill vs the previous
   * period. opts: { lowerIsBetter } flips the pill colors so a drop reads
   * green (used for missed streaks, where less is good); { emptyWhenZero: false }
   * keeps 0 meaningful instead of collapsing the tile to an em dash (a
   * missed streak of 0 days means "no missed days right now"); { tip }
   * adds a title tooltip explaining the metric.
   */
  function metricTile(label, cur, prev, fmt, period, unit, opts) {
    const o = opts || {};
    const hasPrev = prev != null && prev > 0;
    // null current value (e.g. average with no workouts) or nothing recorded
    // in either period → em dash, no pill — never a misleading percentage.
    // Zero stays visible only when the caller says it is a real value.
    if (cur == null || (cur <= 0 && !hasPrev && o.emptyWhenZero !== false)) return `<div class="stat-mini"><div class="l">${esc(label)}</div><div class="v">—</div></div>`;
    const val = cur > 0 ? fmt(cur) : (o.emptyWhenZero === false ? fmt(cur) : "0");
    const tip = hasPrev ? { label: tr("views1.dashboard.last." + period), value: fmt(prev) + (unit ? " " + unit : "") } : null;
    const pill = hasPrev ? pctPill(St().pctVsPrev(cur > 0 ? cur : 0, prev), "", tip, o.lowerIsBetter) : "";
    const title = o.tip ? ` title="${esc(o.tip)}"` : "";
    return `<div class="stat-mini"${title}><div class="l">${esc(label)}</div><div class="v">${val} ${pill}</div></div>`;
  }

  /** Best-day tile: shows only the best day's date; the kcal metrics of both periods
   *  appear on the % pill's hover tooltip vs the previous period's best day. */
  function bestDayTile(cur, prev, period) {
    const bestLabel = tr("views1.dashboard.bestDay");
    if (!cur) return `<div class="stat-mini"><div class="l">${esc(bestLabel)}</div><div class="v">—</div></div>`;
    const val = esc(St().shortDate(cur.date));
    let pill = "";
    if (prev) {
      const tip = {
        label: tr("views1.dashboard.this." + period),
        value: tr("views1.dashboard.bestDayTip", {
          thisLabel: tr("views1.dashboard.this." + period), lastLabel: tr("views1.dashboard.lastInline." + period),
          curDate: St().shortDate(cur.date), curKcal: St().fmtNum(cur.calories),
          prevDate: St().shortDate(prev.date), prevKcal: St().fmtNum(prev.calories)
        })
      };
      pill = pctPill(St().pctVsPrev(cur.calories, prev.calories), "", tip);
    }
    return `<div class="stat-mini"><div class="l">${esc(bestLabel)}</div><div class="v">${val} ${pill}</div></div>`;
  }

  /** Delta pill in the "2026 vs 2025" style — signed percentage, optional period label, and an optional hover tip revealing the previous period's actual value. With lowerIsBetter, colors flip so a decrease reads green (e.g. rest days). */
  function pctPill(pct, vs, tip, lowerIsBetter) {
    const suffix = vs ? " " + tr("views1.dashboard.vsLabel", { label: vs }) : "";
    const pctSuffix = tr("views1.percentSuffix");
    let cls, text;
    if (pct === 0) {
      cls = "flat";
      text = `±0${pctSuffix}${suffix}`;
    } else {
      const up = pct > 0;
      // Base class follows the raw direction; with lowerIsBetter the good-down /
      // bad-up marker overrides its colors (a falling rest streak reads green).
      cls = up ? "up" : "down";
      if (lowerIsBetter) cls += up ? " bad-up" : " good-down";
      text = `${up ? "▲" : "▼"} ${St().fmtDelta(pct)}${pctSuffix}${suffix}`;
    }
    if (!tip) return `<span class="delta ${cls}">${esc(text)}</span>`;
    // Previous-period value is part of the button's accessible name, and the
    // tooltip is revealed by focus, keyboard activation, tap and mouse hover.
    const attrs = ` data-prev="${esc(tip.value)}" data-prev-label="${esc(tip.label)}" aria-label="${esc(text + " — " + tip.label + " " + tip.value)}"`;
    return `<button type="button" class="delta ${cls}"${attrs}>${esc(text)}</button>`;
  }

  /* --- previous-period tooltips: mouse hover, keyboard focus/activation and tap --- */
  let prevTipBound = false;
  let prevTipTimer = null;
  let prevTipPinned = null;

  /** Show the previous-period value tooltip near the cursor, or anchored to the
   *  pill when the interaction has no pointer coordinates (keyboard/touch). */
  function showPrevTip(pill, e) {
    const r = pill.getBoundingClientRect();
    const hasPoint = e && isFinite(e.clientX) && isFinite(e.clientY) && (e.clientX !== 0 || e.clientY !== 0);
    const x = hasPoint ? e.clientX : r.left + r.width / 2;
    const y = hasPoint ? e.clientY : r.bottom;
    C().showTipHTML(`<b>${esc(pill.getAttribute("data-prev-label") || "")}</b> ${esc(pill.getAttribute("data-prev") || "")}`, x, y);
  }

  function hidePrevTip() {
    clearTimeout(prevTipTimer);
    prevTipTimer = null;
    prevTipPinned = null;
    C().hideTip();
  }

  /** Event delegation on the dashboard grid: hover a pill 0.3s → show; focus,
   *  Enter/Space and touch pointerdown reveal it immediately and pin it until
   *  Escape, focus moving away, or a tap/click outside. */
  function bindPrevTipHover(grid) {
    grid.addEventListener("mouseover", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (!pill || prevTipPinned) return;
      clearTimeout(prevTipTimer);
      prevTipTimer = setTimeout(() => {
        prevTipTimer = null;
        showPrevTip(pill, e);
      }, 300);
    });
    // Once visible, follow the pointer; while the 0.3s is still counting, keep the anchor.
    grid.addEventListener("mousemove", (e) => {
      if (prevTipTimer || prevTipPinned) return;
      const pill = e.target.closest(".delta[data-prev]");
      if (pill && !document.getElementById("chartTooltip").hidden) showPrevTip(pill, e);
    });
    grid.addEventListener("mouseout", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (!pill || prevTipPinned === pill) return;
      clearTimeout(prevTipTimer);
      prevTipTimer = null;
      if (!prevTipPinned) Focus.Charts.hideTip();
    });
    grid.addEventListener("focusin", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (!pill) return;
      clearTimeout(prevTipTimer);
      prevTipTimer = null;
      prevTipPinned = pill;
      showPrevTip(pill);
    });
    grid.addEventListener("focusout", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (pill && prevTipPinned === pill) hidePrevTip();
    });
    grid.addEventListener("pointerdown", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (!pill || e.pointerType === "mouse") return;
      e.stopPropagation();
      clearTimeout(prevTipTimer);
      prevTipTimer = null;
      prevTipPinned = pill;
      showPrevTip(pill, e);
    });
    grid.addEventListener("click", (e) => {
      const pill = e.target.closest(".delta[data-prev]");
      if (!pill) return;
      clearTimeout(prevTipTimer);
      prevTipTimer = null;
      prevTipPinned = pill;
      showPrevTip(pill, e);
    });
    document.addEventListener("pointerdown", (e) => {
      const pill = e.target && e.target.closest ? e.target.closest(".delta[data-prev]") : null;
      clearTimeout(prevTipTimer);
      prevTipTimer = null;
      if (pill) { prevTipPinned = null; return; }
      hidePrevTip();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (prevTipPinned || prevTipTimer || !document.getElementById("chartTooltip").hidden) hidePrevTip();
    });
  }

  /** Weekly recovery quota row for the Goals card: used vs allowed rest
   *  days this week. A quota indicator, not a requirement — unused days are
   *  fine. Returns null when the recovery engine is unavailable. */
  function weeklyRestRow() {
    try {
      const R = window.Focus && window.Focus.Recovery;
      if (!R || !Store().recoveryCtx) return null;
      const ctx = Store().recoveryCtx();
      const today = St().todayISO();
      const limit = R.getPolicyForWeek(today, ctx.recovery, ctx.weekStartsOn);
      const used = R.getWeeklyRestUsed(ctx.restSet, R.weekIdOf(today, ctx.weekStartsOn), ctx.weekStartsOn);
      const remaining = Math.max(0, limit - used);
      const tip = limit === 0
        ? tr("views1.dashboard.restRow.tipDisabled", { limit: St().fmtNum(limit), remaining: St().fmtNum(remaining) })
        : tr("views1.dashboard.restRow.tip", { limit: St().fmtNum(limit), remaining: St().fmtNum(remaining) });
      return {
        label: tr("views1.dashboard.restRow.label"),
        value: `${St().fmtNum(used)} / ${St().fmtNum(limit)}`,
        emoji: "🛌",
        tip
      };
    } catch (e) { return null; }
  }

  /** Progress toward the user's goals (set in Settings). Shown as a stat card. */
  function goalsCardHTML() {
    const g = Store().settings.goals || {};
    const has = g.calPerDay != null || g.durPerDay != null || g.workoutsPerWeek != null;
    if (!has && !weeklyRestRow()) {
      return statCard({
        title: tr("views1.dashboard.goals.title"), icon: "target", cls: "",
        rows: [{ label: tr("views1.dashboard.goals.empty"), value: "🎯", emoji: "" }]
      });
    }
    const today = St().todayISO();
    const agg = St().dayAggregates(Store().workouts).get(today);
    const cal = agg ? agg.calories : 0;
    const dur = agg ? agg.duration : 0;
    const wk = St().weeklyStats(Store().workouts, today, Store().settings.weekStartsOn).cur.days;
    // Daily completion comes from the shared goal logic (calorie and time are
    // judged independently); only the weekly workout target is local here.
    const hits = St().dailyGoalStatus(Store().workouts, g).get(today);
    const row = (label, icon, cur, goal, unit, met) => {
      if (goal == null) return null;
      return {
        label,
        value: `${St().fmtNum(cur)} / ${St().fmtNum(goal)}${unit ? " " + unit : ""}`,
        status: met ? "✅" : "⏳",
        emoji: icon
      };
    };
    // Weekly recovery quota: used vs allowed rest days this week. A quota
    // indicator, not a requirement — unused days are fine, so no ✅/⏳.
    // Shown even when no training goals are set.
    const restRow = weeklyRestRow();
    return statCard({
      title: tr("views1.dashboard.goals.title"), icon: "target", cls: "",
      rows: [
        row(tr("views1.dashboard.goals.caloriesToday"), "🔥", cal, g.calPerDay, "kcal", !!(hits && hits.calHit)),
        row(tr("views1.dashboard.goals.durationToday"), "⏱️", dur, g.durPerDay, "min", !!(hits && hits.timeHit)),
        row(tr("views1.dashboard.goals.activeDaysWeek"), "🎯", wk, g.workoutsPerWeek, "", wk >= g.workoutsPerWeek),
        restRow
      ].filter(Boolean)
    });
  }

  /** Activity-day (workout + valid rest) share of elapsed days this year.
   *  Elapsed window runs from Jan 1 (or the activation date when tracking
   *  began later) through today. Returns a rounded percent or null when
   *  there is nothing to measure. Training-only metrics stay workout-only;
   *  this general frequency counts planned recovery as activity. */
  function recoveryFrequency(workouts, restSet, year, today, activation) {
    const y = Number(year);
    if (!isFinite(y)) return null;
    const jan1 = y + "-01-01", dec31 = y + "-12-31";
    const ref = St().validISODate(today) ? today : St().todayISO();
    let start = jan1;
    if (St().validISODate(activation)) {
      if (activation > dec31) return null;
      if (activation > start) start = activation;
    }
    let end = ref < dec31 ? ref : dec31;
    if (end < start) return null;
    const days = new Set();
    for (const w of workouts || []) {
      if (w && typeof w.date === "string" && St().validISODate(w.date) && w.date >= start && w.date <= end) days.add(w.date);
    }
    if (restSet) restSet.forEach((d) => {
      if (typeof d === "string" && St().validISODate(d) && d >= start && d <= end) days.add(d);
    });
    if (!days.size) return null;
    let elapsed = 0;
    for (let d = start; d <= end; d = St().addDays(d, 1)) elapsed++;
    return elapsed ? Math.round((days.size / elapsed) * 100) : null;
  }

  /** Workouts from the most recent N distinct workout days (all workouts on those days). */
  function recentDays(all, n) {
    const seen = new Set();
    const sorted = all.slice().sort((a, b) => b.date.localeCompare(a.date));
    for (const w of sorted) {
      seen.add(w.date);
      if (seen.size >= n) break;
    }
    return sorted.filter((w) => seen.has(w.date));
  }

  /** One row per workout for the dashboard's Recent-activity card. Tapping a
   *  row jumps to that day in the Calendar's day panel, where every log of
   *  the day can be added, edited or deleted. */
  function recentRows(list) {
    return list.map((w) => {
      return `
        <div class="wk-row" data-day="${w.date}" data-calinfo="1" role="button" tabindex="0" title="${esc(tr("views1.calendar.openDayTitle", { date: w.date, suffix: "" }))}">
          <div class="wk-date"><b>${St().shortDate(w.date)}</b><span>${St().weekdayName(w.date)}</span></div>
          <span class="type-badges">${typeBadgesHTML(w.type)}</span>
          <div class="wk-meta">
            ${w.calories != null ? `<div class="m"><b>${St().fmtNum(w.calories)}</b><span>kcal</span></div>` : ""}
            ${w.duration != null ? `<div class="m"><b>${St().fmtNum(w.duration)}</b><span>min</span></div>` : ""}
          </div>
        </div>`;
    }).join("");
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderDashboard, bodyMeasCompare, recordsMilestonesCardHTML,
    quickMeasRowHTML, qaMeasRowLabel, updateQaMeasSubmit, recoveryFrequency
  });
})(window.Focus);
