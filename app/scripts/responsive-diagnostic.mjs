/* Focus responsive diagnostic (native Bun + Chrome DevTools Protocol).
 *
 * Usage:
 *   "$FREEBUFF_BUN" app/scripts/responsive-diagnostic.mjs --out <dir> [options]
 *
 * What it does:
 *   - Serves the repository on 127.0.0.1 (local secure context).
 *   - Starts a fresh temporary headless Chrome profile (never a real profile).
 *   - Creates a synthetic local profile, marks onboarding as seen and seeds
 *     synthetic workouts, rests and measurements (no real user data is read).
 *   - For every selected width (default 320/360/390/480/768/1024/1280/1440)
 *     and every view/tab state, it measures the live DOM and writes a JSON
 *     record plus a Markdown summary into the output directory.
 *   - Records the real runtime values: window size, document/body client and
 *     scroll widths, current view/subview, theme, language and every element
 *     that extends beyond the viewport, with its classification:
 *       document-overflow           - unclipped element/key causing page overflow
 *       clipped-internal-overflow   - content beyond the viewport clipped by an
 *                                     ancestor (potentially problematic)
 *       internal-scroll-intentional - content inside a horizontal scroll
 *                                     container that stays inside the viewport
 *   - Baseline mode never fails because the current app has known responsive
 *     defects. Exit code is 0 after a complete run; non-zero only for tool
 *     errors (or for new regressions when --fail-on-regression is used).
 *
 * Options:
 *   --out <dir>              Output directory (default: <temp>/focus-responsive-diagnostic-out)
 *   --tag <label>            Run label used in output filenames and metadata
 *   --widths <list>          Comma list, for example 320,390,768,1440
 *   --states <list>          Comma list of state ids, or "views" (8 main views)
 *                            (default: all 21 states, see STATES below)
 *   --theme <dark|light>     Colour mode (default: dark)
 *   --ctheme <id>            Colour palette: ember, focus-classic, monokai, pulse, forest, cyan (default: ember)
 *   --lang <en|es>           Application language (default: en)
 *   --screenshots <dir>      Capture one PNG per width/state into this directory
 *                            and write INDEX.md + capture metadata there
 *   --compare <file>         Compare this run with a previous measurements JSON
 *   --fail-on-regression     With --compare: exit 1 when new overflow appears
 *   --touch                  Emulate a touch device (mobile viewport + touch events)
 *   --chrome <path>          Chrome executable (default: FOCUS_CHROME env or standard Windows path)
 *   --help                   Show this help
 *
 * The script never touches IndexedDB outside the temporary Chrome profile and
 * never writes into the repository. Use --out / --screenshots to archive the
 * results outside the public repository.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8933;
const DEBUG_PORT = 9334;
const BASE = `http://127.0.0.1:${PORT}/`;
const DEFAULT_CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const WIDTH_PRESETS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 480, height: 800 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 }
];

/* Every state is a real navigation + tab/mode selection in the running app. */
const STATES = [
  { id: "dashboard", view: "dashboard", label: "Dashboard", subview: "default", prep: "" },
  { id: "progress", view: "progress", label: "Body Progress", subview: "default", prep: "" },
  {
    id: "calendar-year", view: "calendar", label: "Calendar — Year", subview: "year",
    prep: `st.calMode = "year"; st.calDay = null; click('#calModeSeg [data-cal-mode="year"]'); await sleep(60); window.Focus.UI.renderCalendar();`
  },
  {
    id: "calendar-month", view: "calendar", label: "Calendar — Month", subview: "month",
    prep: `const today = window.Focus.Stats.todayISO(); click('#calModeSeg [data-cal-mode="month"]'); await sleep(60); st.calMode = "month"; st.calMonth = Number(today.slice(5, 7)); st.calDay = null; window.Focus.UI.renderCalendar();`
  },
  {
    id: "calendar-day", view: "calendar", label: "Calendar — Month + day panel", subview: "month+day-panel",
    scrollTo: "#dayPanel",
    prep: `const today = window.Focus.Stats.todayISO(); click('#calModeSeg [data-cal-mode="month"]'); await sleep(60);
      const y = window.Focus.App.year(); const m = Number(today.slice(5, 7)); const mm = String(m).padStart(2, "0");
      const ws = window.Focus.Store.workouts.filter((w) => w.date.indexOf(y + "-" + mm + "-") === 0).sort((a, b) => (a.date < b.date ? 1 : -1));
      st.calMode = "month"; st.calMonth = m; st.calDay = ws.length ? ws[0].date : today;
      window.Focus.UI.renderCalendar(); await sleep(80);`
  },
  { id: "analytics", view: "analytics", label: "Analytics", subview: "default", prep: "" },
  {
    id: "myworkouts-daily", view: "myworkouts", label: "My Workouts — Daily Plans", subview: "tab=daily",
    prep: `click('[data-action="mw-tab"][data-tab="daily"]'); await sleep(60);`
  },
  {
    id: "myworkouts-groups", view: "myworkouts", label: "My Workouts — Workout Groups", subview: "tab=groups",
    prep: `click('[data-action="mw-tab"][data-tab="groups"]'); await sleep(60);`
  },
  {
    id: "myworkouts-exercises", view: "myworkouts", label: "My Workouts — Exercises", subview: "tab=exercises",
    prep: `click('[data-action="mw-tab"][data-tab="exercises"]'); await sleep(60);`
  },
  {
    id: "tools-bmi", view: "tools", label: "Tools — BMI & body fat", subview: "tab=bmi",
    prep: `click('[data-tools-tab="bmi"]'); await sleep(60);`
  },
  {
    id: "tools-tdee", view: "tools", label: "Tools — TDEE", subview: "tab=tdee",
    prep: `click('[data-tools-tab="tdee"]'); await sleep(60);`
  },
  {
    id: "tools-conv", view: "tools", label: "Tools — Weight converter", subview: "tab=conv",
    prep: `click('[data-tools-tab="conv"]'); await sleep(60);`
  },
  { id: "data", view: "data", label: "Data", subview: "default", prep: "" },
  ...[
    ["profile", "Profile"], ["profiles", "Profiles"], ["preferences", "Preferences"],
    ["goals", "Goals"], ["recovery", "Recovery"], ["notifications", "Notifications"],
    ["data", "Data"], ["about", "About"]
  ].map(([tab, label]) => ({
    id: "settings-" + tab, view: "settings", label: "Settings — " + label, subview: "tab=" + tab,
    prep: `click('[data-action="settings-tab"][data-tab="${tab}"]'); await sleep(60);`
  }))
];
const VIEW_STATE_IDS = ["dashboard", "progress", "calendar-year", "analytics", "myworkouts-daily", "tools-bmi", "data", "settings-profile"];
const COLOR_THEMES = ["ember", "focus-classic", "monokai", "pulse", "forest", "cyan"];
const MAX_ELEMENTS_PER_STATE = 90;

