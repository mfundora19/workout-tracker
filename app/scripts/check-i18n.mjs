/* Focus i18n validation — lightweight, no browser, no dependencies.
 * Usage: "$FREEBUFF_BUN" app/scripts/check-i18n.mjs
 *
 * Checks:
 *   - every dictionary file is valid JS and registers cleanly
 *   - en/es key parity, no empty values, no duplicate or invalid keys
 *   - plural pairs (.one/.other) are balanced in both languages
 *   - built-in catalog coverage against exercise-library.js (exact EN text)
 *   - catalog display-time localization + raw user content preservation
 *   - static data-i18n attributes and literal translation keys resolve
 *
 * Exit 0 = PASS, 1 = FAIL. quick-check.mjs runs this automatically. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const SELF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function runI18nCheck(root = SELF_ROOT) {
  const lines = [];
  let pass = 0;
  let fail = 0;
  const ok = (msg) => { pass++; lines.push("PASS " + msg); };
  const bad = (msg) => { fail++; lines.push("FAIL " + msg); };
  const exists = (rel) => fs.existsSync(path.join(root, rel));
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

  /* 1. Load the engine, library, dictionaries and catalog in a VM sandbox. */
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.console = console;
  vm.createContext(sandbox);
  const load = (rel) => {
    try {
      vm.runInContext(read(rel), sandbox, { filename: rel });
      return true;
    } catch (e) {
      bad("load " + rel + ": " + (e && e.message ? e.message : e));
      return false;
    }
  };
  let loaded = true;
  loaded = load("app/js/i18n/i18n.js") && loaded;
  loaded = load("app/js/myWorkouts/exercise-library.js") && loaded;
  const dictDir = "app/js/i18n";
  const langs = fs.existsSync(path.join(root, dictDir))
    ? fs.readdirSync(path.join(root, dictDir), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
    : [];
  if (!langs.includes("en") || !langs.includes("es")) {
    bad("expected en/ and es/ dictionary directories");
    return { pass, fail, lines };
  }
  let dictFiles = 0;
  for (const lang of langs) {
    const dir = path.join(root, dictDir, lang);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    if (!files.length) bad("no dictionary files in " + lang);
    for (const f of files) {
      const rel = `${dictDir}/${lang}/${f}`;
      if (load(rel)) dictFiles++;
    }
  }
  loaded = load("app/js/i18n/catalog.js") && loaded;
  const I = sandbox.Focus && sandbox.Focus.I18n;
  if (!I || !loaded) {
    bad("i18n engine did not initialize");
    return { pass, fail, lines };
  }
  ok(`loaded ${dictFiles} dictionary files (${langs.join(", ")})`);

  /* 2. Engine diagnostics: parity, empties, duplicates, invalid keys. */
  const report = I.checkCompleteness();
  const extraLangs = langs.filter((l) => l !== I.DEFAULT_LANGUAGE);
  let parityOk = true;
  for (const lang of extraLangs) {
    const missing = report.missing[lang] || [];
    const extra = report.extra[lang] || [];
    if (missing.length) {
      parityOk = false;
      bad(`${lang}: ${missing.length} missing keys (e.g. ${missing.slice(0, 8).join(", ")})`);
    }
    if (extra.length) {
      parityOk = false;
      bad(`${lang}: ${extra.length} extra keys not in ${I.DEFAULT_LANGUAGE} (e.g. ${extra.slice(0, 8).join(", ")})`);
    }
  }
  if (parityOk) ok(`key parity ${I.DEFAULT_LANGUAGE}=${report.englishKeys} keys across ${extraLangs.join(", ")}`);

  if (report.empty.length) bad(`empty translation values: ${report.empty.length} (e.g. ${report.empty.slice(0, 6).map((x) => `${x.lang}:${x.key}`).join(", ")})`);
  else ok("no empty translation values");

  if (report.invalidKeys.length) bad(`invalid keys or non-string values: ${report.invalidKeys.length} (${report.invalidKeys.slice(0, 6).map((x) => `${x.lang}:${x.key}`).join(", ")})`);
  else ok("all dictionary keys and values are valid");

  const dupes = report.duplicates.slice();
  if (dupes.length) bad(`duplicate keys at registration: ${dupes.length} (${dupes.slice(0, 6).map((x) => `${x.lang}:${x.key}`).join(", ")})`);

  /* Static duplicate literal keys inside each dictionary file (an object
   * literal collapses duplicate properties before register() can see them). */
  const staticDupes = [];
  for (const lang of langs) {
    const dir = path.join(root, dictDir, lang);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      const seen = new Set();
      const re = /^\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z][A-Za-z0-9_.-]*))\s*:/gm;
      let m;
      while ((m = re.exec(src))) {
        const key = m[1] || m[2] || m[3];
        if (!key) continue;
        if (seen.has(key)) staticDupes.push(`${lang}/${f}:${key}`);
        seen.add(key);
      }
    }
  }
  if (staticDupes.length) bad(`duplicate literal keys: ${staticDupes.slice(0, 10).join(", ")}`);
  else if (!dupes.length) ok("no duplicate keys");

  /* 3. Plural pairs balanced in every language. */
  const has = (key, lang) => I.hasKey(key, lang);
  const pluralBases = new Map();
  for (const lang of langs) {
    // Collect by scanning keys that exist for a language from checkCompleteness
    // equivalents: probe via dictionary key list not exposed, so use en key
    // parity plus hasKey on discovered base names.
  }
  const seenKeys = new Set();
  for (const f of fs.readdirSync(path.join(root, dictDir, "en")).filter((x) => x.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(root, dictDir, "en", f), "utf8");
    const re = /^\s*"([^"]+)"\s*:/gm;
    let m;
    while ((m = re.exec(src))) seenKeys.add(m[1]);
  }
  let pluralIssues = 0;
  // A base is plural only when a .one form exists in some language; this
  // avoids treating standalone keys like term.workoutType.other as plurals.
  const pluralCandidates = new Set();
  for (const key of seenKeys) {
    const m = /^(.*)\.one$/.exec(key);
    if (m) pluralCandidates.add(m[1]);
  }
  for (const base of pluralCandidates) {
    if (pluralBases.has(base)) continue;
    pluralBases.set(base, true);
    for (const lang of langs) {
      const hasOne = has(base + ".one", lang);
      const hasOther = has(base + ".other", lang);
      if (!(hasOne && hasOther)) {
        pluralIssues++;
        bad(`${lang}: plural base ${base} must define both .one and .other`);
      }
    }
  }
  if (!pluralIssues) ok(`plural pairs balanced (${pluralBases.size} bases)`);

  /* 4. Built-in catalog coverage against exercise-library.js. */
  const lib = sandbox.FocusExerciseLibrary;
  if (!lib) {
    bad("FocusExerciseLibrary not loaded");
  } else {
    const expected = new Map();
    const norm = (s) => String(s == null ? "" : s).trim().replace(/\s+/g, " ").toLowerCase();
    const byName = new Map((lib.exercises || []).map((e) => [norm(e.name), e.id]));
    for (const e of lib.exercises || []) {
      for (const field of ["name", "description", "instructions", "notes", "equipment"]) {
        if (e[field] != null && e[field] !== "") expected.set(`content.exercise.${e.id}.${field}`, e[field]);
      }
    }
    for (const g of lib.groups || []) {
      for (const field of ["name", "description"]) {
        if (g[field] != null && g[field] !== "") expected.set(`content.group.${g.id}.${field}`, g[field]);
      }
      for (const it of g.items || []) {
        if (!it.notes) continue;
        const exId = it.exerciseId || byName.get(norm(it.exerciseName));
        if (!exId) {
          bad(`unresolved group item exercise: ${g.id} / ${it.exerciseName || "(no name)"}`);
          continue;
        }
        expected.set(`content.group.${g.id}.item.${exId}.notes`, it.notes);
      }
    }
    if (lib.defaultPlan) {
      for (const field of ["name", "description"]) {
        if (lib.defaultPlan[field]) expected.set(`content.plan.${lib.defaultPlan.id}.${field}`, lib.defaultPlan[field]);
      }
    }
    let missingContent = 0;
    let wrongEnglish = 0;
    let emptySpanish = 0;
    for (const [key, value] of expected) {
      if (!has(key, "en") || !has(key, "es")) {
        missingContent++;
        if (missingContent <= 8) bad(`catalog key missing: ${key}`);
        continue;
      }
      I.init("en");
      const enVal = I.t(key);
      I.init("es");
      const esVal = I.t(key);
      if (enVal !== value) {
        wrongEnglish++;
        if (wrongEnglish <= 5) bad(`catalog EN text drifts from source: ${key}`);
      }
      if (!esVal || !esVal.trim()) {
        emptySpanish++;
        if (emptySpanish <= 5) bad(`catalog ES translation empty: ${key}`);
      }
    }
    const staleContent = [];
    for (const key of seenKeys) {
      if (key.startsWith("content.") && !expected.has(key)) staleContent.push(key);
    }
    if (staleContent.length) bad(`stale content keys not in catalog: ${staleContent.slice(0, 8).join(", ")}`);
    if (missingContent || wrongEnglish || emptySpanish) {
      bad(`catalog coverage incomplete (${expected.size} expected keys)`);
    } else {
      ok(`built-in catalog coverage ${expected.size} keys (EN matches source, ES complete)`);
    }

    /* Runtime catalog display + raw user content preservation. */
    I.init("es");
    const cat = I.catalog;
    const sampleEx = (lib.exercises || [])[0];
    const exObj = { id: sampleEx.id, name: sampleEx.name, description: sampleEx.description, instructions: sampleEx.instructions, notes: sampleEx.notes, equipment: sampleEx.equipment, muscles: sampleEx.muscles };
    let catalogRuntimeOk = true;
    if (sampleEx.name !== "Pull Up") catalogRuntimeOk = false;
    if (cat.exerciseName(exObj) !== I.t(`content.exercise.${sampleEx.id}.name`)) catalogRuntimeOk = false;
    if (cat.exerciseName(exObj) === sampleEx.name) catalogRuntimeOk = false; // Spanish must differ for Pull Up
    if (cat.exerciseName({ id: "custom-1", name: "Pull-ups at home" }) !== "Pull-ups at home") catalogRuntimeOk = false;
    if (cat.exerciseName({ id: sampleEx.id, name: "Pull-ups at home" }) !== "Pull-ups at home") catalogRuntimeOk = false;
    if (cat.exerciseField({ id: sampleEx.id, name: "Pull-ups at home" }, "name") !== "Pull-ups at home") catalogRuntimeOk = false;
    const gSample = (lib.groups || []).find((g) => g.name === "Cindy Challenge");
    if (gSample) {
      if (cat.groupName({ id: gSample.id, name: gSample.name, description: gSample.description }) !== I.t(`content.group.${gSample.id}.name`)) catalogRuntimeOk = false;
      if (cat.groupName({ id: "custom-group", name: "My Group" }) !== "My Group") catalogRuntimeOk = false;
    }
    if (cat.planName({ id: lib.defaultPlan.id, name: lib.defaultPlan.name }) !== I.t(`content.plan.${lib.defaultPlan.id}.name`)) catalogRuntimeOk = false;
    if (cat.planName({ id: "custom-plan", name: "Pull-ups at home" }) !== "Pull-ups at home") catalogRuntimeOk = false;
    I.init("en");
    if (cat.exerciseName(exObj) !== sampleEx.name) catalogRuntimeOk = false;
    I.init("es");
    if (!catalogRuntimeOk) bad("catalog resolver runtime check failed (localized display / raw user data)");
    else ok("catalog resolver: built-ins localize, user/custom content stays raw");
  }

  /* 5. Static references: data-i18n attributes in index.html + literal keys
   *    used in app source files. */
  const namespaces = new Set();
  for (const key of seenKeys) namespaces.add(key.split(".")[0]);
  const nsAlt = Array.from(namespaces).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const nsRe = new RegExp(`["']((?:${nsAlt})\\.[A-Za-z0-9_.-]+)["']`, "g");
  const knownKey = (key) => has(key, "en") || has(key, "es") ||
    ((has(key + ".one", "en") || has(key + ".other", "en")) && (has(key + ".one", "es") || has(key + ".other", "es")));
  const missingRefs = new Map();

  const checkKeyRef = (file, key) => {
    if (!key || key.endsWith(".") || key.includes("{")) return;
    if (!knownKey(key)) {
      if (!missingRefs.has(key)) missingRefs.set(key, file);
    }
  };

  if (exists("index.html")) {
    const html = read("index.html");
    const attrs = ["data-i18n", "data-i18n-html", "data-i18n-title", "data-i18n-aria-label", "data-i18n-placeholder", "data-i18n-alt", "data-i18n-content"];
    for (const attr of attrs) {
      const re = new RegExp(attr + `="([^"]+)"`, "g");
      let m;
      while ((m = re.exec(html))) checkKeyRef("index.html", m[1]);
    }
    const attrMapRe = /data-i18n-attr="([^"]+)"/g;
    let am;
    while ((am = attrMapRe.exec(html))) {
      for (const part of am[1].split(";")) {
        const idx = part.indexOf(":");
        if (idx >= 0) checkKeyRef("index.html", part.slice(idx + 1).trim());
      }
    }
  }

  const jsFiles = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.join(dir, ent.name).replace(/\\/g, "/");
      if (ent.isDirectory()) {
        if (rel === "app/js/i18n") continue;
        walk(rel);
      } else if (ent.name.endsWith(".js")) jsFiles.push(rel);
    }
  };
  if (exists("app/js")) walk("app/js");
  let scannedKeys = 0;
  const seenRefs = new Set();
  // Collect the argument text of every t(...) / tr(...) call, including
  // ternaries and concatenations, so relative helper keys are scanned safely.
  function helperArgBlocks(src) {
    const blocks = [];
    const re = /\b(?:t|tr)\(/g;
    let m;
    while ((m = re.exec(src))) {
      let i = re.lastIndex, depth = 1, inStr = null, esc = false;
      const start = i;
      while (i < src.length && depth > 0) {
        const ch = src[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === "\\") esc = true;
          else if (ch === inStr) inStr = null;
        } else if (ch === '"' || ch === "'" || ch === "`") inStr = ch;
        else if (ch === "(") depth++;
        else if (ch === ")") depth--;
        i++;
      }
      blocks.push(src.slice(start, i - 1));
    }
    return blocks;
  }
  for (const rel of jsFiles) {
    const src = read(rel);
    let m;
    // Prefixing helpers: excel.js uses t("relative"), PDF modules use tr("relative").
    let prefix = null;
    if (rel === "app/js/excel.js") prefix = "excel.";
    else if (rel === "app/js/pdf.js" || rel.startsWith("app/js/pdf/")) prefix = "pdf.";
    if (prefix) {
      for (const block of helperArgBlocks(src)) {
        const litRe = /["']([A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*)["']/g;
        while ((m = litRe.exec(block))) {
          const raw = m[1];
          if (raw.endsWith(".") || !raw.includes(".")) continue;
          const key = raw.startsWith(prefix) ? raw : prefix + raw;
          if (seenRefs.has(key)) continue;
          seenRefs.add(key);
          scannedKeys++;
          checkKeyRef(rel, key);
        }
      }
    } else {
      nsRe.lastIndex = 0;
      while ((m = nsRe.exec(src))) {
        const key = m[1];
        if (seenRefs.has(key)) continue;
        seenRefs.add(key);
        scannedKeys++;
        checkKeyRef(rel, key);
      }
    }
  }
  if (missingRefs.size) {
    bad(`unresolved literal translation keys: ${missingRefs.size} (${Array.from(missingRefs).slice(0, 12).map(([k, f]) => `${f}:${k}`).join(", ")})`);
  } else {
    ok(`static translation references resolve (${scannedKeys} literal keys)`);
  }

  const summary = fail === 0
    ? `I18N-CHECK PASS (${pass} checks)`
    : `I18N-CHECK FAIL (${fail} failed, ${pass} passed)`;
  lines.push(summary);
  return { pass, fail, lines };
}

if (import.meta.main) {
  const res = runI18nCheck();
  res.lines.forEach((line) => console.log(line));
  process.exit(res.fail === 0 ? 0 : 1);
}
