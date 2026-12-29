/* =========================================================================
 * Focus.UI — shared dialogs: modal, toast, confirm, backup banner
 * -------------------------------------------------------------------------
 * Modal + toast infrastructure every form and view builds on, plus the
 * dashboard backup-reminder banner. No view-specific code lives here.
 * ========================================================================= */
(function (Focus) {
  "use strict";
  if (!Focus.UI) throw new Error("Focus.UI core must load before ui/shared/dialogs.js.");
  const Store = () => Focus.Store;
  const St = () => Focus.Stats;
  const t = (key, params) => {
    const tr = window.Focus && window.Focus.I18n;
    return tr ? tr.t(key, params) : key;
  };
  const fmtNum = (n) => {
    const tr = window.Focus && window.Focus.I18n;
    if (tr && typeof tr.formatNumber === "function") {
      try { return tr.formatNumber(n); } catch (e) { /* fall back */ }
    }
    return String(n);
  };
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;

  /* ---------------- modal & toast ---------------- */

  /** Close handler of the open modal (registered by openModal). Every close
   *  path — Escape, backdrop, data-close, closeModal() — runs the same cleanup
   *  and onClose callback, so no caller has to re-implement hiding the modal. */
  let activeModalClose = null;
  let activeModalKeydown = null;
  let activeModalOpener = null;

  function modalFocusables(modal) {
    const selector = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
    return Array.from(modal.querySelectorAll(selector)).filter((el) => {
      if (el.disabled || el.hidden || el.tabIndex < 0) return false;
      if (!el.getClientRects().length) return false;
      const cs = window.getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none";
    });
  }

  function openModal(html, opts = {}) {
    const backdrop = document.getElementById("modalBackdrop");
    const modal = document.getElementById("modal");
    const active = document.activeElement;
    const opener = (active && active !== document.body && !modal.contains(active)) ? active : activeModalOpener;
    if (activeModalKeydown) { document.removeEventListener("keydown", activeModalKeydown, true); activeModalKeydown = null; }
    modal.innerHTML = html;
    modal.tabIndex = -1;
    // Every modal gets its accessible name from its visible heading.
    const heading = modal.querySelector("h2, h3");
    if (heading) {
      heading.id = "modalTitle";
      modal.setAttribute("aria-labelledby", "modalTitle");
      modal.removeAttribute("aria-label");
    } else {
      modal.removeAttribute("aria-labelledby");
      modal.setAttribute("aria-label", opts.ariaLabel || "Dialog");
    }
    if (opts.wide) modal.classList.add("wide"); else modal.classList.remove("wide");
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      activeModalClose = null;
      activeModalOpener = null;
      if (activeModalKeydown) { document.removeEventListener("keydown", activeModalKeydown, true); activeModalKeydown = null; }
      backdrop.hidden = true;
      document.body.style.overflow = "";
      modal.classList.remove("wide");
      modal.removeAttribute("aria-labelledby");
      modal.removeAttribute("aria-label");
      modal.innerHTML = "";
      if (opts.onClose) opts.onClose();
      // A store mutation may have fired while the dialog was open (its
      // refresh was deferred so the page never rebuilds under a modal).
      if (window.Focus && window.Focus.App && typeof window.Focus.App.flushRender === "function") window.Focus.App.flushRender();
      // Return focus to the trigger after the close/render settles. A
      // store-driven re-render may have replaced the opener: look for the
      // equivalent button by action (+ id/type), then fall back to the
      // selected Body Progress tab or its Add measurement button.
      setTimeout(() => {
        if (activeModalClose) return;
        const focusEl = (el) => {
          if (!el || typeof el.focus !== "function") return;
          try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
        };
        if (opener && opener.isConnected) { focusEl(opener); return; }
        let target = null;
        const ds = opener && opener.dataset;
        if (ds && ds.action) {
          const sameAction = Array.from(document.querySelectorAll('[data-action="' + String(ds.action).replace(/"/g, '\\"') + '"]'));
          const dsKeys = Object.keys(ds);
          const matches = sameAction.filter((el) => {
            if (!el.isConnected || el === opener) return false;
            // Same action and exact same data-* set (id/type/date), so identical
            // buttons in other views are not chosen by mistake.
            const elKeys = Object.keys(el.dataset);
            return elKeys.length === dsKeys.length && dsKeys.every((k) => el.dataset[k] === ds[k]);
          });
          target = matches.find((el) => el.getClientRects().length > 0) || null;
        }
        if (!target && window.Focus && window.Focus.App && window.Focus.App.currentView === "calendar" &&
            window.Focus.UI && typeof window.Focus.UI.refocusCalendarAfterMutation === "function") {
          const act = opener && opener.dataset ? opener.dataset.action : "";
          const mode = act === "quick-rest" ? "rest-added" : act === "delete-rest" ? "rest-removed" : act === "delete-workout" ? "workout-deleted" : act === "edit-workout" ? "workout-moved" : "";
          if (window.Focus.UI.refocusCalendarAfterMutation(mode)) return;
        }
        if (!target) {
          const head = document.getElementById("progressHead");
          if (head && head.getClientRects().length) {
            target = head.querySelector('[role="tab"][aria-selected="true"]') || head.querySelector('[data-action="add-measurement"]');
          }
        }
        focusEl(target);
      }, 0);
    };
    activeModalClose = close;
    activeModalOpener = opener;
    // Trap Tab / Shift+Tab inside the dialog while it is open.
    activeModalKeydown = (e) => {
      if (closed) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== "Tab") return;
      const items = modalFocusables(modal);
      if (!items.length) { e.preventDefault(); try { modal.focus(); } catch (err) { /* ignore */ } return; }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || !modal.contains(current)) { e.preventDefault(); last.focus(); }
      } else if (current === last || !modal.contains(current)) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", activeModalKeydown, true);
    backdrop.onclick = (e) => { if (e.target === backdrop && !opts.sticky) close(); };
    modal.querySelectorAll("[data-close]").forEach((b) => (b.onclick = close));
    const f = modal.querySelector("form");
    if (f) {
      f.addEventListener("submit", (e) => {
        e.preventDefault();
        if (opts.onSubmit) opts.onSubmit(f, { close });
      });
    }
    if (opts.onOpen) opts.onOpen(modal);
    setTimeout(() => {
      if (closed) return;
      const fields = modalFocusables(modal);
      const firstField = fields.find((el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));
      const target = firstField || fields[0] || modal;
      try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* ignore */ } }
    }, 30);
    return { close, modal };
  }

  function closeModal() {
    if (activeModalClose) { activeModalClose(); return; }
    // Nothing tracked (already closed): just make sure it can't linger visible.
    document.getElementById("modalBackdrop").hidden = true;
    document.body.style.overflow = "";
  }

  function toast(msg, type = "success", ms = 3200) {
    const region = document.getElementById("toastRegion");
    const t = document.createElement("div");
    t.className = "toast " + type;
    const ic = type === "success" ? ICONS.check : type === "error" ? ICONS.x : ICONS.zap;
    t.innerHTML = `${ic}<span>${esc(msg)}</span>`;
    region.appendChild(t);
    setTimeout(() => {
      t.classList.add("out");
      setTimeout(() => t.remove(), 300);
    }, ms);
  }

  function confirmDialog({ title, message, confirmLabel, danger = true, onConfirm }) {
    const label = confirmLabel || t("shell.common.delete");
    openModal(`
      <h2>${esc(title)}</h2>
      <p class="modal-sub">${esc(message)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>${esc(t("shell.common.cancel"))}</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" id="confirmBtn">${esc(label)}</button>
      </div>`, {
      onOpen: (m) => {
        m.querySelector("#confirmBtn").addEventListener("click", () => {
          closeModal();
          onConfirm();
        });
      }
    });
  }

  /** Backup-reminder banner — shown at the top of the Dashboard when no backup
   *  exists or the last one is ≥ backupReminderDays old. Dismissible; "Back up
   *  now" reuses the export-backup action. Rendered into #backupBanner so data
   *  re-renders of the dashboard grid never wipe it out. */
  function showBackupBanner() {
    const s = Store().settings;
    const el = document.getElementById("backupBanner");
    if (!el) return;
    const last = s.lastBackupAt;
    let age = t("shell.backup.ageNone");
    if (last) {
      const days = Math.max(0, Math.floor((St().parse(St().todayISO()) - St().parse(last.slice(0, 10))) / 86400000));
      age = t("shell.backup.ageDays", { count: days, days: fmtNum(days) });
    }
    el.innerHTML = `
      <div class="backup-banner" role="status" aria-label="${esc(t("shell.backup.aria"))}">
        <span class="backup-banner-icon">${ICONS.database}</span>
        <div class="backup-banner-body">
          <b>${esc(t("shell.backup.title"))}</b>
          <span>${age} ${esc(t("shell.backup.privacy"))}</span>
        </div>
        <div class="backup-banner-actions">
          <button class="btn btn-ghost btn-sm" data-action="set-backup-reminder" data-set-backup-reminder="off">${esc(t("shell.backup.turnOff"))}</button>
          <button class="btn btn-ghost btn-sm" data-action="dismiss-backup-banner">${esc(t("shell.backup.notNow"))}</button>
          <button class="btn btn-primary btn-sm" data-action="export-backup">${ICONS.database} ${esc(t("shell.backup.backUpNow"))}</button>
        </div>
        <button class="backup-banner-close" data-action="dismiss-backup-banner" aria-label="${esc(t("shell.backup.dismiss"))}">✕</button>
      </div>`;
  }

  function hideBackupBanner() {
    const el = document.getElementById("backupBanner");
    if (el) el.innerHTML = "";
  }

  /* ---------------- public ---------------- */

  Object.assign(Focus.UI, {
    openModal, closeModal, toast, confirmDialog,
    showBackupBanner, hideBackupBanner
  });
})(window.Focus);