/* ---------------- arguments ---------------- */

function usage() {
  const text = fs.readFileSync(fileURLToPath(import.meta.url), "utf8");
  const m = /\/\*([\s\S]*?)\*\//.exec(text);
  return (m ? m[1] : "").replace(/^\s* \* ?/gm, "").trim();
}

function parseArgs(argv) {
  const args = {
    out: path.join(os.tmpdir(), "focus-responsive-diagnostic-out"),
    tag: null, widths: null, states: "all", theme: "dark", ctheme: "ember", lang: "en",
    screenshots: null, compare: null, failOnRegression: false, touch: false, chrome: null
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error("Missing value for " + a);
      return argv[++i];
    };
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--out") args.out = path.resolve(next());
    else if (a === "--tag") args.tag = next();
    else if (a === "--widths") args.widths = next();
    else if (a === "--states") args.states = next();
    else if (a === "--theme") args.theme = next();
    else if (a === "--ctheme") args.ctheme = next();
    else if (a === "--lang") args.lang = next();
    else if (a === "--screenshots") args.screenshots = path.resolve(next());
    else if (a === "--compare") args.compare = path.resolve(next());
    else if (a === "--fail-on-regression") args.failOnRegression = true;
    else if (a === "--touch") args.touch = true;
    else if (a === "--chrome") args.chrome = next();
    else throw new Error("Unknown option: " + a);
  }
  if (args.theme !== "dark" && args.theme !== "light") throw new Error("--theme must be dark or light");
  if (!COLOR_THEMES.includes(args.ctheme)) throw new Error("--ctheme must be one of: " + COLOR_THEMES.join(", "));
  if (args.lang !== "en" && args.lang !== "es") throw new Error("--lang must be en or es");
  if (args.widths) {
    const map = new Map(WIDTH_PRESETS.map((v) => [v.width, v]));
    args.widthPresets = args.widths.split(",").map((part) => {
      const t = part.trim().toLowerCase();
      if (!t) return null;
      const m = /^(\d+)(?:x(\d+))?$/.exec(t);
      if (!m) throw new Error("Invalid --widths value: " + part);
      const w = Number(m[1]);
      const preset = map.get(w);
      const h = m[2] ? Number(m[2]) : (preset ? preset.height : Math.round(w * 0.75));
      return { width: w, height: h };
    }).filter(Boolean);
    if (!args.widthPresets.length) throw new Error("--widths produced no valid widths");
  } else {
    args.widthPresets = WIDTH_PRESETS.slice();
  }
  if (args.states === "all" || !args.states) args.stateIds = STATES.map((s) => s.id);
  else {
    const ids = [];
    for (const token of args.states.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (token === "all") ids.push(...STATES.map((s) => s.id));
      else if (token === "views") ids.push(...VIEW_STATE_IDS);
      else ids.push(token);
    }
    args.stateIds = Array.from(new Set(ids));
  }
  for (const id of args.stateIds) {
    if (!STATES.some((s) => s.id === id)) throw new Error("Unknown state id: " + id + " (valid: " + STATES.map((s) => s.id).join(", ") + ")");
  }
  args.chrome = args.chrome || process.env.FOCUS_CHROME || DEFAULT_CHROME;
  if (!args.tag) args.tag = `${args.theme}-${args.ctheme}-${args.lang}`;
  args.tag = args.tag.replace(/[^A-Za-z0-9._-]+/g, "-");
  return args;
}

/* ---------------- static server ---------------- */

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".ico": "image/x-icon", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf"
};

function startServer() {
  return Bun.serve({
    port: PORT,
    hostname: "127.0.0.1",
    fetch(req) {
      const url = new URL(req.url);
      if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405 });
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/index.html";
      const fp = path.join(ROOT, rel.replace(/^\//, ""));
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return new Response("not found", { status: 404 });
      const ext = path.extname(fp).toLowerCase();
      return new Response(Bun.file(fp), { headers: { "content-type": MIME[ext] || "application/octet-stream", "cache-control": "no-store" } });
    }
  });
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
      const handler = (params) => { clearTimeout(timer); resolve(params); return false; };
      this.on(method, handler);
    });
  }
}

/* ---------------- runtime helpers ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cdp = null;
const pageErrors = [];

async function evalJS(expression) {
  const res = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) {
    const d = res.exceptionDetails;
    throw new Error("Page exception: " + ((d.exception && (d.exception.description || d.exception.value)) || d.text));
  }
  return res.result ? res.result.value : undefined;
}

async function waitFor(expression, desc, timeout = 30000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    try { if (await evalJS(expression)) return true; } catch (e) { last = e; }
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

/* ---------------- first profile + synthetic data ---------------- */

