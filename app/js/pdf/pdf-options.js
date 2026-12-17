/* =========================================================================
 * Focus.PdfOptions — single definition of PDF export options and filenames.
 * ========================================================================= */
(function () {
  "use strict";
  const DEFAULTS = {
    year: null,
    compareYear: null,
    includeWorkoutLog: false,
    debug: false
  };

  function validYear(v) {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1900 && n <= 3000 ? n : null;
  }

  function normalize(opts) {
    const o = opts || {};
    const today = window.Focus && window.Focus.Stats ? window.Focus.Stats.todayISO() : new Date().toISOString().slice(0, 10);
    const currentYear = Number(today.slice(0, 4));
    const year = validYear(o.year) || currentYear;
    let compareYear = o.compareYear == null || o.compareYear === "" ? null : validYear(o.compareYear);
    if (compareYear === year) compareYear = null;
    return {
      year,
      compareYear,
      includeWorkoutLog: o.includeWorkoutLog === true || o.includeWorkoutLog === "true" || o.includeWorkoutLog === 1,
      debug: o.debug === true || o.debug === "true"
    };
  }

  function filename(opts) {
    const o = normalize(opts);
    return "Focus-Annual-Report-" + o.year + (o.compareYear ? "-vs-" + o.compareYear : "") + ".pdf";
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfOptions = {
    DEFAULTS,
    normalize,
    filename
  };
})();
