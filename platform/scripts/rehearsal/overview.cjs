// Rehearsal: the Project Hub's Overview actions (owner request 2026-12-07): "Needs Your Call" (Yes, Do It with a
// required note, Ignore), the automatic-update line and its Update Log, the KPI tiles opening their tabs, and the
// Company View's Needs Your Call. Field staff never see the queue or the log (money) and can't answer it (refused,
// database unchanged); a sub and another company can't either. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, sleep, row, waitFor, openTab, login } = H;
const { check, done } = H.suite("overview");
const RV = (id) => `projects/${PROJ}/review/${id}`;
const RUN = "runs/run_reh";

(async () => {
  H.wipe("review", `doc_id like 'rv_reh%'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = '${RUN}'`);
  H.seed("review", "rv_reh1", { kind: "new_invoice", title: "Rehearsal: new invoice from Example Supply", amount: 512, status: "open", rank: 1, createdAt: new Date().toISOString() });
  H.seed("review", "rv_reh2", { kind: "assign", title: "Rehearsal: which project is this bill for?", question: "Granite Ridge or Fox Farm?", needsNote: true, notePrompt: "Which project?", status: "open", rank: 0, createdAt: new Date().toISOString() });
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', '${RUN}', 'runs', 'run_reh',
       ${H.lit(JSON.stringify({ at: new Date(Date.now() + 3600e3).toISOString(), kind: "update", summary: "Rehearsal run", ok: true, changes: [{ project: PROJ, what: "Rehearsal: added a made-up invoice" }] }))}::jsonb, private.hub_is_money('${RUN}'), 0)`);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "overview");
  const box = o.locator("#v-overview .rvbox");
  check("Needs Your Call lists the open questions", (await box.locator("[data-rv]").count()) === 2, String(await box.locator("[data-rv]").count()));
  const r2 = box.locator(`[data-rv="${RV("rv_reh2")}"]`);
  await r2.locator('[data-rv-act="accepted"]').click(); await sleep(800);
  check("'Yes, Do It' on a question that needs a note asks for the note first", /Add a note first/.test(await H.toastText(o)) && row(RV("rv_reh2")).status === "open");
  await r2.locator(".rv-note").fill("Granite Ridge"); await r2.locator('[data-rv-act="accepted"]').click();
  check("…with the note it's saved as accepted", await waitFor(() => { const r = row(RV("rv_reh2")) || {}; return r.status === "accepted" && r.answerNote === "Granite Ridge" && !!r.answeredAt; }));
  await box.locator(`[data-rv="${RV("rv_reh1")}"] [data-rv-act="ignored"]`).click();
  check("Ignore saves it as ignored", await waitFor(() => (row(RV("rv_reh1")) || {}).status === "ignored"));
  await sleep(800);
  check("Answered questions leave the list", (await o.locator("#v-overview .rvbox [data-rv]").count()) === 0);
  await o.locator("#runline").click(); await sleep(400);
  check("The update line opens the Update Log with this job's changes", /Rehearsal: added a made-up invoice/.test(await o.locator("#modal").innerText()));
  await o.keyboard.press("Escape"); await sleep(300);
  await o.locator('#v-overview .kpi[data-goto="invoices"]').first().click(); await sleep(500);
  check("A KPI tile opens its tab", await o.locator("#v-invoices").isVisible());

  // Company View's queue
  H.seed("review", "rv_reh3", { kind: "issue", title: "Rehearsal: company-wide question", status: "open", rank: 2 });
  await openTab(o, "overview"); await o.reload(); await sleep(2500);
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(2000);
  check("Company View: Needs Your Call shows the job's question", !!(await waitFor(async () => /Rehearsal: company-wide question/.test(await o.locator("#cb-rv").innerText().catch(() => "")), 8000)));
  await o.locator("#cb-rv [data-pick-rv]").first().click(); await sleep(1200);
  check("…and opens it on that job", (await o.evaluate(() => window.__hubAPI.pid)) === PROJ && (await o.locator("#v-overview .rvbox [data-rv]").count()) === 1);

  // field staff
  const f = await login(b, "field"); await openTab(f, "overview");
  check("Field: no Needs Your Call box", (await f.locator("#v-overview .rvbox").count()) === 0);
  check("Field: reads no questions or update log", H.noRows(await H.apiRead(f, `projects/${PROJ}/review`)) && H.noRows(await H.apiRead(f, "runs")));
  check("Field: no update line", (await f.locator("#runline").count()) === 0);
  const rf = await H.refusedViaPage(f, RV("rv_reh3"), "merge", { status: "accepted", answerNote: "field" });
  check("Field: answering a question is refused, database unchanged", rf.permission && rf.unchanged, rf.msg);
  const s = await login(b, "sub");
  const sw = await H.refusedViaApi(s, RV("rv_reh3"), "merge", { status: "ignored" });
  check("Sub: can't answer", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our questions", H.noRows(await H.apiRead(x, `projects/${PROJ}/review`)));
  const xw = await H.refusedViaApi(x, RV("rv_reh3"), "merge", { status: "ignored" });
  check("Other company: can't answer ours", xw.refused && xw.unchanged, xw.status);
  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("review", `doc_id like 'rv_reh%'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = '${RUN}'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
