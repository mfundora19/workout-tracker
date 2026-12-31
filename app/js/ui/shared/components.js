/* =========================================================================
 * Focus.UI — shared components: number steppers
 * -------------------------------------------------------------------------
 * Replaces the native number-input spinner with app-styled − / +
 * buttons. A MutationObserver decorates inputs as views and modals
 * render them; no view code lives here.
 * ========================================================================= */
(function (Focus) {
  "use strict";
    if (!Focus.UI) throw new Error("Focus.UI core must load before ui/shared/components.js.");

  /* ---------------- number steppers ---------------- */
  /* Replace the native number-input spinner with app-styled − / + buttons.
     The native WebKit spinner cannot be restyled without breaking its click
     handling, so it is hidden in CSS and real buttons are injected here.
     A MutationObserver decorates inputs as views/modals render them. */

  const STEP_UP_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 9.75 8 6.25 11.5 9.75"/></svg>';
  const STEP_DOWN_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.25 8 9.75 11.5 6.25"/></svg>';

  function stepNumber(input, dir) {
    if (input.disabled || input.readOnly) return;
    const min = input.min === "" ? null : parseFloat(input.min);
    const max = input.max === "" ? null : parseFloat(input.max);
    let step = (input.step === "" || input.step === "any") ? 1 : parseFloat(input.step);
    if (!isFinite(step) || step <= 0) step = 1;
    let v = input.value === "" ? NaN : parseFloat(input.value);
    if (isNaN(v)) v = min !== null ? min : 0;
    let nv = v + dir * step;
    // Numeric steps snap to the step grid (like the native spinner); step="any" adds/subtracts raw.
    if (input.step !== "any") {
      const base = min !== null ? min : 0;
      nv = base + Math.round((nv - base) / step) * step;
    }
    nv = Math.round(nv * 1e6) / 1e6;
    if (max !== null && nv > max) nv = max;
    if (min !== null && nv < min) nv = min;
    input.value = String(nv);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function decorateStepper(input) {
    if (input.dataset.stepper) return;
    input.dataset.stepper = "1";
    // Reparenting a focused input (e.g. a dynamically added measurement row)
    // blurs it to <body>; restore focus after the wrapper is built.
    const wasFocused = document.activeElement === input;
    const wrap = document.createElement("span");
    wrap.className = "stepper";
    // Inline sizing (e.g. the TDEE age field's max-width) belongs on the
    // wrapper: the up/down buttons sit at its right edge, so leaving it on
    // the input stretches the wrapper full-width and the buttons land
    // outside the visible box.
    ["width", "maxWidth"].forEach((prop) => {
      if (input.style[prop]) {
        wrap.style[prop] = input.style[prop];
        input.style[prop] = "";
      }
    });
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    ["up", "down"].forEach((dir) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "stepper-btn " + dir;
      b.tabIndex = -1;
      b.setAttribute("aria-hidden", "true");
      b.innerHTML = dir === "up" ? STEP_UP_SVG : STEP_DOWN_SVG;
      b.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the input
      b.addEventListener("click", (e) => { e.preventDefault(); stepNumber(input, dir === "up" ? 1 : -1); });
      wrap.appendChild(b);
    });
    if (wasFocused && document.activeElement !== input) input.focus();
  }

  function decorateSteppers() {
    document.querySelectorAll('input.input[type="number"]:not([data-stepper])').forEach(decorateStepper);
  }

  /* ---------------- custom select dropdowns ---------------- */
  /* Native <select> popups render the OS list with its default highlight and
     cannot be styled consistently across browsers. Every select stays in the
     DOM as the source of truth (id, name, value, events, form submission) but
     hidden; a styled button plus a fixed menu in the app's own style replaces
     it. A MutationObserver decorates selects as views and modals render them. */

  const SELECT_CHEVRON_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.25 8 9.75 11.5 6.25"/></svg>';
  const SELECT_CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
  const selectTriggers = new WeakMap();
  let openSelect = null;

  function selectLabelText(native) {
    const aria = native.getAttribute("aria-label");
    if (aria && aria.trim()) return aria.trim();
    let lab = null;
    if (native.id) {
      try {
        const sel = window.CSS && CSS.escape ? CSS.escape(native.id) : native.id.replace(/"/g, '\\"');
        lab = document.querySelector('label[for="' + sel + '"]');
      } catch (e) { lab = null; }
    }
    if (!lab && native.closest) lab = native.closest("label");
    if (lab) {
      const clone = lab.cloneNode(true);
      clone.querySelectorAll("select, option, .app-select-trigger, .app-select-menu").forEach((n) => n.remove());
      const txt = (clone.textContent || "").replace(/\s+/g, " ").trim();
      if (txt) return txt;
    }
    return (native.getAttribute("title") || "").trim();
  }

  function syncFromNative(native) {
    if (native && selectTriggers.has(native)) syncSelect(native);
  }

  function syncSelect(native) {
    const trigger = selectTriggers.get(native);
    if (!trigger) return;
    const baseClass = (native.className || "").replace(/\bapp-select-native\b/g, "").replace(/\s+/g, " ").trim();
    const wantClass = (baseClass ? baseClass + " " : "") + "app-select-trigger";
    if (trigger.className !== wantClass) trigger.className = wantClass;
    const opt = native.options && native.selectedIndex >= 0 ? native.options[native.selectedIndex] : null;
    const txt = opt ? (opt.textContent || "").replace(/\s+/g, " ").trim() : "";
    const labelEl = trigger.querySelector(".app-select-label");
    if (labelEl && labelEl.textContent !== txt) labelEl.textContent = txt;
    if (trigger.disabled !== !!native.disabled) trigger.disabled = !!native.disabled;
    const hid = !!native.hidden || (native.style && native.style.display === "none");
    if (trigger.hidden !== hid) trigger.hidden = hid;
    const aria = native.getAttribute("aria-label");
    if (aria && trigger.getAttribute("aria-label") !== aria) trigger.setAttribute("aria-label", aria);
  }

  /* Auto-width selects (toolbars, pickers) should keep a stable width based on
     their longest option instead of resizing with the current label. */
  function fitTriggerMinWidth(native, trigger, beforeRect) {
    if (!native.isConnected || !trigger.isConnected || !beforeRect || !beforeRect.width) return;
    let parent = native.parentElement;
    while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
    if (!parent) return;
    const pcs = getComputedStyle(parent);
    const pInner = parent.clientWidth - parseFloat(pcs.paddingLeft || 0) - parseFloat(pcs.paddingRight || 0);
    if (pInner <= 0 || beforeRect.width >= pInner - 12) return;
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const cs = getComputedStyle(native);
      ctx.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      let maxW = 0;
      for (let i = 0; i < native.options.length; i++) {
        const w = ctx.measureText((native.options[i].textContent || "").replace(/\s+/g, " ").trim()).width;
        if (w > maxW) maxW = w;
      }
      if (!maxW) return;
      const tcs = getComputedStyle(trigger);
      const pad = parseFloat(tcs.paddingLeft || 0) + parseFloat(tcs.paddingRight || 0) + parseFloat(tcs.borderLeftWidth || 0) + parseFloat(tcs.borderRightWidth || 0);
      trigger.style.minWidth = Math.ceil(maxW + pad) + "px";
    } catch (e) { /* size estimate is optional */ }
  }

  function decorateSelect(native) {
    if (!native || native.dataset.appselect || !native.parentNode) return;
    native.dataset.appselect = "1";
    const before = native.getBoundingClientRect();
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = (native.className || "").trim() + " app-select-trigger";
    if (native.id) trigger.id = native.id + "__trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const labelSpan = document.createElement("span");
    labelSpan.className = "app-select-label";
    trigger.appendChild(labelSpan);
    if (!native.classList.contains("year-select")) {
      const caret = document.createElement("span");
      caret.className = "app-select-caret";
      caret.setAttribute("aria-hidden", "true");
      caret.innerHTML = SELECT_CHEVRON_SVG;
      trigger.appendChild(caret);
    }
    const lab = selectLabelText(native);
    if (lab) trigger.setAttribute("aria-label", lab);
    if (native.getAttribute("title")) trigger.title = native.getAttribute("title");
    native.parentNode.insertBefore(trigger, native.nextSibling);
    selectTriggers.set(native, trigger);
    native.classList.add("app-select-native");
    native.setAttribute("tabindex", "-1");
    native.setAttribute("aria-hidden", "true");
    syncSelect(native);
    fitTriggerMinWidth(native, trigger, before);
    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      if (openSelect && openSelect.native === native) closeSelectMenu(true);
      else openSelectMenu(native);
    });
    trigger.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openSelectMenu(native, e.key === "ArrowUp");
      }
    });
  }

  function decorateSelects() {
    document.querySelectorAll("select:not([data-appselect])").forEach(decorateSelect);
    document.querySelectorAll("select[data-appselect]").forEach(syncSelect);
  }

  function closeSelectMenu(returnFocus) {
    if (!openSelect) return;
    const trigger = openSelect.trigger;
    const menu = openSelect.menu;
    openSelect = null;
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
    if (trigger) {
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus && trigger.isConnected && !trigger.disabled && !trigger.hidden) {
        try { trigger.focus({ preventScroll: true }); } catch (e) { trigger.focus(); }
      }
    }
  }

  function chooseSelectOption(native, idx) {
    const trigger = selectTriggers.get(native);
    const triggerId = (trigger && trigger.id) || (native.id ? native.id + "__trigger" : "");
    const nativeId = native.id || "";
    const nativeName = native.name || "";
    closeSelectMenu(false);
    if (native.selectedIndex !== idx) {
      native.selectedIndex = idx;
      native.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const focusTrigger = (t) => {
      if (!t || !t.isConnected || t.disabled || t.hidden) return false;
      try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); }
      return true;
    };
    if (focusTrigger(trigger) && trigger.isConnected) return;
    // A view may re-render synchronously on change (Analytics comparison),
    // replacing the trigger. The MutationObserver decorates the new select
    // after this task, so restore focus to its replacement on the next tick.
    const restore = () => {
      if (focusTrigger(trigger)) return;
      let next = null;
      if (triggerId) next = document.getElementById(triggerId);
      if (!next && nativeId) {
        const freshNative = document.getElementById(nativeId);
        if (freshNative && selectTriggers.has(freshNative)) next = selectTriggers.get(freshNative);
      }
      if (!next && nativeName) {
        const freshNative = Array.from(document.querySelectorAll('select[name="' + nativeName.replace(/"/g, '\\"') + '"]'))
          .find((s) => selectTriggers.has(s) && selectTriggers.get(s).isConnected);
        if (freshNative) next = selectTriggers.get(freshNative);
      }
      focusTrigger(next);
    };
    setTimeout(restore, 0);
  }

  function onSelectMenuKeydown(e) {
    if (!openSelect) return;
    const items = Array.from(openSelect.menu.querySelectorAll(".app-select-option:not(:disabled)"));
    if (!items.length) return;
    const cur = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(cur + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(cur - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === "Tab" || e.key === "Escape") { e.preventDefault(); closeSelectMenu(true); }
  }

  function openSelectMenu(native, focusLast) {
    if (openSelect) closeSelectMenu(false);
    const trigger = selectTriggers.get(native);
    if (!trigger || native.disabled || trigger.disabled || trigger.hidden || !native.isConnected || !trigger.isConnected) return;
    syncSelect(native);
    const opts = Array.from(native.options || []);
    if (!opts.length) return;
    const menu = document.createElement("div");
    menu.className = "app-select-menu";
    menu.setAttribute("role", "listbox");
    const aria = trigger.getAttribute("aria-label");
    if (aria) menu.setAttribute("aria-label", aria);
    let selectedBtn = null;
    let lastBtn = null;
    opts.forEach((opt, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "app-select-option";
      b.setAttribute("role", "option");
      b.setAttribute("data-value", opt.value);
      const isSel = idx === native.selectedIndex;
      b.setAttribute("aria-selected", isSel ? "true" : "false");
      const sp = document.createElement("span");
      sp.className = "app-select-option-label";
      sp.textContent = (opt.textContent || "").replace(/\s+/g, " ").trim();
      b.appendChild(sp);
      if (isSel) b.insertAdjacentHTML("beforeend", SELECT_CHECK_SVG);
      if (opt.disabled) { b.disabled = true; b.setAttribute("aria-disabled", "true"); }
      b.addEventListener("click", (ev) => { ev.preventDefault(); chooseSelectOption(native, idx); });
      b.addEventListener("keydown", onSelectMenuKeydown);
      menu.appendChild(b);
      if (isSel) selectedBtn = b;
      if (!opt.disabled) lastBtn = b;
    });
    document.body.appendChild(menu);
    // Fixed position beside the trigger; flips above/left near viewport edges.
    const r = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    menu.style.minWidth = Math.min(Math.max(Math.round(r.width), 140), Math.max(80, vw - 16)) + "px";
    menu.style.maxWidth = Math.min(420, Math.max(80, vw - 16)) + "px";
    menu.style.maxHeight = Math.min(340, Math.max(80, vh - 16)) + "px";
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    let left = r.left;
    if (left + mw > vw - 8) left = r.right - mw;
    if (left < 8) left = 8;
    let top = r.bottom + 6;
    let openUp = false;
    if (top + mh > vh - 8 && r.top - 6 - mh >= 8) { top = r.top - 6 - mh; openUp = true; }
    else if (top + mh > vh - 8) top = Math.max(8, vh - 8 - mh);
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";
    if (openUp) menu.style.transformOrigin = "bottom left";
    trigger.setAttribute("aria-expanded", "true");
    openSelect = { native, trigger, menu };
    const target = (focusLast && lastBtn) ? lastBtn : ((selectedBtn && !selectedBtn.disabled) ? selectedBtn : menu.querySelector(".app-select-option:not(:disabled)"));
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }

  /* Keep programmatic native.value / selectedIndex changes in sync with the
     visible trigger label (e.g. changing a measurement type sets the unit). */
  ["value", "selectedIndex"].forEach((prop) => {
    const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    if (!d || !d.get || !d.set) return;
    Object.defineProperty(HTMLSelectElement.prototype, prop, {
      configurable: true,
      enumerable: d.enumerable,
      get: d.get,
      set(v) { d.set.call(this, v); syncFromNative(this); }
    });
  });

  document.addEventListener("pointerdown", (e) => {
    if (!openSelect) return;
    if (openSelect.menu.contains(e.target) || openSelect.trigger.contains(e.target)) return;
    closeSelectMenu(false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openSelect) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeSelectMenu(true);
    }
  }, true);
  window.addEventListener("scroll", (e) => {
    if (!openSelect) return;
    if (e.target === openSelect.menu || (e.target && openSelect.menu.contains && openSelect.menu.contains(e.target))) return;
    closeSelectMenu(false);
  }, true);
  window.addEventListener("resize", () => { if (openSelect) closeSelectMenu(false); });
  document.addEventListener("change", (e) => {
    if (e.target && e.target.tagName === "SELECT" && selectTriggers.has(e.target)) syncSelect(e.target);
  }, true);
  document.addEventListener("reset", (e) => {
    const form = e.target;
    setTimeout(() => { if (form && form.querySelectorAll) form.querySelectorAll("select").forEach(syncFromNative); }, 0);
  }, true);
  /* Clicking an associated label focuses the styled trigger, not the hidden select. */
  document.addEventListener("click", (e) => {
    const lab = e.target && e.target.closest ? e.target.closest("label") : null;
    if (!lab) return;
    let native = null;
    if (lab.control && lab.control.tagName === "SELECT") native = lab.control;
    else if (lab.htmlFor) native = document.getElementById(lab.htmlFor);
    else native = lab.querySelector("select");
    if (!native || !selectTriggers.has(native)) return;
    const trig = selectTriggers.get(native);
    if (e.target.closest("select, .app-select-trigger")) return;
    e.preventDefault();
    if (!trig.disabled && !trig.hidden) {
      try { trig.focus({ preventScroll: true }); } catch (err) { trig.focus(); }
    }
  }, true);

  function decorateWidgets() {
    decorateSteppers();
    decorateSelects();
    if (openSelect && !openSelect.native.isConnected) closeSelectMenu(false);
  }

  function initWidgetObservers() {
    decorateWidgets();
    new MutationObserver(decorateWidgets).observe(document.body, { childList: true, subtree: true });
    new MutationObserver((muts) => {
      for (let i = 0; i < muts.length; i++) {
        const t = muts[i].target;
        if (t && t.tagName === "SELECT") syncFromNative(t);
      }
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ["disabled", "hidden", "style", "class", "aria-label"] });
  }

  if (document.body) initWidgetObservers();
  else document.addEventListener("DOMContentLoaded", initWidgetObservers);

  /* ---------------- numeric input guard ---------------- */
  /* Every number input accepts digits only. A decimal point is allowed only
     where fractions make sense (step="any" or data-decimal="1"). Minus,
     plus, exponent markers, letters and commas are blocked on keydown and
     stripped from pasted or dropped text. Digit length comes from
     data-max-int/data-max-dec (applied separately to the integer and decimal
     parts), data-max-digits, or from the input's max attribute when present. */

  function allowsDecimal(input) {
    return input.step === "any" || input.dataset.decimal === "1";
  }

  function maxDigitsFor(input) {
    const explicit = Number(input.dataset.maxDigits);
    if (explicit > 0) return Math.min(12, Math.floor(explicit));
    if (input.max !== "" && isFinite(Number(input.max))) {
      const maxAbs = Math.abs(Number(input.max));
      const n = Math.floor(maxAbs);
      if (n > 0) return Math.min(12, String(n).length);
    }
    return 7;
  }

  function sanitizeNumberInput(input) {
    if (!input || input.type !== "number" || input.disabled || input.readOnly) return;
    const raw = input.value;
    // A number input reports an empty value while it shows invalid text such
    // as "-": reset it so that text cannot stay in the field.
    if (raw === "" && input.validity && input.validity.badInput) {
      input.value = "";
      return;
    }
    if (raw === "") return;
    // A pasted negative value must stay negative so field validation can
    // reject it instead of silently converting a different positive number.
    if (raw.charAt(0) === "-" && isFinite(Number(raw))) return;
    const allowDecimal = allowsDecimal(input);
    const maxInt = Number(input.dataset.maxInt);
    if (maxInt > 0) {
      const maxIntCap = Math.min(12, Math.floor(maxInt));
      const maxDecRaw = Number(input.dataset.maxDec);
      const maxDec = maxDecRaw > 0 ? Math.min(12, Math.floor(maxDecRaw)) : 2;
      const source = allowDecimal ? raw : raw.split(".")[0];
      let out = "";
      let intDigits = 0;
      let decDigits = 0;
      let dot = false;
      for (let i = 0; i < source.length; i++) {
        const ch = source.charAt(i);
        if (ch >= "0" && ch <= "9") {
          if (!dot) { if (intDigits < maxIntCap) { out += ch; intDigits++; } }
          else if (decDigits < maxDec) { out += ch; decDigits++; }
        } else if (ch === "." && allowDecimal && !dot) {
          out += ch;
          dot = true;
        }
      }
      if (allowDecimal && out.charAt(out.length - 1) === ".") out = out.slice(0, -1);
      if (out !== raw) input.value = out;
      return;
    }
    const explicitDigits = Number(input.dataset.maxDigits);
    if (explicitDigits > 0) {
      const maxDigits = Math.min(12, Math.floor(explicitDigits));
      const source = allowDecimal ? raw : raw.split(".")[0];
      let out = "";
      let digits = 0;
      let dot = false;
      for (let i = 0; i < source.length; i++) {
        const ch = source.charAt(i);
        if (ch >= "0" && ch <= "9") {
          if (digits < maxDigits) { out += ch; digits++; }
        } else if (ch === "." && allowDecimal && !dot) {
          out += ch; dot = true;
        }
      }
      if (allowDecimal && out.charAt(out.length - 1) === ".") out = out.slice(0, -1);
      if (out !== raw) input.value = out;
      return;
    }
    // Fields without an explicit digit budget derive separate integer and
    // decimal caps from max: step="any" keeps up to 2 decimals, and values
    // above max are left intact so range validation reports them instead of
    // silently truncating them into a valid value.
    const intCap = maxDigitsFor(input);
    const maxDecRaw = Number(input.dataset.maxDec);
    const maxDec = allowDecimal ? (maxDecRaw > 0 ? Math.min(12, Math.floor(maxDecRaw)) : 2) : 0;
    const source = allowDecimal ? raw : raw.split(".")[0];
    let out = "";
    let intDigits = 0;
    let decDigits = 0;
    let dot = false;
    for (let i = 0; i < source.length; i++) {
      const ch = source.charAt(i);
      if (ch >= "0" && ch <= "9") {
        if (!dot) { if (intDigits < intCap) { out += ch; intDigits++; } }
        else if (decDigits < maxDec) { out += ch; decDigits++; }
      } else if (ch === "." && allowDecimal && !dot) {
        out += ch; dot = true;
      }
    }
    if (allowDecimal && out.charAt(out.length - 1) === ".") out = out.slice(0, -1);
    if (out !== raw) input.value = out;
  }

  function isNumberInput(el) {
    return !!(el && el.tagName === "INPUT" && el.type === "number");
  }

  function guardNumberKeydown(e) {
    const el = e.target;
    if (!isNumberInput(el) || el.disabled || el.readOnly) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length !== 1) return; // navigation, Tab, Backspace, Enter...
    if (e.key >= "0" && e.key <= "9") return;
    if (e.key === "." && allowsDecimal(el) && el.value.indexOf(".") < 0) return;
    e.preventDefault();
  }

  function guardNumberInput(e) {
    const el = e.target;
    if (isNumberInput(el)) sanitizeNumberInput(el);
  }

  document.addEventListener("keydown", guardNumberKeydown, true);
  document.addEventListener("input", guardNumberInput, true);

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    decorateSteppers, sanitizeNumberInput
  });
})(window.Focus);
