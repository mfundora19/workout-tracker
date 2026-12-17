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
    "!!(window.Focus && window.Focus.Store && window.Focus.Store.ready === true && window.Focus.UI && !document.getElementById('view-dashboard').hidden && document.getElementById('dashGrid').textContent.length > 0)",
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
      const tx = db.transaction(["workouts", "measurements", "rests"], "readonly");
      const out = {};
      tx.objectStore("workouts").count().onsuccess = (e) => { out.workouts = e.target.result; };
      tx.objectStore("measurements").count().onsuccess = (e) => { out.measurements = e.target.result; };
      tx.objectStore("rests").count().onsuccess = (e) => { out.rests = e.target.result; };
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
  await navigate(BASE, "app boot online");
  check("first visit: app boots and renders Dashboard", await evalJS("!document.getElementById('view-dashboard').hidden && document.getElementById('dashGrid').textContent.length > 0"));
  check("first visit: no backup reminder before any data exists", await evalJS("document.getElementById('backupBanner').innerHTML.trim() === '' && !document.querySelector('.backup-banner')"));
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
      hasSeed: await has('./app/js/seed-data.js')
    };
  })()`);
  check("cache focus-app-shell holds the full app shell and lazy libraries", cacheInfo.keys.includes(CACHE_V1) && cacheInfo.count >= 72 && cacheInfo.hasIndex && cacheInfo.hasCss && cacheInfo.hasPdfmake && cacheInfo.hasXlsx && cacheInfo.hasDriver && cacheInfo.hasSeed, JSON.stringify(cacheInfo));
  const idbFresh = await inspectIdb();
  check("IndexedDB schema preserved (focus-tracker v3, 4 stores)", idbFresh.version === 3 && idbFresh.stores.join(",") === "measurements,rests,settings,workouts", JSON.stringify(idbFresh));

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
  check("offline writes hit IndexedDB immediately", idbAfterOffline.workouts === offlineWrites.workouts && idbAfterOffline.measurements === offlineWrites.measurements && idbAfterOffline.version === 3, JSON.stringify(idbAfterOffline));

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

  /* Close and reopen while still offline */
  await navigate("about:blank");
  await navigate(BASE, "offline reopen");
  const reopen = await evalJS(`({
    workouts: Focus.Store.workouts.length,
    measurements: Focus.Store.measurements.length,
    weightUnit: Focus.Store.settings.weightUnit,
    hasOnline: !!Focus.Store.workouts.find(w => w.id === ${JSON.stringify(online.wid)}),
    hasOffline: !!Focus.Store.workouts.find(w => w.notes === 'offline add'),
    offlineM: !!Focus.Store.measurements.find(m => m.notes === 'offline add')
  })`);
  check("offline close/reopen keeps every record", reopen.workouts === offlineWrites.workouts && reopen.measurements === offlineWrites.measurements && reopen.weightUnit === "kg" && reopen.hasOnline && reopen.hasOffline && reopen.offlineM, JSON.stringify(reopen));
  check("offline close/reopen still has the server unavailable", server === null);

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
  check("update: notice matches Focus UI with Later and Reload", waitingState.bannerText.includes("New version ready") && waitingState.bannerText.includes("Later") && waitingState.bannerText.includes("Reload") && !!(await evalJS("document.querySelector('#pwaUpdateBanner [data-pwa-action=\"later\"]') && document.querySelector('#pwaUpdateBanner [data-pwa-action=\"reload\"]')")), waitingState.bannerText);
  const dataBeforeApply = await inspectIdb();
  check("update: IndexedDB untouched before applying", dataBeforeApply.version === 3 && dataBeforeApply.workouts === preUpdate.workouts && dataBeforeApply.measurements === preUpdate.measurements, JSON.stringify(dataBeforeApply));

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
      active: !!reg.active
    };
  })()`);
  const idbAfterUpdate = await inspectIdb();
  check("update: app reloads to v2 shell", afterUpdate.marker === "2" && afterUpdate.bannerGone && afterUpdate.active, JSON.stringify({ marker: afterUpdate.marker, banner: afterUpdate.bannerGone }));
  check("update: old cache removed, only the new cache remains", afterUpdate.keys.length === 1 && afterUpdate.keys[0] === CACHE_V2, JSON.stringify(afterUpdate.keys));
  check("update: all workouts, measurements and settings survive", afterUpdate.workouts === preUpdate.workouts && afterUpdate.measurements === preUpdate.measurements && afterUpdate.hasOnline && afterUpdate.hasOffline && afterUpdate.hasOutage && afterUpdate.weightUnit === "kg" && afterUpdate.weekStart === "sunday", JSON.stringify(afterUpdate));
  check("update: IndexedDB version and stores unchanged", idbAfterUpdate.version === 3 && idbAfterUpdate.stores.join(",") === "measurements,rests,settings,workouts" && idbAfterUpdate.workouts === afterUpdate.workouts, JSON.stringify(idbAfterUpdate));

  /* Offline again after the update (server still marks index/sw as v2) */
  await setOffline(true);
  await navigate("about:blank");
  await navigate(BASE, "offline after update");
  const offlineAfterUpdate = await evalJS(`({
    marker: (document.querySelector('meta[name="focus-test-version"]') || {}).content || '',
    workouts: Focus.Store.workouts.length,
    measurements: Focus.Store.measurements.length,
    hasOffline: !!Focus.Store.workouts.find(w => w.notes === 'offline add')
  })`);
  check("post-update offline reload works with v2 and all data", offlineAfterUpdate.marker === "2" && offlineAfterUpdate.workouts === afterUpdate.workouts && offlineAfterUpdate.measurements === afterUpdate.measurements && offlineAfterUpdate.hasOffline, JSON.stringify(offlineAfterUpdate));
  await setOffline(false);
  serverState.updated = false;

  /* 6. Local file:// copy */
  const fileUrl = pathToFileURL(path.join(ROOT, "index.html")).href;
  await navigate(fileUrl, "file:// app boot");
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
  await reload("file:// app boot reload");
  const fileReload = await evalJS(`({
    ready: Focus.Store.ready,
    hasFileRecord: !!Focus.Store.workouts.find(x => x.notes === 'file local'),
    supported: Focus.Pwa.getStatus().supported,
    controller: !!navigator.serviceWorker.controller
  })`);
  check("file://: saved workout persists after reload with storage skipped", fileReload.ready && fileReload.hasFileRecord && fileReload.supported === false && fileReload.controller === false, JSON.stringify(fileReload));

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
