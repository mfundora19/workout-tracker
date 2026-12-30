/* =========================================================================
 * Focus.UI — body progress view
 * -------------------------------------------------------------------------
 * Measurement selector, trend chart, journey, insights and history.
 * profileSex lives here; tools calls it through Focus.UI.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/progress.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const C = () => Focus.Charts;
  const UI = () => Focus.UI;
  const state = Focus.UI.state;
  const esc = Focus.UI.esc;
  const richText = Focus.UI.richText;
  const ICONS = Focus.UI.ICONS;
  const existingMeasTypes = Focus.UI.existingMeasTypes;
  const openModal = Focus.UI.openModal;
  const bindCompInfoButtons = Focus.UI.bindCompInfoButtons;
  const I = () => window.Focus && window.Focus.I18n;
  const tr = (key, params) => { const i = I(); return i ? i.t(key, params) : key; };
  const measLabel = (type) => {
    const i = I();
    return i && i.measurementTypeLabel ? i.measurementTypeLabel(type) : type;
  };
  const measLower = (type) => measLabel(type).toLocaleLowerCase((I() && I().getLocale()) || undefined);
  const fmtPct = (value, digits) => {
    const i = I();
    return i && i.formatPercent ? i.formatPercent(value, digits || 0) : Math.round(value * 100) + "%";
  };
  const pctSuffix = () => tr("views1.percentSuffix");
  const horizonLabel = (code) => tr("views1.progress.horizon." + code);
  const horizonShort = (code) => code ? tr("views1.progress.horizonShort." + code) : tr("views1.progress.viewFallback");
  const relLower = (level) => tr("views1.progress.reliability.lower." + level);
  const HORIZON_MONTHS = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 };
  /** Anchor date for Progress windows: today for the current year, or the
   *  same month/day (clamped) inside the year selected in the year picker. */
  function progressAnchor() {
    const today = St().todayISO();
    const todayYear = Number(today.slice(0, 4));
    const appYear = Focus.App && typeof Focus.App.year === "function" ? Number(Focus.App.year()) : NaN;
    if (!Number.isFinite(appYear) || appYear === todayYear) return { year: todayYear, nowISO: today };
    const month = Number(today.slice(5, 7));
    const day = Number(today.slice(8, 10));
    const maxDay = new Date(appYear, month, 0).getDate();
    return {
      year: appYear,
      nowISO: `${appYear}-${String(month).padStart(2, "0")}-${String(Math.min(day, maxDay)).padStart(2, "0")}`
    };
  }
  /** Tooltip period label: target N months, with year only when it differs from now. */
  const navPeriodLabel = (win, horizon, nowISO) => {
    if (!win || !win.startISO) return "";
    const count = HORIZON_MONTHS[horizon] || 3;
    const i = I();
    const nowYear = nowISO ? Number(nowISO.slice(0, 4)) : null;
    const start = new Date(win.startISO + "T12:00:00");
    if (Number.isNaN(start.getTime())) return "";
    const parts = [];
    let prevYear = null;
    for (let k = 0; k < count; k++) {
      const d = new Date(start.getFullYear(), start.getMonth() + k, 1, 12);
      const month = i && i.monthShort ? i.monthShort(d.getMonth()) : d.toLocaleDateString(undefined, { month: "short" });
      const year = d.getFullYear();
      const showYear = k === 0 ? (nowYear == null || year !== nowYear) : year !== prevYear;
      parts.push(showYear ? `${month} ${year}` : month);
      prevYear = year;
    }
    return parts.join(" · ");
  };

  /* =====================================================================
   * PROGRESS (measurements)
   * =================================================================== */

  /**
   * Body-composition summary card: current BMI (and estimated body fat, when
   * the Navy circumference measurements exist) computed from the user's latest
   * recorded measurements — never entered twice.
   */
  function renderProgress() {
    const all = Store().measurements;
    const profile = Store().settings;
    const types = existingMeasTypes();
    const horizon = (state.progHorizon || "3M").toUpperCase();
    const anchor = progressAnchor();
    // Reactive: re-runs from the single source of truth (Store.measurements)
    // on every render, which Store.onChange triggers after each add/update/
    // delete. `now` is injected so midnight rollover refreshes the view
    // window; `view` selects the historical Trend range (Projection stays
    // view-independent).
    const engine = Focus.ProgressEngine.analyze(all, profile, {
      weightUnit: profile.weightUnit || "lb",
      goalWeight: profile.goals && profile.goals.weight != null ? profile.goals.weight : null,
      goalWeightUnit: profile.goals && profile.goals.goalWeightUnit || profile.weightUnit || "lb",
      now: St().todayISO(),
      view: horizon
    });
    if (!state.progType || !types.includes(state.progType)) state.progType = types.includes("Weight") ? "Weight" : types[0] || null;

    const head = document.getElementById("progressHead");
    const tabId = (t) => "progTab_" + types.indexOf(t);
    const selectedTabId = state.progType ? tabId(state.progType) : "";
    head.innerHTML = `
      <div class="chip-row" role="tablist" aria-label="${esc(tr("views1.progress.typeAria"))}">
        ${types.map((t) => `<button type="button" class="chip ${state.progType === t ? "is-active" : ""}" id="${tabId(t)}" role="tab" aria-selected="${state.progType === t}" aria-controls="progressPanel" tabindex="${state.progType === t ? 0 : -1}" data-action="prog-type" data-type="${esc(t)}">${esc(measLabel(t))}</button>`).join("")}
        ${types.length === 0 ? `<span style="color:var(--text-faint);font-size:13px">${esc(tr("views1.progress.noMeasurements"))}</span>` : ""}
      </div>
      <button class="btn btn-primary" data-action="add-measurement">${ICONS.plus} ${esc(tr("views1.progress.addMeasurement"))}</button>`;
    const panel = document.getElementById("progressPanel");
    if (panel) {
      if (selectedTabId) { panel.setAttribute("aria-labelledby", selectedTabId); panel.removeAttribute("aria-label"); }
      else { panel.removeAttribute("aria-labelledby"); panel.setAttribute("aria-label", tr("views1.progress.typeAria")); }
    }
    // Complete ARIA tabs: Arrow/Home/End switch the selected type, re-render
    // the panel and keep focus on the newly selected chip.
    const headTabs = Array.from(head.querySelectorAll('[role="tab"][data-action="prog-type"]'));
    headTabs.forEach((tab, idx) => {
      tab.addEventListener("keydown", (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = headTabs[(idx + 1) % headTabs.length];
        else if (e.key === "ArrowLeft") next = headTabs[(idx - 1 + headTabs.length) % headTabs.length];
        else if (e.key === "Home") next = headTabs[0];
        else if (e.key === "End") next = headTabs[headTabs.length - 1];
        if (!next) return;
        e.preventDefault();
        const type = next.dataset.type;
        state.progType = type;
        renderProgress();
        const fresh = Array.from(document.querySelectorAll('#progressHead [role="tab"][data-action="prog-type"]')).find((x) => x.dataset.type === type);
        if (fresh) fresh.focus();
      });
    });

    renderProgressComposition(engine.composition);
    if (!state.progType) {
      document.getElementById("progressChartCard").innerHTML = "";
      document.getElementById("progressStatsCard").innerHTML = "";
      document.getElementById("progressTable").innerHTML = `
        <div class="empty-state card">
          <div class="es-icon">${ICONS.scale}</div>
          <h2>${esc(tr("views1.progress.empty.title"))}</h2>
          <p>${esc(tr("views1.progress.empty.body"))}</p>
          <button class="btn btn-primary" data-action="add-measurement">${ICONS.plus} ${esc(tr("views1.progress.empty.cta"))}</button>
        </div>`;
      return;
    }

    const analysis = state.progType === "Weight" ? engine.weight : state.progType === "Waist" ? engine.waist : Focus.ProgressEngine.analyzeMetric(all, state.progType, { view: horizon, now: St().todayISO() });
    const statsCard = document.getElementById("progressStatsCard");
    // Chart-only analysis follows the selected year so its window, trend and
    // projection never borrow from a later year; the all-time cards stay intact.
    const todayYear = Number(St().todayISO().slice(0, 4));
    let chartAnalysis = analysis;
    if (anchor.year !== todayYear) {
      const chartRecords = all.filter((r) => r && typeof r.date === "string" && Number(r.date.slice(0, 4)) <= anchor.year);
      chartAnalysis = Focus.ProgressEngine.analyzeMetric(chartRecords, state.progType, { view: horizon, now: anchor.nowISO, unit: analysis.unit });
    }
    renderProgressChart(chartAnalysis, anchor.nowISO);
    if (!analysis.count) {
      const ignoredNone = ignoredRecordsNote(analysis);
      statsCard.innerHTML = `<div class="card"><div class="chart-empty">${esc(tr("views1.progress.noRecords", { type: measLower(state.progType) }))}</div>${ignoredNone}</div>`;
      document.getElementById("progressTable").innerHTML = "";
      return;
    }

    const unit = analysis.unit || "";
    const typeName = state.progType;
    const typeLabel = measLabel(typeName);
    const typeLower = measLower(typeName);
    const fmt = (v, dp = 1) => v == null ? "—" : `${St().fmtNum(v, dp)}${unit ? " " + esc(unit) : ""}`;
    const signed = (v, dp = 1) => `${v > 0 ? "+" : ""}${fmt(v, dp)}`;
    const pctTxt = analysis.pctChange == null ? "" : ` (${analysis.pctChange > 0 ? "+" : ""}${St().fmtNum(analysis.pctChange, 1)}${pctSuffix()})`;
    const hasHistory = analysis.count > 1;

    // One concise sentence: start → current → total change. No metric repetition.
    const headline = hasHistory
      ? (analysis.change === 0
        ? tr("views1.progress.headline.noChange", { first: fmt(analysis.first.value), latest: fmt(analysis.latest.value) })
        : tr("views1.progress.headline.changed", { first: fmt(analysis.first.value), latest: fmt(analysis.latest.value), change: signed(analysis.change) + pctTxt }))
      : tr("views1.progress.headline.first", { type: esc(typeLower), first: fmt(analysis.first.value), date: esc(St().prettyDate(analysis.first.date)) });

    // Structured insights: built ONLY from engine outputs (no duplicate math).
    // Each card = { key, title, main (safe HTML with <b>/hl), details groups }.
    // Selection is adaptive: trend first, then recent pattern, monthly, outlook.
    const targetGoal = typeName === "Weight" && analysis.goalETA && profile.goals && profile.goals.weight != null
      ? St().convertTo(profile.goals.weight, profile.goals.goalWeightUnit || profile.weightUnit || "lb", unit) : null;
    const insights = buildProgressInsights(analysis, { typeName, typeLower, unit, fmt, signed, hasHistory, targetGoal });

    // Secondary statistics live behind a quiet toggle — never competing with
    // the primary Current / Lowest / Highest / Total change hierarchy.
    // Reliability shown is the view Trend reliability; the Projection has its
    // own reliability (reported separately when it differs).
    const detailRows = [];
    if (hasHistory) {
      detailRows.push([tr("views1.progress.details.average"), fmt(analysis.average)]);
      if (analysis.lastChange != null) detailRows.push([tr("views1.progress.details.lastChange"), tr("views1.progress.details.lastChangeValue", { change: signed(analysis.lastChange), date: esc(St().shortDate(analysis.lastChangeDate)) })]);
      if (analysis.reliability) detailRows.push([tr("views1.progress.details.trendReliability", { view: esc(horizonShort(analysis.view || horizon)) }), tr("views1.progress.details.reliabilityValue", { level: esc(relLower(analysis.reliability.level)), pct: fmtPct(analysis.reliability.score ?? 0, 0) })]);
      if (analysis.projectionReliability && analysis.projectionReliability.level !== (analysis.reliability && analysis.reliability.level)) detailRows.push([tr("views1.progress.details.projectionReliability"), tr("views1.progress.details.reliabilityValue", { level: esc(relLower(analysis.projectionReliability.level)), pct: fmtPct(analysis.projectionReliability.score ?? 0, 0) })]);
      if (analysis.r2 != null) detailRows.push([tr("views1.progress.details.trendFit"), tr("views1.progress.details.trendFitValue", { pct: fmtPct(Math.max(0, analysis.r2), 0) })]);
      if (analysis.backtest && analysis.backtest.folds > 0) detailRows.push([tr("views1.progress.details.backtest"), tr("views1.progress.details.backtestValue", { mae: fmt(analysis.backtest.mae), count: analysis.backtest.folds, checks: tr("views1.progress.details.checks", { count: analysis.backtest.folds, n: St().fmtNum(analysis.backtest.folds) }) })]);
      if (analysis.recordsPerMonth != null) detailRows.push([tr("views1.progress.details.loggingPace"), tr("views1.progress.details.loggingPaceValue", { n: St().fmtNum(analysis.recordsPerMonth, 1) })]);
      if (analysis.projection && analysis.projection.nextMonth) detailRows.push([tr("views1.progress.details.nextMonth"), tr("views1.progress.details.nextMonthValue", { value: fmt(analysis.projection.nextMonth.value), date: esc(St().prettyDate(analysis.projection.nextMonth.date)) })]);
      else if (analysis.projections.endOfYear != null) detailRows.push([tr("views1.progress.details.yearEnd"), tr("views1.progress.details.yearEndValue", { endOfYear: fmt(analysis.projections.endOfYear), jan31: tr("views1.progress.details.jan31", { date: fmt(analysis.projections.endOfNextJanuary) }) })]);
    }

    const rangeHTML = hasHistory ? `
        <div class="jh-side">
          <div class="jh-row"><span>${esc(tr("views1.progress.range.lowest"))}</span><b>${fmt(analysis.lowest.value)}</b><em>${esc(St().shortDate(analysis.lowest.date))}</em></div>
          <div class="jh-row"><span>${esc(tr("views1.progress.range.highest"))}</span><b>${fmt(analysis.highest.value)}</b><em>${esc(St().shortDate(analysis.highest.date))}</em></div>
          <div class="jh-row"><span>${esc(tr("views1.progress.range.totalChange"))}</span><b>${signed(analysis.change)}${pctTxt}</b></div>
        </div>` : `
        <div class="jh-side"><div class="jh-note">${esc(tr("views1.progress.range.secondReading"))}</div></div>`;

    statsCard.innerHTML = `
      <div class="progress-story">
      <div class="card progress-journey">
        <div class="card-title"><h2>${esc(tr("views1.progress.journey.title", { type: typeLabel }))}</h2><span class="sub">${esc(tr("views1.progress.journey.sub", { count: analysis.count, readings: tr("views1.progress.readings", { count: analysis.count, n: St().fmtNum(analysis.count) }), first: St().prettyDate(analysis.first.date), latest: St().prettyDate(analysis.latest.date) }))}</span></div>
        <p class="progress-narrative">${headline}</p>
        <div class="journey-hero">
          <div class="jh-current"><span>${esc(tr("views1.progress.current"))}</span><b>${St().fmtNum(analysis.latest.value, 1)}${unit ? ` <small>${esc(unit)}</small>` : ""}</b><em>${esc(St().prettyDate(analysis.latest.date))}</em></div>
          ${rangeHTML}
        </div>
        ${detailRows.length ? `<details class="progress-more"><summary>${esc(tr("views1.progress.details.summary"))}</summary><dl>${detailRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl></details>` : ""}
      </div>
      <div class="card progress-insights">
        <div class="card-title"><h2>${esc(tr("views1.progress.insights.title"))}</h2><span class="sub">${esc(tr("views1.progress.insights.sub", { count: insights.length, findings: tr("views1.progress.findings", { count: insights.length, n: St().fmtNum(insights.length) }) }))}</span></div>
        <div class="ins-cards">
          ${insights.map(insightCardHTML).join("")}
        </div>
      </div>
      </div>`;

    renderProgressTable(analysis);
  }

  /* ---------------- progress insights (structured, engine-backed) ---------------- */

  /**
   * Build 1–4 insight cards from a ProgressEngine analysis object.
   * Reads engine outputs only — never refits a regression. Returns cards in
   * priority order: trend → recent pattern → monthly comparison → outlook.
   * Each card: { key, title, main (safe HTML), details: [{ heading, rows }] }.
   * Neutral language throughout: direction alone never implies good or bad.
   */
  function buildProgressInsights(a, ctx) {
    const { typeName, typeLower, unit, fmt, signed, hasHistory, targetGoal } = ctx;
    const typeLabel = measLabel(typeName);
    const u = unit ? esc(unit) : "";
    const cards = [];
    const hl = (txt) => `<span class="ins-hl">${txt}</span>`;
    const b = (txt) => `<b>${txt}</b>`;
    const num = (v, dp = 1) => esc(St().fmtNum(v, dp));

    // Reliability of the fitted trend, from the engine (count + coverage +
    // distribution + fit). Labels are interpretation confidence, never a
    // probability. Language adapts: tentative when data is thin.
    const rel = a.reliability || { level: "limited", score: 0, limitations: [] };
    const fitN = a.rateBasis || a.recentCount || a.count;
    const r2 = a.r2;
    const relLabel = tr("views1.progress.reliability.label." + rel.level) || rel.level;
    const relDetail = (rel.limitations && rel.limitations.length ? rel.limitations[0] + " " : "") +
      (rel.factors ? tr("views1.progress.relFactors", { readings: num(rel.factors.totalReadings, 0), days: num(rel.factors.distinctDays, 0), covered: num(rel.factors.coverageDays, 0) }) : "");
    const fitNote = rel.level === "insufficient"
      ? tr("views1.progress.fit.insufficient", { detail: relDetail })
      : rel.level === "limited"
        ? tr("views1.progress.fit.limited", { detail: relDetail })
        : rel.level === "moderate"
          ? tr("views1.progress.fit.moderate", { detail: relDetail }) + (r2 != null && r2 < 0.6 ? " " + tr("views1.progress.fit.fluctuate") : "")
          : tr("views1.progress.fit." + (rel.level === "strong" ? "strong" : "good"), { detail: relDetail });

    const trendCls = a.trend === "down" ? "is-down" : a.trend === "up" ? "is-up" : "is-steady";
    const spanTxt = a.spanMonths != null && a.spanMonths >= 1
      ? tr("views1.progress.overMonths", { count: a.spanMonths, months: num(a.spanMonths, a.spanMonths < 2 ? 1 : 0) }) : null;

    // 1) Trend — view-dependent. Answers: direction + pace inside this View.
    // Reliability shown is the Trend (view) reliability, not the Projection.
    if (!hasHistory) {
      cards.push({
        key: "baseline", title: tr("views1.progress.insight.baseline"),
        main: tr("views1.progress.insight.baselineMain", { type: esc(typeLower), value: b(fmt(a.first.value)) }),
        details: [{
          heading: tr("views1.progress.details.whatMeans"),
          rows: [
            [tr("views1.progress.details.recorded"), `${b(fmt(a.first.value))} · ${esc(St().prettyDate(a.first.date))}`],
            [tr("views1.progress.details.nextStep"), tr("views1.progress.details.nextStepValue")]
          ]
        }]
      });
    } else if (a.trend === "stable" || a.ratePerMonth == null || !a.trendAvailable) {
      const why = a.trendAvailable ? "" : (a.trendReason === "no-data-in-view" ? " " + tr("views1.progress.insight.noDataInView", { view: esc(horizonShort(a.view)) }) : " " + tr("views1.progress.insight.notEnoughSpread"));
      cards.push({
        key: "trend", title: tr("views1.progress.insight.trendTitle", { view: esc(horizonShort(a.view)) }),
        main: tr("views1.progress.insight.holding", { type: esc(typeLabel), steady: hl(esc(tr("views1.progress.steady"))), why: esc(why) }),
        details: [{
          heading: tr("views1.progress.details.supporting"),
          rows: [
            [tr("views1.progress.details.readingsAnalysed"), `${b(num(fitN, 0))}${a.recentWindowStart ? " · " + esc(tr("views1.progress.details.since", { date: St().shortDate(a.recentWindowStart) })) : ""}`],
            [tr("views1.progress.details.recentAverage"), b(fmt(a.recentAverage))],
            [tr("views1.progress.details.allTimeAverage"), b(fmt(a.average))],
            ...(a.consistency && a.consistency.standardDeviation != null ? [[tr("views1.progress.details.typicalVariation"), tr("views1.progress.details.variationValue", { value: num(a.consistency.standardDeviation), unit: u })]] : []),
            [tr("views1.progress.details.reliability"), `<b>${esc(relLabel)}</b> · ${esc(fitNote)}`]
          ]
        }]
      });
    } else {
      const dir = a.trend === "down" ? tr("views1.progress.direction.downward") : tr("views1.progress.direction.upward");
      const pace = tr("views1.progress.pacePerMonth", { pace: `${a.ratePerMonth > 0 ? "+" : ""}${num(a.ratePerMonth, 2)}${u ? " " + u : ""}` });
      cards.push({
        key: "trend", title: tr("views1.progress.insight.trendTitle", { view: esc(horizonShort(a.view)) }),
        main: tr("views1.progress.insight.trending", { type: esc(typeLabel), direction: hl(`<span class="ins-trend ${trendCls}">${esc(dir)}</span>`), pace: b(esc(pace)) }),
        details: [{
          heading: tr("views1.progress.details.supporting"),
          rows: [
            [tr("views1.progress.details.analysisWindow"), `${tr("views1.progress.readings", { count: fitN, n: b(num(fitN, 0)) })}${a.recentWindowStart ? " " + esc(tr("views1.progress.details.since", { date: St().shortDate(a.recentWindowStart) })) : ""}`],
            [tr("views1.progress.details.estimatedPace"), b(esc(pace))],
            [tr("views1.progress.details.recentAverage"), b(fmt(a.recentAverage))],
            [tr("views1.progress.details.allTimeAverage"), b(fmt(a.average))],
            ...(r2 != null ? [[tr("views1.progress.details.trendFit"), `${b(esc(tr("views1.progress.details.trendFitValuePct", { pct: fmtPct(Math.max(0, r2), 0) })))} <span class="ins-muted">${esc(tr("views1.progress.details.trendFitNote"))}</span>`]] : []),
            ...(a.consistency && a.consistency.standardDeviation != null ? [[tr("views1.progress.details.typicalVariation"), tr("views1.progress.details.variationValue", { value: num(a.consistency.standardDeviation), unit: u })]] : []),
            [tr("views1.progress.details.reliability"), `<b>${esc(relLabel)}</b> · ${esc(fitNote)}`],
            ...(a.rateBasis != null && a.rateBasis < a.count ? [[tr("views1.progress.details.note"), tr("views1.progress.details.olderContext")]] : [])
          ]
        }]
      });
    }

    if (!hasHistory) return cards;

    // 2) Recent pattern — only when it adds something beyond the trend:
    // recent-vs-all-time divergence, notable stability, or streaks.
    if (a.count >= 3 && a.recentAverage != null && a.average != null) {
      const diff = a.recentAverage - a.average;
      const denom = Math.abs(a.average) || 1;
      const diffPct = diff / denom * 100;
      const cv = a.consistency && a.consistency.coefficientOfVariation;
      const stableReadings = cv != null && cv < 2;
      const divergent = Math.abs(diffPct) >= 1;
      const streak = a.streaks && a.streaks.current >= 2 ? a.streaks.current : 0;
      // Overall direction from first→latest vs recent fitted direction.
      const overallDir = a.change === 0 ? "stable" : a.change < 0 ? "down" : "up";
      const disagrees = overallDir !== "stable" && a.trend !== "stable" && overallDir !== a.trend;
      if (divergent || disagrees || stableReadings || streak) {
        let main;
        const diffVal = (diff > 0 ? "+" : "") + num(diff) + (u ? " " + u : "");
        if (disagrees) {
          main = tr("views1.progress.recent.disagrees", { steady: hl(esc(tr("views1.progress.recent.steadyTurning"))), dir: esc(tr("views1.progress.direction." + (overallDir === "down" ? "down" : "up"))), recent: b(fmt(a.recentAverage)), allTime: b(fmt(a.average)) });
        } else if (stableReadings && a.trend === "stable") {
          main = tr("views1.progress.recent.stable", { stable: hl(esc(tr("views1.progress.recent.stableWord"))), recent: b(fmt(a.recentAverage)), varies: cv != null ? ` <span class="ins-muted">· ${esc(tr("views1.progress.recent.varies", { pct: fmtPct(cv / 100, 1) }))}</span>` : "" });
        } else if (divergent) {
          main = tr("views1.progress.recent.divergent", { recent: b(fmt(a.recentAverage)), diff: b(esc(diffVal)), direction: esc(tr("views1.progress.recent." + (diff > 0 ? "above" : "below"))), allTime: b(fmt(a.average)) });
        } else {
          main = tr("views1.progress.recent.streak", { count: b(num(streak, 0)), direction: esc(tr("views1.progress.direction." + (a.trend === "down" ? "down" : a.trend === "up" ? "up" : "same"))), change: b(ctx.signed(a.lastChange)) });
        }
        const diffWithPct = `${b(esc(diffVal))} (${b(esc((diffPct > 0 ? "+" : "") + num(diffPct, 1) + pctSuffix()))})`;
        const rows = [
          [tr("views1.progress.details.recentAverage"), b(fmt(a.recentAverage))],
          [tr("views1.progress.details.allTimeAverage"), b(fmt(a.average))],
          [tr("views1.progress.details.difference"), diffWithPct],
        ];
        if (a.lastChange != null) rows.push([tr("views1.progress.details.latestChange"), `${b(ctx.signed(a.lastChange))} · ${esc(St().shortDate(a.lastChangeDate))}`]);
        if (a.consistency && a.consistency.standardDeviation != null) rows.push([tr("views1.progress.details.typicalVariation"), tr("views1.progress.details.variationValue", { value: num(a.consistency.standardDeviation), unit: u }) + (cv != null ? " · " + esc(tr("views1.progress.recent.ofAverage", { pct: fmtPct(cv / 100, 1) })) : "")]);
        if (a.recordsPerMonth != null) rows.push([tr("views1.progress.details.loggingPace"), tr("views1.progress.details.loggingPaceValue", { n: num(a.recordsPerMonth, 1) })]);
        if (streak) rows.push([tr("views1.progress.details.streak"), `${b(num(streak, 0))} ${esc(tr("views1.progress.recent.inARow", { direction: tr("views1.progress.direction." + (a.trend === "down" ? "down" : a.trend === "up" ? "up" : "same")) }))}`]);
        cards.push({ key: "recent", title: tr("views1.progress.recent.title"), main, details: [{ heading: tr("views1.progress.recent.heading"), rows }] });
      }
    }

    // 3) Monthly comparison — only for distinct calendar months with both values.
    const mc = a.monthComparison;
    if (mc && mc.change != null && mc.currentMonth !== mc.previousMonth && mc.change !== 0 && mc.current != null && mc.previous != null) {
      const dirWord = tr("views1.progress.monthly." + (mc.change < 0 ? "lower" : "higher"));
      cards.push({
        key: "monthly", title: tr("views1.progress.monthly.title"),
        main: tr("views1.progress.monthly.main", {
          month: esc(insMonthLabel(mc.currentMonth)),
          change: b(Math.abs(mc.change) != null ? esc(num(Math.abs(mc.change)) + (u ? " " + u : "")) : "—"),
          direction: hl(esc(dirWord))
        }),
        details: [{
          heading: tr("views1.progress.monthly.heading"),
          rows: [
            [esc(insMonthLabel(mc.currentMonth)), b(fmt(mc.current))],
            [esc(insMonthLabel(mc.previousMonth)), b(fmt(mc.previous))],
            [tr("views1.progress.details.change"), b(ctx.signed(mc.change))]
          ]
        }]
      });
    }

    // 4) Outlook — always from the independent recent Projection rate.
    // Changing the View never changes these numbers, only the chart horizon.
    const p = a.projections || {};
    const projRate = a.projectionRate != null ? a.projectionRate : a.ratePerMonth;
    if (targetGoal != null && a.goalETA) {
      const rateVal = projRate != null ? (projRate > 0 ? "+" : "") + num(projRate, 2) + (u ? " " + u : "") : "";
      const rows = [
        [tr("views1.progress.details.goal"), b(fmt(targetGoal))],
        [tr("views1.progress.details.estimatedArrival"), b(esc(a.goalETA.label))],
        [tr("views1.progress.details.paceBehind"), projRate != null ? b(esc(tr("views1.progress.perMonthShort", { pace: rateVal }))) : "—"],
      ];
      if (p.threeMonths != null) rows.push([tr("views1.progress.details.at3Months"), fmt(p.threeMonths)]);
      if (p.endOfYear != null) rows.push([tr("views1.progress.details.yearEnd"), fmt(p.endOfYear)]);
      rows.push([tr("views1.progress.details.note"), esc(tr("views1.progress.outlook.goalNote"))]);
      cards.push({
        key: "outlook", title: tr("views1.progress.outlook.title"),
        main: tr("views1.progress.outlook.goalMain", { target: b(fmt(targetGoal)), date: b(esc(a.goalETA.label)) }),
        details: [{ heading: tr("views1.progress.outlook.heading"), rows }]
      });
    } else if (p.threeMonths != null) {
      const rows = [
        [tr("views1.progress.details.in1Month"), p.oneMonth != null ? `≈${b(fmt(p.oneMonth))}` : "—"],
        [tr("views1.progress.details.in3Months"), `≈${b(fmt(p.threeMonths))}`],
        [tr("views1.progress.details.in6Months"), p.sixMonths != null ? `≈${b(fmt(p.sixMonths))}` : "—"],
      ];
      if (p.endOfYear != null) rows.push([tr("views1.progress.details.yearEnd"), fmt(p.endOfYear)]);
      rows.push([tr("views1.progress.details.note"), esc(tr("views1.progress.outlook.projectionNote"))]);
      cards.push({
        key: "outlook", title: tr("views1.progress.outlook.title"),
        main: tr("views1.progress.outlook.main", { value: b("≈" + fmt(p.threeMonths)) }),
        details: [{ heading: tr("views1.progress.outlook.heading"), rows }]
      });
    }

    return cards;
  }

  function insMonthLabel(ym) {
    const d = new Date(ym + "-01T12:00:00");
    const loc = (I() && I().getLocale && I().getLocale()) || undefined;
    return Number.isNaN(d.getTime()) ? ym : d.toLocaleDateString(loc, { month: "long", year: "numeric" });
  }

  function insightCardHTML(card) {
    const rowsHTML = (rows) => rows.map(([k, v]) => `<div class="ins-row"><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    const groupsHTML = card.details.map((g) => `<div class="ins-group"><p class="ins-group-h">${esc(g.heading)}</p><dl class="ins-dl">${rowsHTML(g.rows)}</dl></div>`).join("");
    return `<article class="ins-card" data-insight="${esc(card.key)}">
      <div class="ins-head"><h3>${esc(card.title)}</h3></div>
      <p class="ins-main">${card.main}</p>
      <details class="ins-details"><summary>${esc(tr("views1.progress.insight.viewDetails"))}</summary><div class="ins-detail-body">${groupsHTML}</div></details>
    </article>`;
  }

  function renderProgressChart(analysis, nowISOArg) {
    const card = document.getElementById("progressChartCard");
    const horizon = (Focus.UI.state.progHorizon || "3M").toUpperCase();
    const nowISO = nowISOArg || progressAnchor().nowISO;
    const PE = Focus.ProgressEngine;
    const latestISO = analysis.latest ? analysis.latest.date : nowISO;
    const nav = PE.chartNavigation
      ? PE.chartNavigation(analysis.records || [], nowISO, horizon, Focus.UI.state.progOffset)
      : { offset: 0, maxOffset: 0, canPrev: false, canNext: false, window: null, prevWindow: null, nextWindow: null, currentWindow: null };
    const offset = nav.offset || 0;
    Focus.UI.state.progOffset = offset;
    // Centralized view range: the current view keeps history + view-specific
    // future (14d for 1M, one extra month otherwise). Historical views show
    // the previous N-month block plus the first month of the next window,
    // with no future projection.
    let win = PE.chartWindow
      ? PE.chartWindow(nowISO, latestISO, horizon, offset)
      : { startISO: nowISO.slice(0, 8) + "01", histEndISO: nowISO, projEndISO: nowISO, endISO: nowISO, horizon, offset };
    const typeLabel = measLabel(analysis.type);
    const typeLower = measLower(analysis.type);
    const title = tr("views1.progress.chart.title", { type: typeLabel });
    const horizonOpts = [["1M", horizonLabel("1M")], ["3M", horizonLabel("3M")], ["6M", horizonLabel("6M")], ["1Y", horizonLabel("1Y")]];
    const seriesReading = tr("views1.progress.series.reading");
    const seriesTrend = tr("views1.progress.series.trend");
    const seriesProjection = tr("views1.progress.series.projection");
    const currentWin = nav.currentWindow || (PE.historyWindow ? PE.historyWindow(nowISO, horizon, 0) : win);
    const prevTitle = nav.canPrev && nav.prevWindow ? navPeriodLabel(nav.prevWindow, horizon, nowISO) : tr("views1.progress.nav.prev");
    const currentTitle = navPeriodLabel(currentWin, horizon, nowISO) || tr("views1.progress.nav.current");
    const nextTitle = nav.canNext && nav.nextWindow ? navPeriodLabel(nav.nextWindow, horizon, nowISO) : tr("views1.progress.nav.next");
    card.innerHTML = `<div class="card prog-chart-card"><div class="card-title"><h2>${esc(title)}</h2><span class="sub">${esc(tr("views1.progress.chart.sub", { count: analysis.count, readings: tr("views1.progress.readings", { count: analysis.count, n: St().fmtNum(analysis.count) }), trendProjection: analysis.count > 1 ? " · " + tr("views1.progress.chart.trendPlusProjection") : "" }))}</span></div><div class="progress-chart-legend" aria-label="${esc(tr("views1.progress.chart.legendAria"))}"><span><i class="actual"></i>${esc(seriesReading)}</span>${analysis.count > 1 ? `<span><i class="fit"></i>${esc(seriesTrend)}</span><span><i class="forecast"></i>${esc(seriesProjection)}</span>` : ""}</div><div class="chart-wrap prog-chart-wrap"><div id="progChart"></div></div><div class="prog-bottom-row"><div class="prog-nav" role="group" aria-label="${esc(tr("views1.progress.nav.aria"))}"><button type="button" class="icon-btn prog-nav-btn" data-action="prog-nav-prev" title="${esc(prevTitle)}" aria-label="${esc(tr("views1.progress.nav.prevAria", { period: prevTitle }))}"${nav.canPrev ? "" : " disabled"}>${ICONS.back}</button><button type="button" class="icon-btn prog-nav-btn" data-action="prog-nav-current" title="${esc(currentTitle)}" aria-label="${esc(tr("views1.progress.nav.currentAria", { period: currentTitle }))}"${offset === 0 ? " disabled" : ""}>${ICONS.target}</button>${offset > 0 ? `<button type="button" class="icon-btn prog-nav-btn" data-action="prog-nav-next" title="${esc(nextTitle)}" aria-label="${esc(tr("views1.progress.nav.nextAria", { period: nextTitle }))}">${ICONS.forward}</button>` : ""}</div><label class="prog-horizon">${esc(tr("views1.progress.chart.view"))} <select id="progHorizon" aria-label="${esc(tr("views1.progress.chart.horizonAria"))}">${horizonOpts.map(([v, l]) => `<option value="${v}"${horizon === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div><p class="prog-window-note" id="progWindowNote"></p></div>`;
    const sel = document.getElementById("progHorizon");
    if (sel) sel.addEventListener("change", () => { Focus.UI.state.progHorizon = sel.value; Focus.UI.state.progOffset = 0; renderProgress(); });
    const plot = document.getElementById("progChart");
    const note = document.getElementById("progWindowNote");
    if (!analysis.count) { plot.innerHTML = `<div class="chart-empty">${esc(tr("views1.progress.chart.addReading", { type: esc(typeLower) }))}</div>`; return; }
    const firstOf = (iso) => iso.slice(0, 8) + "01";
    const dim = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0).getDate();
    const addMonths = (iso, n) => {
      const d = new Date(iso + "T12:00:00");
      d.setDate(1); d.setMonth(d.getMonth() + n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    };
    const addDaysLocal = (iso, n) => {
      const d = new Date(iso + "T12:00:00");
      d.setDate(d.getDate() + n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const monthIdx = (iso) => {
      const d = new Date(iso + "T12:00:00");
      const s = new Date(win.startISO + "T12:00:00");
      return (d.getFullYear() - s.getFullYear()) * 12 + (d.getMonth() - s.getMonth()) + (d.getDate() - 1) / dim(iso);
    };
    let records = analysis.records.filter((r) => r.date >= win.startISO && r.date <= win.histEndISO);
    // Month view: include the previous month when the current one has no
    // readings yet, so the chart never renders an empty frame.
    if (offset === 0 && horizon === "1M" && !records.some((r) => r.date >= firstOf(nowISO)) && analysis.records.length) {
      const prevStart = addMonths(firstOf(nowISO), -1);
      if (prevStart < win.startISO) win = { ...win, startISO: prevStart };
      records = analysis.records.filter((r) => r.date >= win.startISO && r.date <= win.histEndISO);
    }
    // View-specific future: 14 days past latest (1M) or next-month end.
    // Daily samples from the engine slope — smooth and correctly scaled —
    // never fake readings, never stored.
    const projEnd = offset === 0 ? win.projEndISO : null;
    let futureProjections = [];
    if (offset === 0 && projEnd && projEnd > analysis.latest.date) {
      if (PE.projectionDaily && analysis.projection && analysis.projection.available) {
        futureProjections = PE.projectionDaily(analysis, projEnd).filter((p) => p.date >= win.startISO && p.date <= win.endISO);
      } else {
        futureProjections = (analysis.projectionLine || []).filter((p) => p.date >= win.startISO && p.date <= win.endISO && p.date > analysis.latest.date && p.date <= projEnd);
      }
    }
    // Historical views fit the displayed previous N months and carry that
    // trend through the overlap month; current views keep the engine trend.
    let trendLine = analysis.trendLine || [];
    if (offset > 0) {
      const prevEndRef = addMonths(firstOf(win.histEndISO), -1).slice(0, 8) + "15";
      const histTrend = PE.calculateTrend ? PE.calculateTrend({
        normalized: analysis.records || [], view: horizon, nowISO: prevEndRef,
        type: analysis.type, unit: analysis.unit, stabilityThreshold: analysis.stabilityThreshold
      }) : null;
      if (histTrend && histTrend.available) {
        trendLine = (analysis.records || []).map((record) => {
          if (record.date < win.startISO || record.date > win.histEndISO) return { date: record.date, actual: record.value, trend: null };
          const x = (new Date(record.date + "T12:00:00").getTime() - histTrend.x0) / 86400000;
          return { date: record.date, actual: record.value, trend: Number((histTrend.intercept + histTrend.slopePerDay * x).toFixed(1)) };
        });
      } else {
        trendLine = (analysis.records || []).map((record) => ({ date: record.date, actual: record.value, trend: null }));
      }
    }
    const trendByDate = new Map((trendLine || []).map((point) => [point.date, point.trend]));
    const points = [
      ...records.map((record) => ({ date: record.date, actual: record.value, trend: trendByDate.get(record.date) ?? null, projection: null, lower: null, upper: null })),
      ...futureProjections.map((point) => ({ date: point.date, actual: null, trend: null, projection: point.value, lower: point.lower ?? null, upper: point.upper ?? null }))
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.actual == null ? 1 : -1));
    if (!points.some((point) => point.actual != null)) {
      plot.innerHTML = `<div class="chart-empty">${esc(tr("views1.progress.chart.noPeriodReadings", { type: esc(typeLower) }))}</div>`;
      if (note) note.textContent = "";
      return;
    }
    const totalMonths = Math.max(1, Math.round(((new Date(win.endISO + "T12:00:00") - new Date(win.startISO + "T12:00:00")) / 86400000) / 30.4375) + 1);
    const hasTrend = analysis.count > 1 && trendLine && trendLine.some((p) => p.trend != null);
    const projAvailable = analysis.projection && analysis.projection.available && futureProjections.length > 0;
    const chartLabels = points.map((point) => St().prettyDate(point.date));
    const series = [
      { name: seriesReading, values: points.map((point) => point.actual), color: "var(--accent)", points: true, width: 3.5, pointR: 4 },
      ...(hasTrend ? [
        { name: seriesTrend, values: points.map((point) => point.trend), color: "var(--success)", opacity: 0.35 },
        ...(projAvailable ? [{ name: seriesProjection, values: points.map((point) => point.projection), color: "var(--warn)", opacity: 0.3 }] : [])
      ] : [])
    ];
    // X axis: real calendar positions (fractional months). Month view gets
    // weekly labeled divisions; 3M gets monthly labels + weekly minor grid;
    // 6M/1Y keep readable monthly labels with subtle minor divisions.
    const monthName = (iso) => {
      const d = new Date(iso + "T12:00:00");
      const i = I();
      if (i && i.monthShort) return i.monthShort(d.getMonth());
      return d.toLocaleDateString((i && i.getLocale && i.getLocale()) || undefined, { month: "short" });
    };
    const xTicks = [];
    const xMinor = [];
    const histMonths = [];
    for (let k = 0; ; k++) {
      const mISO = addMonths(win.startISO, k);
      if (mISO > win.endISO) break;
      histMonths.push(mISO);
      if (histMonths.length > 20) break;
    }
    if (horizon === "1M") {
      // Weekly divisions across the selected month (+14d spill if any).
      let cursor = win.startISO;
      const seen = new Set();
      let guard = 0;
      while (cursor <= win.endISO && guard < 40) {
        const d = new Date(cursor + "T12:00:00");
        const label = `${monthName(cursor)} ${d.getDate()}`;
        const mi = monthIdx(cursor);
        if (!seen.has(label)) { xTicks.push({ value: mi, label }); seen.add(label); }
        if (cursor === win.endISO) break;
        const next = addDaysLocal(cursor, 7);
        cursor = next > win.endISO ? win.endISO : next;
        guard++;
      }
    } else {
      histMonths.forEach((mISO, k) => {
        const d = new Date(mISO + "T12:00:00");
        const jan = d.getMonth() === 0;
        xTicks.push({ value: monthIdx(mISO), label: jan || k === 0 ? `${monthName(mISO)} ’${String(d.getFullYear()).slice(-2)}` : monthName(mISO) });
      });
      // Weekly minor grid between month starts for 3M; mid-month for longer.
      if (horizon === "3M") {
        histMonths.forEach((mISO) => {
          for (let w = 1; w <= 4; w++) {
            const wk = addDaysLocal(mISO, w * 7);
            if (wk > win.endISO) break;
            // Keep minor ticks off labeled month starts.
            if (wk.slice(0, 8) === "01" && w === 0) continue;
            if (wk.slice(8) === "01") continue;
            xMinor.push(monthIdx(wk));
          }
        });
      } else {
        histMonths.forEach((mISO) => {
          const mid = addDaysLocal(mISO, 14);
          if (mid <= win.endISO && mid.slice(8) !== "01") xMinor.push(monthIdx(mid));
        });
      }
    }
    const xMax = Math.max(monthIdx(win.endISO), ...(xTicks.map((t) => t.value)), 0.01);
    // Y scale: fit readings + trend + projection + band, with breathing room.
    const bandVals = points.flatMap((p) => [p.lower, p.upper]).filter((v) => Number.isFinite(v));
    const plottedValues = points.flatMap((point) => [point.actual, point.trend, point.projection]).filter(Number.isFinite).concat(bandVals);
    let yMin, yMax;
    if (plottedValues.length) {
      const lo = Math.min(...plottedValues), hi = Math.max(...plottedValues);
      let span = hi - lo;
      if (!Number.isFinite(span) || span <= 0) span = Math.abs(hi) * 0.05 || 1;
      yMin = lo - span * 0.2;
      yMax = hi + span * 0.3;
    }
    const currentX = offset === 0 ? monthIdx(nowISO) : -1;
    const chartPadLeft = 26;
    C().lineChart(plot, chartLabels, series, {
      height: 235, area: false, padLeft: chartPadLeft, fillId: "progress-" + analysis.type.replace(/\W/g, ""),
      xValues: points.map((point) => monthIdx(point.date)), xDomain: [0, xMax], xTicks, xMinorTicks: xMinor, xTickGrid: horizon !== "1M",
      valueFmt: (v) => v == null ? "—" : St().fmtNum(v, 1) + (analysis.unit ? " " + esc(analysis.unit) : ""),
      tipFmt: (i, label, sers, cols, fmt) => sers.map((ss, ssI) => {
        const vv = ss.values[i];
        if (vv == null) return "";
        const tag = ss.name === seriesProjection ? tr("views1.progress.series.estimateTag") : "";
        return `<div class="row"><span class="sw" style="background:${cols[ssI]}"></span>${esc(ss.name)}${esc(tag)}: <strong>${fmt(vv)}</strong></div>`;
      }).join(""),
      hoverSlot: true,
      dashedSeries: hasTrend && projAvailable ? [2] : [], currentX: currentX >= 0 && currentX <= xMax ? currentX : null,
      yMin, yMax
    });
    // Projection boundary: shade the future region past the latest reading.
    try {
      const svg = plot.querySelector("svg");
      if (svg && projAvailable) {
        const NS = "http://www.w3.org/2000/svg";
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const W = (vb && vb.width) || 640, pl = chartPadLeft, pr = 10;
        const xAt = (xv) => pl + ((xv - 0) / Math.max(1e-9, xMax - 0)) * (W - pl - pr);
        const lx = xAt(Math.min(Math.max(monthIdx(analysis.latest.date), 0), xMax));
        const rx = xAt(xMax);
        const mk = (t, at) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); return e; };
        svg.insertBefore(mk("rect", { x: lx, y: 14, width: Math.max(0, rx - lx), height: 195, fill: "var(--warn)", opacity: 0.04, class: "prog-future-shade" }), svg.firstChild);
        svg.appendChild(mk("line", { x1: lx, y1: 14, x2: lx, y2: 209, stroke: "var(--warn)", "stroke-width": 1.2, "stroke-dasharray": "4 3", opacity: 0.8, class: "prog-divider" }));
        const label = mk("text", { x: Math.min(lx + 5, rx - 52), y: 26, "font-size": W < 560 ? 11 : 10, fill: "var(--warn)", class: "prog-divider-label" });
        label.textContent = seriesProjection;
        svg.appendChild(label);
      }
    } catch (e) { /* decoration only */ }
    if (note) {
      const fmtD = (iso) => St().shortDate(iso);
      const rel = analysis.reliability;
      const relTxt = rel ? " · " + tr("views1.progress.note.reliability", { level: relLower(rel.level) }) : "";
      if (offset > 0) {
        note.textContent = tr("views1.progress.note.history", { start: St().prettyDate(win.startISO), end: St().prettyDate(win.histEndISO), reliability: relTxt });
        if (analysis.count === 1) note.textContent = tr("views1.progress.note.oneReading", { start: fmtD(win.startISO), end: fmtD(win.histEndISO) });
        else if (analysis.count === 2 || !analysis.projection.available) note.textContent = tr("views1.progress.note.twoReadings", { start: fmtD(win.startISO), end: fmtD(win.histEndISO) });
      } else {
        const futTxt = horizon === "1M"
          ? tr("views1.progress.note.projection14", { date: fmtD(projEnd) })
          : tr("views1.progress.note.extraMonth", { date: fmtD(projEnd) });
        note.textContent = tr("views1.progress.note.window", { start: fmtD(win.startISO), end: fmtD(win.histEndISO), future: futTxt, reliability: relTxt, latest: fmtD(analysis.latest.date) });
        if (analysis.count === 1) note.textContent = tr("views1.progress.note.oneReading", { start: fmtD(win.startISO), end: fmtD(win.histEndISO) });
        else if (analysis.count === 2 || !analysis.projection.available) note.textContent = tr("views1.progress.note.twoReadings", { start: fmtD(win.startISO), end: fmtD(win.histEndISO) });
      }
    }
  }

  function renderProgressComposition(composition) {
    const el = document.getElementById("progressCompCard");
    if (!el) return;
    // Show the card whenever any composition data exists (BMI, body fat,
    // waist-to-height ratio or mass); only fall back to the empty card when
    // every value is unavailable.
    const hasComposition = composition.bmi != null || composition.bodyFat != null ||
      composition.waistHeightRatio != null || composition.leanMass != null || composition.fatMass != null;
    if (!hasComposition) {
      el.innerHTML = `<div class="card data-card comp-card"><div class="card-title"><h2>${esc(tr("views1.progress.comp.title"))}</h2><span class="sub">${esc(tr("views1.progress.comp.subEmpty"))}</span></div><p class="chart-empty">${esc(composition.interpretation)}</p></div>`;
      return;
    }
    const meter = (value, max, color) => `<div class="composition-meter" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}"><span style="width:${Math.max(0, Math.min(100, value / max * 100))}%;background:${color}"></span></div>`;
    const missing = composition.missing || {};
    const bmiParts = [];
    if (missing.height) bmiParts.push(measLabel("Height"));
    if (missing.weight) bmiParts.push(measLabel("Weight"));
    const bmiPrompt = bmiParts.length === 2
      ? tr("views1.progress.comp.bmiMissing")
      : tr("views1.progress.comp.bmiAdd", { measurements: bmiParts.join(" + ") });
    const bmi = composition.bmi == null ? `<div class="comp-tile comp-missing"><b>BMI</b><p>${esc(bmiPrompt)}</p></div>` : `<div class="comp-tile composition-metric"><div class="comp-val"><b>${St().fmtNum(composition.bmi, 1)}</b><span>BMI <button type="button" class="info-btn" data-comp-info="bmi" aria-label="${esc(tr("views1.progress.comp.aboutBmi"))}">${ICONS.info}</button></span></div><div class="bmi-cat ${esc(composition.bmiCategory.cls)}">${esc(composition.bmiCategory.label)}</div>${meter(composition.bmi, 40, "var(--accent)")}</div>`;
    const bfParts = [];
    if (missing.height) bfParts.push(measLabel("Height"));
    if (missing.neck) bfParts.push(measLabel("Neck"));
    if (missing.waist) bfParts.push(measLabel("Waist"));
    if (missing.hips) bfParts.push(measLabel("Hips"));
    const bfPrompt = bfParts.length
      ? tr("views1.progress.comp.addBf", { measurements: bfParts.join(" + ") })
      : tr("views1.progress.comp.bfUnavailable");
    const bf = composition.bodyFat == null ? `<div class="comp-tile comp-missing"><b>${esc(tr("views1.progress.comp.bodyFat"))}</b><p>${esc(bfPrompt)}</p></div>` : `<div class="comp-tile composition-metric"><div class="comp-val"><b>${St().fmtNum(composition.bodyFat, 1)}%</b><span>${esc(tr("views1.progress.comp.navy"))} <button type="button" class="info-btn" data-comp-info="bf" aria-label="${esc(tr("views1.progress.comp.aboutBf"))}">${ICONS.info}</button></span></div><div class="bmi-cat ${esc(composition.bodyFatCategory.cls)}">${esc(composition.bodyFatCategory.label)}</div>${meter(composition.bodyFat, 50, "var(--success)")}</div>`;
    const massInfo = (key, label, value) => `<div class="stat-mini"><div class="l">${esc(label)} <button type="button" class="info-btn" data-comp-info="${key}" aria-label="${esc(tr("views1.progress.comp.aboutRanges", { label: label.toLocaleLowerCase((I() && I().getLocale()) || undefined) }))}">${ICONS.info}</button></div><div class="v">${St().fmtNum(value, 1)} <small>${esc(composition.massUnit)}</small></div></div>`;
    const mass = composition.leanMass == null ? "" : `${massInfo("lean", tr("views1.progress.comp.leanMass"), composition.leanMass)}${massInfo("fat", tr("views1.progress.comp.fatMass"), composition.fatMass)}`;
    const threshold = (I() && I().formatNumber) ? I().formatNumber(0.5, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "0.5";
    const waistRatio = composition.waistHeightRatio == null ? "" : `<div class="stat-mini"><div class="l">${esc(tr("views1.progress.comp.waistHeight"))} <button type="button" class="info-btn" data-comp-info="waist" aria-label="${esc(tr("views1.progress.comp.aboutWaist"))}">${ICONS.info}</button></div><div class="v">${St().fmtNum(composition.waistHeightRatio, 2)} <small>${esc(tr(composition.waistHeightRatio < 0.5 ? "views1.progress.comp.belowThreshold" : "views1.progress.comp.atOrAboveThreshold", { threshold }))}</small></div></div>`;
    el.innerHTML = `<div class="card data-card comp-card"><div class="card-title"><h2>${esc(tr("views1.progress.comp.title"))}</h2><span class="sub">${esc(tr("views1.progress.comp.sub"))}</span></div><div class="comp-grid">${bmi}${bf}</div><div class="composition-extras">${mass}${waistRatio}</div><p class="comp-note">${esc(composition.interpretation)}</p></div>`;
    bindCompInfoButtons(el, () => ({ sex: profileSex(), bmi: composition.bmi, composition }));
  }

  function profileSex() { return Store().settings.sex === "female" ? "female" : "male"; }


  /** One record row, shared by the Progress table and the "all records" modal.
   *  `type` adds the edit/delete aria-labels used in the in-page table. */
  function measurementRowHTML(r, type) {
    const typeLabel = type ? measLabel(type) : "";
    const editLabel = type ? ` aria-label="${esc(tr("views1.progress.row.editAria", { type: typeLabel, date: r.date }))}"` : "";
    const delLabel = type ? ` aria-label="${esc(tr("views1.progress.row.deleteAria", { type: typeLabel, date: r.date }))}"` : "";
    return `<tr><td><b>${St().prettyDate(r.date)}</b></td><td><b>${St().fmtNum(r.value, 1)}</b> ${esc(r.unit)}</td><td class="meas-note">${r.notes ? richText(r.notes) : "—"}</td><td><div class="wk-actions"><button class="mini-btn" data-action="edit-measurement" data-id="${esc(r.id)}"${editLabel}>${ICONS.pencil}</button><button class="mini-btn danger" data-action="delete-measurement" data-id="${esc(r.id)}"${delLabel}>${ICONS.trash}</button></div></td></tr>`;
  }

  function renderProgressTable(analysis) {
    const allRecs = analysis.records.slice().reverse();
    const recent = allRecs.slice(0, 4);
    const rowHTML = (r) => measurementRowHTML(r, analysis.type);
    const typeLabel = measLabel(analysis.type);
    const ignoredNote = ignoredRecordsNote(analysis);
    document.getElementById("progressTable").innerHTML = `<div class="card"><div class="card-title"><h2>${esc(tr("views1.progress.table.title", { type: typeLabel }))}</h2><button class="btn btn-sm btn-ghost" data-action="view-all-measurements" data-type="${esc(analysis.type)}">${ICONS.eye} ${esc(tr("views1.progress.table.viewAll", { count: allRecs.length, n: St().fmtNum(allRecs.length) }))}</button></div><div class="table-wrap"><table class="data-table meas-table"><thead><tr><th>${esc(tr("views1.progress.table.date"))}</th><th>${esc(tr("views1.progress.table.value"))}</th><th>${esc(tr("views1.progress.table.notes"))}</th><th style="width:110px"></th></tr></thead><tbody>${recent.map(rowHTML).join("")}</tbody></table></div>${allRecs.length > 4 ? `<p class="progress-table-note">${esc(tr("views1.progress.table.showing", { count: allRecs.length, shown: St().fmtNum(4), total: St().fmtNum(allRecs.length) }))}</p>` : ""}${ignoredNote}</div>`;
  }

  /** Visible notice for records whose unit does not fit the measurement type. */
  function ignoredRecordsNote(analysis) {
    const ignored = (analysis && Array.isArray(analysis.invalidRecords)) ? analysis.invalidRecords.length : 0;
    if (!ignored) return "";
    const n = St().fmtNum(ignored);
    const records = tr(ignored === 1 ? "views1.progress.readings.one" : "views1.progress.readings.other", { count: ignored, n });
    return `<p class="progress-table-note progress-table-warning" role="note">${esc(tr("views1.progress.table.ignoredUnit", { records, type: measLabel(analysis.type) }))}</p>`;
  }

  function openMeasurementList(type) {
    const recs = Store().measurements.filter((m) => m.type === type).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const typeLabel = measLabel(type);
    openModal(`
      <h2>${esc(tr("views1.progress.modal.title", { type: typeLabel }))}</h2>
      <p class="modal-sub">${esc(tr("views1.progress.modal.sub", { count: recs.length, records: tr("views1.progress.records", { count: recs.length, n: St().fmtNum(recs.length) }) }))}</p>
      <div class="preview-scroll">
        <table class="data-table meas-table">
          <thead><tr><th>${esc(tr("views1.progress.table.date"))}</th><th>${esc(tr("views1.progress.table.value"))}</th><th>${esc(tr("views1.progress.table.notes"))}</th><th style="width:110px"></th></tr></thead>
          <tbody>
            ${recs.map((r) => measurementRowHTML(r, type)).join("")}
          </tbody>
        </table>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" data-close>${esc(tr("views1.progress.modal.close"))}</button></div>`, { wide: true });
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderProgress, openMeasurementList, profileSex
  });
})(window.Focus);
