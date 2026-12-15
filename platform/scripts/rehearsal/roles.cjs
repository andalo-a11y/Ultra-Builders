// Rehearsal, part 1: every role in its own browser against the local copy (see README.md).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium, devices } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", PW = "Rehearsal-Pass-2026", SHOTS = (process.env.REHEARSAL_DIR || __dirname) + "/shots/";
const PROJ = "103-granite-ridge";
const results = []; const errs = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : "")); };
const sql = (q) => execSync(`psql ${process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres"} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(browser, who, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, ...opts });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(`${who}: page error: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/favicon|fonts\.g|Failed to load resource.*40[13]/.test(m.text())) errs.push(`${who}: console: ${m.text().slice(0, 200)}`); });
  await p.goto(BASE + "/login");
  await p.fill('input[type=email]', `${who}@rehearsal.test`);
  await p.fill('input[autocomplete="current-password"]', PW);
  await Promise.all([p.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 20000 }).catch(() => {}), p.locator('form button.btn.primary').click()]);
  return p;
}
// use the Hub page's own data API (the same calls its buttons make)
const hubCall = (p, fn, arg) => p.evaluate(async ([src, a]) => { const db = await window.claude.use("db"); const assets = await window.claude.use("assets"); try { return { ok: true, v: await (eval(src))(db, a, assets) }; } catch (e) { return { ok: false, err: e.message }; } }, [fn.toString(), arg]);
async function openHub(p, tab) {
  // leave the Hub first (/projects), so "/hub#<tab>" below is a fresh page load (a hash-only goto doesn't reopen it);
  // /home itself now opens Today in the Hub (one menu, 2026-12-11)
  await p.goto(BASE + "/projects"); await p.evaluate((id) => localStorage.setItem("ubp-project", id), PROJ);
  await p.goto(BASE + "/hub#" + tab); await p.waitForFunction(() => window.claude, null, { timeout: 15000 }); await sleep(2500);
}

