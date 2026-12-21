/* =========================================================================
 * Focus.Insights — Personal Records + Dynamic Annual Milestones engine
 * -------------------------------------------------------------------------
 * Pure calculation layer (no DOM). One session per day is the data rule:
 * one calendar date = one Active Training Day, no matter how many
 * exercises, types or logs that date holds.
 *
 * Terms:
 * - Active Training Day: distinct YYYY-MM-DD with a valid workout.
 * - Training Hours: sum of valid session durations (minutes) / 60.
 * - Active Week: distinct calendar week (Mon-Sun by default, or Sun-Sat
 *   when weekStartsOn is "sunday") with at least one Active Training Day.
 *
 * Duration storage is minutes (see store.js makeWorkout). Missing, null,
 * non-finite or negative durations/calories are never treated as zero.
 * Ties break by earliest date, then smallest id — deterministic.
 * Local calendar dates only; no UTC conversion (matches Stats).
 * ========================================================================= */
(function () {
  "use strict";

  const DAYS_SEQ = [5, 10, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 365];
  const HOURS_SEQ = [4, 8, 15, 25, 40, 60, 80, 100, 125, 150, 175, 200, 225, 250, 275, 300];
  const WEEKS_SEQ = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52];

  function S() { return window.Focus.Stats; }

  function validWorkouts(workouts) {
    const out = [];
    for (const w of workouts || []) {
      if (!w || typeof w.date !== "string") continue;
      if (!S().validISODate(w.date)) continue;
      out.push(w);
    }
    return out;
  }

  function validDuration(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  function validCalories(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  /* ---------------- week helpers (mirror Stats convention) ---------------- */

  function weekStartOf(iso, weekStartsOn) {
    return S().addDays(iso, -S().weekStartOffset(iso, weekStartsOn));
  }

  function weekEndOf(weekStart) {
    return S().addDays(weekStart, 6);
  }

  /** Distinct week buckets {start,end} that touch the given year. */
  function weeksInYear(year, weekStartsOn) {
    const jan1 = year + "-01-01";
    const dec31 = year + "-12-31";
    let start = weekStartOf(jan1, weekStartsOn);
    const out = [];
    let guard = 0;
    while (start <= dec31 && guard < 60) {
      out.push({ start, end: weekEndOf(start) });
      start = S().addDays(start, 7);
      guard++;
    }
    return out;
  }

  function daysInYearCount(year) {
    return S().dayOfYear(year + "-12-31");
  }

  /** Map weekStart -> {start,end,duration} for all valid workouts. */
  function weekMap(workouts, weekStartsOn) {
    const map = new Map();
    for (const w of validWorkouts(workouts)) {
      const ws = weekStartOf(w.date, weekStartsOn);
      let e = map.get(ws);
      if (!e) { e = { start: ws, end: weekEndOf(ws), duration: 0, hasDur: false }; map.set(ws, e); }
      const d = validDuration(w.duration);
      if (d != null && d > 0) { e.duration += d; e.hasDur = true; }
    }
    return map;
  }

  /* ---------------- Personal Records (full history) ---------------- */

  function personalRecords(workouts, opts) {
    const o = opts || {};
    const weekStartsOn = o.weekStartsOn || "monday";
    const rows = validWorkouts(workouts);

    let longest = null;
    let bestCal = null;
    let bestIntensity = null;
    for (const w of rows) {
      const d = validDuration(w.duration);
      if (d != null && d > 0) {
        if (!longest || d > longest.duration ||
            (d === longest.duration && (w.date < longest.date ||
              (w.date === longest.date && String(w.id) < String(longest.id))))) {
          longest = { duration: d, date: w.date, id: w.id };
        }
      }
      const c = validCalories(w.calories);
      if (c != null && c > 0) {
        if (!bestCal || c > bestCal.calories ||
            (c === bestCal.calories && (w.date < bestCal.date ||
              (w.date === bestCal.date && String(w.id) < String(bestCal.id))))) {
          bestCal = { calories: c, date: w.date, id: w.id };
        }
        // Peak intensity needs calories AND duration together; missing either
        // side never counts (never zero, never a division by zero).
        if (d != null && d > 0) {
          const rate = c / d;
          if (!bestIntensity || rate > bestIntensity.rate ||
              (rate === bestIntensity.rate && (w.date < bestIntensity.date ||
                (w.date === bestIntensity.date && String(w.id) < String(bestIntensity.id))))) {
            bestIntensity = { rate, calories: c, duration: d, date: w.date, id: w.id };
          }
        }
      }
    }

    const wm = weekMap(rows, weekStartsOn);
    let bestWeekDur = null;
    wm.forEach((e) => {
      if (e.hasDur && e.duration > 0) {
        if (!bestWeekDur || e.duration > bestWeekDur.duration ||
            (e.duration === bestWeekDur.duration && e.start < bestWeekDur.start)) {
          bestWeekDur = { duration: e.duration, start: e.start, end: e.end };
        }
      }
    });

    return { longest, bestWeekDur, bestIntensity, bestCal };
  }

  /* ---------------- Annual base values ---------------- */

  function activeDaySet(workouts, year, rests) {
    const set = new Set();
    for (const w of validWorkouts(workouts)) {
      if (S().yearOf(w.date) === year) set.add(w.date);
    }
    if (rests) {
      S().activityDaySet([], rests).forEach((d) => { if (S().yearOf(d) === year) set.add(d); });
    }
    return set;
  }

  function trainingHours(workouts, year) {
    let sum = 0;
    let n = 0;
    for (const w of validWorkouts(workouts)) {
      if (S().yearOf(w.date) !== year) continue;
      const d = validDuration(w.duration);
      if (d == null) continue;
      sum += d; n++;
    }
    return { hours: sum / 60, minutes: sum, count: n };
  }

  function activeWeekMapForYear(workouts, year, weekStartsOn, rests) {
    const map = new Map();
    const add = (date) => {
      const ws = weekStartOf(date, weekStartsOn);
      let e = map.get(ws);
      if (!e) { e = { start: ws, end: weekEndOf(ws), days: new Set() }; map.set(ws, e); }
      e.days.add(date);
    };
    for (const w of validWorkouts(workouts)) {
      if (S().yearOf(w.date) !== year) continue;
      add(w.date);
    }
    if (rests) {
      S().activityDaySet([], rests).forEach((d) => { if (S().yearOf(d) === year) add(d); });
    }
    return map;
  }

  /* ---------------- Dashboard summary metrics (totals + streaks cards) ---------------- */

  /**
   * Average session duration for the selected year: total valid training
   * minutes divided by the number of Active Training Days. Missing,
   * non-finite and negative durations are excluded from the sum, never
   * treated as zero. Returns { minutes, days } or null when there is no
   * meaningful data (no active days or no valid duration).
   */
  function avgSessionDuration(workouts, year) {
    const daySet = new Set();
    let sum = 0, n = 0;
    for (const w of validWorkouts(workouts)) {
      if (S().yearOf(w.date) !== year) continue;
      daySet.add(w.date);
      const d = validDuration(w.duration);
      if (d == null) continue;
      sum += d; n++;
    }
    if (!daySet.size || !n) return null;
    return { minutes: sum, days: daySet.size };
  }

  /**
   * Consistency rate for the selected year: active weeks / elapsed weeks.
   * Elapsed weeks are calendar-week buckets intersecting the year whose
   * start is not in the future (today for the current year, Dec 31 for a
   * completed year). Future years have no elapsed weeks and return null.
   * Returns { activeWeeks, elapsedWeeks, pct } (pct rounded) or null.
   */
  function consistencyRate(workouts, year, opts) {
    const o = opts || {};
    const weekStartsOn = o.weekStartsOn || "monday";
    const y = Number(year);
    if (!isFinite(y)) return null;
    const ref = o.refISO && S().validISODate(o.refISO) ? o.refISO : S().todayISO();
    const endRef = S().yearOf(ref) > y ? y + "-12-31" : ref;
    if (endRef < y + "-01-01") return null;
    const buckets = weeksInYear(y, weekStartsOn);
    const wmap = activeWeekMapForYear(workouts, y, weekStartsOn, o.rests);
    let elapsed = 0, active = 0;
    for (const b of buckets) {
      if (b.start > endRef) continue;
      elapsed++;
      const entry = wmap.get(b.start);
      if (entry && Array.from(entry.days).some((d) => d <= endRef)) active++;
    }
    if (!elapsed) return null;
    return { activeWeeks: active, elapsedWeeks: elapsed, pct: Math.round((active / elapsed) * 100) };
  }

  /* ---------------- Milestone selection ---------------- */

  function nextInSeq(current, seq) {
    for (const t of seq) {
      if (t > current + 1e-9) return t;
    }
    return null;
  }

  function progressFor(current, target) {
    if (target == null || !(target > 0)) return { current, target, remaining: null, pct: 0, completed: false };
    if (current >= target) return { current, target, remaining: 0, pct: 100, completed: true };
    const pct = Math.max(0, Math.min(100, (current / target) * 100));
    return { current, target, remaining: target - current, pct, completed: false };
  }

  /** Max reachable Active Days for the year (real calendar dates). */
  function maxReachableDays(year, activeSet, refISO) {
    const total = daysInYearCount(year);
    const ref = refISO && S().validISODate(refISO) ? refISO : S().todayISO();
    const curYear = S().yearOf(ref);
    if (year !== curYear) return total;
    const jan1 = year + "-01-01";
    const dec31 = year + "-12-31";
    // Eligible = not yet active, not in the past, today counts when open.
    let remaining = 0;
    for (let d = ref; d <= dec31; d = S().addDays(d, 1)) {
      if (d < jan1) continue;
      if (!activeSet.has(d)) remaining++;
    }
    return activeSet.size + remaining;
  }

  /** Max reachable Active Weeks for the year (distinct week buckets). */
  function maxReachableWeeks(year, countedStarts, weekStartsOn, refISO) {
    const buckets = weeksInYear(year, weekStartsOn);
    const total = buckets.length;
    const ref = refISO && S().validISODate(refISO) ? refISO : S().todayISO();
    const curYear = S().yearOf(ref);
    if (year !== curYear) return total;
    const counted = new Set(countedStarts);
    let remaining = 0;
    for (const b of buckets) {
      if (counted.has(b.start)) continue;
      if (b.end >= ref) remaining++;
    }
    return counted.size + remaining;
  }

  function selectDaysMilestone(activeCount, year, activeSet, refISO) {
    const seq = DAYS_SEQ;
    const maxReach = maxReachableDays(year, activeSet, refISO);
    const cap = Math.min(maxReach, daysInYearCount(year));
    if (activeCount >= cap) {
      return { target: cap, maxReach: cap, completed: true, capped: activeCount >= cap && nextInSeq(activeCount, seq) != null };
    }
    let next = nextInSeq(activeCount, seq);
    if (next == null) return { target: cap, maxReach: cap, completed: true, capped: false };
    if (next > cap) next = cap;
    if (next <= activeCount) return { target: cap, maxReach: cap, completed: activeCount >= cap, capped: true };
    return { target: next, maxReach: cap, completed: false, capped: next !== nextInSeq(activeCount, seq) };
  }

  function selectWeeksMilestone(activeCount, year, countedStarts, weekStartsOn, refISO) {
    const seq = WEEKS_SEQ;
    const maxReach = maxReachableWeeks(year, countedStarts, weekStartsOn, refISO);
    const total = weeksInYear(year, weekStartsOn).length;
    const cap = Math.min(maxReach, total);
    if (activeCount >= cap) {
      return { target: cap, maxReach: cap, completed: true, capped: true };
    }
    let next = nextInSeq(activeCount, seq);
    if (next == null) return { target: cap, maxReach: cap, completed: true, capped: false };
    if (next > cap) next = cap;
    if (next <= activeCount) return { target: cap, maxReach: cap, completed: false, capped: true };
    return { target: next, maxReach: cap, completed: false, capped: next !== nextInSeq(activeCount, seq) };
  }

  /**
   * Adaptive Training Hours target. Deterministic and stable:
   * - Past/future years use the plain sequence.
   * - Current year with <14 elapsed days or no hours uses the next standard.
   * - Otherwise project year-end hours from weekly pace; keep the standard
   *   when it stays within 125% of the projection, else step down to the
   *   next 5-hour (or 1-hour) mark above current.
   */
  function selectHoursMilestone(currentHours, year, refISO) {
    const seq = HOURS_SEQ;
    const cur = Number(currentHours) || 0;
    let next = nextInSeq(cur, seq);
    const ref = refISO && S().validISODate(refISO) ? refISO : S().todayISO();
    const curYear = S().yearOf(ref);
    if (year !== curYear) {
      if (next == null) return { target: null, maxReach: null, completed: true, adapted: false };
      return { target: next, maxReach: null, completed: false, adapted: false };
    }
    if (next == null) return { target: null, maxReach: null, completed: true, adapted: false };
    const elapsed = S().dayOfYear(ref);
    const total = daysInYearCount(year);
    if (elapsed < 14 || cur <= 0) {
      return { target: next, maxReach: null, completed: false, adapted: false };
    }
    const elapsedWeeks = Math.max(elapsed / 7, 1);
    const remainingWeeks = Math.max((total - elapsed + 1) / 7, 0);
    const pace = cur / elapsedWeeks;
    const estimated = cur + pace * remainingWeeks;
    if (next <= estimated * 1.25) {
      return { target: next, maxReach: null, completed: false, adapted: false, estimated };
    }
    let cand = Math.ceil((cur + 0.001) / 5) * 5;
    if (!(cand > cur)) cand = Math.floor(cur) + 5;
    if (cand >= next) return { target: next, maxReach: null, completed: false, adapted: false, estimated };
    // Even the 5-hour step looks far: fall back to the next whole hour.
    if (cand > estimated * 1.25 + 5) {
      const whole = Math.floor(cur) + 1;
      if (whole > cur && whole < next) {
        return { target: whole, maxReach: null, completed: false, adapted: true, estimated };
      }
    }
    return { target: cand, maxReach: null, completed: false, adapted: true, estimated };
  }

  /** Full annual milestone bundle for one year. */
  function annualMilestones(workouts, year, opts) {
    const o = opts || {};
    const weekStartsOn = o.weekStartsOn || "monday";
    const refISO = o.refISO || S().todayISO();
    const rests = o.rests || o.restDaySet || null;
    const daySet = activeDaySet(workouts, year, rests);
    const hrs = trainingHours(workouts, year);
    const wmap = activeWeekMapForYear(workouts, year, weekStartsOn, rests);
    const daySel = selectDaysMilestone(daySet.size, year, daySet, refISO);
    const hourSel = selectHoursMilestone(hrs.hours, year, refISO);
    const weekSel = selectWeeksMilestone(wmap.size, year, Array.from(wmap.keys()), weekStartsOn, refISO);
    return {
      year,
      days: Object.assign({ current: daySet.size }, daySel, progressFor(daySet.size, daySel.target)),
      hours: Object.assign({ current: hrs.hours, minutes: hrs.minutes }, hourSel, progressFor(hrs.hours, hourSel.target)),
      weeks: Object.assign({ current: wmap.size }, weekSel, progressFor(wmap.size, weekSel.target))
    };
  }

  window.Focus = window.Focus || {};
  window.Focus.Insights = {
    DAYS_SEQ, HOURS_SEQ, WEEKS_SEQ,
    personalRecords, activeDaySet, trainingHours, activeWeekMapForYear,
    avgSessionDuration, consistencyRate,
    weeksInYear, weekStartOf, weekEndOf, daysInYearCount,
    maxReachableDays, maxReachableWeeks,
    nextInSeq, progressFor,
    selectDaysMilestone, selectHoursMilestone, selectWeeksMilestone,
    annualMilestones
  };
})();
