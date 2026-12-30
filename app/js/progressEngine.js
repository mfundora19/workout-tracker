/* ========================================================================
 * Focus.ProgressEngine — body-measurement analysis (v7: Trend + Projection)
 * ------------------------------------------------------------------------
 * PURE + DETERMINISTIC: same inputs always produce same outputs.
 * - No module-level cache, no singletons, no "last computed" state.
 * - Every intermediate value is derived inside the call, never stored.
 * - "now" is an injected parameter (ISO date or Date).
 *
 * Two separate models, one shared math core:
 *   TREND      = historical direction inside the selected View.
 *                View defines the calendar range (1M/3M/6M/1Y), weekly
 *                buckets for 1M/3M, monthly buckets for 6M/1Y.
  *   PROJECTION = recent-behavior forecast, VIEW-INDEPENDENT.
 *                  90 days back from the latest actual reading, expanded to
 *                  180 days when evidence is thin. Anchored at latest actual:
 *                  Projection(t) = latest.value + slopePerDay*(t-t_latest).
 *   BACKTEST     = walk-forward check: past projections vs the actual next
 *                  reading (MAE/RMSE/bias). Past projections are measured,
 *                  never fed back as inputs.
 *
 * Aggregation (both models):
 *   1. Validate records, normalize units, group by calendar date.
 *   2. Daily median per date (repeated readings on one day = one point).
 *   3. Temporal buckets: median of daily medians per bucket.
 *   4. Empty buckets excluded (never fabricated, never zero-filled).
 *   5. Real elapsed calendar days for x (bucket midpoint), never an index.
 *   6. Bucket weight w = sqrt(min(1, n/D)) with n = distinct dates in the
 *      bucket and D = calendar days of the bucket overlap.
 * ====================================================================== */
