/* =========================================================================
 * Focus.App — bootstrap, navigation, wiring
 * ========================================================================= */
(function () {
  "use strict";
  const S = () => Focus.Stats;
  const U = () => Focus.UI;
  const I = () => window.Focus && window.Focus.I18n;

  function t(key, params) {
    const tr = I();
    return tr ? tr.t(key, params) : key;
  }
  function displayType(value) {
    const tr = I();
    return (tr && typeof tr.workoutTypesLabel === "function") ? tr.workoutTypesLabel(value) : value;
  }
  function displayMeasType(value) {
    const tr = I();
    return (tr && typeof tr.measurementTypeLabel === "function") ? tr.measurementTypeLabel(value) : value;
  }
  function fmtInt(n) {
    const tr = I();
    if (tr && typeof tr.formatNumber === "function") {
      try { return tr.formatNumber(n); } catch (e) { /* fall back */ }
    }
    return Number(n).toLocaleString("en-US");
  }

  function viewTitleKey(view, part) { return "view." + view + "." + part; }


  /** Snapshot/restore named form controls so an immediate language switch can
   *  re-render the active view without discarding unsaved user input. */
  function snapshotFormState(root) {
    const out = {};
    if (!root) return out;
    root.querySelectorAll("input[id], select[id], textarea[id]").forEach((el) => {
      out[el.id] = { value: el.value, checked: !!el.checked };
    });
    return out;
  }
  function restoreFormState(root, snap) {
    if (!root || !snap) return;
    Object.keys(snap).forEach((id) => {
      const el = document.getElementById(id);
      if (!el || !root.contains(el)) return;
      const rec = snap[id];
      if (el.type === "checkbox" || el.type === "radio") el.checked = rec.checked;
      else el.value = rec.value;
    });
  }

  /** Refresh every app-owned label after the active language changes. Keeps
   *  the current view, selected records and typed (unsaved) form values. */
  function syncLanguageUI() {
    const tr = I();
    if (!tr) return;
    tr.applyTranslations(document);
    try { if (Focus.UI && typeof Focus.UI.renderProfileSwitcher === "function") Focus.UI.renderProfileSwitcher(); } catch (e) { /* profile labels optional */ }
    try { document.title = tr.t("meta.title"); } catch (e) { /* non-fatal */ }
    const viewEl = document.getElementById("view-" + App.currentView);
    const snap = snapshotFormState(viewEl);
    const modalBackdrop = document.getElementById("modalBackdrop");
    const modalOpen = !!(modalBackdrop && !modalBackdrop.hidden);
    if (!modalOpen) {
      renderCurrent();
      restoreFormState(viewEl, snap);
    } else {
      const modal = document.getElementById("modal");
      if (modal) tr.applyTranslations(modal);
    }
    try {
      if (document.querySelector(".backup-banner") && Focus.UI.showBackupBanner) Focus.UI.showBackupBanner();
    } catch (e) { /* banner optional */ }
    try {
      if (document.getElementById("pwaUpdateBanner") && Focus.Pwa && typeof Focus.Pwa.refreshUpdateBanner === "function") Focus.Pwa.refreshUpdateBanner();
    } catch (e) { /* pwa banner optional */ }
    if (tr.hasKey(viewTitleKey(App.currentView, "title"))) {
      const titleEl = document.getElementById("pageTitle");
      const subEl = document.getElementById("pageSubtitle");
      if (titleEl) titleEl.textContent = tr.t(viewTitleKey(App.currentView, "title"));
      if (subEl) subEl.textContent = tr.t(viewTitleKey(App.currentView, "subtitle"));
    }
  }

  const VIEW_META = {
    dashboard: ["Dashboard", "Your year at a glance"],
    calendar: ["Calendar", "Workout days, intensity and streaks"],
        progress: ["Body Progress", "Measurements & Body Composition"],
    analytics: ["Analytics", "Charts and year-over-year insights"],
    myworkouts: ["My Workouts", "Reusable exercises, groups and weekly plans"],
    data: ["Data", "Export, backup and restore your data"],
    tools: ["Tools", "BMI, TDEE & weight converter"],
    settings: ["Settings", "Preferences, units and about"]
  };
  const PRIMARY_VIEWS = ["dashboard", "calendar", "progress", "analytics", "myworkouts"];

  const App = {
    currentView: "dashboard",
    primaryView: "dashboard",
    _exportBusy: {},
    _suppressBackupReminder: false,

    year() {
      return Number(Focus.Store.settings.selectedYear) || new Date().getFullYear();
    },

    async setYear(y) {
      y = Number(y);
      const years = S().yearPickerYears(Focus.Store.workouts, Focus.Store.measurements);
      if (!years.includes(y)) {
        populateYearSelect(App.year());
        return;
      }
      Focus.Store.settings.selectedYear = y;
      // A selected day belongs to the year it was picked in: clear it before
      // rendering the new year so the day panel never shows another year.
      if (Focus.UI && Focus.UI.state) {
        Focus.UI.state.calDay = null;
        Focus.UI.state.progOffset = 0;
      }
      await Focus.Store.setSetting("selectedYear", y);
      populateYearSelect(y);
      renderCurrent();
    },

    async setSetting(key, value) {
      await Focus.Store.setSetting(key, value);
    },

    /** Persist + apply a language immediately through Focus.I18n. */
    async setLanguage(lang) {
      const tr = I();
      const next = lang === "es" ? "es" : "en";
      if (!tr || tr.getLanguage() === next) return;
      tr.setLanguage(next);
    },

    rescheduleWorkoutReminder,

    /** Only logged training data makes a backup reminder useful; the
     *  prebuilt My Workouts starter and settings never trigger it. */
    hasBackupData() {
      const st = Focus.Store;
      // The weight measured by the setup wizard is profile data, not logged
      // training: it alone must not trigger the backup reminder banner.
      const setupMeasurementId = st.settings && st.settings.onboardingWeightMeasurementId;
      const hasMeasurements = !!(st.measurements && st.measurements.some((m) => !setupMeasurementId || m.id !== setupMeasurementId));
      return (st.workouts && st.workouts.length > 0) ||
        hasMeasurements ||
        (st.rests && st.rests.length > 0);
    },

    /** Backup reminder rule — delegates to the pure Stats helper. */
    shouldShowBackupReminder(iso) {
      const s = Focus.Store.settings;
      return S().backupReminderDue(iso, {
        enabled: s.backupReminder,
        firstLaunch: App._suppressBackupReminder === true,
        hasData: App.hasBackupData(),
        lastBackupAt: s.lastBackupAt,
        lastShownAt: s.lastBackupReminderAt,
        // backupReminderDays is the interval in the selected unit (days/weeks/years)
        days: s.backupReminderDays * (S().REMINDER_UNIT_DAYS[s.backupReminderUnit] || 1)
      });
    },

    maybeShowBackupReminder() {
      const today = S().todayISO();
      const due = App.shouldShowBackupReminder(today);
      App._suppressBackupReminder = false; // first open only
      if (!due) { Focus.UI.hideBackupBanner(); return; }
      Focus.Store.setSetting("lastBackupReminderAt", today);
      Focus.UI.showBackupBanner();
    },

    /** Re-apply appearance and reminder preferences after a JSON restore,
     *  so the restored theme, color palette and animations show at once. */
    applyPreferences() {
      const s = Focus.Store.settings;
      const sysPref = () => (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const mode = (s.theme === "light" || s.theme === "dark" || s.theme === "system") ? s.theme : "dark";
      document.documentElement.setAttribute("data-theme", mode === "system" ? sysPref() : mode);
      applyCtheme(currentCthemeId());
      applyMotionPref();
      rescheduleWorkoutReminder();
      const restoredLang = s.language === "es" ? "es" : "en";
      if (I() && I().getLanguage() !== restoredLang) {
        I().setLanguage(restoredLang, { persist: false });
      } else if (I()) {
        I().applyTranslations(document);
        document.title = I().t("meta.title");
      }
      renderCurrent();
    },

    /** After switching or deleting a profile: apply the new active profile's
     *  preferences, refresh every data view and restore its last valid view. */
    refreshAfterProfileChange() {
      const st = Focus.Store;
      const UI = Focus.UI;
      if (UI && UI.state) {
        UI.state.mwPlanId = null; UI.state.calDay = null;
        UI.state.anaA = null; UI.state.anaB = null; UI.state.progType = null;
        UI.state.calMonth = new Date().getMonth() + 1;
      }
      // Every profile opens on the real current year, never a year saved in
      // an earlier session, so milestones and analytics follow today's date.
      const y = new Date().getFullYear();
      const savedYear = Number(st.settings.selectedYear);
      st.settings.selectedYear = y;
      populateYearSelect(y);
      if (savedYear !== y) Promise.resolve(st.setSetting("selectedYear", y)).catch(() => {});
      App.applyPreferences();
      const s = st.settings;
      const view = (s && typeof s.lastView === "string" && VIEW_META[s.lastView]) ? s.lastView : "dashboard";
      // The bottom navigation highlights a primary section only; a profile
      // whose last view is secondary starts with Dashboard as its primary.
      App.primaryView = PRIMARY_VIEWS.indexOf(view) >= 0 ? view : "dashboard";
      if (UI && typeof UI.renderProfileSwitcher === "function") UI.renderProfileSwitcher();
      showView(view);
    },
    async switchProfile(id) {
      const res = await Focus.Profiles.switchProfile(id);
      if (!res || !res.ok) {
        Focus.UI.toast((res && res.message) || t("profiles.err.switchFailed"), "warn", 5000);
        return res;
      }
      if (!res.unchanged) {
        App.refreshAfterProfileChange();
        Focus.UI.toast(t("profiles.toast.switched", { name: res.profile.name }), "success");
      }
      return res;
    }
  };

  /* ---------------- on-demand vendor libs ---------------- */

  /* Heavy scripts (SheetJS, pdfmake) are NOT render-blocking anymore: they
   * load lazily the first time an export/import needs them, so boot paints
   * with the right theme right away. Files are local, so the one-time load
   * is fast and works fully offline. The PDF runtime is loaded by
   * Focus.PdfLoader only after the user confirms an export. */
  const LIB_URLS = {
    xlsx: ["app/lib/xlsx.full.min.js"]
  };
  const libState = {};
  function loadScript(src) {
    if (libState[src]) return libState[src];
    libState[src] = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(t("shell.boot.loadScriptFailed", { src })));
      document.head.appendChild(el);
    }).catch((e) => { delete libState[src]; throw e; });
    return libState[src];
  }
  async function ensureLibs(names) {
    for (const n of names) {
      if (n === "xlsx" && window.XLSX) continue;
      for (const src of LIB_URLS[n] || []) await loadScript(src);
    }
  }
  App.ensureLibs = ensureLibs;

  /* ---------------- boot ---------------- */

  /* A storage upgrade can wait forever behind an older Focus tab that is
   * still open in another tab or window. The page then looks frozen with no
   * message. Show a clear notice instead; boot continues by itself as soon as
   * that tab closes or reloads. */
  function showBootNotice() {
    if (document.getElementById("bootNotice")) return;
    const box = document.createElement("div");
    box.id = "bootNotice";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(10,14,24,.72);padding:24px;";
    box.innerHTML =
      '<div style="max-width:460px;background:#1b2233;color:#e8edf7;border:1px solid #3a4763;border-radius:14px;padding:22px 24px;font:15px/1.5 system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.45)">' +
      '<h2 style="margin:0 0 10px;font-size:18px">' + Focus.UI.esc(t("shell.boot.noticeTitle")) + '</h2>' +
      '<p style="margin:0 0 14px">' + Focus.UI.esc(t("shell.boot.noticeBody")) + '</p>' +
      '<button type="button" id="bootNoticeReload" style="background:#4f7cff;color:#fff;border:0;border-radius:9px;padding:10px 16px;font:inherit;font-weight:600;cursor:pointer">' + Focus.UI.esc(t("shell.boot.reload")) + '</button>' +
      '</div>';
    document.body.appendChild(box);
    const btn = document.getElementById("bootNoticeReload");
    if (btn) btn.addEventListener("click", () => window.location.reload());
  }

  function hideBootNotice() {
    const box = document.getElementById("bootNotice");
    if (box) box.remove();
  }

  async function boot() {
    // Use the cached language for the early boot notice before IndexedDB
    // finishes opening; the stored preference is applied below.
    if (I()) {
      let early = "en";
      try {
        const cached = JSON.parse(localStorage.getItem("focus:prefs") || "{}");
        if (cached && cached.language === "es") early = "es";
      } catch (e) { /* default to English */ }
      I().init(early);
    }
    window.addEventListener("focus:storage-blocked", showBootNotice);
    // If the open request waits silently (a pending upgrade from an older
    // tab), show the same notice after a short delay.
    const noticeTimer = setTimeout(showBootNotice, 2500);
    try {
      await Focus.Store.init();
    } catch (e) {
      clearTimeout(noticeTimer);
      hideBootNotice();
      const msg = t("shell.boot.storageUnavailable", { error: (e && e.message ? e.message : e) });
      document.getElementById("pageSubtitle").textContent = msg;
      console.error("[Focus] Storage unavailable:", e);
      try { Focus.UI.toast(msg, "error", 7000); } catch (e2) { /* message stays visible in the subtitle */ }
      return;
    }
    clearTimeout(noticeTimer);
    hideBootNotice();

    // No profile yet: create the first profile before any view or tour.
    // Existing installations migrate all personal data into this profile.
    if (Focus.Store.needsProfileSetup) {
      const setupLang = Focus.Store.setupLanguage === "es" ? "es" : "en";
      const tr0 = I();
      if (tr0) {
        tr0.init(setupLang);
        tr0.applyTranslations(document);
        try { document.title = tr0.t("meta.title"); } catch (e) { /* non-fatal */ }
      }
      if (Focus.UI && typeof Focus.UI.openProfileSetup === "function") {
        Focus.UI.openProfileSetup(Focus.Store.needsProfileSetup, () => {
          try { window.location.reload(); } catch (e) { /* file:// safe */ }
        });
      }
      return;
    }

    // Localization: default English, restore the saved preference, and wire
    // persistence + immediate in-place refresh before the first render.
    const tr = I();
    if (tr) {
      tr.init(Focus.Store.settings.language === "es" ? "es" : "en");
      tr.setPersistHandler((lang) => {
        const next = lang === "es" ? "es" : "en";
        Focus.Store.settings.language = next;
        return Focus.Store.setSetting("language", next);
      });
      tr.onChange(() => syncLanguageUI());
      tr.applyTranslations(document);
      try { document.title = tr.t("meta.title"); } catch (e) { /* non-fatal */ }
      tr.clearMissingKeys();
    }

    // Never show the backup reminder on the very first app launch. Existing
    // installs (seedVersion > 0 from a previous boot) count as returning.
    const returningUser = Focus.Store.settings.appOpenedBefore === true || (Focus.Store.settings.seedVersion || 0) > 0;
    App._suppressBackupReminder = !returningUser;
    if (Focus.Store.settings.appOpenedBefore !== true) {
      try { await Focus.Store.setSetting("appOpenedBefore", true); } catch (e) { /* best effort */ }
    }

    initTheme();
    initNav();
    initYearControl();
    initQuickAdd();
    initGlobalDelegation();
    if (Focus.UI && typeof Focus.UI.initProfilesUI === "function") Focus.UI.initProfilesUI();
    if (Focus.UI && typeof Focus.UI.renderProfileSwitcher === "function") Focus.UI.renderProfileSwitcher();

    // Open on the real current year every time so the top-bar year picker,
    // annual milestones, analytics and every year-scoped view start on today's
    // year instead of a year saved in an earlier session.
    const y = new Date().getFullYear();
    const savedYear = Number(Focus.Store.settings.selectedYear);
    Focus.Store.settings.selectedYear = y;
    populateYearSelect(y);
    if (savedYear !== y) {
      try { await Focus.Store.setSetting("selectedYear", y); } catch (e) { /* best effort */ }
    }

    // view from hash
    const v = location.hash.replace("#/", "");
    showView(VIEW_META[v] ? v : "dashboard"); // also triggers the backup banner check
    rescheduleWorkoutReminder();

    // PWA: register the offline app shell on HTTPS / secure localhost only.
    // Skipped silently on file:// and unsupported browsers; never blocks boot.
    if (Focus.Pwa && typeof Focus.Pwa.init === "function") {
      Focus.Pwa.init().catch((e) => console.warn("[Focus] PWA init failed:", e));
    }

    // First-visit onboarding: once per profile, after the first render.
    // Never blocks boot; safe no-op when Driver.js is missing.
    setTimeout(() => {
      try { if (Focus.Onboarding) Focus.Onboarding.maybeAutoStart(); } catch (e) { /* tour is optional */ }
    }, 600);

    // A mutation that fires while a modal is open must not rebuild the page
    // underneath the dialog; remember it and flush on modal close instead.
    let renderPending = false;
    Focus.Store.onChange(() => {
      if (!document.getElementById("modalBackdrop").hidden) { renderPending = true; return; }
      renderCurrent();
    });
    App.flushRender = () => {
      if (renderPending && document.getElementById("modalBackdrop").hidden) {
        renderPending = false;
        renderCurrent();
      }
    };
    // Recovery reconciliation: MISSED days are derived at render time, so
    // when the app regains visibility after days away (or midnight passes
    // while it is open) a re-render picks up newly finished days. Skipped
    // while a modal is open, like store-driven refreshes.
    let lastSeenDay = S().todayISO();
    const refocus = () => {
      if (document.hidden || !document.getElementById("modalBackdrop").hidden) return;
      const now = S().todayISO();
      if (now === lastSeenDay) return;
      const prevYear = Number(lastSeenDay.slice(0, 4));
      const nowYear = Number(now.slice(0, 4));
      lastSeenDay = now;
      const selected = Number(Focus.Store.settings.selectedYear);
      // A year rollover while the app stays open moves the default year
      // forward too, unless the user deliberately chose a historical year.
      if (nowYear !== prevYear && (!selected || selected === prevYear)) {
        App.setYear(nowYear).catch(() => renderCurrent());
      } else {
        renderCurrent();
      }
    };
    document.addEventListener("visibilitychange", refocus);
    window.addEventListener("focus", refocus);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const openPlanMenu = document.querySelector("details.mw-plan-options[open], details.mw-plan-picker[open]");
        const openEmoji = document.querySelector(".emoji-grid:not([hidden])");
        if (openPlanMenu) {
          openPlanMenu.open = false;
          openPlanMenu.querySelector("summary")?.focus({ preventScroll: true });
        } else if (openEmoji) {
          const picker = openEmoji.id.replace(/EmojiGrid$/, "");
          closeEmojiPickers(null);
          document.getElementById(picker + "EmojiToggle")?.focus({ preventScroll: true });
        } else if (!document.getElementById("modalBackdrop").hidden) {
          Focus.UI.closeModal();
        }
      }
      if (e.key === "Escape" && !document.getElementById("chartTooltip").hidden) Focus.Charts.hideTip();
    });

    window.addEventListener("hashchange", () => {
      const v = location.hash.replace("#/", "");
      if (VIEW_META[v]) showView(v);
    });
  }

  /* Curated color-theme ids (mirrors Focus.UI.COLOR_THEMES). */
  const COLOR_THEME_IDS = ["ember", "focus-classic", "monokai", "pulse", "forest", "cyan"];

  function currentCthemeId() {
    const raw = Focus.Store.settings.ctheme;
    const id = raw === "blaze" || raw === "custom" ? "cyan" : raw; // retired Blaze/Custom → Cyan
    return COLOR_THEME_IDS.includes(id) ? id : "ember";
  }

  /** Apply a color theme (all palettes live in CSS tokens). */
  function applyCtheme(id) {
    document.documentElement.setAttribute("data-ctheme", id);
  }

  /** Pick a color theme. Mouse clicks collapse the picker; arrow-key radio
   *  navigation keeps it open so focus can move through the remaining cards. */
  function selectCtheme(next, opts) {
    if (!next || !COLOR_THEME_IDS.includes(next)) return;
    applyCtheme(next);
    Focus.UI.state.cthemeOpen = !!(opts && opts.keepOpen);
    Focus.Store.setSetting("ctheme", next).then(() => {
      const meta = Focus.UI.COLOR_THEMES.find((th) => th.id === next);
      Focus.UI.toast(t("shell.theme.selected", { name: meta ? meta.name : next }));
    });
    renderCurrent();
  }

  function applyMotionPref() {
    document.documentElement.classList.toggle("no-anim", Focus.Store.settings.animations === false);
  }

  /* Daily workout reminder: one Notification at the configured time, then
   *  rescheduled for the next day. Never throws — reminders must not break boot. */
  let workoutReminderTimer = null;
  function rescheduleWorkoutReminder() {
    if (workoutReminderTimer) { clearTimeout(workoutReminderTimer); workoutReminderTimer = null; }
    try {
      const s = Focus.Store.settings;
      if (!s || s.workoutReminder !== true) return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const m = /^(\d{2}):(\d{2})$/.exec(s.workoutReminderTime || "");
      if (!m) return;
      const now = new Date();
      const next = new Date(now);
      next.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (next <= now) next.setDate(next.getDate() + 1);
      workoutReminderTimer = setTimeout(() => {
        try {
          const n = new Notification(t("shell.reminder.title"), { body: t("shell.reminder.body") });
          n.onclick = () => window.focus();
        } catch (e) { /* notifications unavailable here */ }
        rescheduleWorkoutReminder();
      }, Math.min(next - now, 2147483647));
    } catch (e) { /* never break the app for a reminder */ }
  }

  function initTheme() {
    const sysPref = () => (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    const rawTheme = Focus.Store.settings.theme;
    // No valid saved preference yet -> dark. Explicit light/dark/system values
    // (including legacy installs that saved "system") are preserved.
    let saved = (rawTheme === "light" || rawTheme === "dark" || rawTheme === "system") ? rawTheme : "dark";
    if (saved !== rawTheme) Focus.Store.setSetting("theme", saved);
    document.documentElement.setAttribute("data-theme", saved === "system" ? sysPref() : saved);
    // Color theme: unknown ids (typos, future removals) fall back to Ember.
    const ctheme = currentCthemeId();
    if (Focus.Store.settings.ctheme !== ctheme) Focus.Store.setSetting("ctheme", ctheme);
    applyCtheme(ctheme);
    applyMotionPref();
    // Follow OS theme changes live while in System mode.
    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      const onChange = () => {
        if (Focus.Store.settings.theme === "system") {
          document.documentElement.setAttribute("data-theme", mq.matches ? "light" : "dark");
        }
      };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* ---------------- navigation ---------------- */

  function initNav() {
    document.querySelectorAll(".nav-item, .bottom-nav-item").forEach((btn) => {
      btn.addEventListener("click", () => showView(btn.dataset.view));
    });
    const toggleProfile = () => {
      if (Focus.UI && typeof Focus.UI.toggleProfilePopover === "function") Focus.UI.toggleProfilePopover();
    };
    ["profileSwitcherBtn", "appbarProfileBtn"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", toggleProfile);
    });
    const toolsBtn = document.getElementById("appbarToolsBtn");
    if (toolsBtn) toolsBtn.addEventListener("click", () => toggleSecondaryView("tools"));
    const settingsBtn = document.getElementById("appbarSettingsBtn");
    if (settingsBtn) settingsBtn.addEventListener("click", () => toggleSecondaryView("settings"));
    document.getElementById("quickAddBtn").addEventListener("click", () => Focus.UI.openWorkoutForm({ date: S().todayISO() }));
  }

  /** Open a secondary view from the top app bar; tapping the active icon
   *  again returns to the current primary section without changing it. */
  function toggleSecondaryView(name) {
    if (App.currentView === name) showView(App.primaryView || "dashboard");
    else showView(name);
  }

  function isPhoneViewport() {
    try { return window.matchMedia("(max-width: 767px)").matches; }
    catch (e) { return window.innerWidth < 768; }
  }

  function showView(name, options) {
    const forTour = !!(options && options.forTour);
    const keepCal = !!(options && options.keepCal);
    App.currentView = name;
    const isPrimary = PRIMARY_VIEWS.indexOf(name) >= 0;
    if (isPrimary) App.primaryView = name;
    if (name === "dashboard") Focus.UI.markDashEnter(); // staggered card entrance
    // Entering My Workouts always starts from the configured default plan;
    // picking another plan is a temporary view choice, never a default change.
    if (name === "myworkouts") Focus.UI.state.mwPlanId = null;
    // Phones open the Calendar on the current month instead of the year grid:
    // the current month card sits far down a single-column list (e.g. December).
    // Explicit month/day jumps keep their target via keepCal.
    if (name === "calendar" && !forTour && !keepCal && isPhoneViewport()) {
      Focus.UI.state.calMode = "month";
      Focus.UI.state.calMonth = new Date().getMonth() + 1;
      Focus.UI.state.calDay = null;
    }
    Focus.UI.closeInfoPopover(); // drop any open ⓘ popover when leaving the view
    document.querySelectorAll(".nav-item").forEach((b) => {
      const active = b.dataset.view === name;
      b.classList.toggle("is-active", active);
      if (active) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    // Secondary views (Tools, Settings, Data) have their own nav entry; clear
    // the bottom-nav highlight so the previous primary section is not left active.
    document.querySelectorAll(".bottom-nav-item").forEach((b) => {
      const active = b.dataset.view === name;
      b.classList.toggle("is-active", active);
      if (active) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    [["appbarToolsBtn", "tools"], ["appbarSettingsBtn", "settings"]].forEach(([id, view]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const active = name === view;
      btn.classList.toggle("is-active", active);
      if (active) btn.setAttribute("aria-current", "page"); else btn.removeAttribute("aria-current");
    });
    document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== "view-" + name));
    const tr = I();
    const titleKey = viewTitleKey(name, "title");
    const subKey = viewTitleKey(name, "subtitle");
    document.getElementById("pageTitle").textContent = (tr && tr.hasKey(titleKey)) ? tr.t(titleKey) : VIEW_META[name][0];
    document.getElementById("pageSubtitle").textContent = (tr && tr.hasKey(subKey)) ? tr.t(subKey) : VIEW_META[name][1];
    // The year picker + Add Workout belong on data-driven views; hide them on
    // Settings and Data where they'd just sit there doing nothing.
    document.getElementById("topbarRight").hidden = name === "settings" || name === "data" || name === "myworkouts";
    if (!forTour && location.hash !== "#/" + name) {
      try { history.replaceState(null, "", "#/" + name); } catch (e) { /* file:// safe */ }
    }
    // Remember the last valid view of the active profile (never modals or
    // onboarding screens: only real navigable views reach showView). Tour
    // navigation keeps the user's saved lastView untouched.
    if (!forTour && Focus.Store && Focus.Store.ready && VIEW_META[name] && Focus.Store.getActiveProfile()) {
      Promise.resolve(Focus.Store.setSetting("lastView", name)).catch(() => { /* best effort */ });
    }
    renderCurrent();
    // Surface the backup-reminder banner when the dashboard is shown (gated by
    // the once-per-day stamp inside maybeShowBackupReminder). Tour navigation
    // never triggers the daily reminder.
    if (name === "dashboard" && !forTour) App.maybeShowBackupReminder();
  }

  function renderCurrent() {
    const v = App.currentView;
    if (v === "dashboard") Focus.UI.renderDashboard();
    else if (v === "calendar") Focus.UI.renderCalendar();
    else if (v === "progress") Focus.UI.renderProgress();
    else if (v === "analytics") Focus.UI.renderAnalytics();
    else if (v === "myworkouts") Focus.UI.renderMyWorkouts();
    else if (v === "data") Focus.UI.renderData();
    else if (v === "tools") Focus.UI.renderTools();
    else if (v === "settings") Focus.UI.renderSettings();
  }

  /* ---------------- year control ---------------- */

  function yearPickerYearsNow() {
    return S().yearPickerYears(Focus.Store.workouts, Focus.Store.measurements);
  }

  function syncYearNav(current) {
    const years = yearPickerYearsNow();
    const prev = document.getElementById("yearPrev");
    const next = document.getElementById("yearNext");
    if (prev) prev.disabled = S().adjacentYear(years, current, -1) == null;
    if (next) next.disabled = S().adjacentYear(years, current, 1) == null;
  }

  function populateYearSelect(current) {
    const sel = document.getElementById("yearSelect");
    if (!sel) return;
    const years = yearPickerYearsNow().slice().reverse();
    let selected = Number(current);
    if (!years.includes(selected)) selected = new Date().getFullYear();
    sel.innerHTML = years.map((y) => `<option value="${y}" ${y === selected ? "selected" : ""}>${y}</option>`).join("");
    sel.value = String(selected);
    syncYearNav(selected);
  }

  function stepYear(delta) {
    const target = S().adjacentYear(yearPickerYearsNow(), App.year(), delta);
    if (target != null) App.setYear(target);
  }

  function initYearControl() {
    const sel = document.getElementById("yearSelect");
    if (!sel) return;
    sel.addEventListener("change", () => App.setYear(sel.value));
    const prev = document.getElementById("yearPrev");
    const next = document.getElementById("yearNext");
    if (prev) prev.addEventListener("click", () => stepYear(-1));
    if (next) next.addEventListener("click", () => stepYear(1));
    populateYearSelect(App.year());
  }

  /* ---------------- quick add (dashboard inline) ---------------- */

  /** Renumber quick-add measurement rows after one is removed, keeping the
   *  typed values: ids, labels and data-row indexes must stay consistent. */
  function reindexQaMeasRows(rowsEl) {
    Array.from(rowsEl.querySelectorAll('.qa-meas-row')).forEach((row, i) => {
      const id = 'qm' + (i === 0 ? '' : i + 1);
      row.dataset.qaRow = String(i);
      const labels = row.querySelectorAll('label');
      const fields = [
        ['.qm-type', 'Type', 'Measurement'],
        ['.qm-value', 'Value', 'Value'],
        ['.qm-unit', 'Unit', 'Unit']
      ];
      fields.forEach(([selector, suffix, text], li) => {
        const input = row.querySelector(selector);
        if (input) input.id = id + suffix;
        if (labels[li]) {
          labels[li].textContent = li === 0 ? Focus.UI.qaMeasRowLabel(i) : (li === 1 ? t("shell.quickAdd.valueLabel") : t("shell.quickAdd.unitLabel"));
          labels[li].setAttribute('for', id + suffix);
        }
      });
      const custom = row.querySelector('.qm-custom');
      if (custom) custom.id = id + 'CustomType';
      const customUnit = row.querySelector('.qm-custom-unit');
      if (customUnit) customUnit.id = id + 'CustomUnit';
    });
  }

  function initQuickAdd() {
    document.addEventListener("submit", (e) => {
      if (e.target.id !== "quickAddForm") return;
      e.preventDefault();
      const f = e.target;
      if (!f.date.value) f.date.value = S().todayISO();
      const read = Focus.UI.readWorkoutForm(f);
      if (read.error) {
        Focus.UI.toast(read.error, "warn");
        if (read.field) {
          const target = read.field === "type" ? f.querySelector("#qaPickerToggle") : f.elements[read.field];
          if (target && typeof target.focus === "function") target.focus();
        }
        return;
      }
      Focus.Store.addWorkout(read.data).then(() => {
        Focus.UI.toast(t("shell.quickAdd.workoutAdded"));
        // The successful save re-renders the Dashboard, replacing the form and
        // its inputs; clear and focus the live controls, not the old nodes.
        const liveForm = document.getElementById("quickAddForm");
        if (!liveForm) return;
        const duration = liveForm.querySelector("#qaDuration");
        const calories = liveForm.querySelector("#qaCalories");
        const notes = liveForm.querySelector("#qaNotes");
        if (duration) duration.value = "";
        if (calories) calories.value = "";
        if (notes) notes.value = "";
        if (calories) calories.focus();
      }).catch((e) => Focus.UI.toast((e && e.message) || t("shell.quickAdd.saveWorkoutFailed"), "warn"));
    });

    // quick add: rest day (validated by the recovery engine, notes optional)
    document.addEventListener("submit", (e) => {
      if (e.target.id !== "quickRestForm") return;
      e.preventDefault();
      const f = e.target;
      if (!f.date.value) f.date.value = S().todayISO();
      if (f.date.value > S().todayISO()) { Focus.UI.toast(t("shell.quickAdd.restFuture"), "warn"); return; }
      const notes = f.notes ? f.notes.value.trim().slice(0, 500) : "";
      Focus.Store.addRest({ date: f.date.value, notes }).then((res) => {
        if (!res || !res.ok) { Focus.UI.toast((res && res.message) || t("shell.quickAdd.restInvalid"), "warn"); return; }
        Focus.UI.toast(t("shell.quickAdd.restAdded"));
        if (f.notes) f.notes.value = "";
        renderCurrent();
      });
    });

    document.addEventListener("change", (e) => {
      if (e.target.classList.contains("qm-type")) {
        // Each measurement row owns its custom-name input and unit select.
        const row = e.target.closest(".qa-meas-row");
        const custom = row && row.querySelector(".qm-custom");
        if (custom) custom.style.display = e.target.value === "__custom__" ? "" : "none";
        const unit = row && row.querySelector(".qm-unit");
        const unitCustom = row && row.querySelector(".qm-custom-unit");
        const pickedType = e.target.value === "__custom__" ? "" : e.target.value;
        if (unit) {
          const nextUnit = Focus.UI.unitDefault(pickedType);
          unit.innerHTML = Focus.UI.unitOptsHTML(nextUnit, Focus.UI.isCustomMeasurementType(pickedType));
          if (unitCustom) { unitCustom.value = ""; unitCustom.style.display = "none"; }
        }
        const measInput = row && row.querySelector(".qm-value");
        if (measInput && Focus.UI.syncMeasurementLimit) Focus.UI.syncMeasurementLimit(measInput, pickedType, unit ? unit.value : "");
      }
      if (e.target.classList.contains("qm-unit")) {
        const row = e.target.closest(".qa-meas-row");
        const sel = row && row.querySelector(".qm-type");
        const custom = row && row.querySelector(".qm-custom");
        const unitCustom = row && row.querySelector(".qm-custom-unit");
        if (unitCustom) unitCustom.style.display = e.target.value === Focus.UI.CUSTOM_UNIT ? "" : "none";
        const type = sel ? (sel.value === "__custom__" ? (custom ? custom.value.trim() : "") : sel.value) : "";
        const measInput = row && row.querySelector(".qm-value");
        const unitVal = Focus.UI.readMeasurementUnit ? Focus.UI.readMeasurementUnit(e.target, unitCustom) : e.target.value;
        if (measInput && Focus.UI.syncMeasurementLimit) Focus.UI.syncMeasurementLimit(measInput, type, unitVal);
      }
      if (e.target.id === "anaA") { Focus.UI.setAnalyticsYear("A", e.target.value); renderCurrent(); }
      if (e.target.id === "anaB") { Focus.UI.setAnalyticsYear("B", e.target.value); renderCurrent(); }
      if (e.target.id === "mwExSort") { Focus.UI.state.mwExSort = e.target.value; Focus.UI.refreshMwExList(); }
      if (e.target.id === "mwExMuscle") { Focus.UI.state.mwExMuscle = e.target.value; Focus.UI.refreshMwExList(); }
      if (e.target.id === "mwExArchived") { Focus.UI.state.mwExArchived = e.target.checked; Focus.UI.refreshMwExList(); }
      if (e.target.id === "mwExFavorites") { Focus.UI.state.mwExFavorites = e.target.checked; Focus.UI.refreshMwExList(); }
      if (e.target.id === "mwGrArchived") { Focus.UI.state.mwGrArchived = e.target.checked; Focus.UI.refreshMwGrList(); }
      if (e.target.id === "mwGrFavorites") { Focus.UI.state.mwGrFavorites = e.target.checked; Focus.UI.refreshMwGrList(); }
    });

    // quick add: switch between workout and measurement modes (persisted so
    // re-renders keep the same tab active)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-qamode]");
      if (!btn) return;
      Focus.UI.state.qaMode = btn.dataset.qamode;
      document.querySelectorAll("[data-qamode]").forEach((b) => {
        const active = b.dataset.qamode === Focus.UI.state.qaMode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      const wf = document.getElementById("quickAddForm");
      const mf = document.getElementById("quickMeasForm");
      const rf = document.getElementById("quickRestForm");
      if (wf) wf.hidden = Focus.UI.state.qaMode !== "workout";
      if (mf) mf.hidden = Focus.UI.state.qaMode !== "measurement";
      if (rf) rf.hidden = Focus.UI.state.qaMode !== "rest";
    });

    // quick add: append another measurement row (same date, sensible type)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="add-meas-row"]');
      if (!btn) return;
      e.preventDefault();
      const rows = document.getElementById("qaMeasRows");
      if (!rows) return;
      const types = Focus.UI.state.qaMeasTypes || ["Weight"];
      // Weight is usually logged with waist, so a Weight row suggests Waist next.
      const next = types[types.length - 1] === "Weight" ? "Waist" : "Weight";
      types.push(next);
      Focus.UI.state.qaMeasTypes = types;
      rows.insertAdjacentHTML("beforeend", Focus.UI.quickMeasRowHTML(types.length - 1, next));
      Focus.UI.updateQaMeasSubmit(rows);
      const added = rows.lastElementChild && rows.lastElementChild.querySelector(".qm-value");
      if (added) added.focus();
    });

    // close an open emoji grid when clicking anywhere outside of it
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".emoji-grid, .emoji-toggle")) closeEmojiPickers(null);
    });

    // quick add: drop an extra measurement row added by mistake
    document.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="remove-meas-row"]');
      if (!btn) return;
      e.preventDefault();
      const rowsEl = document.getElementById("qaMeasRows");
      const row = btn.closest(".qa-meas-row");
      if (!rowsEl || !row) return;
      const index = Number(row.dataset.qaRow);
      if (index === 0) return; // the first row always stays
      row.remove();
      const types = Focus.UI.state.qaMeasTypes || ["Weight"];
      types.splice(index, 1);
      Focus.UI.state.qaMeasTypes = types.length ? types : ["Weight"];
      reindexQaMeasRows(rowsEl);
      Focus.UI.updateQaMeasSubmit(rowsEl);
    });

    // quick add: measurement form submit — every filled row saves in one go
    document.addEventListener("submit", (e) => {
      if (e.target.id !== "quickMeasForm") return;
      e.preventDefault();
      const f = e.target;
      const date = f.date.value || S().todayISO();
      if (!date) { Focus.UI.toast(t("shell.quickAdd.pickDate"), "warn"); return; }
      if (date > S().todayISO()) { Focus.UI.toast(t("shell.quickAdd.measFuture"), "warn"); return; }
      const rows = Array.from(f.querySelectorAll(".qa-meas-row"));
      const readRow = (row, index) => {
        const sel = row.querySelector(".qm-type");
        const type = sel.value === "__custom__" ? (row.querySelector(".qm-custom").value || "").trim() : sel.value;
        const unitSel = row.querySelector(".qm-unit");
        return {
          type,
          unit: Focus.UI.readMeasurementUnit(unitSel, row.querySelector(".qm-custom-unit")),
          unitRaw: unitSel.value,
          raw: row.querySelector(".qm-value").value,
          row, index
        };
      };

      const entries = [];
      const skipped = [];
      for (const [rowIndex, row] of rows.entries()) {
        const r = readRow(row, rowIndex);
        if (r.raw === "" || r.raw == null) { skipped.push(r); continue; }
        if (!r.type) { Focus.UI.toast(t("shell.quickAdd.nameCustomMeasurement"), "warn"); return; }
        if (r.unitRaw === Focus.UI.CUSTOM_UNIT && !r.unit) { Focus.UI.toast(t("shell.forms.customUnitRequired"), "warn"); return; }
        const rangeErr = Focus.UI.measurementRangeError(r.type, r.raw, r.unit);
        if (rangeErr) { Focus.UI.toast(rangeErr, "warn"); return; }
        const value = Number(r.raw);
        entries.push({ date, type: r.type, value, unit: r.unit, notes: "" });
      }

      // Nothing at all to save: remind instead of failing silently.
      if (!entries.length) {
        Focus.UI.openModal(`
          <h2>${Focus.UI.esc(t("shell.quickAdd.emptyTitle"))}</h2>
          <p class="modal-sub">${Focus.UI.esc(t(rows.length > 1 ? "shell.quickAdd.emptyBodyMultiple" : "shell.quickAdd.emptyBodySingle"))}</p>
          <div class="modal-actions"><button class="btn btn-primary" data-close>${Focus.UI.esc(t("shell.quickAdd.gotIt"))}</button></div>`);
        const first = document.querySelector("#quickMeasForm .qm-value");
        if (first) first.focus();
        return;
      }

      const commit = () => {
        // Remember the chosen types so the rows survive the re-render after saving.
        Focus.UI.state.qaMeasTypes = rows.map((row) => {
          const sel = row.querySelector(".qm-type");
          return sel.value === "__custom__" ? "Weight" : sel.value;
        });
        Promise.all(entries.map((entry) => Focus.Store.addMeasurement(entry))).then(() => {
          Focus.UI.toast(t("shell.quickAdd.measAdded", { count: entries.length }));
          const first = document.querySelector("#quickMeasForm .qm-value");
          if (first) first.focus();
        }).catch((e) => Focus.UI.toast((e && e.message) || t("shell.quickAdd.saveMeasurementsFailed"), "warn"));
      };

      // Mixed rows: some filled, some left blank — confirm before dropping the blanks.
      if (skipped.length) {
        const filled = entries.map((entry) => `${displayMeasType(entry.type)} ${S().fmtNum(entry.value, 1)}${entry.unit ? " " + entry.unit : ""}`).join(" + ");
        // Rows can share a type, so name the row position too.
        const one = skipped.length === 1;
        const blank = skipped.map((r) => t("shell.quickAdd.skippedRow", { row: r.index + 1, type: r.type ? displayMeasType(r.type) : t("shell.quickAdd.noType") })).join(", ");
        Focus.UI.confirmDialog({
          title: t("shell.quickAdd.skippedTitle"),
          message: t(one ? "shell.quickAdd.skippedMessage.one" : "shell.quickAdd.skippedMessage.other", { filled, blank }),
          confirmLabel: t(entries.length === 1 ? "shell.quickAdd.confirmAdd.one" : "shell.quickAdd.confirmAdd.other"),
          danger: false,
          onConfirm: commit
        });
        return;
      }

      commit();
    });
  }

  /* ---------------- global actions ---------------- */

  /** Refresh the collapsed picker summary (mini badges / "Select types…"). */
  function updateTypeSummary(picker) {
    const hidden = document.getElementById(picker + "Type");
    const value = document.getElementById(picker + "PickerValue");
    if (!hidden || !value) return;
    value.innerHTML = U().typeSummaryHTML(hidden.value || "");
  }

  /** Open or close the custom-type emoji grid (collapsed by default). */
  function setEmojiPickerOpen(picker, open) {
    const btn = document.getElementById(picker + "EmojiToggle");
    const grid = document.getElementById(picker + "EmojiGrid");
    if (!btn || !grid) return;
    grid.hidden = !open;
    btn.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
    const card = grid.closest(".quick-add");
    if (card) card.classList.toggle("is-emoji-open", open);
    if (open) grid.querySelector(".emoji-opt.is-on")?.focus({ preventScroll: true });
  }

  function closeEmojiPickers(except) {
    document.querySelectorAll(".emoji-grid:not([hidden])").forEach((grid) => {
      const picker = grid.id.replace(/EmojiGrid$/, "");
      if (except && picker === except) return;
      setEmojiPickerOpen(picker, false);
    });
  }

  function initGlobalDelegation() {
    document.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;
      const action = target.dataset.action;
      const id = target.dataset.id;
      const planMenu = target.closest("details.mw-plan-options");
      if (planMenu) planMenu.open = false;

      switch (action) {
        case "goto":
          showView(target.dataset.view);
          break;
        case "profiles-toggle":
          if (Focus.UI && typeof Focus.UI.toggleProfilePopover === "function") Focus.UI.toggleProfilePopover();
          break;
        case "profiles-manage":
          if (Focus.UI && typeof Focus.UI.closeProfilePopover === "function") Focus.UI.closeProfilePopover();
          Focus.UI.state.settingsTab = "profiles";
          showView("settings");
          break;
        case "profile-switch": {
          const pid = target.dataset.id;
          if (Focus.UI && typeof Focus.UI.closeProfilePopover === "function") Focus.UI.closeProfilePopover();
          if (pid && window.Focus.Profiles) App.switchProfile(pid);
          break;
        }
        case "profile-create":
          if (Focus.UI && typeof Focus.UI.openProfileForm === "function") Focus.UI.openProfileForm(null);
          break;
        case "profile-edit": {
          const profEdit = window.Focus.Profiles && window.Focus.Profiles.getById(id);
          if (profEdit && Focus.UI.openProfileForm) Focus.UI.openProfileForm(profEdit);
          break;
        }
        case "profile-delete": {
          const profDel = window.Focus.Profiles && window.Focus.Profiles.getById(id);
          if (profDel && Focus.UI.openDeleteProfileModal) Focus.UI.openDeleteProfileModal(profDel);
          break;
        }
        case "set-language": {
          const lang = target.dataset.language;
          if (lang === "en" || lang === "es") App.setLanguage(lang);
          break;
        }
        case "replay-tour":
          if (Focus.Onboarding) Focus.Onboarding.startTour({ manual: true });
          break;
        case "quick-add": {
          const date = target.dataset.date || S().todayISO();
          Focus.UI.openWorkoutForm({ date });
          break;
        }
        case "toggle-type": {
          // multi-select workout type chips: keep the joined value in the
          // form's hidden input so submits read it like the old select did.
          const picker = target.dataset.picker;
          const typeVal = target.dataset.type;
          const hidden = document.getElementById(picker + "Type");
          if (!hidden) break;
          const cur = new Set((hidden.value || "").split(",").map((s) => s.trim()).filter(Boolean));
          if (cur.has(typeVal)) cur.delete(typeVal); else cur.add(typeVal);
          hidden.value = Focus.Store.normalizeTypes(Array.from(cur).join(", "));
          document.querySelectorAll(`.type-chip[data-picker="${picker}"]`).forEach((c) => {
            c.classList.toggle("is-on", cur.has(c.dataset.type));
          });
          updateTypeSummary(picker);
          break;
        }
        case "toggle-picker": {
          // Expand/collapse the workout-type chip list (collapsed by default).
          const picker = target.dataset.picker;
          const body = document.getElementById(picker + "Picker");
          if (!body) break;
          const open = body.hidden;
          body.hidden = !open;
          target.classList.toggle("is-open", open);
          target.setAttribute("aria-expanded", open);
          if (open) body.querySelector(".type-chip")?.focus({ preventScroll: true });
          break;
        }
        case "toggle-emoji": {
          const picker = target.dataset.picker;
          const grid = document.getElementById(picker + "EmojiGrid");
          if (!grid) break;
          const open = grid.hidden;
          closeEmojiPickers(null);
          setEmojiPickerOpen(picker, open);
          break;
        }
        case "pick-emoji": {
          const picker = target.dataset.picker;
          const emoji = Focus.Store.sanitizeTypeEmoji(target.dataset.emoji || "💪") || "💪";
          const hidden = document.getElementById(picker + "CustomEmoji");
          if (hidden) hidden.value = emoji;
          const current = document.getElementById(picker + "EmojiValue");
          if (current) current.textContent = emoji;
          const grid = document.getElementById(picker + "EmojiGrid");
          if (grid) {
            grid.querySelectorAll(".emoji-opt").forEach((opt) => {
              const on = opt.dataset.emoji === emoji;
              opt.classList.toggle("is-on", on);
              opt.setAttribute("aria-selected", String(on));
            });
          }
          setEmojiPickerOpen(picker, false);
          document.getElementById(picker + "EmojiToggle")?.focus({ preventScroll: true });
          break;
        }
        case "remove-type": {
          // Manage the picker list ONLY — hide a custom type everywhere.
          // This must never touch the current workout's selection: removing
          // a chip from the list is not the same as removing the type from
          // this workout (and silently emptying the selection would turn the
          // workout into "Other" on save).
          const picker = target.dataset.picker;
          const typeVal = target.dataset.type;
          const stg = Focus.Store.settings;
          const customTypes = (stg.customTypes || []).filter((x) => x !== typeVal);
          const removedTypes = [...(stg.removedTypes || []).filter((x) => x !== typeVal), typeVal];
          const meta = Object.assign({}, stg.customTypeMeta || {});
          delete meta[typeVal];
          Focus.Store.setSettings({ customTypes, removedTypes, customTypeMeta: meta });
          const container = document.getElementById(picker + "Picker");
          if (container) container.querySelectorAll(".type-chip").forEach((c) => { if (c.dataset.type === typeVal) c.remove(); });
          break;
        }
        case "add-type": {
          const picker = target.dataset.picker;
          const input = document.getElementById(picker + "CustomType");
          const name = (input ? input.value : "").trim().replace(/[,;]+/g, " ");
          if (!name) { if (input) input.focus(); break; }
          const hidden = document.getElementById(picker + "Type");
          const container = document.getElementById(picker + "Picker");
          if (!hidden || !container) break;
          // Persist the custom type so it shows up in every picker, together
          // with the user-chosen emoji (saved first so the chip below
          // renders with it instead of a second color dot).
          const stg = Focus.Store.settings;
          const customTypes = [...(stg.customTypes || []).filter((x) => x !== name), name];
          const removedTypes = (stg.removedTypes || []).filter((x) => x !== name);
          const emojiSel = document.getElementById(picker + "CustomEmoji");
          const emoji = Focus.Store.sanitizeTypeEmoji(emojiSel && emojiSel.value ? emojiSel.value : "💪") || "💪";
          const meta = Object.assign({}, stg.customTypeMeta || {});
          meta[name] = { emoji };
          Focus.Store.setSettings({ customTypes, removedTypes, customTypeMeta: meta });
          const cur = new Set((hidden.value || "").split(",").map((s2) => s2.trim()).filter(Boolean));
          let exists = false;
          container.querySelectorAll(".type-chip").forEach((c) => { if (c.dataset.type === name) exists = true; });
          if (exists) {
            container.querySelectorAll(".type-chip").forEach((c) => { if (c.dataset.type === name) c.classList.add("is-on"); });
          } else {
            const st = Focus.UI.typeStyle(name);
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "type-chip is-on";
            chip.dataset.action = "toggle-type";
            chip.dataset.picker = picker;
            chip.dataset.type = name;
            chip.style.setProperty("--tc", st.color);
            chip.title = name;
            const dot = document.createElement("span");
            dot.className = "tcdot";
            chip.appendChild(dot);
            chip.appendChild(document.createTextNode(" " + st.emoji + " " + name));
            // Always attach the ✕ (CSS hides it while the chip is selected,
            // so it can only be used to manage the list, not the workout).
            const x = document.createElement("span");
            x.className = "type-chip-x";
            x.dataset.action = "remove-type";
            x.dataset.picker = picker;
            x.dataset.type = name;
            x.title = t("shell.types.removeFromList", { name });
            x.textContent = "✕";
            chip.appendChild(x);
            container.querySelector(".type-picker")?.appendChild(chip);
          }
          cur.add(name);
          hidden.value = Focus.Store.normalizeTypes(Array.from(cur).join(", "));
          if (input) input.value = "";
          updateTypeSummary(picker);
          break;
        }
        case "edit-workout": {
          const w = Focus.Store.workouts.find((x) => x.id === id);
          if (w) Focus.UI.openWorkoutForm(w);
          break;
        }
        case "delete-workout": {
          const w = Focus.Store.workouts.find((x) => x.id === id);
          if (!w) break;
          // Deleting a workout can invalidate later Rest Days under the
          // missed-streak rule — surface the impact, never silently delete.
          const R = window.Focus && window.Focus.Recovery;
          const sameDay = Focus.Store.workouts.filter((x) => x.date === w.date && x.id !== w.id);
          const impact = (R && !sameDay.length) ? R.impactOfWorkoutRemoval(w.date, Focus.Store.recoveryCtx()) : { ok: true, affected: [] };
          const message = impact.ok
            ? t("shell.delete.workoutMessage", { type: displayType(w.type), date: S().prettyDate(w.date) })
            : t(impact.affected.length === 1 ? "shell.delete.workoutRestImpact.one" : "shell.delete.workoutRestImpact.other", { dates: impact.affected.join(", ") });
          Focus.UI.confirmDialog({
            title: t("shell.delete.workoutTitle"),
            message,
            onConfirm: () => Focus.Store.deleteWorkout(id).then(() => {
              const refocus = () => { if (Focus.UI.refocusCalendarAfterMutation) Focus.UI.refocusCalendarAfterMutation("workout-deleted"); };
              refocus();
              setTimeout(refocus, 0);
              if (!impact.ok && impact.affected.length) {
                Promise.all(impact.affected.map((d) => Focus.Store.deleteRest(d))).then(() => {
                  Focus.UI.toast(t("shell.toast.workoutRestRemoved"));
                  refocus();
                  setTimeout(refocus, 0);
                });
              } else {
                Focus.UI.toast(t("shell.toast.workoutDeleted"));
              }
            }),
            confirmLabel: t("shell.common.delete")
          });
          break;
        }
        case "open-day-note":
          Focus.UI.openDayNote(target.dataset.date);
          break;
        case "add-measurement":
          Focus.UI.openMeasurementForm({ date: target.dataset.date || S().todayISO() });
          break;
        case "view-all-measurements":
          Focus.UI.openMeasurementList(target.dataset.type);
          break;
        case "edit-measurement": {
          const m = Focus.Store.measurements.find((x) => x.id === id);
          if (m) Focus.UI.openMeasurementForm(m);
          break;
        }
        case "delete-measurement": {
          const m = Focus.Store.measurements.find((x) => x.id === id);
          if (!m) break;
          // The deleted row may take focus with it when the store re-renders:
          // land on the selected type tab (or Add measurement) instead of body.
          const refocusProgress = () => {
            const view = document.getElementById("view-progress");
            if (!view || view.hidden) return;
            const active = document.activeElement;
            if (active && active !== document.body && view.contains(active)) return;
            const target = view.querySelector('#progressHead [role="tab"][aria-selected="true"]') ||
              view.querySelector('#progressHead [data-action="add-measurement"]');
            if (!target) return;
            try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* ignore */ } }
          };
          Focus.UI.confirmDialog({
            title: t("shell.delete.measurementTitle"),
            message: t("shell.delete.measurementMessage", { type: displayMeasType(m.type), date: S().prettyDate(m.date) }),
            onConfirm: () => Focus.Store.deleteMeasurement(id).then(() => {
              Focus.UI.toast(t("shell.toast.measurementDeleted"));
              refocusProgress();
              // Retry after any deferred store-driven re-render.
              setTimeout(refocusProgress, 0);
            }),
            confirmLabel: t("shell.common.delete")
          });
          break;
        }
        case "prog-type": {
          const type = target.dataset.type;
          Focus.UI.state.progType = type;
          renderCurrent();
          // The progress head is rebuilt on render: keep focus on the tab.
          const selectedTab = Array.from(document.querySelectorAll('#progressHead [role="tab"][data-action="prog-type"]')).find((x) => x.dataset.type === type);
          if (selectedTab) selectedTab.focus({ preventScroll: true });
          break;
        }
        case "prog-nav-prev":
          Focus.UI.state.progOffset = Math.max(0, Number(Focus.UI.state.progOffset) || 0) + 1;
          renderCurrent();
          break;
        case "prog-nav-current":
          Focus.UI.state.progOffset = 0;
          renderCurrent();
          break;
        case "prog-nav-next":
          Focus.UI.state.progOffset = Math.max(0, (Number(Focus.UI.state.progOffset) || 0) - 1);
          renderCurrent();
          break;
        case "prog-horizon":
          Focus.UI.state.progHorizon = target.value || target.dataset.horizon || "3M";
          Focus.UI.state.progOffset = 0;
          renderCurrent();
          break;
        case "set-theme": {
          const next = target.dataset.setTheme;
          if (next === "light" || next === "dark" || next === "system") {
            const resolved = next === "system"
              ? (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
              : next;
            document.documentElement.setAttribute("data-theme", resolved);
            Focus.Store.setSetting("theme", next);
            renderCurrent();
          }
          break;
        }
        case "settings-tab": {
          Focus.UI.state.settingsTab = target.dataset.tab;
          renderCurrent();
          break;
        }
        case "mw-tab": {
          Focus.UI.state.mwTab = target.dataset.tab;
          // Entering Daily Plans always loads the configured default plan.
          if (target.dataset.tab === "daily") Focus.UI.state.mwPlanId = null;
          renderCurrent();
          break;
        }
        case "mw-set-default": {
          if (id && window.Focus.MyWorkouts) {
            window.Focus.MyWorkouts.setDefaultPlan(id).then((res) => {
              if (!res.ok) Focus.UI.toast(res.message, "warn");
              else Focus.UI.toast(t("shell.toast.mainPlanUpdated"));
              renderCurrent();
            });
          }
          break;
        }
        case "mw-ex-create":
          Focus.UI.mwOpenExerciseForm(null);
          break;
        case "mw-ex-toggle":
          Focus.UI.mwToggleExerciseDetails(id);
          break;
        case "mw-ex-edit": {
          const ex = window.Focus.MyWorkouts.getExercise(id);
          if (ex) Focus.UI.mwOpenExerciseForm(ex);
          break;
        }
        case "mw-ex-delete":
          Focus.UI.mwDeleteExercise(id);
          break;
        case "mw-ex-archive":
          Focus.UI.mwArchiveExercise(id, target.dataset.fromModal === "1");
          break;
        case "mw-ex-favorite":
          Focus.UI.mwToggleExerciseFavorite(id);
          break;
        case "mw-ex-copy-video":
          if (id && window.Focus.UI.mwCopyExerciseVideo) window.Focus.UI.mwCopyExerciseVideo(id);
          break;
        case "mw-gr-create":
          Focus.UI.mwOpenGroupEditor(null);
          break;
        case "mw-gr-open":
          Focus.UI.mwOpenGroupEditor(id);
          break;
        case "mw-gr-toggle":
          Focus.UI.mwToggleGroupDetails(id);
          break;
        case "mw-gr-delete":
          Focus.UI.mwDeleteGroup(id);
          break;
        case "mw-gr-archive":
          Focus.UI.mwArchiveGroup(id, target.dataset.fromModal === "1");
          break;
        case "mw-gr-favorite":
          Focus.UI.mwToggleGroupFavorite(id);
          break;
        case "mw-gr-add": {
          const entriesBox = document.getElementById("mwGrEntries");
          const addId = target.dataset.exid;
          if (entriesBox && addId && !entriesBox.querySelector('[data-exid="' + addId + '"]')) {
            entriesBox.insertAdjacentHTML("beforeend", Focus.UI.mwGroupEntryRowHTML(Focus.UI.mwGroupBlankEntry(addId)));
            const hint = document.getElementById("mwGrEmptyHint");
            if (hint) hint.hidden = true;
            Focus.UI.mwRefreshGrAddResults();
          }
          break;
        }
        case "mw-gr-view":
          Focus.UI.mwToggleGrPreview(target);
          break;
        case "mw-gr-remove-entry": {
          const row = target.closest(".mw-entry");
          if (row) row.remove();
          if (!document.querySelector("#mwGrEntries .mw-entry")) {
            const hint = document.getElementById("mwGrEmptyHint");
            if (hint) hint.hidden = false;
          }
          Focus.UI.mwRefreshGrAddResults();
          break;
        }
        case "mw-gr-move":
          Focus.UI.mwMoveEntryRow(target.dataset.exid, target.dataset.dir);
          break;
        case "mw-gr-toggle-note":
          Focus.UI.mwToggleEntryNote(target);
          break;
        case "mw-goto-exercises":
          Focus.UI.closeModal();
          Focus.UI.state.mwTab = "exercises";
          renderCurrent();
          break;
        case "mw-plan-pick":
          Focus.UI.state.mwPlanId = id || null;
          renderCurrent();
          break;
        case "mw-plan-create":
          Focus.UI.mwOpenPlanForm(null);
          break;
        case "mw-plan-edit": {
          const pex = window.Focus.MyWorkouts.getPlan(id);
          if (pex) Focus.UI.mwOpenPlanForm(pex);
          break;
        }
        case "mw-plan-delete":
          Focus.UI.mwDeletePlan(id);
          break;
        case "mw-plan-duplicate":
          Focus.UI.mwDuplicatePlan(id).then(() => renderCurrent());
          break;
        case "mw-day-toggle":
          Focus.UI.mwToggleDayDetails(target.dataset.dayKey);
          break;
        case "mw-day-group-toggle":
          Focus.UI.mwToggleDayGroupDetails(target.dataset.groupKey);
          break;
        case "mw-day-add-group":
          Focus.UI.mwOpenDayAdd(target.dataset.plan, Number(target.dataset.day), "group");
          break;
        case "mw-day-add-ex":
          Focus.UI.mwOpenDayAdd(target.dataset.plan, Number(target.dataset.day), "exercise");
          break;
        case "mw-day-pick":
          Focus.UI.mwPickDayAdd(target.dataset.kind, target.dataset.ref, target.dataset.name);
          break;
        case "mw-day-ex-move":
          Focus.UI.mwDayExMove(target.dataset.ref, target.dataset.dir);
          break;
        case "mw-day-ex-remove":
          Focus.UI.mwDayExRemove(target.dataset.ref);
          break;
        case "mw-day-edit-ex":
          Focus.UI.mwOpenDayEditEx(target.dataset.plan, Number(target.dataset.day), target.dataset.item);
          break;
        case "mw-day-move":
          Focus.UI.mwOpenDayMove(target.dataset.plan, Number(target.dataset.day), target.dataset.item, target.dataset.dir, target.dataset.order, target.dataset.name);
          break;
        case "mw-day-remove":
          Focus.UI.mwOpenDayRemove(target.dataset.plan, Number(target.dataset.day), target.dataset.item, target.dataset.name);
          break;
        case "mw-day-rest":
          Focus.UI.mwOpenDayRest(target.dataset.plan, Number(target.dataset.day), target.dataset.rest === "1");
          break;
        case "mw-day-notes":
          Focus.UI.mwOpenDayNotes(target.dataset.plan, Number(target.dataset.day));
          break;
        case "mw-day-nickname":
          Focus.UI.mwOpenDayNickname(target.dataset.plan, Number(target.dataset.day));
          break;
        case "mw-day-copy":
          Focus.UI.mwOpenDayCopy(target.dataset.plan, Number(target.dataset.day));
          break;
        case "mw-day-clear":
          Focus.UI.mwOpenDayClear(target.dataset.plan, Number(target.dataset.day));
          break;
        case "mw-day-customize":
          Focus.UI.mwOpenInstanceEditor(target.dataset.plan, Number(target.dataset.day), target.dataset.item);
          break;
        case "mw-inst-add": {
          const instBox = document.getElementById("mwInstEntries");
          if (instBox) {
            instBox.insertAdjacentHTML("beforeend", Focus.UI.mwInstBlankRowHTML(target.dataset.exid));
            const ih = document.getElementById("mwInstEmptyHint");
            if (ih) ih.hidden = true;
            Focus.UI.mwRefreshInstAddResults();
          }
          break;
        }
        case "mw-inst-move":
          Focus.UI.mwInstMoveRow(target.dataset.ref, target.dataset.dir);
          break;
        case "mw-inst-remove-entry": {
          const irow = target.closest(".mw-entry");
          if (irow) irow.remove();
          if (!document.querySelector("#mwInstEntries .mw-entry")) {
            const ih2 = document.getElementById("mwInstEmptyHint");
            if (ih2) ih2.hidden = false;
          }
          Focus.UI.mwRefreshInstAddResults();
          break;
        }
        case "set-workout-reminder": {
          const on = target.dataset.setWorkoutReminder === "on";
          const apply = () => Focus.Store.setSetting("workoutReminder", on).then(() => {
            Focus.UI.toast(t(on ? "shell.reminder.on" : "shell.reminder.off"));
            rescheduleWorkoutReminder();
            renderCurrent();
          });
          const deny = () => Focus.Store.setSetting("workoutReminder", false).then(() => {
            Focus.UI.toast(t("shell.reminder.blocked"), "warn", 5000);
            rescheduleWorkoutReminder();
            renderCurrent();
          });
          if (on && "Notification" in window && Notification.permission === "denied") {
            deny();
            break;
          }
          if (on && "Notification" in window && Notification.permission === "default") {
            Notification.requestPermission().then((perm) => {
              if (perm !== "granted") deny();
              else apply();
            }).catch(deny);
          } else apply();
          break;
        }
        case "test-reminder": {
          try {
            if ("Notification" in window && Notification.permission === "granted") {
              new Notification(t("shell.reminder.title"), { body: t("shell.reminder.testBody") });
            } else {
              Focus.UI.toast(t("shell.reminder.testNoPermission"), "warn");
            }
          } catch (e) { Focus.UI.toast(t("shell.reminder.unavailable"), "warn"); }
          break;
        }
        case "set-ctheme":
          selectCtheme(target.dataset.ctheme, { keepOpen: false });
          break;
        case "toggle-ctheme": {
          Focus.UI.state.cthemeOpen = !Focus.UI.state.cthemeOpen;
          renderCurrent();
          break;
        }
        case "set-animations": {
          const on = target.dataset.setAnimations === "on";
          Focus.Store.setSetting("animations", on);
          applyMotionPref();
          renderCurrent();
          break;
        }
        case "pwa-protect-storage": {
          const P = window.Focus && window.Focus.Pwa;
          if (!P || typeof P.requestPersistence !== "function") {
            Focus.UI.toast(t("shell.storage.unavailable"), "warn");
            break;
          }
          P.requestPersistence().then((res) => {
            if (res && res.error) Focus.UI.toast(t("shell.storage.failed", { error: res.error }), "warn", 5000);
            else if (res && res.persisted) Focus.UI.toast(t("shell.storage.enabled"));
            else Focus.UI.toast(t("shell.storage.bestEffort"), "warn", 5000);
            renderCurrent();
          }).catch((e) => Focus.UI.toast(t("shell.storage.failed", { error: (e && e.message ? e.message : e) }), "warn", 5000));
          break;
        }
        case "set-backup-reminder": {
          const on = target.dataset.setBackupReminder === "on";
          Focus.Store.setSetting("backupReminder", on);
          Focus.UI.closeModal(); // safety: close any open modal
          Focus.UI.hideBackupBanner(); // "Turn off reminders" on the banner
          Focus.UI.toast(t(on ? "shell.backup.remindersOn" : "shell.backup.remindersOff"));
          renderCurrent();
          break;
        }
        case "dismiss-backup-banner":
          // "Not now" / ✕ — hide the banner and remember it was shown today.
          Focus.Store.setSetting("lastBackupReminderAt", S().todayISO());
          Focus.UI.hideBackupBanner();
          break;
        case "set-weightunit": {
          const next = target.dataset.setWeightunit;
          if (next === "kg" || next === "lb") {
            Focus.Store.setSetting("weightUnit", next);
            Focus.UI.toast(t("shell.settings.weightUnitToast", { unit: next }));
            renderCurrent();
          }
          break;
        }
        case "set-sex": {
          const next = target.dataset.setSex;
          if (next === "male" || next === "female") {
            Focus.Store.setSetting("sex", next);
            Focus.UI.toast(t("shell.settings.profileSavedSex", { group: t(next === "female" ? "shell.gender.women" : "shell.gender.men") }));
            renderCurrent();
          }
          break;
        }
        case "set-week-start": {
          const next = target.dataset.weekStart;
          if (next === "monday" || next === "sunday") {
            Focus.Store.setSetting("weekStartsOn", next).then(() => {
              Focus.UI.toast(t("shell.settings.weekStartToast", { day: t(next === "monday" ? "shell.weekday.monday" : "shell.weekday.sunday") }));
              renderCurrent();
            });
          }
          break;
        }
        case "save-profile": {
          const UI = Focus.UI;
          const LIM = UI.SETTING_LIMITS;
          UI.clearSettingsErrors();
          const hEl = document.getElementById("setHeight");
          const huEl = document.getElementById("setHeightUnit");
          const aEl = document.getElementById("setAge");
          const nEl = document.getElementById("setNeck");
          const nuEl = document.getElementById("setNeckUnit");
          const hu = huEl && huEl.value === "in" ? "in" : "cm";
          const nu = nuEl && nuEl.value === "in" ? "in" : "cm";
          const errors = [];
          const fail = (el, msg, key, params) => {
            UI.showFieldError(el, msg, () => ({ key, params: typeof params === "function" ? params() : params }));
            errors.push({ el, msg });
          };

          const hRaw = hEl ? hEl.value.trim() : "";
          const hVal = Number(hRaw);
          const hLim = LIM.height[hu];
          if (hRaw === "" || !isFinite(hVal)) {
            const p = { min: fmtInt(hLim.min), max: fmtInt(hLim.max), unit: hu };
            fail(hEl, t("shell.profile.heightRequired", p), "shell.profile.heightRequired", p);
          } else if (hVal < hLim.min || hVal > hLim.max) {
            const p = { min: fmtInt(hLim.min), max: fmtInt(hLim.max), unit: hu };
            fail(hEl, t("shell.profile.heightRange", p), "shell.profile.heightRange", p);
          }

          const aRaw = aEl ? aEl.value.trim() : "";
          let ageVal = null;
          if (aRaw !== "") {
            const n = Number(aRaw);
            if (!isFinite(n) || !Number.isInteger(n) || n < LIM.age.min || n > LIM.age.max) {
              const p = { min: fmtInt(LIM.age.min), max: fmtInt(LIM.age.max) };
              fail(aEl, t("shell.profile.ageRange", p), "shell.profile.ageRange", p);
            } else ageVal = n;
          }

          const nRaw = nEl ? nEl.value.trim() : "";
          let nVal = null;
          if (nRaw !== "") {
            const n = Number(nRaw);
            const nLim = LIM.neck[nu];
            if (!isFinite(n) || n < nLim.min || n > nLim.max) {
              const p = { min: fmtInt(nLim.min), max: fmtInt(nLim.max), unit: nu };
              fail(nEl, t("shell.profile.neckRange", p), "shell.profile.neckRange", p);
            } else nVal = n;
          }

          if (errors.length) {
            UI.toast(errors[0].msg, "warn", 5500);
            if (errors[0].el) errors[0].el.focus();
            break;
          }
          Focus.Store.setSettings({
            height: hVal,
            heightUnit: hu,
            age: ageVal,
            neck: nVal,
            neckUnit: nu
          }).then(() => {
            UI.clearSettingsErrors();
            UI.toast(t("shell.profile.saved"));
            renderCurrent();
          });
          break;
        }
        case "save-goals": {
          const UI = Focus.UI;
          const LIM = UI.SETTING_LIMITS;
          UI.clearSettingsErrors();
          const errors = [];
          const fail = (el, msg, key, params) => {
            UI.showFieldError(el, msg, () => ({ key, params: typeof params === "function" ? params() : params }));
            errors.push({ el, msg });
          };
          const readGoal = (id, labelKey, lim, whyKey) => {
            const el = document.getElementById(id);
            const raw = el ? el.value.trim() : "";
            if (raw === "") return null; // empty = no goal
            const v = Number(raw);
            if (!isFinite(v) || !Number.isInteger(v) || v < lim.min || v > lim.max) {
              const params = () => ({ label: t(labelKey), min: fmtInt(lim.min), max: fmtInt(lim.max), why: t(whyKey) });
              fail(el, t("shell.goals.wholeNumber", params()), "shell.goals.wholeNumber", params);
              return null;
            }
            return v;
          };
          const calPerDay = readGoal("goalCal", "shell.goals.dailyCalories", LIM.calPerDay, "shell.goals.whyCalories");
          const durPerDay = readGoal("goalDur", "shell.goals.dailyDuration", LIM.durPerDay, "shell.goals.whyDuration");
          const workoutsPerWeek = readGoal("goalWk", "shell.goals.weeklyWorkouts", LIM.workoutsPerWeek, "shell.goals.whyWorkouts");
          const wEl = document.getElementById("goalWeight");
          const wUnitEl = document.getElementById("goalWeightUnit");
          const wUnit = wUnitEl && wUnitEl.value === "kg" ? "kg" : "lb";
          const wLim = LIM.weight[wUnit];
          let weight = null;
          const wRaw = wEl ? wEl.value.trim() : "";
          if (wRaw !== "") {
            const v = Number(wRaw);
            if (!isFinite(v) || v < wLim.min || v > wLim.max) {
              const altUnit = wUnit === "kg" ? "lb" : "kg";
              const altLim = LIM.weight[altUnit];
              const params = () => ({ min: fmtInt(wLim.min), max: fmtInt(wLim.max), unit: wUnit, altMin: fmtInt(altLim.min), altMax: fmtInt(altLim.max), altUnit });
              fail(wEl, t("shell.goals.targetWeight", params()), "shell.goals.targetWeight", params);
            } else weight = v;
          }
          if (errors.length) {
            UI.toast(errors[0].msg, "warn", 5500);
            if (errors[0].el) errors[0].el.focus();
            break;
          }
          const goals = {
            calPerDay,
            durPerDay,
            workoutsPerWeek,
            weight,
            goalWeightUnit: wUnit
          };
          Focus.Store.saveGoals(goals).then(() => {
            UI.clearSettingsErrors();
            if (workoutsPerWeek != null) UI.toast(t("shell.goals.savedLinked", { count: 7 - workoutsPerWeek }));
            else UI.toast(t("shell.goals.saved"));
            renderCurrent();
          });
          break;
        }
        case "set-allowed-rest": {
          const n = Number(target.dataset.limit);
          Focus.Store.setAllowedRest(n).then(() => {
            Focus.UI.toast(t("shell.recovery.limitToast", { count: n, workouts: 7 - n }));
            renderCurrent();
          }).catch((e) => Focus.UI.toast(e.message || t("shell.recovery.invalidLimit"), "warn"));
          break;
        }
        case "toggle-qa-notes": {
          const wrap = document.getElementById("qaNotesWrap");
          if (wrap) { wrap.hidden = !wrap.hidden; if (!wrap.hidden) document.getElementById("qaNotes")?.focus(); }
          break;
        }
        case "quick-rest": {
          Focus.UI.openRestForm({ date: target.dataset.date || S().todayISO() });
          break;
        }
        case "delete-rest": {
          const date = target.dataset.date;
          const r = Focus.Store.rests.find((x) => x.date === date);
          if (!r) break;
          Focus.UI.confirmDialog({
            title: t("shell.delete.restTitle"),
            message: r.notes ? t("shell.delete.restMessageWithNotes", { date: S().prettyDate(date), notes: r.notes }) : t("shell.delete.restMessage", { date: S().prettyDate(date) }),
            confirmLabel: t("shell.common.remove"),
            onConfirm: () => Focus.Store.deleteRest(date).then(() => {
              Focus.UI.toast(t("shell.toast.restRemoved"));
              const refocus = () => { if (Focus.UI.refocusCalendarAfterMutation) Focus.UI.refocusCalendarAfterMutation("rest-removed"); };
              refocus();
              setTimeout(refocus, 0);
            })
          });
          break;
        }
                case "convert-workout-rest": {
          Focus.UI.confirmWorkoutToRest(target.dataset.date);
          break;
        }
        case "openmonth": {
          Focus.UI.state.calMode = "month";
          Focus.UI.state.calMonth = Number(target.dataset.month);
          Focus.UI.state.calDay = null;
          if (App.currentView === "calendar") renderCurrent();
          else showView("calendar", { keepCal: true });
          const monthLabel = document.getElementById("calMonthLabel");
          if (monthLabel) { try { monthLabel.focus({ preventScroll: true }); } catch (e) { monthLabel.focus(); } }
          break;
        }
        case "cal-year":
          Focus.UI.state.calMode = "year";
          Focus.UI.state.calDay = null;
          renderCurrent();
          if (Focus.UI.focusYearMonthCard) Focus.UI.focusYearMonthCard(Focus.UI.state.calMonth);
          break;
        case "cal-today": {
          const todayISO = S().todayISO();
          const launch = () => {
            openDayISO(todayISO);
            if (Focus.UI.announceCalendar) Focus.UI.announceCalendar(t("views1.calendar.live.selected", { date: S().prettyDate(todayISO) }));
          };
          const btn = target.closest ? target.closest("#calTodayBtn") : null;
          const calm = document.documentElement.classList.contains("no-anim") ||
            (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
          if (!btn || calm) { launch(); break; }
          if (btn.classList.contains("is-leaving")) break;
          btn.classList.add("is-leaving");
          let launched = false;
          const finish = () => {
            if (launched) return;
            launched = true;
            btn.classList.remove("is-leaving");
            launch();
          };
          btn.addEventListener("animationend", finish, { once: true });
          setTimeout(finish, 260);
          break;
        }
        case "export-excel": {
          if (App._exportBusy.excel) break;
          App._exportBusy.excel = true;
          Focus.UI.ensureDataWrappers().then(() => ensureLibs(["xlsx"])).then(() => {
            const blob = Focus.Excel.exportExcel();
            if (!blob || !blob.size) throw new Error(t("shell.export.emptyWorkbook"));
            downloadBlob(blob, "focus-export-" + S().todayISO() + ".xlsx");
            Focus.App.setSetting("lastExcelExportAt", new Date().toISOString()).then(() => Focus.UI.renderData());
            Focus.UI.toast(t("shell.export.excelDownloaded"));
          }).catch((e) => {
            Focus.UI.toast(t("shell.export.excelFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
          }).finally(() => {
            App._exportBusy.excel = false;
          });
          break;
        }
        case "export-pdf":
          Focus.UI.showPdfModal();
          break;
        case "export-pdf-confirm": {
          const yearEl = document.getElementById("pdfYear");
          const cmpEl = document.getElementById("pdfCompare");
          const logEl = document.getElementById("pdfWorkoutLog");
          if (!yearEl) break;
          const year = Number(yearEl.value);
          const cmp = cmpEl && cmpEl.value ? Number(cmpEl.value) : null;
          const includeWorkoutLog = !!(logEl && logEl.checked);
          if (App._exportBusy.pdf) break;
          App._exportBusy.pdf = true;
          const confirmBtn = target;
          const originalHtml = confirmBtn ? confirmBtn.innerHTML : "";
          const loadingLabel = t("shell.export.generatingPdf");
          if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.setAttribute("aria-busy", "true");
            confirmBtn.innerHTML = loadingLabel;
          }
          Focus.UI.ensureDataWrappers()
            .then(() => Focus.Pdf.exportPdf({ year, compareYear: cmp, includeWorkoutLog }))
            .then(({ blob, filename }) => {
              if (!blob || !blob.size) throw new Error(t("shell.export.emptyReport"));
              downloadBlob(blob, filename);
              Focus.UI.closeModal();
              Focus.UI.toast(t("shell.export.pdfDownloaded", { filename }), "success", 4500);
              Focus.App.setSetting("lastPdfExportAt", new Date().toISOString())
                .then(() => Focus.UI.renderData())
                .catch(() => {});
            })
            .catch((e) => {
              if (confirmBtn && document.body.contains(confirmBtn)) {
                confirmBtn.disabled = false;
                confirmBtn.removeAttribute("aria-busy");
                confirmBtn.innerHTML = originalHtml;
              }
              Focus.UI.toast(t("shell.export.pdfFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
            })
            .finally(() => {
              App._exportBusy.pdf = false;
              if (confirmBtn && document.body.contains(confirmBtn)) {
                confirmBtn.disabled = false;
                confirmBtn.removeAttribute("aria-busy");
                if (confirmBtn.innerHTML === loadingLabel) confirmBtn.innerHTML = originalHtml;
              }
            });
          break;
        }
        case "export-backup": {
          if (App._exportBusy.backup) break;
          App._exportBusy.backup = true;
          try {
          const blob = new Blob([JSON.stringify(Focus.Store.exportBackup(), null, 2)], { type: "application/json" });
          if (!blob || !blob.size) throw new Error(t("shell.export.emptyBackup"));
          downloadBlob(blob, "focus-workout-" + S().todayISO() + ".json");
          Focus.App.setSetting("lastBackupAt", new Date().toISOString())
            .then(() => Focus.UI.renderData())
            .catch(() => {});
          Focus.UI.closeModal(); // safety: close any open modal
          Focus.UI.hideBackupBanner(); // "Back up now" on the banner
          Focus.UI.toast(t("shell.export.backupDownloaded"));
          } catch (e) {
            Focus.UI.toast(t("shell.export.backupFailed", { error: e.message }), "error", 5000);
          } finally {
            App._exportBusy.backup = false;
          }
          break;
        }
        case "export-myworkouts": {
          if (App._exportBusy.myworkouts) break;
          App._exportBusy.myworkouts = true;
          try {
            const blob = new Blob([JSON.stringify(Focus.Store.exportMyWorkouts(), null, 2)], { type: "application/json" });
            if (!blob || !blob.size) throw new Error(t("shell.export.emptyMyworkouts"));
            downloadBlob(blob, "focus-myworkouts-" + S().todayISO() + ".json");
            Focus.UI.closeModal();
            Focus.UI.toast(t("shell.export.myworkoutsDownloaded"));
          } catch (e) {
            Focus.UI.toast(t("shell.export.myworkoutsFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
          } finally {
            App._exportBusy.myworkouts = false;
          }
          break;
        }
        case "export-csv": {
          Focus.UI.ensureDataWrappers().then(() => {
            const blob = Focus.Excel.exportCsv("workouts");
            downloadBlob(blob, "focus-workouts-" + S().todayISO() + ".csv");
            Focus.UI.toast(t("shell.export.workoutsCsv"));
          }).catch((e) => {
            Focus.UI.toast(t("shell.export.csvFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
          });
          break;
        }
        case "export-csv-meas": {
          Focus.UI.ensureDataWrappers().then(() => {
            const blob = Focus.Excel.exportCsv("measurements");
            downloadBlob(blob, "focus-measurements-" + S().todayISO() + ".csv");
            Focus.UI.toast(t("shell.export.measurementsCsv"));
          }).catch((e) => {
            Focus.UI.toast(t("shell.export.csvFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
          });
          break;
        }
        case "reset-all":
          Focus.UI.showDeleteAllModal(({ deleteMyWorkouts, deleteProfile }) => {
            if (deleteProfile) {
              // Delete only the active profile with all of its data. Other
              // profiles stay intact; Profiles.deleteProfile activates the
              // first remaining profile and enforces the eliminar rule.
              const P = Focus.Profiles;
              const active = Focus.Store.getActiveProfile();
              if (!P || typeof P.deleteProfile !== "function" || !active) return;
              P.deleteProfile(active.id, P.DELETE_WORD).then((res) => {
                if (!res || !res.ok) {
                  Focus.UI.toast((res && res.message) || t("profiles.err.deleteFailed"), "warn", 5000);
                  return;
                }
                if (Focus.UI.state) Focus.UI.state.mwPlanId = null;
                Focus.UI.hideBackupBanner();
                Focus.UI.toast(t("shell.reset.profileDeleted"), "warn", 5000);
                if (res.activeChanged && typeof App.refreshAfterProfileChange === "function") App.refreshAfterProfileChange();
                else renderCurrent();
              }).catch((e) => {
                Focus.UI.toast(t("shell.reset.deleteFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
              });
              return;
            }
            Focus.Store.resetAll({ deleteMyWorkouts }).then(() => {
              if (Focus.UI.state) Focus.UI.state.mwPlanId = null;
              Focus.UI.hideBackupBanner();
              populateYearSelect(new Date().getFullYear());
              if (typeof App.applyPreferences === "function") App.applyPreferences();
              else renderCurrent();
              Focus.UI.toast(t(deleteMyWorkouts
                ? "shell.reset.allDeleted"
                : "shell.reset.trainingDeleted"), "warn", 5000);
            }).catch((e) => {
              Focus.UI.toast(t("shell.reset.deleteFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
            });
          });
          break;
        case "delete-mw-config":
          Focus.UI.confirmDialog({
            title: t("shell.deleteMw.title"),
            message: t("shell.deleteMw.message"),
            confirmLabel: t("shell.deleteMw.confirm"),
            onConfirm: () => Focus.Store.deleteAllMwConfiguration().then(() => {
              if (Focus.UI.state) Focus.UI.state.mwPlanId = null;
              Focus.UI.toast(t("shell.deleteMw.deleted"), "warn", 5000);
            }).catch((e) => {
              Focus.UI.toast(t("shell.reset.deleteFailed", { error: (e && e.message ? e.message : e) }), "error", 5000);
            })
          });
          break;
      }
    });

    // Daily Plans: close the gear options menu when clicking outside it.
    document.addEventListener("click", (e) => {
      document.querySelectorAll("details.mw-plan-options[open], details.mw-plan-picker[open]").forEach((menu) => {
        if (!menu.contains(e.target)) menu.open = false;
      });
    });

    // My Workouts tabs: roving focus with Left/Right/Home/End.
    document.addEventListener("keydown", (e) => {
      const tab = e.target && e.target.closest && e.target.closest('.mw-tabs [role="tab"][data-action="mw-tab"]');
      if (!tab || tab !== e.target) return;
      const list = tab.closest('[role="tablist"]');
      if (!list) return;
      const all = Array.from(list.querySelectorAll('[role="tab"]'));
      const idx = all.indexOf(tab);
      let next = -1;
      if (e.key === "ArrowRight") next = (idx + 1) % all.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + all.length) % all.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = all.length - 1;
      if (next < 0 || !all[next]) return;
      e.preventDefault();
      const nt = all[next];
      Focus.UI.state.mwTab = nt.dataset.tab;
      if (nt.dataset.tab === "daily") Focus.UI.state.mwPlanId = null;
      renderCurrent();
      const rebuilt = document.getElementById("mwTab-" + nt.dataset.tab);
      if (rebuilt) rebuilt.focus();
    });

    // Workout group, exercise and plan-day cards expand/collapse from the keyboard too.
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = e.target && e.target.closest && e.target.closest('[data-action="mw-gr-toggle"], [data-action="mw-ex-toggle"], [data-action="mw-day-toggle"], [data-action="mw-day-group-toggle"]');
      if (!target || target !== e.target) return;
      e.preventDefault();
      target.click();
    });

    // calendar Year/Month mode toggle
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cal-mode]");
      if (btn) {
        Focus.UI.state.calMode = btn.dataset.calMode;
        Focus.UI.state.calDay = null;
        renderCurrent();
      }
    });

    // Selecting a day re-renders the grid; keep focus on the rebuilt day cell
    // and announce the selection in the polite Calendar live region.
    function selectCalendarDay(iso) {
      Focus.UI.state.calDay = iso;
      Focus.UI.renderCalendar();
      if (Focus.UI.focusCalendarDay) Focus.UI.focusCalendarDay(iso);
      if (Focus.UI.announceCalendar) Focus.UI.announceCalendar(t("views1.calendar.live.selected", { date: S().prettyDate(iso) }));
      if (Focus.UI.revealDayPanel) Focus.UI.revealDayPanel();
    }
    // calendar day click / keyboard — clicking a day selects it; tapping
    // anywhere else (not another day, not a control, not the modal) while a
    // day is selected clears the selection so the right pane shows the
    // whole-month summary again.
    document.addEventListener("click", (e) => {
      const day = e.target.closest("[data-calday]");
      if (day) {
        selectCalendarDay(day.dataset.day);
      } else if (
        Focus.UI.state.calDay &&
        !e.target.closest("[data-action], [data-cal-mode], button, a, input, select, textarea, label, .day-note-row, #dayPanel, .day-panel, #modalBackdrop")
      ) {
        Focus.UI.state.calDay = null;
        Focus.UI.renderCalendar();
      }
    });
    document.addEventListener("keydown", (e) => {
      const day = e.target.closest && e.target.closest("[data-calday]");
      if (day && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        selectCalendarDay(day.dataset.day);
      }
    });
    // day jump -> that day selected in the Calendar month view, with its day
    // panel (add / edit / delete every log of that day). Shared by heatmap
    // cells, the dashboard month grid and the dashboard recent-activity rows.
    function openDayISO(iso) {
      const targetYear = Focus.UI.prepareDayJump ? Focus.UI.prepareDayJump(iso) : null;
      if (targetYear) populateYearSelect(targetYear);
      if (App.currentView === "calendar") renderCurrent();
      else showView("calendar", { keepCal: true });
      requestAnimationFrame(() => {
        if (Focus.UI.focusCalendarDay) Focus.UI.focusCalendarDay(iso);
        if (Focus.UI.revealDayPanel) Focus.UI.revealDayPanel();
      });
    }
    // My Workouts exercise search: filter the list without rebuilding the
    // toolbar, so the caret never jumps while typing.
    let mwExSearchT = null;
    document.addEventListener("input", (e) => {
      if (e.target.id !== "mwExSearch" && e.target.id !== "mwGrSearch") return;
      const boxId = e.target.id;
      const v = e.target.value;
      clearTimeout(mwExSearchT);
      mwExSearchT = setTimeout(() => {
        if (boxId === "mwExSearch") { Focus.UI.state.mwExSearch = v; Focus.UI.refreshMwExList(); }
        else { Focus.UI.state.mwGrSearch = v; Focus.UI.refreshMwGrList(); }
        const box = document.getElementById(boxId);
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      }, 120);
    });
    // heat cell click -> jump to that day in month view (from Analytics it
    // also switches to the Calendar view, like the month cards do).
    document.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-calinfo]");
      if (cell) openDayISO(cell.dataset.day);
    });
    // keyboard: Enter/Space on a non-native linked day (dashboard grid + rows).
    // Year heatmap cells are real buttons, so the browser activates them natively.
    document.addEventListener("keydown", (e) => {
      const cell = e.target.closest && e.target.closest("[data-calinfo]");
      if (!cell || cell.tagName === "BUTTON") return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDayISO(cell.dataset.day);
      }
    });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 800);
  }

  /* ---------------- go ---------------- */

  App.showView = showView;
  App.renderCurrent = renderCurrent;
  window.Focus = window.Focus || {};
  window.Focus.App = App;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
