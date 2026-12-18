/* =========================================================================
 * Focus.MyWorkouts — date utilities (pure, DOM-free)
 * -------------------------------------------------------------------------
 * Local calendar dates only (YYYY-MM-DD), no UTC conversion. Week identity
 * follows the app's weekStartsOn setting (Monday default, Sunday alternate),
 * reusing the same convention as the Recovery engine.
 * ========================================================================= */
(function () {
  "use strict";

  function parse(iso) {
    const p = String(iso).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function toISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }

  function todayISO() { return toISO(new Date()); }

  function addDays(iso, n) {
    const d = parse(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }

  function daysInMonth(year, month) { return new Date(year, month, 0).getDate(); }

  function validISO(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return false;
    return toISO(parse(iso)) === iso;
  }

  /* 0 = Sunday … 6 = Saturday (getDay), mapped to the configured start. */
  function weekStartIndex(weekStartsOn) {
    return weekStartsOn === "sunday" || weekStartsOn === 0 ? 0 : 1;
  }

  function weekStartOffset(iso, weekStartsOn) {
    return (parse(iso).getDay() - weekStartIndex(weekStartsOn) + 7) % 7;
  }

  function weekStartOf(iso, weekStartsOn) {
    return addDays(iso, -weekStartOffset(iso, weekStartsOn));
  }

  /** Week identifier = ISO date of the week's first day. */
  function weekIdOf(iso, weekStartsOn) {
    return weekStartOf(iso, weekStartsOn);
  }

  function currentWeekId(weekStartsOn, today) {
    const t = validISO(today) ? today : todayISO();
    return weekIdOf(t, weekStartsOn);
  }

  function weekRangeOf(weekId) {
    return { start: weekId, end: addDays(weekId, 6) };
  }

  function isSameWeek(a, b, weekStartsOn) {
    if (!validISO(a) || !validISO(b)) return false;
    return weekIdOf(a, weekStartsOn) === weekIdOf(b, weekStartsOn);
  }

  /** Monday-first day index (0 = Monday … 6 = Sunday) for a date. */
  function mondayIndexOf(iso) {
    return (parse(iso).getDay() + 6) % 7;
  }

  var EN_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var EN_DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  function activeI18n() {
    if (typeof window !== "undefined" && window.Focus && window.Focus.I18n) return window.Focus.I18n;
    if (typeof globalThis !== "undefined" && globalThis.Focus && globalThis.Focus.I18n) return globalThis.Focus.I18n;
    return null;
  }
  /** Localized full weekday name for Monday-first index (0 = Monday). */
  function dayName(dayIndex) {
    var idx = Number(dayIndex);
    if (!(idx >= 0 && idx <= 6)) return "";
    var i = activeI18n();
    if (i && typeof i.weekdayLong === "function") {
      var label = i.weekdayLong((idx + 1) % 7);
      if (label) return label;
    }
    return EN_DAY_NAMES[idx];
  }
  /** Localized short weekday label for Monday-first index (0 = Monday). */
  function dayShort(dayIndex) {
    var idx = Number(dayIndex);
    if (!(idx >= 0 && idx <= 6)) return "";
    var i = activeI18n();
    if (i && typeof i.weekdayShort === "function") {
      var label = i.weekdayShort((idx + 1) % 7);
      if (label) return label;
    }
    return EN_DAY_SHORT[idx];
  }
  function allDayNames(short) {
    var out = [];
    for (var d = 0; d < 7; d++) out.push(short ? dayShort(d) : dayName(d));
    return out;
  }

  /** Monday-first index of "today" in local time. */
  function todayDayIndex() {
    return mondayIndexOf(todayISO());
  }

  /** ISO date of a Monday-first day index (0 = Monday … 6 = Sunday)
   *  in the week that contains `today` (local date, default today). */
  function dayDateISO(dayIndex, today) {
    const t = validISO(today) ? today : todayISO();
    const idx = Number(dayIndex);
    if (!(idx >= 0 && idx <= 6)) return null;
    return addDays(t, idx - mondayIndexOf(t));
  }

  var api = {
    parse: parse, toISO: toISO, todayISO: todayISO, addDays: addDays,
    validISO: validISO, daysInMonth: daysInMonth,
    weekStartIndex: weekStartIndex, weekStartOffset: weekStartOffset,
    weekStartOf: weekStartOf, weekIdOf: weekIdOf, currentWeekId: currentWeekId,
    weekRangeOf: weekRangeOf, isSameWeek: isSameWeek,
    mondayIndexOf: mondayIndexOf, todayDayIndex: todayDayIndex,
    dayDateISO: dayDateISO,
    dayName: dayName, dayShort: dayShort
  };
  // Localized at access time so the seven day labels follow the active language.
  Object.defineProperty(api, "DAY_NAMES", { enumerable: true, get: function () { return allDayNames(false); } });
  Object.defineProperty(api, "DAY_SHORT", { enumerable: true, get: function () { return allDayNames(true); } });

  window.Focus = window.Focus || {};
  window.Focus.MyWorkoutsDates = api;
  // Node/Bun test access (classic scripts also run under the smoke runner).
  if (typeof globalThis !== "undefined") globalThis.FocusMyWorkoutsDates = api;
})();
