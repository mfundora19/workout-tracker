/* =========================================================================
 * Focus.PdfLayout — reusable pdfmake layout primitives and table styling.
 * Receives prepared report data; never queries application storage.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params) {
    const i = I();
    return i ? i.t("pdf." + key, params) : key;
  }

  const T = () => window.Focus.PdfTheme;
  const C = () => T().COLORS;
  const PAGE = () => T().PAGE;
  const TY = () => T().TYPE;
  const SP = () => T().SPACE;
  const CW = () => PAGE().contentWidth;

  function clean(arr) {
    return (arr || []).filter((x) => x !== null && x !== undefined && x !== false && x !== "");
  }

  function rich(text, opts) {
    const o = opts || {};
    const raw = String(text == null ? "" : text);
    const parts = raw.split("**");
    if (parts.length === 1) return raw;
    const out = [];
    parts.forEach((p, i) => {
      if (!p) return;
      if (i % 2 === 1) {
        out.push({ text: p, bold: true, color: o.boldColor || o.color || C().ink });
      } else {
        out.push({ text: p, color: o.color || C().ink });
      }
    });
    return out.length ? out : raw;
  }

  function sectionHeader(sec, opts) {
    const o = opts || {};
    const c = C();
    const ty = TY();
    return {
      stack: clean([
        {
          text: [
            { text: sec.number + "  ", bold: true, font: ty.displayFont, fontSize: ty.sectionNumber, color: c.accent },
            { text: sec.title, bold: true, font: ty.displayFont, fontSize: ty.sectionTitle, color: c.ink }
          ],
          tocItem: o.toc !== false ? "reportToc" : false,
          outline: true,
          outlineText: sec.number + " " + sec.title,
          outlineExpanded: false,
          id: "sec-" + sec.key,
          margin: [0, 0, 0, 0]
        },
        sec.subtitle ? { text: sec.subtitle, fontSize: ty.sectionSubtitle, color: c.muted, margin: [0, 3, 0, 0] } : null,
        {
          canvas: [{ type: "line", x1: 0, y1: 0, x2: CW(), y2: 0, lineWidth: 1.2, lineColor: c.accent }],
          margin: [0, 8, 0, 0]
        }
      ]),
      margin: [0, o.top == null ? 0 : o.top, 0, o.bottom == null ? 14 : o.bottom],
      unbreakable: true
    };
  }

  function subsectionTitle(text, opts) {
    const o = opts || {};
    return {
      text: text,
      fontSize: o.size || TY().subsection,
      bold: true,
      color: o.color || C().ink,
      margin: o.margin || [0, 4, 0, 6],
      outline: o.outline === true,
      outlineParentId: o.outlineParentId || undefined,
      outlineText: o.outlineText || undefined,
      id: o.id || undefined
    };
  }

  function body(text, opts) {
    const o = opts || {};
    return {
      text: o.rich === false ? String(text == null ? "" : text) : rich(text, { color: o.color || C().muted, boldColor: o.boldColor || C().ink }),
      fontSize: o.size || TY().body,
      color: o.color || C().muted,
      lineHeight: o.lineHeight || 1.3,
      margin: o.margin || [0, 0, 0, o.after == null ? 8 : o.after],
      alignment: o.alignment || "left"
    };
  }

  function note(text, opts) {
    const o = opts || {};
    return body(text, Object.assign({ size: TY().note, color: C().muted, after: 6 }, o));
  }

  function spacer(h) {
    return { text: "", margin: [0, 0, 0, h == null ? SP().lg : h] };
  }

  function divider(opts) {
    const o = opts || {};
    return {
      canvas: [{ type: "line", x1: 0, y1: 0, x2: CW(), y2: 0, lineWidth: 0.6, lineColor: o.color || C().border }],
      margin: o.margin || [0, 6, 0, 10]
    };
  }

  const NO_BORDER = {
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0
  };

  /** A single metric card with a left accent stripe. */
  function kpiCard(item, opts) {
    const o = opts || {};
    const c = C();
    const tone = o.toneColor || T().toneColor(item.tone);
    const valueLine = [
      { text: String(item.value == null ? "—" : item.value), bold: true, font: TY().displayFont, fontSize: o.valueSize || TY().kpiValue, color: c.ink },
    ];
    if (item.unit) valueLine.push({ text: " " + item.unit, fontSize: TY().kpiUnit, color: c.muted });
    const content = clean([
      { text: valueLine, margin: [0, 0, 0, 2] },
      item.delta && item.delta.text ? {
        text: item.delta.text,
        fontSize: 7,
        bold: true,
        color: item.delta.tone === "pos" ? c.positive : item.delta.tone === "neg" ? c.negative : c.muted,
        margin: [0, 0, 0, 3]
      } : null,
      { text: String(item.label || ""), fontSize: TY().kpiLabel, color: c.muted, bold: true, characterSpacing: 0.2 },
      item.detail ? { text: String(item.detail), fontSize: 6.8, color: c.faint, margin: [0, 3, 0, 0] } : null
    ]);
    return {
      table: {
        widths: [3, "*"],
        dontBreakRows: true,
        body: [[
          { text: "", fillColor: tone, border: [false, false, false, false] },
          {
            stack: content,
            fillColor: c.surface,
            border: [false, false, false, false],
            margin: [9, 8, 9, 8]
          }
        ]]
      },
      layout: NO_BORDER
    };
  }

  /** Grid of KPI cards (items per row defaults to 4). */
  function kpiGrid(items, opts) {
    const c = C();
    const list = (items || []).filter(Boolean);
    if (!list.length) return null;
    const o = opts || {};
    const perRow = o.perRow || (list.length <= 2 ? list.length : list.length === 3 ? 3 : 4);
    const gap = o.gap == null ? 9 : o.gap;
    const w = (CW() - gap * (perRow - 1)) / perRow;
    const rows = [];
    for (let i = 0; i < list.length; i += perRow) {
      const group = list.slice(i, i + perRow);
      const cols = group.map((item) => ({ width: w, ...kpiCard(item, o) }));
      while (cols.length < perRow) cols.push({ width: w, text: "" });
      rows.push({ columns: cols, columnGap: gap, margin: [0, 0, 0, gap] });
    }
    return { stack: rows };
  }

  /** Compact three/four-column stat strip (no stripe). */
  function statStrip(items, opts) {
    const list = (items || []).filter(Boolean);
    if (!list.length) return null;
    const c = C();
    const o = opts || {};
    const gap = 8;
    const perRow = o.perRow || list.length;
    const w = (CW() - gap * (perRow - 1)) / perRow;
    const rows = [];
    for (let i = 0; i < list.length; i += perRow) {
      const group = list.slice(i, i + perRow);
      const cols = group.map((it) => ({
        width: w,
        table: {
          widths: ["*"],
          body: [[{
            stack: clean([
              { text: String(it.value == null ? "—" : it.value), bold: true, font: TY().displayFont, fontSize: o.valueSize || 11.5, color: c.ink },
              { text: String(it.label || ""), fontSize: 7.2, color: c.muted, margin: [0, 3, 0, 0] }
            ]),
            fillColor: c.surface,
            margin: [9, 7, 9, 7],
            border: [false, false, false, false]
          }]]
        },
        layout: NO_BORDER
      }));
      while (cols.length < perRow) cols.push({ width: w, text: "" });
      rows.push({ columns: cols, columnGap: gap, margin: [0, 0, 0, 8] });
    }
    return { stack: rows };
  }

  /** Insight / callout card with tone bar and optional period footnote. */
  function insightCard(ins, opts) {
    const o = opts || {};
    const c = C();
    const tone = T().toneColor(ins.tone);
    const stack = clean([
      { text: String(ins.title || ""), bold: true, fontSize: o.titleSize || 9.2, color: c.ink, margin: [0, 0, 0, 2] },
      { text: rich(ins.body || "", { color: c.muted, boldColor: c.ink }), fontSize: o.bodySize || 8.2, color: c.muted, lineHeight: 1.24 },
      ins.period && o.showPeriod !== false ? { text: tr("layout.period", { period: ins.period }), fontSize: 6.6, color: c.faint, margin: [0, 2, 0, 0] } : null
    ]);
    return {
      table: {
        widths: [3, "*"],
        dontBreakRows: true,
        body: [[
          { text: "", fillColor: tone, border: [false, false, false, false] },
          { stack, fillColor: c.surface, margin: [10, 6, 10, 6], border: [false, false, false, false] }
        ]]
      },
      layout: NO_BORDER,
      margin: [0, 0, 0, o.gap == null ? 3.5 : o.gap]
    };
  }

  function callout(title, text, opts) {
    const o = opts || {};
    const c = C();
    const tone = T().toneColor(o.tone || "info");
    return {
      table: {
        widths: [3, "*"],
        dontBreakRows: true,
        body: [[
          { text: "", fillColor: tone, border: [false, false, false, false] },
          {
            stack: clean([
              title ? { text: String(title), bold: true, fontSize: 9.2, color: c.ink, margin: [0, 0, 0, 2] } : null,
              { text: rich(text || "", { color: c.muted, boldColor: c.ink }), fontSize: 8.4, color: c.muted, lineHeight: 1.3 }
            ]),
            fillColor: o.fill || c.surface,
            margin: [10, 8, 10, 8],
            border: [false, false, false, false]
          }
        ]]
      },
      layout: NO_BORDER,
      margin: o.margin || [0, 0, 0, 9]
    };
  }

  /**
   * Styled data table. Rows may contain strings/numbers or
   * { text, alignment, color, bold } cells. Supports repeated headers,
   * non-splitting rows, zebra rows and an optional bold footer row.
   */
  function dataTable(spec) {
    const s = spec || {};
    const c = C();
    const headers = s.headers || [];
    const rows = s.rows || [];
    const align = s.align || headers.map(() => "left");
    // pdfmake adds horizontal cell padding on top of numeric column widths,
    // so treat caller widths as final column widths and subtract the padding.
    const PAD_X = 8;
    const widths = (s.widths || headers.map(() => "*")).map((w) =>
      typeof w === "number" ? Math.max(12, w - PAD_X * 2) : w);
    const footer = s.footer || null;
    if (!headers.length) return note(s.emptyText || tr("layout.noRows"));
    const body = [];
    body.push(headers.map((hd, i) => ({
      text: String(hd),
      bold: true,
      fontSize: TY().tableHeader,
      color: c.tableHeaderText,
      alignment: align[i] || "left",
      margin: [0, 0, 0, 0]
    })));
    const addRow = (row, isFooter) => {
      const cells = [];
      for (let i = 0; i < headers.length; i++) {
        const raw = row[i];
        let cell;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          cell = Object.assign({
            fontSize: TY().tableBody,
            color: isFooter ? c.ink : c.inkSoft,
            bold: !!isFooter,
            alignment: align[i] || "left"
          }, raw);
        } else {
          const txt = raw == null || raw === "" ? "—" : String(raw);
          cell = {
            text: txt,
            fontSize: TY().tableBody,
            color: txt === "—" ? c.faint : (isFooter ? c.ink : c.inkSoft),
            bold: !!isFooter,
            alignment: align[i] || "left"
          };
        }
        cells.push(cell);
      }
      body.push(cells);
    };
    rows.forEach((row) => addRow(Array.isArray(row) ? row : [row], false));
    if (footer) addRow(Array.isArray(footer) ? footer : [footer], true);
    const totalRows = body.length;
    const tableNode = {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: widths,
        body: body
      },
      layout: {
        hLineWidth: (i) => (i === 0 || i === totalRows ? 0.8 : 0.35),
        vLineWidth: () => 0,
        hLineColor: (i) => (i === 0 || i === totalRows ? c.borderStrong : c.border),
        paddingLeft: () => PAD_X,
        paddingRight: () => PAD_X,
        paddingTop: () => 5,
        paddingBottom: () => 5,
        fillColor: (rowIndex) => {
          if (rowIndex === 0) return c.tableHeaderBg;
          if (footer && rowIndex === totalRows - 1) return c.surface2;
          return rowIndex % 2 === 1 ? c.rowAlt : c.paper;
        }
      },
      unbreakable: s.unbreakable === true
    };
    if (!s.title && !s.subtitle && !s.note && !s.caption) {
      return Object.assign({ margin: [0, 0, 0, s.after == null ? 10 : s.after] }, tableNode);
    }
    return {
      stack: clean([
        s.title ? { text: s.title, bold: true, fontSize: 10, color: c.ink, margin: [0, 0, 0, 2] } : null,
        s.subtitle ? { text: s.subtitle, fontSize: 7.8, color: c.muted, margin: [0, 0, 0, 5] } : null,
        tableNode,
        s.caption ? body(s.caption, { size: 8, color: c.muted, margin: [0, 5, 0, 0], after: 0 }) : null,
        s.note ? note(s.note, { margin: [0, 5, 0, 0], after: 0 }) : null
      ]),
      margin: [0, 0, 0, s.after == null ? 12 : s.after],
      unbreakable: s.unbreakable === true
    };
  }

  /** Chart block with title, subtitle, vector SVG and analyst caption. */
  function chartCard(spec) {
    const s = spec || {};
    const c = C();
    const width = s.width || CW();
    return {
      stack: clean([
        s.title ? { text: String(s.title), bold: true, fontSize: TY().chartTitle, color: c.ink, margin: [0, 0, 0, 1] } : null,
        s.subtitle ? { text: String(s.subtitle), fontSize: TY().chartSubtitle, color: c.muted, margin: [0, 0, 0, 5] } : null,
        { svg: s.svg, width: width, margin: [0, 0, 0, 0] },
        s.caption ? {
          table: {
            widths: [2.5, "*"],
            body: [[
              { text: "", fillColor: c.accent, border: [false, false, false, false] },
              {
                text: rich(s.caption, { color: c.muted, boldColor: c.ink }),
                fontSize: TY().caption,
                color: c.muted,
                fillColor: c.surface,
                margin: [8, 6, 8, 6],
                border: [false, false, false, false],
                lineHeight: 1.25
              }
            ]]
          },
          layout: NO_BORDER,
          margin: [0, 6, 0, 0]
        } : null,
        s.note ? note(s.note, { margin: [0, 5, 0, 0], after: 0 }) : null
      ]),
      margin: [0, 0, 0, s.after == null ? 14 : s.after],
      unbreakable: s.unbreakable !== false
    };
  }

  function bulletList(items, opts) {
    const o = opts || {};
    return {
      ul: (items || []).filter(Boolean).map((it) => (typeof it === "string" ? {
        text: rich(it, { color: o.color || C().muted, boldColor: o.boldColor || C().ink }),
        fontSize: o.size || 8.8,
        color: o.color || C().muted,
        lineHeight: 1.3
      } : it)),
      margin: o.margin || [0, 2, 0, 8],
      markerColor: C().accent
    };
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfLayout = {
    clean,
    rich,
    sectionHeader,
    subsectionTitle,
    body,
    note,
    spacer,
    divider,
    kpiCard,
    kpiGrid,
    statStrip,
    insightCard,
    callout,
    dataTable,
    chartCard,
    bulletList
  };
})();
