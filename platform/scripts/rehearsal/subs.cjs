// Subcontractors page (owner request 2026-12-09; src/hub/subs.ts, route /hub/subs, save /api/hub/subs,
// scripts/subs-import.mjs). MADE-UP data only (scripts/rehearsal/fake-subs.json). Checks: the import (written as "sync",
// no-op when unchanged, staff edits kept); staff see the page from the Hub's side menu; EAS Framing only under Our crew
// (even if a record says otherwise); call / email / map / website links; search, trade, project and "Show" filters;
// phone layout; editing saves with a version check (stale → 409), C3-looking values refused; field without the money
// switch can look but not change; guests (client, sub), another company and signed-out people get nothing (page + API).
const { chromium, BASE, SH, CO_ID, WEB_PROJ, sql, lit, sleep, suite, login, apiRead } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const path = require("path");
const { check, done } = suite("subs");
const ROOT = path.join(__dirname, "..", "..");
const FILE = path.join(__dirname, "fake-subs.json");
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const imp = (...a) => { try { return { ok: true, out: execFileSync("node", ["--no-warnings", "scripts/subs-import.mjs", ...a], { cwd: ROOT, env, stdio: "pipe" }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const row = (id) => { const t = sql(`select data from hub_docs where company_id = '${CO_ID}' and path = 'subs/${id}'`); return t ? JSON.parse(t) : null; };
const save = (p, body) => p.evaluate(async (b) => { const r = await fetch("/api/hub/subs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, body: (await r.text()).slice(0, 300) }; }, body);
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET;
// the client guest (setup.sh makes only the sub guests): made here if no other suite has, a client on the website project
async function ensureClient() {
  let id = sql(`select coalesce((select id::text from auth.users where email = 'client@rehearsal.test'), '')`);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "client@rehearsal.test", password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: "Carla Client" } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email, lang) values ('${id}', 'Carla Client', 'client@rehearsal.test', 'en') on conflict (id) do nothing`);
  const had = sql(`select count(*) from project_guests where project_id = '${WEB_PROJ}' and user_id = '${id}'`) !== "0";
  if (!had) sql(`insert into project_guests(project_id, user_id, company_id, role, invited_by) values ('${WEB_PROJ}', '${id}', '${CO_ID}', 'client', (select id from auth.users where email = 'owner@rehearsal.test'))`);
  return () => { if (!had) sql(`delete from project_guests where project_id = '${WEB_PROJ}' and user_id = '${id}' and portal_id is null`); };
}
const NAMES = /Alpha Drywall Rehearsal|Gamma Lumber Rehearsal|555-0101|EAS Framing Construction/;

(async () => {
  // ---- 0. clean start, then the import
  sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'subs'`);
  sql(`delete from hub_changes where company_id = '${CO_ID}' and path like 'subs/%'`);   // history from an earlier run
  const dropClient = await ensureClient();
  // everyone has picked a language, so nobody is sent to the language picker instead of the page under test
  sql(`update profiles set lang = 'en' where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test','sub@rehearsal.test','client@rehearsal.test','outsider@rehearsal.test')`);
  let r = imp(FILE);
  check("import: 6 made-up businesses written", r.ok && /created 6 /.test(r.out) && /SUBS IMPORT OK/.test(r.out), r.out.slice(-300));
  check("import: stored at subs/<id>, not money, written by the sync (two-way sync leaves it alone)",
    sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent = 'subs' and not money`) === "6"
    && sql(`select string_agg(distinct source, ',') from hub_changes where company_id = '${CO_ID}' and path like 'subs/%'`) === "sync");
  r = imp(FILE);
  check("import: re-run is a no-op", r.ok && /created 0 · updated 0 · unchanged 6/.test(r.out), r.out.slice(-200));
  check("import: refused without a valid sync key", (() => { try { execFileSync("node", ["--no-warnings", "scripts/subs-import.mjs", FILE], { cwd: ROOT, env: { ...env, HUB_SYNC_TOKEN: "wrong-" + "x".repeat(40) }, stdio: "pipe" }); return false; } catch (e) { return true; } })());
  // a record that claims EAS is a sub (written straight into the database): the page still shows it under Our crew
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', 'subs/eas-dup', 'subs', 'eas-dup',
       ${lit(JSON.stringify({ name: "EAS Framing (old card)", group: "sub", trade: "Framing", rev: 1 }))}::jsonb, false, 0)`);

  const b = await chromium.launch();
  const dialogs = [];
  try {
    // ---- 1. staff: the side menu leads to the page
    const o = await login(b, "owner");
    o.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    await o.goto(BASE + "/hub"); await o.waitForSelector("nav.side.ub-nav .ub-subs-link", { timeout: 20000 }).catch(() => {});
    check("Hub side menu has Company · Subcontractors", (await o.locator("nav.side .ub-subs-link").count()) === 1 && (await o.locator("nav.side .ub-grp-co").textContent().catch(() => "")) === "Company");
    await o.locator("nav.side .ub-subs-link").click();
    await o.waitForURL(/\/hub\/subs/, { timeout: 10000 }).catch(() => {});
    check("the link opens /hub/subs", new URL(o.url()).pathname === "/hub/subs", o.url());
    await o.waitForFunction(() => window.__SUBS, null, { timeout: 10000 }).catch(() => {});
    let s = await o.evaluate(() => window.__SUBS);
    check("staff see every card (6 imported + 1 old EAS card)", s && s.all === 7 && s.shown === 7, JSON.stringify(s));
    check("EAS Framing only under Our crew (also the card that says 'sub')", s && JSON.stringify(s.crew.sort()) === '["eas-dup","eas-framing"]'
      && (await o.locator('#sec-crew + .grid article[data-id="eas-framing"]').count()) === 1 && (await o.locator('#sec-sub + .grid article[data-id^="eas"]').count()) === 0
      && (await o.locator("#sec-crew").textContent()) === "Our crew · 2", JSON.stringify(s && s.crew));
    const sections = await o.locator("h2.sec").allTextContents();
    check("sections in order: Subcontractors, Suppliers, Design, Towns, Our crew", JSON.stringify(sections) === JSON.stringify(["Subcontractors · 2", "Suppliers & services · 1", "Design & engineering · 1", "Towns & utilities · 1", "Our crew · 2"]), JSON.stringify(sections));
    const card = o.locator('article[data-id="alpha-drywall"]');
    const hrefs = await card.locator(".cls a, .acts a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    check("number and email shown and clickable; map / website buttons", JSON.stringify(hrefs) === JSON.stringify(["tel:9705550101", "mailto:office@alpha-drywall.example",
      "https://www.google.com/maps/search/?api=1&query=1%20Test%20Street%2C%20Montrose%2C%20CO%2081401", "https://alpha-drywall.example"]), JSON.stringify(hrefs));
    const visText = await card.locator(".cls").innerText();
    check("the number and email are visible as text (owner 12/09: on a computer)", /office@alpha-drywall\.example/.test(visText) && /\d{3}.*\d{4}/.test(visText), visText);
    await o.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await card.locator(".cls button.cp").first().click();
    const copied = await o.evaluate(() => navigator.clipboard.readText().catch(() => ""));
    check("Copy puts the number on the clipboard", /9705550101|970.?555.?0101/.test(copied.replace(/\D/g, "")) || /555/.test(copied), copied);
    const beta = await o.locator('article[data-id="beta-tile"] .acts a').evaluateAll((a) => a.map((x) => [x.getAttribute("href"), x.getAttribute("aria-disabled")]));
    check("missing details: buttons greyed out, no link", JSON.stringify(beta) === JSON.stringify([[null, "true"], [null, "true"]]), JSON.stringify(beta));
    check("missing email shown greyed as \"Email\"", await o.locator('article[data-id="beta-tile"] .cl.none').count() >= 1);
    await card.locator("summary").click();
    const det = await card.locator(".dl").innerText();
    check("details show where each value came from, contact, projects", /From: Invoice 101, 10\/01\/26/.test(det) && /Ana Alpha · Owner/.test(det) && /103 Granite Ridge|103-granite-ridge/.test(det), det.slice(0, 300));
    await o.locator('article[data-id="beta-tile"] summary').click();
    const need = await o.locator('article[data-id="beta-tile"] .chip.need').allTextContents();
    check("Needs input listed for what is missing (email, address, website)", /Needs input/i.test(await o.locator('article[data-id="beta-tile"] .dl').innerText()) && need.length === 3, JSON.stringify(need));

    // ---- 2. search and filters
    const shown = () => o.evaluate(() => window.__SUBS.ids.slice().sort());
    await o.fill("#q", "zebra"); await sleep(200);
    check("search finds notes", JSON.stringify(await shown()) === '["alpha-drywall"]');
    await o.fill("#q", "gamma yard"); await sleep(200);
    check("search finds other names", JSON.stringify(await shown()) === '["gamma-lumber"]');
    await o.fill("#q", "5550102"); await sleep(200);
    check("search by phone digits", JSON.stringify(await shown()) === '["beta-tile"]');
    await o.fill("#q", "ana"); await sleep(200);
    check("search by contact person", JSON.stringify(await shown()) === '["alpha-drywall"]');
    await o.fill("#q", ""); await o.selectOption("#trade", "Tile"); await sleep(200);
    check("trade filter", JSON.stringify(await shown()) === '["beta-tile"]' && /trade=Tile/.test(o.url()));
    await o.selectOption("#trade", ""); await o.selectOption("#proj", "225-test-ave"); await sleep(200);
    check("project filter", JSON.stringify(await shown()) === '["beta-tile","gamma-lumber"]', JSON.stringify(await shown()));
    await o.selectOption("#proj", ""); await o.locator('#shows button[data-show="crew"]').click(); await sleep(200);
    check("Show: Our crew", JSON.stringify(await shown()) === '["eas-dup","eas-framing"]');
    await o.goto(BASE + "/hub/subs?show=supplier"); await o.waitForFunction(() => window.__SUBS, null, { timeout: 8000 }).catch(() => {});
    check("filters from a link (?show=)", JSON.stringify(await shown()) === '["gamma-lumber"]');
    await o.goto(BASE + "/hub/subs"); await o.waitForFunction(() => window.__SUBS, null, { timeout: 8000 }).catch(() => {});

    // ---- 3. editing (owner): saves through the hub write, version-checked
    await o.locator('article[data-id="beta-tile"] button[data-edit]').click();
    await o.fill('#form input[name="trade"]', "Tile & stone");
    await o.locator('#form fieldset[data-kind="emails"] input[data-k="address"]').first().fill("hello@beta-tile.example");
    await o.locator('#form fieldset[data-kind="emails"] input[data-k="source"]').first().fill("Phone call 12/09/26 (made up)");
    await o.click("#f-save"); await sleep(1200);
    let st = row("beta-tile");
    check("edit saves: trade and email stored, rev up, marked as a staff edit", st && st.trade === "Tile & stone" && st.emails[0].address === "hello@beta-tile.example" && st.rev === 2 && st.origin === "staff" && st.updatedBy, JSON.stringify(st).slice(0, 300));
    check("edit shows at once without a reload", /Tile & stone/.test(await o.locator('article[data-id="beta-tile"]').innerText()));
    check("saved through the Hub write (history keeps the old version)", sql(`select count(*) from hub_changes where company_id = '${CO_ID}' and path = 'subs/beta-tile' and source <> 'sync'`) === "1");
    let x = await save(o, { id: "beta-tile", base: 1, data: { ...st, trade: "stale" } });
    check("stale version refused (409), nothing overwritten", x.status === 409 && row("beta-tile").trade === "Tile & stone", JSON.stringify(x));
    x = await save(o, { id: "beta-tile", base: 2, data: { ...st, notes: "EIN 84-1234567" } });
    check("tax ID refused (400)", x.status === 400 && !/84-1234567/.test(JSON.stringify(row("beta-tile"))), JSON.stringify(x));
    x = await save(o, { id: "beta-tile", base: 2, data: { ...st, notes: "routing 102000021 account number 5555" } });
    check("bank numbers refused (400)", x.status === 400, JSON.stringify(x));
    x = await save(o, { id: "beta-tile", base: 2, data: { ...st, website: { url: "javascript:alert(1)", source: "x" } } });
    check("script website refused (400)", x.status === 400, JSON.stringify(x));
    x = await save(o, { id: null, base: null, data: { name: "EAS Framing Construction LLC", group: "sub" } });
    check("EAS can't be added as a sub (400)", x.status === 400, JSON.stringify(x));
    x = await save(o, { id: null, base: null, data: { name: "Alpha Drywall Rehearsal LLC", group: "sub", trade: "Drywall" } });
    const newId = (/^\{"id":"([a-z0-9-]+)"/.exec(x.body) || [])[1] || null;
    check("add: a second business with the same name gets its own id", x.status === 200 && newId === "alpha-drywall-rehearsal-llc" && row(newId), JSON.stringify(x));
    x = await save(o, { id: newId, base: 1, op: "delete" });
    check("remove (version-checked)", x.status === 200 && !row(newId), JSON.stringify(x));
    x = await o.evaluate(async () => (await fetch("/api/hub/subs", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status);
    check("an empty save is a bad request (400, not 500)", x === 400, x);
    x = await o.request.post(BASE + "/api/hub/subs", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: { id: null, base: null, data: { name: "Cross Site Co" } } });
    check("a save from another site is refused (403)", x.status() === 403 && !row("cross-site-co"), x.status());
    r = imp(FILE);
    check("re-import keeps the staff edit", /kept \(edited on the website, not overwritten\): subs\/beta-tile/.test(r.out) && row("beta-tile").trade === "Tile & stone", r.out.slice(-300));
    check("no hostile dialogs, no page errors (owner)", dialogs.length === 0 && o.errs.length === 0, o.errs.join(" | "));

    // ---- 4. phone layout
    const ph = await login(b, "office", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ph.goto(BASE + "/hub/subs"); await ph.waitForFunction(() => window.__SUBS, null, { timeout: 10000 }).catch(() => {});
    const lay = await ph.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cols: getComputedStyle(document.querySelector(".grid")).gridTemplateColumns.split(" ").length,
      bg: getComputedStyle(document.querySelector(".card")).backgroundColor, tap: Math.min(...[...document.querySelectorAll(".act")].map((a) => a.getBoundingClientRect().height)) }));
    check("phone: one column, no sideways scroll, dark 95% boxes, big tap targets", lay.over <= 0 && lay.cols === 1 && /rgba\(20, 19, 21, 0\.95\)/.test(lay.bg) && lay.tap >= 44, JSON.stringify(lay));
    check("office can edit (Add + Edit buttons)", (await ph.locator("#add").count()) === 1 && (await ph.locator("button[data-edit]").count()) === 7);
    await ph.screenshot({ path: SH + "subs-phone.png", fullPage: false });
    await o.screenshot({ path: SH + "subs-desktop.png", fullPage: true });

    // ---- 5. field without the money switch: can look, can't change
    sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field@rehearsal.test')`);
    const f = await login(b, "field");
    let res = await f.request.get(BASE + "/hub/subs");
    let body = await res.text();
    check("field staff see the page", res.status() === 200 && /Alpha Drywall Rehearsal/.test(body));
    check("field without the switch: no Add / Edit", !/id="add"/.test(body) && (await (async () => { await f.goto(BASE + "/hub/subs"); await sleep(800); return f.locator("button[data-edit]").count(); })()) === 0);
    x = await save(f, { id: "alpha-drywall", base: 1, data: { ...row("alpha-drywall"), trade: "hacked" } });
    check("field without the switch: the save is refused (403), nothing changed", x.status === 403 && row("alpha-drywall").trade === "Drywall", JSON.stringify(x));

    // ---- 6. guests, another company, signed out: nothing (page + API)
    for (const who of ["client", "sub"]) {
      const g = await login(b, who);
      res = await g.request.get(BASE + "/hub/subs"); body = await res.text();
      check(`${who} guest: page refused with nothing in it`, res.status() === 404 && !NAMES.test(body), res.status());
      const gr = await apiRead(g, "subs");
      check(`${who} guest: the read API gives no subs`, !gr.rows || gr.rows.length === 0, gr.body);
      x = await save(g, { id: null, base: null, data: { name: "Guest Co", group: "sub" } });
      check(`${who} guest: can't add one`, x.status >= 400 && !row("guest-co"), JSON.stringify(x));
      await g.goto(BASE + "/hub"); await sleep(2500);
      check(`${who} guest: no Subcontractors link in their portal`, (await g.locator(".ub-subs-link").count()) === 0 && !/hub\/subs/.test(await g.content()));
    }
    const out = await login(b, "outsider");
    res = await out.request.get(BASE + "/hub/subs"); body = await res.text();
    check("other company: never this company's list", !NAMES.test(body), res.status());
    x = await save(out, { id: "alpha-drywall", base: 1, op: "delete" });
    check("other company: can't delete ours", row("alpha-drywall") !== null, JSON.stringify(x));
    const anon = await b.newContext(); const a0 = await anon.newPage();
    await a0.goto(BASE + "/hub/subs");
    check("signed out: sent to sign in", /\/login/.test(a0.url()) && !NAMES.test(await a0.content()), a0.url());
    // signed out, the API call is sent to /login (fetch follows the redirect) or refused outright
    const ar = await a0.evaluate(async () => { const r = await fetch("/api/hub/subs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: null, base: null, data: { name: "Anon" } }) }); return { status: r.status, url: r.url }; });
    check("signed out: save refused (sent to sign in)", (ar.status >= 400 || /\/login/.test(ar.url)) && !row("anon"), JSON.stringify(ar));
  } catch (e) {
    check("suite ran to the end", false, e.stack);
  } finally {
    await b.close();
    sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'subs'`);
    sql(`delete from hub_changes where company_id = '${CO_ID}' and path like 'subs/%'`);
    dropClient();
  }
  done();
})();
