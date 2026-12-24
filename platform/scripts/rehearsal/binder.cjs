// Rehearsal: the Closeout binder on the Closeout tab (owner request 2026-12-17: "click print closeout"; all warranties,
// materials, products, who was on the job, in one place). Made-up data only.
//  - an invoice with a model number shows as a product suggestion; Add saves a confirmed row (model kept, source linked)
//  - the vendor shows as a team suggestion; "Not needed" stores it dismissed and it does not come back
//  - a warranty row takes an uploaded file (non-money); Print closeout downloads a PDF whose page count grows by exactly
//    the divider page + the attached PDF's pages + one page per picture
//  - field staff without the money switch see the binder read-only and the database refuses their write
//  - a sub and another company read none of it and can't write it
require("./media-guard.cjs");
const fs = require("fs");
const { PDFDocument } = require("pdf-lib");
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, row, waitFor, openTab, login } = H;
const { check, done } = H.suite("binder");
const BD = (id) => `projects/${PROJ}/binder/${id}`;
const INV = "rh_binder_inv1", VENDOR = "Rehearsal Binder Appliances", MODEL = "RX30ZZ900";
const PDF = "d87af5355a72325d43faa55e2f021a69";   // fake-export's plan-set-a.pdf
const mine = `data::text like '%Rehearsal%' or data->>'sourceKey' = 'inv:${INV}'`;
const money = (who, on) => sql(`update company_members set money = ${on} where user_id = (select id from auth.users where email = '${who}@rehearsal.test')`);
const idWhere = (w) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/binder' and (${w}) limit 1`);
const field = (p, label) => p.locator(".cb-sheet .cb-body label").filter({ has: p.locator(`xpath=./span[normalize-space(.)=${JSON.stringify(label)}]`) }).locator("input, textarea").first();

async function printPdf(p) {
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.locator("[data-cb-print]").click()]);
  const path = await dl.path();
  const doc = await PDFDocument.load(fs.readFileSync(path));
  return { pages: doc.getPageCount(), name: dl.suggestedFilename() };
}

