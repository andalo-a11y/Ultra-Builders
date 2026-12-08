// Rehearsal: the Project Hub's Closeout tab, every action (owner request 2026-12-07). Add a punch item or a closeout
// document (item required), responsible sub, due date, overdue display (tab, Overview, Company View), edit, mark
// done / reopen (the open count follows), attach a file, delete. Office can do the same. Field staff add and change
// closeout items too (owner decision 2026-12-07, migration 0023) but still no money. A sub and another company can't
// read or write it. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("closeout");
const CL = (id) => `projects/${PROJ}/closeout/${id}`;
const N = "Rehearsal ";
const mine = `data->>'item' like '${N}%'`;
const idOf = (item) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/closeout' and data->>'item' = ${H.lit(item)} limit 1`);
async function openCl(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`#v-closeout tr[data-open-cl="${id}"]`).click(); await sleep(400); }
async function addCl(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("[data-add-cl]").first().click(); await sleep(300);
  if (f.type) await p.selectOption("#cl-type", f.type); await p.fill("#cl-item", f.item);
  if (f.resp) await p.fill("#cl-resp", f.resp); if (f.due) await p.fill("#cl-due", f.due);
  await p.locator("#cl-save").click(); await sleep(800);
}
const pill = (p, id) => p.locator(`#v-closeout tr[data-open-cl="${id}"] .pill`).textContent();
const openCount = () => H.count("closeout", "not coalesce((data->>'done')::boolean, false)");

(async () => {
  H.wipe("closeout", mine);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "closeout");

  await addCl(o, { item: "" });
  check("An item needs a description", /Describe the item/.test(await errText(o, "#cl-err")));
  await addCl(o, { type: "doc", item: N + "Roofing warranty", resp: "Example Roofing", due: days(-3) });
  await addCl(o, { type: "punch", item: N + "Door 204 closer not latching", resp: "Example Hardware", due: days(10) });
  const w = await waitFor(() => idOf(N + "Roofing warranty")), d = idOf(N + "Door 204 closer not latching");
  const rw = w && row(CL(w));
  check("Owner adds a closeout document and a punch item", !!(w && d) && rw.type === "doc" && rw.responsible === "Example Roofing" && rw.due === days(-3) && rw.done === false, JSON.stringify(rw || {}).slice(0, 160));
  await sleep(600);
  check("Past its due date it shows Overdue; the other is Open", (await pill(o, w)) === "Overdue" && (await pill(o, d)) === "Open");
  check("Types are shown (Closeout Document / Punch Item)", /Closeout Document/.test(await o.locator(`tr[data-open-cl="${w}"]`).innerText()) && /Punch Item/.test(await o.locator(`tr[data-open-cl="${d}"]`).innerText()));
  check("The side menu counts open items", (await o.locator("#c-cl").textContent()) === String(openCount()));
  await H.tab(o, "overview"); await sleep(600);
  const ov = await o.locator("#v-overview").innerText();
  check("Overview: the overdue item is in Needs Attention and the Closeout box", /Roofing warranty[\s\S]*Was due/.test(ov), "");
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(2000);
  check("Company View: the overdue closeout item needs attention", /Closeout · Rehearsal Roofing warranty/.test(await o.locator("#v-company").innerText()));
  await o.evaluate((p) => { const s = document.querySelector("#proj-sel"); s.value = p; s.dispatchEvent(new Event("change")); }, PROJ); await sleep(1500);
  await H.tab(o, "closeout");

  // ---- edit, done, reopen, attach ----
  await openCl(o, d); await o.fill("#cl-due", days(-1)); await o.fill("#cl-notes", "Adjust arm"); await o.locator("#cl-save").click();
  check("Edit due date and notes", await waitFor(() => { const r = row(CL(d)) || {}; return r.due === days(-1) && r.notes === "Adjust arm"; }));
  const open0 = openCount();
  await openCl(o, w); await o.locator("#cl-done").check(); await o.locator("#cl-save").click();
  check("Mark an item done / received", await waitFor(() => (row(CL(w)) || {}).done === true));
  await sleep(600);
  check("…shown Done, and the open count drops", (await pill(o, w)) === "Done" && (await o.locator("#c-cl").textContent()) === String(open0 - 1));
  await openCl(o, w); await o.locator("#cl-done").uncheck(); await o.locator("#cl-save").click();
  check("Reopen it", await waitFor(() => (row(CL(w)) || {}).done === false));
  await openCl(o, w);
  await o.locator("#modal .ub-att input[type=file]").setInputFiles(H.screenshotFile("warranty.png"));
  await waitFor(async () => (await o.locator("#modal .ub-att .bar").count()) === 0 && (await o.locator("#modal .ub-att li").count()) === 1, 15000);
  await o.locator("#cl-save").click();
  check("Attach the warranty to the item", await waitFor(() => ((row(CL(w)) || {}).attachments || []).length === 1));

  // ---- office ----
  const of = await login(b, "office"); await openTab(of, "closeout");
  await openCl(of, d); await of.locator("#cl-done").check(); await of.locator("#cl-save").click();
  check("Office marks an item done", await waitFor(() => (row(CL(d)) || {}).done === true));

  // ---- field staff ----
  const f = await login(b, "field"); await openTab(f, "closeout");
  check("Field sees the closeout list", (await f.locator(`#v-closeout tr[data-open-cl="${w}"]`).count()) === 1);
  // owner decision 2026-12-07: field staff add and change closeout items (no money on them); migration 0023
  await addCl(f, { type: "punch", item: N + "Field door closer", resp: "Example Doors", due: days(5) });
  const fc = await waitFor(() => idOf(N + "Field door closer"));
  check("Field: adds a closeout item with + Add item (saved in the database)", !!fc && (row(CL(fc)) || {}).done === false, fc ? JSON.stringify(row(CL(fc)) || {}).slice(0, 160) : (await H.toastText(f)));
  await openCl(f, w); await f.locator("#cl-done").check(); await f.locator("#cl-save").click();
  check("Field: marks an item done", await waitFor(() => (row(CL(w)) || {}).done === true), await H.toastText(f));
  await openTab(of, "closeout");
  check("Office sees the field worker's closeout item", !!fc && !!(await waitFor(async () => (await of.locator(`#v-closeout tr[data-open-cl="${fc}"]`).count()) === 1, 15000)));
  const rfm = await H.refusedViaPage(f, `projects/${PROJ}/invoices/field_cl_inv`, "set", { vendor: N + "field try", amount: 1 });
  check("Field: still can't add an invoice (money)", rfm.permission && rfm.after === "", JSON.stringify(rfm).slice(0, 200));

  // ---- sub and another company ----
  const s = await login(b, "sub");
  check("Sub: reads no closeout items", H.noRows(await H.apiRead(s, `projects/${PROJ}/closeout`)));
  const sw = await H.refusedViaApi(s, CL(w), "merge", { done: true });
  check("Sub: can't mark their own warranty received", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our closeout items", H.noRows(await H.apiRead(x, `projects/${PROJ}/closeout`)));
  const xw = await H.refusedViaApi(x, CL(w), "delete");
  check("Other company: can't delete ours", xw.refused && xw.unchanged && !!row(CL(w)), xw.status);

  // ---- delete ----
  await openTab(o, "closeout");
  await openCl(o, d); await del(o, "#cl-del");
  check("Delete takes two presses and removes it", await waitFor(() => !row(CL(d))));
  await o.screenshot({ path: H.SH + "closeout.png" });
  check("No page errors", ![o, of, f].some((p) => p.errs.length), [o, of, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("closeout", mine);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
