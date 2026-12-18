/* Focus quick-check: fast pre-check with no browser.
 * Usage: "$FREEBUFF_BUN" app/scripts/quick-check.mjs [files...]
 * No args: syntax-builds every tracked app/js file + verifies ?v refs.
 * With args: only the given .js files (plus the ?v check).
 * Exit 0 = PASS, 1 = FAIL. Run the smoke suite before committing. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { $ } from "bun";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let fail = 0;
const bad = (msg) => { fail++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("PASS " + msg);

/* ---------- 1. JS syntax-build ---------- */
let targets = process.argv.slice(2).filter((a) => a.endsWith(".js"));
if (!targets.length) {
  const out = await $`git -C ${ROOT} ls-files --cached --others --exclude-standard app/js app/tests sw.js`.text();
  targets = out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.endsWith(".js") && fs.existsSync(path.join(ROOT, s)));
}
let built = 0;
for (const rel of targets) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { bad("missing file " + rel); continue; }
  try {
    const res = await Bun.build({ entrypoints: [abs], outdir: path.join(ROOT, ".tmp-qc"), minify: false });
    if (!res.success) {
      for (const log of res.logs) bad(rel + ": " + log.message);
    } else built++;
  } catch (e) {
    bad(rel + ": " + (e && e.message ? e.message : e));
  }
}
try { fs.rmSync(path.join(ROOT, ".tmp-qc"), { recursive: true, force: true }); } catch {}
ok(`js-build ${built}/${targets.length} files`);

