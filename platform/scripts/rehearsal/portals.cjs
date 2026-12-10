// Rehearsal: Portals (owner decisions 2026-12-07; design docs/design/portals.html; migration 0024). MADE-UP data only.
// The owner creates portals on the Portals page: Sam's Electric as a new contact, Volt Plumbing and the client picked
// from the contact directory; switches screens and details; links Sam's punch item; the live preview shows the same
// screens the database gives them. Then each guest signs in through their link and opens the real Project Hub at
// 1300 px and on a 390×844 phone: only their switched-on screens, only their items, never markup, crew names, loan
// numbers, check numbers, payment proofs or Dropbox links. Hidden screens can't be reached by URL, hash or API; the sub
// marks its own punch item Done and is refused on Volt's; "Open as them" is read only; field staff, another company
// and a signed-out visitor get nothing.
//   . <work dir>/env.sh && node scripts/rehearsal/portals.cjs        (PORTALS_SHOTS=<dir> for the screenshot set)
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.PORTALS_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET, PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333";
// 150 Fox Farm is in the made-up export, so the website row for it may already exist (project_for_hub, 0016, makes it
// the first time owner/office opens that Hub project, e.g. files-shown.cjs earlier in the nightly run): use that row
// then and only put its cost-plus switch back at the end; otherwise make one with a fixed id and remove it afterwards.
let K = "44444444-4444-4444-4444-444444444444", kExisted = false, kCostPlus = "false";
const REF = "103-granite-ridge", KREF = "150-fox-farm";
// things that must never reach a guest
const NEVER = ["CHK-99117", "MARKUP-SECRET", "LOAN-4471", "Draft draw", "Fee 12%", "Bobby Crewmember", "dropbox.com", "PROOF-IMG", "CREW-NOTE"];
const leaks = (t) => NEVER.filter((x) => t.includes(x));
const DOC = (ref, coll, id, data) => `('${CO}','projects/${ref}/${coll}/${id}','projects/${ref}/${coll}','${id}',${lit(JSON.stringify(data))}::jsonb,${["changeOrders", "draws", "invoices", "estimates"].includes(coll)})`;

async function ctx(b, phone) {
  return b.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
}
async function login(b, who, phone = false) {
  const c = await ctx(b, phone);
  const p = await c.newPage(); p.errs = []; p.who = who;
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
  const go = p.goto.bind(p);
  p.goto = async (url, o) => { try { return await go(url, o); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(800); return go(url, o); } };
  return p;
}
const text = async (p) => (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
const shot = (p, name, full = false) => p.screenshot({ path: SH + name + ".png", fullPage: full }).catch(() => {});
// the Hub tabs a guest has in the side menu (visible ones only)
const hubTabs = (p) => p.evaluate(() => [...document.querySelectorAll(".side-btn[data-tab]")].filter((b) => b.offsetParent !== null && !b.classList.contains("ubg-off")).map((b) => b.dataset.tab));
async function hubReady(p) {
  await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {});
  await sleep(2500);
}
const apiGet = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 300) }; }, url);
const apiPost = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, body: (await r.text()).slice(0, 300) }; }, [url, body]);
const rowsOf = (r, parent) => (r.json && Array.isArray(r.json[parent]) ? r.json[parent] : []);

async function ensureUser(email, name) {
  let id = sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASS, email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email) values ('${id}', ${lit(name)}, ${lit(email)}) on conflict (id) do update set full_name = excluded.full_name`);
  return id;
}
let oldProject = "", oldGuests = "", restored = false;
// the sub/client guest rows other suites rely on (setup.sh) are put back however this suite ends, even if it stops
// during its own setup (a crash there used to leave Sam and Vera with no project, failing later suites)
function restoreGuests() {
  for (const g of JSON.parse(oldGuests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict (project_id, user_id) do update set portal_id = null`);
}
function clean() {
  sql(`delete from portals where company_id = '${CO}'`);
  sql(`delete from contacts where company_id = '${CO}'`);
  sql(`delete from hub_item_tags where company_id = '${CO}' and doc_id like 'pt_%'`);
  sql(`delete from hub_docs where company_id = '${CO}' and doc_id like 'pt_%'`);
  if (kExisted) sql(`update projects set cost_plus = ${kCostPlus} where id = '${K}'`);
  else sql(`delete from projects where id = '${K}'`);
  sql(`update projects set cost_plus = false where id = '${P}'`);
  sql(`update companies set contact_phone = null where id = '${CO}'`);
  if (oldProject) sql(`update hub_docs set data = ${lit(oldProject)}::jsonb where path = 'projects/${REF}'`);
}

