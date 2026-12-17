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

  /* ---------------- settings input rules ----------------
   * Every free-number field in Settings is checked against a realistic
   * range. Invalid values are never saved. The field is marked and the user
   * sees the accepted range and the reason. */
  const SETTING_LIMITS = {
    height: { cm: { min: 100, max: 250 }, in: { min: 39, max: 98 } },
    neck: { cm: { min: 20, max: 60 }, in: { min: 8, max: 24 } },
    age: { min: 10, max: 100 },
    calPerDay: { min: 50, max: 20000 },
    durPerDay: { min: 5, max: 720 },
    workoutsPerWeek: { min: 1, max: 7 },
    weight: { kg: { min: 30, max: 300 }, lb: { min: 66, max: 660 } },
    backup: { days: { min: 1, max: 365 }, weeks: { min: 1, max: 52 }, years: { min: 1, max: 10 } }
  };

  function fieldErrorHost(input) {
    return input.closest(".goal-field") || input.closest(".setting-row") || (input.closest(".input-with-unit") || input).parentElement;
  }

  /** Mark a field invalid and show the explanation right under it. */
  function showFieldError(input, message) {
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

  function clearFieldError(input) {
    if (!input) return;
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    const host = fieldErrorHost(input);
    if (!host) return;
    const el = host.querySelector('.field-error[data-for="' + input.id + '"]');
    if (el) el.remove();
  }

  function clearSettingsErrors() {
    const root = document.getElementById("settingsBody");
    if (!root) return;
    root.querySelectorAll(".field-error").forEach((el) => el.remove());
    root.querySelectorAll(".is-invalid").forEach((el) => {
      el.classList.remove("is-invalid");
      el.removeAttribute("aria-invalid");
    });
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
    return `<button type="button" class="theme-card${active ? " is-active" : ""}" data-action="${action || "set-ctheme"}" data-ctheme="${t.id}" role="radio" aria-checked="${active ? "true" : "false"}" aria-label="${esc(t.name)} theme">` +
      `<span class="tc-check" aria-hidden="true">✓</span>` +
      `<span class="theme-preview" aria-hidden="true" style="--pv-bg:${p.bg};--pv-surface:${p.surface};--pv-text:${p.text};--pv-accent:${p.accent};--pv-accent2:${p.accent2}">` +
      `<span class="pv-nav"><span class="pv-dot"></span><span class="pv-line" style="width:55%"></span></span>` +
      `<span class="pv-body"><span class="pv-bar" style="height:70%;background:${p.accent}"></span>` +
      `<span class="pv-bar" style="height:45%;background:${p.accent2}"></span>` +
      `<span class="pv-side"><span class="pv-line" style="width:100%"></span><span class="pv-line" style="width:70%"></span></span></span></span>` +
      `<span class="tc-name">${esc(t.name)}</span><span class="tc-tag">${esc(t.tag)}</span></button>`;
  }

  /* Per-unit maximum interval for the backup reminder. */
  const REMINDER_MAX = { days: 365, weeks: 52, years: 10 };
  /* Settings sections (tabs). Existing settings are migrated into these —
   * nothing is dropped, only regrouped. */
  const SETTINGS_TABS = [
    ["profile", "👤 Profile"],
    ["preferences", "🎨 Preferences"],
    ["goals", "🎯 Goals"],
    ["recovery", "🛌 Recovery"],
    ["notifications", "🔔 Notifications"],
    ["data", "🔒 Data & Privacy"],
    ["about", "ℹ️ About"]
  ];
  const PRIVACY_HTML = `
    <b>Privacy</b>
    <ul class="info-list">
      <li>🔒 No account, no login, no tracking.</li>
      <li>🚫 No workout or personal data is sent over the internet.</li>
      <li>💾 Everything is stored in this browser only.</li>
      <li>📦 Move data with the export/import tools in the <b>Data</b> view.</li>
    </ul>`;

  /** Optional Storage Manager row (shown only when the browser supports it).
   *  Requesting persistent storage is a user action; it never runs at boot. */
  function storageProtectionRowHTML() {
    const P = window.Focus && window.Focus.Pwa;
    if (!P || typeof P.storageSupported !== "function" || !P.storageSupported()) return "";
    return `<div class="setting-row">
      <div class="setting-label"><b>Storage protection</b><span>Ask the browser to keep Focus data and offline files when device storage runs low. Browsers decide whether to allow it — keep exporting backups either way.</span></div>
      <div class="pwa-storage-ctl">
        <span class="stat-pill" id="pwaStorageStatus">Checking…</span>
        <button type="button" class="btn btn-sm btn-ghost" id="pwaPersistBtn" data-action="pwa-protect-storage" hidden>Protect</button>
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
      if (!info || !info.supported) { statusEl.textContent = "Not available"; return; }
      statusEl.textContent = info.persisted ? "Protected" : "Best effort";
      if (btn) btn.hidden = !!info.persisted;
      if (info.usage != null) {
        const kb = Math.round(info.usage / 1024);
        statusEl.title = "Site storage used (data + offline files): " + (kb < 1024 ? Math.max(1, kb) + " KB" : (info.usage / 1048576).toFixed(1) + " MB");
      }
    }).catch(() => { if (statusEl.isConnected) statusEl.textContent = "Unavailable"; });
  }

  /** Keep a length input physically the same when its unit toggles
   *  (175 cm -> 68.9 in), instead of turning 175 cm into 175 inches. */
  function bindLengthUnitConversion(inputId, unitId, limKey) {
    const input = document.getElementById(inputId);
    const unit = document.getElementById(unitId);
    if (!input || !unit) return;
    const syncLimits = () => {
      const lim = SETTING_LIMITS[limKey][unit.value === "in" ? "in" : "cm"];
      input.min = String(lim.min);
      input.max = String(lim.max);
      input.title = `Between ${lim.min} and ${lim.max} ${unit.value}`;
    };
    syncLimits();
    unit.addEventListener("change", () => {
      const v = parseFloat(input.value);
      if (isFinite(v) && v > 0) {
        input.value = unit.value === "in" ? Math.round(v / 2.54 * 10) / 10 : Math.round(v * 2.54 * 10) / 10;
      }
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
      input.title = `Between ${lim.min} and ${lim.max} ${unit.value}`;
    };
    unit.dataset.prev = unit.value === "kg" ? "kg" : "lb";
    syncLimits();
    unit.addEventListener("change", () => {
      const from = unit.dataset.prev === "kg" ? "kg" : "lb";
      const to = unit.value === "kg" ? "kg" : "lb";
      const v = parseFloat(input.value);
      if (isFinite(v) && v > 0 && from !== to) {
        const converted = St().convertTo(v, from, to);
        if (converted != null) input.value = String(Math.round(converted * 10) / 10);
      }
      unit.dataset.prev = to;
      syncLimits();
      clearFieldError(input);
    });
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
    const weekEnd = R ? R.addDays(wid, 6) : wid;
    return `<div class="card data-card">
      <h3>🛌 Weekly Recovery</h3>
      <p class="desc">Planned rest days. Only a workout resets a missed-day run — a rest day never hides one.</p>
      <div class="setting-row">
        <div class="setting-label"><b>Allowed Rest Days per Week</b><span>Maximum rest days per calendar week. Unused days are fine — an allowance, not a requirement. Affects this week and future weeks; completed weeks keep their old limit.</span></div>
        <div class="seg" role="group" aria-label="Allowed rest days per week">
          ${[0, 1, 2, 3, 4, 5, 6].map((n) => `<button type="button" class="seg-btn ${limit === n ? "is-active" : ""}" data-action="set-allowed-rest" data-limit="${n}" aria-pressed="${limit === n}">${n}</button>`).join("")}
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label"><b>Allowance this week</b><span>Week of ${esc(St().shortDate(wid))} – ${esc(St().shortDate(weekEnd))} · ${used} of ${limit} used · ${remaining} remaining.</span></div>
        <span class="stat-pill">🛌 ${used} / ${limit}</span>
      </div>
      <div class="setting-row">
        <div class="setting-label"><b>Tracking since</b><span>Recovery tracking began on this date. Earlier days are never reclassified as missed.</span></div>
        <span class="stat-pill">${esc(rec.activationDate || "—")}</span>
      </div>
    </div>`;
  }

  function renderSettings() {
    const s = Store().settings;
    const themePref = s.theme === "light" || s.theme === "dark" ? s.theme : "system";
    const wt = s.weightUnit || "lb";
    const sex = s.sex || "male";
    const g = s.goals || {};
    const goalWeightUnit = g.goalWeightUnit || wt;
    const targetWeightValue = g.weight == null ? "" : (St().convertTo(g.weight, goalWeightUnit, wt) ?? "");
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
    document.getElementById("settingsBody").innerHTML = `
      <div class="chip-row settings-tabs" role="tablist" aria-label="Settings sections">
        ${SETTINGS_TABS.map(([id, label]) => `<button type="button" class="chip ${tab === id ? "is-active" : ""}" role="tab" aria-selected="${tab === id}" data-action="settings-tab" data-tab="${id}">${label}</button>`).join("")}
      </div>
      <div class="settings-grid">
        ${tab === "preferences" ? `<div class="card data-card">
          <h3>Preferences</h3>
          <p class="desc">The look and feel of Focus. Your choices are saved locally and apply instantly.</p>
          <div class="setting-row">
            <div class="setting-label"><b>Theme</b><span>Dark is easy on the eyes; light is crisp; system follows your device.</span></div>
            <div class="seg" role="group" aria-label="Theme">
              <button class="seg-btn ${themePref === "dark" ? "is-active" : ""}" data-action="set-theme" data-set-theme="dark">🌙 Dark</button>
              <button class="seg-btn ${themePref === "light" ? "is-active" : ""}" data-action="set-theme" data-set-theme="light">☀️ Light</button>
              <button class="seg-btn ${themePref === "system" ? "is-active" : ""}" data-action="set-theme" data-set-theme="system">🖥️ System</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Color theme</b><span>Six designed palettes. Surfaces, charts and heat follow the theme. Works with dark, light or system mode.</span></div>
            <div class="seg theme-seg" role="group" aria-label="Color theme">
              <span class="seg-btn is-active seg-static"><span class="theme-dot" style="background:${cthemeMeta.preview.accent}"></span>${esc(cthemeMeta.name)}</span>
              <button type="button" class="seg-btn ${state.cthemeOpen ? "is-active" : ""}" data-action="toggle-ctheme" aria-expanded="${state.cthemeOpen ? "true" : "false"}" aria-label="${state.cthemeOpen ? "Collapse" : "Change"} color theme">Change</button>
            </div>
          </div>
          ${state.cthemeOpen ? `
          <div class="theme-grid" role="radiogroup" aria-label="Color theme">
            ${COLOR_THEMES.map((t) => themeCardHTML(t, ctheme)).join("")}
          </div>` : ""}
          <div class="setting-row">
            <div class="setting-label"><b>Animations</b><span>Ambient background glows, card highlights, chart draw-ins and entrance animations. Respects your system's reduced-motion preference.</span></div>
            <div class="seg" role="group" aria-label="Animations">
              <button class="seg-btn ${anim ? "is-active" : ""}" data-action="set-animations" data-set-animations="on">✨ On</button>
              <button class="seg-btn ${!anim ? "is-active" : ""}" data-action="set-animations" data-set-animations="off">Off</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Week starts on</b><span>Sets the first day for weekly summaries and calendar layouts.</span></div>
            <div class="seg" role="group" aria-label="Week starts on">
              <button type="button" class="seg-btn ${weekStartsOn === "monday" ? "is-active" : ""}" data-action="set-week-start" data-week-start="monday" aria-pressed="${weekStartsOn === "monday"}">Monday</button>
              <button type="button" class="seg-btn ${weekStartsOn === "sunday" ? "is-active" : ""}" data-action="set-week-start" data-week-start="sunday" aria-pressed="${weekStartsOn === "sunday"}">Sunday</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Weight unit</b><span>Only affects new records — existing ones keep their units.</span></div>
            <div class="seg" role="group" aria-label="Weight unit">
              <button class="seg-btn ${wt === "kg" ? "is-active" : ""}" data-action="set-weightunit" data-set-weightunit="kg">kg</button>
              <button class="seg-btn ${wt === "lb" ? "is-active" : ""}" data-action="set-weightunit" data-set-weightunit="lb">lb</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Replay App Tour</b><span>Start the introductory tour again to review the main sections of Focus.</span></div>
            <button class="btn" data-action="replay-tour">▶ Replay App Tour</button>
          </div>
        </div>` : ""}

        ${tab === "profile" ? `<div class="card data-card">
          <h3>Profile</h3>
          <p class="desc">Your body profile — height and neck power the BMI and body-fat estimates, so you only set them once.</p>
          <div class="setting-row">
            <div class="setting-label"><b>Body profile</b><span>Used for the body-fat estimate (U.S. Navy method) in Tools and Progress.</span></div>
            <div class="seg" role="group" aria-label="Body profile">
              <button class="seg-btn ${sex === "male" ? "is-active" : ""}" data-action="set-sex" data-set-sex="male">Male</button>
              <button class="seg-btn ${sex === "female" ? "is-active" : ""}" data-action="set-sex" data-set-sex="female">Female</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Height</b><span>Your height barely changes — set it here and every estimate uses it. Accepted range: 100–250 cm (39–98 in).</span></div>
            <div class="input-with-unit">
              <input class="input" id="setHeight" type="number" step="any" min="${hLim.min}" max="${hLim.max}" placeholder="175" value="${hDisp.text}" title="Between ${hLim.min} and ${hLim.max} ${hDisp.unit}" aria-label="Height">
              <select class="select" id="setHeightUnit" aria-label="Height unit">
                <option value="cm" ${hDisp.unit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${hDisp.unit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Age</b><span>Saved with your profile. Whole number from 10 to 100.</span></div>
            <input class="input" id="setAge" type="number" min="${SETTING_LIMITS.age.min}" max="${SETTING_LIMITS.age.max}" step="1" placeholder="e.g. 30" value="${s.age ?? ""}" style="width:90px" title="Between 10 and 100 years" aria-label="Age">
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Neck</b><span>Used for the body-fat estimate (U.S. Navy method). Accepted range: 20–60 cm (8–24 in). Past Neck records still work as a fallback.</span></div>
            <div class="input-with-unit">
              <input class="input" id="setNeck" type="number" step="any" min="${nLim.min}" max="${nLim.max}" placeholder="38" value="${nDisp.text}" title="Between ${nLim.min} and ${nLim.max} ${nDisp.unit}" aria-label="Neck">
              <select class="select" id="setNeckUnit" aria-label="Neck unit">
                <option value="cm" ${nDisp.unit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${nDisp.unit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Save profile</b><span>Height, neck and age are applied to the BMI & body-fat tools.</span></div>
            <button class="btn btn-primary" data-action="save-profile">${ICONS.check} Save</button>
          </div>
        </div>` : ""}

        ${tab === "goals" ? `<div class="card data-card">
          <h3>🎯 Goals</h3>
          <p class="desc">Set daily and weekly targets. Progress shows on the dashboard and lights up on the calendar when you beat them. Leave a field empty to skip that goal.</p>
          <div class="goal-form">
            <div class="goal-field">
              <label for="goalCal">🔥 Daily calories</label>
              <div class="input-with-unit">
                <input class="input" id="goalCal" type="number" min="${SETTING_LIMITS.calPerDay.min}" max="${SETTING_LIMITS.calPerDay.max}" step="1" placeholder="50–20,000" value="${g.calPerDay ?? ""}" title="Between 50 and 20,000 kcal">
                <span class="suffix">kcal</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalDur">⏱️ Daily duration</label>
              <div class="input-with-unit">
                <input class="input" id="goalDur" type="number" min="${SETTING_LIMITS.durPerDay.min}" max="${SETTING_LIMITS.durPerDay.max}" step="1" placeholder="5–720" value="${g.durPerDay ?? ""}" title="Between 5 and 720 minutes">
                <span class="suffix">min</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalWk">Weekly workouts</label>
              <div class="input-with-unit">
                <input class="input" id="goalWk" type="number" min="${SETTING_LIMITS.workoutsPerWeek.min}" max="${SETTING_LIMITS.workoutsPerWeek.max}" step="1" placeholder="1–7" value="${g.workoutsPerWeek ?? ""}" title="Between 1 and 7 days per week">
                <span class="suffix">days</span>
              </div>
            </div>
            <div class="goal-field goal-field-wide">
              <label for="goalWeight">Target weight</label>
              <div class="input-with-unit">
                <input class="input" id="goalWeight" type="number" min="${wLim.min}" max="${wLim.max}" step="any" placeholder="Optional" value="${targetWeightValue}" title="Between ${wLim.min} and ${wLim.max} ${wt}">
                <select class="select" id="goalWeightUnit" aria-label="Target weight unit"><option value="lb" ${wt === "lb" ? "selected" : ""}>lb</option><option value="kg" ${wt === "kg" ? "selected" : ""}>kg</option></select>
              </div>
            </div>
            <div class="goal-actions">
              <button class="btn btn-primary" data-action="save-goals">${ICONS.check} Save goals</button>
            </div>
          </div>
        </div>` : ""}

        ${tab === "recovery" ? recoveryCardHTML() : ""}

        ${tab === "notifications" ? `<div class="card data-card">
          <h3>Notifications</h3>
          <p class="desc">Gentle nudges to keep your tracking on rails. Browser notifications need permission — your browser will ask once.</p>
          <div class="setting-row">
            <div class="setting-label"><b>Daily workout reminder</b><span>Shows a browser notification at your training time.</span></div>
            <div class="seg" role="group" aria-label="Daily workout reminder">
              <button type="button" class="seg-btn ${wRem ? "is-active" : ""}" data-action="set-workout-reminder" data-set-workout-reminder="on" aria-pressed="${wRem}">On</button>
              <button type="button" class="seg-btn ${!wRem ? "is-active" : ""}" data-action="set-workout-reminder" data-set-workout-reminder="off" aria-pressed="${!wRem}">Off</button>
            </div>
          </div>
          <div class="setting-row ${wRem ? "" : "is-disabled"}">
            <div class="setting-label"><b>Remind me at</b><span>Your daily training time.</span></div>
            <div class="remind-picker">
              <input class="input" id="setWorkoutTime" type="time" value="${wTime}" ${wRem ? "" : "disabled"} aria-label="Workout reminder time">
              <button class="btn btn-sm btn-ghost" data-action="test-reminder" ${wRem ? "" : "disabled"}>Send test</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Backup reminder</b><span>Reminds you to download a JSON backup after your last one.</span></div>
            <div class="seg" role="group" aria-label="Backup reminder">
              <button class="seg-btn ${rem ? "is-active" : ""}" data-action="set-backup-reminder" data-set-backup-reminder="on">✨ On</button>
              <button class="seg-btn ${!rem ? "is-active" : ""}" data-action="set-backup-reminder" data-set-backup-reminder="off">Off</button>
            </div>
          </div>
          <div class="setting-row ${rem ? "" : "is-disabled"}">
            <div class="setting-label"><b>Remind every</b><span>How often to nudge you for a backup after your last one.</span></div>
            <div class="remind-picker">
              <input class="input" id="setBackupDays" type="number" min="1" max="${REMINDER_MAX[remUnit] || 365}" step="1" value="${remVal}" ${rem ? "" : "disabled"} aria-label="Backup reminder interval">
              <select class="select" id="setBackupUnit" ${rem ? "" : "disabled"} aria-label="Backup reminder unit">
                <option value="days" ${remUnit === "days" ? "selected" : ""}>days</option>
                <option value="weeks" ${remUnit === "weeks" ? "selected" : ""}>weeks</option>
                <option value="years" ${remUnit === "years" ? "selected" : ""}>years</option>
              </select>
            </div>
          </div>
        </div>` : ""}

        ${tab === "data" ? `<div class="card data-card">
          <h3>Data & privacy</h3>
          <p class="desc">Your data never leaves this device. Export, import and deletion live in the Data view.</p>
          <div class="setting-row">
            <div class="setting-label"><b>Privacy</b><span>Focus is designed to be completely private.</span></div>
            <button type="button" class="info-btn" id="privacyInfoBtn" aria-label="About privacy">${ICONS.info}</button>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Stored data</b><span>Workouts, measurements and settings in this browser.</span></div>
            <span class="stat-pill">${St().fmtNum(w + m)} records · ${dataSize} KB</span>
          </div>
          ${storageProtectionRowHTML()}
          <div class="setting-row">
            <div class="setting-label"><b>Manage data</b><span>Backups, CSV/Excel/PDF export, import and deletion.</span></div>
            <button class="btn" data-action="goto" data-view="data">${ICONS.database} Open Data</button>
          </div>
        </div>` : ""}

        ${tab === "about" ? `<div class="card data-card">
          <h3>About</h3>
          <p class="desc">Focus — a personal, offline fitness tracker.</p>
          <ul class="about-list">
            <li><b>Data</b> — ${St().fmtNum(w)} workouts · ${St().fmtNum(m)} measurements</li>
            <li><b>Version</b> — ${versionStr}</li>
            <li><b>Storage</b> — your browser's IndexedDB</li>
            <li><b>Offline</b> — ${esc(Focus.Pwa && Focus.Pwa.offlineStatusText ? Focus.Pwa.offlineStatusText() : "open index.html and it just works")}</li>
          </ul>
        </div>` : ""}
      </div>`;
    // Switching a length unit converts the typed value so the measurement stays
    // physically the same (175 cm -> 68.9 in), not 175 inches.
    bindLengthUnitConversion("setHeight", "setHeightUnit", "height");
    bindLengthUnitConversion("setNeck", "setNeckUnit", "neck");
    bindGoalWeightUnit();
    // Privacy details live behind the ⓘ button to keep the card compact.
    const privacyBtn = document.getElementById("privacyInfoBtn");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => openInfoPop(privacyBtn, PRIVACY_HTML));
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
          const msg = `Backup reminder must be a whole number between 1 and ${max} ${unit}. Zero or negative days cannot be scheduled, and more than ${max} ${unit} is too far ahead.`;
          showFieldError(daysInp, msg);
          toast(msg, "warn", 5500);
          daysInp.value = daysInp.dataset.last || String(remVal);
          return;
        }
        clearFieldError(daysInp);
        applyReminder(v, unit);
        toast(`Backup reminder: every ${v} ${unit}`);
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
        toast(`Backup reminder: every ${v} ${unit}`);
      });
    }
    // Workout reminder time applies instantly and reschedules the notification.
    const wTimeInp = document.getElementById("setWorkoutTime");
    if (wTimeInp) {
      wTimeInp.addEventListener("change", () => {
        const t = wTimeInp.value;
        const mt = /^(\d{2}):(\d{2})$/.exec(t);
        if (!mt || Number(mt[1]) > 23 || Number(mt[2]) > 59) {
          const msg = "Workout reminder time must be between 00:00 and 23:59 (for example 18:00).";
          showFieldError(wTimeInp, msg);
          toast(msg, "warn", 5500);
          return;
        }
        clearFieldError(wTimeInp);
        Focus.App.setSetting("workoutReminderTime", t).then(() => {
          toast(`Workout reminder at ${t}`);
          if (Focus.App.rescheduleWorkoutReminder) Focus.App.rescheduleWorkoutReminder();
        });
      });
    }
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
