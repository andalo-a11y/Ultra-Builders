// Shared helpers for the Project Hub "fake staff" suites (invoices, change-orders, draws, estimates, schedule,
// closeout, budget, documents, calendar, overview). Same style as rfis.cjs: Playwright against the local rehearsal
// copy (http://localhost:3000) plus psql against its database. Made-up data only; nothing here touches the live site.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");

const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PROJ = "103-granite-ridge", CO_ID = "11111111-1111-1111-1111-111111111111", WEB_PROJ = "33333333-3333-3333-3333-333333333333";
const PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const days = (n) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
try { fs.mkdirSync(SH, { recursive: true }); } catch (e) {}

// one suite's results: PASS/FAIL lines, a total, and the exit code
function suite(name) {
  const res = [];
  const check = (n, ok, d = "") => { res.push({ n, ok: !!ok }); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
  const done = () => { const n = res.filter((r) => r.ok).length; console.log(`\n${name}: ${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1); };
  return { check, done, res };
}

async function login(b, who, opts = {}) {
  const { stayInHub, pick, ...ctxOpts } = opts;
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true, ...ctxOpts });
  await c.addInitScript((p) => { try { if (!localStorage.getItem("ubp-project")) localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = await c.newPage(); p.errs = []; p.who = who;
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/, { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
  // sign-in goes through the front door ("/" → the Hub, or a guest's own start page): let that chain finish first
  await p.waitForLoadState("load").catch(() => {}); await sleep(400);
  // staff land in the Project Hub since 2026-12-09. Suites then open "/hub#<tab>", and a hash-only goto doesn't reopen
  // the page, so start them from Home as before; { stayInHub: true } keeps the landing (hub-today.cjs checks it)
  if (!stayInHub && /\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
  // sign-in opens All Projects every time (owner 2026-12-15: ?go=today remembers "__company"); suites work in PROJ
  // { stayInHub: true, pick: true }: stay in the Hub but with PROJ open (a sign-in opens All Projects)
  if (stayInHub && pick && /\/hub/.test(p.url())) { await p.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, PROJ); await p.reload(); await sleep(300); }
  // on a busy machine the redirect can still be running here ("Execution context was destroyed"): let it finish, then do it again
  if (!stayInHub) for (let i = 0; ; i++) try {
    if (/\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
    await p.evaluate((x) => { try { if (localStorage.getItem("ubp-project") === "__company") localStorage.setItem("ubp-project", x); } catch (e) {} }, PROJ); break;
  } catch (e) { if (i >= 2 || !/context was destroyed|interrupted by another navigation|ERR_ABORTED/i.test(e.message)) throw e; await p.waitForLoadState("load").catch(() => {}); await sleep(500); }
  return p;
}

// open a Hub tab and wait until the project's data has loaded
async function openTab(p, tab) {
  await p.goto(BASE + "/hub#" + tab);
  await p.waitForFunction(() => window.claude && window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {});
  await p.waitForSelector(`#v-${tab}:not([hidden])`, { timeout: 8000 }).catch(() => {});
  await sleep(1500);
}
// The Invoices tab shows the Unpaid Bills-style list on top (src/hub/invoicelist.ts, 2026-12-09); the old table, its
// filters and CSV are folded under "Full ledger". Suites that drive the old table open it first.
const ledger = (p) => p.evaluate(() => { if (window.__ubInvLedger) window.__ubInvLedger(true); }).then(() => sleep(150));
// The menu's Estimate / Takeoff and Cost Book entries open their own pages (/hub/estimate, /hub/costbook; owner
// 2026-12-09, src/hub/estimator.ts); a project's own Estimates & Proposals tab is reached by its #estimates link.
const OWN_PAGE = ["estimates", "estimator", "costbook"];
async function tab(p, t) {
  // The Hub reads the hash only when it loads, so open it the way such a link does: the page with #estimates.
  if (OWN_PAGE.includes(t)) {
    await p.evaluate((x) => { history.replaceState(null, "", location.pathname + location.search + "#" + x); }, t);
    await p.reload();
    await p.waitForFunction(() => window.claude && window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {});
    await p.waitForSelector(`#v-${t}:not([hidden])`, { timeout: 8000 }).catch(() => {});
    await sleep(800);
  } else await p.locator(`.side-btn[data-tab="${t}"]`).first().click().catch(async () => p.evaluate((x) => { location.hash = x; }, t));
  await sleep(700);
}

// the Hub page's own data API (the same calls its buttons make)
const hubCall = (p, fn, arg) => p.evaluate(async ([src, a]) => { const db = await window.claude.use("db"); try { return { ok: true, v: await (eval(src))(db, a) }; } catch (e) { return { ok: false, err: e.message }; } }, [fn.toString(), arg]);
// the site's write/read API directly (same-origin, the signed-in cookie)
const apiWrite = (p, path, op, data) => p.evaluate(async ([path, op, data]) => { const r = await fetch("/api/hub/write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, op, data }) }); return { status: r.status, body: (await r.text()).slice(0, 200) }; }, [path, op, data]);
const apiRead = (p, parent) => p.evaluate(async (parent) => { const r = await fetch("/api/hub/read?parent=" + encodeURIComponent(parent), { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, rows: Array.isArray(j) ? j : null, body: t.slice(0, 200) }; }, parent);

// the stored record (or null) and the rows under a collection, straight from the database
const row = (path) => { const t = sql(`select data from hub_docs where company_id = '${CO_ID}' and path = ${lit(path)}`); return t ? JSON.parse(t) : null; };
const rows = (coll, where = "true") => { const t = sql(`select coalesce(json_agg(json_build_object('id', doc_id, 'data', data) order by doc_id), '[]') from hub_docs where company_id = '${CO_ID}' and parent = ${lit(`projects/${PROJ}/${coll}`)} and (${where})`); return JSON.parse(t || "[]"); };
const count = (coll, where = "true") => Number(sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent = ${lit(`projects/${PROJ}/${coll}`)} and (${where})`));
const anyPath = (path) => Number(sql(`select count(*) from hub_docs where path = ${lit(path)}`));
// put made-up records straight into the rehearsal database (as the nightly copy's sync would)
function seed(coll, id, data) {
  const path = `projects/${PROJ}/${coll}/${id}`;
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', ${lit(path)}, ${lit(`projects/${PROJ}/${coll}`)}, ${lit(id)}, ${lit(JSON.stringify(data))}::jsonb, private.hub_is_money(${lit(path)}), 0)
       on conflict (company_id, path) do update set data = excluded.data`);
  return path;
}
const wipe = (coll, where = "true") => sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = ${lit(`projects/${PROJ}/${coll}`)} and (${where})`);

// remember a collection's records and put them back afterwards (actions like Set Baseline touch every record)
const snapshot = (coll) => rows(coll);
function restore(coll, snap) { for (const r of snap) sql(`update hub_docs set data = ${lit(JSON.stringify(r.data))}::jsonb where company_id = '${CO_ID}' and path = ${lit(`projects/${PROJ}/${coll}/${r.id}`)}`); }
async function waitFor(fn, ms = 8000, step = 250) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(step); } return v; }
const toastText = (p) => p.locator("#toast").textContent().catch(() => "");
const modalOpen = (p) => p.locator("#overlay:not([hidden])").count().then((n) => n > 0);
const errText = async (p, sel) => ((await p.locator(sel + ":not([hidden])").count()) ? (await p.locator(sel).textContent()) : "");
// two presses: the Hub's delete buttons ask "Click again to delete"
async function del(p, sel) { await p.locator(sel).click(); await sleep(150); await p.locator(sel).click(); await sleep(1200); }

// A refused save made the way the page makes it (db.doc().set → /api/hub/write): the person gets the "no permission"
// message, nothing changes in the database, and the record goes back on their screen (rolled back).
async function refusedViaPage(p, path, op, data) {
  const before = sql(`select coalesce(data::text, '') from hub_docs where path = ${lit(path)}`);
  const r = await hubCall(p, async (db, a) => { const d = db.doc(a.path); if (a.op === "delete") await d.delete(); else if (a.op === "merge") await d.update(a.data); else await d.set(a.data); return true; }, { path, op, data });
  await sleep(1800);
  const msg = await toastText(p);
  const after = sql(`select coalesce(data::text, '') from hub_docs where path = ${lit(path)}`);
  const parent = path.slice(0, path.lastIndexOf("/")), id = path.slice(path.lastIndexOf("/") + 1);
  const local = await hubCall(p, async (db, a) => { const s = await db.collection(a.parent).get(); const d = s.docs.find((x) => x.id === a.id); return d ? JSON.stringify(d.data()) : ""; }, { parent, id });
  // back to the true version: absent if it didn't exist (or isn't theirs to see), otherwise the stored record
  const same = (a, b) => { try { const s = (o) => JSON.stringify(o, Object.keys(o).sort()); return s(JSON.parse(a)) === s(JSON.parse(b)); } catch (e) { return false; } };
  const localOk = local.ok && (local.v === "" || (!!before && same(local.v, before)));
  return { called: r.ok, permission: /permission|not allowed/i.test(msg), msg, unchanged: before === after, rolledBack: !!localOk, before, after, local: local.v };
}
// A refused save straight to the API (status ≥ 400) leaves the database as it was
async function refusedViaApi(p, path, op, data) {
  const before = sql(`select coalesce(string_agg(company_id::text || data::text, '|'), '') from hub_docs where path = ${lit(path)}`);
  const r = await apiWrite(p, path, op, data);
  const after = sql(`select coalesce(string_agg(company_id::text || data::text, '|'), '') from hub_docs where path = ${lit(path)}`);
  return { status: r.status, refused: r.status >= 400, unchanged: before === after, body: r.body };
}

// a small PNG "screenshot" file for attachment tests
function screenshotFile(name = "screenshot.png") {
  const f = DIR + "/" + name;
  if (!fs.existsSync(f)) fs.copyFileSync(__dirname + "/photo.png", f);
  return f;
}
const csvOf = async (p, clickSel) => { const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.locator(clickSel).first().click()]); return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), "utf8") }; };

// the database API as a signed-in person (password sign-in on the local copy), for guest functions
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email: who + "@rehearsal.test", password: PASS }) });
  return (await r.json()).access_token;
}
async function rpc(tok, fn, args) {
  const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { ok: r.ok, status: r.status, data: j, msg: (j && j.message) || t.slice(0, 160) };
}
// a stored file: 302 = may open it, 404 = not theirs
const blob = async (p, id) => (await p.request.get(BASE + "/_blob/" + id, { maxRedirects: 0 })).status();

// nothing came back: refused, an empty list, or not the Hub API at all (a guest is sent to their own pages)
const noRows = (r) => r.status >= 400 || !r.rows || r.rows.length === 0;

module.exports = { ledger, snapshot, restore, noRows, token, rpc, blob, chromium, BASE, DIR, SH, DB, PROJ, CO_ID, WEB_PROJ, sql, lit, sleep, days, suite, login, openTab, tab, hubCall, apiWrite, apiRead,
  row, rows, count, anyPath, seed, wipe, waitFor, toastText, modalOpen, errText, del, refusedViaPage, refusedViaApi, screenshotFile, csvOf };
