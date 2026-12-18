/* =========================================================================
 * Focus.Onboarding — first-time interactive tour (vendored Driver.js)
 * -------------------------------------------------------------------------
 * Shows a short tour once per browser profile, skippable any time, and
 * replayable from Settings ("Replay App Tour"). All targets stay visible
 * from the dashboard (sidebar nav + dashboard grid), so the tour never
 * highlights hidden sections. State reuses the existing settings object:
 * Focus.Store.setSetting("onboardingSeen", true). No migration needed.
 * ========================================================================= */
(function (Focus) {
  "use strict";

  var SEEN_KEY = "onboardingSeen";
  var activeDriver = null;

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

  /* Steps follow the sidebar order: Dashboard, Body Progress, Calendar,
   * Analytics, My Workouts, Tools, Data, Settings. Copy never says "Focus"
   * and never repeats the highlighted section's name in its own text —
   * the highlight already shows which section it is. Keep copy short and
   * beginner-safe. */
  function buildSteps() {
    return [
      {
        element: "#view-dashboard #dashGrid",
        fallback: '.nav-item[data-view="dashboard"]',
        title: tr("view.dashboard.title", "Dashboard"),
        text: tr("shell.onboarding.steps.dashboard.text", "Your starting point: streaks, records and recent activity, with shortcuts to the most important parts.")
      },
      {
        element: '.nav-item[data-view="progress"]',
        title: tr("view.progress.title", "Body Progress"),
        text: tr("shell.onboarding.steps.progress.text", "Track measurements, BMI and body composition over time.")
      },
      {
        element: '.nav-item[data-view="calendar"]',
        title: tr("view.calendar.title", "Calendar"),
        text: tr("shell.onboarding.steps.calendar.text", "Workout days, rest days and missed days, across the whole year or a single month.")
      },
      {
        element: '.nav-item[data-view="analytics"]',
        title: tr("view.analytics.title", "Analytics"),
        text: tr("shell.onboarding.steps.analytics.text", "Charts and year-over-year insights about training.")
      },
      {
        element: '.nav-item[data-view="myworkouts"]',
        title: tr("view.myworkouts.title", "My Workouts"),
        text: tr("shell.onboarding.steps.myworkouts.text", "Plan reusable weeks with daily plans, workout groups and exercises. You can go to Data and delete all workouts to leave it like new.")
      },
      {
        element: '.nav-item[data-view="tools"]',
        title: tr("view.tools.title", "Tools"),
        text: tr("shell.onboarding.steps.tools.text", "Converters for BMI, TDEE and weight.")
      },
      {
        element: '.nav-item[data-view="data"]',
        title: tr("view.data.title", "Data"),
        text: tr("shell.onboarding.steps.data.text", "Export backups, move everything to another browser, or delete records. Used the app before? Import that JSON backup here.")
      },
      {
        element: '.nav-item[data-view="settings"]',
        title: tr("view.settings.title", "Settings"),
        text: tr("shell.onboarding.steps.settings.text", "Change units, themes and reminders. Replay this tour any time from Preferences.")
      }
    ];
  }

  function visible(el) {
    return !!(el && el.isConnected && !el.hidden &&
      el.getClientRects && el.getClientRects().length);
  }

  function pickTarget(step) {
    var el = document.querySelector(step.element);
    if (visible(el)) return step.element;
    if (step.fallback) {
      var fb = document.querySelector(step.fallback);
      if (visible(fb)) return step.fallback;
    }
    return null;
  }

  function driverFactory() {
    if (window.driver && window.driver.js && typeof window.driver.js.driver === "function") {
      return window.driver.js.driver;
    }
    if (typeof window.Driver === "function") return window.Driver;
    return null;
  }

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

  function destroyActive() {
    if (!activeDriver) return;
    try {
      if (typeof activeDriver.destroy === "function") activeDriver.destroy();
    } catch (e) { /* ignore teardown errors */ }
    activeDriver = null;
  }

  /* Run the tour once Driver.js is present. Manual replays never reset
   * data or prefs. Marks the automatic tour as seen as soon as it starts,
   * so Skip and Close also prevent it from showing again. Returns true
   * on start. */
  function runTour() {
    var create = driverFactory();
    if (!create) return false;
    if (activeDriver) {
      try {
        if (typeof activeDriver.isActive === "function" && activeDriver.isActive()) return true;
      } catch (e) { /* fall through and rebuild */ }
      destroyActive();
    }
    var steps = [];
    buildSteps().forEach(function (s) {
      var target = pickTarget(s);
      if (!target) return; /* skip missing targets, never freeze */
      steps.push({
        element: target,
        popover: { title: s.title, description: s.text }
      });
    });
    if (!steps.length) return false;
    var instance;
    try {
      instance = create({
        animate: !prefersReducedMotion(),
        smoothScroll: true,
        allowClose: true,
        allowKeyboardControl: true,
        overlayClickBehavior: "close",
        overlayColor: "#0b1220",
        overlayOpacity: 0.5,
        stagePadding: 8,
        stageRadius: 12,
        showProgress: true,
        showButtons: ["next", "previous", "close"],
        popoverClass: "focus-tour",
        progressText: tr("shell.onboarding.progress", "{{current}} of {{total}}"),
        nextBtnText: tr("shell.onboarding.next", "Next"),
        prevBtnText: tr("shell.onboarding.prev", "Back"),
        doneBtnText: tr("shell.onboarding.done", "Finish"),
        closeBtnLabel: tr("shell.onboarding.close", "Close"),
        onDestroyed: function () {
          activeDriver = null;
          markSeen(); /* finish, skip and close all count as seen */
        }
      });
    } catch (e) { return false; }
    activeDriver = instance;
    try {
      instance.setSteps(steps);
      instance.drive();
    } catch (e) {
      activeDriver = null;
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
    ensureDriverCss();
    if (driverFactory()) return runTour();
    try {
      return ensureDriverJs().then(function () { return runTour(); }, function () { return false; });
    } catch (e) { return false; }
  }

  /* Auto-start once per profile, after boot has rendered the dashboard.
   * Never throws, never blocks boot, never starts twice. */
  function maybeAutoStart() {
    try {
      if (isSeen()) return false;
      if (activeDriver) return false;
      return startTour();
    } catch (e) { return false; }
  }

  Focus.Onboarding = {
    startTour: startTour,
    maybeAutoStart: maybeAutoStart,
    isSeen: isSeen,
    getSteps: function () { return buildSteps(); },
    SEEN_KEY: SEEN_KEY
  };
})(window.Focus = window.Focus || {});
