// Rehearsal: the Project Hub's Calendar (events and inspections), every action (owner request 2026-12-07). Add an
// event (title and date required, end not before start, source link must be https), every status (Scheduled,
// Tentative, Done, Failed, Cancelled), a failed or past inspection is flagged on Overview, move it to another day, the
// Company View asks which project, it shows on the Schedule's inspections row, delete. Field staff can add and change
// events; a sub and another company can't (refused, database unchanged). Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, days, row, waitFor, openTab, login, errText, del } = H;
const { check, done } = H.suite("calendar");
const EV = (id) => `projects/${PROJ}/events/${id}`;
const N = "Rehearsal ";
const mine = `data->>'title' like '${N}%'`;
const idOf = (t) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/events' and lower(data->>'title') = lower(${H.lit(t)}) limit 1`);   // the calendar capitalises titles
//`);
async function addEv(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("[data-cal-add]").first().click(); await sleep(300);
  if (f.proj) await p.selectOption("#ev-proj", f.proj);
  if (f.type) await p.selectOption("#ev-type", f.type); if (f.title !== undefined) await p.fill("#ev-title", f.title);
  if (f.date !== undefined) await p.fill("#ev-date", f.date); if (f.end) await p.fill("#ev-end", f.end); if (f.src) await p.fill("#ev-src", f.src);
  if (f.who) await p.fill("#ev-who", f.who); if (f.status) await p.selectOption("#ev-status", f.status);
  await p.locator("#ev-save").click(); await sleep(900);
}
async function openEv(p, id) { await waitFor(async () => !(await p.locator("#overlay").isVisible()), 4000); await p.evaluate((id) => { const b = document.querySelector(`[data-cal-open^="event|${id}|"]`); if (b) b.click(); }, id); await sleep(500); }

