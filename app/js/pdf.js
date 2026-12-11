/* =========================================================================
 * Focus.Pdf — local PDF "Progress & Analytics Report" builder (jsPDF bundled)
 * -------------------------------------------------------------------------
 * Data flow:  raw records -> Focus.Stats (metrics + insights engine)
 *             -> this presentation layer -> a polished, paginated PDF.
 *
 * The renderer never computes analytics itself: it consumes the structured
 * insights produced by Focus.Stats (volumeInsights, monthlyInsights,
 * comparisonInsights, measurementInsights, consistencyInsights, execSummary,
 * keyTakeaways) and only draws them. Statements are therefore always backed
 * by the data — no sentences are invented here.
 *
 * Layout: a small page-flow engine tracks the current Y cursor. Every block
 * (section, text, KPI card, insight box, chart, table) reserves its height
 * up front via ensure() and is pushed to a continuation page when it would
 * not fit, so content never collides and charts never get clipped.
 *
 * Charts stay vector (jsPDF primitives) so they remain sharp when zoomed.
 * Pass opts.debug = true to receive layout telemetry for tests:
 *   { pages, pageYUsed, warnings, elements }
 * ========================================================================= */
(function () {
  "use strict";
  const S = window.Focus.Stats;

  const INK = {
    dark: "#202437", accent: "#6366F1", accent2: "#8B5CF6",
    success: "#15845D", warn: "#B7791F", danger: "#C94A4A", info: "#087FA8",
    muted: "#838A9A", secondary: "#596174", light: "#F7F8FC", surface: "#F7F8FC",
    grid: "#E9EBF2", border: "#E3E6EF", soft: "#EEF0FF", white: "#FFFFFF"
  };
  // Print-friendly report palette (spec §7.3). INK stays as the code alias.
  const REPORT_COLORS = INK;
  const PAGE = {
    width: 595.28, height: 841.89,
    marginLeft: 44, marginRight: 44, marginTop: 42, marginBottom: 42,
    footerHeight: 56
  };
  const TYPE = {
    coverTitle: 30, coverSub: 11, section: 18, subsection: 11,
    kpiValue: 18, kpiLabel: 8.5, body: 9.5, insightTitle: 9.5,
    insightBody: 8.5, tableHead: 8, tableBody: 8.5, axis: 7.5,
    footnote: 7.5, footer: 7.5
  };
  const SPACE = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, cover: 32 };

  function hexToRgb(h) {
    const s = h.replace("#", "");
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function niceMax(v) {
    if (v <= 5) return 5;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    return (steps.find((s) => f <= s) || 10) * p;
  }

  function compact(n) {
    if (n == null || !isFinite(n)) return "0";
    return n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(0) + "k" : String(Math.round(n));
  }

  // Bundled Unicode font (DejaVu Sans) makes symbols/emoji-like glyphs and
  // proper dashes/quotes render; without it we fall back to built-in helvetica.
  const USE_FONT = !!(window.FocusFonts && window.FocusFonts.dejavu_sans && window.FocusFonts.dejavu_sans_bold);
  const FONT = "FocusUI";
  // Code points DejaVu Sans actually contains, beyond ASCII + Latin-1 basics.
  const SAFE_POINTS = new Set([0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2190, 0x2191, 0x2192, 0x2193, 0x2605, 0x2713, 0x2717, 0x26A0, 0x2665, 0x25C6]);

  /**
   * Strip anything the active font cannot render (emoji without a glyph would
   * print as a hollow box). Keeps ASCII + the Latin-1 basics + the safe symbol
   * set; normalises curly quotes to straight ones when the font is unavailable.
   */
  function pdfSafe(t) {
    let s = String(t == null ? "" : t);
    if (!USE_FONT) {
      s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
    }
    let out = "";
    let dropped = 0;
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if ((c >= 0x20 && c <= 0x7E) || c === 0xA9 || c === 0xAE || c === 0xB0 || c === 0xB7 ||
          (USE_FONT && SAFE_POINTS.has(c))) {
        out += ch;
      } else if (c === 0x0A || c === 0x0D || c === 0x09) {
        out += " ";
      } else {
        dropped++;
      }
    }
    if (dropped > 0 && typeof fontFallbacks === "object" && fontFallbacks) fontFallbacks.dropped += dropped;
    return out;
  }

  function toneColor(tone) {
    return tone === "positive" ? INK.success
      : tone === "negative" ? INK.danger
      : tone === "warn" ? INK.warn
      : tone === "info" ? INK.info
      : tone === "accent" ? INK.accent
      : tone === "accent2" ? INK.accent2
      : INK.muted;
  }

  /**
   * Build the report. Returns { blob, filename } (never downloads itself).
   * opts: { year, compareYear, debug }
   */
  function exportPdf(opts = {}) {
    const jsPDF = window.jspdf.jsPDF;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    // Embed the bundled Unicode font when available (symbols, dashes, quotes).
    if (USE_FONT) {
      try {
        doc.addFileToVFS("DejaVuSans.ttf", window.FocusFonts.dejavu_sans);
        doc.addFont("DejaVuSans.ttf", FONT, "normal");
        doc.addFileToVFS("DejaVuSans-Bold.ttf", window.FocusFonts.dejavu_sans_bold);
        doc.addFont("DejaVuSans-Bold.ttf", FONT, "bold");
      } catch (e) {
        // fall back to the built-in helvetica family
      }
    }
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const M = PAGE.marginLeft;
    const CW = W - PAGE.marginLeft - PAGE.marginRight;
    const FOOTER_H = PAGE.footerHeight;
    const TOP_SAFE = PAGE.marginTop;
    const debug = opts.debug === true;

    /* ---------------- page-flow engine ---------------- */

    let page = 1;
    let y = 0;
    let curTitle = "", curSub = "";
    const pageYUsed = [0];
    const warnings = [];
    const elements = [];
    const collisions = [];
    const missing = [];
    const fontFallbacks = { dropped: 0 };

    function track(x, yy, w, h, name, type) {
      const el = { page, x: Math.round(x), y: Math.round(yy), w: Math.round(w), h: Math.round(h), name, type: type || "block" };
      if (debug) elements.push(el);
      if (x < M - 0.5) warnings.push("margin-left: " + name + " (page " + page + ") x=" + Math.round(x));
      if (x + w > M + CW + 0.5) warnings.push("margin-right: " + name + " (page " + page + ") right=" + Math.round(x + w));
      if (yy < TOP_SAFE - 0.5 && page > 1) warnings.push("margin-top: " + name + " (page " + page + ") y=" + Math.round(yy));
      if (yy + h > H - FOOTER_H + 0.5) warnings.push("footer-overlap: " + name + " (page " + page + ") bottom=" + Math.round(yy + h));
      if (w <= 0 || h <= 0) warnings.push("invalid-size: " + name + " w=" + w + " h=" + h);
      return el;
    }

    function header(title, sub) {
      doc.setFillColor(...hexToRgb(INK.white));
      doc.rect(0, 0, W, 62, "F");
      doc.setFont(FONT, "bold");
      doc.setFontSize(13);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(title), M, 34);
      doc.setFont(FONT, "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      doc.text(pdfSafe(sub), M, 48);
      doc.setFillColor(...hexToRgb(INK.accent));
      doc.rect(0, 62, W, 2, "F");
    }

    function footer() {
      doc.setFontSize(TYPE.footer);
      doc.setTextColor(...hexToRgb(INK.muted));
      doc.text("Focus - generated locally on this device", M, H - 22);
      doc.text("Page " + page, W - M, H - 22, { align: "right" });
    }

    /** Start a new page with the standard band. */
    function beginPage(title, sub) {
      doc.addPage();
      page++;
      header(title, sub);
      footer();
      y = 116;
      curTitle = title;
      curSub = sub;
      pageYUsed[page] = y;
    }

    /** Move to a continuation page if `h` does not fit below the cursor. */
    function ensure(h) {
      if (y + h > H - FOOTER_H) {
        beginPage(curTitle, curSub + "  -  continued");
      }
    }

    function wrap(text, maxW) {
      return doc.splitTextToSize(pdfSafe(text), maxW);
    }

    /* ---------------- rich text (selective **bold** emphasis) ----------------
     * jsPDF's splitTextToSize cannot measure styled segments, so emphasis is
     * done here: text split on ** markers, wrapped by real glyph widths, and
     * drawn segment by segment. Bodies keep their exact data; bold is used
     * sparingly for the 1-3 key numbers per statement. */

    function richSegments(text) {
      const parts = String(text).split("**");
      const out = [];
      parts.forEach((p, i) => {
        if (!p) return;
        out.push({ t: pdfSafe(p), b: i % 2 === 1 });
      });
      return out;
    }

    function segW(seg, size) {
      doc.setFont(FONT, seg.b ? "bold" : "normal");
      doc.setFontSize(size);
      return doc.getTextWidth(seg.t);
    }

    /** Wrap rich segments into lines of {t, b} tokens, measured per glyph run. */
    function richWrap(segs, maxW, size) {
      const lines = [];
      let line = [], lineW = 0;
      const pushTok = (t, w) => {
        if (line.length && lineW + w > maxW) {
          lines.push(line);
          line = [];
          lineW = 0;
        }
        if (!line.length && /^\s/.test(t.t)) return;
        line.push(t);
        lineW += w;
      };
      for (const seg of segs) {
        const tokens = seg.t.split(/(\s+)/).filter((w) => w.length > 0);
        for (let tok of tokens) {
          if (/^\s+$/.test(tok)) {
            pushTok({ t: " ", b: seg.b }, segW({ t: " ", b: seg.b }, size));
            continue;
          }
          let t = { t: tok, b: seg.b };
          let w = segW(t, size);
          if (w <= maxW) {
            pushTok(t, w);
          } else {
            let part = "";
            for (const ch of tok) {
              const trial = part + ch;
              if (segW({ t: trial, b: seg.b }, size) > maxW && part) {
                pushTok({ t: part, b: seg.b }, segW({ t: part, b: seg.b }, size));
                part = ch;
              } else {
                part = trial;
              }
            }
            if (part) pushTok({ t: part, b: seg.b }, segW({ t: part, b: seg.b }, size));
          }
        }
      }
      if (line.length) lines.push(line);
      return lines;
    }

    /** Draw rich lines starting at baseline yTop; returns the block height. */
    function drawRich(lines, x, yTop, size, color, leading) {
      const lh = size * (leading || 1.4);
      lines.forEach((ln, li) => {
        let cx = x;
        for (const seg of ln) {
          doc.setFont(FONT, seg.b ? "bold" : "normal");
          doc.setFontSize(size);
          doc.setTextColor(...hexToRgb(color));
          doc.text(seg.t, cx, yTop + li * lh);
          cx += doc.getTextWidth(seg.t);
        }
      });
      return lines.length * lh;
    }

    /** Block-level rich text (paragraph with **bold** emphasis). */
    function addRich(text, o = {}) {
      const size = o.size || 9;
      const leading = o.leading || 1.5;
      const maxW = o.maxW || CW;
      const x = o.x == null ? M : o.x;
      const lines = richWrap(richSegments(text), maxW, size);
      const lh = size * leading;
      ensure(lines.length * lh + 4);
      drawRich(lines, x, y + size, size, o.color || INK.dark, leading);
      track(x, y, maxW, lines.length * lh, "rich:" + String(text).slice(0, 24));
      y += lines.length * lh + 4;
      return lines.length;
    }

    /** Finalize the document: telemetry + blob + filename. */
    function finish() {
      // Real per-page usage comes from the drawn elements, not the start-of-page
      // cursor (which only records 116 at each beginPage).
      const perPageMax = {};
      elements.forEach((e) => {
        perPageMax[e.page] = Math.max(perPageMax[e.page] || 0, e.y + e.h);
      });
      const pageYUsedOut = [];
      for (let p = 1; p <= page; p++) pageYUsedOut.push(Math.round(perPageMax[p] || 0));
      pageYUsedOut.forEach((used, i) => {
        if (used > H - FOOTER_H + 1) {
          warnings.push("page " + (i + 1) + " content reached y=" + used + " (limit " + Math.round(H - FOOTER_H) + ")");
        }
      });
      if (fontFallbacks.dropped > 0) {
        warnings.push("font-fallback: " + fontFallbacks.dropped + " unsupported char(s) stripped (see EXPORT-GUIDELINES §7.4)");
      }
      // Sibling overlap check (independent blocks only; parent-child allowed
      // via type "container" which we do not emit as overlapping).
      if (debug) {
        const byPage = {};
        elements.forEach((e) => { (byPage[e.page] = byPage[e.page] || []).push(e); });
        Object.keys(byPage).forEach((p) => {
          const list = byPage[p];
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              const a = list[i], b = list[j];
              const overlapX = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
              const overlapY = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
              if (overlapX > 2 && overlapY > 2) {
                const names = [a.name, b.name].join(" <> ");
                // Insight/chart internals are drawn inside their own tracked box;
                // only flag overlaps between top-level differing blocks.
                if (a.name !== b.name) collisions.push("page " + p + ": " + names);
              }
            }
          }
        });
      }
      const blob = doc.output("blob");
      const filename = "focus-report-" + year + (compareYear ? "-vs-" + compareYear : "") + ".pdf";
      const result = { blob, filename };
      if (debug) {
        result.debug = {
          pages: page,
          pageYUsed: pageYUsedOut,
          maxYUsed: Math.max(...pageYUsedOut),
          warnings,
          collisions,
          missing,
          fontFallbacks: { dropped: fontFallbacks.dropped },
          pageSize: { w: Math.round(W * 100) / 100, h: Math.round(H * 100) / 100 },
          bounds: { left: M, right: Math.round((M + CW) * 100) / 100, top: TOP_SAFE, bottom: Math.round((H - FOOTER_H) * 100) / 100 },
          elements
        };
      }
      return result;
    }

    /* ---------------- reusable blocks ---------------- */

    function addSection(num, title, sub) {
      // Keep-with-next: heading + at least 70pt of following content move together.
      ensure(60 + 70);
      doc.setFillColor(...hexToRgb(INK.accent));
      doc.roundedRect(M, y, 22, 22, 4, 4, "F");
      doc.setFont(FONT, "bold");
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text(String(num), M + 11, y + 15, { align: "center" });
      doc.setFontSize(TYPE.section);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(title), M + 32, y + 15);
      if (sub) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(TYPE.insightBody);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(pdfSafe(sub), M + 32, y + 28);
      }
      doc.setDrawColor(...hexToRgb(INK.border));
      doc.setLineWidth(0.8);
      doc.line(M, y + 40, M + CW, y + 40);
      track(M, y, CW, 46, "section:" + num, "section");
      y += 54;
    }

    function addText(text, o = {}) {
      const size = o.size || 9.5;
      const leading = o.leading || 1.45;
      const maxW = o.maxW || CW;
      const x = o.x == null ? M : o.x;
      const lines = wrap(text, maxW);
      const lh = size * leading;
      ensure(lines.length * lh + 4);
      doc.setFont(FONT, o.bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...hexToRgb(o.color || INK.dark));
      doc.text(lines, x, y + size);
      track(x, y, maxW, lines.length * lh, "text:" + String(text).slice(0, 24));
      y += lines.length * lh + 4;
      return lines.length;
    }

    // Emoji-like glyphs (DejaVu) shown beside each insight, by tone.
    const INS_ICON = { positive: "\u2713", warn: "\u26A0", negative: "\u2717", info: "\u2192", neutral: "\u2022", accent: "\u2605", accent2: "\u2605" };

    /** Measured height of one insight card (must match addInsight's drawing). */
    function insightH(ins, o = {}) {
      const bodySize = o.bodySize || 8.5;
      const titleSize = o.titleSize || 9;
      const pad = o.pad || 12;
      const maxW = (o.maxW || CW) - 32;
      const bodyLines = richWrap(richSegments(ins.body), maxW, bodySize);
      return pad + titleSize * 1.4 + bodyLines.length * bodySize * 1.45 + pad;
    }

    /** A slim block: colored accent bar, tone icon, bold title line, wrapped body. */
    function addInsight(ins, o = {}) {
      const tc = toneColor(ins.tone);
      const titleSize = o.titleSize || 9;
      const bodySize = o.bodySize || 8.5;
      const pad = o.pad || 12;
      const bodyLines = richWrap(richSegments(ins.body), (o.maxW || CW) - 32, bodySize);
      const h = insightH(ins, o);
      ensure(h);
      doc.setFillColor(...hexToRgb(INK.light));
      doc.roundedRect(M, y, CW, h, 5, 5, "F");
      doc.setFillColor(...hexToRgb(tc));
      doc.roundedRect(M, y, 3.5, h, 1.75, 1.75, "F");
      const icon = USE_FONT ? (INS_ICON[ins.tone] || "") : "";
      const titleBaseline = y + pad + titleSize * 0.9;
      doc.setFont(FONT, "bold");
      doc.setFontSize(titleSize);
      let tx = M + 14;
      if (icon) {
        doc.setTextColor(...hexToRgb(tc));
        doc.text(icon, tx, titleBaseline);
        tx += doc.getTextWidth(icon) + 5;
      }
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(String(ins.title)), tx, titleBaseline);
      drawRich(bodyLines, M + 14, y + pad + titleSize * 1.4 + bodySize, bodySize, INK.muted, 1.45);
      track(M, y, CW, h, "insight:" + ins.type + ":" + String(ins.metric));
      y += h + 9;
      return h;
    }

    /** Small card: value (+unit), optional delta, label. Used in 2/4-col grids. */
    function drawKpiCard(x, yy, w, h, it) {
      doc.setFillColor(...hexToRgb(INK.surface));
      doc.roundedRect(x, yy, w, h, 6, 6, "F");
      doc.setDrawColor(...hexToRgb(INK.border));
      doc.setLineWidth(0.5);
      doc.roundedRect(x, yy, w, h, 6, 6, "S");
      doc.setFillColor(...hexToRgb(it.tone ? toneColor(it.tone) : INK.accent));
      doc.roundedRect(x, yy, 3, h, 1.5, 1.5, "F");
      // value + unit on one line
      doc.setFont(FONT, "bold");
      doc.setFontSize(TYPE.kpiValue);
      doc.setTextColor(...hexToRgb(INK.dark));
      const vx = x + 12;
      doc.text(pdfSafe(String(it.value)), vx, yy + 23);
      let vw = doc.getTextWidth(pdfSafe(String(it.value)));
      if (it.unit) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(pdfSafe(String(it.unit)), vx + vw + 5, yy + 20);
      }
      // delta (comparison) line
      if (it.delta) {
        const dcol = it.delta.tone === "pos" ? INK.success : it.delta.tone === "neg" ? INK.danger : INK.muted;
        doc.setFont(FONT, "bold");
        doc.setFontSize(7);
        doc.setTextColor(...hexToRgb(dcol));
        doc.text(pdfSafe(it.delta.text), vx, yy + 33);
      }
      // label
      doc.setFont(FONT, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      doc.text(pdfSafe(String(it.label)), vx, yy + 47);
      track(x, yy, w, h, "kpi:" + String(it.label));
    }

    /** One row of 2-col KPI cards. */
    function addKpiRow(items) {
      const w = (CW - 14) / 2;
      const h = 54;
      ensure(h + 14);
      items.forEach((it, i) => drawKpiCard(M + (i % 2) * (w + 14), y, w, h, it));
      y += h + 14;
    }

    /** One row of 4-col KPI cards. */
    function addKpiQuad(items) {
      const gap = 12;
      const w = (CW - gap * 3) / 4;
      const h = 58;
      ensure(h + 12);
      items.forEach((it, i) => drawKpiCard(M + i * (w + gap), y, w, h, it));
      y += h + 12;
    }

    function addTable(headers, rows, opts = {}) {
      const widths = opts.widths || headers.map(() => CW / headers.length);
      const align = opts.align || headers.map(() => "left");
      const rowH = opts.rowH || 15;
      const footer = opts.footer;
      const totalW = widths.reduce((a, b) => a + b, 0);
      const h = rowH * (rows.length + (footer ? 2 : 1)) + 4;
      ensure(h);
      const x = M + (CW - totalW) / 2;
      doc.setFillColor(...hexToRgb(INK.dark));
      doc.rect(x, y, totalW, rowH, "F");
      doc.setFont(FONT, "bold");
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      let cx = x;
      headers.forEach((hd, i) => {
        doc.text(pdfSafe(hd), align[i] === "right" ? cx + widths[i] - 8 : cx + 8, y + rowH - 5,
          align[i] === "right" ? { align: "right" } : undefined);
        cx += widths[i];
      });
      rows.forEach((row, ri) => {
        const yy = y + rowH * (ri + 1);
        if (ri % 2 === 1) {
          doc.setFillColor(...hexToRgb(INK.light));
          doc.rect(x, yy, totalW, rowH, "F");
        }
        doc.setFont(FONT, "normal");
        doc.setFontSize(8);
        doc.setTextColor(...hexToRgb(INK.dark));
        cx = x;
        row.forEach((cell, i) => {
          doc.text(pdfSafe(String(cell)), align[i] === "right" ? cx + widths[i] - 8 : cx + 8, yy + rowH - 5,
            align[i] === "right" ? { align: "right" } : undefined);
          cx += widths[i];
        });
        doc.setDrawColor(...hexToRgb(INK.grid));
        doc.setLineWidth(0.4);
        doc.line(x, yy, x + totalW, yy);
      });
      if (footer) {
        const yy = y + rowH * (rows.length + 1);
        doc.setFillColor(...hexToRgb(INK.light));
        doc.rect(x, yy, totalW, rowH, "F");
        doc.setFont(FONT, "bold");
        doc.setFontSize(8);
        doc.setTextColor(...hexToRgb(INK.dark));
        cx = x;
        footer.forEach((cell, i) => {
          doc.text(pdfSafe(String(cell)), align[i] === "right" ? cx + widths[i] - 8 : cx + 8, yy + rowH - 5,
            align[i] === "right" ? { align: "right" } : undefined);
          cx += widths[i];
        });
      }
      doc.setDrawColor(...hexToRgb(INK.grid));
      doc.setLineWidth(0.8);
      doc.line(x, y + rowH * (rows.length + (footer ? 2 : 1)), x + totalW, y + rowH * (rows.length + (footer ? 2 : 1)));
      track(x, y, totalW, h, "table:" + String(headers[0]));
      y += h + 10;
    }

    /**
     * Reserve space for a chart (title + plot + caption), draw it, and keep
     * the caption attached. `render(x, y, w, h)` draws the chart with its
     * own title inside the reserved block.
     */
    function addChart(render, height, caption) {
      // AXIS reserves dedicated space for the x-axis labels below the plot so
      // captions/callouts can never cover them (Measurements fix).
      const AXIS = 16;
      const capLines = caption ? richWrap(richSegments(caption), CW - 24, 8).length : 0;
      const capH = capLines ? capLines * 8 * 1.4 + 18 : 0;
      const total = 26 + height + AXIS + capH;
      ensure(total);
      render(M, y + 26, CW, height);
      y += 26 + height + AXIS;
      if (caption) {
        // The caption is presented as an "analyst note": a tinted box under the
        // chart so the commentary never collides with the plot or the next block.
        const lines = richWrap(richSegments(caption), CW - 24, 8);
        const boxH = lines.length * 8 * 1.4 + 16;
        doc.setFillColor(...hexToRgb(INK.light));
        doc.roundedRect(M, y, CW, boxH, 4, 4, "F");
        doc.setFillColor(...hexToRgb(INK.accent));
        doc.roundedRect(M, y, 2.5, boxH, 1.25, 1.25, "F");
        drawRich(lines, M + 12, y + 15, 8, INK.muted, 1.4);
        y += boxH + 8;
      }
      return total;
    }

    /* ---------------- charts ---------------- */

    function barChart(x, y, w, h, labels, series, opts = {}) {
      const title = opts.title || "";
      const unit = opts.unit || "";
      const fmt = opts.fmt || ((v) => String(Math.round(v)));
      const max = Math.max(1, ...series.flatMap((s) => s.values).filter((v) => v != null && isFinite(v)));
      const nice = niceMax(max);
      const n = labels.length;
      const groupW = w / n;
      const barW = Math.max(2.5, Math.min(16, (groupW - 6) / series.length));
      const yBase = y + h;
      const manySeries = series.length > 1;

      // Title (left) with its unit inline right after — the unit can never
      // collide with the legend, which owns the top-right corner.
      doc.setFont(FONT, "bold");
      doc.setFontSize(10);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(title), x, y - 8);
      if (unit) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(pdfSafe(unit), x + doc.getTextWidth(pdfSafe(title)) + 7, y - 8);
      }
      if (manySeries) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(8);
        let lx = x + w;
        series.slice().reverse().forEach((s) => {
          const tw = doc.getTextWidth(pdfSafe(s.name));
          lx -= tw;
          doc.setTextColor(...hexToRgb(INK.dark));
          doc.text(pdfSafe(s.name), lx, y - 8);
          lx -= 7;
          doc.setFillColor(...hexToRgb(s.color));
          doc.rect(lx, y - 13, 8, 8, "F");
          lx -= 13;
        });
      }

      doc.setDrawColor(...hexToRgb(INK.grid));
      doc.setLineWidth(0.5);
      doc.setFont(FONT, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      for (let i = 0; i <= 4; i++) {
        const yy = yBase - (h * i) / 4;
        doc.line(x, yy, x + w, yy);
        doc.text(compact((nice * i) / 4), x - 4, yy + 2, { align: "right" });
      }

      series.forEach((s, si) => {
        s.values.forEach((v, i) => {
          if (v == null || !isFinite(v) || v <= 0) return;
          const bh = Math.max(1.5, (v / nice) * h);
          const groupCx = x + i * groupW + groupW / 2;
          const total = series.length * barW + (series.length - 1) * 3;
          const bx = groupCx - total / 2 + si * (barW + 3);
          // The fill color must be re-set before every bar: the value-label
          // text below switches the active fill (white "1. g") and would
          // otherwise make every later bar invisible.
          doc.setFillColor(...hexToRgb(s.color));
          doc.roundedRect(bx, yBase - bh, barW, bh, 1.5, 1.5, "F");
          // Value labels: centered inside the bar when it has real room (tall
          // enough, and not wider than the bar), otherwise placed just above
          // the bar in dark ink. The decision uses the label's actual measured
          // width, so it adapts to any dataset. Skipped for zero months and
          // for grouped (comparison) series.
          if (!manySeries) {
            const label = fmt(v);
            doc.setFont(FONT, "bold");
            doc.setFontSize(7.5);
            const lw = doc.getTextWidth(label);
            const cx = bx + barW / 2;
            if (bh >= 13.5 && lw <= barW + 4) {
              doc.setTextColor(255, 255, 255);
              doc.text(label, cx, yBase - bh / 2 + 2.8, { align: "center" });
            } else {
              doc.setTextColor(...hexToRgb(INK.dark));
              doc.text(label, cx, yBase - bh - 3, { align: "center" });
            }
          }
        });
      });

      const every = n > 26 ? 4 : n > 13 ? 3 : n > 8 ? 2 : 1;
      doc.setFont(FONT, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      labels.forEach((lb, i) => {
        if (i % every !== 0 && i !== n - 1) return;
        doc.text(pdfSafe(String(lb)), x + i * groupW + groupW / 2, yBase + 11, { align: "center" });
      });
      track(x, y - 20, w, h + 34, "bar:" + String(title));
    }

    function lineChart(x, y, w, h, labels, series, opts = {}) {
      const title = opts.title || "";
      const unit = opts.unit || "";
      const max = Math.max(1, ...series.flatMap((s) => s.values).filter((v) => v != null && isFinite(v)));
      const nice = niceMax(max);
      const n = labels.length;
      const yBase = y + h;
      const manySeries = series.length > 1;

      // Title (left) with its unit inline; the legend owns the top-right.
      doc.setFont(FONT, "bold");
      doc.setFontSize(10);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(title), x, y - 8);
      if (unit) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(pdfSafe(unit), x + doc.getTextWidth(pdfSafe(title)) + 7, y - 8);
      }
      if (manySeries) {
        doc.setFont(FONT, "normal");
        doc.setFontSize(8);
        let lx = x + w;
        series.slice().reverse().forEach((s) => {
          const tw = doc.getTextWidth(pdfSafe(s.name));
          lx -= tw;
          doc.setTextColor(...hexToRgb(INK.dark));
          doc.text(pdfSafe(s.name), lx, y - 8);
          lx -= 7;
          doc.setFillColor(...hexToRgb(s.color));
          doc.rect(lx, y - 13, 8, 8, "F");
          lx -= 13;
        });
      }

      doc.setDrawColor(...hexToRgb(INK.grid));
      doc.setLineWidth(0.5);
      doc.setFont(FONT, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      for (let i = 0; i <= 4; i++) {
        const yy = yBase - (h * i) / 4;
        doc.line(x, yy, x + w, yy);
        doc.text(compact((nice * i) / 4), x - 4, yy + 2, { align: "right" });
      }

      series.forEach((s) => {
        const pts = s.values.map((v, i) => [
          x + (n === 1 ? w / 2 : (i * w) / (n - 1)),
          yBase - (Math.max(0, v == null ? 0 : Number(v)) / nice) * h
        ]);
        if (pts.length > 1) {
          // Area fill is optional and always kept faint so lines stay readable
          // (noFill is used for the cumulative comparison, where two fills would
          // fight each other).
          if (!opts.noFill) {
            const startX = pts[0][0], startY = yBase;
            const area = [[0, pts[0][1] - startY]];
            for (let i = 1; i < pts.length; i++) area.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
            area.push([0, yBase - pts[pts.length - 1][1]]);
            doc.setFillColor(...hexToRgb(s.color), 0.08);
            doc.lines(area, startX, startY, [1, 1], "F", true);
          }
          const line = pts.slice(1).map(([px, py], i) => [px - pts[i][0], py - pts[i][1]]);
          doc.setDrawColor(...hexToRgb(s.color));
          doc.setLineWidth(1.4);
          doc.setLineCap("round");
          doc.lines(line, pts[0][0], pts[0][1], [1, 1], "S");
          doc.setLineCap("butt");
        }
        if (n <= 12) {
          doc.setFillColor(...hexToRgb(s.color));
          pts.forEach((p) => doc.circle(p[0], p[1], 1.6, "F"));
        }
      });

      const every = n > 26 ? 4 : n > 13 ? 3 : n > 8 ? 2 : 1;
      doc.setFont(FONT, "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      labels.forEach((lb, i) => {
        if (i % every !== 0 && i !== n - 1) return;
        doc.text(pdfSafe(String(lb)), x + (n === 1 ? w / 2 : (i * w) / (n - 1)), yBase + 11, { align: "center" });
      });
      track(x, y - 20, w, h + 34, "line:" + String(title));
    }

    /** Donut (with center total + right legend) for composition data. */
    function donutChart(x, cy, r, slices, opts = {}) {
      const total = slices.reduce((s, sl) => s + sl.value, 0);
      if (!total) return;
      const rIn = r * 0.62;
      const seg = 18;
      let a0 = -Math.PI / 2;
      slices.forEach((sl) => {
        const a1 = a0 + (sl.value / total) * Math.PI * 2;
        const pts = [];
        for (let i = 0; i <= seg; i++) {
          const a = a0 + ((a1 - a0) * i) / seg;
          pts.push([x + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        for (let i = seg; i >= 0; i--) {
          const a = a0 + ((a1 - a0) * i) / seg;
          pts.push([x + rIn * Math.cos(a), cy + rIn * Math.sin(a)]);
        }
        const segs = [];
        for (let i = 1; i < pts.length; i++) segs.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
        doc.setFillColor(...hexToRgb(sl.color));
        doc.lines(segs, pts[0][0], pts[0][1], [1, 1], "F", true);
        a0 = a1;
      });
      doc.setFont(FONT, "bold");
      doc.setFontSize(11);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(String(total), x, cy - 2, { align: "center" });
      doc.setFont(FONT, "normal");
      doc.setFontSize(7);
      doc.setTextColor(...hexToRgb(INK.muted));
      doc.text(pdfSafe(opts.centerLabel || "sessions"), x, cy + 8, { align: "center" });

      let ly = cy - r + 5;
      doc.setFontSize(7.5);
      slices.forEach((sl) => {
        doc.setFillColor(...hexToRgb(sl.color));
        doc.rect(x + r + 18, ly - 5, 7, 7, "F");
        doc.setFont(FONT, "normal");
        doc.setTextColor(...hexToRgb(INK.dark));
        doc.text(pdfSafe(sl.label), x + r + 30, ly);
        const pct = Math.round((sl.value / total) * 100);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(pct + "%", x + r + 30 + doc.getTextWidth(pdfSafe(sl.label)) + 8, ly);
        ly += 13;
      });
      track(x - r, cy - r, r * 2, r * 2, "donut");
    }

    /** Year activity heatmap: weeks x days (configured weekday order), colored by intensity. */
    function heatmapChart(x, y, w, h, grid, opts = {}) {
      const weekStartsOn = opts.weekStartsOn === "sunday" ? "sunday" : "monday";
      const weekdays = S.weekdayLabels(weekStartsOn);
      const nW = grid.weeks.length;
      const cellW = w / nW;
      const cellH = 8.5;
      const levels = [
        [238, 240, 248],
        [199, 210, 254],
        [165, 180, 252],
        [129, 140, 248],
        [99, 102, 241]
      ];
      doc.setFont(FONT, "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      grid.monthAtWeek.forEach((m, wi) => {
        if (m && (!grid.monthAtWeek[wi - 1] || grid.monthAtWeek[wi - 1].month !== m.month)) {
          doc.text(m.label, x + wi * cellW + cellW / 2, y - 4, { align: "center" });
        }
      });
      weekdays.forEach((label, i) => {
        doc.setFont(FONT, "normal");
        doc.setFontSize(5.5);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(label, x - 3, y + i * (cellH + 1.6) + 5.8, { align: "right" });
      });
      grid.weeks.forEach((week, wi) => {
        week.forEach((cell, di) => {
          if (!cell) return;
          const cx = x + wi * cellW + cellW / 2 - 3.4;
          const cyy = y + di * (cellH + 1.6) + cellH / 2 - 3.4;
          doc.setFillColor(...levels[cell.level]);
          doc.roundedRect(cx, cyy, 6.8, 6.8, 1.2, 1.2, "F");
        });
      });
      doc.setFont(FONT, "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(...hexToRgb(INK.muted));
      const legendY = y + 7 * (cellH + 1.6) + 10;
      doc.text("Less", x, legendY + 6);
      let lx = x + 18;
      levels.forEach((c) => {
        doc.setFillColor(...c);
        doc.rect(lx, legendY, 7, 7, "F");
        lx += 11;
      });
      doc.text("More", lx + 2, legendY + 6);
      track(x, y - 10, w, 7 * (cellH + 1.6) + 22, "heatmap");
    }

    /* ---------------- data prep ---------------- */

    const workouts = Focus.Store.workouts;
    const measurements = Focus.Store.measurements;
    const years = S.availableYears(workouts, measurements);
    const year = opts.year || S.yearOf(S.todayISO());
    // A comparison year is only meaningful when it actually contains workouts;
    // otherwise the comparison section would be an empty placeholder.
    const compareYear = opts.compareYear && opts.compareYear !== year && years.includes(opts.compareYear) &&
      workouts.some((w) => S.yearOf(w.date) === opts.compareYear) ? opts.compareYear : null;
    const cmp = compareYear ? S.compareYears(workouts, year, compareYear) : null;
    const ys = S.yearlyStats(workouts, year);
    const ms = S.monthlyStats(workouts, year);
    const st = S.streaks(workouts, S.todayISO());
    const labels = ms.map((m) => m.label);
    const hasWorkouts = ys.workouts > 0;
    const mYearAll = measurements.filter((m) => String(m.date).slice(0, 4) === String(year));
    const hasMeas = mYearAll.length > 0;
    const hasData = hasWorkouts || hasMeas;

    const kpiDelta = (row, fmt) => {
      if (!row || (row.a === 0 && row.b === 0)) return null;
      const pct = S.pctChange(row.a, row.b);
      const diff = row.a - row.b;
      if (diff === 0) return { text: "unchanged", tone: "flat" };
      const sign = diff > 0 ? "+" : "";
      const text = pct != null && pct !== 0 ? sign + Math.round(pct) + "% vs " + compareYear : sign + fmt(diff);
      return { text, tone: diff > 0 ? "pos" : "neg" };
    };

    /* ================= PAGE 1 — COVER ================= */

    // Print-friendly cover: white paper, slim accent bar, ink title.
    doc.setFillColor(...hexToRgb(INK.white));
    doc.rect(0, 0, W, H, "F");
    doc.setFillColor(...hexToRgb(INK.accent));
    doc.rect(0, 0, W, 8, "F");
    doc.setFont(FONT, "bold");
    doc.setFontSize(TYPE.coverSub);
    doc.setTextColor(...hexToRgb(INK.muted));
    doc.text("FOCUS  ·  ANNUAL PROGRESS REPORT", M, 46);
    doc.setFontSize(TYPE.coverTitle);
    doc.setTextColor(...hexToRgb(INK.dark));
    doc.text(String(year) + " Progress Report", M, 84);
    doc.setFont(FONT, "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(...hexToRgb(INK.secondary));
    doc.text("Workout & Fitness Tracker  —  generated " + S.prettyDate(S.todayISO()), M, 106);
    doc.setFontSize(9);
    doc.setTextColor(...hexToRgb(INK.secondary));
    const inYearW = workouts.filter((w) => S.yearOf(w.date) === year);
    if (inYearW.length) {
      const d1 = inYearW.reduce((a, b) => (a.date < b.date ? a : b)).date;
      const d2 = inYearW.reduce((a, b) => (a.date > b.date ? a : b)).date;
      doc.text("Reporting period: " + S.shortDate(d1) + " - " + S.shortDate(d2) + ", " + year, M, 134);
    } else {
      doc.text("Reporting period: January 1 - December 31, " + year, M, 134);
    }
    if (cmp) doc.text("Comparison period: " + compareYear, M, 148);
    doc.setDrawColor(...hexToRgb(INK.border));
    doc.setLineWidth(0.8);
    doc.line(M, 132, M + CW, 132);
    track(M, 20, CW, 116, "cover-head", "header");
    y = 148;

    // Executive summary paragraphs — deliberate breathing room between the
    // heading, each titled paragraph, the KPI row and the key insights.
    doc.setFont(FONT, "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...hexToRgb(INK.accent));
    doc.text("EXECUTIVE SUMMARY", M, y + 8);
    y += 24;
    const paras = S.execSummary(workouts, measurements, year, compareYear);
    paras.forEach((p) => {
      const bodyLines = richWrap(richSegments(p.body), CW, 9.5);
      const bodyH = bodyLines.length * 9.5 * 1.6;
      const h = 18 + bodyH + 10;
      ensure(h);
      doc.setFont(FONT, "bold");
      doc.setFontSize(10);
      doc.setTextColor(...hexToRgb(INK.dark));
      doc.text(pdfSafe(p.title), M, y + 12);
      drawRich(bodyLines, M, y + 29, 9.5, INK.muted, 1.6);
      track(M, y, CW, h, "summary:" + p.title);
      y += h;
    });

    if (hasWorkouts) {
      y += 8;
      // Four highlight KPIs
      const hs = [
        { label: "Workouts", value: S.fmtNum(ys.workouts), unit: "sessions", delta: cmp ? kpiDelta(cmp.totals.workouts, (d) => d + " sessions") : null, tone: "positive" },
        { label: "Active days", value: S.fmtNum(ys.days), unit: "days", delta: cmp ? kpiDelta(cmp.totals.days, (d) => d + " days") : null, tone: "info" },
        { label: "Calories", value: S.fmtNum(ys.calories), unit: "kcal", delta: cmp ? kpiDelta(cmp.totals.calories, (d) => S.fmtNum(d) + " kcal") : null, tone: "warn" },
        { label: "Duration", value: S.fmtNum(ys.duration), unit: "min", delta: cmp ? kpiDelta(cmp.totals.duration, (d) => S.fmtNum(d) + " min") : null, tone: "accent2" }
      ];
      const gap = 12;
      const w4 = (CW - gap * 3) / 4;
      ensure(70);
      hs.forEach((it, i) => drawKpiCard(M + i * (w4 + gap), y, w4, 62, it));
      y += 74;

      // Key insights (top three)
      const take = S.keyTakeaways(workouts, measurements, year, compareYear).slice(0, 3);
      if (take.length) {
        y += 14;
        doc.setFont(FONT, "bold");
        doc.setFontSize(10);
        doc.setTextColor(...hexToRgb(INK.accent));
        doc.text("KEY INSIGHTS", M, y + 8);
        y += 24;
        take.forEach((ins) => {
          const bodyLines = richWrap(richSegments(ins.body), CW - 28, 8.5);
          const h = 12 + bodyLines.length * 8.5 * 1.5;
          ensure(h);
          doc.setFillColor(...hexToRgb(toneColor(ins.tone)));
          doc.circle(M + 4, y + 6.5, 3.2, "F");
          doc.setFont(FONT, "bold");
          doc.setFontSize(9);
          doc.setTextColor(...hexToRgb(INK.dark));
          doc.text(pdfSafe(String(ins.title)), M + 15, y + 9);
          drawRich(bodyLines, M + 15, y + 20, 8.5, INK.muted, 1.5);
          track(M, y, CW, h, "cover-insight:" + ins.title);
          y += h + 5;
        });
      }
    } else if (hasMeas) {
      y += 8;
      addText("No workouts were recorded in " + year + " — this report focuses on your body measurements below.",
        { size: 9, color: INK.muted });
    } else {
      y += 8;
      addText("There is no workout data for " + year + ". Add workouts from the Calendar view and re-export the report.",
        { size: 9, color: INK.muted });
    }
    footer();
    pageYUsed[1] = y;

    /* ================= EMPTY-YEAR SHORT REPORT ================= */

    if (!hasData) {
      beginPage("About this report - " + year, "No workout data yet");
      addSection(1, "About this report", "There is no workout data for " + year);
      addText("This report is generated entirely from your own records - it never estimates or invents numbers. " +
        "Add workouts from the Calendar view (Quick add or a day's panel) and re-export to unlock the full analysis.",
        { size: 9, color: INK.muted });
      y += 8;
      addText("A populated report contains:", { size: 9, bold: true, color: INK.dark });
      [
        "Executive Summary - a narrative reading of the year",
        "Key Performance Indicators - headline metrics with year-over-year context",
        "Progress Analysis - monthly charts with written interpretation",
        "Monthly Performance - one compact table of every month",
        "Year-over-Year - comparison with a previous year when it has data",
        "Measurements - body measurement trends, kept neutral",
        "Consistency & Streaks - a full-year activity heatmap",
        "Key Takeaways - the most important insights to remember"
      ].forEach((t) => {
        ensure(16);
        doc.setFillColor(...hexToRgb(INK.accent));
        doc.circle(M + 4, y + 6, 1.8, "F");
        addText(t, { size: 8.5, color: INK.dark, maxW: CW - 16, x: M + 14 });
      });
      footer();
      pageYUsed[page] = y;
      return finish();
    }

    /* ================= SECTION 1 — EXECUTIVE SUMMARY ================= */

    beginPage("Executive Summary - " + year, "What the numbers mean, in plain language");
    addSection(1, "Executive Summary", "A narrative reading of your training year");
    const vol = S.volumeInsights(workouts, year);
    const cons = S.consistencyInsights(workouts, year);
    const meas = S.measurementInsights(measurements, year);
    const mi = S.monthlyInsights(workouts, year);
    {
      addText("This section turns the raw totals into a readable story. Every statement below is computed from your records - nothing is estimated or assumed.", { size: 8.5, color: INK.muted });
      y += 12;
      const measSorted = meas.slice().sort((a, b) => Math.abs(b.magnitude || 0) - Math.abs(a.magnitude || 0));
      const groups = [
        ["Volume", vol.slice(0, 2)],
        ["Consistency", cons.slice(0, 2)],
        ["Month by month", mi.slice(0, 2)],
        ["Body measurements", measSorted.slice(0, 3)]
      ];
      groups.forEach(([label, items]) => {
        if (!items.length) return;
        addText(label, { size: 9.5, bold: true, color: INK.dark });
        y += 3;
        items.forEach((i) => addInsight(i));
        y += 8;
      });
    }

    /* ================= SECTION 2 — KEY PERFORMANCE INDICATORS ================= */

    if (hasWorkouts) {
    beginPage("Key Performance Indicators - " + year, "Headline metrics with year-over-year context where available");
    addSection(2, "Key Performance Indicators", hasWorkouts ? "Your headline numbers for " + year : "Headline numbers");
    if (!hasWorkouts) {
      addText("No workout data for " + year + ".");
    } else {
      addKpiQuad([
        { label: "Workouts", value: S.fmtNum(ys.workouts), unit: "sessions", delta: cmp ? kpiDelta(cmp.totals.workouts, (d) => d + " sessions") : null, tone: "accent" },
        { label: "Active days", value: S.fmtNum(ys.days), unit: "days", delta: cmp ? kpiDelta(cmp.totals.days, (d) => d + " days") : null, tone: "info" },
        { label: "Total calories", value: S.fmtNum(ys.calories), unit: "kcal", delta: cmp ? kpiDelta(cmp.totals.calories, (d) => S.fmtNum(d) + " kcal") : null, tone: "warn" },
        { label: "Total duration", value: S.fmtNum(ys.duration), unit: "min", delta: cmp ? kpiDelta(cmp.totals.duration, (d) => S.fmtNum(d) + " min") : null, tone: "accent2" }
      ]);
      addKpiQuad([
        { label: "Avg calories / workout", value: ys.workouts ? S.fmtNum(Math.round(ys.avgCal)) : "—", unit: "kcal", tone: "success" },
        { label: "Avg duration / workout", value: ys.workouts ? S.fmtNum(Math.round(ys.avgDur)) : "—", unit: "min", tone: "success" },
        { label: "Current streak", value: st.current, unit: st.current === 1 ? "day" : "days", tone: "info" },
        { label: "Longest streak", value: ys.longestStreak, unit: ys.longestStreak === 1 ? "day" : "days", tone: "info" }
      ]);
      y += 2;
      addText(compareYear
        ? "Changes are shown against " + compareYear + " when a comparison year with data was selected."
        : "No comparison year was available, so changes are not shown.",
        { size: 7.5, color: INK.muted });
      // Training mix (composition). typeBreakdown counts each selected type on
      // a workout (multi-type workouts appear once per type), so the total here
      // is "type mentions", never the raw workout count — the labels say so.
      // When "Other" is already one of the leading categories, the remaining
      // tail is folded into it so the legend never shows two "Other" entries.
      const tb = S.typeBreakdown(workouts, year);
      if (tb.length) {
        y += 10;
        const donutColors = [INK.accent, INK.success, INK.info, INK.warn, INK.accent2, INK.danger, INK.muted];
        const top = tb.slice(0, 6);
        const rest = tb.slice(6);
        const slices = top.map((t, i) => ({ label: t.type, value: t.count, color: donutColors[i % donutColors.length] }));
        if (rest.length) {
          const other = slices.find((s) => s.label === "Other");
          const tail = rest.reduce((s, t) => s + t.count, 0);
          if (other) other.value += tail;
          else slices.push({ label: "Other", value: tail, color: INK.muted });
        }
        const mentionTotal = slices.reduce((s, sl) => s + sl.value, 0);
        const donutH = 150;
        ensure(donutH);
        doc.setFont(FONT, "bold");
        doc.setFontSize(10);
        doc.setTextColor(...hexToRgb(INK.dark));
        doc.text("Training mix by type mentions", M, y + 8);
        donutChart(M + 96, y + 84, 50, slices, { centerLabel: "mentions" });
        y += donutH;
        const topSlice = slices.slice().sort((a, b) => b.value - a.value)[0];
        if (topSlice) {
          addText(topSlice.label + " was your most common training type (" +
            Math.round((topSlice.value / mentionTotal) * 100) + "% of type mentions).",
            { size: 8.5, color: INK.muted, italic: true });
        }
        addRich("Each workout counts once per type it was tagged with — **" + mentionTotal +
          " mentions** across **" + ys.workouts + " workouts**.", { size: 8, color: INK.muted });
      }
    }

    } // end hasWorkouts §2

    /* ================= SECTION 3 — PROGRESS ANALYSIS ================= */

    if (hasWorkouts) {
    beginPage("Progress Analysis - " + year, "Monthly trends for workouts, calories and duration");
    addSection(3, "Progress Analysis", "How your training evolved month by month");
    if (!hasWorkouts) {
      addText("Not enough data to chart a monthly trend for " + year + ".");
    } else {
      const caps = S.chartCaptions(workouts, year);
      addChart((x, yy, w, h) => barChart(x, yy, w, h, labels,
        [{ name: "Workouts", values: ms.map((m) => m.workouts), color: INK.accent }],
        { title: "Workouts per month", unit: "sessions" }), 190, caps.workouts || null);
      addChart((x, yy, w, h) => barChart(x, yy, w, h, labels,
        [{ name: "kcal", values: ms.map((m) => m.calories), color: INK.success }],
        { title: "Calories per month", unit: "kcal", fmt: (v) => S.fmtNum(v) }), 190, caps.calories || null);
      addChart((x, yy, w, h) => barChart(x, yy, w, h, labels,
        [{ name: "min", values: ms.map((m) => m.duration), color: INK.info }],
        { title: "Training time per month", unit: "min", fmt: (v) => S.fmtDuration(v) }), 190, caps.duration || null);
      const sig = S.monthlyInsights(workouts, year);
      if (sig.length) {
        y += 4;
        addText("Month-by-month signals", { size: 9, bold: true, color: INK.dark });
        sig.forEach((i) => addInsight(i));
      }
    }
    } // end hasWorkouts §3

    /* ================= SECTION 4 — MONTHLY PERFORMANCE ================= */

    if (hasWorkouts) {
    beginPage("Monthly Performance - " + year, "One compact view of every month");
    addSection(4, "Monthly Performance", "Workouts, active days, calories and duration by month");
    if (!hasWorkouts) {
      addText("Not enough data to build a monthly table for " + year + ".");
    } else {
      addTable(
        ["Month", "Workouts", "Active days", "Calories", "Duration", "Avg / workout"],
        ms.map((m) => [
          m.label,
          m.workouts,
          m.days,
          m.calories ? S.fmtNum(m.calories) : "—",
          m.duration ? S.fmtDuration(m.duration) : "—",
          m.workouts ? Math.round(m.avgCal) + " kcal" : "—"
        ]),
        {
          widths: [58, 68, 80, 95, 92, 92],
          align: ["left", "right", "right", "right", "right", "right"],
          rowH: 16,
          footer: ["Total", ys.workouts, ys.days,
            ys.calories ? S.fmtNum(ys.calories) : "—",
            ys.duration ? S.fmtDuration(ys.duration) : "—",
            ys.workouts ? Math.round(ys.avgCal) + " kcal" : "—"]
        }
      );
      // A compact at-a-glance strip derived straight from the table above.
      // The narrative month-by-month signals already live in Section 3, so
      // nothing here repeats those sentences — just the table's own highlights.
      const withData = ms.filter((m) => m.days > 0);
      if (withData.length) {
        y += 8;
        const busiest = withData.slice().sort((a, b) => b.workouts - a.workouts)[0];
        const quietest = withData.slice().sort((a, b) => a.workouts - b.workouts)[0];
        let jump = null;
        const sorted = ms.filter((m) => m.workouts > 0).sort((a, b) => a.month - b.month);
        for (let i = 1; i < sorted.length; i++) {
          const d = sorted[i].workouts - sorted[i - 1].workouts;
          if (d > 0 && (!jump || d > jump.delta)) jump = { delta: d, cur: sorted[i], prev: sorted[i - 1] };
        }
        const wkt = (n) => n + " workout" + (n === 1 ? "" : "s");
        const hls = [
          { k: "Busiest month", v: busiest.label + " · " + wkt(busiest.workouts), tone: INK.success },
          { k: "Quietest month", v: quietest.label + " · " + wkt(quietest.workouts), tone: INK.warn },
          { k: "Biggest climb", v: jump ? jump.prev.label + " → " + jump.cur.label + " · +" + jump.delta : "—", tone: INK.accent }
        ];
        const hlW = (CW - 24) / 3;
        ensure(72);
        hls.forEach((hl, hi) => {
          const hx = M + hi * (hlW + 12);
          doc.setFillColor(...hexToRgb(INK.light));
          doc.roundedRect(hx, y, hlW, 64, 5, 5, "F");
          doc.setFillColor(...hexToRgb(hl.tone));
          doc.roundedRect(hx, y, 3, 64, 1.5, 1.5, "F");
          doc.setFont(FONT, "bold");
          doc.setFontSize(11);
          doc.setTextColor(...hexToRgb(INK.dark));
          doc.text(pdfSafe(hl.v), hx + 12, y + 26);
          doc.setFont(FONT, "normal");
          doc.setFontSize(7.5);
          doc.setTextColor(...hexToRgb(INK.muted));
          doc.text(hl.k, hx + 12, y + 42);
          track(hx, y, hlW, 64, "month-highlight:" + hl.k);
        });
        y += 72;
        const zeroMonths = ms.filter((m) => m.workouts === 0).map((m) => m.label);
        if (zeroMonths.length) {
          addText("No workouts were recorded in " + zeroMonths.join(", ") +
            ", so those months show 0 across the table — the totals above ignore them.",
            { size: 8, color: INK.muted });
        }
      }
    }

    } // end hasWorkouts §4

    /* ================= SECTION 5 — YEAR OVER YEAR ================= */

    if (cmp) {
      beginPage(year + " vs " + compareYear, "How this year compares with the previous one");
      addSection(5, year + " vs " + compareYear, "Year-over-year comparison by month");
      addKpiQuad([
        { label: "Workouts", value: S.fmtNum(cmp.totals.workouts.a), unit: "vs " + S.fmtNum(cmp.totals.workouts.b), delta: kpiDelta(cmp.totals.workouts, (d) => d + " sessions"), tone: "accent" },
        { label: "Active days", value: S.fmtNum(cmp.totals.days.a), unit: "vs " + S.fmtNum(cmp.totals.days.b), delta: kpiDelta(cmp.totals.days, (d) => d + " days"), tone: "info" },
        { label: "Calories", value: S.fmtNum(cmp.totals.calories.a), unit: "vs " + S.fmtNum(cmp.totals.calories.b), delta: kpiDelta(cmp.totals.calories, (d) => S.fmtNum(d) + " kcal"), tone: "warn" },
        { label: "Duration", value: S.fmtNum(cmp.totals.duration.a), unit: "vs " + S.fmtNum(cmp.totals.duration.b), delta: kpiDelta(cmp.totals.duration, (d) => S.fmtNum(d) + " min"), tone: "accent2" }
      ]);
      const cLabels = cmp.months.map((m) => m.label);
      const cWk = [
        { name: String(year), values: cmp.months.map((m) => m.a.workouts), color: INK.accent },
        { name: String(compareYear), values: cmp.months.map((m) => m.b.workouts), color: INK.success }
      ];
      addChart((x, yy, w, h) => barChart(x, yy, w, h, cLabels, cWk,
        { title: "Workouts per month", unit: "sessions" }), 165, null);
      const cum = [
        { name: String(year), values: cmp.months.map((m) => m.cumA.calories), color: INK.accent },
        { name: String(compareYear), values: cmp.months.map((m) => m.cumB.calories), color: INK.success }
      ];
      // noFill keeps the two cumulative lines clean — overlapping area fills
      // would fight each other and weigh the chart down.
      addChart((x, yy, w, h) => lineChart(x, yy, w, h, cLabels, cum,
        { title: "Cumulative calories", unit: "kcal", noFill: true }), 165, null);
      const cin = S.comparisonInsights(workouts, cmp);
      if (cin.length) {
        // The whole "reading" block is one unit: it is measured first and
        // moves as a whole to the next page when it cannot fit, so a lone
        // insight card never dangles at the bottom of the chart page.
        const cardOpts = { titleSize: 10, bodySize: 9.5, pad: 16 };
        const blockH = 48 + cin.reduce((a, i) => a + insightH(i, cardOpts) + 9, 0) + 40;
        ensure(blockH);
        y += 6;
        addText("Reading the comparison", { size: 10, bold: true, color: INK.dark });
        addRich("How **" + year + "** stacked up against **" + compareYear + "** month by month.",
          { size: 8.5, color: INK.muted });
        y += 8;
        cin.forEach((i) => addInsight(i, cardOpts));
        // One closing, data-derived synthesis of the four headline metrics.
        const dirs = [];
        ["workouts", "days", "calories", "duration"].forEach((key, ki) => {
          const noun = ["workouts", "active days", "calories", "training time"][ki];
          const r = cmp.totals[key];
          if (r && r.a !== r.b && !(r.a === 0 && r.b === 0)) dirs.push({ noun, up: r.a > r.b });
        });
        const upN = dirs.filter((d) => d.up).map((d) => d.noun);
        const downN = dirs.filter((d) => !d.up).map((d) => d.noun);
        if (dirs.length) {
          y += 2;
          const list = (arr) => arr.length > 1 ? arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1] : arr[0];
          let line = upN.length && !downN.length
            ? "Every headline metric rose in **" + year + "** — **" + list(upN) + "** were all up."
            : !upN.length && downN.length
              ? "Every headline metric fell in **" + year + "** — **" + list(downN) + "** were all down."
              : "The year gained on **" + list(upN) + "** while **" + list(downN) + "** fell.";
          addRich(line, { size: 9, color: INK.dark });
        }
      }
    }

    /* ================= SECTION 6 — MEASUREMENTS ================= */

    const mYear = measurements.filter((m) => m.date.slice(0, 4) === String(year));
    const mStats = S.measurementStats(mYear).filter((s) => s.count >= 2);
    const mSingles = S.measurementStats(mYear).filter((s) => s.count === 1);
    if (mYear.length) {
      beginPage("Measurements - " + year, "Body measurement trends, kept neutral");
      addSection(6, "Measurements", "How your body measurements moved during the year");
      if (!mStats.length && !mSingles.length) {
        addText("No measurement records found for " + year + ".");
      }
      const colors = [INK.accent, INK.success, INK.warn, INK.info, INK.accent2];
      mStats.forEach((s, i) => {
        const pts = s.records;
        const labelsM = pts.map((p) => p.date.slice(5).replace("-", "/"));
        const unit = s.unit ? " " + s.unit : "";
        const delta = Number(s.latest.value) - Number(s.first.value);
        const pct = S.pctChange(s.latest.value, s.first.value);
        const cap = s.type + " " + (delta < -0.0001 ? "decreased" : delta > 0.0001 ? "increased" : "held steady") +
          " from " + S.fmtNum(s.first.value, 1) + unit + " to " + S.fmtNum(s.latest.value, 1) + unit +
          (pct != null && Math.abs(delta) > 0.0001 ? " (" + (delta > 0 ? "+" : "") + Math.round(pct * 10) / 10 + "%)" : "") +
          " across " + s.count + " readings between " + S.shortDate(s.first.date) + " and " + S.shortDate(s.latest.date) + ".";
        const yBefore = y;
        // stat strip
        ensure(46);
        const statW = (CW - 24) / 3;
        const statDefs = [
          { k: "Initial", v: S.fmtNum(s.first.value, 1) + unit },
          { k: "Latest", v: S.fmtNum(s.latest.value, 1) + unit },
          { k: "Change", v: (delta < -0.0001 ? "-" : delta > 0.0001 ? "+" : "") + S.fmtNum(Math.abs(Math.round(delta * 10) / 10), 1) + unit + (pct != null && Math.abs(delta) > 0.0001 ? " (" + (delta > 0 ? "+" : "") + Math.round(pct * 10) / 10 + "%)" : "") }
        ];
        statDefs.forEach((sd, si) => {
          const sx = M + si * (statW + 12);
          doc.setFillColor(...hexToRgb(INK.light));
          doc.roundedRect(sx, yBefore, statW, 40, 5, 5, "F");
          doc.setFont(FONT, "bold");
          doc.setFontSize(10.5);
          doc.setTextColor(...hexToRgb(INK.dark));
          doc.text(pdfSafe(sd.v), sx + 10, yBefore + 17);
          doc.setFont(FONT, "normal");
          doc.setFontSize(7);
          doc.setTextColor(...hexToRgb(INK.muted));
          doc.text(sd.k, sx + 10, yBefore + 30);
          track(sx, yBefore, statW, 40, "meas-stat:" + sd.k);
        });
        y = yBefore + 42;
        // No area fill for measurements — the trend line is the whole story,
        // and a large filled shape under a subtle trend visually dominates it.
        addChart((x, yy, w, h) => lineChart(x, yy, w, h, labelsM,
          [{ name: s.type, values: pts.map((p) => p.value), color: colors[i % colors.length] }],
          { title: s.type + " over time", unit: unit.trim() || undefined, noFill: true }), 140, cap);
        if (i < mStats.length - 1) y += 6;
      });
      if (mSingles.length) {
        y += 2;
        addText(mSingles.map((s) => s.type + " has only one reading in " + year + " (" + S.fmtNum(s.latest.value, 1) + (s.unit ? " " + s.unit : "") + " on " + S.shortDate(s.latest.date) + ") - not enough to chart a trend.").join("  "),
          { size: 8.5, color: INK.muted });
      }
      // Body-composition snapshot (dated, estimated, non-diagnostic).
      try {
        const stt = Focus.Store.settings || {};
        const pick = (names) => {
          const low = names.map((n) => String(n).toLowerCase());
          const cands = mYearAll.filter((m) => low.includes(String(m.type).toLowerCase()));
          cands.sort((a, b) => a.date < b.date ? 1 : -1);
          return cands[0] || null;
        };
        const wRec = pick(["weight"]);
        const hRec = pick(["height"]);
        const heightCm = hRec ? Number(hRec.value) : (stt.height != null && (stt.heightUnit || "cm") === "cm" ? Number(stt.height) : null);
        if (wRec && heightCm && S.calcBMI && S.bodyCompClass) {
          const bmi = S.calcBMI(heightCm, Number(wRec.value));
          if (bmi != null) {
            const cat = S.bodyCompClass(stt.sex === "female" ? "female" : "male", bmi, null);
            y += 6;
            ensure(52);
            addText("Body composition snapshot (based on latest available profile + records, not a year-end reconstruction)", { size: 9, bold: true, color: INK.dark });
            addRich("BMI **" + S.fmtNum(bmi, 1) + "**" + (cat && cat.label ? " (" + cat.label + ")" : "") + " from weight **" + S.fmtNum(Number(wRec.value), 1) + "** on **" + S.shortDate(wRec.date) + "**. Body-fat estimates need waist (+ hips for women) and neck — see Tools for the full Navy estimate. This is an estimate, not a medical assessment.", { size: 8.5, color: INK.muted });
          }
        }
      } catch (e) { /* composition is optional; never break the report */ }
    }

    /* ================= SECTION 7 — CONSISTENCY & STREAKS ================= */

    if (hasWorkouts) {
      beginPage("Consistency & Streaks - " + year, "How regularly you trained");
      addSection(7, "Consistency & Streaks", "Frequency, streaks and the rhythm of your year");
      const weekStartsOn = Focus.Store.settings.weekStartsOn === "sunday" ? "sunday" : "monday";
      const grid = S.yearActivityGrid(workouts, year, weekStartsOn);
      const heatH = 138;
      ensure(heatH + 14);
      heatmapChart(M + 24, y + 12, CW - 24, heatH, grid, { weekStartsOn });
      y += heatH + 16;
      const cin = S.consistencyInsights(workouts, year);
      cin.forEach((i) => addInsight(i));
      // extra stat strip
      const totalDays = S.dayOfYear(year + "-12-31");
      const inYear = workouts.filter((w) => S.yearOf(w.date) === year);
      const days = new Set(inYear.map((w) => w.date));
      const avgPerWeek = inYear.length / 52;
      const statW = (CW - 24) / 3;
      const statDefs = [
        { k: "Active days", v: days.size + " of " + totalDays },
        { k: "Avg workouts / week", v: avgPerWeek.toFixed(1) },
        { k: "Longest streak", v: ys.longestStreak + " days" }
      ];
      y += 4;
      ensure(52);
      statDefs.forEach((sd, si) => {
        const sx = M + si * (statW + 12);
        doc.setFillColor(...hexToRgb(INK.light));
        doc.roundedRect(sx, y, statW, 44, 5, 5, "F");
        doc.setFont(FONT, "bold");
        doc.setFontSize(11);
        doc.setTextColor(...hexToRgb(INK.dark));
        doc.text(pdfSafe(sd.v), sx + 10, y + 18);
        doc.setFont(FONT, "normal");
        doc.setFontSize(7);
        doc.setTextColor(...hexToRgb(INK.muted));
        doc.text(sd.k, sx + 10, y + 32);
        track(sx, y, statW, 44, "stat:" + sd.k);
      });
      y += 56;
      addText("The heatmap shows every training day of the year; darker cells are higher-calorie sessions. Weeks start on " + (weekStartsOn === "sunday" ? "Sunday" : "Monday") + ".",
        { size: 7.5, color: INK.muted });
    }

    /* ================= SECTION 8 — KEY TAKEAWAYS ================= */

    beginPage("Key Takeaways - " + year, "The most important things to remember");
    addSection(8, "Key Takeaways", "Three to seven insights worth keeping");
    if (!hasData) {
      addText("No data to summarise for " + year + ".");
    } else {
      const take = S.keyTakeaways(workouts, measurements, year, compareYear);
      take.forEach((ins, i) => {
        ensure(64);
        const bodyLines = richWrap(richSegments(ins.body), CW - 44, 9);
        const h = 18 + 9.5 * 1.3 + bodyLines.length * 9 * 1.5 + 14;
        doc.setFillColor(...hexToRgb(toneColor(ins.tone)));
        doc.circle(M + 11, y + 18, 9, "F");
        doc.setFont(FONT, "bold");
        doc.setFontSize(11);
        doc.setTextColor(255, 255, 255);
        doc.text(String(i + 1), M + 11, y + 22, { align: "center" });
        doc.setFont(FONT, "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(...hexToRgb(INK.dark));
        doc.text(pdfSafe(String(ins.title)), M + 30, y + 17);
        drawRich(bodyLines, M + 30, y + 31, 9, INK.muted, 1.5);
        track(M, y, CW, h, "takeaway:" + String(i + 1));
        y += h + 8;
      });
      y += 4;
      addText("Report generated locally on this device. All figures are computed from your own records; this report is an estimate of your progress, not a medical assessment.",
        { size: 7.5, color: INK.muted });
    }

    /* ================= SECTION 9 — METHODOLOGY & DATA NOTES ================= */

    beginPage("Methodology & Data Notes - " + year, "What the numbers mean");
    addSection(9, "Methodology & Data Notes", "Definitions, limits and how to read this report");
    addRich("A **workout** is one logged session; a **workout day** is a calendar day with at least one workout. A session tagged **Back, Biceps** counts as **one workout** but **two type mentions**.", { size: 8.5, color: INK.dark });
    addRich("Averages divide by workouts with data (**avg calories/workout**, **avg duration/workout**); missing duration or calories are omitted from that average, never treated as zero. **Streaks** count consecutive workout days ending today (or yesterday if today is empty).", { size: 8.5, color: INK.muted });
    addRich("Body changes compare **initial vs latest** recorded values in the year with **% change** when the baseline allows it; one reading cannot form a trend. Body-fat and BMI are **estimates** from stored profile + records (Navy method, +/-3-4%), not a medical assessment and not a historical year-end reconstruction unless dated as such.", { size: 8.5, color: INK.muted });
    addRich("Report window is **Jan 1 - Dec 31, " + year + "**; actual coverage ends at your latest record. Generated **" + S.prettyDate(S.todayISO()) + "** locally on this device; comparison year **" + (compareYear || "none") + "**. Charts are vector and print-friendly; no data leaves your browser.", { size: 8.5, color: INK.muted });

    /* ---------------- finish ---------------- */

    return finish();
  }

  window.Focus = window.Focus || {};
  window.Focus.Pdf = { exportPdf };
})();
