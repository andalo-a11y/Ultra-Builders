// Rehearsal: "Prepare next draw" in a project's Invoices section (owner request 2026-12-09). The button collects the
// bills that came in after the last draw that went out into a DRAFT draw for Nicole to check: cutoff = the last
// submitted/funded draw's date; earlier never-billed bills come along flagged; EAS Framing (our payroll crew),
// statement vendors, holds, retainage and possible duplicates of bills already on a sent draw are left off with the
// reason. Nicole removes/adds lines, enters her own lines (labor, PM...), downloads the sheet (Excel/PDF) and the
// supporting-invoices PDF, marks it ready, or deletes it. The app NEVER sets a draw to submitted or funded.
// Only staff who can handle money get the button; field staff without the switch get neither button nor data, and
// their writes are refused by the database. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const fs = require("fs");
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, rows, waitFor, openTab, login } = H;
const { check, done } = H.suite("draw-draft");
const D = (id) => `projects/${PROJ}/draws/${id}`, I = (id) => `projects/${PROJ}/invoices/${id}`;
const V = "Rehearsal DD ";
const SENT = days(-20);
const DRAWS = [
  ["dd_d1", { number: 1, status: "funded", requestedDate: days(-60), requestedAmount: 1000, fundedDate: days(-50), fundedAmount: 1000 }],
  ["dd_d2", { number: 2, status: "submitted", requestedDate: SENT, requestedAmount: 560 }],
];
const INV = [
  ["dd_on2", { vendor: V + "Steel", invoiceNo: "100", invoiceDate: days(-25), amount: 500, drawId: "dd_d2" }],            // billed on Draw 2
  ["dd_on2b", { vendor: V + "Tile", invoiceNo: "T-7", invoiceDate: days(-24), amount: 60, drawId: "dd_d2" }],
  ["dd_new", { vendor: V + "Steel", invoiceNo: "101", invoiceDate: days(-10), amount: 1000.1, category: "" }],          // after the cutoff
  ["dd_new2", { vendor: V + "Plumbing", invoiceNo: "P-55", invoiceDate: days(-5), amount: 249.9 }],
  ["dd_early", { vendor: V + "Electric", invoiceNo: "E-3", invoiceDate: days(-30), amount: 300 }],                     // before, never billed
  ["dd_eas", { vendor: "EAS Framing", invoiceNo: "W48", invoiceDate: days(-6), amount: 4000 }],                       // payroll crew
  ["dd_bfs", { vendor: "Builders FirstSource", invoiceNo: "S-1", invoiceDate: days(-6), amount: 75 }],               // statement vendor
  ["dd_dup", { vendor: V + "Steel, Inc.", invoiceNo: "INV #0100", invoiceDate: days(-4), amount: 500 }],              // = Steel #100 on Draw 2
  ["dd_hold", { vendor: V + "Glass", invoiceNo: "G-1", invoiceDate: days(-3), amount: 90, billStatus: "hold" }],
  ["dd_ret", { vendor: V + "Roofing", invoiceNo: "R-1", invoiceDate: days(-3), amount: 120, retainage: true }],
];
const ON = ["dd_new", "dd_new2", "dd_early"];
const appDrafts = () => rows("draws", "data ? 'prepared'");
const sentStatus = () => rows("draws").filter((r) => !["dd_d1", "dd_d2"].includes(r.id) && r.data.status !== "draft");
const panel = (p) => p.locator("#dd-overlay");
async function dl(p, sel) { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 20000 }), p.locator(sel).click()]); return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) }; }
async function setField(p, sel, v) { await p.fill(sel, v); await p.press(sel, "Tab"); await sleep(700); }

