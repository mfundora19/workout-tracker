/* =========================================================================
 * Focus.Avatars — centralized avatar registry
 * -------------------------------------------------------------------------
 * Single source of truth for the ten built-in profile avatars. Each avatar
 * is a standalone local SVG illustration under app/icons/avatars/; profiles
 * store only the stable avatar id (for example "avatar-01-dumbbell").
 *
 * Legacy ids from earlier builds ("dumbbell", "shoe", "trophy", ...) map to
 * the new ids through `canonical()`. Unknown or retired ids are never written
 * back to storage: `resolveMap()` gives each profile a safe, unique display
 * avatar without modifying its saved record.
 * ========================================================================= */
(function (Focus) {
  "use strict";

  var BASE = "app/icons/avatars/";
  var LIST = [
    { id: "avatar-01-dumbbell", file: "avatar-01-dumbbell.svg", labelKey: "profiles.avatar.dumbbell", legacy: ["dumbbell"] },
    { id: "avatar-02-trophy", file: "avatar-02-trophy.svg", labelKey: "profiles.avatar.trophy", legacy: ["trophy"] },
    { id: "avatar-03-running", file: "avatar-03-running.svg", labelKey: "profiles.avatar.running", legacy: ["shoe"] },
    { id: "avatar-04-barbell", file: "avatar-04-barbell.svg", labelKey: "profiles.avatar.barbell", legacy: ["barbell"] },
    { id: "avatar-05-kettlebell", file: "avatar-05-kettlebell.svg", labelKey: "profiles.avatar.kettlebell", legacy: ["kettlebell"] },
    { id: "avatar-06-squat", file: "avatar-06-squat.svg", labelKey: "profiles.avatar.squat", legacy: [] },
    { id: "avatar-07-pushup", file: "avatar-07-pushup.svg", labelKey: "profiles.avatar.pushup", legacy: [] },
    { id: "avatar-08-stopwatch", file: "avatar-08-stopwatch.svg", labelKey: "profiles.avatar.stopwatch", legacy: ["stopwatch"] },
    { id: "avatar-09-shaker", file: "avatar-09-shaker.svg", labelKey: "profiles.avatar.shaker", legacy: [] },
    { id: "avatar-10-weight-plate", file: "avatar-10-weight-plate.svg", labelKey: "profiles.avatar.weightPlate", legacy: [] }
  ];

  var IDS = LIST.map(function (a) { return a.id; });
  var LEGACY = {};
  LIST.forEach(function (a) {
    a.legacy.forEach(function (old) { LEGACY[old] = a.id; });
  });

  function byId(id) {
    for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i];
    return null;
  }

  /** Canonical stable id for a stored value (current id or legacy alias).
   *  Returns "" when the value does not match any built-in avatar. */
  function canonical(id) {
    if (typeof id !== "string" || !id) return "";
    if (IDS.indexOf(id) >= 0) return id;
    return LEGACY[id] || "";
  }

  function valid(id) { return canonical(id) !== ""; }

  /** Local SVG path for a valid avatar id; falls back to the first avatar. */
  function file(id, base) {
    var entry = byId(canonical(id)) || LIST[0];
    return (base == null ? BASE : base) + entry.file;
  }

  function labelKey(id) {
    var entry = byId(canonical(id)) || LIST[0];
    return entry.labelKey;
  }

  /** Display avatar for every profile in order. Valid saved avatars keep
   *  their selection; legacy aliases map to the new id; invalid ids get the
   *  first free avatar. Earlier profiles win, so displayed avatars stay
   *  unique even with legacy data. Never writes to storage. */
  function resolveMap(profiles) {
    var used = {};
    return (profiles || []).map(function (p) {
      var id = canonical(p && p.avatar);
      if (!id || used[id]) {
        id = "";
        for (var i = 0; i < IDS.length; i++) {
          if (!used[IDS[i]]) { id = IDS[i]; break; }
        }
        if (!id) id = IDS[0];
      }
      used[id] = true;
      return id;
    });
  }

  /** Display avatar for one profile (by id when present in `profiles`). */
  function resolve(avatar, profiles, profileId) {
    var list = profiles || [];
    if (profileId) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === profileId) return resolveMap(list)[i];
      }
    }
    return canonical(avatar) || IDS[0];
  }

  var Avatars = {
    BASE: BASE,
    LIST: LIST,
    IDS: IDS,
    AVATARS: IDS,
    LEGACY: LEGACY,
    byId: byId,
    canonical: canonical,
    valid: valid,
    file: file,
    labelKey: labelKey,
    resolveMap: resolveMap,
    resolve: resolve
  };

  window.Focus = window.Focus || {};
  window.Focus.Avatars = Avatars;
})(window.Focus);
