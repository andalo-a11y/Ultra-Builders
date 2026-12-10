// Rehearsal: the Project Hub's Loan Draws tab, every action (owner request 2026-12-07). Create (next number, no
// duplicate numbers; a draw named with words, "Retainer", owner 2026-12-10, sorted by its date, not counted for the next number), put invoices in a draw from the invoice form, the draw's lines total correctly and say how many
// are fully documented, "Use invoice total", every status (Draft → Submitted to Bank → Funded, and back), the invoices'
// client-billing status follows the draw, Company View's "Draws awaiting funding", attach a file, the backup CSV,
// delete (its invoices are unassigned, not deleted). Field staff, subs and another company can't see or save draws
// (refused and rolled back). Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("draws");
const D = (id) => `projects/${PROJ}/draws/${id}`, I = (id) => `projects/${PROJ}/invoices/${id}`;
const V = "Rehearsal Draw ";
const INV = [
  ["drw_a", { vendor: V + "Lumber", invoiceNo: "D-1", invoiceDate: "2026-11-03", amount: 1000.1, attachments: [{ id: "ext_a", kind: "invoice", name: "a.pdf" }], waiver: "na" }],
  ["drw_b", { vendor: V + "Electric", invoiceNo: "D-2", invoiceDate: "2026-11-04", amount: 2500.25, attachments: [], waiver: "none" }],
  ["drw_c", { vendor: V + "Plumbing", invoiceNo: "D-3", invoiceDate: "2026-11-05", amount: 340, attachments: [], waiver: "none" }],
];
const TOTAL = "3,840.35";
const card = (p, n) => p.locator("#v-draws article.draw", { has: p.locator(".draw-no", { hasText: new RegExp("^DRAW\\s*" + n + "$") }) });
async function openInv(p, id) { await H.ledger(p); await p.locator(`#inv-body tr[data-open="${id}"]`).click(); await sleep(400); }
async function setDraw(p, invId, label) {
  await openInv(p, invId); await p.locator("#i-more > summary").click(); await sleep(150);
  await p.selectOption("#i-draw", { label }); await p.locator("#i-save").click(); await sleep(700);
}
const drawId = (n) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/draws' and data->>'number' = '${n}' limit 1`);
async function editDraw(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`[data-edit-draw="${id}"]`).click(); await sleep(400); }

