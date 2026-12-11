/* =========================================================================
 * Focus.UI — rendering layer
 * -------------------------------------------------------------------------
 * Every renderer reads the current data + selected year and repaints its
 * view container. Forms, dialogs and toasts are built here; event wiring
 * lives in app.js through data-action attributes.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const C = () => Focus.Charts;
  // Shared foundation lives in ui/core.js; alias it here so the code below
  // keeps reading like one closure. Cross-view calls use Focus.UI.* instead.
  const UI = () => Focus.UI;
  const state = Focus.UI.state;
  const markDashEnter = Focus.UI.markDashEnter;
  const esc = Focus.UI.esc;
  const el = Focus.UI.el;
  const ICONS = Focus.UI.ICONS;
  const icon = Focus.UI.icon;
  const TYPE_STYLES = Focus.UI.TYPE_STYLES;
  const typeStyle = Focus.UI.typeStyle;
  const fmtTypePct = Focus.UI.fmtTypePct;
  const splitTypes = Focus.UI.splitTypes;
  const existingTypes = Focus.UI.existingTypes;
  const existingMeasTypes = Focus.UI.existingMeasTypes;
  // Owned by ui/shared/forms.js (loaded earlier): views here keep using them.
  const typePickerHTML = Focus.UI.typePickerHTML;
  const typeBadgesHTML = Focus.UI.typeBadgesHTML;
  const readWorkoutForm = Focus.UI.readWorkoutForm;
  const unitDefault = Focus.UI.unitDefault;
  const unitOptsHTML = Focus.UI.unitOptsHTML;
  const measurementTypes = Focus.UI.measurementTypes;
  // Owned by ui/shared/dialogs.js (loaded earlier): modal, toast, confirm, banner.
  const openModal = Focus.UI.openModal;
  const closeModal = Focus.UI.closeModal;
  const toast = Focus.UI.toast;
  const confirmDialog = Focus.UI.confirmDialog;
  const showBackupBanner = Focus.UI.showBackupBanner;
  const hideBackupBanner = Focus.UI.hideBackupBanner;
  // Owned by ui/views/calendar.js (loaded earlier): analytics reuses the heatmap.
  // Owned by ui/views/tools.js (loaded earlier): settings reuses the popover.
  const openInfoPop = Focus.UI.openInfoPop;
  const bindCompInfoButtons = Focus.UI.bindCompInfoButtons;
  const yearHeatGrid = Focus.UI.yearHeatGrid;
  const COLOR_THEMES = Focus.UI.COLOR_THEMES;
  const currentCtheme = Focus.UI.currentCtheme;

  /* Moved to ui/core.js: TYPE_STYLES, PALETTE, typeStyle, fmtTypePct,
   * splitTypes, existingTypes, MEAS_CHIP_ORDER, existingMeasTypes. */

  /* Moved to ui/core.js: esc, el, ICONS, icon. */

  /* Moved to ui/shared/dialogs.js: modal, toast, confirm, backup banner. */

  /* Moved to ui/shared/forms.js: workout + measurement forms. */
  /* Moved to ui/views/dashboard.js: dashboard view. */

  /* Moved to ui/views/calendar.js: calendar view. */
  /* Moved to ui/views/tools.js: tools view + info popovers. */

  /* Moved to ui/views/settings.js: settings view. */

  /* Moved to ui/views/progress.js: body progress view. */

  /* =====================================================================
   * ANALYTICS
   * =================================================================== */

  function renderAnalytics() {
    const all = Store().workouts;
    const curYear = new Date().getFullYear();
    // The comparison only offers years with actual workout data (never future or
    // empty years) and only appears once a second comparable year exists.
    const cmpYears = St().workoutYears(all);
    const hasCmp = cmpYears.length >= 2;
    if (hasCmp) {
      // Default comparison: the current year vs the previous year (when present),
      // otherwise the two most recent years with data.
      if (state.anaA == null || !cmpYears.includes(state.anaA)) state.anaA = cmpYears.includes(curYear) ? curYear : cmpYears[0];
      if (state.anaB == null || state.anaB === state.anaA || !cmpYears.includes(state.anaB)) {
        state.anaB = cmpYears.includes(curYear - 1) && curYear - 1 !== state.anaA ? curYear - 1 : cmpYears.find((y) => y !== state.anaA) || state.anaA;
      }
    }
    const a = state.anaA, b = state.anaB;
    const year = Focus.App.year();
    const ms = St().monthlyStats(all, year);
    const cmp = hasCmp ? St().compareYears(all, a, b) : null;

    document.getElementById("analyticsCompare").innerHTML = hasCmp ? `
      <span class="lbl">Compare</span>
      <select class="select" id="anaA" aria-label="Year A">
        ${cmpYears.map((y) => `<option value="${y}" ${y === a ? "selected" : ""}>${y}</option>`).join("")}
      </select>
      <span style="color:var(--text-faint)">vs</span>
      <select class="select" id="anaB" aria-label="Year B">
        ${cmpYears.map((y) => `<option value="${y}" ${y === b ? "selected" : ""}>${y}</option>`).join("")}
      </select>
      <span style="color:var(--text-dim);font-size:13px">
        ${a}: <strong>${cmp.totals.workouts.a}</strong> workouts · <strong>${St().fmtNum(cmp.totals.calories.a)}</strong> kcal
        &nbsp;·&nbsp; ${b}: <strong>${cmp.totals.workouts.b}</strong> workouts · <strong>${St().fmtNum(cmp.totals.calories.b)}</strong> kcal
      </span>` : "";

    const wrap = document.getElementById("analyticsCharts");
    const colorA = "var(--accent)", colorB = "var(--success)";
    // Future months of the current year are dimmed so charts don't end in a
    // wall of empty space — the eye reads only the months that have elapsed.
    // (null means "no dimming" — an empty array would dim everything.)
    const curYearNow = year === curYear;
    const hl = curYearNow ? ms.map((m, i) => i).filter((i) => i >= new Date().getMonth() + 1) : null;
    const tb = St().typeBreakdown(all, year);
    // Distinct workouts in the year — NOT the sum of breakdown counts, which
    // counts each type tag (a "Back, Biceps" workout counts twice).
    const tbWorkouts = all.filter((w) => St().yearOf(w.date) === year).length;

    // Daily-goal hit rate — calorie and time goals counted independently, as
    // a share of the year's workout days.
    const gA = Store().settings.goals || {};
    const gsA = St().dailyGoalStatus(all, gA);
    const yearDays = new Set(all.filter((w) => St().yearOf(w.date) === year).map((w) => w.date));
    let calHitsY = 0, durHitsY = 0;
    yearDays.forEach((iso) => {
      const s = gsA.get(iso);
      if (!s) return;
      if (s.calHit) calHitsY++;
      if (s.timeHit) durHitsY++;
    });
    const hitRow = (icon, label, hits, color, denominator) => {
      const total = denominator == null ? yearDays.size : denominator;
      const pct = total ? Math.round((hits / total) * 100) : null;
      return `<div class="type-bar-row">
        <div class="tbr-head"><span>${icon} ${label}</span><span class="tbr-meta"><b class="pct" style="color:${color}">${pct == null ? "—" : pct + "%"}</b><span class="cnt">· ${hits} / ${total} ${denominator == null ? "workout days" : "logged days"}</span></span></div>
        <div class="tbr-track"><span style="width:${pct == null ? 0 : Math.max(pct, 2.5)}%;background:${color}"></span></div>
      </div>`;
    };
    const goalRows = [];
    if (gA.calPerDay != null) goalRows.push(hitRow("🔥", "Calorie goal", calHitsY, "var(--warn)"));
    if (gA.durPerDay != null) goalRows.push(hitRow("⏱️", "Duration goal", durHitsY, "var(--info)"));
    const goalCardHTML = goalRows.length
      ? `<div class="card">
          <div class="card-title"><h3>Daily goals · hit rate</h3><span class="sub">${yearDays.size} workout day${yearDays.size === 1 ? "" : "s"}</span></div>
          <div class="goal-hits">${goalRows.join("")}</div>
        </div>`
      : "";

    wrap.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-title"><h3>Workouts per month · ${year}</h3><span class="sub">frequency</span></div>
          <div class="chart-wrap" id="acMonthly"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>Calories per month · ${year}</h3><span class="sub">kcal</span></div>
          <div class="chart-wrap" id="acCalories"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>Workout duration · ${year}</h3><span class="sub">minutes</span></div>
          <div class="chart-wrap" id="acDuration"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>Average calories / workout · ${year}</h3><span class="sub">intensity trend</span></div>
          <div class="chart-wrap" id="acAvgCal"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>Workouts by day of week · ${year}</h3><span class="sub"><span class="type-hint" title="Bar colors match the Workout types card below">ℹ️</span></span></div>
          <div class="chart-wrap" id="acDayOfWeek"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>Average workout duration · ${year}</h3><span class="sub">minutes per session</span></div>
          <div class="chart-wrap" id="acAvgDur"></div>
        </div>
      </div>

      <div class="grid-2" style="margin-top:16px">
        <div class="card"${goalRows.length ? "" : ` style="grid-column:1 / -1"`}>
          <div class="card-title"><h3>Workout types · ${year}</h3><span class="sub">${tbWorkouts} workouts</span></div>
          <div id="acTypeBars"></div>
        </div>
        ${goalCardHTML}
      </div>


      ${hasCmp ? `
      <div class="grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-title"><h3>${a} vs ${b} · monthly workouts</h3><span class="sub">${St().fmtNum(cmp.totals.workouts.a)} vs ${St().fmtNum(cmp.totals.workouts.b)} (${St().fmtDelta(cmp.totals.workouts.diff)})</span></div>
          <div class="chart-wrap" id="acCompareWk"></div>
        </div>
        <div class="card">
          <div class="card-title"><h3>${a} vs ${b} · cumulative workouts</h3><span class="sub">${St().fmtNum(cmp.totals.workouts.a)} vs ${St().fmtNum(cmp.totals.workouts.b)} (${St().fmtDelta(cmp.totals.workouts.diff)})</span></div>
          <div class="chart-wrap" id="acCompareCum"></div>
        </div>
      </div>` : ""}
    `;

    const labels = ms.map((m) => m.label);
    C().barChart(document.getElementById("acMonthly"), labels, [{ name: "Workouts", values: ms.map((m) => m.workouts) }], { height: 180, valueFmt: (v) => v + " workouts", highlight: hl });
    C().barChart(document.getElementById("acCalories"), labels, [{ name: "kcal", values: ms.map((m) => m.calories), color: "var(--success)" }], { height: 180, valueFmt: (v) => St().fmtNum(v) + " kcal", highlight: hl });
    C().barChart(document.getElementById("acDuration"), labels, [{ name: "min", values: ms.map((m) => m.duration), color: "var(--info)" }], { height: 180, valueFmt: (v) => St().fmtDuration(v) });
    C().lineChart(document.getElementById("acAvgCal"), labels, [{ name: "kcal / workout", values: ms.map((m) => (m.avgCal ? Math.round(m.avgCal) : null)), color: "var(--warn)" }], { height: 180, valueFmt: (v) => St().fmtNum(v) + " kcal" });

    // workout types — clean horizontal bars instead of the donut
    document.getElementById("acTypeBars").innerHTML = tb.length
      ? tb.map((t) => {
        const st = typeStyle(t.type);
        const pctLabel = fmtTypePct(t.pct, t.count);
        return `<div class="type-bar-row">
          <div class="tbr-head"><span>${st.emoji} ${esc(t.type)}</span><span class="tbr-meta"><span class="cnt">${t.count} ·</span><b class="pct">${pctLabel}</b></span></div>
          <div class="tbr-track"><span style="width:${Math.max(t.pct, 2.5)}%;background:${st.color}"></span></div>
        </div>`;
      }).join("")
      : `<div class="chart-empty">No workouts in ${year}.</div>`;

    // workouts by day of week (session counts, in the configured week order)
    // workouts by day of week — stacked bars: the year's top 4 types per
    // weekday (type colors match the Workout types card) plus an "Other"
    // remainder, with the day total on top. Mentions count like the types
    // card, so a "Back, Biceps" session counts once for each type.
    const dws = St().weekdayTypeStacks(all, year, Store().settings.weekStartsOn, 4);
    const dowEl = document.getElementById("acDayOfWeek");
    if (!all.some((w) => St().yearOf(w.date) === year)) {
      dowEl.innerHTML = `<div class="chart-empty">No workouts in ${year}.</div>`;
    } else {
      const stackSeries = dws.series.map((s) => ({ ...s, style: typeStyle(s.type) }));
      dowEl.innerHTML = `<div id="acDayOfWeekChart"></div>`;
      C().barChart(document.getElementById("acDayOfWeekChart"), dws.days, stackSeries.map((s) => ({
        name: s.type, values: s.counts, color: s.style.color
      })), { height: 250, stacked: true, stackTotals: true, valueFmt: (v) => v + (v === 1 ? " workout" : " workouts") });
    }

    // average session duration (valid recorded durations only — months without
    // any read as gaps, never as zero; an empty year gets an empty state)
    const ad = St().monthlyAvgDuration(all, year);
    const avgDurEl = document.getElementById("acAvgDur");
    if (ad.every((m) => m.avg == null)) {
      avgDurEl.innerHTML = `<div class="chart-empty">${all.some((w) => St().yearOf(w.date) === year) ? `No recorded durations in ${year}.` : `No workouts in ${year}.`}</div>`;
    } else {
      C().lollipopChart(avgDurEl, labels, [{
        name: "Avg minutes", values: ad.map((m) => m.avg), color: "var(--info)"
      }], {
        height: 180,
        valueFmt: (v) => Math.round(v) + " min",
        tipFmt: (i, label, v, fmt) => {
          const m = ad[i];
          const plural = m.count === 1 ? "duration" : "durations";
          return `<div class="row"><span class="sw" style="background:var(--info)"></span>Avg minutes: <strong>${fmt(v)}</strong></div>` +
            `<div class="row tip-sub">Based on ${m.count} recorded ${plural}</div>`;
        }
      });
    }

    // comparison (only rendered when both years actually have workouts)
    if (hasCmp) {
      C().barChart(document.getElementById("acCompareWk"), cmp.months.map((m) => m.label), [
        { name: String(a), values: cmp.months.map((m) => m.a.workouts) },
        { name: String(b), values: cmp.months.map((m) => m.b.workouts), color: colorB }
      ], { height: 200, valueFmt: (v) => v + " workouts" });
      C().lineChart(document.getElementById("acCompareCum"), cmp.months.map((m) => m.label), [
        { name: String(a) + " workouts", values: cmp.months.map((m) => m.cumA.workouts) },
        { name: String(b) + " workouts", values: cmp.months.map((m) => m.cumB.workouts), color: colorB }
      ], { height: 200, area: false, valueFmt: (v) => v + " workouts" });
    }
  }

  function cssColor(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#6366f1";
  }

  /* =====================================================================
   * DATA
   * =================================================================== */

  function renderData() {
    const all = Store().workouts;
    const meas = Store().measurements;
    const history = St().workoutHistoryStats(all);
    const days = history.workoutDays;
    const years = new Set(all.map((w) => w.date.slice(0, 4)));
    meas.forEach((m) => years.add(m.date.slice(0, 4)));
    const set = Store().settings;
    const sortedYears = [...years].sort();
    const curYear = set.selectedYear && years.has(set.selectedYear)
      ? set.selectedYear
      : (sortedYears.length ? sortedYears[sortedYears.length - 1] : new Date().getFullYear());
    const dataSize = Math.max(1, Math.round(JSON.stringify(Store().exportBackup()).length / 1024));
    const lastAct = Math.max(0, ...all.concat(meas).map((r) => new Date(r.updatedAt || 0).getTime()));
    const pretty = (iso) => (iso ? St().prettyDate(iso.slice(0, 10)) : "Never");

    document.getElementById("dataBody").innerHTML = `
      <div class="data-grid">
        <div class="card data-card">
          <div class="data-card-head">${icon("activity")}<div><h3>Your Data</h3><p class="desc">Workout days and elapsed rest days, from ${history.startDate ? St().prettyDate(history.startDate) + " through " + St().prettyDate(history.endDate) : "your workout history"}.</p></div></div>
          <div class="data-stats">
            <div class="s"><b>${St().fmtNum(days)}</b><span>Workout days</span></div>
            <div class="s"><b>${St().fmtNum(history.restDays)}</b><span>Resting days</span></div>
            <div class="s"><b>${St().fmtNum(meas.length)}</b><span>Measurements</span></div>
            <div class="s"><b>${curYear}</b><span>${curYear === new Date().getFullYear() ? "Current year" : "Year in focus"}</span></div>
          </div>
          <p class="data-foot">Last updated <b>${lastAct ? St().prettyDate(new Date(lastAct).toISOString().slice(0, 10)) : "never"}</b></p>
        </div>

        <div class="card data-card">
          <div class="data-card-head">${icon("clock")}<div><h3>Backup Status</h3><p class="desc">When your data last moved in or out.</p></div></div>
          <div class="data-status">
            <div class="st"><b>${esc(pretty(set.lastBackupAt))}</b><span>Last JSON backup</span></div>
            <div class="st"><b>${esc(pretty(set.lastImportAt))}</b><span>Last import</span></div>
            <div class="st"><b>${St().fmtNum(all.length + meas.length)}</b><span>Records stored</span></div>
            <div class="st"><b>${dataSize} KB</b><span>Data size</span></div>
          </div>
        </div>
      </div>

      <div class="card data-card">          <div class="data-card-head">${icon("download")}<div><h3>Export</h3><p class="desc">The JSON backup is the complete backup — it restores everything. Excel and PDF are handy copies.</p></div></div>
        <div class="export-btns">
          <button class="btn btn-primary" data-action="export-backup">${ICONS.database} JSON Backup</button>
          <button class="btn" data-action="export-excel">${ICONS.download} Excel Workbook</button>
          <button class="btn" data-action="export-pdf">${ICONS.download} PDF Report</button>
        </div>
        <div class="export-sub">
          <span>Simple data files</span>
          <button class="btn btn-sm btn-ghost" data-action="export-csv">Workouts CSV</button>
          <button class="btn btn-sm btn-ghost" data-action="export-csv-meas">Measurements CSV</button>
        </div>
      </div>

      <div class="card data-card">
        <div class="data-card-head">${icon("upload")}<div><h3>Import</h3><p class="desc">Bring data back in. Imports add and update records — your local data is never deleted.</p></div></div>
        <div class="import-grid">
          <div class="import-drop" id="dropJson" tabindex="0" role="button" aria-label="Import JSON backup">
            ${ICONS.database}
            <b>Restore JSON backup</b>
            <span>A .json backup file saved from this app</span>
          </div>
          <div class="import-drop" id="dropExcel" tabindex="0" role="button" aria-label="Import Excel file">
            ${ICONS.upload}
            <b>Import Excel (.xlsx)</b>
            <span>Workbooks exported by this app, or edited copies</span>
          </div>
        </div>
        <input type="file" id="fileExcel" accept=".xlsx,.xls" hidden>
        <input type="file" id="fileJson" accept=".json,application/json" hidden>
      </div>

      <div class="card data-card safety">
        <div class="data-card-head">${icon("check")}<div><h3>Data Safety</h3><p class="desc">Private by design — your data never leaves this device.</p></div></div>
        <p class="desc">Your data is stored locally in this browser. Export a backup regularly if you want to move your data to another computer or protect it from browser data loss.</p>
      </div>

      <div class="card data-card advanced">
        <div class="data-card-head">${icon("eye")}<div><h3>Advanced</h3><p class="desc">Tools most people won't need.</p></div></div>
        <div class="adv-row">
          <div><b>Restore built-in historical data</b><p class="desc">Re-import the records that shipped with the app. Identical records are skipped.</p></div>
          <button class="btn btn-sm btn-ghost" data-action="restore-seed">Restore</button>
        </div>
        <div class="adv-row danger">
          <div><b>Delete all local data</b><p class="desc">Permanently erases everything stored in this browser. Export a backup first.</p></div>
          <button class="btn btn-sm btn-danger" data-action="reset-all">${ICONS.trash} Delete all</button>
        </div>
      </div>`;

    wireDrop(document.getElementById("dropExcel"), document.getElementById("fileExcel"), (file) => {
      file.arrayBuffer().then((buf) => {
        try {
          const parsed = Focus.Excel.parseWorkbook(buf);
          if (!parsed.workouts.length && !parsed.measurements.length) {
            toast(parsed.errors.length ? "This file was recognized but every row was invalid: " + parsed.errors[0] : "No recognizable workout or measurement rows found in this file.", "error", 5500);
            return;
          }
          showImportPreview(parsed.workouts, parsed.measurements, parsed.errors, parsed);
        } catch (e) {
          toast(e.message || "Could not read this Excel file.", "error", 5000);
        }
      });
    });
    wireDrop(document.getElementById("dropJson"), document.getElementById("fileJson"), (file) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          if (!obj || (obj.app !== "focus" && obj.app !== "pulse") || !Array.isArray(obj.workouts) || !Array.isArray(obj.measurements)) {
            toast("This file is not a valid Focus backup.", "error", 5000);
            return;
          }
          showImportPreview(obj.workouts, obj.measurements, [], { source: "json", meta: {}, backupData: obj });
        } catch (e) {
          toast("Invalid JSON: " + e.message, "error", 5000);
        }
      };
      reader.readAsText(file, "utf-8");
    });
  }

  /** Modal asking which year(s) to include in the PDF report. */
  function showPdfModal() {
    const years = St().availableYears(Store().workouts, Store().measurements).slice().sort().reverse();
    if (!years.length) { toast("No data to report yet.", "warn"); return; }
    const cur = Store().settings.selectedYear && years.includes(Store().settings.selectedYear) ? Store().settings.selectedYear : years[0];
    const rebuildCompare = (m, chosen) => {
      const others = years.filter((y) => y !== chosen);
      const sel = m.querySelector("#pdfCompare");
      const prev = Number(sel.value);
      sel.innerHTML = `<option value="">No comparison</option>` + others.map((y) => `<option value="${y}" ${y === prev ? "selected" : ""}>${y}</option>`).join("");
    };
    openModal(`
      <h2>Export PDF report</h2>
      <p class="modal-sub">A clean, printable annual report — generated locally on this device.</p>
      <div class="pdf-opts">
        <label>Report year
          <select id="pdfYear">${years.map((y) => `<option value="${y}" ${y === cur ? "selected" : ""}>${y}</option>`).join("")}</select>
        </label>
        <label>Compare with
          <select id="pdfCompare">
            <option value="">No comparison</option>
            ${years.filter((y) => y !== cur).map((y) => `<option value="${y}">${y}</option>`).join("")}
          </select>
        </label>
      </div>
      <p class="modal-sub" style="color:var(--text-faint)">The comparison section only appears when that year has data.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" data-action="export-pdf-confirm">${ICONS.download} Export PDF</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#pdfYear").addEventListener("change", (e) => rebuildCompare(m, Number(e.target.value)));
      }
    });
  }

  function wireDrop(zone, input, onFile) {
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("change", () => { if (input.files[0]) onFile(input.files[0]); input.value = ""; });
    ["dragover", "dragenter"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("drag"); }));
    zone.addEventListener("drop", (e) => {
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) onFile(f);
    });
  }

  /**
   * Show the import preview modal with counts and a sample table.
   * Rows are run through Focus.Store.planImport so the preview matches
   * exactly what the import will do (added / updated / skipped / invalid).
   */
  function showImportPreview(workoutRows, measurementRows, errors = [], extra = {}) {
    const N = Focus.Store;
    const plan = N.planImport(workoutRows, measurementRows);
    const t = plan.totals;
    if (!t.added && !t.updated && !t.invalid) { toast("Nothing to import — all records already exist unchanged.", "warn"); return; }

    const pW = plan.workouts, pM = plan.measurements;
    const srcLabel = extra.source === "appdata"
      ? "Detected: Focus workbook export — records restore exactly from the internal _AppData sheet."
      : extra.source === "json"
        ? "Detected: Focus JSON backup — full-fidelity restore."
        : "Detected: Workouts & Measurements sheets — records are matched by content (add, update, never delete).";

    const sample = [
      ...pW.added.slice(0, 5).map((r) => ({ ...r, kind: "workout", state: "new" })),
      ...pM.added.slice(0, 5).map((r) => ({ ...r, kind: "measurement", state: "new" })),
      ...pW.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "workout", state: "update" })),
      ...pM.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "measurement", state: "update" }))
    ].slice(0, 12);

    openModal(`
      <h2>Import preview</h2>
      <p class="modal-sub">${esc(srcLabel)}</p>
      <p class="modal-sub" style="color:var(--text-faint);margin-top:2px">Nothing is changed until you confirm.</p>
      <div class="imp-kind">
        <div class="ik"><span>Workouts</span><b class="add">+${pW.added.length}</b><b class="upd">↻${pW.updated.length}</b><b class="same">=${pW.skipped}</b><b class="bad">⚠${pW.invalid}</b></div>
        <div class="ik"><span>Measurements</span><b class="add">+${pM.added.length}</b><b class="upd">↻${pM.updated.length}</b><b class="same">=${pM.skipped}</b><b class="bad">⚠${pM.invalid}</b></div>
      </div>
      ${errors.length ? `
        <div class="imp-errors">
          <b>⚠ ${errors.length} row${errors.length === 1 ? "" : "s"} could not be imported</b>
          <ul>${errors.slice(0, 6).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
          ${errors.length > 6 ? `<span>+ ${errors.length - 6} more</span>` : ""}
        </div>` : ""}
      ${sample.length ? `
        <div class="preview-scroll">
          <table class="data-table">
            <thead><tr><th></th><th>Type</th><th>Date</th><th>Detail</th></tr></thead>
            <tbody>${sample.map((r) => `
              <tr>
                <td>${r.state === "update" ? "↻" : "+"}</td>
                <td>${r.kind === "workout" ? "🏋️ Workout" : "📏 " + esc(r.type)}</td>
                <td>${r.date}</td>
                <td>${r.kind === "workout" ? esc(r.type) + (r.calories != null ? " · " + r.calories + " kcal" : "") : esc(r.value) + " " + esc(r.unit || "")}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="modal-sub">(Nothing to preview)</p>`}
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="confirmImport">Import ${t.added + t.updated} record${t.added + t.updated === 1 ? "" : "s"}</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#confirmImport").addEventListener("click", async () => {
          closeModal();
          try {
            const res = extra.source === "json" && extra.backupData
              ? await N.importBackup(extra.backupData)
              : await N.importRecords(workoutRows, measurementRows);
            await N.setSetting("lastImportAt", new Date().toISOString());
            Focus.UI.renderData();
            const bits = [];
            if (res.added) bits.push(res.added + " added");
            if (res.updated) bits.push(res.updated + " updated");
            if (res.invalid) bits.push(res.invalid + " invalid");
            toast("Import complete — " + (bits.join(", ") || "nothing to do") + ". Your dashboard has been updated.", "success", 5500);
          } catch (e) {
            toast("Import failed: " + e.message, "error", 5000);
          }
        });
      }
    });
  }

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
    if (input.style.width) { // e.g. the age field has an inline width — keep it on the wrapper
      wrap.style.width = input.style.width;
      input.style.width = "";
    }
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

  /* ---------------- public ---------------- */

  window.Focus = window.Focus || {};
  Object.assign(window.Focus.UI, {
    state, TYPE_STYLES, typeStyle, fmtTypePct, existingTypes, existingMeasTypes,
    esc, el, icon, ICONS,
    openInfoPop,
    renderAnalytics, renderData,
    showImportPreview, showPdfModal, wireDrop, cssColor
  });
})(window.Focus);
