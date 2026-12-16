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

    document.getElementById("progressHead").innerHTML = `
      <div class="chip-row" role="tablist" aria-label="Measurement type">
        ${types.map((t) => `<button class="chip ${state.progType === t ? "is-active" : ""}" role="tab" aria-selected="${state.progType === t}" data-action="prog-type" data-type="${esc(t)}">${esc(t)}</button>`).join("")}
        ${types.length === 0 ? '<span style="color:var(--text-faint);font-size:13px">No measurements yet</span>' : ""}
      </div>
      <button class="btn btn-primary" data-action="add-measurement">${ICONS.plus} Add measurement</button>`;

    renderProgressComposition(engine.composition);
    if (!state.progType) {
      document.getElementById("progressChartCard").innerHTML = "";
      document.getElementById("progressStatsCard").innerHTML = "";
      document.getElementById("progressTable").innerHTML = `
        <div class="empty-state card">
          <div class="es-icon">${ICONS.scale}</div>
          <h3>Track your body measurements</h3>
          <p>Add weight, waist, or other measurements to begin your journey.</p>
          <button class="btn btn-primary" data-action="add-measurement">${ICONS.plus} Add first measurement</button>
        </div>`;
      return;
    }

    const analysis = state.progType === "Weight" ? engine.weight : state.progType === "Waist" ? engine.waist : Focus.ProgressEngine.analyzeMetric(all, state.progType, { view: horizon, now: St().todayISO() });
    const statsCard = document.getElementById("progressStatsCard");
    renderProgressChart(analysis);
    if (!analysis.count) {
      statsCard.innerHTML = `<div class="card"><div class="chart-empty">No ${esc(state.progType.toLowerCase())} records yet. Add a measurement to start tracking.</div></div>`;
      document.getElementById("progressTable").innerHTML = "";
      return;
    }

    const unit = analysis.unit || "";
    const typeName = state.progType;
    const typeLower = state.progType.toLowerCase();
    const fmt = (v, dp = 1) => v == null ? "—" : `${St().fmtNum(v, dp)}${unit ? " " + esc(unit) : ""}`;
    const signed = (v, dp = 1) => `${v > 0 ? "+" : ""}${fmt(v, dp)}`;
    const pctTxt = analysis.pctChange == null ? "" : ` (${analysis.pctChange > 0 ? "+" : ""}${St().fmtNum(analysis.pctChange, 1)}%)`;
    const hasHistory = analysis.count > 1;

    // One concise sentence: start → current → total change. No metric repetition.
    const headline = hasHistory
      ? (analysis.change === 0
        ? `You started at <b>${fmt(analysis.first.value)}</b> and are currently at <b>${fmt(analysis.latest.value)}</b> — no net change so far.`
        : `You started at <b>${fmt(analysis.first.value)}</b> and are currently at <b>${fmt(analysis.latest.value)}</b> — a total change of <b>${signed(analysis.change)}${pctTxt}</b>.`)
      : `Your first ${esc(typeLower)} reading is <b>${fmt(analysis.first.value)}</b> from ${esc(St().prettyDate(analysis.first.date))}.`;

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
      detailRows.push(["Average", fmt(analysis.average)]);
      if (analysis.lastChange != null) detailRows.push(["Last change", `${signed(analysis.lastChange)} · ${esc(St().shortDate(analysis.lastChangeDate))} · previous reading`]);
      if (analysis.reliability) detailRows.push(["Trend reliability (" + esc(analysis.view || horizon) + ")", `${esc(analysis.reliability.level)} (${St().fmtNum((analysis.reliability.score ?? 0) * 100, 0)}%)`]);
      if (analysis.projectionReliability && analysis.projectionReliability.level !== (analysis.reliability && analysis.reliability.level)) detailRows.push(["Projection reliability", `${esc(analysis.projectionReliability.level)} (${St().fmtNum((analysis.projectionReliability.score ?? 0) * 100, 0)}%)`]);
      if (analysis.r2 != null) detailRows.push(["Trend fit", `${St().fmtNum(Math.max(0, analysis.r2) * 100, 0)}% of view variation explained`]);
      if (analysis.backtest && analysis.backtest.folds > 0) detailRows.push(["Past projection accuracy", `±${fmt(analysis.backtest.mae)} avg error · ${analysis.backtest.folds} check${analysis.backtest.folds === 1 ? "" : "s"} vs past readings`]);
      if (analysis.recordsPerMonth != null) detailRows.push(["Logging pace", `≈${St().fmtNum(analysis.recordsPerMonth, 1)} readings/month`]);
      if (analysis.projection && analysis.projection.nextMonth) detailRows.push(["Next-month estimate", `≈${fmt(analysis.projection.nextMonth.value)} by ${esc(St().prettyDate(analysis.projection.nextMonth.date))} · estimate`]);
      else if (analysis.projections.endOfYear != null) detailRows.push(["Year end", `${fmt(analysis.projections.endOfYear)} · Jan 31 ${fmt(analysis.projections.endOfNextJanuary)}`]);
    }

    const rangeHTML = hasHistory ? `
        <div class="jh-side">
          <div class="jh-row"><span>Lowest</span><b>${fmt(analysis.lowest.value)}</b><em>${esc(St().shortDate(analysis.lowest.date))}</em></div>
          <div class="jh-row"><span>Highest</span><b>${fmt(analysis.highest.value)}</b><em>${esc(St().shortDate(analysis.highest.date))}</em></div>
          <div class="jh-row"><span>Total change</span><b>${signed(analysis.change)}${pctTxt}</b></div>
        </div>` : `
        <div class="jh-side"><div class="jh-note">Range and change appear with a second reading.</div></div>`;

    statsCard.innerHTML = `
      <div class="progress-story">
      <div class="card progress-journey">
        <div class="card-title"><h3>Your ${esc(typeName)} Journey</h3><span class="sub">${analysis.count} reading${analysis.count === 1 ? "" : "s"} · ${esc(St().prettyDate(analysis.first.date))} → ${esc(St().prettyDate(analysis.latest.date))}</span></div>
        <p class="progress-narrative">${headline}</p>
        <div class="journey-hero">
          <div class="jh-current"><span>Current</span><b>${St().fmtNum(analysis.latest.value, 1)}${unit ? ` <small>${esc(unit)}</small>` : ""}</b><em>${esc(St().prettyDate(analysis.latest.date))}</em></div>
          ${rangeHTML}
        </div>
        ${detailRows.length ? `<details class="progress-more"><summary>Details</summary><dl>${detailRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl></details>` : ""}
      </div>
      <div class="card progress-insights">
        <div class="card-title"><h3>Insights</h3><span class="sub">${insights.length} finding${insights.length === 1 ? "" : "s"} · from your readings</span></div>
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
    const relLabel = { insufficient: "Insufficient", limited: "Limited", moderate: "Moderate", good: "Good", strong: "Strong" }[rel.level] || rel.level;
    const relDetail = (rel.limitations && rel.limitations.length ? rel.limitations[0] + " " : "") +
      (rel.factors ? `${rel.factors.totalReadings} readings · ${rel.factors.distinctDays} days · ${rel.factors.coverageDays} days covered` : "");
    const fitNote = rel.level === "insufficient"
      ? `Not enough information yet — ${relDetail} Add more readings spread over time to establish a trend.`
      : rel.level === "limited"
        ? `Preliminary direction only — ${relDetail} Treat the pace as tentative until more readings fill in the pattern.`
        : rel.level === "moderate"
          ? `A useful pattern is emerging — ${relDetail}.` + (r2 != null && r2 < 0.6 ? " Readings fluctuate around the trend line, so the pace may shift as you log more." : "")
          : `Readings follow the trend line ${rel.level === "strong" ? "closely" : "fairly closely"} — ${relDetail}.`;

    const trendCls = a.trend === "down" ? "is-down" : a.trend === "up" ? "is-up" : "is-steady";
    const spanTxt = a.spanMonths != null && a.spanMonths >= 1
      ? `over ${num(a.spanMonths, a.spanMonths < 2 ? 1 : 0)} months` : null;

    // 1) Trend — view-dependent. Answers: direction + pace inside this View.
    // Reliability shown is the Trend (view) reliability, not the Projection.
    if (!hasHistory) {
      cards.push({
        key: "baseline", title: "Baseline",
        main: `Your first ${esc(typeLower)} reading is ${b(fmt(a.first.value))} — log one more to reveal a trend.`,
        details: [{
          heading: "What this means",
          rows: [
            ["Recorded", `${b(fmt(a.first.value))} · ${esc(St().prettyDate(a.first.date))}`],
            ["Next step", "Add a second reading; pace and projections unlock then."]
          ]
        }]
      });
    } else if (a.trend === "stable" || a.ratePerMonth == null || !a.trendAvailable) {
      const why = a.trendAvailable ? "" : (a.trendReason === "no-data-in-view" ? ` No ${esc(a.view || "")} readings in this period — widen the view.` : " Not enough spread readings in this view yet.");
      cards.push({
        key: "trend", title: "Trend (" + esc(a.view || "view") + ")",
        main: `${esc(typeName)} is holding ${hl("steady")} in this view.${why}`,
        details: [{
          heading: "Supporting evidence",
          rows: [
            ["Readings analysed", `${b(esc(String(fitN)))}${a.recentWindowStart ? ` · since ${esc(St().shortDate(a.recentWindowStart))}` : ""}`],
            ["Recent average", b(fmt(a.recentAverage))],
            ["All-time average", b(fmt(a.average))],
            ...(a.consistency && a.consistency.standardDeviation != null ? [["Typical variation", `±${num(a.consistency.standardDeviation)} ${u}`]] : []),
            ["Reliability", `<b>${esc(relLabel)}</b> · ${esc(fitNote)}`]
          ]
        }]
      });
    } else {
      const dir = a.trend === "down" ? "downward" : "upward";
      const pace = `${a.ratePerMonth > 0 ? "+" : ""}${num(a.ratePerMonth, 2)} ${u}/month`;
      cards.push({
        key: "trend", title: "Trend (" + esc(a.view || "view") + ")",
        main: `${esc(typeName)} is trending ${hl(`<span class="ins-trend ${trendCls}">${dir}</span>`)} at ${b(esc(pace))} in this view.` ,
        details: [{
          heading: "Supporting evidence",
          rows: [
            ["Analysis window", `${b(esc(String(fitN)))} readings${a.recentWindowStart ? ` since ${esc(St().shortDate(a.recentWindowStart))}` : ""}`],
            ["Estimated pace", b(esc(pace))],
            ["Recent average", b(fmt(a.recentAverage))],
            ["All-time average", b(fmt(a.average))],
            ...(r2 != null ? [["Trend fit", `${b(num(Math.max(0, r2) * 100, 0) + "%")} <span class="ins-muted">— how closely the trend follows your readings; lower means more fluctuation.</span>`]] : []),
            ...(a.consistency && a.consistency.standardDeviation != null ? [["Typical variation", `±${num(a.consistency.standardDeviation)} ${u}`]] : []),
            ["Reliability", `<b>${esc(relLabel)}</b> · ${esc(fitNote)}`],
            ...(a.rateBasis != null && a.rateBasis < a.count ? [["Note", "Older readings set the context; the pace comes from your most recent window."]] : [])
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
        if (disagrees) {
          main = `Lately ${hl("steady or turning")} while the longer history points ${overallDir === "down" ? "down" : "up"} — recent readings average ${b(fmt(a.recentAverage))} vs ${b(fmt(a.average))} all-time.`;
        } else if (stableReadings && a.trend === "stable") {
          main = `Recent readings look ${hl("stable")} around ${b(fmt(a.recentAverage))}${cv != null ? ` <span class="ins-muted">· varies ≈${num(cv, 1)}%</span>` : ""}.`;
        } else if (divergent) {
          main = `Recent readings average ${b(fmt(a.recentAverage))} — ${b((diff > 0 ? "+" : "") + num(diff) + (u ? " " + esc(unit) : ""))} ${diff > 0 ? "above" : "below"} your all-time average of ${b(fmt(a.average))}.`;
        } else {
          main = `${b(esc(String(streak)))} consecutive readings moving ${a.trend === "down" ? "down" : "up"} — latest change ${b(ctx.signed(a.lastChange))}.`;
        }
        const rows = [
          ["Recent average", b(fmt(a.recentAverage))],
          ["All-time average", b(fmt(a.average))],
          ["Difference", `${b((diff > 0 ? "+" : "") + num(diff) + (u ? " " + esc(unit) : ""))} (${b((diffPct > 0 ? "+" : "") + num(diffPct, 1) + "%")})`],
        ];
        if (a.lastChange != null) rows.push(["Latest change", `${b(ctx.signed(a.lastChange))} · ${esc(St().shortDate(a.lastChangeDate))}`]);
        if (a.consistency && a.consistency.standardDeviation != null) rows.push(["Typical variation", `±${num(a.consistency.standardDeviation)} ${u}${cv != null ? ` · ≈${num(cv, 1)}% of average` : ""}`]);
        if (a.recordsPerMonth != null) rows.push(["Logging pace", `≈${num(a.recordsPerMonth, 1)} readings/month`]);
        if (streak) rows.push(["Streak", `${b(esc(String(streak)))} in a row ${a.trend === "down" ? "down" : a.trend === "up" ? "up" : "same direction"}`]);
        cards.push({ key: "recent", title: "Recent", main, details: [{ heading: "Recent vs history", rows }] });
      }
    }

    // 3) Monthly comparison — only for distinct calendar months with both values.
    const mc = a.monthComparison;
    if (mc && mc.change != null && mc.currentMonth !== mc.previousMonth && mc.change !== 0 && mc.current != null && mc.previous != null) {
      const dirWord = mc.change < 0 ? "lower" : "higher";
      cards.push({
        key: "monthly", title: "This month",
        main: `${esc(insMonthLabel(mc.currentMonth))} sits ${b(Math.abs(mc.change) != null ? num(Math.abs(mc.change)) + (u ? " " + esc(unit) : "") : "—")} ${hl(dirWord)} than last month.`,
        details: [{
          heading: "Month over month",
          rows: [
            [esc(insMonthLabel(mc.currentMonth)), b(fmt(mc.current))],
            [esc(insMonthLabel(mc.previousMonth)), b(fmt(mc.previous))],
            ["Change", b(ctx.signed(mc.change))]
          ]
        }]
      });
    }

    // 4) Outlook — always from the independent recent Projection rate.
    // Changing the View never changes these numbers, only the chart horizon.
    const p = a.projections || {};
    const projRate = a.projectionRate != null ? a.projectionRate : a.ratePerMonth;
    if (targetGoal != null && a.goalETA) {
      const rows = [
        ["Goal", b(fmt(targetGoal))],
        ["Estimated arrival", b(esc(a.goalETA.label))],
        ["Pace behind it", projRate != null ? `${b((projRate > 0 ? "+" : "") + num(projRate, 2) + (u ? " " + esc(unit) : "") + "/mo")}` : "—"],
      ];
      if (p.threeMonths != null) rows.push(["At 3 months", fmt(p.threeMonths)]);
      if (p.endOfYear != null) rows.push(["Year end", fmt(p.endOfYear)]);
      rows.push(["Note", "Estimated from your current pace — it moves as new readings arrive."]);
      cards.push({
        key: "outlook", title: "Outlook",
        main: `At this pace, around ${b(fmt(targetGoal))} by ${b(esc(a.goalETA.label))}.`,
        details: [{ heading: "Forecast detail", rows }]
      });
    } else if (p.threeMonths != null) {
      const rows = [
        ["In 1 month", p.oneMonth != null ? `≈${b(fmt(p.oneMonth))}` : "—"],
        ["In 3 months", `≈${b(fmt(p.threeMonths))}`],
        ["In 6 months", p.sixMonths != null ? `≈${b(fmt(p.sixMonths))}` : "—"],
      ];
      if (p.endOfYear != null) rows.push(["Year end", fmt(p.endOfYear)]);
      rows.push(["Note", "Projection, not a promise — based on the current pattern."]);
      cards.push({
        key: "outlook", title: "Outlook",
        main: `Estimated ${b("≈" + fmt(p.threeMonths))} in 3 months at the current pace.`,
        details: [{ heading: "Forecast detail", rows }]
      });
    }

    return cards;
  }

  function insMonthLabel(ym) {
    const d = new Date(ym + "-01T12:00:00");
    return Number.isNaN(d.getTime()) ? ym : d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }

  function insightCardHTML(card) {
    const rowsHTML = (rows) => rows.map(([k, v]) => `<div class="ins-row"><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    const groupsHTML = card.details.map((g) => `<div class="ins-group"><p class="ins-group-h">${esc(g.heading)}</p><dl class="ins-dl">${rowsHTML(g.rows)}</dl></div>`).join("");
    return `<article class="ins-card" data-insight="${esc(card.key)}">
      <div class="ins-head"><h4>${esc(card.title)}</h4></div>
      <p class="ins-main">${card.main}</p>
      <details class="ins-details"><summary>View details</summary><div class="ins-detail-body">${groupsHTML}</div></details>
    </article>`;
  }

  function renderProgressChart(analysis) {
    const card = document.getElementById("progressChartCard");
    const horizon = (Focus.UI.state.progHorizon || "3M").toUpperCase();
    const nowISO = St().todayISO();
    const PE = Focus.ProgressEngine;
    const latestISO = analysis.latest ? analysis.latest.date : nowISO;
    // Centralized view range: history + view-specific future (14d for 1M,
    // one extra calendar month otherwise). Trend math is untouched: this
    // only clips how far the forecast is DISPLAYED.
    let win = PE.chartWindow
      ? PE.chartWindow(nowISO, latestISO, horizon)
      : { startISO: nowISO.slice(0, 8) + "01", histEndISO: nowISO, projEndISO: nowISO, endISO: nowISO, horizon };
    const title = `${esc(analysis.type)} over time`;
    const horizonOpts = [["1M", "Month"], ["3M", "3 Months"], ["6M", "6 Months"], ["1Y", "1 Year"]];
    card.innerHTML = `<div class="card"><div class="card-title"><h3>${title}</h3><span class="sub">${analysis.count} readings${analysis.count > 1 ? " · trend + projection" : ""}</span></div><div class="chart-wrap prog-chart-wrap"><div id="progChart"></div></div><div class="prog-bottom-row"><div class="progress-chart-legend" aria-label="Chart legend"><span><i class="actual"></i>Reading</span>${analysis.count > 1 ? '<span><i class="fit"></i>Trend</span><span><i class="forecast"></i>Projection</span>' : ""}</div><label class="prog-horizon">View <select id="progHorizon" aria-label="Chart history and projection horizon">${horizonOpts.map(([v, l]) => `<option value="${v}"${horizon === v ? " selected" : ""}>${l}</option>`).join("")}</select></label></div><p class="prog-window-note" id="progWindowNote"></p></div>`;
    const sel = document.getElementById("progHorizon");
    if (sel) sel.addEventListener("change", () => { Focus.UI.state.progHorizon = sel.value; renderProgress(); });
    const plot = document.getElementById("progChart");
    const note = document.getElementById("progWindowNote");
    if (!analysis.count) { plot.innerHTML = `<div class="chart-empty">Add a ${esc(analysis.type.toLowerCase())} reading to start your trend.</div>`; return; }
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
    if (horizon === "1M" && !records.some((r) => r.date >= firstOf(nowISO)) && analysis.records.length) {
      const prevStart = addMonths(firstOf(nowISO), -1);
      if (prevStart < win.startISO) win = { ...win, startISO: prevStart };
      records = analysis.records.filter((r) => r.date >= win.startISO && r.date <= win.histEndISO);
    }
    // View-specific future: 14 days past latest (1M) or next-month end.
    // Daily samples from the engine slope — smooth and correctly scaled —
    // never fake readings, never stored.
    const projEnd = win.projEndISO;
    let futureProjections = [];
    if (PE.projectionDaily && analysis.projection && analysis.projection.available && projEnd > analysis.latest.date) {
      futureProjections = PE.projectionDaily(analysis, projEnd).filter((p) => p.date >= win.startISO && p.date <= win.endISO);
    } else {
      futureProjections = (analysis.projectionLine || []).filter((p) => p.date >= win.startISO && p.date <= win.endISO && p.date > analysis.latest.date && p.date <= projEnd);
    }
    const trendByDate = new Map((analysis.trendLine || []).map((point) => [point.date, point.trend]));
    const points = [
      ...records.map((record) => ({ date: record.date, actual: record.value, trend: trendByDate.get(record.date) ?? null, projection: null, lower: null, upper: null })),
      ...futureProjections.map((point) => ({ date: point.date, actual: null, trend: null, projection: point.value, lower: point.lower ?? null, upper: point.upper ?? null }))
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.actual == null ? 1 : -1));
    if (!points.some((point) => point.actual != null)) {
      plot.innerHTML = `<div class="chart-empty">No ${esc(analysis.type.toLowerCase())} readings in this period. Add a measurement or choose a wider view.</div>`;
      if (note) note.textContent = "";
      return;
    }
    const totalMonths = Math.max(1, Math.round(((new Date(win.endISO + "T12:00:00") - new Date(win.startISO + "T12:00:00")) / 86400000) / 30.4375) + 1);
    const hasTrend = analysis.count > 1 && analysis.trendLine && analysis.trendLine.some((p) => p.trend != null);
    const projAvailable = analysis.projection && analysis.projection.available && futureProjections.length > 0;
    const chartLabels = points.map((point) => St().prettyDate(point.date));
    const series = [
      { name: "Reading", values: points.map((point) => point.actual), color: "var(--accent)", points: true, width: 3.5, pointR: 4 },
      ...(hasTrend ? [
        { name: "Trend", values: points.map((point) => point.trend), color: "var(--success)", opacity: 0.35 },
        ...(projAvailable ? [{ name: "Projection", values: points.map((point) => point.projection), color: "var(--warn)", opacity: 0.3 }] : [])
      ] : [])
    ];
    // X axis: real calendar positions (fractional months). Month view gets
    // weekly labeled divisions; 3M gets monthly labels + weekly minor grid;
    // 6M/1Y keep readable monthly labels with subtle minor divisions.
    const monthName = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { month: "short" });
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
    const currentX = monthIdx(nowISO);
    C().lineChart(plot, chartLabels, series, {
      height: 235, area: false, fillId: "progress-" + analysis.type.replace(/\W/g, ""),
      xValues: points.map((point) => monthIdx(point.date)), xDomain: [0, xMax], xTicks, xMinorTicks: xMinor, xTickGrid: horizon !== "1M",
      valueFmt: (v) => v == null ? "—" : St().fmtNum(v, 1) + (analysis.unit ? " " + esc(analysis.unit) : ""),
      tipFmt: (i, label, sers, cols, fmt) => sers.map((ss, ssI) => {
        const vv = ss.values[i];
        if (vv == null) return "";
        const tag = ss.name === "Projection" ? " (estimate)" : "";
        return `<div class="row"><span class="sw" style="background:${cols[ssI]}"></span>${ss.name}${tag}: <strong>${fmt(vv)}</strong></div>`;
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
        const W = 640, pl = 44, pr = 10;
        const xAt = (xv) => pl + ((xv - 0) / Math.max(1e-9, xMax - 0)) * (W - pl - pr);
        const lx = xAt(Math.min(Math.max(monthIdx(analysis.latest.date), 0), xMax));
        const rx = xAt(xMax);
        const mk = (t, at) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); return e; };
        svg.insertBefore(mk("rect", { x: lx, y: 14, width: Math.max(0, rx - lx), height: 195, fill: "var(--warn)", opacity: 0.04, class: "prog-future-shade" }), svg.firstChild);
        svg.appendChild(mk("line", { x1: lx, y1: 14, x2: lx, y2: 209, stroke: "var(--warn)", "stroke-width": 1.2, "stroke-dasharray": "4 3", opacity: 0.8, class: "prog-divider" }));
        const label = mk("text", { x: Math.min(lx + 5, rx - 52), y: 26, "font-size": 10, fill: "var(--warn)", class: "prog-divider-label" });
        label.textContent = "Projection";
        svg.appendChild(label);
      }
    } catch (e) { /* decoration only */ }
    if (note) {
      const fmtD = (iso) => St().shortDate(iso);
      const rel = analysis.reliability;
      const relTxt = rel ? ` · ${rel.level} reliability` : "";
      const futTxt = horizon === "1M"
        ? `projection 14 days to ${fmtD(projEnd)}`
        : `extra month shows projection to ${fmtD(projEnd)}`;
      note.textContent = `${fmtD(win.startISO)} → ${fmtD(win.histEndISO)} · ${futTxt}${relTxt}. Values after ${fmtD(analysis.latest.date)} are estimates, not readings.`;
      if (analysis.count === 1) note.textContent = `One reading so far — no trend or projection yet. ${fmtD(win.startISO)} → ${fmtD(win.histEndISO)}.`;
      else if (analysis.count === 2 || !analysis.projection.available) note.textContent = `Two readings show a numerical difference only — no projection yet. ${fmtD(win.startISO)} → ${fmtD(win.histEndISO)}.`;
    }
  }

  function renderProgressComposition(composition) {
    const el = document.getElementById("progressCompCard");
    if (!el) return;
    if (composition.bmi == null && composition.bodyFat == null) {
      el.innerHTML = `<div class="card data-card comp-card"><div class="card-title"><h3>Body composition</h3><span class="sub">Estimates from your profile and measurements</span></div><p class="chart-empty">${esc(composition.interpretation)}</p></div>`;
      return;
    }
    const meter = (value, max, color) => `<div class="composition-meter" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}"><span style="width:${Math.max(0, Math.min(100, value / max * 100))}%;background:${color}"></span></div>`;
    const bmi = composition.bmi == null ? `<div class="comp-tile comp-missing"><b>BMI</b><p>Height and weight are needed.</p></div>` : `<div class="comp-tile composition-metric"><div class="comp-val"><b>${St().fmtNum(composition.bmi, 1)}</b><span>BMI <button type="button" class="info-btn" data-comp-info="bmi" aria-label="About BMI ranges">${ICONS.info}</button></span></div><div class="bmi-cat ${esc(composition.bmiCategory.cls)}">${esc(composition.bmiCategory.label)}</div>${meter(composition.bmi, 40, "var(--accent)")}</div>`;
    const bf = composition.bodyFat == null ? `<div class="comp-tile comp-missing"><b>Estimated body fat</b><p>Add Neck + Waist${profileSex() === "female" ? " + Hips" : ""} measurements/profile values.</p></div>` : `<div class="comp-tile composition-metric"><div class="comp-val"><b>${St().fmtNum(composition.bodyFat, 1)}%</b><span>U.S. Navy estimate <button type="button" class="info-btn" data-comp-info="bf" aria-label="About body-fat ranges">${ICONS.info}</button></span></div><div class="bmi-cat ${esc(composition.bodyFatCategory.cls)}">${esc(composition.bodyFatCategory.label)}</div>${meter(composition.bodyFat, 50, "var(--success)")}</div>`;
    const massInfo = (key, label, value) => `<div class="stat-mini"><div class="l">${label} <button type="button" class="info-btn" data-comp-info="${key}" aria-label="About ${label.toLowerCase()} ranges">${ICONS.info}</button></div><div class="v">${St().fmtNum(value, 1)} <small>${esc(composition.massUnit)}</small></div></div>`;
    const mass = composition.leanMass == null ? "" : `${massInfo("lean", "Lean mass", composition.leanMass)}${massInfo("fat", "Fat mass", composition.fatMass)}`;
    const waistRatio = composition.waistHeightRatio == null ? "" : `<div class="stat-mini"><div class="l">Waist / height <button type="button" class="info-btn" data-comp-info="waist" aria-label="About waist-to-height ranges">${ICONS.info}</button></div><div class="v">${St().fmtNum(composition.waistHeightRatio, 2)} <small>${composition.waistHeightRatio < 0.5 ? "below 0.5" : "0.5 or higher"}</small></div></div>`;
    el.innerHTML = `<div class="card data-card comp-card"><div class="card-title"><h3>Body composition</h3><span class="sub">Latest valid measurements · estimates only</span></div><div class="comp-grid">${bmi}${bf}</div><div class="composition-extras">${mass}${waistRatio}</div><p class="comp-note">${esc(composition.interpretation)}</p></div>`;
    bindCompInfoButtons(el, () => ({ sex: profileSex(), bmi: composition.bmi, composition }));
  }

  function profileSex() { return Store().settings.sex === "female" ? "female" : "male"; }


  /** One record row, shared by the Progress table and the "all records" modal.
   *  `type` adds the edit/delete aria-labels used in the in-page table. */
  function measurementRowHTML(r, type) {
    const editLabel = type ? ` aria-label="Edit ${esc(type)} from ${esc(r.date)}"` : "";
    const delLabel = type ? ` aria-label="Delete ${esc(type)} from ${esc(r.date)}"` : "";
    return `<tr><td><b>${St().prettyDate(r.date)}</b></td><td><b>${St().fmtNum(r.value, 1)}</b> ${esc(r.unit)}</td><td class="meas-note">${r.notes ? richText(r.notes) : "—"}</td><td><div class="wk-actions"><button class="mini-btn" data-action="edit-measurement" data-id="${esc(r.id)}"${editLabel}>${ICONS.pencil}</button><button class="mini-btn danger" data-action="delete-measurement" data-id="${esc(r.id)}"${delLabel}>${ICONS.trash}</button></div></td></tr>`;
  }

  function renderProgressTable(analysis) {
    const allRecs = analysis.records.slice().reverse();
    const recent = allRecs.slice(0, 4);
    const rowHTML = (r) => measurementRowHTML(r, analysis.type);
    document.getElementById("progressTable").innerHTML = `<div class="card"><div class="card-title"><h3>${esc(analysis.type)} records</h3><button class="btn btn-sm btn-ghost" data-action="view-all-measurements" data-type="${esc(analysis.type)}">${ICONS.eye} View all (${allRecs.length})</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Value</th><th>Notes</th><th style="width:110px"></th></tr></thead><tbody>${recent.map(rowHTML).join("")}</tbody></table></div>${allRecs.length > 4 ? `<p class="progress-table-note">Showing 4 of ${allRecs.length} readings. “View all” opens the full history.</p>` : ""}</div>`;
  }

  function openMeasurementList(type) {
    const recs = Store().measurements.filter((m) => m.type === type).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    openModal(`
      <h2>All ${esc(type)} records</h2>
      <p class="modal-sub">${recs.length} record${recs.length === 1 ? "" : "s"} · newest first</p>
      <div class="preview-scroll">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Value</th><th>Notes</th><th style="width:110px"></th></tr></thead>
          <tbody>
            ${recs.map((r) => measurementRowHTML(r)).join("")}
          </tbody>
        </table>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" data-close>Close</button></div>`, { wide: true });
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    renderProgress, openMeasurementList, profileSex
  });
})(window.Focus);
