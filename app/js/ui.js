/* =========================================================================
 * Focus.UI — compatibility manifest (was: the monolithic rendering layer)
 * -------------------------------------------------------------------------
 * Every view and shared helper now lives in app/js/ui/ as a classic script
 * that extends Focus.UI in place. This file loads last: it re-checks that
 * the core namespace exists and re-exports the handful of core helpers the
 * historic `window.Focus.UI = {...}` object used to carry, so old callers
 * (and the smoke suite) keep working unchanged.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui.js.");
  // Core foundation (owned by ui/core.js).
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const el = Focus.UI.el;
  const ICONS = Focus.UI.ICONS;
  const icon = Focus.UI.icon;
  const TYPE_STYLES = Focus.UI.TYPE_STYLES;
  const typeStyle = Focus.UI.typeStyle;
  const fmtTypePct = Focus.UI.fmtTypePct;
  const existingTypes = Focus.UI.existingTypes;
  const existingMeasTypes = Focus.UI.existingMeasTypes;
  const cssColor = Focus.UI.cssColor;
  // Shared popover (owned by ui/views/tools.js).
  const openInfoPop = Focus.UI.openInfoPop;

  /* Moved to ui/core.js: state, helpers, icons, color themes. */
  /* Moved to ui/shared/components.js: number steppers. */
  /* Moved to ui/shared/dialogs.js: modal, toast, confirm, backup banner. */
  /* Moved to ui/shared/forms.js: workout + measurement forms. */
  /* Moved to ui/views/dashboard.js: dashboard view. */
  /* Moved to ui/views/calendar.js: calendar view. */
  /* Moved to ui/views/tools.js: tools view + info popovers. */
  /* Moved to ui/views/settings.js: settings view. */
  /* Moved to ui/views/progress.js: body progress view. */
  /* Moved to ui/views/analytics.js: analytics view. */
  /* Moved to ui/views/data.js: data view. */

  /* ---------------- public ---------------- */

  window.Focus = window.Focus || {};
  Object.assign(window.Focus.UI, {
    state, TYPE_STYLES, typeStyle, fmtTypePct, existingTypes, existingMeasTypes,
    esc, el, icon, ICONS,
    openInfoPop,
    cssColor
  });
})(window.Focus);