(async () => {
  H.wipe("draws"); H.wipe("invoices", `data->>'vendor' like '${V}%'`);
  for (const [id, d] of INV) H.seed("invoices", id, { ...d, createdAt: new Date().toISOString() });
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "draws");
  check("Empty project offers to create Draw 1", (await o.getByText("No Draws Yet").count()) === 1);
  // the draw package builder (2026-12-10): "Create draw" beside the editor's own button, for owner/admin/office
  check("Owner: 'Create draw' (the draw package builder) is in the Loan Draws toolbar", await waitFor(() => o.locator("#v-draws .toolbar #btn-create-draw").isVisible(), 8000));

  // ---- create ----
  await o.locator("#btn-add-draw").click(); await sleep(300);
  check("A new draw is number 1, Draft", (await o.locator("#d-no").inputValue()) === "1" && (await o.locator("#d-status").inputValue()) === "draft");
  await o.fill("#d-no", "0"); await o.locator("#d-save").click(); await sleep(300);
  check("Draw number 0 is refused", /Enter a draw number/.test(await errText(o, "#d-err")));
  await o.fill("#d-no", "1"); await o.fill("#d-notes", "Framing draw"); await o.locator("#d-save").click();
  const d1 = await waitFor(() => drawId(1));
  check("Owner creates Draw 1", !!d1 && row(D(d1)).status === "draft" && row(D(d1)).notes === "Framing draw");
  await sleep(600);
  check("…shown as a Draft with no invoices yet", (await card(o, 1).locator(".pill", { hasText: "Draft" }).count()) === 1 && /No invoices assigned/.test(await card(o, 1).innerText()));
  await o.locator("#btn-add-draw").click(); await sleep(300);
  check("The next draw is number 2", (await o.locator("#d-no").inputValue()) === "2");
  await o.fill("#d-no", "1"); await o.locator("#d-save").click(); await sleep(300);
  check("A second Draw 1 is refused", /Draw 1 already exists/.test(await errText(o, "#d-err")));
  await o.fill("#d-no", "2"); await o.locator("#d-save").click();
  const d2 = await waitFor(() => drawId(2));
  check("Draw 2 is created", !!d2);
  // Owner 2026-12-10: a draw can be named with words ("Peaks 546 has a retainer invoice").
  await sleep(600); await o.locator("#btn-add-draw").click(); await sleep(300);
  check("The next draw is number 3", (await o.locator("#d-no").inputValue()) === "3");
  await o.fill("#d-no", "Retainer"); await o.fill("#d-rdate", days(-60)); await o.locator("#d-save").click();
  const dr = await waitFor(() => drawId("Retainer"));
  check("Owner saves a draw named Retainer (stored as typed)", !!dr && row(D(dr)).number === "Retainer" && row(D(dr)).status === "draft", JSON.stringify(dr && row(D(dr))).slice(0, 160));
  await sleep(600);
  const order = await o.locator("#v-draws article.draw .draw-no").allInnerTexts();
  check("…its card reads Retainer and, dated before Draw 1, comes first", order.length === 3 && /Retainer$/.test(order[0].trim()) && /1$/.test(order[1].trim()) && /2$/.test(order[2].trim()), JSON.stringify(order));
  await o.locator("#btn-add-draw").click(); await sleep(300);
  check("A named draw doesn't change the next number (still 3)", (await o.locator("#d-no").inputValue()) === "3");
  await o.fill("#d-no", "  retainer "); await o.locator("#d-save").click(); await sleep(300);
  check("A second draw named retainer is refused", /already exists/.test(await errText(o, "#d-err")));
  await o.fill("#d-no", "1.5"); await o.locator("#d-save").click(); await sleep(300);
  check("A decimal draw number is refused", /Enter a draw number/.test(await errText(o, "#d-err")));
  await o.keyboard.press("Escape"); await sleep(300);

  // ---- invoices into the draw (from the invoice form) ----
  await H.tab(o, "invoices");
  for (const [id] of INV) await setDraw(o, id, "Draw 1");
  check("Three invoices put in Draw 1 from the invoice form", await waitFor(() => INV.every(([id]) => (row(I(id)) || {}).drawId === d1)));
  await H.tab(o, "draws"); await sleep(500);
  const c1 = await card(o, 1).innerText();
  check("Draw 1's lines total correctly ($" + TOTAL + ")", c1.includes("$" + TOTAL), c1.replace(/\s+/g, " ").slice(0, 200));
  check("…lists each invoice", INV.every(([, d]) => c1.includes(d.vendor)));
  check("…and says 1 of 3 is fully documented", /1\/3 invoices fully documented/.test(c1));
  check("Draw 2 stays empty", /No invoices assigned/.test(await card(o, 2).innerText()));

  // ---- statuses ----
  await editDraw(o, d1); await o.locator("#d-use").click();
  check("'Use invoice total' fills in the requested amount", (await o.locator("#d-ramt").inputValue()) === "3840.35");
  await o.fill("#d-rdate", days(-40)); await o.selectOption("#d-status", "submitted"); await o.locator("#d-save").click();
  check("Status → Submitted to Bank: saved with amount and date", await waitFor(() => { const r = row(D(d1)) || {}; return r.status === "submitted" && r.requestedAmount === 3840.35 && r.requestedDate === days(-40); }));
  await sleep(600);
  check("…shown as Submitted to Bank", (await card(o, 1).locator(".pill", { hasText: "Submitted to Bank" }).count()) === 1);
  await H.tab(o, "invoices"); await sleep(400);
  check("…its invoices show 'Billed and Not Funded'", (await o.locator(`#inv-body tr[data-open="drw_b"] .pill`, { hasText: "Billed and Not Funded" }).count()) === 1);
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(2000);
  const comp = await o.locator("#cb-draw").innerText().catch(() => "");
  check("Company View lists it under Draws Awaiting Funding, marked Late after 30 days", /Draw 1/.test(comp) && /40d/.test(comp) && /Late/.test(comp), comp.replace(/\s+/g, " ").slice(0, 160));
  await o.evaluate((p) => { const s = document.querySelector("#proj-sel"); s.value = p; s.dispatchEvent(new Event("change")); }, PROJ); await sleep(1500);
  await H.tab(o, "draws");
  await editDraw(o, d1); await o.selectOption("#d-status", "funded"); await o.fill("#d-fdate", days(-1)); await o.fill("#d-famt", "3,800.00"); await o.locator("#d-save").click();
  check("Status → Funded (paid): saved with funded amount and date", await waitFor(() => { const r = row(D(d1)) || {}; return r.status === "funded" && r.fundedAmount === 3800 && r.fundedDate === days(-1); }));
  await sleep(600);
  check("…shown as Funded with the funded amount", (await card(o, 1).locator(".pill", { hasText: "Funded" }).count()) === 1 && (await card(o, 1).innerText()).includes("$3,800.00"));
  await H.tab(o, "invoices"); await sleep(400);
  check("…its invoices show 'Billed and Funded'", (await o.locator(`#inv-body tr[data-open="drw_a"] .pill`, { hasText: "Billed and Funded" }).count()) === 1);
  await H.ledger(o); await o.selectOption("#f-draw", { label: "Draw 1" }); await sleep(300);
  check("Invoices filter by draw", (await o.locator("#inv-body tr[data-open]").count()) === 3);
  await o.selectOption("#f-draw", ""); await H.tab(o, "draws");
  await editDraw(o, d1); await o.selectOption("#d-status", "draft"); await o.locator("#d-save").click();
  check("Status back to Draft", await waitFor(() => (row(D(d1)) || {}).status === "draft"));
  await editDraw(o, d1); await o.selectOption("#d-status", "funded"); await o.locator("#d-save").click();
  await waitFor(() => (row(D(d1)) || {}).status === "funded");

  // ---- attach + export ----
  await editDraw(o, d1);
  await o.locator("#modal .ub-att input[type=file]").setInputFiles(H.screenshotFile("draw-request.png"));
  await waitFor(async () => (await o.locator("#modal .ub-att .bar").count()) === 0 && (await o.locator("#modal .ub-att li").count()) === 1, 15000);
  await o.locator("#d-save").click();
  const att = (await waitFor(() => ((row(D(d1)) || {}).attachments || []).length && row(D(d1)).attachments)) || [];
  check("Attach a file to a draw (office-only money file)", att.length === 1 && sql(`select money from hub_files where id = '${att[0].id}'`) === "t", JSON.stringify(att).slice(0, 120));
  await sleep(500);
  const csv = await H.csvOf(o, `[data-export-draw="${d1}"]`);
  check("Backup CSV: the draw's invoices and their total", /Draw 1 backup schedule/.test(csv.text) && /Invoices total,3840\.35/.test(csv.text) && INV.every(([, d]) => csv.text.includes(d.vendor)) && /draw-1_backup/.test(csv.name), csv.name);

  // ---- field staff, sub, other company ----
  const f = await login(b, "field");
  await f.goto(H.BASE + "/hub#draws"); await sleep(2500);
  check("Field: no 'Create draw' button", (await f.locator("#btn-create-draw").count()) === 0);
  check("Field: no Loan Draws tab; #draws sends them to Overview", !(await f.locator('.tab[data-tab="draws"]').isVisible()) && /#overview/.test(f.url()), f.url());
  const fr = await H.apiRead(f, `projects/${PROJ}/draws`);
  check("Field: reading draws returns nothing", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
  check("Field: Overview shows no draw amounts", !/3,800|3,840/.test(await f.locator("#v-overview").innerText()));
  let rf = await H.refusedViaPage(f, D("field_draw"), "set", { number: 9, status: "draft" });
  check("Field: creating a draw is refused, nothing saved, gone from their screen", rf.permission && rf.after === "" && rf.rolledBack, JSON.stringify(rf).slice(0, 200));
  rf = await H.refusedViaPage(f, D(d1), "merge", { status: "submitted", requestedAmount: 1 });
  check("Field: changing a draw's status is refused, database unchanged", rf.permission && rf.unchanged, rf.msg);
  rf = await H.refusedViaPage(f, D(d2), "delete");
  check("Field: deleting a draw is refused", rf.permission && rf.unchanged && rf.before !== "", rf.msg);
  rf = await H.refusedViaPage(f, I("drw_c"), "merge", { drawId: "" });
  check("Field: taking an invoice out of a draw is refused", rf.permission && rf.unchanged, rf.msg);
  const s = await login(b, "sub");
  const sr = await H.apiRead(s, `projects/${PROJ}/draws`);
  check("Sub: reads no draws", H.noRows(sr), sr.body);
  const sw = await H.refusedViaApi(s, D(d1), "merge", { status: "submitted" });
  check("Sub: can't change a draw", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  const xr = await H.apiRead(x, `projects/${PROJ}/draws`);
  check("Other company: reads none of our draws", H.noRows(xr), xr.body);
  const xw = await H.refusedViaApi(x, D(d1), "set", { number: 1, status: "draft" });
  check("Other company: can't change our draw (refused, unchanged)", xw.refused && xw.unchanged, xw.status);

  // ---- office + delete ----
  const of = await login(b, "office"); await openTab(of, "draws");
  await editDraw(of, d2); await of.fill("#d-notes", "Roof dry-in"); await of.locator("#d-save").click();
  check("Office edits a draw", await waitFor(() => (row(D(d2)) || {}).notes === "Roof dry-in"));
  await editDraw(o, d1); await del(o, "#d-del");
  check("Delete takes two presses and removes the draw", await waitFor(() => !row(D(d1))));
  check("…its invoices stay, unassigned", await waitFor(() => INV.every(([id]) => row(I(id)) && row(I(id)).drawId === "")));
  await o.screenshot({ path: H.SH + "draws.png" });
  check("No page errors", ![o, of, f].some((p) => p.errs.length), [o, of, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("draws"); H.wipe("invoices", `data->>'vendor' like '${V}%'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
