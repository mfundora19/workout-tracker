/* Focus PWA end-to-end check (native Bun + Chrome DevTools Protocol).
 *
 * Usage: "$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs
 *
 * Starts a local static server on 127.0.0.1 (a secure context) and a fresh
 * headless Chrome profile, then verifies:
 *   1. First visit: app boots, manifest is served, service worker installs,
 *      app shell + lazy libraries are precached, IndexedDB opens at v3.
 *   2. Offline (DevTools network emulation): reload from cache, navigate the
 *      views, save/edit/delete workouts + measurements + settings, create a
 *      backup, export Excel and PDF, reopen the app and confirm persistence.
 *   3. Reconnection: records stay in IndexedDB and are not duplicated.
 *   4. Hosting outage (server stopped): app and local writes keep working.
 *   5. Update: v2 worker waits, notice appears, old cache stays until the
 *      user reloads, then v2 replaces it and all data survives.
 *   6. Local file:// copy: app boots, skips the service worker, and IndexedDB
 *      still works in the tested browser.
 *
 * The test never touches a real browser profile: it always creates and
 * removes a temporary Chrome user-data-dir. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8932;
const DEBUG_PORT = 9333;
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const swSource = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const SW_VERSION = /const CACHE_VERSION = "([^"]+)"/.exec(swSource)[1];
const NEXT_VERSION = "v" + (parseInt(SW_VERSION.replace(/\D/g, ""), 10) + 1);
const CACHE_V1 = "focus-app-" + SW_VERSION;
const CACHE_V2 = "focus-app-" + NEXT_VERSION;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf"
};

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log("PASS " + name);
  } else {
    fail++;
    failures.push(name + (extra !== undefined ? " -> " + extra : ""));
    console.log("FAIL " + name + (extra !== undefined ? " -> " + extra : ""));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- controllable static server ---------------- */

const serverState = { updated: false, requests: [] };
let server = null;

function startServer() {
  server = Bun.serve({
    port: PORT,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      serverState.requests.push({ method: req.method, path: url.pathname + url.search });
      if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("method not allowed", { status: 405 });
      }
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/index.html";
      const fp = path.join(ROOT, rel.replace(/^\//, ""));
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        return new Response("not found", { status: 404 });
      }
      const ext = path.extname(fp).toLowerCase();
      const headers = { "content-type": MIME[ext] || "application/octet-stream", "cache-control": "no-store" };
      if (serverState.updated && rel === "/sw.js") {
        const sw = fs.readFileSync(fp, "utf8").replace(`const CACHE_VERSION = "${SW_VERSION}";`, `const CACHE_VERSION = "${NEXT_VERSION}";`);
        return new Response(sw, { headers });
      }
      if (serverState.updated && rel === "/index.html") {
        const html = fs.readFileSync(fp, "utf8").replace("</head>", '<meta name="focus-test-version" content="2"></head>');
        return new Response(html, { headers });
      }
      return new Response(Bun.file(fp), { headers });
    }
  });
  return server;
}

/* ---------------- minimal CDP client ---------------- */

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(new Error("CDP websocket failed: " + (e && e.message ? e.message : e)));
    });
    this.ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
        return;
      }
      const list = this.listeners.get(msg.method);
      if (list) this.listeners.set(msg.method, list.filter((fn) => fn(msg.params) !== false));
    };
    this.ws.onclose = () => { this.closed = true; };
  }
  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("CDP closed"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    const list = this.listeners.get(method) || [];
    list.push(fn);
    this.listeners.set(method, list);
  }
  waitEvent(method, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for " + method)), timeout);
      const handler = (params) => {
        clearTimeout(timer);
        resolve(params);
        return false;
      };
      this.on(method, handler);
    });
  }
}

const pageErrors = [];
let cdp = null;

async function evalJS(expression) {
  const res = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (res.exceptionDetails) {
    const d = res.exceptionDetails;
    throw new Error("Page exception: " + ((d.exception && (d.exception.description || d.exception.value)) || d.text));
  }
  return res.result ? res.result.value : undefined;
}

async function waitFor(expression, desc, timeout = 25000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    try {
      if (await evalJS(expression)) return true;
    } catch (e) {
      last = e;
    }
    await sleep(120);
  }
  throw new Error("Timed out waiting for " + desc + (last ? " (" + last.message + ")" : ""));
}

async function waitAppReady(desc) {
  await waitFor(
    "!!(window.Focus && window.Focus.Store && window.Focus.Store.ready === true && window.Focus.UI && (() => { const v = document.querySelector('.view:not([hidden])'); return v && v.textContent.trim().length > 0; })())",
    desc || "app boot"
  );
}

async function navigate(url, desc) {
  const loaded = cdp.waitEvent("Page.loadEventFired", 30000);
  await cdp.send("Page.navigate", { url });
  await loaded;
  if (desc) await waitAppReady(desc);
}

async function reload(desc) {
  const loaded = cdp.waitEvent("Page.loadEventFired", 30000);
  await cdp.send("Page.reload", { ignoreCache: false });
  await loaded;
  if (desc) await waitAppReady(desc);
}

async function setOffline(offline) {
  await cdp.send("Network.emulateNetworkConditions", {
    offline,
    latency: 0,
    downloadThroughput: offline ? 0 : -1,
    uploadThroughput: offline ? 0 : -1,
    connectionType: offline ? "none" : "wifi"
  });
}

async function inspectIdb() {
  return evalJS(`new Promise((resolve, reject) => {
    const req = indexedDB.open("focus-tracker");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const info = { version: db.version, stores: Array.from(db.objectStoreNames).sort() };
      const tx = db.transaction(["workouts", "measurements", "rests_p", "rests", "profiles", "appmeta"], "readonly");
      const out = {};
      tx.objectStore("workouts").count().onsuccess = (e) => { out.workouts = e.target.result; };
      tx.objectStore("measurements").count().onsuccess = (e) => { out.measurements = e.target.result; };
      tx.objectStore("rests_p").count().onsuccess = (e) => { out.rests = e.target.result; };
      tx.objectStore("rests").count().onsuccess = (e) => { out.legacyRests = e.target.result; };
      tx.objectStore("profiles").count().onsuccess = (e) => { out.profiles = e.target.result; };
      tx.objectStore("appmeta").count().onsuccess = (e) => { out.meta = e.target.result; };
      tx.oncomplete = () => { db.close(); resolve(Object.assign(info, out)); };
      tx.onerror = () => reject(tx.error);
    };
  })`);
}

/* ---------------- chrome helpers ---------------- */

let chromeChild = null;
let profileDir = null;

async function waitForDebugger() {
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch (e) { /* not up yet */ }
    await sleep(200);
  }
  throw new Error("Chrome debugger did not start");
}

async function stopChrome() {
  if (!chromeChild) return;
  try { Bun.spawnSync(["taskkill", "/F", "/PID", String(chromeChild.pid), "/T"], { stdout: "ignore", stderr: "ignore" }); } catch (e) {}
  chromeChild = null;
  await sleep(800);
}

/* Complete the first-launch profile setup wizard through the real UI and
 * wait for the reload that opens the app with the new profile active. */
