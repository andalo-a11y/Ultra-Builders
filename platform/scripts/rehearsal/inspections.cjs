// Rehearsal: the Inspections tab (owner OK 2026-12-10, migration 0046, docs/plans/inspections.md). MADE-UP data only.
// Owner (desktop) adds an inspection when it is requested (Requested → tentative on the calendar), gives it a date
// (Scheduled), adds the request confirmation, records a fail with two corrections and the correction notice, makes
// punch items from them (linked back), requests the re-inspection (linked chain, history), and can't mark it Passed while
// those punch items are open unless a reason is given. Office (desktop) records a result date. The foreman (field@, phone)
// sees one column of cards with "+ Inspection" above the bottom menu, opens the full-screen sheet and takes a photo.
// All Projects: one list across jobs and its four filters. A client and a sub portal (calendar on, every field ticked)
// get no tab and none of the details; their writes, and another company's reads and writes, are refused. Bad values are
// refused by the database (0046) through the page's own save path.
//   . <work dir>/env.sh && node scripts/rehearsal/inspections.cjs      (INSP_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const fs = require("fs");
const H = require("./hub-helpers.cjs");
const { PROJ, WEB_PROJ, CO_ID, BASE, sql, lit, sleep, waitFor, row } = H;
const { check, done } = H.suite("inspections");
const SH = (process.env.INSP_SHOTS || H.SH).replace(/\/?$/, "/");
const FOX = "150-fox-farm", TAG = "InspReh";
const TZ = "America/Denver";
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const dayAdd = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ };
const DESK = { timezoneId: TZ };
const EV = (id, p = PROJ) => `projects/${p}/events/${id}`;
const uid = (email) => sql(`select id from auth.users where email = ${lit(email)}`);
const mine = () => JSON.parse(sql(`select coalesce(json_agg(json_build_object('id', doc_id, 'data', data) order by data->>'createdAt'), '[]') from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/events' and data->>'title' like '${TAG}%'`));
const byTitle = (t) => mine().find((r) => r.data.title === t) || null;
const shot = (p, name, full = false) => p.screenshot({ path: SH + name + ".png", fullPage: full }).catch(() => {});
const text = async (p, sel = "body") => (await p.locator(sel).innerText().catch(() => "")).replace(/\s+/g, " ");
const sheetOpen = (p) => p.locator("#ub-in-sheet").count().then((n) => n > 0);
async function openInsp(p) {
  await H.openTab(p, "inspections");
  await waitFor(async () => (await p.locator("#v-inspections .ub-in-stack").count()) > 0, 10000);
  await sleep(400);
}
async function openCard(p, title) {
  if (await sheetOpen(p)) { await p.keyboard.press("Escape"); await sleep(400); }
  await p.locator("#v-inspections .ub-in-card", { hasText: title }).first().click(); await sleep(600);
}
async function save(p) { await p.locator("#ub-in-save").click(); await sleep(1200); }
async function upload(p, slot, file, cam = false) {
  await p.locator(`#ub-in-sheet input[${cam ? "data-cam" : "data-file"}="${slot}"]`).setInputFiles(file);
}

