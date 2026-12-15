import fs from "node:fs";
import path from "node:path";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8931;

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ico": "image/x-icon", ".svg": "image/svg+xml" };

let result = null;
let resolveResult;
const gotResult = new Promise((r) => { resolveResult = r; });

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/__result" && req.method === "POST") {
      result = await req.text();
      console.log("GOT-RESULT bytes=" + result.length);
      resolveResult();
      return new Response("ok");
    }
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/app/tests/smoke-test.html";
    const fp = path.join(ROOT, p.replace(/^\//, ""));
    if (!fp.startsWith(ROOT)) return new Response("forbidden", { status: 403 });
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return new Response("not found", { status: 404 });
    const ext = path.extname(fp).toLowerCase();
    return new Response(Bun.file(fp), { headers: { "content-type": MIME[ext] || "application/octet-stream", "cache-control": "no-store" } });
  }
});
console.log("SERVER-UP " + PORT);

const profile = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP || process.env.TMP || "/tmp"), "fb-smoke-"));
console.log("PROFILE " + profile);
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const child = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
  `--user-data-dir=${profile}`, "--disable-dev-shm-usage", "--mute-audio",
  `http://127.0.0.1:${PORT}/app/tests/smoke-test.html`
], { stdio: "ignore" });
console.log("CHROME-PID " + child.pid);

const timeout = setTimeout(() => { console.log("TIMEOUT-WAIT"); resolveResult(); }, 90000);
await gotResult;
clearTimeout(timeout);
try { execSync(`taskkill /F /PID ${child.pid} /T`); } catch {}
await new Promise((r) => setTimeout(r, 2000));
server.stop(true);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { console.log("RM-RETRY " + e.message); }

if (!result) { console.error("SMOKE-NO-RESULT"); process.exit(1); }
console.log(result);
const m = /fail=(\d+)/.exec(result);
if (m && Number(m[1]) !== 0) {
  console.log("--- FAILS ---");
  result.split("\n").filter((l) => l.startsWith("FAIL") || l.startsWith("FATAL")).slice(0, 40).forEach((l) => console.log(l));
  process.exit(1);
}
process.exit(0);
