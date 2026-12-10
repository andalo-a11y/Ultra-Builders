// Rehearsal: the Project Hub's Overview actions (owner request 2026-12-07): "Needs Your Call" (Yes, Do It with a
// required note, Ignore), the automatic-update line and its Update Log, the KPI tiles opening their tabs, and the
// Company View's Needs Your Call. Field staff never see the queue or the log (money) and can't answer it (refused,
// database unchanged); a sub and another company can't either. Made-up data only.
// Project facts (0047, owner OK 2026-12-10): the Overview card (closed until tapped; money rows and Older notes for the
// office only), the header showing the street only (also for an old address over 120 characters), Settings editing
// the facts, and the database refusing a new long address. Fake projects 103 (old-style address) / 150 (facts).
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
  // ---- Project facts ----
  const FOX = "projects/150-fox-farm", GR = `projects/${PROJ}`;
  const fox0 = row(FOX), gr0 = row(GR);
  const pick = async (p, id) => { await p.evaluate((id) => { const s = document.querySelector("#proj-sel"); s.value = id; s.dispatchEvent(new Event("change")); }, id); await sleep(1500); };
  await openTab(o, "overview"); await pick(o, "150-fox-farm"); await openTab(o, "overview");
  const card = o.locator("#v-overview #ub-facts");
  check("Facts: the Project facts card is on Overview, closed", (await card.count()) === 1 && !(await card.evaluate((d) => d.open)));
  const sum = await card.locator(":scope > summary").innerText();
  check("Facts: its one line shows owner · contract + fee (office)", /Owner: Robin Example/.test(sum) && /T&M \+ 18%/.test(sum) && sum.length < 120, sum);
  await card.locator(":scope > summary").click(); await sleep(400);
  const body = await card.innerText();
  check("Facts: tapping opens it: owner, lot, contract, permit, key date, needs input", ["Robin Example", "Lot 7, Example Subdivision", "EX-26-150", "Framing inspection", "Final budget (made up)", "Fake contract 1/2/2026"].every((t) => body.includes(t)), body.slice(0, 300));
  check("Facts: office sees the money rows and Older notes", /Money \(office only\)/i.test(body) && /Carpenters \$70\/hr/.test(body) && /Older notes/i.test(body), body.slice(-300));
  await o.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  check("Facts: the open card fits a phone (no sideways scroll)", await o.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById("ub-facts").scrollWidth <= document.getElementById("ub-facts").clientWidth + 1));
  await o.setViewportSize({ width: 1300, height: 900 });
  // header: street only, no full text on hover, also for an old address over 120 characters (stored before 0047)
  const LONG = "1 Example Rd, Telluride, CO 81435 · Owner: Pat Example (pat.example@example.com) · T&M 20% fee · Permit EX-26-001 issued 2/3/2026 · lot 9 · more made-up text";
  sql(`set session_replication_role = replica; update hub_docs set data = jsonb_set(data, '{address}', to_jsonb(${H.lit(LONG)}::text)) where company_id = '${CO_ID}' and path = '${GR}'`);
  await o.reload(); await sleep(2500); await pick(o, PROJ); await openTab(o, "overview");
  const addr = await o.locator("#tb-addr").innerText(), ttl = await o.locator("#tb-addr").getAttribute("title");
  check("Facts: header shows the street only for an old long address, and no long hover text", addr === "1 Example Rd, Telluride, CO 81435" && !/Owner|@/.test(ttl || ""), `${addr} | ${ttl}`);
  check("Facts: with no facts yet the card's line is the street only", (await o.locator("#ub-facts > summary").innerText()).includes("1 Example Rd, Telluride, CO 81435") && !/pat\.example/.test(await o.locator("#ub-facts > summary").innerText()));
  // Settings: edit the facts; a new long address and a personal email are refused with a message
  await pick(o, "150-fox-farm");
  await o.evaluate(() => document.getElementById("btn-settings").click()); await sleep(600);
  check("Facts: Settings has the Project facts fields", (await o.locator("#ub-facts-edit [data-fk=owner]").count()) === 1 && (await o.locator("#ub-facts-edit [data-fk=owner]").inputValue()) === "Robin Example");
  await o.locator("#ub-facts-edit [data-fk=lot]").fill("Lot 8, Example Subdivision"); await o.locator("#s-save").click();
  check("Facts: a Settings change is saved to facts (other keys kept)", !!(await waitFor(() => { const r = row(FOX) || {}; return r.facts && r.facts.lot === "Lot 8, Example Subdivision" && r.facts.owner.name === "Robin Example" && r.factsMoney && r.factsMoney.feePct === 18 && r.notesArchive; })));
  await waitFor(async () => !(await H.modalOpen(o)), 6000); await sleep(400);
  const openSet = async () => { for (let i = 0; i < 4 && !(await o.locator("#s-addr").count()); i++) { await o.evaluate(() => document.getElementById("btn-settings").click()); await sleep(700); } return o.locator("#s-addr").count(); };
  if (!(await openSet())) console.log("settings did not open:", JSON.stringify(await o.evaluate(() => ({ ov: !!document.querySelector("#overlay:not([hidden])"), modal: (document.querySelector("#modal") || {}).innerText, url: location.href, pid: window.__hubAPI && window.__hubAPI.pid }))).slice(0, 400));
  await o.locator("#s-addr").fill("2 Example Ln, Telluride, CO 81435 · " + "x".repeat(120));
  const typed = await o.locator("#s-addr").inputValue();
  check("Facts: the Settings address box stops at 120 characters, with the street-only hint", typed.length === 120 && /Street address only/.test(await o.locator("#modal").innerText()), String(typed.length));
  await o.locator("#s-addr").evaluate((el) => { el.removeAttribute("maxlength"); el.value = "2 Example Ln, Telluride, CO 81435 · " + "x".repeat(130); }); await o.locator("#s-save").click(); await sleep(1000);
  check("Facts: a new address over 120 characters (past the box limit) is refused with a message, database unchanged", /120/.test(await H.toastText(o)) && row(FOX).address === "2 Example Ln, Telluride, CO 81435", await H.toastText(o));
  if (!(await o.locator("#s-addr").count())) await openSet();
  await o.locator("#s-addr").fill("2 Example Ln, Telluride, CO 81435"); await o.locator("#ub-facts-edit [data-fk=contact]").fill("robin.example@example.com"); await o.locator("#s-save").click(); await sleep(800);
  check("Facts: a personal email in the facts is refused", !JSON.stringify(row(FOX).facts).includes("@"));
  await o.keyboard.press("Escape"); await sleep(300);
  const dbLong = await H.apiWrite(o, FOX, "merge", { address: "x".repeat(121) });
  check("Facts: the database refuses a long address even outside the page (bad value)", dbLong.status === 400 && row(FOX).address === "2 Example Ln, Telluride, CO 81435", JSON.stringify(dbLong));
  // field staff: the card without money rows or Older notes; the data never reaches the browser
  await f.reload(); await sleep(2500); await pick(f, "150-fox-farm"); await openTab(f, "overview");
  const fsum = await f.locator("#ub-facts > summary").innerText();
  check("Field: the facts line has no fee", /Owner: Robin Example/.test(fsum) && !/18%/.test(fsum), fsum);
  await f.locator("#ub-facts > summary").click(); await sleep(300);
  const fbody = await f.locator("#ub-facts").innerText();
  check("Field: sees owner and permit but no money rows or Older notes", /EX-26-150/.test(fbody) && !/Money \(office only\)|Older notes|Carpenters|robin\.example/i.test(fbody), fbody.slice(0, 300));
  const fr = ((await H.apiRead(f, "projects")).rows || []).find((r) => r.id === "150-fox-farm");
  check("Field: reads facts but never factsMoney or notesArchive", !!(fr && fr.data.facts && !("factsMoney" in fr.data) && !("notesArchive" in fr.data)), JSON.stringify(fr && Object.keys(fr.data)));
  const ff = await H.refusedViaApi(f, FOX, "merge", { facts: { owner: { name: "field edit" } } });
  check("Field: can't change project facts", ff.refused && ff.unchanged, ff.status);
  sql(`update hub_docs set data = ${H.lit(JSON.stringify(fox0))}::jsonb where company_id = '${CO_ID}' and path = '${FOX}'`);
  sql(`set session_replication_role = replica; update hub_docs set data = ${H.lit(JSON.stringify(gr0))}::jsonb where company_id = '${CO_ID}' and path = '${GR}'`);

  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("review", `doc_id like 'rv_reh%'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = '${RUN}'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