(async () => {
  fs.mkdirSync(SH, { recursive: true });
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`);
  const client = await ensureUser("client@rehearsal.test", "Carla Client");
  // the old one-off guest rows (sub@, sub2@ on the website project, setup.sh) are put back at the end
  oldGuests = sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where company_id = '${CO}' and portal_id is null) g`);
  process.on("exit", (code) => { if (code !== 0 && !restored) { try { clean(); restoreGuests(); } catch (e) {} } });
  sql(`delete from project_guests where company_id = '${CO}' and user_id in (select id from auth.users where email in ('sub@rehearsal.test','sub2@rehearsal.test','client@rehearsal.test'))`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  oldProject = sql(`select data::text from hub_docs where path = 'projects/${REF}'`);
  clean();
  // a second Hub project, cost-plus, for Sam's Electric only
  const kRow = sql(`select id || '|' || cost_plus from projects where company_id = '${CO}' and hub_ref = '${KREF}'`);
  if (kRow) { [K, kCostPlus] = kRow.split("|"); kCostPlus = kCostPlus === "t" ? "true" : "false"; kExisted = true; sql(`update projects set cost_plus = true where id = '${K}'`); }
  else sql(`insert into projects (id, company_id, name, address, hub_ref, cost_plus, created_by) values ('${K}', '${CO}', '150 Fox Farm', '2 Example Ln, Telluride, CO 81435', '${KREF}', true, '${owner}')`);
  sql(`update hub_docs set data = data || '{"loanNumber":"LOAN-4471","lender":"Example Bank","markup":"Fee 12%"}' where path = 'projects/${REF}'`);
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values
    ${DOC(REF, "punch", "pt_p1", { title: "Panel cover missing (Sam)", status: "todo", location: "Garage", assignee: "Bobby Crewmember", comments: [{ by: "Bobby Crewmember", text: "CREW-NOTE inside" }] })},
    ${DOC(REF, "punch", "pt_p2", { title: "Water heater vent (Volt)", status: "todo", location: "Basement" })},
    ${DOC(REF, "punch", "pt_p3", { title: "Client walk: scuff on stair", status: "doing" })},
    ${DOC(REF, "punch", "pt_p4", { title: "Internal only: CREW-NOTE crew cleanup", status: "todo" })},
    ${DOC(REF, "rfis", "pt_r1", { number: 41, subject: "Panel location (Sam)", status: "sent", question: "Move panel 2 ft?", sentOn: "2026-12-01" })},
    ${DOC(REF, "rfis", "pt_r2", { number: 42, subject: "Vent route (Volt)", status: "sent", question: "Roof or wall?", sentOn: "2026-12-02" })},
    ${DOC(REF, "changeOrders", "pt_co1", { number: 21, description: "Add skylight over stair", amount: 4200, status: "approved", signedOn: "2026-12-02", notes: "MARKUP-SECRET 15%" })},
    ${DOC(REF, "changeOrders", "pt_co2", { number: 22, description: "Panel upgrade to 400A", amount: 1800, status: "submitted", notes: "MARKUP-SECRET" })},
    ${DOC(REF, "changeOrders", "pt_co3", { number: 23, description: "Second water heater", amount: 2600, status: "submitted" })},
    ${DOC(REF, "draws", "pt_d1", { number: 1, status: "funded", requestedDate: "2026-11-01", requestedAmount: 50000, notes: "LOAN-4471" })},
    ${DOC(REF, "draws", "pt_d2", { number: 2, status: "draft", requestedAmount: 9999, notes: "Draft draw" })},
    ${DOC(REF, "invoices", "pt_i1", { vendor: "Sam's Electric", invoiceNo: "SE-1", invoiceDate: "2026-11-20", amount: 5000, paidAmount: 5000, method: "check", reference: "CHK-99117", notes: "MARKUP-SECRET" })},
    ${DOC(REF, "invoices", "pt_i2", { vendor: "Volt Plumbing", invoiceNo: "VP-1", invoiceDate: "2026-11-21", amount: 3000 })},
    ${DOC(REF, "photos", "pt_ph1", { date: "2026-12-03", building: "Main house", dropbox: "https://www.dropbox.com/sh/secret", thumbs: [] })},
    ${DOC(KREF, "punch", "pt_k1", { title: "Fox Farm: outlet by sink (Sam)", status: "todo" })}`);
  const tag = (proj, page, doc, sw, org) => sql(`insert into hub_item_tags (company_id, project_id, page, doc_id, shared_with, sub_org) values ('${CO}', '${proj}', '${page}', '${doc}', '${sw}', ${org ? lit(org) : "null"})
    on conflict (project_id, page, doc_id) do update set shared_with = excluded.shared_with, sub_org = excluded.sub_org`);
  tag(P, "hub-punch", "pt_p2", "subs", "Volt Plumbing"); tag(P, "hub-punch", "pt_p3", "client", null);
  tag(P, "hub-rfis", "pt_r1", "subs", "Sam's Electric"); tag(P, "hub-rfis", "pt_r2", "subs", "Volt Plumbing");
  tag(P, "hub-changeorders", "pt_co1", "client", null); tag(P, "hub-changeorders", "pt_co2", "subs", "Sam's Electric"); tag(P, "hub-changeorders", "pt_co3", "subs", "Volt Plumbing");
  tag(P, "hub-invoices", "pt_i1", "subs", "Sam's Electric"); tag(P, "hub-invoices", "pt_i2", "subs", "Volt Plumbing");
  tag(K, "hub-punch", "pt_k1", "subs", "Sam's Electric");
  // the contact directory already has Volt Plumbing and the client (Subcontractor directory, task #37)
  sql(`insert into contacts (company_id, name, org, kind, trade, email, created_by) values
    ('${CO}', 'Vera Volt', 'Volt Plumbing', 'sub', 'Plumbing', 'sub2@rehearsal.test', '${owner}'),
    ('${CO}', 'Carla Client', null, 'client', null, 'client@rehearsal.test', '${owner}')`);
  sql(`delete from contacts where company_id = '${CO}' and email in ('sub2@rehearsal.test','client@rehearsal.test')`);   // start empty: the page's empty state first
  const PNAME = sql(`select name from projects where id = '${P}'`);
  const b = await chromium.launch();
  const all = [];
  try {
    // ================= the owner: empty page, create, editor =================
    const o = await login(b, "owner"); all.push(o);
    await o.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await o.goto(BASE + "/portals"); await sleep(1200);
    check("Portals is in the owner's side menu under Projects", await o.locator('a[href="/portals"]').count() > 0);
    check("Empty page: Create a portal", (await text(o)).includes("Give clients and subs their own Project Hub") && await o.getByRole("button", { name: "Create a portal" }).count() === 1);
    await shot(o, "01-empty");
    // the directory gets its two people (made the way task #37's page will: staff add contacts)
    sql(`insert into contacts (company_id, name, org, kind, trade, email, created_by) values
      ('${CO}', 'Vera Volt', 'Volt Plumbing', 'sub', 'Plumbing', 'sub2@rehearsal.test', '${owner}'),
      ('${CO}', 'Carla Client', null, 'client', null, 'client@rehearsal.test', '${owner}')`);
    await o.reload(); await sleep(1000);
    await o.getByRole("button", { name: "Create a portal" }).click(); await sleep(500);
    check("Create dialog lists the directory", (await o.locator(".dlg .crow").allInnerTexts()).join(" ").includes("Volt Plumbing"));
    // EAS Framing is our payroll crew: refused before anything is saved
    await o.locator(".addnew-h").click(); await sleep(200);
    await o.locator(".addnew-b label", { hasText: "Name" }).locator("input").fill("Ed Smith");
    await o.locator(".addnew-b label", { hasText: "Company" }).locator("input").fill("EAS Framing LLC");
    await sleep(200);
    check("EAS Framing can't get a portal (our own crew)", (await text(o)).includes("EAS Framing is our own crew") && await o.locator(".dlg-f .btn.primary").isDisabled());
    // a new contact: Sam's Electric, on both projects
    await o.locator(".addnew-b label", { hasText: "Name" }).locator("input").fill("Sam Sub");
    await o.locator(".addnew-b label", { hasText: "Company" }).locator("input").fill("Sam's Electric");
    await o.locator(".addnew-b label", { hasText: "Email" }).locator("input").fill("sub@rehearsal.test");
    await o.locator(".addnew-b .pill", { hasText: /^Sub$/ }).click();
    await o.locator(".addnew-b .pill", { hasText: /^Electrical$/ }).click();
    for (const name of [PNAME, "150 Fox Farm"]) { const pl = o.locator(".dlg-sect .pill", { hasText: name }); if ((await pl.getAttribute("aria-checked")) !== "true") await pl.click(); }
    await sleep(300);
    check("Starts-with note names the sub screens", (await o.locator(".starts").innerText()).includes("Punch list") && (await o.locator(".starts").innerText()).includes("No money"));
    await shot(o, "02-create");
    await o.locator(".dlg-f .btn.primary").click(); await sleep(2500);
    const sam = sql(`select coalesce((select p.id::text from portals p join contacts c on c.id = p.contact_id where c.email = 'sub@rehearsal.test'), '')`);
    check("New contact + portal saved (Sam's Electric)", !!sam && sql(`select org||'|'||kind||'|'||trade from contacts where email='sub@rehearsal.test'`) === "Sam's Electric|sub|Electrical");
    check("Sub starts with Overview, Schedule, Punch, RFIs; no money", sql(`select string_agg(screen, ',' order by screen) from portal_screens where portal_id = '${sam}'`) === "overview,punch,rfis,schedule");
    check("Both projects on Sam's portal", sql(`select count(*) from portal_projects where portal_id = '${sam}'`) === "2");
    // existing contacts: Volt Plumbing (website project), the client (website project)
    async function createExisting(name) {
      await o.locator(".ptab.new").click(); await sleep(400);
      await o.locator(".dlg .crow", { hasText: name }).first().click();
      const pl = o.locator(".dlg-sect .pill", { hasText: PNAME }); if ((await pl.getAttribute("aria-checked")) !== "true") await pl.click();
      const fx = o.locator(".dlg-sect .pill", { hasText: "150 Fox Farm" }); if ((await fx.getAttribute("aria-checked")) === "true") await fx.click();
      await o.locator(".dlg-f .btn.primary").click(); await sleep(2500);
    }
    await createExisting("Volt Plumbing");
    await createExisting("Carla Client");
    const volt = sql(`select coalesce((select p.id::text from portals p join contacts c on c.id = p.contact_id where c.email = 'sub2@rehearsal.test'), '')`);
    const cli = sql(`select coalesce((select p.id::text from portals p join contacts c on c.id = p.contact_id where c.email = 'client@rehearsal.test'), '')`);
    check("Existing contacts get portals (Volt, client)", !!volt && !!cli);
    check("Client starts with Overview, Schedule, Site photos", sql(`select string_agg(screen, ',' order by screen) from portal_screens where portal_id = '${cli}'`) === "overview,photos,schedule");
    for (let i = 0; i < 20 && (await o.locator(".ptab").count()) !== 4; i++) await sleep(300);   // the list refreshes after the save
    check("One tab per portal + New portal", (await o.locator(".ptab").count()) === 4, await o.locator(".ptab").count());
    check("Directory row for someone with a portal opens their tab", await (async () => {
      await o.locator(".ptab.new").click(); await sleep(300);
      const has = (await o.locator(".dlg .crow", { hasText: "Volt Plumbing" }).innerText()).includes("Has a portal");
      await o.locator(".dlg .crow", { hasText: "Volt Plumbing" }).click(); await sleep(400);
      return has && (await o.locator('.ptab[aria-selected="true"]').innerText()).includes("Volt Plumbing");
    })());

    // ---- the client's menu: switch on Calendar (without notes), Change orders, Draws; money that needs cost-plus is locked ----
    await o.locator(".ptab", { hasText: "Carla Client" }).click(); await sleep(1200);
    const mi = (s) => o.locator(`.mi[data-s="${s}"]`);
    check("Client on a fixed-price job: Estimates locked (cost-plus only)", (await mi("estimates").innerText()).includes("Cost-plus only") && !(await mi("estimates").locator(".sw").count()));
    await mi("calendar").locator(".sw").click(); await sleep(500);
    await mi("calendar").locator(".fld", { hasText: "Notes" }).locator("input").uncheck(); await sleep(300);
    await mi("changes").locator(".sw").click(); await sleep(400);
    await mi("draws").locator(".sw").click(); await sleep(1800);
    const cliScreens = sql(`select string_agg(screen, ',' order by screen) from portal_screens where portal_id = '${cli}'`);
    check("Switches save: calendar, changes, draws on", cliScreens === "calendar,changes,draws,overview,photos,schedule", cliScreens);
    const calF = sql(`select array_to_string(fields, ',') from portal_screens where portal_id = '${cli}' and screen = 'calendar'`);
    check("Field checkbox saves (calendar without notes)", calF.split(",").sort().join(",") === "location,status,time", calF);
    check("Saved line shows", (await o.locator(".savedline").innerText()).includes("Saved"));
    // preview: the same screens the database gives the client, and only the client's change order
    await sleep(1200);
    const pvMenu = await o.locator(".stage .hside a").allInnerTexts();
    const dbMenu = JSON.parse(sql(`select private.portal_menu('${cli}', '${P}')`)).map((m) => m.screen);
    check("Preview menu = the database's menu for them", pvMenu.length === dbMenu.length && pvMenu.join("|").includes("Change orders") && pvMenu.join("|").includes("Draws"), pvMenu.join(",") + " / " + dbMenu.join(","));
    await o.locator(".stage .hside a", { hasText: "Change orders" }).click(); await sleep(500);
    const pvCo = await o.locator(".stage").innerText();
    check("Preview: client sees CO 21 only (sub COs and markup hidden)", pvCo.includes("Add skylight") && !pvCo.includes("Panel upgrade") && !pvCo.includes("Second water heater") && !leaks(pvCo).length, pvCo.slice(0, 200));
    await o.locator(".stage .hside a", { hasText: "Draws" }).click(); await sleep(500);
    const pvDr = await o.locator(".stage").innerText();
    check("Preview: only the sent draw, no loan number", pvDr.includes("Draw #1") && !pvDr.includes("#2") && !leaks(pvDr).length, pvDr.slice(0, 200));
    // ---- Sam's menu: link his punch item, turn on his bills, draws never for subs ----
    await o.locator(".ptab", { hasText: "Sam's Electric" }).click(); await sleep(1200);
    check("Sub: Draws, Estimates, Budget say Never for subs", (await mi("draws").innerText()).includes("Never for subs") && (await mi("budget").innerText()).includes("Never for subs"));
    await mi("punch").locator(".mrow").click(); await sleep(800);
    await mi("punch").locator(".iproj .pill", { hasText: PNAME }).click(); await sleep(1500);
    const item = mi("punch").locator(".ilist label", { hasText: "Panel cover missing" });
    check("Punch: items list to link to Sam's Electric", await item.count() === 1 && !(await item.locator("input").isChecked()));
    await item.locator("input").check(); await sleep(1500);
    check("Linking an item tags it for Sam's Electric", sql(`select shared_with||'|'||sub_org from hub_item_tags where project_id = '${P}' and page = 'hub-punch' and doc_id = 'pt_p1'`) === "subs|Sam's Electric");
    await mi("invoices").locator(".sw").click(); await sleep(1800);
    check("Sub's bills: only amount and paid", sql(`select array_to_string(fields, ',') from portal_screens where portal_id = '${sam}' and screen = 'invoices'`) === "amount,paid");
    await o.locator(".pvcard .iproj .pill", { hasText: PNAME }).click(); await sleep(1500);
    await o.locator(".stage .hside a", { hasText: "Punch list" }).click(); await sleep(700);
    const pvP = await o.locator(".stage").innerText();
    check("Preview: Sam sees his punch item, not Volt's or the client's", pvP.includes("Panel cover missing") && !pvP.includes("Water heater vent") && !pvP.includes("scuff on stair") && !leaks(pvP).length, pvP.slice(0, 200));
    await mi("punch").locator(".mrow").click(); await sleep(300);
    await mi("schedule").locator(".mrow").click(); await sleep(600);
    await o.locator(".pvbar .seg button", { hasText: "Computer" }).click(); await sleep(600);
    await shot(o, "03-editor");
    await o.locator(".pvbar .seg button", { hasText: "iPhone" }).click(); await sleep(600);
    check("iPhone preview has the phone bar", await o.locator(".stage.phone .hbar a").count() >= 3);
    await o.locator(".sumcard .office input").fill("(555) 010-0142"); await o.locator(".sumcard .office input").blur(); await sleep(1200);
    check("Office phone saved for guests", sql(`select coalesce(contact_phone, '') from companies where id = '${CO}'`) === "(555) 010-0142");
    await o.locator(".pvbar .seg button", { hasText: "Computer" }).click(); await sleep(300);
    // phone layout of the editor
    const op = await login(b, "owner", true); all.push(op);
    await op.goto(BASE + "/portals?portal=" + sam); await sleep(1800);
    const wide = await op.evaluate(() => document.documentElement.scrollWidth);
    check("Editor fits a phone (390 px)", wide <= 392, "scrollWidth " + wide);
    await shot(op, "03-editor-phone");
    // the Hub's Share button opens Portals for that project
    await o.goto(BASE + "/projects/hub/" + REF + "?to=share"); await sleep(1200);
    check("Hub 'Share with client & subs' opens Portals for that project", o.url().includes("/portals?project=" + P));
    check("Filtered to that project: Sam, Volt and the client", (await o.locator(".ptab:not(.new)").count()) === 3);

    // ================= sign-in links =================
    async function linkFor(name) {
      await o.goto(BASE + "/portals"); await sleep(1000);
      await o.locator(".ptab", { hasText: name }).click(); await sleep(800);
      await o.locator(".who .btn.primary", { hasText: "Copy their sign-in link" }).click(); await sleep(1200);
      return o.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    }
    async function accept(who, url, phone = false) {
      const g = await login(b, who, phone); all.push(g);
      // the invite page accepts by itself now (owner 2026-12-08); no button to press
      await g.goto(url); await g.waitForURL(/\/hub/, { timeout: 20000 }).catch(() => {});
      await hubReady(g);
      return g;
    }
    const samLink = await linkFor("Sam's Electric");
    check("Copy their sign-in link gives a one-person link", /\/invite\/pt_[0-9a-f]{48}$/.test(samLink), samLink);
    // the wrong person can't use it
    const wrongP = await login(b, "sub2"); all.push(wrongP);
    await wrongP.goto(samLink); await wrongP.getByText("different email").first().waitFor({ timeout: 15000 }).catch(() => {});
    check("Someone else's link is refused", (await text(wrongP)).includes("different email") && !sql(`select count(*) from portal_users where portal_id = '${sam}'`).startsWith("1"));
    const s = await accept("sub", samLink);
    check("Sam signs in through the link and lands in the Project Hub", s.url().includes("/hub") && sql(`select count(*) from portal_users where portal_id = '${sam}'`) === "1");
    const voltLink = await linkFor("Volt Plumbing"); const v = await accept("sub2", voltLink);
    const cliLink = await linkFor("Carla Client"); const c = await accept("client", cliLink);

    // ================= guests in the real Hub =================
    const NONE = (t) => !leaks(t).length;
    // ---- client ----
    await c.goto(BASE + "/hub"); await hubReady(c);
    const cTabs = await hubTabs(c);
    check("Client's Hub menu = only their screens", ["overview", "calendar", "schedule", "photos", "changes", "draws"].every((x) => cTabs.includes(x)) && !cTabs.includes("punch") && !cTabs.includes("invoices") && !cTabs.includes("budget"), cTabs.join(","));
    const cT = await text(c);
    check("Client sees 'Shared with you by' and the office contact", cT.includes("Shared with you by") && cT.includes("(555) 010-0142"));
    check("Client sees no lender, loan number or markup", NONE(cT) && !cT.includes("Example Bank"), leaks(cT).join(","));
    // Project facts (0047): guests get the street only, never Project facts, money facts or Older notes
    const FACTS = /Pat Example|EX-26-001|Robin Example|EX-26-150|Lot 7, Example|Carpenters \$70|robin\.example|Older notes|Project facts/;
    const cAddr = (await c.locator("#tb-addr").count()) ? await c.locator("#tb-addr").innerText() : "";
    check("Client: header shows the street only; no Project facts anywhere on the page", !/Pat Example|·/.test(cAddr) && !FACTS.test(cT) && !(await c.locator("#ub-facts").count()), cAddr + " | " + (cT.match(FACTS) || [""])[0]);
    await c.evaluate(() => { location.hash = "changes"; }); await sleep(1500);
    const cCo = await text(c);
    check("Client change orders: CO 21 only", cCo.includes("Add skylight") && !cCo.includes("Panel upgrade") && !cCo.includes("Second water heater") && NONE(cCo));
    await c.evaluate(() => { location.hash = "draws"; }); await sleep(1500);
    const cDr = await text(c);
    check("Client draws: the sent draw only", !cDr.includes("Draft draw") && !cDr.includes("9,999") && NONE(cDr));
    check("Client project switcher: only their project", (await c.locator("#proj-sel option").evaluateAll((os) => os.filter((x) => !/^__/.test(x.value)).map((x) => x.value))).join(",") === REF);
    await c.evaluate(() => { location.hash = "overview"; }); await sleep(1200);
    await shot(c, "04-guest-client-desktop");
    check("Client guest gets no assistant button", (await c.locator("#ub-ask, #ub-ai").count()) === 0 && !(await c.content()).includes("ub-ask"));
    // hidden screens by hash, URL and API
    await c.evaluate(() => { location.hash = "punch"; }); await sleep(1500);
    check("Hidden screen by hash: client can't open the punch list", !(await c.locator("#v-punch:not([hidden])").count()) && !(await text(c)).includes("Panel cover missing"));
    await c.goto(BASE + "/hub#invoices"); await hubReady(c);
    check("Hidden screen by URL: invoices stay closed", !(await c.locator("#v-invoices:not([hidden])").count()) && !(await text(c)).includes("SE-1"));
    const cPunch = await apiGet(c, `/api/portal/read?c=${CO}&parents=projects/${REF}/punch|projects/${REF}/invoices|projects/${REF}/estimates|projects/${KREF}/punch`);
    check("Hidden screens by API: nothing (punch, invoices, estimates, other project)", cPunch.status === 200 && ["punch", "invoices", "estimates"].every((x) => !rowsOf(cPunch, `projects/${REF}/${x}`).length) && !rowsOf(cPunch, `projects/${KREF}/punch`).length, cPunch.body);
    const cStaff = await apiGet(c, `/api/hub/read?parent=${encodeURIComponent(`projects/${REF}/punch`)}`);
    check("Staff read API refuses the client", cStaff.status >= 400 || !(cStaff.json || []).length, "status " + cStaff.status);
    const cAs = await apiGet(c, `/api/portal/read?as=${sam}&parents=projects/${REF}/punch`);
    check("Client can't read another portal ('as')", cAs.status >= 400 || !rowsOf(cAs, `projects/${REF}/punch`).length, "status " + cAs.status);
    const cWrite = await apiPost(c, `/api/hub/write`, { path: `projects/${REF}/punch/pt_p3`, op: "merge", data: { status: "done" } });
    check("Client can't write through the staff API", cWrite.status >= 400 && sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p3'`) === "doing", "status " + cWrite.status);
    const cDone = await apiPost(c, `/api/portal/act?c=${CO}`, { kind: "done", ref: REF, doc: "pt_p3" });
    check("Client can't mark punch items Done", cDone.status >= 400 && sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p3'`) === "doing", cDone.body);
    const cPortals = await c.goto(BASE + "/portals");
    check("Client can't open the Portals page", cPortals.status() === 404 || !(await text(c)).includes("Their menu"));
    // client phone
    const cp = await login(b, "client", true); all.push(cp);
    await cp.goto(BASE + "/hub"); await hubReady(cp);
    const cpBar = await cp.evaluate(() => [...document.querySelectorAll(".ub-main")].filter((x) => x.offsetParent !== null).map((x) => x.dataset.tab || x.textContent.trim()));
    check("Client phone bar: only their screens", cpBar.length > 0 && !cpBar.some((x) => /punch|invoices|budget|estimates/i.test(x)), cpBar.join(","));
    const cpW = await cp.evaluate(() => document.documentElement.scrollWidth);
    check("Client Hub fits a phone", cpW <= 392, "scrollWidth " + cpW);
    await shot(cp, "04-guest-client-phone");

    // ---- Sam (sub) ----
    await s.goto(BASE + "/hub#punch"); await hubReady(s);
    const sTabs = await hubTabs(s);
    check("Sam's Hub menu: Overview, Schedule, Punch, RFIs, his bills; never draws, estimates, budget", ["overview", "schedule", "punch", "rfis", "invoices"].every((x) => sTabs.includes(x)) && !["draws", "estimates", "budget", "changes", "photos"].some((x) => sTabs.includes(x)), sTabs.join(","));
    const sT = await text(s);
    check("Sam's punch list: only his item (not Volt's, the client's or internal)", sT.includes("Panel cover missing") && !sT.includes("Water heater vent") && !sT.includes("scuff on stair") && !sT.includes("Internal only"));
    check("No crew names or internal comments for Sam", NONE(sT), leaks(sT).join(","));
    check("Sam's project switcher: both his projects", (await s.locator("#proj-sel option").evaluateAll((os) => os.filter((x) => !/^__/.test(x.value)).map((x) => x.value).sort())).join(",") === [REF, KREF].sort().join(","));
    await shot(s, "04-guest-sub-desktop");
    // mark his own item Done through the page
    await s.locator('[data-p-view="board"]').first().click().catch(() => {}); await sleep(600);
    await s.locator(".pcard", { hasText: "Panel cover missing" }).first().click(); await sleep(800);
    const doneBtn = s.locator('#pdrawer [data-p-status="done"]');
    check("Drawer is read only except Done for the sub", (await doneBtn.getAttribute("class") || "").includes("ubg-can") && await s.locator("#pdrawer textarea:not([readonly])").count() === 0);
    await doneBtn.click(); await sleep(2500);
    check("Sam marks his own punch item Done", sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p1'`) === "done");
    const hist = sql(`select coalesce(data::text, '') from hub_docs where path = 'projects/${REF}/punch/pt_p1'`);
    check("Done is recorded with his company's name", hist.includes("Sam's Electric"));
    const sOther = await apiPost(s, `/api/portal/act?c=${CO}`, { kind: "done", ref: REF, doc: "pt_p2" });
    check("Sam can't mark Volt's item Done", sOther.status >= 400 && sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p2'`) === "todo", sOther.body);
    const sInternal = await apiPost(s, `/api/portal/act?c=${CO}`, { kind: "done", ref: REF, doc: "pt_p4" });
    check("Sam can't mark an internal item Done", sInternal.status >= 400 && sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p4'`) === "todo");
    const sRead = await apiGet(s, `/api/portal/read?c=${CO}&parents=projects/${REF}/draws|projects/${REF}/changeOrders|projects/${REF}/invoices|projects/${REF}/summary-budget|projects/${REF}/photos`);
    const sInv = rowsOf(sRead, `projects/${REF}/invoices`);
    check("Sam by API: no draws, budget, photos or change orders (screens off)", !rowsOf(sRead, `projects/${REF}/draws`).length && !rowsOf(sRead, `projects/${REF}/summary-budget`).length && !rowsOf(sRead, `projects/${REF}/photos`).length && !rowsOf(sRead, `projects/${REF}/changeOrders`).length);
    check("Sam by API: only his own bill, amount and paid only", sInv.length === 1 && sInv[0].id === "pt_i1" && !JSON.stringify(sInv).includes("CHK-99117") && !JSON.stringify(sInv).includes("MARKUP"), JSON.stringify(sInv).slice(0, 200));
    const sProj = await apiGet(s, `/api/portal/read?c=${CO}&parents=projects`);
    const sProjTxt = JSON.stringify(sProj.json || sProj.body);
    check("Sam by API: project records carry no facts, factsMoney or notesArchive", !/"facts"|"factsMoney"|"notesArchive"|Robin Example|EX-26-150|robin\.example/.test(sProjTxt), sProjTxt.slice(0, 200));
    await s.evaluate((k) => { const x = document.querySelector("#proj-sel"); if (x) { x.value = k; x.dispatchEvent(new Event("change")); } }, KREF); await sleep(1500);
    const sKT = await text(s);
    check("Sam on the project with facts: none of them on his page", !/Robin Example|EX-26-150|Lot 7, Example|Carpenters|robin\.example|Older notes/.test(sKT) && !(await s.locator("#ub-facts").count()), (sKT.match(/Robin Example|EX-26-150|Older notes/) || [""])[0]);
    const sp = await login(b, "sub", true); all.push(sp);
    await sp.goto(BASE + "/hub#punch"); await hubReady(sp);
    const spW = await sp.evaluate(() => document.documentElement.scrollWidth);
    check("Sam's Hub fits a phone", spW <= 392, "scrollWidth " + spW);
    await shot(sp, "04-guest-sub-phone");

    // ---- Volt (second sub) ----
    await v.goto(BASE + "/hub#punch"); await hubReady(v);
    const vT = await text(v);
    check("Volt sees only Volt's punch item", vT.includes("Water heater vent") && !vT.includes("Panel cover missing") && NONE(vT));
    const vRead = await apiGet(v, `/api/portal/read?c=${CO}&parents=projects/${REF}/rfis|projects/${REF}/invoices|projects/${KREF}/punch`);
    check("Volt by API: only Volt's RFI; no bills (screen off); not Sam's other project", rowsOf(vRead, `projects/${REF}/rfis`).map((r) => r.id).join(",") === "pt_r2" && !rowsOf(vRead, `projects/${REF}/invoices`).length && !rowsOf(vRead, `projects/${KREF}/punch`).length, vRead.body);
    await v.goto(BASE + "/hub?project=" + KREF); await hubReady(v);
    check("Volt can't open Sam's other project by URL", !(await text(v)).includes("Fox Farm: outlet"));

    // ================= Open as them =================
    await o.goto(BASE + "/hub?as=" + sam + "&project=" + REF + "#punch"); await hubReady(o);
    const oT = await text(o);
    check("Open as them gets no assistant button", (await o.locator("#ub-ask, #ub-ai").count()) === 0 && !(await o.content()).includes("ub-ask"));
    await o.goto(BASE + "/hub#overview"); await hubReady(o);
    check("Staff Hub still has the assistant (control for the check above)", (await o.locator("#ub-ask").count()) > 0);
    await o.goto(BASE + "/hub?as=" + sam + "&project=" + REF + "#punch"); await hubReady(o);
    check("Open as them: 'Viewing as' bar, Sam's items only", oT.includes("Viewing as") && oT.includes("Panel cover missing") && !oT.includes("Water heater vent") && NONE(oT));
    sql(`update hub_docs set data = data || '{"status":"todo"}' where path = 'projects/${REF}/punch/pt_p1'`);
    await o.reload(); await hubReady(o);
    await o.locator('[data-p-view="board"]').first().click().catch(() => {}); await sleep(500);
    await o.locator(".pcard", { hasText: "Panel cover missing" }).first().click().catch(() => {}); await sleep(700);
    await o.locator('#pdrawer [data-p-status="done"]').click({ force: true }).catch(() => {}); await sleep(2000);
    check("Open as them is read only (Done not saved)", sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p1'`) === "todo");
    const asAct = await apiPost(o, `/api/portal/act?c=${CO}`, { kind: "done", ref: REF, doc: "pt_p1" });
    check("Staff can't act as the sub through the guest API", asAct.status >= 400 && sql(`select data->>'status' from hub_docs where path = 'projects/${REF}/punch/pt_p1'`) === "todo", asAct.body);

    // ================= people with no portal =================
    const f = await login(b, "field"); all.push(f);
    const fr = await f.goto(BASE + "/portals");
    check("Field staff can't open Portals", fr.status() === 404 || !(await text(f)).includes("Their menu"), "status " + fr.status());
    const fAs = await apiGet(f, `/api/portal/read?as=${sam}&parents=projects/${REF}/punch`);
    check("Field staff can't 'open as' a portal", fAs.status >= 400 || !rowsOf(fAs, `projects/${REF}/punch`).length, "status " + fAs.status);
    const x = await login(b, "outsider"); all.push(x);
    const xr = await x.goto(BASE + "/portals");
    check("Another company can't open our Portals", xr.status() === 404 || !(await text(x)).includes("Sam's Electric"));
    const xRead = await apiGet(x, `/api/portal/read?c=${CO}&parents=projects/${REF}/punch`);
    check("Another company reads nothing through the guest API", xRead.status >= 400 || !rowsOf(xRead, `projects/${REF}/punch`).length);
    const anon = await (await ctx(b, false)).newPage();
    const ar = await anon.request.get(`${BASE}/api/portal/read?c=${CO}&parents=projects/${REF}/punch`, { maxRedirects: 0 });
    check("Signed-out visitor gets nothing", ar.status() >= 300 || !(await ar.text()).includes("Panel cover"), "status " + ar.status());

    // ================= removing access =================
    await o.goto(BASE + "/portals"); await sleep(1000);
    await o.locator(".ptab", { hasText: "Volt Plumbing" }).click(); await sleep(800);
    await o.locator(".savedline .del").click(); await o.locator(".savedline .del").click(); await sleep(2500);
    const vGone = await apiGet(v, `/api/portal/read?c=${CO}&parents=projects/${REF}/punch`);
    check("Deleting a portal closes it right away", !sql(`select count(*) from portals where id = '${volt}'`).startsWith("1") && !rowsOf(vGone, `projects/${REF}/punch`).length);
    check("No page errors", !all.some((q) => q.errs.length), all.flatMap((q) => q.errs.map((e) => q.who + ": " + e)).join(" | ").slice(0, 400));
  } catch (e) {
    check("suite ran to the end", false, e.stack || e.message);
    for (const q of all) await shot(q, "zz-fail-" + q.who);
  } finally {
    await b.close();
    clean();
    restoreGuests(); restored = true;
  }
  const n = res.filter(Boolean).length;
  console.log(`\nportals: ${n}/${res.length} passed`);
  process.exit(n === res.length ? 0 : 1);
})();
