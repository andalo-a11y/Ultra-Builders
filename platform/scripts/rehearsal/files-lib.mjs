// Shared bits for the file / note / health rehearsal suites (sync-files-e2e, attach-e2e, notes-e2e, health-e2e).
// Rehearsal copy only (made-up data): psql to its database, the Claude scripts run with the copy's sync key, and the
// real website's /_blob route opened by the rehearsal logins. Nothing here touches the live site.
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, "..", "..");
export const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
export const BASE = process.env.REHEARSAL_BASE || process.env.REHEARSAL_SITE || "http://localhost:3000";
export const API = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const C1 = "11111111-1111-1111-1111-111111111111", PROJ = "103-granite-ridge";
if (!process.env.REHEARSAL_DIR || !process.env.REHEARSAL_SYNC_TOKEN || !API) { console.error("run after setup.sh: . <work dir>/env.sh"); process.exit(1); }
// the Claude scripts see exactly what they see in production, with the copy's sync key
export const env = { ...process.env, SUPABASE_URL: API, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };

export const sql = (q) => execFileSync("psql", [DB, "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
export const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
export const uid = (email) => sql(`select id from auth.users where email = '${email}'`);
// a person edits on the website (the Hub page's own path: hub_write as that signed-in person)
export const webWrite = (email, path, op, data) => sql(writeSql(email, path, op, data));
export const writeSql = (email, path, op, data) => (`select set_config('request.jwt.claims', json_build_object('sub','${uid(email)}','role','authenticated')::text, false); set role authenticated;
  select public.hub_write('${C1}', ${lit(path)}, '${op}', ${data === null ? "null" : lit(JSON.stringify(data)) + "::jsonb"});`);
export const doc = (path) => { const r = sql(`select json_build_object('data', data, 'version', version) from public.hub_docs where company_id='${C1}' and path=${lit(path)}`); return r ? JSON.parse(r) : null; };
export const data = (path) => doc(path)?.data ?? null;
export const stored = (id) => Number(sql(`select count(*) from storage.objects where bucket_id = 'hub-files' and name = '${C1}/${id}'`));
export const fileRow = (id) => { const r = sql(`select row_to_json(f) from public.hub_files f where company_id='${C1}' and id='${id}'`); return r ? JSON.parse(r) : null; };

// run one of the Claude scripts; returns {code (null = killed at the time limit), out, secs}
export function script(file, args, extra = {}) {
  const t = Date.now();
  const r = spawnSync("node", [...(extra.node || []), join(REPO, "scripts", file), ...args], { env: { ...env, ...(extra.env || {}) }, encoding: "utf8", cwd: extra.cwd || REPO, timeout: extra.timeout || 240000 });
  const out = (r.stdout || "") + (r.stderr || "") + (r.status === null ? `\n(killed after ${Math.round((Date.now() - t) / 1000)} s: did not finish)` : "");
  process.stdout.write(out.split("\n").filter(Boolean).map((l) => "    | " + l).join("\n") + "\n");
  return { code: r.status, out, secs: (Date.now() - t) / 1000 };
}

// Failed transactions per second on the rehearsal database right now. A write refused for a version conflict
// (SQLSTATE 40001) was retried by the database API (PostgREST) on its own, forever: found 2026-12-08 by attach-e2e;
// fixed by answering PT409 (0026/0034). Hundreds per second after a script finished = that loop is back.
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function rollbacksPerSec() {
  const q = () => Number(sql(`select xact_rollback from pg_stat_database where datname = current_database()`));
  const a = q(); sleepSync(2000); return (q() - a) / 2;
}
// Rehearsal only: restart THIS copy's database API container (stops such a loop so later suites aren't slowed).
export function restartApi() {
  const port = new URL(API).port;
  const kong = execFileSync("docker", ["ps", "--format", "{{.Names}} {{.Ports}}"], { encoding: "utf8" }).split("\n").find((l) => l.startsWith("supabase_kong_") && l.includes(`:${port}->`));
  if (!kong) return false;
  execFileSync("docker", ["restart", kong.split(" ")[0].replace("supabase_kong_", "supabase_rest_")]);
  for (let i = 0; i < 30; i++) { try { execFileSync("curl", ["-sf", "--noproxy", "*", "-o", "/dev/null", "-H", `apikey: ${env.SUPABASE_PUBLISHABLE_KEY}`, `${API}/rest/v1/`]); return true; } catch (e) { sleepSync(1000); } }
  return false;
}

// PASS/FAIL lines, a total, exit code
export function suite(name) {
  const res = [];
  const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === "" ? "" : " — " + String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400))); return !!ok; };
  const done = () => { const n = res.filter(Boolean).length; console.log(`\n${name}: ${n}/${res.length} checks passed`); process.exit(n === res.length ? 0 : 1); };
  return { check, done };
}

// the real website, signed in as a rehearsal login: /_blob/<id> → {status, bytes (after the storage redirect)}
let browser;
export async function site(who) {
  const H = require("./hub-helpers.cjs");
  browser = browser || await H.chromium.launch();
  const p = await H.login(browser, who);
  return {
    async blob(id) {
      const r0 = await p.request.get(`${BASE}/_blob/${id}`, { maxRedirects: 0 });
      if (r0.status() !== 302) return { status: r0.status(), bytes: null };
      const r1 = await p.request.get(`${BASE}/_blob/${id}`);
      return { status: 302, final: r1.status(), bytes: r1.ok() ? await r1.body() : null };
    },
    page: p,
  };
}
export const closeSites = async () => { if (browser) await browser.close(); browser = null; };
