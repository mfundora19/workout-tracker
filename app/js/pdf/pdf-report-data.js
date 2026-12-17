/* =========================================================================
 * Focus.PdfReportData — pure report model preparation.
 * No pdfmake dependency and no direct IndexedDB access.
 * ========================================================================= */
(function () {
  "use strict";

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
    const settings = Object.assign({}, (input && input.settings) || {});
    const today = input && input.todayISO && S.validISODate(input.todayISO) ? input.todayISO : S.todayISO();
    const year = O.year;
    const weekStartsOn = settings.weekStartsOn === "sunday" ? "sunday" : "monday";

    const analytics = S.workoutReportAnalytics(workouts, year, { todayISO: today, weekStartsOn });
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
      const cmp = S.compareYearsEquivalent(workouts, year, compareYear, through);
      cmp.insights = [];
      const cmpRow = (metric, noun, fmt) => {
        const r = cmp.totals[metric];
        if (!r || r.a == null || r.b == null || (r.a === 0 && r.b === 0)) return;
        const pctText = r.pct == null ? "from zero" : (r.pct > 0 ? "+" : "") + Math.round(r.pct) + "%";
        addInsight(cmp.insights, "comparison", metric,
          fmt(r.a) + " " + noun + " vs " + compareYear + " (" + pctText + ")",
          noun.charAt(0).toUpperCase() + noun.slice(1) + " changed from **" + fmt(r.b) + "** in " + compareYear +
            " to **" + fmt(r.a) + "** in " + year + " over the equivalent period.",
          "info",
          cmp.rangeA.start + " to " + cmp.rangeA.end);
      };
      cmpRow("workouts", "workouts", (v) => String(v));
      cmpRow("days", "active days", (v) => String(v));
      cmpRow("duration", "minutes of training", (v) => S.fmtNum(v));
      cmpRow("calories", "calories", (v) => S.fmtNum(v));
      cmpRow("avgDuration", "minutes per recorded session", (v) => S.fmtNum(Math.round(v)));
      cmpRow("avgCalories", "calories per recorded workout", (v) => S.fmtNum(Math.round(v)));
      const deltas = cmp.months
        .map((m) => ({ month: m.label, delta: m.a.workouts - m.b.workouts }))
        .filter((d) => d.delta !== 0)
        .sort((a, b) => b.delta - a.delta);
      if (deltas.length && deltas[0].delta > 0) {
        addInsight(cmp.insights, "trend", "month_driver",
          "Largest monthly gain: " + deltas[0].month,
          "**" + deltas[0].month + "** had the largest workout gain versus " + compareYear +
            " (**+" + deltas[0].delta + "** sessions over the equivalent month).",
          "info", cmp.rangeA.start + " to " + cmp.rangeA.end);
      }
      const last = deltas[deltas.length - 1];
      if (last && last.delta < 0) {
        addInsight(cmp.insights, "decline", "month_driver",
          "Largest monthly gap: " + last.month,
          "**" + last.month + "** was **" + Math.abs(last.delta) + "** session" + (Math.abs(last.delta) === 1 ? "" : "s") +
            " behind " + compareYear + " over the equivalent month.",
          "info", cmp.rangeA.start + " to " + cmp.rangeA.end);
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
    if (hasWorkouts) {
      let p = "You completed **" + analytics.workouts + " workout" + (analytics.workouts === 1 ? "" : "s") +
        "** across **" + analytics.activeDays + " active day" + (analytics.activeDays === 1 ? "" : "s") + "**" +
        (analytics.elapsedDays > 0 ? " in " + analytics.elapsedDays + " elapsed days" : "") + ".";
      if (analytics.duration.total != null) {
        p += " Recorded training time reached **" + S.fmtDuration(analytics.duration.total) + "** across " +
          analytics.duration.recorded + " of " + analytics.workouts + " sessions with a valid duration.";
      } else {
        p += " No valid training durations were recorded for " + year + ".";
      }
      if (analytics.calories.total != null) {
        p += " Recorded calories totalled **" + S.fmtNum(analytics.calories.total) + " kcal** across " +
          analytics.calories.recorded + " of " + analytics.workouts + " sessions with a valid calorie value.";
      } else {
        p += " No valid calorie values were recorded for " + year + ".";
      }
      execParagraphs.push({ title: "The year in numbers", body: p });

      let c = "You trained on **" + (analytics.activeRate == null ? "—" : (analytics.activeRate < 1 ? "less than 1%" : Math.round(analytics.activeRate) + "%")) +
        "** of the elapsed days" + (analytics.isCurrentYear ? " through " + S.prettyDate(today) : "") +
        ", averaging **" + (analytics.avgSessionsPerWeek == null ? "—" : analytics.avgSessionsPerWeek.toFixed(1)) +
        " sessions per week**.";
      if (analytics.longestStreak >= 2) c += " Your longest run of consecutive training days was **" + analytics.longestStreak + " days**.";
      if (analytics.mostActiveWeekday) {
        c += " **" + analytics.mostActiveWeekday.day + "** was the weekday with the most sessions (**" + analytics.mostActiveWeekday.workouts + "**).";
      }
      execParagraphs.push({ title: "Consistency", body: c });
    }
    if (comparison) {
      const r = comparison.totals.workouts;
      let text = "Compared with **" + compareYear + "** over equivalent periods (" + comparison.rangeLabelA +
        " vs " + comparison.rangeLabelB + "), workout volume was **" + r.a + " vs " + r.b + "**";
      if (r.diff != null && r.diff !== 0) {
        text += " (" + (r.pct == null ? (r.diff > 0 ? "+" : "") + r.diff + " sessions" : (r.pct > 0 ? "+" : "") + Math.round(r.pct) + "%") + ")";
      }
      text += ".";
      if (comparison.equivalentPeriod) {
        text += " The year-to-date window is compared with the same elapsed window in " + compareYear + ", not the full previous year.";
      }
      execParagraphs.push({ title: "Year over year", body: text });
    }
    if (hasMeasurements) {
      let m = "You recorded **" + measurementYearRecords.length + " body measurement" + (measurementYearRecords.length === 1 ? "" : "s") +
        "** across **" + normalizedMeasurements.length + " measurement type" + (normalizedMeasurements.length === 1 ? "" : "s") + "**.";
      if (measurementSeries.length) {
        m += " **" + measurementSeries.length + " type" + (measurementSeries.length === 1 ? "" : "s") + "** had at least two valid readings and can be charted as a trend.";
      } else {
        m += " No type had two valid readings, so measurement trends are not charted.";
      }
      if (excludedMeasurementCount > 0) {
        m += " **" + excludedMeasurementCount + "** reading" + (excludedMeasurementCount === 1 ? "" : "s") + " with an incompatible or invalid unit/value were excluded from comparison.";
      }
      execParagraphs.push({ title: "Body measurements", body: m });
    }

    // Key insights (deterministic, evidence-based).
    const insights = [];
    const periodLabel = analytics.isCurrentYear ? "Jan 1 – " + S.prettyDate(today) + ", " + year : "Jan 1 – Dec 31, " + year;
    if (hasWorkouts) {
      addInsight(insights, "volume", "workouts",
        analytics.workouts + " workout" + (analytics.workouts === 1 ? "" : "s") + " across " + analytics.activeDays + " active day" + (analytics.activeDays === 1 ? "" : "s"),
        "Recorded sessions cover **" + analytics.activeDays + "** calendar day" + (analytics.activeDays === 1 ? "" : "s") +
          " and **" + analytics.monthsWithActivity + "** month" + (analytics.monthsWithActivity === 1 ? "" : "s") + ".",
        "neutral", periodLabel);
      if (analytics.activeRate != null) {
        addInsight(insights, "consistency", "activity_rate",
          "Trained on " + (analytics.activeRate < 1 ? "less than 1%" : Math.round(analytics.activeRate) + "%") + " of elapsed days",
          "**" + analytics.activeDays + " active day" + (analytics.activeDays === 1 ? "" : "s") + "** out of **" + analytics.elapsedDays +
            " elapsed days**" + (analytics.isCurrentYear ? " through " + S.prettyDate(today) : "") + ".",
          "info", periodLabel);
      }
      if (analytics.avgSessionsPerWeek != null) {
        addInsight(insights, "consistency", "frequency",
          "Training frequency: " + analytics.avgSessionsPerWeek.toFixed(1) + " sessions per week",
          "Average over the elapsed period: **" + analytics.workouts + " sessions** divided by **" +
            (analytics.elapsedDays / 7).toFixed(1) + " elapsed weeks**.",
          "info", periodLabel);
      }
      if (busiestMonth && analytics.monthsWithActivity >= 2) {
        addInsight(insights, "peak", "month",
          "Busiest month: " + busiestMonth.label,
          "**" + busiestMonth.label + "** had **" + busiestMonth.workouts + " workout" + (busiestMonth.workouts === 1 ? "" : "s") +
            "** across **" + busiestMonth.activeDays + " active day" + (busiestMonth.activeDays === 1 ? "" : "s") + "**.",
          "positive", year + " completed months");
      }
      if (analytics.mostActiveWeekday) {
        addInsight(insights, "pattern", "weekday",
          "Most active weekday: " + analytics.mostActiveWeekday.day,
          "**" + analytics.mostActiveWeekday.day + "** logged **" + analytics.mostActiveWeekday.workouts + " session" +
            (analytics.mostActiveWeekday.workouts === 1 ? "" : "s") + "** across **" + analytics.mostActiveWeekday.activeDays +
            " active day" + (analytics.mostActiveWeekday.activeDays === 1 ? "" : "s") + "**.",
          "accent", periodLabel);
      }
      if (analytics.duration.longest) {
        addInsight(insights, "peak", "duration",
          "Longest recorded session: " + S.fmtDuration(analytics.duration.longest.value),
          "On **" + S.prettyDate(analytics.duration.longest.date) + "**" +
            (analytics.duration.longest.type ? " (" + analytics.duration.longest.type + ")" : "") + ".",
          "neutral", periodLabel);
      }
      if (analytics.longestStreak >= 2) {
        addInsight(insights, "milestone", "streak",
          "Longest streak: " + analytics.longestStreak + " day" + (analytics.longestStreak === 1 ? "" : "s"),
          "Consecutive calendar days with at least one workout inside " + year + ".",
          "positive", periodLabel);
      }
      if (analytics.isCurrentYear && analytics.currentStreak != null && analytics.currentStreak >= 2) {
        addInsight(insights, "consistency", "current_streak",
          "Current streak: " + analytics.currentStreak + " day" + (analytics.currentStreak === 1 ? "" : "s"),
          "Consecutive workout days ending **" + S.prettyDate(today) + "** (today may still be empty only if yesterday kept the streak alive).",
          "positive", "As of " + S.prettyDate(today));
      }
      const missingDuration = analytics.duration.missing;
      const missingCalories = analytics.calories.missing;
      if (missingDuration > 0 || missingCalories > 0) {
        const parts = [];
        if (missingDuration > 0) parts.push("**" + missingDuration + "** workout" + (missingDuration === 1 ? "" : "s") + " had no valid duration");
        if (missingCalories > 0) parts.push("**" + missingCalories + "** workout" + (missingCalories === 1 ? "" : "s") + " had no valid calorie value");
        addInsight(insights, "data_quality", "coverage",
          "Optional fields were not complete for every session",
          parts.join("; ") + ". Averages use only recorded values; missing fields are not treated as zero.",
          "warning", periodLabel);
      }
      const mostType = topTypes.slice().sort((a, b) => b.value - a.value)[0];
      if (mostType) {
        addInsight(insights, "pattern", "type",
          "Most frequent training type: " + mostType.label,
          "**" + mostType.value + "** of **" + mentionTotal + "** type mentions (**" + Math.round(mostType.pct) + "%**) across **" +
            analytics.workouts + "** workouts. Each workout counts once per type it was tagged with.",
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
          excludedMeasurementCount + " measurement reading" + (excludedMeasurementCount === 1 ? " was" : "s were") + " excluded",
          "Only readings with a valid value and compatible unit are compared. Compatible units are converted to the latest reading's unit first.",
          "warning", year);
      }
    }
    if (comparison) {
      comparison.insights.forEach((i) => insights.push(i));
    }
    if (!hasData) {
      addInsight(insights, "data_quality", "empty",
        "No records in " + year,
        "No valid workouts or body measurements were found for the selected reporting period.",
        "neutral", "Jan 1 – Dec 31, " + year);
    }

    // Cover headline metrics: only valid, non-duplicated, meaningful values.
    const coverStats = [];
    if (hasWorkouts) {
      coverStats.push({ label: "Workouts", value: S.fmtNum(analytics.workouts), unit: "sessions" });
      coverStats.push({ label: "Active days", value: S.fmtNum(analytics.activeDays), unit: "days" });
      if (analytics.duration.total != null) {
        coverStats.push({ label: "Training time", value: S.fmtDuration(analytics.duration.total), unit: "" });
      }
      if (analytics.calories.total != null) {
        coverStats.push({ label: "Recorded calories", value: S.fmtNum(analytics.calories.total), unit: "kcal" });
      }
      if (coverStats.length < 4) {
        coverStats.push({ label: "Longest streak", value: String(analytics.longestStreak), unit: analytics.longestStreak === 1 ? "day" : "days" });
      }
      if (coverStats.length < 4 && analytics.avgSessionsPerWeek != null) {
        coverStats.push({ label: "Avg sessions / week", value: analytics.avgSessionsPerWeek.toFixed(1), unit: "/ week" });
      }
    } else if (hasMeasurements) {
      coverStats.push({ label: "Measurement readings", value: S.fmtNum(measurementYearRecords.length), unit: "records" });
      coverStats.push({ label: "Measurement types", value: S.fmtNum(normalizedMeasurements.length), unit: "types" });
      if (measurementSeries[0]) {
        coverStats.push({ label: "Latest " + measurementSeries[0].type, value: S.fmtNum(measurementSeries[0].latest.value, 1), unit: measurementSeries[0].unit || "" });
      }
    }

    const monthly = analytics.months.map((m) => Object.assign({}, m));
    const overviewKpis = [];
    if (hasWorkouts) {
      overviewKpis.push({ label: "Workouts", value: S.fmtNum(analytics.workouts), unit: "sessions", detail: analytics.activeDays + " active days", tone: "accent" });
      overviewKpis.push({ label: "Active days", value: S.fmtNum(analytics.activeDays), unit: "days", detail: "of " + analytics.elapsedDays + " elapsed days", tone: "info" });
      overviewKpis.push({
        label: "Training time",
        value: analytics.duration.total != null ? S.fmtDuration(analytics.duration.total) : "—",
        unit: "",
        detail: analytics.duration.total != null ? analytics.duration.recorded + " of " + analytics.workouts + " sessions recorded" : "No duration recorded",
        tone: "accent2"
      });
      overviewKpis.push({
        label: "Recorded calories",
        value: analytics.calories.total != null ? S.fmtNum(analytics.calories.total) : "—",
        unit: analytics.calories.total != null ? "kcal" : "",
        detail: analytics.calories.total != null ? analytics.calories.recorded + " of " + analytics.workouts + " workouts recorded" : "No calories recorded",
        tone: "accent2"
      });
      overviewKpis.push({
        label: "Avg duration / session",
        value: analytics.duration.avg != null ? S.fmtDuration(analytics.duration.avg) : "—",
        unit: "",
        detail: "over sessions with valid duration",
        tone: "accent2"
      });
      overviewKpis.push({
        label: "Avg calories / workout",
        value: analytics.calories.avg != null ? S.fmtNum(Math.round(analytics.calories.avg)) : "—",
        unit: analytics.calories.avg != null ? "kcal" : "",
        detail: "over workouts with valid calories",
        tone: "info"
      });
      overviewKpis.push({
        label: "Avg sessions / week",
        value: analytics.avgSessionsPerWeek != null ? analytics.avgSessionsPerWeek.toFixed(1) : "—",
        unit: analytics.avgSessionsPerWeek != null ? "/ week" : "",
        detail: "over the elapsed period",
        tone: "info"
      });
      overviewKpis.push({
        label: "Longest streak",
        value: String(analytics.longestStreak),
        unit: analytics.longestStreak === 1 ? "day" : "days",
        detail: "consecutive workout days",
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
      addSec("overview", "Executive Overview", "A concise summary of the reporting period");
      if (hasWorkouts) addSec("training", "Training Performance", "Volume, frequency, duration, calories and training mix");
      if (hasWorkouts) addSec("monthly", "Monthly Performance", "Month-by-month activity, consistency and field coverage");
      if (hasWorkouts) addSec("consistency", "Consistency & Activity Patterns", "Calendar heatmap, streaks and weekday distribution");
      if (hasMeasurements) addSec("body", "Body Progress", "Normalized measurement trends and composition snapshot");
      if (comparison) addSec("comparison", "Year-over-Year Comparison", "Equivalent-period comparison with " + compareYear);
      addSec("insights", "Key Insights & Takeaways", "Evidence-based observations from the recorded data");
      if (workoutLog) addSec("log", "Detailed Workout Log", "Chronological session history — personal notes excluded");
      addSec("methodology", "Methodology & Data Quality", "Definitions, data coverage and how to read the report");
    } else {
      sections.push({
        key: "methodology",
        number: "01",
        title: "About This Report",
        subtitle: "No records were found for the selected reporting period"
      });
    }

    const periodEndLabel = analytics.isCurrentYear ? S.prettyDate(today) : "December 31, " + year;
    const periodStartLabel = "January 1, " + year;
    const report = {
      metadata: {
        brand: "FOCUS",
        title: "Annual Performance Report",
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
        description: "A locally generated annual fitness report built from recorded workouts, measurements and derived statistics."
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
        weekStartsOn: weekStartsOn === "sunday" ? "Sunday" : "Monday",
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