(async () => {
  H.wipe("events", mine);
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "calendar");

  await addEv(o, { title: "", date: "" });
  const e0 = await errText(o, "#ev-err");
  check("An event needs a title and a date", /title/.test(e0) && /date/.test(e0), e0);
  await addEv(o, { title: N + "bad", date: days(5), end: days(2), src: "http://example.com" });
  const e1 = await errText(o, "#ev-err");
  check("End before start and a non-https source link are refused", /end date is before/.test(e1) && /https/.test(e1), e1);
  await addEv(o, { type: "inspection", title: N + "framing inspection", date: days(3), who: "Example County inspector" });
  const ins = await waitFor(() => idOf(N + "Framing Inspection"));
  const ri = ins && row(EV(ins));
  check("Owner adds an inspection", !!ri && ri.type === "inspection" && ri.date === days(3) && ri.status === "scheduled", JSON.stringify(ri || {}).slice(0, 160));
  await sleep(500);
  check("…it shows on the calendar", (await o.locator(`[data-cal-open^="event|${ins}|"]`).count()) >= 1);
  await H.tab(o, "overview"); await sleep(600);
  check("…and in Overview's Coming Up", /Framing Inspection/.test(await o.locator("#v-overview").innerText()));
  await H.tab(o, "schedule"); await sleep(500);
  check("…and on the Schedule's inspections row", (await o.locator(`#v-schedule .gmk[data-cal-open^="event|${ins}|"]`).count()) === 1 || H.count("phases") === 0);
  await H.tab(o, "calendar");

  // ---- statuses ----
  for (const [st, label] of [["tentative", "Tentative"], ["done", "Done"], ["cancelled", "Cancelled"], ["failed", "Failed"]]) {
    await openEv(o, ins); await o.selectOption("#ev-status", st); await o.locator("#ev-save").click();
    const ok = await waitFor(() => (row(EV(ins)) || {}).status === st); await sleep(400);
    check(`Status → ${label}: saved and shown`, ok && !!(await waitFor(async () => (await o.locator(`[data-cal-open^="event|${ins}|"] .cst`, { hasText: label }).count()) >= 1, 5000)), JSON.stringify(row(EV(ins)) || {}).slice(0, 120));
  }
  await H.tab(o, "overview"); await sleep(600);
  check("A failed inspection is flagged on Overview", /Failed — schedule the re-inspection/.test(await o.locator("#v-overview").innerText()));
  await H.tab(o, "calendar");
  // move it
  await openEv(o, ins); await o.fill("#ev-date", days(-4)); await o.selectOption("#ev-status", "scheduled"); await o.locator("#ev-save").click();
  check("Move an event to another day", await waitFor(() => (row(EV(ins)) || {}).date === days(-4)));
  await H.tab(o, "overview"); await sleep(600);
  check("An inspection whose date passed with no result is flagged", /Date passed with no result recorded/.test(await o.locator("#v-overview").innerText()));
  await H.tab(o, "calendar");
  // the Inspections tab's details (0046, src/hub/inspections.ts) live on the same record: the calendar's form keeps them,
  // and a status picked on the calendar moves the stage with it
  const det = { stage: "scheduled", permitNo: "B-REH-1", agency: "Example County", inspector: { name: "Rehearsal Inspector", phone: "970-555-0100", email: "insp@example.test" },
    corrections: [{ t: "Rehearsal correction", done: false }], steps: [{ kind: "schedule", date: days(-4), by: "Rehearsal" }] };
  const dw = await H.apiWrite(o, EV(ins), "merge", det);
  check("Inspection details save on the calendar event", dw.status < 300 && (row(EV(ins)) || {}).permitNo === "B-REH-1", dw.status + " " + dw.body);
  await waitFor(async () => (await H.hubCall(o, async (db, id) => { const s = await db.collection(id[0]).get(); const d = s.docs.find((x) => x.id === id[1]); return d ? d.data().permitNo : ""; }, [`projects/${PROJ}/events`, ins])).v === "B-REH-1", 8000);
  await openEv(o, ins); await o.selectOption("#ev-status", "failed"); await o.locator("#ev-save").click();
  const kept = await waitFor(() => { const x = row(EV(ins)); return x && x.status === "failed" ? x : null; });
  check("The calendar's form keeps permit, agency, inspector, corrections and steps", !!kept && kept.permitNo === "B-REH-1" && kept.agency === "Example County"
    && kept.inspector && kept.inspector.name === "Rehearsal Inspector" && (kept.corrections || []).length === 1 && (kept.steps || []).length === 1, JSON.stringify(kept || {}).slice(0, 200));
  check("…and the stage follows the status picked on the calendar (failed)", !!kept && kept.stage === "failed", kept && kept.stage);
  await openEv(o, ins); await o.selectOption("#ev-status", "scheduled"); await o.locator("#ev-save").click();
  check("…back to Scheduled: stage scheduled", !!(await waitFor(() => { const x = row(EV(ins)); return x && x.status === "scheduled" && x.stage === "scheduled"; })));
  // multi-day
  await addEv(o, { type: "work", title: N + "crane on site", date: days(1), end: days(3) });
  const cr = await waitFor(() => idOf(N + "Crane on Site"));
  await sleep(400);
  check("A multi-day event shows on each of its days", !!cr && (await o.locator(`[data-cal-open^="event|${cr}|"]`).count()) >= 2, String(await o.locator(`[data-cal-open^="event|${cr}|"]`).count()));
  // a 14-month milestone (owner 2026-12-09): only on its start and end day, labelled; one bar on the schedule chart
  await addEv(o, { type: "milestone", title: N + "construction", date: days(1), end: days(425) });
  const ms = await waitFor(() => idOf(N + "Construction"));
  await sleep(400);
  const msDays = await o.evaluate(([id, a, z]) => { const by = window.__hubAPI.calDays(a, z); return Object.entries(by).flatMap(([d, l]) => l.filter((x) => x.open[1] === id).map((x) => d + " " + x.title)); }, [ms, days(-30), days(460)]);
  check("A long milestone shows only on its start and end day", msDays.length === 2 && msDays[0] === `${days(1)} Start: Rehearsal Construction` && msDays[1] === `${days(425)} End: Rehearsal Construction`, JSON.stringify(msDays).slice(0, 200));
  check("…the calendar shows it labelled Start: on its first day", (await o.locator(`[data-cal-open^="event|${ms}|"]`, { hasText: "Start: Rehearsal Construction" }).count()) + (days(1).slice(0, 7) !== H.days(0).slice(0, 7) ? 1 : 0) >= 1);
  check("…and not on the days in between", (await o.locator(`[data-cal-open^="event|${ms}|"]`).count()) <= 2, String(await o.locator(`[data-cal-open^="event|${ms}|"]`).count()));
  await o.screenshot({ path: H.SH + "calendar-milestone-start.png" }).catch(() => {});
  await H.tab(o, "schedule"); await sleep(500);
  check("…one bar on the Phases / Schedule chart", (await o.locator(`#v-schedule .gmk.gspan[data-cal-open^="event|${ms}|"]`).count()) === 1 || H.count("phases") === 0);
  await o.locator("#v-schedule .gmk.gspan").first().scrollIntoViewIfNeeded().catch(() => {});
  await o.screenshot({ path: H.SH + "schedule-milestone-bar.png" }).catch(() => {});
  await H.tab(o, "calendar");

  // ---- Company View asks which project ----
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(1500);
  await H.tab(o, "calendar"); await sleep(600);
  await addEv(o, { type: "meeting", title: N + "owner meeting", date: days(2) });
  check("Company View: adding an event asks for the project", /Choose the project/.test(await errText(o, "#ev-err")));
  await o.selectOption("#ev-proj", PROJ); await o.locator("#ev-save").click();
  check("…and saves it to that project", !!(await waitFor(() => idOf(N + "Owner Meeting"))));
  await o.evaluate((p) => { const s = document.querySelector("#proj-sel"); s.value = p; s.dispatchEvent(new Event("change")); }, PROJ); await sleep(1500);

  // ---- field staff ----
  const f = await login(b, "field"); await openTab(f, "calendar");
  await addEv(f, { type: "delivery", title: N + "lumber delivery", date: days(2) });
  const dl = await waitFor(() => idOf(N + "Lumber Delivery"));
  check("Field adds a delivery", !!dl);
  await openEv(f, dl); await f.fill("#ev-date", days(4)); await f.locator("#ev-save").click();
  check("Field moves it", await waitFor(() => (row(EV(dl)) || {}).date === days(4)));
  check("Field's calendar shows no bills, draws or change orders", (await f.locator('[data-cal-open^="inv|"], [data-cal-open^="draw|"], [data-cal-open^="co|"], [data-cal-open^="est|"]').count()) === 0);

  // ---- sub and another company ----
  const s = await login(b, "sub");
  check("Sub: reads no Hub events", H.noRows(await H.apiRead(s, `projects/${PROJ}/events`)));
  const sw = await H.refusedViaApi(s, EV(ins), "merge", { date: days(30) });
  check("Sub: can't move an inspection", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  check("Other company: reads none of our events", H.noRows(await H.apiRead(x, `projects/${PROJ}/events`)));
  const xw = await H.refusedViaApi(x, EV("x_ev"), "set", { title: "x", date: days(0) });
  check("Other company: can't add an event to our job", xw.refused && H.anyPath(EV("x_ev")) === 0, xw.status);

  // ---- delete ----
  await openTab(o, "calendar");
  await openEv(o, cr); await del(o, "#ev-del");
  check("Delete takes two presses and removes it", await waitFor(() => !row(EV(cr))));
  await o.screenshot({ path: H.SH + "calendar.png", fullPage: true });
  // ---- phone (owner report 2026-12-17, Nick): today highlighted, Add event for another day → it must show on that day;
  // the form's fields must not overlap at phone width (src/hub/calfix.ts) ----
  const ph = await login(b, "owner", { ...require("playwright").devices["iPhone 13"] });
  await openTab(ph, "calendar");
  await ph.locator("[data-cal-add]").first().click(); await sleep(400);
  const boxes = await ph.evaluate(() => Array.from(document.querySelectorAll("#modal .fgrid label.field")).filter((l) => l.offsetParent).map((l) => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, id: (l.querySelector("input,select,textarea") || {}).id }; }));
  const vw = await ph.evaluate(() => window.innerWidth);
  const hits = []; boxes.forEach((a, i) => boxes.slice(i + 1).forEach((c) => { if (a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1) hits.push(a.id + "/" + c.id); }));
  check("Phone: the event form's fields don't overlap and stay on screen", boxes.length >= 5 && !hits.length && boxes.every((x) => x.r <= vw + 1), hits.join(" ") || JSON.stringify(boxes).slice(0, 200));
  const inner = await ph.evaluate(() => ["ev-date", "ev-time", "ev-end"].map((id) => { const i = document.getElementById(id), l = i && i.closest("label"); return i && l ? i.getBoundingClientRect().right <= l.getBoundingClientRect().right + 1 : false; }));
  check("Phone: date and time boxes fit inside their field", inner.every(Boolean), JSON.stringify(inner));
  await ph.keyboard.press("Escape"); await sleep(300);
  const later = days(5);
  await addEv(ph, { title: N + "Phone future event", date: later });
  const pe = await waitFor(() => idOf(N + "Phone future event"));
  check("Phone: an event added for another day is saved on that day", !!pe && (row(EV(pe)) || {}).date === later, pe ? JSON.stringify(row(EV(pe))).slice(0, 160) : await H.toastText(ph));
  check("Phone: …and the calendar moves to that day and lists it", await waitFor(async () => (await ph.locator(`.cday.sel[data-cal-day="${later}"]`).count()) === 1
    && (await ph.locator(`[data-cal-open^="event|${pe}|"]`).count()) >= 1, 8000));
  check("Phone: no page errors", !ph.errs.length, ph.errs.join(" | ").slice(0, 300));

  check("No page errors", ![o, f].some((p) => p.errs.length), [o, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("events", mine);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
