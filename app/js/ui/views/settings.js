/* =========================================================================
 * Focus.UI — settings view
 * -------------------------------------------------------------------------
 * Profile, preferences, goals, notifications, data & privacy and
 * about tabs plus the appearance theme cards.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/settings.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;
  const COLOR_THEMES = Focus.UI.COLOR_THEMES;
  const currentCtheme = Focus.UI.currentCtheme;
  const toast = Focus.UI.toast;
  const openInfoPop = Focus.UI.openInfoPop;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => {
    const i = I();
    return i && typeof i.t === "function" ? i.t(key, params) : key;
  };
  const fmtNum = (value, opts) => {
    const i = I();
    if (i && typeof i.formatNumber === "function") return i.formatNumber(value, opts);
    return String(value);
  };
  const reminderUnitLabel = (unit, count) => {
    const base = "views2.settings.reminder.unit." + (REMINDER_MAX[unit] ? unit : "days");
    return tr(base + (count === 1 ? ".one" : ".other"));
  };

  /* ---------------- settings input rules ----------------
   * Every free-number field in Settings is checked against a realistic
   * range. Invalid values are never saved. The field is marked and the user
   * sees the accepted range and the reason. */
  const SETTING_LIMITS = Focus.Store.SETTING_LIMITS;

  function fieldErrorHost(input) {
    return input.closest(".goal-field") || input.closest(".setting-row") || (input.closest(".input-with-unit") || input).parentElement;
  }

  /* Validation errors survive Settings re-renders (language switch) and are
   * re-translated when the text is resolved: field id -> spec/factory for t(). */
  const fieldErrors = new Map();

  function paintFieldError(input, message) {
    if (!input) return;
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    const host = fieldErrorHost(input);
    if (!host) return;
    let el = host.querySelector('.field-error[data-for="' + input.id + '"]');
    if (!el) {
      el = document.createElement("p");
      el.className = "field-error";
      el.dataset.for = input.id;
      el.setAttribute("role", "alert");
      host.appendChild(el);
    }
    el.textContent = message;
  }

  /** Mark a field invalid and show the explanation right under it. `spec` is
   *  an i18n key/params object or a factory returning one, so a language switch
   *  can rebuild the same error in the new language. */
  function showFieldError(input, message, spec) {
    if (!input) return;
    if (input.id) fieldErrors.set(input.id, spec != null ? spec : message);
    paintFieldError(input, message);
  }

  function clearFieldError(input) {
    if (!input) return;
    if (input.id) fieldErrors.delete(input.id);
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    const host = fieldErrorHost(input);
    if (!host) return;
    const el = host.querySelector('.field-error[data-for="' + input.id + '"]');
    if (el) el.remove();
  }

  function clearSettingsErrors() {
    fieldErrors.clear();
    const root = document.getElementById("settingsBody");
    if (!root) return;
    root.querySelectorAll(".field-error").forEach((el) => el.remove());
    root.querySelectorAll(".is-invalid").forEach((el) => {
      el.classList.remove("is-invalid");
      el.removeAttribute("aria-invalid");
    });
  }

  function reapplyFieldErrors() {
    const root = document.getElementById("settingsBody");
    if (!root) return;
    fieldErrors.forEach((spec, id) => {
      const input = document.getElementById(id);
      if (!input || !root.contains(input)) return;
      const rec = typeof spec === "function" ? spec() : spec;
      const msg = rec && typeof rec === "object" && rec.key ? tr(rec.key, rec.params) : (typeof rec === "string" ? rec : "");
      if (msg) paintFieldError(input, msg);
    });
  }

  /* Keep keyboard focus on the equivalent Settings control after a re-render. */
  function captureSettingsFocus(el) {
    const root = document.getElementById("settingsBody");
    if (!el || el === document.body || !root || !root.contains(el)) return null;
    return { id: el.id || "", action: (el.dataset && el.dataset.action) || "", dataset: Object.assign({}, el.dataset || {}) };
  }

  function restoreSettingsFocus(snap) {
    if (!snap) return;
    const root = document.getElementById("settingsBody");
    if (!root) return;
    let target = null;
    if (snap.id) {
      const byId = document.getElementById(snap.id);
      if (byId && root.contains(byId)) target = byId;
    }
    if (!target && snap.action) {
      const same = Array.from(root.querySelectorAll('[data-action="' + snap.action + '"]'));
      const keys = Object.keys(snap.dataset);
      target = same.find((el) => {
        if (!el.dataset || !el.getClientRects().length) return false;
        const ek = Object.keys(el.dataset);
        return ek.length === keys.length && keys.every((k) => el.dataset[k] === snap.dataset[k]);
      }) || null;
    }
    if (!target && snap.action === "set-ctheme") target = root.querySelector('[data-action="toggle-ctheme"]');
    if (!target) target = root.querySelector(".settings-tabs .chip.is-active");
    if (target && typeof target.focus === "function") {
      try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  /** Convert a typed setting value to another unit, rounding to one decimal
   *  and clamping only when the source value is valid in its current unit, so
   *  an accepted boundary stays valid across profile and goal unit switches. */
  function convertSettingValue(value, from, to, limKey) {
    const v = Number(value);
    if (!isFinite(v) || v <= 0 || from === to) return null;
    const converted = St().convertTo(v, from, to);
    if (converted == null) return null;
    let rounded = Math.round(converted * 10) / 10;
    const fromLim = SETTING_LIMITS[limKey] && SETTING_LIMITS[limKey][from];
    const toLim = SETTING_LIMITS[limKey] && SETTING_LIMITS[limKey][to];
    if (toLim && (!fromLim || (v >= fromLim.min && v <= fromLim.max))) {
      rounded = Math.max(toLim.min, Math.min(toLim.max, rounded));
    }
    return rounded;
  }

  /* =====================================================================
   * SETTINGS
   * =================================================================== */

    /* Moved to ui/core.js: COLOR_THEMES, currentCtheme. */

  /** One theme card: mini palette mock + name + selected state. `action`
   *  overrides the click behavior — the collapsed picker reuses the active
   *  card as its expand toggle. */
  function themeCardHTML(t, current, action) {
    const p = t.preview;
    const active = t.id === current;
    const tag = tr("views2.settings.theme.tag." + t.id);
    return `<button type="button" class="theme-card${active ? " is-active" : ""}" data-action="${action || "set-ctheme"}" data-ctheme="${t.id}" role="radio" aria-checked="${active ? "true" : "false"}" tabindex="${active ? "0" : "-1"}" aria-label="${esc(tr("views2.settings.theme.aria", { name: t.name }))}">` +
      `<span class="tc-check" aria-hidden="true">✓</span>` +
      `<span class="theme-preview" aria-hidden="true" style="--pv-bg:${p.bg};--pv-surface:${p.surface};--pv-text:${p.text};--pv-accent:${p.accent};--pv-accent2:${p.accent2}">` +
      `<span class="pv-nav"><span class="pv-dot"></span><span class="pv-line" style="width:55%"></span></span>` +
      `<span class="pv-body"><span class="pv-bar" style="height:70%;background:${p.accent}"></span>` +
      `<span class="pv-bar" style="height:45%;background:${p.accent2}"></span>` +
      `<span class="pv-side"><span class="pv-line" style="width:100%"></span><span class="pv-line" style="width:70%"></span></span></span></span>` +
      `<span class="tc-name">${esc(t.name)}</span><span class="tc-tag">${esc(tag === "views2.settings.theme.tag." + t.id ? t.tag : tag)}</span></button>`;
  }

  /* Per-unit maximum interval for the backup reminder. */
  const REMINDER_MAX = { days: 365, weeks: 52, years: 10 };
  /* Settings sections (tabs). Existing settings are migrated into these —
   * nothing is dropped, only regrouped. */
  const SETTINGS_TABS = [
    ["profile", "views2.settings.tab.profile"],
    ["data", "views2.settings.tab.data"],
    ["profiles", "views2.settings.tab.profiles"],
    ["preferences", "views2.settings.tab.preferences"],
    ["goals", "views2.settings.tab.goals"],
    ["recovery", "views2.settings.tab.recovery"],
    ["notifications", "views2.settings.tab.notifications"],
    ["about", "views2.settings.tab.about"]
  ];
  function privacyHTML() {
    return `
    <b>${esc(tr("views2.settings.privacy.title"))}</b>
    <ul class="info-list">
      <li>${esc(tr("views2.settings.privacy.noAccount"))}</li>
      <li>${esc(tr("views2.settings.privacy.noDataSent"))}</li>
      <li>${esc(tr("views2.settings.privacy.localOnly"))}</li>
      <li>${tr("views2.settings.privacy.moveData")}</li>
    </ul>`;
  }

  /** Optional Storage Manager row (shown only when the browser supports it).
   *  Requesting persistent storage is a user action; it never runs at boot. */
  function storageProtectionRowHTML() {
    const P = window.Focus && window.Focus.Pwa;
    if (!P || typeof P.storageSupported !== "function" || !P.storageSupported()) return "";
    return `<div class="setting-row">
      <div class="setting-label"><b>${esc(tr("views2.settings.storage.title"))}</b><span>${esc(tr("views2.settings.storage.desc"))}</span></div>
      <div class="pwa-storage-ctl">
        <span class="stat-pill" id="pwaStorageStatus">${esc(tr("views2.settings.storage.checking"))}</span>
        <button type="button" class="btn btn-sm btn-ghost" id="pwaPersistBtn" data-action="pwa-protect-storage" hidden>${esc(tr("views2.settings.storage.protect"))}</button>
      </div>
    </div>`;
  }

  function refreshStorageProtectionUI() {
    const statusEl = document.getElementById("pwaStorageStatus");
    const btn = document.getElementById("pwaPersistBtn");
    const P = window.Focus && window.Focus.Pwa;
    if (!statusEl || !P || typeof P.storageInfo !== "function") return;
    P.storageInfo().then((info) => {
      if (!statusEl.isConnected) return;
      if (!info || !info.supported) { statusEl.textContent = tr("views2.settings.storage.notAvailable"); return; }
      statusEl.textContent = info.persisted ? tr("views2.settings.storage.protected") : tr("views2.settings.storage.bestEffort");
      if (btn) btn.hidden = !!info.persisted;
      if (info.usage != null) {
        const kb = Math.round(info.usage / 1024);
        const size = kb < 1024
          ? fmtNum(Math.max(1, kb)) + " KB"
          : fmtNum(info.usage / 1048576, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB";
        statusEl.title = tr("views2.settings.storage.usageTitle", { size });
      }
    }).catch(() => { if (statusEl.isConnected) statusEl.textContent = tr("views2.settings.storage.unavailable"); });
  }

  /** Keep a length input physically the same when its unit toggles
   *  (175 cm -> 68.9 in), instead of turning 175 cm into 175 inches. */
  function bindLengthUnitConversion(inputId, unitId, limKey) {
    const input = document.getElementById(inputId);
    const unit = document.getElementById(unitId);
    if (!input || !unit) return;
    const unitVal = () => unit.value === "in" ? "in" : "cm";
    const syncLimits = () => {
      const lim = SETTING_LIMITS[limKey][unitVal()];
      input.min = String(lim.min);
      input.max = String(lim.max);
      input.title = tr("views2.settings.limit.between", { min: fmtNum(lim.min), max: fmtNum(lim.max), unit: unitVal() });
    };
    unit.dataset.prev = unitVal();
    syncLimits();
    unit.addEventListener("change", () => {
      const from = unit.dataset.prev === "in" ? "in" : "cm";
      const to = unitVal();
      const v = parseFloat(input.value);
      if (isFinite(v) && v > 0 && from !== to) {
        const converted = convertSettingValue(v, from, to, limKey);
        if (converted != null) input.value = String(converted);
      }
      unit.dataset.prev = to;
      syncLimits();
      clearFieldError(input);
    });
  }

  /** Target weight: keep the same physical weight when its unit toggles and
   *  refresh the min/max hints for the selected unit. */
  function bindGoalWeightUnit() {
    const input = document.getElementById("goalWeight");
    const unit = document.getElementById("goalWeightUnit");
    if (!input || !unit) return;
    const syncLimits = () => {
      const lim = SETTING_LIMITS.weight[unit.value === "kg" ? "kg" : "lb"];
      input.min = String(lim.min);
      input.max = String(lim.max);
      input.title = tr("views2.settings.limit.between", { min: fmtNum(lim.min), max: fmtNum(lim.max), unit: unit.value });
    };
    unit.dataset.prev = unit.value === "kg" ? "kg" : "lb";
    syncLimits();
    unit.addEventListener("change", () => {
      const from = unit.dataset.prev === "kg" ? "kg" : "lb";
      const to = unit.value === "kg" ? "kg" : "lb";
      const v = parseFloat(input.value);
      if (isFinite(v) && v > 0 && from !== to) {
        const converted = convertSettingValue(v, from, to, "weight");
        if (converted != null) input.value = String(converted);
      }
      unit.dataset.prev = to;
      syncLimits();
      clearFieldError(input);
    });
  }

  /** Goals tab: Rest days previews the complement of Weekly workouts
   *  (7 - workouts). The Recovery tab changes the allowance directly. */
  function bindGoalRestPreview() {
    const wk = document.getElementById("goalWk");
    const rest = document.getElementById("goalRest");
    if (!wk || !rest) return;
    const sync = () => {
      const raw = wk.value.trim();
      const v = Number(raw);
      const valid = raw !== "" && Number.isInteger(v) && v >= SETTING_LIMITS.workoutsPerWeek.min && v <= SETTING_LIMITS.workoutsPerWeek.max;
      rest.value = valid ? String(7 - v) : "";
    };
    wk.addEventListener("input", sync);
  }

  /** Weekly Recovery card: allowance 0-6, current-week usage, activation.
   *  Completed weeks keep their historical limit; lowering the limit never
   *  invalidates existing Rest Days, it only blocks new ones. */
  function recoveryCardHTML() {
    const R = window.Focus && window.Focus.Recovery;
    const rec = (Store().getRecovery ? Store().getRecovery() : null) || { activationDate: null, allowedPerWeek: 1, history: [] };
    const weekStartsOn = Store().settings.weekStartsOn === "sunday" ? "sunday" : "monday";
    const today = St().todayISO();
    const limit = R ? R.getPolicyForWeek(today, rec, weekStartsOn) : (rec.allowedPerWeek || 1);
    const wid = R ? R.weekIdOf(today, weekStartsOn) : today;
    const used = R ? R.getWeeklyRestUsed(Store().restDateSet ? Store().restDateSet() : new Set(), wid, weekStartsOn) : 0;
    const remaining = Math.max(0, limit - used);
    const workoutsLinked = 7 - limit;
    const weekEnd = R ? R.addDays(wid, 6) : wid;
    const activationDisplay = rec.activationDate
      ? ((I() && I().getLanguage && I().getLanguage() !== "en" && St().prettyDate) ? St().prettyDate(rec.activationDate) : rec.activationDate)
      : "—";
    return `<div class="card data-card">
      <h2>${esc(tr("views2.settings.recovery.title"))}</h2>
      <p class="desc">${esc(tr("views2.settings.recovery.desc"))}</p>
      <div class="setting-row">
        <div class="setting-label"><b>${esc(tr("views2.settings.recovery.allowedTitle"))}</b><span>${esc(tr("views2.settings.recovery.allowedDesc"))}</span></div>
        <div class="seg" role="group" aria-label="${esc(tr("views2.settings.recovery.allowedAria"))}">
          ${[0, 1, 2, 3, 4, 5, 6].map((n) => `<button type="button" class="seg-btn ${limit === n ? "is-active" : ""}" data-action="set-allowed-rest" data-limit="${n}" aria-pressed="${limit === n}">${n}</button>`).join("")}
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label"><b>${esc(tr("views2.settings.goals.weeklyLabel"))}</b><span>${esc(tr("views2.settings.recovery.linkedDesc", { workouts: workoutsLinked, limit }))}</span></div>
        <span class="stat-pill">🏋️ ${workoutsLinked}</span>
      </div>
      <div class="setting-row">
        <div class="setting-label"><b>${esc(tr("views2.settings.recovery.allowanceTitle"))}</b><span>${esc(tr("views2.settings.recovery.allowanceDesc", { start: St().shortDate(wid), end: St().shortDate(weekEnd), used, limit, remaining }))}</span></div>
        <span class="stat-pill">🛌 ${used} / ${limit}</span>
      </div>
      <div class="setting-row">
        <div class="setting-label"><b>${esc(tr("views2.settings.recovery.trackingSince"))}</b><span>${esc(tr("views2.settings.recovery.trackingSinceDesc"))}</span></div>
        <span class="stat-pill">${esc(activationDisplay)}</span>
      </div>
    </div>`;
  }

  function renderSettings() {
    const s = Store().settings;
    const themePref = s.theme === "light" || s.theme === "dark" || s.theme === "system" ? s.theme : "dark";
    const wt = s.weightUnit || "lb";
    const sex = s.sex || "male";
    const g = s.goals || {};
    const linkedRest = g.workoutsPerWeek != null && g.workoutsPerWeek !== "" && Number.isInteger(Number(g.workoutsPerWeek)) && Number(g.workoutsPerWeek) >= SETTING_LIMITS.workoutsPerWeek.min && Number(g.workoutsPerWeek) <= SETTING_LIMITS.workoutsPerWeek.max ? 7 - Number(g.workoutsPerWeek) : "";
    const goalWeightUnit = (g.goalWeightUnit === "kg" || g.goalWeightUnit === "lb") ? g.goalWeightUnit : wt;
    const targetWeightValue = g.weight == null
      ? ""
      : (goalWeightUnit === wt
        ? String(Math.round(Number(g.weight) * 10) / 10)
        : (convertSettingValue(g.weight, goalWeightUnit, wt, "weight") ?? ""));
    // Profile lengths are always shown in their own stored unit (cm or in) —
    // never silently rewritten into another unit — and a stored number with
    // an unknown unit still shows raw, so a saved value is never invisible.
    const lenForDisplay = (value, unit) => {
      const displayUnit = unit === "in" ? "in" : "cm";
      const converted = value != null ? St().convertTo(value, unit || "cm", displayUnit) : null;
      const shown = converted != null ? converted : (value != null && isFinite(Number(value)) ? Number(value) : null);
      return { text: shown != null ? String(Math.round(shown * 10) / 10) : "", unit: displayUnit };
    };
    const hDisp = lenForDisplay(s.height, s.heightUnit);
    const nDisp = lenForDisplay(s.neck, s.neckUnit);
    const hLim = SETTING_LIMITS.height[hDisp.unit === "in" ? "in" : "cm"];
    const nLim = SETTING_LIMITS.neck[nDisp.unit === "in" ? "in" : "cm"];
    const wLim = SETTING_LIMITS.weight[wt === "kg" ? "kg" : "lb"];
    if (!state.settingsTab) state.settingsTab = "profile";
    const tab = SETTINGS_TABS.some(([id]) => id === state.settingsTab) ? state.settingsTab : "profile";
    const w = Store().workouts.length, m = Store().measurements.length;
    const ctheme = currentCtheme();
    const cthemeMeta = COLOR_THEMES.find((t) => t.id === ctheme) || COLOR_THEMES[0];
    const anim = s.animations !== false;
    const rem = s.backupReminder !== false;
    const remUnit = s.backupReminderUnit || "days";
    const remVal = s.backupReminderDays ?? 10;
    const weekStartsOn = s.weekStartsOn === "sunday" ? "sunday" : "monday";
    const wRem = s.workoutReminder === true;
    const wTime = s.workoutReminderTime || "18:00";
    const dataSize = Math.max(1, Math.round(JSON.stringify(Store().exportBackup()).length / 1024));
    // App version comes from app/js/version.js (managed by bump-version.py), read
    // at render time so a new build is picked up without a hard refresh.
    const ver = window.FOCUS_VERSION || { major: 1, minor: 0, patch: 0 };
    const versionStr = String(ver.major) + "." + String(ver.minor) + "." + String(ver.patch);
    const focusSnap = captureSettingsFocus(document.activeElement);
    document.getElementById("settingsBody").innerHTML = `
      <div class="chip-row settings-tabs" role="tablist" data-tour-target="settings-tabs" aria-label="${esc(tr("views2.settings.tabsAria"))}">
        ${SETTINGS_TABS.map(([id, labelKey]) => `<button type="button" class="chip ${tab === id ? "is-active" : ""}" role="tab" id="settingsTab-${id}" aria-controls="settingsPanel" aria-selected="${tab === id}" tabindex="${tab === id ? "0" : "-1"}" data-action="settings-tab" data-tab="${id}">${esc(tr(labelKey))}</button>`).join("")}
      </div>
      <div class="settings-grid" id="settingsPanel" role="tabpanel" aria-labelledby="settingsTab-${tab}">
        ${tab === "profiles" && typeof Focus.UI.profilesSettingsHTML === "function" ? Focus.UI.profilesSettingsHTML() : ""}
        ${tab === "preferences" ? `<div class="card data-card" data-tour-target="settings-preferences">
          <h2>${esc(tr("views2.settings.preferences.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.preferences.desc"))}</p>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.theme"))}</b><span>${esc(tr("views2.settings.preferences.themeDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.preferences.theme"))}">
              <button type="button" class="seg-btn ${themePref === "dark" ? "is-active" : ""}" data-action="set-theme" data-set-theme="dark" aria-pressed="${themePref === "dark"}">🌙 ${esc(tr("views2.settings.theme.dark"))}</button>
              <button type="button" class="seg-btn ${themePref === "light" ? "is-active" : ""}" data-action="set-theme" data-set-theme="light" aria-pressed="${themePref === "light"}">☀️ ${esc(tr("views2.settings.theme.light"))}</button>
              <button type="button" class="seg-btn ${themePref === "system" ? "is-active" : ""}" data-action="set-theme" data-set-theme="system" aria-pressed="${themePref === "system"}">🖥️ ${esc(tr("views2.settings.theme.system"))}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.colorTheme"))}</b><span>${esc(tr("views2.settings.preferences.colorThemeDesc"))}</span></div>
            <div class="seg theme-seg" role="group" aria-label="${esc(tr("views2.settings.preferences.colorTheme"))}">
              <span class="seg-btn is-active seg-static"><span class="theme-dot" style="background:${cthemeMeta.preview.accent}"></span>${esc(cthemeMeta.name)}</span>
              <button type="button" class="seg-btn ${state.cthemeOpen ? "is-active" : ""}" data-action="toggle-ctheme" aria-expanded="${state.cthemeOpen ? "true" : "false"}" aria-label="${esc(state.cthemeOpen ? tr("views2.settings.preferences.collapseColorTheme") : tr("views2.settings.preferences.changeColorTheme"))}">${esc(tr("views2.settings.preferences.change"))}</button>
            </div>
          </div>
          ${state.cthemeOpen ? `
          <div class="theme-grid" role="radiogroup" aria-label="${esc(tr("views2.settings.preferences.colorTheme"))}">
            ${COLOR_THEMES.map((t) => themeCardHTML(t, ctheme)).join("")}
          </div>` : ""}
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.animations"))}</b><span>${esc(tr("views2.settings.preferences.animationsDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.preferences.animations"))}">
              <button type="button" class="seg-btn ${anim ? "is-active" : ""}" data-action="set-animations" data-set-animations="on" aria-pressed="${anim}">✨ ${esc(tr("views2.settings.common.on"))}</button>
              <button type="button" class="seg-btn ${!anim ? "is-active" : ""}" data-action="set-animations" data-set-animations="off" aria-pressed="${!anim}">${esc(tr("views2.settings.common.off"))}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.weekStart"))}</b><span>${esc(tr("views2.settings.preferences.weekStartDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.preferences.weekStart"))}">
              <button type="button" class="seg-btn ${weekStartsOn === "monday" ? "is-active" : ""}" data-action="set-week-start" data-week-start="monday" aria-pressed="${weekStartsOn === "monday"}">${esc(tr("views2.settings.weekday.monday"))}</button>
              <button type="button" class="seg-btn ${weekStartsOn === "sunday" ? "is-active" : ""}" data-action="set-week-start" data-week-start="sunday" aria-pressed="${weekStartsOn === "sunday"}">${esc(tr("views2.settings.weekday.sunday"))}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.weightUnit"))}</b><span>${esc(tr("views2.settings.preferences.weightUnitDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.preferences.weightUnit"))}">
              <button type="button" class="seg-btn ${wt === "kg" ? "is-active" : ""}" data-action="set-weightunit" data-set-weightunit="kg" aria-pressed="${wt === "kg"}">kg</button>
              <button type="button" class="seg-btn ${wt === "lb" ? "is-active" : ""}" data-action="set-weightunit" data-set-weightunit="lb" aria-pressed="${wt === "lb"}">lb</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.preferences.replayTour"))}</b><span>${esc(tr("views2.settings.preferences.replayTourDesc"))}</span></div>
            <button class="btn" data-action="replay-tour">▶ ${esc(tr("views2.settings.preferences.replayTour"))}</button>
          </div>
        </div>` : ""}

        ${tab === "profile" ? `<div class="card data-card">
          <h2>${esc(tr("views2.settings.profile.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.profile.desc"))}</p>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("settings.profile.language.label"))}</b><span>${esc(tr("settings.profile.language.desc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("language.aria"))}">
              ${((I() && I().getSupportedLanguages) ? I().getSupportedLanguages() : [{ code: "en", nativeName: "English" }, { code: "es", nativeName: "Español" }]).map((lang) => `<button type="button" class="seg-btn ${((I() && I().getLanguage) ? I().getLanguage() : "en") === lang.code ? "is-active" : ""}" data-action="set-language" data-language="${esc(lang.code)}" aria-pressed="${((I() && I().getLanguage) ? I().getLanguage() : "en") === lang.code}">${esc(lang.nativeName)}</button>`).join("")}
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.profile.bodyProfile"))}</b><span>${esc(tr("views2.settings.profile.bodyProfileDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.profile.bodyProfile"))}">
              <button type="button" class="seg-btn ${sex === "male" ? "is-active" : ""}" data-action="set-sex" data-set-sex="male" aria-pressed="${sex === "male"}">${esc(tr("views2.settings.common.male"))}</button>
              <button type="button" class="seg-btn ${sex === "female" ? "is-active" : ""}" data-action="set-sex" data-set-sex="female" aria-pressed="${sex === "female"}">${esc(tr("views2.settings.common.female"))}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.profile.height"))}</b><span>${esc(tr("views2.settings.profile.heightDesc"))}</span></div>
            <div class="input-with-unit">
              <input class="input" id="setHeight" type="number" step="any" min="${hLim.min}" max="${hLim.max}" placeholder="175" value="${hDisp.text}" title="${esc(tr("views2.settings.limit.between", { min: fmtNum(hLim.min), max: fmtNum(hLim.max), unit: hDisp.unit }))}" aria-label="${esc(tr("views2.settings.profile.height"))}">
              <select class="select" id="setHeightUnit" aria-label="${esc(tr("views2.settings.unit.height"))}">
                <option value="cm" ${hDisp.unit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${hDisp.unit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.profile.age"))}</b><span>${esc(tr("views2.settings.profile.ageDesc"))}</span></div>
            <input class="input" id="setAge" type="number" min="${SETTING_LIMITS.age.min}" max="${SETTING_LIMITS.age.max}" step="1" placeholder="${esc(tr("views2.settings.profile.agePlaceholder"))}" value="${s.age ?? ""}" style="width:90px" title="${esc(tr("views2.settings.profile.ageTitle", { min: SETTING_LIMITS.age.min, max: SETTING_LIMITS.age.max }))}" aria-label="${esc(tr("views2.settings.profile.age"))}">
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.profile.neck"))}</b><span>${esc(tr("views2.settings.profile.neckDesc"))}</span></div>
            <div class="input-with-unit">
              <input class="input" id="setNeck" type="number" step="any" min="${nLim.min}" max="${nLim.max}" placeholder="38" value="${nDisp.text}" title="${esc(tr("views2.settings.limit.between", { min: fmtNum(nLim.min), max: fmtNum(nLim.max), unit: nDisp.unit }))}" aria-label="${esc(tr("views2.settings.profile.neck"))}">
              <select class="select" id="setNeckUnit" aria-label="${esc(tr("views2.settings.unit.neck"))}">
                <option value="cm" ${nDisp.unit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${nDisp.unit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.profile.saveTitle"))}</b><span>${esc(tr("views2.settings.profile.saveDesc"))}</span></div>
            <button class="btn btn-primary" data-action="save-profile">${ICONS.check} ${esc(tr("views2.settings.profile.saveBtn"))}</button>
          </div>
        </div>` : ""}

        ${tab === "goals" ? `<div class="card data-card">
          <h2>${esc(tr("views2.settings.goals.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.goals.desc"))}</p>
          <div class="goal-form">
            <div class="goal-field">
              <label for="goalCal">${esc(tr("views2.settings.goals.calLabel"))}</label>
              <div class="input-with-unit">
                <input class="input" id="goalCal" type="number" min="${SETTING_LIMITS.calPerDay.min}" max="${SETTING_LIMITS.calPerDay.max}" step="1" placeholder="${esc(tr("views2.settings.goals.calPlaceholder"))}" value="${g.calPerDay ?? ""}" title="${esc(tr("views2.settings.limit.between", { min: SETTING_LIMITS.calPerDay.min, max: fmtNum(SETTING_LIMITS.calPerDay.max), unit: "kcal" }))}">
                <span class="suffix">kcal</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalDur">${esc(tr("views2.settings.goals.durLabel"))}</label>
              <div class="input-with-unit">
                <input class="input" id="goalDur" type="number" min="${SETTING_LIMITS.durPerDay.min}" max="${SETTING_LIMITS.durPerDay.max}" step="1" placeholder="${esc(tr("views2.settings.goals.durPlaceholder"))}" value="${g.durPerDay ?? ""}" title="${esc(tr("views2.settings.limit.between", { min: SETTING_LIMITS.durPerDay.min, max: SETTING_LIMITS.durPerDay.max, unit: tr("views2.settings.unit.minutes") }))}">
                <span class="suffix">min</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalWk">${esc(tr("views2.settings.goals.weeklyLabel"))}</label>
              <div class="input-with-unit">
                <input class="input" id="goalWk" type="number" min="${SETTING_LIMITS.workoutsPerWeek.min}" max="${SETTING_LIMITS.workoutsPerWeek.max}" step="1" placeholder="${esc(tr("views2.settings.goals.weeklyPlaceholder"))}" value="${g.workoutsPerWeek ?? ""}" title="${esc(tr("views2.settings.goals.weeklyTitle"))}">
                <span class="suffix">${esc(tr("views2.settings.unit.days"))}</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalRest">${esc(tr("views2.settings.goals.restLabel"))}</label>
              <div class="input-with-unit">
                <input class="input" id="goalRest" type="text" inputmode="numeric" readonly aria-readonly="true" value="${linkedRest}" placeholder="—" title="${esc(tr("views2.settings.goals.restTitle"))}">
                <span class="suffix">${esc(tr("views2.settings.unit.days"))}</span>
              </div>
            </div>
            <div class="goal-field goal-field-wide">
              <label for="goalWeight">${esc(tr("views2.settings.goals.targetWeight"))}</label>
              <div class="input-with-unit">
                <input class="input" id="goalWeight" type="number" min="${wLim.min}" max="${wLim.max}" step="any" placeholder="${esc(tr("views2.settings.goals.targetPlaceholder"))}" value="${targetWeightValue}" title="${esc(tr("views2.settings.limit.between", { min: fmtNum(wLim.min), max: fmtNum(wLim.max), unit: wt }))}">
                <select class="select" id="goalWeightUnit" aria-label="${esc(tr("views2.settings.goals.targetUnitAria"))}"><option value="lb" ${wt === "lb" ? "selected" : ""}>lb</option><option value="kg" ${wt === "kg" ? "selected" : ""}>kg</option></select>
              </div>
            </div>
            <div class="goal-actions">
              <button class="btn btn-primary" data-action="save-goals">${ICONS.check} ${esc(tr("views2.settings.goals.saveBtn"))}</button>
            </div>
          </div>
        </div>` : ""}

        ${tab === "recovery" ? recoveryCardHTML() : ""}

        ${tab === "notifications" ? `<div class="card data-card" data-tour-target="settings-notifications">
          <h2>${esc(tr("views2.settings.notifications.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.notifications.desc"))}</p>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.notifications.workoutReminder"))}</b><span>${esc(tr("views2.settings.notifications.workoutReminderDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.notifications.workoutReminder"))}">
              <button type="button" class="seg-btn ${wRem ? "is-active" : ""}" data-action="set-workout-reminder" data-set-workout-reminder="on" aria-pressed="${wRem}">${esc(tr("views2.settings.common.on"))}</button>
              <button type="button" class="seg-btn ${!wRem ? "is-active" : ""}" data-action="set-workout-reminder" data-set-workout-reminder="off" aria-pressed="${!wRem}">${esc(tr("views2.settings.common.off"))}</button>
            </div>
          </div>
          <div class="setting-row ${wRem ? "" : "is-disabled"}">
            <div class="setting-label"><b>${esc(tr("views2.settings.notifications.remindAt"))}</b><span>${esc(tr("views2.settings.notifications.remindAtDesc"))}</span></div>
            <div class="remind-picker">
              <input class="input" id="setWorkoutTime" type="time" value="${wTime}" ${wRem ? "" : "disabled"} aria-label="${esc(tr("views2.settings.notifications.remindAtAria"))}">
              <button class="btn btn-sm btn-ghost" data-action="test-reminder" ${wRem ? "" : "disabled"}>${esc(tr("views2.settings.notifications.sendTest"))}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.notifications.backupReminder"))}</b><span>${esc(tr("views2.settings.notifications.backupReminderDesc"))}</span></div>
            <div class="seg" role="group" aria-label="${esc(tr("views2.settings.notifications.backupReminder"))}">
              <button type="button" class="seg-btn ${rem ? "is-active" : ""}" data-action="set-backup-reminder" data-set-backup-reminder="on" aria-pressed="${rem}">✨ ${esc(tr("views2.settings.common.on"))}</button>
              <button type="button" class="seg-btn ${!rem ? "is-active" : ""}" data-action="set-backup-reminder" data-set-backup-reminder="off" aria-pressed="${!rem}">${esc(tr("views2.settings.common.off"))}</button>
            </div>
          </div>
          <div class="setting-row ${rem ? "" : "is-disabled"}">
            <div class="setting-label"><b>${esc(tr("views2.settings.notifications.remindEvery"))}</b><span>${esc(tr("views2.settings.notifications.remindEveryDesc"))}</span></div>
            <div class="remind-picker">
              <input class="input" id="setBackupDays" type="number" min="1" max="${REMINDER_MAX[remUnit] || 365}" step="1" value="${remVal}" ${rem ? "" : "disabled"} aria-label="${esc(tr("views2.settings.notifications.backupIntervalAria"))}">
              <select class="select" id="setBackupUnit" ${rem ? "" : "disabled"} aria-label="${esc(tr("views2.settings.notifications.backupUnitAria"))}">
                <option value="days" ${remUnit === "days" ? "selected" : ""}>${esc(reminderUnitLabel("days"))}</option>
                <option value="weeks" ${remUnit === "weeks" ? "selected" : ""}>${esc(reminderUnitLabel("weeks"))}</option>
                <option value="years" ${remUnit === "years" ? "selected" : ""}>${esc(reminderUnitLabel("years"))}</option>
              </select>
            </div>
          </div>
        </div>` : ""}

        ${tab === "data" ? `<div class="card data-card">
          <h2>${esc(tr("views2.settings.data.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.data.desc"))}</p>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.data.privacy"))}</b><span>${esc(tr("views2.settings.data.privacyDesc"))}</span></div>
            <button type="button" class="info-btn" id="privacyInfoBtn" aria-label="${esc(tr("views2.settings.data.privacyAria"))}">${ICONS.info}</button>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.data.storedTitle"))}</b><span>${esc(tr("views2.settings.data.storedDesc"))}</span></div>
            <span class="stat-pill">${esc(tr("views2.settings.data.recordsPill", { count: w + m, n: fmtNum(w + m), size: fmtNum(dataSize) }))}</span>
          </div>
          ${storageProtectionRowHTML()}
          <div class="setting-row">
            <div class="setting-label"><b>${esc(tr("views2.settings.data.manageTitle"))}</b><span>${esc(tr("views2.settings.data.manageDesc"))}</span></div>
            <button class="btn" data-action="goto" data-view="data">${ICONS.database} ${esc(tr("views2.settings.data.openData"))}</button>
          </div>
        </div>` : ""}

        ${tab === "about" ? `<div class="card data-card">
          <h2>${esc(tr("views2.settings.about.title"))}</h2>
          <p class="desc">${esc(tr("views2.settings.about.desc"))}</p>
          <ul class="about-list">
            <li><b>${esc(tr("views2.settings.about.dataLabel"))}</b> — ${esc(tr("views2.settings.about.workoutsCount", { count: w, n: fmtNum(w) }))} · ${esc(tr("views2.settings.about.measurementsCount", { count: m, n: fmtNum(m) }))}</li>
            <li><b>${esc(tr("views2.settings.about.versionLabel"))}</b> — ${versionStr}</li>
            <li><b>${esc(tr("views2.settings.about.storageLabel"))}</b> — ${esc(tr("views2.settings.about.storageValue"))}</li>
            <li><b>${esc(tr("views2.settings.about.offlineLabel"))}</b> — ${esc(Focus.Pwa && Focus.Pwa.offlineStatusText ? Focus.Pwa.offlineStatusText() : tr("views2.settings.about.offlineFallback"))}</li>
          </ul>
          <div class="about-dev">
            <h3>${esc(tr("views2.settings.about.developerTitle"))}</h3>
            <a class="about-dev-link" href="https://github.com/mfundora19" target="_blank" rel="noopener noreferrer" aria-label="${esc(tr("views2.settings.about.developerLinkAria"))}">
              <span>${esc(tr("views2.settings.about.developerLink"))}</span><span class="about-dev-ext" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>` : ""}
      </div>`;
    reapplyFieldErrors();
    // Keep the active section visible in the single-row phone tab strip.
    (() => {
      const row = document.querySelector("#settingsBody .settings-tabs");
      if (!row) return;
      const active = row.querySelector(".chip.is-active");
      if (!active || row.scrollWidth <= row.clientWidth + 1) return;
      const ar = active.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      const target = row.scrollLeft + (ar.left - rr.left) - (row.clientWidth - ar.width) / 2;
      row.scrollLeft = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, target));
    })();
    // Switching a length unit converts the typed value so the measurement stays
    // physically the same (175 cm -> 68.9 in), not 175 inches.
    bindLengthUnitConversion("setHeight", "setHeightUnit", "height");
    bindLengthUnitConversion("setNeck", "setNeckUnit", "neck");
    bindGoalWeightUnit();
    bindGoalRestPreview();
    // Settings tabs: arrow keys, Home/End and roving tabindex.
    const tabsRow = document.querySelector("#settingsBody .settings-tabs");
    if (tabsRow) {
      tabsRow.addEventListener("keydown", (e) => {
        const tabBtn = e.target && e.target.closest && e.target.closest('[role="tab"][data-action="settings-tab"]');
        if (!tabBtn || tabBtn !== e.target) return;
        const all = Array.from(tabsRow.querySelectorAll('[role="tab"]'));
        const idx = all.indexOf(tabBtn);
        let next = -1;
        if (e.key === "ArrowRight") next = (idx + 1) % all.length;
        else if (e.key === "ArrowLeft") next = (idx - 1 + all.length) % all.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = all.length - 1;
        if (next < 0 || !all[next]) return;
        e.preventDefault();
        const nextId = all[next].dataset.tab;
        state.settingsTab = nextId;
        renderSettings();
        const rebuilt = document.getElementById("settingsTab-" + nextId);
        if (rebuilt) rebuilt.focus();
      });
    }
    // Theme cards: arrow keys/Home/End with roving tabindex; keep the picker
    // open while moving through the radio group.
    const themeGroup = document.querySelector("#settingsBody .theme-grid");
    if (themeGroup) {
      themeGroup.addEventListener("keydown", (e) => {
        const card = e.target && e.target.closest && e.target.closest('[role="radio"]');
        if (!card || card !== e.target) return;
        const all = Array.from(themeGroup.querySelectorAll('[role="radio"]'));
        const idx = all.indexOf(card);
        let next = -1;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % all.length;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + all.length) % all.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = all.length - 1;
        if (next < 0 || !all[next]) return;
        e.preventDefault();
        const nextId = all[next].dataset.ctheme;
        document.documentElement.setAttribute("data-ctheme", nextId);
        state.cthemeOpen = true;
        Focus.Store.setSetting("ctheme", nextId).then(() => {
          const meta = COLOR_THEMES.find((th) => th.id === nextId);
          toast(tr("shell.theme.selected", { name: meta ? meta.name : nextId }));
        });
        renderSettings();
        const rebuilt = document.querySelector('#settingsBody .theme-card[data-ctheme="' + nextId + '"]');
        if (rebuilt) rebuilt.focus();
      });
    }
    // Privacy details live behind the ⓘ button to keep the card compact.
    const privacyBtn = document.getElementById("privacyInfoBtn");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => openInfoPop(privacyBtn, privacyHTML()));
    }
    refreshStorageProtectionUI();
    // Backup reminder interval — value in the selected unit (days/weeks/years),
    // clamped to the per-unit maximum and applied instantly.
    const daysInp = document.getElementById("setBackupDays");
    const unitSel = document.getElementById("setBackupUnit");
    if (daysInp && unitSel) {
      unitSel.dataset.prev = unitSel.value;
      daysInp.max = String(REMINDER_MAX[unitSel.value] || 365);
      daysInp.dataset.last = String(remVal);
      const applyReminder = (v, unit) => {
        const max = REMINDER_MAX[unit] || 365;
        v = Math.max(1, Math.min(max, v));
        daysInp.value = String(v);
        daysInp.dataset.last = String(v);
        daysInp.max = String(max);
        Focus.App.setSetting("backupReminderDays", v);
        Focus.App.setSetting("backupReminderUnit", unit);
        return v;
      };
      const commitReminder = () => {
        const unit = unitSel.value;
        const max = REMINDER_MAX[unit] || 365;
        const raw = daysInp.value.trim();
        const v = Number(raw);
        if (raw === "" || !isFinite(v) || !Number.isInteger(v) || v < 1 || v > max) {
          const spec = () => ({ key: "views2.settings.reminder.invalid", params: { max: fmtNum(max), unit: reminderUnitLabel(unit) } });
          const msg = tr(spec().key, spec().params);
          showFieldError(daysInp, msg, spec);
          toast(msg, "warn", 5500);
          daysInp.value = daysInp.dataset.last || String(remVal);
          return;
        }
        clearFieldError(daysInp);
        applyReminder(v, unit);
        toast(tr("views2.settings.reminder.every", { count: v, unit: reminderUnitLabel(unit, v) }));
      };
      daysInp.addEventListener("change", commitReminder);
      unitSel.addEventListener("change", () => {
        // Keep the interval roughly the same when the unit changes (10 days -> 1 week).
        const raw = parseFloat(daysInp.value);
        const fromDays = (isFinite(raw) && raw > 0 ? raw : (parseFloat(daysInp.dataset.last) || 1)) * (St().REMINDER_UNIT_DAYS[unitSel.dataset.prev || "days"] || 1);
        const unit = unitSel.value;
        const max = REMINDER_MAX[unit] || 365;
        const v = Math.max(1, Math.min(max, Math.round(fromDays / (St().REMINDER_UNIT_DAYS[unit] || 1))));
        unitSel.dataset.prev = unit;
        clearFieldError(daysInp);
        applyReminder(v, unit);
        toast(tr("views2.settings.reminder.every", { count: v, unit: reminderUnitLabel(unit, v) }));
      });
    }
    // Workout reminder time applies instantly and reschedules the notification.
    const wTimeInp = document.getElementById("setWorkoutTime");
    if (wTimeInp) {
      wTimeInp.addEventListener("change", () => {
        const t = wTimeInp.value;
        const mt = /^(\d{2}):(\d{2})$/.exec(t);
        if (!mt || Number(mt[1]) > 23 || Number(mt[2]) > 59) {
          const msg = tr("views2.settings.workoutReminder.invalid");
          showFieldError(wTimeInp, msg, { key: "views2.settings.workoutReminder.invalid" });
          toast(msg, "warn", 5500);
          return;
        }
        clearFieldError(wTimeInp);
        Focus.App.setSetting("workoutReminderTime", t).then(() => {
          toast(tr("views2.settings.workoutReminder.toast", { time: t }));
          if (Focus.App.rescheduleWorkoutReminder) Focus.App.rescheduleWorkoutReminder();
        });
      });
    }
    restoreSettingsFocus(focusSnap);
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderSettings,
    SETTING_LIMITS,
    showFieldError,
    clearFieldError,
    clearSettingsErrors
  });
})(window.Focus);
