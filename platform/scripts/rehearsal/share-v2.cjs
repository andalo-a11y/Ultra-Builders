// Rehearsal: share builder v2 (owner decisions 2026-12-07; plan docs/adr/plan-share-builder-v2.md; migration 0022).
// MADE-UP data only. The owner builds a page per person or group (client side, Sam's Electric, Volt Plumbing) with
// section switches, item choice, field checkboxes, a live preview and one Save; marks who each item is for; turns
// cost-plus on. Then, from each guest's point of view: the client sees sent change orders, sent draws and reimbursable
// invoices without markup, fee, check numbers or payment proof; each sub sees only its own bills and change orders
// and never draws, estimates or the budget; outsider@ and field2@ (staff without money) get nothing through the
// guest pages, the /api endpoints or the file links. Screenshots at deviceScaleFactor 1, desktop and 390px wide.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const BASE = "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = process.env.SHARE_V2_SHOTS || DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres", API = "http://127.0.0.1:54321";
const SECRET = process.env.REHEARSAL_SECRET, PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge", CO = "11111111-1111-1111-1111-111111111111";
const SAM = "Sam's Electric", VOLT = "Volt Plumbing";
// things that must never reach a guest
const NEVER = ["CHK-99117", "MARKUP-SECRET", "LOAN-4471", "Draft draw", "Fee 12%", "Bobby Crewmember", "dropbox.com", "PROOF-IMG", "GC fee"];
const leaks = (t) => NEVER.filter((x) => t.includes(x));

