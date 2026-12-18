/* =========================================================================
 * Focus.PdfDocument — pdfmake document definition for the annual report.
 * Receives a prepared report model. Does not query storage or calculate
 * statistics itself.
 * ========================================================================= */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params) {
    const i = I();
    return i ? i.t("pdf." + key, params) : key;
  }
  function countOf(kind, count) { return tr("count." + kind, { count }); }
  function typeLabel(t) {
    const i = I();
    return i && typeof i.workoutTypeLabel === "function" ? i.workoutTypeLabel(t) : t;
  }
  function typesLabel(t) {
    const i = I();
    return i && typeof i.workoutTypesLabel === "function" ? i.workoutTypesLabel(t) : t;
  }
  function measLabel(t) {
    const i = I();
    return i && typeof i.measurementTypeLabel === "function" ? i.measurementTypeLabel(t) : t;
  }
  function num1(n) {
    const i = I();
    return i && typeof i.formatNumber === "function" ? i.formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : Number(n).toFixed(1);
  }
  function fmtPctInt(n) {
    const i = I();
    return i && typeof i.formatPercent === "function" ? i.formatPercent(Number(n) / 100, 0) : Math.round(Number(n)) + "%";
  }
  function fmtPctNum(n, digits) {
    const i = I();
    const d = digits == null ? 1 : digits;
    const sign = Number(n) > 0 ? "+" : Number(n) < 0 ? "-" : "";
    if (i && typeof i.formatPercent === "function") return sign + i.formatPercent(Math.abs(Number(n)) / 100, d);
    return sign + (Math.round(Number(n) * 10) / 10) + "%";
  }
  function rateText(r) {
    if (r == null) return "—";
    if (r < 1) return tr("rate.lessThan1");
    return fmtPctInt(r);
  }

  function build(report) {
    const Focus = window.Focus;
    const S = Focus.Stats;
    // Resolve the app's current color theme before reading the palette so
    // every export matches the theme in use at export time.
    Focus.PdfTheme.refresh();
    const C = Focus.PdfTheme.COLORS;
    const TY = Focus.PdfTheme.TYPE;
    const SP = Focus.PdfTheme.SPACE;
    const CH = Focus.PdfTheme.CHART;
    const L = Focus.PdfLayout;
    const G = Focus.PdfCharts;
    const CW = Focus.PdfTheme.PAGE.contentWidth;
    const meta = report.metadata;
    const year = meta.year;

    const fmtDate = (iso) => S.prettyDate(iso);
    const fmtShort = (iso) => S.shortDate(iso);

    /* ---------------- cover ---------------- */

    function coverContent() {
      const hero = {
        table: {
          widths: ["*"],
          body: [[{
            stack: [
              { canvas: [{ type: "line", x1: 0, y1: 0, x2: 64, y2: 0, lineWidth: 2.4, lineColor: C.coverAccent }], margin: [0, 0, 0, 14] },
              { text: tr("cover.tagline"), font: TY.displayFont, fontSize: 8.5, bold: true, color: C.coverAccent, characterSpacing: 1.4, margin: [0, 0, 0, 18] },
              { text: String(year), font: TY.displayFont, fontSize: 54, bold: true, color: C.coverText, margin: [0, 0, 0, 2] },
              { text: meta.title, font: TY.displayFont, fontSize: 23, bold: true, color: C.coverText, margin: [0, 0, 0, 8] },
              { text: meta.description, fontSize: 9.5, color: C.coverMuted, lineHeight: 1.35 }
            ],
            fillColor: C.coverBg,
            margin: [24, 24, 24, 26],
            border: [false, false, false, false]
          }]]
        },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: () => 0,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0
        }
      };

      const metaRows = [
        [tr("cover.meta.reportingPeriod"), meta.periodLabel],
        [tr("cover.meta.generated"), tr("cover.meta.generatedDetail", { date: meta.generatedLabel })],
        [tr("cover.meta.dataCoverage"), meta.actualCoverageLabel || tr("cover.meta.noRecords")],
        [tr("cover.meta.comparison"), report.comparison ? tr("cover.meta.comparisonValue", { a: report.comparison.rangeLabelA, b: report.comparison.rangeLabelB }) : tr("cover.meta.notIncluded")]
      ];
      const metaTable = {
        table: {
          widths: [100, "*"],
          body: metaRows.map((r) => [
            { text: r[0], fontSize: 7.4, bold: true, color: C.muted, characterSpacing: 0.4 },
            { text: r[1], fontSize: 8.8, color: C.inkSoft }
          ])
        },
        layout: {
          hLineWidth: (i) => (i === 0 ? 0 : 0.35),
          vLineWidth: () => 0,
          hLineColor: () => C.border,
          paddingLeft: () => 0,
          paddingRight: () => 8,
          paddingTop: () => 6,
          paddingBottom: () => 6
        },
        margin: [0, 18, 0, 16]
      };

      const coverStats = report.overview.coverStats;
      const statsNode = coverStats.length
        ? L.kpiGrid(coverStats.map((s) => ({
            label: s.label,
            value: s.value,
            unit: s.unit,
            tone: "accent"
          })), { perRow: Math.min(4, coverStats.length), gap: 9 })
        : L.callout(tr("cover.noData.title"),
            tr("cover.noData.body", { year }),
            { tone: "info" });

      const intro = meta.hasData
        ? L.body(tr("cover.intro", { year }), { size: 9.2, color: C.inkSoft, after: 0 })
        : L.body(tr("cover.intro.empty"), { size: 9.2, color: C.inkSoft, after: 0 });

      const footerNote = L.note(tr("cover.footer", { year, version: Focus.PdfLoader.VERSION }), { after: 0 });

      return [
        hero,
        metaTable,
        intro,
        { text: "", margin: [0, 0, 0, 12] },
        statsNode,
        { text: "", margin: [0, 0, 0, 14] },
        footerNote
      ];
    }

    /* ---------------- reusable section content ---------------- */

    function sectionByKey(key) {
      return report.sections.find((s) => s.key === key);
    }

    function sectionOverview() {
      const sec = sectionByKey("overview");
      const a = report.overview.analytics;
      const nodes = [L.sectionHeader(sec)];
      report.overview.executiveSummary.forEach((p) => {
        nodes.push({
          stack: [
            { text: p.title, bold: true, fontSize: 10.2, color: C.ink, margin: [0, 0, 0, 3] },
            L.body(p.body, { size: 9.3, color: C.muted, after: 0 })
          ],
          margin: [0, 0, 0, 10]
        });
      });

      if (meta.hasWorkouts) {
        nodes.push(L.kpiGrid(report.overview.kpis, { perRow: 4, gap: 9 }));
      } else {
        const b = report.body;
        const totalReadings = b.allStats.reduce((n, s) => n + s.count, 0);
        const cards = [
          { label: tr("cover.measureReadings.label"), value: S.fmtNum(totalReadings), unit: tr("unit.records", { count: totalReadings }), tone: "accent" },
          { label: tr("cover.measureTypes.label"), value: S.fmtNum(b.allStats.length), unit: tr("unit.types", { count: b.allStats.length }), tone: "info" },
          { label: tr("overview.typesWithTrend.label"), value: S.fmtNum(b.series.length), unit: tr("overview.typesWithTrend.unit"), tone: "positive" },
          { label: tr("overview.singleReadings.label"), value: S.fmtNum(b.singles.length), unit: tr("unit.types", { count: b.singles.length }), tone: "accent2" }
        ];
        nodes.push(L.kpiGrid(cards, { perRow: 4, gap: 9 }));
        nodes.push(L.callout(tr("overview.measurementsOnly.title"),
          tr("overview.measurementsOnly.body", { year }),
          { tone: "info" }));
      }
      return nodes;
    }

    function sectionTraining() {
      const sec = sectionByKey("training");
      const t = report.training;
      const nodes = [L.sectionHeader(sec)];

      const cards = [
        { label: tr("cover.workouts.label"), value: S.fmtNum(t.totalWorkouts), unit: tr("unit.sessions", { count: t.totalWorkouts }), detail: countOf("activeDays", t.activeDays), tone: "accent" },
        {
          label: tr("cover.trainingTime.label"),
          value: t.duration.total != null ? S.fmtDuration(t.duration.total) : "—",
          unit: "",
          detail: t.duration.total != null ? tr("kpi.trainingTime.detail", { recorded: t.duration.recorded, workouts: t.totalWorkouts }) : tr("training.duration.none"),
          tone: "accent2"
        },
        {
          label: tr("cover.calories.label"),
          value: t.calories.total != null ? S.fmtNum(t.calories.total) : "—",
          unit: t.calories.total != null ? tr("unit.kcal") : "",
          detail: t.calories.total != null ? tr("kpi.calories.detail", { recorded: t.calories.recorded, workouts: t.totalWorkouts }) : tr("training.calories.none"),
          tone: "info"
        },
        { label: tr("cover.longestStreak.label"), value: String(report.overview.analytics.longestStreak), unit: tr("unit.days", { count: report.overview.analytics.longestStreak }), detail: tr("kpi.longestStreak.detail"), tone: "positive" }
      ];
      nodes.push(L.kpiGrid(cards, { perRow: 4, gap: 9 }));

      nodes.push(L.statStrip([
        { label: tr("training.avgDuration.label"), value: t.averages.duration != null ? S.fmtDuration(t.averages.duration) : "—" },
        { label: tr("training.avgCalories.label"), value: t.averages.calories != null ? S.fmtNum(Math.round(t.averages.calories)) + " " + tr("unit.kcal") : "—" },
        { label: tr("training.avgSessions.label"), value: t.averages.sessionsPerWeek != null ? num1(t.averages.sessionsPerWeek) : "—" },
        { label: tr("training.longestSession.label"), value: t.longestWorkout ? S.fmtDuration(t.longestWorkout.value) : "—" }
      ], { perRow: 4, valueSize: 10.5 }));

      if (t.longestWorkout) {
        nodes.push(L.callout(tr("training.longestSession.label"),
          tr("insight.duration.body", {
            date: fmtDate(t.longestWorkout.date),
            type: t.longestWorkout.type ? tr("insight.duration.type", { type: typeLabel(t.longestWorkout.type) }) : ""
          }),
          { tone: "accent2" }));
      }

      if (t.typeDistribution.length) {
        const sortedTypes = t.typeDistribution.slice().sort((a, b) => b.value - a.value);
        const maxSlices = 7;
        const slices = sortedTypes.slice(0, maxSlices).map((s, i) => ({
          label: typeLabel(s.label),
          value: s.value,
          color: CH.colors[i % CH.colors.length]
        }));
        if (sortedTypes.length > maxSlices) {
          const rest = sortedTypes.slice(maxSlices).reduce((sum, s) => sum + s.value, 0);
          if (rest > 0) slices.push({ label: tr("chart.otherTypes"), value: rest, color: CH.muted });
        }
        const svg = G.donutChart({
          width: CW,
          height: 172,
          slices,
          centerLabel: tr("training.typeMix.center"),
          centerFormatter: (n) => S.fmtNum(n)
        });
        const top = sortedTypes[0];
        const groupedNote = sortedTypes.length > maxSlices
          ? tr("training.typeMix.groupedNote", { max: maxSlices })
          : "";
        nodes.push(L.chartCard({
          title: tr("training.typeMix.title"),
          subtitle: tr("training.typeMix.subtitle", { mentions: S.fmtNum(t.typeMentions), workouts: S.fmtNum(t.totalWorkouts) }),
          svg,
          caption: tr("training.typeMix.caption", { top: typeLabel(top.label), pct: fmtPctInt(Math.round(top.pct)), groupedNote }),
          after: 12
        }));
      }

      if (t.weekdayDistribution && t.weekdayDistribution.some((d) => d.workouts > 0)) {
        const svg = G.barChart({
          width: CW,
          height: 168,
          labels: t.weekdayDistribution.map((d) => d.short),
          series: [{ name: tr("chart.sessions"), values: t.weekdayDistribution.map((d) => d.workouts), color: CH.workouts }],
          valueFormatter: (v) => String(Math.round(v)),
          showValues: true
        });
        nodes.push(L.chartCard({
          title: tr("training.weekday.title"),
          subtitle: tr("training.weekday.subtitle", { weekStart: report.methodology.weekStartsOn }),
          svg,
          caption: t.mostActiveWeekday
            ? tr("training.weekday.caption", {
                day: t.mostActiveWeekday.day,
                workouts: countOf("sessions", t.mostActiveWeekday.workouts),
                activeDays: countOf("activeDays", t.mostActiveWeekday.activeDays)
              })
            : tr("training.weekday.noPattern"),
          after: 12
        }));
      }
      return nodes;
    }

    function sectionMonthly() {
      const sec = sectionByKey("monthly");
      const m = report.monthly;
      const a = report.overview.analytics;
      const elapsedMonths = a.months.filter((x) => x.elapsedDays > 0);
      const labels = elapsedMonths.map((x) => x.label);
      const nodes = [L.sectionHeader(sec)];

      const workoutCaption = (() => {
        if (!m.busiest) return tr("monthly.workouts.noActivity");
        let s = tr("monthly.workouts.busiest", {
          month: m.busiest.label,
          workouts: countOf("workouts", m.busiest.workouts),
          activeDays: countOf("activeDays", m.busiest.activeDays)
        });
        if (m.quietest && m.quietest.label !== m.busiest.label) {
          s += tr("monthly.workouts.quietest", { month: m.quietest.label, workouts: countOf("workouts", m.quietest.workouts) });
        }
        if (a.isCurrentYear) s += tr("monthly.workouts.currentNote");
        return s;
      })();
      nodes.push(L.chartCard({
        title: tr("monthly.workouts.title"),
        subtitle: a.isCurrentYear
          ? tr("monthly.workouts.subtitleCurrent", { date: fmtDate(meta.generatedISO) })
          : tr("monthly.workouts.subtitleFull", { year }),
        svg: G.barChart({
          width: CW, height: 172, labels,
          series: [{ name: tr("cover.workouts.label"), values: elapsedMonths.map((x) => x.workouts), color: CH.workouts }],
          valueFormatter: (v) => String(Math.round(v)), showValues: true
        }),
        caption: workoutCaption,
        after: 10
      }));

      if (a.duration.recorded > 0) {
        const topDur = elapsedMonths.filter((x) => x.duration.total != null).sort((x, y) => y.duration.total - x.duration.total)[0];
        const cap = tr("monthly.duration.caption", {
          recorded: a.duration.recorded,
          workouts: a.workouts,
          pct: fmtPctInt(Math.round(a.duration.coveragePct))
        }) + (topDur ? tr("monthly.duration.captionTop", { month: topDur.label, duration: S.fmtDuration(topDur.duration.total) }) : "");
        nodes.push(L.chartCard({
          title: tr("monthly.duration.title"),
          subtitle: tr("monthly.duration.subtitle"),
          svg: G.barChart({
            width: CW, height: 160, labels,
            series: [{ name: tr("monthly.duration.series"), values: elapsedMonths.map((x) => x.duration.total), color: CH.duration }],
            valueFormatter: (v) => S.fmtDuration(v)
          }),
          caption: cap,
          after: 10
        }));
      } else {
        nodes.push(L.callout(tr("monthly.duration.unavailable.title"),
          tr("monthly.duration.unavailable.body", { year }),
          { tone: "warning" }));
      }

      if (a.calories.recorded > 0) {
        const topCal = elapsedMonths.filter((x) => x.calories.total != null).sort((x, y) => y.calories.total - x.calories.total)[0];
        const cap = tr("monthly.calories.caption", {
          recorded: a.calories.recorded,
          workouts: a.workouts,
          pct: fmtPctInt(Math.round(a.calories.coveragePct))
        }) + (topCal ? tr("monthly.calories.captionTop", { month: topCal.label, calories: S.fmtNum(topCal.calories.total) }) : "");
        nodes.push(L.chartCard({
          title: tr("monthly.calories.title"),
          subtitle: tr("monthly.calories.subtitle"),
          svg: G.barChart({
            width: CW, height: 160, labels,
            series: [{ name: tr("unit.kcal"), values: elapsedMonths.map((x) => x.calories.total), color: CH.calories }],
            valueFormatter: (v) => S.fmtNum(v)
          }),
          caption: cap,
          after: 10
        }));
      } else {
        nodes.push(L.callout(tr("monthly.calories.unavailable.title"),
          tr("monthly.calories.unavailable.body", { year }),
          { tone: "warning" }));
      }

      const rows = a.months.map((x) => {
        if (x.elapsedDays <= 0) {
          return [x.label, "—", "—", "—", "—", "—"];
        }
        return [
          x.label,
          { text: String(x.activeDays), alignment: "right" },
          { text: x.consistencyPct == null ? "—" : fmtPctInt(Math.round(x.consistencyPct)), alignment: "right" },
          { text: x.calories.total == null ? "—" : S.fmtNum(x.calories.total), alignment: "right" },
          { text: x.duration.total == null ? "—" : S.fmtDuration(x.duration.total), alignment: "right" },
          { text: x.duration.avg == null ? "—" : S.fmtDuration(x.duration.avg), alignment: "right" }
        ];
      });
      const footer = [
        tr("monthly.table.total"),
        { text: String(a.activeDays), alignment: "right" },
        { text: a.activeRate == null ? "—" : fmtPctInt(Math.round(a.activeRate)), alignment: "right" },
        { text: a.calories.total == null ? "—" : S.fmtNum(a.calories.total), alignment: "right" },
        { text: a.duration.total == null ? "—" : S.fmtDuration(a.duration.total), alignment: "right" },
        { text: a.duration.avg == null ? "—" : S.fmtDuration(a.duration.avg), alignment: "right" }
      ];
      nodes.push(L.dataTable({
        title: tr("monthly.table.title"),
        subtitle: tr("monthly.table.subtitle"),
        headers: [
          tr("monthly.table.headers.month"),
          tr("monthly.table.headers.activeDays"),
          tr("monthly.table.headers.consistency"),
          tr("monthly.table.headers.calories"),
          tr("monthly.table.headers.duration"),
          tr("monthly.table.headers.avgDuration")
        ],
        rows,
        footer,
        widths: [80, 80, 86, 86, 86, 85],
        align: ["left", "right", "right", "right", "right", "right"],
        unbreakable: true,
        after: 8
      }));

      const hls = [];
      if (m.busiest) hls.push({ label: tr("monthly.highlight.busiest"), value: m.busiest.label + " · " + countOf("workouts", m.busiest.workouts), tone: "positive" });
      if (m.quietest) hls.push({ label: tr("monthly.highlight.quietest"), value: m.quietest.label + " · " + countOf("workouts", m.quietest.workouts), tone: "warning" });
      if (m.biggestClimb) hls.push({
        label: tr("monthly.highlight.climb"),
        value: tr("monthly.highlight.climbValue", {
          from: m.biggestClimb.prev.label,
          to: m.biggestClimb.cur.label,
          sessions: "+" + countOf("sessions", m.biggestClimb.delta)
        }),
        tone: "accent"
      });
      if (hls.length) nodes.push(L.statStrip(hls.map((h) => ({ label: h.label, value: h.value })), { perRow: Math.min(3, hls.length), valueSize: 9.8 }));

      if (a.isCurrentYear) {
        nodes.push(L.note(tr("monthly.currentNote", { date: fmtDate(meta.generatedISO) }), { after: 0 }));
      }
      return nodes;
    }

    function sectionConsistency() {
      const sec = sectionByKey("consistency");
      const con = report.consistency;
      const a = con.analytics;
      const nodes = [L.sectionHeader(sec)];
      const weekStartLabel = report.methodology.weekStartsOn;

      nodes.push(L.kpiGrid([
        { label: tr("consistency.activeDays.label"), value: String(a.activeDays), unit: tr("consistency.activeDays.unit", { elapsed: countOf("elapsedDays", a.elapsedDays) }), detail: tr("consistency.activeDays.detail", { rate: rateText(a.activeRate) }), tone: "accent" },
        { label: tr("consistency.inactiveDays.label"), value: String(a.inactiveDays), unit: tr("unit.days", { count: a.inactiveDays }), detail: tr("consistency.inactiveDays.detail"), tone: "info" },
        { label: tr("kpi.avgSessions.label"), value: a.avgSessionsPerWeek != null ? num1(a.avgSessionsPerWeek) : "—", unit: tr("unit.week"), detail: tr("kpi.avgSessions.detail"), tone: "accent2" },
        { label: tr("cover.longestStreak.label"), value: String(a.longestStreak), unit: tr("unit.days", { count: a.longestStreak }), detail: tr("kpi.longestStreak.detail"), tone: "positive" }
      ], { perRow: 4, gap: 9 }));

      if (con.grid) {
        nodes.push(L.chartCard({
          title: tr("consistency.calendar.title"),
          subtitle: tr("consistency.calendar.subtitle", { weekStart: weekStartLabel }),
          svg: G.heatmap({ width: CW, height: 132, grid: con.grid, weekStartsOn: con.weekStartsOn }),
          caption: tr("consistency.calendar.caption"),
          after: 10
        }));
      }

      const elapsedMonths = a.months.filter((x) => x.elapsedDays > 0 && x.consistencyPct != null);
      if (con.grid) {
        nodes.push(L.callout(tr("consistency.defined.title"),
          tr("consistency.defined.body"),
          { tone: "info" }));
      }
      if (con.grid && ((a.weekdayDistribution && a.weekdayDistribution.some((d) => d.workouts > 0)) || elapsedMonths.length)) {
        nodes.push({ text: "", pageBreak: "before" });
      }

      if (a.weekdayDistribution && a.weekdayDistribution.some((d) => d.workouts > 0)) {
        nodes.push(L.chartCard({
          title: tr("consistency.weekday.title"),
          subtitle: tr("consistency.weekday.subtitle"),
          svg: G.barChart({
            width: CW,
            height: 164,
            labels: a.weekdayDistribution.map((d) => d.short),
            series: [{ name: tr("chart.sessions"), values: a.weekdayDistribution.map((d) => d.workouts), color: CH.workouts }],
            valueFormatter: (v) => String(Math.round(v)),
            showValues: true
          }),
          caption: a.mostActiveWeekday
            ? tr("consistency.weekday.caption", {
                day: a.mostActiveWeekday.day,
                sessions: countOf("sessions", a.mostActiveWeekday.workouts),
                activeDays: countOf("activeDays", a.mostActiveWeekday.activeDays)
              })
            : tr("consistency.weekday.none"),
          after: 10
        }));
      }

      if (elapsedMonths.length) {
        nodes.push(L.chartCard({
          title: tr("consistency.monthly.title"),
          subtitle: tr("consistency.monthly.subtitle"),
          svg: G.barChart({
            width: CW,
            height: 150,
            labels: elapsedMonths.map((x) => x.label),
            series: [{ name: tr("consistency.monthly.series"), values: elapsedMonths.map((x) => Math.round(x.consistencyPct)), color: CH.colors[2] }],
            valueFormatter: (v) => fmtPctInt(Math.round(v)),
            showValues: true
          }),
          caption: tr("consistency.monthly.caption"),
          after: 8
        }));
      }
      nodes.push(L.note(tr("consistency.workoutDayNote"), { after: 0 }));
      return nodes;
    }

    function sectionBody() {
      const sec = sectionByKey("body");
      const b = report.body;
      const nodes = [L.sectionHeader(sec)];

      if (!b.allStats.length) {
        nodes.push(L.note(tr("body.noMeasurements", { year }), { after: 0 }));
        return nodes;
      }

      b.series.forEach((s, idx) => {
        const typeName = measLabel(s.type);
        const unit = s.unit ? " " + s.unit : "";
        const fmt = (v) => S.fmtNum(v, 1) + (s.unit ? " " + s.unit : "");
        const delta = Number(s.latest.value) - Number(s.first.value);
        const dirWord = delta < -0.0001 ? tr("body.trend.decreased") : delta > 0.0001 ? tr("body.trend.increased") : tr("body.trend.steady");
        const pctNum = s.pctChange == null ? null : Math.round(s.pctChange * 10) / 10;
        const pctText = pctNum == null ? "—" : fmtPctNum(pctNum, 1);
        const stats = [
          { label: tr("body.stat.firstReading"), value: fmt(s.first.value) },
          { label: tr("body.stat.latestReading"), value: fmt(s.latest.value) },
          { label: tr("body.stat.absoluteChange"), value: (delta < -0.0001 ? "-" : delta > 0.0001 ? "+" : "") + S.fmtNum(Math.abs(Math.round(delta * 100) / 100), 2) + unit },
          { label: tr("body.stat.percentageChange"), value: pctText },
          { label: tr("body.stat.lowest"), value: fmt(s.min) },
          { label: tr("body.stat.highest"), value: fmt(s.max) },
          { label: tr("body.stat.readings"), value: String(s.count) },
          { label: tr("body.stat.unit"), value: s.unit || "—" }
        ];
        const labelsM = s.records.map((r) => fmtShort(r.date));
        const svg = G.lineChart({
          width: CW,
          height: 146,
          labels: labelsM,
          series: [{ name: typeName, values: s.records.map((r) => r.value), color: CH.colors[idx % CH.colors.length] }],
          valueFormatter: (v) => S.fmtNum(v, 1),
          showPoints: true
        });
        const block = {
          stack: [
            L.subsectionTitle(typeName, { outline: true, outlineParentId: "sec-body", outlineText: tr("body.outline.trend", { type: typeName }), id: "measurement-" + idx }),
            L.statStrip(stats, { perRow: 4, valueSize: 10 }),
            L.chartCard({
              title: tr("body.chart.title", { type: typeName }),
              subtitle: tr("body.chart.subtitle", {
                unit: s.unit || tr("body.chart.noUnit"),
                readings: s.count,
                from: fmtDate(s.first.date),
                to: fmtDate(s.latest.date)
              }),
              svg,
              caption: tr("body.chart.caption", {
                type: typeName,
                dir: dirWord,
                first: fmt(s.first.value),
                firstDate: fmtShort(s.first.date),
                latest: fmt(s.latest.value),
                latestDate: fmtShort(s.latest.date),
                pctSuffix: s.pctChange != null && Math.abs(delta) > 0.0001 ? tr("body.chart.pctSuffix", { pct: pctText }) : "",
                min: fmt(s.min),
                max: fmt(s.max),
                unit: s.unit || tr("body.chart.recordedUnit")
              }),
              after: 0
            })
          ],
          unbreakable: true,
          margin: [0, 0, 0, 14]
        };
        nodes.push(block);
      });

      if (b.singles.length) {
        nodes.push({ text: "", margin: [0, 0, 0, 4] });
        nodes.push(L.subsectionTitle(tr("body.singles.title"), { margin: [0, 4, 0, 6] }));
        nodes.push(L.dataTable({
          headers: [
            tr("body.singles.headers.measurement"),
            tr("body.singles.headers.latestValue"),
            tr("body.singles.headers.date"),
            tr("body.singles.headers.status")
          ],
          rows: b.singles.map((s) => [
            measLabel(s.type),
            { text: S.fmtNum(s.latest.value, 1) + (s.unit ? " " + s.unit : ""), alignment: "right" },
            fmtDate(s.latest.date),
            tr("body.singles.status")
          ]),
          widths: [122, 96, 108, 177],
          align: ["left", "right", "left", "left"],
          after: 12
        }));
      }

      if (b.excludedReadings > 0) {
        nodes.push(L.callout(tr("body.excluded.title"),
          tr("body.excluded.body", { count: b.excludedReadings }),
          { tone: "warning" }));
      }

      // Body-composition snapshot (dated, estimated, non-diagnostic).
      const comp = b.composition;
      nodes.push({ text: "", margin: [0, 0, 0, 4] });
      nodes.push(L.subsectionTitle(tr("body.comp.title"), { outline: true, outlineParentId: "sec-body", outlineText: tr("body.comp.outline") }));
      const compCards = [];
      if (comp && comp.bmi != null) {
        compCards.push({ label: tr("body.comp.bmi.label"), value: S.fmtNum(comp.bmi, 1), unit: "kg/m²", detail: comp.bmiCategory || tr("body.comp.bmiUnavailable"), tone: "accent" });
      }
      if (comp && comp.bodyFat != null) {
        compCards.push({ label: tr("body.comp.bodyFat.label"), value: S.fmtNum(comp.bodyFat, 1), unit: "%", detail: (comp.bodyFatCategory || tr("body.comp.estimate")) + " · " + tr("body.comp.navy"), tone: "accent2" });
      }
      if (comp && comp.leanMassKg != null) {
        compCards.push({ label: tr("body.comp.leanMass.label"), value: S.fmtNum(comp.leanMassKg, 1), unit: "kg", detail: tr("body.comp.derived"), tone: "accent2" });
      }
      if (comp && comp.fatMassKg != null) {
        compCards.push({ label: tr("body.comp.fatMass.label"), value: S.fmtNum(comp.fatMassKg, 1), unit: "kg", detail: tr("body.comp.derived"), tone: "accent2" });
      }
      if (comp && comp.waistToHeight != null) {
        compCards.push({ label: tr("body.comp.waistHeight.label"), value: S.fmtNum(comp.waistToHeight, 2), unit: "", detail: tr("body.comp.waistHeight.detail"), tone: "info" });
      }
      if (compCards.length) nodes.push(L.kpiGrid(compCards, { perRow: Math.min(3, compCards.length), gap: 9 }));

      const missingFor = (codes) => {
        if (!comp) return [];
        const codeList = Array.isArray(comp.missingCodes) ? comp.missingCodes : [];
        const list = Array.isArray(comp.missing) ? comp.missing : [];
        if (codeList.length) {
          return codes.filter((c) => codeList.indexOf(c) !== -1).map((c) => {
            const idx = codeList.indexOf(c);
            return list[idx] != null ? list[idx] : c;
          });
        }
        if (codes.indexOf("weight") !== -1) return list.filter((x) => x === "weight" || x === "height");
        return list.filter((x) => /neck|waist|hips|height/.test(x));
      };

      const compNotes = [];
      if (comp && !comp.sexProvided) {
        compNotes.push(tr("body.comp.notes.noSex"));
      } else if (comp && comp.sexProvided && comp.bodyFat == null) {
        const needed = missingFor(["neck", "waist", "hips", "height"]);
        compNotes.push(tr("body.comp.notes.missingCirc", {
          needed: needed.length ? needed.join(", ") : tr("body.comp.notes.requiredCirc")
        }));
      }
      if (comp && comp.missing.length && comp.bmi == null) {
        const missingBmi = missingFor(["weight", "height"]);
        compNotes.push(tr("body.comp.notes.missingBmi", {
          missing: missingBmi.length ? missingBmi.join(", ") : tr("body.comp.notes.missingBmiFallback")
        }));
      }
      compNotes.push(tr("body.comp.notes.general"));
      nodes.push(L.callout(tr("body.comp.notes.title"), compNotes.map((n) => "• " + n).join("\n"), { tone: "info", fill: C.surface }));
      return nodes;
    }

    function sectionComparison() {
      const sec = sectionByKey("comparison");
      const cmp = report.comparison;
      const nodes = [L.sectionHeader(sec)];

      const rangeNote = cmp.equivalentPeriod
        ? tr("comparison.range.equivalent", { rangeA: cmp.rangeLabelA, yearA: cmp.yearA, rangeB: cmp.rangeLabelB, yearB: cmp.yearB })
        : tr("comparison.range.complete", { rangeA: cmp.rangeLabelA, yearA: cmp.yearA, rangeB: cmp.rangeLabelB, yearB: cmp.yearB });
      nodes.push(L.callout(tr("comparison.range.title"), rangeNote + tr("comparison.range.suffix"), { tone: "info" }));

      const pctText = (r) => {
        if (!r || r.a == null || r.b == null) return "—";
        if (r.diff === 0) return tr("comparison.pct.unchanged");
        if (r.pct == null) return tr("comparison.pct.absolute", { value: (r.diff > 0 ? "+" : "") + S.fmtNum(r.diff) });
        return tr("comparison.pct.vs", { value: (r.pct > 0 ? "+" : "") + fmtPctInt(Math.round(r.pct)), year: cmp.yearB });
      };
      // Comparison changes are descriptive, not good/bad judgments: keep the
      // delta text neutral for every metric.
      const deltaTone = () => "flat";
      const cmpCards = [
        { label: tr("cover.workouts.label"), value: S.fmtNum(cmp.totals.workouts.a), unit: tr("comparison.vs", { value: S.fmtNum(cmp.totals.workouts.b) }), delta: { text: pctText(cmp.totals.workouts), tone: deltaTone(cmp.totals.workouts) }, detail: tr("comparison.detail.sessions"), tone: "accent" },
        { label: tr("cover.activeDays.label"), value: S.fmtNum(cmp.totals.days.a), unit: tr("comparison.vs", { value: S.fmtNum(cmp.totals.days.b) }), delta: { text: pctText(cmp.totals.days), tone: deltaTone(cmp.totals.days) }, detail: tr("comparison.detail.activeDays"), tone: "info" }
      ];
      if (cmp.totals.duration.a != null && cmp.totals.duration.b != null) {
        cmpCards.push({ label: tr("comparison.trainingDuration.label"), value: S.fmtDuration(cmp.totals.duration.a), unit: tr("comparison.vs", { value: S.fmtDuration(cmp.totals.duration.b) }), delta: { text: pctText(cmp.totals.duration), tone: deltaTone(cmp.totals.duration) }, detail: tr("comparison.detail.recordedDuration"), tone: "accent2" });
      }
      if (cmp.totals.calories.a != null && cmp.totals.calories.b != null) {
        cmpCards.push({ label: tr("cover.calories.label"), value: S.fmtNum(cmp.totals.calories.a), unit: tr("comparison.vs", { value: S.fmtNum(cmp.totals.calories.b) }), delta: { text: pctText(cmp.totals.calories), tone: deltaTone(cmp.totals.calories) }, detail: tr("comparison.detail.validCalories"), tone: "warning" });
      }
      nodes.push(L.kpiGrid(cmpCards, { perRow: Math.min(4, cmpCards.length), gap: 9, valueSize: 15 }));

      const labels = cmp.months.map((m) => m.label);
      nodes.push(L.chartCard({
        title: tr("comparison.monthly.title"),
        subtitle: tr("comparison.monthly.subtitle", { yearA: cmp.yearA, yearB: cmp.yearB }),
        svg: G.barChart({
          width: CW,
          height: 176,
          labels,
          series: [
            { name: String(cmp.yearA), values: cmp.months.map((m) => m.a.workouts), color: CH.workouts },
            { name: String(cmp.yearB), values: cmp.months.map((m) => m.b.workouts), color: CH.compareB }
          ],
          valueFormatter: (v) => String(Math.round(v))
        }),
        caption: tr("comparison.monthly.caption"),
        after: 10
      }));

      nodes.push(L.chartCard({
        title: tr("comparison.cumulative.title"),
        subtitle: tr("comparison.cumulative.subtitle"),
        svg: G.lineChart({
          width: CW,
          height: 160,
          labels,
          series: [
            { name: String(cmp.yearA), values: cmp.months.map((m) => m.cumA.workouts), color: CH.workouts },
            { name: String(cmp.yearB), values: cmp.months.map((m) => m.cumB.workouts), color: CH.compareB }
          ],
          valueFormatter: (v) => S.fmtNum(v)
        }),
        caption: tr("comparison.cumulative.caption"),
        after: 10
      }));

      const rows = [];
      const addCmpRow = (label, key, fmt) => {
        const r = cmp.totals[key];
        if (!r || r.a == null || r.b == null) return;
        rows.push([
          label,
          { text: fmt(r.a), alignment: "right" },
          { text: fmt(r.b), alignment: "right" },
          { text: r.diff == null ? "—" : (r.diff > 0 ? "+" : r.diff < 0 ? "-" : "") + fmt(Math.abs(r.diff)), alignment: "right" },
          { text: pctText(r), alignment: "right" }
        ]);
      };
      addCmpRow(tr("comparison.row.workouts"), "workouts", (v) => S.fmtNum(v));
      addCmpRow(tr("comparison.row.activeDays"), "days", (v) => S.fmtNum(v));
      addCmpRow(tr("comparison.row.recordedDuration"), "duration", (v) => S.fmtDuration(v));
      addCmpRow(tr("comparison.row.recordedCalories"), "calories", (v) => S.fmtNum(v));
      addCmpRow(tr("comparison.row.avgDuration"), "avgDuration", (v) => S.fmtDuration(v));
      addCmpRow(tr("comparison.row.avgCalories"), "avgCalories", (v) => S.fmtNum(v));
      if (rows.length) {
        nodes.push(L.dataTable({
          title: tr("comparison.table.title"),
          headers: [tr("comparison.table.headers.metric"), String(year), String(cmp.yearB), tr("comparison.table.headers.difference"), tr("comparison.table.headers.change")],
          rows,
          widths: [152, 82, 82, 82, 105],
          align: ["left", "right", "right", "right", "right"],
          after: 8
        }));
      }

      const coverageNote = [];
      if (cmp.totals.duration.a == null || cmp.totals.duration.b == null) coverageNote.push(tr("comparison.coverage.duration"));
      if (cmp.totals.calories.a == null || cmp.totals.calories.b == null) coverageNote.push(tr("comparison.coverage.calories"));
      if (coverageNote.length) nodes.push(L.callout(tr("comparison.coverage.title"), coverageNote.join(" "), { tone: "warning" }));

      const dirs = [];
      ["workouts", "days", "duration", "calories"].forEach((key) => {
        const noun = tr("comparison.noun." + key);
        const r = cmp.totals[key];
        if (r && r.a != null && r.b != null && r.diff != null && r.diff !== 0) dirs.push({ noun, up: r.diff > 0 });
      });
      if (dirs.length) {
        const up = dirs.filter((d) => d.up).map((d) => d.noun);
        const down = dirs.filter((d) => !d.up).map((d) => d.noun);
        const list = (arr) => arr.length > 1 ? arr.slice(0, -1).join(", ") + tr("common.and") + arr[arr.length - 1] : arr[0];
        let text;
        if (up.length && !down.length) text = tr("comparison.summary.allUp", { year, list: list(up) });
        else if (!up.length && down.length) text = tr("comparison.summary.allDown", { year, list: list(down) });
        else text = tr("comparison.summary.mixed", { year, up: list(up), down: list(down), yearB: cmp.yearB });
        nodes.push(L.body(text, { size: 9, color: C.inkSoft, after: 0 }));
      }
      return nodes;
    }

    function sectionInsights() {
      const sec = sectionByKey("insights");
      const nodes = [L.sectionHeader(sec)];
      nodes.push(L.body(tr("insights.intro"), { size: 8.5, after: 6 }));
      report.insights.forEach((ins) => nodes.push(L.insightCard(ins)));
      return nodes;
    }

    function sectionLog() {
      const sec = sectionByKey("log");
      const log = report.workoutLog || [];
      const nodes = [L.sectionHeader(sec)];
      nodes.push(L.callout(tr("log.privacy.title"),
        tr("log.privacy.body"),
        { tone: "info" }));
      nodes.push(L.dataTable({
        title: tr("log.table.title"),
        subtitle: tr("log.table.subtitle", { sessions: countOf("sessions", log.length), year }),
        headers: [tr("log.table.headers.date"), tr("log.table.headers.type"), tr("log.table.headers.duration"), tr("log.table.headers.calories")],
        rows: log.map((w) => [
          fmtDate(w.date),
          typesLabel(w.types),
          { text: w.duration == null ? "—" : S.fmtDuration(w.duration), alignment: "right" },
          { text: w.calories == null ? "—" : S.fmtNum(w.calories) + " " + tr("unit.kcal"), alignment: "right" }
        ]),
        widths: [108, 221, 84, 90],
        align: ["left", "left", "right", "right"],
        note: tr("log.table.note"),
        after: 0
      }));
      if (!log.length) nodes.push(L.note(tr("log.empty"), { after: 0 }));
      return nodes;
    }

    function sectionMethodology() {
      const sec = sectionByKey("methodology");
      const m = report.methodology;
      const a = report.overview.analytics;
      const nodes = [L.sectionHeader(sec)];
      const definition = tr("method.definition");
      const periodLines = [
        tr("method.period.window", { period: m.periodLabel, progress: meta.isCurrentYear ? tr("method.period.current") : tr("method.period.complete") }),
        tr("method.coverage.actual", { coverage: meta.actualCoverageLabel || tr("method.coverage.none"), generated: m.generatedLabel }),
        tr("method.weekday", { day: m.weekStartsOn }),
        tr("method.elapsed", { elapsed: S.fmtNum(m.elapsedDays), workouts: S.fmtNum(m.workouts) })
      ];

      if (!meta.hasData) {
        nodes.push(L.callout(tr("method.empty.title", { year }),
          tr("method.empty.body"),
          { tone: "info" }));
        nodes.push(L.body(tr("method.empty.populatedNote"), { size: 9, after: 10 }));
        nodes.push(L.subsectionTitle(tr("method.sub.period"), { margin: [0, 0, 0, 5] }));
        nodes.push(L.bulletList(periodLines));
        nodes.push(L.subsectionTitle(tr("method.sub.quality"), { margin: [0, 2, 0, 5] }));
        nodes.push(L.bulletList([
          tr("method.empty.bullet.duration"),
          tr("method.empty.bullet.excluded"),
          tr("method.empty.bullet.privacy"),
          tr("method.bullet.engine", { engine: m.engine })
        ]));
        nodes.push(L.note(definition, { after: 0 }));
        return nodes;
      }

      nodes.push(L.subsectionTitle(tr("method.sub.period"), { margin: [0, 0, 0, 5] }));
      nodes.push(L.bulletList(periodLines));

      nodes.push(L.subsectionTitle(tr("method.sub.definitions"), { margin: [0, 2, 0, 5] }));
      nodes.push(L.bulletList([
        tr("method.def.workout"),
        tr("method.def.typeMentions"),
        tr("method.def.avgDuration"),
        tr("method.def.totals"),
        tr("method.def.consistency"),
        tr("method.def.streaks"),
        tr("method.def.avgSessions"),
        tr("method.def.weekday"),
        tr("method.def.month")
      ]));

      // Page 2 starts with measurement normalization so both methodology
      // pages carry substantial content and no heading is left alone.
      nodes.push({ text: "", pageBreak: "before" });
      nodes.push(L.subsectionTitle(tr("method.sub.normalization"), { margin: [0, 0, 0, 5] }));
      const compMissing = report.body.composition && report.body.composition.missing.length
        ? report.body.composition.missing.join(", ") : null;
      const missingSuffix = compMissing ? tr("method.meas.estimates.missing", { missing: compMissing }) : "";
      nodes.push(L.bulletList([
        tr("method.meas.grouped"),
        tr("method.meas.units"),
        tr("method.meas.pct"),
        tr("method.meas.bmi"),
        tr("method.meas.bodyFat"),
        tr("method.meas.estimates") + missingSuffix
      ]));

      nodes.push(L.subsectionTitle(tr("method.sub.comparisons"), { margin: [0, 2, 0, 5] }));
      if (report.comparison) {
        nodes.push(L.bulletList([
          tr("method.comparison.periods", { year, yearB: report.comparison.yearB, rangeA: report.comparison.rangeLabelA, rangeB: report.comparison.rangeLabelB }),
          tr("method.comparison.current"),
          tr("method.comparison.percent")
        ]));
      } else {
        nodes.push(L.note(tr("method.comparison.none"), { after: 8 }));
      }

      nodes.push(L.subsectionTitle(tr("method.sub.quality"), { margin: [0, 2, 0, 6] }));
      const dq = [];
      if (a.workouts > 0) {
        const coverageDetail = (pct) => pct == null ? tr("method.dq.unavailable") : tr("method.dq.coverage", { pct: fmtPctInt(Math.round(pct)) });
        dq.push({ label: tr("method.dq.sessionsDuration"), value: S.fmtNum(a.duration.recorded) + " / " + S.fmtNum(a.workouts), detail: coverageDetail(a.duration.coveragePct) });
        dq.push({ label: tr("method.dq.sessionsCalories"), value: S.fmtNum(a.calories.recorded) + " / " + S.fmtNum(a.workouts), detail: coverageDetail(a.calories.coveragePct) });
      }
      dq.push({ label: tr("method.dq.excluded"), value: S.fmtNum(report.body.excludedReadings), detail: tr("method.dq.excludedDetail") });
      dq.push({ label: tr("method.dq.external"), value: "0", detail: tr("method.dq.externalDetail") });
      nodes.push(L.statStrip(dq, { perRow: Math.min(4, dq.length), valueSize: 11 }));
      const pctSuffix = (pct) => pct == null ? "" : tr("method.pctSuffix", { pct: fmtPctInt(Math.round(pct)) });
      nodes.push(L.bulletList([
        tr("method.bullet.duration", { recorded: S.fmtNum(a.duration.recorded), workouts: S.fmtNum(a.workouts), pct: pctSuffix(a.duration.coveragePct) }),
        tr("method.bullet.calories", { recorded: S.fmtNum(a.calories.recorded), workouts: S.fmtNum(a.workouts), pct: pctSuffix(a.calories.coveragePct) }),
        tr("method.bullet.excluded", { count: S.fmtNum(report.body.excludedReadings) }),
        tr("method.empty.bullet.privacy"),
        tr("method.bullet.engine", { engine: m.engine })
      ]));
      nodes.push(L.note(definition, { after: 0 }));
      return nodes;
    }

    /* ---------------- assemble content ---------------- */

    const content = [];
    content.push({ stack: coverContent(), pageBreak: "after" });

    const includeToc = meta.hasData && report.sections.length >= 2;
    if (includeToc) {
      content.push({
        stack: [
          { text: tr("toc.title"), font: TY.displayFont, fontSize: 24, bold: true, color: C.ink, margin: [0, 8, 0, 4] },
          { text: tr("toc.subtitle", { year }), fontSize: 9.5, color: C.muted, margin: [0, 0, 0, 16] },
          {
            toc: {
              id: "reportToc",
              title: { text: "", margin: [0, 0, 0, 0] },
              textStyle: { fontSize: 10.5, color: C.inkSoft, bold: false },
              numberStyle: { fontSize: 10.5, color: C.accent, bold: true },
              textMargin: [0, 0, 0, 7]
            }
          },
          { text: "", margin: [0, 0, 0, 10] },
          L.note(tr("toc.note"), { after: 0 })
        ],
        pageBreak: "after"
      });
    }

    const renderers = {
      overview: sectionOverview,
      training: sectionTraining,
      monthly: sectionMonthly,
      consistency: sectionConsistency,
      body: sectionBody,
      comparison: sectionComparison,
      insights: sectionInsights,
      log: sectionLog,
      methodology: sectionMethodology
    };
    report.sections.forEach((sec, i) => {
      const fn = renderers[sec.key];
      if (!fn) return;
      const nodes = fn();
      if (i > 0) content.push({ text: "", pageBreak: "before" });
      nodes.forEach((n, idx) => {
        if (idx === 0 && sec.key !== "overview") n.margin = [0, 0, 0, n.margin ? n.margin[3] : 14];
        content.push(n);
      });
    });

    const docDefinition = {
      info: {
        title: tr("info.title", { year }),
        author: tr("info.author"),
        subject: tr("info.subject"),
        keywords: tr("info.keywords", { year }),
        creator: tr("info.creator", { version: Focus.PdfLoader.VERSION })
      },
      pageSize: "A4",
      pageOrientation: "portrait",
      pageMargins: [46, 66, 46, 58],
      defaultStyle: {
        font: TY.font,
        fontSize: TY.body,
        color: C.ink,
        lineHeight: 1.18
      },
      background: (currentPage, pageSize) => ({
        canvas: [{ type: "rect", x: 0, y: 0, w: pageSize.width, h: pageSize.height, color: C.pageBg }]
      }),
      header: (currentPage) => {
        if (currentPage === 1) return { text: "" };
        return {
          margin: [46, 24, 46, 0],
          stack: [
            {
              columns: [
                { text: "FOCUS", font: TY.displayFont, fontSize: 8, bold: true, color: C.accent, characterSpacing: 1.1 },
                { text: tr("header.reportTitle", { year }), fontSize: 7.5, color: C.muted, alignment: "center" },
                { text: tr("header.local"), fontSize: 7.5, color: C.faint, alignment: "right" }
              ]
            },
            { canvas: [{ type: "line", x1: 0, y1: 0, x2: CW, y2: 0, lineWidth: 0.5, lineColor: C.border }], margin: [0, 6, 0, 0] }
          ]
        };
      },
      footer: (currentPage, pageCount) => {
        if (currentPage === 1) return { text: "" };
        return {
          margin: [46, 20, 46, 0],
          stack: [
            { canvas: [{ type: "line", x1: 0, y1: 0, x2: CW, y2: 0, lineWidth: 0.5, lineColor: C.border }] },
            {
              columns: [
                { text: tr("footer.generated"), fontSize: TY.footer, color: C.muted },
                { text: tr("footer.page", { page: currentPage, total: pageCount }), fontSize: TY.footer, color: C.muted, alignment: "right" }
              ],
              margin: [0, 5, 0, 0]
            }
          ]
        };
      },
      content
    };
    return docDefinition;
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfDocument = {
    build
  };
})();
