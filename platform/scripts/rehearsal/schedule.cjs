// Rehearsal: the Project Hub's Phases / Schedule tab, every action (owner request 2026-12-07). Add a phase (required
// name, finish not before start), move dates, the order on screen follows the dates (that is how phases are
// reordered), Set Baseline and the slip shown against it, overdue / behind-schedule display (tab, KPI, Overview), mark
// done, % complete kept between 0 and 100, constraints and the Make-Ready list, delete. Field staff can add and change
// phases (non-money); a sub and another company can't (refused, database unchanged). Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("schedule");
const PH = (id) => `projects/${PROJ}/phases/${id}`;
const N = "Rehearsal ";
const mine = `data->>'name' like '${N}%'`;
const idOf = (name) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/phases' and data->>'name' = ${H.lit(name)} limit 1`);
async function openPh(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`#v-schedule button.gname[data-ph-open="${id}"]`).click(); await sleep(400); }
async function addPhase(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("[data-ph-add]").first().click(); await sleep(300);
  await p.fill("#ph-name", f.name); if (f.start !== undefined) await p.fill("#ph-s", f.start); if (f.finish !== undefined) await p.fill("#ph-f", f.finish);
  if (f.status) await p.selectOption("#ph-st", f.status); if (f.cons) await p.fill("#ph-cons", f.cons); if (f.who) await p.fill("#ph-who", f.who);
  await p.locator("#ph-save").click(); await sleep(800);
}
const order = (p) => p.locator("#v-schedule button.gname .gn").allInnerTexts().then((a) => a.filter((t) => t.startsWith(N)));
const cls = (p, id) => p.locator(`#v-schedule button.gname[data-ph-open="${id}"] .gst`).getAttribute("class");