/* ---------- 2. ?v reference check ---------- */
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "app/css/app.css"), "utf8");
const refs = [];
for (const m of html.matchAll(/src="(app\/[^"]+?)\?v=\d+"/g)) refs.push(m[1]);
for (const m of css.matchAll(/@import\s+url\("([^"]+?)\?v=\d+"\)/g)) refs.push("app/css/" + m[1]);
let refsOk = 0;
for (const rel of refs) {
  if (fs.existsSync(path.join(ROOT, rel))) refsOk++;
  else bad("stale ?v ref (file missing): " + rel);
}
ok(`refs ${refsOk}/${refs.length} resolve`);

/* ---------- 3. PWA manifest + precache list ---------- */
function checkPwa() {
  const manifestFile = path.join(ROOT, "manifest.webmanifest");
  const swFile = path.join(ROOT, "sw.js");
  if (!fs.existsSync(manifestFile)) { bad("missing manifest.webmanifest"); return; }
  if (!fs.existsSync(swFile)) { bad("missing sw.js"); return; }
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8")); }
  catch (e) { bad("manifest.webmanifest is not valid JSON: " + e.message); return; }
  for (const key of ["name", "short_name", "description", "start_url", "scope", "display", "background_color", "theme_color"]) {
    if (typeof manifest[key] !== "string" || !manifest[key].trim()) bad("manifest missing " + key);
  }
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const hasAny192 = icons.some((i) => i && i.sizes === "192x192" && String(i.purpose || "any").includes("any"));
  const hasAny512 = icons.some((i) => i && i.sizes === "512x512" && String(i.purpose || "any").includes("any"));
  const hasMaskable = icons.some((i) => i && String(i.purpose || "").includes("maskable"));
  if (!hasAny192 || !hasAny512 || !hasMaskable) bad("manifest needs 192/512 any icons and a maskable icon");
  for (const icon of icons) {
    if (!icon || typeof icon.src !== "string") { bad("manifest icon missing src"); continue; }
    if (/^[a-z]+:/i.test(icon.src) || icon.src.startsWith("//")) bad("manifest icon must be local: " + icon.src);
    else if (!fs.existsSync(path.join(ROOT, icon.src))) bad("manifest icon missing on disk: " + icon.src);
  }
  ok(`pwa manifest ${icons.length} icons`);

  const sw = fs.readFileSync(swFile, "utf8");
  if (!/const CACHE_VERSION = "[^"]+"/.test(sw)) bad("sw.js missing CACHE_VERSION");
  const arr = /const PRECACHE = \[([\s\S]*?)\];/.exec(sw);
  if (!arr) { bad("sw.js missing PRECACHE list"); return; }
  const precache = [];
  for (const m of arr[1].matchAll(/"([^"]+)"/g)) precache.push(m[1]);
  const precacheSet = new Set(precache);
  let precacheOk = 0;
  for (const entry of precache) {
    if (/^[a-z]+:/i.test(entry) || entry.startsWith("//")) { bad("precache entry must be relative: " + entry); continue; }
    const rel = entry.replace(/^\.\//, "").split("?")[0];
    if (fs.existsSync(path.join(ROOT, rel))) precacheOk++;
    else bad("precache file missing: " + entry);
  }
  const mustHave = [];
  for (const m of html.matchAll(/(?:src|href)="(app\/[^"]+?\.(?:js|css)\?v=\d+)"/g)) mustHave.push(m[1]);
  for (const m of css.matchAll(/@import\s+url\("([^"]+?\?v=\d+)"\)/g)) mustHave.push("app/css/" + m[1]);
  // Head assets without ?v (favicon, apple-touch icon, manifest).
  for (const m of html.matchAll(/href="((?:app\/[^"]+\.(?:ico|png)|manifest\.webmanifest))"/g)) mustHave.push(m[1]);
  // Lazy-loaded scripts/vendor files must also match PRECACHE exactly.
  const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
  const appJs = readText("app/js/app.js");
  const libBlock = /const LIB_URLS = \{([\s\S]*?)\};/.exec(appJs);
  if (libBlock) for (const m of libBlock[1].matchAll(/"(app\/[^"]+)"/g)) mustHave.push(m[1]);
  else bad("app.js LIB_URLS not found");
  const dataJs = readText("app/js/ui/views/data.js");
  const dataBlock = /var DATA_WRAPPER_URLS = \[([\s\S]*?)\];/.exec(dataJs);
  if (dataBlock) for (const m of dataBlock[1].matchAll(/"(app\/[^"]+)"/g)) mustHave.push(m[1]);
  else bad("data.js DATA_WRAPPER_URLS not found");
  const onboardingJs = readText("app/js/onboarding.js");
  for (const m of onboardingJs.matchAll(/var DRIVER_(?:JS|CSS)_URL = "(app\/[^"]+)";/g)) mustHave.push(m[1]);
  const pdfLoader = readText("app/js/pdf/pdf-loader.js");
  const pdfVer = /const VERSION = "([^"]+)"/.exec(pdfLoader);
  const pdfBase = /BASE \+ "(app\/vendor\/pdfmake\/)"/.exec(pdfLoader);
  if (pdfVer && pdfBase && /"\/pdfmake\.min\.js"/.test(pdfLoader) && /"\/fonts_barlow\.js"/.test(pdfLoader)) {
    mustHave.push(pdfBase[1] + pdfVer[1] + "/pdfmake.min.js");
    mustHave.push(pdfBase[1] + pdfVer[1] + "/fonts_barlow.js");
  } else {
    bad("pdf-loader.js runtime URLs not found");
  }
  const seenRefs = new Set();
  const required = [];
  for (const ref of mustHave) {
    if (seenRefs.has(ref)) continue;
    seenRefs.add(ref);
    required.push(ref);
  }
  let shellOk = 0;
  for (const ref of required) {
    if (precacheSet.has("./" + ref)) shellOk++;
    else bad("precache missing required ref: " + ref);
  }
  ok(`pwa precache ${precacheOk}/${precache.length} files, required refs ${shellOk}/${required.length} covered`);
}
checkPwa();

/* ---------- 4. localization completeness + static key references ---------- */
const i18nScript = path.join(ROOT, "app/scripts/check-i18n.mjs");
if (fs.existsSync(i18nScript)) {
  const res = Bun.spawnSync([process.execPath, i18nScript], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  const out = (res.stdout ? res.stdout.toString() : "") + (res.stderr ? res.stderr.toString() : "");
  if (res.exitCode === 0) {
    const passLine = out.split(/\r?\n/).find((l) => l.startsWith("I18N-CHECK PASS"));
    ok("i18n " + (passLine || "check"));
  } else {
    bad("i18n check failed");
    console.log(out.trim());
  }
} else {
  bad("missing app/scripts/check-i18n.mjs");
}

console.log(fail === 0 ? "QUICK-CHECK PASS" : `QUICK-CHECK FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