(async () => {
  // this suite owns the project's draws and invoices while it runs; everything is put back afterwards
  const keepDraws = H.snapshot("draws"), keepInv = H.snapshot("invoices");
  H.wipe("draws"); H.wipe("invoices");
  for (const [id, d] of DRAWS) H.seed("draws", id, { ...d, createdAt: new Date().toISOString() });
  for (const [id, d] of INV) H.seed("invoices", id, { attachments: [], ...d, createdAt: new Date().toISOString() });
  const b = await H.chromium.launch();
  try {
    const o = await login(b, "owner");
    await openTab(o, "invoices");
    const btn = o.locator("#btn-prep-draw");
    check("Owner: 'Prepare next draw' is in the Invoices section", await btn.isVisible());
    await H.tab(o, "overview");
    check("…and only there (hidden on other tabs)", !(await btn.isVisible()));
    await H.tab(o, "invoices");

    // ---- preview: cutoff, what goes on, what is left off ----
    await btn.click(); await sleep(800);
    const pv = await panel(o).innerText();
    check("Preview names the last draw that went out as the cutoff (Draw 2)", /last draw that went out is Draw 2/.test(pv), pv.slice(0, 200));
    check("Preview proposes Draw 3", /Prepare Draw 3/.test(pv));
    check("New bills after the cutoff are on it", pv.includes(V + "Steel") && pv.includes(V + "Plumbing"));
    check("An earlier bill never billed is on it, marked Earlier", pv.includes(V + "Electric") && /Earlier/.test(pv));
    await panel(o).locator("details.dd-skip > summary").click(); await sleep(200);
    const sk = await panel(o).innerText();
    check("EAS Framing is left off as our payroll crew", /EAS Framing[\s\S]*payroll crew/.test(sk), sk.slice(0, 400));
    check("Builders FirstSource left off (monthly statement)", /Builders FirstSource[\s\S]*statement/.test(sk));
    check("A possible duplicate of a bill already on Draw 2 is left off", /Possible duplicate[\s\S]*Draw 2/.test(sk));
    check("Hold and retainage bills are left off", /hold/i.test(sk) && /Retainage/.test(sk));
    check("Preview says nothing is sent", /Nothing is sent/.test(sk));
    check("Nothing is written by the preview", appDrafts().length === 0);

    // ---- create ----
    await panel(o).locator("[data-dd-create]").click();
    const made = await waitFor(() => appDrafts()[0]);
    const id = made && made.id;
    check("Create: one draft draw is written, status draft", !!made && made.data.status === "draft" && made.data.number === 3, JSON.stringify(made && made.data).slice(0, 200));
    check("…marked as prepared by the app, for Nicole", made && made.data.prepared && made.data.prepared.by === "app" && made.data.review === "draft");
    check("…based on Draw 2 with Draw 2's sent date as the cutoff", made && made.data.cutoff === SENT && made.data.basedOn && made.data.basedOn.drawId === "dd_d2");
    check("…with exactly the three bills", made && JSON.stringify(made.data.lines.map((l) => l.invoiceId).sort()) === JSON.stringify([...ON].sort()));
    check("Those bills are linked to the draft", await waitFor(() => ON.every((i) => (row(I(i)) || {}).drawId === id)));
    check("EAS Framing and the left-off bills are not linked", ["dd_eas", "dd_bfs", "dd_dup", "dd_hold", "dd_ret"].every((i) => !(row(I(i)) || {}).drawId));
    check("Bills already on Draw 2 stay on Draw 2", (row(I("dd_on2")) || {}).drawId === "dd_d2");
    await sleep(500);
    const ed = await panel(o).innerText();
    check("The draft opens: 'Draft — for Nicole' and the Needs input list (fee %, client, terms)", /Draft — for Nicole/.test(ed) && /Needs input/.test(ed) && /fee %/.test(ed));
    check("Without the fee % the total says Needs the fee % (never guessed)", /Needs the fee %/.test(ed));

    // ---- Nicole's edits ----
    await panel(o).locator('[data-dd-rm="dd_new2"]').click();
    check("Remove a line: off the draft and the bill unlinked", await waitFor(() => !(row(D(id)).lines || []).some((l) => l.invoiceId === "dd_new2") && !(row(I("dd_new2")) || {}).drawId));
    check("…the bill itself is unchanged", (row(I("dd_new2")) || {}).amount === 249.9);
    await sleep(600);
    await panel(o).locator('.dd-new [data-dd-add="dd_new2"]').click();
    check("Add it back from 'Not on this draft yet'", await waitFor(() => (row(D(id)).lines || []).some((l) => l.invoiceId === "dd_new2") && (row(I("dd_new2")) || {}).drawId === id));
    await sleep(600);
    await panel(o).locator("details.dd-skip > summary").click(); await sleep(200);
    check("EAS Framing has no 'Add anyway'", (await panel(o).locator('[data-dd-add="dd_eas"]').count()) === 0);
    await panel(o).locator('[data-dd-add="dd_hold"]').click();
    check("A held bill can be added by hand, noted", await waitFor(() => (row(D(id)).lines || []).some((l) => l.invoiceId === "dd_hold" && /Added by hand/.test(l.note || ""))));
    await sleep(600);
    await panel(o).locator('[data-dd-rm="dd_hold"]').click();
    await waitFor(() => !(row(I("dd_hold")) || {}).drawId);
    await sleep(600);
    await o.fill("#dd-xlbl", "GC Labor (10 hours)"); await o.fill("#dd-xamt", "600"); await panel(o).locator("[data-dd-xadd]").click();
    check("Add a line Nicole enters (our GC labor)", await waitFor(() => (row(D(id)).extra || []).some((x) => x.label === "GC Labor (10 hours)" && x.amount === 600)));
    await sleep(600);
    await setField(o, "#dd-fee", "10");
    await setField(o, "#dd-client", "Rehearsal Owner\n1 Made Up Road");
    await setField(o, "#dd-terms", "PAYMENT TERMS: DUE IN 14 DAYS");
    for (const s of await panel(o).locator("select.dd-sel").all()) {
      const v = await s.evaluate((el) => (el.options[1] || {}).value || "");
      await s.selectOption(v); await sleep(700);
    }
    const r1 = row(D(id));
    check("Fee %, client and terms are saved on the draft", r1.feePct === 10 && /Rehearsal Owner/.test(r1.client) && /14 DAYS/.test(r1.terms));
    await sleep(500);
    // hard costs 1000.10 + 249.90 + 300 + 600 = 2150.00; fee 10% = 215.00; total 2365.00
    const tot = await panel(o).locator(".dd-tot").innerText();
    check("Totals: hard costs $2,150.00, fee $215.00, total $2,365.00", tot.includes("$2,150.00") && tot.includes("$215.00") && tot.includes("$2,365.00"), tot.replace(/\s+/g, " "));

    // ---- downloads ----
    const x = await dl(o, "[data-dd-xlsx]");
    check("Download sheet (Excel): named like our files, a real .xlsx", /^Ultra Builders_.*_Draw 3_\d{8}\.xlsx$/.test(x.name) || /_Draw 3_\d{8}\.xlsx$/.test(x.name), x.name);
    check("…zip with the sheet, the lines and the DRAFT line", x.buf.slice(0, 2).toString() === "PK" && x.buf.includes(V + "Electric") && x.buf.includes("GC Labor (10 hours)") && /DRAFT/.test(x.buf.toString("latin1")));
    const pdf = await dl(o, "[data-dd-pdf]");
    check("Download sheet (PDF)", /_Draw 3_\d{8}\.pdf$/.test(pdf.name) && pdf.buf.slice(0, 5).toString() === "%PDF-", pdf.name);
    const bk = await dl(o, "[data-dd-backup]");
    check("Download supporting invoices (PDF) — one file, placeholder pages for bills with no file", /Supporting Invoices_\d{8}\.pdf$/.test(bk.name) && bk.buf.slice(0, 5).toString() === "%PDF-" && bk.buf.length > 1000, bk.name);

    // ---- ready / back / never sent ----
    await panel(o).locator("[data-dd-ready]").click();
    check("Mark ready: review = ready, requested amount = the total, status stays draft",
      await waitFor(() => { const r = row(D(id)) || {}; return r.review === "ready" && r.requestedAmount === 2365 && r.status === "draft"; }), JSON.stringify(row(D(id))).slice(0, 200));
    await sleep(600);
    check("…the panel says Ready for Nicole to send", /Ready for Nicole to send/.test(await panel(o).innerText()));
    await panel(o).locator("[data-dd-unready]").click();
    check("Back to draft", await waitFor(() => (row(D(id)) || {}).review === "draft" && (row(D(id)) || {}).status === "draft"));
    await panel(o).locator("[data-dd-close]").first().click(); await sleep(300);

    // the Loan Draws card and the old draw editor keep the draft's lines (the editor now merges, not replaces)
    await H.tab(o, "draws"); await sleep(600);
    check("Loan Draws shows the card with 'Draft — for Nicole'", (await o.locator("#v-draws .pill", { hasText: "Draft — for Nicole" }).count()) === 1);
    await o.locator(`[data-edit-draw="${id}"]`).click(); await sleep(400);
    await o.fill("#d-notes", "Checked lines 1-3"); await o.locator("#d-save").click();
    check("Saving the draft in the Loan Draws editor keeps its lines, fee % and extra lines",
      await waitFor(() => { const r = row(D(id)) || {}; return r.notes === "Checked lines 1-3" && (r.lines || []).length === 3 && r.feePct === 10 && (r.extra || []).length === 1 && r.status === "draft"; }));
    check("No draw was ever set to submitted or funded by the app", sentStatus().length === 0, JSON.stringify(sentStatus()).slice(0, 200));
    check("Draws 1 and 2 untouched", row(D("dd_d1")).status === "funded" && row(D("dd_d2")).status === "submitted" && row(D("dd_d2")).requestedDate === SENT);

    // pressing the button again opens the same draft (no second draft)
    await H.tab(o, "invoices"); await btn.click(); await sleep(800);
    check("Pressing again opens the same draft, no duplicate draft", appDrafts().length === 1 && /Draw 3/.test(await panel(o).innerText()));

    // ---- money gating ----
    const f = await login(b, "field");
    await f.goto(H.BASE + "/hub#invoices"); await sleep(2500);
    check("Field without the money switch: no button anywhere on the page", (await f.locator("#btn-prep-draw").count()) === 0 && !(await f.evaluate(() => typeof window.__ubDrawDraft === "function")));
    const fr = await H.apiRead(f, `projects/${PROJ}/draws`);
    check("Field: reads no draws", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
    let rf = await H.refusedViaApi(f, D("dd_field"), "set", { number: 9, status: "draft", prepared: { by: "app" } });
    check("Field: writing a draft draw is refused, nothing saved", rf.refused && rf.unchanged && H.anyPath(D("dd_field")) === 0, rf.status);
    rf = await H.refusedViaApi(f, I("dd_new2"), "merge", { drawId: "dd_field" });
    check("Field: linking a bill to a draw is refused", rf.refused && rf.unchanged, rf.status);
    sql(`update company_members set money = true where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    try {
      const f2 = await login(b, "field2"); await openTab(f2, "invoices");
      check("Field + money switch: sees the button", await f2.locator("#btn-prep-draw").isVisible());
    } finally {
      sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    }
    const s = await login(b, "sub");
    const sw = await H.refusedViaApi(s, D(id), "merge", { status: "submitted" });
    check("Sub: can't touch the draft", sw.refused && sw.unchanged, sw.status);

    // ---- delete ----
    await o.locator("[data-dd-del]").click(); await sleep(150); await o.locator("[data-dd-del]").click();
    check("Delete takes two presses and removes the draft", await waitFor(() => !row(D(id))));
    check("…its bills stay, off any draw again", await waitFor(() => ON.every((i) => row(I(i)) && !row(I(i)).drawId)));
    await o.screenshot({ path: H.SH + "draw-draft.png" });
    check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  } finally {
    H.wipe("draws"); H.wipe("invoices");
    for (const r of keepDraws) H.seed("draws", r.id, r.data);
    for (const r of keepInv) H.seed("invoices", r.id, r.data);
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
