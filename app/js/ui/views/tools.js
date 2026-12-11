/* =========================================================================
 * Focus.UI — tools view (BMI, body fat, converter)
 * -------------------------------------------------------------------------
 * Info-popover infrastructure shared with other views, plus the BMI
 * calculator, body-fat estimator and weight converter.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/tools.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const UI = () => Focus.UI;
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;

  /* =====================================================================
   * TOOLS (BMI calculator + weight converter)
   * =================================================================== */

  const KG_PER_LB = 0.45359237;
  const G_PER_OZ = 28.349523125;

  /* Compact ⓘ popover explaining the body-fat reference ranges. */
  let infoPopEl = null;
  function closeInfoPopover() {
    if (infoPopEl) {
      infoPopEl.remove();
      infoPopEl = null;
    }
    document.removeEventListener("click", onInfoDocClick);
    document.removeEventListener("keydown", onInfoEsc);
  }
  function onInfoDocClick(e) {
    if (infoPopEl && !infoPopEl.contains(e.target)) closeInfoPopover();
  }
  function onInfoEsc(e) {
    if (e.key === "Escape") closeInfoPopover();
  }
  function openInfoPop(anchor, html) {
    closeInfoPopover();
    infoPopEl = document.createElement("div");
    infoPopEl.className = "info-pop";
    infoPopEl.setAttribute("role", "tooltip");
    infoPopEl.innerHTML = html;
    document.body.appendChild(infoPopEl);
    const r = anchor.getBoundingClientRect();
    const w = infoPopEl.offsetWidth;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    infoPopEl.style.left = left + "px";
    infoPopEl.style.top = (r.bottom + 8) + "px";
    infoPopEl.classList.add("show");
    setTimeout(() => document.addEventListener("click", onInfoDocClick), 0);
    document.addEventListener("keydown", onInfoEsc);
  }

  function openInfoPopover(anchor, sex) {
    const ranges = St().bfInfoRanges(sex);
    openInfoPop(anchor, `
      <b>Body-fat reference ranges — ${sex === "female" ? "women" : "men"}</b>
      <div class="info-rows">
        ${ranges.map((r) => `<div class="info-row"><span>${esc(r.label)}</span><b>${r.range}</b></div>`).join("")}
      </div>
      <p>U.S. Navy circumference method · estimates, not a medical diagnosis.</p>`);
  }

  /** Reference-range rows sharing the body-fat popover look; the row matching
      the user's current value is highlighted via activeIndex. */
  function compInfoRows(rows, activeIndex) {
    return `<div class="info-rows">${rows.map((r, i) => `<div class="info-row${i === activeIndex ? " is-active" : ""}"><span>${esc(r.label)}</span><b>${esc(r.range)}</b></div>`).join("")}</div>`;
  }

  function openBmiPopover(anchor, bmi) {
    const v = Number(bmi);
    const rows = [
      { label: "Underweight", range: "below 18.5" },
      { label: "Normal weight", range: "18.5 – 25" },
      { label: "Overweight", range: "25 – 30" },
      { label: "Obesity", range: "30 and above" }
    ];
    const active = !(v > 0) ? -1 : v < 18.5 ? 0 : v < 25 ? 1 : v < 30 ? 2 : 3;
    openInfoPop(anchor, `
      <b>BMI reference ranges (WHO)</b>
      ${compInfoRows(rows, active)}
      <p>Your BMI is marked. BMI can't tell muscle from fat — read it with body fat %.</p>`);
  }

  function openMassPopover(anchor, composition, kind) {
    const isLean = kind === "lean";
    const value = isLean ? composition.leanMass : composition.fatMass;
    const sharePct = composition.bodyFat != null ? (isLean ? 100 - composition.bodyFat : composition.bodyFat) : null;
    const unit = composition.massUnit || "kg";
    const showMass = (kg) => kg == null ? "—" : `${St().fmtNum(St().convertTo(kg, "kg", unit), 1)} ${esc(unit)}`;
    const female = UI().profileSex() === "female";
    const essLo = composition.weightKg != null ? showMass(composition.weightKg * (female ? 0.10 : 0.02)) : "—";
    const essHi = composition.weightKg != null ? showMass(composition.weightKg * (female ? 0.13 : 0.05)) : "—";
    const rows = isLean
      ? [{ label: "Your lean mass", range: `${St().fmtNum(value, 1)} ${unit}` }, { label: "Share of body weight", range: sharePct == null ? "—" : `${St().fmtNum(sharePct, 1)}%` }]
      : [{ label: "Your fat mass", range: `${St().fmtNum(value, 1)} ${unit}` }, { label: "Share of body weight", range: sharePct == null ? "—" : `${St().fmtNum(sharePct, 1)}%` }, { label: `Essential minimum (${female ? "women 10–13%" : "men 2–5%"})`, range: `~${essLo} – ${essHi}` }];
    openInfoPop(anchor, `
      <b>${isLean ? "Lean mass" : "Fat mass"} — your numbers</b>
      ${compInfoRows(rows, 0)}
      <p>${isLean ? "Everything that isn't fat — muscle, bone, water, organs. No single healthy number: compare against your own history. Rising lean mass at a steady weight usually means recomposition." : "Some fat is essential; above that minimum, less generally tracks with better health markers. An estimate from weight × body-fat %, not a diagnosis."}</p>`);
  }

  function openWaistRatioPopover(anchor, ratio) {
    const r = Number(ratio);
    const rows = [
      { label: "Healthy", range: "below 0.50" },
      { label: "Increased risk", range: "0.50 – 0.60" },
      { label: "High risk", range: "above 0.60" }
    ];
    const active = !(r > 0) ? -1 : r < 0.5 ? 0 : r <= 0.6 ? 1 : 2;
    openInfoPop(anchor, `
      <b>Waist-to-height reference</b>
      ${compInfoRows(rows, active)}
      <p>Keep your waist less than half your height. Your ratio is marked.</p>`);
  }

  /** One binder for every reference popover on a composition card.
      getCtx() returns { sex, bmi, composition } — whichever the card has. */
  function bindCompInfoButtons(root, getCtx) {
    root.querySelectorAll("[data-comp-info]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const ctx = getCtx() || {};
        const kind = btn.dataset.compInfo;
        if (kind === "bf") openInfoPopover(btn, ctx.sex || "male");
        else if (kind === "bmi") openBmiPopover(btn, ctx.bmi);
        else if (kind === "lean" || kind === "fat") { if (ctx.composition) openMassPopover(btn, ctx.composition, kind); }
        else if (kind === "waist") { if (ctx.composition) openWaistRatioPopover(btn, ctx.composition.waistHeightRatio); }
      });
    });
  }

  function renderTools() {
    const wt = Store().settings.weightUnit || "lb";
    const sex = Store().settings.sex || "male";
    // Prefill from the Settings profile first (height, neck — they rarely
    // change), then the latest recorded measurements, so nothing has to be
    // typed twice. Falls back to the classic example defaults when empty.
    const ms = Store().measurements;
    const latestCm = (t) => {
      const r = St().latestOfType(ms, t);
      return r ? St().toCm(r.value, r.unit) : null;
    };
    const wRec = St().latestOfType(ms, "Weight");
    const wKg = wRec ? St().toKg(wRec.value, wRec.unit) : null;
    // Height comes from the profile in Settings first (it rarely changes), then
    // from a recorded Height measurement, then the example default.
    const sH = Store().settings;
    const hCm = sH.height != null ? St().toCm(sH.height, sH.heightUnit || "cm") : latestCm("Height");
    // Neck is profile data (Settings › Profile); a historic Neck measurement is
    // the fallback so old records keep prefilling the calculator.
    const nCm = sH.neck != null ? St().toCm(sH.neck, sH.neckUnit || "cm") : latestCm("Neck");
    const wstCm = latestCm("Waist");
    const hipCm = latestCm("Hips");
    const r1 = (x) => x == null ? null : Math.round(x * 10) / 10;
    const hVal = r1(hCm) != null ? r1(hCm) : 175;
    const wVal = wKg != null ? r1(wt === "lb" ? wKg / KG_PER_LB : wKg) : (wt === "lb" ? 154 : 70);
    const nVal = r1(nCm) != null ? r1(nCm) : "";
    const wstVal = r1(wstCm) != null ? r1(wstCm) : "";
    const hipVal = r1(hipCm) != null ? r1(hipCm) : "";
    const lenUnitOpts = `<option value="cm" selected>cm</option><option value="in">in</option>`;
    document.getElementById("toolsBody").innerHTML = `
      <div class="tools-grid">
        <div class="card data-card">
          <h3>BMI + body-fat calculator</h3>
          <p class="desc">Body Mass Index from height and weight, plus an estimated body fat % (U.S. Navy method) once you add your neck and waist${sex === "female" ? " and hips" : ""} measurements. Estimates — not a diagnosis.</p>
          <div class="bmi-sex" role="group" aria-label="Body profile">
            <span class="bmi-sex-lbl">Body profile</span>
            <button type="button" class="chip ${sex === "male" ? "is-active" : ""}" data-bmi-sex="male">Male</button>
            <button type="button" class="chip ${sex === "female" ? "is-active" : ""}" data-bmi-sex="female">Female</button>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="bmiHeight">Height</label>
              <div class="input-with-unit">
                <input class="input" id="bmiHeight" type="number" step="any" min="0" placeholder="175" value="${hVal}">
                <select class="select" id="bmiHeightUnit" aria-label="Height unit">
                  ${lenUnitOpts}
                </select>
              </div>
            </div>
            <div class="field">
              <label for="bmiWeight">Weight</label>
              <div class="input-with-unit">
                <input class="input" id="bmiWeight" type="number" step="any" min="0" placeholder="70" value="${wVal}">
                <select class="select" id="bmiWeightUnit" aria-label="Weight unit">
                  <option value="kg">kg</option>
                  <option value="lb" ${wt === "lb" ? "selected" : ""}>lb</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label for="bmiNeck">Neck</label>
              <div class="input-with-unit">
                <input class="input" id="bmiNeck" type="number" step="any" min="0" placeholder="38" value="${nVal}">
                <select class="select" id="bmiNeckUnit" aria-label="Neck unit">${lenUnitOpts}</select>
              </div>
            </div>
            <div class="field">
              <label for="bmiWaist">Waist</label>
              <div class="input-with-unit">
                <input class="input" id="bmiWaist" type="number" step="any" min="0" placeholder="81" value="${wstVal}">
                <select class="select" id="bmiWaistUnit" aria-label="Waist unit">${lenUnitOpts}</select>
              </div>
            </div>
            <div class="field" id="bmiHipsField" ${sex === "female" ? "" : 'style="display:none"'}>
              <label for="bmiHips">Hips <span class="req-tag">women only</span></label>
              <div class="input-with-unit">
                <input class="input" id="bmiHips" type="number" step="any" min="0" placeholder="96" value="${hipVal}">
                <select class="select" id="bmiHipsUnit" aria-label="Hips unit">${lenUnitOpts}</select>
              </div>
            </div>
          </div>
          <div class="bmi-result" aria-live="polite">
            <div class="bmi-value"><b id="bmiValue">—</b><span>BMI</span></div>
            <div class="bmi-cat-wrap">
              <div class="bmi-cat neutral" id="bmiCat">Enter your height and weight</div>
              <div class="bmi-desc" id="bmiDesc">both fields are needed</div>
            </div>
          </div>
          <div class="bf-result" id="bfResult" hidden aria-live="polite">
            <div class="bmi-value"><b id="bfValue">—</b><span>Est. body fat <button type="button" class="info-btn" id="bfInfoBtn" aria-label="About body-fat ranges">${ICONS.info}</button></span></div>
            <div class="bmi-cat-wrap">
              <div class="bmi-cat neutral" id="bfCat">—</div>
              <div class="bmi-desc" id="bfNote"></div>
            </div>
          </div>
          <div class="bf-hint" id="bfHint" hidden></div>
          <p class="bmi-note">💪 Body fat is estimated with the U.S. Navy circumference method (±3–4%). BMI doesn't measure muscle — a very muscular build can read “overweight” at low body fat.</p>
        </div>

        <div class="card data-card">
          <h3>Weight converter</h3>
          <p class="desc">Convert between kilograms, pounds, grams and ounces instantly.</p>
          <div class="field">
            <label for="convValue">Value</label>
            <div class="input-with-unit">
              <input class="input" id="convValue" type="number" step="any" min="0" placeholder="80" value="80">
              <select class="select" id="convUnit" aria-label="Source unit">
                <option value="kg" selected>kg</option>
                <option value="lb">lb</option>
                <option value="g">g</option>
                <option value="oz">oz</option>
              </select>
            </div>
          </div>
          <div class="conv-results" id="convResults"></div>
        </div>
      </div>`;
    updateBMI();
    updateConverter();
    const refresh = () => { updateBMI(); updateConverter(); };
    ["bmiHeight", "bmiHeightUnit", "bmiWeight", "bmiWeightUnit", "bmiNeck", "bmiNeckUnit", "bmiWaist", "bmiWaistUnit", "bmiHips", "bmiHipsUnit", "convValue", "convUnit"].forEach((id) => {
      const n = document.getElementById(id);
      if (!n) return;
      n.addEventListener("input", refresh);
      n.addEventListener("change", refresh);
    });
    // Body-profile toggle: persists to settings (shared with Progress view),
    // reveals the hips field for women and recomputes.
    document.querySelectorAll("[data-bmi-sex]").forEach((b) => {
      b.addEventListener("click", () => {
        const next = b.dataset.bmiSex;
        if (next !== "male" && next !== "female") return;
        Store().setSetting("sex", next);
        document.querySelectorAll("[data-bmi-sex]").forEach((x) => x.classList.toggle("is-active", x === b));
        const hips = document.getElementById("bmiHipsField");
        if (hips) hips.style.display = next === "female" ? "" : "none";
        updateBMI();
      });
    });
    const infoBtn = document.getElementById("bfInfoBtn");
    if (infoBtn) {
      infoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openInfoPopover(infoBtn, Store().settings.sex || "male");
      });
    }
  }

  function updateBMI() {
    const v = document.getElementById("bmiValue");
    const cat = document.getElementById("bmiCat");
    const desc = document.getElementById("bmiDesc");
    const hEl = document.getElementById("bmiHeight");
    const wEl = document.getElementById("bmiWeight");
    const huEl = document.getElementById("bmiHeightUnit");
    const wuEl = document.getElementById("bmiWeightUnit");
    if (!v || !cat || !desc || !hEl || !wEl || !huEl || !wuEl) return;
    const h = parseFloat(hEl.value);
    const w = parseFloat(wEl.value);
    const meters = huEl.value === "in" ? h * 2.54 / 100 : h / 100;
    const kg = wuEl.value === "lb" ? w * KG_PER_LB : w;
    if (!isFinite(h) || !isFinite(w) || h <= 0 || w <= 0 || !(meters > 0)) {
      v.textContent = "—";
      cat.textContent = "Enter your height and weight";
      desc.textContent = "both fields are needed";
      cat.className = "bmi-cat neutral";
      updateBF(null);
      return;
    }
    const bmi = kg / (meters * meters);
    // categorise by the rounded value actually displayed, so the pill always
    // matches the number on screen (e.g. 24.96 shows 25.0 · Overweight)
    const shown = Number(bmi.toFixed(1));
    v.textContent = shown;
    const c = St().bmiCategory(bmi);
    cat.textContent = c.label;
    desc.textContent = c.desc;
    cat.className = "bmi-cat " + c.cls;
    updateBF({ bmi });
  }

  /** Show/hide the body-fat section depending on which inputs are available. */
  function updateBF(ctx) {
    const bfEl = document.getElementById("bfResult");
    const hint = document.getElementById("bfHint");
    const bfVal = document.getElementById("bfValue");
    const bfCat = document.getElementById("bfCat");
    const bfNote = document.getElementById("bfNote");
    if (!bfEl || !hint || !bfVal || !bfCat || !bfNote) return;
    const sex = (Store().settings.sex || "male");
    const readCm = (id, uid) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const val = parseFloat(el.value);
      if (!isFinite(val) || val <= 0) return null;
      return document.getElementById(uid).value === "in" ? val * 2.54 : val;
    };
    const hCm = readCm("bmiHeight", "bmiHeightUnit");
    const neckCm = readCm("bmiNeck", "bmiNeckUnit");
    const waistCm = readCm("bmiWaist", "bmiWaistUnit");
    const hipsCm = readCm("bmiHips", "bmiHipsUnit");
    const missing = St().navyNeeds(sex).filter((t) =>
      t === "Neck" ? neckCm == null : t === "Waist" ? waistCm == null : hipsCm == null);
    if (ctx && ctx.bmi != null && missing.length === 0) {
      const bf = St().calcNavyBodyFat(sex, hCm, neckCm, waistCm, hipsCm);
      if (bf != null) {
        const cls = St().bodyCompClass(sex, ctx.bmi, bf);
        bfVal.textContent = Number(bf.toFixed(1));
        bfCat.textContent = cls.label;
        bfCat.className = "bmi-cat " + cls.cls;
        bfNote.textContent = cls.note;
        bfEl.hidden = false;
        hint.hidden = true;
        return;
      }
    }
    bfEl.hidden = true;
    if (ctx && ctx.bmi != null && missing.length > 0) {
      hint.textContent = "➕ Add " + missing.join(" + ") + " to estimate body fat %";
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  function updateConverter() {
    const out = document.getElementById("convResults");
    if (!out) return;
    const val = parseFloat(document.getElementById("convValue").value);
    const unit = document.getElementById("convUnit").value;
    if (!isFinite(val) || val < 0) {
      out.innerHTML = `<div class="chart-empty">Enter a value to convert.</div>`;
      return;
    }
    const kg = unit === "kg" ? val : unit === "lb" ? val * KG_PER_LB : unit === "g" ? val / 1000 : val * G_PER_OZ / 1000;
    const rows = [
      ["Kilograms", kg, "kg"],
      ["Pounds", kg / KG_PER_LB, "lb"],
      ["Grams", kg * 1000, "g"],
      ["Ounces", kg * 1000 / G_PER_OZ, "oz"]
    ];
    out.innerHTML = rows.map(([name, v2, u]) => `
      <div class="conv-row${u === unit ? " source" : ""}"><span>${name}</span><b>${fmtNumber(v2)} ${u}</b></div>`).join("");
  }

  function fmtNumber(n) {
    const s = n.toFixed(2).replace(/\.?0+$/, "");
    return s === "" || s === "-" ? "0" : s;
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderTools, closeInfoPopover, openInfoPop, bindCompInfoButtons
  });
})(window.Focus);
