/* =========================================================================
 * Focus.UI — shared forms: workout + measurement entry
 * -------------------------------------------------------------------------
 * Type picker, workout form and measurement form builders plus their
 * read/validate helpers. Modal + toast calls go through Focus.UI (owned
 * by ui.js); event wiring lives in app.js through data-action attributes.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/shared/forms.js.");
  const Store = () => Focus.Store;
  const UI = () => Focus.UI;
  const I = () => window.Focus && window.Focus.I18n;
  const t = (key, params) => {
    const tr = I();
    return tr ? tr.t(key, params) : key;
  };
  const typeLabel = (type) => {
    const tr = I();
    return (tr && typeof tr.workoutTypeLabel === "function") ? tr.workoutTypeLabel(type) : type;
  };
  const measLabel = (type) => {
    const tr = I();
    return (tr && typeof tr.measurementTypeLabel === "function") ? tr.measurementTypeLabel(type) : type;
  };
  const fmtDate = (iso) => {
    const St = window.Focus && window.Focus.Stats;
    if (St && typeof St.prettyDate === "function") {
      try { return St.prettyDate(iso); } catch (e) { /* fall back to ISO */ }
    }
    return iso;
  };
  const esc = Focus.UI.esc;
  const typeStyle = Focus.UI.typeStyle;
  const splitTypes = Focus.UI.splitTypes;
  const existingTypes = Focus.UI.existingTypes;
  const existingMeasTypes = Focus.UI.existingMeasTypes;
  const WORKOUT_DURATION_MAX = 720; // 12 hours, generous upper margin
  const WORKOUT_CALORIES_MAX = 10000;

  /* ---------------- workout form ---------------- */

  /** Preferred default order — defaults always come first in the picker. */
  const TYPE_OPTIONS = ["Back", "Triceps", "Chest", "Biceps", "Shoulders", "Legs", "Forearms", "Abs", "Walk", "Bike", "Cardio", "HIIT", "Other"];

  /** Ordered picker list: defaults, then user-added custom types (persisted in
   *  settings.customTypes), then any types still found in the data. Types the
   *  user removed (settings.removedTypes) are hidden everywhere — historical
   *  records keep their badges, they just leave the picker. */
  function pickerTypes() {
    const s = Store().settings;
    const removed = new Set(s.removedTypes || []);
    const custom = (s.customTypes || []).filter((t) => !removed.has(t));
    const fromData = existingTypes().filter((t) => !TYPE_OPTIONS.includes(t) && !custom.includes(t) && !removed.has(t));
    return [...TYPE_OPTIONS, ...custom, ...fromData];
  }

  /** Mini badges shown on the collapsed picker summary for the chosen types. */
  function typeSummaryHTML(selected) {
    const list = splitTypes(selected);
    if (!list.length) return `<span class="tpt-placeholder">${esc(t("shell.types.pickerPlaceholder"))}</span>`;
    return list.map((type) => {
      const st = typeStyle(type);
      return `<span class="tpt-badge" style="--tc:${st.color}">${esc(st.emoji)} ${esc(typeLabel(type))}</span>`;
    }).join("");
  }

  /** Emoji choices for a new custom type — the user picks one when adding it,
   *  so the chip shows one color dot plus the chosen emoji like defaults do. */
  const TYPE_EMOJI_OPTIONS = ["💪", "🏋️", "🦵", "🏃", "🚴", "🏊", "🤸", "🧘", "🧗", "⚡", "🔥", "❤️", "⭐", "🎯", "🚶", "🏀", "🥊", "🤷", "🏆", "🥇", "💯", "🚀", "⚽", "🏐", "🎾", "🏓", "🥋", "🛹", "⛸️", "🤾"];
  function typeEmojiGridHTML(prefix) {
    return TYPE_EMOJI_OPTIONS.map((e, i) => `<button type="button" class="emoji-opt${i === 0 ? " is-on" : ""}" role="option" aria-selected="${i === 0}" data-action="pick-emoji" data-picker="${prefix}" data-emoji="${esc(e)}" title="${esc(e)}">${esc(e)}</button>`).join("");
  }

  /** Collapsed-by-default toggle + chip multi-select for workout types.
   *  `prefix` scopes the ids ("wf" for the modal form, "qa" for quick add).
   *  Non-default chips carry a small ✕ so users can add/remove their own types. */
  function typePickerHTML(prefix, selected) {
    const sel = new Set(splitTypes(selected));
    const all = pickerTypes();
    const chips = all.map((type) => {
      const st = typeStyle(type);
      const removable = !TYPE_OPTIONS.includes(type);
      const label = typeLabel(type);
      return `<button type="button" class="type-chip${sel.has(type) ? " is-on" : ""}" data-action="toggle-type" data-picker="${prefix}" data-type="${esc(type)}" style="--tc:${st.color}" title="${esc(label)}"><span class="tcdot"></span>${esc(st.emoji)} ${esc(label)}${removable ? `<span class="type-chip-x" data-action="remove-type" data-picker="${prefix}" data-type="${esc(type)}" title="${esc(t("shell.types.removeFromList", { name: label }))}">✕</span>` : ""}</button>`;
    }).join("");
    return `
      <div class="type-picker-wrap">
        <button type="button" class="type-picker-toggle" id="${prefix}PickerToggle" data-action="toggle-picker" data-picker="${prefix}" aria-expanded="false" aria-controls="${prefix}Picker">
          <span class="tpt-value" id="${prefix}PickerValue">${typeSummaryHTML(selected)}</span>
          <span class="tpt-chev" aria-hidden="true">▾</span>
        </button>
        <div class="type-picker-body" id="${prefix}Picker" hidden>
          <div class="type-picker">${chips}</div>
          <div class="type-custom-row">
            <input class="input" id="${prefix}CustomType" type="text" placeholder="${esc(t("shell.types.customPlaceholder"))}" maxlength="40" aria-label="${esc(t("shell.types.customAria"))}">
            <button type="button" class="emoji-toggle" id="${prefix}EmojiToggle" data-action="toggle-emoji" data-picker="${prefix}" aria-haspopup="listbox" aria-expanded="false" aria-controls="${prefix}EmojiGrid" aria-label="${esc(t("shell.types.emojiAria"))}" title="${esc(t("shell.types.emojiTitle"))}">
              <span class="emoji-current" id="${prefix}EmojiValue">${TYPE_EMOJI_OPTIONS[0]}</span><span class="emoji-chev" aria-hidden="true">▾</span>
            </button>
            <input type="hidden" id="${prefix}CustomEmoji" value="${TYPE_EMOJI_OPTIONS[0]}">
            <button type="button" class="btn btn-ghost btn-sm" data-action="add-type" data-picker="${prefix}">${esc(t("shell.types.add"))}</button>
            <div class="emoji-grid" id="${prefix}EmojiGrid" role="listbox" aria-label="${esc(t("shell.types.emojiChoices"))}" hidden>${typeEmojiGridHTML(prefix)}</div>
          </div>
        </div>
      </div>`;
  }

  /** Individual type badges for a stored type string ("Back, Biceps"). */
  function typeBadgesHTML(typeStr) {
    const parts = splitTypes(typeStr);
    return (parts.length ? parts : ["Other"]).map((type) => {
      const st = typeStyle(type);
      return `<span class="type-badge badge"><span class="dot" style="background:${st.color}"></span>${esc(st.emoji)} ${esc(typeLabel(type))}</span>`;
    }).join("");
  }

  function workoutFormHTML(values = {}) {
    const selected = splitTypes(values.type || "");
    return `
      <h2>${esc(values.id ? t("shell.forms.editWorkout") : t("shell.forms.addWorkout"))}</h2>
      <p class="modal-sub">${esc(values.id ? t("shell.forms.editWorkoutSub") : t("shell.forms.addWorkoutSub"))}</p>
      <form id="workoutForm">
        <div class="form-grid">
          <div class="field">
            <label for="wfDate">${esc(t("shell.forms.date"))}</label>
            <input class="input" id="wfDate" name="date" type="date" required max="${St_todayISO()}" value="${esc(values.date || "")}">
          </div>
          <div class="field" style="grid-column:1/-1">
            <label for="wfPickerToggle">${esc(t("shell.forms.workoutTypes"))}</label>
            ${typePickerHTML("wf", selected)}
            <input type="hidden" id="wfType" name="type" value="${esc(values.type || "")}">
          </div>
          <div class="field">
            <label for="wfDuration">${esc(t("shell.forms.duration"))}</label>
            <input class="input" id="wfDuration" name="duration" type="number" min="1" max="720" step="1" placeholder="${esc(t("shell.forms.durationPlaceholder"))}" value="${values.duration ?? ""}">
          </div>
          <div class="field">
            <label for="wfCalories">${esc(t("shell.forms.calories"))}</label>
            <input class="input" id="wfCalories" name="calories" type="number" min="0" max="10000" step="1" placeholder="${esc(t("shell.forms.caloriesPlaceholder"))}" value="${values.calories ?? ""}">
          </div>
        </div>
        <div class="field">
          <label for="wfNotes">${esc(t("shell.forms.notes"))}</label>
          <input class="input" id="wfNotes" name="notes" type="text" placeholder="${esc(t("shell.forms.workoutNotesPlaceholder"))}" value="${esc(values.notes || "")}">
        </div>
        <p class="form-error" id="wfError" role="alert" aria-atomic="true" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>${esc(t("shell.forms.cancel"))}</button>
          ${values.id ? "" : `<button type="button" class="btn btn-ghost" id="saveAnother">${esc(t("shell.forms.saveAddAnother"))}</button>`}
          <button type="submit" class="btn btn-primary">${esc(values.id ? t("shell.forms.saveChanges") : t("shell.forms.addWorkout"))}</button>
        </div>
      </form>`;
  }

  /** Read + validate the workout form fields. Returns { data } or { error },
   *  so the modal, "Save & add another" and the dashboard quick add all share
   *  one set of rules and messages. */
  function readWorkoutForm(f) {
    const date = f.date.value;
    const type = f.type.value;
    const duration = f.duration.value === "" ? null : Number(f.duration.value);
    const calories = f.calories.value === "" ? null : Number(f.calories.value);
    if (!date) return { error: t("shell.forms.errorPickDate"), field: "date" };
    if (date > St_todayISO()) return { error: t("shell.forms.errorFutureDate"), field: "date" };
    if (!type) return { error: t("shell.forms.errorPickType"), field: "type" };
    if (duration != null && (!isFinite(duration) || Math.floor(duration) !== duration || duration < 1 || duration > WORKOUT_DURATION_MAX)) return { error: t("shell.forms.errorDuration"), field: "duration" };
    if (calories != null && (!isFinite(calories) || Math.floor(calories) !== calories || calories < 0 || calories > WORKOUT_CALORIES_MAX)) return { error: t("shell.forms.errorCalories"), field: "calories" };
    return { data: { date, type, duration, calories, notes: f.notes ? f.notes.value.trim() : "" } };
  }

  function openWorkoutForm(values = {}) {
    const wfErrEl = (f) => f.querySelector("#wfError");
    const wfClearInvalid = (f) => {
      f.querySelectorAll('[aria-invalid="true"], [aria-describedby="wfError"]').forEach((el) => {
        el.removeAttribute("aria-invalid");
        if (el.getAttribute("aria-describedby") === "wfError") el.removeAttribute("aria-describedby");
      });
    };
    const wfClearErr = (f) => {
      const err = wfErrEl(f);
      if (err) { err.hidden = true; err.textContent = ""; }
      wfClearInvalid(f);
    };
    const wfShowErr = (f, message, fieldName) => {
      const err = wfErrEl(f);
      if (!err) return;
      err.textContent = message;
      err.hidden = false;
      wfClearInvalid(f);
      const ids = { date: "wfDate", type: "wfPickerToggle", duration: "wfDuration", calories: "wfCalories" };
      const target = f.querySelector("#" + (ids[fieldName] || ""));
      if (fieldName === "type") {
        const hiddenType = f.querySelector("#wfType");
        if (hiddenType) hiddenType.setAttribute("aria-describedby", "wfError");
      }
      if (!target) return;
      target.setAttribute("aria-invalid", "true");
      target.setAttribute("aria-describedby", "wfError");
      try { target.focus({ preventScroll: false }); } catch (e) { target.focus(); }
    };
    UI().openModal(workoutFormHTML(values), {
      onSubmit: (f, { close }) => {
        const read = readWorkoutForm(f);
        if (read.error) { wfShowErr(f, read.error, read.field); return; }
        wfClearErr(f);
        const data = read.data;
        if (values.id) {
          const old = Store().workouts.find((x) => x.id === values.id);
          const moved = !!(old && data.date && data.date !== old.date);
          const refocusMoved = () => {
            if (!moved) return;
            const run = () => { if (window.Focus && window.Focus.UI && window.Focus.UI.refocusCalendarAfterMutation) window.Focus.UI.refocusCalendarAfterMutation("workout-moved", data.date); };
            run();
            setTimeout(run, 0);
          };
          const finishEdit = () => Store().updateWorkout(values.id, data).then(() => {
            // Moving onto a rest date converts it: the workout wins the date.
            const rest = data.date && old && data.date !== old.date && Store().rests && Store().rests.find((r) => r.date === data.date);
            const done = () => { UI().toast(rest ? t("shell.forms.workoutMovedRestConverted") : t("shell.forms.workoutUpdated")); refocusMoved(); };
            if (rest) return Store().deleteRest(data.date).then(done);
            done();
          }).catch((e) => UI().toast((e && e.message) || t("shell.quickAdd.saveWorkoutFailed"), "warn"));
          // Moving a workout off its date can invalidate later Rest Days
          // under the missed-streak rule — surface the impact like deletes
          // do, never silently invalidate.
          const R = window.Focus && window.Focus.Recovery;
          const staying = old && data.date && data.date !== old.date && Store().workouts.some((x) => x.date === old.date && x.id !== old.id);
          const impact = (R && old && data.date && data.date !== old.date && !staying)
            ? R.impactOfWorkoutRemoval(old.date, Store().recoveryCtx())
            : { ok: true, affected: [] };
          if (!impact.ok && impact.affected.length) {
            // Close the edit dialog first: confirmDialog reuses the same
            // modal shell, so closing afterwards would wipe it.
            close();
            UI().confirmDialog({
              title: t("shell.forms.moveWorkoutTitle"),
              message: t(impact.affected.length === 1 ? "shell.forms.moveWorkoutMessage.one" : "shell.forms.moveWorkoutMessage.other", { oldDate: fmtDate(old.date), dates: impact.affected.map(fmtDate).join(", ") }),
              confirmLabel: t("shell.forms.moveWorkoutConfirm"),
              danger: false,
              onConfirm: () => finishEdit().then(() => Promise.all(impact.affected.map((d) => Store().deleteRest(d))).then(() => { UI().toast(t("shell.forms.workoutMovedRestRemoved")); refocusMoved(); }))
            });
          } else {
            finishEdit();
            close();
          }
        } else {
          // REST-to-WORKOUT conversion: a workout wins the date — drop the
          // rest record, keep its notes when the workout has none.
          Store().addWorkout(data).then((w) => {
            const rest = Store().rests && Store().rests.find((r) => r.date === data.date);
            if (rest) {
              if (!data.notes && rest.notes) Store().updateWorkout(w.id, { notes: rest.notes });
              Store().deleteRest(data.date).then(() => UI().toast(t("shell.forms.restConvertedToWorkout")));
            } else {
              UI().toast(t("shell.forms.workoutAdded"));
            }
          }).catch((e) => UI().toast((e && e.message) || t("shell.quickAdd.saveWorkoutFailed"), "warn"));
          close();
        }
      },
      onOpen: (m) => {
        const wfForm = m.querySelector("#workoutForm");
        if (wfForm) {
          wfForm.addEventListener("input", () => wfClearErr(wfForm));
          wfForm.addEventListener("change", () => wfClearErr(wfForm));
          wfForm.addEventListener("click", (e) => {
            const pick = e.target && e.target.closest ? e.target.closest('[data-action="toggle-type"], [data-action="add-type"]') : null;
            if (pick) wfClearErr(wfForm);
          });
        }
        m.querySelector("#saveAnother")?.addEventListener("click", () => {
          const f = m.querySelector("#workoutForm");
          wfClearErr(f);
          const read = readWorkoutForm(f);
          if (read.error) { wfShowErr(f, read.error, read.field); return; }
          Store().addWorkout(read.data).then(() => {
            UI().toast(t("shell.forms.workoutAddedKeepGoing"));
            f.duration.value = ""; f.calories.value = ""; f.notes.value = "";
            f.calories.focus();
          }).catch((e) => UI().toast((e && e.message) || t("shell.quickAdd.saveWorkoutFailed"), "warn"));
        });
      }
    });
  }

  /* ---------------- measurement form ---------------- */

  const UNITS = ["", "kg", "lb", "g", "cm", "in", "%", "mm", "m"];
  // Units each built-in measurement type accepts (see MEAS_LIMITS). Custom
  // types accept any unit from UNITS plus a typed custom unit.
  const TYPE_UNITS = {
    Weight: ["kg", "lb", "g"],
    "Body Fat %": ["%"],
    Height: ["cm", "in", "mm", "m"],
    Neck: ["cm", "in"],
    Waist: ["cm", "in"],
    Chest: ["cm", "in"],
    Hips: ["cm", "in"],
    Arm: ["cm", "in"],
    Thigh: ["cm", "in"]
  };
  const CUSTOM_UNIT = "__custom_unit__";
  const UNIT_DEFAULTS = { Weight: "kg", "Body Fat %": "%", Height: "cm", Waist: "cm", Neck: "cm", Chest: "cm", Hips: "cm", Arm: "cm", Thigh: "cm" };

  /** Sensible default unit for a measurement type ('' when unknown). Weight honours the user's preferred unit in Settings. */
  function unitDefault(type) {
    if (type === "Weight") return Store().settings.weightUnit || UNIT_DEFAULTS.Weight;
    return UNIT_DEFAULTS[type] || "";
  }

  /* Realistic measurement ranges (generous margins around normal values).
     A known type with an unknown/empty unit falls back to a broad sanity range. */
  const MEAS_LIMITS = {
    Weight: { kg: [30, 300], lb: [66, 661.5], g: [30000, 300000] },
    "Body Fat %": { "%": [1, 75], "": [1, 75] },
    Height: { cm: [100, 250], in: [39, 98.5], mm: [1000, 2500], m: [1, 2.5] },
    Neck: { cm: [20, 60], in: [8, 24] },
    Waist: { cm: [40, 250], in: [16, 98] },
    Chest: { cm: [50, 250], in: [20, 98] },
    Hips: { cm: [50, 250], in: [20, 98] },
    Arm: { cm: [10, 100], in: [4, 40] },
    Thigh: { cm: [20, 150], in: [8, 60] }
  };
  const MEAS_FALLBACK_LIMIT = { min: 0.1, max: 100000 };
  const MEAS_DIGITS = { builtin: { maxInt: 3, maxDec: 2 }, custom: { maxInt: 4, maxDec: 2 } };

  /** Custom measurements are any type without a built-in range entry. */
  function isCustomMeasurementType(type) {
    const key = type == null ? "" : String(type);
    return !Object.prototype.hasOwnProperty.call(MEAS_LIMITS, key);
  }

  /** Units accepted for a measurement type. Custom types accept any unit. */
  function measurementUnits(type) {
    if (isCustomMeasurementType(type)) return UNITS.slice();
    return (TYPE_UNITS[type] || UNITS).slice();
  }

  /** True when the unit is compatible with the measurement type. */
  function unitCompatible(type, unit) {
    if (isCustomMeasurementType(type)) return true;
    return measurementUnits(type).includes(String(unit == null ? "" : unit).trim());
  }

  /** Localized error for an incompatible unit, or "" when the unit is valid. */
  function measurementUnitError(type, unit) {
    if (unitCompatible(type, unit)) return "";
    const u = String(unit == null ? "" : unit).trim();
    return t("shell.forms.errorMeasurementUnit", {
      type: measLabel(type) || type,
      unit: u || t("shell.forms.none")
    });
  }

  /** Whole digits and decimals allowed for a measurement type. */
  function measurementDigitLimits(type) {
    return isCustomMeasurementType(type) ? MEAS_DIGITS.custom : MEAS_DIGITS.builtin;
  }

  function measurementLimits(type, unit) {
    const entry = MEAS_LIMITS[type];
    const u = unit == null ? "" : String(unit);
    if (entry) {
      if (entry[u]) return { min: entry[u][0], max: entry[u][1] };
      if (u === "" && entry[""]) return { min: entry[""][0], max: entry[""][1] };
    }
    return { min: MEAS_FALLBACK_LIMIT.min, max: MEAS_FALLBACK_LIMIT.max };
  }

  function fmtLimitNum(n) {
    return String(Math.round(Number(n) * 100) / 100);
  }

  /** Localized validation message for a measurement value, or "" when valid. */
  function measurementRangeError(type, raw, unit) {
    const s = String(raw == null ? "" : raw).trim();
    if (s === "") return t("shell.forms.errorValuePositive");
    const label = measLabel(type) || type || t("shell.forms.measurement");
    const digits = measurementDigitLimits(type);
    const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
    const intPart = m ? m[1] : "";
    const decPart = m && m[2] != null ? m[2] : "";
    const digitsOk = !!m && (intPart.length > 0 || decPart.length > 0) &&
      intPart.length <= digits.maxInt && decPart.length <= digits.maxDec;
    if (!digitsOk) {
      return t("shell.forms.errorMeasurementDigits", {
        type: label, maxInt: digits.maxInt, maxDec: digits.maxDec
      });
    }
    const lim = measurementLimits(type, unit);
    const v = Number(s);
    if (isFinite(v) && v >= lim.min && v <= lim.max) return "";
    return t("shell.forms.errorMeasurementRange", {
      type: label,
      min: fmtLimitNum(lim.min),
      max: fmtLimitNum(lim.max),
      unit: unit ? " " + unit : ""
    });
  }

  function syncMeasurementLimit(input, type, unit) {
    if (!input) return;
    const lim = measurementLimits(type, unit);
    const digits = measurementDigitLimits(type);
    input.min = String(lim.min);
    input.max = String(lim.max);
    input.dataset.maxInt = String(digits.maxInt);
    input.dataset.maxDec = String(digits.maxDec);
  }

  const MEAS_TYPE_OPTIONS = ["Weight", "Body Fat %", "Height", "Neck", "Waist", "Chest", "Hips", "Arm", "Thigh"];
  function measurementTypes() {
    // Neck is profile data (Settings › Profile), not a Progress measurement.
    return Array.from(new Set([...MEAS_TYPE_OPTIONS, ...existingMeasTypes()])).filter((t) => t !== "Neck");
  }

  function unitOptsHTML(selected, allowCustom, type) {
    const sel = selected == null ? "" : String(selected);
    const baseUnits = type && !isCustomMeasurementType(type) ? (TYPE_UNITS[type] || UNITS) : UNITS;
    const customSelected = !!allowCustom && sel !== "" && !baseUnits.includes(sel);
    const base = baseUnits.map((u) => `<option value="${esc(u)}" ${u === sel ? "selected" : ""}>${u === "" ? esc(t("shell.forms.none")) : esc(u)}</option>`).join("");
    if (!allowCustom) return base;
    const customOpt = `<option value="${CUSTOM_UNIT}" ${customSelected || sel === CUSTOM_UNIT ? "selected" : ""}>${esc(t("shell.forms.customUnitOption"))}</option>`;
    return base + customOpt;
  }

  function customUnitInputHTML(id, value, show) {
    return `<input class="input" id="${id}" type="text" maxlength="20" placeholder="${esc(t("shell.forms.customUnitPlaceholder"))}" aria-label="${esc(t("shell.forms.customUnit"))}" style="margin-top:8px;display:${show ? "" : "none"}" value="${esc(value || "")}">`;
  }

  function readMeasurementUnit(unitSelect, customInput) {
    const raw = unitSelect ? String(unitSelect.value || "") : "";
    if (raw !== CUSTOM_UNIT) return raw;
    return customInput ? String(customInput.value || "").trim() : "";
  }

  function measurementFormHTML(values = {}) {
    // Editing keeps the focused single-measurement form; adding a new record
    // opens a compact multi-entry form (Weight / Waist / Neck + Other tabs).
    if (values.id) return singleMeasurementFormHTML(values);
    return multiMeasurementFormHTML(values);
  }

  /** Single-measurement form (used when editing an existing record). */
  function singleMeasurementFormHTML(values = {}) {
    const types = measurementTypes();
    const typeOpts = types.map((type) => `<option value="${esc(type)}" ${type === values.type ? "selected" : ""}>${esc(measLabel(type))}</option>`).join("");
    const initialType = values.type || "Weight";
    const builtInType = !isCustomMeasurementType(initialType);
    const storedUnit = values.unit != null && values.unit !== "" ? values.unit : "";
    const initialUnit = builtInType
      ? (storedUnit && measurementUnits(initialType).includes(storedUnit) ? storedUnit : unitDefault(initialType))
      : (storedUnit || unitDefault(initialType));
    const hasCustomUnit = !builtInType && initialUnit !== "" && !UNITS.includes(initialUnit);
    const allowCustomUnit = !builtInType;
    const unitOpts = unitOptsHTML(hasCustomUnit ? CUSTOM_UNIT : initialUnit, allowCustomUnit, initialType);
    const initialLim = measurementLimits(initialType, initialUnit);
    const initialDigits = measurementDigitLimits(initialType);
    return `
      <h2>${esc(t("shell.forms.editMeasurement"))}</h2>
      <p class="modal-sub">${esc(t("shell.forms.editMeasurementSub"))}</p>
      <form id="measForm" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="mfDate">${esc(t("shell.forms.date"))}</label>
            <input class="input" id="mfDate" name="date" type="date" required max="${St_todayISO()}" value="${esc(values.date || "")}">
          </div>
          <div class="field">
            <label for="mfType">${esc(t("shell.forms.measurement"))}</label>
            <select class="select" id="mfType" name="type">${typeOpts}
              <option value="__custom__">${esc(t("shell.forms.customMeasurementOption"))}</option>
            </select>
            <input class="input" id="mfCustomType" name="customType" type="text" placeholder="${esc(t("shell.forms.customNamePlaceholder"))}" style="margin-top:8px;display:none">
          </div>
          <div class="field">
            <label for="mfValue">${esc(t("shell.forms.value"))}</label>
            <input class="input" id="mfValue" name="value" type="number" step="any" min="${initialLim.min}" max="${initialLim.max}" data-max-int="${initialDigits.maxInt}" data-max-dec="${initialDigits.maxDec}" required placeholder="${esc(t("shell.forms.valuePlaceholderGeneral"))}" value="${values.value ?? ""}">
          </div>
          <div class="field">
            <label for="mfUnit">${esc(t("shell.forms.unit"))}</label>
            <select class="select" id="mfUnit" name="unit">${unitOpts}</select>
            ${customUnitInputHTML("mfUnitCustom", hasCustomUnit ? initialUnit : "", hasCustomUnit)}
          </div>
        </div>
        <div class="field">
          <label for="mfNotes">${esc(t("shell.forms.notes"))}</label>
          <input class="input" id="mfNotes" name="notes" type="text" placeholder="${esc(t("shell.forms.notesOptionalPlaceholder"))}" value="${esc(values.notes || "")}">
        </div>
        <p class="form-error" id="mfError" role="alert" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>${esc(t("shell.forms.cancel"))}</button>
          <button type="submit" class="btn btn-primary">${esc(t("shell.forms.saveChanges"))}</button>
        </div>
      </form>`;
  }

  /** Compact multi-entry form: weight, waist and neck in one save, plus an
   *  Other tab for any remaining measurement type. */
  function multiMeasurementFormHTML(values = {}) {
    const types = measurementTypes();
    const otherTypes = types.filter((type) => type !== "Weight" && type !== "Waist");
    const otherDefaultType = otherTypes[0] || "Weight";
    const typeOpts = otherTypes.map((type) => `<option value="${esc(type)}" ${type === otherDefaultType ? "selected" : ""}>${esc(measLabel(type))}</option>`).join("");
    const section = (type, id, placeholder, unit) => {
      const lim = measurementLimits(type, unit);
      const digits = measurementDigitLimits(type);
      return `
      <div class="mtab" id="mPanel_${id}" data-mpanel="${id}" role="tabpanel" aria-labelledby="mTab_${id}" ${id === "Weight" ? "" : "hidden"}>
        <div class="form-grid">
          <div class="field">
            <label for="mValue_${id}">${esc(measLabel(type))} *</label>
            <input class="input" id="mValue_${id}" type="number" step="any" min="${lim.min}" max="${lim.max}" data-max-int="${digits.maxInt}" data-max-dec="${digits.maxDec}" placeholder="${esc(placeholder)}">
          </div>
          <div class="field">
            <label for="mUnit_${id}">${esc(t("shell.forms.unit"))}</label>
            <select class="select" id="mUnit_${id}">${unitOptsHTML(unit, false, type)}</select>
          </div>
        </div>
        <div class="field">
          <label for="mNotes_${id}">${esc(t("shell.forms.notes"))}</label>
          <input class="input" id="mNotes_${id}" type="text" placeholder="${esc(t("shell.forms.notesOptionalPlaceholder"))}">
        </div>
      </div>`;
    };
    const otherUnit = unitDefault(otherDefaultType);
    const otherLim = measurementLimits(otherDefaultType, otherUnit);
    const otherDigits = measurementDigitLimits(otherDefaultType);
    return `
      <h2>${esc(t("shell.forms.addMeasurements"))}</h2>
      <p class="modal-sub">${esc(t("shell.forms.addMeasurementsSub"))}</p>
      <form id="measForm" novalidate>
        <div class="field">
          <label for="mfDate">${esc(t("shell.forms.date"))}</label>
          <input class="input" id="mfDate" name="date" type="date" required max="${St_todayISO()}" value="${esc(values.date || "")}">
        </div>
        <div class="seg seg-measure" role="tablist" aria-label="${esc(t("shell.forms.measurementSectionAria"))}">
          <button type="button" class="seg-btn is-active" id="mTab_Weight" data-mtab="Weight" role="tab" aria-selected="true" aria-controls="mPanel_Weight" tabindex="0">${esc(measLabel("Weight"))}</button>
          <button type="button" class="seg-btn" id="mTab_Waist" data-mtab="Waist" role="tab" aria-selected="false" aria-controls="mPanel_Waist" tabindex="-1">${esc(measLabel("Waist"))}</button>
          <button type="button" class="seg-btn" id="mTab_Other" data-mtab="Other" role="tab" aria-selected="false" aria-controls="mPanel_Other" tabindex="-1">${esc(t("shell.forms.otherTab"))}</button>
        </div>
        ${section("Weight", "Weight", t("shell.forms.weightPlaceholder"), unitDefault("Weight"))}
        ${section("Waist", "Waist", t("shell.forms.waistPlaceholder"), unitDefault("Waist"))}
        <div class="mtab" id="mPanel_Other" data-mpanel="Other" role="tabpanel" aria-labelledby="mTab_Other" hidden>
          <div class="form-grid">
            <div class="field">
              <label for="mfType">${esc(t("shell.forms.measurement"))}</label>
              <select class="select" id="mfType">${typeOpts}
                <option value="__custom__">${esc(t("shell.forms.customMeasurementOption"))}</option>
              </select>
              <input class="input" id="mfCustomType" type="text" placeholder="${esc(t("shell.forms.customNamePlaceholder"))}" style="margin-top:8px;display:none">
            </div>
            <div class="field">
              <label for="mfValue">${esc(t("shell.forms.value"))}</label>
              <input class="input" id="mfValue" type="number" step="any" min="${otherLim.min}" max="${otherLim.max}" data-max-int="${otherDigits.maxInt}" data-max-dec="${otherDigits.maxDec}" placeholder="${esc(t("shell.forms.valuePlaceholderGeneral"))}">
            </div>
            <div class="field">
              <label for="mfUnit">${esc(t("shell.forms.unit"))}</label>
              <select class="select" id="mfUnit">${unitOptsHTML(otherUnit, false, otherDefaultType)}</select>
              ${customUnitInputHTML("mfUnitCustom", "", false)}
            </div>
            <div class="field">
              <label for="mfNotes">${esc(t("shell.forms.notes"))}</label>
              <input class="input" id="mfNotes" type="text" placeholder="${esc(t("shell.forms.notesOptionalPlaceholder"))}">
            </div>
          </div>
        </div>
        <p class="form-error" id="mfError" role="alert" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>${esc(t("shell.forms.cancel"))}</button>
          <button type="submit" class="btn btn-primary">${esc(t("shell.forms.addMeasurements"))}</button>
        </div>
      </form>`;
  }

  function openMeasurementForm(values = {}) {
    UI().openModal(measurementFormHTML(values), {
      onSubmit: (f, { close }) => {
        const err = f.querySelector("#mfError");
        const clearInvalid = () => {
          f.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
            el.removeAttribute("aria-invalid");
            if (el.getAttribute("aria-describedby") === "mfError") el.removeAttribute("aria-describedby");
          });
        };
        const clearErr = () => {
          err.hidden = true;
          err.textContent = "";
          clearInvalid();
        };
        // Errors are announced through role="alert"; the offending field gets
        // aria-invalid + aria-describedby and focus. If it lives in a hidden
        // tab panel, switch to that tab first.
        const showErr = (message, field) => {
          err.textContent = message;
          err.hidden = false;
          clearInvalid();
          if (!field) return;
          const panel = field.closest ? field.closest(".mtab") : null;
          if (panel && panel.hidden) {
            const tabBtn = f.querySelector(`[data-mtab="${panel.dataset.mpanel}"]`);
            if (tabBtn) tabBtn.click();
          }
          field.setAttribute("aria-invalid", "true");
          field.setAttribute("aria-describedby", "mfError");
          try { field.focus({ preventScroll: false }); } catch (e) { field.focus(); }
        };
        f.addEventListener("input", clearErr);
        f.addEventListener("change", clearErr);
        const date = f.querySelector("#mfDate").value;
        if (!date) { showErr(t("shell.forms.errorPickDate"), f.querySelector("#mfDate")); return; }
        if (date > St_todayISO()) { showErr(t("shell.forms.errorMeasurementFuture"), f.querySelector("#mfDate")); return; }

        // Editing a single record keeps the original one-field flow.
        if (values.id) {
          const type = f.querySelector("#mfType").value === "__custom__" ? (f.querySelector("#mfCustomType").value || "").trim() : f.querySelector("#mfType").value;
          const rawVal = f.querySelector("#mfValue").value;
          if (!type) { showErr(t("shell.forms.errorNameMeasurement"), f.querySelector("#mfCustomType")); return; }
          const unitSel = f.querySelector("#mfUnit");
          const unitVal = readMeasurementUnit(unitSel, f.querySelector("#mfUnitCustom"));
          if (unitSel.value === CUSTOM_UNIT && !unitVal) { showErr(t("shell.forms.customUnitRequired"), f.querySelector("#mfUnitCustom")); return; }
          const unitErr = measurementUnitError(type, unitVal);
          if (unitErr) { showErr(unitErr, unitSel); return; }
          const rangeErr = measurementRangeError(type, rawVal, unitVal);
          if (rangeErr) { showErr(rangeErr, f.querySelector("#mfValue")); return; }
          const value = Number(rawVal);
          clearErr();
          const data = { date, type, value, unit: unitVal, notes: f.querySelector("#mfNotes").value.trim() };
          Store().updateMeasurement(values.id, data).then(() => UI().toast(t("shell.forms.measurementUpdated"))).catch((e) => UI().toast((e && e.message) || t("shell.forms.saveMeasurementFailed"), "warn"));
          close();
          return;
        }

        // New record: every filled section is saved in one go.
        const sections = [
          { type: "Weight", id: "Weight" },
          { type: "Waist", id: "Waist" }
        ];
        const toAdd = [];
        for (const s of sections) {
          const rawInput = f.querySelector(`#mValue_${s.id}`);
          const raw = rawInput.value;
          if (raw === "" || raw == null) continue;
          const unitSel = f.querySelector(`#mUnit_${s.id}`);
          const unitVal = unitSel.value;
          const unitErr = measurementUnitError(s.type, unitVal);
          if (unitErr) { showErr(unitErr, unitSel); return; }
          const rangeErr = measurementRangeError(s.type, raw, unitVal);
          if (rangeErr) { showErr(rangeErr, rawInput); return; }
          toAdd.push({ date, type: s.type, value: Number(raw), unit: unitVal, notes: f.querySelector(`#mNotes_${s.id}`).value.trim() });
        }
        // The Other tab is a single arbitrary measurement (also optional).
        const otherInput = f.querySelector("#mfValue");
        const otherRaw = otherInput.value;
        if (otherRaw !== "" && otherRaw != null) {
          const type = f.querySelector("#mfType").value === "__custom__" ? (f.querySelector("#mfCustomType").value || "").trim() : f.querySelector("#mfType").value;
          if (!type) { showErr(t("shell.forms.errorNameMeasurement"), f.querySelector("#mfCustomType")); return; }
          const otherUnitSel = f.querySelector("#mfUnit");
          const otherUnit = readMeasurementUnit(otherUnitSel, f.querySelector("#mfUnitCustom"));
          if (otherUnitSel.value === CUSTOM_UNIT && !otherUnit) { showErr(t("shell.forms.customUnitRequired"), f.querySelector("#mfUnitCustom")); return; }
          const otherUnitErr = measurementUnitError(type, otherUnit);
          if (otherUnitErr) { showErr(otherUnitErr, otherUnitSel); return; }
          const otherRangeErr = measurementRangeError(type, otherRaw, otherUnit);
          if (otherRangeErr) { showErr(otherRangeErr, otherInput); return; }
          toAdd.push({ date, type, value: Number(otherRaw), unit: otherUnit, notes: f.querySelector("#mfNotes").value.trim() });
        }

        if (toAdd.length === 0) {
          const activePanel = f.querySelector(".mtab:not([hidden])");
          const firstValue = (activePanel && activePanel.querySelector('input[type="number"]')) || f.querySelector("#mValue_Weight");
          showErr(t("shell.forms.errorAtLeastOneMeasurement"), firstValue);
          return;
        }
        clearErr();
        Promise.all(toAdd.map((d) => Store().addMeasurement(d))).then(() => {
          UI().toast(t("shell.forms.measurementAdded", { count: toAdd.length }));
          close();
        }).catch((e) => { showErr((e && e.message) || t("shell.forms.saveMeasurementsFailed")); });
      },
      onOpen: (m) => {
        // Section bar: complete ARIA tabs (roving tabindex + arrow/Home/End keys).
        const tabs = Array.from(m.querySelectorAll("[data-mtab]"));
        const panels = m.querySelectorAll(".mtab");
        const selectTab = (tab, focus) => {
          tabs.forEach((x) => {
            const on = x === tab;
            x.classList.toggle("is-active", on);
            x.setAttribute("aria-selected", on ? "true" : "false");
            x.tabIndex = on ? 0 : -1;
          });
          panels.forEach((p) => { p.hidden = p.dataset.mpanel !== tab.dataset.mtab; });
          if (focus) tab.focus();
        };
        tabs.forEach((t, idx) => {
          t.addEventListener("click", () => selectTab(t, false));
          t.addEventListener("keydown", (e) => {
            let next = null;
            if (e.key === "ArrowRight") next = tabs[(idx + 1) % tabs.length];
            else if (e.key === "ArrowLeft") next = tabs[(idx - 1 + tabs.length) % tabs.length];
            else if (e.key === "Home") next = tabs[0];
            else if (e.key === "End") next = tabs[tabs.length - 1];
            if (next) { e.preventDefault(); selectTab(next, true); }
          });
        });
        // Custom-type toggle (used by the edit form and the Other tab).
        const sel = m.querySelector("#mfType");
        const custom = m.querySelector("#mfCustomType");
        const unit = m.querySelector("#mfUnit");
        const unitCustom = m.querySelector("#mfUnitCustom");
        const otherValue = m.querySelector("#mfValue");
        const currentOtherType = () => (sel && sel.value === "__custom__" ? (custom ? custom.value.trim() : "") : (sel ? sel.value : ""));
        const syncUnitCustomVisibility = () => {
          if (!unitCustom) return;
          unitCustom.style.display = unit && unit.value === CUSTOM_UNIT ? "" : "none";
        };
        if (sel) sel.addEventListener("change", () => {
          if (custom) custom.style.display = sel.value === "__custom__" ? "" : "none";
          if (sel.value === "__custom__" && custom) custom.focus();
          const pickedType = sel.value === "__custom__" ? "" : sel.value;
          if (unit) {
            const nextUnit = unitDefault(pickedType);
            unit.innerHTML = unitOptsHTML(nextUnit, isCustomMeasurementType(pickedType), pickedType);
            if (unitCustom) unitCustom.value = "";
          }
          syncUnitCustomVisibility();
          syncMeasurementLimit(otherValue, currentOtherType(), unit ? readMeasurementUnit(unit, unitCustom) : "");
        });
        if (unit) unit.addEventListener("change", () => {
          syncUnitCustomVisibility();
          syncMeasurementLimit(otherValue, currentOtherType(), readMeasurementUnit(unit, unitCustom));
        });
        ["Weight", "Waist"].forEach((id) => {
          const inp = m.querySelector(`#mValue_${id}`);
          const uSel = m.querySelector(`#mUnit_${id}`);
          if (inp && uSel) uSel.addEventListener("change", () => syncMeasurementLimit(inp, id, uSel.value));
        });
      }
    });
  }

  /* ---------------- rest form ---------------- */

  /** Modal rest-day entry: date + optional notes. Duration/calories stay
   *  out of the payload — a REST record never holds training values. */
  function restFormHTML(values = {}) {
    const R = window.Focus && window.Focus.Recovery;
    let hint = t("shell.forms.restGenericHint");
    try {
      if (R && Store().recoveryCtx) {
        const v = R.canRegisterRest(values.date || St_todayISO(), Store().recoveryCtx());
        hint = v.ok
          ? t("shell.forms.restUsed", { used: v.used, limit: v.limit })
          : v.message;
      }
    } catch (e) { /* hint stays generic */ }
    return `
      <h2>${esc(t("shell.forms.addRestDay"))}</h2>
      <p class="modal-sub">${esc(hint)}</p>
      <form id="restForm">
        <div class="form-grid">
          <div class="field">
            <label for="rfDate">${esc(t("shell.forms.date"))}</label>
            <input class="input" id="rfDate" name="date" type="date" required max="${St_todayISO()}" value="${esc(values.date || "")}">
          </div>
        </div>
        <div class="field">
          <label for="rfNotes">${esc(t("shell.forms.notes"))}</label>
          <input class="input" id="rfNotes" name="notes" type="text" maxlength="500" placeholder="${esc(t("shell.forms.restNotesPlaceholder"))}" value="${esc(values.notes || "")}">
        </div>
        <p class="form-error" id="rfError" role="alert" aria-atomic="true" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>${esc(t("shell.forms.cancel"))}</button>
          <button type="submit" class="btn btn-primary">${esc(t("shell.forms.addRestDayButton"))}</button>
        </div>
      </form>`;
  }

  function St_todayISO() {
    try {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    } catch (e) { return ""; }
  }

  function openRestForm(values = {}) {
    const rfErrEl = (f) => f.querySelector("#rfError");
    const rfClearInvalid = (f) => {
      f.querySelectorAll('[aria-invalid="true"], [aria-describedby="rfError"]').forEach((el) => {
        el.removeAttribute("aria-invalid");
        if (el.getAttribute("aria-describedby") === "rfError") el.removeAttribute("aria-describedby");
      });
    };
    const rfClearErr = (f) => {
      const err = rfErrEl(f);
      if (err) { err.hidden = true; err.textContent = ""; }
      rfClearInvalid(f);
    };
    const rfShowErr = (f, message) => {
      const err = rfErrEl(f);
      if (!err) return;
      err.textContent = message;
      err.hidden = false;
      rfClearInvalid(f);
      const dateEl = f.querySelector("#rfDate");
      if (!dateEl) return;
      dateEl.setAttribute("aria-invalid", "true");
      dateEl.setAttribute("aria-describedby", "rfError");
      try { dateEl.focus({ preventScroll: false }); } catch (e) { dateEl.focus(); }
    };
    UI().openModal(restFormHTML(values), {
      onSubmit: (f, { close }) => {
        const date = f.querySelector("#rfDate").value;
        const notes = f.querySelector("#rfNotes").value.trim().slice(0, 500);
        if (!date) { rfShowErr(f, t("shell.forms.errorPickDate")); return; }
        if (date > St_todayISO()) { rfShowErr(f, t("shell.forms.errorRestFuture")); return; }
        rfClearErr(f);
        Store().addRest({ date, notes }).then((res) => {
          if (!res || !res.ok) {
            rfShowErr(f, (res && res.message) || t("shell.forms.restInvalid"));
            return;
          }
          UI().toast(t("shell.forms.restAdded"));
          close();
          const refocusRest = () => { if (window.Focus && window.Focus.UI && window.Focus.UI.refocusCalendarAfterMutation) window.Focus.UI.refocusCalendarAfterMutation("rest-added"); };
          setTimeout(refocusRest, 0);
        });
      },
      onOpen: (m) => {
        const rfForm = m.querySelector("#restForm");
        if (rfForm) {
          rfForm.addEventListener("input", () => rfClearErr(rfForm));
          rfForm.addEventListener("change", () => rfClearErr(rfForm));
        }
      }
    });
  }

  /** WORKOUT-to-REST conversion with explicit confirmation when training
   *  data (duration/calories/notes) would be replaced. Notes survive. */
  function confirmWorkoutToRest(date) {
    const day = Store().workouts.filter((w) => w.date === date);
    if (!day.length) { UI().toast(t("shell.forms.noWorkoutOnDate"), "warn"); return; }
    const hasData = day.some((w) => w.duration != null || w.calories != null || (w.notes && w.notes.trim()));
    const doIt = () => Store().convertWorkoutToRest(date).then((res) => {
      if (!res || !res.ok) UI().toast((res && res.message) || t("shell.forms.restInvalid"), "warn");
      else UI().toast(t("shell.forms.convertedToRest"));
    });
    if (hasData) {
      UI().confirmDialog({
        title: t("shell.forms.convertWorkoutTitle"),
        message: t(day.length === 1 ? "shell.forms.convertWorkoutMessage.one" : "shell.forms.convertWorkoutMessage.other", { count: day.length, date: fmtDate(date) }),
        confirmLabel: t("shell.forms.convertToRest"),
        onConfirm: doIt
      });
    } else {
      doIt();
    }
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    pickerTypes, typeSummaryHTML, typePickerHTML, typeBadgesHTML,
    openWorkoutForm, readWorkoutForm, openMeasurementForm,
    openRestForm, confirmWorkoutToRest,
    unitDefault, measurementTypes, unitOptsHTML, CUSTOM_UNIT,
    isCustomMeasurementType, measurementUnits, unitCompatible, measurementUnitError,
    measurementDigitLimits, readMeasurementUnit,
    measurementLimits, measurementRangeError, syncMeasurementLimit
  });
})(window.Focus);
