// Leads page (owner OK 2026-12-14, docs/plans/leads.md; src/hub/leads.ts, route /hub/leads, save /api/hub/leads,
// scripts/leads-import.mjs, 0055 managers only). MADE-UP data only (scripts/rehearsal/fake-leads.json and
// fake-email-leads.json). Checks: the import (dry run writes nothing; written as "sync"; duplicates flagged both ways;
// re-run is a no-op; staff edits kept); owner / office reach the page from the side menu; list, search, filters, chips
// and the address bar; the lead card (architect and the firm's other leads, duplicates, add a note, change stage);
// the board (drag to another stage, "Are you sure?" on Won); add and edit through the form; contacts; Inbox placeholder;
// saves are version-checked (stale → 409), C3 refused (400), other sites refused (403); phone layout; field staff
// (with and without the money switch), guests, another company and signed-out people get nothing (page + API).
require("./media-guard.cjs");
const { chromium, BASE, SH, CO_ID, WEB_PROJ, sql, lit, sleep, suite, login, apiRead } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const path = require("path");
const { check, done } = suite("leads");
const ROOT = path.join(__dirname, "..", "..");
const FILE = path.join(__dirname, "fake-leads.json"), EMAIL = path.join(__dirname, "fake-email-leads.json");
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const imp = (...a) => { try { return { ok: true, out: execFileSync("node", ["--no-warnings", "scripts/leads-import.mjs", FILE, "--email", EMAIL, ...a], { cwd: ROOT, env, stdio: "pipe" }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const COLLS = "('leads','lead_contacts','lead_campaigns','lead_optouts','lead_inbox')";
const wipe = () => { sql(`delete from hub_docs where company_id = '${CO_ID}' and parent in ${COLLS}`); sql(`delete from hub_changes where company_id = '${CO_ID}' and split_part(path, '/', 1) in ${COLLS}`); };
const lead = (id, coll = "leads") => { const t = sql(`select data from hub_docs where company_id = '${CO_ID}' and path = ${lit(`${coll}/${id}`)}`); return t ? JSON.parse(t) : null; };
const ver = (id, coll = "leads") => Number(sql(`select version from hub_docs where company_id = '${CO_ID}' and path = ${lit(`${coll}/${id}`)}`));
const post = (p, body, raw) => p.evaluate(async ([b, raw]) => { const r = await fetch("/api/hub/leads", { method: "POST", headers: { "content-type": "application/json" }, body: raw ? b : JSON.stringify(b) }); return { status: r.status, body: (await r.text()).slice(0, 300) }; }, [body, !!raw]);
const NAMES = /Juniper Rehearsal|Example Owner|Zeta Dev|Rehearsal library|5550177|sam@sample/;
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET;
// the client guest (setup.sh makes only the sub guests), as in subs.cjs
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
const ready = (p) => p.waitForFunction(() => window.__LEADS, null, { timeout: 15000 }).catch(() => {});
const shown = (p) => p.evaluate(() => window.__LEADS.ids.slice().sort());
async function drag(p, id, stage) {
  // as a person does: pick the card up, hold it at the board's edge until the column scrolls into view, drop it there
  await p.evaluate(() => { document.getElementById("board").scrollLeft = 0; });
  await p.locator(`.bcard[data-id="${id}"]`).scrollIntoViewIfNeeded();
  const from = await p.locator(`.bcard[data-id="${id}"]`).boundingBox();
  if (!from) return false;
  const W = p.viewportSize().width, y = from.y + from.height / 2;
  await p.mouse.move(from.x + from.width / 2, y); await p.mouse.down();
  await p.mouse.move(from.x + from.width / 2 + 20, y + 10, { steps: 4 });
  const visible = async () => { const t = await p.locator(`.col[data-stage="${stage}"] .drop`).boundingBox(); return t && t.x > 60 && t.x + t.width < W - 60 ? t : null; };
  let to = await visible();
  for (let i = 0; !to && i < 200; i++) { await p.mouse.move(W - 20 - (i % 2), y); await sleep(15); to = await visible(); }
  if (!to) { await p.mouse.up(); return false; }
  await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 }); await sleep(100);
  await p.mouse.up(); await sleep(1500);
  return true;
}

(async () => {
  // ---- 0. clean start, then the import
  wipe();
  const dropClient = await ensureClient();
  sql(`update profiles set lang = 'en' where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test','field2@rehearsal.test','sub@rehearsal.test','client@rehearsal.test','outsider@rehearsal.test')`);
  let r = imp();
  check("import dry run: shows what it would do, writes nothing", r.ok && /would create 7 /.test(r.out) && /possible duplicate, for a person to merge: n3 and n4/.test(r.out)
    && sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent in ${COLLS}`) === "0", r.out.slice(-400));
  r = imp("--apply");
  check("import: 5 made-up leads and 2 contacts written", r.ok && /created 7 /.test(r.out) && /LEADS IMPORT OK/.test(r.out)
    && sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent = 'leads'`) === "5" && sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent = 'lead_contacts'`) === "2", r.out.slice(-300));
  check("import: not money, written by the sync (the two-way sync leaves leads alone)",
    sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and parent in ${COLLS} and money`) === "0"
    && sql(`select string_agg(distinct source, ',') from hub_changes where company_id = '${CO_ID}' and split_part(path, '/', 1) in ${COLLS}`) === "sync");
  const n3 = lead("n3"), n4 = lead("n4");
  check("import: duplicates flagged on both, architect linked, score boxes, notes as dated lines", n3 && n4 && n3.dupes.join() === "n4" && n4.dupes.join() === "n3"
    && n3.architectId === "n1" && n4.architectId === "n1" && n3.ownsLot && n3.budgetFits && n3.startsSoon && n3.hasArchitect
    && JSON.stringify(n3.timeline.map((l) => l.date)) === '["2026-10-26","2026-10-26","2026-11-05"]' && n3.origin === "import" && n3.notion.leadId === 3, JSON.stringify(n3).slice(0, 400));
  check("import: the email lead and the contact note", lead("e1") && lead("e1").type === "remodel" && lead("e1").stage === "meeting"
    && /Offered to send plans/.test(JSON.stringify(lead("n1", "lead_contacts").timeline)));
  r = imp("--apply");
  check("import: re-run is a no-op", r.ok && /created 0 · updated 0 · unchanged 7/.test(r.out), r.out.slice(-200));
  check("import: refused without a valid sync key", (() => { try { execFileSync("node", ["--no-warnings", "scripts/leads-import.mjs", FILE, "--email", EMAIL, "--apply"], { cwd: ROOT, env: { ...env, HUB_SYNC_TOKEN: "wrong-" + "x".repeat(40) }, stdio: "pipe" }); return false; } catch (e) { return true; } })());

  const b = await chromium.launch();
  const dialogs = [];
  let answer = false;
  try {
    // ---- 1. the side menu leads to the page
    const o = await login(b, "owner", { stayInHub: true });
    o.on("dialog", (d) => { dialogs.push(d.type() + ": " + d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
    if (!/\/hub/.test(o.url())) await o.goto(BASE + "/hub");
    await o.waitForSelector("#ub-nav-leads", { timeout: 20000 }).catch(() => {});
    check("Hub side menu has Leads", (await o.locator("#ub-nav-leads").count()) === 1);
    await o.locator("#ub-nav-leads").click().catch(() => {});
    await o.waitForURL(/\/hub\/leads/, { timeout: 15000 }).catch(() => {});
    check("the link opens /hub/leads", new URL(o.url()).pathname === "/hub/leads", o.url());
    await ready(o);
    let s = await o.evaluate(() => window.__LEADS);
    check("list: every open lead (5), 2 contacts", s && s.view === "list" && s.all === 5 && s.shown === 5 && s.contacts === 2, JSON.stringify(s));
    check("list: sorted by next date (past first), past date marked", JSON.stringify(s.ids.slice(0, 2)) === '["n3","n6"]' && /past/i.test(await o.locator('.lrow[data-id="n3"] .past').innerText().catch(() => "")), JSON.stringify(s.ids));
    const rowText = await o.locator('.lrow[data-id="n3"]').innerText();
    check("row: stage, score 10, town, next step, owner, how we heard, possible duplicate", /New/.test(rowText) && /10/.test(rowText) && /Mountain Village/.test(rowText)
      && /Call the architect/.test(rowText) && /Andy/.test(rowText) && /DRB/.test(rowText) && (await o.locator('.lrow[data-id="n3"] .chip.dup').count()) === 1, rowText);
    check("one menu, no stray back pill, no page errors", (await o.locator("#ubm").count()) === 1 && (await o.locator("#ub-hub").count()) === 0 && o.errs.length === 0, o.errs.join(" | "));

    // ---- 2. search, filters, chips, the address bar
    const q = async (v) => { await o.fill("#q", v); await sleep(200); return shown(o); };
    check("search by architect firm", JSON.stringify(await q("juniper")) === '["n3","n4"]');
    check("search by phone digits", JSON.stringify(await q("5550177")) === '["n5"]');
    check("search by a person on the lead (email)", JSON.stringify(await q("sam@sample")) === '["e1"]');
    check("search in the timeline", JSON.stringify(await q("final review")) === '["n3"]');
    await q("");
    await o.selectOption("#f-town", "Telluride"); await sleep(150);
    check("town filter (and in the address bar)", JSON.stringify(await shown(o)) === '["e1","n5"]' && /town=Telluride/.test(o.url()), JSON.stringify(await shown(o)));
    await o.selectOption("#f-town", ""); await o.selectOption("#f-type", "developer"); await sleep(150);
    check("type filter", JSON.stringify(await shown(o)) === '["n5"]');
    await o.selectOption("#f-type", ""); await o.selectOption("#f-firm", "n1"); await sleep(150);
    check("architect firm filter", JSON.stringify(await shown(o)) === '["n3","n4"]');
    await o.selectOption("#f-firm", ""); await o.selectOption("#f-source", "bid"); await sleep(150);
    check("how-we-heard filter", JSON.stringify(await shown(o)) === '["n6"]');
    await o.selectOption("#f-source", ""); await o.selectOption("#f-owner", "Ricky"); await sleep(150);
    check("follow-up owner filter", JSON.stringify(await shown(o)) === '["n4","n5"]');
    await o.selectOption("#f-owner", ""); await o.locator('#chips button[data-chip="hi"]').click(); await sleep(150);
    check("chip: score 7+", JSON.stringify(await shown(o)) === '["n3"]');
    await o.locator('#chips button[data-chip="hi"]').click(); await o.locator('#chips button[data-chip="past"]').click(); await sleep(150);
    check("chip: next date passed", JSON.stringify(await shown(o)) === '["n3"]');
    await o.locator('#chips button[data-chip="past"]').click(); await o.locator('#chips button[data-chip="arch"]').click(); await sleep(150);
    check("chip: has an architect", JSON.stringify(await shown(o)) === '["n3","n4"]');
    await o.goto(BASE + "/hub/leads?stage=nurture"); await ready(o);
    check("filters from a link (?stage=nurture)", JSON.stringify(await shown(o)) === '["n5"]' && (await o.locator("#f-stage").inputValue()) === "nurture");

    // ---- 3. the lead card: deep link, architect and the firm's other leads, a note, a stage change
    await o.goto(BASE + "/hub/leads?lead=n3"); await ready(o); await sleep(500);
    check("a link with ?lead= opens the card", await o.locator("#card[open]").count() === 1 && (await o.locator("#card-h").innerText()) === "Example Owner: Lot 901-X");
    const cardText = await o.locator("#card").innerText();
    check("card: score parts, next step, lot with a map link, evidence, people with call / email links", /Call the architect/.test(cardText) && /Lot 901-X, 12 Test Lane/.test(cardText)
      && (await o.locator('#card a[href^="https://www.google.com/maps/search/"]').count()) === 1 && (await o.locator('#card a[href="https://records.example/901"]').count()) === 1
      && (await o.locator('#card a[href="tel:970-555-0111"], #card a[href="tel:9705550111"]').count()) >= 1 && (await o.locator('#card a[href="mailto:studio@juniper-arch.example"]').count()) >= 1, cardText.slice(0, 400));
    check("card: possible duplicate named", /Second Owner: 12 Test Lane/.test(await o.locator("#card .chip.dup").innerText().catch(() => "")));
    check("card: architect section with the firm's other lead", /Juniper Rehearsal Architects/.test(cardText) && /1/.test(await o.locator("#firm-others").innerText().catch(() => "")) && (await o.locator('#card [data-open="n4"]').count()) === 1);
    await o.fill("#note-text", "Called the architect, plans in January (made up)"); await o.fill("#note-date", "2026-12-10");
    await o.click("#note-add"); await sleep(1500);
    let st = lead("n3");
    const nl = st && st.timeline[st.timeline.length - 1];
    check("add a note: dated line stored with the author, marked as a staff edit", nl && nl.text === "Called the architect, plans in January (made up)" && nl.date === "2026-12-10" && nl.kind === "note" && nl.by && st.origin === "staff", JSON.stringify(nl));
    check("the note shows at once, newest first by date", /Called the architect/.test(await o.locator("#timeline li").first().innerText().catch(() => "")));
    check("saved through the Hub write (history kept), not the sync", sql(`select count(*) from hub_changes where company_id = '${CO_ID}' and path = 'leads/n3' and source <> 'sync'`) === "1");
    await o.selectOption("#card-stage", "meeting"); await o.click("#card-move"); await sleep(1500);
    st = lead("n3");
    check("change stage from the card: stored, with a dated stage line", st.stage === "meeting" && st.timeline[st.timeline.length - 1].kind === "stage" && st.timeline[st.timeline.length - 1].text === "new → meeting" && !st.closedAt, JSON.stringify(st.timeline.slice(-1)));
    check("the card shows the stage line in words", /New → Meeting/.test(await o.locator("#timeline").innerText()));
    await o.locator('#card [data-open="n4"]').click(); await sleep(500);
    check("the firm's other lead opens from the card", (await o.locator("#card-h").innerText()) === "Second Owner: 12 Test Lane");
    await o.click("#card-close"); await sleep(400);
    check("closing the card takes ?lead= off the address", (await o.locator("#card[open]").count()) === 0 && !/lead=/.test(o.url()), o.url());

    // ---- 4. board: drag between stages; "Are you sure?" on Won
    await o.goto(BASE + "/hub/leads?view=board"); await ready(o);
    const cols = await o.locator("#board .col").evaluateAll((c) => c.map((x) => x.getAttribute("data-stage")));
    check("board: open stages, then Won / Lost / Not a fit", cols.join() === "new,qualified,contacted,meeting,proposal,nurture,won,lost,notfit", cols.join());
    await drag(o, "n6", "contacted");
    check("drag a card to Contacted: stored, no question asked", lead("n6").stage === "contacted" && dialogs.length === 0 && (await o.locator('.col[data-stage="contacted"] .bcard[data-id="n6"]').count()) === 1, lead("n6").stage + " " + dialogs.join(" | "));
    answer = false; const reached = await drag(o, "n6", "won");
    check("drag to Won asks first; No keeps the stage", dialogs.length === 1 && /^confirm:/.test(dialogs[0]) && lead("n6").stage === "contacted", `reached Won: ${reached}; ` + dialogs.join(" | "));
    answer = true; await drag(o, "n6", "won"); answer = false;
    st = lead("n6");
    check("Yes: Won stored with the closing date (2-year rule counts from it)", st.stage === "won" && /^\d{4}-\d{2}-\d{2}$/.test(st.closedAt) && dialogs.length === 2, JSON.stringify({ stage: st.stage, closedAt: st.closedAt }));
    check("no page errors on the board", o.errs.length === 0, o.errs.join(" | "));
    await o.screenshot({ path: SH + "leads-board-desktop.png", fullPage: false });

    // ---- 5. edit and add through the form
    await o.goto(BASE + "/hub/leads?lead=n5"); await ready(o); await sleep(400);
    await o.click("#card-edit"); await sleep(300);
    await o.fill('#form textarea[name="nextStep"]', "Send a letter (made up)");
    await o.click("#f-save"); await sleep(1500);
    st = lead("n5");
    check("edit: saved, marked as a staff edit, timeline kept", st.nextStep === "Send a letter (made up)" && st.origin === "staff" && st.timeline.length === 1 && st.dupes.length === 0, JSON.stringify(st).slice(0, 300));
    check("edit shows at once in the card", /Send a letter/.test(await o.locator("#card").innerText()));
    await o.click("#card-close"); await sleep(300);
    await o.click("#add"); await sleep(300);
    await o.fill('#form input[name="title"]', "Walk-in lead (made up)"); await o.fill('#form input[name="town"]', "Telluride");
    await o.click("#f-save"); await sleep(1500);
    const newId = sql(`select coalesce(string_agg(doc_id, ','), '') from hub_docs where company_id = '${CO_ID}' and parent = 'leads' and data->>'title' = 'Walk-in lead (made up)'`);
    const nw = newId && lead(newId);
    check("+ New lead: stored with a new id (no name in it), stage New, 'Added in the Hub'", /^l-[a-z0-9]+-[a-z0-9]{6}$/.test(newId) && nw.stage === "new" && nw.timeline[0].text === "Added in the Hub" && nw.origin === "staff", newId);
    r = imp("--apply");
    check("re-import keeps every staff edit (n3, n5, n6)", ["n3", "n5", "n6"].every((x) => r.out.includes(`kept (edited on the website, not overwritten): leads/${x}`))
      && lead("n5").nextStep === "Send a letter (made up)" && lead("n3").stage === "meeting", r.out.slice(-400));

    // ---- 6. the save API: version check, C3, other sites, bad input, delete
    let x = await post(o, { coll: "leads", id: "n5", v: ver("n5") - 1, op: "save", data: { ...lead("n5"), nextStep: "stale" } });
    check("stale version refused (409), nothing overwritten", x.status === 409 && lead("n5").nextStep === "Send a letter (made up)", JSON.stringify(x));
    x = await post(o, { coll: "leads", id: "n5", v: ver("n5"), op: "save", data: { ...lead("n5"), contactRoute: "SSN 123-45-6789" } });
    check("SSN refused (400)", x.status === 400 && !/123-45-6789/.test(JSON.stringify(lead("n5"))), JSON.stringify(x));
    x = await post(o, { coll: "leads", id: "n5", v: ver("n5"), op: "note", note: { text: "Their EIN is 84-1234567", date: "2026-12-10" } });
    check("tax ID in a note refused (400)", x.status === 400 && !/84-1234567/.test(JSON.stringify(lead("n5"))), JSON.stringify(x));
    x = await post(o, { coll: "contacts", id: "n1", v: ver("n1", "lead_contacts"), op: "save", data: { ...lead("n1", "lead_contacts"), notes: "routing 102000021 account 12345678" } });
    check("bank numbers on a contact refused (400)", x.status === 400, JSON.stringify(x));
    x = await post(o, { coll: "leads", id: "n5", v: ver("n5"), op: "save", data: { ...lead("n5"), evidence: [{ url: "javascript:alert(1)", label: "x" }] } });
    check("script link refused (400)", x.status === 400, JSON.stringify(x));
    x = await post(o, "{}", true);
    check("an empty save is a bad request (400, not 500)", x.status === 400, JSON.stringify(x));
    x = await post(o, { coll: "leads", id: "../ops/x", v: 0, op: "save", data: { title: "x" } });
    check("a path in the id is refused (400)", x.status === 400, JSON.stringify(x));
    x = await o.request.post(BASE + "/api/hub/leads", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: { coll: "leads", id: null, v: null, op: "save", data: { title: "Cross Site Lead" } } });
    check("a save from another site is refused (403)", x.status() === 403 && sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and data->>'title' = 'Cross Site Lead'`) === "0", x.status());
    x = await post(o, { coll: "leads", id: newId, v: ver(newId), op: "delete" });
    check("remove (version-checked)", x.status === 200 && !lead(newId), JSON.stringify(x));
    check("no hostile dialogs, no page errors (owner)", dialogs.every((d) => /^confirm:/.test(d)) && o.errs.length === 0, o.errs.join(" | "));

    // ---- 7. contacts and the Inbox placeholder
    await o.goto(BASE + "/hub/leads"); await ready(o);
    await o.click("#tab-contacts"); await sleep(300);
    s = await o.evaluate(() => window.__LEADS);
    check("Contacts tab: both contacts, the architect with its 2 leads", s.view === "contacts" && s.shown === 2 && /2/.test(await o.locator('article[data-cid="n1"] .part .sec').innerText()) && /contacts/.test(o.url()), JSON.stringify(s));
    await o.locator('button[data-edit-contact="n2"]').click(); await sleep(300);
    await o.locator('#form fieldset[data-kind="phones"] input[data-k="number"]').first().fill("970-555-0122");
    await o.locator('#form fieldset[data-kind="phones"] input[data-k="source"]').first().fill("Their card (made up)");
    await o.click("#f-save"); await sleep(1500);
    st = lead("n2", "lead_contacts");
    check("edit a contact: phone stored with its source", st && st.phones[0] && st.phones[0].number === "970-555-0122" && st.phones[0].source === "Their card (made up)" && st.origin === "staff", JSON.stringify(st && st.phones));
    await o.click("#tab-inbox"); await sleep(300);
    check("Inbox tab: 'coming in the next step', no add button", await o.locator("#inbox").isVisible() && !(await o.locator("#add").isVisible()));
    await o.click("#tab-list"); await sleep(300);
    await o.screenshot({ path: SH + "leads-desktop.png", fullPage: true });

    // ---- 8. phone (office): one column, no sideways scroll, big tap targets; a row opens the card full screen
    const ph = await login(b, "office", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await ph.goto(BASE + "/hub/leads"); await ready(ph);
    const lay = await ph.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cols: getComputedStyle(document.querySelector(".list")).gridTemplateColumns.split(" ").length,
      bg: getComputedStyle(document.querySelector(".lrow")).backgroundColor, tap: Math.min(...[...document.querySelectorAll("#add, #tabs button, .lrow")].map((a) => a.getBoundingClientRect().height)) }));
    check("phone: one column, no sideways scroll, dark boxes, tap targets ≥ 44 px", lay.over <= 0 && lay.cols === 1 && /0\.95\)|rgb\(/.test(lay.bg) && lay.tap >= 44, JSON.stringify(lay));
    check("office has Add and the full page", (await ph.locator("#add").count()) === 1 && (await ph.evaluate(() => window.__LEADS.shown)) >= 4);
    await ph.screenshot({ path: SH + "leads-phone.png", fullPage: false });
    await ph.locator('.lrow[data-id="n3"]').tap(); await sleep(700);
    const cw = await ph.evaluate(() => { const r = document.getElementById("card").getBoundingClientRect(); return { open: document.getElementById("card").open, w: Math.round(r.width) }; });
    check("phone: a tap opens the card full width", cw.open && cw.w >= 380, JSON.stringify(cw));
    await ph.screenshot({ path: SH + "leads-phone-card.png", fullPage: false });
    await ph.goto(BASE + "/hub/leads?view=board"); await ready(ph);
    const bo = await ph.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, scroll: document.getElementById("board").scrollWidth > document.getElementById("board").clientWidth }));
    check("phone: the board scrolls sideways inside itself, the page doesn't", bo.over <= 0 && bo.scroll, JSON.stringify(bo));
    check("no page errors (office phone)", ph.errs.length === 0, ph.errs.join(" | "));

    // ---- 9. field staff (with and without the money switch): nothing
    sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field@rehearsal.test')`);
    for (const who of ["field", "field2"]) {
      const f = await login(b, who);
      const res = await f.request.get(BASE + "/hub/leads"); const body = await res.text();
      check(`${who}: page refused (404) with nothing in it`, res.status() === 404 && !NAMES.test(body), res.status());
      x = await post(f, { coll: "leads", id: null, v: null, op: "save", data: { title: "Field lead" } });
      check(`${who}: save refused (404), nothing stored`, x.status === 404 && sql(`select count(*) from hub_docs where company_id = '${CO_ID}' and data->>'title' = 'Field lead'`) === "0", JSON.stringify(x));
      x = await post(f, { coll: "leads", id: "n3", v: ver("n3"), op: "stage", stage: "lost" });
      check(`${who}: can't move a lead`, x.status === 404 && lead("n3").stage === "meeting", JSON.stringify(x));
      for (const coll of ["leads", "lead_contacts"]) {
        const gr = await apiRead(f, coll);
        check(`${who}: the read API gives no ${coll}`, (!gr.rows || gr.rows.length === 0) && !NAMES.test(gr.body), gr.body);
      }
      await f.goto(BASE + "/hub"); await sleep(2500);
      check(`${who}: no Leads link in the Hub`, (await f.locator("#ub-nav-leads").count()) === 0 && !/hub\/leads/.test(await f.content()));
    }

    // ---- 10. guests, another company, signed out: nothing (page + API)
    for (const who of ["client", "sub"]) {
      const g = await login(b, who);
      const res = await g.request.get(BASE + "/hub/leads"); const body = await res.text();
      check(`${who} guest: page refused with nothing in it`, res.status() === 404 && !NAMES.test(body), res.status());
      const gr = await apiRead(g, "leads");
      check(`${who} guest: the read API gives no leads`, (!gr.rows || gr.rows.length === 0) && !NAMES.test(gr.body), gr.body);
      x = await post(g, { coll: "leads", id: null, v: null, op: "save", data: { title: "Guest lead" } });
      check(`${who} guest: can't add one`, x.status >= 400 && sql(`select count(*) from hub_docs where data->>'title' = 'Guest lead'`) === "0", JSON.stringify(x));
      await g.goto(BASE + "/hub"); await sleep(2500);
      check(`${who} guest: no Leads link in their portal`, (await g.locator("#ub-nav-leads").count()) === 0 && !/hub\/leads/.test(await g.content()));
    }
    const out = await login(b, "outsider");
    let res = await out.request.get(BASE + "/hub/leads");
    check("other company: never this company's leads", !NAMES.test(await res.text()), res.status());
    x = await post(out, { coll: "leads", id: "n3", v: ver("n3"), op: "delete" });
    check("other company: can't delete ours", lead("n3") !== null, JSON.stringify(x));
    const anon = await b.newContext(); const a0 = await anon.newPage();
    await a0.goto(BASE + "/hub/leads");
    check("signed out: sent to sign in", /\/login/.test(a0.url()) && !NAMES.test(await a0.content()), a0.url());
    const ar = await a0.evaluate(async () => { const r = await fetch("/api/hub/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ coll: "leads", id: null, v: null, op: "save", data: { title: "Anon lead" } }) }); return { status: r.status, url: r.url }; });
    check("signed out: save refused (sent to sign in)", (ar.status >= 400 || /\/login/.test(ar.url)) && sql(`select count(*) from hub_docs where data->>'title' = 'Anon lead'`) === "0", JSON.stringify(ar));
  } catch (e) {
    check("suite ran to the end", false, e.stack);
  } finally {
    await b.close();
    wipe();
    dropClient();
  }
  done();
})();
