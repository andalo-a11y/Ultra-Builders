// Rehearsal: the Project Hub's Plans & Documents tab, every action (owner request 2026-12-07). Add a document (title,
// type, discipline and date required) with its file, a change-order document with its number and cost, link an
// estimate, type chips / discipline / status / search filters, superseded versions, edit, CSV register, delete. Field
// staff can add plans (non-money) and open change-order documents but never see or change their cost (0023: the
// database cuts coAmount out for them; the totals panel and cost input are hidden); a sub and another company can't
// read or write. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("documents");
const DC = (id) => `projects/${PROJ}/documents/${id}`;
const N = "Rehearsal ";
const mine = `data->>'title' like '${N}%'`;
const idOf = (t) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/documents' and data->>'title' = ${H.lit(t)} limit 1`);
async function openDoc(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`tr[data-open-doc="${id}"]`).click(); await sleep(400); }
async function addDoc(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("#btn-add-doc, [data-add-doc]").first().click(); await sleep(300);
  if (f.title !== undefined) await p.fill("#x-title", f.title); if (f.type) await p.selectOption("#x-type", f.type);
  if (f.disc) await p.selectOption("#x-disc", f.disc); if (f.date !== undefined) await p.fill("#x-date", f.date);
  if (f.rev) await p.fill("#x-rev", f.rev); if (f.from) await p.fill("#x-from", f.from);
  if (f.cono) await p.fill("#x-cono", f.cono); if (f.coamt) await p.fill("#x-coamt", f.coamt); if (f.est) await p.selectOption("#x-est", f.est);
  if (f.file) { await p.locator('#x-slots input[type=file]').setInputFiles(H.screenshotFile(f.file)); await waitFor(async () => /Attached/.test(await H.toastText(p)), 15000); }
  await p.locator("#x-save").click(); await sleep(900);
}

