/* =========================================================================
 * Focus.Recovery — Weekly Recovery System engine
 * -------------------------------------------------------------------------
 * Centralized, pure, DOM-free source of truth for daily classification
 * (WORKOUT / REST / MISSED / PENDING), weekly Rest allowance, historical
 * policy lookup and Missed Days Streak.
 *
 * Rules (see app/docs/RECOVERY-SYSTEM.md):
 * - One canonical daily state per local calendar date (YYYY-MM-DD).
 * - REST is a separate daily activity state, never a workout type.
 * - Only a WORKOUT resets an active Missed Days Streak. REST never clears
 *   it, and REST is blocked while a streak is active.
 * - New weeks/months/years never reset the streak.
 * - Dates before activation are outside tracking (PRE), future dates are
 *   never MISSED, today without a record is PENDING.
 * - Local calendar dates only; no UTC conversion.
 * ========================================================================= */
(function () {
  "use strict";

  var I = function () { return typeof window !== "undefined" && window.Focus && window.Focus.I18n || null; };
  function tr(key, params, fallback) {
    var i = I();
    if (i && typeof i.t === "function") {
      var out = i.t(key, params);
      if (out !== key) return out;
    }
    return fallback != null ? fallback : key;
  }
  var EN_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function weekdayLongName(dayIndex) {
    return tr("domain2.weekday.long." + dayIndex, null, EN_WEEKDAYS[dayIndex]);
  }

  var DEFAULT_ALLOWED = 3;
  var MIN_ALLOWED = 0;
  var MAX_ALLOWED = 6;
  var SCHEMA_VERSION = 1;

  /* ---------------- local date helpers (mirror Stats, no dependency) ---------------- */

  function parse(iso) {
    var p = String(iso).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function toISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(iso, n) {
    var d = parse(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function todayISO() { return toISO(new Date()); }

  function daysInMonth(year, month) { return new Date(year, month, 0).getDate(); }

  function validISO(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    var y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return false;
    return toISO(parse(iso)) === iso;
  }

  /* ---------------- week helpers (Monday default, Sunday alternate) ---------------- */

  function weekStartIndex(weekStartsOn) {
    return weekStartsOn === "sunday" || weekStartsOn === 0 ? 0 : 1;
  }
  function weekStartOffset(iso, weekStartsOn) {
    return (parse(iso).getDay() - weekStartIndex(weekStartsOn) + 7) % 7;
  }
  function weekStartOf(iso, weekStartsOn) {
    return addDays(iso, -weekStartOffset(iso, weekStartsOn));
  }
  /** Week identifier = ISO date of the week's first day (respects setting). */
  function weekIdOf(iso, weekStartsOn) {
    return weekStartOf(iso, weekStartsOn);
  }
  function weekRangeOf(weekId) {
    return { start: weekId, end: addDays(weekId, 6) };
  }

  /* ---------------- policy / settings ---------------- */

  function sanitizeAllowed(v) {
    if (v == null || v === "") return null;
    var n = Number(v);
    if (!isFinite(n)) return null;
    n = Math.floor(n);
    if (n < MIN_ALLOWED || n > MAX_ALLOWED) return null;
    return n;
  }
  function clampAllowed(v) {
    var n = sanitizeAllowed(v);
    return n == null ? DEFAULT_ALLOWED : n;
  }

  function defaultRecovery(today, weekStartsOn) {
    var t = validISO(today) ? today : todayISO();
    return {
      enabled: true,
      activationDate: t,
      allowedPerWeek: DEFAULT_ALLOWED,
      history: [{ weekId: weekIdOf(t, weekStartsOn || "monday"), limit: DEFAULT_ALLOWED, changedAt: new Date().toISOString() }],
      version: SCHEMA_VERSION
    };
  }

  /** Normalize a stored recovery object (migration-safe, never throws). */
  function normalizeRecovery(raw, weekStartsOn, today) {
    var t = validISO(raw && raw.activationDate) ? raw.activationDate : (validISO(today) ? today : todayISO());
    var allowed = raw && raw.allowedPerWeek != null ? clampAllowed(raw.allowedPerWeek) : DEFAULT_ALLOWED;
    var hist = Array.isArray(raw && raw.history) ? raw.history.filter(function (h) {
      return h && validISO(h.weekId) && sanitizeAllowed(h.limit) != null;
    }).map(function (h) {
      return { weekId: h.weekId, limit: sanitizeAllowed(h.limit), changedAt: h.changedAt || null };
    }).sort(function (a, b) { return a.weekId < b.weekId ? -1 : a.weekId > b.weekId ? 1 : 0; }) : [];
    if (!hist.length) {
      hist = [{ weekId: weekIdOf(t, weekStartsOn || "monday"), limit: allowed, changedAt: new Date().toISOString() }];
    }
    return {
      enabled: raw && raw.enabled === false ? false : true,
      activationDate: t,
      allowedPerWeek: allowed,
      history: hist,
      version: SCHEMA_VERSION
    };
  }

  /** Limit that applies to the week containing `iso` (historical lookup). */
  function getPolicyForWeek(iso, recovery, weekStartsOn) {
    var rec = normalizeRecovery(recovery, weekStartsOn);
    var wid = weekIdOf(iso, weekStartsOn);
    var limit = rec.allowedPerWeek;
    // History entries take effect from their weekId onward.
    for (var i = 0; i < rec.history.length; i++) {
      if (rec.history[i].weekId <= wid) limit = rec.history[i].limit;
      else break;
    }
    return limit;
  }

  /* ---------------- daily classification ---------------- */

  /**
   * Classify one date.
   * Returns one of: PRE | FUTURE | PENDING | WORKOUT | REST | MISSED.
   * ctx: { workoutSet:Set, restSet:Set, activationDate, today }
   */
  function classifyDay(iso, ctx) {
    var c = ctx || {};
    if (!validISO(iso)) return "INVALID";
    var activation = c.activationDate;
    var today = validISO(c.today) ? c.today : todayISO();
    if (validISO(activation) && iso < activation) return "PRE";
    if (iso > today) return "FUTURE";
    var hasW = c.workoutSet ? c.workoutSet.has(iso) : false;
    var hasR = c.restSet ? c.restSet.has(iso) : false;
    if (hasW) return "WORKOUT";
    if (hasR) return "REST";
    if (iso === today) return "PENDING";
    return "MISSED";
  }

  /** Missed streak state scanning activation..dayBefore (inclusive). */
  function missedStreakUntil(dayBeforeISO, ctx) {
    var c = ctx || {};
    var activation = c.activationDate;
    if (!validISO(activation) || !validISO(dayBeforeISO)) return { streak: 0, lastWorkout: null };
    if (dayBeforeISO < activation) return { streak: 0, lastWorkout: null };
    var streak = 0, lastWorkout = null;
    for (var d = activation; d <= dayBeforeISO; d = addDays(d, 1)) {
      var hasW = c.workoutSet ? c.workoutSet.has(d) : false;
      var hasR = c.restSet ? c.restSet.has(d) : false;
      if (hasW) { streak = 0; lastWorkout = d; }
      else if (hasR) { /* REST neither increments nor clears */ }
      else {
        // Completed past day without record, or today handled by caller.
        // Only count completed days (caller passes yesterday or earlier).
        streak += 1;
      }
    }
    return { streak: streak, lastWorkout: lastWorkout };
  }

  /**
   * Current Missed Days Streak: uninterrupted MISSED run after the most
   * recent WORKOUT, over completed eligible dates (activation..yesterday).
   * REST days neither increment nor clear. Week/month/year boundaries never
   * reset. Today is never counted.
   */
  function computeMissedStreak(ctx) {
    var c = ctx || {};
    var today = validISO(c.today) ? c.today : todayISO();
    var activation = c.activationDate;
    if (!validISO(activation)) return { streak: 0, lastWorkout: null };
    var yesterday = addDays(today, -1);
    if (yesterday < activation) return { streak: 0, lastWorkout: null };
    return missedStreakUntil(yesterday, c);
  }

  function getWeeklyRestUsed(restSet, weekId, weekStartsOn) {
    var range = weekRangeOf(weekId);
    var n = 0;
    if (!restSet) return 0;
    restSet.forEach(function (iso) {
      if (iso >= range.start && iso <= range.end) n++;
    });
    return n;
  }

  function getRemaining(limit, used) {
    return Math.max(0, limit - used);
  }

  /**
   * Validate a REST registration. ctx:
   * { workoutSet, restSet, activationDate, today, weekStartsOn, recovery,
   *   allowConvert (bool: target has workout but user confirms conversion) }
   * Returns { ok, code, message, limit, used, remaining }.
   * Codes: OK_REST_ALLOWED, BEFORE_ACTIVATION, FUTURE_DATE, INVALID_DATE,
   *   REST_ALREADY_EXISTS, WORKOUT_ALREADY_EXISTS, WEEKLY_LIMIT_REACHED,
   *   MISSED_STREAK_ACTIVE.
   */
  function canRegisterRest(iso, ctx) {
    var c = ctx || {};
    var today = validISO(c.today) ? c.today : todayISO();
    var activation = c.activationDate;
    var weekStartsOn = c.weekStartsOn || "monday";
    if (!validISO(iso)) return { ok: false, code: "INVALID_DATE", message: tr("domain2.recovery.invalidDate", null, "Pick a valid date.") };
    if (validISO(activation) && iso < activation) {
      return { ok: false, code: "BEFORE_ACTIVATION", message: tr("domain2.recovery.beforeActivation", null, "Dates before recovery tracking began cannot be Rest Days.") };
    }
    if (iso > today) return { ok: false, code: "FUTURE_DATE", message: tr("domain2.recovery.futureDate", null, "Future dates cannot be Rest Days.") };
    if (c.restSet && c.restSet.has(iso)) {
      return { ok: false, code: "REST_ALREADY_EXISTS", message: tr("domain2.recovery.restExists", null, "This date is already a Rest Day.") };
    }
    if (c.workoutSet && c.workoutSet.has(iso) && !c.allowConvert) {
      return { ok: false, code: "WORKOUT_ALREADY_EXISTS", message: tr("domain2.recovery.workoutExists", null, "This date already has a workout. Confirm conversion to replace it with a Rest Day.") };
    }
    var limit = getPolicyForWeek(iso, c.recovery, weekStartsOn);
    var wid = weekIdOf(iso, weekStartsOn);
    var used = getWeeklyRestUsed(c.restSet, wid, weekStartsOn);
    // Missed-streak rule first: it always outranks the quota, so a blocked
    // date explains the streak rather than hiding it behind a limit message.
    // Any MISSED after the latest WORKOUT and before iso blocks REST.
    var dayBefore = addDays(iso, -1);
    var st = missedStreakUntil(dayBefore, { workoutSet: c.workoutSet, restSet: c.restSet, activationDate: activation });
    if (st.streak > 0) {
      return { ok: false, code: "MISSED_STREAK_ACTIVE", message: tr("domain2.recovery.missedStreak", null, "You have an ongoing Missed Days Streak. Log a workout first to reset your streak before registering another Rest Day."), limit: limit, used: used, remaining: getRemaining(limit, used) };
    }
    // When converting a workout date that is not yet REST, `used` is current
    // usage; a same-date REST does not exist so no adjustment needed.
    if (used >= limit) {
      var limitMsg = tr("domain2.recovery.weeklyLimit", { count: limit, limit: limit }, "You have already used your " + limit + " permitted Rest Day" + (limit === 1 ? "" : "s") + " this week.");
      return { ok: false, code: "WEEKLY_LIMIT_REACHED", message: limitMsg, limit: limit, used: used, remaining: 0 };
    }
    return { ok: true, code: "REST_ALLOWED", message: tr("domain2.recovery.restAllowed", null, "Rest Day allowed."), limit: limit, used: used, remaining: getRemaining(limit, used) - 1 };
  }

  /**
   * Simulate deleting a workout date: returns affected later REST validity.
   * Returns { ok:true } when safe, or { ok:false, code, affected:[iso...] }
   * when later REST records would become invalid (caller must confirm).
   */
  function impactOfWorkoutRemoval(dateISO, ctx) {
    var c = ctx || {};
    if (!c.workoutSet || !c.workoutSet.has(dateISO)) return { ok: true, affected: [] };
    var next = new Set(c.workoutSet);
    next.delete(dateISO);
    // REST dates after removal that would now sit inside a missed run.
    var affected = [];
    var restArr = c.restSet ? Array.from(c.restSet).sort() : [];
    for (var i = 0; i < restArr.length; i++) {
      var r = restArr[i];
      if (r <= dateISO) continue;
      var before = addDays(r, -1);
      var st = missedStreakUntil(before, { workoutSet: next, restSet: c.restSet, activationDate: c.activationDate });
      // Recompute as if this rest were absent is complex; approximate: if the
      // streak before r is >0 even ignoring r itself, r would be invalid.
      // Build a rest set without r for the check.
      var without = new Set(c.restSet);
      without.delete(r);
      if (missedStreakUntil(before, { workoutSet: next, restSet: without, activationDate: c.activationDate }).streak > 0) affected.push(r);
    }
    if (affected.length) {
      return { ok: false, code: "LATER_REST_INVALID", message: tr("domain2.recovery.invalidateRest", { dates: affected.join(", ") }, "Removing this workout would invalidate Rest Day(s) on " + affected.join(", ") + "."), affected: affected };
    }
    return { ok: true, affected: [] };
  }

  /* ---------------- aggregates ---------------- */

  function eachDay(fromISO, toISO) {
    var out = [];
    if (!validISO(fromISO) || !validISO(toISO) || toISO < fromISO) return out;
    for (var d = fromISO; d <= toISO; d = addDays(d, 1)) out.push(d);
    return out;
  }

  /** Year totals: valid REST dates + completed MISSED dates in tracking period. */
  function yearRecoveryStats(year, ctx) {
    var c = ctx || {};
    var today = validISO(c.today) ? c.today : todayISO();
    var activation = c.activationDate;
    var yesterday = addDays(today, -1);
    var start = year + "-01-01", end = year + "-12-31";
    if (validISO(activation) && end < activation) return { restDays: 0, missedDays: 0, eligibleDays: 0 };
    if (validISO(activation) && start < activation) start = activation;
    if (end > yesterday) end = yesterday;
    if (end < start) return { restDays: 0, missedDays: 0, eligibleDays: 0 };
    var restDays = 0, missedDays = 0;
    eachDay(start, end).forEach(function (d) {
      var s = classifyDay(d, c);
      if (s === "REST") restDays++;
      else if (s === "MISSED") missedDays++;
    });
    return { restDays: restDays, missedDays: missedDays, eligibleDays: restDays + missedDays + countWorkoutsIn(year, c) };
  }

  function countWorkoutsIn(year, ctx) {
    var n = 0;
    if (!ctx.workoutSet) return 0;
    ctx.workoutSet.forEach(function (d) {
      if (d.slice(0, 4) === String(year)) n++;
    });
    return n;
  }

  /**
   * Weekday breakdown for analytics: per weekday (Mon..Sun in configured
   * order) counts of WORKOUT / REST / MISSED + eligible denominator.
   * Counts unique calendar dates once. Excludes PRE / FUTURE / PENDING, so a
   * pending today stays out until it has a workout or a stored rest.
   */
  function weekdayBreakdown(year, ctx, weekStartsOn) {
    var c = ctx || {};
    var today = validISO(c.today) ? c.today : todayISO();
    var activation = c.activationDate;
    var start = year + "-01-01", end = year + "-12-31";
    if (validISO(activation) && end < activation) return emptyBreakdown(weekStartsOn);
    if (validISO(activation) && start < activation) start = activation;
    // Today counts once it is already WORKOUT or REST. A pending or future
    // today is ignored by the WORKOUT/REST/MISSED filter below.
    if (end > today) end = today;
    var order = weekOrder(weekStartsOn);
    var names = EN_WEEKDAYS.map(function (_, dow) { return weekdayLongName(dow); });
    var per = {};
    order.forEach(function (dow) {
      per[dow] = { workout: 0, rest: 0, missed: 0, eligible: 0, name: names[dow] };
    });
    if (end < start) return { days: order.map(function (d) { return names[d]; }), per: per, order: order };
    eachDay(start, end).forEach(function (d) {
      var s = classifyDay(d, c);
      if (s !== "WORKOUT" && s !== "REST" && s !== "MISSED") return;
      var dow = parse(d).getDay();
      per[dow].eligible++;
      if (s === "WORKOUT") per[dow].workout++;
      else if (s === "REST") per[dow].rest++;
      else per[dow].missed++;
    });
    return { days: order.map(function (d) { return names[d]; }), per: per, order: order };
  }

  function weekOrder(weekStartsOn) {
    var start = weekStartIndex(weekStartsOn);
    var out = [];
    for (var i = 0; i < 7; i++) out.push((start + i) % 7);
    return out;
  }

  function emptyBreakdown(weekStartsOn) {
    var order = weekOrder(weekStartsOn);
    var names = EN_WEEKDAYS.map(function (_, dow) { return weekdayLongName(dow); });
    var per = {};
    order.forEach(function (dow) {
      per[dow] = { workout: 0, rest: 0, missed: 0, eligible: 0, name: names[dow] };
    });
    return { days: order.map(function (d) { return names[d]; }), per: per, order: order };
  }

  /**
   * Consistent weeks for a year: weeks with >=1 WORKOUT or valid REST.
   * Only elapsed weeks (start <= ref) and weeks touching the year and not
   * entirely before activation count.
   */
  function consistentWeeks(workouts, restSet, year, opts) {
    var o = opts || {};
    var weekStartsOn = o.weekStartsOn || "monday";
    var ref = validISO(o.refISO) ? o.refISO : todayISO();
    var activation = validISO(o.activationDate) ? o.activationDate : null;
    var y = Number(year);
    if (!isFinite(y)) return null;
    // Tracking has not started yet: no elapsed weeks are eligible.
    if (activation && activation > ref) return null;
    var buckets = weeksInYear(y, weekStartsOn);
    var wmap = new Set();
    function addActivity(iso) {
      if (!validISO(iso)) return;
      if (Number(iso.slice(0, 4)) !== y) return;
      if (iso > ref) return;
      if (activation && iso < activation) return;
      wmap.add(weekStartOf(iso, weekStartsOn));
    }
    (workouts || []).forEach(function (w) {
      if (w && typeof w.date === "string") addActivity(w.date);
    });
    if (restSet) restSet.forEach(addActivity);
    var elapsed = 0, active = 0;
    buckets.forEach(function (b) {
      if (b.start > ref) return;
      if (activation && b.end < activation) return;
      elapsed++;
      if (wmap.has(b.start)) active++;
    });
    if (!elapsed) return null;
    return { activeWeeks: active, elapsedWeeks: elapsed, pct: Math.round((active / elapsed) * 100) };
  }

  function weeksInYear(year, weekStartsOn) {
    var jan1 = year + "-01-01", dec31 = year + "-12-31";
    var start = weekStartOf(jan1, weekStartsOn);
    var out = [], guard = 0;
    while (start <= dec31 && guard < 60) {
      out.push({ start: start, end: addDays(start, 6) });
      start = addDays(start, 7);
      guard++;
    }
    return out;
  }

  window.Focus = window.Focus || {};
  window.Focus.Recovery = {
    DEFAULT_ALLOWED: DEFAULT_ALLOWED, MIN_ALLOWED: MIN_ALLOWED, MAX_ALLOWED: MAX_ALLOWED,
    SCHEMA_VERSION: SCHEMA_VERSION,
    parse: parse, toISO: toISO, addDays: addDays, todayISO: todayISO, validISO: validISO,
    weekStartIndex: weekStartIndex, weekStartOffset: weekStartOffset, weekStartOf: weekStartOf,
    weekIdOf: weekIdOf, weekRangeOf: weekRangeOf,
    sanitizeAllowed: sanitizeAllowed, clampAllowed: clampAllowed,
    defaultRecovery: defaultRecovery, normalizeRecovery: normalizeRecovery,
    getPolicyForWeek: getPolicyForWeek,
    classifyDay: classifyDay, missedStreakUntil: missedStreakUntil, computeMissedStreak: computeMissedStreak,
    getWeeklyRestUsed: getWeeklyRestUsed, getRemaining: getRemaining,
    canRegisterRest: canRegisterRest, impactOfWorkoutRemoval: impactOfWorkoutRemoval,
    yearRecoveryStats: yearRecoveryStats, weekdayBreakdown: weekdayBreakdown,
    consistentWeeks: consistentWeeks, weeksInYear: weeksInYear
  };
})();
