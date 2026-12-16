/* =========================================================================
 * Focus.Onboarding — first-time interactive tour (vendored Driver.js)
 * -------------------------------------------------------------------------
 * Shows a short tour once per browser profile, skippable any time, and
 * replayable from Settings ("Replay App Tour"). All targets stay visible
 * from the dashboard (sidebar + topbar), so the tour never highlights
 * hidden sections. State reuses the existing settings object:
 * Focus.Store.setSetting("onboardingSeen", true). No migration needed.
 * ========================================================================= */
(function (Focus) {
  "use strict";

  var SEEN_KEY = "onboardingSeen";
  var activeDriver = null;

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
      el.onerror = function () { driverScriptLoading = null; reject(new Error("Could not load " + DRIVER_JS_URL)); };
      document.head.appendChild(el);
    });
    return driverScriptLoading;
  }

  /* Steps reference only views and controls that really exist. My Workouts
   * is still unfinished, so the tour points at Settings instead of
   * promising workout-plan features. Keep copy short and beginner-safe. */
  function buildSteps() {
    return [
      {
        element: "#sidebar .brand",
        title: "Welcome to Focus",
        text: "Your private workout tracker. Everything stays in this browser. This tour takes about a minute — you can skip it any time."
      },
      {
        element: "#view-dashboard #dashGrid",
        fallback: '.nav-item[data-view="dashboard"]',
        title: "Dashboard",
        text: "Your starting point. See streaks, records and recent activity, and jump to the most important parts of Focus."
      },
      {
        element: "#quickAddBtn",
        title: "Add Workout",
        text: "Log a workout, a measurement or a rest day in seconds. This is how new data enters Focus."
      },
      {
        element: "#topbarRight .year-picker",
        fallback: "#yearSelect",
        title: "Travel through time",
        text: "Switch years to review past training. The dashboard, calendar and charts all follow the selected year."
      },
      {
        element: '.nav-item[data-view="calendar"]',
        title: "Calendar",
        text: "Open Calendar to see workout days, rest days and missed days across the year or a single month."
      },
      {
        element: '.nav-item[data-view="analytics"]',
        title: "Analytics",
        text: "Open Analytics for charts and year-over-year insights about your training."
      },
      {
        element: '.nav-item[data-view="progress"]',
        title: "Body Progress",
        text: "Open Body Progress to track measurements, BMI and body composition over time."
      },
      {
        element: '.nav-item[data-view="tools"]',
        title: "Tools",
        text: "Open Tools for the BMI, TDEE and weight converters."
      },
      {
        element: '.nav-item[data-view="data"]',
        title: "Data",
        text: "Open Data to export backups, move your data to another browser, or delete records."
      },
      {
        element: '.nav-item[data-view="settings"]',
        title: "Settings and replay",
        text: "Change units, themes and reminders here. You can replay this tour any time from Settings → Preferences."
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
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Finish",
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
    SEEN_KEY: SEEN_KEY
  };
})(window.Focus = window.Focus || {});
