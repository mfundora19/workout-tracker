/* =========================================================================
 * Focus.Onboarding — guided interactive tour (vendored Driver.js 1.14.0)
 * -------------------------------------------------------------------------
 * Shows a section-by-section tour once per profile, skippable any time, and
 * replayable from Settings ("Replay App Tour"). Each section is opened with
 * the real app navigation (App.showView), then Driver.js highlights 2-3 real
 * features inside that section. Targets are resolved before the tour starts
 * and skipped safely when missing, so progress totals always count only the
 * steps that actually exist. The original view, tab state and lastView are
 * preserved. State reuses the existing settings object:
 * Focus.Store.setSetting("onboardingSeen", true). No migration needed.
 * ========================================================================= */
(function (Focus) {
  "use strict";

  var SEEN_KEY = "onboardingSeen";
  var activeDriver = null;
  var startingPromise = null;
  var tourState = null;

  /* Localized copy: English strings are kept as fallbacks so the tour still
   * works if it is ever started before the i18n dictionaries are present. */
  function tr(key, fallback, params) {
    var I = window.Focus && window.Focus.I18n;
    if (I && typeof I.t === "function") {
      try { return I.t(key, params); } catch (e) { /* fall through */ }
    }
    return fallback;
  }

  /* Driver.js + its stylesheet load lazily the first time the tour starts,
   * so all other boots skip ~55KB of parse plus a render-blocking sheet.
   * Same on-demand injection pattern as Focus.App.ensureLibs; the vendored
   * files are local, so the one-time load is fast and fully offline. */
  var DRIVER_JS_URL = "app/vendor/driver.js/driver.js.iife.js";
  var DRIVER_CSS_URL = "app/vendor/driver.js/driver.css";
  var driverScriptLoading = null;

  function ensureDriverCss() {
    try {
      if (document.querySelector('link[href="' + DRIVER_CSS_URL + '"]')) return;
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = DRIVER_CSS_URL;
      document.head.appendChild(link);
    } catch (e) { /* tour styling is optional, never break the app */ }
  }

  function ensureDriverJs() {
    if (driverFactory()) return Promise.resolve(true);
    if (driverScriptLoading) return driverScriptLoading;
    driverScriptLoading = new Promise(function (resolve, reject) {
      var el = document.createElement("script");
      el.src = DRIVER_JS_URL;
      el.onload = function () { resolve(true); };
      el.onerror = function () { driverScriptLoading = null; reject(new Error(tr("shell.boot.loadScriptFailed", "Could not load {src}", { src: DRIVER_JS_URL }))); };
      document.head.appendChild(el);
    });
    return driverScriptLoading;
  }

  function driverFactory() {
    if (window.driver && window.driver.js && typeof window.driver.js.driver === "function") {
      return window.driver.js.driver;
    }
    if (typeof window.Driver === "function") return window.Driver;
    return null;
  }

  /* ---------------------------------------------------------------------
   * Tour definition
   * ------------------------------------------------------------------- */

  var SECTION_FALLBACKS = {
    dashboard: "Dashboard",
    progress: "Body Progress",
    calendar: "Calendar",
    analytics: "Analytics",
    myworkouts: "My Workouts",
    tools: "Tools",
    data: "Data",
    settings: "Settings"
  };

  /* One entry per tour stop. Section stops name the view to open and the
   * stable targets to highlight (first visible match wins; add a second
   * selector only when it describes the same feature). */
  var STEP_SPECS = [
    {
      id: "welcome", section: "welcome", view: null, targets: [],
      titleKey: "shell.onboarding.welcome.title", titleFallback: "Welcome to Focus",
      textKey: "shell.onboarding.welcome.text", textFallback: "Take a quick look at the main features of Focus and where to find them. You can skip the tour at any time."
    },

    /* Dashboard */
    {
      id: "dash-quick-add", section: "dashboard", view: "dashboard",
      targets: ['[data-tour-target="dash-quick-add"]'],
      titleKey: "shell.onboarding.steps.quickAdd.title", titleFallback: "Quick Add",
      textKey: "shell.onboarding.steps.quickAdd.text", textFallback: "Log a workout, a measurement or a rest day without leaving your dashboard."
    },
    {
      id: "dash-records", section: "dashboard", view: "dashboard",
      targets: ['[data-tour-target="dash-records"]'],
      titleKey: "shell.onboarding.steps.records.title", titleFallback: "Records & milestones",
      textKey: "shell.onboarding.steps.records.text", textFallback: "See your personal bests and how close you are to this year's activity milestones."
    },
    {
      id: "dash-stats", section: "dashboard", view: "dashboard",
      targets: ['[data-tour-target="dash-stats"]'],
      titleKey: "shell.onboarding.steps.stats.title", titleFallback: "Year at a glance",
      textKey: "shell.onboarding.steps.stats.text", textFallback: "Check your yearly totals, streaks and week-over-week progress at a glance."
    },

    /* Body Progress */
    {
      id: "progress-head", section: "progress", view: "progress",
      targets: ["#progressHead"],
      titleKey: "shell.onboarding.steps.measurements.title", titleFallback: "Measurements",
      textKey: "shell.onboarding.steps.measurements.text", textFallback: "Switch between measurement types and add a new reading here."
    },
    {
      id: "progress-comp", section: "progress", view: "progress",
      targets: ["#progressCompCard"],
      titleKey: "shell.onboarding.steps.composition.title", titleFallback: "Body composition",
      textKey: "shell.onboarding.steps.composition.text", textFallback: "See your BMI and estimated body fat from your height and latest measurements."
    },
    {
      id: "progress-history", section: "progress", view: "progress",
      targets: ["#progressTable"],
      titleKey: "shell.onboarding.steps.progressHistory.title", titleFallback: "History",
      textKey: "shell.onboarding.steps.progressHistory.text", textFallback: "Review recent readings, or open the full list to edit or delete one."
    },

    /* Calendar */
    {
      id: "calendar-modes", section: "calendar", view: "calendar", mode: "year",
      targets: ["#calModeSeg"],
      titleKey: "shell.onboarding.steps.calendarModes.title", titleFallback: "Year & month views",
      textKey: "shell.onboarding.steps.calendarModes.text", textFallback: "Switch between the full-year heatmap and a detailed month view."
    },
    {
      id: "calendar-legend", section: "calendar", view: "calendar", mode: "year",
      targets: ["#calLegend"],
      titleKey: "shell.onboarding.steps.calendarLegend.title", titleFallback: "Calendar legend",
      textKey: "shell.onboarding.steps.calendarLegend.text", textFallback: "These colors and marks show workout intensity, rest days and missed days."
    },
    {
      id: "calendar-body", section: "calendar", view: "calendar", mode: "year",
      targets: ["#calendarBody"],
      titleKey: "shell.onboarding.steps.calendarBody.title", titleFallback: "Training calendar",
      textKey: "shell.onboarding.steps.calendarBody.text", textFallback: "Open any month or day to see its workouts, rest days and notes."
    },

    /* Analytics */
    {
      id: "analytics-monthly", section: "analytics", view: "analytics",
      targets: ["#acMonthly"],
      titleKey: "shell.onboarding.steps.analyticsMonthly.title", titleFallback: "Monthly charts",
      textKey: "shell.onboarding.steps.analyticsMonthly.text", textFallback: "See how your workouts, calories and training time change month by month."
    },
    {
      id: "analytics-types", section: "analytics", view: "analytics",
      targets: ["#acTypeBars"],
      titleKey: "shell.onboarding.steps.analyticsTypes.title", titleFallback: "Workout types",
      textKey: "shell.onboarding.steps.analyticsTypes.text", textFallback: "Find out which workout types take up most of your year."
    },
    {
      id: "analytics-dow", section: "analytics", view: "analytics",
      targets: ["#acDayOfWeek"],
      titleKey: "shell.onboarding.steps.analyticsDow.title", titleFallback: "Training days",
      textKey: "shell.onboarding.steps.analyticsDow.text", textFallback: "See which days of the week you train most often."
    },

    /* My Workouts */
    {
      id: "mw-tabs", section: "myworkouts", view: "myworkouts", tab: "daily",
      targets: ['[data-tour-target="mw-tabs"]'],
      titleKey: "shell.onboarding.steps.mwTabs.title", titleFallback: "Plans, groups & exercises",
      textKey: "shell.onboarding.steps.mwTabs.text", textFallback: "Switch between Daily Plans, Workout Groups and Exercises."
    },
    {
      id: "mw-plan", section: "myworkouts", view: "myworkouts", tab: "daily",
      targets: ["#mwPlanPicker"],
      titleKey: "shell.onboarding.steps.mwPlan.title", titleFallback: "Weekly plans",
      textKey: "shell.onboarding.steps.mwPlan.text", textFallback: "Choose a weekly plan, or open its menu to create, edit or duplicate one."
    },
    {
      id: "mw-day", section: "myworkouts", view: "myworkouts", tab: "daily",
      targets: ['[data-tour-target="mw-day"]'],
      titleKey: "shell.onboarding.steps.mwDay.title", titleFallback: "Plan your days",
      textKey: "shell.onboarding.steps.mwDay.text", textFallback: "Expand a day to add exercises, groups, rest or notes to that day's plan."
    },

    /* Tools */
    {
      id: "tools-bmi", section: "tools", view: "tools", tab: "bmi",
      targets: ['[data-tour-target="tools-bmi"]'],
      titleKey: "shell.onboarding.steps.toolsBmi.title", titleFallback: "BMI & body fat",
      textKey: "shell.onboarding.steps.toolsBmi.text", textFallback: "Enter height and weight to see your BMI. Add waist and neck for a body-fat estimate."
    },
    {
      id: "tools-tdee", section: "tools", view: "tools", tab: "tdee",
      targets: ['[data-tour-target="tools-tdee"]'],
      titleKey: "shell.onboarding.steps.toolsTdee.title", titleFallback: "TDEE calculator",
      textKey: "shell.onboarding.steps.toolsTdee.text", textFallback: "Estimate your daily energy needs from weight, height, age and activity level."
    },
    {
      id: "tools-conv", section: "tools", view: "tools", tab: "conv",
      targets: ['[data-tour-target="tools-conv"]'],
      titleKey: "shell.onboarding.steps.toolsConv.title", titleFallback: "Weight converter",
      textKey: "shell.onboarding.steps.toolsConv.text", textFallback: "Convert kg, lb, g and oz in one place."
    },

    /* Data */
    {
      id: "data-overview", section: "data", view: "data",
      targets: ['[data-tour-target="data-overview"]'],
      titleKey: "shell.onboarding.steps.dataOverview.title", titleFallback: "Your data & backup status",
      textKey: "shell.onboarding.steps.dataOverview.text", textFallback: "See your stored records, data size and last backup at a glance."
    },
    {
      id: "data-export", section: "data", view: "data",
      targets: ['[data-tour-target="data-export"]'],
      titleKey: "shell.onboarding.steps.dataExport.title", titleFallback: "Export backups",
      textKey: "shell.onboarding.steps.dataExport.text", textFallback: "Download a full JSON backup, an Excel workbook or a PDF report."
    },
    {
      id: "data-import", section: "data", view: "data",
      targets: ['[data-tour-target="data-import"]'],
      titleKey: "shell.onboarding.steps.dataImport.title", titleFallback: "Restore a backup",
      textKey: "shell.onboarding.steps.dataImport.text", textFallback: "Restore a JSON backup or an Excel file. Focus shows a preview before saving anything."
    },

    /* Settings */
    {
      id: "settings-tabs", section: "settings", view: "settings", tab: "profile",
      targets: ['[data-tour-target="settings-tabs"]'],
      titleKey: "shell.onboarding.steps.settingsTabs.title", titleFallback: "Settings tabs",
      textKey: "shell.onboarding.steps.settingsTabs.text", textFallback: "Use the tabs to manage your profile, users, preferences, goals, recovery, reminders and privacy."
    },
    {
      id: "settings-prefs", section: "settings", view: "settings", tab: "preferences",
      targets: ['[data-tour-target="settings-preferences"]'],
      titleKey: "shell.onboarding.steps.settingsPrefs.title", titleFallback: "Preferences & replay",
      textKey: "shell.onboarding.steps.settingsPrefs.text", textFallback: "Change the theme, color palette, week start, units and animations. Replay this tour here any time."
    },
    {
      id: "settings-notifications", section: "settings", view: "settings", tab: "notifications",
      targets: ['[data-tour-target="settings-notifications"]'],
      titleKey: "shell.onboarding.steps.settingsNotifications.title", titleFallback: "Reminders",
      textKey: "shell.onboarding.steps.settingsNotifications.text", textFallback: "Set a daily workout reminder and choose how often Focus reminds you to back up."
    },

    {
      id: "done", section: "done", view: null, targets: [],
      titleKey: "shell.onboarding.done.title", titleFallback: "You're all set",
      textKey: "shell.onboarding.done.text", textFallback: "You can explore Focus at your own pace. Replay this tour any time from Settings › Preferences."
    }
  ];

  /* Steps built in the active language. `element` mirrors the first target
   * for simple inspection/tests; runtime resolution checks every target. */
  function buildSteps() {
    return STEP_SPECS.map(function (spec) {
      var targets = spec.targets ? spec.targets.slice() : [];
      return {
        id: spec.id,
        section: spec.section,
        view: spec.view || null,
        tab: spec.tab || null,
        mode: spec.mode || null,
        targets: targets,
        element: targets[0] || null,
        title: tr(spec.titleKey, spec.titleFallback),
        text: tr(spec.textKey, spec.textFallback)
      };
    });
  }

  /* ---------------------------------------------------------------------
   * Rendering, navigation and target safety
   * ------------------------------------------------------------------- */

  function isVisible(el) {
    if (!el || !el.isConnected || el.hidden) return false;
    if (el.closest && el.closest("[hidden]")) return false;
    try {
      if (!el.getClientRects || !el.getClientRects().length) return false;
      var r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    } catch (e) { return false; }
  }

  /* Returns the first visible selector for a step, or null when every target
   * is missing. Never throws. */
  function pickTarget(def) {
    if (!def || !def.targets) return null;
    for (var i = 0; i < def.targets.length; i++) {
      var sel = def.targets[i];
      var el = null;
      try { el = document.querySelector(sel); } catch (e) { el = null; }
      if (isVisible(el)) return sel;
    }
    return null;
  }

  /* Open the step's real view and tab through the application's own
   * navigation/rendering path. `forTour` keeps lastView and the URL hash
   * untouched while the tour visits sections. */
  function prepareStep(def) {
    if (!def || !def.view) return true;
    var App = Focus.App;
    if (!App || typeof App.showView !== "function") return false;
    var ui = Focus.UI && Focus.UI.state;
    var changed = false;
    if (ui) {
      if (def.view === "settings" && def.tab && ui.settingsTab !== def.tab) { ui.settingsTab = def.tab; changed = true; }
      if (def.view === "tools" && def.tab && ui.toolsTab !== def.tab) { ui.toolsTab = def.tab; changed = true; }
      if (def.view === "myworkouts" && def.tab && ui.mwTab !== def.tab) { ui.mwTab = def.tab; changed = true; }
      if (def.view === "calendar" && def.mode && ui.calMode !== def.mode) { ui.calMode = def.mode; changed = true; }
    }
    if (App.currentView !== def.view) {
      App.showView(def.view, { forTour: true });
    } else if (changed && typeof App.renderCurrent === "function") {
      App.renderCurrent();
    }
    if (!pickTarget(def) && typeof App.renderCurrent === "function" && App.currentView === def.view) {
      App.renderCurrent();
    }
    return true;
  }

  /* ---------------------------------------------------------------------
   * Original state snapshot/restore
   * ------------------------------------------------------------------- */

  function captureSnapshot() {
    var App = Focus.App || {};
    var ui = (Focus.UI && Focus.UI.state) || null;
    var active = document.activeElement;
    var snap = {
      view: App.currentView || "dashboard",
      primaryView: App.primaryView || null,
      ui: {},
      focusId: active && active !== document.body ? (active.id || null) : null,
      focusReplay: !!(active && active.getAttribute && active.getAttribute("data-action") === "replay-tour"),
      focusSelector: null
    };
    if (snap.focusId) snap.focusId = String(snap.focusId);
    if (active && active.classList && active.dataset && active.dataset.view) {
      if (active.classList.contains("nav-item")) snap.focusSelector = '.nav-item[data-view="' + active.dataset.view + '"]';
      else if (active.classList.contains("bottom-nav-item")) snap.focusSelector = '.bottom-nav-item[data-view="' + active.dataset.view + '"]';
    }
    if (ui) {
      ["settingsTab", "toolsTab", "mwTab", "mwPlanId", "calMode", "calMonth", "calDay",
        "progType", "progHorizon", "progOffset", "anaA", "anaB", "qaMode", "dashEnter"].forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(ui, k)) snap.ui[k] = ui[k];
      });
    }
    return snap;
  }

  function restoreView(snap) {
    if (!snap) return;
    try {
      var ui = Focus.UI && Focus.UI.state;
      if (ui && snap.ui) {
        Object.keys(snap.ui).forEach(function (k) { ui[k] = snap.ui[k]; });
      }
      var App = Focus.App;
      if (App && snap.primaryView) App.primaryView = snap.primaryView;
      if (App && typeof App.showView === "function") App.showView(snap.view, { forTour: true });
    } catch (e) { /* restoring the view must never break teardown */ }
  }

  function restoreFocus(snap) {
    setTimeout(function () {
      try {
        var el = null;
        if (snap && snap.focusReplay) el = document.querySelector('[data-action="replay-tour"]');
        if (!el && snap && snap.focusSelector) el = document.querySelector(snap.focusSelector);
        if (!el && snap && snap.focusId) el = document.getElementById(snap.focusId);
        var visible = function (node) { return !!(node && node.isConnected && !node.hidden && node.getClientRects().length); };
        if (!visible(el)) el = null;
        if (!el) {
          var candidates = [".bottom-nav-item.is-active", ".bottom-nav-item", ".nav-item.is-active", ".nav-item"];
          for (var i = 0; i < candidates.length; i++) {
            var node = document.querySelector(candidates[i]);
            if (visible(node)) { el = node; break; }
          }
        }
        if (el && typeof el.focus === "function") el.focus({ preventScroll: true });
      } catch (e) { /* focus restoration is best effort */ }
    }, 0);
  }

  /* ---------------------------------------------------------------------
   * Persistence and lifecycle
   * ------------------------------------------------------------------- */

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) { return false; }
  }

  function markSeen() {
    try {
      if (Focus.Store && typeof Focus.Store.setSetting === "function") {
        Focus.Store.setSetting(SEEN_KEY, true);
      }
    } catch (e) { /* storage must never break the app */ }
  }

  function isSeen() {
    try {
      return !!(Focus.Store && Focus.Store.settings && Focus.Store.settings[SEEN_KEY] === true);
    } catch (e) { return false; }
  }

  function destroyQuietly() {
    if (!activeDriver) return;
    var drv = activeDriver;
    activeDriver = null;
    try {
      if (typeof drv.destroy === "function") drv.destroy();
    } catch (e) { /* ignore teardown errors */ }
  }

  /* Stop an active tour safely (Skip button, tests, or app teardown). */
  function stopTour() {
    if (activeDriver) {
      try {
        activeDriver.destroy();
        return true;
      } catch (e) {
        activeDriver = null;
        tourState = null;
      }
    }
    return false;
  }

  /* Copy a step definition and pin the selector resolved during preflight. */
  function resolvedDef(def, selector) {
    return {
      id: def.id,
      section: def.section,
      view: def.view,
      tab: def.tab,
      mode: def.mode,
      targets: def.targets ? def.targets.slice() : [],
      element: selector,
      title: def.title,
      text: def.text
    };
  }

  /* Decorate each popover: localized section-aware progress and a visible
   * Skip tour action. The Skip button is a real button in the Driver footer
   * and destroys the active instance on click (never an inert control). */
  function decoratePopover(popover, opts) {
    if (!popover || !tourState) return;
    var idx = opts && typeof opts.index === "number" ? opts.index : activeDriver && typeof activeDriver.getActiveIndex === "function" ? activeDriver.getActiveIndex() : 0;
    var def = tourState.defs[idx];
    if (!def) return;
    var total = tourState.defs.length;
    var progress = popover.progress || (popover.wrapper && popover.wrapper.querySelector(".driver-popover-progress-text"));
    if (progress) {
      if (def.view) {
        var sectionName = tr("view." + def.view + ".title", SECTION_FALLBACKS[def.view] || def.view);
        progress.textContent = tr("shell.onboarding.sectionCounter", "{section} · {current} of {total}", {
          section: sectionName, current: idx + 1, total: total
        });
      } else {
        progress.textContent = tr("shell.onboarding.stepCounter", "{current} of {total}", {
          current: idx + 1, total: total
        });
      }
    }
    var footer = popover.footer;
    if (!footer) return;
    var skip = footer.querySelector(".focus-tour-skip-btn");
    if (def.section === "done") {
      if (skip) skip.hidden = true;
      return;
    }
    if (!skip) {
      skip = document.createElement("button");
      skip.type = "button";
      skip.className = "focus-tour-skip-btn";
      skip.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        stopTour();
      });
      footer.appendChild(skip);
    }
    skip.textContent = tr("shell.onboarding.skip", "Skip tour");
    skip.setAttribute("aria-label", tr("shell.onboarding.skipAria", "Skip tour"));
    skip.hidden = false;
  }

  function handleNext() {
    if (!activeDriver || !tourState) return;
    var idx = activeDriver.getActiveIndex();
    if (typeof idx !== "number") return;
    if (typeof activeDriver.isLastStep === "function" && activeDriver.isLastStep()) {
      activeDriver.destroy();
      return;
    }
    var nextDef = tourState.defs[idx + 1];
    if (!nextDef) { activeDriver.destroy(); return; }
    if (nextDef.view) {
      tourState.viewRestored = false;
      prepareStep(nextDef);
    } else if (nextDef.section === "done") {
      restoreView(tourState.snapshot);
      tourState.viewRestored = true;
    }
    activeDriver.moveNext();
  }

  function handlePrev() {
    if (!activeDriver || !tourState) return;
    var idx = activeDriver.getActiveIndex();
    if (typeof idx !== "number" || idx <= 0) return;
    var prevDef = tourState.defs[idx - 1];
    if (prevDef) {
      if (prevDef.view) {
        tourState.viewRestored = false;
        prepareStep(prevDef);
      } else if (prevDef.section === "welcome") {
        restoreView(tourState.snapshot);
        tourState.viewRestored = true;
      }
    }
    activeDriver.movePrevious();
  }

  function handleDestroyed() {
    var st = tourState;
    activeDriver = null;
    startingPromise = null;
    markSeen(); /* finish, skip and close all count as seen */
    if (st) {
      if (!st.viewRestored) restoreView(st.snapshot);
      restoreFocus(st.snapshot);
    }
    tourState = null;
  }

  /* Run the tour once Driver.js is present. Manual replays never reset data
   * or prefs and never create a second instance. Returns true on start. */
  function runTour() {
    var create = driverFactory();
    if (!create) return false;
    if (activeDriver) {
      try {
        if (typeof activeDriver.isActive === "function" && activeDriver.isActive()) return true;
      } catch (e) { /* fall through and rebuild */ }
      destroyQuietly();
      tourState = null;
    }

    var snapshot = captureSnapshot();
    var defs = buildSteps();
    var activeDefs = [];

    /* Preflight: visit each section through the real navigation, confirm its
     * targets are visible, and keep only steps that can really be shown. The
     * original view is restored right after. */
    try {
      for (var i = 0; i < defs.length; i++) {
        var def = defs[i];
        if (!def.view) {
          activeDefs.push(resolvedDef(def, null));
          continue;
        }
        prepareStep(def);
        var selector = pickTarget(def);
        if (selector) activeDefs.push(resolvedDef(def, selector));
      }
    } catch (e) { /* keep the steps collected so far */ }
    try { restoreView(snapshot); } catch (e) { /* ignore */ }

    if (!activeDefs.length) return false;
    var driverSteps = activeDefs.map(function (d) {
      var step = { popover: { title: d.title, description: d.text } };
      if (d.element) step.element = d.element;
      return step;
    });

    tourState = { snapshot: snapshot, defs: activeDefs, viewRestored: false };
    var instance;
    try {
      instance = create({
        animate: !prefersReducedMotion(),
        smoothScroll: !prefersReducedMotion(),
        // Center the highlighted target so the fixed top app bar and bottom
        // navigation never cover it while the tour explains a section.
        scrollIntoView: { block: "center", inline: "nearest" },
        allowClose: true,
        allowKeyboardControl: true,
        overlayClickBehavior: "close",
        overlayColor: "#0b1220",
        overlayOpacity: 0.5,
        stagePadding: 8,
        stageRadius: 12,
        showProgress: true,
        showButtons: ["next", "previous", "close"],
        disableActiveInteraction: true,
        skipMissingElement: true,
        popoverClass: "focus-tour",
        progressText: tr("shell.onboarding.progress", "{{current}} of {{total}}"),
        nextBtnText: tr("shell.onboarding.next", "Next"),
        prevBtnText: tr("shell.onboarding.prev", "Back"),
        doneBtnText: tr("shell.onboarding.done", "Finish"),
        closeBtnLabel: tr("shell.onboarding.close", "Close"),
        onNextClick: handleNext,
        onPrevClick: handlePrev,
        onPopoverRender: decoratePopover,
        onDestroyed: handleDestroyed
      });
    } catch (e) {
      tourState = null;
      try { restoreView(snapshot); } catch (e2) { /* ignore */ }
      return false;
    }
    activeDriver = instance;
    try {
      instance.setSteps(driverSteps);
      instance.drive();
    } catch (e) {
      try { instance.destroy(); } catch (e2) { /* ignore */ }
      activeDriver = null;
      tourState = null;
      try { restoreView(snapshot); } catch (e3) { /* ignore */ }
      return false;
    }
    /* The tour is on screen: first-visit logic is done, even for Skip. */
    markSeen();
    return true;
  }

  /* Start the tour, loading Driver.js on demand the first time. Skipped
   * profiles never download or parse the tour library. Returns true (or a
   * promise of true) on start, false when the tour cannot run. */
  function startTour() {
    if (activeDriver) {
      try { if (typeof activeDriver.isActive === "function" && activeDriver.isActive()) return true; } catch (e) { /* rebuild */ }
      destroyQuietly();
      tourState = null;
    }
    if (startingPromise) return startingPromise;
    ensureDriverCss();
    if (driverFactory()) return runTour();
    try {
      startingPromise = ensureDriverJs().then(function () {
        startingPromise = null;
        return runTour();
      }, function () {
        startingPromise = null;
        return false;
      });
    } catch (e) {
      startingPromise = null;
      return false;
    }
    return startingPromise;
  }

  /* Auto-start once per profile, after boot has rendered the dashboard.
   * Never throws, never blocks boot, never starts twice. */
  function maybeAutoStart() {
    try {
      if (isSeen()) return false;
      if (activeDriver) return false;
      if (startingPromise) return startingPromise;
      return startTour();
    } catch (e) { return false; }
  }

  function isActive() {
    try { return !!(activeDriver && typeof activeDriver.isActive === "function" && activeDriver.isActive()); } catch (e) { return !!activeDriver; }
  }

  Focus.Onboarding = {
    startTour: startTour,
    stopTour: stopTour,
    maybeAutoStart: maybeAutoStart,
    isSeen: isSeen,
    isActive: isActive,
    getSteps: function () { return buildSteps(); },
    SEEN_KEY: SEEN_KEY
  };
})(window.Focus = window.Focus || {});
