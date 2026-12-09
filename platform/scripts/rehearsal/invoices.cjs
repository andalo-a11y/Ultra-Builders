// Rehearsal: the Project Hub's Invoices tab, every action a person can take (owner request 2026-12-07: "anything that
// is possible" tested every night). Add, the required parts, edit amount / vendor / date, record a payment, attach a
// screenshot to an invoice already on file (must NOT raise a duplicate warning — a real bug once), the duplicate rule
// (same vendor + same full invoice number = flagged even when the amount differs; "1001" vs "10011" = not flagged;
// "INV-0042" vs "42" = flagged; same number at another vendor = not flagged), left-off vendors, filters, CSV export,
// delete; field staff can't see or save money (refused and rolled back), a field worker with the money switch can;
// subs and another company get nothing and can't write. Made-up vendors only (never EAS Framing as a vendor).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, rows, count, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("invoices");
const P = (id) => `projects/${PROJ}/invoices/${id}`;
const T = "Rehearsal "; // every vendor this suite makes starts with it (cleanup)
const mine = `data->>'vendor' like '${T}%' or data->>'invoiceNo' in ('10011','INV-0042','42','#1001','1002')`;

async function addInvoice(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("#btn-add-inv").click(); await sleep(300);
  if (f.vendor !== undefined) { await p.fill("#i-vendor", f.vendor); await p.locator("#i-vendor").dispatchEvent("change"); }
  if (f.no !== undefined) await p.fill("#i-no", f.no);
  if (f.date) await p.fill("#i-date", f.date);
  if (f.amount !== undefined) await p.fill("#i-amt", String(f.amount));
  if (f.desc) await p.fill("#i-desc", f.desc);
  await p.locator("#i-save").click(); await sleep(900);
}
const closed = (p) => p.locator("#overlay").isHidden();
async function openInv(p, id) { await H.ledger(p); await p.locator(`#inv-body tr[data-open="${id}"]`).click(); await sleep(400); }
const idOf = (where) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/invoices' and ${where} limit 1`);

