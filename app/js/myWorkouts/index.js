/* =========================================================================
 * Focus.MyWorkouts — module manifest (loaded last of the feature folder)
 * -------------------------------------------------------------------------
 * The feature modules above extend the shared namespace in place; this file
 * only verifies that every layer is present so a missing <script> tag fails
 * loudly at boot instead of halfway through a render.
 * ========================================================================= */
(function () {
  "use strict";
  var missing = [];
  if (!window.Focus.MyWorkoutsDates) missing.push("dateUtils.js");
  if (!window.Focus.MyWorkoutsValidation) missing.push("validation.js");
  if (!window.Focus.MyWorkoutsModels) missing.push("models.js");
  if (!window.Focus.MyWorkouts) missing.push("service.js");
  if (!window.Focus.Store) missing.push("store.js (must load before the service)");
  if (missing.length) throw new Error("Focus.MyWorkouts missing modules: " + missing.join(", "));
})();
