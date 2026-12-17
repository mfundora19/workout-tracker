/* =========================================================================
 * Focus.UI — data view (import / export)
 * -------------------------------------------------------------------------
 * JSON/Excel/PDF backup and restore, CSV export, import preview
 * and the PDF report dialog.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/data.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const UI = () => Focus.UI;
  const esc = Focus.UI.esc;
  const icon = Focus.UI.icon;
  const ICONS = Focus.UI.ICONS;
  const openModal = Focus.UI.openModal;
  const closeModal = Focus.UI.closeModal;
  const toast = Focus.UI.toast;

  /* excel.js / pdf.js wrappers load lazily the first time the Data view
   * opens, so boots that never export skip ~95KB of parse. Same on-demand
   * injection pattern as Focus.App.ensureLibs; local files, fully offline.
   * Export buttons only exist in this view, so the load starts before the
   * user can click them. */
  var DATA_WRAPPER_URLS = [
    "app/js/excel.js",
    "app/js/pdf/pdf-options.js?v=1",
    "app/js/pdf/pdf-theme.js?v=3",
    "app/js/pdf/pdf-loader.js?v=2",
    "app/js/pdf/pdf-report-data.js?v=1",
    "app/js/pdf/pdf-charts.js?v=3",
    "app/js/pdf/pdf-layout.js?v=3",
    "app/js/pdf/pdf-document.js?v=4",
    "app/js/pdf.js?v=4"
  ];
  var dataWrappersLoading = null;
  function dataWrappersReady() {
    return !!(window.Focus && window.Focus.Excel && window.Focus.Pdf);
  }
  function ensureDataWrappers() {
    if (dataWrappersReady()) return Promise.resolve(true);
    if (dataWrappersLoading) return dataWrappersLoading;
    dataWrappersLoading = DATA_WRAPPER_URLS.reduce(function (chain, src) {
      return chain.then(function () {
        return new Promise(function (resolve, reject) {
          var el = document.createElement("script");
          el.src = src;
          el.onload = function () { resolve(); };
          el.onerror = function () { reject(new Error("Could not load " + src)); };
          document.head.appendChild(el);
        });
      });
    }, Promise.resolve(true)).catch(function (e) { dataWrappersLoading = null; throw e; });
    return dataWrappersLoading;
  }

  /* =====================================================================
   * DATA
   * =================================================================== */

  function renderData() {
    // Kick off the lazy export wrappers; the export buttons only exist in
    // this view, so the local files are normally parsed before first click.
    ensureDataWrappers().catch(function (e) {
      try { console.warn("[Focus] export wrappers failed to load:", e); } catch (e2) { /* ignore */ }
    });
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
          <button class="btn btn-sm btn-ghost" data-action="export-myworkouts">My Workouts JSON</button>
          <span class="export-sub-label">Simple data files</span>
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
            <span>A full JSON backup or a My Workouts JSON file</span>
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
          <div><b>Delete all local data</b><p class="desc">Erases logged workouts, measurements, rests and settings. My Workouts stays unless you also choose to delete it. Export a backup first.</p></div>
          <button class="btn btn-sm btn-danger" data-action="reset-all">${ICONS.trash} Delete all</button>
        </div>
        <div class="adv-row danger">
          <div><b>Delete all workout configuration</b><p class="desc">Permanently erases every exercise, workout group and weekly plan in My Workouts. Logged workouts, measurements and settings stay untouched.</p></div>
          <button class="btn btn-sm btn-danger" data-action="delete-mw-config">${ICONS.trash} Delete configuration</button>
        </div>
      </div>`;

    wireDrop(document.getElementById("dropExcel"), document.getElementById("fileExcel"), (file) => {
      file.arrayBuffer().then((buf) => {
        ensureDataWrappers().then(() => Focus.App.ensureLibs(["xlsx"])).then(() => {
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
        }).catch(() => {
          toast("Could not load the Excel reader.", "error", 5000);
        });
      });
    });
    wireDrop(document.getElementById("dropJson"), document.getElementById("fileJson"), (file) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          const kind = Focus.Store.detectJsonKind(obj);
          if (kind === "myworkouts") {
            showMyWorkoutsImportPreview(obj);
            return;
          }
          if (kind !== "backup") {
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
      <p class="modal-sub">A polished annual performance report — generated locally on this device.</p>
      <div class="pdf-opts">
        <label>Report year
          <select id="pdfYear" class="select">${years.map((y) => `<option value="${y}" ${y === cur ? "selected" : ""}>${y}</option>`).join("")}</select>
        </label>
        <label>Compare with
          <select id="pdfCompare" class="select">
            <option value="">No comparison</option>
            ${years.filter((y) => y !== cur).map((y) => `<option value="${y}">${y}</option>`).join("")}
          </select>
        </label>
      </div>
      <label class="pdf-opt-check" for="pdfWorkoutLog">
        <input type="checkbox" id="pdfWorkoutLog">
        <span><b>Include detailed workout log</b><small>Chronological sessions with date, type, duration and calories. Personal notes are never included.</small></span>
      </label>
      <p class="modal-sub" style="color:var(--text-faint)">The comparison section only appears when a previous year has workout data and is compared over an equivalent elapsed period.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" data-action="export-pdf-confirm">${ICONS.download} Export PDF</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#pdfYear").addEventListener("change", (e) => rebuildCompare(m, Number(e.target.value)));
      }
    });
  }

  /** Delete-all confirmation: the user must type "delete" and can also
   *  opt in to deleting My Workouts configuration (kept by default). */
  function showDeleteAllModal(onConfirm) {
    openModal(`
      <h2>Delete all local data?</h2>
      <p class="modal-sub">This permanently deletes logged workouts, measurements, rest days and your settings. My Workouts (exercises, groups and plans) is kept unless you check the box below. Export a backup first if you are not sure.</p>
      <label class="danger-check" for="resetDeleteMw">
        <input type="checkbox" id="resetDeleteMw">
        <span><b>Also delete My Workouts</b><small>Deletes every exercise, workout group and weekly plan too. Leave this unchecked to keep My Workouts.</small></span>
      </label>
      <label class="danger-confirm-field" for="resetConfirmText">Type <b>delete</b> to confirm
        <input type="text" id="resetConfirmText" class="input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="delete">
      </label>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-danger" id="resetConfirmBtn" disabled>Delete everything</button>
      </div>`, {
      onOpen: (m) => {
        const cb = m.querySelector("#resetDeleteMw");
        const text = m.querySelector("#resetConfirmText");
        const btn = m.querySelector("#resetConfirmBtn");
        if (!cb || !text || !btn) return;
        const sync = () => { btn.disabled = text.value !== "delete"; };
        text.addEventListener("input", sync);
        btn.addEventListener("click", () => {
          if (text.value !== "delete") return;
          const deleteMyWorkouts = !!cb.checked;
          closeModal();
          if (typeof onConfirm === "function") onConfirm({ deleteMyWorkouts });
        });
        sync();
        setTimeout(() => { try { text.focus(); } catch (e) { /* ignore */ } }, 40);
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
  /** Preview + confirm a My Workouts-only JSON file detected by the Restore
   *  JSON backup control. Restoring merges by ID and never touches training
   *  records, measurements, rests or preferences. */
  function showMyWorkoutsImportPreview(backupData) {
    const N = Store();
    const mw = backupData.myworkouts;
    const exN = mw.exercises.length, grN = mw.groups.length, plN = mw.plans.length, ovN = mw.overrides.length;
    if (!exN && !grN && !plN && !ovN) {
      toast("Nothing to import — this My Workouts file is empty.", "warn");
      return;
    }
    const dpId = typeof mw.defaultPlanId === "string" && mw.defaultPlanId ? mw.defaultPlanId : null;
    const dpPlan = dpId ? mw.plans.find((p) => p && p.id === dpId) : null;
    const dpLabel = dpPlan && typeof dpPlan.name === "string" && dpPlan.name.trim() ? dpPlan.name.trim() : dpId;
    openModal(`
      <h2>Restore My Workouts</h2>
      <p class="modal-sub">Detected: Focus My Workouts JSON — restores exercises, workout groups, weekly plans and plan overrides. Training records, measurements, rests and settings stay untouched.</p>
      <p class="modal-sub" style="color:var(--text-faint);margin-top:2px">Nothing is changed until you confirm.</p>
      <div class="imp-kind">
        <div class="ik"><span>Exercises</span><b class="add">${exN}</b></div>
        <div class="ik"><span>Workout groups</span><b class="add">${grN}</b></div>
        <div class="ik"><span>Weekly plans</span><b class="add">${plN}</b></div>
        <div class="ik"><span>Plan overrides</span><b class="add">${ovN}</b></div>
      </div>
      ${dpId && dpPlan ? `<p class="modal-sub" style="margin:0 0 12px">Default plan: <b>${esc(dpLabel)}</b></p>` : ""}
      <p class="modal-sub" style="margin:0 0 14px">Matching items are updated by ID. Existing items are never deleted.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="confirmMwImport">Restore My Workouts</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#confirmMwImport").addEventListener("click", async () => {
          closeModal();
          try {
            const res = await N.importMyWorkouts(backupData);
            await N.setSetting("lastImportAt", new Date().toISOString());
            Focus.UI.renderData();
            const bits = [];
            if (res.added) bits.push(res.added + " added");
            if (res.updated) bits.push(res.updated + " updated");
            if (res.defaultPlanRestored) bits.push("default plan restored");
            toast("My Workouts restored — " + (bits.join(", ") || "nothing to do") + ". Training data was not changed.", "success", 5500);
          } catch (e) {
            toast("Import failed: " + e.message, "error", 5000);
          }
        });
      }
    });
  }

  function showImportPreview(workoutRows, measurementRows, errors = [], extra = {}) {
    const N = Focus.Store;
    const plan = N.planImport(workoutRows, measurementRows);
    const t = plan.totals;
    // A JSON backup also carries preferences. Plan them so a settings-only
    // restore is possible and the preview can say what will change.
    const prefs = extra.source === "json" && extra.backupData
      ? N.planBackupSettings(extra.backupData.settings)
      : { values: {}, changed: [] };
    if (!t.added && !t.updated && !t.invalid && !t.conflicts && !prefs.changed.length) {
      toast("Nothing to import — all records and settings already match.", "warn");
      return;
    }

    const pW = plan.workouts, pM = plan.measurements;
    const srcLabel = extra.source === "appdata"
      ? "Detected: Focus workbook export — records restore exactly from the internal _AppData sheet."
      : extra.source === "json"
        ? "Detected: Focus JSON backup — full-fidelity restore of records and settings."
        : "Detected: Workouts & Measurements sheets — records are matched by content (add, update, never delete).";

    const sample = [
      ...pW.added.slice(0, 5).map((r) => ({ ...r, kind: "workout", state: "new" })),
      ...pM.added.slice(0, 5).map((r) => ({ ...r, kind: "measurement", state: "new" })),
      ...pW.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "workout", state: "update" })),
      ...pM.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "measurement", state: "update" })),
      ...pW.conflicts.slice(0, 4).map((c) => ({ date: c.date, type: c.type, kind: "workout", state: "conflict", reason: c.reason }))
    ].slice(0, 12);

    openModal(`
      <h2>Import preview</h2>
      <p class="modal-sub">${esc(srcLabel)}</p>
      <p class="modal-sub" style="color:var(--text-faint);margin-top:2px">Nothing is changed until you confirm.</p>
      <div class="imp-kind">
        <div class="ik"><span>Workouts</span><b class="add">+${pW.added.length}</b><b class="upd">↻${pW.updated.length}</b><b class="same">=${pW.skipped}</b><b class="bad">⚠${pW.invalid}</b>${pW.conflicts.length ? `<b class="bad">⛔${pW.conflicts.length}</b>` : ""}</div>
        <div class="ik"><span>Measurements</span><b class="add">+${pM.added.length}</b><b class="upd">↻${pM.updated.length}</b><b class="same">=${pM.skipped}</b><b class="bad">⚠${pM.invalid}</b></div>
      </div>
      ${prefs.changed.length ? `<p class="modal-sub" style="margin:0 0 14px">Settings: <b>${prefs.changed.length}</b> preference${prefs.changed.length === 1 ? "" : "s"} will be restored — profile, units, goals, appearance and custom types. This browser's selected year and reminder timestamps stay local.</p>` : ""}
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
                <td>${r.state === "update" ? "↻" : r.state === "conflict" ? "⛔" : "+"}</td>
                <td>${r.kind === "workout" ? "🏋️ Workout" : "📏 " + esc(r.type)}</td>
                <td>${r.date}</td>
                <td>${r.state === "conflict" ? esc(r.reason || "Rest Day conflict — skipped") : r.kind === "workout" ? esc(r.type) + (r.calories != null ? " · " + r.calories + " kcal" : "") : esc(r.value) + " " + esc(r.unit || "")}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="modal-sub">(Nothing to preview)</p>`}
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="confirmImport">${t.added + t.updated ? `Import ${t.added + t.updated} record${t.added + t.updated === 1 ? "" : "s"}` : t.conflicts ? "Close" : "Restore settings"}</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#confirmImport").addEventListener("click", async () => {
          closeModal();
          try {
            const res = extra.source === "json" && extra.backupData
              ? await N.importBackup(extra.backupData)
              : await N.importRecords(workoutRows, measurementRows);
            await N.setSetting("lastImportAt", new Date().toISOString());
            // Restored preferences take effect at once (theme, palette, motion).
            if (res.settingsRestored && res.settingsRestored.length && Focus.App && Focus.App.applyPreferences) {
              Focus.App.applyPreferences();
            }
            Focus.UI.renderData();
            const bits = [];
            if (res.added) bits.push(res.added + " added");
            if (res.updated) bits.push(res.updated + " updated");
            if (res.invalid) bits.push(res.invalid + " invalid");
            if (res.conflicts) bits.push(res.conflicts + " rest-date conflict" + (res.conflicts === 1 ? "" : "s") + " skipped");
            if (res.settingsRestored && res.settingsRestored.length) bits.push(res.settingsRestored.length + " settings restored");
            toast("Import complete — " + (bits.join(", ") || "nothing to do") + ". Your dashboard has been updated.", "success", 5500);
          } catch (e) {
            toast("Import failed: " + e.message, "error", 5000);
          }
        });
      }
    });
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderData, showImportPreview, showMyWorkoutsImportPreview, showPdfModal, showDeleteAllModal, wireDrop, ensureDataWrappers
  });
})(window.Focus);
