/* =========================================================================
 * Focus.Profiles — local multi-profile rules
 * -------------------------------------------------------------------------
 * Up to 5 local profiles share one Focus installation. A profile is a local
 * identity (name + avatar), not an account: there are no passwords, no login
 * and no backend. All data isolation is enforced by Focus.Store, which reads
 * and writes only the active profile's records.
 *
 * This module owns the business rules: creation limit, required name and
 * avatar, first-profile migration, switching, editing and safe deletion.
 * ========================================================================= */
(function (Focus) {
  "use strict";

  var MAX_PROFILES = 5;
  /* Stable avatar ids come from the centralized registry (app/js/avatars.js).
   * Each profile picks a unique avatar (5 profiles max, 10 avatars). */
  var FALLBACK_AVATARS = [
    "avatar-01-dumbbell", "avatar-02-trophy", "avatar-03-running", "avatar-04-barbell", "avatar-05-kettlebell",
    "avatar-06-squat", "avatar-07-pushup", "avatar-08-stopwatch", "avatar-09-shaker", "avatar-10-weight-plate"
  ];
  function A() { return (typeof window !== "undefined" && window.Focus && window.Focus.Avatars) || null; }
  var AVATARS = ((A() && A().IDS) ? A().IDS : FALLBACK_AVATARS).slice();
  /** Canonical stored id for a current or legacy avatar id. "" when invalid. */
  function canonicalAvatar(id) {
    var a = A();
    if (a) return a.canonical(id);
    return FALLBACK_AVATARS.indexOf(id) >= 0 ? id : "";
  }
  var DELETE_WORD = "eliminar";
  var VALID_VIEWS = ["dashboard", "progress", "calendar", "analytics", "myworkouts", "tools", "data", "settings"];
  var NAME_MAX = 40;

  function S() { return Focus.Store; }
  function I18n() { return (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null; }
  function tr(key, params, fallback) {
    var i = I18n();
    if (!i || typeof i.t !== "function") return fallback;
    var value = i.t(key, params);
    return value === key ? fallback : value;
  }

  function list() {
    var s = S();
    return (s && s.profiles) ? s.profiles : [];
  }
  function getActive() {
    var s = S();
    return (s && typeof s.getActiveProfile === "function") ? s.getActiveProfile() : null;
  }
  function getById(id) {
    return list().find(function (p) { return p.id === id; }) || null;
  }
  function count() { return list().length; }
  function canCreate() { return count() < MAX_PROFILES; }
  function validAvatar(id) { return canonicalAvatar(id) !== ""; }
  function isValidView(name) { return VALID_VIEWS.indexOf(name) >= 0; }

  /** True when another profile (not `exceptProfileId`) already uses `avatar`.
   *  Legacy ids are compared through their canonical avatar so old records
   *  keep protecting the same avatar after the registry migration. */
  function avatarTaken(avatar, exceptProfileId) {
    var want = canonicalAvatar(avatar);
    if (!want) return false;
    return list().some(function (p) {
      return p && p.id !== exceptProfileId && canonicalAvatar(p.avatar) === want;
    });
  }
  /** Avatars still free to pick. A profile being edited keeps its own avatar;
   *  avatars taken by other profiles are hidden from the picker. */
  function availableAvatars(exceptProfileId) {
    return AVATARS.filter(function (a) { return !avatarTaken(a, exceptProfileId); });
  }

  function cleanName(raw) {
    return String(raw == null ? "" : raw).trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
  }

  function newId() {
    return "pf-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function validationError(name, avatar, exceptProfileId) {
    if (!name) return { ok: false, code: "NAME_REQUIRED", message: tr("profiles.err.nameRequired", null, "Enter a profile name.") };
    if (!avatar) return { ok: false, code: "AVATAR_REQUIRED", message: tr("profiles.err.avatarRequired", null, "Select an avatar.") };
    if (!validAvatar(avatar)) return { ok: false, code: "AVATAR_REQUIRED", message: tr("profiles.err.avatarRequired", null, "Select an avatar.") };
    if (avatarTaken(avatar, exceptProfileId || null)) {
      return { ok: false, code: "AVATAR_TAKEN", message: tr("profiles.err.avatarTaken", null, "That avatar is already used by another profile. Choose another one.") };
    }
    return null;
  }

  /** Create the first profile. For an existing installation, all legacy
   *  single-user records, planning data and preferences move to this profile. */
  async function createFirstProfile(data) {
    var s = S();
    if (list().length > 0) {
      return { ok: false, code: "ALREADY_EXISTS", message: tr("profiles.err.exists", null, "A profile already exists.") };
    }
    var name = cleanName(data && data.name);
    var avatar = canonicalAvatar(data && data.avatar);
    var err = validationError(name, avatar);
    if (err) return err;
    var legacy = {};
    try { legacy = (await s.getLegacySettings()) || {}; } catch (e) { legacy = {}; }
    var migrated = !!(legacy && typeof legacy === "object" && Object.keys(legacy).length);
    var now = new Date().toISOString();
    var profile = {
      id: newId(),
      name: name,
      avatar: avatar,
      createdAt: now,
      updatedAt: now,
      settings: Object.assign({}, legacy, {
        // A migrated installation never repeats the first-tour for its owner.
        onboardingSeen: migrated ? (legacy.onboardingSeen === true || legacy.appOpenedBefore === true) : false
      })
    };
    try {
      var res = await s.installFirstProfile(profile);
      if (!res || !res.ok) return { ok: false, code: (res && res.code) || "FAILED", message: tr("profiles.err.createFailed", null, "The profile could not be created.") };
    } catch (e) {
      return { ok: false, code: "FAILED", message: (e && e.message) || tr("profiles.err.createFailed", null, "The profile could not be created.") };
    }
    return { ok: true, profile: getById(profile.id), migrated: migrated };
  }

  /** Create an additional empty profile. Starts with its own settings and its
   *  own empty data: it never copies another profile's records. */
  async function createProfile(data) {
    var s = S();
    if (list().length >= MAX_PROFILES) {
      return { ok: false, code: "LIMIT", message: tr("profiles.err.limit", { max: MAX_PROFILES }, "You can have up to {max} profiles.") };
    }
    var name = cleanName(data && data.name);
    var avatar = canonicalAvatar(data && data.avatar);
    var err = validationError(name, avatar, null);
    if (err) return err;
    var activeLang = (s.settings && (s.settings.language === "es" || s.settings.language === "en")) ? s.settings.language : "en";
    var now = new Date().toISOString();
    var profile = {
      id: newId(),
      name: name,
      avatar: avatar,
      createdAt: now,
      updatedAt: now,
      settings: { language: activeLang, onboardingSeen: false }
    };
    try {
      await s.addProfile(profile);
    } catch (e) {
      return { ok: false, code: "FAILED", message: (e && e.message) || tr("profiles.err.createFailed", null, "The profile could not be created.") };
    }
    return { ok: true, profile: getById(profile.id) };
  }

  /** Edit name or avatar. The profile id never changes. */
  async function updateProfile(id, data) {
    var s = S();
    var p = getById(id);
    if (!p) return { ok: false, code: "NOT_FOUND", message: tr("profiles.err.notFound", null, "Profile not found.") };
    var name = (data && data.name != null) ? cleanName(data.name) : p.name;
    var avatar = canonicalAvatar(data && data.avatar != null ? data.avatar : p.avatar);
    if (!avatar && (!data || data.avatar == null)) {
      /* Legacy record with a retired avatar: keep it editable and give it the
       * same safe display avatar the UI shows, without touching other data. */
      var a = A();
      if (a) {
        var arr = list();
        var idx = arr.findIndex(function (x) { return x.id === id; });
        if (idx >= 0) avatar = a.resolveMap(arr)[idx];
      }
    }
    var err = validationError(name, avatar, id);
    if (err) return err;
    var updated = Object.assign({}, p, { name: name, avatar: avatar, updatedAt: new Date().toISOString() });
    if (s.activeProfileId === id) updated.settings = s.settings;
    try {
      await s.updateProfileRecord(updated);
    } catch (e) {
      return { ok: false, code: "FAILED", message: (e && e.message) || tr("profiles.err.saveFailed", null, "The profile could not be saved.") };
    }
    return { ok: true, profile: getById(id) };
  }

  /** Make another profile active. Focus.Store reloads only its data/settings. */
  async function switchProfile(id) {
    var s = S();
    var p = getById(id);
    if (!p) return { ok: false, code: "NOT_FOUND", message: tr("profiles.err.notFound", null, "Profile not found.") };
    if (id === s.activeProfileId) return { ok: true, profile: p, unchanged: true };
    try {
      var res = await s.activateProfile(id);
      if (!res || !res.ok) return { ok: false, code: "FAILED", message: tr("profiles.err.switchFailed", null, "The profile could not be opened.") };
    } catch (e) {
      return { ok: false, code: "FAILED", message: (e && e.message) || tr("profiles.err.switchFailed", null, "The profile could not be opened.") };
    }
    return { ok: true, profile: getById(id) };
  }

  /** Delete a profile and all its personal data.
   *  Requires the exact confirmation word "eliminar" and never deletes the
   *  last remaining profile. */
  async function deleteProfile(id, confirmWord) {
    var s = S();
    var p = getById(id);
    if (!p) return { ok: false, code: "NOT_FOUND", message: tr("profiles.err.notFound", null, "Profile not found.") };
    if (list().length <= 1) {
      return { ok: false, code: "LAST_PROFILE", message: tr("profiles.err.lastProfile", null, "The last profile cannot be deleted.") };
    }
    if (String(confirmWord == null ? "" : confirmWord) !== DELETE_WORD) {
      return { ok: false, code: "BAD_CONFIRM", message: tr("profiles.err.badConfirm", null, "Type eliminar exactly to confirm.") };
    }
    var wasActive = s.activeProfileId === id;
    try {
      await s.purgeProfile(id);
    } catch (e) {
      return { ok: false, code: "FAILED", message: (e && e.message) || tr("profiles.err.deleteFailed", null, "The profile could not be deleted.") };
    }
    var next = null;
    if (wasActive) {
      var remaining = list();
      if (remaining.length) {
        await s.activateProfile(remaining[0].id);
        next = getById(remaining[0].id);
      }
    }
    return { ok: true, deletedId: id, activeChanged: wasActive, activeProfile: next };
  }

  var Profiles = {
    MAX_PROFILES: MAX_PROFILES,
    AVATARS: AVATARS,
    DELETE_WORD: DELETE_WORD,
    VALID_VIEWS: VALID_VIEWS,
    NAME_MAX: NAME_MAX,
    list: list,
    count: count,
    canCreate: canCreate,
    getActive: getActive,
    getById: getById,
    validAvatar: validAvatar,
    canonicalAvatar: canonicalAvatar,
    avatarTaken: avatarTaken,
    availableAvatars: availableAvatars,
    isValidView: isValidView,
    cleanName: cleanName,
    createFirstProfile: createFirstProfile,
    createProfile: createProfile,
    updateProfile: updateProfile,
    switchProfile: switchProfile,
    deleteProfile: deleteProfile
  };

  window.Focus = window.Focus || {};
  window.Focus.Profiles = Profiles;
})(window.Focus);