(async () => {
  const b = await chromium.launch();
  const t0 = Date.now();
  // 1. sign-in for every role
  const owner = await login(b, "owner"), office = await login(b, "office"), field = await login(b, "field"), sub = await login(b, "sub"), outsider = await login(b, "outsider");
  for (const [n, p] of Object.entries({ owner, office, field, sub, outsider })) check(`${n} can sign in`, !/\/login/.test(new URL(p.url()).pathname), new URL(p.url()).pathname);

  // 2. Home dashboard. One menu (owner 2026-12-11): /home opens Today in the Hub, i.e. All Projects (Company View) with the
  // Today boxes on top. The old Home's numbers, project photo cards and month calendar live there now: the Company View's
  // four KPI tiles (Jobs, unpaid / owed, overdue, Needs Your Call), its Projects box (one row per job) and Latest Site
  // Photos box, and the mini calendar whose days show the same hover box (.calpop) listing that day's items.
  const toToday = async (p) => {
    await p.goto(BASE + "/home"); await p.waitForURL(/\/hub/, { timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid === "__company", null, { timeout: 15000 }).catch(() => {});
    await p.waitForSelector("#v-company .kpis", { timeout: 15000 }).catch(() => {}); await sleep(1500);
  };
  await toToday(owner);
  const kpis = await owner.locator("#v-company .kpis .kpi .big").allTextContents();
  check("Owner Home (Hub Today / All Projects) shows the dashboard numbers", /\/hub/.test(owner.url()) && kpis.length === 4 && Number(kpis[0]) > 0, "KPIs " + kpis.join(" / "));
  const cards = await owner.locator("#v-company #cb-proj .lrow[data-pick]").count(), photoBox = await owner.locator("#v-company #cb-photos").count();
  check("Owner Home (Hub Today) shows every project (Projects box) and the Latest Site Photos box", cards > 0 && photoBox === 1, cards + " project rows, photo box " + photoBox);
  const dayWithDots = owner.locator("#v-company .cb-cal .cday:not(.other):has(.cdots .cdot)").first();
  if (await dayWithDots.count()) { await dayWithDots.hover(); await sleep(400); const li = await owner.locator(".calpop:not([hidden]) li").count(); check("Calendar hover box lists the day's items", li > 0, li + " bullets"); await owner.screenshot({ path: SHOTS + "home-owner.png", fullPage: true }); }
  else check("Calendar has items this month", false, "no dots in the current month");
  await toToday(field); check("Field worker sees Home (Hub Today: the Today boxes)", /\/hub/.test(field.url()) && await field.locator("#ub-today").isVisible());
  await sub.goto(BASE + "/home"); await sub.waitForURL(/\/projects/, { timeout: 10000 }).catch(() => {}); await sleep(500); check("Sub gets its project list, not the company dashboard", (await sub.locator("#ub-today, #v-company .kpis").count()) === 0 && /\/projects$/.test(sub.url()) && (await (async () => { const t = await sub.locator("main").innerText(); return sql("select p.name from project_guests g join auth.users u on u.id = g.user_id join projects p on p.id = g.project_id where u.email = 'sub@rehearsal.test'").split("\n").filter(Boolean).every((n) => t.includes(n)); })()), sub.url());

  // phone layout
  const phone = await login(b, "field", { ...devices["iPhone 14"] });
  await toToday(phone);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("Home (Hub Today) fits a phone screen (no sideways scroll)", overflow <= 1, "overflow " + overflow + "px"); await phone.screenshot({ path: SHOTS + "home-phone.png" });

  // 3. Hub access
  await openHub(owner, "punch"); await openHub(office, "punch"); await openHub(field, "punch");
  await owner.screenshot({ path: SHOTS + "hub-owner-punch.png" });
  const ownerProjects = await hubCall(owner, async (db) => (await db.collection("projects").get()).size);
  check("Owner's Hub loads all projects", ownerProjects.ok && ownerProjects.v >= Number(process.env.REHEARSAL_MIN_PROJECTS || 10), JSON.stringify(ownerProjects));
  const r = await sub.goto(BASE + "/hub"); check("Sub cannot open the Hub", !/\/hub$/.test(new URL(sub.url()).pathname) || r.status() >= 400, sub.url() + " " + r.status());
  const subApi = await sub.evaluate(async () => { const r = await fetch("/api/hub/read?parent=projects"); return r.status + " " + (await r.text()).slice(0, 80); }); check("Sub gets no Hub data", /^40[13]/.test(subApi) || /^200 \[\]$/.test(subApi), subApi);
  const outApi = await outsider.evaluate(async () => { const r = await fetch("/api/hub/read?parent=projects"); return r.ok ? (await r.json()).length : r.status; });
  check("Other company sees none of our Hub", outApi === 0 || outApi === 403, String(outApi));

  // 4. money is hidden from field staff
  const fInv = await hubCall(field, async (db, P) => (await db.collection(`projects/${P}/invoices`).get()).size, PROJ);
  const oInv = await hubCall(office, async (db, P) => (await db.collection(`projects/${P}/invoices`).get()).size, PROJ);
  check("Field worker sees no invoices; office does", fInv.ok && fInv.v === 0 && oInv.ok && oInv.v > 0, `field ${JSON.stringify(fInv)} office ${JSON.stringify(oInv)}`);
  const fProj = await hubCall(field, async (db, P) => (await db.doc(`projects/${P}`).get()).data(), PROJ);
  check("Field worker's project record has no loan/budget fields", fProj.ok && fProj.v && !("loanNumber" in fProj.v) && !("budget" in fProj.v), fProj.ok ? Object.keys(fProj.v || {}).join(",").slice(0, 120) : fProj.err);

  // Project facts (0047): field gets facts, never factsMoney / notesArchive; office gets all three
  const fFox = await hubCall(field, async (db) => (await db.doc("projects/150-fox-farm").get()).data(), null);
  const oFox = await hubCall(office, async (db) => (await db.doc("projects/150-fox-farm").get()).data(), null);
  check("Field: Project facts yes, money facts and Older notes no; office gets all", fFox.ok && fFox.v && !!fFox.v.facts && !("factsMoney" in fFox.v) && !("notesArchive" in fFox.v) && oFox.ok && oFox.v && !!oFox.v.factsMoney && !!oFox.v.notesArchive,
    `field ${fFox.ok ? Object.keys(fFox.v || {}).join(",") : fFox.err} office ${oFox.ok ? Object.keys(oFox.v || {}).join(",") : oFox.err}`);
  const outFox = await outsider.evaluate(async () => { const r = await fetch("/api/hub/read?parent=projects"); const t = await r.text(); return /Robin Example|factsMoney|notesArchive/.test(t); });
  check("Other company: none of our Project facts", !outFox);

  // 5. field adds a punch item; others see it live
  const title = "Rehearsal: touch up trim at front door " + Date.now();
  const add = await hubCall(field, async (db, a) => { const r = await db.collection(`projects/${a.P}/punch`).add({ title: a.title, status: "todo", location: "Front door", createdAt: new Date().toISOString(), comments: [], assignees: [], attachments: [] }); return r.id; }, { P: PROJ, title });
  check("Field worker adds a punch item", add.ok, add.ok ? add.v : add.err);
  const tLive = Date.now(); let seen = false;
  while (Date.now() - tLive < 25000) { if (await office.getByText(title).count()) { seen = true; break; } await sleep(500); }
  check("Office sees it on screen without reloading", seen, ((Date.now() - tLive) / 1000).toFixed(1) + "s");
  await office.screenshot({ path: SHOTS + "hub-office-sees-field-item.png" });

  // 6. edits, both people changing different fields at once
  const pid = add.v;
  await Promise.all([
    hubCall(field, async (db, a) => db.doc(`projects/${a.P}/punch/${a.id}`).update({ status: "doing" }), { P: PROJ, id: pid }),
    hubCall(office, async (db, a) => db.doc(`projects/${a.P}/punch/${a.id}`).update({ priority: "high" }), { P: PROJ, id: pid }),
  ]);
  await sleep(2500);
  const both = JSON.parse(sql(`select data from hub_docs where path='projects/${PROJ}/punch/${pid}'`) || '{}');
  check("Two people editing different fields at once: both changes kept", both.status === "doing" && both.priority === "high", `status ${both.status}, priority ${both.priority}`);

  // 7. refused changes
  const fInvWrite = await hubCall(field, async (db, P) => (await db.collection(`projects/${P}/invoices`).add({ vendor: "Sneaky", amount: 1 })).id, PROJ);
  await sleep(1500);
  const toastTxt = await field.locator("#toast").innerText().catch(() => "");
  const landed = sql(`select count(*) from hub_docs where data->>'vendor'='Sneaky'`);
  check("Field worker can't add an invoice (not saved, clear message)", landed === "0" && /permission/i.test(toastTxt), `saved ${landed}, message "${toastTxt}"`);
  const fInvLocal = await hubCall(field, async (db, P) => (await db.collection(`projects/${P}/invoices`).get()).size, PROJ);
  check("…and it disappears from their screen again", fInvLocal.ok && fInvLocal.v === 0, JSON.stringify(fInvLocal));
  await hubCall(field, async (db, P) => db.doc(`projects/${P}`).update({ name: "hacked" }), PROJ); await sleep(1500);
  const nm = sql(`select data->>'name' from hub_docs where path='projects/${PROJ}'`);
  check("Field worker can't rename a project", nm !== "hacked", nm);
  const outWrite = await outsider.evaluate(async (P) => (await fetch("/api/hub/write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: `projects/${P}/punch/x1`, op: "set", data: { title: "x" } }) })).status, PROJ);
  check("Other company can't write into our Hub", outWrite >= 400, "status " + outWrite);
  const forged = (await field.context().request.post(BASE + "/api/hub/write", { headers: { origin: "https://evil.example" }, data: { path: `projects/${PROJ}/punch/x2`, op: "set", data: { title: "x" } } })).status();
  const noOrigin = (await field.context().request.post(BASE + "/api/hub/write", { headers: { origin: "" }, data: { path: `projects/${PROJ}/punch/x3`, op: "set", data: { title: "x" } } })).status();
  check("Save from another website is refused (even with a signed-in cookie)", forged === 403 && noOrigin === 403, `foreign ${forged}, none ${noOrigin}`);

  // 8. office adds money; field never sees it
  const oInvAdd = await hubCall(office, async (db, P) => (await db.collection(`projects/${P}/invoices`).add({ vendor: "Rehearsal Lumber", amount: 123.45, status: "unpaid" })).id, PROJ);
  check("Office adds an invoice", oInvAdd.ok, oInvAdd.err || "");
  await sleep(11000);
  const fInv2 = await hubCall(field, async (db, P) => (await db.collection(`projects/${P}/invoices`).get()).size, PROJ);
  check("Field worker still sees no invoices after the live update", fInv2.ok && fInv2.v === 0, JSON.stringify(fInv2));

  // 9. photo upload from the field, attached to the punch item, viewable by office
  const up = await field.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 48; const g = c.getContext("2d"); g.fillStyle = "#e8743b"; g.fillRect(0, 0, 64, 48);
    const blob = await new Promise((r) => c.toBlob(r, "image/png")); const f = new File([blob], "site-photo.png", { type: "image/png" });
    try { const assets = await window.claude.use("assets"); return { ok: true, v: await assets.upload(f) }; } catch (e) { return { ok: false, err: e.message }; }
  });
  check("Field worker uploads a photo", up.ok, up.ok ? up.v.id : up.err);
  if (up.ok) {
    await hubCall(field, async (db, a) => db.doc(`projects/${a.P}/punch/${a.id}`).update({ attachments: [{ id: a.f.id, name: "site-photo.png", contentType: "image/png" }] }), { P: PROJ, id: pid, f: up.v });
    const st = await office.evaluate(async (u) => { const r = await fetch(u); return r.status + " " + r.headers.get("content-type"); }, up.v.url);
    check("Office can open the field photo (re-encoded to JPEG, GPS stripped)", /^200 image\/jpeg/.test(st), st);
    const bad = await field.evaluate(async () => { try { const a = await window.claude.use("assets"); await a.upload(new File(["MZ"], "virus.exe", { type: "application/x-msdownload" })); return "accepted"; } catch (e) { return e.code || e.message; } });
    check("Unsafe file types are refused", bad !== "accepted", bad);
  }

  // 10. delete
  const del = await hubCall(field, async (db, a) => db.doc(`projects/${a.P}/punch/${a.id}`).delete(), { P: PROJ, id: pid });
  let gone = false; const tDel = Date.now();
  while (Date.now() - tDel < 25000) { if (!(await office.getByText(title).count())) { gone = true; break; } await sleep(500); }
  check("Field worker deletes the item; it disappears for office", del.ok && gone, ((Date.now() - tDel) / 1000).toFixed(1) + "s");

  // 11. history + Claude sync feed
  const hist = sql(`select string_agg(distinct coalesce(actor_name,'?'), ', ') || ' | ' || count(*) from hub_changes where path like 'projects/${PROJ}/punch/${pid}'`);
  check("History records who changed it", /Fiona Field/.test(hist) && /Oscar Office/.test(hist), hist);
  const TOKEN = process.env.REHEARSAL_SYNC_TOKEN;
  const H = { apikey: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH", "content-type": "application/json", "x-hub-sync-token": TOKEN };
  const feed = await (await fetch((process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321") + "/rest/v1/rpc/hub_sync_changes", { method: "POST", headers: H, body: JSON.stringify({ p_after: 0, p_limit: 500 }) })).json();
  check("Claude's sync can see the website changes", Array.isArray(feed) ? feed.length > 0 : JSON.stringify(feed).includes(pid), JSON.stringify(feed).slice(0, 140));
  const lock = await fetch((process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321") + "/rest/v1/rpc/hub_sync_docs", { method: "POST", headers: H, body: JSON.stringify({ p_docs: [] }) });
  check("Old nightly full copy is locked out after switch-over", !lock.ok, "status " + lock.status);

  // 12. click through every Hub tab as field and office, watch for crashes
  for (const [n, p] of [["field", field], ["office", office]]) {
    for (const tab of ["overview", "calendar", "schedule", "invoices", "estimates", "budget", "documents", "photos", "draws", "changes", "punch", "closeout"]) {
      await p.evaluate((t) => { location.hash = t; }, tab); await sleep(700);
    }
    await p.screenshot({ path: SHOTS + `hub-${n}-last-tab.png` });
  }
  check("Every Hub tab opens without a page crash (field and office)", !errs.some((e) => /page error/.test(e)), errs.filter((e) => /page error/.test(e)).slice(0, 3).join(" | "));

  console.log("\nCONSOLE/PAGE ERRORS:", errs.length ? "\n" + [...new Set(errs)].slice(0, 15).join("\n") : "none");
  const failed = results.filter((x) => !x.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  require("fs").writeFileSync((process.env.REHEARSAL_DIR || __dirname) + "/results.json", JSON.stringify({ results, errs: [...new Set(errs)] }, null, 1));
  await b.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("RUN ERROR", e); process.exit(1); });