(async () => {
  H.wipe("invoices", mine);
  // the made-up export's Example Lumber #1001 has no invoice date (the form requires one to save): give it one for the run
  const lumberId = idOf(`data->>'vendor' = 'Example Lumber' and data->>'invoiceNo' = '1001'`);
  const lumberOrig = sql(`select data::text from hub_docs where path = '${P(lumberId)}'`);
  sql(`update hub_docs set data = data || '{"invoiceDate":"2026-11-20"}' where path = '${P(lumberId)}' and not data ? 'invoiceDate'`);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "invoices");
  const base = H.count("invoices");
  check("Invoices tab opens with the job's invoices", (await o.locator("#inv-body tr[data-open]").count()) === base && base >= 1, `${base} on file`);

  // ---- add: the required parts, then a good one ----
  await addInvoice(o, { vendor: "", amount: "" });
  const e0 = await errText(o, "#i-err");
  check("Saving an empty invoice asks for the vendor and an amount", /vendor/i.test(e0) && /amount/i.test(e0), e0);
  await o.keyboard.press("Escape"); await sleep(300);
  await addInvoice(o, { vendor: "EAS Framing", no: "77", amount: 500 });
  const e1 = await errText(o, "#i-err");
  check("EAS Framing can't be added as a bill (on our payroll)", /EAS Framing is left off/.test(e1) && H.count("invoices", "data->>'vendor' ilike 'EAS%'") === 0, e1);
  await o.keyboard.press("Escape"); await sleep(300);

  await addInvoice(o, { vendor: T + "Concrete Co", no: "A-100", date: "2026-11-02", amount: "1,500.00", desc: "Footings pour" });
  const id1 = await waitFor(() => idOf(`data->>'vendor' = '${T}Concrete Co'`));
  const r1 = id1 && row(P(id1));
  check("Owner adds an invoice; it's saved", !!r1 && r1.amount === 1500 && r1.invoiceNo === "A-100" && r1.invoiceDate === "2026-11-02", JSON.stringify(r1 || {}).slice(0, 160));
  check("…due 30 days after the invoice date", r1 && r1.dueDate === "2026-12-02", r1 && r1.dueDate);
  check("…marked NEW and listed on screen", r1 && r1.isNew === true && (await o.locator(`#inv-body tr[data-open="${id1}"]`).count()) === 1);
  check("The side menu count goes up", (await o.locator("#c-inv").textContent()) === String(base + 1));

  // ---- edit amount, vendor, date ----
  await openInv(o, id1); await o.fill("#i-amt", "1750.25"); await o.locator("#i-save").click();
  check("Edit the amount", await waitFor(() => (row(P(id1)) || {}).amount === 1750.25), JSON.stringify((row(P(id1)) || {}).amount));
  await sleep(400); await openInv(o, id1); await o.fill("#i-vendor", T + "Concrete Supply"); await o.locator("#i-save").click();
  check("Edit the vendor", await waitFor(() => (row(P(id1)) || {}).vendor === T + "Concrete Supply"));
  await sleep(400); await openInv(o, id1); await o.fill("#i-date", "2026-10-01"); await o.locator("#i-save").click();
  check("Edit the date (due date follows: net 30)", await waitFor(() => { const r = row(P(id1)) || {}; return r.invoiceDate === "2026-10-01" && r.dueDate === "2026-10-31"; }), JSON.stringify(row(P(id1)) || {}).slice(0, 200));
  await sleep(600);
  check("An invoice past its due date shows Overdue", (await o.locator(`#inv-body tr[data-open="${id1}"] .pill.overdue`).count()) === 1);
  // record a payment
  await openInv(o, id1); await o.locator("#i-payfull").click(); await o.selectOption("#i-method", "Check"); await o.fill("#i-ref", "5521"); await o.locator("#i-save").click();
  check("Paid in full today: amount paid, date and method saved", await waitFor(() => { const r = row(P(id1)) || {}; return r.paidAmount === 1750.25 && r.paidDate === days(0) && r.method === "Check" && r.reference === "5521"; }));
  await sleep(600);
  check("…and the row shows Paid", (await o.locator(`#inv-body tr[data-open="${id1}"] .pill.paid`).count()) >= 1);

  // ---- attach a screenshot to an invoice already on file: no duplicate warning ----
  const lumberAmt = (row(P(lumberId)) || {}).amount;
  // another Example Lumber bill with the same amount (a real job has these): adding it warns once, a second press keeps it
  await addInvoice(o, { vendor: "Example Lumber", no: "1002", amount: lumberAmt, desc: T + "second load" });
  const w = await errText(o, "#i-err");
  check("Same vendor + same amount under a new number warns once (\"Same work under two numbers?\")", /Same work under two numbers/.test(w) && /Press save again/.test(w), w);
  await o.locator("#i-save").click(); await sleep(900);
  const id1002 = await waitFor(() => idOf(`data->>'invoiceNo' = '1002' and data->>'vendor' = 'Example Lumber'`));
  check("…pressing save again keeps it", !!id1002 && await closed(o));
  H.sql(`update hub_docs set data = data || '{"description":"${T}second load"}' where path = '${P(id1002)}'`);
  await openInv(o, lumberId);
  await o.locator('#slots input[type=file][data-kind="invoice"]').setInputFiles(H.screenshotFile("invoice-screenshot.png"));
  await waitFor(async () => /Attached/.test(await H.toastText(o)), 15000);
  check("The screenshot uploads into the invoice form", (await o.locator("#slots .file", { hasText: "invoice-screenshot.png" }).count()) === 1);
  await o.locator("#i-save").click(); await sleep(1000);
  const warnAttach = await errText(o, "#i-err");
  check("Saving the attachment raises NO duplicate warning or error", warnAttach === "" && await closed(o), warnAttach);
  const att = (await waitFor(() => ((row(P(lumberId)) || {}).attachments || []).length && row(P(lumberId)).attachments)) || [];
  // the seeded invoice already carries its PDF (fake-seed.py): the screenshot is added next to it, once
  check("…the invoice now has its invoice copy", att.filter((a) => a.kind === "invoice" && a.name === "invoice-screenshot.png").length === 1, JSON.stringify(att).slice(0, 160));
  await sleep(500);
  check("…and the INV chip turns green", (await o.locator(`#inv-body tr[data-open="${lumberId}"] .dchip.ok`, { hasText: "INV" }).count()) === 1);

  // ---- duplicate rule ----
  await addInvoice(o, { vendor: "Example Lumber", no: "1001", amount: 999.99 });
  let e = await errText(o, "#i-err");
  check("Same vendor + same invoice # is refused even with a different amount", /already in this project's Invoices list/.test(e) && H.count("invoices", "data->>'invoiceNo' = '1001'") === 1, e);
  await o.keyboard.press("Escape"); await sleep(300);
  await addInvoice(o, { vendor: "Example Lumber", no: "#1001", amount: 998.5 });
  e = await errText(o, "#i-err");
  check("\"#1001\" is the same number as \"1001\" (flagged)", /already in this project's Invoices list/.test(e), e);
  await o.keyboard.press("Escape"); await sleep(300);
  await addInvoice(o, { vendor: "Example Lumber", no: "10011", amount: 333.33 });
  e = await errText(o, "#i-err");
  check("\"10011\" only starts like \"1001\": not flagged, saved", e === "" && await waitFor(() => H.count("invoices", "data->>'invoiceNo' = '10011'") === 1), e);
  await addInvoice(o, { vendor: "Example Lumber", no: "INV-0042", amount: 420.42 });
  check("INV-0042 is added", await waitFor(() => H.count("invoices", "data->>'invoiceNo' = 'INV-0042'") === 1), await errText(o, "#i-err"));
  await addInvoice(o, { vendor: "Example Lumber Inc.", no: "42", amount: 42.42 });
  e = await errText(o, "#i-err");
  check("\"42\" at the same vendor (\"Inc.\" ignored) is the same as INV-0042 (flagged)", /already in this project's Invoices list/.test(e) && H.count("invoices", "data->>'invoiceNo' = '42'") === 0, e);
  await o.keyboard.press("Escape"); await sleep(300);
  await addInvoice(o, { vendor: T + "Concrete Supply", no: "1001", amount: 77.77 });
  e = await errText(o, "#i-err");
  check("Same number at a different vendor: not flagged, saved", e === "" && await waitFor(() => H.count("invoices", `data->>'invoiceNo' = '1001' and data->>'vendor' = '${T}Concrete Supply'`) === 1), e);
  // editing an existing invoice's number into a duplicate is flagged too
  const id10011 = idOf(`data->>'invoiceNo' = '10011'`);
  await openInv(o, id10011); await o.fill("#i-no", "INV 1001"); await o.locator("#i-save").click(); await sleep(800);
  e = await errText(o, "#i-err");
  check("Changing a number to one already on file is flagged", /already in this project's Invoices list/.test(e) && row(P(id10011)).invoiceNo === "10011", e);
  await o.keyboard.press("Escape"); await sleep(300);

  // ---- filters + export (the full ledger under the Unpaid Bills-style list) ----
  await H.ledger(o);
  await o.fill("#f-q", "Concrete Supply"); await sleep(400);
  check("Search filters the list", (await o.locator("#inv-body tr[data-open]").count()) === H.count("invoices", `data::text ilike '%Concrete Supply%'`));
  await o.fill("#f-q", ""); await o.selectOption("#f-status", "paid"); await sleep(400);
  check("Status filter: Paid shows the paid one", (await o.locator(`#inv-body tr[data-open="${id1}"]`).count()) === 1 && (await o.locator("#inv-body tr[data-open]").count()) === (await o.locator("#inv-body tr[data-open]:has(.pill.paid)").count()) && (await o.locator(`#inv-body tr[data-open="${id1002}"]`).count()) === 0);
  await o.selectOption("#f-status", ""); await sleep(300);
  const csv = await H.csvOf(o, "#btn-export-inv");
  check("Export gives the invoice ledger CSV with every invoice", /Invoice Date,Due Date,Vendor,Invoice #/.test(csv.text) && csv.text.includes(T + "Concrete Supply") && csv.text.includes("INV-0042") && /invoice-ledger/.test(csv.name), csv.name);

  // ---- office ----
  const of = await login(b, "office"); await openTab(of, "invoices");
  await openInv(of, id1); await of.fill("#i-desc", "Footings pour + pump truck"); await of.locator("#i-save").click();
  check("Office edits an invoice", await waitFor(() => (row(P(id1)) || {}).description === "Footings pour + pump truck"));

  // ---- delete ----
  const n0 = H.count("invoices");
  await openInv(o, id10011); await del(o, "#i-del");
  check("Delete takes two presses and removes it", await waitFor(() => H.count("invoices") === n0 - 1 && !row(P(id10011))));
  check("…and it leaves the list", (await o.locator(`#inv-body tr[data-open="${id10011}"]`).count()) === 0);

  // ---- field staff: no money ----
  const f = await login(b, "field");
  await f.goto(H.BASE + "/hub#invoices"); await sleep(2500);
  check("Field: no Invoices tab, and #invoices sends them to Overview", !(await f.locator('.tab[data-tab="invoices"]').isVisible()) && !/#invoices/.test(f.url()) && await f.locator("#v-invoices").isHidden(), f.url());
  const fr = await H.apiRead(f, `projects/${PROJ}/invoices`);
  check("Field: reading invoices returns nothing", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
  let rf = await H.refusedViaPage(f, P("field_try"), "set", { vendor: T + "Sneaky", amount: 1, invoiceNo: "1" });
  check("Field: adding an invoice is refused with a clear message, nothing saved, gone from their screen", rf.permission && rf.unchanged && rf.after === "" && rf.rolledBack, JSON.stringify(rf).slice(0, 200));
  rf = await H.refusedViaPage(f, P(id1), "merge", { amount: 1 });
  check("Field: changing an invoice's amount is refused and the database is unchanged", rf.permission && rf.unchanged, JSON.stringify(rf).slice(0, 200));
  rf = await H.refusedViaPage(f, P(lumberId), "delete");
  check("Field: deleting an invoice is refused", rf.permission && rf.unchanged && rf.before !== "", rf.msg);
  check("Field: no money on Overview (no invoice amounts)", !(await f.locator("#v-overview").innerText().catch(() => "")).includes("1,750.25"));

  // a field worker with the office's "Can handle money" switch on sees and saves invoices
  sql(`update company_members set money = true where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
  const f2 = await login(b, "field2"); await openTab(f2, "invoices");
  check("Field + money switch: sees the Invoices tab and the invoices", await f2.locator('.tab[data-tab="invoices"]').isVisible() && (await f2.locator("#inv-body tr[data-open]").count()) === H.count("invoices"));
  await openInv(f2, id1); await f2.fill("#i-desc", "checked by Frank"); await f2.locator("#i-save").click();
  check("Field + money switch: can save an invoice", await waitFor(() => (row(P(id1)) || {}).description === "checked by Frank"));
  sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
  const rf2 = await H.refusedViaApi(f2, P(id1), "merge", { description: "after switch off" });
  check("Switch turned off: the same person is refused at once", rf2.refused && rf2.unchanged, rf2.status);

  // ---- sub and another company ----
  const s = await login(b, "sub");
  const sr = await H.apiRead(s, `projects/${PROJ}/invoices`);
  check("Sub: reads no invoices", H.noRows(sr), sr.body);
  const sw = await H.refusedViaApi(s, P("sub_try"), "set", { vendor: T + "Sub", amount: 5 });
  check("Sub: can't add an invoice", sw.refused && sw.unchanged && H.anyPath(P("sub_try")) === 0, sw.status);
  const x = await login(b, "outsider");
  const xr = await H.apiRead(x, `projects/${PROJ}/invoices`);
  check("Other company: reads none of our invoices", H.noRows(xr), xr.body);
  const xw = await H.refusedViaApi(x, P(id1), "merge", { amount: 1 });
  check("Other company: can't change our invoice (refused, unchanged)", xw.refused && xw.unchanged, xw.status);
  const xd = await H.refusedViaApi(x, P(lumberId), "delete");
  check("Other company: can't delete our invoice", xd.refused && xd.unchanged && !!row(P(lumberId)), xd.status);

  await o.screenshot({ path: H.SH + "invoices.png" });
  check("No page errors", ![o, of, f, f2].some((p) => p.errs.length), [o, of, f, f2].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  // put the made-up job back the way it was
  H.wipe("invoices", mine + ` or data->>'description' like '${T}%'`);
  sql(`update hub_docs set data = ${H.lit(lumberOrig)}::jsonb where path = '${P(lumberId)}'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
