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
  const out = await $`git -C ${ROOT} ls-files app/js app/tests`.text();
  targets = out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.endsWith(".js"));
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

console.log(fail === 0 ? "QUICK-CHECK PASS" : `QUICK-CHECK FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