(async () => {
  H.wipe("phases", mine);
  const snap = H.snapshot("phases");
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  o.on("dialog", (d) => d.accept());
  await openTab(o, "schedule");
  const base = H.count("phases");

  // ---- add ----
  await addPhase(o, { name: "" });
  check("A phase needs a name", /Name the phase/.test(await errText(o, "#ph-err")));
  await addPhase(o, { name: N + "bad dates", start: days(10), finish: days(2) });
  check("Finish before start is refused", /Finish is before start/.test(await errText(o, "#ph-err")) && !idOf(N + "Bad Dates"));
  await addPhase(o, { name: N + "excavation", start: days(-20), finish: days(-5), status: "in_progress", who: "Example Excavating" });
  await addPhase(o, { name: N + "foundation", start: days(5), finish: days(25), cons: "Permit issued\n[x] Survey staked" });
  await addPhase(o, { name: N + "framing walls", start: days(30), finish: days(60) });
  const ex = await waitFor(() => idOf(N + "Excavation")), fo = idOf(N + "Foundation"), fr = idOf(N + "Framing Walls");
  check("Owner adds three phases (names title-cased)", !!(ex && fo && fr), [ex, fo, fr].join(","));
  const rfo = row(PH(fo)) || {};
  check("…with dates, status and constraints saved", rfo.start === days(5) && rfo.finish === days(25) && rfo.status === "not_started" && rfo.constraints.length === 2 && rfo.constraints[1].done === true, JSON.stringify(rfo).slice(0, 200));
  await sleep(600);
  check("The side menu counts them", (await o.locator("#c-ph").textContent()) === String(base + 3));
  check("They're listed in date order", JSON.stringify(await order(o)) === JSON.stringify([N + "Excavation", N + "Foundation", N + "Framing Walls"]), JSON.stringify(await order(o)));

  // ---- overdue display ----
  check("A phase past its finish and not done shows as late", /late/.test(await cls(o, ex)));
  check("…counted under Behind Schedule", Number(await o.locator("#v-schedule .kpi", { hasText: "Behind Schedule" }).locator(".big").textContent()) >= 1);
  const mr = await o.locator("#v-schedule section.panel", { hasText: "Make-Ready" }).innerText();
  check("Make-Ready lists what's blocking the next phase", /Foundation/.test(mr) && /Waiting on: Permit issued/.test(mr) && !/Survey staked/.test(mr), mr.replace(/\s+/g, " ").slice(0, 200));
  await H.tab(o, "overview"); await sleep(600);
  check("Overview: the late phase is listed as behind schedule", /Excavation behind schedule/.test(await o.locator("#v-overview").innerText()));
  await H.tab(o, "schedule");

  // ---- move dates / reorder ----
  await openPh(o, fr); await o.fill("#ph-s", days(-30)); await o.fill("#ph-f", days(-22)); await o.locator("#ph-save").click();
  check("Move a phase's dates", await waitFor(() => { const r = row(PH(fr)) || {}; return r.start === days(-30) && r.finish === days(-22); }));
  await sleep(600);
  check("…and it moves to the top of the schedule (reordered by date)", (await order(o))[0] === N + "Framing Walls", JSON.stringify(await order(o)));

  // ---- baseline + slip ----
  await o.locator("#ph-base").click(); await sleep(1500);
  check("Set Baseline copies each phase's dates", await waitFor(() => [ex, fo, fr].every((id) => { const r = row(PH(id)) || {}; return r.baselineStart === r.start && r.baselineFinish === r.finish; })));
  await openPh(o, fo); await o.fill("#ph-f", days(29)); await o.locator("#ph-save").click(); await sleep(1000);
  const sub = await o.locator(`#v-schedule button.gname[data-ph-open="${fo}"] .gsub`).innerText();
  check("Finishing 4 days past the baseline shows +4d and late", /\+4d/.test(sub) && /late/.test(await cls(o, fo)), sub);

  // ---- mark done, % complete ----
  await openPh(o, ex); await o.selectOption("#ph-st", "done"); await o.fill("#ph-pct", "150"); await o.locator("#ph-save").click();
  check("Mark a phase Done (% complete kept at 100 max)", await waitFor(() => { const r = row(PH(ex)) || {}; return r.status === "done" && r.pct === 100; }));
  await sleep(600);
  check("…shown as done, no longer late", /done/.test(await cls(o, ex)) && !/late/.test(await cls(o, ex)));
  await openPh(o, fo); await o.fill("#ph-cons", "[x] Permit issued\n[x] Survey staked"); await o.locator("#ph-save").click(); await sleep(1000);
  check("Clearing the constraints: Make-Ready says Ready", /Foundation[^\n]*\n?[^]*Ready: nothing blocking/.test(await o.locator("#v-schedule section.panel", { hasText: "Make-Ready" }).innerText()));

  // ---- field staff can schedule ----
  const f = await login(b, "field"); await openTab(f, "schedule");
  check("Field sees the schedule", JSON.stringify(await order(f)) === JSON.stringify(await order(o)));
  await openPh(f, fr); await f.fill("#ph-pct", "40"); await f.fill("#ph-who", "Our crew"); await f.locator("#ph-save").click();
  check("Field updates a phase", await waitFor(() => { const r = row(PH(fr)) || {}; return r.pct === 40 && r.who === "Our crew"; }));
  await addPhase(f, { name: N + "field added", start: days(40), finish: days(45) });
  check("Field adds a phase", !!(await waitFor(() => idOf(N + "Field Added"))));

  // ---- sub and another company ----
  const s = await login(b, "sub");
  check("Sub: reads no Hub phases directly", H.noRows(await H.apiRead(s, `projects/${PROJ}/phases`)));
  const sw = await H.refusedViaApi(s, PH(fo), "merge", { finish: days(90) });
  check("Sub: can't move a phase's dates", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our phases", H.noRows(await H.apiRead(x, `projects/${PROJ}/phases`)));
  const xw = await H.refusedViaApi(x, PH(fo), "delete");
  check("Other company: can't delete our phase", xw.refused && xw.unchanged && !!row(PH(fo)), xw.status);
  const xa = await H.refusedViaApi(x, PH("x_new"), "set", { name: "x", start: days(0) });
  check("Other company: can't add a phase to our job", xa.refused && H.anyPath(PH("x_new")) === 0, xa.status);

  // ---- delete ----
  await openTab(o, "schedule");
  await openPh(o, fr); await del(o, "#ph-del");
  check("Delete takes two presses and removes the phase", await waitFor(() => !row(PH(fr))));
  await sleep(500);
  check("…and it leaves the schedule", !(await order(o)).includes(N + "Framing Walls"));
  await o.screenshot({ path: H.SH + "schedule.png", fullPage: true });
  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("phases", mine); H.restore("phases", snap);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
