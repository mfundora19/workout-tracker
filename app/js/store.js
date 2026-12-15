/* =========================================================================
 * Focus.Store — persistence layer (IndexedDB + in-memory cache)
 * -------------------------------------------------------------------------
 * Everything is loaded into memory once on boot. All reads are synchronous
 * off the cache; every mutation is written through to IndexedDB so changes
 * survive restarts and are safe even if the tab is closed mid-session.
 * ========================================================================= */
(function () {
  "use strict";

  const DB_NAME = "focus-tracker";
  const DB_VERSION = 3;

  /* Curated color-theme ids (mirrors Focus.UI.COLOR_THEMES). */
  const CTHEMES = ["ember", "focus-classic", "monokai", "pulse", "forest", "cyan"];

  let db = null;
  const state = {
    workouts: [],
    measurements: [],
    rests: [],               // [{ date:"YYYY-MM-DD", notes, createdAt, updatedAt }]
    settings: {},          // plain object persisted under key 'app'
    ready: false
  };
  let onChangeCb = null;

  /* ---------------- id & dates ---------------- */

  function uid() {
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }

  function nowIso() { return new Date().toISOString(); }

  /** Strip a leading decorative emoji sequence from a type name
   *  (e.g. "🚶\u200d➡️ Walk" → "Walk"). Covers pictographs, ZWJ chains,
   *  variation selectors, keycaps and arrows. Idempotent and safe for
   *  plain names — a missing/legacy emoji must never create a second,
   *  near-duplicate workout type. */
  const EMOJI_LEAD = /^[\s\ufe00-\ufe0f\u200d\u20e3\u2190-\u2bff\p{Extended_Pictographic}]+/u;
  function stripTypeEmoji(t) {
    return String(t == null ? "" : t).replace(EMOJI_LEAD, "").trim();
  }

  function makeWorkout(data) {
    const t = nowIso();
    return {
      id: data.id || uid(),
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
    return {
      date: data.date,
      notes: data.notes != null ? String(data.notes).slice(0, 500) : "",
      createdAt: data.createdAt || t,
      updatedAt: data.updatedAt || t
    };
  }

  /* ---------------- IndexedDB plumbing ---------------- */

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains("workouts")) {
          const s = d.createObjectStore("workouts", { keyPath: "id" });
          s.createIndex("date", "date");
          s.createIndex("type", "type");
        }
        if (!d.objectStoreNames.contains("measurements")) {
          const s = d.createObjectStore("measurements", { keyPath: "id" });
          s.createIndex("date", "date");
          s.createIndex("type", "type");
        }
        if (!d.objectStoreNames.contains("settings")) {
          d.createObjectStore("settings", { keyPath: "k" });
        }
        // v3: one canonical Rest Day per local calendar date (keyPath date).
        if (!d.objectStoreNames.contains("rests")) {
          d.createObjectStore("rests", { keyPath: "date" });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(store, mode) {
    return db.transaction(store, mode).objectStore(store);
  }

  function getAll(store) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readonly").getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => reject(r.error);
    });
  }

  function put(store, value) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").put(value);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error);
    });
  }

  function del(store, id) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").delete(id);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error);
    });
  }

  function bulkPut(store, values) {
    if (!values.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, "readwrite");
      const os = t.objectStore(store);
      values.forEach((v) => os.put(v));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  }

  function clearStore(store) {
    return new Promise((resolve, reject) => {
      const r = tx(store, "readwrite").clear();
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error);
    });
  }

  /* ---------------- settings ---------------- */

  function loadSettings() {
    return new Promise((resolve, reject) => {
      const r = tx("settings", "readonly").get("app");
      r.onsuccess = () => resolve(r.result ? r.result.value : {});
      r.onerror = () => reject(r.error);
    });
  }

  function saveSettings() {
    return put("settings", { k: "app", value: state.settings });
  }

  /* ---------------- public API ---------------- */

  const Store = {

    get workouts() { return state.workouts; },
    get measurements() { return state.measurements; },
    get rests() { return state.rests; },
    get settings() { return state.settings; },
    get ready() { return state.ready; },

    /** Boot: open DB, load everything into memory. */
    async init() {
      await openDB();
      let rests = [];
      try { rests = await getAll("rests"); } catch (e) { rests = []; /* pre-v3 database: store created on upgrade */ }
      const [w, m, s] = await Promise.all([getAll("workouts"), getAll("measurements"), loadSettings()]);
      state.workouts = w.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
      state.measurements = m.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
      state.rests = (rests || []).filter((r) => r && typeof r.date === "string").sort((a, b) => a.date < b.date ? -1 : 1);
      const defaults = { theme: null, selectedYear: null, lastBackupAt: null, lastBackupReminderAt: null, seedVersion: 0, weightUnit: "lb", sex: "male", height: null, heightUnit: "cm", age: null, neck: null, neckUnit: "cm", ctheme: "ember", accent: "violet", animations: true, backupReminder: true, backupReminderDays: 10, workoutReminder: false, workoutReminderTime: "18:00", weekStartsOn: "monday", customTypes: [], removedTypes: [], dayNotes: {}, goals: { calPerDay: null, durPerDay: null, workoutsPerWeek: null } };
      state.settings = Object.assign({}, defaults, s);
      // Color theme: retired Blaze/Custom ids migrate to Cyan. Installs with
      // no ctheme (or a stale value) fall back to Ember, the default theme.
      // A stored Focus Classic is kept as-is. Any stored customPalette from
      // the retired Custom theme is dropped.
      // The legacy `accent` key is left untouched (harmless) but no longer read.
      if (state.settings.ctheme === "blaze" || state.settings.ctheme === "custom") state.settings.ctheme = "cyan";
      if (!CTHEMES.includes(state.settings.ctheme)) state.settings.ctheme = "ember";
      if ("customPalette" in state.settings) delete state.settings.customPalette;
      if (state.settings.weekStartsOn !== "sunday" && state.settings.weekStartsOn !== "monday") state.settings.weekStartsOn = "monday";
      state.settings.goals = Object.assign({}, defaults.goals, s.goals || {});
      state.settings.dayNotes = sanitizeDayNotes(state.settings.dayNotes);

      // ----- Weekly Recovery activation (v3, idempotent) -----
      // The recovery system begins the first time the app boots after this
      // implementation. The activation local date is generated once and
      // preserved; dates before it are outside recovery tracking (PRE).
      const R = (window.Focus && window.Focus.Recovery) || null;
      const localToday = toISODate(new Date());
      let recoveryTouched = false;
      if (!state.settings.recovery || typeof state.settings.recovery !== "object" || !state.settings.recovery.activationDate) {
        const fresh = R ? R.defaultRecovery(localToday, state.settings.weekStartsOn || "monday") : { enabled: true, activationDate: localToday, allowedPerWeek: 1, history: [], version: 1 };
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
        if (JSON.stringify(norm) !== JSON.stringify(state.settings.recovery)) {
          state.settings.recovery = norm;
          recoveryTouched = true;
        }
      }
      // Deduplicate rest records by date (one canonical state per day).
      const rSeen = new Set();
      const cleanRests = [];
      for (const r of state.rests) {
        if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || rSeen.has(r.date)) continue;
        rSeen.add(r.date);
        cleanRests.push({ date: r.date, notes: r.notes != null ? String(r.notes).slice(0, 500) : "", createdAt: r.createdAt || nowIso(), updatedAt: r.updatedAt || nowIso() });
      }
      if (cleanRests.length !== state.rests.length) {
        state.rests = cleanRests;
        try { await bulkPut("rests", state.rests); } catch (e) { /* read-only context */ }
        recoveryTouched = true;
      }

      // ----- one-time integrity pass over stored data -----
      // IDs are structurally unique in IndexedDB (keyPath "id"), but this
      // migration is a belt-and-braces guarantee: assign a stable ID to any
      // legacy record that lacks one, normalize legacy type strings (e.g.
      // an emoji embedded in a custom type → "🚶➡️ Walk" → "Walk"), drop
      // duplicate IDs, then persist only what actually changed.
      let touched = 0;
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
      if (touched || recoveryTouched) {
        await bulkPut("workouts", state.workouts);
        await bulkPut("measurements", state.measurements);
        await saveSettings();
      }
      const diag = this.diagnostics();
      if (!diag.healthy || diag.nearDuplicates) {
        console.info("[Focus] data integrity check", diag);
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

    /** Register a callback invoked after any data mutation. */
    onChange(cb) { onChangeCb = cb; },

    notify() { if (onChangeCb) onChangeCb(); },

    /* ----- workouts (persist first, then update memory) ----- */
    async addWorkout(data) {
      const w = makeWorkout(data);
      await put("workouts", w);
      state.workouts.push(w);
      state.workouts.sort(byDateThenId);
      this.notify();
      return w;
    },
    async updateWorkout(id, patch) {
      const w = state.workouts.find((x) => x.id === id);
      if (!w) return null;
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
      await del("workouts", id);
      state.workouts = state.workouts.filter((x) => x.id !== id);
      this.notify();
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
     *  weeks keep their historical limit. Existing rests are grandfathered. */
    async setAllowedRest(limit) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error("Recovery engine unavailable.");
      const n = R.sanitizeAllowed(limit);
      if (n == null) throw new Error("Allowed Rest Days must be a whole number from 0 to 6.");
      const rec = this.getRecovery();
      const localToday = toISODate(new Date());
      const weekStartsOn = state.settings.weekStartsOn || "monday";
      const wid = R.weekIdOf(localToday, weekStartsOn);
      rec.allowedPerWeek = n;
      const hist = (rec.history || []).filter((h) => h && h.weekId !== wid);
      hist.push({ weekId: wid, limit: n, changedAt: nowIso() });
      hist.sort((a, b) => a.weekId < b.weekId ? -1 : 1);
      rec.history = hist;
      state.settings.recovery = rec;
      await saveSettings();
      this.notify();
      return rec;
    },
    /** Validated REST creation. Returns { ok, code, message, ... }. */
    async addRest(data, opts) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error("Recovery engine unavailable.");
      const date = (data && data.date) || "";
      if (!R.validISO(date)) return { ok: false, code: "INVALID_DATE", message: "Pick a valid date." };
      const notes = data.notes != null ? String(data.notes).slice(0, 500) : "";
      const verdict = R.canRegisterRest(date, Object.assign(this.recoveryCtx(), opts || {}));
      if (!verdict.ok) return verdict;
      const rec = makeRest({ date, notes });
      await put("rests", rec);
      state.rests = [...state.rests.filter((r) => r.date !== date), rec].sort((a, b) => a.date < b.date ? -1 : 1);
      this.notify();
      return Object.assign({ ok: true, record: rec }, verdict);
    },
    async updateRest(date, patch) {
      const r = state.rests.find((x) => x.date === date);
      if (!r) return null;
      const updated = Object.assign({}, r, { notes: patch && patch.notes != null ? String(patch.notes).slice(0, 500) : r.notes, updatedAt: nowIso() });
      await put("rests", updated);
      state.rests = state.rests.map((x) => x.date === date ? updated : x);
      this.notify();
      return updated;
    },
    async deleteRest(date) {
      await del("rests", date);
      state.rests = state.rests.filter((x) => x.date !== date);
      this.notify();
    },
    /** REST -> WORKOUT conversion: remove rest, add workout atomically. */
    async convertRestToWorkout(date, workoutData) {
      const existing = state.rests.find((x) => x.date === date);
      const notes = workoutData && workoutData.notes ? workoutData.notes : (existing ? existing.notes : "");
      const w = makeWorkout(Object.assign({}, workoutData, { date, notes }));
      await put("workouts", w);
      if (existing) await del("rests", date);
      state.workouts.push(w);
      state.workouts.sort(byDateThenId);
      if (existing) state.rests = state.rests.filter((x) => x.date !== date);
      this.notify();
      return w;
    },
    /** WORKOUT -> REST conversion (validated, notes preserved). */
    async convertWorkoutToRest(date, opts) {
      const R = (window.Focus && window.Focus.Recovery) || null;
      if (!R) throw new Error("Recovery engine unavailable.");
      const verdict = R.canRegisterRest(date, Object.assign(this.recoveryCtx(), { allowConvert: true }, opts || {}));
      if (!verdict.ok) return verdict;
      const dayWorkouts = state.workouts.filter((w) => w.date === date);
      const notes = dayWorkouts.map((w) => w.notes).filter(Boolean).join(" · ").slice(0, 500);
      const t = db.transaction(["workouts", "rests"], "readwrite");
      await new Promise((resolve, reject) => {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        const wo = t.objectStore("workouts");
        const ro = t.objectStore("rests");
        dayWorkouts.forEach((w) => wo.delete(w.id));
        ro.put(makeRest({ date, notes }));
      });
      state.workouts = state.workouts.filter((w) => w.date !== date);
      state.rests = [...state.rests.filter((r) => r.date !== date), makeRest({ date, notes })].sort((a, b) => a.date < b.date ? -1 : 1);
      this.notify();
      return Object.assign({ ok: true }, verdict);
    },

    /* ----- measurements ----- */
    async addMeasurement(data) {
      const m = makeMeasurement(data);
      await put("measurements", m);
      // Immutable update: new array reference so memoized engine calls re-run.
      state.measurements = [...state.measurements, m].sort(byDateThenId);
      this.notify();
      return m;
    },
    async updateMeasurement(id, patch) {
      const m = state.measurements.find((x) => x.id === id);
      if (!m) return null;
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
      await del("measurements", id);
      state.measurements = state.measurements.filter((x) => x.id !== id);
      this.notify();
    },

    /* ----- settings ----- */
    async setSetting(key, value) {
      state.settings[key] = value;
      await saveSettings();
    },
    async setSettings(obj) {
      Object.assign(state.settings, obj);
      await saveSettings();
    },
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
    /* ----- seed ----- */
    /** Load built-in historical data once (idempotent, dedup-safe). */
    async seedIfNeeded() {
      const v = window.FocusSeed && FocusSeed.version ? FocusSeed.version : 0;
      if (state.settings.seedVersion >= v) return { loaded: false, reason: "already-seeded" };
      if (!window.FocusSeed) return { loaded: false, reason: "no-seed" };
      const res = await this.importRecords(
        FocusSeed.workouts.map((w) => ({ ...w, type: w.type || "Other" })),
        FocusSeed.measurements || []
      );
      state.settings.seedVersion = v;
      await saveSettings();
      this.notify();
      return { loaded: res.added > 0, added: res.added };
    },

    /**
     * Plan an import without touching any state. Returns a plan object:
     * { workouts: { added:[], updated:[{existing, norm}], skipped, invalid },
     *   measurements: { ... }, totals: { added, updated, skipped, invalid } }
     * Matching precedence: stable ID (with content diff -> update), else
     * date+type+duration+calories (workouts) / date+type+value+unit (measurements).
     */
        planImport(workoutRows, measurementRows) {
    const plan = {
      workouts: { added: [], updated: [], skipped: 0, invalid: 0, conflicts: [] },
      measurements: { added: [], updated: [], skipped: 0, invalid: 0 }
    };
    // A workout and a rest day can never share a date: rows that would
    // create that overlap are conflicts, never silent overwrites. They are
    // listed in the preview and skipped — convert the rest day in the
    // Calendar first, then import again.
    const restSet = new Set(state.rests.map((r) => r.date));
    const restConflict = (norm, existing) => restSet.has(norm.date) && (!existing || existing.date !== norm.date)
      ? { date: norm.date, type: norm.type, reason: `${norm.date} already has a Rest Day` }
      : null;

      const wById = new Map(state.workouts.map((w) => [w.id, w]));
      const wByKey = new Map(state.workouts.map((w) => [workoutKey(w), w]));
      const wByPartial = partialIndex(state.workouts, workoutPartialKey);
      for (const r of workoutRows) {
        const norm = normalizeWorkoutRow(r);
        if (!norm) { plan.workouts.invalid++; continue; }
        if (norm.id && wById.has(norm.id)) {
          const existing = wById.get(norm.id);
          const conflict = restConflict(norm, existing);
          if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
          if (workoutDiffers(existing, norm)) plan.workouts.updated.push({ existing, norm });
          else plan.workouts.skipped++;
          continue;
        }
        if (wByKey.has(workoutKey(norm))) { plan.workouts.skipped++; continue; }
        // No stable ID and no identical record: a human-edited row (e.g. the
        // calories or notes column changed in Excel) still names the same
        // workout via date+type+duration. Only when that identifies exactly
        // one existing record do we treat it as an update; anything ambiguous
        // is added as new so data is never silently overwritten.
        const pk = workoutPartialKey(norm);
        const candidates = pk == null ? [] : (wByPartial.get(pk) || []);
        if (candidates.length === 1) {
          const existing = candidates[0];
          const conflict = restConflict(norm, existing);
          if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
          plan.workouts.updated.push({ existing, norm });
          wByKey.delete(workoutKey(existing));
          wByKey.set(workoutKey(norm), { exists: true });
          continue;
        }
        const conflict = restConflict(norm, null);
        if (conflict) { plan.workouts.conflicts.push(conflict); continue; }
        plan.workouts.added.push(norm);
        wById.set(norm.id || "new-" + plan.workouts.added.length, {});
        wByKey.set(workoutKey(norm), { exists: true });
        if (pk != null) { if (!wByPartial.has(pk)) wByPartial.set(pk, []); wByPartial.get(pk).push(norm); }
      }

      const mById = new Map(state.measurements.map((m) => [m.id, m]));
      const mByKey = new Map(state.measurements.map((m) => [measKey(m), m]));
      const mByPartial = partialIndex(state.measurements, measPartialKey);
      for (const r of measurementRows) {
        const norm = normalizeMeasurementRow(r);
        if (!norm) { plan.measurements.invalid++; continue; }
        if (norm.id && mById.has(norm.id)) {
          const existing = mById.get(norm.id);
          if (measDiffers(existing, norm)) plan.measurements.updated.push({ existing, norm });
          else plan.measurements.skipped++;
          continue;
        }
        if (mByKey.has(measKey(norm))) { plan.measurements.skipped++; continue; }
        const pk = measPartialKey(norm);
        const candidates = pk == null ? [] : (mByPartial.get(pk) || []);
        if (candidates.length === 1) {
          const existing = candidates[0];
          plan.measurements.updated.push({ existing, norm });
          mByKey.delete(measKey(existing));
          mByKey.set(measKey(norm), { exists: true });
          continue;
        }
        plan.measurements.added.push(norm);
        mById.set(norm.id || "new-" + plan.measurements.added.length, {});
        mByKey.set(measKey(norm), { exists: true });
        if (pk != null) { if (!mByPartial.has(pk)) mByPartial.set(pk, []); mByPartial.get(pk).push(norm); }
      }

      plan.totals = {
        added: plan.workouts.added.length + plan.measurements.added.length,
        updated: plan.workouts.updated.length + plan.measurements.updated.length,
        skipped: plan.workouts.skipped + plan.measurements.skipped,
        invalid: plan.workouts.invalid + plan.measurements.invalid,
        conflicts: plan.workouts.conflicts.length
      };
      return plan;
    },

    /**
     * Execute a planned import (or re-plan + execute from raw rows).
     * Never destroys data: identical records are skipped, ID-matched records
     * with different content are updated, everything else is added.
     */
        async importRecords(workoutRows, measurementRows) {
    const plan = this.planImport(workoutRows, measurementRows);
    const result = { added: 0, updated: 0, skipped: 0, invalid: 0, conflicts: plan.workouts.conflicts.length, workouts: [], measurements: [] };

      const addedW = plan.workouts.added.map((n) => makeWorkout(n));
      const addedM = plan.measurements.added.map((n) => makeMeasurement(n));

      // Persist first, then touch memory, so a storage failure never leaves
      // the two out of sync.
      if (addedW.length) await bulkPut("workouts", addedW);
      if (addedM.length) await bulkPut("measurements", addedM);

      if (plan.workouts.updated.length) {
        plan.workouts.updated.forEach(({ existing, norm }) => {
          Object.assign(existing, pickWorkout(norm), { updatedAt: nowIso() });
        });
        await bulkPut("workouts", plan.workouts.updated.map((u) => u.existing));
      }
      if (plan.measurements.updated.length) {
        plan.measurements.updated.forEach(({ existing, norm }) => {
          Object.assign(existing, pickMeasurement(norm), { updatedAt: nowIso() });
        });
        await bulkPut("measurements", plan.measurements.updated.map((u) => u.existing));
      }

      if (addedW.length || addedM.length) {
        state.workouts = state.workouts.concat(addedW).sort(byDateThenId);
        state.measurements = state.measurements.concat(addedM).sort(byDateThenId);
      }

      result.added = addedW.length + addedM.length;
      result.updated = plan.workouts.updated.length + plan.measurements.updated.length;
      result.skipped = plan.totals.skipped;
      result.invalid = plan.totals.invalid;
      result.workouts = addedW;
      result.measurements = addedM;
      this.notify();
      return result;
    },

    /* ----- backup ----- */
    exportBackup() {
      return {
        app: "focus",
        kind: "backup",
        version: 1,
        exportedAt: nowIso(),
        settings: Object.assign({}, state.settings, {
          goals: Object.assign({}, state.settings.goals),
          customTypes: (state.settings.customTypes || []).slice(),
          removedTypes: (state.settings.removedTypes || []).slice(),
          dayNotes: Object.assign({}, state.settings.dayNotes || {}),
          recovery: Object.assign({}, state.settings.recovery, { history: ((state.settings.recovery && state.settings.recovery.history) || []).slice() })
        }),
        workouts: state.workouts.map((workout) => Object.assign({}, workout)),
        measurements: state.measurements.map((measurement) => Object.assign({}, measurement)),
        rests: state.rests.map((r) => Object.assign({}, r))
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
     *  added/updated and the exported preferences are restored. */
    async importBackup(obj) {
      if (!obj || (obj.app !== "focus" && obj.app !== "pulse") || !Array.isArray(obj.workouts) || !Array.isArray(obj.measurements)) {
        throw new Error("This file is not a valid Focus backup.");
      }
      const prefs = this.planBackupSettings(obj.settings);
      const result = await this.importRecords(obj.workouts, obj.measurements);
      if (Array.isArray(obj.rests)) {
        for (const r of obj.rests) {
          if (!r || typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
          if (state.rests.some((x) => x.date === r.date)) continue;
          if (state.workouts.some((w) => w.date === r.date)) continue; // never coexist
          const rec = makeRest(r);
          try { await put("rests", rec); state.rests.push(rec); } catch (e) { /* keep going */ }
        }
        state.rests.sort((a, b) => a.date < b.date ? -1 : 1);
      }
      if (prefs.changed.length) {
        Object.assign(state.settings, prefs.values);
        await saveSettings();
        this.notify();
      }
      result.settingsRestored = prefs.changed;
      return result;
    },

    /* ----- reset ----- */
    async resetAll() {
      await Promise.all([clearStore("workouts"), clearStore("measurements"), clearStore("rests")]);
      state.workouts = [];
      state.measurements = [];
      state.rests = [];
      state.settings.dayNotes = {};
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
    const num = (v) => {
      if (v == null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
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
    putEnum("backupReminderUnit", ["days", "weeks", "years"]);
    if (/^\d{2}:\d{2}$/.test(raw.workoutReminderTime || "")) put("workoutReminderTime", raw.workoutReminderTime);
    ["height", "age", "neck", "backupReminderDays"].forEach((k) => {
      if (k in raw) put(k, num(raw[k]));
    });
    ["animations", "backupReminder", "workoutReminder"].forEach((k) => {
      if (typeof raw[k] === "boolean") put(k, raw[k]);
    });
    if (Array.isArray(raw.customTypes)) put("customTypes", raw.customTypes.map(stripTypeEmoji).filter(Boolean));
    if (Array.isArray(raw.removedTypes)) put("removedTypes", raw.removedTypes.map(stripTypeEmoji).filter(Boolean));
    if (raw.dayNotes && typeof raw.dayNotes === "object") put("dayNotes", sanitizeDayNotes(raw.dayNotes));
    if (raw.goals && typeof raw.goals === "object") {
      const g = raw.goals;
      out.goals = {
        calPerDay: num(g.calPerDay),
        durPerDay: num(g.durPerDay),
        workoutsPerWeek: num(g.workoutsPerWeek),
        weight: num(g.weight),
        goalWeightUnit: ["kg", "lb"].includes(g.goalWeightUnit) ? g.goalWeightUnit : null
      };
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

  function normalizeMeasurementRow(r) {
    if (!r || typeof r !== "object") return null;
    const date = normalizeDate(r.date);
    if (!date) return null;
    // A blank Value is invalid — never silently convert it to 0.
    if (r.value == null || r.value === "") return null;
    const value = Number(r.value);
    if (!isFinite(value)) return null;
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

  Store.normalizeWorkoutRow = normalizeWorkoutRow;
  Store.normalizeMeasurementRow = normalizeMeasurementRow;
  Store.normalizeTypes = normalizeTypes;
  Store.workoutKey = workoutKey;
  Store.measKey = measKey;

  window.Focus = window.Focus || {};
  window.Focus.Store = Store;
})();
