/* =========================================================================
 * Focus.PdfTheme — centralized print visual identity for the annual report.
 * ========================================================================= */
(function () {
  "use strict";

  const COLORS = {
    paper: "#FFFFFF",
    ink: "#172033",
    inkSoft: "#334155",
    muted: "#64748B",
    faint: "#94A3B8",
    accent: "#4F46E5",
    accentDark: "#3730A3",
    accentSoft: "#EEF2FF",
    accent2: "#0D9488",
    accent2Soft: "#CCFBF1",
    positive: "#15803D",
    positiveSoft: "#DCFCE7",
    negative: "#B91C1C",
    negativeSoft: "#FEE2E2",
    warning: "#B45309",
    warningSoft: "#FEF3C7",
    info: "#0369A1",
    infoSoft: "#E0F2FE",
    neutral: "#64748B",
    neutralSoft: "#F1F5F9",
    border: "#E2E8F0",
    borderStrong: "#CBD5E1",
    grid: "#E2E8F0",
    surface: "#F8FAFC",
    surface2: "#F1F5F9",
    dark: "#0F172A",
    coverMuted: "#CBD5E1",
    white: "#FFFFFF"
  };

  const PAGE = {
    width: 595.28,
    height: 841.89,
    margins: [46, 66, 46, 58],
    headerMargin: [46, 26, 46, 0],
    footerMargin: [46, 22, 46, 0],
    contentWidth: 503.28
  };

  const TYPE = {
    font: "Roboto",
    coverBrand: 9,
    coverTitle: 34,
    coverSubtitle: 13,
    coverBody: 10,
    sectionTitle: 18,
    sectionNumber: 10,
    sectionSubtitle: 9,
    subsection: 11.5,
    body: 9.5,
    bodySmall: 8.5,
    note: 7.8,
    kpiValue: 18,
    kpiLabel: 7.5,
    kpiUnit: 8,
    tableHeader: 8,
    tableBody: 8.5,
    chartTitle: 10,
    chartSubtitle: 8,
    chartLabel: 7.5,
    caption: 8,
    footer: 7.5,
    header: 7.5
  };

  const SPACE = {
    xs: 4,
    sm: 6,
    md: 8,
    lg: 12,
    xl: 16,
    xxl: 24,
    section: 18
  };

  const CHART = {
    colors: [COLORS.accent, COLORS.accent2, COLORS.positive, COLORS.warning, COLORS.info, "#7C3AED", COLORS.muted],
    grid: COLORS.grid,
    axis: COLORS.muted,
    ink: COLORS.ink,
    muted: COLORS.muted,
    surface: COLORS.surface,
    accent: COLORS.accent,
    accent2: COLORS.accent2,
    heat: ["#F1F5F9", "#E0E7FF", "#C7D2FE", "#A5B4FC", "#818CF8", "#4F46E5"]
  };

  const TONE_COLORS = {
    positive: COLORS.positive,
    negative: COLORS.negative,
    warn: COLORS.warning,
    warning: COLORS.warning,
    info: COLORS.info,
    accent: COLORS.accent,
    accent2: COLORS.accent2,
    neutral: COLORS.muted
  };

  function toneColor(tone) {
    return TONE_COLORS[tone] || COLORS.muted;
  }

  window.Focus = window.Focus || {};
  window.Focus.PdfTheme = {
    COLORS,
    PAGE,
    TYPE,
    SPACE,
    CHART,
    TONE_COLORS,
    toneColor
  };
})();
