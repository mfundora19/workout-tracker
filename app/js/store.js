/* =========================================================================
 * Focus.Store — persistence layer (IndexedDB + in-memory cache)
 * -------------------------------------------------------------------------
 * Everything is loaded into memory once on boot. All reads are synchronous
 * off the cache; every mutation is written through to IndexedDB so changes
 * survive restarts and are safe even if the tab is closed mid-session.
 * ========================================================================= */
(function () {
  "use strict";

  function I18n() {
    return (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  }
  function tr(key, params, fallback) {
    const i = I18n();
    if (!i || typeof i.t !== "function") return fallback;
    const value = i.t(key, params);
    return value === key ? fallback : value;
  }

  const DB_NAME = "focus-tracker";
  // v4: multi-profile. Adds `profiles` (profile entity + its settings),
  // `appmeta` (active profile, migration markers) and `rests_p` (profile-owned
  // rest days keyed by "profileId|date"). The legacy `rests` store stays
  // untouched as a migration source. Workouts/measurements carry profileId.
  const DB_VERSION = 4;

  /* Curated color-theme ids (mirrors Focus.UI.COLOR_THEMES). */
  const CTHEMES = ["ember", "focus-classic", "monokai", "pulse", "forest", "cyan"];

  /* Shared numeric bounds for Settings and backup validation. */
  const SETTING_LIMITS = {
    height: { cm: { min: 100, max: 250 }, in: { min: 39, max: 98 } },
    neck: { cm: { min: 20, max: 60 }, in: { min: 8, max: 24 } },
    age: { min: 10, max: 100 },
    calPerDay: { min: 50, max: 10000 },
    durPerDay: { min: 5, max: 720 },
    workoutsPerWeek: { min: 1, max: 7 },
    weight: { kg: { min: 30, max: 300 }, lb: { min: 66, max: 660 } },
    backup: { days: { min: 1, max: 365 }, weeks: { min: 1, max: 52 }, years: { min: 1, max: 10 } }
  };

  /** Strict 24-hour HH:MM clock value accepted for workout reminders. */
  function isValidHHMM(value) {
    return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  /** Optional numeric setting: null when empty/invalid/out of range. */
  function normalizeSettingNumber(value, range, integer) {
    if (value == null || value === "") return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < range.min || n > range.max) return null;
    if (integer && !Number.isInteger(n)) return null;
    return n;
  }

  let db = null;
  const state = {
    workouts: [],
    measurements: [],
    rests: [],               // [{ date:"YYYY-MM-DD", notes, createdAt, updatedAt }]
    // My Workouts planning data (planning only — never training records).
    mwExercises: [],         // [{ id, name, norm, description, muscles[], difficulty, equipment, instructions, notes, archived, createdAt, updatedAt }]
    mwGroups: [],            // [{ id, name, description, muscles[], difficulty, items: [{refId, exerciseId, order, sets, mode, reps, durationSec, weight, weightUnit, notes}], archived, createdAt, updatedAt }]
    mwPlans: [],             // [{ id, name, description, difficulty, days: [7 x {rest, notes, items: [{itemId, kind, refId, order, config, instance}]}], createdAt, updatedAt }]
    mwOverrides: [],         // [{ id, planId, weekId, dayIndex, op, payload, target, createdAt, updatedAt }]
    settings: {},          // active profile settings (persisted in its profile record)
    profiles: [],          // [{ id, name, avatar, createdAt, updatedAt, settings }]
    activeProfileId: null,
    needsProfileSetup: false, // false | "new" | "migration"
    setupLanguage: "en",
    ready: false
  };
  let onChangeCb = null;

  /* ---------------- id & dates ---------------- */

  function uid() {
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }

  function nowIso() { return new Date().toISOString(); }

  /** Local calendar date (YYYY-MM-DD) and a guard against future-dated logs. */
  function localTodayISO() { return toISODate(new Date()); }
  function assertNotFutureDate(date) {
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > localTodayISO()) {
      throw new Error(tr("domain1.store.futureDate", null, "Future dates can't be logged. Choose today or an earlier date."));
    }
  }

  /** Strip a leading decorative emoji sequence from a type name
   *  (e.g. "🚶\u200d➡️ Walk" → "Walk"). Covers pictographs, ZWJ chains,
   *  variation selectors, keycaps and arrows. Idempotent and safe for
   *  plain names — a missing/legacy emoji must never create a second,
   *  near-duplicate workout type. */
  const EMOJI_LEAD = /^[\s\ufe00-\ufe0f\u200d\u20e3\u2190-\u2bff\p{Extended_Pictographic}]+/u;
  function stripTypeEmoji(t) {
    return String(t == null ? "" : t).replace(EMOJI_LEAD, "").trim();
  }

  /** Return a safe display glyph for a custom workout type, or "" when the
   *  value is not a plain emoji sequence. Only emoji pictographs, emoji
   *  components (joiners, variation selectors, skin tones, keycaps) and the
   *  arrow block used by legacy type names are accepted, so stored/imported
   *  metadata can never carry markup or other characters into the UI. */
  const SAFE_TYPE_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|[\u2190-\u21ff]){1,12}$/u;
  function sanitizeTypeEmoji(raw) {
    const s = String(raw == null ? "" : raw).trim();
    if (!s || s.length > 24) return "";
    return SAFE_TYPE_EMOJI.test(s) ? s : "";
  }

  /** Validate the per-type emoji metadata ({ name: { emoji } }). Anything
   *  malformed or unsafe is dropped so rendering always falls back to the
   *  default glyph — a bad backup can never break the type picker. */
  function sanitizeCustomTypeMeta(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((k) => {
      const v = raw[k];
      if (typeof k === "string" && k && v && typeof v.emoji === "string") {
        const emoji = sanitizeTypeEmoji(v.emoji);
        if (emoji) out[k] = { emoji };
      }
    });
    return out;
  }

  function makeWorkout(data) {
    const t = nowIso();
    return {
      id: data.id || uid(),
      profileId: data.profileId || state.activeProfileId || null,
      date: data.date,
      type: normalizeTypes(data.type) || "Other",
      duration: data.duration == null || data.duration === "" ? null : Math.max(0, Number(data.duration)),
      calories: data.calories == null || data.calories === "" ? null : Math.max(0, Number(data.calories)),
      notes: data.notes || "",
      createdAt: data.createdAt || t,
      updatedAt: data.updatedAt || t
    };
  }

  function makeMeasurement(data) {
    const t = nowIso();
    return {
      id: data.id || uid(),
      profileId: data.profileId || state.activeProfileId || null,
      date: data.date,
      type: (data.type || "Weight").trim() || "Weight",
      value: Number(data.value),
      unit: (data.unit || "").trim(),
      notes: data.notes || "",
      createdAt: data.createdAt || t,
      updatedAt: data.updatedAt || t
    };
  }

  function makeRest(data) {
    const t = nowIso();
    const pid = data.profileId || state.activeProfileId || null;
    return {
      key: data.key || ((pid || "") + "|" + data.date),
      profileId: pid,
      date: data.date,
      notes: data.notes != null ? String(data.notes).slice(0, 500) : "",
      createdAt: data.createdAt || t,
      updatedAt: data.updatedAt || t
    };
  }

  /* ---------------- IndexedDB plumbing ---------------- */

  /** Translate low-level storage DOMExceptions into messages a person can
   *  act on. The original error stays attached as `cause`. Nothing is ever
   *  cleared, reset or discarded to recover from a storage failure. */
  function storageError(err) {
    if (!err) return err;
    const name = err.name || "";
    const raw = err.message || String(err);
    let msg = raw;
    if (name === "QuotaExceededError" || /quota/i.test(raw)) {
      msg = tr("domain1.store.storageFull", null, "Browser storage is full. Export a backup, free some browser space, then try again. Your saved data was not changed.");
    } else if (name === "SecurityError") {
      msg = tr("domain1.store.storageBlocked", null, "Browser storage is blocked. Allow site data for this page or leave private browsing, then reload. Your saved data was not changed.");
    } else if (name === "InvalidStateError" || name === "UnknownError" || name === "AbortError") {
      msg = tr("domain1.store.storageUnavailable", null, "Browser storage is unavailable right now. Close other Focus tabs and try again. Your saved data was not changed.");
    }
    if (msg === raw) return err;
    const out = new Error(msg);
    out.name = name || "StorageError";
    out.cause = err;
    return out;
  }

  /** Start a transaction on the open database, with a useful error when the
   *  storage API is missing, closed or blocked. */
  function dbTransaction(stores, mode) {
    if (!db) {
      const err = new Error(tr("domain1.store.storageNotReady", null, "Browser storage is not ready yet. Reload the page and try again."));
      err.name = "InvalidStateError";
      throw err;
    }
    try {
      return db.transaction(stores, mode);
    } catch (e) {
      throw storageError(e);
    }
  }

  /** Stores every build at DB_VERSION (or higher) must contain. Older preview
   *  builds used schema v4 with a different store set; when they are opened
   *  the missing stores are created by a safe repair upgrade. */
  const REQUIRED_STORES = ["workouts", "measurements", "settings", "rests", "rests_p", "profiles", "appmeta"];
  function missingStores(d) {
    return REQUIRED_STORES.filter((name) => !d.objectStoreNames.contains(name));
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error(tr("domain1.store.indexedDbUnavailable", null, "Browser storage (IndexedDB) is not available in this browser. Focus cannot save data here.")));
        return;
      }
      const openRequest = (version, allowRepair) => {
        let req;
        try {
          req = version == null ? indexedDB.open(DB_NAME) : indexedDB.open(DB_NAME, version);
        } catch (e) { reject(storageError(e)); return; }
        req.onupgradeneeded = (e) => {
          const d = e.target.result;
          const t = e.target.transaction;
          const ensureIndex = (name, idx, keyPath) => {
            try {
              const s = t.objectStore(name);
              if (s && !s.indexNames.contains(idx)) s.createIndex(idx, keyPath);
            } catch (err) { /* store not available in this transaction */ }
          };
          if (!d.objectStoreNames.contains("workouts")) {
            const s = d.createObjectStore("workouts", { keyPath: "id" });
            s.createIndex("date", "date");
            s.createIndex("type", "type");
          }
          ensureIndex("workouts", "profileId", "profileId");
          if (!d.objectStoreNames.contains("measurements")) {
            const s = d.createObjectStore("measurements", { keyPath: "id" });
            s.createIndex("date", "date");
            s.createIndex("type", "type");
          }
          ensureIndex("measurements", "profileId", "profileId");
          if (!d.objectStoreNames.contains("settings")) {
            d.createObjectStore("settings", { keyPath: "k" });
          }
          // v3: one canonical Rest Day per local calendar date (keyPath date).
          // Kept untouched as the legacy migration source; new writes go to rests_p.
          if (!d.objectStoreNames.contains("rests")) {
            d.createObjectStore("rests", { keyPath: "date" });
          }
          // v4: profile-owned rest days keyed by "profileId|date".
          if (!d.objectStoreNames.contains("rests_p")) {
            const s = d.createObjectStore("rests_p", { keyPath: "key" });
            s.createIndex("profileId", "profileId");
          }
          if (!d.objectStoreNames.contains("profiles")) {
            d.createObjectStore("profiles", { keyPath: "id" });
          }
          if (!d.objectStoreNames.contains("appmeta")) {
            d.createObjectStore("appmeta", { keyPath: "k" });
          }
        };
        // An open request can wait (blocked) only when an older tab holds a
        // lower version and an upgrade is needed. Tell the user why startup
        // paused; boot resumes by itself when that tab closes or reloads.
        req.onblocked = () => {
          try { window.dispatchEvent(new CustomEvent("focus:storage-blocked")); } catch (e) { /* older browsers */ }
        };
        req.onsuccess = () => {
          db = req.result;
          const missing = missingStores(db);
          if (missing.length && allowRepair) {
            // Older preview builds used schema v4 with different stores.
            // Upgrade to the next version so onupgradeneeded creates the
            // missing stores/indexes; existing data and preview stores stay.
            const nextVersion = db.version + 1;
            try { db.close(); } catch (e) { /* already closed */ }
            db = null;
            openRequest(nextVersion, false);
            return;
          }
          if (missing.length) {
            try { db.close(); } catch (e) { /* already closed */ }
            db = null;
            const err = new Error(tr("domain1.store.storageUnavailable", null, "Browser storage is unavailable right now. Close other Focus tabs and try again. Your saved data was not changed."));
            err.name = "InvalidStateError";
            reject(err);
            return;
          }
          // If a newer build ever opens a higher version, release this
          // connection cleanly so it never blocks that build.
          db.onversionchange = () => {
            try { db.close(); } catch (e) { /* already closed */ }
            try { window.location.reload(); } catch (e) { /* file:// safe */ }
          };
          resolve(db);
        };
        req.onerror = () => {
          const err = req.error;
          // A database created by a preview build (schema v4) is newer than
          // the current schema. Open it at its existing version instead of
          // failing: the base stores are the same and planning data is read
          // from the settings key (plus a one-time import of legacy stores).
          if (version === DB_VERSION && err && err.name === "VersionError") {
            openRequest(null, true);
            return;
          }
          reject(storageError(err));
        };
      };
      openRequest(DB_VERSION, true);
    });
  }

  function tx(store, mode) {
    return dbTransaction(store, mode).objectStore(store);
  }

  function getAll(store) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readonly").getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function put(store, value) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").put(value);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function del(store, id) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").delete(id);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function bulkPut(store, values) {
    if (!values.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = dbTransaction(store, "readwrite");
      const os = t.objectStore(store);
      values.forEach((v) => os.put(v));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(storageError(t.error));
      t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
    });
  }

  function clearStore(store) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").clear();
      r.onsuccess = () => resolve();
      r.onerror = () => reject(storageError(r.error));
    });
  }

  /* ---------------- settings ---------------- */

  function defaultSettings() {
    return {
      theme: "dark", selectedYear: null, lastBackupAt: null, lastBackupReminderAt: null,
      language: "en",
      appOpenedBefore: false,
      seedVersion: 0, weightUnit: "kg", sex: "male", height: null, heightUnit: "cm",
      age: null, neck: null, neckUnit: "cm", ctheme: "ember", accent: "violet",
      animations: true, backupReminder: true, backupReminderDays: 10,
      workoutReminder: false, workoutReminderTime: "18:00", weekStartsOn: "monday",
      customTypes: [], removedTypes: [], customTypeMeta: {}, dayNotes: {},
      myWorkoutsDefaultPlanId: null, myWorkoutsStarterSeeded: false,
      goals: { calPerDay: null, durPerDay: null, workoutsPerWeek: null }
    };
  }

  /** Legacy single-user settings record ({ k: "app" }). Read only by the
   *  migration; after migration every profile owns its own settings. */
  function loadLegacySettings() {
    return new Promise((resolve, reject) => {
      const r = tx("settings", "readonly").get("app");
      r.onsuccess = () => resolve(r.result ? r.result.value : null);
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function activeProfile() {
    return state.profiles.find((p) => p.id === state.activeProfileId) || null;
  }

  /* Mirror appearance prefs to localStorage so the pre-paint snippet in
   * <head> can apply the right theme before IndexedDB opens (no
   * first-paint flash). Best-effort: private mode may block storage. */
  function cachePrefs() {
    try {
      const s = state.settings || {};
      localStorage.setItem("focus:prefs", JSON.stringify({
        theme: s.theme || "dark",
        ctheme: s.ctheme || "ember",
        animations: s.animations !== false,
        language: s.language === "es" ? "es" : "en"
      }));
    } catch (e) { /* storage unavailable: boot-time initTheme still applies */ }
  }

  /** Save the active profile's settings inside its own profile record. */
  function saveSettings() {
    cachePrefs();
    const p = activeProfile();
    if (!p) return Promise.resolve();
    p.settings = state.settings;
    return put("profiles", p);
  }

  /* My Workouts planning data lives in the existing settings store, one
   * record per key. Keys are profile-owned: "mw:<profileId>:<code>:<id>".
   * Legacy keys ("mw:<code>:<id>") are relocated to the first profile by the
   * migration pass and are never shown to a profile directly. */
  const MW_PREFIX = "mw:";
  const MW_CODES = { exercises: "ex", groups: "gr", plans: "pl", overrides: "ov" };
  const MW_KIND_BY_CODE = { ex: "exercises", gr: "groups", pl: "plans", ov: "overrides" };
  const MW_CODE_SET = new Set(["ex", "gr", "pl", "ov"]);

  function mwKey(code, id, pid) {
    const owner = pid || state.activeProfileId || "none";
    return MW_PREFIX + owner + ":" + code + ":" + id;
  }

  function parseMwKey(k) {
    if (typeof k !== "string" || k.indexOf(MW_PREFIX) !== 0) return null;
    const parts = k.slice(MW_PREFIX.length).split(":");
    if (parts.length === 2 && MW_CODE_SET.has(parts[0])) {
      return { legacy: true, code: parts[0], id: parts[1], profileId: null };
    }
    if (parts.length >= 3 && MW_CODE_SET.has(parts[1])) {
      return { legacy: false, profileId: parts[0], code: parts[1], id: parts.slice(2).join(":") };
    }
    return null;
  }

  /** Read the active profile's planning records. */
  function loadMwRecords(pid) {
    const owner = pid || state.activeProfileId;
    return new Promise((resolve, reject) => {
      const r = tx("settings", "readonly").getAll();
      r.onsuccess = () => {
        const out = { exercises: [], groups: [], plans: [], overrides: [] };
        for (const rec of r.result || []) {
          if (!rec || typeof rec.k !== "string") continue;
          const info = parseMwKey(rec.k);
          if (!info || info.legacy || info.profileId !== owner) continue;
          const kind = MW_KIND_BY_CODE[info.code];
          if (!kind || !rec.value || typeof rec.value !== "object") continue;
          out[kind].push(Object.assign({}, rec.value, { profileId: owner }));
        }
        resolve(out);
      };
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function saveMwRecord(code, record) {
    const value = Object.assign({}, record, { profileId: state.activeProfileId || null });
    return put("settings", { k: mwKey(code, record.id), value });
  }

  function deleteMwRecord(code, id) {
    return del("settings", mwKey(code, id));
  }

  function saveMwRecords(code, records) {
    if (!records.length) return Promise.resolve();
    const pid = state.activeProfileId || null;
    return new Promise((resolve, reject) => {
      const t = dbTransaction("settings", "readwrite");
      const os = t.objectStore("settings");
      records.forEach((rec) => os.put({ k: mwKey(code, rec.id), value: Object.assign({}, rec, { profileId: pid }) }));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(storageError(t.error));
      t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
    });
  }

  function deleteMwRecords(code, ids) {
    if (!ids.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = dbTransaction("settings", "readwrite");
      const os = t.objectStore("settings");
      ids.forEach((id) => os.delete(mwKey(code, id)));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(storageError(t.error));
      t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
    });
  }

  /** Remove every planning record of one profile (default: active profile).
   *  Legacy keys are never touched here; migration relocates them. */
  function deleteAllMwRecords(pid) {
    const owner = pid || state.activeProfileId || null;
    return new Promise((resolve, reject) => {
      const t = dbTransaction("settings", "readwrite");
      const os = t.objectStore("settings");
      const r = os.getAllKeys();
      r.onsuccess = () => {
        (r.result || []).forEach((k) => {
          const info = parseMwKey(k);
          if (info && !info.legacy && info.profileId === owner) os.delete(k);
        });
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(storageError(t.error));
      t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
    });
  }

  /* ---------------- profiles, app metadata and legacy migration ---------------- */

  function loadMeta() {
    return new Promise((resolve, reject) => {
      const r = tx("appmeta", "readonly").getAll();
      r.onsuccess = () => {
        const out = {};
        (r.result || []).forEach((rec) => { if (rec && typeof rec.k === "string") out[rec.k] = rec.value; });
        resolve(out);
      };
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function saveMeta(key, value) {
    return put("appmeta", { k: key, value });
  }

  function getOne(store, id) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readonly").get(id);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(storageError(r.error));
    });
  }

  function txDone(t) {
    return new Promise((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(storageError(t.error));
      t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
    });
  }

  /** True when a pre-profile installation has personal data or settings that
   *  must be migrated into the first profile. */
  async function detectLegacyData() {
    const [w, m, legacySettings, legacyRests, settingsAll] = await Promise.all([
      getAll("workouts").catch(() => []),
      getAll("measurements").catch(() => []),
      loadLegacySettings().catch(() => null),
      getAll("rests").catch(() => []),
      getAll("settings").catch(() => [])
    ]);
    const hasRecords = (w || []).length > 0 || (m || []).length > 0 || (legacyRests || []).length > 0;
    const hasMw = (settingsAll || []).some((rec) => {
      if (!rec || typeof rec.k !== "string") return false;
      return rec.k === "myworkouts" || !!parseMwKey(rec.k);
    });
    const hasSettings = !!(legacySettings && typeof legacySettings === "object" && Object.keys(legacySettings).length);
    return { hasLegacy: hasRecords || hasMw || hasSettings, legacySettings };
  }

  /** Relocate pre-profile data to the first profile. Idempotent: records that
   *  already belong to a profile are never changed, and original legacy stores
   *  stay intact as a recoverable copy. */
  async function migrateLegacyToProfile(pid) {
    const t = dbTransaction(["workouts", "measurements", "rests", "rests_p", "settings"], "readwrite");
    const done = txDone(t);
    const wo = t.objectStore("workouts");
    const mo = t.objectStore("measurements");
    const rl = t.objectStore("rests");
    const rp = t.objectStore("rests_p");
    const st = t.objectStore("settings");
    const own = (rec) => { rec.profileId = pid; return rec; };
    const reqW = wo.getAll();
    reqW.onsuccess = () => (reqW.result || []).forEach((rec) => { if (rec && !rec.profileId) wo.put(own(rec)); });
    const reqM = mo.getAll();
    reqM.onsuccess = () => (reqM.result || []).forEach((rec) => { if (rec && !rec.profileId) mo.put(own(rec)); });
    const reqR = rl.getAll();
    reqR.onsuccess = () => (reqR.result || []).forEach((rec) => {
      if (!rec || typeof rec.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) return;
      rp.put({
        key: pid + "|" + rec.date, profileId: pid, date: rec.date,
        notes: rec.notes != null ? String(rec.notes).slice(0, 500) : "",
        createdAt: rec.createdAt || nowIso(), updatedAt: rec.updatedAt || nowIso()
      });
    });
    const reqS = st.getAll();
    reqS.onsuccess = () => (reqS.result || []).forEach((rec) => {
      if (!rec || typeof rec.k !== "string") return;
      const info = parseMwKey(rec.k);
      if (info && info.legacy) {
        if (rec.value && typeof rec.value === "object" && typeof rec.value.id === "string" && rec.value.id) {
          st.put({ k: mwKey(info.code, rec.value.id, pid), value: Object.assign({}, rec.value, { profileId: pid }) });
          st.delete(rec.k);
        }
      } else if (rec.k === "myworkouts" && rec.value && typeof rec.value === "object") {
        const P = rec.value;
        [["ex", P.exercises], ["gr", P.groups], ["pl", P.plans], ["ov", P.overrides]].forEach(([code, list]) => {
          (Array.isArray(list) ? list : []).forEach((r) => {
            if (r && typeof r.id === "string" && r.id) st.put({ k: mwKey(code, r.id, pid), value: Object.assign({}, r, { profileId: pid }) });
          });
        });
        st.delete("myworkouts");
      }
    });
    await done;
  }

  /* ---------------- weekly goal / recovery link ---------------- */

  /** Write a rest-day allowance (0-6) to the recovery policy for the current
   *  and future weeks. Does not persist or notify; callers do. */
  function writeRecoveryLimit(n) {
    const R = (window.Focus && window.Focus.Recovery) || null;
    if (!R) throw new Error(tr("domain1.store.recoveryUnavailable", null, "Recovery engine unavailable."));
    const localToday = toISODate(new Date());
    const weekStartsOn = state.settings.weekStartsOn || "monday";
    const wid = R.weekIdOf(localToday, weekStartsOn);
    const rec = R.normalizeRecovery(state.settings.recovery, weekStartsOn, localToday);
    rec.allowedPerWeek = n;
    const hist = (rec.history || []).filter((h) => h && h.weekId !== wid);
    hist.push({ weekId: wid, limit: n, changedAt: nowIso() });
    hist.sort((a, b) => a.weekId < b.weekId ? -1 : 1);
    rec.history = hist;
    state.settings.recovery = rec;
    return rec;
  }

  /** Keep the rest-day allowance aligned with the weekly workouts goal:
   *  rest days = 7 - workouts. Past weeks keep their historical limit. */
  function enforceGoalRecoveryLink() {
    const R = (window.Focus && window.Focus.Recovery) || null;
    if (!R || !state.settings.goals) return false;
    const workouts = Number(state.settings.goals.workoutsPerWeek);
    if (!Number.isInteger(workouts) || workouts < 1 || workouts > 7) return false;
    const want = 7 - workouts;
    const today = toISODate(new Date());
    const weekStartsOn = state.settings.weekStartsOn || "monday";
    const rec = R.normalizeRecovery(state.settings.recovery, weekStartsOn, today);
    if (rec.allowedPerWeek === want && R.getPolicyForWeek(today, rec, weekStartsOn) === want) return false;
    writeRecoveryLimit(want);
    return true;
  }

  /* ---------------- public API ---------------- */

  const Store = {

    get workouts() { return state.workouts; },
    get measurements() { return state.measurements; },
    get rests() { return state.rests; },
    get mwExercises() { return state.mwExercises; },
    get mwGroups() { return state.mwGroups; },
    get mwPlans() { return state.mwPlans; },
    get mwOverrides() { return state.mwOverrides; },
    get settings() { return state.settings; },
    get ready() { return state.ready; },
    get profiles() { return state.profiles; },
    get activeProfileId() { return state.activeProfileId; },
    get needsProfileSetup() { return state.needsProfileSetup; },
    get setupLanguage() { return state.setupLanguage; },

    /** Boot: open DB, load profiles and the active profile's data. When no
     *  profile exists yet the app asks for profile setup before any view. */
    async init() {
      await openDB();
      state.ready = false;
      state.needsProfileSetup = false;
      const [profiles, meta, legacy] = await Promise.all([
        getAll("profiles").catch(() => []),
        loadMeta().catch(() => ({})),
        detectLegacyData().catch(() => ({ hasLegacy: false, legacySettings: null }))
      ]);
      state.profiles = (profiles || [])
        .filter((p) => p && typeof p.id === "string" && p.id)
        .sort((a, b) => String(a.createdAt || "") < String(b.createdAt || "") ? -1 : 1);
      const ls = legacy && legacy.legacySettings;
      if (!state.profiles.length) {
        state.activeProfileId = null;
        state.needsProfileSetup = legacy && legacy.hasLegacy ? "migration" : "new";
        state.setupLanguage = ls && ls.language === "es" ? "es" : "en";
        state.workouts = []; state.measurements = []; state.rests = [];
        state.mwExercises = []; state.mwGroups = []; state.mwPlans = []; state.mwOverrides = [];
        state.settings = defaultSettings();
        return state.needsProfileSetup;
      }
      const first = state.profiles[0];
      // Recover an interrupted migration: any pre-profile record still without
      // an owner belongs to the first profile. Idempotent.
      if (!meta || meta.legacyMigrated !== first.id) {
        try { await migrateLegacyToProfile(first.id); await saveMeta("legacyMigrated", first.id); } catch (e) { /* retried next boot */ }
      }
      state.activeProfileId = (meta && typeof meta.activeProfileId === "string" && state.profiles.some((p) => p.id === meta.activeProfileId))
        ? meta.activeProfileId : first.id;
      await this._loadProfileData();
      return true;
    },

    /** Load only the active profile's personal data and settings into memory.
     *  Every read method and calculation works on this isolated slice. */
    async _loadProfileData() {
      const pid = state.activeProfileId;
      const prof = activeProfile();
      if (!prof) throw new Error("No active profile");
      const [allW, allM, allR, mwResult] = await Promise.all([
        getAll("workouts"),
        getAll("measurements"),
        getAll("rests_p").catch(() => []),
        loadMwRecords(pid).catch(() => null),
      ]);
      const w = allW.filter((r) => r && r.profileId === pid);
      const m = allM.filter((r) => r && r.profileId === pid);
      const restsResult = allR.filter((r) => r && r.profileId === pid && typeof r.date === "string");
      const mwData = mwResult || { exercises: [], groups: [], plans: [], overrides: [] };
      const s = (prof && prof.settings && typeof prof.settings === "object") ? prof.settings : {};
      state.workouts = w.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
      state.measurements = m.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
      state.rests = restsResult.sort((a, b) => a.date < b.date ? -1 : 1);
      const defaults = defaultSettings();
      state.settings = Object.assign({}, defaults, s);
      // Appearance: dark is the fallback when no explicit valid preference is
      // saved; explicit light/dark/system preferences are preserved.
      if (state.settings.theme !== "light" && state.settings.theme !== "dark" && state.settings.theme !== "system") state.settings.theme = "dark";
      // Color theme: retired Blaze/Custom ids migrate to Cyan. Installs with
      // no ctheme (or a stale value) fall back to Ember, the default theme.
      // A stored Focus Classic is kept as-is. Any stored customPalette from
      // the retired Custom theme is dropped.
      // The legacy `accent` key is left untouched (harmless) but no longer read.
      if (state.settings.ctheme === "blaze" || state.settings.ctheme === "custom") state.settings.ctheme = "cyan";
      if (!CTHEMES.includes(state.settings.ctheme)) state.settings.ctheme = "ember";
      if ("customPalette" in state.settings) delete state.settings.customPalette;
      if (state.settings.weekStartsOn !== "sunday" && state.settings.weekStartsOn !== "monday") state.settings.weekStartsOn = "monday";
      if (state.settings.language !== "es" && state.settings.language !== "en") state.settings.language = "en";
      state.settings.goals = Object.assign({}, defaults.goals, s.goals || {});
      // Normalize persisted Settings values so a hand-edited or legacy profile
      // never loads out-of-range or malformed preferences into the UI.
      let settingsNormalized = false;
      const normEnum = (key, allowed, fallback) => {
        if (!allowed.includes(state.settings[key])) { state.settings[key] = fallback; settingsNormalized = true; }
      };
      normEnum("weightUnit", ["kg", "lb"], defaults.weightUnit);
      normEnum("sex", ["male", "female"], defaults.sex);
      normEnum("heightUnit", ["cm", "in"], defaults.heightUnit);
      normEnum("neckUnit", ["cm", "in"], defaults.neckUnit);
      normEnum("backupReminderUnit", ["days", "weeks", "years"], "days");
      const normNum = (key, range, integer) => {
        const n = normalizeSettingNumber(state.settings[key], range, integer);
        if (state.settings[key] !== n) { state.settings[key] = n; settingsNormalized = true; }
      };
      normNum("height", SETTING_LIMITS.height[state.settings.heightUnit], false);
      normNum("neck", SETTING_LIMITS.neck[state.settings.neckUnit], false);
      normNum("age", SETTING_LIMITS.age, true);
      ["animations", "backupReminder", "workoutReminder"].forEach((key) => {
        if (typeof state.settings[key] !== "boolean") { state.settings[key] = defaults[key]; settingsNormalized = true; }
      });
      const bDays = normalizeSettingNumber(state.settings.backupReminderDays, SETTING_LIMITS.backup[state.settings.backupReminderUnit], true);
      const bDaysClean = bDays == null ? 10 : bDays;
      if (state.settings.backupReminderDays !== bDaysClean) { state.settings.backupReminderDays = bDaysClean; settingsNormalized = true; }
      if (!isValidHHMM(state.settings.workoutReminderTime)) {
        state.settings.workoutReminderTime = defaults.workoutReminderTime;
        settingsNormalized = true;
      }
      const g = state.settings.goals;
      const gUnit = (g.goalWeightUnit === "kg" || g.goalWeightUnit === "lb") ? g.goalWeightUnit : state.settings.weightUnit;
      if (g.goalWeightUnit !== gUnit) { g.goalWeightUnit = gUnit; settingsNormalized = true; }
      const normGoal = (key, range, integer) => {
        const n = normalizeSettingNumber(g[key], range, integer);
        if (g[key] !== n) { g[key] = n; settingsNormalized = true; }
      };
      normGoal("calPerDay", SETTING_LIMITS.calPerDay, true);
      normGoal("durPerDay", SETTING_LIMITS.durPerDay, true);
      normGoal("workoutsPerWeek", SETTING_LIMITS.workoutsPerWeek, true);
      normGoal("weight", SETTING_LIMITS.weight[gUnit], false);
      state.settings.dayNotes = sanitizeDayNotes(state.settings.dayNotes);
      if (typeof state.settings.myWorkoutsDefaultPlanId !== "string") state.settings.myWorkoutsDefaultPlanId = null;
      // ----- My Workouts planning data (already filtered to the active profile) -----
      state.mwExercises = sanitizeMwExercises(mwData.exercises);
      state.mwGroups = sanitizeMwGroups(mwData.groups);
      state.mwPlans = sanitizeMwPlans(mwData.plans);
      state.mwOverrides = sanitizeMwOverrides(mwData.overrides);
      // ----- My Workouts starter package (one-time per profile) -----
      try { await this.seedMyWorkoutsStarter(); } catch (e) { /* best-effort */ }

      // ----- Weekly Recovery activation (v3, idempotent) -----
      // The recovery system begins the first time the app boots after this
      // implementation. The activation local date is generated once and
      // preserved; dates before it are outside recovery tracking (PRE).
      const R = (window.Focus && window.Focus.Recovery) || null;
      const localToday = toISODate(new Date());
      let recoveryTouched = false;
      // One-time upgrade of the old built-in default (1 rest day/week) to the
      // current default (3). A limit the user changed in Settings is kept.
      const upgradeLegacyDefault = !state.settings.recoveryDefaultsV3;
      if (!state.settings.recovery || typeof state.settings.recovery !== "object" || !state.settings.recovery.activationDate) {
        const fresh = R ? R.defaultRecovery(localToday, state.settings.weekStartsOn || "monday") : { enabled: true, activationDate: localToday, allowedPerWeek: 3, history: [], version: 1 };
        // Preserve a user-set limit if one somehow exists without activation.
        if (state.settings.recovery && state.settings.recovery.allowedPerWeek != null && R) {
          const lim = R.clampAllowed(state.settings.recovery.allowedPerWeek);
          fresh.allowedPerWeek = lim;
          fresh.history = [{ weekId: R.weekIdOf(localToday, state.settings.weekStartsOn || "monday"), limit: lim, changedAt: nowIso() }];
        }
        state.settings.recovery = fresh;
        recoveryTouched = true;
      } else if (R) {
        const norm = R.normalizeRecovery(state.settings.recovery, state.settings.weekStartsOn || "monday", localToday);
        if (upgradeLegacyDefault && norm.allowedPerWeek === 1 && norm.history.length === 1 && norm.history[0].limit === 1) {
          norm.allowedPerWeek = 3;
          norm.history = [{ weekId: norm.history[0].weekId, limit: 3, changedAt: norm.history[0].changedAt }];
        }
        if (JSON.stringify(norm) !== JSON.stringify(state.settings.recovery)) {
          state.settings.recovery = norm;
          recoveryTouched = true;
        }
      }
      if (upgradeLegacyDefault) {
        state.settings.recoveryDefaultsV3 = true;
        recoveryTouched = true;
      }
      // Weekly workouts goal and rest-day allowance are linked (7 days):
      // reconcile older settings that stored both independently.
      if (enforceGoalRecoveryLink()) recoveryTouched = true;
      // Deduplicate rest records by date (one canonical state per day).
      const rSeen = new Set();
      const cleanRests = [];
      for (const r of state.rests) {
        if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || rSeen.has(r.date)) continue;
        rSeen.add(r.date);
        cleanRests.push({ key: r.key || (pid + "|" + r.date), profileId: pid, date: r.date, notes: r.notes != null ? String(r.notes).slice(0, 500) : "", createdAt: r.createdAt || nowIso(), updatedAt: r.updatedAt || nowIso() });
      }
      if (cleanRests.length !== state.rests.length) {
        state.rests = cleanRests;
        try { await bulkPut("rests_p", state.rests); } catch (e) { /* read-only context */ }
        recoveryTouched = true;
      }

      // ----- one-time integrity pass over stored data -----
      // IDs are structurally unique in IndexedDB (keyPath "id"), but this
      // migration is a belt-and-braces guarantee: assign a stable ID to any
      // legacy record that lacks one, normalize legacy type strings (e.g.
      // an emoji embedded in a custom type → "🚶➡️ Walk" → "Walk"), drop
      // duplicate IDs, then persist only what actually changed.
      let touched = settingsNormalized ? 1 : 0;
      const seen = new Set();
      state.workouts = state.workouts.map((rec) => {
        let changed = false;
        if (!rec.id) { rec.id = uid(); changed = true; }
        const nt = normalizeTypes(rec.type);
        if (nt !== (rec.type || "")) { rec.type = nt; changed = true; }
        if (changed) { touched++; rec.updatedAt = nowIso(); }
        return rec;
      }).filter((rec) => {
        if (seen.has(rec.id)) { console.warn("[Focus] duplicate workout id dropped on boot:", rec.id); touched++; return false; }
        seen.add(rec.id);
        return true;
      });
      const mSeen = new Set();
      state.measurements = state.measurements.map((rec) => {
        if (!rec.id) { rec.id = uid(); touched++; }
        return rec;
      }).filter((rec) => {
        if (mSeen.has(rec.id)) { console.warn("[Focus] duplicate measurement id dropped on boot:", rec.id); touched++; return false; }
        mSeen.add(rec.id);
        return true;
      });
      const customTypes = (state.settings.customTypes || []).map(stripTypeEmoji).filter(Boolean);
      const removedTypes = (state.settings.removedTypes || []).map(stripTypeEmoji).filter(Boolean);
      if (customTypes.join("\u0000") !== (state.settings.customTypes || []).join("\u0000") ||
          removedTypes.join("\u0000") !== (state.settings.removedTypes || []).join("\u0000")) {
        state.settings.customTypes = customTypes;
        state.settings.removedTypes = removedTypes;
        touched++;
      }
      // Emoji metadata for user-added types: keep only well-formed entries,
      // and drop metadata for removed types so a re-added type starts fresh.
      const cleanMeta = sanitizeCustomTypeMeta(state.settings.customTypeMeta);
      removedTypes.forEach((t) => { delete cleanMeta[t]; });
      if (JSON.stringify(cleanMeta) !== JSON.stringify(state.settings.customTypeMeta || {})) {
        state.settings.customTypeMeta = cleanMeta;
        touched++;
      }
      if (touched || recoveryTouched) {
        await bulkPut("workouts", state.workouts);
        await bulkPut("measurements", state.measurements);
        await saveSettings();
      }
      // Full-history scan only when this boot changed data; a clean boot
      // needs no scan (the integrity pass above already normalized).
      if (touched || recoveryTouched) {
        const diag = this.diagnostics();
        if (!diag.healthy || diag.nearDuplicates) {
          console.info("[Focus] data integrity check", diag);
        }
      }
      state.ready = true;
    },

    /** Dev/QA diagnostic: duplicate IDs, missing IDs, near-duplicate records.
     *  Near-duplicates (same date+type+duration+calories) are *not* merged or
     *  deleted — two identical workouts can be legitimate — they are only
     *  reported so persistence bugs are visible. */
    diagnostics() {
      const ids = new Set();
      const dupIds = [];
      let missing = 0;
      const seen = new Map();
      let near = 0;
      for (const w of state.workouts) {
        if (!w.id) { missing++; continue; }
        if (ids.has(w.id)) dupIds.push(w.id);
        ids.add(w.id);
        const k = [w.date, w.type, w.duration, w.calories].join("|");
        if (seen.has(k)) near++; else seen.set(k, true);
      }
      return {
        workouts: state.workouts.length,
        measurements: state.measurements.length,
        dupIds,
        missingIds: missing,
        nearDuplicates: near,
        healthy: dupIds.length === 0 && missing === 0
      };
    },

    /* ----- profiles (centralized ownership) ----- */
    getActiveProfile() { const p = activeProfile(); return p ? Object.assign({}, p) : null; },
    async getLegacySettings() {
      try { return (await loadLegacySettings()) || {}; } catch (e) { return {}; }
    },
    /** Create the first profile and migrate any legacy single-user data. */
    async installFirstProfile(profile) {
      if (state.profiles.length) return { ok: false, code: "ALREADY_EXISTS" };
      if (!profile || typeof profile.id !== "string" || !profile.id) return { ok: false, code: "INVALID" };
      const t = dbTransaction(["profiles", "appmeta"], "readwrite");
      t.objectStore("profiles").put(profile);
      t.objectStore("appmeta").put({ k: "activeProfileId", value: profile.id });
      await txDone(t);
      try {
        await migrateLegacyToProfile(profile.id);
        await saveMeta("legacyMigrated", profile.id);
      } catch (e) { /* recovery pass retries on next boot */ }
      state.profiles = state.profiles.concat([profile]).sort((a, b) => String(a.createdAt || "") < String(b.createdAt || "") ? -1 : 1);
      state.activeProfileId = profile.id;
      state.needsProfileSetup = false;
      await this._loadProfileData();
      state.ready = true;
      return { ok: true, profile };
    },
    async addProfile(profile) {
      if (!profile || typeof profile.id !== "string" || !profile.id) return { ok: false, code: "INVALID" };
      await put("profiles", profile);
      state.profiles = state.profiles.concat([profile]).sort((a, b) => String(a.createdAt || "") < String(b.createdAt || "") ? -1 : 1);
      return { ok: true, profile };
    },
    async updateProfileRecord(profile) {
      if (!profile || typeof profile.id !== "string") return { ok: false, code: "INVALID" };
      await put("profiles", profile);
      state.profiles = state.profiles.map((p) => p.id === profile.id ? profile : p);
      return { ok: true, profile };
    },
    /** Switch the active profile: persist the current one, then load the
     *  target profile's records and settings. */
    async activateProfile(profileId) {
      if (!state.profiles.some((p) => p.id === profileId)) return { ok: false, code: "NOT_FOUND" };
      if (profileId === state.activeProfileId && state.ready) return { ok: true, unchanged: true };
      if (state.activeProfileId && activeProfile()) {
        try { await saveSettings(); } catch (e) { /* keep going */ }
      }
      state.activeProfileId = profileId;
      await saveMeta("activeProfileId", profileId);
      state.ready = false;
      await this._loadProfileData();
      cachePrefs();
      state.ready = true;
      return { ok: true };
    },
    /** Delete one profile and every record owned by it in a single
     *  transaction. Never touches another profile's data. When the deleted
     *  profile owns the pre-profile migration copies, the legacy `rests`
     *  store, the legacy `settings:app` record and legacy `mw:` keys are
     *  removed in the same transaction. */
    async purgeProfile(profileId) {
      const meta = await loadMeta().catch(() => ({}));
      const ownsLegacy = !!(meta && meta.legacyMigrated === profileId);
      const stores = ["profiles", "workouts", "measurements", "rests_p", "settings", "appmeta"];
      if (ownsLegacy) stores.push("rests");
      const t = dbTransaction(stores, "readwrite");
      const done = txDone(t);
      t.objectStore("profiles").delete(profileId);
      const wp = t.objectStore("workouts");
      const mp = t.objectStore("measurements");
      const rp = t.objectStore("rests_p");
      wp.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === profileId) wp.delete(r.id); });
      mp.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === profileId) mp.delete(r.id); });
      rp.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === profileId) rp.delete(r.key); });
      const st = t.objectStore("settings");
      st.getAllKeys().onsuccess = (ev) => (ev.target.result || []).forEach((k) => {
        const info = parseMwKey(k);
        if (ownsLegacy && (k === "app" || (info && info.legacy))) { st.delete(k); return; }
        if (info && !info.legacy && info.profileId === profileId) st.delete(k);
      });
      if (ownsLegacy) t.objectStore("rests").clear();
      const am = t.objectStore("appmeta");
      if (state.activeProfileId === profileId) am.delete("activeProfileId");
      if (ownsLegacy) {
        const remaining = state.profiles.filter((p) => p.id !== profileId);
        if (remaining.length) am.put({ k: "legacyMigrated", value: remaining[0].id });
        else am.delete("legacyMigrated");
      }
      await done;
      state.profiles = state.profiles.filter((p) => p.id !== profileId);
      if (state.activeProfileId === profileId) {
        state.activeProfileId = null;
        state.ready = false;
        state.workouts = []; state.measurements = []; state.rests = [];
        state.mwExercises = []; state.mwGroups = []; state.mwPlans = []; state.mwOverrides = [];
        state.settings = defaultSettings();
        try { localStorage.removeItem("focus:prefs"); } catch (e) { /* storage unavailable */ }
      }
      return { ok: true };
    },

    /** Register a callback invoked after any data mutation. */
    onChange(cb) { onChangeCb = cb; },

    notify() { if (onChangeCb) onChangeCb(); },

    /* ----- workouts (persist first, then update memory) ----- */
    async addWorkout(data) {
      assertNotFutureDate(data && data.date);
      const w = makeWorkout(data);
      await put("workouts", w);
      state.workouts.push(w);
      state.workouts.sort(byDateThenId);
      this.notify();
      return w;
    },
    async updateWorkout(id, patch) {
      assertNotFutureDate(patch && patch.date);
      const w = state.workouts.find((x) => x.id === id);
      if (!w || (w.profileId && w.profileId !== state.activeProfileId)) return null;
      const updated = Object.assign({}, w, patch, { updatedAt: nowIso() });
      if (patch.type) updated.type = normalizeTypes(patch.type) || "Other";
      if (patch.duration != null && patch.duration !== "") updated.duration = Math.max(0, Number(patch.duration));
      else if (patch.duration === null) updated.duration = null;
      if (patch.calories != null && patch.calories !== "") updated.calories = Math.max(0, Number(patch.calories));
      else if (patch.calories === null) updated.calories = null;
      await put("workouts", updated);
      Object.assign(w, updated);
      this.notify();
      return w;
    },
    async deleteWorkout(id) {
      const rec = state.workouts.find((x) => x.id === id);
      if (!rec || (rec.profileId && rec.profileId !== state.activeProfileId)) return false;
      await del("workouts", id);
      state.workouts = state.workouts.filter((x) => x.id !== id);
      this.notify();
      return true;
    },

    /* ----- recovery: rests + policy (centralized validation) ----- */
        workoutDateSet() { return new Set(state.workouts.map((w) => w.date)); },
    restDateSet() { return new Set(state.rests.map((r) => r.date)); },
    getRecovery() {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) return state.settings.recovery;
      const localToday = toISODate(new Date());
      return R.normalizeRecovery(state.settings.recovery, state.settings.weekStartsOn || "monday", localToday);
    },
    recoveryCtx(extra) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      const localToday = toISODate(new Date());
      return Object.assign({
        workoutSet: this.workoutDateSet(),
        restSet: this.restDateSet(),
        activationDate: this.getRecovery().activationDate,
        today: localToday,
        weekStartsOn: state.settings.weekStartsOn || "monday",
        recovery: this.getRecovery()
      }, extra || {});
    },
    /** Set weekly allowance 0-6. Affects current + future weeks; completed
     *  weeks keep their historical limit. Existing rests are grandfathered.
     *  Also sets the Weekly workouts goal to 7 - allowance so both stay linked. */
    async setAllowedRest(limit) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error(tr("domain1.store.recoveryUnavailable", null, "Recovery engine unavailable."));
      const n = R.sanitizeAllowed(limit);
      if (n == null) throw new Error(tr("domain1.store.allowedRestInvalid", null, "Allowed Rest Days must be a whole number from 0 to 6."));
      const rec = writeRecoveryLimit(n);
      state.settings.goals = Object.assign({}, state.settings.goals || {}, { workoutsPerWeek: 7 - n });
      await saveSettings();
      this.notify();
      return rec;
    },
    /** Save the Goals form. A weekly workouts value drives the recovery
     *  rest-day allowance (7 - workouts); an empty goal leaves recovery as is. */
    async saveGoals(goals) {
      const next = Object.assign({}, goals || {});
      state.settings.goals = next;
      const R = (window.Focus && window.Focus.Recovery) || null;
      const workouts = Number(next.workoutsPerWeek);
      if (R && Number.isInteger(workouts) && workouts >= 1 && workouts <= 7) {
        writeRecoveryLimit(7 - workouts);
      }
      await saveSettings();
      this.notify();
    },
    /** Validated REST creation. Returns { ok, code, message, ... }. */
    async addRest(data, opts) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error(tr("domain1.store.recoveryUnavailable", null, "Recovery engine unavailable."));
      const date = (data && data.date) || "";
      if (!R.validISO(date)) return { ok: false, code: "INVALID_DATE", message: tr("domain1.store.pickValidDate", null, "Pick a valid date.") };
      const notes = data.notes != null ? String(data.notes).slice(0, 500) : "";
      const verdict = R.canRegisterRest(date, Object.assign(this.recoveryCtx(), opts || {}));
      if (!verdict.ok) return verdict;
      const rec = makeRest({ date, notes });
      await put("rests_p", rec);
      state.rests = [...state.rests.filter((r) => r.date !== date), rec].sort((a, b) => a.date < b.date ? -1 : 1);
      this.notify();
      return Object.assign({ ok: true, record: rec }, verdict);
    },
    async deleteRest(date) {
      const existing = state.rests.find((x) => x.date === date);
      if (!existing || (existing.profileId && existing.profileId !== state.activeProfileId)) return false;
      await del("rests_p", existing.key || (state.activeProfileId + "|" + date));
      state.rests = state.rests.filter((x) => x.date !== date);
      this.notify();
      return true;
    },
    /** REST -> WORKOUT conversion: remove rest, add workout atomically. */
    async convertRestToWorkout(date, workoutData) {
      const existing = state.rests.find((x) => x.date === date);
      const notes = workoutData && workoutData.notes ? workoutData.notes : (existing ? existing.notes : "");
      const w = makeWorkout(Object.assign({}, workoutData, { date, notes }));
      await put("workouts", w);
      if (existing) await del("rests_p", existing.key || (state.activeProfileId + "|" + date));
      state.workouts.push(w);
      state.workouts.sort(byDateThenId);
      if (existing) state.rests = state.rests.filter((x) => x.date !== date);
      this.notify();
      return w;
    },
    /** WORKOUT -> REST conversion (validated, notes preserved). */
    async convertWorkoutToRest(date, opts) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error(tr("domain1.store.recoveryUnavailable", null, "Recovery engine unavailable."));
      const verdict = R.canRegisterRest(date, Object.assign(this.recoveryCtx(), { allowConvert: true }, opts || {}));
      if (!verdict.ok) return verdict;
      const dayWorkouts = state.workouts.filter((w) => w.date === date);
      const notes = dayWorkouts.map((w) => w.notes).filter(Boolean).join(" · ").slice(0, 500);
      const t = dbTransaction(["workouts", "rests_p"], "readwrite");
      const wo = t.objectStore("workouts");
      const ro = t.objectStore("rests_p");
      dayWorkouts.forEach((w) => wo.delete(w.id));
      ro.put(makeRest({ date, notes }));
      await txDone(t);
      state.workouts = state.workouts.filter((w) => w.date !== date);
      state.rests = [...state.rests.filter((r) => r.date !== date), makeRest({ date, notes })].sort((a, b) => a.date < b.date ? -1 : 1);
      this.notify();
      return Object.assign({ ok: true }, verdict);
    },

    /* ----- measurements ----- */
    async addMeasurement(data) {
      assertNotFutureDate(data && data.date);
      const m = makeMeasurement(data);
      await put("measurements", m);
      // Immutable update: new array reference so memoized engine calls re-run.
      state.measurements = [...state.measurements, m].sort(byDateThenId);
      this.notify();
      return m;
    },
    async updateMeasurement(id, patch) {
      assertNotFutureDate(patch && patch.date);
      const m = state.measurements.find((x) => x.id === id);
      if (!m || (m.profileId && m.profileId !== state.activeProfileId)) return null;
      const updated = Object.assign({}, m, patch, { updatedAt: nowIso() });
      updated.value = Number(patch.value);
      updated.type = String(patch.type).trim();
      updated.unit = (patch.unit || "").trim();
      await put("measurements", updated);
      // Immutable update: replace the entry so consumers see a new reference.
      state.measurements = state.measurements.map((x) => x.id === id ? updated : x);
      this.notify();
      return updated;
    },
    async deleteMeasurement(id) {
      const rec = state.measurements.find((x) => x.id === id);
      if (!rec || (rec.profileId && rec.profileId !== state.activeProfileId)) return false;
      await del("measurements", id);
      state.measurements = state.measurements.filter((x) => x.id !== id);
      this.notify();
      return true;
    },

    /* ----- settings ----- */
    async setSetting(key, value) {
      state.settings[key] = value;
      await saveSettings();
    },
    async setSettings(obj) {
      if (obj && typeof obj === "object" && "customTypeMeta" in obj) {
        obj = Object.assign({}, obj, { customTypeMeta: sanitizeCustomTypeMeta(obj.customTypeMeta) });
      }
      Object.assign(state.settings, obj);
      await saveSettings();
    },
    sanitizeTypeEmoji,
    /* ----- day notes (Calendar day card) ----- */
    getDayNote(date) {
      const notes = state.settings.dayNotes;
      return notes && typeof notes[date] === "string" ? notes[date] : "";
    },
    /** Save (or remove, when empty) the note for one calendar day. */
    async setDayNote(date, text) {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      const clean = String(text == null ? "" : text).trim().slice(0, 1000);
      const notes = Object.assign({}, state.settings.dayNotes || {});
      if (clean) notes[date] = clean; else delete notes[date];
      state.settings.dayNotes = notes;
      await saveSettings();
      return clean;
    },
    /* ----- My Workouts planning data (per-record keys, write-through) -----
     *  Planning only: exercises, groups, plans and weekly overrides never
     *  touch workouts, measurements or rests. Business rules (uniqueness,
     *  references, overrides) live in Focus.MyWorkouts (service layer); these
     *  methods only persist. */
    mwGetExercise(id) { return state.mwExercises.find((x) => x.id === id) || null; },
    mwGetGroup(id) { return state.mwGroups.find((x) => x.id === id) || null; },
    mwGetPlan(id) { return state.mwPlans.find((x) => x.id === id) || null; },
    async mwSaveExercise(record) {
      const value = Object.assign({}, record, { profileId: state.activeProfileId || null });
      await saveMwRecord("ex", value);
      mwUpsert(state.mwExercises, value);
      this.notify();
      return value;
    },
    async mwDeleteExercise(id) {
      await deleteMwRecord("ex", id);
      state.mwExercises = state.mwExercises.filter((x) => x.id !== id);
      this.notify();
    },
    async mwSaveGroup(record) {
      const value = Object.assign({}, record, { profileId: state.activeProfileId || null });
      await saveMwRecord("gr", value);
      mwUpsert(state.mwGroups, value);
      this.notify();
      return value;
    },
    async mwDeleteGroup(id) {
      await deleteMwRecord("gr", id);
      state.mwGroups = state.mwGroups.filter((x) => x.id !== id);
      this.notify();
    },
    async mwSavePlan(record) {
      const value = Object.assign({}, record, { profileId: state.activeProfileId || null });
      await saveMwRecord("pl", value);
      mwUpsert(state.mwPlans, value);
      this.notify();
      return value;
    },
    /** Delete a plan together with its weekly overrides, in one transaction. */
    async mwDeletePlan(id) {
      const overIds = state.mwOverrides.filter((o) => o.planId === id).map((o) => o.id);
      await new Promise((resolve, reject) => {
        const t = dbTransaction("settings", "readwrite");
        const os = t.objectStore("settings");
        os.delete(mwKey("pl", id));
        overIds.forEach((oid) => os.delete(mwKey("ov", oid)));
        t.oncomplete = () => resolve();
        t.onerror = () => reject(storageError(t.error));
        t.onabort = () => reject(storageError(t.error || new Error(tr("domain1.store.transactionAborted", null, "Storage transaction was aborted. Your saved data was not changed."))));
      });
      state.mwPlans = state.mwPlans.filter((x) => x.id !== id);
      state.mwOverrides = state.mwOverrides.filter((o) => o.planId !== id);
      if (state.settings.myWorkoutsDefaultPlanId === id) {
        state.settings.myWorkoutsDefaultPlanId = null;
        await saveSettings();
      }
      this.notify();
    },
    async mwSaveOverride(record) {
      const value = Object.assign({}, record, { profileId: state.activeProfileId || null });
      await saveMwRecord("ov", value);
      mwUpsert(state.mwOverrides, value);
      this.notify();
      return value;
    },
    async mwDeleteOverride(id) {
      await deleteMwRecord("ov", id);
      state.mwOverrides = state.mwOverrides.filter((x) => x.id !== id);
      this.notify();
    },
    getMwDefaultPlanId() { return state.settings.myWorkoutsDefaultPlanId || null; },
    async setMwDefaultPlanId(id) {
      state.settings.myWorkoutsDefaultPlanId = typeof id === "string" && id ? id : null;
      await saveSettings();
      this.notify();
      return state.settings.myWorkoutsDefaultPlanId;
    },
    /** Merge backup planning records by stable id (add/update, never delete). */
    async mwRestoreBackup(mw) {
      const out = { added: 0, updated: 0 };
      if (!mw || typeof mw !== "object") return out;
      const exercises = state.mwExercises.slice();
      const groups = state.mwGroups.slice();
      const plans = state.mwPlans.slice();
      const overrides = state.mwOverrides.slice();
      const changed = { ex: [], gr: [], pl: [], ov: [] };
      const merge = (list, records, sanitizeOne, code) => {
        if (!Array.isArray(records)) return;
        for (const raw of records) {
          const rec = sanitizeOne(raw);
          if (!rec) continue;
          const i = list.findIndex((x) => x.id === rec.id);
          if (i >= 0) {
            if (JSON.stringify(list[i]) !== JSON.stringify(rec)) { list[i] = rec; out.updated++; changed[code].push(rec); }
          } else { list.push(rec); out.added++; changed[code].push(rec); }
        }
      };
      if (Array.isArray(mw.exercises)) {
        const seenImportNorms = new Set();
        for (const raw of mw.exercises) {
          const rec = sanitizeMwExercise(raw);
          if (!rec) continue;
          // Drop compatibility-equivalent duplicates inside the incoming
          // batch; distinct existing records keep their own identity.
          if (seenImportNorms.has(rec.norm)) continue;
          seenImportNorms.add(rec.norm);
          const i = exercises.findIndex((x) => x.id === rec.id);
          if (i >= 0) {
            if (JSON.stringify(exercises[i]) !== JSON.stringify(rec)) { exercises[i] = rec; out.updated++; changed.ex.push(rec); }
          } else { exercises.push(rec); out.added++; changed.ex.push(rec); }
        }
      }
      merge(groups, mw.groups, sanitizeMwGroup, "gr");
      merge(plans, mw.plans, sanitizeMwPlan, "pl");
      merge(overrides, mw.overrides, sanitizeMwOverride, "ov");
      if (changed.ex.length) await saveMwRecords("ex", changed.ex);
      if (changed.gr.length) await saveMwRecords("gr", changed.gr);
      if (changed.pl.length) await saveMwRecords("pl", changed.pl);
      if (changed.ov.length) await saveMwRecords("ov", changed.ov);
      state.mwExercises = exercises;
      state.mwGroups = groups;
      state.mwPlans = plans;
      state.mwOverrides = overrides;
      return out;
    },
    /**
     * Seed the prebuilt starter package once: 71 exercises, 9 workout groups
     * and the default weekly plan "Workouts". A persistent marker prevents
     * re-seeding after deletes, resets or app updates. Existing records,
     * names and edits are never overwritten.
     */
    async seedMyWorkoutsStarter() {
      if (state.settings.myWorkoutsStarterSeeded === true) {
        return { seeded: false, reason: "already-seeded", exercises: 0, groups: 0, plans: 0 };
      }
      var lib = window.FocusExerciseLibrary;
      if (!lib || !Array.isArray(lib.exercises) || !lib.exercises.length) {
        return { seeded: false, reason: "no-library", exercises: 0, groups: 0, plans: 0 };
      }
      var hadPlans = state.mwPlans.length > 0;
      var exRes = await this.seedExerciseLibrary();
      var grRes = await this.seedWorkoutGroups();
      var addedPlans = 0;
      var seedPlan = lib.defaultPlan;
      if (!hadPlans && seedPlan && typeof seedPlan.name === "string" && seedPlan.name.trim()) {
        var now = nowIso();
        var days = [];
        for (var di = 0; di < 7; di++) {
          var daySeed = (Array.isArray(seedPlan.days) && seedPlan.days[di]) || {};
          var items = [];
          (Array.isArray(daySeed.items) ? daySeed.items : []).forEach(function (it) {
            if (!it || typeof it !== "object") return;
            if (it.kind === "group") {
              var gNorm = mwNormName(it.groupName);
              var grp = state.mwGroups.find(function (g) { return mwNormName(g.name) === gNorm; });
              if (!grp) return;
              var instItems = (grp.items || []).slice().sort(function (a, b) { return a.order - b.order; }).map(function (entry, ei) {
                return {
                  refId: uid(), exerciseId: entry.exerciseId, order: ei,
                  sets: entry.sets, mode: entry.mode, reps: entry.reps,
                  durationSec: entry.durationSec, weight: entry.weight,
                  weightUnit: entry.weightUnit, notes: entry.notes || ""
                };
              });
              items.push({
                itemId: uid(), kind: "group", refId: grp.id, order: items.length, config: null,
                instance: { groupId: grp.id, groupName: grp.name, items: instItems }
              });
            } else if (it.kind === "exercise") {
              var exNorm = mwNormName(it.exerciseName);
              var ex = state.mwExercises.find(function (e) { return e.norm === exNorm; });
              if (!ex) return;
              var cfg = it.config && typeof it.config === "object" ? it.config : {};
              var mode = cfg.mode === "reps" || cfg.mode === "duration" ? cfg.mode : null;
              var weight = cfg.weight == null || cfg.weight === "" || !isFinite(Number(cfg.weight)) ? null : Number(cfg.weight);
              items.push({
                itemId: uid(), kind: "exercise", refId: ex.id, order: items.length,
                config: {
                  sets: cfg.sets == null || cfg.sets === "" || !isFinite(Number(cfg.sets)) ? null : Number(cfg.sets),
                  mode: mode,
                  reps: mode === "reps" && cfg.reps != null && isFinite(Number(cfg.reps)) ? Number(cfg.reps) : null,
                  durationSec: mode === "duration" && cfg.durationSec != null && isFinite(Number(cfg.durationSec)) ? Number(cfg.durationSec) : null,
                  weight: weight,
                  weightUnit: weight == null ? null : (cfg.weightUnit === "lb" ? "lb" : "kg"),
                  notes: String(cfg.notes || "").slice(0, 1000)
                },
                instance: null
              });
            }
          });
          days.push(sanitizeMwDay({ rest: daySeed.rest === true, notes: daySeed.notes || "", items: items }));
        }
        var planRec = sanitizeMwPlan({
          id: typeof seedPlan.id === "string" && seedPlan.id ? seedPlan.id : uid(),
          name: seedPlan.name, description: seedPlan.description || "",
          difficulty: seedPlan.difficulty, days: days, createdAt: now, updatedAt: now
        });
        if (planRec && state.mwPlans.some(function (p) { return p.id === planRec.id || mwNormName(p.name) === mwNormName(planRec.name); })) {
          planRec = null;
        }
        if (planRec) {
          state.mwPlans.push(planRec);
          try { await saveMwRecords("pl", [planRec]); } catch (e) { /* keep in memory */ }
          addedPlans = 1;
          if (!state.settings.myWorkoutsDefaultPlanId || !state.mwPlans.some(function (p) { return p.id === state.settings.myWorkoutsDefaultPlanId; })) {
            state.settings.myWorkoutsDefaultPlanId = planRec.id;
          }
        }
      }
      state.settings.myWorkoutsStarterSeeded = true;
      await saveSettings();
      if (exRes.added || grRes.added || addedPlans) this.notify();
      return { seeded: true, exercises: exRes.added || 0, groups: grRes.added || 0, plans: addedPlans };
    },
    /**
     * Add the curated starter exercises missing from the library, matched by
     * normalized name so re-seeds and user renames never create duplicates.
     * User edits are never overwritten. Returns { added }.
     */
    async seedExerciseLibrary() {
      var libList = window.FocusExerciseLibrary && window.FocusExerciseLibrary.exercises;
      if (!Array.isArray(libList) || !libList.length) return { added: 0 };
      var taken = {};
      state.mwExercises.forEach(function (e) { taken[e.norm] = true; });
      var added = [];
      libList.forEach(function (raw) {
        if (!raw || typeof raw.name !== "string" || !raw.name.trim()) return;
        var norm = mwNormName(raw.name);
        if (!norm || taken[norm]) return;
        var rec = sanitizeMwExercise({
          id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
          name: raw.name, description: raw.description || "",
          muscles: raw.muscles || [], difficulty: raw.difficulty,
          equipment: raw.equipment || "", instructions: raw.instructions || "",
          notes: raw.notes || "", archived: false,
          createdAt: nowIso(), updatedAt: nowIso()
        });
        if (!rec) return;
        // Keep the stable library id unless it collides with an existing record.
        if (state.mwExercises.some(function (e) { return e.id === rec.id; })) rec.id = uid();
        taken[rec.norm] = true;
        state.mwExercises.push(rec);
        added.push(rec);
      });
      if (added.length) {
        try { await saveMwRecords("ex", added); } catch (e) { /* keep in memory */ }
        this.notify();
      }
      return { added: added.length };
    },
    /**
     * Add the curated starter workout groups missing from the library,
     * resolving their exercises by normalized name. Removes the legacy
     * Cindy Challenge individual exercise if it was seeded by an older build
     * and is not referenced. User edits are never overwritten.
     */
    async seedWorkoutGroups() {
      var removedLegacy = 0;
      var legacyIndex = state.mwExercises.findIndex(function (e) { return e.id === "lib-cindy-challenge"; });
      if (legacyIndex !== -1) {
        var legacy = state.mwExercises[legacyIndex];
        var used = state.mwGroups.some(function (g) {
          return (g.items || []).some(function (it) { return it.exerciseId === legacy.id; });
        }) || state.mwPlans.some(function (p) {
          return (p.days || []).some(function (d) {
            return (d.items || []).some(function (it) {
              if (it.kind === "exercise") return it.refId === legacy.id;
              return !!(it.instance && (it.instance.items || []).some(function (e) { return e.exerciseId === legacy.id; }));
            });
          });
        });
        if (!used) {
          try { await this.mwDeleteExercise(legacy.id); removedLegacy = 1; } catch (e) { /* keep going */ }
        }
      }
      var migrated = 0;
      var cindy = state.mwGroups.find(function (g) { return g.id === "lib-group-cindy-challenge"; });
      if (cindy) {
        var oldCindyMuscles = ["Cardio", "Back", "Chest", "Legs", "Shoulders", "Core"];
        var curMuscles = Array.isArray(cindy.muscles) ? cindy.muscles : [];
        var isOldCindy = !curMuscles.length || (curMuscles.length === oldCindyMuscles.length && oldCindyMuscles.every(function (m) { return curMuscles.indexOf(m) !== -1; }));
        var oldCindyDesc = "Tom Holland's workout (also known as CrossFit Cindy): 5 pull-ups, 10 push-ups and 15 squats is one round. Repeat for 20 minutes total and see how many rounds you can do.";
        var newCindyDesc = "Tom Holland's workout (also known as CrossFit Cindy): 5 pull-ups, 10 push-ups and 15 squats is one round. ==Repeat== for ==20 minutes== total and see how many rounds you can do.";
        var cindyChanged = false;
        if (isOldCindy) { cindy.muscles = ["Mixed"]; cindyChanged = true; }
        if (cindy.description === oldCindyDesc) { cindy.description = newCindyDesc; cindyChanged = true; }
        if (cindyChanged) {
          cindy.updatedAt = nowIso();
          try { await saveMwRecords("gr", [cindy]); } catch (e) { /* keep in memory */ }
          migrated = 1;
        }
      }
      // Fill a short description and difficulty for known personal groups only
      // where those fields are missing. Existing values, items and ids are
      // never overwritten.
      var knownGroupDetails = {
        "abs - a": { description: "Core session with hollow holds and side bends for the abs and obliques.", difficulty: 2 },
        "abs - b": { description: "Core session with ab wheel rollouts and Russian twists for the abs and obliques.", difficulty: 3 },
        "abs - c": { description: "Bodyweight core session with V-ups, hanging leg raises and side planks.", difficulty: 3 },
        "back - a": { description: "Back day with pull-ups, deadlifts, barbell rows and shrugs.", difficulty: 4 },
        "biceps - 3/7 method": { description: "Biceps curls using the 3/7 method: start at 3 reps and add one each round up to 7.", difficulty: 4 },
        "chest - a": { description: "Chest day with bench press, chest fly and parallel dips.", difficulty: 3 },
        "legs - a": { description: "Leg interval session (HIIT) that alternates hard work and rest.", difficulty: 4 },
        "triceps - a": { description: "Triceps session with French press, kickbacks and overhead press.", difficulty: 3 }
      };
      var detailed = [];
      state.mwGroups.forEach(function (g) {
        var def = knownGroupDetails[mwNormName(g.name)];
        if (!def) return;
        var changed = false;
        if (!String(g.description || "").trim()) { g.description = def.description; changed = true; }
        if (g.difficulty == null) { g.difficulty = def.difficulty; changed = true; }
        if (changed) { g.updatedAt = nowIso(); detailed.push(g); }
      });
      if (detailed.length) {
        try { await saveMwRecords("gr", detailed); } catch (e) { /* keep in memory */ }
      }
      var libList = window.FocusExerciseLibrary && window.FocusExerciseLibrary.groups;
      if (!Array.isArray(libList) || !libList.length) {
        if (migrated || detailed.length) this.notify();
        return { added: 0, removedLegacy: removedLegacy, migrated: migrated, detailed: detailed.length };
      }
      var taken = {};
      var takenIds = {};
      state.mwGroups.forEach(function (g) {
        taken[mwNormName(g.name)] = true;
        takenIds[g.id] = true;
      });
      var added = [];
      libList.forEach(function (raw) {
        if (!raw || typeof raw.name !== "string" || !raw.name.trim()) return;
        var norm = mwNormName(raw.name);
        if (!norm || taken[norm] || (typeof raw.id === "string" && takenIds[raw.id])) return;
        var items = [];
        (Array.isArray(raw.items) ? raw.items : []).forEach(function (it) {
          if (!it || typeof it.exerciseName !== "string") return;
          var ex = state.mwExercises.find(function (e) { return e.norm === mwNormName(it.exerciseName); });
          if (!ex) return;
          items.push({
            exerciseId: ex.id, sets: it.sets, mode: it.mode,
            reps: it.reps, durationSec: it.durationSec,
            weight: it.weight, weightUnit: it.weightUnit, notes: it.notes || ""
          });
        });
        if (!items.length) return;
        var rec = sanitizeMwGroup({
          id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
          name: raw.name, description: raw.description || "",
          muscles: raw.muscles || [], difficulty: raw.difficulty,
          items: items, archived: false,
          createdAt: nowIso(), updatedAt: nowIso()
        });
        if (!rec) return;
        if (state.mwGroups.some(function (g) { return g.id === rec.id; })) rec.id = uid();
        taken[norm] = true;
        takenIds[rec.id] = true;
        state.mwGroups.push(rec);
        added.push(rec);
      });
      if (added.length) {
        try { await saveMwRecords("gr", added); } catch (e) { /* keep in memory */ }
      }
      if (added.length || migrated || detailed.length) this.notify();
      return { added: added.length, removedLegacy: removedLegacy, migrated: migrated, detailed: detailed.length };
    },
    /* ----- fresh-install behavior -----
     * Fresh profiles start with no workout or measurement records. Data only
     * enters through user actions or an explicit backup import. */

    /**
     * Plan an import without touching any state. Returns a plan object:
     * { workouts: { added:[], updated:[{existing, norm}], skipped, invalid },
     *   measurements: { ... }, rests: { ... },
     *   totals: { added, updated, skipped, invalid, conflicts } }
     * Matching precedence: stable ID (with content diff -> update), else
     * date+type+duration+calories (workouts) / date+type+value+unit (measurements).
     * Rest days match by date; an existing date with different notes is updated.
     */
        planImport(workoutRows, measurementRows, restRows) {
    const plan = {
      workouts: { added: [], updated: [], skipped: 0, invalid: 0, conflicts: [], rejected: [] },
      measurements: { added: [], updated: [], skipped: 0, invalid: 0, rejected: [] },
      rests: { added: [], updated: [], skipped: 0, invalid: 0, conflicts: [], rejected: [] }
    };
    // A workout and a rest day can never share a date: rows that would
    // create that overlap are conflicts, never silent overwrites. They are
    // listed in the preview and skipped — convert the rest day in the
    // Calendar first, then import again.
    const restSet = new Set(state.rests.map((r) => r.date));
    const restConflict = (norm, existing) => restSet.has(norm.date) && (!existing || existing.date !== norm.date)
      ? { date: norm.date, type: norm.type, reason: tr("domain1.store.importRestConflict", { date: norm.date }, `${norm.date} already has a Rest Day`) }
      : null;

      const wEntries = [];
      const wIncomingPartial = new Map();
      for (let wi = 0; wi < workoutRows.length; wi++) {
        const r = workoutRows[wi];
        const norm = normalizeWorkoutRow(r);
        if (!norm) {
          plan.workouts.invalid++;
          plan.workouts.rejected.push({
            kind: "workout", index: wi,
            date: r && r.date != null ? String(r.date) : "",
            type: r && r.type != null ? String(r.type) : "",
            reason: invalidWorkoutReason(r)
          });
          continue;
        }
        wEntries.push(norm);
        const pk = workoutPartialKey(norm);
        if (pk != null) wIncomingPartial.set(pk, (wIncomingPartial.get(pk) || 0) + 1);
      }
      const wById = new Map(state.workouts.map((w) => [w.id, w]));
      const wStateIds = new Set(state.workouts.map((w) => w.id));
      const wAddedIds = new Set();
      const wByKey = new Map(state.workouts.map((w) => [workoutKey(w), w]));
      const wByPartial = partialIndex(state.workouts, workoutPartialKey);
      for (const norm of wEntries) {
        if (norm.id && wById.has(norm.id)) {
          const existing = wById.get(norm.id);
          wById.delete(norm.id);
          const conflict = restConflict(norm, existing);
          if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
          if (workoutDiffers(existing, norm)) {
            plan.workouts.updated.push({ existing, norm });
            wByKey.delete(workoutKey(existing));
            wByKey.set(workoutKey(norm), { exists: true });
          } else plan.workouts.skipped++;
          continue;
        }
        if (wByKey.has(workoutKey(norm))) { plan.workouts.skipped++; continue; }
        // No stable ID and no identical record: a human-edited row (e.g. the
        // calories or notes column changed in Excel) still names the same
        // workout via date+type+duration. Only when that identifies exactly
        // one existing record AND the batch has one row for that partial key
        // do we treat it as an update; anything ambiguous is added as new so
        // records are never silently overwritten or merged.
        const pk = workoutPartialKey(norm);
        const candidates = pk == null ? [] : (wByPartial.get(pk) || []);
        if (pk != null && wIncomingPartial.get(pk) === 1 && candidates.length === 1) {
          const existing = candidates[0];
          const conflict = restConflict(norm, existing);
          if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
          plan.workouts.updated.push({ existing, norm });
          wByPartial.set(pk, []);
          wByKey.delete(workoutKey(existing));
          wByKey.set(workoutKey(norm), { exists: true });
          continue;
        }
        const conflict = restConflict(norm, null);
        if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
        let added = norm;
        if (norm.id && (wStateIds.has(norm.id) || wAddedIds.has(norm.id))) {
          added = Object.assign({}, norm, { id: undefined });
        }
        if (added.id) wAddedIds.add(added.id);
        plan.workouts.added.push(added);
        wByKey.set(workoutKey(added), { exists: true });
      }

      const mEntries = [];
      const mIncomingPartial = new Map();
      for (let mi = 0; mi < measurementRows.length; mi++) {
        const r = measurementRows[mi];
        const norm = normalizeMeasurementRow(r);
        if (!norm) {
          plan.measurements.invalid++;
          plan.measurements.rejected.push({
            kind: "measurement", index: mi,
            date: r && r.date != null ? String(r.date) : "",
            type: r && r.type != null ? String(r.type) : "",
            reason: invalidMeasurementReason(r)
          });
          continue;
        }
        mEntries.push(norm);
        const pk = measPartialKey(norm);
        if (pk != null) mIncomingPartial.set(pk, (mIncomingPartial.get(pk) || 0) + 1);
      }
      const mById = new Map(state.measurements.map((m) => [m.id, m]));
      const mStateIds = new Set(state.measurements.map((m) => m.id));
      const mAddedIds = new Set();
      const mByKey = new Map(state.measurements.map((m) => [measKey(m), m]));
      const mByPartial = partialIndex(state.measurements, measPartialKey);
      for (const norm of mEntries) {
        if (norm.id && mById.has(norm.id)) {
          const existing = mById.get(norm.id);
          mById.delete(norm.id);
          if (measDiffers(existing, norm)) {
            plan.measurements.updated.push({ existing, norm });
            mByKey.delete(measKey(existing));
            mByKey.set(measKey(norm), { exists: true });
          } else plan.measurements.skipped++;
          continue;
        }
        if (mByKey.has(measKey(norm))) { plan.measurements.skipped++; continue; }
        const pk = measPartialKey(norm);
        const candidates = pk == null ? [] : (mByPartial.get(pk) || []);
        if (pk != null && mIncomingPartial.get(pk) === 1 && candidates.length === 1) {
          const existing = candidates[0];
          plan.measurements.updated.push({ existing, norm });
          mByPartial.set(pk, []);
          mByKey.delete(measKey(existing));
          mByKey.set(measKey(norm), { exists: true });
          continue;
        }
        let added = norm;
        if (norm.id && (mStateIds.has(norm.id) || mAddedIds.has(norm.id))) {
          added = Object.assign({}, norm, { id: undefined });
        }
        if (added.id) mAddedIds.add(added.id);
        plan.measurements.added.push(added);
        mByKey.set(measKey(added), { exists: true });
      }

      // Rest days: match by date against the active profile's rests. Existing
      // rests with different notes are updated; a rest can never share a date
      // with a workout (existing or planned in this same batch).
      const restIn = Array.isArray(restRows) ? restRows : [];
      if (restIn.length) {
        const restExisting = new Map(state.rests.map((r) => [r.date, r]));
        const restPlanned = new Set();
        const workoutDates = new Set(state.workouts.map((w) => w.date));
        plan.workouts.added.forEach((w) => workoutDates.add(w.date));
        plan.workouts.updated.forEach((u) => workoutDates.add(u.norm.date));
        for (let ri = 0; ri < restIn.length; ri++) {
          const r = restIn[ri];
          const norm = normalizeRestRow(r);
          if (!norm) {
            plan.rests.invalid++;
            plan.rests.rejected.push({
              kind: "rest", index: ri,
              date: r && r.date != null ? String(r.date) : "",
              type: "rest",
              reason: invalidRestReason(r)
            });
            continue;
          }
          const existing = restExisting.get(norm.date);
          if (existing) {
            if ((existing.notes || "") !== norm.notes) plan.rests.updated.push({ existing, norm });
            else plan.rests.skipped++;
            continue;
          }
          if (restPlanned.has(norm.date)) { plan.rests.skipped++; continue; }
          if (workoutDates.has(norm.date)) {
            plan.rests.conflicts.push({
              date: norm.date, type: "rest",
              reason: tr("domain1.store.importRestOnWorkout", { date: norm.date }, `${norm.date} already has a workout`)
            });
            continue;
          }
          plan.rests.added.push(norm);
          restPlanned.add(norm.date);
        }
      }

      plan.totals = {
        added: plan.workouts.added.length + plan.measurements.added.length + plan.rests.added.length,
        updated: plan.workouts.updated.length + plan.measurements.updated.length + plan.rests.updated.length,
        skipped: plan.workouts.skipped + plan.measurements.skipped + plan.rests.skipped,
        invalid: plan.workouts.invalid + plan.measurements.invalid + plan.rests.invalid,
        conflicts: plan.workouts.conflicts.length + plan.rests.conflicts.length
      };
      return plan;
    },

    /**
     * Execute a planned import (or re-plan + execute from raw rows).
     * Never destroys data: identical records are skipped, ID-matched records
     * with different content are updated, everything else is added.
     */
        async importRecords(workoutRows, measurementRows, restRows) {
    const plan = this.planImport(workoutRows, measurementRows, restRows);
    const result = { added: 0, updated: 0, skipped: 0, invalid: 0, conflicts: plan.totals.conflicts, rejected: plan.workouts.rejected.concat(plan.measurements.rejected, plan.rests.rejected), workouts: [], measurements: [], rests: [], restsAdded: 0, restsUpdated: 0 };

      const addedW = plan.workouts.added.map((n) => makeWorkout(n));
      const addedM = plan.measurements.added.map((n) => makeMeasurement(n));
      const addedR = plan.rests.added.map((n) => makeRest({ date: n.date, notes: n.notes }));
      const updatedW = plan.workouts.updated.map(({ existing, norm }) => ({
        existing, next: Object.assign({}, existing, pickWorkout(norm), { updatedAt: nowIso() })
      }));
      const updatedM = plan.measurements.updated.map(({ existing, norm }) => ({
        existing, next: Object.assign({}, existing, pickMeasurement(norm), { updatedAt: nowIso() })
      }));
      const updatedR = plan.rests.updated.map(({ existing, norm }) => ({
        existing, next: Object.assign({}, existing, { notes: norm.notes, updatedAt: nowIso() })
      }));
      // Imported rows always belong to the active profile. Every added record
      // gets a fresh id when its id is already used in storage (another
      // profile) or earlier in this same batch, so an import can never replace
      // a stored record it did not plan to update.
      const ensureUniqueAddedIds = async (records, storeName) => {
        const used = new Set();
        for (const rec of records) {
          if (!rec.id) rec.id = uid();
          const existingDb = await getOne(storeName, rec.id).catch(() => null);
          if (used.has(rec.id) || existingDb) rec.id = uid();
          used.add(rec.id);
        }
      };
      await ensureUniqueAddedIds(addedW, "workouts");
      await ensureUniqueAddedIds(addedM, "measurements");

      // Persist every record change (workouts, measurements, rest days) in a
      // single IndexedDB transaction, then update memory only after it commits.
      // A failure anywhere aborts the whole batch: no partial records on disk
      // and no memory state that differs from storage.
      const stores = ["workouts", "measurements"];
      if (addedR.length || updatedR.length) stores.push("rests_p");
      if (addedW.length || addedM.length || updatedW.length || updatedM.length || addedR.length || updatedR.length) {
        await new Promise((resolve, reject) => {
          let t;
          try { t = dbTransaction(stores, "readwrite"); } catch (e) { reject(e); return; }
          const done = txDone(t);
          let settled = false;
          const fail = (err) => { if (settled) return; settled = true; reject(err); };
          const okDone = () => { if (settled) return; settled = true; resolve(); };
          done.then(okDone, fail);
          try {
            if (addedW.length || updatedW.length) {
              const wo = t.objectStore("workouts");
              addedW.forEach((r) => wo.put(r));
              updatedW.forEach((u) => wo.put(u.next));
            }
            if (addedM.length || updatedM.length) {
              const mo = t.objectStore("measurements");
              addedM.forEach((r) => mo.put(r));
              updatedM.forEach((u) => mo.put(u.next));
            }
            if (addedR.length || updatedR.length) {
              const ro = t.objectStore("rests_p");
              addedR.forEach((r) => ro.put(r));
              updatedR.forEach((u) => ro.put(u.next));
            }
          } catch (e) {
            try { t.abort(); } catch (e2) { /* transaction already aborted */ }
            fail(storageError(e));
          }
        });
      }

      if (updatedW.length) updatedW.forEach(({ existing, next }) => Object.assign(existing, next));
      if (updatedM.length) updatedM.forEach(({ existing, next }) => Object.assign(existing, next));
      if (updatedR.length) updatedR.forEach(({ existing, next }) => Object.assign(existing, next));
      if (addedW.length || addedM.length) {
        state.workouts = state.workouts.concat(addedW).sort(byDateThenId);
        state.measurements = state.measurements.concat(addedM).sort(byDateThenId);
      }
      if (addedR.length) {
        state.rests = state.rests.concat(addedR).sort((a, b) => a.date < b.date ? -1 : 1);
      }

      result.added = addedW.length + addedM.length;
      result.updated = updatedW.length + updatedM.length;
      result.skipped = plan.totals.skipped;
      result.invalid = plan.totals.invalid;
      result.workouts = addedW;
      result.measurements = addedM;
      result.rests = addedR;
      result.restsAdded = addedR.length;
      result.restsUpdated = updatedR.length;
      this.notify();
      return result;
    },

    /* ----- backup ----- */
    exportBackup() {
      const prof = activeProfile();
      return {
        app: "focus",
        kind: "backup",
        version: 2,
        exportedAt: nowIso(),
        profile: prof ? { name: prof.name, avatar: prof.avatar } : null,
        settings: Object.assign({}, state.settings, {
          goals: Object.assign({}, state.settings.goals),
          customTypes: (state.settings.customTypes || []).slice(),
          removedTypes: (state.settings.removedTypes || []).slice(),
          customTypeMeta: sanitizeCustomTypeMeta(state.settings.customTypeMeta),
          dayNotes: Object.assign({}, state.settings.dayNotes || {}),
          recovery: Object.assign({}, state.settings.recovery, { history: ((state.settings.recovery && state.settings.recovery.history) || []).slice() })
        }),
        workouts: state.workouts.map((workout) => Object.assign({}, workout)),
        measurements: state.measurements.map((measurement) => Object.assign({}, measurement)),
        rests: state.rests.map((r) => Object.assign({}, r)),
        myworkouts: {
          exercises: state.mwExercises.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null })),
          groups: state.mwGroups.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null })),
          plans: state.mwPlans.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null, days: (r.days || []).map((d) => Object.assign({}, d, { items: (d.items || []).map((it) => Object.assign({}, it)) })) })),
          overrides: state.mwOverrides.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null, payload: Object.assign({}, r.payload) }))
        }
      };
    },

    /** My Workouts-only export: exercises, groups, plans and overrides.
     *  Never includes workouts, measurements, rests or settings. */
    exportMyWorkouts() {
      return {
        app: "focus",
        kind: "myworkouts",
        version: 1,
        exportedAt: nowIso(),
        myworkouts: {
          defaultPlanId: state.settings.myWorkoutsDefaultPlanId || null,
          exercises: state.mwExercises.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null })),
          groups: state.mwGroups.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null })),
          plans: state.mwPlans.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null, days: (r.days || []).map((d) => Object.assign({}, d, { items: (d.items || []).map((it) => Object.assign({}, it)) })) })),
          overrides: state.mwOverrides.map((r) => Object.assign({}, r, { profileId: state.activeProfileId || null, payload: Object.assign({}, r.payload) }))
        }
      };
    },

    /** Classify a parsed JSON file: "backup" for a full Focus JSON backup,
     *  "myworkouts" for a My Workouts JSON export, or null when invalid. */
    detectJsonKind(obj) {
      if (!obj || typeof obj !== "object" || (obj.app !== "focus" && obj.app !== "pulse")) return null;
      const mw = obj.myworkouts;
      const validMw = !!mw && typeof mw === "object" &&
        Array.isArray(mw.exercises) && Array.isArray(mw.groups) &&
        Array.isArray(mw.plans) && Array.isArray(mw.overrides);
      if (obj.kind === "myworkouts" && validMw) return "myworkouts";
      if (Array.isArray(obj.workouts) && Array.isArray(obj.measurements)) return "backup";
      return null;
    },

    /** Import a My Workouts-only JSON export: merges exercises, groups, plans
     *  and overrides by ID, never deletes, and restores the exported default
     *  plan pointer when that plan exists after the merge. Training records,
     *  rests and settings stay untouched. */
    async importMyWorkouts(obj) {
      if (this.detectJsonKind(obj) !== "myworkouts") {
        throw new Error(tr("domain1.store.invalidMyWorkoutsBackup", null, "This file is not a valid My Workouts backup."));
      }
      const mw = obj.myworkouts;
      const mwRes = await this.mwRestoreBackup(mw);
      const dp = typeof mw.defaultPlanId === "string" && mw.defaultPlanId ? mw.defaultPlanId : null;
      let defaultPlanRestored = false;
      if (dp && state.mwPlans.some((p) => p.id === dp) && state.settings.myWorkoutsDefaultPlanId !== dp) {
        state.settings.myWorkoutsDefaultPlanId = dp;
        await saveSettings();
        defaultPlanRestored = true;
      }
      if (mwRes.added || mwRes.updated || defaultPlanRestored) this.notify();
      return {
        kind: "myworkouts",
        added: mwRes.added,
        updated: mwRes.updated,
        defaultPlanRestored,
        mwRestored: mwRes,
        settingsRestored: []
      };
    },

    /** Which exported settings a JSON restore would change, without touching
     *  anything. Local bookkeeping (selected year, reminder/import timestamps,
     *  seed marker) is never part of a backup restore. */
    planBackupSettings(raw) {
      const values = sanitizeBackupSettings(raw);
      const changed = Object.keys(values).filter((k) => JSON.stringify(values[k]) !== JSON.stringify(state.settings[k]));
      return { values, changed };
    },

    /** Import a JSON backup blob (object). Never destroys data: records are
     *  added/updated and the exported preferences are restored. A My Workouts
     *  JSON file is detected and routed to importMyWorkouts(). */
    async importBackup(obj) {
      if (this.detectJsonKind(obj) === "myworkouts") return this.importMyWorkouts(obj);
      if (!obj || (obj.app !== "focus" && obj.app !== "pulse") || !Array.isArray(obj.workouts) || !Array.isArray(obj.measurements)) {
        throw new Error(tr("domain1.store.invalidFocusBackup", null, "This file is not a valid Focus backup."));
      }
      const prefs = this.planBackupSettings(obj.settings);
      const result = await this.importRecords(obj.workouts, obj.measurements, Array.isArray(obj.rests) ? obj.rests : []);
      if (prefs.changed.length) {
        Object.assign(state.settings, prefs.values);
        enforceGoalRecoveryLink();
        await saveSettings();
        this.notify();
      }
      // Planning records merge by id after the preferences, so a restored
      // default-plan pointer resolves against the restored plans.
      const mwRes = await this.mwRestoreBackup(obj.myworkouts);
      // A restored default plan must exist after the merge; otherwise clear it.
      const dp = state.settings.myWorkoutsDefaultPlanId;
      if (dp && !state.mwPlans.some((p) => p.id === dp)) {
        state.settings.myWorkoutsDefaultPlanId = null;
        await saveSettings();
      }
      if (mwRes.added || mwRes.updated) this.notify();
      result.settingsRestored = prefs.changed;
      result.mwRestored = mwRes;
      return result;
    },

    /* ----- reset ----- */
    /** Delete every My Workouts record (exercises, groups, plans, overrides)
     *  and the default plan pointer. Training records and settings stay.
     *  Marks the starter package as done so it never returns. */
    async deleteAllMwConfiguration() {
      for (const legacy of ["mw_exercises", "mw_groups", "mw_plans", "mw_overrides"]) {
        try { await clearStore(legacy); } catch (e) { /* store not present */ }
      }
      await deleteAllMwRecords();
      state.mwExercises = [];
      state.mwGroups = [];
      state.mwPlans = [];
      state.mwOverrides = [];
      state.settings.myWorkoutsDefaultPlanId = null;
      state.settings.myWorkoutsStarterSeeded = true;
      await saveSettings();
      this.notify();
      return { deleted: true };
    },
    /** Delete training records and user settings. By default My Workouts
     *  configuration is kept; pass { deleteMyWorkouts: true } to erase it
     *  too. The starter marker stays set either way, so prebuilt content
     *  never comes back on reload or after an app update. When the active
     *  profile owns pre-profile migration copies, the legacy `rests` store,
     *  legacy `settings:app` record and legacy `mw:` keys are erased in the
     *  same transaction; other profiles' data is never touched. */
    async resetAll(opts) {
      const deleteMyWorkouts = !!(opts && opts.deleteMyWorkouts === true);
      const pid = state.activeProfileId;
      // Only the active profile's records are erased; other profiles stay intact.
      if (pid) {
        const meta = await loadMeta().catch(() => ({}));
        const ownsLegacy = !!(meta && meta.legacyMigrated === pid);
        const stores = ["workouts", "measurements", "rests_p"];
        if (ownsLegacy) stores.push("rests", "settings");
        const t = dbTransaction(stores, "readwrite");
        const done = txDone(t);
        const wo = t.objectStore("workouts");
        const mo = t.objectStore("measurements");
        const ro = t.objectStore("rests_p");
        wo.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === pid) wo.delete(r.id); });
        mo.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === pid) mo.delete(r.id); });
        ro.getAll().onsuccess = (ev) => (ev.target.result || []).forEach((r) => { if (r && r.profileId === pid) ro.delete(r.key); });
        if (ownsLegacy) {
          t.objectStore("rests").clear();
          const st = t.objectStore("settings");
          st.getAllKeys().onsuccess = (ev) => (ev.target.result || []).forEach((k) => {
            const info = parseMwKey(k);
            if (k === "app" || (info && info.legacy)) st.delete(k);
          });
        }
        await done;
      }
      if (deleteMyWorkouts) {
        // Legacy preview stores (schema v4 databases) are cleared best-effort.
        for (const legacy of ["mw_exercises", "mw_groups", "mw_plans", "mw_overrides"]) {
          try { await clearStore(legacy); } catch (e) { /* store not present */ }
        }
        await deleteAllMwRecords();
        // Planning records were wiped from the database above: drop the
        // in-memory copies too so memory never serves deleted records.
        state.mwExercises = [];
        state.mwGroups = [];
        state.mwPlans = [];
        state.mwOverrides = [];
      }
      state.workouts = [];
      state.measurements = [];
      state.rests = [];
      const keepDefaultPlanId = !deleteMyWorkouts && state.settings.myWorkoutsDefaultPlanId && state.mwPlans.some((p) => p.id === state.settings.myWorkoutsDefaultPlanId)
        ? state.settings.myWorkoutsDefaultPlanId : null;
      const keepSeedVersion = state.settings.seedVersion || 0;
      const today = toISODate(new Date());
      const R = window.Focus && window.Focus.Recovery;
      const recovery = R && typeof R.defaultRecovery === "function"
        ? R.defaultRecovery(today, "monday")
        : { enabled: true, activationDate: today, allowedPerWeek: 3, history: [], version: 1 };
      state.settings = Object.assign(defaultSettings(), {
        seedVersion: keepSeedVersion,
        myWorkoutsDefaultPlanId: keepDefaultPlanId,
        myWorkoutsStarterSeeded: true,
        recovery,
        recoveryDefaultsV3: true
      });
      await saveSettings();
      this.notify();
    }
  };

  /* ---------------- backup settings ---------------- */

  /** Pick the portable preferences out of an exported backup and validate
   *  them, so a hand-edited or old file can never write junk into settings.
   *  Invalid values are skipped (the local value stays). Numeric profile and
   *  goal fields accept null, which clears them like the export showed. */
  function sanitizeBackupSettings(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    const lim = SETTING_LIMITS;
    // null/empty clears the field; an out-of-range or non-finite value is
    // skipped (undefined) so the local value stays untouched.
    const inRange = (v, range, integer) => {
      if (v == null || v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < range.min || n > range.max) return undefined;
      if (integer && !Number.isInteger(n)) return undefined;
      return n;
    };
    const putLimited = (key, v, range, integer) => {
      const n = inRange(v, range, integer);
      if (n !== undefined) out[key] = n;
    };
    const put = (key, value) => { out[key] = value; };
    const putEnum = (key, allowed) => {
      if (allowed.includes(raw[key])) out[key] = raw[key];
    };

    putEnum("theme", ["light", "dark", "system"]);
    // Retired Blaze/Custom backups migrate to Cyan.
    if (raw.ctheme === "blaze" || raw.ctheme === "custom") out.ctheme = "cyan";
    putEnum("ctheme", CTHEMES);
    putEnum("weightUnit", ["kg", "lb"]);
    putEnum("sex", ["male", "female"]);
    putEnum("heightUnit", ["cm", "in"]);
    putEnum("neckUnit", ["cm", "in"]);
    putEnum("weekStartsOn", ["monday", "sunday"]);
    putEnum("language", ["en", "es"]);
    putEnum("backupReminderUnit", ["days", "weeks", "years"]);
    if (isValidHHMM(raw.workoutReminderTime)) put("workoutReminderTime", raw.workoutReminderTime);
    const current = state.settings || {};
    const hUnit = ["cm", "in"].includes(raw.heightUnit) ? raw.heightUnit : (["cm", "in"].includes(current.heightUnit) ? current.heightUnit : "cm");
    const nUnit = ["cm", "in"].includes(raw.neckUnit) ? raw.neckUnit : (["cm", "in"].includes(current.neckUnit) ? current.neckUnit : "cm");
    const bUnit = ["days", "weeks", "years"].includes(raw.backupReminderUnit) ? raw.backupReminderUnit : (["days", "weeks", "years"].includes(current.backupReminderUnit) ? current.backupReminderUnit : "days");
    if ("height" in raw) putLimited("height", raw.height, lim.height[hUnit], false);
    if ("neck" in raw) putLimited("neck", raw.neck, lim.neck[nUnit], false);
    if ("age" in raw) putLimited("age", raw.age, lim.age, true);
    if ("backupReminderDays" in raw) putLimited("backupReminderDays", raw.backupReminderDays, lim.backup[bUnit], true);
    ["animations", "backupReminder", "workoutReminder"].forEach((k) => {
      if (typeof raw[k] === "boolean") put(k, raw[k]);
    });
    if (Array.isArray(raw.customTypes)) put("customTypes", raw.customTypes.map(stripTypeEmoji).filter(Boolean));
    if (Array.isArray(raw.removedTypes)) put("removedTypes", raw.removedTypes.map(stripTypeEmoji).filter(Boolean));
    if (raw.customTypeMeta && typeof raw.customTypeMeta === "object") put("customTypeMeta", sanitizeCustomTypeMeta(raw.customTypeMeta));
    if (typeof raw.myWorkoutsDefaultPlanId === "string" && raw.myWorkoutsDefaultPlanId) {
      put("myWorkoutsDefaultPlanId", raw.myWorkoutsDefaultPlanId);
    } else if (raw.myWorkoutsDefaultPlanId == null && "myWorkoutsDefaultPlanId" in raw) {
      put("myWorkoutsDefaultPlanId", null);
    }
    if (raw.dayNotes && typeof raw.dayNotes === "object") put("dayNotes", sanitizeDayNotes(raw.dayNotes));
    if (raw.goals && typeof raw.goals === "object") {
      const g = raw.goals;
      const goals = Object.assign({}, current.goals || {});
      let goalsChanged = false;
      const gUnit = ["kg", "lb"].includes(g.goalWeightUnit) ? g.goalWeightUnit
        : (["kg", "lb"].includes(goals.goalWeightUnit) ? goals.goalWeightUnit : (current.weightUnit === "kg" ? "kg" : "lb"));
      const putGoal = (key, range, integer) => {
        if (!(key in g)) return;
        const n = inRange(g[key], range, integer);
        if (n === undefined) return;
        goals[key] = n;
        goalsChanged = true;
      };
      putGoal("calPerDay", lim.calPerDay, true);
      putGoal("durPerDay", lim.durPerDay, true);
      putGoal("workoutsPerWeek", lim.workoutsPerWeek, true);
      putGoal("weight", lim.weight[gUnit], false);
      if (goalsChanged && ["kg", "lb"].includes(g.goalWeightUnit)) goals.goalWeightUnit = g.goalWeightUnit;
      if (goalsChanged) out.goals = goals;
    }
    if (raw.recovery && typeof raw.recovery === "object") {
      const R = (window.Focus && window.Focus.Recovery) || null;
      const rec = {};
      if (typeof raw.recovery.activationDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.recovery.activationDate)) rec.activationDate = raw.recovery.activationDate;
      if (R && R.sanitizeAllowed(raw.recovery.allowedPerWeek) != null) rec.allowedPerWeek = R.sanitizeAllowed(raw.recovery.allowedPerWeek);
      if (Array.isArray(raw.recovery.history)) {
        const h = raw.recovery.history.filter((x) => x && typeof x.weekId === "string" && R && R.sanitizeAllowed(x.limit) != null).map((x) => ({ weekId: x.weekId, limit: R.sanitizeAllowed(x.limit), changedAt: x.changedAt || null }));
        if (h.length) rec.history = h;
      }
      if (Object.keys(rec).length) out.recovery = Object.assign({}, state.settings.recovery || {}, rec);
    }
    return out;
  }

  /* ---------------- helpers ---------------- */

  /* ---------------- My Workouts sanitizers ---------------- */

  function mwUpsert(list, record) {
    const i = list.findIndex((x) => x.id === record.id);
    if (i >= 0) list[i] = record; else list.push(record);
  }

  function mwNormName(name) {
    const V = window.Focus && window.Focus.MyWorkoutsValidation;
    if (V) return V.normalizeExerciseName(name);
    return String(name == null ? "" : name).trim().replace(/\s+/g, " ").toLowerCase();
  }

  function sanitizeMwDifficulty(raw) {
    if (raw == null || raw === "") return null;
    const n = Number(raw);
    if (!isFinite(n)) return null;
    return Math.max(1, Math.min(5, Math.floor(n)));
  }

  function sanitizeMwInt(raw, min, max) {
    if (raw == null || raw === "") return null;
    const n = Number(raw);
    if (!isFinite(n)) return null;
    return Math.max(min, Math.min(max, Math.trunc(n)));
  }

  function sanitizeMwWeight(raw, unit) {
    if (raw == null || raw === "") return null;
    const n = Number(raw);
    if (!isFinite(n)) return null;
    const max = String(unit || "").toLowerCase() === "lb" ? 2205 : 1000;
    return Math.round(Math.max(0.1, Math.min(max, n)) * 100) / 100;
  }

  function sanitizeMwExercise(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.id !== "string" || !raw.id) return null;
    const name = String(raw.name == null ? "" : raw.name).trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) return null;
    return {
      id: raw.id, name, norm: mwNormName(name),
      description: String(raw.description || "").slice(0, 2000),
      muscles: Array.isArray(raw.muscles) ? raw.muscles.map((m) => String(m).trim()).filter(Boolean).slice(0, 100) : [],
      difficulty: sanitizeMwDifficulty(raw.difficulty),
      equipment: String(raw.equipment || "").slice(0, 200),
      instructions: String(raw.instructions || "").slice(0, 5000),
      notes: String(raw.notes != null ? raw.notes : raw.personalNotes || "").slice(0, 5000),
      favorite: raw.favorite === true,
      archived: raw.archived === true,
      createdAt: raw.createdAt || nowIso(), updatedAt: raw.updatedAt || nowIso()
    };
  }

  function sanitizeMwEntry(raw, fallbackOrder) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.exerciseId !== "string" || !raw.exerciseId) return null;
    const mode = raw.mode === "reps" || raw.mode === "duration" ? raw.mode : null;
    const reps = mode === "reps" ? sanitizeMwInt(raw.reps, 1, 1000) : null;
    const durationSec = mode === "duration" ? sanitizeMwInt(raw.durationSec, 1, 43200) : null;
    const wNum = sanitizeMwWeight(raw.weight, raw.weightUnit);
    return {
      refId: typeof raw.refId === "string" && raw.refId ? raw.refId : uid(),
      exerciseId: raw.exerciseId, order: isFinite(Number(raw.order)) ? Number(raw.order) : fallbackOrder,
      sets: sanitizeMwInt(raw.sets, 1, 100), mode, reps, durationSec,
      weight: wNum, weightUnit: wNum == null ? null : (String(raw.weightUnit || "").toLowerCase() === "lb" ? "lb" : "kg"),
      notes: String(raw.notes || "").slice(0, 1000)
    };
  }

  function sanitizeMwGroup(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.id !== "string" || !raw.id) return null;
    const name = String(raw.name == null ? "" : raw.name).trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) return null;
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map((e, i) => sanitizeMwEntry(e, i)).filter(Boolean)
      .map((e, i) => Object.assign(e, { order: i }));
    return {
      id: raw.id, name,
      description: String(raw.description || "").slice(0, 2000),
      muscles: Array.isArray(raw.muscles) ? raw.muscles.map((m) => String(m).trim()).filter(Boolean).slice(0, 100) : [],
      difficulty: sanitizeMwDifficulty(raw.difficulty),
      items, favorite: raw.favorite === true, archived: raw.archived === true,
      createdAt: raw.createdAt || nowIso(), updatedAt: raw.updatedAt || nowIso()
    };
  }

  function sanitizeMwPlanItem(raw, fallbackOrder) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.itemId !== "string" || !raw.itemId) return null;
    if (raw.kind !== "group" && raw.kind !== "exercise") return null;
    if (typeof raw.refId !== "string" || !raw.refId) return null;
    let config = null;
    if (raw.kind === "exercise" && raw.config && typeof raw.config === "object") {
      const cMode = raw.config.mode === "reps" || raw.config.mode === "duration" ? raw.config.mode : null;
      const cWeight = sanitizeMwWeight(raw.config.weight, raw.config.weightUnit);
      config = {
        sets: sanitizeMwInt(raw.config.sets, 1, 100),
        mode: cMode,
        reps: cMode === "reps" ? sanitizeMwInt(raw.config.reps, 1, 1000) : null,
        durationSec: cMode === "duration" ? sanitizeMwInt(raw.config.durationSec, 1, 43200) : null,
        weight: cWeight,
        weightUnit: cWeight == null ? null : (String(raw.config.weightUnit || "").toLowerCase() === "lb" ? "lb" : "kg"),
        notes: String(raw.config.notes || "").slice(0, 1000)
      };
    }
    let instance = null;
    if (raw.kind === "group" && raw.instance && typeof raw.instance === "object") {
      instance = {
        groupId: typeof raw.instance.groupId === "string" ? raw.instance.groupId : raw.refId,
        groupName: String(raw.instance.groupName || "").slice(0, 120),
        items: (Array.isArray(raw.instance.items) ? raw.instance.items : [])
          .map((e, i) => sanitizeMwEntry(e, i)).filter(Boolean)
          .map((e, i) => Object.assign(e, { order: i }))
      };
    }
    return {
      itemId: raw.itemId, kind: raw.kind, refId: raw.refId,
      order: isFinite(Number(raw.order)) ? Number(raw.order) : fallbackOrder,
      config: config,
      instance: instance
    };
  }

  function sanitizeMwDay(raw) {
    const d = raw && typeof raw === "object" ? raw : {};
    const items = (Array.isArray(d.items) ? d.items : [])
      .map((it, i) => sanitizeMwPlanItem(it, i)).filter(Boolean)
      .map((it, i) => Object.assign(it, { order: i }));
    const rest = d.rest === true;
    const nickname = String(d.nickname || "").trim().replace(/\s+/g, " ").slice(0, 30);
    return { rest: rest && items.length ? false : rest, notes: String(d.notes || "").slice(0, 1000), nickname, items };
  }

  function sanitizeMwPlan(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.id !== "string" || !raw.id) return null;
    const name = String(raw.name == null ? "" : raw.name).trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) return null;
    const days = [];
    for (let i = 0; i < 7; i++) days.push(sanitizeMwDay(Array.isArray(raw.days) ? raw.days[i] : null));
    return {
      id: raw.id, name,
      description: String(raw.description || "").slice(0, 2000),
      difficulty: sanitizeMwDifficulty(raw.difficulty),
      days, createdAt: raw.createdAt || nowIso(), updatedAt: raw.updatedAt || nowIso()
    };
  }

  function sanitizeMwOverride(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (typeof raw.id !== "string" || !raw.id) return null;
    if (typeof raw.planId !== "string" || !raw.planId) return null;
    if (typeof raw.weekId !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.weekId)) return null;
    const dayIndex = Number(raw.dayIndex);
    if (!Number.isFinite(dayIndex) || Math.floor(dayIndex) !== dayIndex || dayIndex < 0 || dayIndex > 6) return null;
    if (typeof raw.op !== "string" || !raw.op) return null;
    return {
      id: raw.id, planId: raw.planId, weekId: raw.weekId, dayIndex,
      op: raw.op, payload: raw.payload && typeof raw.payload === "object" ? raw.payload : {},
      target: typeof raw.target === "string" && raw.target ? raw.target.slice(0, 200) : "day",
      createdAt: raw.createdAt || nowIso(), updatedAt: raw.updatedAt || nowIso()
    };
  }

  function sanitizeMwExercises(list) { return (Array.isArray(list) ? list : []).map(sanitizeMwExercise).filter(Boolean); }
  function sanitizeMwGroups(list) { return (Array.isArray(list) ? list : []).map(sanitizeMwGroup).filter(Boolean); }
  function sanitizeMwPlans(list) { return (Array.isArray(list) ? list : []).map(sanitizeMwPlan).filter(Boolean); }
  function sanitizeMwOverrides(list) { return (Array.isArray(list) ? list : []).map(sanitizeMwOverride).filter(Boolean); }

  /** Keep only valid ISO dates mapped to non-empty strings (capped length). */
  function sanitizeDayNotes(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach((k) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      if (typeof raw[k] !== "string") return;
      const t = raw[k].trim().slice(0, 1000);
      if (t) out[k] = t;
    });
    return out;
  }

  function byDateThenId(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  function workoutKey(w) {
    return [w.date || "", w.type || "", w.duration == null ? "" : Number(w.duration), w.calories == null ? "" : Number(w.calories)].join("|");
  }
  function measKey(m) {
    return [m.date || "", m.type || "", Number(m.value), m.unit || ""].join("|");
  }

  /** Identity keys that survive human edits: calories/notes and value/notes
   *  are the columns people change, so they are excluded here. */
  function workoutPartialKey(w) {
    if (!w.date) return null;
    return [w.date, w.type || "", w.duration == null ? "" : Number(w.duration)].join("|");
  }
  function measPartialKey(m) {
    if (!m.date) return null;
    return [m.date, m.type || "", m.unit || ""].join("|");
  }
  function partialIndex(records, keyFn) {
    const idx = new Map();
    for (const rec of records) {
      const k = keyFn(rec);
      if (k == null) continue;
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push(rec);
    }
    return idx;
  }

  function workoutDiffers(existing, norm) {
    return existing.date !== norm.date ||
      (existing.type || "") !== (norm.type || "") ||
      (existing.duration ?? null) !== (norm.duration ?? null) ||
      (existing.calories ?? null) !== (norm.calories ?? null) ||
      (existing.notes || "") !== (norm.notes || "");
  }
  function measDiffers(existing, norm) {
    return existing.date !== norm.date ||
      (existing.type || "") !== (norm.type || "") ||
      Number(existing.value) !== Number(norm.value) ||
      (existing.unit || "") !== (norm.unit || "") ||
      (existing.notes || "") !== (norm.notes || "");
  }
  function pickWorkout(norm) {
    return { date: norm.date, type: norm.type, duration: norm.duration, calories: norm.calories, notes: norm.notes };
  }
  function pickMeasurement(norm) {
    return { date: norm.date, type: norm.type, value: norm.value, unit: norm.unit, notes: norm.notes };
  }

  /**
   * Normalize a type string into a stable, idempotent form. Multiple types
   * are comma-separated ("Back, Biceps"): split, trim, drop empties, dedupe,
   * and sort so a human reordering types in Excel ("Biceps, Back") still
   * matches the stored record instead of creating a duplicate.
   * Round-trips are exact because this is applied on both save and import.
   */
  function normalizeTypes(v) {
    const seen = [];
    String(v == null ? "" : v).split(",").forEach((p) => {
      const t = stripTypeEmoji(p);
      if (t && seen.indexOf(t) === -1) seen.push(t);
    });
    return seen.sort().join(", ");
  }

  /** Validate + normalize a raw workout row (from import or seed). */
  function normalizeWorkoutRow(r) {
    if (!r || typeof r !== "object") return null;
    const date = normalizeDate(r.date);
    if (!date) return null;
    const type = normalizeTypes(r.type) || "Other";
    let duration = null;
    let calories = null;
    if (r.duration != null && r.duration !== "") {
      duration = Number(r.duration);
      if (!isFinite(duration) || duration < 0) return null;
    }
    if (r.calories != null && r.calories !== "") {
      calories = Number(r.calories);
      if (!isFinite(calories) || calories < 0) return null;
    }
    return {
      id: typeof r.id === "string" && r.id.trim() ? r.id.trim() : undefined,
      date,
      type,
      duration,
      calories,
      notes: r.notes != null ? String(r.notes) : "",
      createdAt: r.createdAt || undefined,
      updatedAt: r.updatedAt || undefined
    };
  }

  function invalidWorkoutReason(r) {
    if (!r || typeof r !== "object") return tr("domain1.store.importWorkoutNotObject", null, "Workout row is not an object");
    if (!normalizeDate(r.date)) return tr("domain1.store.importWorkoutBadDate", null, "Missing or invalid workout date");
    if (r.duration != null && r.duration !== "") {
      const d = Number(r.duration);
      if (!isFinite(d) || d < 0) return tr("domain1.store.importWorkoutDuration", null, "Workout duration must be zero or greater");
    }
    if (r.calories != null && r.calories !== "") {
      const c = Number(r.calories);
      if (!isFinite(c) || c < 0) return tr("domain1.store.importWorkoutCalories", null, "Workout calories must be zero or greater");
    }
    return tr("domain1.store.importWorkoutInvalid", null, "Invalid workout row");
  }

  function invalidMeasurementReason(r) {
    if (!r || typeof r !== "object") return tr("domain1.store.importMeasurementNotObject", null, "Measurement row is not an object");
    if (!normalizeDate(r.date)) return tr("domain1.store.importMeasurementBadDate", null, "Missing or invalid measurement date");
    if (r.value == null || r.value === "") return tr("domain1.store.importMeasurementValueRequired", null, "Measurement value is required");
    const v = Number(r.value);
    if (!isFinite(v) || v <= 0) return tr("domain1.store.importMeasurementValuePositive", null, "Measurement value must be greater than 0");
    return tr("domain1.store.importMeasurementInvalid", null, "Invalid measurement row");
  }

  /** Validate + normalize a backup rest-day row. */
  function normalizeRestRow(r) {
    if (!r || typeof r !== "object") return null;
    const date = normalizeDate(r.date);
    if (!date) return null;
    return { date, notes: r.notes != null ? String(r.notes).slice(0, 500) : "" };
  }

  function invalidRestReason(r) {
    if (!r || typeof r !== "object") return tr("domain1.store.importRestNotObject", null, "Rest day row is not an object");
    if (!normalizeDate(r.date)) return tr("domain1.store.importRestBadDate", null, "Missing or invalid rest day date");
    return tr("domain1.store.importRestInvalid", null, "Invalid rest day row");
  }

  function normalizeMeasurementRow(r) {
    if (!r || typeof r !== "object") return null;
    const date = normalizeDate(r.date);
    if (!date) return null;
    // A blank Value is invalid — never silently convert it to 0. Physical
    // measurements must also be positive and finite.
    if (r.value == null || r.value === "") return null;
    const value = Number(r.value);
    if (!isFinite(value) || value <= 0) return null;
    const type = r.type != null && String(r.type).trim() !== "" ? String(r.type).trim() : "Weight";
    return {
      id: typeof r.id === "string" && r.id.trim() ? r.id.trim() : undefined,
      date,
      type,
      value,
      unit: r.unit != null ? String(r.unit).trim() : "",
      notes: r.notes != null ? String(r.notes) : "",
      createdAt: r.createdAt || undefined,
      updatedAt: r.updatedAt || undefined
    };
  }

  /** Accept "YYYY-MM-DD" (preferred) plus common spreadsheet formats. */
  function normalizeDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date && !isNaN(v)) return toISODate(v);
    if (typeof v === "number" && isFinite(v)) {
      // Excel serial date
      if (v > 20000 && v < 80000) return toISODate(excelSerialToDate(v));
      return null;
    }
    let s = String(v).trim();
    // "8/7/2026" | "07/08/2026" | "7-Aug-26" etc.
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return pad(m[1], m[2], m[3]);
    m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (m) {
      let a = Number(m[1]), b = Number(m[2]), y = m[3];
      if (y.length === 2) y = (Number(y) > 40 ? "19" : "20") + y;
      // First value > 12 -> it must be the day (d/m/y); second value > 12
      // -> the first is the month (m/d/y); when both are ambiguous, default
      // to day-first (d/m/y), the international convention. The app's own
      // exports always use YYYY-MM-DD, so round-trips are never ambiguous.
      if (a > 12) return pad(y, String(b), String(a));
      if (b > 12) return pad(y, String(a), String(b));
      return pad(y, String(b), String(a));
    }
    m = s.match(/^(\d{1,2})[-\s](\w{3,9})[-\s](\d{2,4})$/i);
    if (m) {
      const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
        .findIndex((x) => x.startsWith(m[2].toLowerCase().slice(0, 3)));
      if (month >= 0) {
        let y = m[3];
        if (y.length === 2) y = (Number(y) > 40 ? "19" : "20") + y;
        return pad(y, String(month + 1), m[1]);
      }
    }
    return null;
  }

  function pad(y, mo, d) {
    return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function toISODate(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function excelSerialToDate(serial) {
    // Excel serial → calendar date, timezone-safe: derive the calendar day
    // from UTC components and rebuild as local midnight.
    const ms = Math.round((serial - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  Store.SETTING_LIMITS = SETTING_LIMITS;
  Store.normalizeWorkoutRow = normalizeWorkoutRow;
  Store.normalizeMeasurementRow = normalizeMeasurementRow;
  Store.normalizeTypes = normalizeTypes;
  Store.workoutKey = workoutKey;
  Store.measKey = measKey;

  window.Focus = window.Focus || {};
  window.Focus.Store = Store;
})();
