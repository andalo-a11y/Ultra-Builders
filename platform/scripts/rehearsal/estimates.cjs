// Rehearsal: the Project Hub's Estimates & Proposals tab, every action (owner request 2026-12-07). Add (required
// parts), edit, every status (Under Review, Accepted, Superseded, Declined) plus "Price Expired" from the valid-until
// date, attach the proposal PDF, add an invoice against an estimate and watch Invoiced / Left to bill / Over, the
// Budget tab's Pending bids column (open bids, budget link 2026-12-11), CSV export, delete (its invoices are unlinked, not deleted). Field staff, subs and another
// company can't see or save estimates (refused and rolled back). Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("estimates");
const E = (id) => `projects/${PROJ}/estimates/${id}`, I = (id) => `projects/${PROJ}/invoices/${id}`;
const V = "Rehearsal Windows Co";
const estId = (v) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/estimates' and data->>'vendor' = ${H.lit(v)} limit 1`);
const invIds = () => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/invoices' and data->>'vendor' = '${V}' order by data->>'amount'`).split("\n").filter(Boolean);
async function openEst(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`tr[data-open-est="${id}"]`).click(); await sleep(400); }
const estRow = (p, id) => p.locator(`tr[data-open-est="${id}"]`).innerText();

(async () => {
  H.wipe("estimates"); H.wipe("invoices", `data->>'vendor' like 'Rehearsal Windows%'`);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "estimates");
  check("Empty project explains estimates", (await o.getByText("No Estimates on File").count()) === 1);

  // ---- add ----
  await o.locator("[data-add-est]").first().click(); await sleep(300);
  await o.locator("#e-save").click(); await sleep(300);
  const e0 = await errText(o, "#e-err");
  check("Saving empty asks for the vendor and an amount", /vendor/.test(e0) && /amount/.test(e0), e0);
  await o.fill("#e-vendor", V); await o.selectOption("#e-type", "Quote"); await o.fill("#e-no", "Q-55"); await o.fill("#e-date", days(-5));
  await o.fill("#e-exp", days(20)); await o.fill("#e-amt", "12,000.00"); const cat = await o.evaluate(() => { const x = [...document.querySelectorAll("#e-cat option")].find((x) => x.value); return { id: x.value, name: x.textContent }; });
  await o.selectOption("#e-cat", cat.id); await o.fill("#e-desc", "Windows and exterior doors, supply only");
  await o.locator('#e-slots input[type=file][data-kind="estimate"]').setInputFiles(H.screenshotFile("quote.png"));
  await waitFor(async () => /Attached/.test(await H.toastText(o)), 15000);
  await o.locator("#e-save").click();
  const e1 = await waitFor(() => estId(V));
  const r1 = e1 && row(E(e1));
  check("Owner adds an estimate with its PDF", !!r1 && r1.amount === 12000 && r1.type === "Quote" && r1.number === "Q-55" && r1.category === cat.id && r1.status === "open" && (r1.attachments || []).length === 1, JSON.stringify(r1 || {}).slice(0, 200));
  await sleep(600);
  check("…listed as Under Review, valid to its date", /Under Review/.test(await estRow(o, e1)) && /valid to/.test(await estRow(o, e1)));
  check("…and the attachment can be downloaded from the list", (await o.locator(`tr[data-open-est="${e1}"] [data-save]`).count()) === 1);
  check("…counted in the side menu", (await o.locator("#c-est").textContent()) === "1");

  // ---- edit ----
  await openEst(o, e1); await o.fill("#e-amt", "12500"); await o.fill("#e-notes", "Excludes install"); await o.locator("#e-save").click();
  check("Edit amount and notes", await waitFor(() => { const r = row(E(e1)) || {}; return r.amount === 12500 && r.notes === "Excludes install"; }));

  // ---- invoices against it ----
  await sleep(500); await openEst(o, e1); await o.locator("#e-addinv").click(); await sleep(400);
  check("'+ Add invoice against it' opens an invoice with the vendor and category filled in", (await o.locator("#i-vendor").inputValue()) === V && (await o.locator("#i-cat").inputValue()) === cat.id);
  await o.fill("#i-no", "W-1"); await o.fill("#i-amt", "5000"); await o.locator("#i-save").click(); await sleep(1000);
  check("…saved and linked to the estimate", await waitFor(() => invIds().length === 1 && row(I(invIds()[0])).estimateId === e1));
  await H.tab(o, "estimates"); await sleep(400);
  let t = await estRow(o, e1);
  check("Estimate shows $5,000 invoiced and $7,500 left to bill (40%)", t.includes("$5,000.00") && t.includes("$7,500.00") && t.includes("40%"), t.replace(/\s+/g, " "));
  await openEst(o, e1); await o.locator("#e-addinv").click(); await sleep(400);
  await o.fill("#i-no", "W-2"); await o.fill("#i-amt", "8000"); await o.locator("#i-save").click(); await sleep(1000);
  await H.tab(o, "estimates"); await sleep(600);
  t = await estRow(o, e1);
  check("Invoiced past the estimate shows 'Over $500.00'", t.includes("Over $500.00"), t.replace(/\s+/g, " "));
  await H.tab(o, "budget"); await sleep(500);
  const bud = await o.locator("#v-budget tbody tr", { hasText: cat.name }).first().innerText();
  const invSum = Number(sql(`select coalesce(sum((data->>'amount')::numeric), 0) from hub_docs where parent = 'projects/${PROJ}/invoices' and data->>'category' = ${H.lit(cat.id)}`));
  check("Budget tab: the estimate's budget line shows $12,500 quoted and every invoice on that line", bud.includes("$12,500") && bud.includes("$" + Math.round(invSum).toLocaleString("en-US")), bud.replace(/\s+/g, " ") + " / invoiced " + invSum);
  await H.tab(o, "estimates");

  // ---- statuses ----
  for (const [st, label] of [["accepted", "Accepted"], ["superseded", "Superseded"], ["declined", "Declined"], ["open", "Under Review"]]) {
    await openEst(o, e1); await o.selectOption("#e-status", st); await o.locator("#e-save").click();
    const ok = await waitFor(() => (row(E(e1)) || {}).status === st); await sleep(500);
    check(`Status → ${label}: saved and shown`, ok && !!(await waitFor(async () => (await estRow(o, e1)).includes(label), 5000)), (await estRow(o, e1)).replace(/\s+/g, " ").slice(0, 160));
    if (st === "declined") check("…a declined estimate drops out of the active total", /Active estimates\s*\$0\s/i.test(await o.locator("#v-estimates .est-sum").innerText()), await o.locator("#v-estimates .est-sum").innerText());
  }
  await openEst(o, e1); await o.fill("#e-exp", days(-2)); await o.locator("#e-save").click();
  await waitFor(() => (row(E(e1)) || {}).expires === days(-2)); await sleep(500);
  check("Past its valid-until date an open estimate shows Price Expired", (await estRow(o, e1)).includes("Price Expired"));
  await H.tab(o, "overview"); await sleep(600);
  check("…and Overview lists it as expired", /Price expired/.test(await o.locator("#v-overview").innerText()));
  await H.tab(o, "estimates");

  // ---- export ----
  const csv = await H.csvOf(o, "#btn-export-est");
  check("Export gives the estimates CSV with linked invoices", /Date,Vendor,Type,Quote #/.test(csv.text) && csv.text.includes(V) && /W-1; W-2|W-2; W-1/.test(csv.text) && /estimates/.test(csv.name), csv.name);

  // ---- field, sub, other company ----
  const f = await login(b, "field");
  await f.goto(H.BASE + "/hub#estimates"); await sleep(2500);
  check("Field: no Estimates tab; #estimates sends them to Overview", !(await f.locator('.tab[data-tab="estimates"]').isVisible()) && /#overview/.test(f.url()), f.url());
  const fr = await H.apiRead(f, `projects/${PROJ}/estimates`);
  check("Field: reading estimates returns nothing", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
  let rf = await H.refusedViaPage(f, E("field_est"), "set", { vendor: "x", amount: 1, date: days(0) });
  check("Field: adding an estimate is refused, nothing saved, gone from their screen", rf.permission && rf.after === "" && rf.rolledBack, JSON.stringify(rf).slice(0, 200));
  rf = await H.refusedViaPage(f, E(e1), "merge", { status: "accepted", amount: 1 });
  check("Field: changing an estimate is refused, database unchanged", rf.permission && rf.unchanged, rf.msg);
  rf = await H.refusedViaPage(f, E(e1), "delete");
  check("Field: deleting an estimate is refused", rf.permission && rf.unchanged && rf.before !== "", rf.msg);
  const att = row(E(e1)).attachments[0];
  check("Field: can't open the estimate's PDF", (await H.blob(f, att.id)) === 404);
  const s = await login(b, "sub");
  check("Sub: reads no estimates", H.noRows(await H.apiRead(s, `projects/${PROJ}/estimates`)));
  const sw = await H.refusedViaApi(s, E(e1), "merge", { amount: 1 });
  check("Sub: can't change an estimate", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our estimates", H.noRows(await H.apiRead(x, `projects/${PROJ}/estimates`)));
  const xw = await H.refusedViaApi(x, E(e1), "delete");
  check("Other company: can't delete our estimate", xw.refused && xw.unchanged && !!row(E(e1)), xw.status);

  // ---- office + delete ----
  const of = await login(b, "office"); await openTab(of, "estimates");
  await openEst(of, e1); await of.selectOption("#e-status", "accepted"); await of.locator("#e-save").click();
  check("Office accepts an estimate", await waitFor(() => (row(E(e1)) || {}).status === "accepted"));
  await sleep(1500); await o.reload(); await openTab(o, "estimates");
  await openEst(o, e1); await del(o, "#e-del");
  check("Delete takes two presses and removes it", await waitFor(() => !row(E(e1))));
  check("…its invoices stay, unlinked", await waitFor(() => invIds().length === 2 && invIds().every((id) => row(I(id)).estimateId === "")));
  await o.screenshot({ path: H.SH + "estimates.png" });
  check("No page errors", ![o, of, f].some((p) => p.errs.length), [o, of, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("estimates"); H.wipe("invoices", `data->>'vendor' like 'Rehearsal Windows%'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
