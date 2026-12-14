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
  const Custom = () => Focus.Custom;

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

  /* ===================================================================
   * CUSTOM THEME COLOR EDITOR
   * Every color control is one row: swatch picker + HEX field + presets.
   * The draft lives in state.customDraft; nothing is persisted until Save.
   * ================================================================= */

  /* Quick palette: one tone per family so any role can be set fast. */
  const CUSTOM_PRESETS = [
    "#E5352B", "#E8845C", "#FBBF24", "#A3E635", "#34D399", "#4EA8A0",
    "#0EA5E9", "#5B8DEF", "#6D28D9", "#CE3372", "#94A3B8", "#FFFFFF"
  ];

  const CUSTOM_SECTIONS = [
    {
      id: "interface", title: "Main interface colors", open: true,
      hint: "Primary drives main actions and the heat calendar. Secondary is the complementary accent. Tertiary and extra accent cover supporting highlights.",
      fields: [
        ["primary", "Primary", "Primary buttons, active states, heat calendar"],
        ["secondary", "Secondary", "Secondary actions and complementary accents"],
        ["tertiary", "Tertiary", "Supporting highlights and badges"],
        ["quaternary", "Extra accent", "Fourth accent for charts and details"]
      ]
    },
    {
      id: "surfaces", title: "Background, surfaces and text", open: false,
      hint: "Structural colors. Keep text readable on the background you choose.",
      fields: [
        ["background", "Background", "App background"],
        ["backgroundSecondary", "Background secondary", "Alternating panels"],
        ["surface", "Card surface", "Cards and containers"],
        ["elevated", "Elevated surface", "Dialogs and popups"],
        ["border", "Border", "Borders and dividers"],
        ["textPrimary", "Text primary", "Main text"],
        ["textSecondary", "Text secondary", "Secondary text"],
        ["textMuted", "Text muted", "Faint labels"]
      ]
    },
    {
      id: "charts", title: "Chart colors", open: false,
      hint: "One color per metric, used by every chart that shows it.",
      fields: [
        ["workouts", "Workouts per month", "Workout counts and comparisons"],
        ["calories", "Calories per month", "Calories and average calories"],
        ["duration", "Workout duration", "Minutes and average minutes"],
        ["recoveryWorkout", "Recovery: workout", "Workout segment in the day-of-week chart"],
        ["recoveryRest", "Recovery: rest", "Rest segment"],
        ["recoveryMissed", "Recovery: missed", "Missed segment"]
      ]
    },
    {
      id: "rest", title: "REST and recovery action", open: false,
      hint: "The complementary color for Rest Day actions. Keep it distinct from the primary color so rest never reads as a workout.",
      fields: [
        ["accent", "REST color", "Rest Day buttons, tabs and calendar tint"]
      ]
    }
  ];

  function colorControlHTML(section, field, label, hint, value) {
    const id = "cfield-" + section + "-" + field;
    const path = section + "." + field;
    return `<div class="cfield" data-cfield-row="${path}">
      <label class="cfield-label" for="${id}"><b>${esc(label)}</b><span>${esc(hint)}</span></label>
      <div class="cfield-controls">
        <label class="cswatch" style="background:${value}" title="Pick ${esc(label)} color">
          <input type="color" value="${value}" data-cfield="${path}" aria-label="${esc(label)} color picker">
        </label>
        <input class="input chex" id="${id}" type="text" value="${value}" maxlength="7" spellcheck="false" inputmode="text" data-cfield="${path}" aria-label="${esc(label)} hex value" aria-describedby="${id}-err">
        <span class="cfield-error" id="${id}-err" role="status" aria-live="polite"></span>
      </div>
      <div class="cpresets" role="group" aria-label="${esc(label)} presets">
        ${CUSTOM_PRESETS.map((c) => `<button type="button" class="cpreset" data-cpreset="${path}" data-value="${c}" style="background:${c}" aria-label="Set ${esc(label)} to ${c}" title="${c}"></button>`).join("")}
      </div>
    </div>`;
  }

  function customPreviewHTML(p) {
    const ink = Custom().inkFor(p.interface.primary);
    const restInk = Custom().inkFor(p.rest.accent);
    const max = 10;
    const bar = (v, color) => `<span style="height:${Math.round((v / max) * 100)}%;background:${color}"></span>`;
    return `<div class="cpreview" style="background:${p.surfaces.background};border-color:${p.surfaces.border};color:${p.surfaces.textPrimary}">
      <div class="cpv-surface" style="background:${p.surfaces.surface};border-color:${p.surfaces.border}">
        <div class="cpv-title">Live preview</div>
        <div class="cpv-text" style="color:${p.surfaces.textSecondary}">Secondary text sample</div>
        <div class="cpv-btns">
          <span class="cpv-btn" style="background:${p.interface.primary};color:${ink}">Primary</span>
          <span class="cpv-btn" style="background:${p.interface.secondary};color:${Custom().inkFor(p.interface.secondary)}">Secondary</span>
          <span class="cpv-btn" style="background:${p.interface.tertiary};color:${Custom().inkFor(p.interface.tertiary)}">Tertiary</span>
          <span class="cpv-btn" style="background:${p.rest.accent};color:${restInk}">Rest</span>
        </div>
        <div class="cpv-progress" style="background:${p.surfaces.backgroundSecondary}"><span style="width:64%;background:${p.interface.primary}"></span></div>
        <div class="cpv-chart">
          ${bar(7, p.charts.workouts)}${bar(9, p.charts.workouts)}${bar(4, p.charts.workouts)}
          ${bar(5, p.charts.calories)}${bar(8, p.charts.calories)}${bar(6, p.charts.calories)}
          ${bar(3, p.charts.duration)}${bar(6, p.charts.duration)}${bar(5, p.charts.duration)}
        </div>
        <div class="cpv-legend">
          <span><i style="background:${p.charts.workouts}"></i>Workouts</span>
          <span><i style="background:${p.charts.calories}"></i>Calories</span>
          <span><i style="background:${p.charts.duration}"></i>Duration</span>
        </div>
        <div class="cpv-legend">
          <span><i style="background:${p.charts.recoveryWorkout}"></i>Workout</span>
          <span><i style="background:${p.charts.recoveryRest}"></i>Rest</span>
          <span><i style="background:${p.charts.recoveryMissed}"></i>Missed</span>
        </div>
      </div>
    </div>`;
  }

  function customEditorHTML(p) {
    return `<div class="card data-card custom-editor" id="customThemeEditor">
      <h3>🎨 Custom theme colors</h3>
      <p class="desc">Choose every color of the Custom theme. Pick a swatch, type a HEX code, or tap a preset. Nothing changes until you save.</p>
      <div class="custom-editor-grid">
        <div class="custom-editor-fields">
          ${CUSTOM_SECTIONS.map((sec) => `
            <details class="cedit-section" ${sec.open ? "open" : ""}>
              <summary>${esc(sec.title)}</summary>
              <p class="cedit-hint">${esc(sec.hint)}</p>
              ${sec.fields.filter((f) => f[1] && p[sec.id][f[0]] != null).map(([key, label, hint]) => colorControlHTML(sec.id, key, label, hint, p[sec.id][key])).join("")}
            </details>`).join("")}
        </div>
        <div class="custom-editor-preview">
          <div id="customPreview">${customPreviewHTML(p)}</div>
        </div>
      </div>
      <div class="cedit-actions">
        <button type="button" class="btn btn-primary" data-caction="save">${ICONS.check} Save colors</button>
        <button type="button" class="btn" data-caction="cancel">Cancel</button>
        <button type="button" class="btn btn-ghost" data-caction="reset">Reset to defaults</button>
      </div>
    </div>`;
  }

  /** Current working palette: the draft while editing, else the saved one. */
  function customDraft() {
    if (!state.customDraft) {
      state.customDraft = Custom().resolveCustomPalette(Store().settings.customPalette);
    }
    return state.customDraft;
  }

  function refreshCustomPreview() {
    const box = document.getElementById("customPreview");
    if (box) box.innerHTML = customPreviewHTML(customDraft());
  }

  /** Rebuild every control from the draft (used after Reset). */
  function refreshCustomInputs() {
    const p = customDraft();
    Array.from(document.querySelectorAll("[data-cfield]"))
      .filter((el) => el.tagName === "INPUT")
      .forEach((input) => {
        const [section, field] = input.dataset.cfield.split(".");
        const value = p[section][field];
        input.value = value;
        if (input.type === "color") {
          const sw = input.closest(".cswatch");
          if (sw) sw.style.background = value;
        }
        const row = input.closest(".cfield");
        if (row) {
          row.classList.remove("is-invalid");
          const err = row.querySelector(".cfield-error");
          if (err) err.textContent = "";
        }
      });
    refreshCustomPreview();
  }

  /** Bind the editor once per render: live updates, presets, save/cancel/reset. */
  function bindCustomEditor() {
    const card = document.getElementById("customThemeEditor");
    if (!card) return;

    // Typing a HEX code or picking in the native picker updates draft + preview.
    card.addEventListener("input", (e) => {
      const path = e.target.dataset.cfield;
      if (!path) return;
      const [section, field] = path.split(".");
      const row = e.target.closest(".cfield");
      const draft = customDraft();
      const err = row && row.querySelector(".cfield-error");
      if (e.target.type === "color") {
        const value = Custom().normalizeHex(e.target.value);
        if (!value) return;
        draft[section][field] = value;
        if (err) err.textContent = "";
        if (row) {
          row.classList.remove("is-invalid");
          const hex = row.querySelector(".chex");
          if (hex) hex.value = value;
        }
        refreshCustomPreview();
        return;
      }
      // HEX text field: validate first, never write a bad value anywhere.
      const raw = e.target.value.trim();
      const value = Custom().normalizeHex(raw);
      if (!value) {
        if (row) row.classList.add("is-invalid");
        if (err) err.textContent = raw === "" ? "Enter a color" : "Use #RGB or #RRGGBB";
        return;
      }
      if (row) row.classList.remove("is-invalid");
      if (err) err.textContent = "";
      draft[section][field] = value;
      const sw = row && row.querySelector(".cswatch");
      if (sw) sw.style.background = value;
      const picker = row && row.querySelector('input[type="color"]');
      if (picker) picker.value = value;
      refreshCustomPreview();
    });

    // Normalize the typed text on blur ("abc" -> "#AABBCC").
    card.addEventListener("change", (e) => {
      if (e.target.classList.contains("chex")) {
        const norm = Custom().normalizeHex(e.target.value);
        if (norm) e.target.value = norm;
      }
    });

    card.addEventListener("click", (e) => {
      const preset = e.target.closest("[data-cpreset]");
      if (preset) {
        const [section, field] = preset.dataset.cpreset.split(".");
        const value = Custom().normalizeHex(preset.dataset.value);
        if (!value) return;
        customDraft()[section][field] = value;
        const row = preset.closest(".cfield");
        if (row) {
          row.classList.remove("is-invalid");
          const err = row.querySelector(".cfield-error");
          if (err) err.textContent = "";
          const hex = row.querySelector(".chex");
          if (hex) hex.value = value;
          const sw = row.querySelector(".cswatch");
          if (sw) sw.style.background = value;
          const picker = row.querySelector('input[type="color"]');
          if (picker) picker.value = value;
        }
        refreshCustomPreview();
        return;
      }
      const act = e.target.closest("[data-caction]");
      if (!act) return;
      const action = act.dataset.caction;
      if (action === "cancel") {
        state.customDraft = null;
        state.cthemeEditorOpen = false;
        renderSettings();
        toast("Custom colors: changes discarded");
        return;
      }
      if (action === "reset") {
        if (!window.confirm("Reset the Custom palette to its default colors? Your current Custom colors will be replaced.")) return;
        state.customDraft = Custom().clonePalette(Custom().DEFAULT_CUSTOM_PALETTE);
        refreshCustomInputs();
        toast("Custom palette reset to defaults");
        return;
      }
      if (action === "save") {
        const palette = Custom().resolveCustomPalette(customDraft());
        palette.version = Custom().VERSION;
        state.customDraft = Custom().clonePalette(palette);
        Store().setSetting("customPalette", palette).then(() => {
          if (currentCtheme() === "custom") Custom().applyCustomPalette(palette);
          state.cthemeEditorOpen = false;
          state.customDraft = null;
          toast("Custom colors saved 🎨");
          renderSettings();
        });
      }
    });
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
      <li>🚫 No internet connection is ever used.</li>
      <li>💾 Everything is stored in this browser only.</li>
      <li>📦 Move data with the export/import tools in the <b>Data</b> view.</li>
    </ul>`;

  /** Keep a length input physically the same when its unit toggles
   *  (175 cm -> 68.9 in), instead of turning 175 cm into 175 inches. */
  function bindLengthUnitConversion(inputId, unitId) {
    const input = document.getElementById(inputId);
    const unit = document.getElementById(unitId);
    if (!input || !unit) return;
    unit.addEventListener("change", () => {
      const v = parseFloat(input.value);
      if (isFinite(v) && v > 0) {
        input.value = unit.value === "in" ? Math.round(v / 2.54 * 10) / 10 : Math.round(v * 2.54 * 10) / 10;
      }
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
            <div class="setting-label"><b>Color theme</b><span>Six themes — five designed palettes plus your Custom colors. Surfaces, charts and heat follow the theme. Works with dark, light or system mode.</span></div>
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
            <div class="setting-label"><b>Custom colors</b><span>Design your own palette. Every color is editable and stays saved on this device.</span></div>
            <button type="button" class="btn btn-sm" id="customEditBtn" aria-expanded="${state.cthemeEditorOpen ? "true" : "false"}">🎨 ${state.cthemeEditorOpen ? "Hide editor" : "Edit Custom colors"}</button>
          </div>
          ${state.cthemeEditorOpen ? customEditorHTML(customDraft()) : ""}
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
            <div class="setting-label"><b>Height</b><span>Your height barely changes — set it here and every estimate uses it.</span></div>
            <div class="input-with-unit">
              <input class="input" id="setHeight" type="number" step="any" min="0" placeholder="175" value="${hDisp.text}" aria-label="Height">
              <select class="select" id="setHeightUnit" aria-label="Height unit">
                <option value="cm" ${hDisp.unit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${hDisp.unit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Age</b><span>Saved with your profile.</span></div>
            <input class="input" id="setAge" type="number" min="10" max="120" step="1" placeholder="e.g. 30" value="${s.age ?? ""}" style="width:90px" aria-label="Age">
          </div>
          <div class="setting-row">
            <div class="setting-label"><b>Neck</b><span>Used for the body-fat estimate (U.S. Navy method). Past Neck records still work as a fallback.</span></div>
            <div class="input-with-unit">
              <input class="input" id="setNeck" type="number" step="any" min="0" placeholder="38" value="${nDisp.text}" aria-label="Neck">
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
          <p class="desc">Set daily and weekly targets. Progress shows on the dashboard and lights up on the calendar when you beat them.</p>
          <div class="goal-form">
            <div class="goal-field">
              <label for="goalCal">🔥 Daily calories</label>
              <div class="input-with-unit">
                <input class="input" id="goalCal" type="number" min="0" step="1" placeholder="e.g. 500" value="${g.calPerDay ?? ""}">
                <span class="suffix">kcal</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalDur">⏱️ Daily duration</label>
              <div class="input-with-unit">
                <input class="input" id="goalDur" type="number" min="0" step="1" placeholder="e.g. 60" value="${g.durPerDay ?? ""}">
                <span class="suffix">min</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalWk">Weekly workouts</label>
              <div class="input-with-unit">
                <input class="input" id="goalWk" type="number" min="0" step="1" placeholder="e.g. 5" value="${g.workoutsPerWeek ?? ""}">
                <span class="suffix">days</span>
              </div>
            </div>
            <div class="goal-field">
              <label for="goalWeight">Target weight</label>
              <div class="input-with-unit">
                <input class="input" id="goalWeight" type="number" min="0" step="any" placeholder="Optional" value="${targetWeightValue}">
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
            <li><b>Offline</b> — open <code>Focus-Workout-Tracker.html</code> and it just works</li>
          </ul>
        </div>` : ""}
      </div>`;
    // Switching a length unit converts the typed value so the measurement stays
    // physically the same (175 cm -> 68.9 in), not 175 inches.
    bindLengthUnitConversion("setHeight", "setHeightUnit");
    bindLengthUnitConversion("setNeck", "setNeckUnit");
    // Custom theme color editor: open/close toggle plus live bindings.
    const customBtn = document.getElementById("customEditBtn");
    if (customBtn) {
      customBtn.addEventListener("click", () => {
        state.cthemeEditorOpen = !state.cthemeEditorOpen;
        if (!state.cthemeEditorOpen) state.customDraft = null;
        renderSettings();
      });
    }
    bindCustomEditor();
    // Privacy details live behind the ⓘ button to keep the card compact.
    const privacyBtn = document.getElementById("privacyInfoBtn");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => openInfoPop(privacyBtn, PRIVACY_HTML));
    }
    // Backup reminder interval — value in the selected unit (days/weeks/years),
    // clamped to the per-unit maximum and applied instantly.
    const daysInp = document.getElementById("setBackupDays");
    const unitSel = document.getElementById("setBackupUnit");
    if (daysInp && unitSel) {
      unitSel.dataset.prev = unitSel.value;
      daysInp.max = String(REMINDER_MAX[unitSel.value] || 365);
      const saveReminder = () => {
        const unit = unitSel.value;
        const v = Math.max(1, Math.min(REMINDER_MAX[unit] || 365, Math.round(Number(daysInp.value) || 1)));
        daysInp.value = v;
        Focus.App.setSetting("backupReminderDays", v);
        Focus.App.setSetting("backupReminderUnit", unit);
        Focus.UI.toast(`Backup reminder: every ${v} ${unit}`);
      };
      daysInp.addEventListener("change", saveReminder);
      unitSel.addEventListener("change", () => {
        // Keep the interval roughly the same when the unit changes (10 days -> 1 week).
        const fromDays = (parseFloat(daysInp.value) || 1) * (St().REMINDER_UNIT_DAYS[unitSel.dataset.prev || "days"] || 1);
        const unit = unitSel.value;
        const v = Math.max(1, Math.min(REMINDER_MAX[unit] || 365, Math.round(fromDays / (St().REMINDER_UNIT_DAYS[unit] || 1))));
        daysInp.value = v;
        daysInp.max = String(REMINDER_MAX[unit] || 365);
        unitSel.dataset.prev = unit;
        saveReminder();
      });
    }
    // Workout reminder time applies instantly and reschedules the notification.
    const wTimeInp = document.getElementById("setWorkoutTime");
    if (wTimeInp) {
      wTimeInp.addEventListener("change", () => {
        const t = wTimeInp.value;
        if (!/^\d{2}:\d{2}$/.test(t)) { Focus.UI.toast("Pick a valid time", "warn"); return; }
        Focus.App.setSetting("workoutReminderTime", t).then(() => {
          Focus.UI.toast(`Workout reminder at ${t}`);
          if (Focus.App.rescheduleWorkoutReminder) Focus.App.rescheduleWorkoutReminder();
        });
      });
    }
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderSettings
  });
})(window.Focus);
