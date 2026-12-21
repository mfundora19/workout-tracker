/* =========================================================================
 * Focus.PdfReportData — pure report model preparation.
 * No pdfmake dependency and no direct IndexedDB access.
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
  function measLabel(t) {
    const i = I();
    return i && typeof i.measurementTypeLabel === "function" ? i.measurementTypeLabel(t) : t;
  }
  function num1(n) {
    const i = I();
    if (i && typeof i.formatNumber === "function") {
      return i.formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }
    return Number(n).toFixed(1);
  }
  function fmtPctInt(n) {
    const i = I();
    return i && typeof i.formatPercent === "function" ? i.formatPercent(Number(n) / 100, 0) : Math.round(Number(n)) + "%";
  }

  function validNum(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    return isFinite(n) && n >= 0 ? n : null;
  }

  function validRecordDate(r, year, cutoff) {
    const S = window.Focus.Stats;
    return !!r && typeof r.date === "string" && S.validISODate(r.date) &&
      S.yearOf(r.date) === year && (!cutoff || r.date <= cutoff);
  }

  function addInsight(list, type, metric, title, body, tone, period) {
    list.push({
      type: type || "pattern",
      metric: metric || "",
      title: String(title || ""),
      body: String(body || ""),
      tone: tone || "neutral",
      period: period || ""
    });
  }

  function build(input) {
    const Focus = window.Focus;
    const S = Focus.Stats;
    const O = Focus.PdfOptions.normalize(input || {});
    const workouts = Array.isArray(input && input.workouts) ? input.workouts : [];
    const measurements = Array.isArray(input && input.measurements) ? input.measurements : [];
    const rests = Array.isArray(input && input.rests) ? input.rests : [];
    const settings = Object.assign({}, (input && input.settings) || {});
    const today = input && input.todayISO && S.validISODate(input.todayISO) ? input.todayISO : S.todayISO();
    const year = O.year;
    const weekStartsOn = settings.weekStartsOn === "sunday" ? "sunday" : "monday";

    const analytics = S.workoutReportAnalytics(workouts, year, { todayISO: today, weekStartsOn, rests });
    const cutoff = analytics.cutoff;
    const periodWorkouts = workouts.filter((w) => validRecordDate(w, year, cutoff));
    const hasWorkouts = analytics.workouts > 0;

    const measurementYearRecords = measurements.filter((m) => validRecordDate(m, year, cutoff));
    const normalizedMeasurements = S.measurementStats(measurementYearRecords);
    const hasMeasurements = measurementYearRecords.length > 0;
    const hasData = hasWorkouts || hasMeasurements;

    // Comparison only when the selected previous year actually has workouts.
    let compareYear = O.compareYear;
    if (!compareYear || compareYear >= year) compareYear = null;
    if (compareYear) {
      const hasCompareWorkouts = workouts.some((w) => validRecordDate(w, compareYear, compareYear + "-12-31"));
      if (!hasCompareWorkouts) compareYear = null;
    }
    let comparison = null;
    if (compareYear) {
      const through = analytics.isCurrentYear ? today : year + "-12-31";
      const cmp = S.compareYearsEquivalent(workouts, year, compareYear, through, rests);
      cmp.insights = [];
      const cmpRow = (metric, nounKey, fmt) => {
        const r = cmp.totals[metric];
        if (!r || r.a == null || r.b == null || (r.a === 0 && r.b === 0)) return;
        const noun = tr("comparison.noun." + nounKey);
        const pctText = r.pct == null ? tr("comparison.fromZero") : (r.pct > 0 ? "+" : "") + fmtPctInt(Math.round(r.pct));
        addInsight(cmp.insights, "comparison", metric,
          tr("comparison.item.title", { a: fmt(r.a), noun, year: compareYear, pct: pctText }),
          tr("comparison.item.body", { a: fmt(r.a), b: fmt(r.b), noun, yearA: year, yearB: compareYear }),
          "info",
          tr("comparison.periodRange", { from: S.prettyDate(cmp.rangeA.start), to: S.prettyDate(cmp.rangeA.end) }));
      };
      cmpRow("workouts", "workouts", (v) => String(v));
      cmpRow("days", "days", (v) => String(v));
      cmpRow("duration", "duration", (v) => S.fmtNum(v));
      cmpRow("calories", "calories", (v) => S.fmtNum(v));
      cmpRow("avgDuration", "avgDuration", (v) => S.fmtNum(Math.round(v)));
      cmpRow("avgCalories", "avgCalories", (v) => S.fmtNum(Math.round(v)));
      const deltas = cmp.months
        .map((m) => ({ month: m.label, delta: m.a.workouts - m.b.workouts }))
        .filter((d) => d.delta !== 0)
        .sort((a, b) => b.delta - a.delta);
      if (deltas.length && deltas[0].delta > 0) {
        addInsight(cmp.insights, "trend", "month_driver",
          tr("comparison.gain.title", { month: deltas[0].month }),
          tr("comparison.gain.body", { month: deltas[0].month, year: compareYear, delta: deltas[0].delta }),
          "info", tr("comparison.periodRange", { from: S.prettyDate(cmp.rangeA.start), to: S.prettyDate(cmp.rangeA.end) }));
      }
      const last = deltas[deltas.length - 1];
      if (last && last.delta < 0) {
        addInsight(cmp.insights, "decline", "month_driver",
          tr("comparison.gap.title", { month: last.month }),
          tr("comparison.gap.body", { month: last.month, count: Math.abs(last.delta), year: compareYear }),
          "info", tr("comparison.periodRange", { from: S.prettyDate(cmp.rangeA.start), to: S.prettyDate(cmp.rangeA.end) }));
      }
      comparison = {
        yearA: year,
        yearB: compareYear,
        rangeA: cmp.rangeA,
        rangeB: cmp.rangeB,
        partialA: cmp.partialA,
        partialB: cmp.partialB,
        months: cmp.months,
        totals: cmp.totals,
        coverageA: cmp.coverageA,
        coverageB: cmp.coverageB,
        insights: cmp.insights,
        equivalentPeriod: cmp.partialA || cmp.partialB,
        rangeLabelA: S.prettyDate(cmp.rangeA.start) + " – " + S.prettyDate(cmp.rangeA.end),
        rangeLabelB: S.prettyDate(cmp.rangeB.start) + " – " + S.prettyDate(cmp.rangeB.end)
      };
    }

    // Training type mentions (multi-type workouts count once per type).
    const tbRaw = S.typeBreakdown(periodWorkouts, year);
    const topTypes = tbRaw.slice(0, 6).map((t) => ({ label: t.type, value: t.count, pct: t.pct }));
    const tail = tbRaw.slice(6);
    if (tail.length) {
      const tailCount = tail.reduce((s, t) => s + t.count, 0);
      const other = topTypes.find((t) => t.label === "Other");
      if (other) other.value += tailCount;
      else topTypes.push({ label: "Other", value: tailCount, pct: 0 });
    }
    const mentionTotal = topTypes.reduce((s, t) => s + t.value, 0);
    topTypes.forEach((t) => { t.pct = mentionTotal ? (t.value / mentionTotal) * 100 : 0; });

    // Measurement series (normalized to one coherent unit per type).
    const measurementSeries = normalizedMeasurements.filter((s) => s.count >= 2);
    const measurementSingles = normalizedMeasurements.filter((s) => s.count === 1);
    const excludedMeasurementCount = normalizedMeasurements.reduce((sum, s) => sum + (s.excluded || 0), 0);

    const bodyComposition = S.bodyCompositionSnapshot(measurements, settings, year);

    // Monthly highlights: completed months only for the current year so a
    // partial month is never called the quietest/busiest completed month.
    const completedMonths = analytics.months.filter((m) => m.elapsedDays > 0 && m.cutoff === m.end);
    const withActivity = completedMonths.filter((m) => m.activeDays > 0);
    const busiestMonth = withActivity.length
      ? withActivity.slice().sort((a, b) => (b.workouts - a.workouts) || (b.activeDays - a.activeDays) || (a.month - b.month))[0]
      : null;
    const quietestMonth = withActivity.length
      ? withActivity.slice().sort((a, b) => (a.workouts - b.workouts) || (a.activeDays - b.activeDays) || (a.month - b.month))[0]
      : null;
    let biggestClimb = null;
    const elapsedChronological = analytics.months.filter((m) => m.elapsedDays > 0);
    for (let i = 1; i < elapsedChronological.length; i++) {
      const prev = elapsedChronological[i - 1];
      const cur = elapsedChronological[i];
      const delta = cur.workouts - prev.workouts;
      if (delta > 0 && (!biggestClimb || delta > biggestClimb.delta)) biggestClimb = { prev, cur, delta };
    }
    let biggestDrop = null;
    for (let i = 1; i < completedMonths.length; i++) {
      const prev = completedMonths[i - 1];
      const cur = completedMonths[i];
      const delta = cur.workouts - prev.workouts;
      if (delta < 0 && (!biggestDrop || delta < biggestDrop.delta)) biggestDrop = { prev, cur, delta };
    }

    const actualDates = [];
    periodWorkouts.forEach((w) => actualDates.push(w.date));
    measurementYearRecords.forEach((m) => actualDates.push(m.date));
    actualDates.sort();
    const actualCoverage = actualDates.length
      ? { start: actualDates[0], end: actualDates[actualDates.length - 1] }
      : null;

    // Deterministic narrative paragraphs grounded in the model.
    const execParagraphs = [];
    const rateText = (r) => (r == null ? "—" : (r < 1 ? tr("rate.lessThan1") : fmtPctInt(Math.round(r))));
    if (hasWorkouts) {
      let p = tr("exec.p1", {
        workouts: countOf("workouts", analytics.workouts),
        activeDays: countOf("activeDays", analytics.activeDays),
        elapsed: analytics.elapsedDays > 0 ? tr("exec.p1.elapsed", { days: countOf("elapsedDays", analytics.elapsedDays) }) : ""
      });
      if (analytics.duration.total != null) {
        p += tr("exec.duration", {
          duration: S.fmtDuration(analytics.duration.total),
          recorded: analytics.duration.recorded,
          workouts: analytics.workouts
        });
      } else {
        p += tr("exec.duration.none", { year });
      }
      if (analytics.calories.total != null) {
        p += tr("exec.calories", {
          calories: S.fmtNum(analytics.calories.total),
          recorded: analytics.calories.recorded,
          workouts: analytics.workouts
        });
      } else {
        p += tr("exec.calories.none", { year });
      }
      execParagraphs.push({ title: tr("exec.year.title"), body: p });

      let c = tr("exec.consistency", {
        rate: rateText(analytics.activeRate),
        through: analytics.isCurrentYear ? tr("exec.consistency.through", { date: S.prettyDate(today) }) : "",
        avg: analytics.avgSessionsPerWeek == null ? "—" : num1(analytics.avgSessionsPerWeek)
      });
      if (analytics.longestStreak >= 2) c += tr("exec.consistency.streak", { days: countOf("days", analytics.longestStreak) });
      if (analytics.mostActiveWeekday) {
        c += tr("exec.consistency.weekday", { day: analytics.mostActiveWeekday.day, workouts: analytics.mostActiveWeekday.workouts });
      }
      execParagraphs.push({ title: tr("exec.consistency.title"), body: c });
    }
    if (comparison) {
      const r = comparison.totals.workouts;
      let text = tr("exec.compare.body", {
        yearB: compareYear,
        rangeA: comparison.rangeLabelA,
        rangeB: comparison.rangeLabelB,
        a: S.fmtNum(r.a),
        b: S.fmtNum(r.b)
      });
      if (r.diff != null && r.diff !== 0) {
        if (r.pct == null) {
          text += tr("exec.compare.diffSessions", {
            count: Math.abs(r.diff),
            value: (r.diff > 0 ? "+" : "-") + S.fmtNum(Math.abs(r.diff))
          });
        } else {
          text += tr("exec.compare.diffPct", { value: (r.pct > 0 ? "+" : "") + fmtPctInt(Math.round(r.pct)) });
        }
      }
      text += ".";
      if (comparison.equivalentPeriod) text += tr("exec.compare.ytd", { yearB: compareYear });
      execParagraphs.push({ title: tr("exec.compare.title"), body: text });
    }
    if (hasMeasurements) {
      let m = tr("exec.measure", {
        measurements: countOf("bodyMeasurements", measurementYearRecords.length),
        types: countOf("measurementTypes", normalizedMeasurements.length)
      });
      if (measurementSeries.length) {
        m += tr("exec.measure.trend", { types: countOf("measurementTypes", measurementSeries.length) });
      } else {
        m += tr("exec.measure.noTrend");
      }
      if (excludedMeasurementCount > 0) {
        m += tr("exec.measure.excluded", { count: excludedMeasurementCount });
      }
      execParagraphs.push({ title: tr("exec.measure.title"), body: m });
    }

    // Key insights (deterministic, evidence-based).
    const insights = [];
    const periodLabel = tr("period.range", {
      from: S.shortDate(year + "-01-01"),
      to: analytics.isCurrentYear ? S.shortDate(today) : S.shortDate(year + "-12-31"),
      year
    });
    if (hasWorkouts) {
      addInsight(insights, "volume", "workouts",
        tr("insight.volume.title", { workouts: countOf("workouts", analytics.workouts), activeDays: countOf("activeDays", analytics.activeDays) }),
        tr("insight.volume.body", { days: countOf("calendarDays", analytics.activeDays), months: countOf("months", analytics.monthsWithActivity) }),
        "neutral", periodLabel);
      if (analytics.activeRate != null) {
        addInsight(insights, "consistency", "activity_rate",
          tr("insight.rate.title", { rate: rateText(analytics.activeRate) }),
          tr("insight.rate.body", {
            activeDays: countOf("activeDays", analytics.activeDays),
            elapsedDays: countOf("elapsedDays", analytics.elapsedDays),
            through: analytics.isCurrentYear ? tr("insight.rate.through", { date: S.prettyDate(today) }) : ""
          }),
          "info", periodLabel);
      }
      if (analytics.avgSessionsPerWeek != null) {
        addInsight(insights, "consistency", "frequency",
          tr("insight.freq.title", { avg: num1(analytics.avgSessionsPerWeek) }),
          tr("insight.freq.body", { workouts: countOf("sessions", analytics.workouts), weeks: num1(analytics.elapsedDays / 7) }),
          "info", periodLabel);
      }
      if (busiestMonth && analytics.monthsWithActivity >= 2) {
        addInsight(insights, "peak", "month",
          tr("insight.peak.title", { month: busiestMonth.label }),
          tr("insight.peak.body", {
            month: busiestMonth.label,
            workouts: countOf("workouts", busiestMonth.workouts),
            activeDays: countOf("activeDays", busiestMonth.activeDays)
          }),
          "positive", tr("period.completedMonths", { year }));
      }
      if (analytics.mostActiveWeekday) {
        addInsight(insights, "pattern", "weekday",
          tr("insight.weekday.title", { day: analytics.mostActiveWeekday.day }),
          tr("insight.weekday.body", {
            day: analytics.mostActiveWeekday.day,
            sessions: countOf("sessions", analytics.mostActiveWeekday.workouts),
            activeDays: countOf("activeDays", analytics.mostActiveWeekday.activeDays)
          }),
          "accent", periodLabel);
      }
      if (analytics.duration.longest) {
        addInsight(insights, "peak", "duration",
          tr("insight.duration.title", { duration: S.fmtDuration(analytics.duration.longest.value) }),
          tr("insight.duration.body", {
            date: S.prettyDate(analytics.duration.longest.date),
            type: analytics.duration.longest.type ? tr("insight.duration.type", { type: typeLabel(analytics.duration.longest.type) }) : ""
          }),
          "neutral", periodLabel);
      }
      if (analytics.longestStreak >= 2) {
        addInsight(insights, "milestone", "streak",
          tr("insight.streak.title", { days: countOf("days", analytics.longestStreak) }),
          tr("insight.streak.body", { year }),
          "positive", periodLabel);
      }
      if (analytics.isCurrentYear && analytics.currentStreak != null && analytics.currentStreak >= 2) {
        addInsight(insights, "consistency", "current_streak",
          tr("insight.currentStreak.title", { days: countOf("days", analytics.currentStreak) }),
          tr("insight.currentStreak.body", { date: S.prettyDate(today) }),
          "positive", tr("period.asOf", { date: S.prettyDate(today) }));
      }
      const missingDuration = analytics.duration.missing;
      const missingCalories = analytics.calories.missing;
      if (missingDuration > 0 || missingCalories > 0) {
        const parts = [];
        if (missingDuration > 0) parts.push(tr("insight.coverage.part.duration", { count: missingDuration }));
        if (missingCalories > 0) parts.push(tr("insight.coverage.part.calories", { count: missingCalories }));
        addInsight(insights, "data_quality", "coverage",
          tr("insight.coverage.title"),
          tr("insight.coverage.body", { parts: parts.join("; ") }),
          "warning", periodLabel);
      }
      const mostType = topTypes.slice().sort((a, b) => b.value - a.value)[0];
      if (mostType) {
        addInsight(insights, "pattern", "type",
          tr("insight.type.title", { type: typeLabel(mostType.label) }),
          tr("insight.type.body", {
            value: mostType.value,
            total: mentionTotal,
            pct: fmtPctInt(Math.round(mostType.pct)),
            workouts: analytics.workouts
          }),
          "accent", periodLabel);
      }
    }
    if (hasMeasurements) {
      const measIns = S.measurementInsights(measurementYearRecords, year)
        .slice()
        .sort((a, b) => Math.abs(b.magnitude || 0) - Math.abs(a.magnitude || 0))
        .slice(0, 5);
      measIns.forEach((i) => addInsight(insights, "measurement", i.metric, i.title, i.body, i.tone || "neutral", year));
      if (excludedMeasurementCount > 0) {
        addInsight(insights, "data_quality", "measurement_units",
          tr("insight.excluded.title", { count: excludedMeasurementCount }),
          tr("insight.excluded.body"),
          "warning", year);
      }
    }
    if (comparison) {
      comparison.insights.forEach((i) => insights.push(i));
    }
    if (!hasData) {
      addInsight(insights, "data_quality", "empty",
        tr("insight.empty.title", { year }),
        tr("insight.empty.body"),
        "neutral", tr("insight.empty.period", { year }));
    }

    // Cover headline metrics: only valid, non-duplicated, meaningful values.
    const coverStats = [];
    if (hasWorkouts) {
      coverStats.push({ label: tr("cover.workouts.label"), value: S.fmtNum(analytics.workouts), unit: tr("unit.sessions", { count: analytics.workouts }) });
      coverStats.push({ label: tr("cover.activeDays.label"), value: S.fmtNum(analytics.activeDays), unit: tr("unit.days", { count: analytics.activeDays }) });
      if (analytics.duration.total != null) {
        coverStats.push({ label: tr("cover.trainingTime.label"), value: S.fmtDuration(analytics.duration.total), unit: "" });
      }
      if (analytics.calories.total != null) {
        coverStats.push({ label: tr("cover.calories.label"), value: S.fmtNum(analytics.calories.total), unit: tr("unit.kcal") });
      }
      if (coverStats.length < 4) {
        coverStats.push({ label: tr("cover.longestStreak.label"), value: String(analytics.longestStreak), unit: tr("unit.days", { count: analytics.longestStreak }) });
      }
      if (coverStats.length < 4 && analytics.avgSessionsPerWeek != null) {
        coverStats.push({ label: tr("cover.avgSessions.label"), value: num1(analytics.avgSessionsPerWeek), unit: tr("unit.week") });
      }
    } else if (hasMeasurements) {
      coverStats.push({ label: tr("cover.measureReadings.label"), value: S.fmtNum(measurementYearRecords.length), unit: tr("unit.records", { count: measurementYearRecords.length }) });
      coverStats.push({ label: tr("cover.measureTypes.label"), value: S.fmtNum(normalizedMeasurements.length), unit: tr("unit.types", { count: normalizedMeasurements.length }) });
      if (measurementSeries[0]) {
        coverStats.push({ label: tr("cover.latestType.label", { type: measLabel(measurementSeries[0].type) }), value: S.fmtNum(measurementSeries[0].latest.value, 1), unit: measurementSeries[0].unit || "" });
      }
    }

    const monthly = analytics.months.map((m) => Object.assign({}, m));
    const overviewKpis = [];
    if (hasWorkouts) {
      overviewKpis.push({ label: tr("kpi.workouts.label"), value: S.fmtNum(analytics.workouts), unit: tr("unit.sessions", { count: analytics.workouts }), detail: countOf("activeDays", analytics.activeDays), tone: "accent" });
      overviewKpis.push({ label: tr("kpi.activeDays.label"), value: S.fmtNum(analytics.activeDays), unit: tr("unit.days", { count: analytics.activeDays }), detail: tr("kpi.activeDays.detail", { elapsed: countOf("elapsedDays", analytics.elapsedDays) }), tone: "info" });
      overviewKpis.push({
        label: tr("kpi.trainingTime.label"),
        value: analytics.duration.total != null ? S.fmtDuration(analytics.duration.total) : "—",
        unit: "",
        detail: analytics.duration.total != null ? tr("kpi.trainingTime.detail", { recorded: analytics.duration.recorded, workouts: analytics.workouts }) : tr("kpi.trainingTime.none"),
        tone: "accent2"
      });
      overviewKpis.push({
        label: tr("kpi.calories.label"),
        value: analytics.calories.total != null ? S.fmtNum(analytics.calories.total) : "—",
        unit: analytics.calories.total != null ? tr("unit.kcal") : "",
        detail: analytics.calories.total != null ? tr("kpi.calories.detail", { recorded: analytics.calories.recorded, workouts: analytics.workouts }) : tr("kpi.calories.none"),
        tone: "accent2"
      });
      overviewKpis.push({
        label: tr("kpi.avgDuration.label"),
        value: analytics.duration.avg != null ? S.fmtDuration(analytics.duration.avg) : "—",
        unit: "",
        detail: tr("kpi.avgDuration.detail"),
        tone: "accent2"
      });
      overviewKpis.push({
        label: tr("kpi.avgCalories.label"),
        value: analytics.calories.avg != null ? S.fmtNum(Math.round(analytics.calories.avg)) : "—",
        unit: analytics.calories.avg != null ? tr("unit.kcal") : "",
        detail: tr("kpi.avgCalories.detail"),
        tone: "info"
      });
      overviewKpis.push({
        label: tr("kpi.avgSessions.label"),
        value: analytics.avgSessionsPerWeek != null ? num1(analytics.avgSessionsPerWeek) : "—",
        unit: analytics.avgSessionsPerWeek != null ? tr("unit.week") : "",
        detail: tr("kpi.avgSessions.detail"),
        tone: "info"
      });
      overviewKpis.push({
        label: tr("kpi.longestStreak.label"),
        value: String(analytics.longestStreak),
        unit: tr("unit.days", { count: analytics.longestStreak }),
        detail: tr("kpi.longestStreak.detail"),
        tone: "positive"
      });
    }

    // Optional detailed workout log: never includes personal notes.
    let workoutLog = null;
    if (O.includeWorkoutLog && hasWorkouts) {
      workoutLog = periodWorkouts.slice().sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        const ta = String(a.type || ""), tb = String(b.type || "");
        if (ta !== tb) return ta.localeCompare(tb);
        return String(a.id || "").localeCompare(String(b.id || ""));
      }).map((w) => ({
        date: w.date,
        types: String(w.type || "Other"),
        duration: validNum(w.duration),
        calories: validNum(w.calories)
      }));
    }

    const sections = [];
    let num = 0;
    if (hasData) {
      const addSec = (key, title, subtitle) => {
        num += 1;
        sections.push({ key, number: String(num).padStart(2, "0"), title, subtitle });
      };
      addSec("overview", tr("section.overview.title"), tr("section.overview.subtitle"));
      if (hasWorkouts) addSec("training", tr("section.training.title"), tr("section.training.subtitle"));
      if (hasWorkouts) addSec("monthly", tr("section.monthly.title"), tr("section.monthly.subtitle"));
      if (hasWorkouts) addSec("consistency", tr("section.consistency.title"), tr("section.consistency.subtitle"));
      if (hasMeasurements) addSec("body", tr("section.body.title"), tr("section.body.subtitle"));
      if (comparison) addSec("comparison", tr("section.comparison.title"), tr("section.comparison.subtitle", { year: compareYear }));
      addSec("insights", tr("section.insights.title"), tr("section.insights.subtitle"));
      if (workoutLog) addSec("log", tr("section.log.title"), tr("section.log.subtitle"));
      addSec("methodology", tr("section.methodology.title"), tr("section.methodology.subtitle"));
    } else {
      sections.push({
        key: "methodology",
        number: "01",
        title: tr("section.about.title"),
        subtitle: tr("section.about.subtitle")
      });
    }

    const periodEndLabel = analytics.isCurrentYear ? S.prettyDate(today) : S.prettyDate(year + "-12-31");
    const periodStartLabel = S.prettyDate(year + "-01-01");
    const report = {
      metadata: {
        brand: "FOCUS",
        title: tr("meta.title"),
        year,
        compareYear,
        generatedISO: today,
        generatedLabel: S.prettyDate(today),
        periodLabel: periodStartLabel + " – " + periodEndLabel,
        periodStart: analytics.periodStart,
        periodEnd: analytics.periodEnd,
        isCurrentYear: analytics.isCurrentYear,
        isPastYear: analytics.isPastYear,
        actualCoverage,
        actualCoverageLabel: actualCoverage ? S.prettyDate(actualCoverage.start) + " – " + S.prettyDate(actualCoverage.end) : null,
        hasData,
        hasWorkouts,
        hasMeasurements,
        includeWorkoutLog: !!workoutLog,
        engine: "pdfmake " + (Focus.PdfLoader ? Focus.PdfLoader.VERSION : "0.3.16"),
        description: tr("meta.description")
      },
      overview: {
        analytics,
        kpis: overviewKpis,
        coverStats,
        executiveSummary: execParagraphs,
        comparison
      },
      training: {
        totalWorkouts: analytics.workouts,
        activeDays: analytics.activeDays,
        duration: analytics.duration,
        calories: analytics.calories,
        averages: {
          duration: analytics.duration.avg,
          calories: analytics.calories.avg,
          sessionsPerWeek: analytics.avgSessionsPerWeek
        },
        longestWorkout: analytics.duration.longest,
        mostActiveMonth: busiestMonth,
        mostActiveWeekday: analytics.mostActiveWeekday,
        typeDistribution: topTypes,
        typeMentions: mentionTotal,
        weekdayDistribution: analytics.weekdayDistribution
      },
      monthly: {
        months: monthly,
        busiest: busiestMonth,
        quietest: quietestMonth,
        biggestClimb,
        biggestDrop,
        completedMonths,
        elapsedChronological
      },
      consistency: {
        analytics,
        grid: hasWorkouts ? S.yearActivityGrid(periodWorkouts, year, weekStartsOn) : null,
        weekStartsOn
      },
      body: {
        allStats: normalizedMeasurements,
        series: measurementSeries,
        singles: measurementSingles,
        excludedReadings: excludedMeasurementCount,
        composition: bodyComposition
      },
      comparison,
      insights,
      workoutLog,
      methodology: {
        periodLabel: periodStartLabel + " – " + periodEndLabel,
        generatedLabel: S.prettyDate(today),
        weekStartsOn: tr(weekStartsOn === "sunday" ? "meta.weekStart.sunday" : "meta.weekStart.monday"),
        elapsedDays: analytics.elapsedDays,
        workouts: analytics.workouts,
        durationCoverage: analytics.duration.coveragePct,
        caloriesCoverage: analytics.calories.coveragePct,
        comparisonRanges: comparison ? { a: comparison.rangeLabelA, b: comparison.rangeLabelB } : null,
        engine: "pdfmake " + (Focus.PdfLoader ? Focus.PdfLoader.VERSION : "0.3.16")
      },
      sections,
      debug: {
        year,
        compareYear,
        hasData,
        hasWorkouts,
        hasMeasurements,
        includeWorkoutLog: !!workoutLog,
        workoutLogRows: workoutLog ? workoutLog.length : 0,
        measurementTypes: normalizedMeasurements.length,
        measurementSeries: measurementSeries.length,
        insightCount: insights.length,
        sections: sections.map((s) => s.key)
      }
    };
    return report;
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfReportData = {
    build
  };
})();