async function createFirstProfileViaWizard(name) {
  await waitFor("!!document.getElementById('profileSetup') && !!document.getElementById('setupName')", "first-launch profile setup screen");
  const setup = await evalJS(`({
    avatars: document.querySelectorAll('#profileSetup [data-pavatar]').length,
    overlay: !!document.getElementById('profileSetup'),
    ready: !!(window.Focus && window.Focus.Store && window.Focus.Store.ready),
    profiles: window.Focus && window.Focus.Profiles ? window.Focus.Profiles.count() : -1
  })`);
  check("first launch: profile setup appears before Dashboard with ten avatars and no profile yet", setup.overlay && setup.avatars === 10 && setup.ready === false && setup.profiles === 0, JSON.stringify(setup));
  await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    setVal('setupName', ${JSON.stringify(name)});
    document.querySelector('#profileSetup [data-pavatar="avatar-04-barbell"]').click(); await sleep(50);
    document.getElementById('setupPrimary').click(); await sleep(70);
    // Skip the three optional steps (about, goals, rest days) and review.
    for (let i = 0; i < 3; i++) { document.querySelector('#profileSetup [data-pstep="skip"]').click(); await sleep(70); }
    return true;
  })()`);
  try {
    await evalJS("(document.getElementById('setupPrimary').click(), true)");
  } catch (e) { /* the page reloads as soon as the profile is created */ }
  await waitFor("!!(window.Focus && window.Focus.Store && window.Focus.Store.ready === true && window.Focus.Profiles && window.Focus.Profiles.count() === 1 && !document.getElementById('profileSetup'))", "first profile created and app reloaded");
  await waitAppReady("app boot after profile setup");
}

/* ---------------- main ---------------- */

try {
  startServer();
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "focus-pwa-test-"));
  chromeChild = Bun.spawn([
    CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
    "--mute-audio", "--disable-dev-shm-usage",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir}`,
    "about:blank"
  ], { stdout: "ignore", stderr: "ignore" });
  const wsUrl = await waitForDebugger();
  cdp = new CDP(wsUrl);
  await cdp.connect();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  cdp.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails || {};
    pageErrors.push((d.exception && (d.exception.description || d.exception.value)) || d.text || "runtime exception");
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") {
      const txt = (p.args || []).map((a) => a.value || a.description || "").join(" ");
      pageErrors.push("console.error: " + txt);
    }
  });

  /* 1. First visit, online */
  await navigate(BASE);
  await createFirstProfileViaWizard("PWA Tester");
  check("first visit: profile setup completed and Dashboard renders", await evalJS("!document.getElementById('view-dashboard').hidden && document.getElementById('dashGrid').textContent.length > 0 && Focus.Profiles.count() === 1 && Focus.Store.getActiveProfile().name === 'PWA Tester' && Focus.Store.getActiveProfile().avatar === 'avatar-04-barbell' && !!document.querySelector('#profileSwitcherBtn img') && document.querySelector('#profileSwitcherBtn img').getAttribute('src') === 'app/icons/avatars/avatar-04-barbell.svg'"));
  check("first visit: no backup reminder before any data exists", await evalJS("document.getElementById('backupBanner').innerHTML.trim() === '' && !document.querySelector('.backup-banner')"));

  /* Expanded interactive onboarding tour: auto-start, welcome, real section
   * highlights, progress, Next/Previous, Finish, restore and data safety. */
  const autoTour = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isActive = () => !!(window.Focus && Focus.Onboarding && Focus.Onboarding.isActive());
    const start = Date.now();
    while (!(isActive() && document.querySelector('.driver-popover')) && Date.now() - start < 10000) await sleep(60);
    const before = {
      w: Focus.Store.workouts.length, m: Focus.Store.measurements.length,
      profile: Focus.Store.getActiveProfile().name, lang: Focus.Store.settings.language,
      theme: Focus.Store.settings.theme, lastView: Focus.Store.settings.lastView,
      goals: JSON.stringify(Focus.Store.settings.goals || null)
    };
    const initial = {
      active: isActive(),
      popover: !!document.querySelector('.driver-popover'),
      seen: Focus.Onboarding.isSeen(),
      driverLocal: Array.from(document.scripts).some((s) => (s.getAttribute('src') || '').indexOf('app/vendor/driver.js/driver.js.iife.js') !== -1),
      cssLocal: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((l) => (l.getAttribute('href') || '').indexOf('app/vendor/driver.js/driver.css') !== -1)
    };
    const steps = [];
    const pop = () => document.querySelector('.driver-popover');
    const collect = () => {
      const p = pop();
      if (!p) return null;
      const activeEl = document.querySelector('.driver-active-element');
      const realTarget = activeEl && activeEl.id !== 'driver-dummy-element' ? activeEl : null;
      const rect = realTarget ? realTarget.getBoundingClientRect() : null;
      const pr = p.getBoundingClientRect();
      const skip = p.querySelector('.focus-tour-skip-btn');
      const visibleView = document.querySelector('.view:not([hidden])');
      return {
        title: ((p.querySelector('.driver-popover-title') || {}).textContent || '').trim(),
        desc: ((p.querySelector('.driver-popover-description') || {}).textContent || '').trim(),
        progress: ((p.querySelector('.driver-popover-progress-text') || {}).textContent || '').trim(),
        skipText: skip ? skip.textContent.trim() : '',
        skipVisible: !!(skip && !skip.hidden && getComputedStyle(skip).display !== 'none' && skip.getBoundingClientRect().width > 0),
        view: Focus.App.currentView,
        visibleViewId: visibleView ? visibleView.id : '',
        targetTag: realTarget ? realTarget.tagName : '',
        targetViewId: realTarget && realTarget.closest('.view') ? realTarget.closest('.view').id : '',
        targetConnected: !!(realTarget && realTarget.isConnected),
        targetVisible: !!(realTarget && rect && rect.width > 1 && rect.height > 1 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight),
        popoverInViewport: pr.left >= -1 && pr.top >= -1 && pr.right <= window.innerWidth + 1 && pr.bottom <= window.innerHeight + 1,
        nextText: ((p.querySelector('.driver-popover-next-btn') || {}).textContent || '').trim()
      };
    };
    for (let guard = 0; guard < 45; guard++) {
      const info = collect();
      if (!info) break;
      steps.push(info);
      const p = pop();
      const nextBtn = p && p.querySelector('.driver-popover-next-btn');
      if (!nextBtn) break;
      nextBtn.click();
      await sleep(100);
      for (let s = 0; s < 12; s++) {
        if (!pop()) break;
        const el = document.querySelector('.driver-active-element');
        if (!el || el.id === 'driver-dummy-element') break;
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight) break;
        await sleep(90);
      }
    }
    await sleep(220);
    const after = {
      active: isActive(), popover: !!document.querySelector('.driver-popover'),
      overlay: !!document.querySelector('.driver-overlay'), seen: Focus.Onboarding.isSeen(),
      view: Focus.App.currentView, dashboardVisible: !document.getElementById('view-dashboard').hidden,
      lastView: Focus.Store.settings.lastView,
      w: Focus.Store.workouts.length, m: Focus.Store.measurements.length,
      profile: Focus.Store.getActiveProfile().name, lang: Focus.Store.settings.language,
      theme: Focus.Store.settings.theme, goals: JSON.stringify(Focus.Store.settings.goals || null),
      focusNav: !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('nav-item'))
    };
    return { initial, before, steps, after };
  })()`);
  const tourSteps = autoTour.steps || [];
  const tourTotal = tourSteps.length;
  const tourSectionSteps = tourSteps.filter((s) => s.targetTag);
  const tourSections = [];
  tourSectionSteps.forEach((s) => { if (tourSections[tourSections.length - 1] !== s.view) tourSections.push(s.view); });
  const tourCounts = {};
  tourSectionSteps.forEach((s) => { tourCounts[s.view] = (tourCounts[s.view] || 0) + 1; });
  const expectedViews = ["dashboard", "progress", "calendar", "analytics", "myworkouts", "tools", "data", "settings"];
  const sectionTitles = { dashboard: "Dashboard", progress: "Body Progress", calendar: "Calendar", analytics: "Analytics", myworkouts: "My Workouts", tools: "Tools", data: "Data", settings: "Settings" };
  check("auto tour: starts after wizard boot with welcome, local Driver.js and Skip available", autoTour.initial.active && autoTour.initial.popover && autoTour.initial.seen && autoTour.initial.driverLocal && autoTour.initial.cssLocal && tourTotal >= 18 && tourSteps[0].title === "Welcome to Focus" && tourSteps[0].progress === "1 of " + tourTotal && tourSteps[0].skipVisible && tourSteps[0].skipText === "Skip tour", JSON.stringify({ initial: autoTour.initial, total: tourTotal, first: tourSteps[0] }));
  check("auto tour: visits every app section in order with 2-3 feature highlights each", JSON.stringify(tourSections) === JSON.stringify(expectedViews) && expectedViews.every((v) => tourCounts[v] >= 2 && tourCounts[v] <= 3), JSON.stringify({ order: tourSections, counts: tourCounts }));
  const tourTargetProblems = tourSteps.filter((s) => {
    if (!s.targetTag) return false;
    return !s.targetConnected || !s.targetVisible || s.targetViewId !== "view-" + s.view || s.visibleViewId !== "view-" + s.view || !s.popoverInViewport || !s.title || !s.desc || !s.skipVisible || s.skipText !== "Skip tour";
  });
  check("auto tour: every section target is connected, visible and inside the active section; Skip stays visible", tourTargetProblems.length === 0, JSON.stringify(tourTargetProblems.slice(0, 3)));
  const progressProblems = tourSteps.filter((s, i) => {
    if (i === 0) return s.progress !== "1 of " + tourTotal;
    if (i === tourTotal - 1) return s.progress !== tourTotal + " of " + tourTotal;
    return s.progress !== sectionTitles[s.view] + " · " + (i + 1) + " of " + tourTotal;
  });
  check("auto tour: progress is localized with section context and truthful total", progressProblems.length === 0 && tourSteps[tourTotal - 1].title === "You're all set" && !tourSteps[tourTotal - 1].skipVisible && tourSteps[tourTotal - 2].nextText === "Next", JSON.stringify({ total: tourTotal, problems: progressProblems.slice(0, 3), last: tourSteps[tourTotal - 1] }));
  check("auto tour: Finish closes overlay, marks seen, restores dashboard/focus and preserves all data", autoTour.after.active === false && autoTour.after.popover === false && autoTour.after.overlay === false && autoTour.after.seen === true && autoTour.after.view === "dashboard" && autoTour.after.dashboardVisible && autoTour.after.lastView === autoTour.before.lastView && autoTour.after.w === autoTour.before.w && autoTour.after.m === autoTour.before.m && autoTour.after.profile === autoTour.before.profile && autoTour.after.lang === autoTour.before.lang && autoTour.after.theme === autoTour.before.theme && autoTour.after.goals === autoTour.before.goals && autoTour.after.focusNav === true, JSON.stringify({ after: autoTour.after, before: autoTour.before }));

  await reload("reload after tour is seen");
  await sleep(1300);
  const seenReload = await evalJS(`({
    active: Focus.Onboarding.isActive(), popover: !!document.querySelector('.driver-popover'),
    seen: Focus.Onboarding.isSeen(), view: Focus.App.currentView,
    driverLoaded: Array.from(document.scripts).some((s) => (s.getAttribute('src') || '').endsWith('driver.js.iife.js')),
    driverCss: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((l) => (l.getAttribute('href') || '').endsWith('driver.css')),
    dashboardVisible: !document.getElementById('view-dashboard').hidden
  })`);
  check("seen profile: reload does not auto-show the tour and Driver.js stays unloaded", seenReload.active === false && seenReload.popover === false && seenReload.seen === true && seenReload.view === "dashboard" && seenReload.dashboardVisible && seenReload.driverLoaded === false && seenReload.driverCss === false, JSON.stringify(seenReload));

  const manifestInfo = await evalJS(`(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return { ok: false };
    const res = await fetch(link.getAttribute('href'));
    const json = await res.json();
    return { ok: res.ok, ct: res.headers.get('content-type') || '', name: json.name, icons: (json.icons || []).length, display: json.display, scope: json.scope, startUrl: json.start_url };
  })()`);
  check("manifest link loads with application/manifest+json", manifestInfo.ok && manifestInfo.ct.includes("application/manifest+json"), JSON.stringify(manifestInfo));
  check("manifest describes Focus with 3 icons", manifestInfo.name.includes("Focus") && manifestInfo.icons === 3 && manifestInfo.display === "standalone" && manifestInfo.scope === "./" && manifestInfo.startUrl === "./", JSON.stringify(manifestInfo));
  const parsedManifest = await cdp.send("Page.getAppManifest");
  check("Chrome parses the manifest without errors", parsedManifest.url.endsWith("/manifest.webmanifest") && (!parsedManifest.errors || parsedManifest.errors.length === 0), JSON.stringify(parsedManifest.errors || []));
  const installability = await cdp.send("Page.getInstallabilityErrors");
  check("Chrome reports no PWA installability errors", !installability.installabilityErrors || installability.installabilityErrors.length === 0, JSON.stringify(installability.installabilityErrors || []));
  await waitFor("Focus.Pwa && Focus.Pwa.getStatus().offlineReady === true", "service worker active and controlling");
  const pwaStatus = await evalJS("Focus.Pwa.getStatus()");
  check("service worker registered and controlling the page", pwaStatus.supported && pwaStatus.registered && pwaStatus.offlineReady && !pwaStatus.error, JSON.stringify(pwaStatus));
  const swInfo = await evalJS(`(async () => {
    const reg = await navigator.serviceWorker.ready;
    return { scope: reg.scope, active: !!reg.active, controller: !!navigator.serviceWorker.controller };
  })()`);
  check("service worker scope matches deployment root", swInfo.scope === BASE && swInfo.active && swInfo.controller, JSON.stringify(swInfo));
  const cacheInfo = await evalJS(`(async () => {
    const keys = await caches.keys();
    const cache = await caches.open('${CACHE_V1}');
    const entries = await cache.keys();
    const has = async (u) => !!(await cache.match(u));
    return {
      keys,
      count: entries.length,
      hasIndex: await has('./index.html'),
      hasCss: entries.some((req) => req.url.indexOf('/app/css/pwa.css?v=') !== -1),
      hasPdfmake: await has('./app/vendor/pdfmake/0.3.16/fonts_barlow.js'),
      hasXlsx: await has('./app/lib/xlsx.full.min.js'),
      hasDriver: await has('./app/vendor/driver.js/driver.js.iife.js'),
      hasSeedData: await has('./app/js/seed-data.js')
    };
  })()`);
  check("cache focus-app-shell holds the full app shell and lazy libraries", cacheInfo.keys.includes(CACHE_V1) && cacheInfo.count >= 72 && cacheInfo.hasIndex && cacheInfo.hasCss && cacheInfo.hasPdfmake && cacheInfo.hasXlsx && cacheInfo.hasDriver && !cacheInfo.hasSeedData, JSON.stringify(cacheInfo));
  const idbFresh = await inspectIdb();
  check("IndexedDB schema upgraded (focus-tracker v4 with profiles, appmeta and rests_p)", idbFresh.version === 4 && idbFresh.stores.join(",") === "appmeta,measurements,profiles,rests,rests_p,settings,workouts" && idbFresh.profiles === 1 && idbFresh.meta >= 2 && idbFresh.legacyRests === 0, JSON.stringify(idbFresh));

  /* Online writes before going offline */
  const online = await evalJS(`(async () => {
    const d = Focus.Stats.todayISO();
    const w = await Focus.Store.addWorkout({ date: d, type: 'Chest', duration: 30, calories: 210, notes: 'pwa online' });
    const m = await Focus.Store.addMeasurement({ date: d, type: 'Weight', value: 80, unit: 'kg', notes: 'pwa online' });
    await Focus.Store.setSetting('weekStartsOn', 'sunday');
    return { wid: w.id, mid: m.id, workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length };
  })()`);
  const idbAfterOnline = await inspectIdb();
  check("online records write directly to IndexedDB", idbAfterOnline.workouts === online.workouts && idbAfterOnline.measurements === online.measurements, JSON.stringify({ idb: idbAfterOnline, online }));
  check("online backup includes saved records", await evalJS(`(() => { const b = Focus.Store.exportBackup(); return !!b.workouts.find(w => w.id === ${JSON.stringify(online.wid)}) && !!b.measurements.find(m => m.id === ${JSON.stringify(online.mid)}) && b.settings.weekStartsOn === 'sunday'; })()`));

  /* Online localization: exact selector location, immediate switch, persistence, unsaved input preserved */
  const langOnline = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rec = () => Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)}) || {};
    const before = { workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length, note: rec().notes, type: rec().type };
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="profile"]').click(); await sleep(40);
    const h = document.getElementById("setHeight");
    if (h) { h.value = "181"; h.dispatchEvent(new Event("input", { bubbles: true })); }
    const esBtn = document.querySelector('#view-settings [data-action="set-language"][data-language="es"]');
    if (!esBtn) return { error: "no selector" };
    esBtn.click(); await sleep(150);
    const afterEs = {
      lang: Focus.I18n.getLanguage(), htmlLang: document.documentElement.lang, stored: Focus.Store.settings.language,
      cached: JSON.parse(localStorage.getItem("focus:prefs") || "{}").language,
      title: document.title, metaTitle: Focus.I18n.t("meta.title"),
      viewSettings: !document.getElementById("view-settings").hidden,
      profileActive: !!document.querySelector('#view-settings [data-tab="profile"].is-active'),
      height: (document.getElementById("setHeight") || {}).value,
      selectorCount: document.querySelectorAll('#view-settings [data-action="set-language"]').length,
      selectorOutside: document.querySelectorAll('[data-action="set-language"]').length,
      esActive: !!document.querySelector('#view-settings [data-action="set-language"][data-language="es"].is-active'),
      tabs: Array.from(document.querySelectorAll('#view-settings [role="tab"]')).map((b) => b.textContent),
      navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
      navWorkouts: document.querySelector('.nav-item[data-view="myworkouts"] span').textContent,
      workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length,
      note: rec().notes, type: rec().type,
      missing: Focus.I18n.getMissingKeys().es || []
    };
    const enBtn = document.querySelector('#view-settings [data-action="set-language"][data-language="en"]');
    enBtn.click(); await sleep(120);
    const afterEn = { lang: Focus.I18n.getLanguage(), stored: Focus.Store.settings.language, navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent, height: (document.getElementById("setHeight") || {}).value };
    // Return the URL to the dashboard without entering it now, so the
    // once-per-day backup reminder check still runs on the offline reload.
    try { history.replaceState(null, "", "#/dashboard"); } catch (e) {}
    return { before, afterEs, afterEn };
  })()`);
  check("online i18n: language selector lives in Settings > Profile with no separate Language tab", !langOnline.error && langOnline.afterEs.selectorCount === 2 && langOnline.afterEs.selectorOutside === 2 && langOnline.afterEs.tabs.length === 8 && !langOnline.afterEs.tabs.some((t) => /language|idioma/i.test(t)), JSON.stringify(langOnline.afterEs && { selectorCount: langOnline.afterEs.selectorCount, tabs: langOnline.afterEs.tabs }));
  check("online i18n: switching to Spanish is immediate, persists, and keeps view, unsaved input and data", !langOnline.error && langOnline.afterEs.lang === "es" && langOnline.afterEs.htmlLang === "es" && langOnline.afterEs.stored === "es" && langOnline.afterEs.cached === "es" && langOnline.afterEs.title === langOnline.afterEs.metaTitle && langOnline.afterEs.title.includes("Entrenamiento") && langOnline.afterEs.viewSettings && langOnline.afterEs.profileActive && langOnline.afterEs.height === "181" && langOnline.afterEs.esActive && langOnline.afterEs.navDashboard === "Panel" && langOnline.afterEs.navWorkouts === "Mis entrenamientos" && langOnline.afterEs.missing.length === 0 && langOnline.afterEs.workouts === langOnline.before.workouts && langOnline.afterEs.measurements === langOnline.before.measurements && langOnline.afterEs.note === langOnline.before.note && langOnline.afterEs.type === langOnline.before.type, JSON.stringify(langOnline.afterEs || langOnline));
  check("online i18n: switching back to English works and still keeps the typed value", !langOnline.error && langOnline.afterEn.lang === "en" && langOnline.afterEn.stored === "en" && langOnline.afterEn.navDashboard === "Dashboard" && langOnline.afterEn.height === "181", JSON.stringify(langOnline.afterEn));

  /* Manual replay: works with onboardingSeen true, supports Next/Previous,
   * Skip midway, close (×), Escape, repeated runs and single-instance guard,
   * while restoring Settings > Preferences, focus and lastView. */
  const manualTour = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const wait = async (fn, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 3000)) { if (fn()) return true; await sleep(40); }
      return false;
    };
    const data = () => ({ w: Focus.Store.workouts.length, m: Focus.Store.measurements.length, name: Focus.Store.getActiveProfile().name, lang: Focus.Store.settings.language, theme: Focus.Store.settings.theme });
    const pop = () => document.querySelector('.driver-popover');
    const title = () => pop() ? (pop().querySelector('.driver-popover-title') || {}).textContent || '' : '';
    const progress = () => pop() ? (pop().querySelector('.driver-popover-progress-text') || {}).textContent || '' : '';
    const before = data();
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="preferences"]').click(); await sleep(80);
    await sleep(140);
    const original = { view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab, seen: Focus.Onboarding.isSeen() };
    const replay = document.querySelector('[data-action="replay-tour"]');
    replay.focus();
    replay.click();
    await wait(() => Focus.Onboarding.isActive() && !!pop(), 3000);
    const step1 = { title: title(), progress: progress(), skip: pop() ? (pop().querySelector('.focus-tour-skip-btn') || {}).textContent || '' : '', seen: Focus.Onboarding.isSeen(), view: Focus.App.currentView };
    pop().querySelector('.driver-popover-next-btn').click(); await sleep(160);
    const step2 = {
      title: title(), progress: progress(), view: Focus.App.currentView,
      targetView: (document.querySelector('.driver-active-element') && document.querySelector('.driver-active-element').closest('.view')) ? document.querySelector('.driver-active-element').closest('.view').id : ''
    };
    pop().querySelector('.driver-popover-next-btn').click(); await sleep(160);
    const step3 = { title: title(), progress: progress(), view: Focus.App.currentView };
    pop().querySelector('.driver-popover-prev-btn').click(); await sleep(160);
    const afterPrev = { title: title(), progress: progress(), view: Focus.App.currentView };
    pop().querySelector('.focus-tour-skip-btn').click(); await sleep(200);
    const afterSkip = {
      active: Focus.Onboarding.isActive(), popover: !!pop(), overlay: !!document.querySelector('.driver-overlay'),
      view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab,
      settingsVisible: !document.getElementById('view-settings').hidden,
      focusReplay: !!(document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-action') === 'replay-tour'),
      seen: Focus.Onboarding.isSeen(), data: data()
    };
    document.querySelector('[data-action="replay-tour"]').click();
    await wait(() => Focus.Onboarding.isActive() && !!pop(), 3000);
    await sleep(120);
    const second = { active: Focus.Onboarding.isActive(), popovers: document.querySelectorAll('.driver-popover').length, overlays: document.querySelectorAll('.driver-overlay').length, title: title() };
    const secondStart = await Focus.Onboarding.startTour();
    await sleep(140);
    second.afterSecondStartPopovers = document.querySelectorAll('.driver-popover').length;
    second.afterSecondStartOverlays = document.querySelectorAll('.driver-overlay').length;
    second.afterSecondStartActive = Focus.Onboarding.isActive();
    second.secondStart = secondStart;
    pop().querySelector('.driver-popover-close-btn').click(); await sleep(220);
    const afterClose = {
      active: Focus.Onboarding.isActive(), popover: !!pop(), overlay: !!document.querySelector('.driver-overlay'),
      view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab,
      focusReplay: !!(document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-action') === 'replay-tour')
    };
    document.querySelector('[data-action="replay-tour"]').click();
    await wait(() => Focus.Onboarding.isActive() && !!pop(), 3000);
    await sleep(140);
    const escapeStart = { active: Focus.Onboarding.isActive(), popover: !!pop(), view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, title: title() };
    return { before, original, step1, step2, step3, afterPrev, afterSkip, second, afterClose, escapeStart };
  })()`);
  check("manual replay: starts from Settings > Preferences with seen flag true, welcome and Skip", manualTour.original.view === "settings" && manualTour.original.lastView === "settings" && manualTour.original.tab === "preferences" && manualTour.original.seen === true && manualTour.step1.title === "Welcome to Focus" && /^1 of \d+$/.test(manualTour.step1.progress) && manualTour.step1.skip === "Skip tour" && manualTour.step1.seen === true, JSON.stringify({ original: manualTour.original, step1: manualTour.step1 }));
  check("manual replay: Next/Previous navigate real sections and targets", manualTour.step2.title === "Quick Add" && manualTour.step2.view === "dashboard" && manualTour.step2.targetView === "view-dashboard" && /^Dashboard · 2 of \d+$/.test(manualTour.step2.progress) && manualTour.step3.title === "Records & milestones" && /^Dashboard · 3 of \d+$/.test(manualTour.step3.progress) && manualTour.afterPrev.title === "Quick Add" && manualTour.afterPrev.view === "dashboard" && /^Dashboard · 2 of \d+$/.test(manualTour.afterPrev.progress), JSON.stringify({ step2: manualTour.step2, step3: manualTour.step3, afterPrev: manualTour.afterPrev }));
  check("manual replay: Skip midway restores original Settings tab/focus, lastView and data", manualTour.afterSkip.active === false && manualTour.afterSkip.popover === false && manualTour.afterSkip.overlay === false && manualTour.afterSkip.view === "settings" && manualTour.afterSkip.settingsVisible && manualTour.afterSkip.tab === "preferences" && manualTour.afterSkip.lastView === "settings" && manualTour.afterSkip.focusReplay && manualTour.afterSkip.seen === true && JSON.stringify(manualTour.afterSkip.data) === JSON.stringify(manualTour.before), JSON.stringify(manualTour.afterSkip));
  check("manual replay: repeated replay stays single-instance and close (×) restores Settings", manualTour.second.active === true && manualTour.second.popovers === 1 && manualTour.second.overlays === 1 && manualTour.second.secondStart === true && manualTour.second.afterSecondStartPopovers === 1 && manualTour.second.afterSecondStartOverlays === 1 && manualTour.second.afterSecondStartActive === true && manualTour.afterClose.active === false && manualTour.afterClose.popover === false && manualTour.afterClose.overlay === false && manualTour.afterClose.view === "settings" && manualTour.afterClose.tab === "preferences" && manualTour.afterClose.lastView === "settings" && manualTour.afterClose.focusReplay === true, JSON.stringify({ second: manualTour.second, afterClose: manualTour.afterClose }));
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(240);
  const afterEscape = await evalJS(`({
    active: Focus.Onboarding.isActive(), popover: !!document.querySelector('.driver-popover'), overlay: !!document.querySelector('.driver-overlay'),
    view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab,
    settingsVisible: !document.getElementById('view-settings').hidden,
    focusReplay: !!(document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-action') === 'replay-tour'),
    seen: Focus.Onboarding.isSeen(), w: Focus.Store.workouts.length, m: Focus.Store.measurements.length,
    lang: Focus.Store.settings.language, theme: Focus.Store.settings.theme
  })`);
  check("manual replay: Escape closes the tour and restores Settings > Preferences, focus and data", manualTour.escapeStart.active === true && manualTour.escapeStart.title === "Welcome to Focus" && afterEscape.active === false && afterEscape.popover === false && afterEscape.overlay === false && afterEscape.view === "settings" && afterEscape.settingsVisible && afterEscape.tab === "preferences" && afterEscape.lastView === "settings" && afterEscape.focusReplay === true && afterEscape.seen === true && afterEscape.w === manualTour.before.w && afterEscape.m === manualTour.before.m && afterEscape.lang === "en" && afterEscape.theme === manualTour.before.theme, JSON.stringify({ escapeStart: manualTour.escapeStart, afterEscape }));

  /* Mobile width + reduced motion: the popover stays inside the viewport,
   * controls do not overlap or cause horizontal scroll, Skip stays usable. */
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const mobileTour = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const wait = async (fn, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 3000)) { if (fn()) return true; await sleep(40); }
      return false;
    };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('[data-action="replay-tour"]').click();
    await wait(() => Focus.Onboarding.isActive() && !!document.querySelector('.driver-popover'), 3000);
    await sleep(120);
    const p = document.querySelector('.driver-popover');
    const pr = p.getBoundingClientRect();
    const skip = p.querySelector('.focus-tour-skip-btn');
    const next = p.querySelector('.driver-popover-next-btn');
    const prev = p.querySelector('.driver-popover-prev-btn');
    const sr = skip ? skip.getBoundingClientRect() : null;
    const nr = next ? next.getBoundingClientRect() : null;
    const pv = prev ? prev.getBoundingClientRect() : null;
    const overlaps = (a, b) => !!(a && b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5);
    const inside = (r) => !!(r && r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1);
    const info = {
      reduced, innerWidth: window.innerWidth,
      popoverInside: inside(pr), skipInside: inside(sr), nextInside: inside(nr), prevInside: inside(pv),
      buttonsOverlap: overlaps(nr, pv) || overlaps(nr, sr) || overlaps(pv, sr),
      noHorizontalScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
      skipVisible: !!(skip && !skip.hidden && getComputedStyle(skip).display !== 'none' && sr.width > 0),
      skipText: skip ? skip.textContent.trim() : '',
      title: ((p.querySelector('.driver-popover-title') || {}).textContent || '').trim(),
      popoverWidth: pr.width
    };
    if (skip) skip.click();
    await sleep(200);
    info.afterSkip = {
      active: Focus.Onboarding.isActive(), popover: !!document.querySelector('.driver-popover'),
      view: Focus.App.currentView, tab: Focus.UI.state.settingsTab,
      focusReplay: !!(document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-action') === 'replay-tour')
    };
    return info;
  })()`);
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await cdp.send("Emulation.setEmulatedMedia", { features: [] });
  await sleep(120);
  check("mobile + reduced motion: expanded tour popover/buttons/Skip fit 390px viewport without overlap or horizontal scroll", mobileTour.reduced === true && mobileTour.innerWidth === 390 && mobileTour.popoverInside && mobileTour.skipInside && mobileTour.nextInside && mobileTour.prevInside && mobileTour.buttonsOverlap === false && mobileTour.noHorizontalScroll && mobileTour.skipVisible && mobileTour.skipText === "Skip tour" && mobileTour.title === "Welcome to Focus" && mobileTour.afterSkip.active === false && mobileTour.afterSkip.popover === false && mobileTour.afterSkip.view === "settings" && mobileTour.afterSkip.tab === "preferences" && mobileTour.afterSkip.focusReplay === true, JSON.stringify(mobileTour));

  /* Compact sidebar navigation: accessible names, hover/focus tooltips,
   * responsive layout and theme contrast across supported widths. */
  const navExpected = { dashboard: "Dashboard", progress: "Body Progress", calendar: "Calendar", analytics: "Analytics", myworkouts: "My Workouts", tools: "Tools", data: "Data", settings: "Settings" };
  const navViewports = [];
  await cdp.send("Accessibility.enable").catch(() => {});
  for (const width of [1440, 1280, 1024, 1023, 768, 480, 375]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 820, deviceScaleFactor: 1, mobile: false });
    await sleep(140);
    const info = await evalJS(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const items = Array.from(document.querySelectorAll('.nav-item'));
      const compact = matchMedia('(max-width: 1024px)').matches;
      const labels = items.map((b) => {
        const s = b.querySelector('span');
        const ir = b.querySelector('svg').getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return { view: b.dataset.view, aria: (b.getAttribute('aria-label') || '').trim(), text: s ? s.textContent.trim() : '', spanDisplay: s ? getComputedStyle(s).display : '', iconVisible: ir.width > 0 && ir.height > 0, visible: br.width > 0 && br.height > 0 };
      });
      const tips = [];
      for (const b of items) {
        b.focus();
        await sleep(60);
        const tip = document.getElementById('navTooltip');
        const r = tip ? tip.getBoundingClientRect() : null;
        tips.push({ view: b.dataset.view, hidden: tip ? tip.hidden : null, text: tip ? tip.textContent.trim() : '', position: tip ? getComputedStyle(tip).position : '', inside: !!(r && r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5) });
        b.blur();
        await sleep(10);
      }
      const tipAfter = document.getElementById('navTooltip');
      const navRect = document.querySelector('.nav').getBoundingClientRect();
      const sidebarRect = document.getElementById('sidebar').getBoundingClientRect();
      return { innerWidth: innerWidth, compact: compact, items: items.length, labels: labels, tips: tips, tipHiddenAfterBlur: !!(tipAfter && tipAfter.hidden), outside: document.documentElement.scrollWidth <= innerWidth + 1, navVisible: navRect.width > 0 && navRect.height > 0, sidebarWidth: Math.round(sidebarRect.width) };
    })()`);
    let axNames = [];
    try {
      const ax = await cdp.send("Accessibility.getFullAXTree");
      axNames = (ax.nodes || []).filter((n) => n.role && n.role.value === "button" && !n.ignored && n.name && n.name.value).map((n) => String(n.name.value).trim());
    } catch (e) { axNames = []; }
    navViewports.push(Object.assign({ width }, info, { axNames }));
  }
  const navLayoutBad = navViewports.filter((v) => {
    const compact = v.width <= 1024;
    return v.innerWidth !== v.width || v.compact !== compact || v.items !== 8 || !v.navVisible || v.sidebarWidth <= 0 || !v.outside ||
      v.labels.length !== 8 || v.labels.some((l) => l.aria !== navExpected[l.view] || l.text !== navExpected[l.view] || !l.iconVisible || !l.visible || (compact ? l.spanDisplay !== "none" : l.spanDisplay === "none"));
  });
  check("compact nav: sidebar layout and accessible names work at 1440/1280/1024/1023/768/480/375", navLayoutBad.length === 0, JSON.stringify(navLayoutBad.slice(0, 2)));
  const navTipBad = navViewports.filter((v) => v.width <= 1024 && v.tips.some((tip) => tip.hidden !== false || tip.text !== navExpected[tip.view] || tip.position !== "fixed" || !tip.inside));
  check("compact nav: keyboard focus shows the localized tooltip inside the viewport at every compact width", navTipBad.length === 0 && navViewports.every((v) => v.tipHiddenAfterBlur), JSON.stringify(navTipBad.slice(0, 2)));
  const navAxBad = navViewports.filter((v) => Object.keys(navExpected).some((view) => !v.axNames.includes(navExpected[view])));
  check("compact nav: browser accessibility tree exposes all eight navigation button names", navAxBad.length === 0, JSON.stringify(navAxBad.map((v) => ({ width: v.width, names: v.axNames.filter((n) => Object.values(navExpected).includes(n)) })).slice(0, 2)));

  const navHover = [];
  for (const width of [1024, 375]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 820, deviceScaleFactor: 1, mobile: false });
    await sleep(130);
    await evalJS(`(() => { const b = document.querySelector('.nav-item[data-view="dashboard"]'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); return true; })()`);
    await sleep(160);
    const pt = await evalJS(`(() => { const b = document.querySelector('.nav-item[data-view="dashboard"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y });
    await sleep(110);
    const hovered = await evalJS(`(() => { const t = document.getElementById('navTooltip'); const r = t.getBoundingClientRect(); return { hidden: t.hidden, text: t.textContent.trim(), inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; })()`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: Math.min(width - 4, 300), y: 780 });
    await sleep(80);
    const hiddenAfterLeave = await evalJS("document.getElementById('navTooltip').hidden");
    navHover.push({ width, hovered, hiddenAfterLeave });
  }
  check("compact nav: pointer hover shows the tooltip and leaving hides it", navHover.every((r) => !r.hovered.hidden && r.hovered.text === "Dashboard" && r.hovered.inside && r.hiddenAfterLeave), JSON.stringify(navHover));

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 820, deviceScaleFactor: 1, mobile: false });
  await sleep(130);
  const navTheme = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const root = document.documentElement;
    const prevTheme = root.getAttribute('data-theme');
    const prevCtheme = root.getAttribute('data-ctheme');
    const btn = document.querySelector('.nav-item[data-view="dashboard"]');
    const tip = document.getElementById('navTooltip');
    const rows = [];
    btn.focus();
    await sleep(40);
    for (const ctheme of ['ember', 'focus-classic', 'monokai', 'pulse', 'forest', 'cyan']) {
      for (const mode of ['dark', 'light']) {
        root.setAttribute('data-ctheme', ctheme);
        root.setAttribute('data-theme', mode);
        await sleep(15);
        const cs = getComputedStyle(tip);
        const r = tip.getBoundingClientRect();
        rows.push({ ctheme: ctheme, mode: mode, fg: cs.color, bg: cs.backgroundColor, inside: !tip.hidden && r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 });
      }
    }
    if (prevTheme == null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', prevTheme);
    if (prevCtheme == null) root.removeAttribute('data-ctheme'); else root.setAttribute('data-ctheme', prevCtheme);
    btn.blur();
    return { rows: rows };
  })()`);
  const parseRgb = (s) => {
    const m = /rgba?\(([^)]+)\)/i.exec(String(s || ""));
    if (!m) return null;
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return p.length >= 3 && p.slice(0, 3).every((n) => !Number.isNaN(n)) ? { r: p[0], g: p[1], b: p[2] } : null;
  };
  const relLum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const navThemeRows = (navTheme.rows || []).map((r) => {
    const fg = parseRgb(r.fg), bg = parseRgb(r.bg);
    const l1 = fg ? relLum(fg) : NaN, l2 = bg ? relLum(bg) : NaN;
    return { ctheme: r.ctheme, mode: r.mode, contrast: Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)), inside: r.inside, fg: r.fg, bg: r.bg };
  });
  const navThemeBad = navThemeRows.filter((r) => !r.inside || !Number.isFinite(r.contrast) || r.contrast < 4.5);
  check("compact nav: tooltip keeps readable contrast in all 6 themes x dark/light and stays inside viewport", navThemeRows.length === 12 && navThemeBad.length === 0, JSON.stringify({ bad: navThemeBad, rows: navThemeRows }));

  const navEs = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const esExpected = { dashboard: 'Panel', progress: 'Progreso corporal', calendar: 'Calendario', analytics: 'Analítica', myworkouts: 'Mis entrenamientos', tools: 'Herramientas', data: 'Datos', settings: 'Ajustes' };
    await Focus.App.setLanguage('es');
    await sleep(200);
    const items = Array.from(document.querySelectorAll('.nav-item'));
    const labels = items.map((b) => ({ view: b.dataset.view, aria: (b.getAttribute('aria-label') || '').trim(), text: document.querySelector('.nav-item[data-view="' + b.dataset.view + '"] span').textContent.trim() }));
    const tips = [];
    for (const b of items) {
      b.focus();
      await sleep(60);
      const t = document.getElementById('navTooltip');
      const r = t.getBoundingClientRect();
      tips.push({ view: b.dataset.view, hidden: t.hidden, text: t.textContent.trim(), inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 });
      b.blur();
      await sleep(8);
    }
    return { lang: Focus.I18n.getLanguage(), stored: Focus.Store.settings.language, labels: labels, tips: tips, expected: esExpected, missing: Focus.I18n.getMissingKeys().es || [] };
  })()`);
  const navEsBad = navEs.labels.filter((l) => l.aria !== navEs.expected[l.view] || l.text !== navEs.expected[l.view]);
  const navEsTipBad = navEs.tips.filter((t) => t.hidden || t.text !== navEs.expected[t.view] || !t.inside);
  check("compact nav: Spanish accessible names and focus tooltips are localized with no missing keys", navEs.lang === "es" && navEs.stored === "es" && navEs.missing.length === 0 && navEsBad.length === 0 && navEsTipBad.length === 0, JSON.stringify({ bad: navEsBad, tips: navEsTipBad.slice(0, 2), missing: navEs.missing }));

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 820, deviceScaleFactor: 1, mobile: false });
  await sleep(130);
  const navEsPhone = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const checkTip = async (view) => { const b = document.querySelector('.nav-item[data-view="' + view + '"]'); b.focus(); await sleep(70); const t = document.getElementById('navTooltip'); const r = t.getBoundingClientRect(); const out = { hidden: t.hidden, text: t.textContent.trim(), inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; b.blur(); await sleep(10); return out; };
    const settingsTip = await checkTip('settings');
    const dashboardTip = await checkTip('dashboard');
    await Focus.App.setLanguage('en');
    await sleep(200);
    const en = Array.from(document.querySelectorAll('.nav-item')).map((b) => ({ view: b.dataset.view, aria: (b.getAttribute('aria-label') || '').trim() }));
    return { settingsTip: settingsTip, dashboardTip: dashboardTip, lang: Focus.I18n.getLanguage(), stored: Focus.Store.settings.language, en: en, missing: Focus.I18n.getMissingKeys().en || [] };
  })()`);
  const navEnBad = navEsPhone.en.filter((l) => l.aria !== navExpected[l.view]);
  check("compact nav: Spanish tooltips stay inside a 375px phone viewport and English is restored", navEsPhone.settingsTip.hidden === false && navEsPhone.settingsTip.text === "Ajustes" && navEsPhone.settingsTip.inside && navEsPhone.dashboardTip.hidden === false && navEsPhone.dashboardTip.text === "Panel" && navEsPhone.dashboardTip.inside && navEsPhone.lang === "en" && navEsPhone.stored === "en" && navEsPhone.missing.length === 0 && navEnBad.length === 0, JSON.stringify({ settings: navEsPhone.settingsTip, dashboard: navEsPhone.dashboardTip, en: navEnBad, lang: navEsPhone.lang }));
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await sleep(130);

  // Restore the URL hash without entering Dashboard now, so the existing
  // offline reload check still exercises its once-per-day backup reminder.
  await evalJS("history.replaceState(null, '', '#/dashboard'), true");

  /* 2. Offline (DevTools network emulation + server stopped, so service
   * worker network requests also fail like a real outage) */
  await setOffline(true);
  await server.stop(true);
  server = null;
  await reload("offline reload");
  check("offline reload: app boots from cached shell", await evalJS("document.title.includes('Focus') && !document.getElementById('view-dashboard').hidden && !!navigator.serviceWorker.controller"));
  check("backup reminder appears after reopening with saved data", await evalJS("!!document.querySelector('.backup-banner')"));
  check("offline reload: service worker serves cached assets without network", await evalJS(`(async () => { const r = await fetch('app/js/pdf/pdf-options.js?v=1'); return r.ok; })()`));
  const uncachedOffline = await evalJS(`(async () => { try { await fetch('README.md', { cache: 'no-store' }); return false; } catch (e) { return true; } })()`);
  check("offline: unknown resources are not served from cache", uncachedOffline === true);
  check("offline reload works with the server unavailable", server === null && await evalJS("navigator.onLine === false"), "onLine=" + await evalJS("navigator.onLine"));
  const offlinePersist = await evalJS(`({
    hasWorkout: !!Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)}),
    hasMeas: !!Focus.Store.measurements.find(m => m.id === ${JSON.stringify(online.mid)}),
    weekStart: Focus.Store.settings.weekStartsOn
  })`);
  check("offline reopen keeps previously saved data", offlinePersist.hasWorkout && offlinePersist.hasMeas && offlinePersist.weekStart === "sunday", JSON.stringify(offlinePersist));

  const views = ["dashboard", "progress", "calendar", "analytics", "myworkouts", "tools", "data", "settings"];
  const viewResults = await evalJS(`(async () => {
    const out = [];
    for (const v of ${JSON.stringify(views)}) {
      const btn = document.querySelector('.nav-item[data-view="' + v + '"]');
      btn.click();
      await new Promise(r => setTimeout(r, 40));
      const sec = document.getElementById('view-' + v);
      out.push({ v, visible: !!sec && !sec.hidden, bytes: sec ? sec.textContent.trim().length : 0 });
    }
    document.querySelector('.nav-item[data-view="dashboard"]').click();
    return out;
  })()`);
  check("offline: every main view renders", viewResults.every((v) => v.visible && v.bytes > 0), JSON.stringify(viewResults.filter((v) => !v.visible || !v.bytes)));

  const offlineWrites = await evalJS(`(async () => {
    const d = Focus.Stats.todayISO();
    const w = await Focus.Store.addWorkout({ date: d, type: 'Back', duration: 40, calories: 260, notes: 'offline add' });
    const m = await Focus.Store.addMeasurement({ date: d, type: 'Waist', value: 82, unit: 'cm', notes: 'offline add' });
    await Focus.Store.updateWorkout(${JSON.stringify(online.wid)}, { duration: 45 });
    await Focus.Store.updateMeasurement(${JSON.stringify(online.mid)}, { value: 79.5 });
    await Focus.Store.setSetting('weightUnit', 'kg');
    const tmp = await Focus.Store.addWorkout({ date: d, type: 'Legs', duration: 20, calories: 100, notes: 'offline delete' });
    await Focus.Store.deleteWorkout(tmp.id);
    await new Promise(r => setTimeout(r, 80));
    return {
      wid: w.id, mid: m.id,
      workouts: Focus.Store.workouts.length,
      measurements: Focus.Store.measurements.length,
      updated: Focus.Store.workouts.find(x => x.id === ${JSON.stringify(online.wid)}).duration,
      measUpdated: Focus.Store.measurements.find(x => x.id === ${JSON.stringify(online.mid)}).value,
      weightUnit: Focus.Store.settings.weightUnit,
      tmpGone: !Focus.Store.workouts.find(x => x.id === tmp.id),
      dash: document.getElementById('dashGrid').textContent
    };
  })()`);
  check("offline: add/edit/delete workout and measurement work", offlineWrites.updated === 45 && offlineWrites.measUpdated === 79.5 && offlineWrites.tmpGone && offlineWrites.workouts === online.workouts + 1 && offlineWrites.measurements === online.measurements + 1, JSON.stringify({ w: offlineWrites.workouts, m: offlineWrites.measurements, updated: offlineWrites.updated, meas: offlineWrites.measUpdated }));
  check("offline: settings change persists", offlineWrites.weightUnit === "kg");
  check("offline: dashboard refreshes with new records", offlineWrites.dash.includes("Back") || offlineWrites.dash.includes("offline add"), offlineWrites.dash.slice(0, 80));
  const idbAfterOffline = await inspectIdb();
  check("offline writes hit IndexedDB immediately", idbAfterOffline.workouts === offlineWrites.workouts && idbAfterOffline.measurements === offlineWrites.measurements && idbAfterOffline.version === 4, JSON.stringify(idbAfterOffline));

  const offlineAvatars = await evalJS(`(async () => {
    const ids = window.Focus.Avatars.IDS;
    const loaded = [];
    for (const id of ids) {
      try {
        const r = await fetch(window.Focus.Avatars.file(id));
        const t = await r.text();
        loaded.push(r.ok && t.indexOf('<svg') >= 0 && t.indexOf('viewBox="0 0 256 256"') >= 0);
      } catch (e) { loaded.push(false); }
    }
    return { count: loaded.filter(Boolean).length, total: ids.length };
  })()`);
  check("offline: all ten avatar SVG illustrations load from the service worker cache", offlineAvatars.count === 10 && offlineAvatars.total === 10, JSON.stringify(offlineAvatars));
  const offlineProfiles = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const before = { id: Focus.Store.activeProfileId, name: Focus.Store.getActiveProfile().name, w: Focus.Store.workouts.length, m: Focus.Store.measurements.length };
    const res = await Focus.Profiles.createProfile({ name: 'Offline Two', avatar: 'avatar-03-running' });
    if (!res.ok) return { error: res.code };
    const sw = await Focus.App.switchProfile(res.profile.id);
    await sleep(80);
    const second = {
      active: Focus.Store.activeProfileId,
      name: Focus.Store.getActiveProfile().name,
      w: Focus.Store.workouts.length,
      m: Focus.Store.measurements.length,
      avatarBtn: document.getElementById('profileSwitcherBtn').getAttribute('data-profile-id'),
      dash: document.getElementById('dashGrid').textContent.length,
      lang: Focus.I18n.getLanguage(),
      weekStart: Focus.Store.settings.weekStartsOn,
      seen: Focus.Store.settings.onboardingSeen,
      tourActive: Focus.Onboarding.isActive()
    };
    const back = await Focus.App.switchProfile(before.id);
    await sleep(80);
    const restored = {
      active: Focus.Store.activeProfileId,
      w: Focus.Store.workouts.length,
      m: Focus.Store.measurements.length,
      avatarBtn: document.getElementById('profileSwitcherBtn').getAttribute('data-profile-id'),
      lang: Focus.I18n.getLanguage(),
      storedLang: Focus.Store.settings.language,
      seen: Focus.Store.settings.onboardingSeen,
      tourActive: Focus.Onboarding.isActive()
    };
    const del = await Focus.Profiles.deleteProfile(res.profile.id, 'eliminar');
    return { before, second, restored, swOk: sw.ok, backOk: back.ok, deleted: del.ok, count: Focus.Profiles.count() };
  })()`);
  check("offline: a second profile can be created, switched to and back with isolated data, then deleted", !offlineProfiles.error && offlineProfiles.swOk && offlineProfiles.backOk && offlineProfiles.second.active !== offlineProfiles.before.id && offlineProfiles.second.w === 0 && offlineProfiles.second.m === 0 && offlineProfiles.second.avatarBtn !== offlineProfiles.before.id && offlineProfiles.second.seen === true && offlineProfiles.second.tourActive === false && offlineProfiles.restored.active === offlineProfiles.before.id && offlineProfiles.restored.avatarBtn === offlineProfiles.before.id && offlineProfiles.restored.w === offlineProfiles.before.w && offlineProfiles.restored.m === offlineProfiles.before.m && offlineProfiles.restored.lang === "en" && offlineProfiles.restored.storedLang === "en" && offlineProfiles.restored.seen === true && offlineProfiles.restored.tourActive === false && offlineProfiles.deleted && offlineProfiles.count === 1, JSON.stringify(offlineProfiles));
  const offlineReports = await evalJS(`(async () => {
    await Focus.UI.ensureDataWrappers();
    await Focus.App.ensureLibs(['xlsx']);
    const backup = Focus.Store.exportBackup();
    const excel = Focus.Excel.exportExcel();
    const pdf = await Focus.Pdf.exportPdf({ year: 2026 });
    return {
      wrappers: !!(Focus.Excel && Focus.Pdf && window.XLSX),
      backup: !!backup.workouts.find(w => w.notes === 'offline add'),
      excelBytes: excel && excel.size,
      pdfBytes: pdf && pdf.blob && pdf.blob.size,
      pdfName: pdf && pdf.filename
    };
  })()`);
  check("offline: JSON backup, Excel and PDF export work from cache", offlineReports.wrappers && offlineReports.backup && offlineReports.excelBytes > 1000 && offlineReports.pdfBytes > 1000 && /\.pdf$/.test(offlineReports.pdfName || ""), JSON.stringify(offlineReports));

  /* Offline Spanish: switch via UI, render all views, localized exports, total data preservation */
  const langOffline = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rec = () => Focus.Store.workouts.find(w => w.notes === 'offline add') || {};
    const before = { workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length, note: rec().notes, type: rec().type };
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="profile"]').click(); await sleep(40);
    const h = document.getElementById("setHeight");
    if (h) { h.value = "181"; h.dispatchEvent(new Event("input", { bubbles: true })); }
    document.querySelector('#view-settings [data-action="set-language"][data-language="es"]').click(); await sleep(150);
    const afterSwitch = {
      lang: Focus.I18n.getLanguage(), htmlLang: document.documentElement.lang, stored: Focus.Store.settings.language,
      cached: JSON.parse(localStorage.getItem("focus:prefs") || "{}").language,
      title: document.title, metaTitle: Focus.I18n.t("meta.title"),
      viewSettings: !document.getElementById("view-settings").hidden,
      profileActive: !!document.querySelector('#view-settings [data-tab="profile"].is-active'),
      height: (document.getElementById("setHeight") || {}).value,
      esActive: !!document.querySelector('#view-settings [data-action="set-language"][data-language="es"].is-active'),
      tabs: Array.from(document.querySelectorAll('#view-settings [role="tab"]')).map((b) => b.textContent),
      selectorCount: document.querySelectorAll('[data-action="set-language"]').length,
      navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
      navSettings: document.querySelector('.nav-item[data-view="settings"] span').textContent
    };
    Focus.I18n.clearMissingKeys();
    const emptyViews = [];
    for (const v of ["dashboard", "progress", "calendar", "analytics", "myworkouts", "tools", "data", "settings"]) {
      document.querySelector('.nav-item[data-view="' + v + '"]').click(); await sleep(70);
      const sec = document.getElementById('view-' + v);
      if (!sec || sec.hidden || !sec.textContent.trim()) emptyViews.push(v);
    }
    const target = rec();
    document.querySelector('.nav-item[data-view="calendar"]').click(); await sleep(80);
    Focus.UI.state.calMode = "month";
    Focus.UI.state.calMonth = Number(String(target.date || "").slice(5, 7)) || (new Date().getMonth() + 1);
    Focus.UI.state.calDay = target.date;
    Focus.UI.renderCalendar(); await sleep(60);
    const dayPanel = document.getElementById("dayPanel");
    const dayNoteEls = dayPanel ? Array.from(dayPanel.querySelectorAll(".wk-note-preview")) : [];
    const dayNoteEl = dayNoteEls.find((el) => el.textContent.trim().includes("offline add") || (el.getAttribute("title") || "").includes("offline add")) || null;
    const dayNote = {
      exists: !!dayNoteEl,
      text: dayNoteEl ? dayNoteEl.textContent.trim() : "",
      title: dayNoteEl ? (dayNoteEl.getAttribute("title") || "") : "",
      allNotes: dayNoteEls.map((el) => el.textContent.trim()),
      panelHasSpanishType: !!(dayPanel && dayPanel.textContent.includes("Espalda")),
      panelText: dayPanel ? dayPanel.textContent.trim().slice(0, 240) : ""
    };
    const calGuard = { before: Focus.UI.state.calDay };
    const dayCardEl = dayPanel && dayPanel.querySelector(".day-panel");
    if (dayCardEl) dayCardEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await sleep(40);
    calGuard.afterInside = Focus.UI.state.calDay;
    const calOutsideEl = document.querySelector("#calendarBody .weekdays");
    if (calOutsideEl) calOutsideEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await sleep(40);
    calGuard.afterOutside = Focus.UI.state.calDay;
    Focus.UI.state.calDay = target.date; Focus.UI.renderCalendar(); await sleep(40);
    document.querySelector('.nav-item[data-view="dashboard"]').click(); await sleep(80);
    const missViews = Focus.I18n.getMissingKeys().es || [];
    const afterRecords = { workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length, note: rec().notes, type: rec().type };
    const dashText = document.getElementById('dashGrid').textContent;
    await Focus.UI.ensureDataWrappers(); await Focus.App.ensureLibs(['xlsx']);
    const xlBlob = Focus.Excel.exportExcel();
    const wb = XLSX.read(await xlBlob.arrayBuffer(), { type: 'array', cellDates: true });
    const pdf = await Focus.Pdf.exportPdf({ year: 2026, debug: true });
    const missExports = Focus.I18n.getMissingKeys().es || [];
    return {
      before, afterSwitch, afterRecords, emptyViews, missingViews: missViews, missingExports: missExports,
      sheets: wb.SheetNames, pdfBytes: pdf.blob && pdf.blob.size,
      pdfWarnings: pdf.debug && pdf.debug.warnings,
      pdfSections: pdf.debug && pdf.debug.sections && pdf.debug.sections.map((s) => s.title),
      dashHasSpanishType: dashText.includes('Espalda'),
      dayNote,
      calGuard
    };
  })()`);
  check("offline i18n: Settings > Profile selector switches to Spanish immediately without losing view/unsaved input", langOffline.afterSwitch.lang === "es" && langOffline.afterSwitch.htmlLang === "es" && langOffline.afterSwitch.stored === "es" && langOffline.afterSwitch.cached === "es" && langOffline.afterSwitch.title === langOffline.afterSwitch.metaTitle && langOffline.afterSwitch.title.includes("Entrenamiento") && langOffline.afterSwitch.viewSettings && langOffline.afterSwitch.profileActive && langOffline.afterSwitch.height === "181" && langOffline.afterSwitch.esActive && langOffline.afterSwitch.tabs.length === 8 && langOffline.afterSwitch.selectorCount === 2 && langOffline.afterSwitch.navDashboard === "Panel" && langOffline.afterSwitch.navSettings === "Ajustes", JSON.stringify(langOffline.afterSwitch));
  check("offline i18n: every main view renders in Spanish offline with no missing keys", langOffline.emptyViews.length === 0 && langOffline.missingViews.length === 0, JSON.stringify({ empty: langOffline.emptyViews, missing: langOffline.missingViews.slice(0, 8) }));
  check("offline i18n: language persists offline and user notes/types stay unchanged", langOffline.afterRecords.workouts === langOffline.before.workouts && langOffline.afterRecords.measurements === langOffline.before.measurements && langOffline.afterRecords.note === langOffline.before.note && langOffline.afterRecords.note === "offline add" && langOffline.afterRecords.type === "Back" && langOffline.dashHasSpanishType, JSON.stringify({ before: langOffline.before, after: langOffline.afterRecords, spanishTypeVisible: langOffline.dashHasSpanishType }));
  check("offline i18n: English user note stays raw and visible in the Spanish Calendar day panel", langOffline.dayNote.exists && langOffline.dayNote.text.includes("offline add") && langOffline.dayNote.title.includes("offline add") && langOffline.dayNote.allNotes.includes("offline add") && langOffline.dayNote.allNotes.includes("pwa online") && langOffline.dayNote.panelHasSpanishType, JSON.stringify(langOffline.dayNote));
  check("calendar day panel: clicking inside the day card keeps the day selected, clicking outside returns to the month summary", langOffline.calGuard.before && langOffline.calGuard.afterInside === langOffline.calGuard.before && langOffline.calGuard.afterOutside === null, JSON.stringify(langOffline.calGuard));
  check("offline i18n: Excel/PDF exports work offline in Spanish with localized sheets/sections and no missing keys", JSON.stringify(langOffline.sheets) === JSON.stringify(["Resumen", "Entrenamientos", "Mediciones", "Resumen mensual", "Resumen anual", "Analítica", "_AppData"]) && langOffline.pdfBytes > 1000 && langOffline.pdfWarnings && langOffline.pdfWarnings.length === 0 && langOffline.pdfSections.includes("Resumen ejecutivo") && langOffline.missingExports.length === 0, JSON.stringify({ sheets: langOffline.sheets, pdfBytes: langOffline.pdfBytes, warnings: langOffline.pdfWarnings, sections: langOffline.pdfSections && langOffline.pdfSections.slice(0, 4), missing: langOffline.missingExports.slice(0, 5) }));

  /* Offline tour: Driver.js loads lazily from the SW cache, Spanish copy is
   * served, Skip works and the original Settings tab, lastView and data stay. */
  const offlineTour = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const wait = async (fn, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 4000)) { if (fn()) return true; await sleep(50); }
      return false;
    };
    const before = { view: Focus.App.currentView, w: Focus.Store.workouts.length, m: Focus.Store.measurements.length, lang: Focus.Store.settings.language };
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="preferences"]').click(); await sleep(80);
    await sleep(150);
    const original = { view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab };
    const replayBtn = document.querySelector('[data-action="replay-tour"]');
    if (replayBtn) replayBtn.focus();
    const started = await Focus.Onboarding.startTour();
    const okStart = await wait(() => Focus.Onboarding.isActive() && !!document.querySelector('.driver-popover'), 4000);
    await sleep(80);
    const p = document.querySelector('.driver-popover');
    const welcome = {
      title: p ? ((p.querySelector('.driver-popover-title') || {}).textContent || '').trim() : '',
      skip: p ? ((p.querySelector('.focus-tour-skip-btn') || {}).textContent || '').trim() : '',
      progress: p ? ((p.querySelector('.driver-popover-progress-text') || {}).textContent || '').trim() : '',
      driverCached: await fetch('app/vendor/driver.js/driver.js.iife.js').then((r) => r.ok).catch(() => false),
      cssCached: await fetch('app/vendor/driver.js/driver.css').then((r) => r.ok).catch(() => false),
      driverLocal: Array.from(document.scripts).some((s) => (s.getAttribute('src') || '').indexOf('app/vendor/driver.js/driver.js.iife.js') !== -1),
      cssLocal: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((l) => (l.getAttribute('href') || '').indexOf('app/vendor/driver.js/driver.css') !== -1)
    };
    if (p && p.querySelector('.focus-tour-skip-btn')) p.querySelector('.focus-tour-skip-btn').click();
    await sleep(220);
    const afterSkip = {
      active: Focus.Onboarding.isActive(), popover: !!document.querySelector('.driver-popover'), overlay: !!document.querySelector('.driver-overlay'),
      view: Focus.App.currentView, lastView: Focus.Store.settings.lastView, tab: Focus.UI.state.settingsTab,
      settingsVisible: !document.getElementById('view-settings').hidden,
      focusReplay: !!(document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-action') === 'replay-tour'),
      seen: Focus.Onboarding.isSeen(), w: Focus.Store.workouts.length, m: Focus.Store.measurements.length, lang: Focus.Store.settings.language
    };
    return { started, okStart, original, welcome, afterSkip, before };
  })()`);
  check("offline: tour loads local Driver.js from cache in Spanish and Skip restores Settings/preferences, lastView and data", offlineTour.okStart && offlineTour.welcome.title === "Bienvenido a Focus" && offlineTour.welcome.skip === "Saltar el tour" && /^1 de \d+$/.test(offlineTour.welcome.progress) && offlineTour.welcome.driverCached && offlineTour.welcome.cssCached && offlineTour.welcome.driverLocal && offlineTour.welcome.cssLocal && offlineTour.afterSkip.active === false && offlineTour.afterSkip.popover === false && offlineTour.afterSkip.overlay === false && offlineTour.afterSkip.view === "settings" && offlineTour.afterSkip.settingsVisible && offlineTour.afterSkip.tab === "preferences" && offlineTour.afterSkip.lastView === offlineTour.original.lastView && offlineTour.afterSkip.lastView === "settings" && offlineTour.afterSkip.focusReplay && offlineTour.afterSkip.seen === true && offlineTour.afterSkip.w === offlineTour.before.w && offlineTour.afterSkip.m === offlineTour.before.m && offlineTour.afterSkip.lang === "es", JSON.stringify(offlineTour));

  /* Close and reopen while still offline */
  await navigate("about:blank");
  await navigate(BASE, "offline reopen");
  const reopen = await evalJS(`({
    workouts: Focus.Store.workouts.length,
    measurements: Focus.Store.measurements.length,
    weightUnit: Focus.Store.settings.weightUnit,
    hasOnline: !!Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)}),
    hasOffline: !!Focus.Store.workouts.find(w => w.notes === 'offline add'),
    offlineM: !!Focus.Store.measurements.find(m => m.notes === 'offline add'),
    lang: Focus.I18n.getLanguage(),
    storedLang: Focus.Store.settings.language,
    htmlLang: document.documentElement.lang,
    title: document.title,
    titleEs: Focus.I18n.t("meta.title"),
    navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
    missing: Focus.I18n.getMissingKeys().es || []
  })`);
  check("offline close/reopen keeps every record", reopen.workouts === offlineWrites.workouts && reopen.measurements === offlineWrites.measurements && reopen.weightUnit === "kg" && reopen.hasOnline && reopen.hasOffline && reopen.offlineM, JSON.stringify(reopen));
  check("offline close/reopen still has the server unavailable", server === null);
  check("offline i18n: Spanish selection survives closing and reopening the offline app", reopen.lang === "es" && reopen.storedLang === "es" && reopen.htmlLang === "es" && reopen.title === reopen.titleEs && reopen.title.includes("Entrenamiento") && reopen.navDashboard === "Panel" && reopen.missing.length === 0, JSON.stringify({ lang: reopen.lang, stored: reopen.storedLang, html: reopen.htmlLang, title: reopen.title, nav: reopen.navDashboard, missing: reopen.missing.slice(0, 5) }));

  /* 3. Reconnection */
  startServer();
  await sleep(250);
  await setOffline(false);
  await reload("online after offline");
  const afterReconnect = await evalJS(`({
    workouts: Focus.Store.workouts.length,
    measurements: Focus.Store.measurements.length,
    offlineCount: Focus.Store.workouts.filter(w => w.notes === 'offline add').length,
    weightUnit: Focus.Store.settings.weightUnit,
    hasOnline: !!Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)})
  })`);
  check("reconnection keeps records without duplicating them", afterReconnect.workouts === offlineWrites.workouts && afterReconnect.measurements === offlineWrites.measurements && afterReconnect.offlineCount === 1 && afterReconnect.weightUnit === "kg" && afterReconnect.hasOnline, JSON.stringify(afterReconnect));
  const langAfterReconnect = await evalJS(`({ lang: Focus.I18n.getLanguage(), stored: Focus.Store.settings.language, htmlLang: document.documentElement.lang, title: document.title })`);
  check("reconnection keeps the Spanish language preference", langAfterReconnect.lang === "es" && langAfterReconnect.stored === "es" && langAfterReconnect.htmlLang === "es" && langAfterReconnect.title.includes("Entrenamiento"), JSON.stringify(langAfterReconnect));
  const personalRe = /offline(%20|\+| )add|pwa(%20|\+| )online|outage(%20|\+| )add|notes=|method=POST/i;
  check("no personal data is sent to the server (static GETs only)", serverState.requests.every((r) => r.method === "GET" || r.method === "HEAD") && !serverState.requests.some((r) => personalRe.test(r.path + " " + r.method)), serverState.requests.slice(-5).map((r) => r.path).join(","));

  /* 4. Real hosting outage: stop the local server */
  await server.stop(true);
  server = null;
  await navigate("about:blank");
  await navigate(BASE, "hosting outage reload");
  check("server stopped: app still opens from cache", await evalJS("!document.getElementById('view-dashboard').hidden && !!navigator.serviceWorker.controller"));
  const outageWrite = await evalJS(`(async () => {
    const d = Focus.Stats.todayISO();
    const w = await Focus.Store.addWorkout({ date: d, type: 'Cardio', duration: 25, calories: 150, notes: 'outage add' });
    return { id: w.id, workouts: Focus.Store.workouts.length, hasOutage: !!Focus.Store.workouts.find(x => x.notes === 'outage add') };
  })()`);
  const outageIdb = await inspectIdb();
  check("server stopped: local writes persist in IndexedDB", outageWrite.hasOutage && outageIdb.workouts === outageWrite.workouts, JSON.stringify(outageIdb));
  startServer();
  await sleep(300);

  /* 5. Update lifecycle: v2 worker waits, notice appears, reload applies */
  serverState.updated = true;
  const preUpdate = await evalJS(`({ workouts: Focus.Store.workouts.length, measurements: Focus.Store.measurements.length, wid: ${JSON.stringify(online.wid)} })`);
  await evalJS("window.dispatchEvent(new Event('online')), true");
  await waitFor("!!document.getElementById('pwaUpdateBanner')", "update notice", 20000);
  const waitingState = await evalJS(`(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    const v2 = await caches.open('${CACHE_V2}');
    return {
      waiting: !!reg.waiting,
      keys,
      v2Entries: (await v2.keys()).length,
      marker: (document.querySelector('meta[name="focus-test-version"]') || {}).content || '',
      bannerText: document.getElementById('pwaUpdateBanner').textContent.replace(/\\s+/g, ' ').trim(),
      workouts: Focus.Store.workouts.length,
      measurements: Focus.Store.measurements.length
    };
  })()`);
  check("update: new worker waits without interrupting the open page", waitingState.waiting && waitingState.marker !== "2" && waitingState.workouts === preUpdate.workouts && waitingState.measurements === preUpdate.measurements, JSON.stringify(waitingState));
  check("update: both old and new caches exist while waiting", waitingState.keys.includes(CACHE_V1) && waitingState.keys.includes(CACHE_V2) && waitingState.v2Entries >= 72, JSON.stringify(waitingState));
  check("update: notice matches Focus UI in Spanish with localized Later and Reload", waitingState.bannerText.includes("Nueva versión lista") && waitingState.bannerText.includes("Más tarde") && waitingState.bannerText.includes("Recargar") && !!(await evalJS("document.querySelector('#pwaUpdateBanner [data-pwa-action=\"later\"]') && document.querySelector('#pwaUpdateBanner [data-pwa-action=\"reload\"]')")), waitingState.bannerText);
  const dataBeforeApply = await inspectIdb();
  check("update: IndexedDB untouched before applying", dataBeforeApply.version === 4 && dataBeforeApply.workouts === preUpdate.workouts && dataBeforeApply.measurements === preUpdate.measurements, JSON.stringify(dataBeforeApply));

  const appliedLoad = cdp.waitEvent("Page.loadEventFired", 30000);
  await cdp.send("Runtime.evaluate", { expression: "document.querySelector('#pwaUpdateBanner [data-pwa-action=\"reload\"]').click()" }).catch(() => {});
  await appliedLoad;
  await waitAppReady("app boot after update");
  await waitFor("Focus.Pwa.getStatus().offlineReady === true", "v2 worker controlling");
  const afterUpdate = await evalJS(`(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return {
      marker: (document.querySelector('meta[name="focus-test-version"]') || {}).content || '',
      keys: await caches.keys(),
      bannerGone: !document.getElementById('pwaUpdateBanner'),
      workouts: Focus.Store.workouts.length,
      measurements: Focus.Store.measurements.length,
      hasOnline: !!Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)}),
      hasOffline: !!Focus.Store.workouts.find(w => w.notes === 'offline add'),
      hasOutage: !!Focus.Store.workouts.find(w => w.notes === 'outage add'),
      weightUnit: Focus.Store.settings.weightUnit,
      weekStart: Focus.Store.settings.weekStartsOn,
      active: !!reg.active,
      lang: Focus.I18n.getLanguage(),
      storedLang: Focus.Store.settings.language,
      htmlLang: document.documentElement.lang,
      title: document.title,
      noteRaw: (Focus.Store.workouts.find(w => w.notes === 'offline add') || {}).notes,
      storedType: (Focus.Store.workouts.find(w => w.notes === 'offline add') || {}).type
    };
  })()`);
  const idbAfterUpdate = await inspectIdb();
  check("update: app reloads to v2 shell", afterUpdate.marker === "2" && afterUpdate.bannerGone && afterUpdate.active, JSON.stringify({ marker: afterUpdate.marker, banner: afterUpdate.bannerGone }));
  check("update: old cache removed, only the new cache remains", afterUpdate.keys.length === 1 && afterUpdate.keys[0] === CACHE_V2, JSON.stringify(afterUpdate.keys));
  check("update: all workouts, measurements and settings survive", afterUpdate.workouts === preUpdate.workouts && afterUpdate.measurements === preUpdate.measurements && afterUpdate.hasOnline && afterUpdate.hasOffline && afterUpdate.hasOutage && afterUpdate.weightUnit === "kg" && afterUpdate.weekStart === "sunday", JSON.stringify(afterUpdate));
  check("update: IndexedDB version and stores unchanged", idbAfterUpdate.version === 4 && idbAfterUpdate.stores.join(",") === "appmeta,measurements,profiles,rests,rests_p,settings,workouts" && idbAfterUpdate.profiles === 1 && idbAfterUpdate.workouts === afterUpdate.workouts, JSON.stringify(idbAfterUpdate));
  check("update i18n: Spanish selection and user data survive the app update", afterUpdate.lang === "es" && afterUpdate.storedLang === "es" && afterUpdate.htmlLang === "es" && afterUpdate.title.includes("Entrenamiento") && afterUpdate.noteRaw === "offline add" && afterUpdate.storedType === "Back", JSON.stringify({ lang: afterUpdate.lang, stored: afterUpdate.storedLang, title: afterUpdate.title, note: afterUpdate.noteRaw, type: afterUpdate.storedType }));

  /* Offline again after the update (server still marks index/sw as v2) */
  await setOffline(true);
  await navigate("about:blank");
  await navigate(BASE, "offline after update");
  const offlineAfterUpdate = await evalJS(`({
    marker: (document.querySelector('meta[name="focus-test-version"]') || {}).content || '',
    workouts: Focus.Store.workouts.length,
    measurements: Focus.Store.measurements.length,
    hasOffline: !!Focus.Store.workouts.find(w => w.notes === 'offline add'),
    lang: Focus.I18n.getLanguage(),
    storedLang: Focus.Store.settings.language,
    title: document.title
  })`);
  check("post-update offline reload works with v2 and all data", offlineAfterUpdate.marker === "2" && offlineAfterUpdate.workouts === afterUpdate.workouts && offlineAfterUpdate.measurements === afterUpdate.measurements && offlineAfterUpdate.hasOffline && offlineAfterUpdate.lang === "es" && offlineAfterUpdate.storedLang === "es" && offlineAfterUpdate.title.includes("Entrenamiento"), JSON.stringify(offlineAfterUpdate));
  await setOffline(false);
  serverState.updated = false;

  /* 6. Local file:// copy */
  const fileUrl = pathToFileURL(path.join(ROOT, "index.html")).href;
  await navigate(fileUrl);
  await createFirstProfileViaWizard("Local Tester");
  await waitFor("Focus.Onboarding && Focus.Onboarding.isActive() && !!document.querySelector('.driver-popover')", "file:// auto tour", 10000);
  const fileTour = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = document.querySelector('.driver-popover');
    const out = {
      protocol: location.protocol, active: Focus.Onboarding.isActive(),
      title: p ? ((p.querySelector('.driver-popover-title') || {}).textContent || '').trim() : '',
      skip: p ? ((p.querySelector('.focus-tour-skip-btn') || {}).textContent || '').trim() : '',
      skipVisible: !!(p && p.querySelector('.focus-tour-skip-btn') && p.querySelector('.focus-tour-skip-btn').getBoundingClientRect().width > 0),
      driverLocal: Array.from(document.scripts).some((s) => (s.getAttribute('src') || '').indexOf('app/vendor/driver.js/driver.js.iife.js') !== -1),
      cssLocal: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((l) => (l.getAttribute('href') || '').indexOf('app/vendor/driver.js/driver.css') !== -1),
      seenBefore: Focus.Onboarding.isSeen()
    };
    if (p && p.querySelector('.focus-tour-skip-btn')) p.querySelector('.focus-tour-skip-btn').click();
    await sleep(220);
    out.afterSkip = {
      active: Focus.Onboarding.isActive(), popover: !!document.querySelector('.driver-popover'), overlay: !!document.querySelector('.driver-overlay'),
      view: Focus.App.currentView, dashboardVisible: !document.getElementById('view-dashboard').hidden,
      seen: Focus.Onboarding.isSeen(), focusNav: !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('nav-item'))
    };
    return out;
  })()`);
  check("file://: expanded tour auto-starts with local Driver.js and Skip closes/restores dashboard", fileTour.protocol === "file:" && fileTour.active === true && fileTour.title === "Welcome to Focus" && fileTour.skip === "Skip tour" && fileTour.skipVisible && fileTour.driverLocal && fileTour.cssLocal && fileTour.afterSkip.active === false && fileTour.afterSkip.popover === false && fileTour.afterSkip.overlay === false && fileTour.afterSkip.view === "dashboard" && fileTour.afterSkip.dashboardVisible && fileTour.afterSkip.seen === true && fileTour.afterSkip.focusNav === true, JSON.stringify(fileTour));
  const fileState = await evalJS(`(async () => {
    const pwa = Focus.Pwa.getStatus();
    const canReg = Focus.Pwa.canRegister();
    let registrations = null;
    try { registrations = (await navigator.serviceWorker.getRegistrations()).length; } catch (e) { registrations = 'unavailable'; }
    const d = Focus.Stats.todayISO();
    const w = await Focus.Store.addWorkout({ date: d, type: 'Other', duration: 15, calories: 90, notes: 'file local' });
    return {
      protocol: location.protocol,
      ready: Focus.Store.ready,
      supported: pwa.supported,
      registered: pwa.registered,
      canReg,
      controller: !!navigator.serviceWorker.controller,
      registrations,
      hasFileRecord: !!Focus.Store.workouts.find(x => x.id === w.id),
      title: document.title
    };
  })()`);
  check("file://: app boots with IndexedDB working", fileState.protocol === "file:" && fileState.ready && fileState.hasFileRecord && fileState.title.includes("Focus"), JSON.stringify(fileState));
  check("file://: service worker registration is skipped", fileState.supported === false && fileState.registered === false && fileState.canReg === false && fileState.controller === false && (fileState.registrations === 0 || fileState.registrations === "unavailable"), JSON.stringify(fileState));
  const fileLang = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="profile"]').click(); await sleep(40);
    const esBtn = document.querySelector('#view-settings [data-action="set-language"][data-language="es"]');
    if (!esBtn) return { error: "no selector" };
    esBtn.click(); await sleep(150);
    return {
      lang: Focus.I18n.getLanguage(), htmlLang: document.documentElement.lang,
      stored: Focus.Store.settings.language,
      cached: JSON.parse(localStorage.getItem("focus:prefs") || "{}").language,
      title: document.title, metaTitle: Focus.I18n.t("meta.title"),
      navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
      missing: Focus.I18n.getMissingKeys().es || [],
      hasWorkout: !!Focus.Store.workouts.find(x => x.notes === 'file local'),
      note: (Focus.Store.workouts.find(x => x.notes === 'file local') || {}).notes
    };
  })()`);
  check("file://: language selector works with classic local dictionaries and preserves data", !fileLang.error && fileLang.lang === "es" && fileLang.htmlLang === "es" && fileLang.stored === "es" && fileLang.cached === "es" && fileLang.title === fileLang.metaTitle && fileLang.title.includes("Entrenamiento") && fileLang.navDashboard === "Panel" && fileLang.missing.length === 0 && fileLang.hasWorkout && fileLang.note === "file local", JSON.stringify(fileLang));
  await reload("file:// app boot reload");
  const fileReload = await evalJS(`({
    ready: Focus.Store.ready,
    hasFileRecord: !!Focus.Store.workouts.find(x => x.notes === 'file local'),
    supported: Focus.Pwa.getStatus().supported,
    controller: !!navigator.serviceWorker.controller,
    lang: Focus.I18n.getLanguage(),
    storedLang: Focus.Store.settings.language,
    htmlLang: document.documentElement.lang,
    title: document.title,
    navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
    missing: Focus.I18n.getMissingKeys().es || []
  })`);
  check("file://: saved workout persists after reload with storage skipped", fileReload.ready && fileReload.hasFileRecord && fileReload.supported === false && fileReload.controller === false, JSON.stringify(fileReload));
  check("file://: Spanish language persists after reload with local storage working", fileReload.lang === "es" && fileReload.storedLang === "es" && fileReload.htmlLang === "es" && fileReload.title.includes("Entrenamiento") && fileReload.navDashboard === "Panel" && fileReload.missing.length === 0, JSON.stringify({ lang: fileReload.lang, stored: fileReload.storedLang, title: fileReload.title, nav: fileReload.navDashboard, missing: fileReload.missing.slice(0, 5) }));
  const fileBackEn = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('.nav-item[data-view="settings"]').click(); await sleep(80);
    document.querySelector('[data-action="settings-tab"][data-tab="profile"]').click(); await sleep(40);
    const enBtn = document.querySelector('#view-settings [data-action="set-language"][data-language="en"]');
    if (!enBtn) return { error: "no selector" };
    enBtn.click(); await sleep(150);
    return {
      lang: Focus.I18n.getLanguage(), htmlLang: document.documentElement.lang,
      stored: Focus.Store.settings.language,
      cached: JSON.parse(localStorage.getItem("focus:prefs") || "{}").language,
      title: document.title, metaTitle: Focus.I18n.t("meta.title"),
      navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
      missing: Focus.I18n.getMissingKeys().en || [],
      hasWorkout: !!Focus.Store.workouts.find(x => x.notes === 'file local'),
      note: (Focus.Store.workouts.find(x => x.notes === 'file local') || {}).notes
    };
  })()`);
  check("file://: switching back to English works locally and preserves data", !fileBackEn.error && fileBackEn.lang === "en" && fileBackEn.htmlLang === "en" && fileBackEn.stored === "en" && fileBackEn.cached === "en" && fileBackEn.title === fileBackEn.metaTitle && fileBackEn.navDashboard === "Dashboard" && fileBackEn.missing.length === 0 && fileBackEn.hasWorkout && fileBackEn.note === "file local", JSON.stringify(fileBackEn));
  await reload("file:// app boot reload English");
  const fileReloadEn = await evalJS(`({
    ready: Focus.Store.ready,
    hasFileRecord: !!Focus.Store.workouts.find(x => x.notes === 'file local'),
    supported: Focus.Pwa.getStatus().supported,
    controller: !!navigator.serviceWorker.controller,
    lang: Focus.I18n.getLanguage(),
    storedLang: Focus.Store.settings.language,
    htmlLang: document.documentElement.lang,
    title: document.title,
    metaTitle: Focus.I18n.t("meta.title"),
    navDashboard: document.querySelector('.nav-item[data-view="dashboard"] span').textContent,
    missing: Focus.I18n.getMissingKeys().en || []
  })`);
  check("file://: English language persists after reload and reaches ready state", fileReloadEn.ready && fileReloadEn.hasFileRecord && fileReloadEn.supported === false && fileReloadEn.controller === false && fileReloadEn.lang === "en" && fileReloadEn.storedLang === "en" && fileReloadEn.htmlLang === "en" && fileReloadEn.title === fileReloadEn.metaTitle && fileReloadEn.navDashboard === "Dashboard" && fileReloadEn.missing.length === 0, JSON.stringify(fileReloadEn));

  /* Console/runtime errors */
  const realErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check("no critical console/runtime errors during PWA flows", realErrors.length === 0, realErrors.slice(0, 4).join(" | "));

} catch (e) {
  fail++;
  failures.push("FATAL: " + (e && e.stack ? e.stack : e));
  console.log("FAIL FATAL " + (e && e.stack ? e.stack : e));
} finally {
  try { await stopChrome(); } catch (e) {}
  try { if (server) await server.stop(true); } catch (e) {}
  if (profileDir) {
    for (let i = 0; i < 4; i++) {
      try { fs.rmSync(profileDir, { recursive: true, force: true }); break; } catch (e) { await sleep(500); }
    }
  }
}

console.log(`PWA-TEST-RESULT pass=${pass} fail=${fail}`);
if (fail) {
  console.log("--- FAILURES ---");
  failures.forEach((f) => console.log(" - " + f));
  process.exit(1);
}
process.exit(0);
