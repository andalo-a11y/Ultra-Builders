// Rehearsal: the Project Hub's Change Orders tab, every action (owner request 2026-12-07). Add (required parts, next
// number), edit amount / description / dates, every status (Identified → Notice Sent → Priced & Sent to Sign → Signed,
// and Rejected), the "notice due" and "work done, not signed" flags, the signed / not-signed totals, attach a file
// (an office-only money file), Overview and Company View, delete. Money stays hidden from field staff (refused and
// rolled back); the sub never reads Hub change orders and the share builder won't send them; on the website side a sub
// sees only the change orders shared with their own company; another company gets nothing. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, WEB_PROJ, CO_ID, sql, sleep, days, row, count, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("change-orders");
const P = (id) => `projects/${PROJ}/changeOrders/${id}`;
const idOf = (desc) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/changeOrders' and data->>'description' = ${H.lit(desc)} limit 1`);
const STATUS = [["notice", "Notice Sent"], ["submitted", "Priced & Sent to Sign"], ["approved", "Signed"], ["rejected", "Rejected"], ["identified", "Identified"]];
const WEB_TAG = "Rehearsal CO item";

// "Changes" (0041, owner OK 2026-12-09): Sam's Electric (sub@) and Volt Plumbing (sub2@) get sub portals on the project;
// office ticks Sam on a signed change order → Sam sees it with no price, Volt doesn't; field sees the list and the "new"
// number; phone layout in dark boxes. The old one-off guest rows for sub@ / sub2@ are put back afterwards.
const PRICES = /3,?150|275(\.00)?\b|9,?990|\$/;
// a portal page sometimes reloads itself right after sign-in (ERR_ABORTED): try once more
const go = async (p, url) => { try { return await p.goto(url); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(1000); return p.goto(url); } };
const apiGet = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t }; }, url);
async function changesForFieldAndSubs(b, of) {
  const old = { guests: sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where company_id = '${CO_ID}' and portal_id is null and user_id in (select id from auth.users where email in ('sub@rehearsal.test','sub2@rehearsal.test'))) g`),
    ref: sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`) };
  const EMAILS = "('sub@rehearsal.test','sub2@rehearsal.test')";
  const cleanup = () => {
    sql(`delete from contacts where company_id = '${CO_ID}' and email in ${EMAILS}`);   // portals, their users and screens go with it
    sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ${EMAILS})`);
    for (const g of JSON.parse(old.guests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? H.lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict do nothing`);
    sql(`update projects set hub_ref = ${old.ref ? H.lit(old.ref) : "null"} where id = '${WEB_PROJ}'`);
  };
  let cleaned = false; process.on("exit", () => { if (!cleaned) try { cleanup(); } catch (e) {} });
  if (!sql(`select 1 from pg_proc where proname = 'co_field_list'`)) { check("Changes: database has 0041", false, "co_field_list missing"); return; }
  // two sub portals on the project (the way accepting the link leaves them: portal user + project guest row)
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ${EMAILS}`);
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ${EMAILS})`);
  sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'`);
  sql(`update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
  const portal = {};
  for (const [k, email, name, org, trade] of [["sam", "sub@rehearsal.test", "Sam Sub", "Sam's Electric", "Electrical"], ["volt", "sub2@rehearsal.test", "Vera Volt", "Volt Plumbing", "Plumbing"]]) {
    const c = sql(`insert into contacts (company_id, name, org, kind, trade, email) values ('${CO_ID}', ${H.lit(name)}, ${H.lit(org)}, 'sub', ${H.lit(trade)}, ${H.lit(email)}) returning id`).split("\n")[0];
    portal[k] = sql(`insert into portals (company_id, contact_id) values ('${CO_ID}', '${c}') returning id`).split("\n")[0];
    sql(`insert into portal_projects (portal_id, project_id, company_id) values ('${portal[k]}', '${WEB_PROJ}', '${CO_ID}')`);
    sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${portal[k]}', '${CO_ID}', 'overview', 'all', '{}')`);
    sql(`insert into portal_users (portal_id, user_id, company_id) select '${portal[k]}', id, '${CO_ID}' from auth.users where email = ${H.lit(email)}`);
    sql(`select private.portal_sync('${portal[k]}')`);
  }

  // ---- office: "Affects:" on the change order form ----
  await openTab(of, "changes");
  const addCo = async (desc, amt, status, tick) => {
    await of.locator("[data-add-co]").first().click(); await sleep(400);
    await of.fill("#co-desc", desc); await of.fill("#co-amt", amt); await of.selectOption("#co-status", status);
    await of.waitForSelector("#co-aff:not([hidden]) input[type=checkbox]", { timeout: 8000 }).catch(() => {});
    for (const t of tick) await of.locator("#co-aff label", { hasText: t }).locator("input").check();
    await of.locator("#co-save").click();
    return waitFor(() => idOf(desc));
  };
  await of.locator("[data-add-co]").first().click(); await sleep(400);
  await of.waitForSelector("#co-aff:not([hidden]) input[type=checkbox]", { timeout: 8000 }).catch(() => {});
  const offered = await of.locator("#co-aff label").allInnerTexts();
  check("Office: the form offers the project's subs under Affects", offered.length === 2 && offered.some((t) => /Sam's Electric/.test(t)) && offered.some((t) => /Volt Plumbing/.test(t)), JSON.stringify(offered));
  const affBg = await of.locator("#co-aff .ub-cof-subs").evaluate((e) => getComputedStyle(e).backgroundColor);
  check("…in a solid dark box", /^rgb\((\d+), (\d+), (\d+)\)$/.test(affBg) && affBg.match(/\d+/g).slice(0, 3).every((n) => +n < 60), affBg);
  await of.locator("#co-cancel").click(); await sleep(300);
  const k1 = await addCo("Rehearsal: reroute kitchen circuit", "3,150", "approved", ["Sam's Electric"]);
  const k2 = await addCo("Rehearsal: add hose bib", "275", "approved", []);
  const k3 = await addCo("Rehearsal: proposed panel move", "9,990", "submitted", ["Sam's Electric", "Volt Plumbing"]);
  const r1 = k1 && row(P(k1));
  check("Office ticks Sam's Electric on a signed change order: saved with the price", !!r1 && JSON.stringify(r1.affects) === JSON.stringify([portal.sam]) && r1.amount === 3150, JSON.stringify(r1 || {}).slice(0, 200));
  check("…a change order with nobody ticked has no subs", !!k2 && !((row(P(k2)) || {}).affects || []).length);
  await openCo(of, k1); await of.fill("#co-desc", "Rehearsal: reroute kitchen circuit to island"); await of.locator("#co-save").click();
  check("Editing without touching Affects keeps it", await waitFor(() => { const r = row(P(k1)) || {}; return r.description === "Rehearsal: reroute kitchen circuit to island" && JSON.stringify(r.affects) === JSON.stringify([portal.sam]); }));

  // ---- field staff (no money switch): the list and the "new" number ----
  const f = await login(b, "field");
  await openTab(f, "overview");
  await waitFor(async () => (await f.locator('.side-btn[data-tab="cofield"]').isVisible()), 8000);
  // the crew's menu (src/lib/menu-def.ts CREW_TOP) has Punch List on top; Changes sits in the Field group before Daily
  // Log (0042, plan docs/plans/navigation.md: Changes, Daily Logs, Closeout), Inspections (0046) and Closeout
  check("Field: Changes is in the Field part of the menu", await f.evaluate(() => { const c = document.querySelector('.side-btn[data-tab="cofield"]'), n = c && c.nextElementSibling; let k = n; while (k && (k.dataset.tab === "dailylog" || k.dataset.tab === "inspections")) k = k.nextElementSibling; return !!c && !c.classList.contains("ub-cof-off") && c.offsetParent !== null && !!k && k.dataset.tab === "closeout"; }));
  check("Office: Changes comes right after Punch List", await of.evaluate(() => { const t = [...document.querySelectorAll(".side-btn[data-tab]")].map((x) => x.dataset.tab), i = t.indexOf("cofield"); let j = i + 1; while (t[j] === "dailylog" || t[j] === "inspections") j++; return i > 0 && t[i - 1] === "punch" && t[j] === "closeout"; }));
  const nNew = await waitFor(async () => { const t = (await f.locator("#c-cof").textContent()) || ""; return t !== "0" && t; }, 8000);
  check("Field: the menu entry shows the number of new signed changes", nNew === "2", nNew);
  await H.tab(f, "cofield"); await sleep(1200);
  const ft = await f.locator("#v-cofield").innerText();
  check("Field: the list shows both signed change orders, marked New", /reroute kitchen circuit to island/.test(ft) && /add hose bib/.test(ft) && (await f.locator("#v-cofield .ub-cof-new").count()) === 2, ft.slice(0, 300));
  check("Field: no proposed change order and no price anywhere", !/proposed panel move/.test(ft) && !PRICES.test(ft), ft.slice(0, 300));
  check("Field: after opening, the new number goes away", await waitFor(async () => ((await f.locator("#c-cof").textContent()) === "0") && !(await f.locator("#c-cof").isVisible())));
  const fa = await apiGet(f, `/api/hub/cofield?project=${PROJ}`);
  check("Field: what the page gets has no amount or notes", fa.status === 200 && Array.isArray(fa.json && fa.json.rows) && fa.json.rows.length === 2 && !/amount|notes|markup|affects/i.test(fa.body) && !PRICES.test(fa.body), fa.body.slice(0, 200));
  const fo = await apiGet(f, `/api/hub/cofield?project=${PROJ}&options=1`);
  check("Field: can't list the subs for Affects", fo.status === 403, fo.status);
  const rf = await H.refusedViaPage(f, P(k2), "merge", { affects: [portal.volt] });
  check("Field: can't tick a sub (refused, unchanged)", rf.permission && rf.unchanged, rf.msg);

  // ---- subs: Sam sees only his, with no price; Volt sees nothing ----
  const s = await login(b, "sub");
  await go(s, H.BASE + "/hub#cofield"); await s.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {}); await sleep(2500);
  const st = await s.locator("#v-cofield").innerText().catch(() => "");
  check("Sam's Electric: a Changes screen with the change order that affects them", await s.locator('.side-btn[data-tab="cofield"]').isVisible() && /reroute kitchen circuit to island/.test(st), st.slice(0, 300));
  check("…and nothing else, and no price", !/hose bib|proposed panel move/.test(st) && !PRICES.test(st), st.slice(0, 300));
  const sa = await apiGet(s, `/api/portal/cofield?c=${CO_ID}&project=${PROJ}`);
  check("Sam: what the page gets is that one change order, no amount", sa.status === 200 && (sa.json.rows || []).length === 1 && sa.json.rows[0].id === k1 && !/amount|notes|markup|affects/i.test(sa.body) && !PRICES.test(sa.body), sa.body.slice(0, 200));
  const sh = await apiGet(s, `/api/hub/cofield?project=${PROJ}`);
  check("Sam: the staff list gives a sub nothing", !(sh.json && Array.isArray(sh.json.rows) && sh.json.rows.length), sh.body.slice(0, 120));
  const v = await login(b, "sub2");
  await go(v, H.BASE + "/hub#cofield"); await v.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {}); await sleep(2500);
  const vt = await v.locator("#v-cofield").innerText().catch(() => "");
  const va = await apiGet(v, `/api/portal/cofield?c=${CO_ID}&project=${PROJ}`);
  check("Volt Plumbing: no change orders (none affect them), no price", !/kitchen|hose bib|panel move/.test(vt) && !PRICES.test(vt) && va.status === 200 && (va.json.rows || []).length === 0, vt.slice(0, 200) + " | " + va.body.slice(0, 100));
  const x = await login(b, "outsider");
  const xa = await apiGet(x, `/api/portal/cofield?c=${CO_ID}&project=${PROJ}`), xh = await apiGet(x, `/api/hub/cofield?project=${PROJ}`);
  check("Other company: nothing from either list", !((xa.json && xa.json.rows) || []).length && !((xh.json && xh.json.rows) || []).length, xa.body.slice(0, 80) + " | " + xh.body.slice(0, 80));

  // ---- phone ----
  const sp = await login(b, "sub", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await go(sp, H.BASE + "/hub#cofield"); await sp.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {}); await sleep(2500);
  const look = await sp.evaluate(() => { const c = document.querySelector("#v-cofield .ub-cof-card"); if (!c) return null; const r = c.getBoundingClientRect(), cs = getComputedStyle(c), d = getComputedStyle(c.querySelector(".ub-cof-desc"));
    return { bg: cs.backgroundColor, color: d.color, fits: r.left >= 0 && r.right <= innerWidth + 1, wide: document.documentElement.scrollWidth <= innerWidth + 1 }; });
  const alpha = look && (look.bg.match(/rgba?\(([^)]+)\)/) || [, "0,0,0,0"])[1].split(",").map(Number);
  check("Phone: the card is a 95% dark box with white text and fits the screen", !!look && alpha.length >= 3 && alpha.slice(0, 3).every((n) => n < 60) && (alpha[3] === undefined || alpha[3] >= 0.9) && /255, 255, 255/.test(look.color) && look.fits && look.wide, JSON.stringify(look));
  await sp.screenshot({ path: H.SH + "changes-sub-phone.png" });
  const fp = await login(b, "field", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await openTab(fp, "cofield"); await sleep(1000);
  await fp.screenshot({ path: H.SH + "changes-field-phone.png" });
  check("Phone (field): the list shows without a sideways scroll", await fp.evaluate(() => !!document.querySelector("#v-cofield .ub-cof-card") && document.documentElement.scrollWidth <= innerWidth + 1));
  check("Changes: no page errors", ![f, s, v, sp, fp].some((p) => p.errs.length), [f, s, v, sp, fp].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  for (const k of [k1, k2, k3]) if (k) sql(`delete from hub_docs where company_id = '${CO_ID}' and path = ${H.lit(P(k))}`);
  cleanup(); cleaned = true;
}

async function openCo(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`#v-changes tr[data-open-co="${id}"]`).click(); await sleep(400); }

