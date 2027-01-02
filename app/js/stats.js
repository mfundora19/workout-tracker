/* =========================================================================
 * Focus.Stats — pure calculation engine
 * -------------------------------------------------------------------------
 * All functions are pure over arrays of {date:"YYYY-MM-DD", ...} records so
 * they can be unit-tested mentally and recomputed on every render.
 *
 * Streak definition (documented in README):
 *   A "workout day" is a calendar day with at least one workout. Multiple
 *   workouts on the same day still count as ONE workout day.
 *   An "active day" is a calendar day with at least one workout OR a logged
 *   Rest Day. Streaks count consecutive active days: a logged Rest Day counts
 *   and never breaks a streak; only a day with neither record (missed) breaks
 *   it. The current streak ends today, or yesterday if today has no record yet.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params, fallback) {
    const i = I();
    if (i && typeof i.t === "function") {
      const out = i.t(key, params);
      if (out !== key) return out;
    }
    return fallback != null ? fallback : key;
  }
  function currentLang() {
    const i = I();
    return i && typeof i.getLanguage === "function" ? i.getLanguage() : "en";
  }
  function isEn() { return currentLang() !== "es"; }
  function activeLocale() {
    const i = I();
    if (i && typeof i.getLocale === "function") return i.getLocale();
    return "en-US";
  }
  function formatNumber(value, opts) {
    const i = I();
    try {
      if (i && typeof i.formatNumber === "function") return i.formatNumber(value, opts);
      return Number(value).toLocaleString(activeLocale(), opts || {});
    } catch (e) { return String(value); }
  }
  function measurementLabel(type) {
    const i = I();
    if (i && typeof i.measurementTypeLabel === "function") return i.measurementTypeLabel(type);
    return type;
  }

  const EN_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const EN_MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const EN_WEEKDAYS_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const EN_WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function monthShortName(idx) {
    return isEn() ? EN_MONTHS_SHORT[idx] : tr("domain2.month.short." + idx, null, EN_MONTHS_SHORT[idx]);
  }
  function monthLongName(idx) {
    return isEn() ? EN_MONTHS_LONG[idx] : tr("domain2.month.long." + idx, null, EN_MONTHS_LONG[idx]);
  }
  function weekdayShortName(dayIdx) {
    return isEn() ? EN_WEEKDAYS_SHORT[dayIdx] : tr("domain2.weekday.short." + dayIdx, null, EN_WEEKDAYS_SHORT[dayIdx]);
  }
  function weekdayLongName(dayIdx) {
    return isEn() ? EN_WEEKDAYS_LONG[dayIdx] : tr("domain2.weekday.long." + dayIdx, null, EN_WEEKDAYS_LONG[dayIdx]);
  }

  /* ---------------- date helpers (local, tz-safe) ---------------- */

  function parse(d) {
    const p = String(d).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function toISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(iso, n) {
    const d = parse(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function todayISO() { return toISO(new Date()); }

  /** "YYYY-MM-DD" from numeric parts, zero-padding month and day. */
  function isoDate(year, month, day) {
    return String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }
  function yearOf(iso) { return Number(iso.slice(0, 4)); }
  function monthOf(iso) { return Number(iso.slice(5, 7)); }
  function dayOf(iso) { return Number(iso.slice(8, 10)); }
  function daysInMonth(year, month) { return new Date(year, month, 0).getDate(); }
  function weekdayOf(iso) { return parse(iso).getDay(); } // 0 = Sunday
  function dayOfYear(iso) {
    const d = parse(iso);
    const start = new Date(d.getFullYear(), 0, 1);
    return Math.round((d - start) / 86400000) + 1;
  }

  /* ---------------- aggregation ---------------- */

  /** Map date -> { count, calories, duration, ids } for all workouts. */
  function dayAggregates(workouts) {
    const map = new Map();
    for (const w of workouts) {
      let d = map.get(w.date);
      if (!d) { d = { count: 0, calories: 0, duration: 0, ids: [] }; map.set(w.date, d); }
      d.count += 1;
      if (w.calories != null) d.calories += Number(w.calories);
      if (w.duration != null) d.duration += Number(w.duration);
      d.ids.push(w.id);
    }
    return map;
  }

  /** Sorted array of workout-day ISO strings. */
  function workoutDays(workouts) {
    const set = new Set(workouts.map((w) => w.date));
    return Array.from(set).sort();
  }

  /** Valid ISO dates from optional rest records ({date}), ISO strings or a Set. */
  function restDaySet(rests) {
    const set = new Set();
    if (!rests) return set;
    const add = (r) => {
      const d = typeof r === "string" ? r : (r && r.date);
      if (validISODate(d)) set.add(d);
    };
    if (typeof rests.forEach === "function") rests.forEach(add);
    return set;
  }

  /** Union of workout dates and logged Rest Day dates (each calendar day once). */
  function activityDaySet(workouts, rests) {
    const set = new Set();
    if (workouts) workouts.forEach((w) => { if (w && validISODate(w.date)) set.add(w.date); });
    restDaySet(rests).forEach((d) => set.add(d));
    return set;
  }

  /**
   * Independent daily-goal completion for every workout day.
   * Each goal is evaluated on its own (current >= target), so completing one
   * never affects the other. Goals that aren't configured (null) are excluded
   * entirely. Returns a Map of iso-date -> { calHit, timeHit }.
   */
  function dailyGoalStatus(workouts, goals) {
    const g = goals || {};
    const hasCal = g.calPerDay != null;
    const hasTime = g.durPerDay != null;
    const out = new Map();
    if (!hasCal && !hasTime) return out;
    dayAggregates(workouts).forEach((a, iso) => {
      out.set(iso, {
        calHit: hasCal && a.calories >= g.calPerDay,
        timeHit: hasTime && a.duration >= g.durPerDay
      });
    });
    return out;
  }

  function validISODate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const year = Number(iso.slice(0, 4)), month = Number(iso.slice(5, 7)), day = Number(iso.slice(8, 10));
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return false;
    return toISO(parse(iso)) === iso;
  }


  /**
   * Workout/recovery totals for [startISO, endISO], capped at yesterday so an
   * unfinished day and future dates are not called rest days. Duplicate
   * workouts on one date count as one workout day. A null rate means an empty
   * elapsed window. The longest rest streak is measured within the same period.
   */
  function periodRecoveryStats(workouts, startISO, endISO, refDateISO) {
    if (!validISODate(startISO) || !validISODate(endISO) || endISO < startISO) {
      return { elapsedDays: 0, workoutDays: 0, restDays: 0, workoutRate: null };
    }
    const ref = validISODate(refDateISO) ? refDateISO : todayISO();
    const lastElapsed = addDays(ref, -1);
    const end = endISO < lastElapsed ? endISO : lastElapsed;
    if (end < startISO) return { elapsedDays: 0, workoutDays: 0, restDays: 0, workoutRate: null };
    const elapsedDays = Math.round((parse(end) - parse(startISO)) / 86400000) + 1;
    const days = new Set(workouts.filter((w) => w.date >= startISO && w.date <= end).map((w) => w.date));
    const workoutDays = days.size;
    return {
      elapsedDays, workoutDays, restDays: elapsedDays - workoutDays,
      workoutRate: elapsedDays ? workoutDays / elapsedDays : null,
      longestRestStreak: longestRestStreak(workouts, startISO, end, ref)
    };
  }

  /** Per-month training/recovery stats for a year, using elapsed days only. */
  function trainingRecoveryStats(workouts, year, refDateISO) {
    const ref = validISODate(refDateISO) ? refDateISO : todayISO();
    const months = [];
    let elapsedDays = 0, workoutDays = 0;
    for (let month = 1; month <= 12; month++) {
      const start = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-01";
      const end = start.slice(0, 8) + String(daysInMonth(year, month)).padStart(2, "0");
      const stats = periodRecoveryStats(workouts, start, end, ref);
      elapsedDays += stats.elapsedDays;
      workoutDays += stats.workoutDays;
      months.push({ month, label: monthShortName(month - 1), ...stats });
    }
    const longestRestStreak = longestRestStreakAcrossPeriods(months);
    return {
      year, elapsedDays, workoutDays, restDays: elapsedDays - workoutDays,
      workoutRate: elapsedDays ? workoutDays / elapsedDays : null, longestRestStreak, months
    };
  }

  function longestRestStreakAcrossPeriods(months) {
    let longest = 0, trailing = 0;
    for (const month of months) {
      if (month.elapsedDays === 0) continue;
      longest = Math.max(longest, month.longestRestStreak);
      trailing = month.restDays === month.elapsedDays ? trailing + month.elapsedDays : 0;
      longest = Math.max(longest, trailing);
    }
    return longest;
  }

  /** First and last ISO date for a month; exposed for view calculations. */
  function monthRange(year, month) {
    const start = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-01";
    return { start, end: start.slice(0, 8) + String(daysInMonth(year, month)).padStart(2, "0") };
  }

  /** Unique workout/rest days across the inclusive span from first to last record. */
  function workoutHistoryStats(workouts) {
    const dates = workoutDays(workouts).filter(validISODate).sort();
    if (!dates.length) return { startDate: null, endDate: null, elapsedDays: 0, workoutDays: 0, restDays: 0 };
    const elapsedDays = Math.round((parse(dates[dates.length - 1]) - parse(dates[0])) / 86400000) + 1;
    return { startDate: dates[0], endDate: dates[dates.length - 1], elapsedDays, workoutDays: dates.length, restDays: elapsedDays - dates.length };
  }

  /** Select the strongest logged workout day in a date window. */
  function bestTrainingDay(workouts, startISO, endISO) {
    if (!validISODate(startISO) || !validISODate(endISO) || endISO < startISO) return null;
    const agg = dayAggregates(workouts.filter((w) => validISODate(w.date) && w.date >= startISO && w.date <= endISO));
    let best = null;
    agg.forEach((day, date) => {
      if (!best || day.calories > best.calories || (day.calories === best.calories && day.count > best.workouts)) {
        best = { date, workouts: day.count, calories: day.calories, duration: day.duration };
      }
    });
    return best;
  }

  /** Count elapsed workout/rest days for a selected month (today excluded). */
  function trainingRecoveryMonthStats(workouts, year, month, refDateISO) {
    const range = monthRange(year, month);
    return periodRecoveryStats(workouts, range.start, range.end, refDateISO);
  }

  /**
   * Year-level totals + derived stats. When rests are supplied, rest days
   * count as active days in totals, best/worst month and longest streak;
   * workout counts, days and calories stay workout-only.
   */
  function yearlyStats(workouts, year, rests) {
    const monthly = monthlyStats(workouts, year, rests);
    const inYear = workouts.filter((w) => yearOf(w.date) === year);
    const days = new Set(inYear.map((w) => w.date));
    const activityDates = new Set(days);
    restDaySet(rests).forEach((d) => { if (yearOf(d) === year) activityDates.add(d); });
    const totals = {
      year,
      workouts: inYear.length,
      days: days.size,
      activeDays: activityDates.size,
      calories: monthly.reduce((s, m) => s + m.calories, 0),
      duration: monthly.reduce((s, m) => s + m.duration, 0)
    };
    // Recorded-only denominators: a workout without calories/duration is not a
    // zero reading. A recorded 0 still counts as recorded.
    let calN = 0, durN = 0;
    for (const w of inYear) {
      if (validOptionalNumber(w.calories) != null) calN += 1;
      if (validOptionalNumber(w.duration) != null) durN += 1;
    }
    totals.avgCal = calN ? totals.calories / calN : null;
    totals.avgDur = durN ? totals.duration / durN : null;
    totals.avgWorkoutsPerMonth = totals.workouts / 12;
    totals.avgCalPerMonth = totals.calories / 12;

    const withData = monthly.filter((m) => m.activeDays > 0);
    totals.monthsWithData = withData.length;
    totals.bestMonth = withData.length ? withData.reduce((a, b) => (a.activeDays >= b.activeDays ? a : b)) : null;
    totals.worstMonth = withData.length ? withData.reduce((a, b) => (a.activeDays <= b.activeDays ? a : b)) : null;
    totals.longestStreak = longestStreakInSet(activityDates);
    return totals;
  }


  /* ---------------- streaks ---------------- */

  function streaks(workouts, refDateISO, rests) {
    const days = activityDaySet(workouts, rests);
    const ref = refDateISO || todayISO();

    // current streak: walk backwards from today through active days (workout
    // or logged rest). If today has neither yet, start from yesterday (the
    // streak stays alive until the day ends).
    let anchor = days.has(ref) ? ref : addDays(ref, -1);
    let current = 0;
    while (days.has(anchor)) {
      current += 1;
      anchor = addDays(anchor, -1);
    }

    // longest streak of consecutive active days across all data
    const sorted = Array.from(days).sort();
    let longest = 0, run = 0, prev = null;
    for (const d of sorted) {
      if (prev !== null && addDays(prev, 1) === d) { run += 1; }
      else { run = 1; }
      if (run > longest) longest = run;
      prev = d;
    }
    return { current, longest };
  }

  /* ---------------- weekly ---------------- */

  /** Normalize a saved week start (only Sunday is an alternate; default Monday). */
  function weekStartIndex(weekStartsOn) {
    return weekStartsOn === "sunday" || weekStartsOn === 0 ? 0 : 1;
  }

  /** Number of days from the configured week start to this date. */
  function weekStartOffset(iso, weekStartsOn) {
    return (parse(iso).getDay() - weekStartIndex(weekStartsOn) + 7) % 7;
  }

  /** Localized-independent weekday abbreviations in configured calendar order. */
  function weekdayLabels(weekStartsOn) {
    const start = weekStartIndex(weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => weekdayShortName((start + i) % 7));
  }

  /**
   * Stats for the configured week vs the previous week (Monday–Sunday by
   * default). Returns { cur, prev, start, end } where each week has
   * { workouts, days, activeDays, calories, duration }. `days` counts workout
   * days; `activeDays` also counts logged Rest Days when rests are supplied.
   */
  function weeklyStats(workouts, refDateISO, weekStartsOn, rests) {
    const ref = refDateISO || todayISO();
    const start = addDays(ref, -weekStartOffset(ref, weekStartsOn));
    const restDates = restDaySet(rests);
    const week = (weekStart) => {
      const end = addDays(weekStart, 6);
      const rows = workouts.filter((w) => w.date >= weekStart && w.date <= end);
      const workoutDates = new Set(rows.map((w) => w.date));
      const activityDates = new Set(workoutDates);
      restDates.forEach((d) => { if (d >= weekStart && d <= end) activityDates.add(d); });
      return {
        workouts: rows.length,
        days: workoutDates.size,
        activeDays: activityDates.size,
        calories: rows.reduce((s, w) => s + (w.calories || 0), 0),
        duration: rows.reduce((s, w) => s + (w.duration || 0), 0)
      };
    };
    return { cur: week(start), prev: week(addDays(start, -7)), start, end: addDays(start, 6) };
  }

  /* ---------------- monthly / yearly ---------------- */

  /**
   * Per-month aggregates for a year.
   * Returns array of 12: { month: 1..12, workouts, days, activeDays, calories,
   *   duration, avgCal, avgDur, restDays, bestStreak }. `days` remains the
   * workout-day count; `activeDays` adds logged Rest Days when rests are given,
   * and `bestStreak` runs over those active days.
   */
  function monthlyStats(workouts, year, rests) {
    const agg = dayAggregates(workouts);
    const restDates = restDaySet(rests);
    // Count workouts with a recorded value per month (missing is not zero).
    const recorded = new Map();
    for (const w of workouts) {
      if (!w || typeof w.date !== "string" || yearOf(w.date) !== year) continue;
      const prefix = w.date.slice(0, 7);
      let r = recorded.get(prefix);
      if (!r) { r = { calN: 0, durN: 0 }; recorded.set(prefix, r); }
      if (validOptionalNumber(w.calories) != null) r.calN += 1;
      if (validOptionalNumber(w.duration) != null) r.durN += 1;
    }
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const prefix = year + "-" + String(m).padStart(2, "0");
      const monthDays = [];
      const activityDates = new Set();
      for (let d = 1; d <= daysInMonth(year, m); d++) {
        const iso = prefix + "-" + String(d).padStart(2, "0");
        if (agg.has(iso)) { monthDays.push(iso); activityDates.add(iso); }
      }
      restDates.forEach((iso) => { if (iso.slice(0, 7) === prefix) activityDates.add(iso); });
      let workoutsN = 0, calories = 0, duration = 0;
      for (const iso of monthDays) {
        const a = agg.get(iso);
        workoutsN += a.count;
        calories += a.calories;
        duration += a.duration;
      }
      const wd = monthDays.length;
      const rec = recorded.get(prefix) || { calN: 0, durN: 0 };
      out.push({
        month: m,
        label: monthShortName(m - 1),
        workouts: workoutsN,
        days: wd,
        activeDays: activityDates.size,
        restDays: daysInMonth(year, m) - wd,
        calories,
        duration,
        // Averages are per recorded workout (not per workout day) and null
        // when the month has no recorded value, so charts show gaps instead of
        // misleading zero dips. A recorded 0 does count.
        avgCal: rec.calN ? calories / rec.calN : null,
        avgDur: rec.durN ? duration / rec.durN : null,
        avgCalPerDay: wd ? calories / wd : null,
        avgDurPerDay: wd ? duration / wd : null,
        bestStreak: longestStreakInSet(activityDates)
      });
    }
    return out;
  }

  /**
   * Latest valid measurement of a type inside one calendar month.
   * Validity mirrors the Progress engine: a real ISO date, a finite value
   * above zero, and convertible to displayUnit when one is given. Ties on
   * the same date break by record id — the same rule as latestOfType.
   * Returns { value, date, unit } in displayUnit (or the stored unit when no
   * displayUnit is given), or null when the month has no valid reading.
   */
  function latestMeasurementInMonth(records, type, year, month, displayUnit) {
    const prefix = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0");
    let best = null;
    for (const r of records) {
      if (!r || r.type !== type || typeof r.date !== "string" || !r.date.startsWith(prefix)) continue;
      if (!validISODate(r.date)) continue;
      const v = Number(r.value);
      if (!isFinite(v) || v <= 0) continue;
      let value = v, unit = r.unit || "";
      // Same rule as the Progress engine: values already in the display
      // unit are kept exactly (no lossy convert-and-back round trip).
      if (displayUnit && r.unit !== displayUnit) {
        const c = convertTo(v, r.unit, displayUnit);
        if (c == null) continue;
        value = c; unit = displayUnit;
      } else if (displayUnit) {
        unit = displayUnit;
      }
      if (!best || r.date > best.date || (r.date === best.date && String(r.id) > String(best.id))) {
        best = { value, date: r.date, unit, id: r.id };
      }
    }
    return best;
  }

  /**
   * Most recent valid readings of one type, newest first (up to n).
   * Same validity as latestMeasurementInMonth: a real ISO date, a finite
   * value above zero, convertible to displayUnit when one is given. Values
   * already in the display unit are kept exactly. Ties on the same date
   * break by record id. Returns [{ value, date, unit, id }] in displayUnit
   * (or the stored unit when no displayUnit is given).
   */
  function latestNOfType(records, type, displayUnit, n) {
    const out = [];
    for (const r of records || []) {
      if (!r || r.type !== type || typeof r.date !== "string" || !validISODate(r.date)) continue;
      const v = Number(r.value);
      if (!isFinite(v) || v <= 0) continue;
      let value = v, unit = r.unit || "";
      if (displayUnit && r.unit !== displayUnit) {
        const c = convertTo(v, r.unit, displayUnit);
        if (c == null) continue;
        value = c; unit = displayUnit;
      } else if (displayUnit) {
        unit = displayUnit;
      }
      out.push({ value, date: r.date, unit, id: r.id });
    }
    out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : String(a.id) < String(b.id) ? 1 : -1);
    return out.slice(0, Math.max(0, n == null ? 3 : n));
  }

  /**
   * Per-weekday breakdown of workout mentions by type, in the configured
   * week order. The topN types of the year (same mention-counting as
   * typeBreakdown — a "Back, Biceps" record counts once for each type) get
   * their own series; every other mention folds into an "Other" remainder
   * (merged with a real "Other" type when present, so totals stay exact).
   * Returns { days: [names], series: [{ type, counts: [7] }], totals: [7] }.
   */
  function weekdayTypeStacks(workouts, year, weekStartsOn, topN) {
    const names = EN_WEEKDAYS_LONG.map((_, i) => weekdayLongName(i));
    const start = weekStartIndex(weekStartsOn);
    const perDay = Array.from({ length: 7 }, () => new Map());
    const yearTotals = new Map();
    for (const w of workouts) {
      if (!w || typeof w.date !== "string" || yearOf(w.date) !== year || !validISODate(w.date)) continue;
      const d = weekdayOf(w.date);
      const parts = String(w.type || "Other").split(",").map((p) => p.trim()).filter(Boolean);
      for (const t of (parts.length ? parts : ["Other"])) {
        perDay[d].set(t, (perDay[d].get(t) || 0) + 1);
        yearTotals.set(t, (yearTotals.get(t) || 0) + 1);
      }
    }
    const top = Array.from(yearTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, Math.max(1, topN || 3))
      .map((e) => e[0]);
    const order = Array.from({ length: 7 }, (_, i) => (start + i) % 7);
    const series = top.map((t) => ({ type: t, counts: order.map((d) => perDay[d].get(t) || 0) }));
    const rest = order.map((d) => {
      let n = 0;
      perDay[d].forEach((c, t) => { if (!top.includes(t)) n += c; });
      return n;
    });
    if (rest.some((n) => n > 0)) {
      const other = series.find((s) => s.type === "Other");
      if (other) other.counts = other.counts.map((c, i) => c + rest[i]);
      else series.push({ type: "Other", counts: rest });
    }
    return {
      days: order.map((d) => names[d]),
      series,
      totals: order.map((_, i) => series.reduce((a, s) => a + s.counts[i], 0))
    };
  }

  /**
   * Average session duration per month: the sum of valid recorded durations
   * divided by the number of workouts with a valid recorded duration.
   * Missing, non-finite and negative durations are excluded — never treated
   * as zero. A month with no valid durations reports null so charts render
   * a gap instead of a misleading zero. Returns 12 { label, avg, count }.
   */
  function monthlyAvgDuration(workouts, year) {
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const prefix = year + "-" + String(m).padStart(2, "0");
      let sum = 0, n = 0;
      for (const w of workouts) {
        if (!w || typeof w.date !== "string" || !w.date.startsWith(prefix) || !validISODate(w.date)) continue;
        const d = w.duration == null ? null : Number(w.duration);
        if (d == null || !isFinite(d) || d < 0) continue;
        sum += d; n += 1;
      }
      out.push({ month: m, label: monthShortName(m - 1), avg: n ? sum / n : null, count: n });
    }
    return out;
  }

  function longestStreakInSet(set) {
    const sorted = Array.from(set).sort();
    let longest = 0, run = 0, prev = null;
    for (const d of sorted) {
      if (prev !== null && addDays(prev, 1) === d) run += 1;
      else run = 1;
      if (run > longest) longest = run;
      prev = d;
    }
    return longest;
  }

  /**
   * End for rest-day accounting: today and all future dates are excluded;
   * the day itself must be complete before it can count as a rest day. Returns
   * endISO when the whole window is already in the past.
   */
  function restStreakEnd(startISO, endISO, refDateISO) {
    const ref = validISODate(refDateISO) ? refDateISO : todayISO();
    if (!validISODate(startISO) || !validISODate(endISO) || endISO < startISO) return null;
    const capped = endISO < ref ? endISO : addDays(ref, -1);
    return capped < startISO ? null : capped;
  }

  /** Longest workout-free run through yesterday; unknown future and current days are excluded. */
  function longestRestStreak(workouts, startISO, endISO, refDateISO) {
    if (!validISODate(startISO) || !validISODate(endISO) || endISO < startISO) return 0;
    const ref = validISODate(refDateISO) ? refDateISO : todayISO();
    const lastElapsed = addDays(ref, -1);
    const end = endISO < lastElapsed ? endISO : lastElapsed;
    if (end < startISO) return 0;
    const workoutDates = new Set(workouts.filter((w) => w.date >= startISO && w.date <= end).map((w) => w.date));
    let longest = 0, run = 0;
    for (let day = startISO; day <= end; day = addDays(day, 1)) {
      if (workoutDates.has(day)) run = 0;
      else { run++; longest = Math.max(longest, run); }
    }
    return longest;
  }

  /* ---------------- year-over-year ---------------- */

  /**
   * Compare two years on a per-month + cumulative basis.
   * Returns { a, b, months: [{m, label, a:{workouts,calories,duration}, b:{...}, cumA:{workouts,calories}, cumB:{...}}],
   *   totals: {workouts:{a,b,diff,pct}, calories:{...}, duration:{...}, avgCal:{...}},
   *   leader: {workouts, calories} }
   */
  function compareYears(workouts, yearA, yearB, rests) {
    const ma = monthlyStats(workouts, yearA, rests);
    const mb = monthlyStats(workouts, yearB, rests);
    const months = [];
    let cumA = { workouts: 0, calories: 0, duration: 0 };
    let cumB = { workouts: 0, calories: 0, duration: 0 };
    for (let i = 0; i < 12; i++) {
      cumA.workouts += ma[i].workouts; cumA.calories += ma[i].calories; cumA.duration += ma[i].duration;
      cumB.workouts += mb[i].workouts; cumB.calories += mb[i].calories; cumB.duration += mb[i].duration;
      months.push({
        m: i + 1,
        label: monthShortName(i),
        a: { workouts: ma[i].workouts, calories: ma[i].calories, duration: ma[i].duration },
        b: { workouts: mb[i].workouts, calories: mb[i].calories, duration: mb[i].duration },
        cumA: { workouts: cumA.workouts, calories: cumA.calories, duration: cumA.duration },
        cumB: { workouts: cumB.workouts, calories: cumB.calories, duration: cumB.duration }
      });
    }
    const ta = yearlyStats(workouts, yearA, rests);
    const tb = yearlyStats(workouts, yearB, rests);
    const diffPct = (v) => (v.b === 0 ? (v.a === 0 ? 0 : 100) : ((v.a - v.b) / v.b) * 100);
    const avgRow = (va, vb) => ({
      a: va, b: vb,
      diff: va != null && vb != null ? va - vb : null,
      pct: va != null && vb != null ? diffPct({ a: va, b: vb }) : null
    });
    const totals = {
      workouts: { a: ta.workouts, b: tb.workouts, diff: ta.workouts - tb.workouts, pct: diffPct({ a: ta.workouts, b: tb.workouts }) },
      calories: { a: ta.calories, b: tb.calories, diff: ta.calories - tb.calories, pct: diffPct({ a: ta.calories, b: tb.calories }) },
      duration: { a: ta.duration, b: tb.duration, diff: ta.duration - tb.duration, pct: diffPct({ a: ta.duration, b: tb.duration }) },
      avgCal: avgRow(ta.avgCal, tb.avgCal),
      days: { a: ta.days, b: tb.days, diff: ta.days - tb.days, pct: diffPct({ a: ta.days, b: tb.days }) },
      activeDays: { a: ta.activeDays, b: tb.activeDays, diff: ta.activeDays - tb.activeDays, pct: diffPct({ a: ta.activeDays, b: tb.activeDays }) }
    };
    const leader = {
      workouts: ta.workouts >= tb.workouts ? "a" : "b",
      calories: ta.calories >= tb.calories ? "a" : "b",
      days: ta.days >= tb.days ? "a" : "b",
      activeDays: ta.activeDays >= tb.activeDays ? "a" : "b"
    };
    return { yearA, yearB, months, totals, leader };
  }

  /* ---------------- type breakdown ---------------- */

  function typeBreakdown(workouts, year) {
    const map = new Map();
    for (const w of workouts) {
      if (year != null && yearOf(w.date) !== year) continue;
      // A workout can carry multiple comma-separated types ("Back, Biceps")
      // — count each one so the distribution reflects every muscle group.
      const parts = String(w.type || "Other").split(",");
      for (const p of parts) {
        const t = p.trim();
        if (!t) continue;
        map.set(t, (map.get(t) || 0) + 1);
      }
    }
    const total = Array.from(map.values()).reduce((a, b) => a + b, 0);
    return Array.from(map.entries())
      .map(([type, count]) => ({ type, count, pct: total ? (count / total) * 100 : 0 }))
      .sort((a, b) => b.count - a.count);
  }

  /* ---------------- measurements ---------------- */

  /**
   * Physical kind of a measurement unit, used before any comparison.
   * Mass and length units can be converted; unknown/custom units are never
   * mixed with a different unit.
   */
  function measurementUnitKind(unit) {
    const u = String(unit || "").toLowerCase();
    if (u === "kg" || u === "lb" || u === "g") return "mass";
    if (u === "cm" || u === "in" || u === "mm" || u === "m") return "length";
    return null;
  }

  /** Display unit chosen for a normalized group (latest readable unit). */
  function preferredMeasurementUnit(unit) {
    const u = String(unit || "").toLowerCase();
    if (u === "lb" || u === "kg" || u === "in" || u === "cm") return u;
    if (u === "g") return "kg";
    if (u === "mm" || u === "m") return "cm";
    return String(unit || "");
  }

  /**
   * Normalize records of one measurement type to a single display unit.
   * Incompatible or invalid readings are excluded instead of being mixed.
   */
  function normalizeMeasurementRecords(list, requestedUnit) {
    const valid = (list || []).filter((r) => r && typeof r.date === "string" && validISODate(r.date) &&
      isFinite(Number(r.value)) && Number(r.value) > 0);
    if (!valid.length) return { targetUnit: "", records: [], excluded: (list || []).length };
    valid.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.id || "") < String(b.id || "") ? -1 : 1);
    // Pick the latest reading with a recognized physical unit (or the latest
    // reading overall when every unit is custom). An unrecognized unit on a
    // later record must be excluded, never allowed to become the unit that
    // invalidates all earlier compatible readings.
    let targetUnit;
    if (requestedUnit != null) {
      targetUnit = preferredMeasurementUnit(requestedUnit);
    } else {
      const known = valid.filter((r) => measurementUnitKind(r.unit));
      const pick = known.length ? known[known.length - 1] : valid[valid.length - 1];
      targetUnit = preferredMeasurementUnit(pick.unit || "");
    }
    const kind = measurementUnitKind(targetUnit);
    const records = [];
    let excluded = 0;
    for (const raw of valid) {
      const value = Number(raw.value);
      const rawUnit = raw.unit || "";
      let normalized = value;
      let unit = targetUnit;
      if (rawUnit !== targetUnit) {
        if (kind) {
          normalized = convertTo(value, rawUnit, targetUnit);
          if (normalized == null) { excluded++; continue; }
        } else {
          excluded++;
          continue;
        }
      } else {
        unit = rawUnit;
      }
      records.push(Object.assign({}, raw, { value: normalized, unit }));
    }
    return { targetUnit, records, excluded: excluded + ((list || []).length - valid.length) };
  }

  /**
   * Stats per measurement type across all dates, always inside one coherent
   * unit per type. Mixed compatible units (kg/lb, cm/in, etc.) are converted
   * to the latest reading's unit; incompatible units are excluded.
   */
  function measurementStats(records, opts) {
    const options = opts || {};
    const byType = new Map();
    for (const r of records || []) {
      if (!r || !r.type) continue;
      if (!byType.has(r.type)) byType.set(r.type, []);
      byType.get(r.type).push(r);
    }
    const out = [];
    for (const [type, rawList] of byType) {
      const norm = normalizeMeasurementRecords(rawList, options.unit);
      const list = norm.records;
      if (!list.length) continue;
      const values = list.map((r) => Number(r.value));
      const first = list[0];
      const latest = list[list.length - 1];
      const change = latest.value - first.value;
      const pct = first.value !== 0 ? (change / Math.abs(first.value)) * 100 : null;
      const sum = values.reduce((a, b) => a + b, 0);
      out.push({
        type,
        unit: norm.targetUnit,
        count: list.length,
        excluded: norm.excluded,
        first: first,
        latest: latest,
        change,
        pctChange: pct,
        avg: sum / list.length,
        min: Math.min(...values),
        max: Math.max(...values),
        trend: change < -0.0001 ? "down" : change > 0.0001 ? "up" : "flat",
        records: list
      });
    }
    return out.sort((a, b) => a.type.localeCompare(b.type));
  }

  /* ---------------- body composition (BMI + U.S. Navy body fat) ---------------- */

  /**
   * Body-composition helpers shared by the Tools calculator and the Progress
   * view, so both always agree.
   *
   * BMI: weight(kg) / height(m)^2, categorised with the WHO bands.
   *
   * Estimated body fat: the U.S. Navy / Hodgdon circumference method
   * (Hodgdon & Beckett, 1984), still used by the U.S. military. All inputs
   * are converted to inches internally:
   *
   *   Men:    %BF = 86.010 * log10(waist − neck) − 70.041 * log10(height) + 36.76
   *   Women:  %BF = 163.205 * log10(waist + hip − neck) − 97.684 * log10(height) − 78.387
   *
   * Accuracy is roughly ±3–4% for most adults and degrades at the extremes,
   * so every result is labelled an estimate — never a diagnosis. Inputs are
   * accepted in any of the app's units and converted internally; stored
   * values are never modified.
   */

  const CM_PER_IN = 2.54;
  const KG_PER_LB = 0.45359237;

  /** Length (cm) from a stored value in a known unit; null when unknown/zero. */
  function toCm(value, unit) {
    const v = Number(value);
    if (!isFinite(v) || v <= 0) return null;
    switch ((unit || "").toLowerCase()) {
      case "in": return v * CM_PER_IN;
      case "mm": return v / 10;
      case "m": return v * 100;
      case "cm": return v;
      default: return null;
    }
  }

  /** Mass (kg) from a stored value in a known unit; null when unknown/zero. */
  function toKg(value, unit) {
    const v = Number(value);
    if (!isFinite(v) || v <= 0) return null;
    switch ((unit || "").toLowerCase()) {
      case "lb": return v * KG_PER_LB;
      case "g": return v / 1000;
      case "kg": return v;
      default: return null;
    }
  }

  /** Convert a stored value to a display unit (cm/in/kg/lb); null if not possible. */
  function convertTo(value, unit, target) {
    if (target === "kg" || target === "lb") {
      const kg = toKg(value, unit);
      return kg == null ? null : target === "lb" ? kg / KG_PER_LB : kg;
    }
    if (target === "cm" || target === "in") {
      const cm = toCm(value, unit);
      return cm == null ? null : target === "in" ? cm / CM_PER_IN : cm;
    }
    return null;
  }

  /** Most recent record of a measurement type (by date, then id). */
  function latestOfType(records, type) {
    let best = null;
    for (const r of records) {
      if (r.type !== type) continue;
      if (!best || r.date > best.date || (r.date === best.date && r.id > best.id)) best = r;
    }
    return best;
  }

  /** BMI from height (cm) and weight (kg); null when either is missing/invalid. */
  function calcBMI(heightCm, weightKg) {
    const h = Number(heightCm), w = Number(weightKg);
    if (!isFinite(h) || !isFinite(w) || h <= 0 || w <= 0) return null;
    return w / Math.pow(h / 100, 2);
  }

  const BMI_CATEGORIES = [
    { max: 16, key: "severeThinness", label: "Severe thinness", desc: "below 16 · underweight", cls: "bad" },
    { max: 17, key: "moderateThinness", label: "Moderate thinness", desc: "16 – 17 · underweight", cls: "bad" },
    { max: 18.5, key: "mildThinness", label: "Mild thinness", desc: "17 – 18.5 · underweight", cls: "warn" },
    { max: 25, key: "normalWeight", label: "Normal weight", desc: "18.5 – 25 · healthy range", cls: "ok" },
    { max: 30, key: "overweight", label: "Overweight", desc: "25 – 30 · pre-obese", cls: "warn" },
    { max: 35, key: "obesityI", label: "Obesity class I", desc: "30 – 35 · moderate", cls: "bad" },
    { max: 40, key: "obesityII", label: "Obesity class II", desc: "35 – 40 · severe", cls: "bad" },
    { max: Infinity, key: "obesityIII", label: "Obesity class III", desc: "40+ · extreme", cls: "bad" }
  ];

  /** WHO BMI category for a BMI value (categorised by the value actually shown). */
  function bmiCategory(bmi) {
    const v = Number(bmi);
    if (!isFinite(v) || v <= 0) return null;
    const shown = Number(v.toFixed(1));
    const c = BMI_CATEGORIES.find((x) => shown < x.max) || BMI_CATEGORIES[BMI_CATEGORIES.length - 1];
    return {
      max: c.max, key: c.key, cls: c.cls,
      label: tr("domain2.bmi." + c.key + ".label", null, c.label),
      desc: tr("domain2.bmi." + c.key + ".desc", null, c.desc)
    };
  }

  /** Circumference measurements the Navy formula needs for a given body profile. */
  function navyNeeds(sex) {
    return sex === "female" ? ["Neck", "Waist", "Hips"] : ["Neck", "Waist"];
  }

  /**
   * U.S. Navy estimated body-fat %. Circumferences + height in cm; converted
   * to inches internally. Returns null (never a number) when any required
   * input is missing, physically inconsistent (e.g. waist not larger than
   * neck), implausible, or yields an out-of-range result — callers must not
   * render a body-fat value in those cases.
   */
  function calcNavyBodyFat(sex, heightCm, neckCm, waistCm, hipsCm) {
    // Inputs arrive in cm (the app's length convention); the Navy formula
    // works in inches, so convert here — stored values are never touched.
    const hCm = toCm(heightCm, "cm"), nCm = toCm(neckCm, "cm"), wCm = toCm(waistCm, "cm");
    if (hCm == null || nCm == null || wCm == null) return null;
    const hIn = hCm / CM_PER_IN;
    const nIn = nCm / CM_PER_IN;
    const wIn = wCm / CM_PER_IN;
    const female = sex === "female";
    const hipCm = female ? toCm(hipsCm, "cm") : null;
    const hipIn = hipCm == null ? null : hipCm / CM_PER_IN;
    if (female && (hipIn == null || wIn + hipIn <= nIn)) return null;
    if (!female && wIn <= nIn) return null;
    // Generous plausibility guards — catch unit typos (e.g. 1750 instead of 175).
    if (hIn < 39 || hIn > 98) return null;   // ~1.0 – 2.5 m
    if (nIn < 8 || nIn > 26) return null;    // ~20 – 66 cm
    if (wIn < 15 || wIn > 80) return null;   // ~38 – 203 cm
    if (female && (hipIn < 15 || hipIn > 80)) return null;
    let bf;
    if (female) {
      bf = 163.205 * Math.log10(wIn + hipIn - nIn) - 97.684 * Math.log10(hIn) - 78.387;
    } else {
      bf = 86.010 * Math.log10(wIn - nIn) - 70.041 * Math.log10(hIn) + 36.76;
    }
    if (!isFinite(bf) || bf < 0 || bf > 75) return null;
    return bf;
  }

  /**
   * Combined BMI + body-fat interpretation. Body fat (ACE-recommended ranges,
   * by sex) is the primary signal; BMI modulates the wording so a high BMI
   * with low body fat reads as muscle rather than overweight.
   */
  function bodyCompClass(sex, bmi, bf) {
    const female = sex === "female";
    // ACE body-fat bands (%): men / women
    const comp = female ? 16 : 10;       // ≤ this: competition / very athletic
    const lean = female ? 20 : 13;       // ≤ this: athletic / lean
    const fit = female ? 24 : 17;        // ≤ this: fit / fitness
    const healthy = female ? 31 : 24;    // ≤ this: normal / healthy
    const sHigh = female ? 37 : 30;      // ≤ this: slightly high
    const high = female ? 42 : 35;       // ≤ this: high (above: very high)
    const muscular = bmi != null && bmi >= 25;

    const out = (key, cls, label, note) => ({
      label: tr("domain2.bodyComp." + key + ".label", null, label),
      cls,
      note: tr("domain2.bodyComp." + key + ".note", null, note)
    });
    if (bf <= lean) {
      if (muscular) {
        return out("veryAthleticMuscular", "ok", "Very Athletic / Muscular", "Your BMI reads high, but your body fat is low — the weight is mostly lean mass, not fat.");
      }
      if (bf <= comp) {
        return out("veryAthleticCompetition", "ok", "Very Athletic / Competition", "Body fat in the competition range with a healthy BMI — an elite-level composition.");
      }
      return out("athleticLean", "ok", "Athletic / Lean", "Low body fat with a healthy BMI — a lean, athletic composition.");
    }
    if (bf <= fit) {
      return out("fitFitness", "ok", "Fit / Fitness", "Body fat in the fitness range — a solid, athletic level.");
    }
    if (bf <= healthy) {
      if (bmi != null && bmi >= 25) {
        return out("highBmiHealthyBodyFat", "warn", "High BMI / Healthy Body Fat", "Body fat is in the healthy range, but BMI is above the healthy range — BMI can't tell muscle from fat.");
      }
      return out("normalHealthy", "ok", "Normal / Healthy", "BMI and body fat are both in the healthy range.");
    }
    if (bf <= sHigh) {
      return out("slightlyHigh", "warn", "Slightly High", "Body fat is above the recommended range — a good moment to focus on recomposition.");
    }
    if (bf <= high) {
      return out("high", "warn", "High", "Body fat is elevated. Combined with your BMI, this suggests reducing body fat would improve health markers.");
    }
    return out("veryHigh", "bad", "Very High", "Body fat is well above healthy levels. Consider professional guidance.");
  }

  /**
   * Sex-specific body-fat reference ranges for the ⓘ explainer, based on the
   * ACE (American Council on Exercise) guidelines.
   */
  function bfInfoRanges(sex) {
    const male = sex !== "female";
    const rows = [
      ["essential", "Essential fat", male ? "2 – 5%" : "10 – 13%"],
      ["athleticCompetition", "Athletic / Competition", male ? "6 – 10%" : "14 – 16%"],
      ["athleticLean", "Athletic / Lean", male ? "11 – 13%" : "17 – 20%"],
      ["fitness", "Fitness", male ? "14 – 17%" : "21 – 24%"],
      ["healthyAverage", "Healthy / Average", male ? "18 – 24%" : "25 – 31%"],
      ["higher", "Higher than recommended", male ? "25 – 30%" : "32 – 37%"],
      ["high", "High", male ? "31%+" : "38%+"]
    ];
    return rows.map(([key, label, range]) => ({
      label: tr("domain2.bfRange." + key, null, label),
      range: tr("domain2.bfRange." + key + (male ? ".male" : ".female"), null, range)
    }));
  }

  /* ---------------- report insights engine ---------------- */
  /*
   * Pure, data-driven layer between raw records and the PDF report (and any
   * future consumer). Every function here inspects the data and returns
   * structured insights of the form:
   *   { type, metric, title, body, tone, magnitude?, period? }
   * where type ∈ {improvement, decline, consistency, milestone, peak, trough,
   * trend, comparison, measurement, pattern} and tone ∈ {positive, negative,
   * warn, info, neutral}. No sentence is ever emitted unless the data actually
   * supports it — callers decide how to present (or drop) each insight.
   */

  /** Safe percentage change; null when the base is zero or missing. */
  function pctChange(cur, prev) {
    const a = Number(cur), b = Number(prev);
    if (!isFinite(a) || !isFinite(b) || b === 0) return null;
    return ((a - b) / Math.abs(b)) * 100;
  }

  /**
   * Percentage change of cur vs prev for period comparisons, matching the
   * compareYears() rule: a zero base with a non-zero current value reads as
   * +100%, and both zero reads as 0 (so "0 vs 0" stays neutral instead of
   * undefined). Used by the dashboard's This week / This month cards.
   */
  function pctVsPrev(cur, prev) {
    return prev === 0 ? (cur === 0 ? 0 : 100) : ((cur - prev) / prev) * 100;
  }

  function mkInsight(type, metric, title, body, tone, extra) {
    return Object.assign({ type, metric, title, body, tone }, extra || {});
  }

  /** "1 workout" vs "3 workouts" — keeps every insight grammatically correct. */
  function plural(n, word) {
    return n + " " + word + (n === 1 ? "" : "s");
  }

  /** Derived monthly analysis used by several insight generators. */
  function monthlyAnalysis(ms) {
    const activeOf = (m) => (m.activeDays != null ? m.activeDays : m.days);
    const withData = ms.filter((m) => activeOf(m) > 0);
    if (!withData.length) return null;
    const by = (fn) => withData.slice().sort((a, b) => fn(b) - fn(a));
    const best = by(activeOf)[0];
    const mostCal = by((m) => m.calories)[0];
    const mostConsistent = by((m) => m.bestStreak)[0];
    const moms = [];
    for (let i = 1; i < withData.length; i++) {
      moms.push({ cur: withData[i], prev: withData[i - 1], delta: withData[i].workouts - withData[i - 1].workouts });
    }
    const bestMom = moms.length ? moms.slice().sort((a, b) => b.delta - a.delta)[0] : null;
    const worstMom = moms.length ? moms.slice().sort((a, b) => a.delta - b.delta)[0] : null;
    return { best, mostCal, mostConsistent, bestMom, worstMom, monthsWithData: withData.length };
  }

  /** Overall volume, concentration and peaks/troughs for a year. */
  function volumeInsights(workouts, year, rests) {
    const ys = yearlyStats(workouts, year, rests);
    const out = [];
    if (ys.workouts <= 0) return out;
    const perMonth = ys.monthsWithData ? Math.round(ys.workouts / ys.monthsWithData) : 0;
    const workoutsPhrase = tr("domain2.count.workout", { count: ys.workouts }, plural(ys.workouts, "workout"));
    const activeDaysPhrase = tr("domain2.count.activeDay", { count: ys.activeDays }, plural(ys.activeDays, "active day"));
    const perMonthPhrase = tr("domain2.count.workout", { count: perMonth }, plural(perMonth, "workout"));
    out.push(mkInsight("volume", "workouts",
      tr("domain2.ins.volume.title", { workouts: workoutsPhrase, year }, workoutsPhrase + " in " + year),
      tr("domain2.ins.volume.body", {
        activeDays: activeDaysPhrase, perMonth: perMonthPhrase, months: fmtNum(ys.monthsWithData)
      }, "You trained on **" + activeDaysPhrase + "**, averaging **" + perMonthPhrase +
        "** per active month across **" + ys.monthsWithData + " of 12 months**."),
      ys.workouts >= 48 ? "positive" : ys.workouts < 12 ? "negative" : "neutral",
      { magnitude: ys.workouts }));
    if (ys.monthsWithData === 1) {
      const only = monthlyStats(workouts, year, rests).find((m) => (m.activeDays != null ? m.activeDays : m.days) > 0);
      const month = only ? only.label : (isEn() ? "one month" : "un mes");
      out.push(mkInsight("pattern", "concentration",
        tr("domain2.ins.concentration.title", { month }, "All training fell in " + month),
        tr("domain2.ins.concentration.body", null, "The rest of the year has no recorded workouts — a regular weekly rhythm would smooth this out."),
        "warn"));
    } else if (ys.monthsWithData >= 2 && ys.bestMonth && ys.worstMonth && ys.bestMonth.label !== ys.worstMonth.label) {
      const bestActive = ys.bestMonth.activeDays != null ? ys.bestMonth.activeDays : ys.bestMonth.days;
      const peakDays = tr("domain2.count.activeDay", { count: bestActive }, plural(bestActive, "active day"));
      out.push(mkInsight("peak", "activity",
        tr("domain2.ins.peak.title", { month: ys.bestMonth.label }, "Strongest month: " + ys.bestMonth.label),
        tr("domain2.ins.peak.body", { month: ys.bestMonth.label, days: peakDays },
          ys.bestMonth.label + " was your most active month with **" + peakDays + "**."),
        "positive"));
      out.push(mkInsight("trough", "activity",
        tr("domain2.ins.trough.title", { month: ys.worstMonth.label }, "Quietest month: " + ys.worstMonth.label),
        tr("domain2.ins.trough.body", { month: ys.worstMonth.label, workouts: fmtNum(ys.worstMonth.workouts) },
          ys.worstMonth.label + " had the fewest workouts of the year (**" + ys.worstMonth.workouts + "**)."),
        "warn"));
    }
    return out;
  }

  /** Month-to-month progress signals (best/worst, jumps, consistency). */
  function monthlyInsights(workouts, year, rests) {
    const ma = monthlyAnalysis(monthlyStats(workouts, year, rests));
    const out = [];
    if (!ma) return out;
    // The current month is still in progress — never present a partial month's
    // decline as a completed fact.
    const now = todayISO();
    const isCurMonth = (m) => yearOf(now) === year && monthOf(now) === m.month;
    if (ma.monthsWithData >= 2 && ma.bestMom && ma.bestMom.delta > 0) {
      const delta = tr("domain2.count.workout", { count: ma.bestMom.delta }, plural(ma.bestMom.delta, "workout"));
      out.push(mkInsight("improvement", "workouts",
        tr("domain2.ins.jump.title", { month: ma.bestMom.cur.label }, "Biggest month-over-month jump: " + ma.bestMom.cur.label),
        tr("domain2.ins.jump.body", {
          month: ma.bestMom.cur.label, delta, prevMonth: ma.bestMom.prev.label,
          prevWorkouts: fmtNum(ma.bestMom.prev.workouts), curWorkouts: fmtNum(ma.bestMom.cur.workouts)
        }, "**" + ma.bestMom.cur.label + "** added " + delta + " vs " + ma.bestMom.prev.label +
          " (" + ma.bestMom.prev.workouts + " to " + ma.bestMom.cur.workouts + ")."),
        "positive"));
    }
    if (ma.monthsWithData >= 2 && ma.worstMom && ma.worstMom.delta < 0 && !isCurMonth(ma.worstMom.cur)) {
      const delta = tr("domain2.count.workout", { count: Math.abs(ma.worstMom.delta) }, plural(Math.abs(ma.worstMom.delta), "workout"));
      out.push(mkInsight("decline", "workouts",
        tr("domain2.ins.drop.title", { month: ma.worstMom.cur.label }, "Largest month-over-month drop: " + ma.worstMom.cur.label),
        tr("domain2.ins.drop.body", { month: ma.worstMom.cur.label, delta, prevMonth: ma.worstMom.prev.label },
          "**" + ma.worstMom.cur.label + "** fell " + delta + " vs " + ma.worstMom.prev.label + "."),
        "warn"));
    }
    if (ma.mostConsistent && ma.mostConsistent.bestStreak >= 3) {
      const streak = tr("domain2.count.consecutiveDay", { count: ma.mostConsistent.bestStreak }, plural(ma.mostConsistent.bestStreak, "consecutive day"));
      out.push(mkInsight("consistency", "streak",
        tr("domain2.ins.stretch.title", { month: ma.mostConsistent.label }, "Most consistent stretch: " + ma.mostConsistent.label),
        tr("domain2.ins.stretch.body", { month: ma.mostConsistent.label, streak },
          "**" + ma.mostConsistent.label + "** held your longest in-month streak of " + streak + "."),
        "positive"));
    }
    if (ma.mostCal && ma.mostCal.calories > 0) {
      out.push(mkInsight("peak", "calories",
        tr("domain2.ins.highCal.title", { month: ma.mostCal.label }, "Highest-calorie month: " + ma.mostCal.label),
        tr("domain2.ins.highCal.body", { month: ma.mostCal.label, calories: fmtNum(ma.mostCal.calories) },
          "**" + ma.mostCal.label + "** led the year with " + fmtNum(ma.mostCal.calories) + " kcal."),
        "neutral"));
    }
    return out;
  }

  /** Year-over-year comparison insights (only meaningful when both years have data). */
  function comparisonInsights(workouts, cmp, rests) {
    const out = [];
    if (!cmp) return out;
    const totals = cmp.totals;
    // `nounKey` labels the value in the card title; `bodyNounKey`/`bodyFmt` read
    // naturally in the sentence ("Calories went from 44,421 kcal in 2025 …").
    const add = (metric, nounKey, fmt, bodyNounKey, bodyFmt) => {
      const row = totals[metric];
      if (!row) return;
      const pct = pctChange(row.a, row.b);
      if (row.a === 0 && row.b === 0) return;
      const dir = row.diff > 0 ? "up" : row.diff < 0 ? "down" : "flat";
      const pctPart = pct == null
        ? (row.a > 0 && row.b === 0 ? tr("domain2.comparison.pctUpFromZero", null, "up from zero") : tr("domain2.comparison.unchanged", null, "unchanged"))
        : (pct > 0 ? "+" : "") + Math.round(pct) + (isEn() ? "%" : " %");
      const noun = tr("domain2.comparison.noun." + nounKey, null, nounKey);
      const title = pct != null
        ? tr("domain2.comparison.titleWithPct", {
            value: fmt(row.a), noun, pct: pctPart,
            vs: tr("domain2.comparison.vsYear", { year: cmp.yearB }, " vs " + cmp.yearB)
          }, fmt(row.a) + " " + noun + " (" + pctPart + " vs " + cmp.yearB + ")")
        : tr("domain2.comparison.titleNoPct", { value: fmt(row.a), noun, pctPart },
            fmt(row.a) + " " + noun + " (" + pctPart + ")");
      out.push(mkInsight("comparison", metric,
        title,
        tr("domain2.comparison.body." + bodyNounKey, {
          b: bodyFmt(row.b), yearB: cmp.yearB, a: bodyFmt(row.a), yearA: cmp.yearA
        }, "" + bodyNounKey + " went from **" + bodyFmt(row.b) + "** in " + cmp.yearB +
          " to **" + bodyFmt(row.a) + "** in " + cmp.yearA + "."),
        dir === "up" ? "positive" : dir === "down" ? "negative" : "neutral",
        { magnitude: Math.round(row.diff) }));
    };
    add("workouts", "workouts", (v) => String(v), "workouts", (v) => String(v));
    add(totals.activeDays ? "activeDays" : "days", "activeDays", (v) => String(v), "activeDays", (v) => String(v));
    add("calories", "kcal", (v) => fmtNum(v), "calories", (v) => fmtNum(v) + " kcal");
    add("duration", "minTraining", (v) => fmtNum(v), "duration", (v) => fmtNum(v) + " min");
    // Which months drove the change?
    const deltas = cmp.months
      .map((m) => ({ month: m.label, delta: m.a.workouts - m.b.workouts }))
      .filter((d) => d.delta !== 0)
      .sort((a, b) => b.delta - a.delta);
    if (deltas.length) {
      const top = deltas[0], bottom = deltas[deltas.length - 1];
      if (top.delta > 0) {
        const delta = tr("domain2.count.workout", { count: top.delta }, plural(top.delta, "workout"));
        out.push(mkInsight("trend", "driver",
          tr("domain2.ins.driver.top.title", { month: top.month }, "Driven by " + top.month),
          tr("domain2.ins.driver.top.body", { month: top.month, delta, yearB: cmp.yearB },
            "**" + top.month + "** contributed the largest month-over-year gain (" + delta + " more than " + cmp.yearB + ")."),
          "positive"));
      }
      if (bottom.delta < 0 && bottom.month !== top.month) {
        const delta = tr("domain2.count.workout", { count: Math.abs(bottom.delta) }, plural(Math.abs(bottom.delta), "workout"));
        out.push(mkInsight("decline", "driver",
          tr("domain2.ins.driver.bottom.title", { yearB: cmp.yearB, month: bottom.month }, "Weakest vs " + cmp.yearB + ": " + bottom.month),
          tr("domain2.ins.driver.bottom.body", { month: bottom.month, delta, yearB: cmp.yearB },
            "**" + bottom.month + "** was " + delta + " behind " + cmp.yearB + "."),
          "warn"));
      }
    }
    // Consistency change (months with at least one active day).
    const mA = monthlyStats(workouts, cmp.yearA, rests).filter((m) => (m.activeDays != null ? m.activeDays : m.days) > 0).length;
    const mB = monthlyStats(workouts, cmp.yearB, rests).filter((m) => (m.activeDays != null ? m.activeDays : m.days) > 0).length;
    if (mA !== mB) {
      const aPhrase = tr("domain2.count.month", { count: mA }, plural(mA, "month"));
      const bPhrase = tr("domain2.count.month", { count: mB }, plural(mB, "month"));
      out.push(mkInsight("consistency", "months",
        tr("domain2.ins.months.title", { a: fmtNum(mA), b: fmtNum(mB) }, "Active months: " + mA + " vs " + mB),
        tr("domain2.ins.months.body", { a: aPhrase, yearA: cmp.yearA, b: bPhrase, yearB: cmp.yearB },
          "You trained in **" + aPhrase + "** in " + cmp.yearA + " compared with **" + bPhrase + "** in " + cmp.yearB + "."),
        mA > mB ? "positive" : "warn"));
    }
    return out;
  }

  /** Measurement trends for a year, kept neutral (never good/bad). */
  function measurementInsights(records, year) {
    const inYear = records.filter((r) => r.date.slice(0, 4) === String(year));
    const stats = measurementStats(inYear);
    const out = [];
    for (const s of stats) {
      if (s.count < 2) continue;
      const delta = Number(s.latest.value) - Number(s.first.value);
      const pct = pctChange(s.latest.value, s.first.value);
      const dirKey = delta < -0.0001 ? "down" : delta > 0.0001 ? "up" : "flat";
      const dirWord = tr("domain2.meas.dir." + dirKey, null, delta < -0.0001 ? "decreased" : delta > 0.0001 ? "increased" : "held steady");
      const unit = s.unit ? " " + s.unit : "";
      const typeLabel = measurementLabel(s.type);
      let body = tr("domain2.meas.body", {
        type: typeLabel, dir: dirWord,
        fromValue: fmtNum(s.first.value, 1), unit, fromDate: shortDate(s.first.date),
        toValue: fmtNum(s.latest.value, 1), toDate: shortDate(s.latest.date)
      }, typeLabel + " " + dirWord + " from " + fmtNum(s.first.value, 1) + unit + " (" +
        shortDate(s.first.date) + ") to **" + fmtNum(s.latest.value, 1) + unit + "** (" + shortDate(s.latest.date) + ")");
      if (pct != null && Math.abs(delta) > 0.0001) {
        body += tr("domain2.meas.pctPart", { pct: fmtNum(Math.round(Math.abs(pct) * 10) / 10, 1) },
          ", a **" + Math.round(Math.abs(pct) * 10) / 10 + "% change**");
      }
      if (s.count >= 3) {
        body += tr("domain2.meas.rangePart", {
          count: fmtNum(s.count), min: fmtNum(s.min, 1), max: fmtNum(s.max, 1), unit
        }, ". Across **" + s.count + "** readings it ranged from " + fmtNum(s.min, 1) + " to " + fmtNum(s.max, 1) + unit);
      }
      out.push(mkInsight("measurement", s.type,
        tr("domain2.meas.title", { type: typeLabel, value: fmtNum(s.latest.value, 1), unit },
          typeLabel + ": " + fmtNum(s.latest.value, 1) + unit),
        body + ".",
        "info",
        { magnitude: Math.round(delta * 10) / 10 }));
    }
    return out;
  }

  /** Consistency signals: frequency, streaks, longest inactivity gap. */
  function consistencyInsights(workouts, year, rests) {
    const sorted = Array.from(activityDaySet(workouts, rests)).filter((d) => yearOf(d) === year).sort();
    const out = [];
    if (!sorted.length) return out;
    const totalDays = dayOfYear(year + "-12-31");
    const activePct = (sorted.length / totalDays) * 100;
    let maxGap = 0, gapFrom = null, gapTo = null;
    for (let i = 1; i < sorted.length; i++) {
      const gap = Math.round((parse(sorted[i]) - parse(sorted[i - 1])) / 86400000) - 1;
      if (gap > maxGap) { maxGap = gap; gapFrom = sorted[i - 1]; gapTo = sorted[i]; }
    }
    const pctText = activePct < 1
      ? tr("domain2.ins.lessThanOnePct", null, "less than 1%")
      : fmtNum(Math.round(activePct)) + (isEn() ? "%" : " %");
    const activeDaysPhrase = tr("domain2.count.activeDay", { count: sorted.length }, plural(sorted.length, "active day"));
    const gap = maxGap > 0
      ? tr("domain2.ins.frequency.gap", {
          days: tr("domain2.count.day", { count: maxGap }, plural(maxGap, "day")),
          from: shortDate(gapFrom), to: shortDate(gapTo)
        }, ", with a longest break of **" + plural(maxGap, "day") + "** (" + shortDate(gapFrom) + " to " + shortDate(gapTo) + ")")
      : "";
    out.push(mkInsight("consistency", "frequency",
      tr("domain2.ins.frequency.title", { pct: pctText }, "Trained on " + pctText + " of the year's days"),
      // (the denominator is the full calendar year, visible as "N of 365" in
      // the report's stat strip — even when the year is still in progress)
      tr("domain2.ins.frequency.body", { activeDays: activeDaysPhrase, year, gap },
        "**" + activeDaysPhrase + "** across " + year + gap + "."),
      activePct >= 25 ? "positive" : activePct >= 10 ? "neutral" : "warn"));
    // Longest run of consecutive days, with its date range, for the narrative.
    let best = { run: 0, from: null, to: null }, run = 0, runFrom = null, prevD = null;
    for (const d of sorted) {
      if (prevD !== null && addDays(prevD, 1) === d) run += 1;
      else { run = 1; runFrom = d; }
      if (run > best.run) best = { run, from: runFrom, to: d };
      prevD = d;
    }
    if (best.run >= 3) {
      out.push(mkInsight("milestone", "streak",
        tr("domain2.ins.longestStreak.title", { days: fmtNum(best.run) }, "Longest streak: " + best.run + " days"),
        tr("domain2.ins.longestStreak.body", { year, from: shortDate(best.from), to: shortDate(best.to) },
          "Your best run of consecutive training days in " + year + " stretched from **" +
          shortDate(best.from) + "** to **" + shortDate(best.to) + "**."),
        "positive"));
    }
    const cur = streaks(workouts, todayISO(), rests).current;
    if (cur >= 3) {
      out.push(mkInsight("consistency", "streak",
        tr("domain2.ins.currentStreak.title", { days: fmtNum(cur) }, "Current streak: " + cur + " days"),
        tr("domain2.ins.currentStreak.body", { days: fmtNum(cur) }, "As of today you have trained **" + cur + "** days in a row."),
        "positive"));
    }
    return out;
  }

  /**
   * One-line analytical captions for the three monthly charts, derived
   * directly from the monthly aggregates (peak, quietest, biggest jump).
   * The current, still-incomplete month is worded "so far" when it is the
   * quietest, so captions never overstate a partial month.
   */
  function chartCaptions(workouts, year, rests) {
    const ms = monthlyStats(workouts, year, rests);
    const withData = ms.filter((m) => (m.activeDays != null ? m.activeDays : m.days) > 0);
    const out = { workouts: "", calories: "", duration: "" };
    if (!withData.length) return out;
    const now = todayISO();
    const isCurMonth = (m) => yearOf(now) === year && monthOf(now) === m.month;
    const activeOf = (m) => (m.activeDays != null ? m.activeDays : m.days);
    const best = withData.reduce((a, b) => (activeOf(a) >= activeOf(b) ? a : b));
    const quiet = withData.reduce((a, b) => (a.workouts <= b.workouts ? a : b));
    const mostCal = withData.reduce((a, b) => (a.calories >= b.calories ? a : b));
    const mostDur = withData.reduce((a, b) => (a.duration >= b.duration ? a : b));
    const sorted = withData.slice().sort((a, b) => a.month - b.month);
    let bestMom = null;
    for (let i = 1; i < sorted.length; i++) {
      const d = sorted[i].workouts - sorted[i - 1].workouts;
      if (d > 0 && (!bestMom || d > bestMom.delta)) bestMom = { delta: d, cur: sorted[i], prev: sorted[i - 1] };
    }
    const wParts = [];
    if (best) {
      const bestActive = activeOf(best);
      const daysPhrase = tr("domain2.count.activeDay", { count: bestActive }, plural(bestActive, "active day"));
      wParts.push(tr("domain2.captions.workouts.peak", { month: best.label, days: daysPhrase },
        "Training peaked in **" + best.label + "** with **" + daysPhrase + "**."));
    }
    if (quiet && quiet.label !== best.label) {
      if (isCurMonth(quiet)) {
        const workoutsPhrase = tr("domain2.count.workout", { count: quiet.workouts }, plural(quiet.workouts, "workout"));
        wParts.push(tr("domain2.captions.workouts.quietCurrent", { month: quiet.label, workouts: workoutsPhrase },
          quiet.label + " has " + workoutsPhrase + " so far this month."));
      } else {
        wParts.push(tr("domain2.captions.workouts.quiet", { month: quiet.label, workouts: fmtNum(quiet.workouts) },
          "**" + quiet.label + "** had the fewest workouts (**" + quiet.workouts + "**)."));
      }
    }
    if (bestMom) {
      wParts.push(tr("domain2.captions.workouts.climb", {
        prev: bestMom.prev.label, cur: bestMom.cur.label, delta: fmtNum(bestMom.delta)
      }, "The biggest climb came between **" + bestMom.prev.label + "** and **" + bestMom.cur.label + "** (+" + bestMom.delta + " workouts)."));
    }
    out.workouts = wParts.join(" ");
    out.calories = mostCal && mostCal.calories > 0
      ? tr("domain2.captions.calories", { month: mostCal.label, calories: fmtNum(mostCal.calories) },
          mostCal.label + " led in calories with **" + fmtNum(mostCal.calories) + " kcal**.")
      : "";
    out.duration = mostDur && mostDur.duration > 0
      ? tr("domain2.captions.duration", { month: mostDur.label, duration: fmtDuration(mostDur.duration) },
          mostDur.label + " led in training time with **" + fmtDuration(mostDur.duration) + "**.")
      : (withData.length ? tr("domain2.captions.noDuration", { year }, "No training duration was recorded in " + year + ".") : "");
    return out;
  }

  /** Cover-page narrative: 2-3 short paragraphs that only state what the data shows. */
  function execSummary(workouts, measurements, year, compareYear, rests) {
    const ys = yearlyStats(workouts, year, rests);
    const paras = [];
    if (ys.workouts <= 0) {
      paras.push({
        title: tr("domain2.exec.noWorkouts.title", null, "No workouts recorded"),
        body: tr("domain2.exec.noWorkouts.body", { year }, "There is no workout data for " + year + ". This report covers only what you logged.")
      });
      return paras;
    }
    const perMonth = ys.monthsWithData ? Math.round(ys.workouts / ys.monthsWithData) : 0;
    const workoutsPhrase = tr("domain2.count.workout", { count: ys.workouts }, plural(ys.workouts, "workout"));
    const activeDaysPhrase = tr("domain2.count.activeDay", { count: ys.activeDays }, plural(ys.activeDays, "active day"));
    const perMonthPhrase = tr("domain2.count.workout", { count: perMonth }, plural(perMonth, "workout"));
    const concentration = ys.monthsWithData < 12
      ? tr("domain2.exec.year.concentration", { months: fmtNum(ys.monthsWithData) }, " — training was concentrated in **" + ys.monthsWithData + " of 12 months**")
      : "";
    const energy = ys.duration > 0
      ? tr("domain2.exec.year.energyWithDuration", { duration: fmtDuration(ys.duration), calories: fmtCal(ys.calories) },
          "Total training time reached **" + fmtDuration(ys.duration) + "** and you burned **" + fmtCal(ys.calories) + "**.")
      : tr("domain2.exec.year.energyOnly", { calories: fmtCal(ys.calories) }, "You burned **" + fmtCal(ys.calories) + "** in total.");
    const s = tr("domain2.exec.year.body", {
      workouts: workoutsPhrase, activeDays: activeDaysPhrase, perMonth: perMonthPhrase, concentration, energy
    }, "You completed **" + workoutsPhrase + "** across **" + activeDaysPhrase + "**, averaging **" + perMonthPhrase +
      "** per active month" + concentration + ". " + energy);
    paras.push({ title: tr("domain2.exec.year.title", null, "The year in numbers"), body: s });
    if (compareYear && compareYear !== year) {
      const cmp = compareYears(workouts, year, compareYear, rests);
      const p = cmp.totals.workouts;
      const pct = pctChange(p.a, p.b);
      const change = pct == null
        ? (p.a > 0 ? tr("domain2.exec.compare.fromZero", { a: fmtNum(p.a) }, "went from zero to " + p.a) : tr("domain2.exec.compare.unchanged", null, "was unchanged"))
        : pct > 0 ? tr("domain2.exec.compare.rose", { pct: Math.round(pct) }, "rose " + Math.round(pct) + "%")
        : pct < 0 ? tr("domain2.exec.compare.fell", { pct: Math.round(Math.abs(pct)) }, "fell " + Math.round(Math.abs(pct)) + "%")
        : tr("domain2.exec.compare.steady", null, "held steady");
      let c = tr("domain2.exec.compare.body", { yearB: cmp.yearB, change, b: fmtNum(p.b), a: fmtNum(p.a) },
        "Compared with " + cmp.yearB + ", workout volume **" + change + "** (" + p.b + " to " + p.a + " workouts).");
      const ad = cmp.totals.duration.a && cmp.totals.workouts.a ? cmp.totals.duration.a / cmp.totals.workouts.a : null;
      const bd = cmp.totals.duration.b && cmp.totals.workouts.b ? cmp.totals.duration.b / cmp.totals.workouts.b : null;
      if (ad != null && bd != null) {
        const dp = pctChange(ad, bd);
        if (dp != null && Math.abs(dp) > 0.5) {
          c += dp > 0
            ? tr("domain2.exec.compare.sessionGrew", { pct: Math.round(Math.abs(dp)) }, " Average session length **grew " + Math.round(Math.abs(dp)) + "%**.")
            : tr("domain2.exec.compare.sessionShrank", { pct: Math.round(Math.abs(dp)) }, " Average session length **shrank " + Math.round(Math.abs(dp)) + "%**.");
        }
      }
      paras.push({ title: tr("domain2.exec.compare.title", null, "Year over year"), body: c });
    }
    const cons = consistencyInsights(workouts, year, rests);
    if (cons.length) {
      paras.push({ title: tr("domain2.exec.consistency.title", null, "Consistency"), body: cons.map((i) => i.body).join(" ") });
    }
    return paras;
  }

  /** 3-7 closing takeaways, ordered by importance. */
  function keyTakeaways(workouts, measurements, year, compareYear, rests) {
    const out = [];
    const ys = yearlyStats(workouts, year, rests);
    if (ys.workouts > 0) {
      const workoutsPhrase = tr("domain2.count.workout", { count: ys.workouts }, plural(ys.workouts, "workout"));
      const activeDaysPhrase = tr("domain2.count.activeDay", { count: ys.activeDays }, plural(ys.activeDays, "active day"));
      out.push(mkInsight("milestone", "workouts",
        tr("domain2.takeaways.workouts.title", { workouts: workoutsPhrase }, workoutsPhrase + " logged"),
        tr("domain2.takeaways.workouts.body", { activeDays: activeDaysPhrase, year },
          "Across **" + activeDaysPhrase + "** in " + year + "."), "positive"));
    }
    if (ys.bestMonth && ys.monthsWithData >= 2) {
      const bestActive = ys.bestMonth.activeDays != null ? ys.bestMonth.activeDays : ys.bestMonth.days;
      const daysPhrase = tr("domain2.count.activeDay", { count: bestActive }, plural(bestActive, "active day"));
      out.push(mkInsight("peak", "activity",
        tr("domain2.takeaways.peak.title", { month: ys.bestMonth.label }, "Peak month: " + ys.bestMonth.label),
        tr("domain2.takeaways.peak.body", { days: daysPhrase }, "Your busiest month, with **" + daysPhrase + "**."), "positive"));
    }
    if (ys.longestStreak >= 3) {
      out.push(mkInsight("milestone", "streak",
        tr("domain2.takeaways.streak.title", { days: fmtNum(ys.longestStreak) }, ys.longestStreak + "-day best streak"),
        tr("domain2.takeaways.streak.body", null, "Your longest run of consecutive training days this year."), "positive"));
    }
    if (compareYear && compareYear !== year) {
      const cmp = compareYears(workouts, year, compareYear, rests);
      const p = cmp.totals.workouts;
      const pct = pctChange(p.a, p.b);
      if (pct != null && pct !== 0) {
        const pctText = (pct > 0 ? "+" : "") + Math.round(pct) + (isEn() ? "%" : " %");
        out.push(mkInsight("comparison", "workouts",
          tr("domain2.takeaways.compare.title", { pct: pctText, yearB: cmp.yearB }, pctText + " workouts vs " + cmp.yearB),
          tr("domain2.takeaways.compare.body", { b: fmtNum(p.b), a: fmtNum(p.a) },
            "Workout volume went from **" + p.b + "** to **" + p.a + "** sessions."),
          pct > 0 ? "positive" : "warn"));
      }
    }
    const meas = measurementInsights(measurements, year).filter((i) => i.type === "measurement");
    if (meas.length) out.push(meas[0]);
    if (ys.monthsWithData >= 1 && ys.monthsWithData < 12) {
      const inactive = 12 - ys.monthsWithData;
      out.push(mkInsight("pattern", "opportunity",
        tr("domain2.takeaways.inactive.title", { count: inactive }, inactive + " month" + (inactive === 1 ? "" : "s") + " with no training"),
        tr("domain2.takeaways.inactive.body", null, "Scheduling workouts in quieter months would raise consistency."), "warn"));
    }
    return out.slice(0, 7);
  }

  /**
   * Activity grid for a year: 7-day weeks aligned to the configured start
   * day. Cells are
   * null when outside the year, otherwise { date, level, workouts } where
   * level = intensityForCalories. Also returns the week index where each
   * month first appears (for month labels).
   */
  function yearActivityGrid(workouts, year, weekStartsOn) {
    const agg = dayAggregates(workouts);
    const offset = weekStartOffset(year + "-01-01", weekStartsOn);
    const weeks = [];
    const monthAtWeek = [];
    let d = addDays(year + "-01-01", -offset);
    let guard = 0;
    while (yearOf(d) <= year && guard < 60) {
      const cells = [];
      for (let i = 0; i < 7; i++) {
        const iso = d;
        if (yearOf(iso) === year) {
          const a = agg.get(iso);
          cells.push({ date: iso, level: a ? intensityForCalories(a.calories) : 0, workouts: a ? a.count : 0 });
        } else {
          cells.push(null);
        }
        d = addDays(d, 1);
      }
      const firstCell = cells.find((c) => c);
      weeks.push(cells);
      monthAtWeek.push(firstCell ? { month: monthOf(firstCell.date), label: monthShortName(monthOf(firstCell.date) - 1) } : null);
      guard++;
    }
    return { weeks, monthAtWeek };
  }

  /* ---------------- calendar helpers ---------------- */

  /** Intensity level 0..4 for a day, based on total calories. */
  function intensityForCalories(kcal) {
    if (!kcal || kcal <= 0) return 0;
    if (kcal < 300) return 1;
    if (kcal < 600) return 2;
    if (kcal < 900) return 3;
    return 4;
  }

  /** Days present in a month: map of day-number -> {level, calories, count}. */
  function monthDayMap(workouts, year, month) {
    const agg = dayAggregates(workouts);
    const map = new Map();
    for (let d = 1; d <= daysInMonth(year, month); d++) {
      const iso = year + "-" + String(month).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      const a = agg.get(iso);
      if (a) map.set(d, { level: intensityForCalories(a.calories), calories: a.calories, count: a.count, duration: a.duration });
    }
    return map;
  }

  /** The current year plus every year present in data (sorted desc) — never
   *  empty phantom years, so exports and reports only offer years that
   *  actually have something to show. */
  function availableYears(workouts, measurements) {
    const set = new Set([new Date().getFullYear()]);
    workouts.forEach((w) => set.add(yearOf(w.date)));
    measurements.forEach((m) => set.add(yearOf(m.date)));
    return Array.from(set).sort((a, b) => b - a);
  }

  /** Years reachable from the top-bar year picker (sorted asc): data years
   *  plus the current year and its two neighbours (current ± 1). Empty
   *  far-away years such as 2024/2028 stay out while this year, last year
   *  and next year are always available. */
  function yearPickerYears(workouts, measurements, currentYear) {
    const cur = isFinite(Number(currentYear)) ? Number(currentYear) : new Date().getFullYear();
    const set = new Set([cur - 1, cur, cur + 1]);
    availableYears(workouts, measurements).forEach((y) => set.add(Number(y)));
    return Array.from(set).filter((y) => isFinite(y)).sort((a, b) => a - b);
  }

  /** Adjacent year inside an ascending picker-year list, or null at the ends. */
  function adjacentYear(years, current, delta) {
    const list = (years || []).map(Number).sort((a, b) => a - b);
    const idx = list.indexOf(Number(current));
    if (idx < 0) return null;
    const next = list[idx + (Number(delta) < 0 ? -1 : 1)];
    return next == null ? null : next;
  }

  /** Years with at least one workout, newest first — the Analytics year-over-year
   *  comparison only offers years that are actually comparable, so future years
   *  and years with no workout data (measurement-only or entirely empty) are
   *  excluded. */
  function workoutYears(workouts) {
    const cur = new Date().getFullYear();
    const set = new Set();
    workouts.forEach((w) => {
      const y = yearOf(w.date);
      if (isFinite(y) && y <= cur) set.add(y);
    });
    return Array.from(set).sort((a, b) => b - a);
  }

  /* ---------------- formatting ---------------- */

  function fmtNum(n, dp = 0) {
    if (n == null || !isFinite(n)) return "—";
    return formatNumber(Number(n), { maximumFractionDigits: dp });
  }
  function fmtDuration(min) {
    if (min == null || !isFinite(min)) return "—";
    if (min < 60) return tr("domain2.duration.minutes", { value: Math.round(min) }, Math.round(min) + " min");
    const totalHours = Math.floor(min / 60);
    // Day-scale totals read better as days + hours (e.g. 143h 11m -> 5d 23h).
    // Minutes are dropped once days are present.
    if (totalHours >= 24) {
      const days = Math.floor(totalHours / 24);
      const hours = totalHours % 24;
      return tr("domain2.duration.daysHours", { days, hours }, days + "d " + hours + "h");
    }
    const m = Math.round(min % 60);
    return m
      ? tr("domain2.duration.hoursMinutes", { hours: totalHours, minutes: m }, totalHours + "h " + m + "m")
      : tr("domain2.duration.hours", { hours: totalHours }, totalHours + "h");
  }
  function fmtCal(n) {
    return fmtNum(n) + " kcal";
  }
  function fmtDelta(n) {
    const v = Math.round(n * 10) / 10;
    return (v > 0 ? "+" : "") + formatNumber(v, { maximumFractionDigits: 1 });
  }
  function prettyDate(iso) {
    const p = parse(iso);
    if (isEn()) return EN_MONTHS_LONG[p.getMonth()] + " " + p.getDate() + ", " + p.getFullYear();
    const i = I();
    if (i && typeof i.formatDate === "function") return i.formatDate(iso, { day: "numeric", month: "long", year: "numeric" });
    return p.getDate() + " de " + monthLongName(p.getMonth()).toLowerCase() + " de " + p.getFullYear();
  }
  function shortDate(iso) {
    const p = parse(iso);
    if (isEn()) return EN_MONTHS_SHORT[p.getMonth()] + " " + p.getDate();
    const i = I();
    if (i && typeof i.formatDate === "function") return i.formatDate(iso, { day: "numeric", month: "short" });
    return p.getDate() + " " + monthShortName(p.getMonth()).toLowerCase();
  }
  function weekdayName(iso) {
    return weekdayLongName(parse(iso).getDay());
  }

  /** Days per backup-reminder unit, so "every 2 weeks" / "every 1 year" can be
   *  normalized to the day-based interval backupReminderDue expects. */
  const REMINDER_UNIT_DAYS = { days: 1, weeks: 7, years: 365 };

  /** Backup-reminder rule: due when enabled, not on the first app launch,
   *  at least one record exists to back up, not already shown today, and no
   *  backup exists or the last one is ≥ opts.days (default 10) days old — i.e.
   *  "remind me every N days after the last JSON backup". Pure so it's easy to
   *  test; opts: { enabled, lastBackupAt (ISO date/datetime), lastShownAt, days,
   *  hasData (false = nothing to back up), firstLaunch (true = first open) }. */
  function backupReminderDue(iso, opts) {
    const o = opts || {};
    if (o.enabled === false) return false;
    if (o.firstLaunch === true) return false;
    if (o.hasData === false) return false;
    if (o.lastShownAt === iso) return false; // already shown today
    const interval = Number.isFinite(Number(o.days)) && Number(o.days) > 0 ? Number(o.days) : 10;
    if (o.lastBackupAt) {
      const days = (parse(iso) - parse(String(o.lastBackupAt).slice(0, 10))) / 86400000;
      if (days < interval) return false;
    }
    return true;
  }

  /* ---------------- report analytics (pure, pdfmake-independent) ---------------- */

  function validOptionalNumber(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    return isFinite(n) && n >= 0 ? n : null;
  }

  /**
   * Year-to-date aware workout analytics. Future dates after the selected
   * period cutoff are never included. Missing optional fields are counted as
   * coverage, never treated as zero.
   */
  function workoutReportAnalytics(workouts, year, opts) {
    const options = opts || {};
    const ref = validISODate(options.todayISO) ? options.todayISO : todayISO();
    const refYear = yearOf(ref);
    const yStr = String(year).padStart(4, "0");
    const yearStart = yStr + "-01-01";
    const yearEnd = yStr + "-12-31";
    const isCurrentYear = year === refYear;
    const isPastYear = year < refYear;
    const cutoff = isCurrentYear ? ref : (isPastYear ? yearEnd : yearEnd);
    const totalYearDays = dayOfYear(yearEnd);
    const elapsedDays = isPastYear ? totalYearDays : isCurrentYear ? dayOfYear(ref) : 0;
    const weekStartsOn = options.weekStartsOn === "sunday" ? "sunday" : "monday";
    const restSetOptions = restDaySet(options.rests || options.restDaySet);
    const restInYear = Array.from(restSetOptions).filter((d) => yearOf(d) === year && d >= yearStart && d <= cutoff);
    const inYear = (workouts || []).filter((w) => w && typeof w.date === "string" && validISODate(w.date) &&
      yearOf(w.date) === year && w.date >= yearStart && w.date <= cutoff);
    const activeSet = new Set(inYear.map((w) => w.date));
    restInYear.forEach((d) => activeSet.add(d));
    const activeDays = activeSet.size;
    const inactiveDays = Math.max(0, elapsedDays - activeDays);

    const monthNames = EN_MONTHS_SHORT.map((_, i) => monthShortName(i));
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const mStart = isoDate(year, m, 1);
      const mEnd = isoDate(year, m, daysInMonth(year, m));
      const mCutoff = cutoff < mEnd ? cutoff : mEnd;
      let mElapsed = 0;
      if (isPastYear) mElapsed = daysInMonth(year, m);
      else if (isCurrentYear) {
        if (monthOf(ref) > m) mElapsed = daysInMonth(year, m);
        else if (monthOf(ref) === m) mElapsed = dayOf(ref);
      }
      const rows = inYear.filter((w) => monthOf(w.date) === m && w.date <= mCutoff);
      const mDays = new Set(rows.map((w) => w.date));
      restInYear.forEach((d) => { if (monthOf(d) === m && d <= mCutoff) mDays.add(d); });
      const durationVals = rows.map((w) => validOptionalNumber(w.duration)).filter((v) => v != null);
      const calorieVals = rows.map((w) => validOptionalNumber(w.calories)).filter((v) => v != null);
      const dSum = durationVals.reduce((a, b) => a + b, 0);
      const cSum = calorieVals.reduce((a, b) => a + b, 0);
      months.push({
        month: m,
        label: monthNames[m - 1],
        start: mStart,
        end: mEnd,
        cutoff: mCutoff,
        elapsedDays: mElapsed,
        workouts: rows.length,
        activeDays: mDays.size,
        consistencyPct: mElapsed > 0 ? (mDays.size / mElapsed) * 100 : null,
        duration: {
          recorded: durationVals.length,
          missing: rows.length - durationVals.length,
          total: durationVals.length ? dSum : null,
          avg: durationVals.length ? dSum / durationVals.length : null
        },
        calories: {
          recorded: calorieVals.length,
          missing: rows.length - calorieVals.length,
          total: calorieVals.length ? cSum : null,
          avg: calorieVals.length ? cSum / calorieVals.length : null
        }
      });
    }

    const allDuration = [];
    const allCalories = [];
    let longestWorkout = null;
    for (const w of inYear) {
      const d = validOptionalNumber(w.duration);
      if (d != null) {
        allDuration.push(d);
        if (!longestWorkout || d > longestWorkout.value) {
          longestWorkout = { value: d, date: w.date, type: w.type || "", id: w.id || "" };
        }
      }
      const c = validOptionalNumber(w.calories);
      if (c != null) allCalories.push(c);
    }
    const dSum = allDuration.reduce((a, b) => a + b, 0);
    const cSum = allCalories.reduce((a, b) => a + b, 0);

    const startIdx = weekStartIndex(weekStartsOn);
    const order = Array.from({ length: 7 }, (_, i) => (startIdx + i) % 7);
    const dayNamesByIdx = EN_WEEKDAYS_LONG.map((_, i) => weekdayLongName(i));
    const shortByIdx = EN_WEEKDAYS_SHORT.map((_, i) => weekdayShortName(i));
    const wCounts = Array(7).fill(0);
    const wActiveSets = Array.from({ length: 7 }, () => new Set());
    for (const w of inYear) {
      const idx = weekdayOf(w.date);
      wCounts[idx] += 1;
      wActiveSets[idx].add(w.date);
    }
    restInYear.forEach((d) => { wActiveSets[weekdayOf(d)].add(d); });
    const weekdayDistribution = order.map((idx) => ({
      weekday: idx,
      day: dayNamesByIdx[idx],
      short: shortByIdx[idx],
      workouts: wCounts[idx],
      activeDays: wActiveSets[idx].size
    }));
    let mostActiveWeekday = null;
    for (const row of weekdayDistribution) {
      if (!mostActiveWeekday || row.workouts > mostActiveWeekday.workouts ||
          (row.workouts === mostActiveWeekday.workouts && row.activeDays > mostActiveWeekday.activeDays)) {
        mostActiveWeekday = row;
      }
    }
    if (mostActiveWeekday && mostActiveWeekday.workouts === 0) mostActiveWeekday = null;

    const withActivity = months.filter((m) => m.activeDays > 0);
    const mostActiveMonth = withActivity.length
      ? withActivity.slice().sort((a, b) => (b.activeDays - a.activeDays) || (b.workouts - a.workouts) || (a.month - b.month))[0]
      : null;
    const currentStreak = isCurrentYear
      ? streaks(workouts || [], ref, Array.from(restSetOptions).filter((d) => d <= ref)).current
      : null;

    return {
      year,
      isCurrentYear,
      isPastYear,
      isFutureYear: year > refYear,
      cutoff,
      periodStart: yearStart,
      periodEnd: cutoff,
      elapsedDays,
      totalYearDays,
      workouts: inYear.length,
      activeDays,
      inactiveDays,
      activeRate: elapsedDays > 0 ? (activeDays / elapsedDays) * 100 : null,
      monthsWithActivity: withActivity.length,
      monthsElapsed: months.filter((m) => m.elapsedDays > 0).length,
      months,
      duration: {
        recorded: allDuration.length,
        missing: inYear.length - allDuration.length,
        total: allDuration.length ? dSum : null,
        avg: allDuration.length ? dSum / allDuration.length : null,
        coveragePct: inYear.length ? (allDuration.length / inYear.length) * 100 : null,
        longest: longestWorkout
      },
      calories: {
        recorded: allCalories.length,
        missing: inYear.length - allCalories.length,
        total: allCalories.length ? cSum : null,
        avg: allCalories.length ? cSum / allCalories.length : null,
        coveragePct: inYear.length ? (allCalories.length / inYear.length) * 100 : null
      },
      avgSessionsPerWeek: elapsedDays > 0 ? inYear.length / (elapsedDays / 7) : null,
      longestStreak: longestStreakInSet(activeSet),
      currentStreak,
      weekdayDistribution,
      mostActiveWeekday,
      mostActiveMonth,
      weekStartsOn,
      weekdayLabels: order.map((idx) => shortByIdx[idx])
    };
  }

  /** Summary of one date-bounded range, including per-month values. */
  function summarizeWorkoutRange(workouts, year, startISO, endISO, monthCount, rests) {
    const rows = (workouts || []).filter((w) => w && typeof w.date === "string" && validISODate(w.date) &&
      yearOf(w.date) === year && w.date >= startISO && w.date <= endISO);
    const restRange = Array.from(restDaySet(rests)).filter((d) => yearOf(d) === year && d >= startISO && d <= endISO);
    const days = new Set(rows.map((w) => w.date));
    restRange.forEach((d) => days.add(d));
    const monthRows = Array.from({ length: monthCount }, () => []);
    const monthRests = Array.from({ length: monthCount }, () => []);
    for (const w of rows) {
      const mi = monthOf(w.date) - 1;
      if (mi >= 0 && mi < monthCount) monthRows[mi].push(w);
    }
    restRange.forEach((d) => {
      const mi = monthOf(d) - 1;
      if (mi >= 0 && mi < monthCount) monthRests[mi].push(d);
    });
    let dSum = 0, dCount = 0, cSum = 0, cCount = 0;
    for (const w of rows) {
      const d = validOptionalNumber(w.duration);
      if (d != null) { dSum += d; dCount++; }
      const c = validOptionalNumber(w.calories);
      if (c != null) { cSum += c; cCount++; }
    }
    const months = monthRows.map((mr, i) => {
      let mdSum = 0, mdCount = 0, mcSum = 0, mcCount = 0;
      for (const w of mr) {
        const d = validOptionalNumber(w.duration);
        if (d != null) { mdSum += d; mdCount++; }
        const c = validOptionalNumber(w.calories);
        if (c != null) { mcSum += c; mcCount++; }
      }
      return {
        month: i + 1,
        label: monthShortName(i),
        workouts: mr.length,
        activeDays: new Set(mr.map((w) => w.date).concat(monthRests[i])).size,
        duration: mdCount ? mdSum : null,
        calories: mcCount ? mcSum : null,
        durationRecorded: mdCount,
        caloriesRecorded: mcCount
      };
    });
    return {
      start: startISO,
      end: endISO,
      workouts: rows.length,
      activeDays: days.size,
      longestStreak: longestStreakInSet(days),
      duration: { sum: dCount ? dSum : null, recorded: dCount, avg: dCount ? dSum / dCount : null },
      calories: { sum: cCount ? cSum : null, recorded: cCount, avg: cCount ? cSum / cCount : null },
      months
    };
  }

  /**
   * Compare two years over equivalent elapsed periods. If yearA is the current
   * year, both sides stop at the same month/day; complete years compare full
   * Jan 1 - Dec 31 ranges. Percentage change is null when the baseline is 0.
   */
  function compareYearsEquivalent(workouts, yearA, yearB, throughISO, rests) {
    const ref = todayISO();
    const refYear = yearOf(ref);
    // A current-year side (A or B) caps both ranges at the same month/day;
    // explicit throughISO overrides it, and completed years use full years.
    let monthA, dayA;
    if (validISODate(throughISO)) {
      monthA = monthOf(throughISO);
      dayA = dayOf(throughISO);
    } else if (yearA === refYear || yearB === refYear) {
      monthA = monthOf(ref);
      dayA = dayOf(ref);
    } else {
      monthA = 12;
      dayA = 31;
    }
    const endFor = (y) => String(y).padStart(4, "0") + "-" + String(monthA).padStart(2, "0") + "-" +
      String(Math.min(dayA, daysInMonth(y, monthA))).padStart(2, "0");
    const endA = endFor(yearA);
    const endB = endFor(yearB);
    const startA = yearA + "-01-01";
    const startB = yearB + "-01-01";
    const monthsToShow = monthA;
    const a = summarizeWorkoutRange(workouts, yearA, startA, endA, monthsToShow, rests);
    const b = summarizeWorkoutRange(workouts, yearB, startB, endB, monthsToShow, rests);
    const cumA = { workouts: 0, duration: 0, calories: 0 };
    const cumB = { workouts: 0, duration: 0, calories: 0 };
    const months = [];
    for (let i = 0; i < monthsToShow; i++) {
      cumA.workouts += a.months[i].workouts;
      cumB.workouts += b.months[i].workouts;
      cumA.duration += a.months[i].duration || 0;
      cumB.duration += b.months[i].duration || 0;
      cumA.calories += a.months[i].calories || 0;
      cumB.calories += b.months[i].calories || 0;
      months.push({
        m: i + 1,
        label: monthShortName(i),
        a: { workouts: a.months[i].workouts, days: a.months[i].activeDays, duration: a.months[i].duration, calories: a.months[i].calories },
        b: { workouts: b.months[i].workouts, days: b.months[i].activeDays, duration: b.months[i].duration, calories: b.months[i].calories },
        cumA: { workouts: cumA.workouts, duration: cumA.duration, calories: cumA.calories },
        cumB: { workouts: cumB.workouts, duration: cumB.duration, calories: cumB.calories }
      });
    }
    const row = (va, vb) => {
      const diff = va != null && vb != null ? va - vb : null;
      const pct = va != null && vb != null ? pctChange(va, vb) : null;
      return { a: va, b: vb, diff, pct };
    };
    const totals = {
      workouts: row(a.workouts, b.workouts),
      days: row(a.activeDays, b.activeDays),
      duration: row(a.duration.sum, b.duration.sum),
      calories: row(a.calories.sum, b.calories.sum),
      avgDuration: row(a.duration.avg, b.duration.avg),
      avgCalories: row(a.calories.avg, b.calories.avg)
    };
    return {
      yearA,
      yearB,
      rangeA: { start: startA, end: endA },
      rangeB: { start: startB, end: endB },
      partialA: endA < yearA + "-12-31",
      partialB: endB < yearB + "-12-31",
      months,
      totals,
      coverageA: { duration: a.duration.recorded, calories: a.calories.recorded, workouts: a.workouts },
      coverageB: { duration: b.duration.recorded, calories: b.calories.recorded, workouts: b.workouts }
    };
  }

  /** End of the half-month (quincena) that contains iso: day 15 or last day. */
  function quincenaEndISO(iso) {
    if (!validISODate(iso)) return null;
    const y = yearOf(iso), m = monthOf(iso), d = dayOf(iso);
    return isoDate(y, m, d <= 15 ? 15 : daysInMonth(y, m));
  }

  /**
   * Compare two years cumulatively from Jan 1 through the end of the current
   * half-month (quincena). When one side is the reference year, both sides stop
   * at the same month/day, so each quincena compares equal cumulative periods;
   * completed year pairs compare full calendar years. Rest days count as active
   * days and longestStreak is measured inside each bounded range.
   */
  function compareYearsCumulative(workouts, yearA, yearB, throughISO, rests) {
    const ref = validISODate(throughISO) ? throughISO : todayISO();
    const refYear = yearOf(ref);
    let endA, endB;
    if (yearA === refYear || yearB === refYear) {
      const cutoff = quincenaEndISO(ref);
      const m = monthOf(cutoff), d = dayOf(cutoff);
      const endFor = (y) => isoDate(y, m, Math.min(d, daysInMonth(y, m)));
      endA = endFor(yearA);
      endB = endFor(yearB);
    } else {
      endA = yearA + "-12-31";
      endB = yearB + "-12-31";
    }
    const startA = yearA + "-01-01";
    const startB = yearB + "-01-01";
    const monthCount = monthOf(endA);
    const a = summarizeWorkoutRange(workouts, yearA, startA, endA, monthCount, rests);
    const b = summarizeWorkoutRange(workouts, yearB, startB, endB, monthCount, rests);
    const row = (va, vb) => {
      const diff = va != null && vb != null ? va - vb : null;
      const pct = va != null && vb != null ? pctChange(va, vb) : null;
      return { a: va, b: vb, diff, pct };
    };
    return {
      yearA,
      yearB,
      cutoff: { month: monthOf(endA), day: dayOf(endA) },
      rangeA: { start: startA, end: endA },
      rangeB: { start: startB, end: endB },
      partialA: endA < yearA + "-12-31",
      partialB: endB < yearB + "-12-31",
      totals: {
        workouts: row(a.workouts, b.workouts),
        activeDays: row(a.activeDays, b.activeDays),
        calories: row(a.calories.sum, b.calories.sum),
        duration: row(a.duration.sum, b.duration.sum),
        longestStreak: row(a.longestStreak, b.longestStreak)
      }
    };
  }

  /**
   * Body-composition snapshot from normalized, dated records. Missing sex is
   * never defaulted; body-fat classification is omitted unless the user
   * explicitly supplied sex and all required circumference readings exist.
   */
  function bodyCompositionSnapshot(measurements, settings, year) {
    const stt = settings || {};
    const inYear = (measurements || []).filter((m) => m && typeof m.date === "string" && validISODate(m.date) &&
      (year == null || yearOf(m.date) === year));
    const stats = measurementStats(inYear);
    const byType = new Map(stats.map((s) => [String(s.type).toLowerCase(), s]));
    const latestVal = (type) => {
      const s = byType.get(String(type).toLowerCase());
      return s && s.latest ? { value: Number(s.latest.value), unit: s.unit || s.latest.unit || "", date: s.latest.date } : null;
    };
    const wRec = latestVal("Weight");
    const hRec = latestVal("Height");
    const weightKg = wRec ? toKg(wRec.value, wRec.unit) : null;
    let heightCm = hRec ? toCm(hRec.value, hRec.unit) : null;
    let heightSource = hRec ? "measurement" : null;
    if (heightCm == null && stt.height != null) {
      heightCm = toCm(stt.height, stt.heightUnit || "cm");
      if (heightCm != null) heightSource = "profile";
    }
    const bmi = weightKg != null && heightCm != null ? calcBMI(heightCm, weightKg) : null;
    const bmiCat = bmi != null ? bmiCategory(bmi) : null;
    const sex = stt.sex === "male" || stt.sex === "female" ? stt.sex : null;
    const neckRec = latestVal("Neck");
    const waistRec = latestVal("Waist");
    const hipsRec = latestVal("Hips");
    const neckCm = neckRec ? toCm(neckRec.value, neckRec.unit) : null;
    const waistCm = waistRec ? toCm(waistRec.value, waistRec.unit) : null;
    const hipsCm = hipsRec ? toCm(hipsRec.value, hipsRec.unit) : null;
    const needsHips = sex === "female";
    const canBodyFat = !!sex && heightCm != null && neckCm != null && waistCm != null && (!needsHips || hipsCm != null);
    const bodyFat = canBodyFat ? calcNavyBodyFat(sex, heightCm, neckCm, waistCm, needsHips ? hipsCm : null) : null;
    const bodyFatCategory = bodyFat != null ? bodyCompClass(sex, bmi, bodyFat) : null;
    const fatMassKg = weightKg != null && bodyFat != null ? weightKg * (bodyFat / 100) : null;
    const leanMassKg = weightKg != null && bodyFat != null ? weightKg - fatMassKg : null;
    const waistToHeight = waistCm != null && heightCm != null && heightCm > 0 ? waistCm / heightCm : null;
    const missing = [];
    const missingCodes = [];
    const addMissing = (code, fallback) => {
      missingCodes.push(code);
      missing.push(tr("domain2.comp.missing." + code, null, fallback));
    };
    if (weightKg == null) addMissing("weight", "weight");
    if (heightCm == null) addMissing("height", "height");
    if (!sex) {
      addMissing("sex", "sex (optional profile field; required only for a body-fat estimate)");
    } else {
      if (neckCm == null) addMissing("neck", "neck circumference");
      if (waistCm == null) addMissing("waist", "waist circumference");
      if (needsHips && hipsCm == null) addMissing("hips", "hips circumference");
    }
    return {
      weight: wRec ? { value: wRec.value, unit: wRec.unit, kg: weightKg, date: wRec.date } : null,
      height: heightCm != null ? { value: heightCm, unit: "cm", date: hRec ? hRec.date : null, source: heightSource } : null,
      bmi,
      bmiCategory: bmiCat ? bmiCat.label : null,
      sexProvided: sex != null,
      bodyFat,
      bodyFatCategory: bodyFatCategory ? bodyFatCategory.label : null,
      fatMassKg,
      leanMassKg,
      waistToHeight,
      missing,
      missingCodes,
      isEstimate: true
    };
  }

  window.Focus = window.Focus || {};
  window.Focus.Stats = {
    get MONTHS_SHORT() { return EN_MONTHS_SHORT.map((_, i) => monthShortName(i)); },
    get MONTHS_LONG() { return EN_MONTHS_LONG.map((_, i) => monthLongName(i)); },
    parse, toISO, isoDate, addDays, todayISO, yearOf, monthOf, dayOf, dayOfYear, daysInMonth, weekdayOf,
    dayAggregates, workoutDays, restDaySet, activityDaySet, streaks, weeklyStats, monthlyStats, yearlyStats, compareYears,
    validISODate,
    periodRecoveryStats, trainingRecoveryStats, trainingRecoveryMonthStats, workoutHistoryStats, bestTrainingDay, monthRange,
    typeBreakdown, measurementStats, normalizeMeasurementRecords, measurementUnitKind, latestMeasurementInMonth, latestNOfType,
    weekdayTypeStacks, monthlyAvgDuration, intensityForCalories,
    toCm, toKg, convertTo, latestOfType, calcBMI, bmiCategory, navyNeeds,
    calcNavyBodyFat, bodyCompClass, bfInfoRanges,
    pctChange, pctVsPrev, monthlyAnalysis, plural, volumeInsights, monthlyInsights, comparisonInsights,
    measurementInsights, consistencyInsights, chartCaptions, execSummary, keyTakeaways, yearActivityGrid,
    monthDayMap, availableYears, yearPickerYears, adjacentYear, workoutYears, longestStreakInSet, longestRestStreak, restStreakEnd, backupReminderDue, REMINDER_UNIT_DAYS, dailyGoalStatus,
    weekStartIndex, weekStartOffset, weekdayLabels,
    workoutReportAnalytics, compareYearsEquivalent, compareYearsCumulative, quincenaEndISO, bodyCompositionSnapshot,
    fmtNum, fmtDuration, fmtCal, fmtDelta, prettyDate, shortDate, weekdayName
  };
})();