let saved = {}, portal = {};
function wipeOwn() {
  sql(`delete from hub_docs where company_id = '${CO_ID}' and ((parent in ('projects/${PROJ}/events', 'projects/${FOX}/events') and (data->>'title' like '${TAG}%' or doc_id like 'insreh_%'))
       or (parent = 'projects/${PROJ}/punch' and data->'links'->'events' is not null and data->>'description' like 'From ${TAG}%'))`);
  sql(`delete from hub_files where company_id = '${CO_ID}' and name like 'insreh-%'`);
}
function cleanup() {
  wipeOwn();
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client@rehearsal.test','sub@rehearsal.test')`);   // their portals go with them
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  for (const g of JSON.parse(saved.guests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict do nothing`);
  sql(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${WEB_PROJ}'`);
  if (saved.foreman !== undefined) sql(`update company_members set foreman = ${saved.foreman === "t"} where company_id = '${CO_ID}' and user_id = '${uid("field@rehearsal.test")}'`);
}
// the client login (setup.sh makes sub@ but not client@; daily-logs.cjs makes it the same way)
async function ensureUser(email, name) {
  let id = sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
  if (!id) {
    const S = process.env.REHEARSAL_SECRET;
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: { apikey: S, authorization: `Bearer ${S}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email) values ('${id}', ${lit(name)}, ${lit(email)}) on conflict (id) do update set full_name = excluded.full_name`);
  return id;
}
// a portal with the calendar on and every calendar field ticked (the most a guest could ever get)
function makePortal(email, name, org, kind) {
  const c = sql(`insert into contacts (company_id, name, org, kind, trade, email) values ('${CO_ID}', ${lit(name)}, ${org ? lit(org) : "null"}, '${kind}', ${kind === "sub" ? "'Electrical'" : "null"}, ${lit(email)}) returning id`).split("\n")[0];
  const id = sql(`insert into portals (company_id, contact_id) values ('${CO_ID}', '${c}') returning id`).split("\n")[0];
  sql(`insert into portal_projects (portal_id, project_id, company_id) values ('${id}', '${WEB_PROJ}', '${CO_ID}')`);
  sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${id}', '${CO_ID}', 'overview', 'all', '{}'), ('${id}', '${CO_ID}', 'calendar', 'all', '{time,status,location,notes}')`);
  sql(`insert into portal_users (portal_id, user_id, company_id) select '${id}', id, '${CO_ID}' from auth.users where email = ${lit(email)}`);
  sql(`select private.portal_sync('${id}')`);
  return id;
}
const PRIVATE = /InspReh Inspector|970-555-0142|inspector@county\.example|B-REH-2026|Example County Building|8 am|hold-down|"stage"|"steps"|"corrections"|"inspector"|"permitNo"|_blob/;

(async () => {
  if (!sql(`select 1 from pg_proc where proname = 'hub_event_check'`)) { check("Database has 0046", false); return done(); }
  fs.mkdirSync(SH, { recursive: true });
  const field = uid("field@rehearsal.test");
  await ensureUser("client@rehearsal.test", "Carla Client");
  saved = {
    guests: sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where company_id = '${CO_ID}' and portal_id is null and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))) g`),
    ref: sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`),
    foreman: sql(`select foreman from company_members where company_id = '${CO_ID}' and user_id = '${field}'`),
  };
  let cleaned = false; process.on("exit", () => { if (!cleaned) try { cleanup(); } catch (e) {} });
  wipeOwn();
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client@rehearsal.test','sub@rehearsal.test')`);
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'`);
  sql(`update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
  sql(`update company_members set foreman = true where company_id = '${CO_ID}' and user_id = '${field}'`);
  sql(`update profiles set lang = 'en' where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test','sub@rehearsal.test','client@rehearsal.test','outsider@rehearsal.test')`);
  portal.client = makePortal("client@rehearsal.test", "Carla Client", null, "client");
  portal.sub = makePortal("sub@rehearsal.test", "Sam Sub", "Sam's Electric", "sub");
  // an older record written before 0046 (status only, no stage) and one at another job, for the lists and filters
  H.seed("events", "insreh_old", { type: "inspection", title: `${TAG} Old Footing Inspection`, date: dayAdd(TODAY, -3), status: "scheduled" });
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', '${EV("insreh_fox", FOX)}', 'projects/${FOX}/events', 'insreh_fox',
       ${lit(JSON.stringify({ type: "inspection", title: `${TAG} Fox Insulation Inspection`, date: TODAY, status: "tentative", stage: "requested", requestedDate: TODAY }))}::jsonb, false, 0)
       on conflict (company_id, path) do update set data = excluded.data`);
  const file1 = H.screenshotFile("insreh-request.png"), file2 = H.screenshotFile("insreh-notice.png"), file3 = H.screenshotFile("insreh-site.png");

  const b = await H.chromium.launch();
  const all = [];
  const login = async (who, opts) => { const p = await H.login(b, who, opts); all.push(p); return p; };
  try {
    // ================= 1. the owner, on a computer =================
    const o = await login("owner", DESK);
    await openInsp(o);
    const fieldGroup = await o.evaluate(() => { const b = document.querySelector('nav.side .side-btn[data-tab="inspections"]'), d = document.querySelector('nav.side .side-btn[data-tab="dailylog"]');
      if (!b) return null; const all = [...document.querySelectorAll("nav.side .side-btn")]; return { after: !d || all.indexOf(b) > all.indexOf(d), label: b.getAttribute("aria-label") }; });
    check("Inspections is in the menu, after Daily Log", !!fieldGroup && fieldGroup.after && fieldGroup.label === "Inspections", JSON.stringify(fieldGroup));
    const t0 = await text(o, "#v-inspections");
    check("The tab lists the job's inspections (an old one with no stage shows Scheduled from its status)", /Old Footing Inspection/.test(t0) && /Scheduled/.test(t0) && !/Fox Insulation/.test(t0), t0.slice(0, 200));

    // add: requested
    await o.locator("#v-inspections .ub-in-add-top").click(); await sleep(600);
    check("+ Inspection opens the sheet as Requested", await sheetOpen(o) && (await o.locator('#ub-in-sheet [data-stage="requested"]').getAttribute("aria-pressed")) === "true");
    await o.fill("#ub-in-type", "Framing");
    await o.fill("#ub-in-title", `${TAG} Framing Inspection`);
    await o.fill("#ub-in-permit", "B-REH-2026-0412"); await o.fill("#ub-in-agency", "Example County Building");
    await o.fill("#ub-in-iname", "InspReh Inspector"); await o.fill("#ub-in-iphone", "970-555-0142"); await o.fill("#ub-in-iemail", "inspector@county.example");
    await save(o);
    const a = await waitFor(() => byTitle(`${TAG} Framing Inspection`));
    const A = a && a.id;
    check("Saved as a calendar event: type inspection, stage requested, calendar status tentative", !!a && a.data.type === "inspection" && a.data.stage === "requested" && a.data.status === "tentative" && a.data.requestedDate === TODAY,
      JSON.stringify(a && a.data || {}).slice(0, 200));
    check("…with permit #, agency and the inspector (name, phone, email)", !!a && a.data.permitNo === "B-REH-2026-0412" && a.data.agency === "Example County Building" && a.data.inspector.name === "InspReh Inspector"
      && a.data.inspector.phone === "970-555-0142" && a.data.inspector.email === "inspector@county.example");
    check("The card shows Requested, Waiting for a date", /Requested/.test(await text(o, `#v-inspections [data-insp="${A}"]`)) && /Waiting for a date/.test(await text(o, `#v-inspections [data-insp="${A}"]`)));

    // the request confirmation, then a date → Scheduled
    await openCard(o, `${TAG} Framing Inspection`);
    await upload(o, "request", file1);
    const withFile = await waitFor(() => { const r = row(EV(A)); return r && (r.attachments || []).length === 1 && r; }, 20000);
    const reqStep = withFile && (withFile.steps || []).find((s) => s.kind === "request" && (s.fileIds || []).length);
    check("Request confirmation: uploaded, in the record's files and on the request step", !!reqStep && reqStep.fileIds[0] === withFile.attachments[0].id, JSON.stringify(withFile && withFile.steps || []).slice(0, 200));
    check("…and the owner can open it", reqStep && (await H.blob(o, reqStep.fileIds[0])) === 302);
    await o.fill("#ub-in-date", dayAdd(TODAY, 2)); await o.locator("#ub-in-date").dispatchEvent("change"); await sleep(300);
    check("Picking a date moves it to Scheduled", (await o.locator('#ub-in-sheet [data-stage="scheduled"]').getAttribute("aria-pressed")) === "true");
    await o.fill("#ub-in-window", "8 am – noon");
    await save(o);
    const sc = await waitFor(() => { const r = row(EV(A)); return r && r.stage === "scheduled" && r; });
    check("Scheduled: calendar status scheduled, date and window saved, a schedule step recorded", !!sc && sc.status === "scheduled" && sc.date === dayAdd(TODAY, 2) && sc.window === "8 am – noon" && (sc.steps || []).some((s) => s.kind === "schedule"),
      JSON.stringify(sc || {}).slice(0, 200));
    await shot(o, "01-owner-scheduled-desktop");

    // fail with two corrections and the correction notice
    await openCard(o, `${TAG} Framing Inspection`);
    await o.locator('#ub-in-sheet [data-stage="failed"]').click(); await sleep(200);
    await o.fill("#ub-in-result", "Failed: hold-downs missing at grid C4; nail plate at kitchen");
    for (const t of [`${TAG} hold-down at grid C4`, `${TAG} nail plate at kitchen wall`]) { await o.fill("#ub-in-corr", t); await o.locator("#ub-in-corr").press("Enter"); await sleep(150); }
    await upload(o, "correction", file2);
    const failed = await waitFor(() => { const r = row(EV(A)); return r && r.stage === "failed" && (r.attachments || []).length === 2 && r; }, 20000);
    check("Failed: status failed, result date today, result and 2 corrections saved", !!failed && failed.status === "failed" && failed.resultDate === TODAY && (failed.corrections || []).length === 2 && /hold-downs/.test(failed.result),
      JSON.stringify(failed || row(EV(A)) || {}).slice(0, 240));
    check("…the correction notice is on a correction step", !!failed && (failed.steps || []).some((s) => s.kind === "correction" && (s.fileIds || []).length === 1));
    check("…a result step was recorded", !!failed && (failed.steps || []).some((s) => s.kind === "result"));

    // punch items from the corrections
    await o.locator("#ub-in-mkpunch").click();
    const punch = await waitFor(() => { const r = H.rows("punch", `data->'links'->'events' ? ${lit(A)}`); return r.length === 2 && r; }, 10000);
    const linked = await waitFor(() => { const r = row(EV(A)); return r && (r.corrections || []).every((k) => k.punchId) && r; }, 8000);
    check("Make punch items: two ordinary punch items, linked to the inspection", !!punch && punch.every((p) => p.data.status === "todo" && /From InspReh Framing Inspection/.test(p.data.description)), JSON.stringify(punch || []).slice(0, 200));
    check("…and each correction points at its punch item", !!linked && !!punch && linked.corrections.every((k) => punch.some((p) => p.id === k.punchId)), JSON.stringify(linked && linked.corrections));
    await shot(o, "02-owner-failed-corrections-desktop", true);

    // re-inspection
    await o.getByRole("button", { name: "Request re-inspection" }).click();
    const re = await waitFor(() => { const r = mine().find((x) => x.data.prevId === A); return r || null; }, 8000);
    const R = re && re.id;
    check("Request re-inspection: a new linked inspection (Requested, same permit / inspector)", !!re && re.data.stage === "requested" && re.data.status === "tentative" && re.data.permitNo === "B-REH-2026-0412" && re.data.inspector.name === "InspReh Inspector",
      JSON.stringify(re && re.data || {}).slice(0, 200));
    check("…the failed one points at it", !!R && (row(EV(A)) || {}).nextId === R);
    await waitFor(async () => /Re-Inspection/.test(await text(o, "#ub-in-sheet h2")), 5000);
    const hist = await o.locator("#ub-in-sheet .ub-in-chain button").count();
    check("…it opens, and its history shows the chain (2 inspections)", hist === 2 && /Re-Inspection/.test(await text(o, "#ub-in-sheet h2")), String(hist));
    check("…with a warning that the last inspection's punch items are still open", /punch items from the last inspection are still open/.test(await text(o, "#ub-in-sheet")));

    // can't pass while punch items are open (unless a reason is given)
    o.once("dialog", (d) => d.dismiss());
    await o.locator('#ub-in-sheet [data-stage="passed"]').click(); await sleep(400);
    check("Passed with open punch items is refused without a reason", (await o.locator('#ub-in-sheet [data-stage="passed"]').getAttribute("aria-pressed")) === "false");
    o.once("dialog", (d) => d.accept("Inspector signed off on site; punch is touch-up only"));
    await o.locator('#ub-in-sheet [data-stage="passed"]').click(); await sleep(400);
    await save(o);
    const passed = await waitFor(() => { const r = row(EV(R)); return r && r.stage === "passed" && r; });
    check("…and allowed with a reason, kept in the history", !!passed && passed.status === "done" && (passed.steps || []).some((s) => /Passed with open corrections: Inspector signed off/.test(s.note || "")), JSON.stringify(passed && passed.steps || []).slice(0, 200));
    await shot(o, "03-owner-reinspection-desktop", true);
    await o.keyboard.press("Escape"); await sleep(400);

    // the page's own save path: bad values are refused by the database and nothing changes
    for (const [what, bad] of [["an unknown stage", { stage: "approved" }], ["a javascript: source", { sources: ["javascript:alert(1)"] }], ["a step with an unknown kind", { steps: [{ kind: "party", date: TODAY }] }],
      ["a 600-character result", { result: "x".repeat(600) }], ["an inspector with extra keys", { inspector: { name: "x", ssn: "000-00-0000" } }]]) {
      const before = JSON.stringify(row(EV(A)));
      const r = await H.apiWrite(o, EV(A), "merge", bad);
      check(`Database refuses ${what} (0046), record unchanged`, r.status >= 400 && JSON.stringify(row(EV(A))) === before, `${r.status} ${r.body}`);
    }

    // ================= 2. office, on a computer =================
    const of = await login("office", DESK);
    await openInsp(of);
    await openCard(of, `${TAG} Framing Re-Inspection`);
    check("Office sees the inspector's phone and the permit #", (await of.locator("#ub-in-iphone").inputValue()) === "970-555-0142" && (await of.locator("#ub-in-permit").inputValue()) === "B-REH-2026-0412");
    await of.fill("#ub-in-rdate", dayAdd(TODAY, 1)); await of.locator("#ub-in-rdate").dispatchEvent("change");
    await save(of);
    check("Office changes the result date (the sheet closes on Save)", !!(await waitFor(() => (row(EV(R)) || {}).resultDate === dayAdd(TODAY, 1))) && !(await sheetOpen(of)));

    // ================= 3. the foreman, on a phone =================
    const f = await login("field", PHONE);
    await openInsp(f);
    const lay = await f.evaluate(() => {
      const cards = [...document.querySelectorAll("#v-inspections .ub-in-card")].filter((c) => c.getClientRects().length).map((c) => c.getBoundingClientRect());
      const s = document.querySelector("#v-inspections .ub-in-add-sticky .btn"), q = s && s.getBoundingClientRect(), top = document.querySelector("#v-inspections .ub-in-add-top");
      return { n: cards.length, oneCol: cards.length > 1 && cards.every((c) => Math.abs(c.left - cards[0].left) < 2 && c.width > innerWidth * 0.8), sticky: !!q && getComputedStyle(s.parentElement).position === "sticky",
        topHidden: !top || !top.getClientRects().length, over: document.documentElement.scrollWidth - innerWidth };
    });
    check("Phone: one column of cards, no sideways scrolling", lay.oneCol && lay.over <= 1, JSON.stringify(lay));
    check("Phone: '+ Inspection' is the sticky button above the bottom menu", lay.sticky && lay.topHidden, JSON.stringify(lay));
    await f.evaluate(() => scrollTo(0, document.body.scrollHeight)); await sleep(300);
    const stickyBox = await f.evaluate(() => { const s = document.querySelector("#v-inspections .ub-in-add-sticky .btn"); const r = s.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { bottom: Math.round(r.bottom), h: innerHeight, onTop: !!hit && (hit === s || s.contains(hit)) }; });
    check("…not covered by the bottom menu", stickyBox.onTop && stickyBox.bottom <= stickyBox.h - 70, JSON.stringify(stickyBox));
    await shot(f, "04-foreman-phone-list", true);
    await openCard(f, `${TAG} Framing Inspection`);
    const sb = await f.evaluate(() => { const s = document.getElementById("ub-in-sheet").getBoundingClientRect(); return { w: Math.round(s.width), h: Math.round(s.height), vw: innerWidth, vh: innerHeight }; });
    check("Phone: the sheet is full screen", sb.w === sb.vw && sb.h >= sb.vh - 2, JSON.stringify(sb));
    const chip = await f.evaluate(() => Math.round(document.querySelector('#ub-in-sheet [data-stage="passed"]').getBoundingClientRect().height));
    check("Phone: big stage buttons (48 px)", chip >= 48, String(chip));
    check("Phone: 'Take photo' opens the camera (capture=environment) for every step", await f.locator('#ub-in-sheet input[data-cam][capture="environment"]').count() === 4);
    await upload(f, "photo", file3, true);
    const ph = await waitFor(() => { const r = row(EV(A)); return r && (r.steps || []).some((s) => s.kind === "photo" && (s.fileIds || []).length) && r; }, 20000);
    check("Foreman takes a photo: saved on a photo step (not a money file)", !!ph && sql(`select money from hub_files where id = '${(ph.steps.find((s) => s.kind === "photo").fileIds[0])}'`) === "f", JSON.stringify(ph && ph.steps || []).slice(0, 200));
    await shot(f, "05-foreman-phone-sheet", true);
    const thumbs = await f.locator("#ub-in-sheet .ub-in-file").count();
    check("The sheet shows the files of every step (request, notice, photo)", thumbs >= 3, String(thumbs));
    await f.keyboard.press("Escape"); await sleep(400);
    // a new one from the phone
    await f.locator("#v-inspections .ub-in-add-sticky .btn").click(); await sleep(500);
    await f.fill("#ub-in-type", "Insulation"); await f.fill("#ub-in-title", `${TAG} Insulation Inspection`); await save(f);
    check("Foreman adds an inspection from the phone", !!(await waitFor(() => byTitle(`${TAG} Insulation Inspection`))));

    // ================= 4. the calendar is the same record =================
    await H.openTab(o, "calendar");
    const onCal = await waitFor(() => o.evaluate(([id, a, z]) => { const by = window.__hubAPI.calDays(a, z); return Object.values(by).some((l) => l.some((x) => x.open && x.open[1] === id)); }, [R, dayAdd(TODAY, -10), dayAdd(TODAY, 10)]), 6000);
    check("The re-inspection is on the calendar (same record)", !!onCal);

    // ================= 5. All Projects =================
    await o.evaluate(() => localStorage.setItem("ubp-project", "__company"));
    await o.goto(BASE + "/hub#overview"); await o.reload();
    await o.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid === "__company", null, { timeout: 15000 }).catch(() => {}); await sleep(2500);
    await o.locator('nav.side .side-btn[data-tab="inspections"]').click(); await sleep(1500);
    const rowsAll = async (f2) => { await o.locator(`#v-all [data-insp-f="${f2}"]`).click(); await sleep(400);
      return o.evaluate(() => [...document.querySelectorAll("#v-all .ub-all-row[data-insp-row]")].map((r) => r.getAttribute("data-all-p") + " " + r.textContent)); };
    const allR = await rowsAll("all");
    check("All Projects → Inspections: every job's inspections, each with its job", allR.some((x) => x.startsWith(PROJ) && /Framing Re-Inspection/.test(x)) && allR.some((x) => x.startsWith(FOX) && /Fox Insulation/.test(x) && /Fox Farm/.test(x)), allR.join(" | ").slice(0, 300));
    const wait = await rowsAll("wait"), week = await rowsAll("week"), fl = await rowsAll("failed"), nores = await rowsAll("nores");
    check("…Waiting for a date: the requested ones only", wait.some((x) => /Fox Insulation/.test(x)) && wait.some((x) => /Insulation Inspection/.test(x)) && !wait.some((x) => /Framing/.test(x)), wait.join(" | ").slice(0, 300));
    check("…This week: none of ours outside the scheduled ones", !week.some((x) => /Fox Insulation|Re-Inspection|Old Footing/.test(x)), week.join(" | ").slice(0, 300));
    check("…Failed with open corrections: the failed framing inspection", fl.length >= 1 && fl.some((x) => /InspReh Framing Inspection/.test(x)) && !fl.some((x) => /Re-Inspection/.test(x)), fl.join(" | ").slice(0, 300));
    check("…No result yet: the old one whose date passed", nores.some((x) => /Old Footing/.test(x)) && !nores.some((x) => /Framing/.test(x)), nores.join(" | ").slice(0, 300));
    await shot(o, "06-all-projects-inspections-desktop", true);
    await o.locator(`#v-all [data-insp-f="all"]`).click(); await sleep(300);
    await o.locator("#v-all .ub-all-row", { hasText: "Fox Insulation" }).click();
    const fx = await waitFor(() => o.evaluate(() => { const h = document.querySelector("#ub-in-sheet h2"); return h ? h.textContent : ""; }), 10000);
    check("…tapping a row opens that job at that inspection", /Fox Insulation/.test(fx || "") && await o.evaluate((p) => window.__hubAPI.pid === p, FOX), fx);
    await o.keyboard.press("Escape"); await sleep(300);
    await o.evaluate((p) => localStorage.setItem("ubp-project", p), PROJ);

    // ================= 6. guests and another company =================
    for (const who of ["client", "sub"]) {
      const g = await login(who, DESK);
      await g.goto(BASE + "/hub").catch(() => {}); await sleep(2500);
      const gp = await g.evaluate(() => ({ tab: !!document.querySelector('[data-tab="inspections"]'), sec: !!document.getElementById("v-inspections"), fn: typeof window.__ubInsp }));
      check(`${who} portal: no Inspections tab and no inspection code on the page`, !gp.tab && !gp.sec && gp.fn === "undefined", JSON.stringify(gp));
      const rd = await g.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); return { s: r.status, t: await r.text() }; }, `/api/portal/read?c=${CO_ID}&parents=projects/${PROJ}/events`);
      const hasCal = rd.s === 200 && /Framing/.test(rd.t);
      check(`${who} portal: the calendar shows the inspections (control) but none of the details`, hasCal && !PRIVATE.test(rd.t), `${rd.s} ${rd.t.slice(0, 300)}`);
      const w = await H.refusedViaApi(g, EV(A), "merge", { stage: "passed", status: "done" });
      check(`${who}: can't change an inspection`, w.refused && w.unchanged, w.status);
      const nf = await H.refusedViaApi(g, EV("insreh_guest"), "set", { type: "inspection", title: "x", date: TODAY });
      check(`${who}: can't add one`, nf.refused && H.anyPath(EV("insreh_guest")) === 0, nf.status);
      const fid = (row(EV(A)).attachments || [])[0];
      check(`${who}: can't open the inspection's files`, !!fid && (await H.blob(g, fid.id)) !== 302);
    }
    const x = await login("outsider", DESK);
    check("Another company: reads none of our inspections", H.noRows(await H.apiRead(x, `projects/${PROJ}/events`)));
    const xw = await H.refusedViaApi(x, EV(A), "merge", { permitNo: "X" });
    check("Another company: can't change one", xw.refused && xw.unchanged, xw.status);

    check("No page errors", !all.some((p) => p.errs.length), all.map((p) => p.who + ": " + p.errs.join(" | ")).filter((s) => !/: $/.test(s)).join(" ").slice(0, 300));
  } finally {
    await b.close();
    cleanup(); cleaned = true;
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
