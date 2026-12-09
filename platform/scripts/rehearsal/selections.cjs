// Rehearsal: Client selections (0043, owner OK 2026-12-09; plan docs/plans/client-selections.md; src/hub/selections.ts).
// MADE-UP data only (the fake export's 103 Granite Ridge, fake people, made-up prices). Every role, phone and desktop:
//  - office (Oscar): allowance with no amount = Needs input; an amount without its source page is refused; contract
//    terms left as Needs input; a selection tied to the Framing phase (needed-by = phase start − lead days) installed by
//    Sam's Electric; options with a photo uploaded through the form, a spec sheet, an https supplier link, a price left
//    as Needs input; our cost (office only); share; an upgrade with no allowance; an internal one never shared;
//    "Send reminder" (a notice in the client's portal, nothing emailed); due soon in Company View; the schedule moving
//    shows "needed-by changed"; approve for the client needs a note; the record and its change-order draft (status
//    Identified, markup Needs input, never sent); order list; reopen needs a reason; print view.
//  - client (Carla, portal): only shared selections with priced options, running over/under, per-option over/under,
//    the reminder, the exact review words, Approve once (a double click makes one record and one change-order draft),
//    never our cost; can't approve another project's or an internal selection by API.
//  - field without the money switch (Fiona): approved items, no prices, no cost; writes refused.
//  - sub (Sam's Electric, portal): only the approved item it installs, no prices; the other sub (Volt) nothing.
//  - architect (Ari, portal): nothing until the office switches the screen on, then approved items without prices.
//  - another company (Xavier): nothing from the API, the portal API or the photo.
// Screenshots: SEL_SHOTS=<dir> (default <work dir>/shots/). Run: . <work dir>/env.sh && node scripts/rehearsal/selections.cjs
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_SITE || process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.SEL_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET, PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge";
const EMAILS = ["client@rehearsal.test", "sub@rehearsal.test", "sub2@rehearsal.test", "architect@rehearsal.test"];
const EM = "(" + EMAILS.map(lit).join(",") + ")";
const PRICE = /\$|612\.41|451\.37|517\.83|333\.33|1,?543\.29/;   // what a no-price view must never show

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
async function ctx(b, phone) {
  return b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
}
async function login(b, who, phone = false) {
  const c = await ctx(b, phone);
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, REF);
  const p = await c.newPage(); p.errs = []; p.who = who;
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
  const go = p.goto.bind(p);
  p.goto = async (url, o) => { try { return await go(url, o); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(800); return go(url, o); } };
  return p;
}
async function openSel(p, url = "/hub#selections") {
  await p.goto("about:blank");   // a hash-only change wouldn't reload the page (fresh data each time)
  await p.goto(BASE + url);
  await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  // a page left on Company View: back to the project
  await p.evaluate((r) => { try { if (window.__hubAPI.pid !== r && window.__hubAPI.openAt) window.__hubAPI.openAt(r, "selections"); } catch (e) {} }, REF); await sleep(500);
  const b = p.locator('.side-btn[data-tab="selections"]');
  if (await b.count()) await b.first().click({ force: true }).catch(() => p.evaluate(() => { location.hash = "selections"; }));
  await p.waitForSelector("#v-selections:not([hidden]) .toolbar", { timeout: 10000 }).catch(() => {});
  await sleep(1500);
}
const secText = async (p) => (await p.locator("#v-selections").innerText().catch(() => "")).replace(/\s+/g, " ");
const tabShown = (p) => p.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="selections"]'); return !!b && !b.classList.contains("ub-sel-off") && !b.classList.contains("ubg-off") && getComputedStyle(b).display !== "none"; });
const shot = (p, name, full = true) => p.screenshot({ path: SH + name + ".png", fullPage: full }).catch(() => {});
const apiGet = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 400) }; }, url);
const apiPost = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 300) }; }, [url, body]);
const wideOk = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
// one of the Selections dialogs: fill by input name, then press its main button
async function dlg(p, fields, okWait = 1800) {
  const d = p.locator(".ub-sel-dlg.on form").last(); await d.waitFor({ timeout: 6000 });
  for (const [name, v] of Object.entries(fields)) {
    const el = d.locator(`[name="${name}"]`);
    if ((await el.evaluate((x) => x.tagName)) === "SELECT") await el.selectOption(String(v)); else if (typeof v === "boolean") await el.setChecked(v); else await el.fill(String(v));
  }
  await d.locator("button.pri").click(); await sleep(okWait);
  const open = await p.locator(".ub-sel-dlg.on").count();
  const err = open ? await d.locator(".err").innerText().catch(() => "") : "";
  return { open: open > 0, err };
}
const closeDlg = async (p) => { if (await p.locator(".ub-sel-dlg.on").count()) { await p.locator(".ub-sel-dlg.on .foot button:not(.pri)").last().click(); await sleep(400); } };
const card = (p, title) => p.locator("#v-selections article", { has: p.locator("h3", { hasText: title }) }).first();
const selId = (title) => sql(`select coalesce((select id::text from selections where project_id = '${P}' and title = ${lit(title)}), '')`);