async function createFirstProfile() {
  await waitFor("!!document.getElementById('profileSetup') && !!document.getElementById('setupName')", "first-launch profile setup screen");
  await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    setVal('setupName', 'Baseline Tester');
    document.querySelector('#profileSetup [data-pavatar="avatar-04-barbell"]').click(); await sleep(60);
    document.getElementById('setupPrimary').click(); await sleep(90);
    for (let i = 0; i < 3; i++) { document.querySelector('#profileSetup [data-pstep="skip"]').click(); await sleep(90); }
    return true;
  })()`);
  try { await evalJS("(document.getElementById('setupPrimary').click(), true)"); } catch (e) { /* reload after creation */ }
  await waitFor("!!(window.Focus && window.Focus.Store && window.Focus.Store.ready === true && window.Focus.Profiles && window.Focus.Profiles.count() === 1 && !document.getElementById('profileSetup'))", "first profile created and app reloaded");
  await waitAppReady("app boot after profile setup");
}

async function suppressTourAndSetPrefs(theme, ctheme, lang) {
  await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      if (window.Focus && Focus.Onboarding && typeof Focus.Onboarding.stopTour === 'function') Focus.Onboarding.stopTour();
    } catch (e) {}
    if (window.Focus && Focus.Onboarding && typeof Focus.Onboarding.skip === 'function') { try { Focus.Onboarding.skip(); } catch (e) {} }
    if (window.Focus && Focus.Store && Focus.Store.ready) {
      await Focus.Store.setSetting('onboardingSeen', true);
      await Focus.Store.setSettings({
        animations: false, backupReminder: false, weekStartsOn: 'monday',
        sex: 'male', age: 32, height: 178, heightUnit: 'cm', weightUnit: 'kg',
        neck: 38, neckUnit: 'cm',
        goals: { calPerDay: 2200, durPerDay: 60, workoutsPerWeek: 4 }
      });
      await Focus.Store.setSetting('theme', ${JSON.stringify(theme)});
      await Focus.Store.setSetting('ctheme', ${JSON.stringify(ctheme)});
    }
    return true;
  })()`);
  await sleep(250);
  await reload("reload after onboarding suppressed");
  await sleep(300);
  await evalJS(`(async () => {
    document.querySelectorAll('.driver-overlay, .driver-popover').forEach((el) => el.remove());
    document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)});
    document.documentElement.setAttribute('data-ctheme', ${JSON.stringify(ctheme)});
    document.documentElement.classList.add('no-anim');
    if (window.Focus && Focus.I18n && typeof Focus.I18n.setLanguage === 'function' && Focus.I18n.getLanguage() !== ${JSON.stringify(lang)}) {
      Focus.I18n.setLanguage(${JSON.stringify(lang)});
    }
    const main = document.querySelector('.main');
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
    return true;
  })()`);
  await sleep(250);
}

async function seedSyntheticData() {
  const info = await evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const S = window.Focus.Store;
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const types = ['Chest', 'Back', 'Legs', 'Cardio', 'Shoulders', 'Arms', 'Core'];
    const dates = [iso(today), iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2)), iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3))];
    for (let back = 0; back <= 12; back++) {
      const base = new Date(today.getFullYear(), today.getMonth() - back, 1, 12);
      for (const day of [5, 18]) {
        const d = new Date(base.getFullYear(), base.getMonth(), day, 12);
        if (d <= today) dates.push(iso(d));
      }
    }
    const prevYear = today.getFullYear() - 1;
    for (const [mm, dd] of [[2, 12], [5, 12], [8, 12], [11, 12]]) dates.push(iso(new Date(prevYear, mm, dd, 12)));
    const uniqDates = Array.from(new Set(dates)).sort();
    let wi = 0;
    for (const date of uniqDates) {
      const i = wi++;
      await S.addWorkout({
        date, type: types[i % types.length],
        duration: 30 + (i % 5) * 10, calories: 190 + (i % 7) * 45,
        notes: 'Synthetic baseline session ' + (i + 1)
      });
    }
    let mi = 0;
    for (let back = 11; back >= 0; back--) {
      const d = new Date(today.getFullYear(), today.getMonth() - back, 1, 12);
      const date = iso(d);
      await S.addMeasurement({ date, type: 'Weight', value: Math.round((78 + mi * 0.4) * 10) / 10, unit: 'kg', notes: 'Synthetic baseline weight' });
      await S.addMeasurement({ date, type: 'Waist', value: Math.round((84 - mi * 0.2) * 10) / 10, unit: 'cm', notes: '' });
      if (mi % 2 === 0) await S.addMeasurement({ date, type: 'Body Fat', value: Math.round((21 - mi * 0.2) * 10) / 10, unit: '%', notes: '' });
      mi++;
    }
    await S.setSettings({ recovery: { enabled: true, activationDate: iso(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate(), 12)), allowedPerWeek: 2 } });
    let rests = 0;
    for (const offset of [1]) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset, 12);
      const day = iso(d);
      if (S.workouts.some((w) => w.date === day)) continue;
      try { const r = await S.addRest({ date: day, notes: 'Synthetic baseline rest' }); if (r && r.ok) rests++; } catch (e) {}
    }
    if (window.Focus && Focus.Onboarding && typeof Focus.Onboarding.stopTour === 'function') { try { Focus.Onboarding.stopTour(); } catch (e) {} }
    document.querySelectorAll('.driver-overlay, .driver-popover').forEach((el) => el.remove());
    await sleep(120);
    return {
      workouts: S.workouts.length, measurements: S.measurements.length, rests: S.rests.length,
      mwExercises: S.mwExercises.length, mwGroups: S.mwGroups.length, mwPlans: S.mwPlans.length,
      minDate: S.workouts.length ? S.workouts[0].date : null,
      maxDate: S.workouts.length ? S.workouts[S.workouts.length - 1].date : null,
      acceptedRests: rests
    };
  })()`);
  await sleep(250);
  return info;
}

/* ---------------- state switching + measurement ---------------- */

async function applyState(state) {
  return evalJS(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const st = window.Focus.UI.state;
    const click = (sel) => { const el = document.querySelector(sel); if (!el) throw new Error('missing element ' + sel); el.click(); return true; };
    const view = ${JSON.stringify(state.view)};
    const mobile = matchMedia('(max-width: 1023px)').matches;
    let nav = null;
    if (mobile && (view === 'tools' || view === 'settings')) {
      nav = document.getElementById(view === 'tools' ? 'appbarToolsBtn' : 'appbarSettingsBtn');
    } else if (mobile) {
      nav = document.querySelector('.bottom-nav-item[data-view=' + JSON.stringify(view) + ']');
    }
    if (!nav) nav = document.querySelector('.nav-item[data-view=' + JSON.stringify(view) + ']');
    if (!nav) throw new Error('missing nav item for ' + view);
    try { const main = document.querySelector('.main'); if (main) main.scrollTop = 0; } catch (e) {}
    try { document.documentElement.scrollTop = 0; document.body.scrollTop = 0; window.scrollTo(0, 0); } catch (e) {}
    // The mobile app-bar Tools/Settings buttons toggle; only click when the
    // target view is not already open so the requested state is applied.
    if (!(mobile && (view === 'tools' || view === 'settings') && window.Focus.App.currentView === view)) nav.click();
    await sleep(100);
    ${state.prep}
    await sleep(140);
    ${state.scrollTo ? `const target = document.querySelector(${JSON.stringify(state.scrollTo)});
    if (!target) throw new Error('missing scroll target ${state.scrollTo}');
    let scroller = null;
    for (let p = target.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      if ((pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1) { scroller = p; break; }
    }
    if (scroller) {
      const tr = target.getBoundingClientRect();
      const sr = scroller.getBoundingClientRect();
      scroller.scrollTop += (tr.top - sr.top) - 12;
    } else {
      const tr = target.getBoundingClientRect();
      window.scrollTo(0, Math.max(0, tr.top + window.scrollY - 12));
    }
    await sleep(100);` : `try { const main = document.querySelector('.main'); if (main) main.scrollTop = 0; } catch (e) {}
    try { document.documentElement.scrollTop = 0; document.body.scrollTop = 0; window.scrollTo(0, 0); } catch (e) {}`}
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
    return { view: window.Focus.App.currentView, settingsTab: st.settingsTab || null, toolsTab: st.toolsTab || null, mwTab: st.mwTab || null, calMode: st.calMode || null, calDay: st.calDay || null };
  })()`);
}

