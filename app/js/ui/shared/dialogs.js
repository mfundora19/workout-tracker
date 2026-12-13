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
  const esc = Focus.UI.esc;
  const ICONS = Focus.UI.ICONS;

  /* ---------------- modal & toast ---------------- */

  /** Close handler of the open modal (registered by openModal). Every close
   *  path — Escape, backdrop, data-close, closeModal() — runs the same cleanup
   *  and onClose callback, so no caller has to re-implement hiding the modal. */
  let activeModalClose = null;

  function openModal(html, opts = {}) {
    const backdrop = document.getElementById("modalBackdrop");
    const modal = document.getElementById("modal");
    modal.innerHTML = html;
    if (opts.wide) modal.classList.add("wide"); else modal.classList.remove("wide");
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      activeModalClose = null;
      backdrop.hidden = true;
      document.body.style.overflow = "";
      modal.classList.remove("wide");
      modal.innerHTML = "";
      if (opts.onClose) opts.onClose();
      // A store mutation may have fired while the dialog was open (its
      // refresh was deferred so the page never rebuilds under a modal).
      if (window.Focus && window.Focus.App && typeof window.Focus.App.flushRender === "function") window.Focus.App.flushRender();
    };
    activeModalClose = close;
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
    const first = modal.querySelector("input:not([type=hidden]), select, textarea");
    if (first) setTimeout(() => first.focus(), 30);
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

  function confirmDialog({ title, message, confirmLabel = "Delete", danger = true, onConfirm }) {
    openModal(`
      <h2>${esc(title)}</h2>
      <p class="modal-sub">${esc(message)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" id="confirmBtn">${esc(confirmLabel)}</button>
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
    let age = "You haven't created a backup yet.";
    if (last) {
      const days = Math.floor((St().parse(St().todayISO()) - St().parse(last.slice(0, 10))) / 86400000);
      age = `It's been <b>${Math.max(0, days)} days</b> since your last backup.`;
    }
    el.innerHTML = `
      <div class="backup-banner" role="status" aria-label="Backup reminder">
        <span class="backup-banner-icon">${ICONS.database}</span>
        <div class="backup-banner-body">
          <b>Time for a backup 💾</b>
          <span>${age} Everything lives only in this browser — a JSON backup is the best way to keep it safe.</span>
        </div>
        <div class="backup-banner-actions">
          <button class="btn btn-ghost btn-sm" data-action="set-backup-reminder" data-set-backup-reminder="off">Turn off</button>
          <button class="btn btn-ghost btn-sm" data-action="dismiss-backup-banner">Not now</button>
          <button class="btn btn-primary btn-sm" data-action="export-backup">${ICONS.database} Back up now</button>
        </div>
        <button class="backup-banner-close" data-action="dismiss-backup-banner" aria-label="Dismiss">✕</button>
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
