/* =========================================================================
 * Focus.PdfDocument — pdfmake document definition for the annual report.
 * Receives a prepared report model. Does not query storage or calculate
 * statistics itself.
 * ========================================================================= */
(function () {
  "use strict";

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
              { text: "FOCUS  /  WORKOUT & FITNESS TRACKER", font: TY.displayFont, fontSize: 8.5, bold: true, color: C.coverAccent, characterSpacing: 1.4, margin: [0, 0, 0, 18] },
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
        ["Reporting period", meta.periodLabel],
        ["Generated", meta.generatedLabel + " · locally on this device"],
        ["Data coverage", meta.actualCoverageLabel || "No records in the selected year"],
        ["Comparison", report.comparison ? report.comparison.rangeLabelA + " vs " + report.comparison.rangeLabelB : "Not included"]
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
        : L.callout("No records in this year",
            "There are no valid workouts or body measurements for **" + year + "**. Add records from the app and export again to build the full report.",
            { tone: "info" });

      const intro = meta.hasData
        ? L.body("This report analyses the records stored locally in Focus for **" + year + "**. It combines activity totals, monthly patterns, consistency, body measurements, comparisons and transparent methodology. No personal notes are included in the report or its optional workout log.", { size: 9.2, color: C.inkSoft, after: 0 })
        : L.body("This report was generated from the local Focus database. No workout or body-measurement records exist for the selected reporting period, so no analytical sections were created.", { size: 9.2, color: C.inkSoft, after: 0 });

      const footerNote = L.note("Focus · Annual Performance Report · " + year + " · Generated locally with pdfmake " + Focus.PdfLoader.VERSION + ". No data leaves this device.", { after: 0 });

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
        const cards = [
          { label: "Measurement readings", value: S.fmtNum(b.allStats.reduce((n, s) => n + s.count, 0)), unit: "records", tone: "accent" },
          { label: "Measurement types", value: S.fmtNum(b.allStats.length), unit: "types", tone: "info" },
          { label: "Types with trend", value: S.fmtNum(b.series.length), unit: "chartable", tone: "positive" },
          { label: "Single readings", value: S.fmtNum(b.singles.length), unit: "types", tone: "accent2" }
        ];
        nodes.push(L.kpiGrid(cards, { perRow: 4, gap: 9 }));
        nodes.push(L.callout("Measurements-only year",
          "No workouts were recorded in **" + year + "**. This report focuses on body measurements; workout performance and consistency sections are omitted.",
          { tone: "info" }));
      }
      return nodes;
    }

    function sectionTraining() {
      const sec = sectionByKey("training");
      const t = report.training;
      const nodes = [L.sectionHeader(sec)];

      const cards = [
        { label: "Workouts", value: S.fmtNum(t.totalWorkouts), unit: "sessions", detail: t.activeDays + " active days", tone: "accent" },
        {
          label: "Training time",
          value: t.duration.total != null ? S.fmtDuration(t.duration.total) : "—",
          unit: "",
          detail: t.duration.total != null ? t.duration.recorded + " of " + t.totalWorkouts + " sessions recorded" : "No valid duration recorded",
          tone: "accent2"
        },
        {
          label: "Recorded calories",
          value: t.calories.total != null ? S.fmtNum(t.calories.total) : "—",
          unit: t.calories.total != null ? "kcal" : "",
          detail: t.calories.total != null ? t.calories.recorded + " of " + t.totalWorkouts + " workouts recorded" : "No valid calories recorded",
          tone: "info"
        },
        { label: "Longest streak", value: String(report.overview.analytics.longestStreak), unit: report.overview.analytics.longestStreak === 1 ? "day" : "days", detail: "consecutive workout days", tone: "positive" }
      ];
      nodes.push(L.kpiGrid(cards, { perRow: 4, gap: 9 }));

      nodes.push(L.statStrip([
        { label: "Avg duration / session (recorded)", value: t.averages.duration != null ? S.fmtDuration(t.averages.duration) : "—" },
        { label: "Avg calories / workout (recorded)", value: t.averages.calories != null ? S.fmtNum(Math.round(t.averages.calories)) + " kcal" : "—" },
        { label: "Avg sessions / week", value: t.averages.sessionsPerWeek != null ? t.averages.sessionsPerWeek.toFixed(1) : "—" },
        { label: "Longest recorded session", value: t.longestWorkout ? S.fmtDuration(t.longestWorkout.value) : "—" }
      ], { perRow: 4, valueSize: 10.5 }));

      if (t.longestWorkout) {
        nodes.push(L.callout("Longest recorded session",
          "**" + S.fmtDuration(t.longestWorkout.value) + "** on **" + fmtDate(t.longestWorkout.date) + "**" +
            (t.longestWorkout.type ? " (" + t.longestWorkout.type + ")" : "") + ".",
          { tone: "accent2" }));
      }

      if (t.typeDistribution.length) {
        const sortedTypes = t.typeDistribution.slice().sort((a, b) => b.value - a.value);
        const maxSlices = 7;
        const slices = sortedTypes.slice(0, maxSlices).map((s, i) => ({
          label: s.label,
          value: s.value,
          color: CH.colors[i % CH.colors.length]
        }));
        if (sortedTypes.length > maxSlices) {
          const rest = sortedTypes.slice(maxSlices).reduce((sum, s) => sum + s.value, 0);
          if (rest > 0) slices.push({ label: "Other types", value: rest, color: CH.muted });
        }
        const svg = G.donutChart({
          width: CW,
          height: 172,
          slices,
          centerLabel: "type mentions",
          centerFormatter: (n) => String(n)
        });
        const top = sortedTypes[0];
        const groupedNote = sortedTypes.length > maxSlices
          ? " Types beyond the top " + maxSlices + " are grouped as Other types."
          : "";
        nodes.push(L.chartCard({
          title: "Training mix by type mentions",
          subtitle: t.typeMentions + " type mentions across " + t.totalWorkouts + " workouts",
          svg,
          caption: "**" + top.label + "** was the most frequent type mention (**" + Math.round(top.pct) + "%**). Each workout counts once per type it was tagged with; multi-type sessions therefore add more than one mention." + groupedNote,
          after: 12
        }));
      }

      if (t.weekdayDistribution && t.weekdayDistribution.some((d) => d.workouts > 0)) {
        const svg = G.barChart({
          width: CW,
          height: 168,
          labels: t.weekdayDistribution.map((d) => d.short),
          series: [{ name: "Sessions", values: t.weekdayDistribution.map((d) => d.workouts), color: CH.workouts }],
          valueFormatter: (v) => String(Math.round(v)),
          showValues: true
        });
        nodes.push(L.chartCard({
          title: "Sessions by weekday",
          subtitle: "Configured week starts on " + report.methodology.weekStartsOn + " · counts sessions, not active days",
          svg,
          caption: t.mostActiveWeekday
            ? "**" + t.mostActiveWeekday.day + "** had the most sessions (**" + t.mostActiveWeekday.workouts + "** across **" + t.mostActiveWeekday.activeDays + " active days**)."
            : "No weekday pattern is available yet.",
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
        if (!m.busiest) return "No completed month had recorded activity in this period.";
        let s = "Busiest completed month: **" + m.busiest.label + "** with **" + m.busiest.workouts + " workout" + (m.busiest.workouts === 1 ? "" : "s") + "** across **" + m.busiest.activeDays + " active day" + (m.busiest.activeDays === 1 ? "" : "s") + "**.";
        if (m.quietest && m.quietest.label !== m.busiest.label) {
          s += " Quietest completed month: **" + m.quietest.label + "** with **" + m.quietest.workouts + "** workout" + (m.quietest.workouts === 1 ? "" : "s") + ".";
        }
        if (a.isCurrentYear) s += " The chart shows elapsed months only; the current month may be incomplete.";
        return s;
      })();
      nodes.push(L.chartCard({
        title: "Workouts per month",
        subtitle: a.isCurrentYear ? "Elapsed months through " + fmtDate(meta.generatedISO) : "Full calendar year " + year,
        svg: G.barChart({
          width: CW, height: 172, labels,
          series: [{ name: "Workouts", values: elapsedMonths.map((x) => x.workouts), color: CH.workouts }],
          valueFormatter: (v) => String(Math.round(v)), showValues: true
        }),
        caption: workoutCaption,
        after: 10
      }));

      if (a.duration.recorded > 0) {
        const topDur = elapsedMonths.filter((x) => x.duration.total != null).sort((x, y) => y.duration.total - x.duration.total)[0];
        const cap = "Duration was recorded for **" + a.duration.recorded + " of " + a.workouts + " workouts** (" + Math.round(a.duration.coveragePct) + "%). Months without a valid duration are left empty, not treated as zero." +
          (topDur ? " Highest recorded training time: **" + topDur.label + "** (" + S.fmtDuration(topDur.duration.total) + ")." : "");
        nodes.push(L.chartCard({
          title: "Training time per month",
          subtitle: "Minutes from workouts with a valid duration · months with no recorded duration appear as gaps",
          svg: G.barChart({
            width: CW, height: 160, labels,
            series: [{ name: "Minutes", values: elapsedMonths.map((x) => x.duration.total), color: CH.duration }],
            valueFormatter: (v) => S.fmtDuration(v)
          }),
          caption: cap,
          after: 10
        }));
      } else {
        nodes.push(L.callout("Training time unavailable",
          "No workout in **" + year + "** has a valid recorded duration, so a duration chart is omitted. Missing duration is not treated as zero.",
          { tone: "warning" }));
      }

      if (a.calories.recorded > 0) {
        const topCal = elapsedMonths.filter((x) => x.calories.total != null).sort((x, y) => y.calories.total - x.calories.total)[0];
        const cap = "Calories were recorded for **" + a.calories.recorded + " of " + a.workouts + " workouts** (" + Math.round(a.calories.coveragePct) + "%). Months without valid calories are left empty, not treated as zero." +
          (topCal ? " Highest recorded calories: **" + topCal.label + "** (" + S.fmtNum(topCal.calories.total) + " kcal)." : "");
        nodes.push(L.chartCard({
          title: "Calories per month",
          subtitle: "kcal from workouts with a valid calorie value · months without valid values appear as gaps",
          svg: G.barChart({
            width: CW, height: 160, labels,
            series: [{ name: "kcal", values: elapsedMonths.map((x) => x.calories.total), color: CH.calories }],
            valueFormatter: (v) => S.fmtNum(v)
          }),
          caption: cap,
          after: 10
        }));
      } else {
        nodes.push(L.callout("Calories unavailable",
          "No workout in **" + year + "** has a valid recorded calorie value, so a calorie chart is omitted. Missing calories are not treated as zero.",
          { tone: "warning" }));
      }

      const rows = a.months.map((x) => {
        if (x.elapsedDays <= 0) {
          return [x.label, "—", "—", "—", "—", "—", "—"];
        }
        return [
          x.label,
          { text: String(x.workouts), alignment: "right" },
          { text: String(x.activeDays), alignment: "right" },
          { text: x.consistencyPct == null ? "—" : Math.round(x.consistencyPct) + "%", alignment: "right" },
          { text: x.calories.total == null ? "—" : S.fmtNum(x.calories.total), alignment: "right" },
          { text: x.duration.total == null ? "—" : S.fmtDuration(x.duration.total), alignment: "right" },
          { text: x.duration.avg == null ? "—" : S.fmtDuration(x.duration.avg), alignment: "right" }
        ];
      });
      const footer = [
        "Total / overall",
        { text: String(a.workouts), alignment: "right" },
        { text: String(a.activeDays), alignment: "right" },
        { text: a.activeRate == null ? "—" : Math.round(a.activeRate) + "%", alignment: "right" },
        { text: a.calories.total == null ? "—" : S.fmtNum(a.calories.total), alignment: "right" },
        { text: a.duration.total == null ? "—" : S.fmtDuration(a.duration.total), alignment: "right" },
        { text: a.duration.avg == null ? "—" : S.fmtDuration(a.duration.avg), alignment: "right" }
      ];
      nodes.push(L.dataTable({
        title: "Monthly performance",
        subtitle: "Months are chronological. 0 workouts means recorded zero activity; — means outside the elapsed period or no valid recorded value.",
        headers: ["Month", "Workouts", "Active days", "Consistency", "Calories", "Duration", "Avg duration"],
        rows,
        footer,
        widths: [72, 62, 66, 70, 72, 78, 83],
        align: ["left", "right", "right", "right", "right", "right", "right"],
        unbreakable: true,
        after: 8
      }));

      const hls = [];
      if (m.busiest) hls.push({ label: "Busiest month", value: m.busiest.label + " · " + m.busiest.workouts + " workouts", tone: "positive" });
      if (m.quietest) hls.push({ label: "Quietest completed month", value: m.quietest.label + " · " + m.quietest.workouts + " workouts", tone: "warning" });
      if (m.biggestClimb) hls.push({ label: "Largest month-to-month climb", value: m.biggestClimb.prev.label + " → " + m.biggestClimb.cur.label + " · +" + m.biggestClimb.delta + " sessions", tone: "accent" });
      if (hls.length) nodes.push(L.statStrip(hls.map((h) => ({ label: h.label, value: h.value })), { perRow: Math.min(3, hls.length), valueSize: 9.8 }));

      if (a.isCurrentYear) {
        nodes.push(L.note("This is the current year, so the report compares elapsed months through " + fmtDate(meta.generatedISO) + " and does not treat future months as zero activity.", { after: 0 }));
      }
      return nodes;
    }

    function sectionConsistency() {
      const sec = sectionByKey("consistency");
      const con = report.consistency;
      const a = con.analytics;
      const nodes = [L.sectionHeader(sec)];

      nodes.push(L.kpiGrid([
        { label: "Active days", value: String(a.activeDays), unit: "of " + a.elapsedDays + " elapsed", detail: a.activeRate == null ? "—" : (a.activeRate < 1 ? "less than 1%" : Math.round(a.activeRate) + "%") + " of elapsed days", tone: "accent" },
        { label: "Inactive elapsed days", value: String(a.inactiveDays), unit: "days", detail: "elapsed days without workouts", tone: "info" },
        { label: "Avg sessions / week", value: a.avgSessionsPerWeek != null ? a.avgSessionsPerWeek.toFixed(1) : "—", unit: "/ week", detail: "over the elapsed period", tone: "accent2" },
        { label: "Longest streak", value: String(a.longestStreak), unit: a.longestStreak === 1 ? "day" : "days", detail: "consecutive workout days", tone: "positive" }
      ], { perRow: 4, gap: 9 }));

      if (con.grid) {
        nodes.push(L.chartCard({
          title: "Annual activity calendar",
          subtitle: "Weeks start on " + (con.weekStartsOn === "sunday" ? "Sunday" : "Monday") + " · each square is one calendar day",
          svg: G.heatmap({ width: CW, height: 132, grid: con.grid, weekStartsOn: con.weekStartsOn }),
          caption: "Every workout day is shown; days with recorded workouts but no valid calorie value use the lightest active shade. The legend separates no activity from recorded activity intensity.",
          after: 10
        }));
      }

      const elapsedMonths = a.months.filter((x) => x.elapsedDays > 0 && x.consistencyPct != null);
      if (con.grid) {
        nodes.push(L.callout("How consistency is measured",
          "**Active day:** a calendar day with at least one workout. **Consistency:** active days ÷ elapsed days; the current month counts only elapsed days. **Longest streak:** the longest run of consecutive active calendar days inside the year. **Avg sessions / week:** workouts ÷ (elapsed days ÷ 7), not complete calendar weeks.",
          { tone: "info" }));
      }
      if (con.grid && ((a.weekdayDistribution && a.weekdayDistribution.some((d) => d.workouts > 0)) || elapsedMonths.length)) {
        nodes.push({ text: "", pageBreak: "before" });
      }

      if (a.weekdayDistribution && a.weekdayDistribution.some((d) => d.workouts > 0)) {
        nodes.push(L.chartCard({
          title: "Weekday activity distribution",
          subtitle: "Sessions and active days by weekday in the configured week order",
          svg: G.barChart({
            width: CW,
            height: 164,
            labels: a.weekdayDistribution.map((d) => d.short),
            series: [{ name: "Sessions", values: a.weekdayDistribution.map((d) => d.workouts), color: CH.workouts }],
            valueFormatter: (v) => String(Math.round(v)),
            showValues: true
          }),
          caption: a.mostActiveWeekday
            ? "**" + a.mostActiveWeekday.day + "** leads by session count (**" + a.mostActiveWeekday.workouts + " sessions** across **" + a.mostActiveWeekday.activeDays + " active days**)."
            : "No weekday activity is recorded.",
          after: 10
        }));
      }

      if (elapsedMonths.length) {
        nodes.push(L.chartCard({
          title: "Monthly consistency",
          subtitle: "Active days as a percentage of elapsed days in each month",
          svg: G.barChart({
            width: CW,
            height: 150,
            labels: elapsedMonths.map((x) => x.label),
            series: [{ name: "Consistency", values: elapsedMonths.map((x) => Math.round(x.consistencyPct)), color: CH.colors[2] }],
            valueFormatter: (v) => Math.round(v) + "%",
            showValues: true
          }),
          caption: "Consistency uses **active days ÷ elapsed days** for each month. The current month only counts days elapsed so far; future months are omitted.",
          after: 8
        }));
      }
      nodes.push(L.note("A workout day is a calendar day with at least one workout. Multiple workouts on the same day count as one active day.", { after: 0 }));
      return nodes;
    }

    function sectionBody() {
      const sec = sectionByKey("body");
      const b = report.body;
      const nodes = [L.sectionHeader(sec)];

      if (!b.allStats.length) {
        nodes.push(L.note("No valid body measurements were found for " + year + ".", { after: 0 }));
        return nodes;
      }

      b.series.forEach((s, idx) => {
        const unit = s.unit ? " " + s.unit : "";
        const fmt = (v) => S.fmtNum(v, 1) + (s.unit ? " " + s.unit : "");
        const delta = Number(s.latest.value) - Number(s.first.value);
        const dirWord = delta < -0.0001 ? "decreased" : delta > 0.0001 ? "increased" : "held steady";
        const pctText = s.pctChange == null ? "—" : (s.pctChange > 0 ? "+" : "") + Math.round(s.pctChange * 10) / 10 + "%";
        const stats = [
          { label: "First reading", value: fmt(s.first.value) },
          { label: "Latest reading", value: fmt(s.latest.value) },
          { label: "Absolute change", value: (delta < -0.0001 ? "-" : delta > 0.0001 ? "+" : "") + S.fmtNum(Math.abs(Math.round(delta * 100) / 100), 2) + unit },
          { label: "Percentage change", value: pctText },
          { label: "Lowest", value: fmt(s.min) },
          { label: "Highest", value: fmt(s.max) },
          { label: "Readings", value: String(s.count) },
          { label: "Unit", value: s.unit || "—" }
        ];
        const labelsM = s.records.map((r) => fmtShort(r.date));
        const svg = G.lineChart({
          width: CW,
          height: 146,
          labels: labelsM,
          series: [{ name: s.type, values: s.records.map((r) => r.value), color: CH.colors[idx % CH.colors.length] }],
          valueFormatter: (v) => S.fmtNum(v, 1),
          showPoints: true
        });
        const block = {
          stack: [
            L.subsectionTitle(s.type, { outline: true, outlineParentId: "sec-body", outlineText: s.type + " trend", id: "measurement-" + idx }),
            L.statStrip(stats, { perRow: 4, valueSize: 10 }),
            L.chartCard({
              title: s.type + " over time",
              subtitle: "Unit: " + (s.unit || "not specified") + " · " + s.count + " valid readings · " + fmtDate(s.first.date) + " to " + fmtDate(s.latest.date),
              svg,
              caption: "**" + s.type + "** " + dirWord + " from **" + fmt(s.first.value) + "** (" + fmtShort(s.first.date) + ") to **" + fmt(s.latest.value) + "** (" + fmtShort(s.latest.date) + ")" +
                (s.pctChange != null && Math.abs(delta) > 0.0001 ? ", a **" + pctText + "** change" : "") +
                ". Range across the year: **" + fmt(s.min) + " to " + fmt(s.max) + "**. Values are normalized to **" + (s.unit || "the recorded unit") + "** before comparison.",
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
        nodes.push(L.subsectionTitle("Single readings — not enough history for a trend", { margin: [0, 4, 0, 6] }));
        nodes.push(L.dataTable({
          headers: ["Measurement", "Latest value", "Date", "Status"],
          rows: b.singles.map((s) => [
            s.type,
            { text: S.fmtNum(s.latest.value, 1) + (s.unit ? " " + s.unit : ""), alignment: "right" },
            fmtDate(s.latest.date),
            "One valid reading; trend not charted"
          ]),
          widths: [122, 96, 108, 177],
          align: ["left", "right", "left", "left"],
          after: 12
        }));
      }

      if (b.excludedReadings > 0) {
        nodes.push(L.callout("Excluded measurement readings",
          "**" + b.excludedReadings + "** reading" + (b.excludedReadings === 1 ? " was" : "s were") + " excluded because the value was invalid or its unit could not be converted to the measurement's display unit. Incompatible units are never compared directly.",
          { tone: "warning" }));
      }

      // Body-composition snapshot (dated, estimated, non-diagnostic).
      const comp = b.composition;
      nodes.push({ text: "", margin: [0, 0, 0, 4] });
      nodes.push(L.subsectionTitle("Body composition snapshot (estimate)", { outline: true, outlineParentId: "sec-body", outlineText: "Body composition snapshot" }));
      const compCards = [];
      if (comp && comp.bmi != null) {
        compCards.push({ label: "BMI", value: S.fmtNum(comp.bmi, 1), unit: "kg/m²", detail: comp.bmiCategory || "WHO category unavailable", tone: "accent" });
      }
      if (comp && comp.bodyFat != null) {
        compCards.push({ label: "Estimated body fat", value: S.fmtNum(comp.bodyFat, 1), unit: "%", detail: (comp.bodyFatCategory || "estimate") + " · U.S. Navy estimate", tone: "accent2" });
      }
      if (comp && comp.leanMassKg != null) {
        compCards.push({ label: "Estimated lean mass", value: S.fmtNum(comp.leanMassKg, 1), unit: "kg", detail: "derived from weight and body-fat estimate", tone: "accent2" });
      }
      if (comp && comp.fatMassKg != null) {
        compCards.push({ label: "Estimated fat mass", value: S.fmtNum(comp.fatMassKg, 1), unit: "kg", detail: "derived from weight and body-fat estimate", tone: "accent2" });
      }
      if (comp && comp.waistToHeight != null) {
        compCards.push({ label: "Waist-to-height ratio", value: S.fmtNum(comp.waistToHeight, 2), unit: "", detail: "waist ÷ height, both in cm", tone: "info" });
      }
      if (compCards.length) nodes.push(L.kpiGrid(compCards, { perRow: Math.min(3, compCards.length), gap: 9 }));

      const compNotes = [];
      if (comp && !comp.sexProvided) {
        compNotes.push("Sex was not supplied in the profile, so a body-fat estimate and body-fat classification are omitted rather than assuming a category.");
      } else if (comp && comp.sexProvided && comp.bodyFat == null) {
        const needed = comp.missing.filter((x) => /neck|waist|hips|height/.test(x));
        compNotes.push("A body-fat estimate needs height, neck and waist (plus hips when sex is female). Missing: " + (needed.length ? needed.join(", ") : "required circumference readings") + ".");
      }
      if (comp && comp.missing.length && comp.bmi == null) {
        compNotes.push("BMI needs a valid weight in kg/lb and a height in cm/in. Missing: " + comp.missing.filter((x) => x === "weight" || x === "height").join(", ") + ".");
      }
      compNotes.push("BMI uses weight converted to kg and height converted to metres; the WHO category is applied to the displayed value. Body-fat, lean-mass, fat-mass and waist-to-height values are estimates from dated readings, not a medical assessment.");
      nodes.push(L.callout("How to read these estimates", compNotes.map((n) => "• " + n).join("\n"), { tone: "info", fill: C.surface }));
      return nodes;
    }

    function sectionComparison() {
      const sec = sectionByKey("comparison");
      const cmp = report.comparison;
      const nodes = [L.sectionHeader(sec)];

      const rangeNote = cmp.equivalentPeriod
        ? "Equivalent elapsed periods are compared: **" + cmp.rangeLabelA + "** for " + cmp.yearA + " and **" + cmp.rangeLabelB + "** for " + cmp.yearB + ". The in-progress year is not compared with a full previous year."
        : "Complete calendar-year periods are compared: **" + cmp.rangeLabelA + "** (" + cmp.yearA + ") and **" + cmp.rangeLabelB + "** (" + cmp.yearB + ").";
      nodes.push(L.callout("Comparison periods", rangeNote + " Percent changes are omitted when the earlier baseline is zero; absolute differences are shown instead.", { tone: "info" }));

      const pctText = (r) => {
        if (!r || r.a == null || r.b == null) return "—";
        if (r.diff === 0) return "unchanged";
        if (r.pct == null) return (r.diff > 0 ? "+" : "") + r.diff + " absolute";
        return (r.pct > 0 ? "+" : "") + Math.round(r.pct) + "% vs " + cmp.yearB;
      };
      // Comparison changes are descriptive, not good/bad judgments: keep the
      // delta text neutral for every metric.
      const deltaTone = () => "flat";
      const cmpCards = [
        { label: "Workouts", value: S.fmtNum(cmp.totals.workouts.a), unit: "vs " + S.fmtNum(cmp.totals.workouts.b), delta: { text: pctText(cmp.totals.workouts), tone: deltaTone(cmp.totals.workouts) }, detail: "sessions", tone: "accent" },
        { label: "Active days", value: S.fmtNum(cmp.totals.days.a), unit: "vs " + S.fmtNum(cmp.totals.days.b), delta: { text: pctText(cmp.totals.days), tone: deltaTone(cmp.totals.days) }, detail: "days with workouts", tone: "info" }
      ];
      if (cmp.totals.duration.a != null && cmp.totals.duration.b != null) {
        cmpCards.push({ label: "Training duration", value: S.fmtDuration(cmp.totals.duration.a), unit: "vs " + S.fmtDuration(cmp.totals.duration.b), delta: { text: pctText(cmp.totals.duration), tone: deltaTone(cmp.totals.duration) }, detail: "recorded duration", tone: "accent2" });
      }
      if (cmp.totals.calories.a != null && cmp.totals.calories.b != null) {
        cmpCards.push({ label: "Recorded calories", value: S.fmtNum(cmp.totals.calories.a), unit: "vs " + S.fmtNum(cmp.totals.calories.b), delta: { text: pctText(cmp.totals.calories), tone: deltaTone(cmp.totals.calories) }, detail: "valid calorie values", tone: "warning" });
      }
      nodes.push(L.kpiGrid(cmpCards, { perRow: Math.min(4, cmpCards.length), gap: 9, valueSize: 15 }));

      const labels = cmp.months.map((m) => m.label);
      nodes.push(L.chartCard({
        title: "Workouts per month — side by side",
        subtitle: cmp.yearA + " vs " + cmp.yearB + " over the equivalent months",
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
        caption: "Monthly workout counts include only the months in the equivalent period. Both series use the same scale.",
        after: 10
      }));

      nodes.push(L.chartCard({
        title: "Cumulative workouts",
        subtitle: "Running total through the equivalent period",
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
        caption: "Cumulative workout volume is always based on valid workout records and does not depend on optional duration or calorie fields.",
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
      addCmpRow("Workouts", "workouts", (v) => S.fmtNum(v));
      addCmpRow("Active days", "days", (v) => S.fmtNum(v));
      addCmpRow("Recorded duration", "duration", (v) => S.fmtDuration(v));
      addCmpRow("Recorded calories", "calories", (v) => S.fmtNum(v));
      addCmpRow("Avg duration / recorded session", "avgDuration", (v) => S.fmtDuration(v));
      addCmpRow("Avg calories / recorded workout", "avgCalories", (v) => S.fmtNum(v));
      if (rows.length) {
        nodes.push(L.dataTable({
          title: "Year-over-year totals",
          headers: ["Metric", year, cmp.yearB, "Difference", "Change"],
          rows,
          widths: [152, 82, 82, 82, 105],
          align: ["left", "right", "right", "right", "right"],
          after: 8
        }));
      }

      const coverageNote = [];
      if (cmp.totals.duration.a == null || cmp.totals.duration.b == null) coverageNote.push("Duration comparison is unavailable because at least one period has no valid duration records.");
      if (cmp.totals.calories.a == null || cmp.totals.calories.b == null) coverageNote.push("Calorie comparison is unavailable because at least one period has no valid calorie records.");
      if (coverageNote.length) nodes.push(L.callout("Comparison data coverage", coverageNote.join(" "), { tone: "warning" }));

      const dirs = [];
      ["workouts", "days", "duration", "calories"].forEach((key, i) => {
        const noun = ["workouts", "active days", "training duration", "recorded calories"][i];
        const r = cmp.totals[key];
        if (r && r.a != null && r.b != null && r.diff != null && r.diff !== 0) dirs.push({ noun, up: r.diff > 0 });
      });
      if (dirs.length) {
        const up = dirs.filter((d) => d.up).map((d) => d.noun);
        const down = dirs.filter((d) => !d.up).map((d) => d.noun);
        const list = (arr) => arr.length > 1 ? arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1] : arr[0];
        let text;
        if (up.length && !down.length) text = "Every comparable headline metric rose in **" + year + "**: **" + list(up) + "**.";
        else if (!up.length && down.length) text = "Every comparable headline metric declined in **" + year + "**: **" + list(down) + "**.";
        else text = "**" + year + "** was higher on **" + list(up) + "** and lower on **" + list(down) + "** versus " + cmp.yearB + " over the equivalent period.";
        nodes.push(L.body(text, { size: 9, color: C.inkSoft, after: 0 }));
      }
      return nodes;
    }

    function sectionInsights() {
      const sec = sectionByKey("insights");
      const nodes = [L.sectionHeader(sec)];
      nodes.push(L.body("Every observation below is computed from the selected period's records. Each card shows the evidence and the period it applies to.", { size: 8.5, after: 6 }));
      report.insights.forEach((ins) => nodes.push(L.insightCard(ins)));
      return nodes;
    }

    function sectionLog() {
      const sec = sectionByKey("log");
      const log = report.workoutLog || [];
      const nodes = [L.sectionHeader(sec)];
      nodes.push(L.callout("Privacy note",
        "This log includes **date, workout type, duration and calories only**. Personal workout notes are never included, even when the detailed log option is enabled.",
        { tone: "info" }));
      nodes.push(L.dataTable({
        title: "Chronological workout log",
        subtitle: log.length + " session" + (log.length === 1 ? "" : "s") + " in " + year,
        headers: ["Date", "Workout type", "Duration", "Calories"],
        rows: log.map((w) => [
          fmtDate(w.date),
          w.types,
          { text: w.duration == null ? "—" : S.fmtDuration(w.duration), alignment: "right" },
          { text: w.calories == null ? "—" : S.fmtNum(w.calories) + " kcal", alignment: "right" }
        ]),
        widths: [108, 221, 84, 90],
        align: ["left", "left", "right", "right"],
        note: "— means the optional field was not recorded. Rows are in chronological order; table headers repeat when the log spans multiple pages.",
        after: 0
      }));
      if (!log.length) nodes.push(L.note("No workouts were recorded in this period, so the detailed log is empty.", { after: 0 }));
      return nodes;
    }

    function sectionMethodology() {
      const sec = sectionByKey("methodology");
      const m = report.methodology;
      const a = report.overview.analytics;
      const nodes = [L.sectionHeader(sec)];
      const definition = "This report is a data summary, not a medical assessment. Health or training decisions should consider context that recorded workout fields cannot capture.";
      const periodLines = [
        "Reporting window: **" + m.periodLabel + "**. " + (meta.isCurrentYear ? "The year is in progress; calculations use elapsed days only and future months are excluded from charts." : "The selected year is complete; full calendar-year periods are used."),
        "Actual data coverage: **" + (meta.actualCoverageLabel || "no records") + "**. Generated locally on **" + m.generatedLabel + "**.",
        "Weekday alignment: weeks start on **" + m.weekStartsOn + "**.",
        "Elapsed days used for consistency: **" + m.elapsedDays + "**; workouts: **" + m.workouts + "**."
      ];

      if (!meta.hasData) {
        nodes.push(L.callout("No records for " + year,
          "This report is generated entirely from local Focus records and never estimates or invents missing data. No workouts or body measurements were found for the selected reporting period, so the analytical sections were omitted.",
          { tone: "info" }));
        nodes.push(L.body("A populated report includes an executive overview, training performance, monthly analysis, consistency, body progress, year-over-year comparison when available, key insights, an optional detailed workout log, and this methodology section.", { size: 9, after: 10 }));
        nodes.push(L.subsectionTitle("Reporting period and data coverage", { margin: [0, 0, 0, 5] }));
        nodes.push(L.bulletList(periodLines));
        nodes.push(L.subsectionTitle("Data quality and privacy", { margin: [0, 2, 0, 5] }));
        nodes.push(L.bulletList([
          "Duration recorded for **0 of 0** workouts; calories recorded for **0 of 0** workouts.",
          "Incompatible or invalid measurement readings excluded: **0**.",
          "Personal workout notes are **never** included in any report or detailed workout log.",
          "The report is generated locally with the bundled **" + m.engine + "** runtime. No data is uploaded and no remote service is used."
        ]));
        nodes.push(L.note(definition, { after: 0 }));
        return nodes;
      }

      nodes.push(L.subsectionTitle("Reporting period and data coverage", { margin: [0, 0, 0, 5] }));
      nodes.push(L.bulletList(periodLines));

      nodes.push(L.subsectionTitle("Metric definitions", { margin: [0, 2, 0, 5] }));
      nodes.push(L.bulletList([
        "A **workout** is one logged session. A **workout day** is a calendar day with at least one workout; multiple sessions on one day count once for active-day and streak calculations.",
        "**Type mentions** count each selected type on a multi-type workout separately. A workout tagged Back, Biceps counts as one workout but two type mentions.",
        "**Average duration** divides total recorded duration by the number of workouts with a valid duration; missing, non-numeric or negative values are excluded, never treated as zero. **Average calories** uses the same rule.",
        "**Totals** for duration and calories include only workouts with valid recorded values. Coverage is disclosed wherever missing values affect a metric.",
        "**Consistency** is active days divided by elapsed days (for the year or for each month). The current month only counts days elapsed so far; future months are not shown as zero.",
        "**Longest streak** is the longest run of consecutive calendar days with at least one workout inside the selected year. **Current streak** appears only when the report covers the current year.",
        "**Avg sessions / week** divides total workouts by elapsed weeks (elapsed days ÷ 7). It is not a count of complete calendar weeks.",
        "**Most active weekday** is the weekday with the highest workout session count within the selected period; active days are disclosed alongside it.",
        "**Most active / quietest month** highlights use completed months only when the current year is in progress, so a partial month is not ranked against complete months."
      ]));

      // Page 2 starts with measurement normalization so both methodology
      // pages carry substantial content and no heading is left alone.
      nodes.push({ text: "", pageBreak: "before" });
      nodes.push(L.subsectionTitle("Measurement normalization and estimates", { margin: [0, 0, 0, 5] }));
      nodes.push(L.bulletList([
        "Measurements are grouped by type and normalized to the latest valid reading's display unit before any difference, percentage, minimum, maximum, chart or comparison is calculated.",
        "Compatible mass units (kg/lb/g) and length units (cm/in/mm/m) are converted with the app's conversion rules. Readings with incompatible or invalid units/values are excluded and disclosed.",
        "**Percentage change** is shown only when the first valid reading is a non-zero baseline; otherwise it is omitted instead of showing a misleading percentage.",
        "**BMI** is weight in kilograms divided by height in metres squared. A recorded Height measurement is preferred; the profile height is a fallback. The WHO category is applied to the displayed value.",
        "**Body-fat** uses the U.S. Navy circumference estimate only when the profile explicitly supplies sex and all required readings exist: height, neck, waist and (for female) hips. Missing sex is never replaced by a default, and classifications are omitted without the required estimate.",
        "Lean mass, fat mass, waist-to-height and body-composition categories are **estimates from dated readings**, not a medical diagnosis or a historical year-end reconstruction." +
          (report.body.composition && report.body.composition.missing.length ? " Current missing inputs: " + report.body.composition.missing.join(", ") + "." : "")
      ]));

      nodes.push(L.subsectionTitle("Year-over-year comparisons", { margin: [0, 2, 0, 5] }));
      if (report.comparison) {
        nodes.push(L.bulletList([
          "**" + year + "** and **" + report.comparison.yearB + "** are compared over equivalent elapsed periods: " + report.comparison.rangeLabelA + " vs " + report.comparison.rangeLabelB + ".",
          "An in-progress current year is compared with the same elapsed window in the previous year, not with the previous year's full totals.",
          "Percentage change is omitted when the baseline is zero; the absolute difference is shown instead. Metrics with no valid recorded values on either side are marked unavailable rather than filled with zero."
        ]));
      } else {
        nodes.push(L.note("No valid previous year with workout data was selected, so a year-over-year comparison was not generated. No historical data is fabricated.", { after: 8 }));
      }

      nodes.push(L.subsectionTitle("Data quality and privacy", { margin: [0, 2, 0, 6] }));
      const dq = [];
      if (a.workouts > 0) {
        dq.push({ label: "Sessions with duration", value: a.duration.recorded + " / " + a.workouts, detail: a.duration.coveragePct == null ? "coverage unavailable" : Math.round(a.duration.coveragePct) + "% coverage" });
        dq.push({ label: "Sessions with calories", value: a.calories.recorded + " / " + a.workouts, detail: a.calories.coveragePct == null ? "coverage unavailable" : Math.round(a.calories.coveragePct) + "% coverage" });
      }
      dq.push({ label: "Excluded measurement readings", value: String(report.body.excludedReadings), detail: "invalid or incompatible unit/value" });
      dq.push({ label: "External requests", value: "0", detail: "generated locally on this device" });
      nodes.push(L.statStrip(dq, { perRow: Math.min(4, dq.length), valueSize: 11 }));
      nodes.push(L.bulletList([
        "Duration recorded for **" + a.duration.recorded + " of " + a.workouts + "** workouts" + (a.duration.coveragePct != null ? " (" + Math.round(a.duration.coveragePct) + "%)" : "") + ".",
        "Calories recorded for **" + a.calories.recorded + " of " + a.workouts + "** workouts" + (a.calories.coveragePct != null ? " (" + Math.round(a.calories.coveragePct) + "%)" : "") + ".",
        "Incompatible or invalid measurement readings excluded: **" + report.body.excludedReadings + "**.",
        "Personal workout notes are **never** included in the report or the optional detailed workout log.",
        "The report is generated locally with the bundled **" + m.engine + "** runtime. No data is uploaded and no remote service is used."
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
          { text: "Contents", font: TY.displayFont, fontSize: 24, bold: true, color: C.ink, margin: [0, 8, 0, 4] },
          { text: "Annual Performance Report · " + year, fontSize: 9.5, color: C.muted, margin: [0, 0, 0, 16] },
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
          L.note("Page numbers are generated automatically. Bookmarks in the PDF viewer mirror these sections.", { after: 0 })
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
        title: "Focus Annual Performance Report — " + year,
        author: "Focus — Workout & Fitness Tracker",
        subject: "Annual fitness performance report generated locally",
        keywords: "Focus, fitness, workout report, annual report, " + year,
        creator: "Focus (pdfmake " + Focus.PdfLoader.VERSION + ")"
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
                { text: "Annual Performance Report · " + year, fontSize: 7.5, color: C.muted, alignment: "center" },
                { text: "Local report", fontSize: 7.5, color: C.faint, alignment: "right" }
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
                { text: "Focus - generated locally on this device", fontSize: TY.footer, color: C.muted },
                { text: "Page " + currentPage + " of " + pageCount, fontSize: TY.footer, color: C.muted, alignment: "right" }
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
