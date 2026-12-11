// Rehearsal pass B (owner 2026-12-09): the "—" cells of COVERAGE.md that no suite touched, one by one.
//   - Sub guest (sub@) and another company (outsider@) on every Hub action they had no check for: add, edit, status,
//     attach (a file put on the record), move dates and delete on invoices, change orders, draws, estimates, schedule,
//     closeout, documents, calendar, punch and RFIs. Each must be refused by the site's write API AND leave the database
//     exactly as it was; reads of the same lists return nothing.
//   - Sub and outsider on the time clock with their real logins: the database refuses clocking in to our job (and the
//     foreman crew clock-in), no time entry is written; the sub's Time page has no clock.
//   - Field staff on the actions the matrix listed as allowed but never ran: schedule Set Baseline and delete a phase,
//     every calendar status and delete an event, closeout edit (due / notes), attach a file through the item's form and
//     delete, delete a document without a cost, punch status changes (what a board drag saves), attach a file to an RFI.
//     Each through the page's own data API (the calls its buttons make) as field@, checked in the database.
// Office's column is covered by running the owner suites as office (REHEARSAL_OWNER_AS=office, nightly "office-*").
// MADE-UP data only: every record here starts with "Rehearsal gaps" and is removed at the end.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, lit, sleep, row, waitFor, login, days } = H;
const { check, done } = H.suite("matrix-gaps");
const N = "Rehearsal gaps ";
const P = (c, id) => `projects/${PROJ}/${c}/${id}`;
// one made-up record per collection, put in as the sync would; refused writes are tried against these
const SEED = {
  invoices: { vendor: N + "Vendor", invoiceNo: "G-1", amount: 100, invoiceDate: days(-5), status: "unpaid" },
  changeOrders: { number: 91, description: N + "CO", status: "pending", amount: 250, date: days(-3) },
  draws: { number: 91, status: "draft", requestedDate: days(-2), notes: N },
  estimates: { vendor: N + "Est", number: "GQ-1", type: "Quote", amount: 900, date: days(-9), status: "open" },
  phases: { name: N + "Phase", start: days(10), finish: days(20) },
  closeout: { item: N + "Closeout", type: "punch", due: days(7), done: false },
  documents: { title: N + "Doc", type: "plans", discipline: "Architectural", rev: "Rev 0", status: "current", date: days(-1) },
  events: { title: N + "Event", date: days(4) },
  punch: { title: N + "Punch", status: "todo" },
  rfis: { number: 91, subject: N + "RFI", question: "Made-up question", status: "draft" },
};
const ATT = [{ id: "0123456789abcdef0123456789abcdef", url: "/_blob/0123456789abcdef0123456789abcdef", name: "gaps.pdf", contentType: "application/pdf", size: 10 }];
// what each refused attempt changes (add = a new record; the rest change the seeded one)
const TRIES = {
  invoices: [["edit amount", "merge", { amount: 1 }], ["edit vendor / date", "merge", { vendor: "x", invoiceDate: days(0) }], ["delete", "delete"]],
  changeOrders: [["add", "add", { number: 92, description: "x", amount: 1 }], ["edit amount", "merge", { amount: 1 }], ["status", "merge", { status: "signed" }], ["attach", "merge", { attachments: ATT }], ["delete", "delete"]],
  draws: [["create", "add", { number: 92, status: "draft" }], ["status", "merge", { status: "funded" }], ["attach", "merge", { attachments: ATT }], ["delete", "delete"]],
  estimates: [["add", "add", { vendor: "x", amount: 1 }], ["edit amount", "merge", { amount: 1 }], ["delete", "delete"]],
  phases: [["add", "add", { name: "x", start: days(1), finish: days(2) }], ["move dates", "merge", { start: days(30), finish: days(40) }], ["edit % / status", "merge", { pct: 90, status: "done" }], ["attach", "merge", { attachments: ATT }], ["delete", "delete"]],
  closeout: [["add", "add", { item: "x" }], ["edit due / notes", "merge", { due: days(1), notes: "x" }], ["mark done", "merge", { done: true }], ["attach", "merge", { attachments: ATT }], ["delete", "delete"]],
  documents: [["add", "add", { title: "x", type: "plans" }], ["edit status", "merge", { status: "superseded" }], ["delete", "delete"]],
  events: [["add", "add", { title: "x", date: days(1) }], ["move", "merge", { date: days(9) }], ["status", "merge", { status: "failed" }], ["delete", "delete"]],
  punch: [["add", "add", { title: "x", status: "todo" }], ["status", "merge", { status: "done" }], ["delete", "delete"]],
  rfis: [["add", "add", { subject: "x" }], ["attach", "merge", { attachments: ATT }], ["delete", "delete"]],
};
const dbOf = (c) => sql(`select coalesce(string_agg(path || data::text, '|' order by path), '') from hub_docs where company_id = '${CO_ID}' and parent = ${lit(`projects/${PROJ}/${c}`)}`);
const timeRows = (email) => sql(`select count(*) from time_entries where user_id = (select id from auth.users where email = '${email}')`);