/* Runs inside the page. Returns real runtime measurements; no values are simulated. */
function measureInPage(maxElements) {
  const de = document.documentElement;
  const b = document.body;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rnd = (n) => Math.round(n * 10) / 10;
  const SKIP_TAGS = { OPTION: 1, OPTGROUP: 1, SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, TITLE: 1, HEAD: 1, BR: 1, WBR: 1, TEMPLATE: 1, SOURCE: 1, TRACK: 1, PARAM: 1 };
  const describe = (el, extra) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cls = (el.className && typeof el.className === "object" && el.className.baseVal != null) ? el.className.baseVal : (el.className || "");
    return Object.assign({
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      class: String(cls).trim().replace(/\s+/g, " ").slice(0, 160),
      rect: { left: rnd(r.left), top: rnd(r.top), right: rnd(r.right), bottom: rnd(r.bottom), width: rnd(r.width), height: rnd(r.height) },
      beyondRightPx: rnd(Math.max(0, r.right - vw)),
      beyondLeftPx: rnd(Math.max(0, -r.left)),
      computedOverflowX: cs.overflowX,
      computedOverflowY: cs.overflowY,
      position: cs.position,
      clientWidth: el.clientWidth || 0,
      clientHeight: el.clientHeight || 0,
      scrollWidth: el.scrollWidth || 0,
      scrollHeight: el.scrollHeight || 0
    }, extra || {});
  };
  const all = Array.from(document.querySelectorAll("body *"));
  const elements = [];
  const rawCandidates = []; /* { el, rec } for document/clipped overflow */
  const scrollContainers = new Map(); /* scroll container element -> index in elements */
  let documentCount = 0;
  let clippedCount = 0;
  let intentionalCount = 0;
  let totalCandidates = 0;

  for (const el of all) {
    const tag = el.tagName.toUpperCase();
    if (SKIP_TAGS[tag]) continue;
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement && tag !== "SVG") continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse") continue;
    if (el.classList && (el.classList.contains("sr-only") || el.classList.contains("visually-hidden"))) continue;
    if (el.getAttribute && el.getAttribute("aria-hidden") === "true") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (!(r.right > vw + 0.5 || r.left < -0.5)) continue;
    totalCandidates++;

    let scrollAncestor = null;
    let clipAncestor = null;
    for (let p = el.parentElement; p && p !== document.body && p !== de; p = p.parentElement) {
      const ps = getComputedStyle(p);
      const ox = ps.overflowX;
      if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth + 1) { scrollAncestor = p; break; }
      if ((ox === "hidden" || ox === "clip") && !clipAncestor) {
        const pr = p.getBoundingClientRect();
        const clippedHere = r.right > pr.right + 0.5 || r.left < pr.left - 0.5;
        if (clippedHere && pr.right <= vw + 0.5 && pr.left >= -0.5) clipAncestor = p;
      }
    }

    if (scrollAncestor) {
      intentionalCount++;
      if (!scrollContainers.has(scrollAncestor)) {
        scrollContainers.set(scrollAncestor, elements.length);
        elements.push(describe(scrollAncestor, {
          classification: "internal-scroll-intentional",
          overflowingDescendants: 1,
          note: "Horizontal scroll container inside the viewport; overflowing descendants scroll inside it."
        }));
      } else {
        elements[scrollContainers.get(scrollAncestor)].overflowingDescendants++;
      }
      continue;
    }
    if (clipAncestor) {
      clippedCount++;
      const rec = describe(el, { classification: "clipped-internal-overflow", clippedBy: describe(clipAncestor) });
      elements.push(rec);
      rawCandidates.push({ el, rec });
      continue;
    }
    documentCount++;
    const rec = describe(el, { classification: "document-overflow" });
    elements.push(rec);
    rawCandidates.push({ el, rec });
  }

  /* Mark root offenders: elements whose parent is not itself an overflow candidate. */
  const candidateSet = new Set(rawCandidates.map((c) => c.el));
  let topDoc = 0;
  let topClipped = 0;
  for (const c of rawCandidates) {
    c.rec.topLevel = !candidateSet.has(c.el.parentElement);
    if (c.rec.topLevel) { if (c.rec.classification === "document-overflow") topDoc++; else topClipped++; }
  }

  const order = { "document-overflow": 0, "clipped-internal-overflow": 1, "internal-scroll-intentional": 2 };
  elements.sort((a, b) => {
    const c = (order[a.classification] - order[b.classification]);
    if (c !== 0) return c;
    const ta = a.topLevel ? 0 : 1, tb = b.topLevel ? 0 : 1;
    if (ta !== tb) return ta - tb;
    const ka = [a.beyondRightPx, a.beyondLeftPx, a.tag, a.id, a.class, a.rect.left, a.rect.top].join("|");
    const kb = [b.beyondRightPx, b.beyondLeftPx, b.tag, b.id, b.class, b.rect.left, b.rect.top].join("|");
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const docClient = de.clientWidth;
  const docScroll = de.scrollWidth;
  const bodyClient = b.clientWidth;
  const bodyScroll = b.scrollWidth;
  return {
    viewport: {
      innerWidth: vw, innerHeight: vh, devicePixelRatio: window.devicePixelRatio || 1,
      requestedWidth: vw, requestedHeight: vh
    },
    theme: {
      mode: de.getAttribute("data-theme"), palette: de.getAttribute("data-ctheme"),
      language: de.lang, storedLanguage: (window.Focus && Focus.Store && Focus.Store.settings && Focus.Store.settings.language) || null
    },
    state: {
      view: (window.Focus && Focus.App && Focus.App.currentView) || null,
      settingsTab: (window.Focus && Focus.UI && Focus.UI.state && Focus.UI.state.settingsTab) || null,
      toolsTab: (window.Focus && Focus.UI && Focus.UI.state && Focus.UI.state.toolsTab) || null,
      mwTab: (window.Focus && Focus.UI && Focus.UI.state && Focus.UI.state.mwTab) || null,
      calMode: (window.Focus && Focus.UI && Focus.UI.state && Focus.UI.state.calMode) || null
    },
    metrics: {
      docClientWidth: docClient, docScrollWidth: docScroll,
      bodyClientWidth: bodyClient, bodyScrollWidth: bodyScroll,
      documentOverflow: docScroll > vw + 1,
      bodyOverflow: bodyScroll > vw + 1,
      overflowPx: Math.max(0, docScroll - vw),
      scrollbarWidth: Math.max(0, vw - docClient)
    },
    overflow: {
      document: docScroll > vw + 1,
      counts: {
        documentOverflow: documentCount,
        topLevelDocumentOverflow: topDoc,
        clippedInternalOverflow: clippedCount,
        topLevelClippedInternalOverflow: topClipped,
        internalScrollIntentional: intentionalCount,
        candidates: totalCandidates
      },
      elements: elements.slice(0, maxElements),
      truncated: elements.length > maxElements,
      totalElements: elements.length
    }
  };
}

function pngSize(buf) {
  if (buf.length < 24) return null;
  const sig = buf.subarray(0, 8).toString("hex");
  if (sig !== "89504e470d0a1a0a") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/* ---------------- comparison ---------------- */

function resultKey(r) {
  return [r.requestedWidth + "x" + r.requestedHeight, r.stateId, r.theme, r.ctheme, r.language].join("|");
}

function signatureOf(r) {
  return JSON.stringify(r.overflow.elements.map((e) => [e.classification, e.tag, e.id, e.class, e.rect.left, e.rect.top, e.rect.width, e.rect.height]));
}

function compareWithBaseline(prevFile, current) {
  const prev = JSON.parse(fs.readFileSync(prevFile, "utf8"));
  if (!prev || !Array.isArray(prev.results)) throw new Error("Comparison file has no results array: " + prevFile);
  const prevMap = new Map(prev.results.map((r) => [resultKey(r), r]));
  const curMap = new Map(current.results.map((r) => [resultKey(r), r]));
  const out = {
    baselineFile: prevFile,
    baselineGeneratedAt: prev.meta ? prev.meta.generatedAt : null,
    common: 0, identical: 0, metricDifferences: [], newStates: [], removedStates: [],
    regressions: [], improvements: [], overflowSetDiff: []
  };
  for (const [key, cur] of curMap) {
    const old = prevMap.get(key);
    if (!old) { out.newStates.push(key); continue; }
    out.common++;
    const sameDoc = old.overflow.document === cur.overflow.document;
    const sameMetrics = old.metrics.docScrollWidth === cur.metrics.docScrollWidth && old.metrics.docClientWidth === cur.metrics.docClientWidth &&
      old.metrics.bodyScrollWidth === cur.metrics.bodyScrollWidth && old.overflow.counts.documentOverflow === cur.overflow.counts.documentOverflow &&
      old.overflow.counts.clippedInternalOverflow === cur.overflow.counts.clippedInternalOverflow &&
      old.overflow.counts.internalScrollIntentional === cur.overflow.counts.internalScrollIntentional;
    const sameSig = signatureOf(old) === signatureOf(cur);
    if (sameDoc && sameMetrics && sameSig) out.identical++;
    else if (!sameDoc || !sameMetrics || !sameSig) {
      out.metricDifferences.push({
        key, documentOverflowBefore: old.overflow.document, documentOverflowAfter: cur.overflow.document,
        docScrollWidthBefore: old.metrics.docScrollWidth, docScrollWidthAfter: cur.metrics.docScrollWidth,
        countsBefore: old.overflow.counts, countsAfter: cur.overflow.counts,
        signatureEqual: sameSig
      });
    }
    if (!old.overflow.document && cur.overflow.document) out.regressions.push({ key, docScrollWidth: cur.metrics.docScrollWidth, width: cur.requestedWidth });
    if (old.overflow.document && !cur.overflow.document) out.improvements.push({ key, docScrollWidth: cur.metrics.docScrollWidth, width: cur.requestedWidth });
    const oldSet = new Set(old.overflow.elements.map((e) => e.classification + ":" + e.tag + "#" + e.id + "." + e.class));
    const curSet = new Set(cur.overflow.elements.map((e) => e.classification + ":" + e.tag + "#" + e.id + "." + e.class));
    for (const s of curSet) if (!oldSet.has(s)) out.overflowSetDiff.push({ key, kind: "added", element: s });
    for (const s of oldSet) if (!curSet.has(s)) out.overflowSetDiff.push({ key, kind: "removed", element: s });
  }
  for (const key of prevMap.keys()) if (!curMap.has(key)) out.removedStates.push(key);
  out.summary = {
    common: out.common, identical: out.identical,
    metricDifferences: out.metricDifferences.length,
    regressions: out.regressions.length,
    improvements: out.improvements.length,
    overflowSetAdded: out.overflowSetDiff.filter((d) => d.kind === "added").length,
    overflowSetRemoved: out.overflowSetDiff.filter((d) => d.kind === "removed").length,
    newStates: out.newStates.length, removedStates: out.removedStates.length
  };
  return out;
}

/* ---------------- markdown helpers ---------------- */

function markdownSummary(doc) {
  const m = doc.meta;
  const problemRoots = (r) => r.overflow.counts.topLevelDocumentOverflow + r.overflow.counts.topLevelClippedInternalOverflow;
  const lines = [];
  lines.push("# Responsive diagnostic — " + m.tag);
  lines.push("");
  lines.push("- Generated: " + m.generatedAt);
  lines.push("- Commit: `" + m.commit + "` (branch `" + m.branch + "`, " + (m.gitDirty ? "dirty tree" : "clean tree") + ")");
  lines.push("- Chrome: " + m.chrome);
  lines.push("- Theme: " + m.theme + " / " + m.ctheme + " · Language: " + m.lang + " · Touch emulation: " + (m.touch ? "yes" : "no"));
  lines.push("- Pointer: " + m.pointer + " · Device scale factor: " + m.deviceScaleFactor + " · Reduced motion: yes · Animations disabled: yes");
  lines.push("- Data: synthetic records in a temporary Chrome profile (" + JSON.stringify(m.syntheticData) + ")");
  lines.push("- Baseline mode: current layout defects are recorded, never hidden; exit code stays 0 unless the tool fails.");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("|---|---:|");
  lines.push("| States measured | " + doc.summary.totalStates + " |");
  lines.push("| States with document-level horizontal overflow | " + doc.summary.documentOverflowStates + " |");
  lines.push("| States with problematic element overflow | " + doc.summary.problematicElementStates + " |");
  lines.push("| States using intentional internal scroll | " + doc.summary.intentionalScrollStates + " |");
  lines.push("");
  lines.push("## By width");
  lines.push("");
  lines.push("| Viewport | States | Doc overflow | Problem elements | Intentional internal scroll | Max overflow px |");
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const row of doc.summary.byWidth) {
    lines.push("| " + row.viewport + " | " + row.states + " | " + row.documentOverflowStates + " | " + row.problematicElementStates + " | " + row.intentionalScrollStates + " | " + row.maxOverflowPx + " |");
  }
  lines.push("");
  lines.push("## States with document-level overflow");
  lines.push("");
  const bad = doc.results.filter((r) => r.overflow.document);
  if (!bad.length) lines.push("None.");
  else {
    lines.push("| Viewport | State | View | docScrollWidth | Overflow px | Problem elements |");
    lines.push("|---|---|---|---:|---:|---:|");
    for (const r of bad) {
      const problem = r.overflow.counts.documentOverflow + r.overflow.counts.clippedInternalOverflow;
      lines.push("| " + r.requestedWidth + "×" + r.requestedHeight + " | " + r.stateId + " | " + r.view + " | " + r.metrics.docScrollWidth + " | " + r.metrics.overflowPx + " | " + problemRoots(r) + " |");
    }
  }
  lines.push("");
  lines.push("## States with clipped/internal overflow but no document overflow");
  lines.push("");
  const clipped = doc.results.filter((r) => !r.overflow.document && (r.overflow.counts.clippedInternalOverflow > 0 || r.overflow.counts.documentOverflow > 0));
  if (!clipped.length) lines.push("None.");
  else {
    lines.push("| Viewport | State | Root problem elements | Clipped elements |");
    lines.push("|---|---|---:|---:|");
    for (const r of clipped)     lines.push("| " + r.requestedWidth + "×" + r.requestedHeight + " | " + r.stateId + " | " + problemRoots(r) + " | " + r.overflow.counts.clippedInternalOverflow + " |");
  }
  lines.push("");
  lines.push("## Reproducibility note");
  lines.push("");
  lines.push("Each record stores the requested viewport and the actual `window.innerWidth`/`innerHeight` reported by Chrome. Element records include tag, id, class, bounding rectangle, computed overflow, client and scroll dimensions. Intentional horizontal scroll containers are recorded separately from document overflow and clipped internal overflow.");
  lines.push("");
  return lines.join("\n");
}

/* ---------------- main ---------------- */

let args;
try {
  args = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error("RESPONSIVE-DIAGNOSTIC-ERROR " + e.message);
  process.exit(1);
}
if (args.help) {
  console.log(usage());
  process.exit(0);
}

const selectedStates = args.stateIds.map((id) => STATES.find((s) => s.id === id));
let server = null;
let chromeChild = null;
let profileDir = null;
let chromeVersion = "";
let exitCode = 0;

try {
  fs.mkdirSync(args.out, { recursive: true });
  if (args.screenshots) fs.mkdirSync(args.screenshots, { recursive: true });

  server = startServer();
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "focus-responsive-diag-"));
  const chromeArgs = [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
    "--mute-audio", "--disable-dev-shm-usage",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir}`,
    "about:blank"
  ];
  chromeChild = Bun.spawn([args.chrome, ...chromeArgs], { stdout: "ignore", stderr: "ignore" });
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
  try {
    const v = await cdp.send("Browser.getVersion");
    chromeVersion = v.product || "";
  } catch (e) { chromeVersion = "unknown"; }

  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await navigate(BASE);
  await createFirstProfile();
  await suppressTourAndSetPrefs(args.theme, args.ctheme, args.lang);
  const syntheticData = await seedSyntheticData();

  let commit = "";
  let branch = "";
  let gitDirty = false;
  try {
    const { execSync } = await import("node:child_process");
    branch = execSync("git rev-parse --abbrev-ref HEAD", { cwd: ROOT }).toString().trim();
    commit = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
    const st = execSync("git status --porcelain", { cwd: ROOT }).toString().trim();
    gitDirty = st.length > 0;
  } catch (e) { /* git info best effort */ }

  const results = [];
  const screenshotFiles = [];

  for (const vp of args.widthPresets) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: args.touch ? true : false
    });
    try { await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: args.touch ? true : false, maxTouchPoints: args.touch ? 5 : 1 }); } catch (e) {}
    await sleep(180);
    await evalJS("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");

    for (const state of selectedStates) {
      const applied = await applyState(state);
      await sleep(120);
      const measured = await evalJS("(" + measureInPage.toString() + ")(" + MAX_ELEMENTS_PER_STATE + ")");
      const record = {
        requestedWidth: vp.width,
        requestedHeight: vp.height,
        width: measured.viewport.innerWidth,
        height: measured.viewport.innerHeight,
        viewportMatchesRequest: measured.viewport.innerWidth === vp.width && measured.viewport.innerHeight === vp.height,
        stateId: state.id,
        stateLabel: state.label,
        view: applied.view || measured.state.view,
        subview: state.subview,
        scrollTarget: state.scrollTo || null,
        uiState: measured.state,
        theme: measured.theme.mode,
        ctheme: measured.theme.palette,
        language: measured.theme.language,
        storedLanguage: measured.theme.storedLanguage,
        devicePixelRatio: measured.viewport.devicePixelRatio,
        metrics: measured.metrics,
        overflow: measured.overflow,
        screenshot: null
      };

      if (args.screenshots) {
        const name = `${vp.width}x${vp.height}_${state.id}_${args.theme}-${args.ctheme}_${args.lang}.png`;
        const shot = await cdp.send("Page.captureScreenshot", {
          format: "png", fromSurface: true, captureBeyondViewport: false
        });
        const buf = Buffer.from(shot.data, "base64");
        const dims = pngSize(buf);
        fs.writeFileSync(path.join(args.screenshots, name), buf);
        record.screenshot = name;
        record.screenshotPixels = dims;
        record.screenshotSizeOk = !!(dims && dims.width === vp.width && dims.height === vp.height);
        screenshotFiles.push({
          file: name, stateId: state.id, stateLabel: state.label, view: record.view, subview: state.subview,
          requestedViewport: vp.width + "×" + vp.height, requestWidth: vp.width, requestHeight: vp.height,
          actualWidth: record.width, actualHeight: record.height,
          pngWidth: dims ? dims.width : null, pngHeight: dims ? dims.height : null,
          sizeOk: record.screenshotSizeOk, theme: args.theme, ctheme: args.ctheme, language: args.lang,
          bytes: buf.length, documentOverflow: record.overflow.document,
          problematicElements: record.overflow.counts.topLevelDocumentOverflow + record.overflow.counts.topLevelClippedInternalOverflow
        });
      }
      results.push(record);
    }
  }

  const byWidth = args.widthPresets.map((vp) => {
    const rows = results.filter((r) => r.requestedWidth === vp.width && r.requestedHeight === vp.height);
    return {
      viewport: vp.width + "×" + vp.height, width: vp.width, height: vp.height, states: rows.length,
      documentOverflowStates: rows.filter((r) => r.overflow.document).length,
      problematicElementStates: rows.filter((r) => r.overflow.counts.topLevelDocumentOverflow > 0 || r.overflow.counts.topLevelClippedInternalOverflow > 0).length,
      intentionalScrollStates: rows.filter((r) => r.overflow.counts.internalScrollIntentional > 0).length,
      maxOverflowPx: rows.reduce((mx, r) => Math.max(mx, r.metrics.overflowPx), 0)
    };
  });

  const doc = {
    meta: {
      tool: "responsive-diagnostic", schemaVersion: 1, generatedAt: new Date().toISOString(),
      tag: args.tag, commit, branch, gitDirty, repoRoot: ROOT, url: BASE,
      chrome: chromeVersion, userAgent: await evalJS("navigator.userAgent"),
      theme: args.theme, ctheme: args.ctheme, lang: args.lang, touch: args.touch,
      pointer: args.touch ? "coarse (touch emulation)" : "fine (mouse)",
      deviceScaleFactor: 1, reducedMotion: true, animations: false,
      viewportMethod: "CDP Emulation.setDeviceMetricsOverride",
      screenshotMethod: args.screenshots ? "CDP Page.captureScreenshot (viewport capture at current scroll, PNG IHDR dimensions verified)" : null,
      screenshotDir: args.screenshots, outDir: args.out,
      tempProfile: true, profilePrefix: "focus-responsive-diag-",
      syntheticData,
      states: selectedStates.map((s) => s.id),
      widths: args.widthPresets.map((v) => v.width + "x" + v.height),
      baselinePolicy: "Records current defects; exit 0 after a complete run unless the tool fails or --fail-on-regression sees a new regression.",
      pageErrors: pageErrors.slice(0, 20)
    },
    summary: {
      totalStates: results.length,
      documentOverflowStates: results.filter((r) => r.overflow.document).length,
      problematicElementStates: results.filter((r) => r.overflow.counts.topLevelDocumentOverflow > 0 || r.overflow.counts.topLevelClippedInternalOverflow > 0).length,
      intentionalScrollStates: results.filter((r) => r.overflow.counts.internalScrollIntentional > 0).length,
      byWidth,
      screenshots: screenshotFiles.length,
      screenshotsSizeMismatch: screenshotFiles.filter((s) => !s.sizeOk).length,
      viewportMismatches: results.filter((r) => !r.viewportMatchesRequest).length
    },
    comparison: null,
    results
  };

  if (args.compare) {
    doc.comparison = compareWithBaseline(args.compare, doc);
    if (args.failOnRegression && doc.comparison.summary.regressions > 0) exitCode = 1;
  }

  const jsonFile = path.join(args.out, `measurements-${args.tag}.json`);
  const mdFile = path.join(args.out, `summary-${args.tag}.md`);
  fs.writeFileSync(jsonFile, JSON.stringify(doc, null, 2));
  fs.writeFileSync(mdFile, markdownSummary(doc));

  if (args.screenshots) {
    const captureMeta = {
      generatedAt: doc.meta.generatedAt, commit, branch, chrome: chromeVersion,
      theme: args.theme, ctheme: args.ctheme, language: args.lang, touch: args.touch,
      pointer: doc.meta.pointer, method: doc.meta.screenshotMethod,
      data: "Synthetic records in a temporary Chrome profile; onboarding marked seen; animations disabled.",
      count: screenshotFiles.length, files: screenshotFiles
    };
    fs.writeFileSync(path.join(args.screenshots, "capture-metadata.json"), JSON.stringify(captureMeta, null, 2));
    const idx = ["# Baseline screenshots — " + args.tag, "",
      "- Generated: " + doc.meta.generatedAt + " · Commit: `" + commit + "` · Chrome: " + chromeVersion,
      "- Theme: " + args.theme + " / " + args.ctheme + " · Language: " + args.lang + " · Pointer: " + doc.meta.pointer,
      "- Every PNG is a viewport capture; PNG IHDR dimensions are checked against the requested viewport.",
      "- Known existing layout defects are recorded in the measurements JSON and are not hidden.",
      "",
      "| File | Viewport | State | View | Subview | PNG size | Overflow | Problem elements |",
      "|---|---|---|---|---|---|---|---:|"];
    for (const s of screenshotFiles) {
      idx.push("| `" + s.file + "` | " + s.requestedViewport + " | " + s.stateId + " | " + s.view + " | " + s.subview + " | " +
        (s.pngWidth != null ? s.pngWidth + "×" + s.pngHeight : "unreadable") + " | " +
        (s.documentOverflow ? "yes" : "no") + " | " + s.problematicElements + " |");
    }
    idx.push("");
    fs.writeFileSync(path.join(args.screenshots, "INDEX.md"), idx.join("\n"));
  }

  console.log("RESPONSIVE-DIAGNOSTIC-RESULT states=" + doc.summary.totalStates +
    " docOverflow=" + doc.summary.documentOverflowStates +
    " problemElements=" + doc.summary.problematicElementStates +
    " intentionalScroll=" + doc.summary.intentionalScrollStates +
    " screenshots=" + doc.summary.screenshots +
    " viewportMismatches=" + doc.summary.viewportMismatches +
    " pageErrors=" + doc.meta.pageErrors.length);
  if (doc.comparison) {
    console.log("RESPONSIVE-DIAGNOSTIC-COMPARE common=" + doc.comparison.summary.common +
      " identical=" + doc.comparison.summary.identical +
      " differences=" + doc.comparison.summary.metricDifferences +
      " regressions=" + doc.comparison.summary.regressions +
      " improvements=" + doc.comparison.summary.improvements);
  }
  console.log("OUT " + jsonFile);
  console.log("SUMMARY " + mdFile);
  if (args.screenshots) console.log("SCREENSHOTS " + args.screenshots);
} catch (e) {
  exitCode = 1;
  console.error("RESPONSIVE-DIAGNOSTIC-ERROR " + (e && e.stack ? e.stack : e));
} finally {
  try {
    if (chromeChild) {
      if (process.platform === "win32") {
        try { Bun.spawnSync(["taskkill", "/F", "/PID", String(chromeChild.pid), "/T"], { stdout: "ignore", stderr: "ignore" }); } catch (e) {}
      } else {
        try { chromeChild.kill(); } catch (e) {}
      }
    }
  } catch (e) {}
  await sleep(700);
  try { if (server) server.stop(true); } catch (e) {}
  try { if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(exitCode);
}
