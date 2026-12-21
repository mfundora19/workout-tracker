/* =========================================================================
 * Focus.Pdf — PDF report export orchestrator.
 *
 * Flow:
 *   options -> lazy local pdfmake runtime -> Store snapshot -> report model
 *   -> pdfmake document definition -> blob + filename.
 *
 * Public API: Focus.Pdf.exportPdf(opts) -> Promise<{ blob, filename, debug? }>
 *   opts: { year, compareYear, includeWorkoutLog, debug }
 * The caller validates and downloads the returned blob; this module never
 * downloads, updates settings, or mutates stored records.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params) {
    const i = I();
    return i ? i.t("pdf." + key, params) : key;
  }

  function assertModules() {
    const F = window.Focus || {};
    const missing = [];
    if (!F.Stats) missing.push("Stats");
    if (!F.PdfOptions) missing.push("PdfOptions");
    if (!F.PdfTheme) missing.push("PdfTheme");
    if (!F.PdfLoader) missing.push("PdfLoader");
    if (!F.PdfReportData) missing.push("PdfReportData");
    if (!F.PdfCharts) missing.push("PdfCharts");
    if (!F.PdfLayout) missing.push("PdfLayout");
    if (!F.PdfDocument) missing.push("PdfDocument");
    if (missing.length) throw new Error(tr("errors.modulesMissing", { list: missing.join(", ") }));
  }

  async function analyzeBlob(blob, docDefinition, report, options, filename) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    try { text = new TextDecoder("latin1").decode(buf); } catch (e) { text = ""; }
    const pages = (text.match(/\/Type\s*\/Page\b/g) || []).length;
    const fonts = [];
    const seen = new Set();
    let m;
    const re = /\/BaseFont\s*\/([^\s\/>\]]+)/g;
    while ((m = re.exec(text))) {
      const f = m[1].replace(/^\/+/, "");
      if (f && !seen.has(f)) { seen.add(f); fonts.push(f); }
    }
    const theme = window.Focus.PdfTheme && window.Focus.PdfTheme.THEME
      ? {
          id: window.Focus.PdfTheme.THEME.id,
          name: window.Focus.PdfTheme.THEME.name,
          mode: window.Focus.PdfTheme.THEME.mode,
          source: window.Focus.PdfTheme.THEME.source
        }
      : null;
    return {
      pages,
      bytes: blob.size,
      pdfHeader: text.slice(0, 8),
      fonts,
      theme,
      hasOutline: /\/Outlines\b/.test(text),
      hasToc: !!(docDefinition.content && JSON.stringify(docDefinition.content).indexOf('"toc"') !== -1),
      filename,
      options: { year: options.year, compareYear: options.compareYear, includeWorkoutLog: options.includeWorkoutLog },
      model: report.debug,
      sections: report.sections.map((s) => ({ number: s.number, title: s.title, key: s.key })),
      empty: !report.metadata.hasData,
      warnings: []
    };
  }

  async function exportPdf(opts) {
    assertModules();
    const F = window.Focus;
    const options = F.PdfOptions.normalize(opts || {});
    await F.PdfLoader.ensureRuntime();

    const store = F.Store || {};
    const workouts = Array.isArray(store.workouts) ? store.workouts.slice() : [];
    const measurements = Array.isArray(store.measurements) ? store.measurements.slice() : [];
    const rests = Array.isArray(store.rests) ? store.rests.slice() : [];
    const settings = Object.assign({}, store.settings || {});
    const report = F.PdfReportData.build({
      workouts,
      measurements,
      rests,
      settings,
      year: options.year,
      compareYear: options.compareYear,
      includeWorkoutLog: options.includeWorkoutLog,
      debug: options.debug
    });
    const docDefinition = F.PdfDocument.build(report);
    const pdf = window.pdfMake.createPdf(docDefinition);
    let blob;
    try {
      blob = await pdf.getBlob();
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      throw new Error(tr("errors.render", { msg }));
    }
    if (!blob || !blob.size) throw new Error(tr("errors.empty"));
    const filename = F.PdfOptions.filename(options);
    const result = { blob, filename };
    if (options.debug) {
      result.debug = await analyzeBlob(blob, docDefinition, report, options, filename);
    }
    return result;
  }

  window.Focus = window.Focus || {};
  window.Focus.Pdf = {
    exportPdf,
    version: window.Focus.PdfLoader ? window.Focus.PdfLoader.VERSION : "0.3.16"
  };
})();