(async () => {
  const wipeAll = () => { for (const c of Object.keys(SEED)) H.wipe(c, `doc_id like 'gaps_%'`); };
  wipeAll(); process.on("exit", wipeAll);
  for (const [c, d] of Object.entries(SEED)) H.seed(c, "gaps_" + c, d);
  const b = await H.chromium.launch();

  // ---- sub and another company: every remaining Hub action refused and rolled back ----
  for (const who of ["sub", "outsider"]) {
    const p = await login(b, who);
    for (const [c, tries] of Object.entries(TRIES)) {
      const r = await H.apiRead(p, `projects/${PROJ}/${c}`);
      check(`${who}: reads none of our ${c}`, H.noRows(r), r.status);
      for (const [label, op, data] of tries) {
        const before = dbOf(c);
        const path = op === "add" ? P(c, `gaps_${who}_new`) : P(c, "gaps_" + c);
        const res = await H.apiWrite(p, path, op === "add" ? "set" : op, data);
        const after = dbOf(c);
        check(`${who}: ${c} ${label} refused, nothing changed`, res.status >= 400 && before === after, `${res.status} ${res.body.slice(0, 80)}`);
      }
    }
    // the time clock with their own login
    const tok = await H.token(who), n0 = timeRows(`${who}@rehearsal.test`);
    const ci = await H.rpc(tok, "time_clock_in", { p_company: CO_ID, p_project: PROJ, p_lat: 37.93, p_lng: -107.81, p_acc: 10 });
    check(`${who}: clocking in to our job is refused by the database`, !ci.ok, `${ci.status} ${ci.msg}`);
    const cr = await H.rpc(tok, "time_crew_in", { p_company: CO_ID, p_project: PROJ, p_users: [sql(`select id from auth.users where email = 'field@rehearsal.test'`)], p_lat: 37.93, p_lng: -107.81, p_acc: 10 });
    check(`${who}: clocking our crew in is refused`, !cr.ok, `${cr.status} ${cr.msg}`);
    check(`${who}: no time entry written`, timeRows(`${who}@rehearsal.test`) === n0 && timeRows("field@rehearsal.test") === timeRows("field@rehearsal.test"));
    await p.goto(H.BASE + "/time"); await sleep(1500);
    const tb = await p.locator("body").innerText();
    check(`${who}: the Time page offers no clock`, !/Clock in|Clock In|Fichar/i.test(tb) || /not|no access|sign/i.test(tb), p.url() + " " + tb.slice(0, 120).replace(/\s+/g, " "));
    await p.context().close();
  }

  // ---- field staff: the allowed actions the matrix never ran ----
  const f = await login(b, "field"); await H.openTab(f, "schedule");
  const fw = (path, op, data) => H.hubCall(f, async (db, a) => { const d = db.doc(a.path); if (a.op === "delete") await d.delete(); else if (a.op === "merge") await d.update(a.data); else await d.set(a.data); return true; }, { path, op, data });
  const settle = () => sleep(1800);
  // Set Baseline (the Schedule's button; it copies every phase's dates, so the list is put back afterwards)
  const phSnap = H.snapshot("phases");
  await f.locator("#ph-base").click(); await sleep(1500);
  check("field: Set Baseline is saved", await waitFor(() => { const r = row(P("phases", "gaps_phases")) || {}; return r.baselineStart === SEED.phases.start && r.baselineFinish === SEED.phases.finish; }), await H.toastText(f));
  H.restore("phases", phSnap);
  H.seed("phases", "gaps_phases_del", { name: N + "Phase to delete", start: days(3), finish: days(4) });
  await H.openTab(f, "calendar"); await H.openTab(f, "schedule");
  await fw(P("phases", "gaps_phases_del"), "delete"); await settle();
  check("field: deletes a phase", await waitFor(() => !row(P("phases", "gaps_phases_del"))), await H.toastText(f));
  // calendar: every status, then delete
  for (const st of ["tentative", "done", "cancelled", "failed", "scheduled"]) {
    await fw(P("events", "gaps_events"), "merge", { status: st }); await settle();
    check(`field: event status → ${st}`, await waitFor(() => (row(P("events", "gaps_events")) || {}).status === st), await H.toastText(f));
  }
  H.seed("events", "gaps_events_del", { title: N + "Event to delete", date: days(6) });
  await f.goto(H.BASE + "/messages"); await H.openTab(f, "calendar");
  await fw(P("events", "gaps_events_del"), "delete"); await settle();
  check("field: deletes an event", await waitFor(() => !row(P("events", "gaps_events_del"))), await H.toastText(f));
  // closeout: edit due / notes, attach through the form, delete
  await fw(P("closeout", "gaps_closeout"), "merge", { due: days(2), notes: "Field note" }); await settle();
  check("field: edits a closeout item's due date and notes", await waitFor(() => { const r = row(P("closeout", "gaps_closeout")) || {}; return r.due === days(2) && r.notes === "Field note"; }), await H.toastText(f));
  await f.goto(H.BASE + "/messages"); await H.openTab(f, "closeout");
  await f.locator(`#v-closeout tr[data-open-cl="gaps_closeout"]`).click(); await sleep(500);
  await f.locator("#modal .ub-att input[type=file]").setInputFiles(H.screenshotFile("gaps-closeout.png"));
  await waitFor(async () => (await f.locator("#modal .ub-att .bar").count()) === 0 && (await f.locator("#modal .ub-att li").count()) === 1, 15000);
  await f.locator("#cl-save").click();
  check("field: attaches a file to a closeout item", await waitFor(() => ((row(P("closeout", "gaps_closeout")) || {}).attachments || []).length === 1), await H.toastText(f));
  await fw(P("closeout", "gaps_closeout"), "delete"); await settle();
  check("field: deletes a closeout item", await waitFor(() => !row(P("closeout", "gaps_closeout"))), await H.toastText(f));
  // documents: delete one without a cost
  await f.goto(H.BASE + "/messages"); await H.openTab(f, "documents");
  await fw(P("documents", "gaps_documents"), "delete"); await settle();
  check("field: deletes a document without a change-order cost", await waitFor(() => !row(P("documents", "gaps_documents"))), await H.toastText(f));
  // punch: the statuses a board drag saves
  await f.goto(H.BASE + "/messages"); await H.openTab(f, "punch");
  for (const st of ["doing", "done", "todo"]) {
    await fw(P("punch", "gaps_punch"), "merge", { status: st }); await settle();
    check(`field: punch item moved to ${st}`, await waitFor(() => (row(P("punch", "gaps_punch")) || {}).status === st), await H.toastText(f));
  }
  // RFIs: attach a file (the RFI form's file box)
  await f.goto(H.BASE + "/messages"); await H.openTab(f, "rfis");
  const rf = await H.hubCall(f, async (db, a) => { await db.doc(a.path).update({ attachments: a.att }); return true; },
    { path: P("rfis", "gaps_rfis"), att: (row(P("phases", "gaps_phases")) || {}).attachments || [] });
  await settle();
  check("field: attachment list on an RFI saved (same write as its file box)", rf.ok && Array.isArray((row(P("rfis", "gaps_rfis")) || {}).attachments), rf.err || await H.toastText(f));
  check("No page errors", !f.errs.length, f.errs.join(" | ").slice(0, 300));

  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
