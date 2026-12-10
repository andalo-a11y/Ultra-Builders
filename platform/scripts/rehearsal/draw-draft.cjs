// Rehearsal: "Prepare next draw" in a project's Invoices section (owner request 2026-12-09, owner answers 2026-12-09).
// The button collects the bills that came in after the last draw that went out into a DRAFT draw for Nicole to check:
// cutoff = the last submitted/funded draw's date; earlier never-billed bills come along flagged; EAS Framing invoices
// go on as labor in the "Framing / GC Labor" section, like the past 225 sheets (payroll, not a sub); statement vendors, holds, retainage and possible
// duplicates of bills already on a sent draw are left off with the reason. Our crew's labor comes from the time clock
// (approved hours of THIS project after the cutoff), one line per person at the project's rate for the trade Nicole
// picks, in the same section. Per-person crew lines and hours are office-only (owner 2026-12-09): never stored on the
// draft (totals only), served only by /api/hub/draw-labor to owner/admin/office. Fee % is
// the project's (default 12%), changeable for the project or as a one-off. The sheet is cumulative (Draw 2's bills
// listed without amounts). Nicole removes/adds lines, downloads the sheet (Excel/PDF) and the supporting-invoices PDF
// (FRAMING / GC LABOR divider, LABOR SUPPORT page, EAS divider), marks it ready, or deletes it. The app NEVER sets a draw to submitted or funded.
// Only staff who can handle money get the button; only owner/admin/office can load crew hours; field staff without
// the switch get neither button nor data, and their writes are refused by the database. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const fs = require("fs");
const { execFileSync } = require("child_process");
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, lit, sleep, days, row, rows, waitFor, openTab, login } = H;
const { check, done } = H.suite("draw-draft");
const D = (id) => `projects/${PROJ}/draws/${id}`, I = (id) => `projects/${PROJ}/invoices/${id}`, P = `projects/${PROJ}`;
const V = "Rehearsal DD ";
const SENT = days(-20);
const mmdd = (iso) => iso.slice(5, 7) + iso.slice(8, 10) + iso.slice(0, 4);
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
  ["dd_eas", { vendor: "EAS Framing", invoiceNo: "W48", invoiceDate: days(-6), amount: 4000 }],                       // payroll crew, billed as labor
  ["dd_bfs", { vendor: "Builders FirstSource", invoiceNo: "S-1", invoiceDate: days(-6), amount: 75 }],               // statement vendor
  ["dd_dup", { vendor: V + "Steel, Inc.", invoiceNo: "INV #0100", invoiceDate: days(-4), amount: 500 }],              // = Steel #100 on Draw 2
  ["dd_hold", { vendor: V + "Glass", invoiceNo: "G-1", invoiceDate: days(-3), amount: 90, billStatus: "hold" }],
  ["dd_ret", { vendor: V + "Roofing", invoiceNo: "R-1", invoiceDate: days(-3), amount: 120, retainage: true }],
];
const ON = ["dd_new", "dd_new2", "dd_early", "dd_eas"];
const appDrafts = () => rows("draws", "data ? 'prepared'");
const sentStatus = () => rows("draws").filter((r) => !["dd_d1", "dd_d2"].includes(r.id) && r.data.status !== "draft");
const panel = (p) => p.locator("#dd-overlay");
const FIELD = () => sql("select id from auth.users where email = 'field@rehearsal.test'");
const NOTE = "Rehearsal DD crew hours";
// a closed shift on this project: start `ago` days back, `h` hours long
const shift = (ago, h, approved, proj) => sql(`insert into public.time_entries(company_id, user_id, project_ref, project_name, clock_in, clock_out, notes, approved_at)
  values ('${CO_ID}', '${FIELD()}', ${lit(proj || PROJ)}, '103 Granite Ridge', now() - interval '${ago} days', now() - interval '${ago} days' + interval '${h} hours', ${lit(NOTE)}, ${approved ? "now()" : "null"})`);