(function () {
  "use strict";

  const I = () => (typeof window !== "undefined" && window.Focus && window.Focus.I18n) || null;
  function tr(key, params, fallback) {
    const i = I();
    if (i && typeof i.t === "function") {
      const out = i.t(key, params);
      if (out !== key) return out;
    }
    return fallback != null ? fallback : key;
  }
  function activeLocale() {
    const i = I();
    return i && typeof i.getLocale === "function" ? i.getLocale() : undefined;
  }
  function formatDateIn(iso, opts) {
    const d = new Date(iso + "T12:00:00");
    if (Number.isNaN(d.getTime())) return iso;
    try { return d.toLocaleDateString(activeLocale() || undefined, opts); } catch (e) { return iso; }
  }
  function fixedNumber(value, dp) {
    try {
      return new Intl.NumberFormat(activeLocale() || undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(Number(value));
    } catch (e) { return Number(value).toFixed(dp); }
  }
  function formatCount(value) {
    try {
      return new Intl.NumberFormat(activeLocale() || undefined, { maximumFractionDigits: 0 }).format(Number(value));
    } catch (e) { return String(value); }
  }
  function measurementLabel(type) {
    const i = I();
    if (i && typeof i.measurementTypeLabel === "function") return i.measurementTypeLabel(type);
    return type;
  }

  const DAYS_PER_MONTH = 30.4375;
  const PROJECTION_PRIMARY_DAYS = 90;
  const PROJECTION_MAX_DAYS = 180;
  const TREND_RULES = {
    "1M": { bucket: "week", minBuckets: 3, minSpan: 14 },
    "3M": { bucket: "week", minBuckets: 4, minSpan: 28 },
    "6M": { bucket: "month", minBuckets: 3, minSpan: 60 },
    "1Y": { bucket: "month", minBuckets: 4, minSpan: 90 }
  };

  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  const round = (v, dp = 1) => finite(v) ? Number(v.toFixed(dp)) : null;
  const validDate = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
    const date = new Date(s + "T12:00:00");
    return !Number.isNaN(date.getTime()) && localISO(date) === s;
  };
  const dateMs = (s) => new Date(s + "T12:00:00").getTime();
  const dateLabel = (s, locale) => new Date(s + "T12:00:00").toLocaleDateString(locale || activeLocale(), { month: "long", year: "numeric" });
  const localISO = (date) => date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  const addCalendarMonths = (iso, months) => {
    const base = new Date(iso + "T12:00:00");
    const day = base.getDate();
    base.setDate(1);
    base.setMonth(base.getMonth() + months);
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    base.setDate(Math.min(day, last));
    return localISO(base);
  };
  const addDays = (iso, days) => {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + days);
    return localISO(d);
  };
  const firstOfMonthISO = (iso) => iso.slice(0, 8) + "01";
  const lastOfMonthISO = (iso) => {
    const d = new Date(iso + "T12:00:00");
    return localISO(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
  };
  const endOfMonthISO = (iso) => lastOfMonthISO(iso);
  function nowISOOf(now) {
    if (now instanceof Date && !Number.isNaN(now.getTime())) return localISO(now);
    if (typeof now === "string" && validDate(now)) return now;
    if (typeof now === "string") {
      const parsed = new Date(now);
      if (!Number.isNaN(parsed.getTime())) return localISO(parsed);
    }
    return localISO(new Date());
  }
  function projectionEndISO(nowISO) {
    const year = Number(nowISO.slice(0, 4));
    return (year + 1) + "-01-31";
  }

  function defaultStabilityThreshold(type, unit, mean) {
    const u = String(unit || "").toLowerCase();
    if (type === "Weight") {
      if (u === "kg") return 0.25;
      return 0.5;
    }
    if (type === "Waist") {
      if (u === "in") return 0.2;
      return 0.5;
    }
    if (finite(mean) && Math.abs(mean) > 0) return Math.max(0.005 * Math.abs(mean), 0.05);
    return 0.05;
  }

  function normalizeRecord(record, type, displayUnit) {
    if (!record || record.type !== type || !validDate(record.date)) return null;
    const value = Number(record.value);
    if (!Number.isFinite(value) || value <= 0) return null;
    let normalized = value;
    const S = window.Focus && window.Focus.Stats;
    if (S && displayUnit && record.unit !== displayUnit) {
      normalized = S.convertTo(value, record.unit, displayUnit);
      if (!Number.isFinite(normalized) || normalized <= 0) return null;
    } else if (displayUnit && record.unit !== displayUnit && (!S || typeof S.convertTo !== "function")) {
      return null;
    }
    return { ...record, value: normalized, unit: displayUnit || record.unit };
  }

  function weightedFit(xs, ys, weights) {
    const n = xs.length;
    if (n === 0) return { slopePerDay: 0, intercept: 0, r2: null, r2Raw: null, fitted: [], stdErr: null, nEff: 0, sxx: 0, xMean: 0 };
    if (n === 1) return { slopePerDay: 0, intercept: ys[0], r2: null, r2Raw: null, fitted: [ys[0]], stdErr: null, nEff: 1, sxx: 0, xMean: xs[0] };
    const w = weights && weights.length === n ? weights : xs.map(() => 1);
    const wSum = w.reduce((a, b) => a + b, 0) || 1;
    const wSqSum = w.reduce((a, b) => a + b * b, 0);
    const nEff = wSqSum > 0 ? (wSum * wSum) / wSqSum : 0;
    const xMean = xs.reduce((s, x, i) => s + w[i] * x, 0) / wSum;
    const yMean = ys.reduce((s, y, i) => s + w[i] * y, 0) / wSum;
    let numerator = 0, denominator = 0;
    for (let i = 0; i < n; i++) {
      numerator += w[i] * (xs[i] - xMean) * (ys[i] - yMean);
      denominator += w[i] * (xs[i] - xMean) * (xs[i] - xMean);
    }
    const slopePerDay = denominator ? numerator / denominator : 0;
    const intercept = yMean - slopePerDay * xMean;
    const fitted = xs.map((x) => intercept + slopePerDay * x);
    let totalSq = 0, residualSq = 0;
    for (let i = 0; i < n; i++) {
      totalSq += w[i] * (ys[i] - yMean) * (ys[i] - yMean);
      residualSq += w[i] * (ys[i] - fitted[i]) * (ys[i] - fitted[i]);
    }
    const r2Raw = totalSq > 1e-12 ? 1 - residualSq / totalSq : null;
    const stdErr = n > 2 ? Math.sqrt(residualSq / wSum) : null;
    return { slopePerDay, intercept, r2: r2Raw, r2Raw, fitted, stdErr, nEff, sxx: denominator, xMean };
  }

  function median(vals) {
    if (!vals.length) return null;
    const s = vals.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* ---------------- normalization + temporal aggregation ---------------- */

  /** Group normalized records by date -> daily median. Sorted ascending. */
  function dailyMedians(normalizedAsc) {
    const byDate = new Map();
    normalizedAsc.forEach((r) => {
      if (!byDate.has(r.date)) byDate.set(r.date, []);
      byDate.get(r.date).push(r.value);
    });
    return Array.from(byDate.entries())
      .map(([date, vals]) => ({ date, value: median(vals), n: vals.length }))
      .filter((d) => d.value != null)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function daysBetween(aISO, bISO) {
    return Math.round((dateMs(bISO) - dateMs(aISO)) / 86400000);
  }

  /** Consecutive 7-day windows starting at startISO, clipped to endISO. */
  function weeklyBuckets(dailyAsc, startISO, endISO) {
    const inRange = dailyAsc.filter((d) => d.date >= startISO && d.date <= endISO);
    if (!inRange.length) return [];
    const out = [];
    let wStart = startISO;
    let guard = 0;
    while (wStart <= endISO && guard < 80) {
      let wEnd = addDays(wStart, 6);
      if (wEnd > endISO) wEnd = endISO;
      const D = daysBetween(wStart, wEnd) + 1;
      const pts = inRange.filter((d) => d.date >= wStart && d.date <= wEnd);
      if (pts.length) {
        const c = Math.min(1, pts.length / Math.max(1, D));
        const midISO = addDays(wStart, Math.floor((D - 1) / 2));
        out.push({
          startISO: wStart, endISO: wEnd, midISO,
          value: median(pts.map((p) => p.value)),
          n: pts.length, days: D, coverage: c, weight: Math.sqrt(Math.max(0, c))
        });
      }
      if (wEnd === endISO) break;
      wStart = addDays(wEnd, 1);
      guard++;
    }
    return out;
  }

  /** One bucket per calendar month overlapping [startISO, endISO]. */
  function monthlyBuckets(dailyAsc, startISO, endISO) {
    const inRange = dailyAsc.filter((d) => d.date >= startISO && d.date <= endISO);
    if (!inRange.length) return [];
    const out = [];
    let cursor = firstOfMonthISO(startISO);
    let guard = 0;
    while (cursor <= endISO && guard < 24) {
      const mStart = cursor < startISO ? startISO : cursor;
      const mEndFull = lastOfMonthISO(cursor);
      const mEnd = mEndFull > endISO ? endISO : mEndFull;
      const D = daysBetween(mStart, mEnd) + 1;
      const pts = inRange.filter((d) => d.date >= mStart && d.date <= mEnd);
      if (pts.length && D > 0) {
        const c = Math.min(1, pts.length / Math.max(1, D));
        const midISO = addDays(mStart, Math.floor((D - 1) / 2));
        out.push({
          startISO: mStart, endISO: mEnd, midISO, month: cursor.slice(0, 7),
          value: median(pts.map((p) => p.value)),
          n: pts.length, days: D, coverage: c, weight: Math.sqrt(Math.max(0, c))
        });
      }
      cursor = addCalendarMonths(cursor, 1);
      cursor = firstOfMonthISO(cursor);
      guard++;
    }
    return out;
  }

  function fitBuckets(buckets) {
    if (!buckets.length) return { fit: null, xs: [], ys: [], weights: [] };
    const x0 = dateMs(buckets[0].midISO);
    const xs = buckets.map((b) => (dateMs(b.midISO) - x0) / 86400000);
    const ys = buckets.map((b) => b.value);
    const weights = buckets.map((b) => b.weight);
    return { fit: weightedFit(xs, ys, weights), xs, ys, weights, x0 };
  }

  function stabilityOfBuckets(buckets, fit, thresholdPerDay) {
    try {
      if (buckets.length < 4 || !fit || Math.abs(fit.slopePerDay) <= 1e-12) return 1;
      const sub = buckets.slice(0, -1);
      const r = fitBuckets(sub);
      if (!r.fit || !Number.isFinite(r.fit.slopePerDay)) return 0.6;
      const denom = Math.abs(fit.slopePerDay) + Math.abs(thresholdPerDay || 0);
      if (!(denom > 0)) return 1;
      const rel = Math.abs(r.fit.slopePerDay - fit.slopePerDay) / denom;
      return rel < 0.3 ? 0.9 : rel < 0.7 ? 0.6 : 0.25;
    } catch (e) { return 0.6; }
  }

  function streaks(records, direction) {
    if (records.length < 2) return { current: 0, longest: 0 };
    let current = 0, longest = 0, lastSign = 0;
    const signs = [];
    for (let i = 1; i < records.length; i++) {
      const d = records[i].value - records[i - 1].value;
      const sign = Math.abs(d) < 1e-9 ? 0 : d < 0 ? -1 : 1;
      if (!sign) { signs.push(0); lastSign = 0; current = 0; continue; }
      if (sign === lastSign) current++;
      else current = 1;
      lastSign = sign;
      longest = Math.max(longest, current);
      signs.push(sign);
    }
    const expected = direction === "down" ? -1 : direction === "up" ? 1 : 0;
    if (expected && signs.length && signs[signs.length - 1] !== expected) current = 0;
    return { current, longest };
  }

  function distributionOf(datesSorted) {
    if (datesSorted.length < 3) return { label: "sparse", maxGap: 0 };
    let maxGap = 0;
    for (let i = 1; i < datesSorted.length; i++) {
      const gap = Math.round((dateMs(datesSorted[i]) - dateMs(datesSorted[i - 1])) / 86400000);
      if (gap > maxGap) maxGap = gap;
    }
    const coverage = Math.max(1, Math.round((dateMs(datesSorted[datesSorted.length - 1]) - dateMs(datesSorted[0])) / 86400000));
    if (maxGap > coverage * 0.6) return { label: "uneven", maxGap };
    return { label: "good", maxGap };
  }

  function assessReliability(input) {
    const count = input.count || 0;
    const fitN = input.fitN || count;
    const distinctDays = input.distinctDays != null ? input.distinctDays : count;
    const coverageDays = Math.max(0, input.coverageDays || 0);
    const r2 = input.r2 != null ? input.r2 : null;
    const cv = input.cv != null ? input.cv : null;
    const limitations = [];
    if (count <= 1) limitations.push(tr("domain2.reliability.lim.oneReading", null, "Only one reading: no direction can be estimated yet."));
    if (count === 2) limitations.push(tr("domain2.reliability.lim.twoReadings", null, "Two readings show a numerical difference, not a pattern."));
    if (distinctDays <= 1 && count > 1) limitations.push(tr("domain2.reliability.lim.sameDay", null, "Readings share the same day, so time coverage is zero."));
    if (coverageDays < 7 && count > 1) limitations.push(tr("domain2.reliability.lim.shortCoverage", null, "Readings cover less than a week."));
    if (fitN < 3 && count >= 3) limitations.push(tr("domain2.reliability.lim.fewBuckets", null, "Fewer than 3 buckets fall inside the window."));
    if (r2 != null && r2 < 0.3) limitations.push(tr("domain2.reliability.lim.scatter", null, "Readings scatter widely around the fitted line."));
    if (input.distribution === "uneven") limitations.push(tr("domain2.reliability.lim.uneven", null, "Readings are unevenly distributed over time."));
    if (input.distribution === "clustered") limitations.push(tr("domain2.reliability.lim.clustered", null, "Most readings are clustered on a few days."));
    if (input.maxGapDays != null && input.maxGapDays > 60) limitations.push(tr("domain2.reliability.lim.gap", null, "A gap of 60+ days breaks the pattern."));
    if (input.stability != null && input.stability < 0.3) limitations.push(tr("domain2.reliability.lim.slopeShift", null, "The slope shifts when recent readings change."));
    if (input.windowExpanded) limitations.push(tr("domain2.reliability.lim.windowExpanded", null, "Recent window expanded for more evidence."));
    if (cv != null && cv > 8) limitations.push(tr("domain2.reliability.lim.highVariability", null, "High variability between readings."));
    const countScore = count <= 1 ? 0 : count === 2 ? 0.2 : count <= 4 ? 0.4 : count <= 7 ? 0.65 : 0.85;
    const coverageScore = coverageDays < 7 ? 0.1 : coverageDays < 30 ? 0.4 : coverageDays < 60 ? 0.65 : coverageDays < 90 ? 0.85 : 1;
    const distScore = input.distribution === "good" ? 1 : input.distribution === "uneven" ? 0.5 : input.distribution === "clustered" ? 0.25 : 0.4;
    const fitScore = r2 == null ? 0.35 : r2 <= 0 ? 0.15 : r2 < 0.3 ? 0.3 : r2 < 0.6 ? 0.6 : r2 < 0.8 ? 0.8 : 0.9;
    const stabilityScore = input.stability == null ? 0.6 : input.stability < 0.3 ? 0.35 : input.stability < 0.6 ? 0.6 : 0.9;
    let score = 0.25 * countScore + 0.25 * coverageScore + 0.15 * distScore + 0.2 * fitScore + 0.15 * stabilityScore;
    if (cv != null && cv > 10) score *= 0.85;
    let cap = 1;
    if (count <= 1) cap = Math.min(cap, 0.15);
    else if (count === 2) cap = Math.min(cap, 0.35);
    if (distinctDays <= 1) cap = Math.min(cap, 0.35);
    if (coverageDays < 7) cap = Math.min(cap, 0.4);
    if (fitN < 3) cap = Math.min(cap, 0.44);
    score = Math.min(score, cap);
    score = Math.max(0, Math.min(1, score));
    let level;
    if (count <= 1) level = "insufficient";
    else if (score < 0.25) level = "insufficient";
    else if (score < 0.45) level = "limited";
    else if (score < 0.65) level = "moderate";
    else if (score < 0.82) level = "good";
    else level = "strong";
    if (level === "strong" && !(count >= 8 && distinctDays >= 7 && coverageDays >= 60 && input.distribution === "good")) level = "good";
    if (level === "good" && !(count >= 5 && distinctDays >= 4 && coverageDays >= 28)) level = "moderate";
    return {
      level, score: round(score, 2),
      label: tr("domain2.reliability.level." + level, null, level),
      factors: {
        totalReadings: count, recentReadings: fitN, distinctDays,
        coverageDays: Math.round(coverageDays), temporalDistribution: input.distribution || "sparse",
        variability: cv == null ? "unknown" : cv > 8 ? "high" : cv > 4 ? "moderate" : "low",
        weightedR2: r2
      },
      limitations
    };
  }

  function predictionHalfWidth(fit, horizonDays, xLatestRel) {
    if (!fit || fit.stdErr == null || !(fit.stdErr > 0)) return null;
    if (!(fit.nEff > 2) || !(fit.sxx > 0)) return null;
    const sigma = fit.stdErr;
    const nEff = fit.nEff;
    const dist = Math.pow(xLatestRel + horizonDays - fit.xMean, 2) / fit.sxx;
    const se = sigma * Math.sqrt(1 + 1 / nEff + dist);
    const t = nEff >= 8 ? 1.96 : 2.2;
    return t * se;
  }

  /* ---------------- chart horizon (view display rules) ---------------- */
  const HISTORY_MONTHS = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 };
  function normalizeHorizon(key) {
    const k = String(key || "3M").toUpperCase();
    return HISTORY_MONTHS[k] ? k : "3M";
  }
  function normalizeChartOffset(offset) {
    const m = Math.floor(Number(offset) || 0);
    return m > 0 ? m : 0;
  }
  function historyWindow(nowISO, horizonKey, offset) {
    const key = normalizeHorizon(horizonKey);
    const n = HISTORY_MONTHS[key];
    const now = validDate(nowISO) ? nowISO : nowISOOf(nowISO);
    const m = normalizeChartOffset(offset);
    const first = firstOfMonthISO(now);
    if (m === 0) {
      const startISO = addCalendarMonths(first, -(n - 1));
      const histEndISO = lastOfMonthISO(first);
      return { startISO, histEndISO, horizon: key, offset: 0 };
    }
    // Historical view: N previous months plus the first month of the
    // preceding window. Always N + 1 calendar months, shifted by N per step.
    const currentFirst = addCalendarMonths(first, -(n - 1));
    const startISO = addCalendarMonths(currentFirst, -(m * n));
    const endMonth = addCalendarMonths(currentFirst, -((m - 1) * n));
    const histEndISO = lastOfMonthISO(endMonth);
    return { startISO, histEndISO, horizon: key, offset: m };
  }
  function projectionEndForView(latestISO, nowISO, horizonKey) {
    const key = normalizeHorizon(horizonKey);
    const now = validDate(nowISO) ? nowISO : nowISOOf(nowISO);
    const latest = validDate(latestISO) ? latestISO : now;
    if (key === "1M") return addDays(latest, 14);
    return lastOfMonthISO(addCalendarMonths(firstOfMonthISO(now), 1));
  }
  function chartWindow(nowISO, latestISO, horizonKey, offset) {
    const key = normalizeHorizon(horizonKey);
    const now = validDate(nowISO) ? nowISO : nowISOOf(nowISO);
    const m = normalizeChartOffset(offset);
    if (m > 0) {
      const hist = historyWindow(now, key, m);
      return { startISO: hist.startISO, histEndISO: hist.histEndISO, projEndISO: hist.histEndISO, endISO: hist.histEndISO, horizon: key, offset: m };
    }
    const hist = historyWindow(now, key, 0);
    let projEndISO = projectionEndForView(latestISO, now, key);
    // Month view stays inside its selected calendar month.
    if (key === "1M" && projEndISO > hist.histEndISO) projEndISO = hist.histEndISO;
    const endISO = projEndISO > hist.histEndISO ? projEndISO : hist.histEndISO;
    const startISO = hist.startISO > endISO ? endISO : hist.startISO;
    return { startISO, histEndISO: hist.histEndISO, projEndISO, endISO, horizon: key, offset: 0 };
  }
  function monthWindow(nowISO, horizonKey, offset) {
    const w = chartWindow(nowISO, nowISO, horizonKey, offset);
    return { startISO: w.startISO, endISO: w.endISO, horizon: w.horizon, offset: w.offset };
  }
  /**
   * Chart navigation state for one history offset. Each previous click moves
   * back by N months (1M/3M/6M/1Y). One empty window beyond the data is
   * reachable, then previous stops; next never moves past the current window.
   */
  function chartNavigation(records, nowISO, horizonKey, offset) {
    const key = normalizeHorizon(horizonKey);
    const now = validDate(nowISO) ? nowISO : nowISOOf(nowISO);
    const list = (Array.isArray(records) ? records : []).filter((r) => r && validDate(r.date));
    const hasReadings = (m) => {
      const w = historyWindow(now, key, m);
      // Historical views display N+1 months, but emptiness is judged on the
      // N previous months only; the overlap month belongs to the current view.
      const coreEnd = m > 0
        ? lastOfMonthISO(addCalendarMonths(firstOfMonthISO(w.histEndISO), -1))
        : w.histEndISO;
      return list.some((r) => r.date >= w.startISO && r.date <= coreEnd);
    };
    let maxOffset = 0;
    let guard = 0;
    while (guard < 600) {
      if (!(maxOffset === 0 || hasReadings(maxOffset))) break;
      maxOffset++;
      guard++;
    }
    const current = Math.min(normalizeChartOffset(offset), maxOffset);
    return {
      offset: current,
      maxOffset,
      canPrev: current < maxOffset,
      canNext: current > 0,
      window: historyWindow(now, key, current),
      prevWindow: current < maxOffset ? historyWindow(now, key, current + 1) : null,
      nextWindow: current > 0 ? historyWindow(now, key, current - 1) : null,
      currentWindow: historyWindow(now, key, 0)
    };
  }

  /* ---------------- TREND: view-dependent historical direction ---------------- */

  /**
   * calculateTrend: historical regression inside the selected View only.
   * Input: normalized ascending records (already unit-normalized for one
   * metric), view ("1M"|"3M"|"6M"|"1Y"), nowISO, type/unit for thresholds.
   * Output never borrows readings outside the view range.
   */
  function calculateTrend(args = {}) {
    const normalizedAsc = Array.isArray(args.normalized) ? args.normalized : [];
    const view = normalizeHorizon(args.view);
    const nowISO = validDate(args.nowISO) ? args.nowISO : nowISOOf(args.nowISO);
    const rule = TREND_RULES[view];
    const hist = historyWindow(nowISO, view);
    const dailies = dailyMedians(normalizedAsc).filter((d) => d.date >= hist.startISO && d.date <= hist.histEndISO);
    const distinctDates = dailies.length;
    const spanDays = dailies.length > 1 ? daysBetween(dailies[0].date, dailies[dailies.length - 1].date) : 0;
    const empty = (reason) => ({
      available: false, reason, view, startISO: hist.startISO, endISO: hist.histEndISO,
      bucketKind: rule.bucket, buckets: [], distinctDates, spanDays,
      slopePerDay: null, ratePerMonth: null, direction: "stable",
      intercept: null, fit: null, reliability: null
    });
    if (distinctDates < 3) return empty(distinctDates === 0 ? "no-data-in-view" : "need-more-data");
    const buckets = rule.bucket === "week"
      ? weeklyBuckets(dailies, hist.startISO, hist.histEndISO)
      : monthlyBuckets(dailies, hist.startISO, hist.histEndISO);
    if (buckets.length < rule.minBuckets) return empty("need-more-buckets");
    if (spanDays < rule.minSpan) return empty("short-coverage");
    const r = fitBuckets(buckets);
    if (!r.fit) return empty("no-fit");
    const ratePerMonth = r.fit.slopePerDay * DAYS_PER_MONTH;
    const threshold = args.stabilityThreshold;
    const direction = !Number.isFinite(ratePerMonth) || Math.abs(ratePerMonth) < threshold ? "stable"
      : ratePerMonth < 0 ? "down" : "up";
    const unit = args.unit || "";
    const meanVal = buckets.reduce((s, b) => s + b.value, 0) / buckets.length;
    const variance = buckets.reduce((s, b) => s + (b.value - meanVal) * (b.value - meanVal), 0) / buckets.length;
    const stdDev = Math.sqrt(variance);
    const cv = meanVal ? Math.abs(stdDev / meanVal) * 100 : null;
    const dist = distributionOf(dailies.map((d) => d.date));
    const sameDay = 1;
    const distribution = dailies.length < 3 ? "sparse" : dist.label;
    void sameDay;
    const stability = stabilityOfBuckets(buckets, r.fit, threshold / DAYS_PER_MONTH);
    let maxGap = 0;
    for (let i = 1; i < dailies.length; i++) maxGap = Math.max(maxGap, daysBetween(dailies[i - 1].date, dailies[i].date));
    const reliability = assessReliability({
      count: distinctDates, fitN: buckets.length, distinctDays: distinctDates,
      coverageDays: spanDays, r2: r.fit.r2, cv, distribution, stability, maxGapDays: maxGap
    });
    return {
      available: true, reason: null, view, startISO: hist.startISO, endISO: hist.histEndISO,
      bucketKind: rule.bucket, buckets, distinctDates, spanDays,
      slopePerDay: r.fit.slopePerDay, ratePerMonth, direction,
      intercept: r.fit.intercept, fit: r.fit, x0: r.x0,
      reliability, unit
    };
  }

  /* ---------------- PROJECTION: view-independent recent forecast ---------------- */

  /**
   * calculateProjection: recent 90d window ending at the latest actual,
   * expanded to 180d when evidence is thin (<4 dates, <3 weekly buckets
   * or <28d span). Weekly buckets + weighted regression, anchored later at
   * the latest actual reading by the caller.
   */
  function calculateProjection(args = {}) {
    const normalizedAsc = Array.isArray(args.normalized) ? args.normalized : [];
    if (!normalizedAsc.length) {
      return { available: false, reason: "no-readings", windowDays: PROJECTION_PRIMARY_DAYS, expanded: false, buckets: [], distinctDates: 0, spanDays: 0, slopePerDay: null, ratePerMonth: null, fit: null, reliability: null };
    }
    const latest = normalizedAsc[normalizedAsc.length - 1];
    const dailiesAll = dailyMedians(normalizedAsc);
    const threshold = args.stabilityThreshold;
    const meanAll = dailiesAll.reduce((s, d) => s + d.value, 0) / Math.max(1, dailiesAll.length);
    const varianceAll = dailiesAll.reduce((s, d) => s + (d.value - meanAll) * (d.value - meanAll), 0) / Math.max(1, dailiesAll.length);
    const cvAll = meanAll ? Math.abs(Math.sqrt(varianceAll) / meanAll) * 100 : null;
    for (const windowDays of [PROJECTION_PRIMARY_DAYS, PROJECTION_MAX_DAYS]) {
      const startISO = addDays(latest.date, -(windowDays - 1));
      const dailies = dailiesAll.filter((d) => d.date >= startISO && d.date <= latest.date);
      const distinctDates = dailies.length;
      const spanDays = dailies.length > 1 ? daysBetween(dailies[0].date, dailies[dailies.length - 1].date) : 0;
      if (distinctDates < 4) {
        if (windowDays === PROJECTION_MAX_DAYS) {
          return { available: false, reason: "need-more-readings", windowDays, expanded: true, startISO, buckets: [], distinctDates, spanDays, slopePerDay: null, ratePerMonth: null, fit: null, reliability: null, latest };
        }
        continue;
      }
      const buckets = weeklyBuckets(dailies, startISO, latest.date);
      if (buckets.length < 3 || spanDays < 28) {
        if (windowDays === PROJECTION_MAX_DAYS) {
          return { available: false, reason: buckets.length < 3 ? "need-more-buckets" : "short-coverage", windowDays, expanded: true, startISO, buckets, distinctDates, spanDays, slopePerDay: null, ratePerMonth: null, fit: null, reliability: null, latest };
        }
        continue;
      }
      const r = fitBuckets(buckets);
      const ratePerMonth = r.fit.slopePerDay * DAYS_PER_MONTH;
      const dist = distributionOf(dailies.map((d) => d.date));
      const stability = stabilityOfBuckets(buckets, r.fit, (threshold || 0) / DAYS_PER_MONTH);
      let maxGap = 0;
      for (let i = 1; i < dailies.length; i++) maxGap = Math.max(maxGap, daysBetween(dailies[i - 1].date, dailies[i].date));
      const reliability = assessReliability({
        count: distinctDates, fitN: buckets.length, distinctDays: distinctDates,
        coverageDays: spanDays, r2: r.fit.r2, cv: cvAll, distribution: dist.label,
        stability, maxGapDays: maxGap, windowExpanded: windowDays > PROJECTION_PRIMARY_DAYS
      });
      return {
        available: true, reason: null, windowDays, expanded: windowDays > PROJECTION_PRIMARY_DAYS,
        startISO, buckets, distinctDates, spanDays,
        slopePerDay: r.fit.slopePerDay, ratePerMonth, fit: r.fit, x0: r.x0,
        reliability, latest
      };
    }
    return { available: false, reason: "need-more-readings", windowDays: PROJECTION_MAX_DAYS, expanded: true, buckets: [], distinctDates: 0, spanDays: 0, slopePerDay: null, ratePerMonth: null, fit: null, reliability: null };
  }

  function backtestMetric(records, type, opts = {}) {
    const recs = (Array.isArray(records) ? records : []).filter((r) => r && r.type === type && validDate(r.date));
    if (recs.length < 4) return null;
    const unit = opts.unit || recs.slice().sort((a, b) => a.date.localeCompare(b.date)).at(-1).unit;
    const norm = recs.map((r) => normalizeRecord(r, type, unit)).filter(Boolean)
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.id || "").localeCompare(String(b.id || "")));
    if (norm.length < 4) return null;
    const threshold = defaultStabilityThreshold(type, unit, null);
    const errs = [];
    const details = [];
    for (let i = 2; i < norm.length - 1; i++) {
      const hist = norm.slice(0, i + 1);
      const next = norm[i + 1];
      // Walk-forward: projection uses only history up to the cutoff.
      const proj = calculateProjection({ normalized: hist, stabilityThreshold: threshold });
      if (!proj.available) continue;
      const horizon = daysBetween(hist[hist.length - 1].date, next.date);
      if (horizon < 0) continue;
      const predicted = hist[hist.length - 1].value + proj.slopePerDay * horizon;
      const err = predicted - next.value;
      errs.push(err);
      details.push({ cutoff: hist[hist.length - 1].date, predicted: round(predicted, 2), actual: round(next.value, 2), error: round(err, 2) });
    }
    if (!errs.length) return null;
    const mae = errs.reduce((s, e) => s + Math.abs(e), 0) / errs.length;
    const rmse = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length);
    const bias = errs.reduce((s, e) => s + e, 0) / errs.length;
    return { metric: type, unit, n: norm.length, folds: errs.length, mae: round(mae, 2), rmse: round(rmse, 2), bias: round(bias, 2), details };
  }

  function emptyAnalysis(type, displayUnit) {
    return {
      type, unit: displayUnit || null, count: 0, view: "3M", first: null, latest: null,
      invalidRecords: [],
      change: null, pctChange: null, average: null, recentAverage: null, recentCount: 0,
      recentWindowStart: null, highest: null, lowest: null, recentLowest: null, recentHighest: null,
      lastChange: null, lastChangeDate: null, recordsPerMonth: null, spanDays: 0, spanMonths: 0,
      trend: "stable", ratePerMonth: null, projectionRate: null, r2: null, rateBasis: 0,
      stabilityThreshold: null, consistency: null, streaks: { current: 0, longest: 0 },
      directionChanges: 0, monthComparison: { currentMonth: null, current: null, previousMonth: null, previous: null, change: null },
      trendLine: [], projectionLine: [], weeklyProjection: [],
      projections: { oneMonth: null, threeMonths: null, sixMonths: null, endOfMonth: null, endOfYear: null, endOfNextJanuary: null, points: [] },
      projection: { available: false, reason: "no-readings" }, reliability: null, projectionReliability: null,
      projectionEnd: null, now: null, goalETA: null, insights: { past: [], present: [], future: [] },
      recommendation: null, backtest: null, trendDetail: null, projectionDetail: null
    };
  }

  function analyzeMetric(records, type, opts = {}) {
    const raw = (Array.isArray(records) ? records : []).filter((r) => r && r.type === type && validDate(r.date));
    const sortedRaw = raw.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.id || "").localeCompare(String(b.id || "")));
    const displayUnit = opts.unit || (sortedRaw.length ? sortedRaw.at(-1).unit : null);
    const normalized = raw.map((r) => normalizeRecord(r, type, displayUnit)).filter(Boolean)
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.id || "").localeCompare(String(b.id || "")));
    // Records whose unit cannot be converted to the display unit (legacy or
    // imported data) stay out of the maths but are reported, never silent.
    const invalidRecords = sortedRaw.filter((r) => !normalizeRecord(r, type, displayUnit));
    const count = normalized.length;
    if (!count) return { ...emptyAnalysis(type, displayUnit), invalidRecords };
    const view = normalizeHorizon(opts.view || opts.horizon || "3M");
    const nowISO = nowISOOf(opts.now);

    const values = normalized.map((r) => r.value);
    const first = normalized[0], latest = normalized[count - 1];
    const minVal = Math.min(...values), maxVal = Math.max(...values);
    const lowest = normalized.find((r) => r.value === minVal);
    const highest = normalized.find((r) => r.value === maxVal);
    const change = latest.value - first.value;
    const pctChange = first.value ? change / Math.abs(first.value) * 100 : null;
    const spanDays = Math.max(0, daysBetween(first.date, latest.date));
    const spanMonths = spanDays / DAYS_PER_MONTH;
    const mean = values.reduce((a, b) => a + b, 0) / count;
    const variance = values.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / count;
    const stdDev = Math.sqrt(variance);
    const recordsPerMonth = spanMonths > 0 ? count / spanMonths : null;
    const unit = displayUnit || latest.unit || "";
    const precision = 1;
    const stabilityThreshold = Number.isFinite(opts.stabilityThreshold) && opts.stabilityThreshold > 0
      ? opts.stabilityThreshold : defaultStabilityThreshold(type, unit, mean);

    // ---- TREND (view-dependent) + PROJECTION (view-independent) ----
    const trend = calculateTrend({ normalized, view, nowISO, type, unit, stabilityThreshold });
    const proj = calculateProjection({ normalized, type, unit, stabilityThreshold });
    const trendRate = trend.available ? trend.ratePerMonth : null;
    const projRate = proj.available ? proj.ratePerMonth : null;
    const projSlope = proj.available ? proj.slopePerDay : 0;
    const trendDirection = trend.available ? trend.direction : "stable";
    const topReliability = trend.reliability
      || assessReliability({ count, fitN: 0, distinctDays: new Set(normalized.map((r) => r.date)).size, coverageDays: spanDays, r2: null, cv: mean ? Math.abs(stdDev / mean) * 100 : null, distribution: "sparse" });

    // Trend line: fitted values for in-view records only; never into the future.
    let trendLine = [];
    if (trend.available) {
      trendLine = normalized.map((r) => {
        if (r.date < trend.startISO || r.date > trend.endISO) return { date: r.date, actual: r.value, trend: null };
        const x = (dateMs(r.date) - trend.x0) / 86400000;
        return { date: r.date, actual: r.value, trend: round(trend.intercept + trend.slopePerDay * x, precision) };
      });
    } else {
      trendLine = normalized.map((r) => ({ date: r.date, actual: r.value, trend: null }));
    }

    // Projection: anchored at the latest actual; weekly band + intervals.
    const projectionEnd = projectionEndISO(nowISO);
    const startISO = latest.date > nowISO ? latest.date : nowISO;
    const valueAt = (iso) => latest.value + projSlope * daysBetween(latest.date, iso);
    const intervalAt = (iso) => {
      if (!proj.available) return { lower: null, upper: null };
      const horizon = daysBetween(latest.date, iso);
      if (horizon < 0) return { lower: null, upper: null };
      const xLatestRel = (dateMs(latest.date) - proj.x0) / 86400000;
      const half = predictionHalfWidth(proj.fit, horizon, xLatestRel);
      if (half == null) return { lower: null, upper: null };
      return { lower: round(valueAt(iso) - half, precision), upper: round(valueAt(iso) + half, precision) };
    };
    const projectionAvailable = proj.available && proj.reliability != null
      ? proj.reliability.level !== "insufficient" : proj.available;
    const gated = proj.available && projectionAvailable;
    const project = (iso) => gated ? round(valueAt(iso), precision) : null;
    const nowYear = Number(nowISO.slice(0, 4));
    const milestones = { endOfMonth: endOfMonthISO(nowISO), endOfYear: nowYear + "-12-31", endOfNextJanuary: projectionEnd };
    const plusMonths = (n) => addCalendarMonths(latest.date, n);
    const projections = {
      oneMonth: gated ? round(latest.value + projRate * 1, precision) : null,
      threeMonths: gated ? round(latest.value + projRate * 3, precision) : null,
      sixMonths: gated ? round(latest.value + projRate * 6, precision) : null,
      endOfMonth: project(milestones.endOfMonth),
      endOfMonthDate: milestones.endOfMonth,
      endOfYear: project(milestones.endOfYear),
      endOfYearDate: milestones.endOfYear,
      endOfNextJanuary: project(milestones.endOfNextJanuary),
      endOfNextJanuaryDate: milestones.endOfNextJanuary,
      points: []
    };
    if (gated) {
      for (const months of [1, 3, 6]) {
        const date = plusMonths(months);
        const iv = intervalAt(date);
        projections.points.push({ date, value: round(latest.value + projRate * months, precision), months, lower: iv.lower, upper: iv.upper });
      }
    }
    const weeklyPoints = [];
    if (gated && startISO <= projectionEnd) {
      let cursor = startISO;
      let guard = 0;
      while (cursor <= projectionEnd && guard < 80) {
        const value = round(valueAt(cursor), precision);
        const iv = intervalAt(cursor);
        weeklyPoints.push({ date: cursor, value, lower: iv.lower, upper: iv.upper });
        if (cursor === projectionEnd) break;
        const next = addDays(cursor, 7);
        cursor = next > projectionEnd ? projectionEnd : next;
        guard++;
      }
    }
    const nextMonthDate = addCalendarMonths(firstOfMonthISO(nowISO), 1);
    const nextMonthEnd = lastOfMonthISO(nextMonthDate);
    const distinctDaysAll = new Set(normalized.map((r) => r.date)).size;
    const fitCoverageAll = count > 1 ? daysBetween(first.date, latest.date) : 0;
    const projection = {
      available: gated,
      reason: gated ? null : count < 3 ? "need-more-readings" : distinctDaysAll < 2 ? "same-day-only" : fitCoverageAll < 7 ? "short-coverage" : "unavailable",
      ratePerMonth: gated ? round(projRate, 2) : null,
      slopePerDay: gated ? proj.slopePerDay : null,
      windowDays: proj.windowDays || null,
      expanded: !!proj.expanded,
      reliability: proj.reliability || null,
      nextMonth: gated ? { date: nextMonthEnd, value: round(valueAt(nextMonthEnd), precision), ...intervalAt(nextMonthEnd) } : null,
      intervalGrowsWithHorizon: true
    };

    const goal = opts.goal == null || opts.goal === "" ? NaN : Number(opts.goal);
    let goalETA = null;
    const projRel = proj.reliability ? proj.reliability.level : null;
    const etaReliable = projRel === "moderate" || projRel === "good" || projRel === "strong";
    if (Number.isFinite(goal) && gated && etaReliable && projRate && (goal - latest.value) * projRate > 0) {
      const months = (goal - latest.value) / projRate;
      if (months >= 0 && months < 600) {
        const dateISO = addCalendarMonths(latest.date, Math.round(months));
        goalETA = { months: round(months, 1), date: dateISO, label: formatDateIn(dateISO, { month: "long", year: "numeric" }) };
      }
    }

    const projectionLine = weeklyPoints.length
      ? [{ date: latest.date, value: round(latest.value, precision) }, ...weeklyPoints.filter((p) => p.date > latest.date).map((p) => ({ date: p.date, value: p.value, lower: p.lower, upper: p.upper }))]
      : [];

    const trendDailies = trend.available ? dailyMedians(normalized.filter((r) => r.date >= trend.startISO && r.date <= trend.endISO)) : [];
    const recentAverage = trendDailies.length
      ? trendDailies.reduce((s, d) => s + d.value, 0) / trendDailies.length
      : mean;
    const recentValues = trendDailies.length ? trendDailies.map((d) => d.value) : values;
    const recentMin = Math.min(...recentValues), recentMax = Math.max(...recentValues);

    const streak = streaks(normalized, trendDirection);
    let directionChanges = 0, priorDirection = 0;
    for (let i = 1; i < normalized.length; i++) {
      const delta = normalized[i].value - normalized[i - 1].value;
      const dir = Math.abs(delta) < 1e-9 ? 0 : delta < 0 ? -1 : 1;
      if (dir && priorDirection && dir !== priorDirection) directionChanges++;
      if (dir) priorDirection = dir;
    }
    const latestMonth = latest.date.slice(0, 7);
    const partsYM = latestMonth.split("-").map(Number);
    const previousMonthDate = new Date(partsYM[0], partsYM[1] - 2, 1, 12);
    const previousMonth = previousMonthDate.getFullYear() + "-" + String(previousMonthDate.getMonth() + 1).padStart(2, "0");
    const lastInMonth = (month) => normalized.filter((r) => r.date.slice(0, 7) === month).at(-1) || null;
    const currentMonthValue = lastInMonth(latestMonth);
    const previousMonthValue = lastInMonth(previousMonth);
    const monthComparison = {
      currentMonth: latestMonth,
      current: currentMonthValue ? currentMonthValue.value : null,
      previousMonth,
      previous: previousMonthValue ? previousMonthValue.value : null,
      change: currentMonthValue && previousMonthValue ? round(currentMonthValue.value - previousMonthValue.value, precision) : null
    };
    const insights = { past: [], present: [], future: [] };
    const unitLabel = unit ? " " + unit : "";
    const typeLower = measurementLabel(type).toLowerCase();
    const show = (v) => finite(v) ? round(v, precision).toLocaleString(activeLocale() || undefined, { maximumFractionDigits: precision }) : "—";
    const showSigned = (v) => finite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + show(Math.abs(v)) : "—";
    if (count >= 2) {
      const verbKey = change < 0 ? "down" : change > 0 ? "up" : "flat";
      const verb = tr("domain2.progress.verb." + verbKey, null, change < 0 ? "decreased" : change > 0 ? "increased" : "stayed level");
      const pctPart = pctChange == null ? "" : tr("domain2.progress.parentheticalPct", { value: showSigned(pctChange) }, ` (${showSigned(pctChange)}%)`);
      insights.past.push(tr("domain2.progress.past.change", {
        type: typeLower, verb, change: show(Math.abs(change)), unit: unitLabel,
        date: dateLabel(first.date), pct: pctPart
      }));
      insights.past.push(tr("domain2.progress.past.average", {
        type: typeLower, mean: show(mean), unit: unitLabel, low: show(lowest.value),
        date: formatDateIn(lowest.date, { month: "long", day: "numeric" })
      }));
    } else {
      insights.past.push(tr("domain2.progress.past.first", {
        type: typeLower, value: show(first.value), unit: unitLabel,
        date: formatDateIn(first.date, { month: "long", day: "numeric", year: "numeric" })
      }));
    }
    if (count >= 2 && trendRate != null && trend.available) {
      insights.present.push(tr("domain2.progress.present.trend", {
        type: typeLower,
        direction: tr("domain2.progress.direction." + trendDirection, null, trendDirection),
        rate: showSigned(trendRate), unit: unitLabel, buckets: trend.buckets.length, view
      }));
      insights.present.push(tr("domain2.progress.present.viewAverage", {
        recent: show(recentAverage), unit: unitLabel, view, mean: show(mean)
      }));
      const directionPart = directionChanges
        ? tr("domain2.progress.present.directionPart", { count: directionChanges }, ` with ${directionChanges} direction change${directionChanges === 1 ? "" : "s"}`)
        : "";
      insights.present.push(tr("domain2.progress.present.tracking", {
        perMonth: show(recordsPerMonth), months: show(spanMonths), variation: show(stdDev), unit: unitLabel, directionPart
      }));
      if (monthComparison.change != null) {
        const dirKey = monthComparison.change < 0 ? "down" : monthComparison.change > 0 ? "up" : "same";
        insights.present.push(tr("domain2.progress.present.month", {
          change: show(Math.abs(monthComparison.change)), unit: unitLabel,
          dir: tr("domain2.progress.monthDir." + dirKey, null, monthComparison.change < 0 ? "lower" : monthComparison.change > 0 ? "higher" : "unchanged")
        }));
      }
      if (streak.current >= 2) {
        const trendKey = trendDirection === "down" ? "down" : trendDirection === "up" ? "up" : "same";
        insights.present.push(tr("domain2.progress.present.streak", {
          count: formatCount(streak.current),
          dir: tr("domain2.progress.trendDir." + trendKey, null, trendDirection === "down" ? "down" : trendDirection === "up" ? "up" : "in the same direction")
        }));
      }
      const previous = normalized[count - 2];
      insights.present.push(tr("domain2.progress.present.lastChange", {
        change: showSigned(latest.value - previous.value), unit: unitLabel,
        date: formatDateIn(previous.date, { month: "long", day: "numeric" })
      }));
    } else if (count >= 2) {
      insights.present.push(tr("domain2.progress.present.notEnoughView", { view }));
    } else if (count === 1) insights.present.push(tr("domain2.progress.present.single"));
    if (gated) {
      const eoy = formatDateIn(milestones.endOfYear, { month: "long", day: "numeric", year: "numeric" });
      const eoj = formatDateIn(milestones.endOfNextJanuary, { month: "long", day: "numeric", year: "numeric" });
      insights.future.push(tr("domain2.progress.future.rate", {
        rate: (projRate > 0 ? "+" : "") + show(projRate), unit: unitLabel,
        endOfYear: show(projections.endOfYear), eoy,
        endOfNextJanuary: show(projections.endOfNextJanuary), eoj
      }));
      insights.future.push(tr("domain2.progress.future.pace", {
        one: show(projections.oneMonth), three: show(projections.threeMonths), six: show(projections.sixMonths), unit: unitLabel
      }));
      if (goalETA) insights.future.push(tr("domain2.progress.future.goal", { goal: show(goal), unit: unitLabel, date: goalETA.label }));
      if (Math.abs(projRate) < stabilityThreshold) insights.future.push(tr("domain2.progress.future.stable"));
    } else if (count === 2) insights.future.push(tr("domain2.progress.future.twoReadings"));
    else insights.future.push(tr("domain2.progress.future.moreReadings"));
    let recommendation = null;
    if (count >= 3 && trendDirection === "stable") recommendation = tr("domain2.progress.reco.stable");
    else if (count >= 3 && trendDirection !== "stable") recommendation = tr("domain2.progress.reco.moving");

    // Walk-forward check of PAST projections against actuals, recomputed from
    // the same full history on every call (no stored forecasts, no look-ahead).
    const backtest = backtestMetric(normalized, type, { unit });

    return {
      type, unit, count, view, records: normalized,
      invalidRecords,
      first, latest,
      change: round(change, precision), pctChange: round(pctChange, 1),
      average: round(mean, precision),
      recentAverage: round(recentAverage, precision),
      recentCount: trend.available ? trend.distinctDates : 0,
      recentWindowStart: trend.available ? trend.startISO : null,
      highest: { value: maxVal, date: highest.date }, lowest: { value: minVal, date: lowest.date },
      recentLowest: { value: round(recentMin, precision) }, recentHighest: { value: round(recentMax, precision) },
      lastChange: count >= 2 ? round(latest.value - normalized[count - 2].value, precision) : null,
      lastChangeDate: count >= 2 ? normalized[count - 2].date : null,
      recordsPerMonth: round(recordsPerMonth, 1), spanDays: round(spanDays, 0), spanMonths: round(spanMonths, 1),
      trend: trendDirection,
      trendAvailable: !!trend.available,
      trendReason: trend.reason,
      trendBuckets: trend.buckets.length,
      trendSpanDays: trend.spanDays,
      ratePerMonth: trendRate == null ? null : round(trendRate, 2),
      projectionRate: projRate == null ? null : round(projRate, 2),
      r2: trend.fit ? round(trend.fit.r2, 2) : null,
      projectionR2: proj.fit ? round(proj.fit.r2, 2) : null,
      rateBasis: trend.available ? trend.buckets.length : 0,
      stabilityThreshold: round(stabilityThreshold, 2),
      consistency: { standardDeviation: round(stdDev, precision), coefficientOfVariation: mean ? round(stdDev / Math.abs(mean) * 100, 1) : null },
      streaks: streak,
      directionChanges,
      monthComparison,
      trendLine,
      projectionLine,
      weeklyProjection: weeklyPoints,
      projections,
      projection, reliability: trend.reliability || topReliability, projectionReliability: proj.reliability || null,
      backtest,
      projectionEnd, now: nowISO,
      goalETA,
      insights,
      recommendation,
      trendDetail: trend.available ? { view: trend.view, bucketKind: trend.bucketKind, buckets: trend.buckets, slopePerDay: trend.slopePerDay, ratePerMonth: trend.ratePerMonth, reliability: trend.reliability } : null,
      projectionDetail: proj.available ? { windowDays: proj.windowDays, expanded: proj.expanded, buckets: proj.buckets, slopePerDay: proj.slopePerDay, ratePerMonth: proj.ratePerMonth, reliability: proj.reliability } : null
    };
  }

  /** Latest record of a type whose unit converts to the base unit. Records
   *  with incompatible units (legacy, imported) are skipped so they never
   *  suppress composition metrics when older valid readings exist. */
  function latestValidRecord(measurements, type, convert) {
    const list = (Array.isArray(measurements) ? measurements : [])
      .filter((r) => r && r.type === type && validDate(r.date))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.id || "").localeCompare(String(a.id || "")));
    for (const r of list) {
      const v = convert(r);
      if (v != null) return { record: r, value: v };
    }
    return { record: null, value: null };
  }

  function analyzeComposition(records, profile = {}) {
    const S = window.Focus && window.Focus.Stats;
    if (!S) return { bmi: null, bodyFat: null, leanMass: null, fatMass: null, waistHeightRatio: null, interpretation: tr("domain2.progress.comp.unavailable", null, "Composition estimates are unavailable.") };
    const measurements = Array.isArray(records) ? records : [];
    const massInfo = latestValidRecord(measurements, "Weight", (r) => S.toKg(r.value, r.unit));
    const waistInfo = latestValidRecord(measurements, "Waist", (r) => S.toCm(r.value, r.unit));
    const mass = massInfo.record;
    const waist = waistInfo.record;
    const heightCm = profile.height != null ? S.toCm(profile.height, profile.heightUnit || "cm") : (() => { const r = latestValidRecord(measurements, "Height", (x) => S.toCm(x.value, x.unit)).record; return r ? S.toCm(r.value, r.unit) : null; })();
    const neckCm = profile.neck != null ? S.toCm(profile.neck, profile.neckUnit || "cm") : (() => { const r = latestValidRecord(measurements, "Neck", (x) => S.toCm(x.value, x.unit)).record; return r ? S.toCm(r.value, r.unit) : null; })();
    const waistCm = waistInfo.value;
    const hipsInfo = latestValidRecord(measurements, "Hips", (r) => S.toCm(r.value, r.unit));
    const hips = hipsInfo.record;
    const hipsCm = hipsInfo.value;
    const weightKg = massInfo.value;
    const bmi = S.calcBMI(heightCm, weightKg);
    const bmiCategory = bmi == null ? null : S.bmiCategory(bmi);
    const waistToHeightRatio = waistCm != null && heightCm != null && heightCm > 0 ? waistCm / heightCm : null;
    const sex = profile.sex === "female" ? "female" : "male";
    // U.S. Navy body fat needs height + neck + waist (+ hips for women); it
    // never uses weight, so it stays available without a Weight reading.
    const bodyFat = heightCm != null && neckCm != null && waistCm != null && (sex !== "female" || hipsCm != null)
      ? S.calcNavyBodyFat(sex, heightCm, neckCm, waistCm, sex === "female" ? hipsCm : null) : null;
    const bodyFatCategory = bodyFat == null ? null : S.bodyCompClass(sex, bmi, bodyFat);
    const missing = {
      height: heightCm == null,
      weight: weightKg == null,
      neck: neckCm == null,
      waist: waistCm == null,
      hips: sex === "female" && hipsCm == null
    };
    const leanMass = bodyFat != null && weightKg != null ? weightKg * (1 - bodyFat / 100) : null;
    const fatMass = bodyFat != null && weightKg != null ? weightKg * bodyFat / 100 : null;
    const waistHeightRatio = waistToHeightRatio;
    const displayMassUnit = mass ? mass.unit : "kg";
    const displayMass = (kg) => kg == null ? null : S.convertTo(kg, "kg", displayMassUnit);
    const parts = [];
    if (bmi != null) parts.push(tr("domain2.progress.comp.bmiPart", { value: fixedNumber(bmi, 1), label: bmiCategory.label }, `BMI ${bmi.toFixed(1)} (${bmiCategory.label})`));
    if (bodyFat != null && bodyFatCategory) parts.push(tr("domain2.progress.comp.bodyFatPart", { value: fixedNumber(bodyFat, 1), label: bodyFatCategory.label }, `estimated body fat ${bodyFat.toFixed(1)}% (${bodyFatCategory.label})`));
    // Guidance lists only the inputs that are genuinely missing.
    const missingItems = (types) => types.map((k) => measurementLabel(k).toLocaleLowerCase(activeLocale() || undefined)).join(" + ");
    const bmiNeeds = [];
    if (missing.height) bmiNeeds.push("Height");
    if (missing.weight) bmiNeeds.push("Weight");
    const bfNeeds = [];
    if (missing.height) bfNeeds.push("Height");
    if (missing.neck) bfNeeds.push("Neck");
    if (missing.waist) bfNeeds.push("Waist");
    if (missing.hips) bfNeeds.push("Hips");
    const guidance = [];
    if (bmiNeeds.length) guidance.push(tr("domain2.progress.comp.needBmi", { items: missingItems(bmiNeeds) }, `For BMI, add ${missingItems(bmiNeeds)}.`));
    if (bfNeeds.length) guidance.push(tr("domain2.progress.comp.needBf", { items: missingItems(bfNeeds) }, `For estimated body fat, add ${missingItems(bfNeeds)}.`));
    const interpretation = parts.length
      ? tr("domain2.progress.comp.interpretation", { parts: parts.join(tr("domain2.progress.comp.and", null, " and ")) }, `Your ${parts.join(" and ")}. These are estimates, not a diagnosis.`)
      : guidance.join(" ") || tr("domain2.progress.comp.empty", null, "Add a weight and height for BMI; add neck and waist (plus hips for women) for body-fat estimates.");
    return {
      bmi: bmi == null ? null : round(bmi, 1), bmiCategory,
      bodyFat: bodyFat == null ? null : round(bodyFat, 1), bodyFatCategory,
      leanMass: displayMass(leanMass) == null ? null : round(displayMass(leanMass), 1),
      fatMass: displayMass(fatMass) == null ? null : round(displayMass(fatMass), 1),
      massUnit: displayMassUnit,
      waistHeightRatio: waistHeightRatio == null ? null : round(waistHeightRatio, 2),
      sex, missing,
      heightCm, weightKg, latestWeight: mass || null, latestWaist: waist || null, interpretation
    };
  }

  function analyze(records, profile = {}, options = {}) {
    return computeProgress({ measurements: records, profile, now: options.now, options });
  }

  function computeProgress(args = {}) {
    const combined = Array.isArray(args.measurements)
      ? args.measurements
      : [...(Array.isArray(args.weightMeasurements) ? args.weightMeasurements : []),
         ...(Array.isArray(args.waistMeasurements) ? args.waistMeasurements : [])];
    const profile = args.profile || {};
    const options = args.options || {};
    const now = args.now != null ? args.now : options.now;
    const view = options.view || options.horizon || "3M";
    const history = combined;
    const weightGoal = options.goalWeight != null && options.goalWeightUnit && options.weightUnit && options.goalWeightUnit !== options.weightUnit
      ? (window.Focus && window.Focus.Stats ? window.Focus.Stats.convertTo(options.goalWeight, options.goalWeightUnit, options.weightUnit) : null)
      : options.goalWeight;
    const weight = analyzeMetric(history, "Weight", { ...options, view, unit: options.weightUnit, goal: weightGoal });
    const waist = analyzeMetric(history, "Waist", { ...options, view, unit: "cm", goal: options.goalWaist });
    return { weight, waist, composition: analyzeComposition(history, profile) };
  }

  /**
   * Daily projection points from the day after `analysis.latest` through
   * `projEndISO`. Anchored at the latest actual with the PROJECTION rate
   * (view-independent); the View only clips how far it is displayed.
   */
  function projectionDaily(analysis, projEndISO) {
    if (!analysis || !analysis.latest || analysis.projection == null || !analysis.projection.available) return [];
    if (!validDate(projEndISO) || projEndISO <= analysis.latest.date) return [];
    const rate = analysis.projection.ratePerMonth != null ? analysis.projection.ratePerMonth
      : (analysis.projectionRate != null ? analysis.projectionRate : analysis.ratePerMonth);
    const slopePerDay = Number(rate) / DAYS_PER_MONTH;
    if (!Number.isFinite(slopePerDay)) return [];
    const band = new Map((analysis.weeklyProjection || []).map((p) => [p.date, p]));
    const anchors = [analysis.latest.date, ...(analysis.weeklyProjection || []).map((p) => p.date)].sort();
    const halfAt = (iso) => {
      if (band.has(iso)) {
        const p = band.get(iso);
        if (p.lower != null && p.upper != null) return (p.upper - p.lower) / 2;
      }
      let lo = null, hi = null;
      for (const d of anchors) { if (d <= iso) lo = d; if (d >= iso && hi == null) hi = d; }
      const halfOf = (d) => {
        const p = band.get(d);
        return p && p.lower != null && p.upper != null ? (p.upper - p.lower) / 2 : null;
      };
      const hLo = lo ? halfOf(lo) : null, hHi = hi ? halfOf(hi) : null;
      if (hLo != null && hHi != null && lo !== hi) {
        const t = (dateMs(iso) - dateMs(lo)) / Math.max(1, dateMs(hi) - dateMs(lo));
        return hLo + (hHi - hLo) * t;
      }
      return hLo != null ? hLo : hHi;
    };
    const out = [];
    let cursor = addDays(analysis.latest.date, 1);
    let guard = 0;
    while (cursor <= projEndISO && guard < 400) {
      const horizon = (dateMs(cursor) - dateMs(analysis.latest.date)) / 86400000;
      const value = round(analysis.latest.value + slopePerDay * horizon, 1);
      const half = halfAt(cursor);
      out.push({ date: cursor, value, lower: half != null ? round(value - half, 1) : null, upper: half != null ? round(value + half, 1) : null });
      if (cursor === projEndISO) break;
      const next = addDays(cursor, 1);
      cursor = next > projEndISO ? projEndISO : next;
      guard++;
    }
    return out;
  }

  window.Focus = window.Focus || {};
  window.Focus.ProgressEngine = {
    analyze, analyzeMetric, analyzeComposition, computeProgress,
    calculateTrend, calculateProjection,
    dailyMedians, weeklyBuckets, monthlyBuckets,
    assessReliability, backtestMetric, monthWindow, chartWindow, historyWindow, chartNavigation,
    projectionEndForView, projectionDaily, normalizeHorizon, predictionHalfWidth,
    defaultStabilityThreshold, weightedFit,
    DAYS_PER_MONTH, TREND_RULES, PROJECTION_PRIMARY_DAYS, PROJECTION_MAX_DAYS
  };
})();