async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, REF);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const blob = async (p, id) => (await p.request.get(`${BASE}/_blob/${id}?p=${P}`, { maxRedirects: 0 })).status();
const status = async (p, url) => (await p.request.get(BASE + url, { maxRedirects: 0 })).status();
const text = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
const tabs = async (p) => (await p.locator(".tabs a").allInnerTexts()).map((x) => x.trim());
async function upload(id, name, type) {
  const body = type === "application/pdf" ? Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") : require("fs").readFileSync(__dirname + "/photo.png");
  const r = await fetch(`${API}/storage/v1/object/hub-files/${CO}/${id}`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": type, "x-upsert": "true" }, body });
  if (!r.ok) throw new Error("upload failed " + r.status + " " + (await r.text()));
  sql(`insert into hub_files (company_id, id, name, content_type, size_bytes, money, stored) values ('${CO}','${id}','${name}','${type}',${body.length},true,true)
       on conflict (company_id, id) do update set stored = true, money = true`);
}
const fid = () => crypto.randomBytes(16).toString("hex");
const DOC = (coll, id, data) => `('${CO}','projects/${REF}/${coll}/${id}','projects/${REF}/${coll}','${id}','${JSON.stringify(data).replace(/'/g, "''")}',${["changeOrders", "draws", "invoices", "estimates"].includes(coll)})`;
let oldProject = "";
const clean = () => {
  sql(`delete from hub_portals where project_id = '${P}'`);
  sql(`delete from view_shares where project_id = '${P}' and page like 'hub-%'`);
  sql(`delete from hub_item_tags where project_id = '${P}' and (doc_id like 'v2_%' or page = 'hub-punch')`);
  sql(`delete from hub_docs where company_id = '${CO}' and doc_id like 'v2_%'`);
  sql(`update projects set cost_plus = false where id = '${P}'`);
  if (oldProject) sql(`update hub_docs set data = '${oldProject.replace(/'/g, "''")}' where path = 'projects/${REF}'`);
};

(async () => {
  require("fs").mkdirSync(SH, { recursive: true });
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`);
  // the client (guests.cjs/shares.cjs make the same person; make it here too so this suite runs on its own)
  let client = sql(`select coalesce((select id::text from auth.users where email='client@rehearsal.test'), '')`);
  if (!client) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "client@rehearsal.test", password: PASS, email_confirm: true, user_metadata: { full_name: "Carla Client" } }) });
    client = (await r.json()).id;
    sql(`insert into profiles(id, full_name, email) values ('${client}', 'Carla Client', 'client@rehearsal.test') on conflict (id) do update set full_name = excluded.full_name`);
  }
  sql(`insert into project_guests(project_id, user_id, company_id, role, invited_by) values ('${P}', '${client}', '${CO}', 'client', '${owner}') on conflict do nothing`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  oldProject = sql(`select data::text from hub_docs where path = 'projects/${REF}'`);
  clean(); oldProject = sql(`select data::text from hub_docs where path = 'projects/${REF}'`);

  // made-up money records
  const INV_LUMBER = fid(), PROOF = fid(), INV_SAM = fid(), INV_VOLT = fid();
  await upload(INV_LUMBER, "lumber-invoice.pdf", "application/pdf");
  await upload(PROOF, "PROOF-IMG-check.png", "image/png");
  await upload(INV_SAM, "sams-invoice.pdf", "application/pdf");
  await upload(INV_VOLT, "volt-invoice.pdf", "application/pdf");
  const att = (id, name, kind, type = "application/pdf") => ({ id, name, kind, contentType: type, url: `/_blob/${id}` });
  sql(`update hub_docs set data = data || '{"categories":[{"id":"framing","name":"Framing","budget":60000},{"id":"elec","name":"Electrical","budget":20000},{"id":"gc","name":"General Conditions & GC Fee","budget":15000}],"loanNumber":"LOAN-4471","markup":"Fee 12%"}' where path = 'projects/${REF}'`);
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values
    ${DOC("changeOrders", "v2_co1", { number: 11, description: "Add skylight over stair", amount: 4200, status: "approved", signedOn: "2026-12-02", notes: "MARKUP-SECRET 15% on this one" })},
    ${DOC("changeOrders", "v2_co2", { number: 12, description: "Idea we only noted", amount: 900, status: "identified" })},
    ${DOC("changeOrders", "v2_co3", { number: 13, description: "Panel upgrade to 400A", amount: 1800, status: "submitted" })},
    ${DOC("changeOrders", "v2_co4", { number: 14, description: "Second water heater", amount: 2600, status: "submitted" })},
    ${DOC("draws", "v2_d1", { number: 1, status: "funded", requestedDate: "2026-11-01", requestedAmount: 50000, fundedDate: "2026-11-10", fundedAmount: 50000, notes: "LOAN-4471" })},
    ${DOC("draws", "v2_d2", { number: 2, status: "submitted", requestedDate: "2026-12-01", requestedAmount: 32000 })},
    ${DOC("draws", "v2_d3", { number: 3, status: "draft", requestedAmount: 9999, notes: "Draft draw" })},
    ${DOC("invoices", "v2_i1", { vendor: "Example Lumber Yard", invoiceNo: "L-77", invoiceDate: "2026-11-20", amount: 9000, paidAmount: 9000, paidDate: "2026-11-25", method: "check", reference: "CHK-99117", category: "framing", drawId: "v2_d2", notes: "MARKUP-SECRET", attachments: [att(INV_LUMBER, "lumber-invoice.pdf", "invoice"), att(PROOF, "PROOF-IMG-check.png", "payment", "image/png")] })},
    ${DOC("invoices", "v2_i2", { vendor: SAM, invoiceNo: "S-5", invoiceDate: "2026-11-22", amount: 1800, paidAmount: 1800, paidDate: "2026-11-30", method: "check", reference: "CHK-99117", category: "elec", drawId: "v2_d2", attachments: [att(INV_SAM, "sams-invoice.pdf", "invoice")] })},
    ${DOC("invoices", "v2_i3", { vendor: VOLT, invoiceNo: "V-9", invoiceDate: "2026-11-28", amount: 2500, category: "framing", attachments: [att(INV_VOLT, "volt-invoice.pdf", "invoice")] })},
    ${DOC("invoices", "v2_i4", { vendor: "Ultra Builders", invoiceNo: "FEE", invoiceDate: "2026-11-28", amount: 3100, category: "gc", notes: "GC fee" })},
    ${DOC("estimates", "v2_e1", { vendor: "Example Lumber Yard", amount: 41000, category: "framing", status: "accepted" })},
    ${DOC("estimates", "v2_e2", { vendor: "Ultra Builders", amount: 9000, category: "gc", status: "accepted", notes: "GC fee" })}`);
  const punch = sql(`select doc_id || '|' || (data->>'title') from hub_docs where parent = 'projects/${REF}/punch' order by doc_id`).split("\n").map((x) => x.split("|"));
  sql(`update hub_docs set data = jsonb_set(data, '{assignees}', '["Bobby Crewmember"]') where parent = 'projects/${REF}/punch'`);
  check("Existing punch items start Internal", sql(`select count(*) from hub_docs d where parent = 'projects/${REF}/punch'
      and not exists (select 1 from hub_item_tags t where t.project_id = '${P}' and t.page = 'hub-punch' and t.doc_id = d.doc_id and t.shared_with <> 'internal')`) === String(punch.length));

  const b = await chromium.launch();
  const o = await login(b, "owner");
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1500);
  check("Builder opens with “Choose who to share with”", await o.getByText("Choose who to share with").count() === 1);

  // ---- mark who each item is for (punch: 1st → client side, 2nd → Sam's Electric; CO 13 → Sam's, CO 14 → Volt; bills by vendor)
  const tagPanel = o.locator('section[aria-label="Who each item is for"]');
  const tag = async (section, titles, sw, org) => {
    await tagPanel.locator(".chip-choice", { hasText: section }).click(); await sleep(200);
    for (const t of titles) await tagPanel.locator("label.row", { hasText: t }).locator("input").check();
    if (org !== undefined) await tagPanel.getByLabel("Sub company").selectOption(org);
    await tagPanel.getByLabel("Shared with").selectOption(sw);
    await tagPanel.getByRole("button", { name: /^Apply to/ }).click(); await sleep(1500);
  };
  await tag("Punch list", [punch[0][1]], "client", "");
  await tag("Punch list", [punch[1][1]], "subs", SAM);
  await tag("Change orders", ["Panel upgrade"], "subs", SAM);
  await tag("Change orders", ["Second water heater"], "subs", VOLT);
  await tagPanel.locator(".chip-choice", { hasText: "Invoices & bills" }).click(); await sleep(200);
  await tagPanel.getByLabel("Sub company").selectOption(SAM);
  await tagPanel.getByRole("button", { name: /Tick bills whose vendor is exactly/ }).click();
  await tagPanel.getByLabel("Shared with").selectOption("subs");
  await tagPanel.getByRole("button", { name: /^Apply to 1 item/ }).click(); await sleep(1500);
  await tag("Invoices & bills", ["Volt Plumbing #V-9"], "subs", VOLT);
  check("Tags saved in the database", sql(`select string_agg(page || ':' || doc_id || ':' || shared_with || ':' || coalesce(sub_org, '-'), ' ' order by page, doc_id) from hub_item_tags where project_id = '${P}' and shared_with <> 'internal'`)
    === `hub-changeorders:v2_co3:subs:${SAM} hub-changeorders:v2_co4:subs:${VOLT} hub-invoices:v2_i2:subs:${SAM} hub-invoices:v2_i3:subs:${VOLT} hub-punch:${punch[0][0]}:client:- hub-punch:${punch[1][0]}:subs:${SAM}`,
    sql(`select string_agg(page || ':' || doc_id || ':' || shared_with || ':' || coalesce(sub_org, '-'), ' ' order by page, doc_id) from hub_item_tags where project_id = '${P}' and shared_with <> 'internal'`));

  const openAdd = async () => { const btn = o.getByRole("button", { name: /Person or company/ }); if (await btn.getAttribute("aria-expanded") !== "true") await btn.click(); await sleep(300); };
  // ---- page 1: everyone on the client side
  await openAdd();
  await o.getByLabel("New page for").selectOption({ label: "Everyone on the client side" }); await sleep(800);
  const sec = (label) => o.locator(`section.sb2-sec[aria-label="${label}"]`);
  check("Money sections start off", !(await o.getByLabel("Share Change orders").isChecked()) && !(await o.getByLabel("Share Draws").isChecked()));
  check("Invoices locked while cost-plus is off", await o.getByLabel("Share Invoices & bills").isDisabled() && (await sec("Invoices & bills").innerText()).includes("cost-plus"));
  const lockTxt = await sec("Punch list").innerText();
  check("Locked rows shown (crew names on punch)", lockTxt.includes("Assigned crew member"), lockTxt.slice(0, 600));
  await o.getByLabel("Share Change orders").check(); await o.getByLabel("Share Draws").check(); await sleep(300);
  check("Every field shows as a checkbox", await sec("Draws").locator(".sb2-fields input[type=checkbox]:not([disabled])").count() === 4);
  check("Locked rows on money (markup, loan number)", (await sec("Draws").innerText()).includes("Markup / fee %") && (await sec("Draws").innerText()).includes("Loan number"));
  await o.getByLabel("Client reimburses costs (cost-plus)").click(); await sleep(3000);
  check("Cost-plus switch saved", sql(`select cost_plus from projects where id = '${P}'`) === "t");
  await o.getByLabel("Share Invoices & bills").check(); await o.getByLabel("Share Estimates").check(); await o.getByLabel("Share Budget vs spent").check(); await sleep(300);
  check("Summary sentence names the money sections", /will see: .*Change orders \(money\).*Draws \(money\).*Nothing else\./.test(await o.locator(".sb2-summary, p").filter({ hasText: "will see" }).first().innerText()));
  await sleep(2500);
  const pv = await o.locator("#sb2-preview").innerText();
  check("Live preview: approved CO, both sent draws, the lumber invoice", pv.includes("Add skylight over stair") && pv.includes("Draw 1") && pv.includes("Draw 2") && pv.includes("Example Lumber Yard"), pv.slice(0, 300));
  check("Live preview: no noted CO, no draft draw, no sub-linked CO", !pv.includes("Idea we only noted") && !pv.includes("Draw 3") && !pv.includes("Panel upgrade"));
  check("Live preview: nothing locked leaks", leaks(pv).length === 0, leaks(pv).join(","));
  await o.getByRole("button", { name: "Save" }).first().click(); await sleep(2500);
  check("Saved: one portal, 8 sections (schedule, punch, documents + 5 money)", sql(`select count(*) from view_shares s join hub_portals h on h.id = s.portal_id where h.project_id = '${P}' and h.audience = 'clients'`) === "8");
  await o.screenshot({ path: SH + "owner-client-page-desktop.png", fullPage: true });

  // ---- page 2: Sam's Electric (sub)
  await openAdd();
  await o.getByLabel("New page for").selectOption({ label: `${SAM} (sub)` }); await sleep(800);
  check("Sub page: draws, estimates and budget are locked", await o.getByLabel("Share Draws").isDisabled() && await o.getByLabel("Share Estimates").isDisabled() && await o.getByLabel("Share Budget vs spent").isDisabled()
    && (await sec("Draws").innerText()).includes("Subs never see draws"));
  await o.getByLabel("Share Change orders").check(); await o.getByLabel("Share Invoices & bills").check(); await sleep(300);
  const subFields = (await sec("Invoices & bills").locator(".sb2-fields").innerText());
  check("Sub page: bills offer only amount and paid", subFields.includes("Amount") && subFields.includes("Paid") && !subFields.includes("Vendor") && !subFields.includes("Invoice PDF"), subFields);
  await sleep(2500);
  const spv = await o.locator("#sb2-preview").innerText();
  check("Sub preview: only Sam's bill and CO", spv.includes("Panel upgrade") && spv.includes("S-5") && !spv.includes("Second water heater") && !spv.includes("V-9") && !spv.includes("Lumber"), spv.slice(0, 300));
  await o.getByRole("button", { name: "Save" }).first().click(); await sleep(2500);

  // ---- page 3: Volt Plumbing (sub)
  await openAdd();
  await o.getByLabel("New page for").selectOption({ label: `${VOLT} (sub)` }); await sleep(800);
  await o.getByLabel("Share Change orders").check(); await o.getByLabel("Share Invoices & bills").check(); await sleep(300);
  await o.getByRole("button", { name: "Save" }).first().click(); await sleep(2500);
  check("Three pages saved", sql(`select count(*) from hub_portals where project_id = '${P}'`) === "3");
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // ---- the client
  const c = await login(b, "client");
  await c.goto(BASE + `/projects/${P}`); await sleep(1500);
  const ct = await tabs(c);
  check("Client: tabs for the shared sections", ["Change orders", "Draws", "Invoices & bills", "Estimates", "Budget vs spent", "Punch list"].every((t) => ct.includes(t)), ct.join(","));
  let all = "";
  for (const pg of ["hub-punch", "hub-changeorders", "hub-draws", "hub-invoices", "hub-estimates", "hub-budget"]) {
    await c.goto(BASE + `/projects/${P}/shared/${pg}`); await sleep(1200); all += " " + await text(c);
    if (pg === "hub-draws" || pg === "hub-invoices") await c.screenshot({ path: SH + `client-${pg}-desktop.png`, fullPage: true });
  }
  check("Client: punch shows only the item marked for the client", all.includes(punch[0][1]) && !all.includes(punch[1][1]));
  check("Client: approved CO with amount and date signed", all.includes("Add skylight over stair") && all.includes("4,200") && /Dec(ember)? 2|12\/2\/2026|2026-12-02/.test(all));
  check("Client: never the noted CO or a sub's CO", !all.includes("Idea we only noted") && !all.includes("Panel upgrade") && !all.includes("Second water heater"));
  check("Client: draws 1 and 2, never the draft", all.includes("Draw 1") && all.includes("Draw 2") && !all.includes("Draw 3") && !all.includes("9,999"));
  check("Client: invoices with vendor and amount", all.includes("Example Lumber Yard") && all.includes("9,000"));
  check("Client: no fee lines (GC fee category / fee invoice)", !all.includes("General Conditions") && !all.includes("3,100"));
  check("Client: no locked value anywhere", leaks(all).length === 0, leaks(all).join(","));
  check("Client: opens the invoice PDF", await blob(c, INV_LUMBER) === 302);
  check("Client: payment proof image stays closed", await blob(c, PROOF) === 404);
  check("No page errors (client)", !c.errs.length, c.errs.join(" | ").slice(0, 300));
  const cph = await login(b, "client", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await cph.goto(BASE + `/projects/${P}/shared/hub-draws`); await sleep(1500);
  check("Client phone: fits 390px", (await cph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await cph.screenshot({ path: SH + "client-hub-draws-390.png", fullPage: true });

  // ---- sub@ (Sam's Electric)
  const s = await login(b, "sub");
  await s.goto(BASE + `/projects/${P}`); await sleep(1500);
  const st = await tabs(s);
  check("Sam's: Change orders and Invoices & bills tabs, no Draws / Estimates / Budget", st.includes("Change orders") && st.includes("Invoices & bills") && !st.includes("Draws") && !st.includes("Estimates") && !st.includes("Budget vs spent"), st.join(","));
  let sAll = "";
  for (const pg of ["hub-changeorders", "hub-invoices"]) { await s.goto(BASE + `/projects/${P}/shared/${pg}`); await sleep(1200); sAll += " " + await text(s); }
  await s.screenshot({ path: SH + "sub-sams-bills-desktop.png", fullPage: true });
  check("Sam's: own CO and own bill (amount, paid)", sAll.includes("Panel upgrade") && sAll.includes("1,800") && /Paid/.test(sAll));
  check("Sam's: nobody else's CO or bill", !sAll.includes("Second water heater") && !sAll.includes("V-9") && !sAll.includes("2,500") && !sAll.includes("Lumber") && !sAll.includes("skylight"));
  check("Sam's: no locked value", leaks(sAll).length === 0, leaks(sAll).join(","));
  for (const pg of ["hub-draws", "hub-estimates", "hub-budget"]) {
    await s.goto(BASE + `/projects/${P}/shared/${pg}`); await sleep(800);
    const t = await text(s);
    check(`Sam's: direct URL ${pg} shows nothing of it`, !t.includes("Draw 1") && !t.includes("41,000") && !t.includes("Framing") && /Page not found/.test(t), t.slice(0, 120));
  }
  await s.goto(BASE + `/projects/${P}/shared/hub-punch`); await sleep(800);
  const sp = await text(s);
  check("Sam's: punch shows its own item only, not the client's", sp.includes(punch[1][1]) && !sp.includes(punch[0][1]));
  check("Sam's: no crew names on punch", !sp.includes("Bobby Crewmember"));
  check("Sam's: Volt's invoice PDF closed", await blob(s, INV_VOLT) === 404);
  check("Sam's: own invoice PDF closed too (subs get amount and paid only)", await blob(s, INV_SAM) === 404);
  check("Sam's: /api/hub/read gives no money", JSON.stringify(await (await s.request.get(`${BASE}/api/hub/read?parents=projects/${REF}/invoices|projects/${REF}/draws`)).json()).match(/CHK|9000|Lumber/) === null);
  check("Sam's: /api/export refused", (await status(s, "/api/export")) >= 400);
  const sph = await login(b, "sub", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await sph.goto(BASE + `/projects/${P}/shared/hub-invoices`); await sleep(1500);
  await sph.screenshot({ path: SH + "sub-sams-bills-390.png", fullPage: true });

  // ---- sub2@ (Volt Plumbing)
  const v = await login(b, "sub2");
  let vAll = "";
  for (const pg of ["hub-changeorders", "hub-invoices"]) { await v.goto(BASE + `/projects/${P}/shared/${pg}`); await sleep(1200); vAll += " " + await text(v); }
  await v.screenshot({ path: SH + "sub-volt-bills-desktop.png", fullPage: true });
  check("Volt: own CO and bill", vAll.includes("Second water heater") && vAll.includes("2,500"));
  check("Volt: never Sam's items or the client's", !vAll.includes("Panel upgrade") && !vAll.includes("S-5") && !vAll.includes("1,800") && !vAll.includes("skylight") && !vAll.includes("Lumber"));
  check("Volt: no locked value", leaks(vAll).length === 0, leaks(vAll).join(","));
  check("Volt: Sam's invoice PDF closed", await blob(v, INV_SAM) === 404);

  // ---- outsider@ (another company) and field2@ (our staff, not on the project, no money)
  const x = await login(b, "outsider");
  for (const u of [`/projects/${P}`, `/projects/${P}/shared/hub-invoices`, `/projects/${P}/shared/hub-draws`, `/projects/${P}/share`]) {
    await x.goto(BASE + u); await sleep(700); const t = await text(x);
    check(`Outsider: ${u} shows nothing`, !t.includes("Lumber") && !t.includes("Draw 1") && !t.includes("Granite") && !t.includes("skylight"), t.slice(0, 100));
  }
  check("Outsider: invoice PDF closed", await blob(x, INV_LUMBER) === 404);
  check("Outsider: /api/hub/read empty", JSON.stringify(await (await x.request.get(`${BASE}/api/hub/read?parent=projects/${REF}/invoices`)).json()) === "[]");
  const f2 = await login(b, "field2");
  await f2.goto(BASE + `/projects/${P}/share`); await sleep(800);
  check("field2: builder closed", await f2.getByText("Share this project").count() === 0);
  await f2.goto(BASE + `/projects/${P}/shared/hub-invoices`); await sleep(800);
  check("field2: guest pages closed to staff", !(await text(f2)).includes("Lumber"));
  const fr = JSON.stringify(await (await f2.request.get(`${BASE}/api/hub/read?parents=projects/${REF}/invoices|projects/${REF}/draws|projects/${REF}/changeOrders`)).json());
  check("field2: /api/hub/read gives no money records", !/Lumber|Draw|skylight|CHK/.test(fr), fr.slice(0, 160));
  check("field2: invoice PDF closed", await blob(f2, INV_LUMBER) === 404);
  check("field2: cannot read portals or tags through the API", sql(`select count(*) from hub_portals`) !== "0" && JSON.stringify(await (await f2.request.get(`${BASE}/api/hub/read?parent=projects/${REF}/estimates`)).json()) === "[]");

  // ---- phone builder
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + `/projects/${P}/share`); await sleep(1500);
  await ph.locator(".sb2-tabs button, [role=tablist] button").first().click().catch(() => {}); await sleep(1500);
  check("Phone: builder fits 390px", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await ph.screenshot({ path: SH + "owner-builder-390.png", fullPage: true });

  // ---- cost-plus off: the client loses invoices, estimates and budget right away
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1500);
  await o.getByLabel("Client reimburses costs (cost-plus)").click(); await sleep(3000);
  await c.goto(BASE + `/projects/${P}/shared/hub-invoices`); await sleep(1200);
  check("Cost-plus off: client no longer sees invoices", !(await text(c)).includes("Example Lumber Yard"));
  check("Cost-plus off: invoice PDF closed again", await blob(c, INV_LUMBER) === 404);
  await c.goto(BASE + `/projects/${P}`); await sleep(1000);
  const ct2 = await tabs(c);
  check("Cost-plus off: Draws and Change orders still there; Invoices, Estimates, Budget gone", ct2.includes("Draws") && ct2.includes("Change orders") && !ct2.includes("Invoices & bills") && !ct2.includes("Estimates") && !ct2.includes("Budget vs spent"), ct2.join(","));

  // ---- removing a page closes it at once
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1500);
  await o.locator("[role=tablist] button", { hasText: SAM }).click(); await sleep(800);
  await o.getByRole("button", { name: "Remove this page" }).click(); await o.getByRole("button", { name: "Press again to remove" }).click(); await sleep(2000);
  await s.goto(BASE + `/projects/${P}/shared/hub-changeorders`); await sleep(1000);
  check("Removed page: Sam's sees nothing any more", !(await text(s)).includes("Panel upgrade"));

  sql(`update hub_docs set data = data - 'assignees' where parent = 'projects/${REF}/punch'`);
  clean();
  sql(`delete from hub_files where company_id = '${CO}' and id in ('${INV_LUMBER}','${PROOF}','${INV_SAM}','${INV_VOLT}')`);
  sql(`update projects set hub_ref = ${oldRef ? `'${oldRef}'` : "null"} where id = '${P}'`);
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
