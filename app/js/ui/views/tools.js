/* =========================================================================
 * Focus.UI — tools view (BMI, TDEE calculator, converter)
 * -------------------------------------------------------------------------
 * One tool at a time behind a top tab navigation. Each panel keeps its own
 * draft state, so switching tabs (or any full re-render) never loses what
 * the user typed. The TDEE panel is a thin UI over the pure
 * Focus.TDEEEngine — no formula lives here.
 * Info-popover infrastructure shared with other views, plus the BMI
 * calculator, TDEE calculator and weight converter.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/tools.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const TDEE = () => Focus.TDEEEngine;
  const state = Focus.UI.state;
  const UI = () => Focus.UI;
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => {
    const i = I();
    return i && typeof i.t === "function" ? i.t(key, params) : key;
  };
  const typeLabel = (value) => {
    const i = I();
    return i && typeof i.measurementTypeLabel === "function" ? i.measurementTypeLabel(value) : value;
  };
  const fmtDisplay = (n, opts) => {
    const i = I();
    if (i && typeof i.formatNumber === "function") return i.formatNumber(n, opts);
    const fixed = Number(n).toFixed(opts && opts.maximumFractionDigits != null ? opts.maximumFractionDigits : 2);
    return fixed.replace(/\.?0+$/, "");
  };

  /* =====================================================================
   * TOOLS (BMI calculator + TDEE calculator + weight converter)
   * =================================================================== */

  const KG_PER_LB = 0.45359237;
  const G_PER_OZ = 28.349523125;

  const TOOLS_TABS = [
    ["bmi", "views2.tools.tab.bmi"],
    ["tdee", "views2.tools.tab.tdee"],
    ["conv", "views2.tools.tab.conv"]
  ];

  /* Per-panel drafts: raw user input that survives tab switches and full
   * re-renders. renderTools() stashes the live DOM into these before
   * rebuilding, and each panel rehydrates from them. */
  const drafts = { bmi: null, conv: null, tdee: null };

  function curTab() {
    const t = state.toolsTab;
    return TOOLS_TABS.some(([id]) => id === t) ? t : "bmi";
  }

  /** Fingerprint of every external source the drafts derive from (profile
   *  + latest measurements). When Settings or new records change it, the
   *  stale drafts are dropped so the panels rebuild from fresh defaults —
   *  but plain view switches keep everything the user typed. */
  function draftSources() {
    const s = Store().settings;
    const ms = Store().measurements;
    const latest = (t) => {
      const r = St().latestOfType(ms, t);
      return r ? [r.date, r.value, r.unit, r.id].join("|") : "-";
    };
    return JSON.stringify({
      pid: Store().activeProfileId || "",
      wt: s.weightUnit || "lb", sex: s.sex || "male",
      h: s.height ?? null, hu: s.heightUnit || "cm",
      n: s.neck ?? null, nu: s.neckUnit || "cm",
      age: s.age ?? null,
      W: latest("Weight"), H: latest("Height"), N: latest("Neck"),
      Wst: latest("Waist"), Hip: latest("Hips")
    });
  }

  let draftSrc = null;
  let draftProfile = null;

  /** Read-only helper: value of an input/select, or null when missing. */
  function val(id) {
    const n = document.getElementById(id);
    return n ? n.value : null;
  }

  /** Copy the live panel inputs into drafts before a rebuild. */
  function stashTools() {
    if (document.getElementById("bmiHeight")) {
      drafts.bmi = {
        height: val("bmiHeight"), heightUnit: val("bmiHeightUnit"),
        weight: val("bmiWeight"), weightUnit: val("bmiWeightUnit"),
        neck: val("bmiNeck"), neckUnit: val("bmiNeckUnit"),
        waist: val("bmiWaist"), waistUnit: val("bmiWaistUnit"),
        hips: val("bmiHips"), hipsUnit: val("bmiHipsUnit")
      };
    }
    if (document.getElementById("convValue")) {
      drafts.conv = { value: val("convValue"), unit: val("convUnit") };
    }
    readTdeeInputs();
  }

  /* Compact ⓘ popover explaining the body-fat reference ranges. */
  let infoPopEl = null;
  let infoAnchor = null;
  let infoPopSeq = 0;
  function closeInfoPopover() {
    if (infoPopEl) {
      infoPopEl.remove();
      infoPopEl = null;
    }
    if (infoAnchor) {
      infoAnchor.setAttribute("aria-expanded", "false");
      infoAnchor.removeAttribute("aria-describedby");
      infoAnchor.removeAttribute("aria-controls");
      infoAnchor = null;
    }
    document.removeEventListener("click", onInfoDocClick);
    document.removeEventListener("keydown", onInfoEsc);
    document.removeEventListener("scroll", onInfoScroll, true);
    window.removeEventListener("resize", positionInfoPop);
  }
  function onInfoDocClick(e) {
    if (infoPopEl && !infoPopEl.contains(e.target)) closeInfoPopover();
  }
  function onInfoEsc(e) {
    if (e.key === "Escape") closeInfoPopover();
  }
  /* Keep the popover inside the viewport: flip above the anchor when there
   * is more room there, clamp its height to the available space (it scrolls
   * internally), and follow the anchor while the page scrolls or resizes. */
  function positionInfoPop() {
    if (!infoPopEl || !infoAnchor) return;
    const M = 8, GAP = 8;
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = infoAnchor.getBoundingClientRect();
    infoPopEl.style.maxHeight = "none";
    const h = infoPopEl.offsetHeight;
    const below = vh - (r.bottom + GAP) - M;
    const above = r.top - GAP - M;
    const minUseful = Math.min(h, 140);
    const useBelow = below >= minUseful || below >= above;
    let top, maxH;
    if (useBelow) {
      maxH = Math.max(0, below);
      top = Math.max(M, Math.min(r.bottom + GAP, vh - M - Math.min(h, maxH)));
    } else {
      maxH = Math.max(0, above);
      top = Math.max(M, r.top - GAP - Math.min(h, maxH));
    }
    if (maxH < minUseful && h > maxH) {
      top = M;
      maxH = vh - 2 * M;
    }
    infoPopEl.style.top = top + "px";
    infoPopEl.style.maxHeight = maxH + "px";
    const w = Math.min(infoPopEl.offsetWidth, vw - 2 * M);
    const left = Math.max(M, Math.min(r.left + r.width / 2 - w / 2, vw - w - M));
    infoPopEl.style.left = left + "px";
  }
  function openInfoPop(anchor, html) {
    closeInfoPopover();
    infoAnchor = anchor;
    infoPopEl = document.createElement("div");
    const popId = "info-pop-" + (++infoPopSeq);
    infoPopEl.id = popId;
    infoPopEl.className = "info-pop";
    infoPopEl.setAttribute("role", "tooltip");
    infoPopEl.innerHTML = html;
    document.body.appendChild(infoPopEl);
    if (anchor) {
      anchor.setAttribute("aria-expanded", "true");
      anchor.setAttribute("aria-describedby", popId);
      anchor.setAttribute("aria-controls", popId);
    }
    positionInfoPop();
    infoPopEl.classList.add("show");
    setTimeout(() => document.addEventListener("click", onInfoDocClick), 0);
    document.addEventListener("keydown", onInfoEsc);
    document.addEventListener("scroll", onInfoScroll, true);
    window.addEventListener("resize", positionInfoPop);
  }
  function onInfoScroll(e) {
    if (infoPopEl && e.target && infoPopEl.contains(e.target)) return;
    positionInfoPop();
  }

  function openInfoPopover(anchor, sex, bf) {
    const ranges = St().bfInfoRanges(sex);
    // Mark the band the current body-fat value falls in (when known), using
    // the same ACE cut-offs the app labels you with.
    const v = Number(bf);
    const active = !(v > 0) ? -1 : sex === "female"
      ? (v <= 13 ? 0 : v <= 16 ? 1 : v <= 20 ? 2 : v <= 24 ? 3 : v <= 31 ? 4 : v <= 37 ? 5 : 6)
      : (v <= 5 ? 0 : v <= 10 ? 1 : v <= 13 ? 2 : v <= 17 ? 3 : v <= 24 ? 4 : v <= 30 ? 5 : 6);
    openInfoPop(anchor, `
      <b>${esc(tr(sex === "female" ? "views2.tools.bfPop.titleFemale" : "views2.tools.bfPop.titleMale"))}</b>
      ${compInfoRows(ranges, active)}
      <p>${active >= 0 ? esc(tr("views2.tools.bfPop.marked")) + " " : ""}${esc(tr("views2.tools.bfPop.note"))}</p>`);
  }

  /** Reference-range rows sharing the body-fat popover look; the row matching
      the user's current value is highlighted via activeIndex. */
  function compInfoRows(rows, activeIndex) {
    return `<div class="info-rows">${rows.map((r, i) => `<div class="info-row${i === activeIndex ? " is-active" : ""}"><span>${esc(r.label)}</span><b>${esc(r.range)}</b></div>`).join("")}</div>`;
  }

  function openBmiPopover(anchor, bmi) {
    const v = Number(bmi);
    // Full WHO bands — the same 8 categories the app uses to label your BMI,
    // so the popover explains the exact label you see (not a collapsed set).
    const rows = [
      { label: tr("views2.tools.bmiPop.severeThinness"), range: tr("views2.tools.bmiPop.range.below16") },
      { label: tr("views2.tools.bmiPop.moderateThinness"), range: tr("views2.tools.bmiPop.range.16_17") },
      { label: tr("views2.tools.bmiPop.mildThinness"), range: tr("views2.tools.bmiPop.range.17_18_5") },
      { label: tr("views2.tools.bmiPop.normalWeight"), range: tr("views2.tools.bmiPop.range.18_5_25") },
      { label: tr("views2.tools.bmiPop.overweight"), range: tr("views2.tools.bmiPop.range.25_30") },
      { label: tr("views2.tools.bmiPop.obesity1"), range: tr("views2.tools.bmiPop.range.30_35") },
      { label: tr("views2.tools.bmiPop.obesity2"), range: tr("views2.tools.bmiPop.range.35_40") },
      { label: tr("views2.tools.bmiPop.obesity3"), range: tr("views2.tools.bmiPop.range.40plus") }
    ];
    const active = !(v > 0) ? -1 : v < 16 ? 0 : v < 17 ? 1 : v < 18.5 ? 2 : v < 25 ? 3 : v < 30 ? 4 : v < 35 ? 5 : v < 40 ? 6 : 7;
    openInfoPop(anchor, `
      <b>${esc(tr("views2.tools.bmiPop.title"))}</b>
      ${compInfoRows(rows, active)}
      <p>${esc(tr("views2.tools.bmiPop.note"))}</p>`);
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
      ? [{ label: tr("views2.tools.mass.yourLeanMass"), range: `${St().fmtNum(value, 1)} ${unit}` }, { label: tr("views2.tools.mass.share"), range: sharePct == null ? "—" : `${St().fmtNum(sharePct, 1)}%` }]
      : [{ label: tr("views2.tools.mass.yourFatMass"), range: `${St().fmtNum(value, 1)} ${unit}` }, { label: tr("views2.tools.mass.share"), range: sharePct == null ? "—" : `${St().fmtNum(sharePct, 1)}%` }, { label: tr("views2.tools.mass.essentialMinimum", { sex: female ? tr("views2.tools.mass.womenRange") : tr("views2.tools.mass.menRange") }), range: `~${essLo} – ${essHi}` }];
    openInfoPop(anchor, `
      <b>${esc(tr(isLean ? "views2.tools.mass.leanTitle" : "views2.tools.mass.fatTitle"))}</b>
      ${compInfoRows(rows, 0)}
      <p>${esc(tr(isLean ? "views2.tools.mass.leanNote" : "views2.tools.mass.fatNote"))}</p>`);
  }

  function openWaistRatioPopover(anchor, ratio) {
    const r = Number(ratio);
    const rows = [
      { label: tr("views2.tools.waistPop.healthy"), range: tr("views2.tools.waistPop.range.healthy") },
      { label: tr("views2.tools.waistPop.increased"), range: tr("views2.tools.waistPop.range.increased") },
      { label: tr("views2.tools.waistPop.high"), range: tr("views2.tools.waistPop.range.high") }
    ];
    const active = !(r > 0) ? -1 : r < 0.5 ? 0 : r <= 0.6 ? 1 : 2;
    openInfoPop(anchor, `
      <b>${esc(tr("views2.tools.waistPop.title"))}</b>
      ${compInfoRows(rows, active)}
      <p>${esc(tr("views2.tools.waistPop.note"))}</p>`);
  }

  /** One binder for every reference popover on a composition card.
      getCtx() returns { sex, bmi, composition } — whichever the card has. */
  function bindCompInfoButtons(root, getCtx) {
    root.querySelectorAll("[data-comp-info]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const ctx = getCtx() || {};
        const kind = btn.dataset.compInfo;
        if (kind === "bf") openInfoPopover(btn, ctx.sex || "male", ctx.composition ? ctx.composition.bodyFat : null);
        else if (kind === "bmi") openBmiPopover(btn, ctx.bmi);
        else if (kind === "lean" || kind === "fat") { if (ctx.composition) openMassPopover(btn, ctx.composition, kind); }
        else if (kind === "waist") { if (ctx.composition) openWaistRatioPopover(btn, ctx.composition.waistHeightRatio); }
      });
    });
  }

  /* ---------------- BMI panel (unchanged math) ---------------- */

  /** Store/measurement-derived defaults, overridden by the user's draft. */
  function bmiDefaults() {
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
    // Show height in the user's selected unit, converted from the stored cm.
    const hUnit = sH.heightUnit === "in" ? "in" : "cm";
    const defaultHCm = 175;
    const hShown = hCm != null ? r1(St().convertTo(hCm, "cm", hUnit)) : r1(St().convertTo(defaultHCm, "cm", hUnit));
    const d = {
      height: hShown != null ? hShown : (hUnit === "in" ? 68.9 : defaultHCm), heightUnit: hUnit,
      weight: wKg != null ? r1(wt === "lb" ? wKg / KG_PER_LB : wKg) : (wt === "lb" ? 154 : 70), weightUnit: "kg",
      neck: r1(nCm) != null ? r1(nCm) : "", neckUnit: "cm",
      waist: r1(wstCm) != null ? r1(wstCm) : "", waistUnit: "cm",
      hips: r1(hipCm) != null ? r1(hipCm) : "", hipsUnit: "cm"
    };
    d.weightUnit = wt === "lb" ? "lb" : "kg";
    if (drafts.bmi) Object.assign(d, drafts.bmi);
    return { d, wt, sex };
  }

  function bmiPanelHTML() {
    const { d, sex } = bmiDefaults();
    const hLim = Focus.UI.measurementLimits("Height", d.heightUnit);
    const wLimB = Focus.UI.measurementLimits("Weight", d.weightUnit);
    const nLim = Focus.UI.measurementLimits("Neck", d.neckUnit);
    const waLim = Focus.UI.measurementLimits("Waist", d.waistUnit);
    const hiLim = Focus.UI.measurementLimits("Hips", d.hipsUnit);
    const lenOpts = (sel) => `<option value="cm" ${sel !== "in" ? "selected" : ""}>cm</option><option value="in" ${sel === "in" ? "selected" : ""}>in</option>`;
    return `
      <div class="card data-card">
        <h2>${esc(tr("views2.tools.bmi.title"))}</h2>
        <p class="desc">${esc(tr(sex === "female" ? "views2.tools.bmi.descFemale" : "views2.tools.bmi.descMale"))}</p>
        <div class="bmi-sex" role="group" aria-label="${esc(tr("views2.tools.bmi.bodyProfile"))}">
          <span class="bmi-sex-lbl">${esc(tr("views2.tools.bmi.bodyProfile"))}</span>
          <button type="button" class="chip ${sex === "male" ? "is-active" : ""}" data-bmi-sex="male" aria-pressed="${sex === "male"}">${esc(tr("views2.tools.common.male"))}</button>
          <button type="button" class="chip ${sex === "female" ? "is-active" : ""}" data-bmi-sex="female" aria-pressed="${sex === "female"}">${esc(tr("views2.tools.common.female"))}</button>
        </div>
        <div class="form-grid" data-tour-target="tools-bmi">
          <div class="field">
            <label for="bmiHeight">${esc(tr("views2.tools.field.height"))}</label>
            <div class="input-with-unit">
              <input class="input" id="bmiHeight" type="number" step="any" min="${hLim.min}" max="${hLim.max}" placeholder="175" value="${d.height}">
              <select class="select" id="bmiHeightUnit" aria-label="${esc(tr("views2.tools.unit.height"))}">
                ${lenOpts(d.heightUnit)}
              </select>
            </div>
            <div class="form-error" id="bmiHeightErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <label for="bmiWeight">${esc(tr("views2.tools.field.weight"))}</label>
            <div class="input-with-unit">
              <input class="input" id="bmiWeight" type="number" step="any" min="${wLimB.min}" max="${wLimB.max}" placeholder="70" value="${d.weight}">
              <select class="select" id="bmiWeightUnit" aria-label="${esc(tr("views2.tools.unit.weight"))}">
                <option value="kg">kg</option>
                <option value="lb" ${d.weightUnit === "lb" ? "selected" : ""}>lb</option>
              </select>
            </div>
            <div class="form-error" id="bmiWeightErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <label for="bmiNeck">${esc(tr("views2.tools.field.neck"))}</label>
            <div class="input-with-unit">
              <input class="input" id="bmiNeck" type="number" step="any" min="${nLim.min}" max="${nLim.max}" placeholder="38" value="${d.neck}">
              <select class="select" id="bmiNeckUnit" aria-label="${esc(tr("views2.tools.unit.neck"))}">${lenOpts(d.neckUnit)}</select>
            </div>
            <div class="form-error" id="bmiNeckErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <label for="bmiWaist">${esc(tr("views2.tools.field.waist"))}</label>
            <div class="input-with-unit">
              <input class="input" id="bmiWaist" type="number" step="any" min="${waLim.min}" max="${waLim.max}" placeholder="81" value="${d.waist}">
              <select class="select" id="bmiWaistUnit" aria-label="${esc(tr("views2.tools.unit.waist"))}">${lenOpts(d.waistUnit)}</select>
            </div>
            <div class="form-error" id="bmiWaistErr" role="alert" hidden></div>
          </div>
          <div class="field" id="bmiHipsField" ${sex === "female" ? "" : 'style="display:none"'}>
            <label for="bmiHips">${esc(tr("views2.tools.field.hips"))} <span class="req-tag">${esc(tr("views2.tools.bmi.womenOnly"))}</span></label>
            <div class="input-with-unit">
              <input class="input" id="bmiHips" type="number" step="any" min="${hiLim.min}" max="${hiLim.max}" placeholder="96" value="${d.hips}">
              <select class="select" id="bmiHipsUnit" aria-label="${esc(tr("views2.tools.unit.hips"))}">${lenOpts(d.hipsUnit)}</select>
            </div>
            <div class="form-error" id="bmiHipsErr" role="alert" hidden></div>
          </div>
        </div>
        <div class="bmi-result" aria-live="polite">
          <div class="bmi-value"><b id="bmiValue">—</b><span>${esc(tr("views2.tools.bmi.bmiShort"))}</span></div>
          <div class="bmi-cat-wrap">
            <div class="bmi-cat neutral" id="bmiCat">${esc(tr("views2.tools.bmi.prompt"))}</div>
            <div class="bmi-desc" id="bmiDesc">${esc(tr("views2.tools.bmi.promptDesc"))}</div>
          </div>
        </div>
        <div class="bf-result" id="bfResult" hidden aria-live="polite">
          <div class="bmi-value"><div class="bmi-value-row"><b id="bfValue">—</b><button type="button" class="info-btn" id="bfInfoBtn" aria-label="${esc(tr("views2.tools.bmi.bfInfoAria"))}">${ICONS.info}</button></div><span>${esc(tr("views2.tools.bmi.estBodyFat"))}</span></div>
          <div class="bmi-cat-wrap">
            <div class="bmi-cat neutral" id="bfCat">—</div>
            <div class="bmi-desc" id="bfNote"></div>
          </div>
        </div>
        <div class="bf-hint" id="bfHint" hidden></div>
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" data-bmi-reset>${esc(tr("views2.tools.useProfileValues"))}</button>
        </div>
        <p class="bmi-note">${esc(tr("views2.tools.bmi.note"))}</p>
      </div>`;
  }

  function bindBmiPanel() {
    const refresh = () => { updateBMI(); };
    ["bmiHeight", "bmiHeightUnit", "bmiWeight", "bmiWeightUnit", "bmiNeck", "bmiNeckUnit", "bmiWaist", "bmiWaistUnit", "bmiHips", "bmiHipsUnit"].forEach((id) => {
      const n = document.getElementById(id);
      if (!n) return;
      n.addEventListener("input", refresh);
      n.addEventListener("change", refresh);
    });
    // Changing a unit keeps the same physical measurement (175 cm -> 68.9 in,
    // 70 kg -> 154.3 lb), then recomputes BMI/body fat with the new values.
    const bindUnit = (inputId, unitId, convert, measType) => {
      const input = document.getElementById(inputId);
      const unit = document.getElementById(unitId);
      if (!input || !unit) return;
      unit.dataset.prev = unit.value;
      unit.addEventListener("change", () => {
        const from = unit.dataset.prev;
        const to = unit.value;
        const v = parseFloat(input.value);
        if (from !== to && isFinite(v) && v > 0) {
          const next = convert(v, from, to);
          if (next != null) input.value = String(Math.round(next * 10) / 10);
        }
        unit.dataset.prev = to;
        Focus.UI.syncMeasurementLimit(input, measType, to);
        updateBMI();
      });
    };
    const convertLen = (v, from, to) => from === to ? v : (to === "in" ? v / 2.54 : v * 2.54);
    const convertMass = (v, from, to) => from === to ? v : (to === "lb" ? v / KG_PER_LB : v * KG_PER_LB);
    bindUnit("bmiHeight", "bmiHeightUnit", convertLen, "Height");
    bindUnit("bmiNeck", "bmiNeckUnit", convertLen, "Neck");
    bindUnit("bmiWaist", "bmiWaistUnit", convertLen, "Waist");
    bindUnit("bmiHips", "bmiHipsUnit", convertLen, "Hips");
    bindUnit("bmiWeight", "bmiWeightUnit", convertMass, "Weight");
    // Body-profile toggle: persists to settings (shared with Progress view),
    // reveals the hips field for women and recomputes. Keep the typed values:
    // a sex change must not wipe the user's own BMI inputs.
    document.querySelectorAll("[data-bmi-sex]").forEach((b) => {
      b.addEventListener("click", () => {
        const next = b.dataset.bmiSex;
        if (next !== "male" && next !== "female") return;
        Store().setSetting("sex", next);
        // The TDEE draft follows the shared profile sex and keeps the other
        // calculator inputs the user already entered.
        if (!drafts.tdee) drafts.tdee = makeTdeeDraft();
        drafts.tdee.sex = next;
        document.querySelectorAll("[data-bmi-sex]").forEach((x) => {
          x.classList.toggle("is-active", x === b);
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        document.querySelectorAll("[data-tdee-sex]").forEach((x) => {
          x.classList.toggle("is-active", x.dataset.tdeeSex === next);
          x.setAttribute("aria-pressed", x.dataset.tdeeSex === next ? "true" : "false");
        });
        draftSrc = draftSources();
        const hips = document.getElementById("bmiHipsField");
        if (hips) hips.style.display = next === "female" ? "" : "none";
        updateBMI();
        if (document.getElementById("tdeeResults")) updateTdee();
      });
    });
    const reset = document.querySelector("[data-bmi-reset]");
    if (reset) reset.addEventListener("click", () => {
      drafts.bmi = null;
      const host = document.getElementById("toolsPanel-bmi");
      if (host) {
        host.innerHTML = bmiPanelHTML();
        bindBmiPanel();
        updateBMI();
      }
    });
    const infoBtn = document.getElementById("bfInfoBtn");
    if (infoBtn) {
      infoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const bfNode = document.getElementById("bfValue");
        const raw = bfNode && bfNode.dataset ? bfNode.dataset.raw : null;
        const cur = raw != null ? parseFloat(raw) : parseFloat(String((bfNode || {}).textContent || "").replace(",", "."));
        openInfoPopover(infoBtn, Store().settings.sex || "male", cur);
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
    const setErr = (errId, inputId, msg) => {
      const e = document.getElementById(errId);
      const inp = document.getElementById(inputId);
      if (e) { if (msg) { e.textContent = msg; e.hidden = false; } else { e.textContent = ""; e.hidden = true; } }
      if (inp) {
        inp.classList.toggle("is-invalid", !!msg);
        if (msg) { inp.setAttribute("aria-invalid", "true"); inp.setAttribute("aria-describedby", errId); }
        else { inp.removeAttribute("aria-invalid"); inp.removeAttribute("aria-describedby"); }
      }
    };
    const checkField = (inputId, unitId, measType, errId) => {
      const el = document.getElementById(inputId);
      const un = document.getElementById(unitId);
      if (!el || !un) return { num: NaN, valid: true, unit: "" };
      const raw = el.value.trim();
      const unit = un.value;
      if (raw === "") { setErr(errId, inputId, ""); return { num: NaN, valid: true, unit }; }
      const msg = Focus.UI.measurementRangeError(measType, raw, unit);
      setErr(errId, inputId, msg);
      return { num: parseFloat(raw), valid: !msg, unit };
    };
    const hF = checkField("bmiHeight", "bmiHeightUnit", "Height", "bmiHeightErr");
    const wF = checkField("bmiWeight", "bmiWeightUnit", "Weight", "bmiWeightErr");
    checkField("bmiNeck", "bmiNeckUnit", "Neck", "bmiNeckErr");
    checkField("bmiWaist", "bmiWaistUnit", "Waist", "bmiWaistErr");
    checkField("bmiHips", "bmiHipsUnit", "Hips", "bmiHipsErr");
    const h = hF.num;
    const w = wF.num;
    const meters = hF.unit === "in" ? h * 2.54 / 100 : h / 100;
    const kg = wF.unit === "lb" ? w * KG_PER_LB : w;
    if (!hF.valid || !wF.valid || !isFinite(h) || !isFinite(w) || h <= 0 || w <= 0 || !(meters > 0)) {
      v.textContent = "—";
      cat.textContent = tr("views2.tools.bmi.prompt");
      desc.textContent = tr("views2.tools.bmi.promptDesc");
      cat.className = "bmi-cat neutral";
      updateBF(null);
      return;
    }
    const bmi = kg / (meters * meters);
    // categorise by the rounded value actually displayed, so the pill always
    // matches the number on screen (e.g. 24.96 shows 25.0 · Overweight)
    const shown = Number(bmi.toFixed(1));
    v.textContent = fmtDisplay(shown, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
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
    const readCm = (id, uid, measType) => {
      const el = document.getElementById(id);
      const un = document.getElementById(uid);
      if (!el || !un) return null;
      const raw = el.value.trim();
      if (raw === "" || Focus.UI.measurementRangeError(measType, raw, un.value)) return null;
      const val = parseFloat(raw);
      if (!isFinite(val) || val <= 0) return null;
      return un.value === "in" ? val * 2.54 : val;
    };
    const hCm = readCm("bmiHeight", "bmiHeightUnit", "Height");
    const neckCm = readCm("bmiNeck", "bmiNeckUnit", "Neck");
    const waistCm = readCm("bmiWaist", "bmiWaistUnit", "Waist");
    const hipsCm = readCm("bmiHips", "bmiHipsUnit", "Hips");
    const missing = St().navyNeeds(sex).filter((t) =>
      t === "Neck" ? neckCm == null : t === "Waist" ? waistCm == null : hipsCm == null);
    if (ctx && ctx.bmi != null) {
      if (missing.length > 0) {
        bfEl.hidden = true;
        hint.textContent = tr("views2.tools.bmi.addMissing", { missing: missing.map(typeLabel).join(" + ") });
        hint.hidden = false;
        return;
      }
      const bf = St().calcNavyBodyFat(sex, hCm, neckCm, waistCm, hipsCm);
      if (bf != null) {
        const cls = St().bodyCompClass(sex, ctx.bmi, bf);
        const bfRounded = Number(bf.toFixed(1));
        bfVal.textContent = fmtDisplay(bfRounded, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        bfVal.dataset.raw = String(bfRounded);
        bfCat.textContent = cls.label;
        bfCat.className = "bmi-cat " + cls.cls;
        bfNote.textContent = cls.note;
        bfEl.hidden = false;
        hint.hidden = true;
        return;
      }
      let msgKey = "views2.tools.bmi.bfInvalidMeasurement";
      if (sex === "female" && waistCm != null && hipsCm != null && neckCm != null && waistCm + hipsCm <= neckCm) {
        msgKey = "views2.tools.bmi.bfInvalidNeckWaistHips";
      } else if (sex !== "female" && waistCm != null && neckCm != null && waistCm <= neckCm) {
        msgKey = "views2.tools.bmi.bfInvalidNeckWaist";
      }
      bfEl.hidden = true;
      hint.textContent = tr(msgKey);
      hint.hidden = false;
      return;
    }
    bfEl.hidden = true;
    hint.hidden = true;
  }

  /* ---------------- converter panel (unchanged math) ---------------- */

  /* Sanity limits per source unit (generous upper margins). */
  const CONV_LIMITS = {
    kg: { min: 0, max: 1000 },
    lb: { min: 0, max: 2205 },
    g: { min: 0, max: 1000000 },
    oz: { min: 0, max: 35274 }
  };

  function convDefaults() {
    const d = { value: "80", unit: "kg" };
    if (drafts.conv) Object.assign(d, drafts.conv);
    return d;
  }

  function convPanelHTML() {
    const d = convDefaults();
    const lim = CONV_LIMITS[d.unit] || CONV_LIMITS.kg;
    return `
      <div class="card data-card">
        <h2>${esc(tr("views2.tools.conv.title"))}</h2>
        <p class="desc">${esc(tr("views2.tools.conv.desc"))}</p>
        <div class="field">
          <label for="convValue">${esc(tr("views2.tools.conv.value"))}</label>
          <div class="input-with-unit" data-tour-target="tools-conv">
            <input class="input" id="convValue" type="number" step="any" min="${lim.min}" max="${lim.max}" placeholder="80" value="${esc(d.value)}">
            <select class="select" id="convUnit" aria-label="${esc(tr("views2.tools.conv.sourceUnit"))}">
              <option value="kg" ${d.unit === "kg" ? "selected" : ""}>kg</option>
              <option value="lb" ${d.unit === "lb" ? "selected" : ""}>lb</option>
              <option value="g" ${d.unit === "g" ? "selected" : ""}>g</option>
              <option value="oz" ${d.unit === "oz" ? "selected" : ""}>oz</option>
            </select>
          </div>
        </div>
        <div class="conv-results" id="convResults" aria-live="polite" aria-atomic="true"></div>
      </div>`;
  }

  function bindConvPanel() {
    ["convValue", "convUnit"].forEach((id) => {
      const n = document.getElementById(id);
      if (!n) return;
      n.addEventListener("input", updateConverter);
      n.addEventListener("change", updateConverter);
    });
    const syncConvLimits = () => {
      const inp = document.getElementById("convValue");
      const un = document.getElementById("convUnit");
      if (!inp || !un) return;
      const lim = CONV_LIMITS[un.value] || CONV_LIMITS.kg;
      inp.min = String(lim.min);
      inp.max = String(lim.max);
    };
    const un = document.getElementById("convUnit");
    if (un) un.addEventListener("change", syncConvLimits);
    syncConvLimits();
  }

  function updateConverter() {
    const out = document.getElementById("convResults");
    if (!out) return;
    const inp = document.getElementById("convValue");
    const raw = inp.value.trim();
    const unit = document.getElementById("convUnit").value;
    const lim = CONV_LIMITS[unit] || CONV_LIMITS.kg;
    if (raw === "") {
      inp.classList.remove("is-invalid"); inp.removeAttribute("aria-invalid"); inp.removeAttribute("aria-describedby");
      out.innerHTML = `<div class="chart-empty">${esc(tr("views2.tools.conv.empty"))}</div>`;
      return;
    }
    const val = Number(raw);
    if (!isFinite(val) || val < lim.min || val > lim.max) {
      inp.classList.add("is-invalid"); inp.setAttribute("aria-invalid", "true"); inp.setAttribute("aria-describedby", "convResults");
      out.innerHTML = `<div class="chart-empty">${esc(tr("views2.tools.conv.range", { min: fmtNumber(lim.min), max: fmtNumber(lim.max), unit }))}</div>`;
      return;
    }
    inp.classList.remove("is-invalid"); inp.removeAttribute("aria-invalid"); inp.removeAttribute("aria-describedby");
    const kg = unit === "kg" ? val : unit === "lb" ? val * KG_PER_LB : unit === "g" ? val / 1000 : val * G_PER_OZ / 1000;
    const rows = [
      ["views2.tools.conv.kilograms", kg, "kg"],
      ["views2.tools.conv.pounds", kg / KG_PER_LB, "lb"],
      ["views2.tools.conv.grams", kg * 1000, "g"],
      ["views2.tools.conv.ounces", kg * 1000 / G_PER_OZ, "oz"]
    ];
    out.innerHTML = rows.map(([nameKey, v2, u]) => `
      <div class="conv-row${u === unit ? " source" : ""}"><span>${esc(tr(nameKey))}</span><b>${fmtNumber(v2)} ${u}</b></div>`).join("");
  }

  function fmtNumber(n) {
    const i = I();
    if (i && typeof i.formatNumber === "function") {
      return i.formatNumber(n, { maximumFractionDigits: 2 });
    }
    const s = n.toFixed(2).replace(/\.?0+$/, "");
    return s === "" || s === "-" ? "0" : s;
  }

  /* ---------------- TDEE panel ---------------- */

  /**
   * Latest valid Weight record: finite, positive, convertible to the
   * preferred unit. Newest date wins, ties break by record id.
   */
  function latestValidWeight(wt) {
    let best = null;
    for (const r of Store().measurements) {
      if (!r || r.type !== "Weight" || typeof r.date !== "string") continue;
      const v = Number(r.value);
      if (!isFinite(v) || v <= 0) continue;
      if (St().convertTo(v, r.unit, wt) == null) continue;
      if (!best || r.date > best.date || (r.date === best.date && String(r.id) > String(best.id))) best = r;
    }
    return best;
  }

  function latestValidHeight() {
    let best = null;
    for (const r of Store().measurements) {
      if (!r || r.type !== "Height" || typeof r.date !== "string") continue;
      if (St().toCm(r.value, r.unit) == null) continue;
      if (!best || r.date > best.date || (r.date === best.date && String(r.id) > String(best.id))) best = r;
    }
    return best;
  }

  function daysAgo(iso) {
    const p = String(iso).split("-").map(Number);
    const then = new Date(p[0], p[1] - 1, p[2]).getTime();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.round((today - then) / 86400000);
  }

  /** First-run defaults from profile + measurements; manual edits only ever
   *  touch the draft — the stored profile and records are never written. */
  function makeTdeeDraft() {
    const s = Store().settings;
    const wt = s.weightUnit || "lb";
    const wRec = latestValidWeight(wt);
    const shown = wRec ? St().convertTo(Number(wRec.value), wRec.unit, wt) : null;
    const hUnit = s.heightUnit === "in" ? "in" : "cm";
    let height = "", heightUnit = hUnit, heightSource = "", heightDate = null;
    if (s.height != null && St().toCm(s.height, s.heightUnit || "cm") != null) {
      const c = St().convertTo(Number(s.height), s.heightUnit || "cm", hUnit);
      height = String(Math.round(c * 10) / 10);
      heightSource = "settings";
    } else {
      const hRec = latestValidHeight();
      if (hRec) {
        heightUnit = hRec.unit === "in" ? "in" : "cm";
        height = String(Math.round(St().convertTo(Number(hRec.value), hRec.unit, heightUnit) * 10) / 10);
        heightSource = "measurement";
        heightDate = hRec.date;
      }
    }
    const weight = shown != null ? String(Math.round(shown * 10) / 10) : "";
    const weightDate = wRec ? wRec.date : null;
    const age = s.age != null && s.age !== "" ? String(s.age) : "";
    const ageSource = age !== "" ? "settings" : "";
    return {
      weight, weightUnit: wt, weightDate,
      weightAuto: weight, weightDateAuto: weightDate, weightSource: weightDate ? "measurement" : "",
      height, heightUnit, heightSource, heightDate,
      heightAuto: height, heightSourceAuto: heightSource, heightDateAuto: heightDate,
      age, ageSource, ageAuto: age, ageSourceAuto: ageSource,
            sex: s.sex === "female" || s.sex === "male" ? s.sex : "",
      // Moderately Active is the default: the middle of the range, and the
      // user can still pick any other level. The multiplier only appears
      // next to the results — the selector shows days per week instead.
      activity: "moderately-active",
      pace: "gradual",
      custom: ""
    };
  }

  function tdeeDraft() {
    if (!drafts.tdee) drafts.tdee = makeTdeeDraft();
    return drafts.tdee;
  }

  /** Fold the live TDEE inputs back into the draft (called before rebuilds). */
  function readTdeeInputs() {
    if (!drafts.tdee || !document.getElementById("tdeeWeight")) return;
    const d = drafts.tdee;
    d.weight = val("tdeeWeight");
    d.weightUnit = val("tdeeWeightUnit") || d.weightUnit;
    d.weightDate = d.weight === d.weightAuto ? d.weightDateAuto : null;
    d.weightSource = d.weight === d.weightAuto ? (d.weightDateAuto ? "measurement" : "") : "manual";
    d.height = val("tdeeHeight");
    d.heightUnit = val("tdeeHeightUnit") || d.heightUnit;
    if (d.height === d.heightAuto) {
      d.heightSource = d.heightSourceAuto || "";
      d.heightDate = d.heightDateAuto || null;
    } else {
      d.heightSource = "manual";
      d.heightDate = null;
    }
    d.age = val("tdeeAge");
    d.ageSource = d.age === d.ageAuto ? (d.ageSourceAuto || "") : "manual";
    d.custom = val("tdeeCustom");
    d.activity = val("tdeeActivity") || "";
  }

  function tdeeWeightHint(d) {
    if (d.weightDate) return tr("views2.tools.tdee.fromWeight", { date: St().prettyDate(d.weightDate) });
    if (d.weightSource === "manual" && String(d.weight == null ? "" : d.weight).trim() !== "") return tr("views2.tools.tdee.manualEntry");
    return tr("views2.tools.tdee.noWeight");
  }
  function tdeeHeightHint(d) {
    if (d.heightSource === "settings") return tr("views2.tools.tdee.fromProfile");
    if (d.heightSource === "measurement" && d.heightDate) return tr("views2.tools.tdee.fromHeight", { date: St().prettyDate(d.heightDate) });
    if (d.heightSource === "manual" && String(d.height == null ? "" : d.height).trim() !== "") return tr("views2.tools.tdee.manualEntry");
    return tr("views2.tools.tdee.noHeight");
  }
  function tdeeAgeHint(d) {
    if (d.ageSource === "settings") return tr("views2.tools.tdee.fromProfile");
    if (d.ageSource === "manual" && String(d.age == null ? "" : d.age).trim() !== "") return tr("views2.tools.tdee.manualEntry");
    return tr("views2.tools.tdee.noAge");
  }

  function activityOptions(selected) {
    return TDEE().ACTIVITY_LEVELS.map((a) =>
      `<option value="${a.id}" ${a.id === selected ? "selected" : ""}>${a.label} · ${a.freq}</option>`).join("");
  }

  function tdeePanelHTML() {
    const d = tdeeDraft();
    const wLim = d.weightUnit === "lb" ? { min: 44.1, max: 1102.3 } : { min: 20, max: 500 };
    const hLim = d.heightUnit === "in" ? { min: 39.4, max: 98.4 } : { min: 100, max: 250 };
    const acts = TDEE().ACTIVITY_LEVELS;
    const act = acts.find((a) => a.id === d.activity);
    const weightSrc = tdeeWeightHint(d);
    const heightSrc = tdeeHeightHint(d);
    const ageSrc = tdeeAgeHint(d);
    return `
      <div class="card data-card">
        <h2>${esc(tr("views2.tools.tdee.title"))}</h2>
        <p class="desc">${esc(tr("views2.tools.tdee.desc"))}</p>
        <div class="form-grid" data-tour-target="tools-tdee">
          <div class="field">
            <label for="tdeeWeight">${esc(tr("views2.tools.field.weight"))}</label>
            <div class="input-with-unit">
              <input class="input" id="tdeeWeight" type="number" step="any" min="${wLim.min}" max="${wLim.max}" placeholder="${esc(tr("views2.tools.tdee.placeholderWeight"))}" value="${esc(d.weight)}">
              <select class="select" id="tdeeWeightUnit" aria-label="${esc(tr("views2.tools.unit.weight"))}">
                <option value="kg" ${d.weightUnit !== "lb" ? "selected" : ""}>kg</option>
                <option value="lb" ${d.weightUnit === "lb" ? "selected" : ""}>lb</option>
              </select>
            </div>
            <div class="field-hint" id="tdeeWeightHint">${esc(weightSrc)}</div>
            <div class="form-error" id="tdeeWeightErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <label for="tdeeHeight">${esc(tr("views2.tools.field.height"))}</label>
            <div class="input-with-unit">
              <input class="input" id="tdeeHeight" type="number" step="any" min="${hLim.min}" max="${hLim.max}" placeholder="${esc(tr("views2.tools.tdee.placeholderHeight"))}" value="${esc(d.height)}">
              <select class="select" id="tdeeHeightUnit" aria-label="${esc(tr("views2.tools.unit.height"))}">
                <option value="cm" ${d.heightUnit !== "in" ? "selected" : ""}>cm</option>
                <option value="in" ${d.heightUnit === "in" ? "selected" : ""}>in</option>
              </select>
            </div>
            <div class="field-hint" id="tdeeHeightHint">${esc(heightSrc)}</div>
            <div class="form-error" id="tdeeHeightErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <label for="tdeeAge">${esc(tr("views2.tools.field.age"))}</label>
            <input class="input" id="tdeeAge" type="number" step="1" min="10" max="120" placeholder="${esc(tr("views2.tools.tdee.placeholderAge"))}" value="${esc(d.age)}" style="max-width:140px">
            <div class="field-hint" id="tdeeAgeHint">${esc(ageSrc)}</div>
            <div class="form-error" id="tdeeAgeErr" role="alert" hidden></div>
          </div>
          <div class="field">
            <span class="bmi-sex-lbl" id="tdeeSexLbl">${esc(tr("views2.tools.tdee.sexLabel"))}</span>
            <div class="seg tdee-sex-seg" id="tdeeSexGroup" role="group" aria-labelledby="tdeeSexLbl">
              <button type="button" class="seg-btn ${d.sex === "male" ? "is-active" : ""}" data-tdee-sex="male" aria-pressed="${d.sex === "male"}">${esc(tr("views2.tools.common.male"))}</button>
              <button type="button" class="seg-btn ${d.sex === "female" ? "is-active" : ""}" data-tdee-sex="female" aria-pressed="${d.sex === "female"}">${esc(tr("views2.tools.common.female"))}</button>
            </div>
            <div class="form-error" id="tdeeSexErr" role="alert" hidden></div>
          </div>
        </div>
        <div class="field">
          <label for="tdeeActivity">${esc(tr("views2.tools.tdee.activityLevel"))}</label>
          <select class="select" id="tdeeActivity" aria-label="${esc(tr("views2.tools.tdee.activityLevel"))}">
            <option value="">${esc(tr("views2.tools.tdee.chooseActivity"))}</option>
            ${activityOptions(d.activity)}
          </select>
          <div class="field-hint" id="tdeeActivityDesc">${act ? esc(act.desc) : esc(tr("views2.tools.tdee.chooseActivityHint"))}</div>
          <div class="form-error" id="tdeeActivityErr" role="alert" hidden></div>
        </div>
        <div class="field">
          <span class="bmi-sex-lbl">${esc(tr("views2.tools.tdee.pace"))}</span>
          <div class="seg" role="group" aria-label="${esc(tr("views2.tools.tdee.pace"))}">
            <button type="button" class="seg-btn ${d.pace === "gradual" ? "is-active" : ""}" data-tdee-pace="gradual" aria-pressed="${d.pace === "gradual"}">${esc(tr("views2.tools.tdee.paceBtn.gradual"))}</button>
            <button type="button" class="seg-btn ${d.pace === "moderate" ? "is-active" : ""}" data-tdee-pace="moderate" aria-pressed="${d.pace === "moderate"}">${esc(tr("views2.tools.tdee.paceBtn.moderate"))}</button>
            <button type="button" class="seg-btn ${d.pace === "aggressive" ? "is-active" : ""}" data-tdee-pace="aggressive" aria-pressed="${d.pace === "aggressive"}">${esc(tr("views2.tools.tdee.paceBtn.aggressive"))}</button>
            <button type="button" class="seg-btn ${d.pace === "custom" ? "is-active" : ""}" data-tdee-pace="custom" aria-pressed="${d.pace === "custom"}">${esc(tr("views2.tools.tdee.paceBtn.custom"))}</button>
          </div>
        </div>
        <div class="field" id="tdeeCustomField" ${d.pace === "custom" ? "" : "hidden"}>
          <label for="tdeeCustom">${esc(tr("views2.tools.tdee.customLabel"))}</label>
          <input class="input" id="tdeeCustom" type="number" step="1" min="0" max="2000" placeholder="${esc(tr("views2.tools.tdee.placeholderCustom"))}" value="${esc(d.custom)}" style="max-width:160px">
          <div class="form-error" id="tdeeCustomErr" role="alert" hidden></div>
        </div>
        <div id="tdeeResults" aria-live="polite"></div>
        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn btn-ghost btn-sm" data-tdee-reset>${esc(tr("views2.tools.useProfileValues"))}</button>
        </div>
        <p class="bmi-note">${esc(tr("views2.tools.tdee.note"))}</p>
      </div>`;
  }

  function bindTdeePanel() {
    ["tdeeWeight", "tdeeWeightUnit", "tdeeHeight", "tdeeHeightUnit", "tdeeAge", "tdeeActivity", "tdeeCustom"].forEach((id) => {
      const n = document.getElementById(id);
      if (!n) return;
      n.addEventListener("input", updateTdee);
      n.addEventListener("change", updateTdee);
    });
    // Switching a unit converts the typed value so the measurement stays
    // physically the same (70 kg -> 154.3 lb), never reinterpreted.
    const syncTdeeLimits = () => {
      const wI = document.getElementById("tdeeWeight");
      const wU = document.getElementById("tdeeWeightUnit");
      const hI = document.getElementById("tdeeHeight");
      const hU = document.getElementById("tdeeHeightUnit");
      if (wI && wU) {
        const wl = wU.value === "lb" ? { min: 44.1, max: 1102.3 } : { min: 20, max: 500 };
        wI.min = String(wl.min); wI.max = String(wl.max);
      }
      if (hI && hU) {
        const hl = hU.value === "in" ? { min: 39.4, max: 98.4 } : { min: 100, max: 250 };
        hI.min = String(hl.min); hI.max = String(hl.max);
      }
    };
    const convUnit = (inputId, unitId, toOther) => {
      const u = document.getElementById(unitId);
      if (u) u.addEventListener("change", () => {
        const inp = document.getElementById(inputId);
        const v = parseFloat(inp.value);
        if (isFinite(v) && v > 0) inp.value = Math.round(toOther(v) * 10) / 10;
        syncTdeeLimits();
        updateTdee();
      });
    };
    syncTdeeLimits();
    convUnit("tdeeWeight", "tdeeWeightUnit", (v) => document.getElementById("tdeeWeightUnit").value === "lb" ? v / KG_PER_LB : v * KG_PER_LB);
    convUnit("tdeeHeight", "tdeeHeightUnit", (v) => document.getElementById("tdeeHeightUnit").value === "in" ? v / 2.54 : v * 2.54);
    document.querySelectorAll("[data-tdee-sex]").forEach((b) => {
      b.addEventListener("click", () => {
        tdeeDraft().sex = b.dataset.tdeeSex;
        document.querySelectorAll("[data-tdee-sex]").forEach((x) => {
          x.classList.toggle("is-active", x === b);
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        updateTdee();
      });
    });
    document.querySelectorAll("[data-tdee-pace]").forEach((b) => {
      b.addEventListener("click", () => {
        tdeeDraft().pace = b.dataset.tdeePace;
        document.querySelectorAll("[data-tdee-pace]").forEach((x) => {
          x.classList.toggle("is-active", x === b);
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        updateTdee();
      });
    });
    const reset = document.querySelector("[data-tdee-reset]");
    if (reset) reset.addEventListener("click", () => {
      drafts.tdee = makeTdeeDraft();
      paintTdeePanel();
    });
  }

  /** Redraw the TDEE results (and only the results) from the live inputs. */
  function updateTdee() {
    if (!document.getElementById("tdeeResults")) return;
    readTdeeInputs();
    const d = tdeeDraft();
    const wRaw = String(d.weight == null ? "" : d.weight).trim();
    const hRaw = String(d.height == null ? "" : d.height).trim();
    const wNum = wRaw === "" ? "" : Number(wRaw);
    const hNum = hRaw === "" ? "" : Number(hRaw);
    const res = TDEE().calculate({
      sex: d.sex,
      age: String(d.age == null ? "" : d.age).trim(),
      weightKg: wRaw === "" ? "" : (d.weightUnit === "lb" ? wNum * KG_PER_LB : wNum),
      heightCm: hRaw === "" ? "" : (d.heightUnit === "in" ? hNum * 2.54 : hNum),
      activityLevel: d.activity,
      goal: "maintain",
      pace: d.pace,
      customAdjustment: String(d.custom == null ? "" : d.custom).trim()
    });
    // One pace, three scenarios: the table always shows Maintain / Lose /
    // Gain for the selected pace, so no goal picker is needed.
    const customField = document.getElementById("tdeeCustomField");
    if (customField) customField.hidden = d.pace !== "custom";
    const actDesc = document.getElementById("tdeeActivityDesc");
    if (actDesc) {
      const act = TDEE().activityById(d.activity);
      actDesc.textContent = act ? act.desc : tr("views2.tools.tdee.chooseActivityHint");
    }
    const setHint = (id, text) => { const h = document.getElementById(id); if (h) h.textContent = text; };
    setHint("tdeeWeightHint", tdeeWeightHint(d));
    setHint("tdeeHeightHint", tdeeHeightHint(d));
    setHint("tdeeAgeHint", tdeeAgeHint(d));
    const setErr = (id, msg, controlId) => {
      const n = document.getElementById(id);
      if (n) {
        if (msg) { n.textContent = msg; n.hidden = false; }
        else { n.textContent = ""; n.hidden = true; }
      }
      const c = controlId ? document.getElementById(controlId) : null;
      if (c) {
        c.classList.toggle("is-invalid", !!msg);
        if (msg) { c.setAttribute("aria-invalid", "true"); c.setAttribute("aria-describedby", id); }
        else { c.removeAttribute("aria-invalid"); c.removeAttribute("aria-describedby"); }
      }
    };
    setErr("tdeeWeightErr", res.fieldErrors.weightKg, "tdeeWeight");
    setErr("tdeeHeightErr", res.fieldErrors.heightCm, "tdeeHeight");
    setErr("tdeeAgeErr", res.fieldErrors.age, "tdeeAge");
    setErr("tdeeSexErr", res.fieldErrors.sex, "tdeeSexGroup");
    setErr("tdeeActivityErr", res.fieldErrors.activityLevel, "tdeeActivity");
    setErr("tdeeCustomErr", res.fieldErrors.customAdjustment, "tdeeCustom");
    document.getElementById("tdeeResults").innerHTML = tdeeResultsHTML(res, d);
  }

  function tdeeResultsHTML(res, d) {
    if (!res.valid) {
      // Nothing filled in yet -> a neutral prompt, not a wall of errors.
      // One or two gaps -> the specific message helps more.
      const prompt = tr("views2.tools.tdee.fillFields");
      const missing = res.errors.length > 2 ? prompt : (res.errors[0] || prompt);
      return `<div class="chart-empty">${esc(missing)}</div>`;
    }
    const g = (v) => St().fmtNum(v);
    let html = "";
    // Stale saved weight: a warning, never a silent substitution.
    if (d.weightDate) {
      const age = daysAgo(d.weightDate);
      if (age > TDEE().STALE_WEIGHT_DAYS) {
        html += `<div class="sum-headline warn" style="margin-top:12px">⚠️ ${esc(tr("views2.tools.tdee.staleWeight", { count: TDEE().STALE_WEIGHT_DAYS, date: St().prettyDate(d.weightDate) }))}</div>`;
      }
    }
    if (res.under18) {
      html += `<div class="sum-headline warn" style="margin-top:12px">🔞 ${esc(res.warnings[0] ? res.warnings[0].message : "")}</div>
        <div class="bf-result" style="margin-top:10px">
          <div class="bmi-value"><b>${g(res.tdee)}</b><span>${esc(tr("views2.tools.tdee.estDailyBurn"))}</span></div>
          <div class="bmi-cat-wrap"><div class="bmi-cat neutral">${esc(tr("views2.tools.tdee.bmrLine", { bmr: g(res.bmr) }))}</div>
          <div class="bmi-desc">${esc(tr("views2.tools.tdee.activityLine", { activity: res.activity.label, multiplier: res.activity.multiplier }))}</div></div>
        </div>`;
      return html;
    }
    // Primary target.
    html += `
      <div class="bf-result" style="margin-top:12px">
        <div class="bmi-value"><b>${g(res.primaryTarget)}</b><span>${esc(tr("views2.tools.tdee.dailyTarget"))}</span></div>
        <div class="bmi-cat-wrap"><div class="bmi-cat ok">${esc(res.primaryLabel)}</div>
        <div class="bmi-desc">${esc(tr("views2.tools.tdee.breakdown", { bmr: g(res.bmr), tdee: g(res.tdee), activity: res.activity.label, multiplier: res.activity.multiplier }))}</div></div>
      </div>`;
    // Safety + study-range notes.
    res.warnings.forEach((w) => {
      if (w.code !== "under-18") html += `<div class="sum-headline warn" style="margin-top:10px">⚠️ ${esc(w.message)}</div>`;
    });
    if (res.ageNote) html += `<p class="bmi-note">${esc(res.ageNote)}</p>`;
    // The three scenarios for the selected pace — Maintain is the
    // reference row and stays highlighted; Lose/Gain follow the pace.
    const paceKey = res.pace === "moderate" ? "moderate" : res.pace === "aggressive" ? "aggressive" : res.pace === "custom" ? "custom" : "gradual";
    const paceName = tr("views2.tools.tdee.pace." + paceKey);
    const paceLower = tr("views2.tools.tdee.paceLower." + paceKey);
    const mag = res.pace === "moderate" ? 500 : res.pace === "aggressive" ? 1000 : res.pace === "custom" ? res.customAdjustment : 250;
    const rows = [
      [tr("views2.tools.tdee.result.maintain"), res.targets.maintain, true],
      [tr("views2.tools.tdee.result.lose", { pace: paceName, amount: g(mag) }), res.tdee - mag, false],
      [tr("views2.tools.tdee.result.gain", { pace: paceName, amount: g(mag) }), res.tdee + mag, false]
    ];
    // A deficit bigger than the whole TDEE is not a target — say so
    // instead of printing a zero or negative number. A target below
    // resting needs keeps its number but gets an explicit warning.
    if (rows[1][1] <= 0) {
      html += `<div class="sum-headline warn" style="margin-top:10px">⚠️ ${esc(tr("views2.tools.tdee.deficitTooBig", { pace: paceLower }))}</div>`;
      rows[1] = [rows[1][0], null, false];
    } else if (rows[1][1] < res.bmr) {
      html += `<div class="sum-headline warn" style="margin-top:10px">⚠️ ${esc(tr("views2.tools.tdee.belowResting", { pace: paceLower, bmr: g(res.bmr) }))}</div>`;
    }
    html += `<div class="conv-results" style="margin-top:10px">${rows.map(([name, v, isSel]) =>
      `<div class="conv-row${isSel ? " source" : ""}"><span>${esc(name)}</span><b>${v == null ? "—" : g(v) + " kcal"}</b></div>`).join("")}</div>`;
    // Transparent math behind a dropdown.
    const e = res.explain;
    const constTerm = e.sex === "male" ? "+ 5" : "− 161";
    html += `
      <details class="progress-more">
        <summary>${esc(tr("views2.tools.tdee.howCalculated"))}</summary>
        <dl>
          <div><dt>${esc(tr("views2.tools.tdee.formula.bmrDt"))}</dt><dd>${tr("views2.tools.tdee.formula.bmrDd", { weight: g(e.weightKg), height: g(e.heightCm), age: e.age, constTerm, bmr: g(e.bmrExact) })}</dd></div>
          <div><dt>${esc(tr("views2.tools.tdee.formula.activityDt"))}</dt><dd>${esc(res.activity.label)} · <b>${res.activity.multiplier}×</b></dd></div>
          <div><dt>${esc(tr("views2.tools.tdee.formula.tdeeDt"))}</dt><dd>${tr("views2.tools.tdee.formula.tdeeDd", { tdee: g(res.tdee) })}</dd></div>
          <div><dt>${esc(tr("views2.tools.tdee.formula.targetsDt"))}</dt><dd>${esc(tr("views2.tools.tdee.formula.targetsDd"))}</dd></div>
        </dl>
      </details>`;
    return html;
  }

  /** Rebuild only the TDEE panel (used by the reset button — no stashing). */
  function paintTdeePanel() {
    const host = document.getElementById("toolsPanel-tdee");
    if (!host) return;
    host.innerHTML = tdeePanelHTML();
    bindTdeePanel();
    updateTdee();
  }

  /* ---------------- tab shell ---------------- */

  /* Keep the active tab visible in the single-row phone tab strip. */
  function revealToolsTab() {
    const row = document.querySelector("#toolsBody .tools-tabs");
    if (!row) return;
    const active = row.querySelector(".chip.is-active");
    if (!active || row.scrollWidth <= row.clientWidth + 1) return;
    const ar = active.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const target = row.scrollLeft + (ar.left - rr.left) - (row.clientWidth - ar.width) / 2;
    row.scrollLeft = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, target));
  }

  function renderTools() {
    stashTools();
    const profileId = Store().activeProfileId || "";
    // A different active profile never inherits another profile's unsent
    // calculator drafts; clear every panel including the converter.
    const profileChanged = draftProfile !== null && draftProfile !== profileId;
    // External sources changed (Settings edit, new records) -> the drafts
    // derived from the old sources are stale; rebuild from fresh defaults.
    const src = draftSources();
    if (profileChanged) {
      drafts.bmi = null;
      drafts.conv = null;
      drafts.tdee = null;
    } else if (draftSrc !== null && draftSrc !== src) {
      drafts.bmi = null;
      drafts.tdee = null;
    }
    draftProfile = profileId;
    draftSrc = src;
    state.toolsTab = curTab();
    const tab = state.toolsTab;
    document.getElementById("toolsBody").innerHTML = `
      <div class="chip-row tools-tabs" role="tablist" aria-label="${esc(tr("views2.tools.tabsAria"))}">
        ${TOOLS_TABS.map(([id, labelKey]) => `<button type="button" class="chip ${tab === id ? "is-active" : ""}" role="tab" id="toolsTab-${id}" aria-selected="${tab === id}" tabindex="${tab === id ? "0" : "-1"}" aria-controls="toolsPanel-${id}" data-tools-tab="${id}">${esc(tr(labelKey))}</button>`).join("")}
      </div>
      <section id="toolsPanel-bmi" role="tabpanel" aria-labelledby="toolsTab-bmi" tabindex="${tab === "bmi" ? "0" : "-1"}" ${tab === "bmi" ? "" : "hidden"}>${bmiPanelHTML()}</section>
      <section id="toolsPanel-tdee" role="tabpanel" aria-labelledby="toolsTab-tdee" tabindex="${tab === "tdee" ? "0" : "-1"}" ${tab === "tdee" ? "" : "hidden"}>${tdeePanelHTML()}</section>
      <section id="toolsPanel-conv" role="tabpanel" aria-labelledby="toolsTab-conv" tabindex="${tab === "conv" ? "0" : "-1"}" ${tab === "conv" ? "" : "hidden"}>${convPanelHTML()}</section>`;
    revealToolsTab();
    document.querySelectorAll("[data-tools-tab]").forEach((b) => {
      b.addEventListener("click", () => {
        stashTools();
        state.toolsTab = b.dataset.toolsTab;
        document.querySelectorAll("[data-tools-tab]").forEach((x) => {
          const on = x === b;
          x.classList.toggle("is-active", on);
          x.setAttribute("aria-selected", on ? "true" : "false");
          x.tabIndex = on ? 0 : -1;
        });
        TOOLS_TABS.forEach(([id]) => {
          const panel = document.getElementById("toolsPanel-" + id);
          const on = id === state.toolsTab;
          panel.hidden = !on;
          panel.tabIndex = on ? 0 : -1;
        });
        revealToolsTab();
      });
    });
    // Arrow keys move between tabs like a native tablist; Home/End jump to ends.
    const list = document.querySelector('[role="tablist"]');
    if (list) list.addEventListener("keydown", (e) => {
      const ids = TOOLS_TABS.map(([id]) => id);
      let i = ids.indexOf(state.toolsTab);
      if (e.key === "ArrowRight") i = (i + 1) % ids.length;
      else if (e.key === "ArrowLeft") i = (i - 1 + ids.length) % ids.length;
      else if (e.key === "Home") i = 0;
      else if (e.key === "End") i = ids.length - 1;
      else return;
      const next = document.querySelector(`[data-tools-tab="${ids[i]}"]`);
      if (next) { next.focus(); next.click(); }
      e.preventDefault();
    });
    bindBmiPanel();
    bindTdeePanel();
    bindConvPanel();
    updateBMI();
    updateTdee();
    updateConverter();
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderTools, closeInfoPopover, openInfoPop, bindCompInfoButtons
  });
})(window.Focus);