const PARK = "rehearsal_dd_parked:";
const park = () => sql(`update public.time_entries set project_ref = ${lit(PARK)} || project_ref where company_id = '${CO_ID}' and project_ref = ${lit(PROJ)} and notes is distinct from ${lit(NOTE)}`);
const unpark = () => sql(`update public.time_entries set project_ref = substr(project_ref, ${PARK.length + 1}) where company_id = '${CO_ID}' and project_ref like ${lit(PARK + "%")}`);
async function dl(p, sel) { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.locator(sel).click()]); const f = await d.path(); return { name: d.suggestedFilename(), buf: fs.readFileSync(f), file: f }; }
function pdfText(f) { try { return execFileSync("pdftotext", ["-layout", f, "-"]).toString(); } catch (e) { return null; } }
async function setField(p, sel, v) { await p.fill(sel, v); await p.press(sel, "Tab"); await sleep(800); }
const apiLabor = (p, from, to) => p.evaluate(async ([pr, f, t]) => { const r = await fetch(`/api/hub/draw-labor?project=${encodeURIComponent(pr)}&from=${f}&to=${t}`); return r.status; }, [PROJ, from, to]);

(async () => {
  // this suite owns the project's draws and invoices (and its draw settings) while it runs; all put back afterwards
  const keepDraws = H.snapshot("draws"), keepInv = H.snapshot("invoices"), keepProj = sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = ${lit(P)}`);
  H.wipe("draws"); H.wipe("invoices");
  sql(`update hub_docs set data = data - 'drawSettings' where company_id = '${CO_ID}' and path = ${lit(P)}`);
  sql(`delete from public.time_entries where notes = ${lit(NOTE)}`);
  // shifts other suites left on this project (time.cjs approves a week of 103 Granite Ridge, field-home / hub-today
  // clock in there) would be counted as crew hours: park them under another project ref while this suite runs and put
  // them back afterwards (an earlier run that stopped midway is put back first). Stress test 2026-12-09.
  unpark(); park();
  for (const [id, d] of DRAWS) H.seed("draws", id, { ...d, createdAt: new Date().toISOString() });
  for (const [id, d] of INV) H.seed("invoices", id, { attachments: [], ...d, createdAt: new Date().toISOString() });
  shift(25, 9, true);   // before the cutoff: on Draw 2's period, not this one
  shift(5, 8, true); shift(4, 6, true);
  shift(3, 4, false);   // not approved yet
  shift(2, 7, true, "rehearsal_other_job");   // another job: never on this project's draw
  const fieldName = sql(`select coalesce(nullif(full_name, ''), split_part(email, '@', 1)) from profiles where id = '${FIELD()}'`);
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
    check("EAS Framing's invoice is on it, as our payroll crew billed as labor", /EAS Framing[\s\S]*billed to the client as labor/.test(pv), pv.slice(0, 600));
    await panel(o).locator("details.dd-skip > summary").click(); await sleep(200);
    const sk = await panel(o).locator("details.dd-skip").innerText();
    check("Builders FirstSource left off (monthly statement)", /Builders FirstSource[\s\S]*statement/.test(sk));
    check("A possible duplicate of a bill already on Draw 2 is left off", /Possible duplicate[\s\S]*Draw 2/.test(sk));
    check("Hold and retainage bills are left off", /hold/i.test(sk) && /Retainage/.test(sk));
    check("EAS Framing is not in the left-off list", !/EAS Framing/.test(sk));
    check("Preview says nothing is sent", /Nothing is sent/.test(await panel(o).innerText()));
    check("Nothing is written by the preview", appDrafts().length === 0);

    // ---- create ----
    await panel(o).locator("[data-dd-create]").click();
    const made = await waitFor(() => appDrafts()[0]);
    const id = made && made.id;
    check("Create: one draft draw is written, status draft", !!made && made.data.status === "draft" && made.data.number === 3, JSON.stringify(made && made.data).slice(0, 200));
    check("…marked as prepared by the app, for Nicole", made && made.data.prepared && made.data.prepared.by === "app" && made.data.review === "draft");
    check("…based on Draw 2 with Draw 2's sent date as the cutoff", made && made.data.cutoff === SENT && made.data.basedOn && made.data.basedOn.drawId === "dd_d2");
    check("…with exactly the four bills (EAS included)", made && JSON.stringify(made.data.lines.map((l) => l.invoiceId).sort()) === JSON.stringify([...ON].sort()));
    check("…EAS Framing placed in a section (Framing / GC Labor)", made && made.data.lines.some((l) => l.invoiceId === "dd_eas" && l.section));
    check("Those bills are linked to the draft", await waitFor(() => ON.every((i) => (row(I(i)) || {}).drawId === id)));
    check("The left-off bills are not linked", ["dd_bfs", "dd_dup", "dd_hold", "dd_ret"].every((i) => !(row(I(i)) || {}).drawId));
    check("Bills already on Draw 2 stay on Draw 2", (row(I("dd_on2")) || {}).drawId === "dd_d2");

    // ---- crew hours from the time clock (loaded on create) ----
    const lab1 = await waitFor(() => { const r = row(D(id)) || {}; return r.laborState === "loaded" && r; }, 15000);
    check("Crew hours loaded on create: one person, 14 approved hours of this project after the cutoff (the other job's 7 h not counted)", lab1 && lab1.laborPeople === 1 && lab1.laborHours === 14, JSON.stringify(lab1 && { p: lab1.laborPeople, h: lab1.laborHours }));
    check("…the shift before the cutoff is not counted; the unapproved one is listed, not counted", lab1 && lab1.laborUnapproved && lab1.laborUnapproved.n === 1 && lab1.laborUnapproved.hours === 4);
    check("…the draft stores no per-person crew line (no names, no 'labor' list)", lab1 && !Array.isArray(lab1.labor) && !JSON.stringify(lab1).includes(fieldName) && !JSON.stringify(lab1).includes(FIELD()));
    await sleep(1200);
    check("Owner sees the per-person crew table (one line, 14.00 h)", await waitFor(async () => (await panel(o).locator("#dd-crew-t tbody tr").count()) === 1 && /14\.00/.test(await panel(o).locator("#dd-crew-t").innerText()), 10000));
    let ed = await panel(o).innerText();
    check("EAS Framing shows under 'Framing / GC Labor' (no separate EAS section)", /Framing \/ GC Labor/.test(ed) && !/Labor — EAS Framing/.test(ed) && (await panel(o).locator('select[data-dd-sec="dd_eas"] option:checked').innerText()) === "Framing / GC Labor");
    check("The draft opens: 'Draft — for Nicole' and the Needs input list (trade, unapproved hours, client, terms)", /Draft — for Nicole/.test(ed) && /Needs input/.test(ed) && /Trade .*for /.test(ed) && /not approved yet/.test(ed) && /Client block/.test(ed), ed.slice(0, 900));
    check("Fee: the company default 12% applies, no 'Needs the fee %'", /Contractor.s fee \(12%\)/.test(ed) && !/Needs the fee/.test(ed) && /company default/.test(ed));
    check("No rate guessed before a trade is picked (no crew amount; one person open)", !lab1.laborTotal && lab1.laborOpen === 1);
    // approve the 4 h in Time review (here: the database), then reload
    sql(`update public.time_entries set approved_at = now() where notes = ${lit(NOTE)} and approved_at is null`);
    await panel(o).locator("[data-dd-crew]").click();
    check("Reload crew hours: 18 h, nothing waiting for approval", await waitFor(() => { const r = row(D(id)) || {}; return r.laborHours === 18 && r.laborUnapproved.n === 0; }, 15000));
    await sleep(600);
    // billing rates are per-project contract rates with NO default (owner 2026-12-10): blank until Nicole types one
    check("No default billing rate: every rate box is blank", (await panel(o).locator('[id^="dd-rate-"]').evaluateAll((els) => els.map((e) => e.value))).every((v) => v === ""));
    await panel(o).locator("select[data-dd-trade]").selectOption("framing"); await sleep(1200);
    check("Trade picked but no billing rate yet: no amount, still open (Needs input)", await waitFor(() => { const r = row(D(id)) || {}; return !r.laborTotal && r.laborOpen === 1; }));
    await setField(o, "#dd-rate-framing", "40");
    check("Framing billing rate typed for this project ($40), saved on the project", await waitFor(() => (((row(P) || {}).drawSettings || {}).laborRates || {}).framing === 40));
    check("Pick the trade: framing $40/h → 18 h × $40 = $720.00 (the draft keeps only the total)", await waitFor(() => { const r = row(D(id)) || {}; return r.laborTotal === 720 && r.laborOpen === 0 && !Array.isArray(r.labor); }));
    check("…remembered for this person on this project", await waitFor(() => (((row(P) || {}).drawSettings || {}).crewTrade || {})[FIELD()] === "framing"));

    // ---- Nicole's edits ----
    await panel(o).locator('[data-dd-rm="dd_new2"]').click();
    check("Remove a line: off the draft and the bill unlinked", await waitFor(() => !(row(D(id)).lines || []).some((l) => l.invoiceId === "dd_new2") && !(row(I("dd_new2")) || {}).drawId));
    check("…the bill itself is unchanged", (row(I("dd_new2")) || {}).amount === 249.9);
    await sleep(600);
    await panel(o).locator('.dd-new [data-dd-add="dd_new2"]').click();
    check("Add it back from 'Not on this draft yet'", await waitFor(() => (row(D(id)).lines || []).some((l) => l.invoiceId === "dd_new2") && (row(I("dd_new2")) || {}).drawId === id));
    await sleep(600);
    await panel(o).locator("details.dd-skip > summary").click(); await sleep(200);
    check("Builders FirstSource has no 'Add anyway'", (await panel(o).locator('[data-dd-add="dd_bfs"]').count()) === 0);
    await panel(o).locator('[data-dd-add="dd_hold"]').click();
    check("A held bill can be added by hand, noted", await waitFor(() => (row(D(id)).lines || []).some((l) => l.invoiceId === "dd_hold" && /Added by hand/.test(l.note || ""))));
    await sleep(600);
    await panel(o).locator('[data-dd-rm="dd_hold"]').click();
    await waitFor(() => !(row(I("dd_hold")) || {}).drawId);
    await sleep(600);
    await o.fill("#dd-xlbl", "Project Management/Administration (2 weeks)"); await o.fill("#dd-xamt", "600"); await panel(o).locator("[data-dd-xadd]").click();
    check("Add a line Nicole enters (project management)", await waitFor(() => (row(D(id)).extra || []).some((x) => /Project Management/.test(x.label) && x.amount === 600)));
    await sleep(600);
    await setField(o, "#dd-client", "Rehearsal Owner\n1 Made Up Road");
    await setField(o, "#dd-terms", "PAYMENT TERMS: DUE IN 14 DAYS");
    for (const s of await panel(o).locator("select[data-dd-sec]").all()) {
      if (await s.inputValue()) continue;
      const v = await s.evaluate((el) => (el.options[1] || {}).value || "");
      await s.selectOption(v); await sleep(800);
    }
    // fee: the project's % (saved on the project, the next draft reuses it), then a one-off for this draw
    await setField(o, "#dd-fee", "15");
    check("Fee % for the project: saved on the project (15%), not on the draft", await waitFor(() => ((row(P) || {}).drawSettings || {}).feePct === 15 && (row(D(id)) || {}).feePct === null));
    // hard costs: bills 1000.10 + 249.90 + 300 + EAS 4000 + PM 600 + crew 720 = 6870.00
    let tot = await panel(o).locator(".dd-tot").innerText();
    check("Totals: hard $6,870.00, fee (15%) $1,030.50, total $7,900.50", tot.includes("$6,870.00") && tot.includes("$1,030.50") && tot.includes("$7,900.50"), tot.replace(/\s+/g, " "));
    await o.locator("#dd-oneoff").check(); await sleep(800);
    await setField(o, "#dd-fee", "10");
    check("One-off fee % (10%) only on this draw; the project keeps 15%", await waitFor(() => (row(D(id)) || {}).feePct === 10 && ((row(P) || {}).drawSettings || {}).feePct === 15));
    tot = await panel(o).locator(".dd-tot").innerText();
    check("Totals with the one-off: fee $687.00, total $7,557.00", tot.includes("$687.00") && tot.includes("$7,557.00"), tot.replace(/\s+/g, " "));
    const r1 = row(D(id));
    check("Client and terms are saved on the draft", /Rehearsal Owner/.test(r1.client) && /14 DAYS/.test(r1.terms));

    // ---- downloads ----
    const x = await dl(o, "[data-dd-xlsx]");
    check("Download sheet (Excel): named like our files, a real .xlsx", /_Draw 3_\d{8}\.xlsx$/.test(x.name), x.name);
    const xs = x.buf.toString("utf8");
    check("…this draw's lines, EAS and the crew line (one line per trade, hours × rate) under 'Framing / GC Labor', and the DRAFT line", x.buf.slice(0, 2).toString() === "PK" && xs.includes(V + "Electric") && xs.includes("Framing / GC Labor") && !xs.includes("Labor — EAS Framing") && xs.includes("Labor (EAS Framing)") && xs.includes("Framing Labor — 18.00 h × $40.00/h") && /DRAFT/.test(xs));
    check("…cumulative: Draw 2's bills listed (no amount), marked Draw 2", xs.includes(V + "Tile " + mmdd(days(-24))) && xs.includes(">Draw 2<"));
    const pdf = await dl(o, "[data-dd-pdf]");
    check("Download sheet (PDF)", /_Draw 3_\d{8}\.pdf$/.test(pdf.name) && pdf.buf.slice(0, 5).toString() === "%PDF-", pdf.name);
    const bk = await dl(o, "[data-dd-backup]");
    check("Download supporting invoices (PDF)", /Supporting Invoices_\d{8}\.pdf$/.test(bk.name) && bk.buf.slice(0, 5).toString() === "%PDF-", bk.name);
    const bt = pdfText(bk.file);
    check("…'FRAMING / GC LABOR' divider, then LABOR SUPPORT (18 h × $40), then 'LABOR - EAS FRAMING'", bt === null || (/FRAMING \/ GC LABOR[\s\S]*LABOR SUPPORT[\s\S]*Total 18\.00 h x \$40\.00 = \$720\.00[\s\S]*LABOR - EAS FRAMING/.test(bt) && /EAS Framing/.test(bt)), (bt || "pdftotext missing").slice(0, 300));

    // ---- ready / back / never sent ----
    await panel(o).locator("[data-dd-ready]").click();
    check("Mark ready: review = ready, requested amount = the total, status stays draft",
      await waitFor(() => { const r = row(D(id)) || {}; return r.review === "ready" && r.requestedAmount === 7557 && r.feePctUsed === 10 && r.status === "draft"; }), JSON.stringify(row(D(id))).slice(0, 300));
    check("…the billing rates used are recorded on the draw (the next draft's hint)", ((row(D(id)) || {}).laborRatesUsed || {}).framing === 40);
    await sleep(600);
    check("…the panel says Ready for Nicole to send", /Ready for Nicole to send/.test(await panel(o).innerText()));
    await panel(o).locator("[data-dd-unready]").click();
    check("Back to draft", await waitFor(() => (row(D(id)) || {}).review === "draft" && (row(D(id)) || {}).status === "draft"));
    await panel(o).locator("[data-dd-close]").first().click(); await sleep(300);

    // the Loan Draws card and the old draw editor keep the draft's lines (the editor now merges, not replaces)
    await H.tab(o, "draws"); await sleep(600);
    check("Loan Draws shows the card with 'Draft — for Nicole'", (await o.locator("#v-draws .pill", { hasText: "Draft — for Nicole" }).count()) === 1);
    await o.locator(`[data-edit-draw="${id}"]`).click(); await sleep(400);
    await o.fill("#d-notes", "Checked lines 1-4"); await o.locator("#d-save").click();
    check("Saving the draft in the Loan Draws editor keeps its lines, labor, fee % and extra lines",
      await waitFor(() => { const r = row(D(id)) || {}; return r.notes === "Checked lines 1-4" && (r.lines || []).length === 4 && r.laborTotal === 720 && r.feePct === 10 && (r.extra || []).length === 1 && r.status === "draft"; }));
    check("No draw was ever set to submitted or funded by the app", sentStatus().length === 0, JSON.stringify(sentStatus()).slice(0, 200));
    check("Draws 1 and 2 untouched", row(D("dd_d1")).status === "funded" && row(D("dd_d2")).status === "submitted" && row(D("dd_d2")).requestedDate === SENT);

    // pressing the button again opens the same draft (no second draft)
    await H.tab(o, "invoices"); await btn.click(); await sleep(800);
    check("Pressing again opens the same draft, no duplicate draft", appDrafts().length === 1 && /Draw 3/.test(await panel(o).innerText()));

    // ---- money gating and who can load crew hours ----
    const f = await login(b, "field");
    await f.goto(H.BASE + "/hub#invoices"); await sleep(2500);
    check("Field without the money switch: no button anywhere on the page", (await f.locator("#btn-prep-draw").count()) === 0 && !(await f.evaluate(() => typeof window.__ubDrawDraft === "function")));
    const fr = await H.apiRead(f, `projects/${PROJ}/draws`);
    check("Field: reads no draws", fr.status === 200 && fr.rows && fr.rows.length === 0, fr.body);
    check("Field: reads no fee % or rates on the project record", !JSON.stringify((await H.apiRead(f, "projects")).rows || []).includes("drawSettings"));
    let rf = await H.refusedViaApi(f, D("dd_field"), "set", { number: 9, status: "draft", prepared: { by: "app" } });
    check("Field: writing a draft draw is refused, nothing saved", rf.refused && rf.unchanged && H.anyPath(D("dd_field")) === 0, rf.status);
    rf = await H.refusedViaApi(f, I("dd_new2"), "merge", { drawId: "dd_field" });
    check("Field: linking a bill to a draw is refused", rf.refused && rf.unchanged, rf.status);
    check("Field: crew hours API refused (403)", (await apiLabor(f, SENT, days(0))) === 403);
    sql(`update company_members set money = true where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    try {
      const f2 = await login(b, "field2"); await openTab(f2, "invoices");
      check("Field + money switch: sees the button", await f2.locator("#btn-prep-draw").isVisible());
      check("Field + money switch: can't load everyone's crew hours (office only, 403)", (await apiLabor(f2, SENT, days(0))) === 403);
      // what the server hands them: the draft, with no per-person crew line, name or hours
      const f2r = await H.apiRead(f2, `projects/${PROJ}/draws`);
      const f2d = (f2r.rows || []).map((r) => JSON.stringify(r)).join(" ");
      check("Field + money switch: the draft they read has the crew total only (no names, no per-person hours)", f2r.status === 200 && f2d.includes(id) && f2d.includes("laborTotal") && !f2d.includes(fieldName) && !f2d.includes(FIELD()) && !/"labor":\[/.test(f2d), f2d.slice(0, 300));
      await f2.locator("#btn-prep-draw").click(); await sleep(1200);
      const fp = await panel(f2).innerText();
      check("Field + money switch: no crew table, trade or rate boxes; one 'Crew labor (office only)' total", (await panel(f2).locator("#dd-crew-t, select[data-dd-trade], #dd-rate-framing").count()) === 0 && /Crew labor \(office only\)/.test(fp) && fp.includes("$720.00") && !fp.includes(fieldName), fp.slice(0, 400));
      const fx = await dl(f2, "[data-dd-xlsx]"), fxs = fx.buf.toString("utf8");
      check("…their Excel sheet: one 'Crew labor (office only)' line, no person or hours", fxs.includes("Crew labor (office only)") && !fxs.includes(fieldName) && !/\d+\.\d\d h × \$/.test(fxs));
      const fb = await dl(f2, "[data-dd-backup]"), fbt = pdfText(fb.file);
      check("…their backup PDF: no LABOR SUPPORT page", fbt === null || (!/LABOR SUPPORT/.test(fbt) && /FRAMING \/ GC LABOR/.test(fbt) && !fbt.includes(fieldName)), (fbt || "").slice(0, 300));
      await panel(f2).locator("[data-dd-close]").first().click();
    } finally {
      sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    }
    check("Owner: crew hours API answers; a bad date is refused (400)", (await apiLabor(o, SENT, days(0))) === 200 && (await apiLabor(o, "x", days(0))) === 400);
    const s = await login(b, "sub");
    const sw = await H.refusedViaApi(s, D(id), "merge", { status: "submitted" });
    check("Sub: can't touch the draft", sw.refused && sw.unchanged, sw.status);
    check("Sub: crew hours API refused", (await apiLabor(s, SENT, days(0))) >= 400);

    // ---- Spanish panel ----
    sql(`update profiles set lang = 'es' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
    try {
      const of = await login(b, "office"); await openTab(of, "invoices");
      await of.locator("#btn-prep-draw").click(); await sleep(1000);
      const es = await panel(of).innerText();
      check("Spanish: the button and the panel are in Spanish", /Preparar el siguiente cobro/.test(await of.locator("#btn-prep-draw").innerText()) && /Borrador — para Nicole/.test(es) && /Mano de obra de la cuadrilla/.test(es) && /Descargar hoja \(Excel\)/.test(es), es.slice(0, 300));
    } finally {
      sql(`update profiles set lang = 'en' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
    }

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
    if (keepProj) sql(`update hub_docs set data = ${lit(keepProj)}::jsonb where company_id = '${CO_ID}' and path = ${lit(P)}`);
    sql(`delete from public.time_entries where notes = ${lit(NOTE)}`);
    unpark();
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