let portals = {}, oldGuests = "[]", oldRef = "", restoredPhase = null, cleaned = false;
function cleanup() {
  if (cleaned) return; cleaned = true;
  // the record is append-only: on this throwaway copy only, the clean-up switches triggers off for its own deletes
  sql(`set session_replication_role = replica; delete from selection_reminders where project_id = '${P}'; delete from selection_co_drafts where project_id = '${P}';
       delete from selection_purchasing where selection_id in (select id from selections where project_id = '${P}'); delete from selection_approvals where project_id = '${P}';
       update selections set approved_option = null, status = 'open', shared = false where project_id = '${P}';
       delete from selection_option_costs where option_id in (select o.id from selection_options o join selections s on s.id = o.selection_id where s.project_id = '${P}');
       delete from selection_options where selection_id in (select id from selections where project_id = '${P}'); delete from selections where project_id = '${P}';
       delete from selection_allowances where project_id = '${P}'; delete from selection_terms where project_id = '${P}'; set session_replication_role = origin;`);
  sql(`delete from hub_docs where company_id = '${CO}' and parent = 'projects/${REF}/changeOrders' and doc_id like 'sel-%'`);
  if (restoredPhase) sql(`update hub_docs set data = ${lit(restoredPhase)}::jsonb where company_id = '${CO}' and path = 'projects/${REF}/phases/ph1'`);
  sql(`delete from contacts where company_id = '${CO}' and email in ${EM}`);
  sql(`delete from project_guests where company_id = '${CO}' and user_id in (select id from auth.users where email in ${EM})`);
  for (const g of JSON.parse(oldGuests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict do nothing`);
  sql(`update projects set hub_ref = ${oldRef ? lit(oldRef) : "null"} where id = '${P}'`);
}
process.on("exit", () => { try { cleanup(); } catch (e) {} });

(async () => {
  fs.mkdirSync(SH, { recursive: true });
  if (!sql(`select 1 from pg_proc where proname = 'selection_hub_list'`)) { check("database has 0043", false, "selection_hub_list missing"); process.exit(1); }
  await ensureUser("client@rehearsal.test", "Carla Client");
  await ensureUser("architect@rehearsal.test", "Ari Architect");
  oldGuests = sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where company_id = '${CO}' and portal_id is null and user_id in (select id from auth.users where email in ${EM})) g`);
  oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`);
  restoredPhase = sql(`select data::text from hub_docs where company_id = '${CO}' and path = 'projects/${REF}/phases/ph1'`) || null;
  cleaned = true; cleanup(); cleaned = false;   // start clean (a run that stopped half-way)
  sql(`delete from projects where company_id = '${CO}' and hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  // made-up portals: the client, two subs, an architect (the way accepting the link leaves them)
  for (const [k, email, name, org, kind, trade] of [["client", "client@rehearsal.test", "Carla Client", null, "client", null], ["sam", "sub@rehearsal.test", "Sam Sub", "Sam's Electric", "sub", "Electrical"],
    ["volt", "sub2@rehearsal.test", "Vera Volt", "Volt Plumbing", "sub", "Plumbing"], ["arch", "architect@rehearsal.test", "Ari Architect", "Ari Design", "architect", null]]) {
    const c = sql(`insert into contacts (company_id, name, org, kind, trade, email) values ('${CO}', ${lit(name)}, ${org ? lit(org) : "null"}, '${kind}', ${trade ? lit(trade) : "null"}, ${lit(email)}) returning id`).split("\n")[0];
    portals[k] = sql(`insert into portals (company_id, contact_id) values ('${CO}', '${c}') returning id`).split("\n")[0];
    sql(`insert into portal_projects (portal_id, project_id, company_id) values ('${portals[k]}', '${P}', '${CO}')`);
    sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${portals[k]}', '${CO}', 'overview', 'all', '{}')`);
    sql(`insert into portal_users (portal_id, user_id, company_id) select '${portals[k]}', id, '${CO}' from auth.users where email = ${lit(email)}`);
    sql(`select private.portal_sync('${portals[k]}')`);
  }
  // stored, non-money company pictures and a PDF from the fake export, for options
  const pics = sql(`select string_agg(id, ',') from (select id from hub_files where company_id = '${CO}' and stored and not money and content_type in ('image/jpeg','image/png') order by id limit 2) x`).split(",").filter(Boolean);
  const pdf = sql(`select coalesce((select id from hub_files where company_id = '${CO}' and stored and not money and content_type = 'application/pdf' order by id limit 1), '')`);
  check("fake files to use (2 pictures, 1 PDF)", pics.length === 2 && !!pdf, `${pics.length} ${pdf}`);

  const b = await chromium.launch();
  try {
    // ======================= office (desktop) =======================
    const of = await login(b, "office");
    await openSel(of);
    check("office: Selections tab in the menu (after 0043)", await tabShown(of));
    check("office: empty sheet says what to do", (await secText(of)).includes("No selections on this project yet"));
    check("office: contract terms show Needs input", (await secText(of)).includes("Allowance terms: Needs input"));
    // allowance: no amount = Needs input; an amount without its page is refused
    await of.locator("#v-selections button", { hasText: "Add allowance" }).click(); await sleep(300);
    let r = await dlg(of, { name: "Kitchen fixtures (made-up)" });
    check("office: allowance with no amount saves as Needs input", !r.open && (await secText(of)).includes("Needs input") && sql(`select coalesce(amount::text,'null') from selection_allowances where project_id='${P}'`) === "null", r.err);
    await of.locator("#v-selections .ub-sel-alw button", { hasText: "Edit" }).first().click(); await sleep(300);
    r = await dlg(of, { amount: "517.83" });
    check("office: an amount without its source page is refused", r.open && /where the amount comes from/i.test(r.err), r.err);
    r = await dlg(of, { doc: "Contract (made-up)", page: "Exhibit B p.3" });
    check("office: amount saved with its source", !r.open && sql(`select amount||'|'||source_doc||'|'||source_page from selection_allowances where project_id='${P}'`) === "517.83|Contract (made-up)|Exhibit B p.3", r.err);
    // a selection tied to the Framing phase (2027-01-04) minus 21 days, installed by Sam's Electric
    await of.locator("#v-selections button", { hasText: "Add selection" }).click(); await sleep(300);
    const alw = sql(`select id from selection_allowances where project_id='${P}'`);
    r = await dlg(of, { room: "Kitchen", category: "plumbing", title: "Kitchen faucet", allowanceId: alw, phaseId: "ph1", leadDays: "21", installedBy: portals.sam });
    const s1 = selId("Kitchen faucet");
    check("office: selection saved (phase, lead days, installer)", !r.open && !!s1, r.err);
    const need1 = sql(`select private.sel_needed(s)::text from selections s where id = '${s1}'`);
    check("office: needed-by = phase start − lead days", need1 === "2026-12-14", need1);
    // options: B with a photo uploaded through the form + spec sheet + supplier link; A priced; C with no price
    const addOpt = async (title, fields, upload) => {
      await card(of, title).locator("button", { hasText: "Add option" }).click(); await sleep(300);
      if (upload) {
        const d = of.locator(".ub-sel-dlg.on form").last();
        const [fc] = await Promise.all([of.waitForEvent("filechooser"), d.locator(".files button", { hasText: "Add" }).first().click()]);
        await fc.setFiles(upload); await of.waitForFunction(() => document.querySelectorAll(".ub-sel-dlg.on .files span").length > 0, null, { timeout: 20000 }).catch(() => {});
      }
      return dlg(of, fields);
    };
    r = await addOpt("Kitchen faucet", { name: "Delta Trinsic", maker: "Delta", model: "9159-BL-DST", finish: "Matte Black", qty: "1", unit: "ea", price: "612.41", leadDays: "10", supplier: "Example Supply", supplierUrl: "https://supply.example.com/delta-trinsic" }, __dirname + "/photo.png");
    check("office: option A with a photo uploaded from the form", !r.open && sql(`select cardinality(photo_ids) from selection_options where selection_id='${s1}' and name='Delta Trinsic'`) === "1", r.err);
    r = await addOpt("Kitchen faucet", { name: "Moen Align", maker: "Moen", model: "7565", finish: "Chrome", qty: "1", unit: "ea", price: "451.37", supplierUrl: "http://insecure.example.com" });
    check("office: a supplier link that isn't https is refused", r.open && /https/i.test(r.err), r.err);
    r = await dlg(of, { supplierUrl: "" });
    check("office: option B saved", !r.open, r.err);
    r = await addOpt("Kitchen faucet", { name: "Kohler Purist", maker: "Kohler", qty: "1", unit: "ea" });
    check("office: option C with no price shows Needs input", !r.open && (await card(of, "Kitchen faucet").innerText()).includes("Price: Needs input"), r.err);
    // the fake export's pictures and PDF on option B (the same save the form makes)
    const oB = sql(`select id from selection_options where selection_id='${s1}' and name='Moen Align'`);
    let api = await apiPost(of, "/api/hub/selections", { action: "option", project: REF, selection: s1, id: oB, data: { name: "Moen Align", maker: "Moen", model: "7565", finish: "Chrome", qty: 1, unit: "ea", price: 451.37, photos: pics, specs: [pdf] } });
    check("office: photos and a spec sheet on option B", api.status === 200, api.body);
    api = await apiPost(of, "/api/hub/selections", { action: "option", project: REF, selection: s1, id: oB, data: { name: "Moen Align", price: 451.37, photos: ["ffffffffffffffffffffffffffffffff"] } });
    check("office: a file that isn't ours is refused", api.status === 400, api.body);
    api = await apiPost(of, "/api/hub/selections", { action: "option", project: REF, selection: s1, id: oB, data: { name: "<b>x</b>", price: 451.37 } });
    check("office: HTML in a name is refused", api.status === 400, api.body);
    // our cost (owner / admin / office only)
    await openSel(of);
    await card(of, "Kitchen faucet").locator(".ub-sel-opt", { hasText: "Delta Trinsic" }).locator("button", { hasText: "Our cost" }).click(); await sleep(300);
    r = await dlg(of, { unitCost: "333.33", notes: "Made-up supplier quote" });
    check("office: our cost saved, markup left Needs input", !r.open && (await card(of, "Kitchen faucet").innerText()).includes("markup Needs input"), r.err);
    // share; an upgrade with no allowance; an internal one; one due very soon for the reminder
    await card(of, "Kitchen faucet").locator("button", { hasText: "Share with client" }).click(); await sleep(1500);
    check("office: shared", sql(`select shared from selections where id='${s1}'`) === "t");
    await of.locator("#v-selections button", { hasText: "Add selection" }).click(); await sleep(300);
    r = await dlg(of, { room: "Dining", category: "lighting", title: "Pendant lights", neededBy: "2027-02-01" });
    r = await addOpt("Pendant lights", { name: "Schoolhouse pendant", maker: "Example Lighting", qty: "3", unit: "ea", price: "514.43" });
    await card(of, "Pendant lights").locator("button", { hasText: "Share with client" }).click(); await sleep(1500);
    await of.locator("#v-selections button", { hasText: "Add selection" }).click(); await sleep(300);
    r = await dlg(of, { room: "Pantry", category: "tile", title: "Pantry tile (internal)", neededBy: "2027-03-01" });
    r = await addOpt("Pantry tile (internal)", { name: "INTERNAL-ONLY tile", qty: "40", unit: "sf", price: "9.99" });
    check("office: three selections, one internal", sql(`select count(*)||'|'||count(*) filter (where shared) from selections where project_id='${P}'`) === "3|2");
    await openSel(of);
    check("office: over/under per option (A $94.58 over, B $66.46 under)", /\$94\.58 over allowance/.test(await secText(of)) && /\$66\.46 under allowance/.test(await secText(of)));
    await shot(of, "sel-office-desktop");
    // Send reminder → a notice in the client's portal (the faucet is due 2026-12-14)
    await of.locator("#v-selections button", { hasText: "Send reminder" }).click(); await sleep(400);
    check("office: reminder says nothing is emailed", (await of.locator(".ub-sel-dlg.on").innerText()).includes("Nothing is emailed"));
    r = await dlg(of, { note: "Faucet choice needed before framing (made-up)" });
    check("office: reminder logged for the client portal", !r.open && sql(`select count(*) from selection_reminders where project_id='${P}' and portal_id='${portals.client}'`) === "1", r.err);
    // Company View: due soon
    await of.goto(BASE + "/hub#overview"); await of.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {});
    await of.evaluate(() => { const s = document.querySelector("#proj-sel"); if (s){ s.value = "__company"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
    await of.locator('.side-btn[data-tab="overview"]').first().click({ force: true }).catch(() => {}); await sleep(1500);
    await of.waitForSelector("#ub-sel-due", { timeout: 10000 }).catch(() => {});
    check("office: Company View lists the faucet as due soon", (await of.locator("#ub-sel-due").innerText().catch(() => "")).includes("Kitchen faucet"),
      JSON.stringify(await of.evaluate(() => ({ pid: window.__hubAPI.pid, co: window.__hubAPI.COMPANY, vc: !!document.getElementById("v-company") && document.getElementById("v-company").hidden }))) + " " + (await apiGet(of, "/api/hub/selections?due=1")).body);
    await shot(of, "sel-office-company-due", false);

    // ======================= client (phone) =======================
    const cl = await login(b, "client", true);
    await openSel(cl, "/hub");
    check("client: Selections in their menu (something is shared)", await tabShown(cl));
    let t = await secText(cl);
    check("client: shared selections only (no internal one)", t.includes("Kitchen faucet") && t.includes("Pendant lights") && !t.includes("INTERNAL-ONLY") && !t.includes("Pantry"));
    check("client: priced options only (C with no price hidden)", t.includes("Delta Trinsic") && t.includes("Moen Align") && !t.includes("Kohler"));
    check("client: never our cost or its note", !/333\.33|Made-up supplier quote|Our cost/.test(t));
    check("client: allowance and per-option over/under", t.includes("Kitchen fixtures (made-up), $517.83") && t.includes("$94.58 over allowance") && t.includes("$66.46 under allowance"));
    check("client: reminder notice on top", t.includes("need your choice soon") && t.includes("Faucet choice needed"));
    check("client: running total before approving", t.includes("Nothing approved yet"));
    check("client: phone, no sideways scroll", await wideOk(cl));
    await shot(cl, "sel-client-phone");
    // review the exact words, then Approve (double click → one record)
    await card(cl, "Kitchen faucet").locator("button", { hasText: "Choose option A" }).click();
    await cl.waitForFunction(() => { const q = document.querySelector(".ub-sel-dlg.on .quote"); return q && /I approve/.test(q.textContent); }, null, { timeout: 10000 }).catch(() => {});
    const words = await cl.locator(".ub-sel-dlg.on .quote").innerText().catch(() => "");
    check("client: review shows the exact words", /^I approve Option A: Delta Trinsic, Delta 9159-BL-DST, Matte Black, 1 ea × \$612\.41 = \$612\.41\. This is \$94\.58 over the "Kitchen fixtures \(made-up\)" allowance \(\$517\.83\)\./.test(words), words);
    await shot(cl, "sel-client-phone-review", false);
    await cl.locator(".ub-sel-dlg.on button.pri").dblclick(); await sleep(2500);
    check("client: one approval record (double click)", sql(`select count(*)||'|'||min(how)||'|'||min(person_name) from selection_approvals where selection_id='${s1}'`) === "1|portal|Carla Client");
    check("client: record keeps the words they saw", sql(`select review_text from selection_approvals where selection_id='${s1}'`) === words.trim());
    const co = sql(`select data::text from hub_docs where company_id='${CO}' and parent='projects/${REF}/changeOrders' and doc_id like 'sel-%'`);
    check("client: one change-order draft, Identified, $94.58, markup Needs input", co.split("\n").length === 1 && /"status": ?"identified"/.test(co) && /"amount": ?94\.58/.test(co) && /Markup: Needs input/.test(co) && /DRAFT/.test(co), co.slice(0, 200));
    await openSel(cl, "/hub");
    t = await secText(cl);
    check("client: approved, running total $94.58 over", t.includes("Approved by Carla Client") && t.includes("$94.58 over your allowances"));
    await shot(cl, "sel-client-phone-approved");
    // refused by API: the internal one, a second approval, another option
    const s3 = selId("Pantry tile (internal)"), o3 = sql(`select id from selection_options where selection_id='${s3}'`);
    api = await apiPost(cl, "/api/portal/selections", { action: "approve", selection: s3, option: o3, lang: "en", idem: "rehearsal-int-0001" });
    check("client: can't approve an internal selection", api.status >= 400 && sql(`select count(*) from selection_approvals where selection_id='${s3}'`) === "0", api.body);
    api = await apiPost(cl, "/api/portal/selections", { action: "approve", selection: s1, option: oB, lang: "en", idem: "rehearsal-again-01" });
    check("client: can't approve again once approved", api.status >= 400, api.body);
    api = await apiPost(cl, "/api/hub/selections", { action: "share", id: s3, on: true });
    check("client: staff API refused", api.status >= 400 && sql(`select shared from selections where id='${s3}'`) === "f", api.body);
    const clD = await login(b, "client");
    await openSel(clD, "/hub"); await shot(clD, "sel-client-desktop");
    check("client: desktop shows the record", (await secText(clD)).includes("Approved by Carla Client"));

    // ======================= office: record, approve for client, order list, reopen =======================
    await openSel(of);
    t = await secText(of);
    check("office: record + change-order draft shown", t.includes("Approved by Carla Client") && t.includes("Change-order draft $94.58, status Identified (not sent)"));
    await card(of, "Pendant lights").locator("button", { hasText: "Approve for client" }).click(); await sleep(1500);
    r = await dlg(of, { note: "" });
    check("office: approving for the client needs a note", r.open && /how the client told you/i.test(r.err), r.err);
    r = await dlg(of, { note: "Phone call 12/09, talked to Carla (made-up)" });
    const s2 = selId("Pendant lights");
    check("office: approved on the client's behalf", !r.open && sql(`select how||'|'||note from selection_approvals where selection_id='${s2}'`) === "office_on_behalf|Phone call 12/09, talked to Carla (made-up)", r.err);
    check("office: upgrade draft = full price ($1,543.29)", /"amount": ?1543\.29/.test(sql(`select string_agg(data::text, ' ') from hub_docs where company_id='${CO}' and parent='projects/${REF}/changeOrders' and doc_id like 'sel-%'`)));
    await of.locator("#v-selections .ub-sel-seg button", { hasText: "Order list" }).click(); await sleep(600);
    t = await secText(of);
    check("office: order list has both approved items", t.includes("Kitchen faucet") && t.includes("Pendant lights") && t.includes("To order"));
    await shot(of, "sel-office-orderlist", false);
    await card(of, "Kitchen · Kitchen faucet").locator("button", { hasText: "Update status" }).click(); await sleep(300);
    r = await dlg(of, { status: "ordered", date: "2026-12-10", orderNo: "PO-REH-1" });
    check("office: marked ordered", !r.open && sql(`select status||'|'||order_no from selection_purchasing where selection_id='${s1}'`) === "ordered|PO-REH-1", r.err);
    await of.locator("#v-selections .ub-sel-seg button", { hasText: "Sheet" }).click(); await sleep(600);
    check("office: an ordered item can't be reopened (no button)", await card(of, "Kitchen faucet").locator("button", { hasText: "Reopen" }).count() === 0);
    await card(of, "Pendant lights").locator("button", { hasText: "Reopen" }).click(); await sleep(300);
    r = await dlg(of, { reason: "" });
    check("office: reopen needs a reason", r.open, r.err);
    r = await dlg(of, { reason: "Client asked to see brass too (made-up)" });
    check("office: reopened, record kept", !r.open && sql(`select status from selections where id='${s2}'`) === "open" && sql(`select count(*) from selection_approvals where selection_id='${s2}'`) === "2", r.err);
    api = await apiPost(of, "/api/hub/selections", { action: "option", project: REF, selection: s1, id: sql(`select id from selection_options where selection_id='${s1}' and name='Delta Trinsic'`), data: { name: "Delta Trinsic", qty: 1, price: 1.00 } });
    check("office: the approved option's price is locked", api.status === 400 && /locked|record|Reopen/i.test(api.body), api.body);
    check("office: approvals can't be changed (database)", (() => { try { sql(`update selection_approvals set note = 'x' where selection_id='${s1}'`); return false; } catch (e) { return true; } })());
    // the schedule moves: needed-by changed shows until the office says OK
    sql(`update hub_docs set data = jsonb_set(data, '{start}', '"2027-01-11"') where company_id='${CO}' and path='projects/${REF}/phases/ph1'`);
    await openSel(of);
    check("office: 'the schedule moved' shows the new needed-by", (await card(of, "Kitchen faucet").innerText()).includes("The schedule moved"),
      (await card(of, "Kitchen faucet").innerText()).slice(0, 200) + " | " + sql(`select phase_id||'|'||coalesce(phase_seen::text,'-')||'|'||coalesce(private.sel_phase_start(s)::text,'-') from selections s where id='${s1}'`));
    await card(of, "Kitchen faucet").locator("button", { hasText: "OK" }).click(); await sleep(1500);
    check("office: OK clears it", !(await card(of, "Kitchen faucet").innerText()).includes("The schedule moved"));
    check("office: print view of the record", await (async () => { await of.evaluate(() => { window.print = () => {}; }); await card(of, "Kitchen faucet").locator("button", { hasText: "Print record" }).click(); await sleep(300);
      const x = await of.locator("#ub-sel-print").innerText().catch(() => ""); await of.evaluate(() => dispatchEvent(new Event("afterprint"))); return x.includes("Selection record: Kitchen faucet") && x.includes("I approve Option A"); })());
    const ofP = await login(b, "office", true);
    await openSel(ofP); check("office: phone, no sideways scroll", await wideOk(ofP)); await shot(ofP, "sel-office-phone");
    await card(ofP, "Kitchen faucet").locator("button", { hasText: "Edit selection" }).click(); await sleep(500); await shot(ofP, "sel-office-phone-sheet", false); await closeDlg(ofP);

    // ======================= field (no money switch) =======================
    sql(`update company_members set money = false where company_id='${CO}' and user_id = (select id from auth.users where email='field@rehearsal.test')`);
    for (const [who, phone] of [["field", false], ["field", true]]) {
      const f = await login(b, who, phone);
      await openSel(f);
      t = await secText(f);
      check(`field${phone ? " (phone)" : ""}: approved items only, no prices`, t.includes("Kitchen faucet") && t.includes("Delta Trinsic") && !t.includes("Pendant lights") && !PRICE.test(t) && !t.includes("Moen Align"), t.slice(0, 200));
      if (!phone) {
        api = await apiGet(f, "/api/hub/selections?project=" + REF);
        check("field: API is the no-price view", api.json && api.json.mode === "field" && !PRICE.test(api.body.replace(/"photos":\[[^\]]*\]/g, "")), api.body.slice(0, 200));
        api = await apiPost(f, "/api/hub/selections", { action: "share", id: s3, on: true });
        check("field: can't share", api.status === 403, api.body);
        api = await apiGet(f, "/api/hub/selections?due=1");
        check("field: no due list (money)", api.status === 403, api.body);
      }
      await shot(f, phone ? "sel-field-phone" : "sel-field-desktop");
    }

    // ======================= sub (Sam installs the faucet; Volt nothing) =======================
    for (const phone of [true, false]) {
      const s = await login(b, "sub", phone);
      await openSel(s, "/hub");
      t = await secText(s);
      check(`sub${phone ? " (phone)" : ""}: Selections shown, only the item it installs, no prices`, await tabShown(s) && t.includes("Kitchen faucet") && !t.includes("Pendant") && !PRICE.test(t), t.slice(0, 200));
      await shot(s, phone ? "sel-sub-phone" : "sel-sub-desktop");
    }
    const v = await login(b, "sub2");
    await openSel(v, "/hub");
    api = await apiGet(v, `/api/portal/selections?c=${CO}&project=${REF}`);
    check("other sub (Volt): no Selections, nothing from the API", !(await tabShown(v)) && api.json && Array.isArray(api.json.selections) && api.json.selections.length === 0, api.body);

    // ======================= architect: off, then on =======================
    const ar = await login(b, "architect");
    await openSel(ar, "/hub");
    api = await apiGet(ar, `/api/portal/selections?c=${CO}&project=${REF}`);
    check("architect (off): no tab, nothing from the API", !(await tabShown(ar)) && JSON.stringify(api.json) === '{"selections":[]}', api.body);
    const tok = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify({ email: "office@rehearsal.test", password: PASS }) })).json();
    const sw = await fetch(`${API}/rest/v1/rpc/portal_save_screens`, { method: "POST", headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, authorization: `Bearer ${tok.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ p_portal: portals.arch, p_screens: [{ screen: "overview", fields: [] }, { screen: "selections", fields: [] }] }) });
    check("office switches Selections on for the architect", sw.ok, await sw.text());
    for (const phone of [false, true]) {
      const a2 = await login(b, "architect", phone);
      await openSel(a2, "/hub");
      t = await secText(a2);
      check(`architect (on${phone ? ", phone" : ""}): approved items, no prices`, await tabShown(a2) && t.includes("Kitchen faucet") && !PRICE.test(t) && !t.includes("Pantry"), t.slice(0, 200));
      await shot(a2, phone ? "sel-architect-phone" : "sel-architect-desktop");
    }

    // ======================= another company =======================
    for (const phone of [false, true]) {
      const x = await login(b, "outsider", phone);
      api = await apiGet(x, "/api/hub/selections?project=" + REF);
      const leak = PRICE.test(api.body) || /Kitchen faucet/.test(api.body);
      if (!phone) {
        check("other company: staff API gives nothing", !leak, api.body);
        api = await apiGet(x, `/api/portal/selections?c=${CO}&project=${REF}`);
        check("other company: portal API gives nothing", JSON.stringify(api.json) === '{"selections":[]}', api.body);
        const ph = sql(`select photo_ids[1] from selection_options where selection_id='${s1}' and name='Delta Trinsic'`);
        const st = (await x.request.get(BASE + "/_blob/" + ph + "?p=" + P, { maxRedirects: 0 })).status();
        check("other company: can't open the option photo", st === 404, st);
        api = await apiPost(x, "/api/portal/selections", { action: "approve", selection: s3, option: o3, lang: "en", idem: "rehearsal-out-0001" });
        check("other company: can't approve", api.status >= 400 && sql(`select count(*) from selection_approvals where selection_id='${s3}'`) === "0", api.body);
      }
      await x.goto(BASE + "/hub#selections").catch(() => {}); await sleep(2500);
      await shot(x, phone ? "sel-other-company-phone" : "sel-other-company-desktop");
    }
    // signed out
    const anon = await (await b.newContext()).newPage();
    const so = await anon.request.get(BASE + "/api/hub/selections?project=" + REF, { maxRedirects: 0 });
    check("signed out: refused", so.status() >= 300 && !/Kitchen faucet/.test(await so.text()), so.status());

    // Spanish words for the client
    sql(`update profiles set lang = 'es' where email = 'client@rehearsal.test'`);
    const ce = await login(b, "client", true);
    await openSel(ce, "/hub");
    t = await secText(ce);
    check("client in Spanish: the screen is in Spanish", t.includes("Selecciones") && t.includes("Sus elecciones hasta ahora"), t.slice(0, 160));
    await shot(ce, "sel-client-phone-es");
    sql(`update profiles set lang = null where email = 'client@rehearsal.test'`);
  } catch (e) {
    check("suite ran to the end", false, e.stack || e.message);
  } finally {
    await b.close();
  }
  cleanup();
  const n = res.filter(Boolean).length;
  console.log(`\nselections: ${n}/${res.length} passed`);
  process.exit(n === res.length ? 0 : 1);
})();