(async () => {
  H.wipe("documents", mine); H.wipe("estimates", `data->>'vendor' = 'Rehearsal Doc Estimate'`);
  H.seed("estimates", "est_doc_reh", { vendor: "Rehearsal Doc Estimate", amount: 900, date: days(-3), status: "open", type: "Proposal" });
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "documents");
  const addBtn = (await o.locator("#btn-add-doc").count()) ? "#btn-add-doc" : "[data-add-doc]";
  check("Documents tab has an Add button", (await o.locator(addBtn).count()) >= 1);

  await addDoc(o, { title: "", date: "" });
  const e0 = await errText(o, "#x-err");
  check("Saving empty asks for title, type, discipline and date", /title/.test(e0) && /type/.test(e0) && /discipline/.test(e0) && /date/.test(e0), e0);
  await addDoc(o, { title: N + "Permit set", type: "plans", disc: "Architectural", date: days(-10), rev: "Rev 1", from: "Example Architects", file: "plan-sheet.png" });
  const ps = await waitFor(() => idOf(N + "Permit set"));
  const rp = ps && row(DC(ps));
  check("Owner adds a plan set with its file", !!rp && rp.type === "plans" && rp.discipline === "Architectural" && rp.rev === "Rev 1" && (rp.attachments || []).length === 1, JSON.stringify(rp || {}).slice(0, 160));
  await o.locator("#x-type").count();
  await addDoc(o, { title: N + "CO 3 signed", type: "co", disc: "General", date: days(-2), cono: "3", coamt: "1,250.00", est: "est_doc_reh" });
  const co = await waitFor(() => idOf(N + "CO 3 signed"));
  const rc = co && row(DC(co));
  check("A change-order document keeps its CO # and cost, linked to an estimate", !!rc && rc.coNumber === "3" && rc.coAmount === 1250 && rc.estimateId === "est_doc_reh", JSON.stringify(rc || {}).slice(0, 200));
  await sleep(600);
  check("…the CO totals panel counts it as pending", /Pending change orders\s*\$1,250/i.test(await o.locator("#doc-co").innerText()), await o.locator("#doc-co").innerText());

  // ---- filters ----
  await o.locator('[data-doctype="co"]').click(); await sleep(300);
  check("Type chip filters to change orders", (await o.locator(`tr[data-open-doc="${co}"]`).count()) === 1 && (await o.locator(`tr[data-open-doc="${ps}"]`).count()) === 0);
  await o.locator('[data-doctype=""]').click(); await o.selectOption("#dc-disc", "Architectural"); await sleep(300);
  check("Discipline filter", (await o.locator(`tr[data-open-doc="${ps}"]`).count()) === 1 && (await o.locator(`tr[data-open-doc="${co}"]`).count()) === 0);
  await o.selectOption("#dc-disc", ""); await o.fill("#dc-q", "Example Architects"); await sleep(300);
  check("Search by firm", (await o.locator(`tr[data-open-doc="${ps}"]`).count()) === 1 && (await o.locator(`tr[data-open-doc="${co}"]`).count()) === 0);
  await o.fill("#dc-q", ""); await sleep(200);

  // ---- edit: new revision supersedes the old ----
  await openDoc(o, ps); await o.selectOption("#x-status", "superseded"); await o.locator("#x-save").click();
  check("Mark the old set Superseded", await waitFor(() => (row(DC(ps)) || {}).status === "superseded"));
  await addDoc(o, { title: N + "Permit set rev 2", type: "plans", disc: "Architectural", date: days(-1), rev: "Rev 2" });
  await sleep(500);
  await o.selectOption("#dc-st", "active"); await sleep(300);
  check("'Current only' hides the superseded set", (await o.locator(`tr[data-open-doc="${ps}"]`).count()) === 0 && (await o.locator("tr[data-open-doc]", { hasText: "Rev 2" }).count()) === 1);
  await o.selectOption("#dc-st", ""); await sleep(200);
  await openDoc(o, co); await o.selectOption("#x-status", "approved"); await o.locator("#x-save").click(); await sleep(1000);
  check("Approving the CO document moves it to the approved total", /Approved change orders\s*\$1,250/i.test(await o.locator("#doc-co").innerText()));
  const csv = await H.csvOf(o, "#btn-export-doc");
  check("Export gives the document register CSV", /Type,Discipline,Title,From/.test(csv.text) && csv.text.includes(N + "Permit set rev 2") && /,3,1250\.00,/.test(csv.text) && /document-register/.test(csv.name), csv.name);

  // ---- field staff ----
  const f = await login(b, "field"); await openTab(f, "documents");
  check("Field sees Plans & Documents", (await f.locator("tr[data-open-doc]", { hasText: "Rev 2" }).count()) === 1);
  await addDoc(f, { title: N + "Field sketch", type: "other", disc: "General", date: days(0) });
  check("Field adds a document", !!(await waitFor(() => idOf(N + "Field Sketch") || idOf(N + "Field sketch"))));
  const fr = await H.apiRead(f, `projects/${PROJ}/documents`);
  const leak = (fr.rows || []).filter((r) => r.data.coAmount);
  check("Field: change-order document costs are hidden from field staff", leak.length === 0, leak.length ? `field reads coAmount ${leak.map((r) => r.data.coAmount).join(", ")} on ${leak.length} CO document(s)` : "");
  // the panel is hidden for them (FIELD_VIEW in src/app/hub/route.ts) and, since the database cuts the costs out, it can only add up $0
  const panelShown = await f.locator("#doc-co").isVisible().catch(() => false);
  const panel = await f.locator("#doc-co").textContent().catch(() => "") || "";
  check("Field: no change-order money totals on their Documents tab", !panelShown && !/\$\s*[1-9]/.test(panel), (panelShown ? "panel shown: " : "") + panel.replace(/\s+/g, " ").slice(0, 160));
  await openDoc(f, co);
  check("Field: the CO document opens without a cost field", (await f.locator("#x-title").inputValue()) === N + "CO 3 signed" && !(await f.locator("#x-coamt").isVisible()) && (await f.locator("#x-coamt").inputValue()) === "");
  await f.locator("#x-notes").fill("Field note on the CO"); await f.locator("#x-save").click();
  check("Field: saving the CO document keeps its cost", await waitFor(() => { const r = row(DC(co)) || {}; return r.notes === "Field note on the CO" && r.coAmount === 1250; }), JSON.stringify(row(DC(co)) || {}).slice(0, 200));
  const rcost = await H.refusedViaPage(f, DC(co), "merge", { coAmount: 99 });
  check("Field: changing a CO cost is refused and rolled back", rcost.permission && rcost.unchanged && !/coAmount/.test(rcost.local || ""),   // their copy is put back (it never has the cost)
    JSON.stringify(rcost).slice(0, 200));
  const rf = await H.refusedViaPage(f, `projects/${PROJ}/estimates/est_doc_reh`, "merge", { amount: 1 });
  check("Field: can't change the linked estimate (money)", rf.permission && rf.unchanged, rf.msg);

  // ---- sub and another company ----
  const s = await login(b, "sub");
  check("Sub: reads no Hub documents directly", H.noRows(await H.apiRead(s, `projects/${PROJ}/documents`)));
  const sw = await H.refusedViaApi(s, DC(co), "merge", { coAmount: 1 });
  check("Sub: can't change a document", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our documents", H.noRows(await H.apiRead(x, `projects/${PROJ}/documents`)));
  const xw = await H.refusedViaApi(x, DC(ps), "delete");
  check("Other company: can't delete our document", xw.refused && xw.unchanged && !!row(DC(ps)), xw.status);

  // ---- delete ----
  await openTab(o, "documents");
  await openDoc(o, ps); await del(o, "#x-del");
  check("Delete takes two presses and removes it", await waitFor(() => !row(DC(ps))));
  await o.screenshot({ path: H.SH + "documents.png", fullPage: true });
  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("documents", mine); H.wipe("estimates", `data->>'vendor' = 'Rehearsal Doc Estimate'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
