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
