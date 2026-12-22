/* =========================================================================
 * Focus.UI — profile views
 * -------------------------------------------------------------------------
 * First-launch profile setup wizard (name + avatar, then optional body
 * information, goals and rest days), the sidebar profile switcher and the
 * Settings > Profiles management section (list, create, edit, delete).
 * All user-facing text goes through Focus.I18n.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/views/profiles.js.");

  const Store = () => Focus.Store;
  const P = () => window.Focus.Profiles;
  const I = () => window.Focus && window.Focus.I18n;
  const esc = Focus.UI.esc;
  const tr = (key, params, fallback) => {
    const i = I();
    if (!i || typeof i.t !== "function") return fallback != null ? fallback : key;
    const val = i.t(key, params);
    return val === key && fallback != null ? fallback : val;
  };

  /* ---------------- avatars (local SVG files via Focus.Avatars) ---------------- */

  const A = () => window.Focus && window.Focus.Avatars;
  const FALLBACK_AVATAR = "avatar-01-dumbbell";

  function avatarId(id) {
    const a = A();
    if (!a) return FALLBACK_AVATAR;
    return a.canonical(id) || a.IDS[0];
  }

  /** Display avatar for one profile. Keeps valid selections, maps legacy
   *  ids and gives retired ids a safe unique fallback (read-only). */
  function avatarFor(profile) {
    const a = A();
    const p = P();
    if (!profile) return FALLBACK_AVATAR;
    if (!a) return avatarId(profile.avatar);
    const list = p ? p.list() : [];
    const idx = list.findIndex((x) => x.id === profile.id);
    if (idx >= 0) return a.resolveMap(list)[idx];
    return a.canonical(profile.avatar) || a.IDS[0];
  }

  /** Markup for a standalone SVG avatar. `label` adds an accessible name; in
   *  already-labelled controls (picker buttons, named rows) it is omitted. */
  function avatarHTML(id, label) {
    const a = A();
    const key = avatarId(id);
    const src = a ? a.file(key) : ("app/icons/avatars/" + key + ".svg");
    return '<span class="profile-avatar" data-avatar="' + esc(key) + '"' +
      (label ? ' role="img" aria-label="' + esc(label) + '"' : "") +
      '><img src="' + esc(src) + '" alt="" width="256" height="256" draggable="false"></span>';
  }

  function avatarName(id) {
    const a = A();
    const key = avatarId(id);
    const labelKey = a ? a.labelKey(key) : "profiles.avatar.dumbbell";
    return tr(labelKey, null, key);
  }

  /** Arrow-key navigation inside an avatar radiogroup (5-column grid). */
  function avatarGridNext(opts, current, key) {
    const i = opts.indexOf(current);
    if (i < 0) return null;
    let n = i;
    if (key === "ArrowRight") n = Math.min(opts.length - 1, i + 1);
    else if (key === "ArrowLeft") n = Math.max(0, i - 1);
    else if (key === "ArrowDown") n = Math.min(opts.length - 1, i + 5);
    else if (key === "ArrowUp") n = Math.max(0, i - 5);
    else return null;
    return opts[n];
  }

  /* ---------------- sidebar switcher ---------------- */

  function popoverEl() { return document.getElementById("profilePopover"); }

  function renderProfilePopover() {
    const pop = popoverEl();
    const p = P();
    if (!pop || !p) return;
    const activeId = Store().activeProfileId;
    const rows = p.list().map((prof) => {
      const active = prof.id === activeId;
      return '<button type="button" class="profile-pop-item' + (active ? " is-active" : "") + '" role="menuitemradio" aria-checked="' + (active ? "true" : "false") + '" data-action="profile-switch" data-id="' + esc(prof.id) + '">' +
        avatarHTML(avatarFor(prof)) +
        '<span class="profile-pop-name">' + esc(prof.name) + "</span>" +
        (active ? '<span class="profile-pop-check" aria-hidden="true">✓</span>' : "") +
        "</button>";
    }).join("");
    pop.innerHTML = '<div class="profile-pop-title">' + esc(tr("profiles.switcher.title", null, "Profiles")) + "</div>" +
      '<div class="profile-pop-list">' + rows + "</div>" +
      '<button type="button" class="profile-pop-item profile-pop-manage" role="menuitem" data-action="profiles-manage">' +
      Focus.UI.ICONS.gear + '<span class="profile-pop-name">' + esc(tr("profiles.switcher.manage", null, "Manage Profiles")) + "</span></button>";
  }

  function renderProfileSwitcher() {
    const p = P();
    if (!p) return;
    const active = p.getActive();
    const btn = document.getElementById("profileSwitcherBtn");
    if (btn && active) {
      const label = tr("profiles.switcher.aria", { name: active.name }, "Profile: {name}. Switch profile.");
      btn.innerHTML = avatarHTML(avatarFor(active));
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.setAttribute("data-profile-id", active.id);
    }
    renderProfilePopover();
  }

  function setPopoverOpen(open) {
    const pop = popoverEl();
    const btn = document.getElementById("profileSwitcherBtn");
    if (!pop || !btn) return;
    if (open) renderProfilePopover();
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.classList.toggle("is-open", !!open);
  }
  function togglePopover() {
    const pop = popoverEl();
    if (!pop) return;
    setPopoverOpen(pop.hidden);
  }
  function closePopoverIfOpen() {
    const pop = popoverEl();
    if (pop && !pop.hidden) setPopoverOpen(false);
  }

  /* ---------------- Settings > Profiles ---------------- */

  function profilesSettingsHTML() {
    const p = P();
    if (!p) return "";
    const list = p.list();
    const activeId = Store().activeProfileId;
    const atLimit = !p.canCreate();
    const rows = list.map((prof) => {
      const active = prof.id === activeId;
      return '<div class="profile-row' + (active ? " is-active" : "") + '">' +
        avatarHTML(avatarFor(prof)) +
        '<div class="profile-row-main"><b>' + esc(prof.name) + "</b>" +
        (active ? ' <span class="stat-pill profile-active-pill">' + esc(tr("profiles.settings.activePill", null, "Active")) + "</span>" : "") +
        "</div>" +
        '<div class="profile-row-actions">' +
        (active ? "" : '<button type="button" class="btn btn-sm" data-action="profile-switch" data-id="' + esc(prof.id) + '">' + esc(tr("profiles.settings.switch", null, "Switch")) + "</button>") +
        '<button type="button" class="btn btn-sm btn-ghost" data-action="profile-edit" data-id="' + esc(prof.id) + '" aria-label="' + esc(tr("profiles.settings.editAria", { name: prof.name }, "Edit {name}")) + '">' + esc(tr("profiles.settings.edit", null, "Edit")) + "</button>" +
        (list.length > 1 ? '<button type="button" class="btn btn-sm btn-danger" data-action="profile-delete" data-id="' + esc(prof.id) + '" aria-label="' + esc(tr("profiles.settings.deleteAria", { name: prof.name }, "Delete {name}")) + '">' + esc(tr("profiles.settings.delete", null, "Delete")) + "</button>" : "") +
        "</div></div>";
    }).join("");
    return '<div class="card data-card profiles-card">' +
      "<h2>" + esc(tr("profiles.settings.title", null, "Profiles")) + "</h2>" +
      '<p class="desc">' + esc(tr("profiles.settings.desc", null, "Each profile keeps its own workouts, measurements, goals, preferences and theme on this device. Profiles are not accounts and have no password.")) + "</p>" +
      '<div class="profile-list" role="list">' + rows + "</div>" +
      (atLimit
        ? '<p class="profile-limit-note">' + esc(tr("profiles.settings.limitReached", { max: p.MAX_PROFILES }, "You reached the limit of {max} profiles. Delete one to create another.")) + "</p>"
        : '<div class="profile-create-row"><button type="button" class="btn btn-primary" data-action="profile-create">' + Focus.UI.ICONS.plus + " " + esc(tr("profiles.settings.create", null, "Create Profile")) + "</button>" +
          '<span class="profile-count">' + esc(tr("profiles.settings.count", { count: list.length, max: p.MAX_PROFILES }, "{count} of {max} profiles")) + "</span></div>") +
      "</div>";
  }

  function avatarPickerHTML(selected, profileId) {
    const p = P();
    const list = p.availableAvatars(profileId || null);
    return '<div class="avatar-grid" role="radiogroup" aria-label="' + esc(tr("profiles.setup.avatarLabel", null, "Avatar")) + '">' +
      list.map((id) =>
        '<button type="button" class="avatar-opt' + (id === selected ? " is-active" : "") + '" role="radio" aria-checked="' + (id === selected ? "true" : "false") + '" data-pavatar="' + id + '" title="' + esc(avatarName(id)) + '" aria-label="' + esc(avatarName(id)) + '">' + avatarHTML(id) + "</button>"
      ).join("") + "</div>";
  }

  /** Create / edit profile modal (from Settings). */
  function openProfileForm(profile) {
    const p = P();
    if (!p) return;
    const editing = !!(profile && profile.id);
    const available = p.availableAvatars(editing ? profile.id : null);
    let startAvatar = editing && p.validAvatar(profile.avatar) ? profile.avatar : (available[0] || "");
    if (available.indexOf(startAvatar) < 0) startAvatar = available[0] || "";
    const UI = Focus.UI;
    UI.openModal(
      "<h2>" + esc(editing ? tr("profiles.form.editTitle", null, "Edit profile") : tr("profiles.form.createTitle", null, "Create profile")) + "</h2>" +
      (editing ? "" : '<p class="modal-sub">' + esc(tr("profiles.form.createDesc", null, "The new profile starts empty, with its own records, goals and settings.")) + "</p>") +
      '<form id="profileForm" novalidate>' +
      '<label class="danger-confirm-field" for="profileName">' + esc(tr("profiles.form.nameLabel", null, "Profile name")) +
      '<input type="text" id="profileName" class="input" maxlength="' + p.NAME_MAX + '" autocomplete="off" spellcheck="false" placeholder="' + esc(tr("profiles.form.namePlaceholder", null, "Name")) + '" value="' + esc(editing ? profile.name : "") + '"></label>' +
      '<p class="modal-sub profile-avatar-label">' + esc(tr("profiles.form.avatarLabel", null, "Avatar")) + "</p>" +
      avatarPickerHTML(startAvatar, editing ? profile.id : null) +
      (available.length < p.AVATARS.length ? '<p class="profile-setup-hint profile-avatar-hint">' + esc(tr("profiles.form.avatarHint", null, "Avatars used by another profile are not shown.")) + "</p>" : "") +
      '<input type="hidden" id="profileAvatar" value="' + esc(startAvatar) + '">' +
      '<p class="field-error" id="profileFormError" role="alert" hidden></p>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-ghost" data-close>' + esc(tr("profiles.form.cancel", null, "Cancel")) + "</button>" +
      '<button type="submit" class="btn btn-primary" id="profileSaveBtn">' + esc(editing ? tr("profiles.form.save", null, "Save") : tr("profiles.form.create", null, "Create")) + "</button>" +
      "</div></form>",
      {
        onOpen: (m) => {
          const hidden = m.querySelector("#profileAvatar");
          const errEl = m.querySelector("#profileFormError");
          m.querySelectorAll("[data-pavatar]").forEach((btn) => {
            btn.addEventListener("click", () => {
              hidden.value = btn.dataset.pavatar;
              m.querySelectorAll("[data-pavatar]").forEach((b) => {
                const on = b === btn;
                b.classList.toggle("is-active", on);
                b.setAttribute("aria-checked", on ? "true" : "false");
              });
            });
          });
          const grid = m.querySelector(".avatar-grid");
          if (grid) {
            grid.addEventListener("keydown", (e) => {
              const btns = Array.from(grid.querySelectorAll("[data-pavatar]"));
              const ids = btns.map((b) => b.dataset.pavatar);
              const nextId = avatarGridNext(ids, document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.pavatar : null, e.key);
              if (!nextId) return;
              e.preventDefault();
              const next = grid.querySelector('[data-pavatar="' + nextId + '"]');
              if (next) { next.click(); next.focus(); }
            });
          }
          const showErr = (msg) => { if (errEl) { errEl.textContent = msg; errEl.hidden = false; } UI.toast(msg, "warn", 5000); };
          const submit = async () => {
            const name = m.querySelector("#profileName").value;
            const avatar = hidden.value;
            const res = editing ? await p.updateProfile(profile.id, { name, avatar }) : await p.createProfile({ name, avatar });
            if (!res.ok) { showErr(res.message || tr("profiles.err.saveFailed", null, "The profile could not be saved.")); return; }
            UI.closeModal();
            UI.toast(tr(editing ? "profiles.toast.updated" : "profiles.toast.created", { name: res.profile.name }, editing ? "Profile updated" : "Profile created"));
            renderProfileSwitcher();
            if (typeof UI.renderSettings === "function" && window.Focus.App && window.Focus.App.currentView === "settings") UI.renderSettings();
          };
          const f = m.querySelector("#profileForm");
          f.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
        }
      }
    );
  }

  /** Delete profile modal: lists the erased data types and requires typing
   *  "eliminar" exactly. The last remaining profile cannot be deleted. */
  function openDeleteProfileModal(profile) {
    const p = P();
    const UI = Focus.UI;
    if (!p || !profile) return;
    if (p.list().length <= 1) {
      UI.toast(tr("profiles.err.lastProfile", null, "The last profile cannot be deleted."), "warn", 5000);
      return;
    }
    const word = p.DELETE_WORD;
    UI.openModal(
      "<h2>" + esc(tr("profiles.delete.title", { name: profile.name }, "Delete {name}?")) + "</h2>" +
      '<p class="modal-sub">' + esc(tr("profiles.delete.warning", { name: profile.name }, "This permanently deletes this profile and all of its personal data. Other profiles stay intact.")) + "</p>" +
      '<ul class="info-list profile-delete-list">' +
      ["workouts", "measurements", "rest", "myWorkouts", "settings"].map((k) => "<li>" + esc(tr("profiles.delete.type." + k, null, k)) + "</li>").join("") +
      "</ul>" +
      '<label class="danger-confirm-field" for="profileDeleteConfirm">' + esc(tr("profiles.delete.confirmPrompt", { word }, "Type {word} to confirm")) +
      '<input type="text" id="profileDeleteConfirm" class="input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(word) + '"></label>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-ghost" data-close>' + esc(tr("profiles.form.cancel", null, "Cancel")) + "</button>" +
      '<button type="button" class="btn btn-danger" id="profileDeleteBtn" disabled>' + esc(tr("profiles.delete.confirmBtn", null, "Delete profile")) + "</button>" +
      "</div>",
      {
        onOpen: (m) => {
          const input = m.querySelector("#profileDeleteConfirm");
          const btn = m.querySelector("#profileDeleteBtn");
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            const res = await p.deleteProfile(profile.id, input.value);
            if (!res.ok) {
              btn.disabled = input.value !== word;
              UI.toast(res.message || tr("profiles.err.deleteFailed", null, "The profile could not be deleted."), "warn", 5000);
              return;
            }
            UI.closeModal();
            UI.toast(tr("profiles.toast.deleted", { name: profile.name }, "Profile deleted"));
            if (res.activeChanged && Focus.App && typeof Focus.App.refreshAfterProfileChange === "function") {
              Focus.App.refreshAfterProfileChange();
            } else {
              renderProfileSwitcher();
              if (typeof UI.renderSettings === "function" && Focus.App && Focus.App.currentView === "settings") UI.renderSettings();
            }
          });
          if (input) {
            input.addEventListener("input", () => { btn.disabled = input.value !== word; });
            setTimeout(() => { try { input.focus(); } catch (e) { /* ignore */ } }, 40);
          }
        }
      }
    );
  }

  /* ---------------- first-launch setup wizard ---------------- */

  function openProfileSetup(mode, onDone) {
    const p = P();
    const UI = Focus.UI;
    if (!p || !UI) { if (typeof onDone === "function") onDone(); return; }
    const isMigration = mode === "migration";
    const steps = isMigration ? ["identity"] : ["identity", "about", "goals", "rest", "review"];
    const st = {
      step: 0,
      name: "",
      avatar: "",
      age: "",
      height: "",
      heightUnit: Store().settings.heightUnit === "in" ? "in" : "cm",
      weight: "",
      weightUnit: Store().settings.weightUnit === "kg" ? "kg" : "lb",
      cal: "",
      dur: "",
      wk: "",
      rest: null,
      restTouched: false,
      error: ""
    };

    const root = document.createElement("div");
    root.className = "profile-setup";
    root.id = "profileSetup";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "profileSetupTitle");
    document.body.appendChild(root);

    const inputVal = (id) => { const el = document.getElementById(id); return el ? String(el.value == null ? "" : el.value).trim() : ""; };

    function captureStep() {
      const step = steps[st.step];
      if (step === "identity") st.name = inputVal("setupName");
      else if (step === "about") {
        st.age = inputVal("setupAge");
        st.height = inputVal("setupHeight");
        const hu = document.getElementById("setupHeightUnit"); if (hu) st.heightUnit = hu.value === "in" ? "in" : "cm";
        st.weight = inputVal("setupWeight");
        const wu = document.getElementById("setupWeightUnit"); if (wu) st.weightUnit = wu.value === "kg" ? "kg" : "lb";
      } else if (step === "goals") {
        st.cal = inputVal("setupCal"); st.dur = inputVal("setupDur"); st.wk = inputVal("setupWk");
      }
    }

    function clearStep(step) {
      if (step === "about") { st.age = ""; st.height = ""; st.weight = ""; }
      else if (step === "goals") { st.cal = ""; st.dur = ""; st.wk = ""; }
      else if (step === "rest") { st.rest = null; st.restTouched = false; }
    }

    function validOptional() {
      const step = steps[st.step];
      const isInt = (v) => /^-?\d+$/.test(v);
      const isNum = (v) => /^-?\d+(\.\d+)?$/.test(v);
      if (step === "identity") {
        if (!p.cleanName(st.name)) return tr("profiles.err.nameRequired", null, "Enter a profile name.");
        if (!p.validAvatar(st.avatar)) return tr("profiles.err.avatarRequired", null, "Select an avatar.");
      } else if (step === "about") {
        if (st.age !== "" && (!isInt(st.age) || Number(st.age) < 10 || Number(st.age) > 100)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
        if (st.height !== "" && (!isNum(st.height) || Number(st.height) <= 0)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
        if (st.weight !== "" && (!isNum(st.weight) || Number(st.weight) <= 0)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
      } else if (step === "goals") {
        if (st.cal !== "" && (!isInt(st.cal) || Number(st.cal) < 50 || Number(st.cal) > 20000)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
        if (st.dur !== "" && (!isInt(st.dur) || Number(st.dur) < 5 || Number(st.dur) > 720)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
        if (st.wk !== "" && (!isInt(st.wk) || Number(st.wk) < 1 || Number(st.wk) > 7)) return tr("profiles.setup.invalid", null, "Check the highlighted values.");
      }
      return "";
    }

    function actionsHTML(primaryLabel) {
      const step = steps[st.step];
      const back = st.step > 0 ? '<button type="button" class="btn btn-ghost" data-pstep="back">' + esc(tr("profiles.setup.back", null, "Back")) + "</button>" : "";
      const skip = (!isMigration && step !== "identity" && step !== "review") ? '<button type="button" class="btn btn-ghost" data-pstep="skip">' + esc(tr("profiles.setup.skip", null, "Skip")) + "</button>" : "";
      return '<div class="modal-actions profile-setup-actions">' + back + skip +
        '<button type="submit" class="btn btn-primary" id="setupPrimary">' + esc(primaryLabel) + "</button></div>";
    }

    function stepHTML() {
      const step = steps[st.step];
      const errHtml = st.error ? '<p class="field-error profile-setup-error" role="alert">' + esc(st.error) + "</p>" : "";
      if (step === "identity") {
        return "<h2 id=\"profileSetupTitle\">" + esc(tr(isMigration ? "profiles.setup.migrateTitle" : "profiles.setup.title", null, isMigration ? "Create your profile" : "Welcome to Focus")) + "</h2>" +
          '<p class="modal-sub">' + esc(tr(isMigration ? "profiles.setup.migrateSubtitle" : "profiles.setup.subtitle", null, isMigration ? "Your existing data will be assigned to this profile." : "Create your profile to start.")) + "</p>" +
          (isMigration ? '<p class="profile-setup-note">' + esc(tr("profiles.setup.migrateNote", null, "All workouts, measurements, rest days, plans and preferences already on this device will belong to this first profile. Nothing is deleted.")) + "</p>" : "") +
          '<label class="profile-setup-field" for="setupName">' + esc(tr("profiles.setup.nameLabel", null, "Profile name")) +
          '<input type="text" id="setupName" class="input" maxlength="' + p.NAME_MAX + '" autocomplete="off" spellcheck="false" placeholder="' + esc(tr("profiles.setup.namePlaceholder", null, "Your name")) + '" value="' + esc(st.name) + '"></label>' +
          '<p class="profile-setup-label">' + esc(tr("profiles.setup.avatarLabel", null, "Avatar")) + "</p>" +
          avatarPickerHTML(st.avatar || "") +
          errHtml + actionsHTML(tr("profiles.setup.continue", null, "Continue"));
      }
      if (step === "about") {
        return "<h2 id=\"profileSetupTitle\">" + esc(tr("profiles.setup.about.title", null, "About you")) + "</h2>" +
          '<p class="modal-sub">' + esc(tr("profiles.setup.about.desc", null, "Optional. You can skip this and change it later in Settings.")) + "</p>" +
          '<div class="profile-setup-grid profile-setup-grid-about">' +
          '<label class="profile-setup-field profile-setup-field-age" for="setupAge">' + esc(tr("profiles.setup.about.age", null, "Age")) +
          '<input type="number" id="setupAge" class="input" min="10" max="100" step="1" placeholder="—" value="' + esc(st.age) + '"></label>' +
          '<label class="profile-setup-field" for="setupHeight">' + esc(tr("profiles.setup.about.height", null, "Height")) +
          '<span class="input-with-unit"><input type="number" id="setupHeight" class="input" min="1" step="any" placeholder="175" value="' + esc(st.height) + '">' +
          '<select class="select" id="setupHeightUnit" aria-label="' + esc(tr("profiles.setup.about.heightUnit", null, "Height unit")) + '"><option value="cm"' + (st.heightUnit === "cm" ? " selected" : "") + ">cm</option><option value=\"in\"" + (st.heightUnit === "in" ? " selected" : "") + ">in</option></select></span></label>" +
          '<label class="profile-setup-field" for="setupWeight">' + esc(tr("profiles.setup.about.weight", null, "Current weight")) +
          '<span class="input-with-unit"><input type="number" id="setupWeight" class="input" min="1" step="any" placeholder="—" value="' + esc(st.weight) + '">' +
          '<select class="select" id="setupWeightUnit" aria-label="' + esc(tr("profiles.setup.about.weightUnit", null, "Weight unit")) + '"><option value="kg"' + (st.weightUnit === "kg" ? " selected" : "") + ">kg</option><option value=\"lb\"" + (st.weightUnit === "lb" ? " selected" : "") + ">lb</option></select></span></label>" +
          "</div>" + errHtml + actionsHTML(tr("profiles.setup.next", null, "Next"));
      }
      if (step === "goals") {
        return "<h2 id=\"profileSetupTitle\">" + esc(tr("profiles.setup.goals.title", null, "Goals")) + "</h2>" +
          '<p class="modal-sub">' + esc(tr("profiles.setup.goals.desc", null, "Optional. Set only what you want to track.")) + "</p>" +
          '<div class="profile-setup-grid">' +
          '<label class="profile-setup-field" for="setupCal">' + esc(tr("profiles.setup.goals.cal", null, "Daily calories")) +
          '<span class="input-with-unit"><input type="number" id="setupCal" class="input" min="50" max="20000" step="1" placeholder="—" value="' + esc(st.cal) + '"><span class="suffix">kcal</span></span></label>' +
          '<label class="profile-setup-field" for="setupDur">' + esc(tr("profiles.setup.goals.dur", null, "Daily workout minutes")) +
          '<span class="input-with-unit"><input type="number" id="setupDur" class="input" min="5" max="720" step="1" placeholder="—" value="' + esc(st.dur) + '"><span class="suffix">min</span></span></label>' +
          '<label class="profile-setup-field" for="setupWk">' + esc(tr("profiles.setup.goals.weekly", null, "Weekly workouts")) +
          '<span class="input-with-unit"><input type="number" id="setupWk" class="input" min="1" max="7" step="1" placeholder="—" value="' + esc(st.wk) + '"><span class="suffix">/ 7</span></span></label>' +
          "</div>" + errHtml + actionsHTML(tr("profiles.setup.next", null, "Next"));
      }
      if (step === "rest") {
        const sel = st.rest != null ? st.rest : 3;
        return "<h2 id=\"profileSetupTitle\">" + esc(tr("profiles.setup.rest.title", null, "Rest days")) + "</h2>" +
          '<p class="modal-sub">' + esc(tr("profiles.setup.rest.desc", null, "Optional. Regular rest days you plan each week. You can still log rest days one by one in the Calendar.")) + "</p>" +
          '<div class="profile-setup-rest" role="group" aria-label="' + esc(tr("profiles.setup.rest.allowance", null, "Rest days per week")) + '">' +
          [0, 1, 2, 3, 4, 5, 6].map((n) => '<button type="button" class="seg-btn' + (sel === n ? " is-active" : "") + '" data-prest="' + n + '" aria-pressed="' + (sel === n) + '">' + n + "</button>").join("") +
          "</div>" +
          '<p class="profile-setup-hint">' + esc(tr("profiles.setup.rest.linked", { workouts: 7 - sel }, "Weekly workouts goal: {workouts}")) + "</p>" +
          errHtml + actionsHTML(tr("profiles.setup.next", null, "Next"));
      }
      /* review */
      const summary = [];
      summary.push(tr("profiles.setup.review.name", null, "Name") + ": " + p.cleanName(st.name));
      summary.push(tr("profiles.setup.review.avatar", null, "Avatar") + ": " + avatarName(st.avatar));
      if (st.age !== "") summary.push(tr("profiles.setup.review.age", null, "Age") + ": " + esc(st.age));
      if (st.height !== "") summary.push(tr("profiles.setup.review.height", null, "Height") + ": " + esc(st.height) + " " + esc(st.heightUnit));
      if (st.weight !== "") summary.push(tr("profiles.setup.review.weight", null, "Weight") + ": " + esc(st.weight) + " " + esc(st.weightUnit));
      const goalsBits = [];
      if (st.cal !== "") goalsBits.push(st.cal + " kcal");
      if (st.dur !== "") goalsBits.push(st.dur + " min");
      if (st.wk !== "") goalsBits.push(tr("profiles.setup.goals.weekly", null, "Weekly workouts") + ": " + st.wk);
      summary.push(tr("profiles.setup.review.goals", null, "Goals") + ": " + (goalsBits.length ? esc(goalsBits.join(" · ")) : esc(tr("profiles.setup.review.none", null, "None"))));
      if (st.restTouched && st.rest != null) summary.push(tr("profiles.setup.rest.title", null, "Rest days") + ": " + st.rest);
      return "<h2 id=\"profileSetupTitle\">" + esc(tr("profiles.setup.review.title", null, "Review and finish")) + "</h2>" +
        '<p class="modal-sub">' + esc(tr("profiles.setup.review.desc", null, "Check your profile. You can go back to edit anything or finish now.")) + "</p>" +
        '<ul class="profile-review-list">' + summary.map((line) => "<li>" + line + "</li>").join("") + "</ul>" +
        errHtml + actionsHTML(tr("profiles.setup.finish", null, "Finish"));
    }

    function render() {
      root.innerHTML = '<div class="profile-setup-card"><form id="profileSetupForm" novalidate>' + stepHTML() + "</form></div>";
    }

    async function finish() {
      const btn = document.getElementById("setupPrimary");
      if (btn) btn.disabled = true;
      const res = await p.createFirstProfile({ name: st.name, avatar: st.avatar });
      if (!res.ok) {
        st.error = res.message || tr("profiles.err.createFailed", null, "The profile could not be created.");
        render();
        return;
      }
      if (!isMigration) {
        try {
          const settingsPatch = {};
          const age = st.age !== "" ? Number(st.age) : null;
          if (age != null && isFinite(age)) settingsPatch.age = age;
          const h = st.height !== "" ? Number(st.height) : null;
          if (h != null && isFinite(h)) { settingsPatch.height = h; settingsPatch.heightUnit = st.heightUnit; }
          if (st.weight !== "") settingsPatch.weightUnit = st.weightUnit;
          if (Object.keys(settingsPatch).length) await Store().setSettings(settingsPatch);
          const w = st.weight !== "" ? Number(st.weight) : null;
          if (w != null && isFinite(w)) {
            const stt = Focus.Stats;
            const today = stt && typeof stt.todayISO === "function" ? stt.todayISO() : new Date().toISOString().slice(0, 10);
            await Store().addMeasurement({ date: today, type: "Weight", value: w, unit: st.weightUnit, notes: "" });
          }
          const numOrNull = (v) => (v === "" ? null : Number(v));
          const goals = { calPerDay: numOrNull(st.cal), durPerDay: numOrNull(st.dur), workoutsPerWeek: numOrNull(st.wk), weight: null, goalWeightUnit: st.weightUnit };
          if (goals.calPerDay != null || goals.durPerDay != null || goals.workoutsPerWeek != null) await Store().saveGoals(goals);
          if (st.restTouched && st.rest != null) await Store().setAllowedRest(st.rest);
        } catch (e) { /* profile exists; optional data can be set later in Settings */ }
      }
      root.remove();
      if (typeof onDone === "function") onDone(res);
    }

    root.addEventListener("click", (e) => {
      const avatarBtn = e.target.closest("[data-pavatar]");
      if (avatarBtn) {
        st.avatar = avatarBtn.dataset.pavatar;
        captureStep();
        st.error = "";
        render();
        return;
      }
      const restBtn = e.target.closest("[data-prest]");
      if (restBtn) {
        st.rest = Number(restBtn.dataset.prest);
        st.restTouched = true;
        st.error = "";
        captureStep();
        render();
        return;
      }
      const stepBtn = e.target.closest("[data-pstep]");
      if (!stepBtn) return;
      const act = stepBtn.dataset.pstep;
      if (act === "back") {
        captureStep();
        st.error = "";
        st.step = Math.max(0, st.step - 1);
        render();
      } else if (act === "skip") {
        clearStep(steps[st.step]);
        st.error = "";
        st.step++;
        render();
      }
    });

    root.addEventListener("keydown", (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(e.key) < 0) return;
      const btn = e.target.closest && e.target.closest("[data-pavatar]");
      if (!btn) return;
      const opts = Array.from(root.querySelectorAll(".avatar-grid [data-pavatar]")).map((b) => b.dataset.pavatar);
      const nextId = avatarGridNext(opts, btn.dataset.pavatar, e.key);
      if (!nextId) return;
      e.preventDefault();
      st.avatar = nextId;
      captureStep();
      st.error = "";
      render();
      const next = root.querySelector('.avatar-grid [data-pavatar="' + nextId + '"]');
      if (next) { try { next.focus(); } catch (err) { /* ignore */ } }
    });

    root.addEventListener("submit", (e) => {
      if (e.target.id !== "profileSetupForm") return;
      e.preventDefault();
      captureStep();
      const err = validOptional();
      if (err) { st.error = err; render(); return; }
      st.error = "";
      const step = steps[st.step];
      const primary = document.getElementById("setupPrimary");
      if (step === "identity" && isMigration) { finish(); return; }
      if (step === "review") { finish(); return; }
      if (primary) primary.disabled = true;
      st.step = Math.min(steps.length - 1, st.step + 1);
      render();
      const first = root.querySelector("input");
      if (first) setTimeout(() => { try { first.focus(); } catch (err2) { /* ignore */ } }, 20);
    });

    render();
    const first = root.querySelector("#setupName");
    if (first) setTimeout(() => { try { first.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  /* ---------------- wiring ---------------- */

  function initProfilesUI() {
    if (initProfilesUI._done) return;
    initProfilesUI._done = true;
    document.addEventListener("click", (e) => {
      if (!e.target.closest || !e.target.closest("#profilePopover, #profileSwitcherBtn")) closePopoverIfOpen();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePopoverIfOpen();
    });
  }

  Object.assign(Focus.UI, {
    avatarHTML, renderProfileSwitcher, renderProfilePopover,
    toggleProfilePopover: togglePopover, closeProfilePopover: closePopoverIfOpen,
    profilesSettingsHTML, openProfileForm, openDeleteProfileModal,
    openProfileSetup, initProfilesUI
  });
})(window.Focus);