(async () => {
  H.wipe("changeOrders");
  sql(`delete from items where title like '${WEB_TAG}%'`);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "changes");
  check("Empty project explains change orders", (await o.getByText("No Change Orders Yet").count()) === 1);

  // ---- add ----
  await o.locator("[data-add-co]").first().click(); await sleep(400);
  check("A new change order gets number 1", (await o.locator("#co-no").inputValue()) === "1");
  await o.fill("#co-ident", ""); await o.locator("#co-save").click(); await sleep(300);
  const e0 = await errText(o, "#co-err");
  check("Saving empty asks what changed and when", /Describe what changed/.test(e0) && /date you found out/.test(e0), e0);
  await o.fill("#co-desc", "Owner moved the living room door"); await o.fill("#co-ident", days(-2)); await o.fill("#co-notice", days(3)); await o.fill("#co-amt", "2,450.00");
  await o.locator("#co-save").click();
  const c1 = await waitFor(() => idOf("Owner moved the living room door"));
  const r1 = c1 && row(P(c1));
  check("Owner adds a change order; it's saved as Identified", !!r1 && r1.number === "1" && r1.amount === 2450 && r1.status === "identified" && r1.noticeDue === days(3), JSON.stringify(r1 || {}).slice(0, 200));
  await sleep(600);
  check("…listed with 'Notice due in 3 days'", (await o.locator(`tr[data-open-co="${c1}"] .pill.overdue`, { hasText: "Notice due in 3 days" }).count()) === 1);
  check("…and counted in the side menu", (await o.locator("#c-co").textContent()) === "1");
  // second one gets the next number
  await o.locator("[data-add-co]").first().click(); await sleep(300);
  check("The next change order gets number 2", (await o.locator("#co-no").inputValue()) === "2");
  await o.fill("#co-desc", "Add blocking for grab bars"); await o.fill("#co-amt", "380"); await o.locator("#co-work").check(); await o.locator("#co-save").click();
  const c2 = await waitFor(() => idOf("Add blocking for grab bars"));
  await sleep(600);
  check("Work started but not signed is flagged", !!c2 && (await o.locator(`tr[data-open-co="${c2}"] .pill.overdue`, { hasText: "Work done, not signed" }).count()) === 1);

  // ---- edit ----
  await openCo(o, c1); await o.fill("#co-amt", "2600"); await o.fill("#co-desc", "Owner moved the living room door 3 ft"); await o.fill("#co-notes", "Per site walk"); await o.locator("#co-save").click();
  check("Edit amount, description and notes", await waitFor(() => { const r = row(P(c1)) || {}; return r.amount === 2600 && r.description === "Owner moved the living room door 3 ft" && r.notes === "Per site walk"; }));
  await sleep(500); await openCo(o, c1); await o.fill("#co-notice", days(-1)); await o.locator("#co-save").click(); await sleep(1200);
  check("A notice deadline that has passed shows 'Notice is late'", (row(P(c1)) || {}).noticeDue === days(-1) && (await o.locator(`tr[data-open-co="${c1}"] .pill.overdue`, { hasText: "Notice is late" }).count()) === 1);
  check("…and lands in Overview's Needs Attention", await (async () => { await H.tab(o, "overview"); await sleep(800); const t = await o.locator("#v-overview").innerText(); await H.tab(o, "changes"); return /Notice is late/.test(t); })());

  // ---- every status ----
  for (const [st, label] of STATUS) {
    await openCo(o, c1); await o.selectOption("#co-status", st); await o.locator("#co-save").click();
    const ok = await waitFor(() => (row(P(c1)) || {}).status === st); await sleep(500);
    check(`Status → ${label}: saved and shown`, ok && (await o.locator(`tr[data-open-co="${c1}"] .pill`, { hasText: label }).count()) >= 1);
    if (st === "approved") check("…Signed counts in the signed total", /Signed \$2,600/.test(await o.locator("#v-changes tfoot").innerText()), await o.locator("#v-changes tfoot").innerText());
    if (st === "rejected") check("…Rejected drops out of the totals", !/2,600/.test(await o.locator("#v-changes tfoot").innerText()) && /380/.test(await o.locator("#v-changes tfoot").innerText()), await o.locator("#v-changes tfoot").innerText());
  }

  // ---- attach a file ----
  await openCo(o, c1);
  await o.locator("#modal .ub-att input[type=file]").setInputFiles(H.screenshotFile("co-markup.png"));
  await waitFor(async () => (await o.locator("#modal .ub-att .bar").count()) === 0 && (await o.locator("#modal .ub-att li").count()) === 1, 15000);
  await o.locator("#co-save").click();
  const att = (await waitFor(() => ((row(P(c1)) || {}).attachments || []).length && row(P(c1)).attachments)) || [];
  check("Attach a file to a change order", att.length === 1 && /^co-markup\.(png|jpg)$/.test(att[0].name), JSON.stringify(att).slice(0, 150));
  check("…it is an office-only (money) file", att.length === 1 && sql(`select money from hub_files where id = '${att[0].id}'`) === "t");

  // ---- Company View ----
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(2000);
  check("Company View: the job shows its open change orders", /open CO/.test(await o.locator("#v-company").innerText()));
  await o.evaluate((p) => { const s = document.querySelector("#proj-sel"); s.value = p; s.dispatchEvent(new Event("change")); }, PROJ); await sleep(1500);

  // ---- office ----
  const of = await login(b, "office"); await openTab(of, "changes");
  await openCo(of, c2); await of.selectOption("#co-status", "submitted"); await of.locator("#co-save").click();
  check("Office changes a change order's status", await waitFor(() => (row(P(c2)) || {}).status === "submitted"));

  // ---- field staff ----
  const f = await login(b, "field");
  await f.goto(H.BASE + "/hub#changes"); await sleep(2500);
  check("Field: no Change Orders tab; #changes sends them to Overview", !(await f.locator('.tab[data-tab="changes"]').isVisible()) && /#overview/.test(f.url()), f.url());
  const fr = await H.apiRead(f, `projects/${PROJ}/changeOrders`);
  check("Field: reading change orders returns nothing", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
  check("Field: Overview shows no change-order amounts", !/2,600|380\.00/.test(await f.locator("#v-overview").innerText()));
  let rf = await H.refusedViaPage(f, P("field_co"), "set", { number: "9", description: "Field CO", amount: 1, status: "identified" });
  check("Field: adding a change order is refused, nothing saved, gone from their screen", rf.permission && rf.after === "" && rf.rolledBack, JSON.stringify(rf).slice(0, 200));
  rf = await H.refusedViaPage(f, P(c1), "merge", { status: "approved", amount: 1 });
  check("Field: changing status/amount is refused, database unchanged", rf.permission && rf.unchanged, rf.msg);
  rf = await H.refusedViaPage(f, P(c2), "delete");
  check("Field: deleting is refused", rf.permission && rf.unchanged && rf.before !== "", rf.msg);
  check("Field: can't open the change order's file", (await H.blob(f, att[0].id)) === 404);

  // ---- sub: Hub change orders are never shared ----
  const s = await login(b, "sub");
  const r = await s.goto(H.BASE + "/hub"); await sleep(500);
  check("Sub can't open the Hub", !/\/hub$/.test(new URL(s.url()).pathname) || r.status() >= 400, s.url());
  const sr = await H.apiRead(s, `projects/${PROJ}/changeOrders`);
  check("Sub: reads no Hub change orders", H.noRows(sr), sr.body);
  const sw = await H.refusedViaApi(s, P(c1), "merge", { status: "approved" });
  check("Sub: can't sign off a change order", sw.refused && sw.unchanged, sw.status);
  check("Sub: can't open the change order's file", (await H.blob(s, att[0].id)) === 404);
  const subTok = await H.token("sub"), ownTok = await H.token("owner");
  const gh = await H.rpc(subTok, "guest_hub", { p_project: WEB_PROJ, p_page: "hub-changeOrders" });
  check("Sub: asking for a 'change orders' Hub section is refused", !gh.ok, gh.msg);
  const share = await H.rpc(ownTok, "hub_share_save", { p_project: WEB_PROJ, p_page: "hub-changeOrders", p_id: null, p_name: "COs", p_audience: "subs", p_people: [], p_fields: ["status"], p_filters: [], p_pick: [] });
  check("The share builder won't send Hub change orders (money)", !share.ok, share.msg);
  // website change orders: the sub sees only those shared with subs AND assigned to their own company
  sql(`insert into items(company_id, project_id, kind, title, status, visibility, assigned_org) values
    ('${CO_ID}','${WEB_PROJ}','change_order','${WEB_TAG} A: shared with Sam''s Electric','sent','subs','Sam''s Electric'),
    ('${CO_ID}','${WEB_PROJ}','change_order','${WEB_TAG} B: another sub''s','sent','subs','Other Plumbing LLC'),
    ('${CO_ID}','${WEB_PROJ}','change_order','${WEB_TAG} C: internal only','draft','internal',null),
    ('${CO_ID}','${WEB_PROJ}','change_order','${WEB_TAG} D: clients only','sent','client',null)`);
  const gi = await H.rpc(subTok, "guest_items", { p_project: WEB_PROJ, p_page: "change-orders" });
  const titles = ((gi.data && gi.data.items) || []).map((i) => i.title).filter((t) => t && t.startsWith(WEB_TAG));
  check("Website change orders: the sub sees only the one shared with their company", gi.ok && titles.length === 1 && /A: shared/.test(titles[0]), JSON.stringify(titles));
  check("…with no crew names or prices in what comes back", gi.ok && ((gi.data.items || []).every((i) => !("assignee_ids" in i) && !("amount" in i) && !("created_by" in i))), JSON.stringify((gi.data && gi.data.items || [])[0] || {}).slice(0, 200));
  await s.goto(H.BASE + `/projects/${WEB_PROJ}`); await sleep(1500);
  const coBtn = s.getByRole("button", { name: "Change orders" });
  if (await coBtn.count()) { await coBtn.first().click(); await sleep(800); }
  const st = await s.locator("main").innerText();
  check("Sub's project page shows the shared change order and not the others", st.includes("A: shared with Sam") && !st.includes("B: another sub") && !st.includes("C: internal") && !st.includes("D: clients only"), st.slice(0, 200));

  // ---- another company ----
  const x = await login(b, "outsider");
  const xr = await H.apiRead(x, `projects/${PROJ}/changeOrders`);
  check("Other company: reads none of our change orders", H.noRows(xr), xr.body);
  const xw = await H.refusedViaApi(x, P(c1), "set", { description: "x", status: "approved" });
  check("Other company: can't change ours (refused, unchanged)", xw.refused && xw.unchanged, xw.status);
  const xs = await H.rpc(await H.token("outsider"), "guest_items", { p_project: WEB_PROJ, p_page: "change-orders" });
  check("Other company: no website change orders either", !xs.ok, xs.msg);

  // ---- "Changes": signed change orders without prices, for the field crew and subs (0041) ----
  await changesForFieldAndSubs(b, of);

  // ---- delete ----
  await openCo(o, c2); await del(o, "#co-del");
  check("Delete takes two presses and removes it", await waitFor(() => !row(P(c2))));
  await sleep(500);
  check("…and it leaves the list", (await o.locator(`tr[data-open-co="${c2}"]`).count()) === 0);
  await o.screenshot({ path: H.SH + "change-orders.png" });
  check("No page errors", ![o, of, f].some((p) => p.errs.length), [o, of, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("changeOrders");
  sql(`delete from items where title like '${WEB_TAG}%'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
