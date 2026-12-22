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
  }

  function decorateSteppers() {
    document.querySelectorAll('input.input[type="number"]:not([data-stepper])').forEach(decorateStepper);
  }

  if (document.body) {
    decorateSteppers();
    new MutationObserver(decorateSteppers).observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      decorateSteppers();
      new MutationObserver(decorateSteppers).observe(document.body, { childList: true, subtree: true });
    });
  }

  /* ---------------- numeric input guard ---------------- */
  /* Every number input accepts digits only. A decimal point is allowed only
     where fractions make sense (step="any" or data-decimal="1"). Minus,
     plus, exponent markers, letters and commas are blocked on keydown and
     stripped from pasted or dropped text. Digit length comes from
     data-max-digits, or from the input's max attribute when present. */

  function allowsDecimal(input) {
    return input.step === "any" || input.dataset.decimal === "1";
  }

  function maxDigitsFor(input) {
    const explicit = Number(input.dataset.maxDigits);
    if (explicit > 0) return Math.min(12, Math.floor(explicit));
    if (input.max !== "" && isFinite(Number(input.max))) {
      const maxAbs = Math.abs(Number(input.max));
      const n = Math.floor(maxAbs);
      if (n > 0) {
        let cap = String(n).length;
        // Fractional fields keep room for decimals (e.g. 98.4 in -> 3 digits,
        // 15.5% body fat -> 3 digits) without growing integer-only caps.
        if (allowsDecimal(input)) cap = Math.max(3, cap + (maxAbs % 1 !== 0 ? 1 : 0));
        return Math.min(12, cap);
      }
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
    const allowDecimal = allowsDecimal(input);
    const maxDigits = maxDigitsFor(input);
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
    // A bare trailing dot is not a valid number-input value: writing it would
    // clear the field, so drop it when the digit budget cuts the decimals.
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