(async () => {
  const clean = () => { H.wipe("binder", mine); sql(`delete from hub_docs where path = ${H.lit(`projects/${PROJ}/invoices/${INV}`)}`); };
  const fieldMoney = sql(`select money from company_members where user_id = (select id from auth.users where email = 'field@rehearsal.test') limit 1`) === "t";
  clean(); process.on("exit", () => { try { clean(); money("field", fieldMoney); } catch (e) {} });
  H.seed("invoices", INV, { vendor: VENDOR, invoiceNo: "RB-1001", invoiceDate: "2026-12-01", amount: 1, category: "Appliances",
    description: `Rehearsal range ${MODEL} 30 in for 95 pesos, USD1200` });   // Codex R7-01: a price in words, and one that looks like a model
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "closeout");
  check("Closeout tab shows the binder with Print closeout", await waitFor(async () => (await o.locator("#v-binder [data-cb-print]").count()) === 1, 15000));

  // ---- product suggestion → Add ----
  const sug = o.locator(`[data-cb-sug="inv:${INV}"]`);
  check("An invoice with a model number is suggested as a product", await waitFor(async () => (await sug.count()) === 1, 15000));
  check("…showing the model and the invoice it came from", /RX30ZZ900/.test(await sug.textContent()) && /RB-1001/.test(await sug.textContent()));
  check("R7-01: the suggestion shows no price (95 pesos, USD1200)", !/\b95\b|peso|1200|USD/i.test(await sug.textContent()), await sug.textContent());
  await o.locator(`[data-cb-accept="inv:${INV}"]`).click(); await sleep(300);
  await field(o, "Location").fill("Rehearsal kitchen");
  await o.locator("[data-cb-save]").click();
  const pid = await waitFor(() => idWhere(`data->>'sourceKey' = 'inv:${INV}'`));
  const pr = pid ? row(BD(pid)) : null;
  check("Add saves a confirmed product row", !!pr && pr.status === "confirmed" && pr.kind === "product", JSON.stringify(pr || {}).slice(0, 200));
  check("…with the model, group, location and source invoice (no amount copied)", !!pr && pr.model.includes(MODEL) && pr.group === "Appliances"
    && pr.location === "Rehearsal kitchen" && pr.source && pr.source.id === INV && !("amount" in pr) && !JSON.stringify(pr).includes('"amount"'));
  check("R7-01: …and no price is saved", !!pr && !/\b95\b|peso|1200|USD/i.test(JSON.stringify([pr.item, pr.description, pr.model])), pr && JSON.stringify([pr.item, pr.description, pr.model]));
  // a row confirmed before the rule still holds the invoice's own words: the screen and the print model leave the price out
  H.seed("binder", "rh_binder_old", { kind: "product", status: "confirmed", group: "Appliances", item: "Horno AB123 por 95 pesos", description: "Horno AB123 noventa y cinco pesos", model: "AB123, USD1200", source: { kind: "invoice", id: "x" } });
  const oldTr = o.locator('[data-cb-sec="product"] tr[data-cb="rh_binder_old"]');
  await o.reload(); await openTab(o, "closeout");
  check("R7-01: an older saved row shows without its price", await waitFor(async () => (await oldTr.count()) === 1, 15000) && /AB123/.test(await oldTr.textContent()) && !/95|peso|1200|noventa/i.test(await oldTr.textContent()), (await oldTr.count()) ? await oldTr.textContent() : "no row");
  const printed = await o.evaluate(() => JSON.stringify(window.__ubBinderTest.model().products));
  check("R7-01: …and prints without it", /AB123/.test(printed) && !/\b95\b|peso|1200|USD|noventa/i.test(printed), printed.slice(0, 300));
  H.wipe("binder", "doc_id = 'rh_binder_old'");
  check("…and the suggestion is gone", await waitFor(async () => (await sug.count()) === 0));
  check("The product shows in Products & equipment", await waitFor(async () => (await o.locator(`[data-cb-sec="product"] tr[data-cb="${pid}"]`).count()) === 1));

  // ---- two people on one row: only the changed fields are sent, so someone else's edit meanwhile is kept ----
  await o.locator(`[data-cb-sec="product"] tr[data-cb="${pid}"]`).click(); await sleep(300);
  sql(`update hub_docs set data = jsonb_set(data, '{serial}', '"SN-REHEARSAL-1"') where path = ${H.lit(BD(pid))}`);   // the other person's save
  await field(o, "Location").fill("Rehearsal kitchen island");
  await o.locator("[data-cb-save]").click();
  const both = await waitFor(() => { const r = row(BD(pid)) || {}; return r.location === "Rehearsal kitchen island" && r.serial === "SN-REHEARSAL-1"; });
  check("Editing a row keeps someone else's change to another field", !!both, JSON.stringify(row(BD(pid)) || {}).slice(0, 200));

  // ---- team suggestion → Not needed ----
  const tkey = "vendor:rehearsal binder appliances";
  check("The vendor is suggested for the team", await waitFor(async () => (await o.locator(`[data-cb-sug="${tkey}"]`).count()) === 1));
  await o.locator(`[data-cb-dismiss="${tkey}"]`).click();
  const tid = await waitFor(() => idWhere(`data->>'sourceKey' = '${tkey}'`));
  check("Not needed stores it as dismissed", !!tid && (row(BD(tid)) || {}).status === "dismissed");
  check("…and it does not come back", await waitFor(async () => (await o.locator(`[data-cb-sug="${tkey}"]`).count()) === 0));

  // ---- a team row with contacts (typed) ----
  await o.locator('[data-cb-add="team"]').click(); await sleep(300);
  await field(o, "Company").fill("Rehearsal Plumbing Co");
  await field(o, "Contacts (one per line: Name | title | phone | email)").fill("Pat Example | PM | 555-0100 | pat@example.test\nLee Example | Super");
  await o.locator("[data-cb-save]").click();
  const mid = await waitFor(() => idWhere(`data->>'company' = 'Rehearsal Plumbing Co'`));
  const mr = mid ? row(BD(mid)) : null;
  check("Add team member: contacts saved one per person", !!mr && mr.contacts.length === 2 && mr.contacts[0].phone === "555-0100" && mr.contacts[1].title === "Super", JSON.stringify(mr || {}).slice(0, 200));

  // ---- Import rows (.json): checked like typed rows, already-there rows skipped, so a second import adds nothing ----
  const imp = H.DIR + "/binder-import.json";
  fs.writeFileSync(imp, JSON.stringify([
    { kind: "finish", status: "confirmed", room: "Rehearsal Living", surface: "Walls", item: "Wall paint", brand: "Example Paints", color: "Example White", sheen: "Flat", installer: "Example Painting", order: 0 },
    { kind: "finish", status: "confirmed", room: "Rehearsal Living", surface: "Trim", item: "Trim paint", brand: "", color: "", sheen: "Semi-gloss", installer: "", order: 1, amount: 999, evil: "<img src=x onerror=alert(1)>" },
    { kind: "nonsense", item: "Rehearsal not a row" },
    { kind: "team", status: "confirmed", group: "Other", company: "Rehearsal Plumbing Co", role: "", address: "", scope: "", contacts: [{ name: "Pat Example", title: "PM", phone: "555-0100", email: "pat@example.test" }, { name: "Lee Example", title: "Super", phone: "", email: "" }], warranty: "" },
  ]));
  const importOnce = async () => { o.once("dialog", (d) => d.accept()); await o.locator("[data-cb-import-file]").setInputFiles(imp); await sleep(2500); };
  await importOnce();
  const fins = () => Number(sql(`select count(*) from hub_docs where parent = 'projects/${PROJ}/binder' and data->>'room' = 'Rehearsal Living'`));
  check("Import rows adds the new finish rows", await waitFor(() => fins() === 2), String(fins()));
  const trim = row(BD(idWhere(`data->>'item' = 'Trim paint'`)));
  check("…keeping only binder fields (no amount, no unknown fields)", !!trim && !("amount" in trim) && !("evil" in trim) && trim.sheen === "Semi-gloss", JSON.stringify(trim || {}).slice(0, 200));
  check("…skipping a non-binder row and a team member already there", sql(`select count(*) from hub_docs where parent = 'projects/${PROJ}/binder' and (data->>'company' = 'Rehearsal Plumbing Co' or data->>'item' = 'Rehearsal not a row')`) === "1");
  await importOnce();
  check("Importing the same file again adds nothing", fins() === 2 && /Nothing new to import/.test(await H.toastText(o)), await H.toastText(o));

  // ---- R6-02: switching projects while an import is saving: every row still lands in the project it was started in ----
  // (today the page hands each save to its data layer at once, so this also passed on the pre-fix code; it guards a
  // later change that makes saves wait. The open-form check below is the one that failed before the fix.)
  const OTHER = "rh-binder-other-proj";
  const otherRows = () => Number(sql(`select count(*) from hub_docs where parent = 'projects/${OTHER}/binder'`));
  const imp2 = H.DIR + "/binder-import-switch.json";
  fs.writeFileSync(imp2, JSON.stringify([0, 1, 2, 3].map((i) => ({ kind: "finish", status: "confirmed", room: "Rehearsal Switch", surface: "Wall " + i, item: "Switch paint " + i, order: i }))));
  o.removeAllListeners("dialog");   // the earlier "nothing new" import left its one-time handler waiting
  let slowed = 0;
  await o.route("**/api/hub/write*", async (r) => { slowed++; await sleep(700); await r.continue(); });
  o.once("dialog", (d) => d.accept());
  await o.locator("[data-cb-import-file]").setInputFiles(imp2);
  await waitFor(() => slowed > 0, 8000);
  await o.evaluate((p) => window.__ubBinder(p, "closeout"), OTHER);   // what the page does when another project is opened
  const swN = () => Number(sql(`select count(*) from hub_docs where parent = 'projects/${PROJ}/binder' and data->>'room' = 'Rehearsal Switch'`));
  check("R6-02: the saves were slowed so the switch happened mid-import", slowed > 0 && swN() < 4, `slowed ${slowed}, saved ${swN()}`);
  check("R6-02: an import interrupted by a project switch still saves every row to the first project", await waitFor(() => swN() === 4, 20000), `${swN()} of 4; slowed ${slowed}`);
  check("R6-02: …and writes nothing to the project opened meanwhile", otherRows() === 0, String(otherRows()));
  await o.unroute("**/api/hub/write*");
  H.wipe("binder", `data->>'room' = 'Rehearsal Switch'`);

  // ---- R6-02: an open row form saves to the project it was opened in, even after a switch ----
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");
  await o.locator('[data-cb-add="team"]').click(); await sleep(300);
  await field(o, "Company").fill("Rehearsal Switch Form Co");
  await o.evaluate((p) => window.__ubBinder(p, "closeout"), OTHER);
  await o.locator("[data-cb-save]").click();
  const fid = await waitFor(() => idWhere(`data->>'company' = 'Rehearsal Switch Form Co'`), 10000);
  check("R6-02: a form opened in one project saves there after a switch", !!fid && otherRows() === 0, `${fid} other=${otherRows()}`);
  if (fid) sql(`delete from hub_docs where path = ${H.lit(BD(fid))}`);
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");

  // ---- print without files, then add warranty files and print again ----
  const p0 = await printPdf(o);
  {   // R6-02: switching projects while the PDF is being made keeps the first project's name on the file
    const [dl] = await Promise.all([o.waitForEvent("download", { timeout: 60000 }),
      o.locator("[data-cb-print]").click().then(() => o.evaluate((p) => window.__ubBinder(p, "closeout"), OTHER))]);
    check("R6-02: a binder printed across a project switch keeps the first project's file name", dl.suggestedFilename() === p0.name, `${dl.suggestedFilename()} vs ${p0.name}`);
    await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");
  }
  check("Print closeout downloads the binder PDF", p0.pages >= 2 && /Closeout Binder/.test(p0.name), JSON.stringify(p0));
  await o.locator('[data-cb-add="warranty"]').click(); await sleep(300);
  await field(o, "Item").fill("Rehearsal range warranty");
  await o.locator(".cb-sheet [data-cb-file]").setInputFiles(H.screenshotFile("warranty.png"));
  const upOk = await waitFor(async () => (await o.locator(".cb-sheet .cb-f a").count()) === 1, 20000);
  const upMsg = upOk ? "" : (await o.locator(".cb-sheet").textContent()).slice(-300);
  await o.locator("[data-cb-save]").click();
  const wid = await waitFor(() => idWhere(`data->>'item' = 'Rehearsal range warranty'`));
  const wr = wid ? row(BD(wid)) : null;
  check("A warranty row keeps the uploaded file", !!wr && wr.files.length === 1 && /^\/_blob\/[0-9a-f]{32}$/.test(wr.files[0].url), upMsg || JSON.stringify(wr || {}).slice(0, 200));
  const fileId = wr && wr.files[0] ? wr.files[0].url.slice(7) : "";
  check("…stored as a non-money file", !!fileId && sql(`select money from hub_files where id = '${fileId}'`) === "f",
    fileId && sql(`select money from hub_files where id = '${fileId}'`));
  // a warranty PDF (the fake export's plan set) on a second row, written the way the page writes it
  H.seed("binder", "rh_binder_w2", { kind: "warranty", status: "confirmed", item: "Rehearsal fireplace manual", inBinder: true, notes: "",
    files: [{ id: PDF, url: "/_blob/" + PDF, name: "manual.pdf", contentType: "application/pdf", size: 595 }] });
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");   // a hash-only goto doesn't reload the page
  check("A seeded warranty row with a PDF shows in Warranties & manuals", await waitFor(async () => (await o.locator('[data-cb-sec="warranty"] tr[data-cb="rh_binder_w2"]').count()) === 1, 15000));
  const pdfPages = await o.evaluate(async (id) => { const r = await fetch("/_blob/" + id); return r.ok ? Array.from(new Uint8Array(await r.arrayBuffer())) : null; }, PDF)
    .then(async (bytes) => bytes ? (await PDFDocument.load(Uint8Array.from(bytes))).getPageCount() : -1);
  const p1 = await printPdf(o);
  // the two warranty rows add 2 table rows (same pages unless they spill), the divider page, the PDF's pages and the picture
  const extra = p1.pages - p0.pages;
  check("Print closeout appends every warranty file (divider + PDF pages + 1 per picture)", pdfPages > 0 && extra >= 1 + pdfPages + 1 && extra <= 2 + pdfPages + 1,
    `before ${p0.pages}, after ${p1.pages}, attached PDF ${pdfPages} pages`);

  // ---- field staff without money: read only, writes refused ----
  money("field", false);
  const f = await login(b, "field"); await openTab(f, "closeout");
  check("Field (no money): sees the binder rows", await waitFor(async () => (await f.locator(`#v-binder tr[data-cb="${pid}"]`).count()) === 1, 15000));
  check("Field (no money): no Add buttons and no suggestions", (await f.locator("#v-binder [data-cb-add], #v-binder [data-cb-sug]").count()) === 0);
  const rf = await H.refusedViaPage(f, BD("rh_binder_field"), "set", { kind: "finish", status: "confirmed", room: "Rehearsal", item: "x" });
  check("Field (no money): the database refuses a binder write", rf.permission && rf.after === "", JSON.stringify(rf).slice(0, 200));

  // ---- sub and another company ----
  const s = await login(b, "sub");
  check("Sub: reads no binder rows", H.noRows(await H.apiRead(s, `projects/${PROJ}/binder`)));
  const sw = await H.refusedViaApi(s, BD(pid), "merge", { model: "X" });
  check("Sub: can't change a binder row", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our binder", H.noRows(await H.apiRead(x, `projects/${PROJ}/binder`)));
  const xw = await H.refusedViaApi(x, BD(pid), "delete");
  check("Other company: can't delete it", xw.refused && xw.unchanged && !!row(BD(pid)), xw.status);

  // ---- remove (owner) ----
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");
  o.removeAllListeners("dialog");   // the second import asked nothing, so its one-time handler is still waiting
  o.once("dialog", (d) => d.accept());
  await o.locator(`[data-cb-sec="team"] tr[data-cb="${mid}"]`).click(); await sleep(300);
  await o.locator(".cb-sheet button:has-text('Remove')").click();
  check("Remove deletes the row after a confirm", await waitFor(() => !row(BD(mid))));
  await o.screenshot({ path: H.SH + "binder.png", fullPage: false });
  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  money("field", fieldMoney);
  clean();
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
