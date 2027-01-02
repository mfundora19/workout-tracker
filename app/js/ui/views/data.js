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
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => {
    const i = I();
    return i && typeof i.t === "function" ? i.t(key, params) : key;
  };
  const typeLabel = (value) => {
    const i = I();
    return i && typeof i.measurementTypeLabel === "function" ? i.measurementTypeLabel(value) : value;
  };
  const workoutTypeLabel = (value) => {
    const i = I();
    return i && typeof i.workoutTypesLabel === "function" ? i.workoutTypesLabel(value) : value;
  };
  const fmtNum = (value, opts) => {
    const i = I();
    if (i && typeof i.formatNumber === "function") return i.formatNumber(value, opts);
    return String(value);
  };
  const shortDate = (iso) => {
    const st = St();
    return st && typeof st.shortDate === "function" ? st.shortDate(iso) : iso;
  };

  /* excel.js / pdf.js wrappers load lazily the first time the Data view
   * opens, so boots that never export skip ~95KB of parse. Same on-demand
   * injection pattern as Focus.App.ensureLibs; local files, fully offline.
   * Export buttons only exist in this view, so the load starts before the
   * user can click them. */
  var DATA_WRAPPER_URLS = [
    "app/js/excel.js?v=4",
    "app/js/pdf/pdf-options.js?v=1",
    "app/js/pdf/pdf-theme.js?v=3",
    "app/js/pdf/pdf-loader.js?v=3",
    "app/js/pdf/pdf-report-data.js?v=3",
    "app/js/pdf/pdf-charts.js?v=4",
    "app/js/pdf/pdf-layout.js?v=4",
    "app/js/pdf/pdf-document.js?v=5",
    "app/js/pdf.js?v=6"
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
          el.onerror = function () { reject(new Error(tr("views2.data.err.loadWrapper", { src: src }))); };
          document.head.appendChild(el);
        });
      });
    }, Promise.resolve(true)).catch(function (e) { dataWrappersLoading = null; throw e; });
    return dataWrappersLoading;
  }

  /* Import guardrails (centralized): files are validated before any read or
   * parse. A Focus JSON backup for the largest supported record set stays
   * well below 10 MB, and Excel workbooks get the same cap plus sheet bounds
   * in excel.js (50,000 rows / 100 columns). The record cap keeps preview,
   * planning and IndexedDB writes bounded without blocking normal backups. */
  var IMPORT_LIMITS = {
    jsonMaxBytes: 10 * 1024 * 1024,
    excelMaxBytes: 10 * 1024 * 1024,
    maxRecords: 20000,
    maxMb: 10
  };
  var JSON_MIMES = ["application/json", "text/json", "text/plain", "application/octet-stream", ""];
  var EXCEL_MIMES = [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/octet-stream",
    ""
  ];
  function fileExtension(name) {
    var m = /\.([a-z0-9]+)$/i.exec(String(name || ""));
    return m ? m[1].toLowerCase() : "";
  }
  /** Returns "" when the file is acceptable, else a message code. Checks
   *  extension and advisory MIME type before reading any bytes. */
  function validateImportFile(file, kind) {
    if (!file) return "empty";
    var ext = fileExtension(file.name);
    var mime = String(file.type || "").toLowerCase();
    if (kind === "json") {
      if (ext !== "json" || JSON_MIMES.indexOf(mime) === -1) return "type";
      if (!(file.size > 0)) return "empty";
      if (file.size > IMPORT_LIMITS.jsonMaxBytes) return "tooLarge";
    } else if (kind === "excel") {
      if ((ext !== "xlsx" && ext !== "xls") || EXCEL_MIMES.indexOf(mime) === -1) return "type";
      if (!(file.size > 0)) return "empty";
      if (file.size > IMPORT_LIMITS.excelMaxBytes) return "tooLarge";
    } else {
      return "type";
    }
    return "";
  }
  function importValidationMessage(code) {
    if (code === "type") return tr("views2.data.toast.importUnsupported");
    if (code === "empty") return tr("views2.data.toast.importEmpty");
    if (code === "tooLarge") return tr("views2.data.toast.importTooLarge", { max: IMPORT_LIMITS.maxMb });
    return tr("views2.data.toast.importFailed", { error: "" });
  }
  function countRecords(list) { return Array.isArray(list) ? list.length : 0; }
  function overRecordLimit(n) { return n > IMPORT_LIMITS.maxRecords; }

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
    const set = Store().settings;
    const appYear = Focus.App && typeof Focus.App.year === "function" ? Number(Focus.App.year()) : NaN;
    const selected = Number(set.selectedYear);
    const curYear = Number.isFinite(appYear) && appYear
      ? appYear
      : (Number.isFinite(selected) && selected ? selected : new Date().getFullYear());
    const dataSize = Math.max(1, Math.round(JSON.stringify(Store().exportBackup()).length / 1024));
    const lastAct = Math.max(0, ...all.concat(meas).map((r) => new Date(r.updatedAt || 0).getTime()));
    const pretty = (iso) => (iso ? St().prettyDate(iso.slice(0, 10)) : tr("views2.data.never"));
    const historyDesc = history.startDate
      ? tr("views2.data.yourData.descRange", { start: St().prettyDate(history.startDate), end: St().prettyDate(history.endDate) })
      : tr("views2.data.yourData.descFallback");
    const lastUpdated = `<b>${esc(lastAct ? St().prettyDate(new Date(lastAct).toISOString().slice(0, 10)) : tr("views2.data.never"))}</b>`;

    document.getElementById("dataBody").innerHTML = `
      <div class="data-grid" data-tour-target="data-overview">
        <div class="card data-card">
          <div class="data-card-head">${icon("activity")}<div><h2>${esc(tr("views2.data.yourData.title"))}</h2><p class="desc">${esc(historyDesc)}</p></div></div>
          <div class="data-stats">
            <div class="s"><b>${St().fmtNum(days)}</b><span>${esc(tr("views2.data.yourData.workoutDays"))}</span></div>
            <div class="s"><b>${St().fmtNum(history.restDays)}</b><span>${esc(tr("views2.data.yourData.restingDays"))}</span></div>
            <div class="s"><b>${St().fmtNum(meas.length)}</b><span>${esc(tr("views2.data.yourData.measurements"))}</span></div>
            <div class="s"><b>${curYear}</b><span>${esc(tr(curYear === new Date().getFullYear() ? "views2.data.yourData.currentYear" : "views2.data.yourData.yearInFocus"))}</span></div>
          </div>
          <p class="data-foot">${tr("views2.data.lastUpdated", { date: lastUpdated })}</p>
        </div>

        <div class="card data-card">
          <div class="data-card-head">${icon("clock")}<div><h2>${esc(tr("views2.data.backupStatus.title"))}</h2><p class="desc">${esc(tr("views2.data.backupStatus.desc"))}</p></div></div>
          <div class="data-status">
            <div class="st"><b>${esc(pretty(set.lastBackupAt))}</b><span>${esc(tr("views2.data.backupStatus.lastBackup"))}</span></div>
            <div class="st"><b>${esc(pretty(set.lastImportAt))}</b><span>${esc(tr("views2.data.backupStatus.lastImport"))}</span></div>
            <div class="st"><b>${St().fmtNum(all.length + meas.length)}</b><span>${esc(tr("views2.data.backupStatus.recordsStored"))}</span></div>
            <div class="st"><b>${fmtNum(dataSize)} KB</b><span>${esc(tr("views2.data.backupStatus.dataSize"))}</span></div>
          </div>
        </div>
      </div>

      <div class="card data-card">          <div class="data-card-head">${icon("download")}<div><h2>${esc(tr("views2.data.export.title"))}</h2><p class="desc">${esc(tr("views2.data.export.desc"))}</p></div></div>
        <div class="export-btns" data-tour-target="data-export">
          <button class="btn btn-primary" data-action="export-backup">${ICONS.database} ${esc(tr("views2.data.export.jsonBackup"))}</button>
          <button class="btn" data-action="export-excel">${ICONS.download} ${esc(tr("views2.data.export.excelWorkbook"))}</button>
          <button class="btn" data-action="export-pdf">${ICONS.download} ${esc(tr("views2.data.export.pdfReport"))}</button>
        </div>
        <div class="export-sub">
          <button class="btn btn-sm btn-ghost" data-action="export-myworkouts">${esc(tr("views2.data.export.myWorkoutsJson"))}</button>
          <span class="export-sub-label">${esc(tr("views2.data.export.simpleFiles"))}</span>
          <button class="btn btn-sm btn-ghost" data-action="export-csv">${esc(tr("views2.data.export.workoutsCsv"))}</button>
          <button class="btn btn-sm btn-ghost" data-action="export-csv-meas">${esc(tr("views2.data.export.measurementsCsv"))}</button>
        </div>
      </div>

      <div class="card data-card">
        <div class="data-card-head">${icon("upload")}<div><h2>${esc(tr("views2.data.import.title"))}</h2><p class="desc">${esc(tr("views2.data.import.desc"))}</p></div></div>
        <div class="import-grid" data-tour-target="data-import">
          <div class="import-drop" id="dropJson" tabindex="0" role="button" aria-label="${esc(tr("views2.data.import.jsonAria"))}">
            ${ICONS.database}
            <b>${esc(tr("views2.data.import.jsonTitle"))}</b>
            <span>${esc(tr("views2.data.import.jsonDesc"))}</span>
          </div>
          <div class="import-drop" id="dropExcel" tabindex="0" role="button" aria-label="${esc(tr("views2.data.import.excelAria"))}">
            ${ICONS.upload}
            <b>${esc(tr("views2.data.import.excelTitle"))}</b>
            <span>${esc(tr("views2.data.import.excelDesc"))}</span>
          </div>
        </div>
        <input type="file" id="fileExcel" accept=".xlsx,.xls" hidden>
        <input type="file" id="fileJson" accept=".json,application/json" hidden>
      </div>

      <div class="card data-card safety">
        <div class="data-card-head">${icon("check")}<div><h2>${esc(tr("views2.data.safety.title"))}</h2><p class="desc">${esc(tr("views2.data.safety.desc"))}</p></div></div>
        <p class="desc">${esc(tr("views2.data.safety.body"))}</p>
      </div>

      <div class="card data-card advanced">
        <div class="data-card-head">${icon("eye")}<div><h2>${esc(tr("views2.data.advanced.title"))}</h2><p class="desc">${esc(tr("views2.data.advanced.desc"))}</p></div></div>
        <div class="adv-row danger">
          <div><b>${esc(tr("views2.data.advanced.deleteAll"))}</b><p class="desc">${esc(tr("views2.data.advanced.deleteAllDesc"))}</p></div>
          <button class="btn btn-sm btn-danger" data-action="reset-all">${ICONS.trash} ${esc(tr("views2.data.advanced.deleteAllBtn"))}</button>
        </div>
        <div class="adv-row danger">
          <div><b>${esc(tr("views2.data.advanced.deleteConfig"))}</b><p class="desc">${esc(tr("views2.data.advanced.deleteConfigDesc"))}</p></div>
          <button class="btn btn-sm btn-danger" data-action="delete-mw-config">${ICONS.trash} ${esc(tr("views2.data.advanced.deleteConfigBtn"))}</button>
        </div>
      </div>`;

    wireDrop(document.getElementById("dropExcel"), document.getElementById("fileExcel"), async (file) => {
      const bad = validateImportFile(file, "excel");
      if (bad) { toast(importValidationMessage(bad), "error", 5500); return; }
      let buf;
      try { buf = await file.arrayBuffer(); }
      catch (e) { toast(tr("views2.data.toast.excelRead"), "error", 5000); return; }
      try {
        await ensureDataWrappers();
        await Focus.App.ensureLibs(["xlsx"]);
      } catch (e) {
        toast(tr("views2.data.toast.excelReader"), "error", 5000);
        return;
      }
      try {
        const parsed = Focus.Excel.parseWorkbook(buf);
        if (overRecordLimit(parsed.workouts.length + parsed.measurements.length)) {
          toast(tr("views2.data.toast.tooManyRecords", { max: fmtNum(IMPORT_LIMITS.maxRecords) }), "error", 5500);
          return;
        }
        if (!parsed.workouts.length && !parsed.measurements.length) {
          toast(parsed.errors.length ? tr("views2.data.toast.allRowsInvalid", { error: parsed.errors[0] }) : tr("views2.data.toast.noRows"), "error", 5500);
          return;
        }
        showImportPreview(parsed.workouts, parsed.measurements, parsed.errors, parsed);
      } catch (e) {
        toast((e && e.message) || tr("views2.data.toast.excelRead"), "error", 5000);
      }
    });
    wireDrop(document.getElementById("dropJson"), document.getElementById("fileJson"), async (file) => {
      const bad = validateImportFile(file, "json");
      if (bad) { toast(importValidationMessage(bad), "error", 5500); return; }
      let text;
      try { text = await file.text(); }
      catch (e) { toast(tr("views2.data.toast.importFailed", { error: "" }), "error", 5000); return; }
      let obj;
      try { obj = JSON.parse(text); }
      catch (e) { toast(tr("views2.data.toast.invalidJsonGeneric"), "error", 5000); return; }
      const kind = Focus.Store.detectJsonKind(obj);
      if (kind === "myworkouts") {
        const mw = obj.myworkouts || {};
        const total = countRecords(mw.exercises) + countRecords(mw.groups) + countRecords(mw.plans) + countRecords(mw.overrides);
        if (overRecordLimit(total)) {
          toast(tr("views2.data.toast.tooManyRecords", { max: fmtNum(IMPORT_LIMITS.maxRecords) }), "error", 5500);
          return;
        }
        showMyWorkoutsImportPreview(obj);
        return;
      }
      if (kind !== "backup") {
        toast(tr("views2.data.toast.invalidBackup"), "error", 5000);
        return;
      }
      if (overRecordLimit(countRecords(obj.workouts) + countRecords(obj.measurements) + countRecords(obj.rests))) {
        toast(tr("views2.data.toast.tooManyRecords", { max: fmtNum(IMPORT_LIMITS.maxRecords) }), "error", 5500);
        return;
      }
      showImportPreview(obj.workouts, obj.measurements, [], { source: "json", meta: {}, backupData: obj });
    });
  }

  /** Modal asking which year(s) to include in the PDF report. */
  function showPdfModal() {
    const years = St().availableYears(Store().workouts, Store().measurements).slice().sort().reverse();
    if (!years.length) { toast(tr("views2.data.pdf.noData"), "warn"); return; }
    const cur = Store().settings.selectedYear && years.includes(Store().settings.selectedYear) ? Store().settings.selectedYear : years[0];
    const noComparison = esc(tr("views2.data.pdf.noComparison"));
    const rebuildCompare = (m, chosen) => {
      const others = years.filter((y) => y !== chosen);
      const sel = m.querySelector("#pdfCompare");
      const prev = Number(sel.value);
      sel.innerHTML = `<option value="">${noComparison}</option>` + others.map((y) => `<option value="${y}" ${y === prev ? "selected" : ""}>${y}</option>`).join("");
    };
    openModal(`
      <h2>${esc(tr("views2.data.pdf.title"))}</h2>
      <p class="modal-sub">${esc(tr("views2.data.pdf.subtitle"))}</p>
      <div class="pdf-opts">
        <label>${esc(tr("views2.data.pdf.reportYear"))}
          <select id="pdfYear" class="select">${years.map((y) => `<option value="${y}" ${y === cur ? "selected" : ""}>${y}</option>`).join("")}</select>
        </label>
        <label>${esc(tr("views2.data.pdf.compareWith"))}
          <select id="pdfCompare" class="select">
            <option value="">${noComparison}</option>
            ${years.filter((y) => y !== cur).map((y) => `<option value="${y}">${y}</option>`).join("")}
          </select>
        </label>
      </div>
      <label class="pdf-opt-check" for="pdfWorkoutLog">
        <input type="checkbox" id="pdfWorkoutLog">
        <span><b>${esc(tr("views2.data.pdf.workoutLogTitle"))}</b><small>${esc(tr("views2.data.pdf.workoutLogDesc"))}</small></span>
      </label>
      <p class="modal-sub" style="color:var(--text-faint)">${esc(tr("views2.data.pdf.comparisonNote"))}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>${esc(tr("views2.data.cancel"))}</button>
        <button class="btn btn-primary" data-action="export-pdf-confirm">${ICONS.download} ${esc(tr("views2.data.pdf.exportBtn"))}</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#pdfYear").addEventListener("change", (e) => rebuildCompare(m, Number(e.target.value)));
      }
    });
  }

  /** Delete-all confirmation: the user must type "delete" and can also
   *  opt in to deleting My Workouts configuration (kept by default) or the
   *  active profile with all of its data. Deleting the profile keeps the
   *  same rule as profile deletion: type "eliminar" exactly, only the active
   *  profile is erased, and the option is disabled for the last profile. */
  function showDeleteAllModal(onConfirm) {
    const P = window.Focus && Focus.Profiles;
    const canDeleteProfile = !!(P && typeof P.count === "function" && P.count() > 1);
    const activeProf = (window.Focus && Focus.Store && typeof Focus.Store.getActiveProfile === "function") ? Focus.Store.getActiveProfile() : null;
    const profName = (activeProf && activeProf.name) ? activeProf.name : "—";
    openModal(`
      <h2>${esc(tr("views2.data.deleteAll.title"))}</h2>
      <p class="modal-sub">${esc(tr("views2.data.deleteAll.desc"))}</p>
      <label class="danger-check" for="resetDeleteMw">
        <input type="checkbox" id="resetDeleteMw">
        <span><b>${esc(tr("views2.data.deleteAll.alsoTitle"))}</b><small>${esc(tr("views2.data.deleteAll.alsoDesc"))}</small></span>
      </label>
      <label class="danger-check" for="resetDeleteProfile">
        <input type="checkbox" id="resetDeleteProfile"${canDeleteProfile ? "" : " disabled"}>
        <span><b>${esc(tr("views2.data.deleteAll.profileTitle"))}</b><small>${esc(tr(canDeleteProfile ? "views2.data.deleteAll.profileDesc" : "views2.data.deleteAll.profileLastNote", { name: profName }))}</small></span>
      </label>
      <label class="danger-confirm-field" for="resetConfirmText"><span id="resetConfirmPrompt">${tr("views2.data.deleteAll.confirmPrompt")}</span>
        <input type="text" id="resetConfirmText" class="input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="delete">
      </label>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>${esc(tr("views2.data.cancel"))}</button>
        <button class="btn btn-danger" id="resetConfirmBtn" disabled>${esc(tr("views2.data.deleteAll.confirmBtn"))}</button>
      </div>`, {
      onOpen: (m) => {
        const cb = m.querySelector("#resetDeleteMw");
        const profCb = m.querySelector("#resetDeleteProfile");
        const text = m.querySelector("#resetConfirmText");
        const btn = m.querySelector("#resetConfirmBtn");
        const prompt = m.querySelector("#resetConfirmPrompt");
        if (!cb || !profCb || !text || !btn) return;
        const deletingProfile = () => canDeleteProfile && profCb.checked === true;
        const sync = () => {
          const prof = deletingProfile();
          const word = prof ? "eliminar" : "delete";
          if (prompt) prompt.innerHTML = tr(prof ? "views2.data.deleteAll.confirmPromptProfile" : "views2.data.deleteAll.confirmPrompt");
          text.placeholder = word;
          cb.disabled = prof;
          if (prof) cb.checked = false;
          btn.disabled = text.value !== word;
        };
        text.addEventListener("input", sync);
        profCb.addEventListener("change", sync);
        btn.addEventListener("click", () => {
          const prof = deletingProfile();
          const word = prof ? "eliminar" : "delete";
          if (text.value !== word) return;
          const deleteMyWorkouts = !prof && !!cb.checked;
          closeModal();
          if (typeof onConfirm === "function") onConfirm({ deleteMyWorkouts, deleteProfile: prof });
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
      toast(tr("views2.data.mwPreview.empty"), "warn");
      return;
    }
    const dpId = typeof mw.defaultPlanId === "string" && mw.defaultPlanId ? mw.defaultPlanId : null;
    const dpPlan = dpId ? mw.plans.find((p) => p && p.id === dpId) : null;
    const dpLabel = dpPlan && typeof dpPlan.name === "string" && dpPlan.name.trim() ? dpPlan.name.trim() : dpId;
    openModal(`
      <h2>${esc(tr("views2.data.mwPreview.title"))}</h2>
      <p class="modal-sub">${esc(tr("views2.data.mwPreview.desc"))}</p>
      <p class="modal-sub" style="color:var(--text-faint);margin-top:2px">${esc(tr("views2.data.nothingChanged"))}</p>
      <div class="imp-kind">
        <div class="ik"><span>${esc(tr("views2.data.mwPreview.exercises"))}</span><b class="add">${exN}</b></div>
        <div class="ik"><span>${esc(tr("views2.data.mwPreview.groups"))}</span><b class="add">${grN}</b></div>
        <div class="ik"><span>${esc(tr("views2.data.mwPreview.plans"))}</span><b class="add">${plN}</b></div>
        <div class="ik"><span>${esc(tr("views2.data.mwPreview.overrides"))}</span><b class="add">${ovN}</b></div>
      </div>
      ${dpId && dpPlan ? `<p class="modal-sub" style="margin:0 0 12px">${tr("views2.data.mwPreview.defaultPlan", { name: `<b>${esc(dpLabel)}</b>` })}</p>` : ""}
      <p class="modal-sub" style="margin:0 0 14px">${esc(tr("views2.data.mwPreview.matchingNote"))}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>${esc(tr("views2.data.cancel"))}</button>
        <button class="btn btn-primary" id="confirmMwImport">${esc(tr("views2.data.mwPreview.confirmBtn"))}</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#confirmMwImport").addEventListener("click", async () => {
          closeModal();
          try {
            const res = await N.importMyWorkouts(backupData);
            await N.setSetting("lastImportAt", new Date().toISOString());
            Focus.UI.renderData();
            const bits = [];
            if (res.added) bits.push(tr("views2.data.mwPreview.added", { count: res.added }));
            if (res.updated) bits.push(tr("views2.data.mwPreview.updated", { count: res.updated }));
            if (res.defaultPlanRestored) bits.push(tr("views2.data.mwPreview.defaultPlanRestored"));
            toast(tr("views2.data.mwPreview.restoredToast", { summary: bits.join(", ") || tr("views2.data.nothingToDo") }), "success", 5500);
          } catch (e) {
            toast(tr("views2.data.toast.importFailed", { error: e.message }), "error", 5000);
          }
        });
      }
    });
  }

  function showImportPreview(workoutRows, measurementRows, errors = [], extra = {}) {
    const N = Focus.Store;
    const restRows = extra.source === "json" && extra.backupData && Array.isArray(extra.backupData.rests)
      ? extra.backupData.rests
      : [];
    const plan = N.planImport(workoutRows, measurementRows, restRows);
    const t = plan.totals;
    // A JSON backup also carries preferences. Plan them so a settings-only
    // restore is possible and the preview can say what will change.
    const prefs = extra.source === "json" && extra.backupData
      ? N.planBackupSettings(extra.backupData.settings)
      : { values: {}, changed: [] };
    if (!t.added && !t.updated && !t.invalid && !t.conflicts && !prefs.changed.length) {
      toast(tr("views2.data.preview.nothingToImport"), "warn");
      return;
    }

    const pW = plan.workouts, pM = plan.measurements;
    const pR = plan.rests || { added: [], updated: [], skipped: 0, invalid: 0, conflicts: [], rejected: [] };
    const hasRestInfo = !!(pR.added.length || pR.updated.length || pR.skipped || pR.invalid || pR.conflicts.length);
    const hasRecords = t.added + t.updated > 0;
    const hasPrefs = prefs.changed.length > 0;
    const hasImportable = hasRecords || hasPrefs;
    const srcLabel = extra.source === "appdata"
      ? tr("views2.data.preview.sourceAppData")
      : extra.source === "json"
        ? tr("views2.data.preview.sourceJson")
        : tr("views2.data.preview.sourceSheets");
    const confirmLabel = hasRecords
      ? tr("views2.data.preview.importBtn", { count: t.added + t.updated })
      : (hasPrefs ? tr("views2.data.preview.restoreSettings") : tr("views2.data.preview.nothingImportableBtn"));

    const sample = [
      ...(pW.rejected || []).slice(0, 4).map((r) => ({ ...r, state: "invalid" })),
      ...(pM.rejected || []).slice(0, 4).map((r) => ({ ...r, state: "invalid" })),
      ...(pR.rejected || []).slice(0, 4).map((r) => ({ ...r, kind: "rest", state: "invalid" })),
      ...pW.added.slice(0, 5).map((r) => ({ ...r, kind: "workout", state: "new" })),
      ...pM.added.slice(0, 5).map((r) => ({ ...r, kind: "measurement", state: "new" })),
      ...pR.added.slice(0, 5).map((r) => ({ date: r.date, notes: r.notes, kind: "rest", state: "new" })),
      ...pW.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "workout", state: "update" })),
      ...pM.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "measurement", state: "update" })),
      ...pR.updated.slice(0, 4).map((u) => ({ ...u.norm, kind: "rest", state: "update" })),
      ...pW.conflicts.slice(0, 4).map((c) => ({ date: c.date, type: c.type, kind: "workout", state: "conflict", reason: c.reason })),
      ...pR.conflicts.slice(0, 4).map((c) => ({ date: c.date, type: c.type, kind: "rest", state: "conflict", reason: c.reason }))
    ].slice(0, 12);

    openModal(`
      <h2>${esc(tr("views2.data.preview.title"))}</h2>
      <p class="modal-sub">${esc(srcLabel)}</p>
      <p class="modal-sub">${esc(tr("profiles.import.targetProfile", { name: (N.getActiveProfile() || {}).name || "—" }))}</p>
      <p class="modal-sub" style="color:var(--text-faint);margin-top:2px">${esc(tr("views2.data.nothingChanged"))}</p>
      <div class="imp-kind">
        <div class="ik"><span>${esc(tr("views2.data.preview.workouts"))}</span><b class="add">+${pW.added.length}</b><b class="upd">↻${pW.updated.length}</b><b class="same">=${pW.skipped}</b><b class="bad">⚠${pW.invalid}</b>${pW.conflicts.length ? `<b class="bad">⛔${pW.conflicts.length}</b>` : ""}</div>
        <div class="ik"><span>${esc(tr("views2.data.preview.measurements"))}</span><b class="add">+${pM.added.length}</b><b class="upd">↻${pM.updated.length}</b><b class="same">=${pM.skipped}</b><b class="bad">⚠${pM.invalid}</b></div>
        ${hasRestInfo ? `<div class="ik"><span>${esc(tr("views2.data.preview.rests"))}</span><b class="add">+${pR.added.length}</b><b class="upd">↻${pR.updated.length}</b><b class="same">=${pR.skipped}</b><b class="bad">⚠${pR.invalid}</b>${pR.conflicts.length ? `<b class="bad">⛔${pR.conflicts.length}</b>` : ""}</div>` : ""}
      </div>
      ${hasImportable ? "" : `<p class="modal-sub" style="margin:0 0 14px">${esc(tr("views2.data.preview.nothingImportable"))}</p>`}
      ${prefs.changed.length ? `<p class="modal-sub" style="margin:0 0 14px">${tr("views2.data.preview.prefs", { count: prefs.changed.length })}</p>` : ""}
      ${errors.length ? `
        <div class="imp-errors">
          <b>⚠ ${esc(tr("views2.data.preview.errors", { count: errors.length }))}</b>
          <ul>${errors.slice(0, 6).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
          ${errors.length > 6 ? `<span>${esc(tr("views2.data.preview.moreErrors", { count: errors.length - 6 }))}</span>` : ""}
        </div>` : ""}
      ${sample.length ? `
        <div class="preview-scroll">
          <table class="data-table">
            <thead><tr><th></th><th>${esc(tr("views2.data.preview.colType"))}</th><th>${esc(tr("views2.data.preview.colDate"))}</th><th>${esc(tr("views2.data.preview.colDetail"))}</th></tr></thead>
            <tbody>${sample.map((r) => `
              <tr>
                <td>${r.state === "update" ? "↻" : r.state === "conflict" ? "⛔" : r.state === "invalid" ? "⚠" : "+"}</td>
                <td>${r.kind === "rest" ? esc(tr("views2.data.preview.kindRest")) : r.kind === "workout" ? esc(tr("views2.data.preview.kindWorkout")) : "📏 " + esc(typeLabel(r.type || ""))}</td>
                <td>${esc(shortDate(r.date) || r.date || "—")}</td>
                <td>${r.state === "conflict" ? esc(r.reason || tr("views2.data.preview.restConflict")) : r.state === "invalid" ? esc(r.reason || tr("views2.data.preview.errors", { count: 1 })) : r.kind === "rest" ? esc(r.notes || "—") : r.kind === "workout" ? esc(workoutTypeLabel(r.type || "")) + (r.calories != null ? " · " + esc(fmtNum(r.calories)) + " kcal" : "") : esc(fmtNum(r.value, { maximumFractionDigits: 3 })) + " " + esc(r.unit || "")}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="modal-sub">${esc(tr("views2.data.preview.nothing"))}</p>`}
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>${esc(tr(hasImportable ? "views2.data.cancel" : "views2.data.preview.close"))}</button>
        <button class="btn btn-primary" id="confirmImport"${hasImportable ? "" : " disabled"}>${esc(confirmLabel)}</button>
      </div>`, {
      onOpen: (m) => {
        const confirmBtn = m.querySelector("#confirmImport");
        if (!confirmBtn) return;
        confirmBtn.addEventListener("click", async () => {
          if (!hasImportable) return;
          closeModal();
          try {
            const res = extra.source === "json" && extra.backupData
              ? await N.importBackup(extra.backupData)
              : await N.importRecords(workoutRows, measurementRows);
            const bits = [];
            if (res.added) bits.push(tr("views2.data.preview.result.added", { count: res.added }));
            if (res.updated) bits.push(tr("views2.data.preview.result.updated", { count: res.updated }));
            if (res.restsAdded) bits.push(tr("views2.data.preview.result.restsAdded", { count: res.restsAdded }));
            if (res.restsUpdated) bits.push(tr("views2.data.preview.result.restsUpdated", { count: res.restsUpdated }));
            if (res.invalid) bits.push(tr("views2.data.preview.result.invalid", { count: res.invalid }));
            if (res.conflicts) bits.push(tr("views2.data.preview.result.conflicts", { count: res.conflicts }));
            if (res.settingsRestored && res.settingsRestored.length) bits.push(tr("views2.data.preview.result.settingsRestored", { count: res.settingsRestored.length }));
            const hasChanges = !!(res.added || res.updated || res.restsAdded || res.restsUpdated ||
              (res.settingsRestored && res.settingsRestored.length) ||
              (res.mwRestored && (res.mwRestored.added || res.mwRestored.updated)));
            if (hasChanges) {
              await N.setSetting("lastImportAt", new Date().toISOString());
              // Restored preferences take effect at once (theme, palette, motion).
              if (res.settingsRestored && res.settingsRestored.length && Focus.App && Focus.App.applyPreferences) {
                Focus.App.applyPreferences();
              }
              Focus.UI.renderData();
              toast(tr("views2.data.preview.importDone", { summary: bits.join(", ") || tr("views2.data.nothingToDo") }), "success", 5500);
            } else {
              Focus.UI.renderData();
              toast(tr("views2.data.preview.nothingImported", { summary: bits.join(", ") || tr("views2.data.nothingToDo") }), "warn", 5000);
            }
          } catch (e) {
            toast(tr("views2.data.toast.importFailed", { error: e.message }), "error", 5000);
          }
        });
      }
    });
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderData, showImportPreview, showMyWorkoutsImportPreview, showPdfModal, showDeleteAllModal, wireDrop, ensureDataWrappers,
    validateImportFile, importValidationMessage, IMPORT_LIMITS
  });
})(window.Focus);
