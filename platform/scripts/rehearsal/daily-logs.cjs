// Rehearsal: Daily Logs (owner approval 2026-12-09, migration 0042, docs/plans/daily-logs.md). MADE-UP data only.
// The foreman (field@) fills today's log on a phone from the clock's crew list, the weather and a few taps, loses signal
// (kept on the phone, "Not sent yet"), sends it in under a minute; EAS Framing is refused as a sub. Office (office@) on a
// desktop sees the hours, signs it off (locked: edits refused, notes only), starts the change-order record from the
// "could cost" delay, lists every day and downloads the PDF. The owner (owner@) sees every job in Daily Log › All Jobs (/daily-logs opens it; a job with
// crew on the clock and no log is "Missing"), has the assistant draft a client update ("AI draft" until published),
// publishes it, and switches the Updates screen on for the client's portal. The client (client@) reads only the
// published updates, on desktop and phone, with no names, hours or drafts; a sub portal can't get the screen; another
// company gets nothing; the server-only functions refuse signed-in people.
//   . <work dir>/env.sh && node scripts/rehearsal/daily-logs.cjs     (DAILY_LOGS_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const fs = require("fs");
const H = require("./hub-helpers.cjs");
const { PROJ, WEB_PROJ, CO_ID, sql, lit, sleep, waitFor, token, rpc } = H;
const { check, done } = H.suite("daily-logs");
const SH = (process.env.DAILY_LOGS_SHOTS || H.SH).replace(/\/?$/, "/");
const API_URL = process.env.NEXT_PUBLIC_SUPABASE_URL, SECRET = process.env.REHEARSAL_SECRET, PASS = "Rehearsal-Pass-2026";
const TZ = "America/Denver";
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const dayAdd = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const YDAY = dayAdd(TODAY, -1);
const OTHER = "150-fox-farm";
const TAG = "DLREH";   // marks this suite's own rows
const PHOTO = "434fd5cfa7fb35291c4f76d6d9555c33";   // a Granite Ridge site photo in the made-up export (2026-12-01)
const WORK = "Set second-floor joists on the north side and sheathed the east wall.";
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ };
const DESK = { timezoneId: TZ };
const uid = (email) => sql(`select id from auth.users where email = ${lit(email)}`);
const go = async (p, url) => { try { return await p.goto(url); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(1200); return p.goto(url); } };
// a guest's page can still be moving on after sign-in (portal landing): settle, and try once more if it navigated
const apiGet = async (p, url) => {
  const run = () => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 400) }; }, url);
  await p.waitForLoadState("networkidle").catch(() => {});
  try { return await run(); } catch (e) { if (!/context was destroyed|navigation/.test(e.message)) throw e; await sleep(1500); await p.waitForLoadState("networkidle").catch(() => {}); return run(); }
};
const apiPost = (p, body) => p.evaluate(async (b) => { const r = await fetch("/api/hub/dailylog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 300) }; }, body);
const logRow = (d = TODAY) => { const t = sql(`select row_to_json(l) from daily_logs l where company_id = '${CO_ID}' and project_ref = '${PROJ}' and log_date = '${d}'`); return t ? JSON.parse(t) : null; };
const shot = (p, name, full = false) => p.screenshot({ path: SH + name + ".png", fullPage: full }).catch(() => {});
const text = async (p, sel = "body") => (await p.locator(sel).innerText().catch(() => "")).replace(/\s+/g, " ");
async function hubReady(p) { await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {}); await sleep(1500); }
async function openLog(p) {
  await p.goto(H.BASE + "/hub#dailylog"); await hubReady(p);
  await waitFor(async () => p.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="dailylog"]'); return !!b && !b.classList.contains("ub-dl-off"); }), 10000);
  await p.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="dailylog"]'); if (b) b.click(); });
  // the office opens on the Journal (0059, journal.cjs); this suite is about the log itself
  await waitFor(async () => (await p.locator("#v-dailylog .ub-dl-seg button").count()) > 0, 10000);
  const day = p.locator("#v-dailylog .ub-dl-seg button", { hasText: /^(Daily log|Reporte del día)$/ });
  if (await day.count() && (await day.first().getAttribute("aria-pressed")) !== "true") await day.first().click();
  await waitFor(async () => (await p.locator("#v-dailylog .ub-dl-box").count()) > 0, 10000); await sleep(500);
}
// a 95%+ opaque dark box with light text
const darkBox = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e), m = cs.backgroundColor.match(/[\d.]+/g) || [];
  return { bg: cs.backgroundColor, rgb: m.slice(0, 3).map(Number), a: m.length > 3 ? Number(m[3]) : 1, color: cs.color }; }, sel);
const isDark = (b) => !!b && b.rgb.every((n) => n < 70) && b.a >= 0.95;

let portal = {}, saved = {};
function wipeOwn() {
  // the rehearsal copy only: triggers off for this cleanup (signed-off logs and published updates are locked by design)
  sql(`set session_replication_role = replica;
       delete from daily_log_notes where company_id = '${CO_ID}';
       delete from daily_log_crew where company_id = '${CO_ID}';
       delete from daily_logs where company_id = '${CO_ID}';
       delete from client_updates where company_id = '${CO_ID}';
       delete from daily_log_weather where company_id = '${CO_ID}';
       delete from daily_log_reminders where company_id = '${CO_ID}';`);
  sql(`delete from time_entries where company_id = '${CO_ID}' and notes like '${TAG}%'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/changeOrders' and data->>'source' like 'Daily log %'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'projects/${PROJ}/events/dlreh_insp'`);
}
// Time entries other suites left for this company since yesterday (the time suite clocks field@ / field2@ in and out on
// this job today) would be counted in this suite's crew hours. They are moved aside while it runs and put back after,
// so the crew checks count only this suite's own entries.
function stashOthers() {
  sql(`create table if not exists private.dl_rehearsal_stash (like public.time_entries)`);
  sql(`insert into private.dl_rehearsal_stash select * from time_entries where company_id = '${CO_ID}' and notes not like '${TAG}%'
         and clock_in >= ((${lit(YDAY)}::date - 1)::timestamp at time zone '${TZ}');
       delete from time_entries where id in (select id from private.dl_rehearsal_stash)`);
}
function restoreOthers() {
  if (!sql(`select to_regclass('private.dl_rehearsal_stash')`)) return;
  sql(`insert into time_entries select * from private.dl_rehearsal_stash on conflict do nothing; drop table private.dl_rehearsal_stash`);
}
function cleanup() {
  wipeOwn();
  restoreOthers();
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client@rehearsal.test','sub@rehearsal.test')`);   // their portals go with them
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  for (const g of JSON.parse(saved.guests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict do nothing`);
  sql(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${WEB_PROJ}'`);
  sql(`delete from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${uid("field@rehearsal.test")}' and ${saved.assigned ? "false" : "true"}`);
  if (!saved.pin) sql(`delete from job_sites where company_id = '${CO_ID}' and project_ref = '${PROJ}'`);
  sql(`update company_members set foreman = ${saved.foreman === "t"} where company_id = '${CO_ID}' and user_id = '${uid("field@rehearsal.test")}'`);
  sql(`update profiles set lang = ${saved.lang2 ? lit(saved.lang2) : "null"} where email = 'field2@rehearsal.test'`);
}
async function ensureUser(email, name) {
  let id = sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
  if (!id) {
    const r = await fetch(`${API_URL}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASS, email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email) values ('${id}', ${lit(name)}, ${lit(email)}) on conflict (id) do update set full_name = excluded.full_name`);
  return id;
}
function makePortal(email, name, org, kind, screens) {
  const c = sql(`insert into contacts (company_id, name, org, kind, trade, email) values ('${CO_ID}', ${lit(name)}, ${org ? lit(org) : "null"}, '${kind}', ${kind === "sub" ? "'Electrical'" : "null"}, ${lit(email)}) returning id`).split("\n")[0];
  const id = sql(`insert into portals (company_id, contact_id) values ('${CO_ID}', '${c}') returning id`).split("\n")[0];
  sql(`insert into portal_projects (portal_id, project_id, company_id) values ('${id}', '${WEB_PROJ}', '${CO_ID}')`);
  for (const s of screens) sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${id}', '${CO_ID}', '${s}', 'all', '{}')`);
  sql(`insert into portal_users (portal_id, user_id, company_id) select '${id}', id, '${CO_ID}' from auth.users where email = ${lit(email)}`);
  sql(`select private.portal_sync('${id}')`);
  return id;
}

(async () => {
  if (!sql(`select 1 from pg_proc where proname = 'daily_log_save'`)) { check("Database has 0042", false); return done(); }
  fs.mkdirSync(SH, { recursive: true });
  const field = uid("field@rehearsal.test"), field2 = uid("field2@rehearsal.test");
  await ensureUser("client@rehearsal.test", "Carla Client");
  saved = {
    guests: sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where company_id = '${CO_ID}' and portal_id is null and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))) g`),
    ref: sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`),
    assigned: !!sql(`select 1 from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${field}'`),
    pin: !!sql(`select 1 from job_sites where company_id = '${CO_ID}' and project_ref = '${PROJ}'`),
    foreman: sql(`select foreman from company_members where company_id = '${CO_ID}' and user_id = '${field}'`),
    lang2: sql(`select coalesce(lang, '') from profiles where email = 'field2@rehearsal.test'`),
  };
  let cleaned = false; process.on("exit", () => { if (!cleaned) try { cleanup(); } catch (e) {} });
  wipeOwn();
  restoreOthers();   // a run that was cut off before it could put them back
  stashOthers();
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client@rehearsal.test','sub@rehearsal.test')`);
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'`);
  sql(`update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
  sql(`insert into project_assignments (project_id, user_id, company_id) values ('${WEB_PROJ}', '${field}', '${CO_ID}') on conflict do nothing`);
  sql(`update company_members set foreman = true where company_id = '${CO_ID}' and user_id = '${field}'`);
  sql(`update profiles set lang = 'en' where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test','sub@rehearsal.test','client@rehearsal.test','outsider@rehearsal.test')`);
  sql(`update profiles set lang = 'es' where email = 'field2@rehearsal.test'`);
  if (!saved.pin) sql(`insert into job_sites (company_id, project_ref, lat, lng, source) values ('${CO_ID}', '${PROJ}', 37.937494, -107.812285, 'manual')`);
  // the crew on the clock today (Fiona 7:00–15:30, Frank 7:30–15:00) and Frank on another job yesterday with no log
  const at = (d, t) => `(${lit(d + " " + t)}::timestamp at time zone '${TZ}')`;
  sql(`insert into time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, notes) values
    ('${CO_ID}', '${field}', '${PROJ}', 'Granite Ridge', ${at(TODAY, "07:00")}, ${at(TODAY, "15:30")}, 30, '${TAG} joists north side'),
    ('${CO_ID}', '${field2}', '${PROJ}', 'Granite Ridge', ${at(TODAY, "07:30")}, ${at(TODAY, "15:00")}, 30, '${TAG}'),
    ('${CO_ID}', '${field2}', '${OTHER}', 'Fox Farm', ${at(YDAY, "08:00")}, ${at(YDAY, "12:00")}, 0, '${TAG}')`);
  // what the weather job would have stored (rounded pin; no network here)
  sql(`insert into daily_log_weather (company_id, project_ref, day, status, summary) values ('${CO_ID}', '${PROJ}', '${TODAY}', 'ok',
       '{"cond":"Light snow","hi":31,"lo":18,"precip":0.4,"wind":12,"station":"KTEX","stationName":"Telluride Regional"}')`);
  portal.client = makePortal("client@rehearsal.test", "Carla Client", null, "client", ["overview", "updates"]);
  portal.sam = makePortal("sub@rehearsal.test", "Sam Sub", "Sam's Electric", "sub", ["overview"]);
  // today's calendar inspection with the Inspections tab's details (0046): the log lists it; its result goes back to the
  // calendar status and the details stay
  H.seed("events", "dlreh_insp", { type: "inspection", title: "Rehearsal DL Plumbing Inspection", date: TODAY, status: "scheduled", stage: "scheduled",
    inspType: "Rough Plumbing", permitNo: "B-DL-7", agency: "Example County", window: "8 am – noon", inspector: { name: "Rehearsal Inspector", phone: "", email: "" },
    steps: [{ kind: "schedule", date: TODAY, by: "Rehearsal" }] });

  const b = await H.chromium.launch();
  const all = [];
  const login = async (who, opts) => { const p = await H.login(b, who, opts); all.push(p); p.on("dialog", (d) => d.accept()); return p; };

  // ================= 1. the foreman, on a phone =================
  const f = await login("field", PHONE);
  await openLog(f);
  const t0 = Date.now(); let taps = 0;
  const ft = await text(f, "#v-dailylog");
  check("Foreman: Daily Log is in the menu and opens today's log", (await f.locator('.side-btn[data-tab="dailylog"]:not(.ub-dl-off)').count()) === 1 && /Daily Log/.test(ft), ft.slice(0, 160));
  check("Foreman: the crew comes from the clock (Fiona and Frank)", /Fiona Field/.test(ft) && /Frank Field/.test(ft), ft.slice(0, 300));
  check("Foreman: the weather is filled in (Light snow, station)", /Light snow/.test(ft) && /Telluride Regional/.test(ft), ft.slice(0, 300));
  check("Foreman: the crew's clock note starts the work text", (await f.locator("#v-dailylog textarea").first().inputValue()).includes("joists north side"));
  const fApi = await apiGet(f, `/api/hub/dailylog?project=${PROJ}&date=${TODAY}`);
  const fCrew = (fApi.json && fApi.json.data && fApi.json.data.crew) || [];
  // plan: field sees crew names and the crew total, never each person's hours (same rule as draws, DATA-MAP 8t)
  check("Foreman: names and the crew total only, no one's own hours", fCrew.length === 2 && fCrew.every((c) => c.minutes == null) && fApi.json.data.crewTotal === 900, JSON.stringify(fCrew).slice(0, 200) + " total " + (fApi.json && fApi.json.data && fApi.json.data.crewTotal));
  // the 60-second flow: work text, one inspection, one sub, a delay that could cost, send
  await f.locator("#v-dailylog textarea").first().fill(WORK); taps++;
  await f.getByRole("button", { name: "+ Inspection" }).click(); taps++;
  await f.locator('#v-dailylog input[placeholder^="What"]').last().fill("Framing inspection"); taps++;
  await f.locator("#v-dailylog .ub-dl-row", { has: f.locator('input[placeholder^="What"]') }).last().locator("select").selectOption("passed"); taps++;
  await f.getByRole("button", { name: "+ Another sub" }).click(); taps++;
  await f.locator('#v-dailylog input[placeholder="Sub company"]').last().fill("Sam's Electric"); taps++;
  await f.locator('#v-dailylog input[type="number"]').last().fill("2"); taps++;
  await f.getByText("Any delays or problems today?").click(); taps++;
  await f.locator("#v-dailylog select:has(option[value='weather'])").selectOption("inspection"); taps++;
  await f.getByText("This could cost us time or money").click(); taps++;
  // (not one of the 60-second taps: the extra calendar inspection this suite added)
  await f.locator("#v-dailylog .ub-dl-row", { hasText: "Rehearsal DL Plumbing" }).locator("select").selectOption("failed").catch(() => {});
  // signal drops: Save keeps it on the phone with a "Not sent yet" banner
  await f.context().setOffline(true);
  await f.locator("#ub-dl-sendbar").getByRole("button", { name: "Save draft" }).click(); await sleep(800);
  const offline = await text(f, "#v-dailylog");
  const kept = await f.evaluate((k) => localStorage.getItem(k), `ubh-dl:${PROJ}:${TODAY}`);
  check("No signal: the log is kept on the phone with a 'Not sent yet' banner", /Not sent yet/.test(offline) && !!kept && kept.includes("Framing inspection") && !logRow(), offline.slice(0, 200));
  await shot(f, "01-foreman-phone-not-sent", true);
  // speed step 2 (owner OK 2026-12-11): back online, the log kept on the phone is saved on its own (a draft: only the
  // Send button submits it), and the phone's copy goes
  await f.context().setOffline(false);
  const auto = await waitFor(() => { const r = logRow(); return r && r.work_text === WORK ? r : null; }, 15000);
  check("Back online: the log kept on the phone is saved on its own, as a draft (not sent)", !!auto && auto.state === "draft"
    && !(await f.evaluate((k) => localStorage.getItem(k), `ubh-dl:${PROJ}:${TODAY}`)), JSON.stringify(auto || logRow() || {}).slice(0, 200));
  await f.reload(); await hubReady(f); await openLog(f);
  check("…still there after a reload (a draft, not sent)", (await f.locator("#v-dailylog textarea").first().inputValue()) === WORK && !/Sent by/.test(await text(f, "#v-dailylog")));
  // in view at the top of the form already, above the phone's bottom menu (nothing covers the Send button)
  const sendBar = await f.evaluate(() => { const s = document.getElementById("ub-dl-sendbar"); if (!s) return null; const r = s.getBoundingClientRect(), btn = s.querySelector("button.btn-primary"), q = btn && btn.getBoundingClientRect();
    const hit = q && document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, pos: getComputedStyle(s).position, onTop: !!hit && (hit === btn || btn.contains(hit)) }; });
  check("Phone: the Send button stays on screen above the bottom menu", !!sendBar && sendBar.pos === "sticky" && sendBar.bottom <= sendBar.h - 70 && sendBar.onTop, JSON.stringify(sendBar));
  const box = await darkBox(f, "#v-dailylog .ub-dl-box");
  check("Phone: the sections are 95%+ dark boxes", isDark(box), JSON.stringify(box));
  check("Phone: no sideways scrolling", await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot(f, "02-foreman-phone-form", true);
  await f.locator("#ub-dl-sendbar button.btn-primary").click(); taps++;
  const sentRow = await waitFor(() => { const r = logRow(); return r && r.state === "submitted" && r; }, 10000);
  const secs = (Date.now() - t0) / 1000;
  check(`Foreman sends the log in under a minute (${taps} taps, ${secs.toFixed(0)} s)`, !!sentRow && secs < 60 && taps <= 14, secs);
  check("…saved as sent with the work, inspection, sub and the delay", !!sentRow && sentRow.work_text === WORK && JSON.stringify(sentRow.events).includes("Framing inspection") && JSON.stringify(sentRow.subs).includes("Sam's Electric") && sentRow.issue && sentRow.issue.costs === true, JSON.stringify(sentRow || {}).slice(0, 300));
  const ie = await waitFor(() => { const x = H.row(`projects/${PROJ}/events/dlreh_insp`); return x && x.status === "failed" ? x : null; }, 8000);
  check("Inspections (0046): the log's result reaches the calendar inspection and its details stay", !!ie && ie.permitNo === "B-DL-7" && ie.window === "8 am – noon"
    && ie.inspector && ie.inspector.name === "Rehearsal Inspector" && (ie.steps || []).length === 1, JSON.stringify(ie || H.row(`projects/${PROJ}/events/dlreh_insp`) || {}).slice(0, 200));
  check("…and the copy on the phone is cleared", !(await f.evaluate((k) => localStorage.getItem(k), `ubh-dl:${PROJ}:${TODAY}`)));
  await waitFor(async () => /Sent by/.test(await text(f, "#v-dailylog")), 8000); await shot(f, "03-foreman-phone-sent", true);
  // EAS Framing is our own crew (on payroll), never a sub
  const eas = await apiPost(f, { op: "save", project: PROJ, date: YDAY, version: 0, data: { work: "x", subs: [{ name: "EAS Framing", count: 3 }] } });
  check("EAS Framing as a sub is refused (our own crew)", eas.status === 400 && /EAS/.test(eas.body) && !logRow(YDAY), eas.body);
  // sign-out clears whatever is left on the phone
  await f.evaluate((k) => localStorage.setItem(k, '{"v":0,"f":{"work":"left"}}'), `ubh-dl:${PROJ}:${YDAY}`);
  await f.goto(H.BASE + "/login"); await sleep(1200);
  check("Signing out clears unsent logs from the phone", !(await f.evaluate(() => Object.keys(localStorage).some((k) => k.indexOf("ubh-dl:") === 0))));

  // Spanish (Frank's phone is in Spanish)
  const fs2 = await login("field2", PHONE);
  await openLog(fs2);
  const es = await text(fs2, "#v-dailylog");
  check("Spanish phone: the log is in Spanish with no raw word keys", /Reporte diario/.test(es) && /Mandar a la oficina|Firmado|Enviado|Mandado/i.test(es) && !/hub\.dl\./.test(es), es.slice(0, 200));
  await shot(fs2, "04-field-phone-spanish", true);

  // ================= 2. the office, on a desktop =================
  const of = await login("office", DESK);
  await openLog(of);
  const ot = await text(of, "#v-dailylog");
  check("Office: sees the sent log with everyone's hours", /Fiona Field/.test(ot) && /8 h/.test(ot) && /7 h/.test(ot), ot.slice(0, 300));
  await shot(of, "05-office-desktop-sent", true);
  await of.locator("#ub-dl-sendbar").getByRole("button", { name: "Sign off" }).click();
  const signed = await waitFor(() => { const r = logRow(); return r && r.state === "signed_off" && r; }, 10000);
  check("Office signs it off: locked", !!signed && !!signed.signed_by);
  check("…the crew's hours are kept with it (snapshot)", Number(sql(`select coalesce(sum(minutes), 0) from daily_log_crew where company_id = '${CO_ID}' and log_id = '${signed && signed.id}'`)) === 900);
  await waitFor(async () => (await of.getByRole("button", { name: "Start change-order record" }).count()) > 0, 8000);
  check("A 'could cost' delay offers the change-order record", (await of.getByRole("button", { name: "Start change-order record" }).count()) === 1);
  await of.getByRole("button", { name: "Start change-order record" }).click();
  const co = await waitFor(() => { const r = logRow(); return r && r.co_ref; }, 10000);
  const coDoc = co && H.row(`projects/${PROJ}/changeOrders/${co}`);
  check("…starts it as Identified, with the date found and a link back to the log", !!coDoc && coDoc.status === "identified" && coDoc.identified === TODAY && /^Daily log/.test(coDoc.source || ""), JSON.stringify(coDoc || {}).slice(0, 200));
  const locked = await apiPost(of, { op: "save", project: PROJ, date: TODAY, version: signed ? signed.version + 1 : 1, data: { work: "changed later" } });
  check("Signed-off log can't be edited, even by the office", locked.status >= 400 && logRow().work_text === WORK, locked.body);
  const fl = await login("field", PHONE);
  const fLocked = await apiPost(fl, { op: "save", project: PROJ, date: TODAY, version: logRow().version, data: { work: "foreman edit" } });
  check("…or by the foreman", fLocked.status >= 400 && logRow().work_text === WORK, fLocked.body);
  await openLog(of);
  const noteBox = of.locator(".ub-dl-box", { has: of.getByRole("button", { name: "Add note" }) });
  await noteBox.locator("textarea").fill("Inspector came back at 3 pm and signed the card.");
  await noteBox.getByRole("button", { name: "Add note" }).click();
  check("Office adds a note after sign-off (kept beside the log)", await waitFor(() => Number(sql(`select count(*) from daily_log_notes where company_id = '${CO_ID}'`)) === 1));
  await waitFor(async () => (await of.locator("#v-dailylog .ub-dl-note").count()) > 0, 8000); await sleep(400); await shot(of, "06-office-desktop-signed", true);
  // every day + PDF
  await of.locator(".ub-dl-seg button", { hasText: "All days" }).click(); await sleep(1500);
  const lt = await text(of, "#v-dailylog");
  check("All days: today's log is listed as signed off", /Signed off/i.test(lt), lt.slice(0, 300));
  const [dl] = await Promise.all([of.waitForEvent("download", { timeout: 20000 }).catch(() => null), of.getByRole("button", { name: "Download PDF" }).click()]);
  const pdf = dl ? fs.readFileSync(await dl.path()) : Buffer.alloc(0);
  if (dl) fs.copyFileSync(await dl.path(), SH + "07-daily-logs.pdf");
  check("Download PDF: a real PDF of the days", pdf.slice(0, 5).toString() === "%PDF-" && pdf.length > 1500, dl ? dl.suggestedFilename() + " " + pdf.length : "no download");
  await shot(of, "08-office-all-days", true);

  // ================= 3. the owner: every job, client updates =================
  const o = await login("owner", DESK);
  // one menu (owner 2026-12-11): every job is the Daily Log tab's "All Jobs" view; the old /daily-logs address opens it
  await o.goto(H.BASE + `/daily-logs?from=${YDAY}&to=${TODAY}`); await o.waitForSelector("#v-dailylog .ub-dl-li[data-job]", { timeout: 20000 }).catch(() => {}); await sleep(1500);
  const all1 = await text(o, "#v-dailylog");
  check("Daily Log › All Jobs (from /daily-logs): every job, today's log signed off", /\/hub#dailylog$/.test(o.url()) && /Granite Ridge/i.test(all1) && /Signed off/.test(all1), o.url() + " " + all1.slice(0, 300));
  check("…and the job with crew on the clock but no log shows Missing", /Fox Farm/i.test(all1) && /Missing/.test(all1), all1.slice(0, 300));
  check("…it is in the menu (Daily Log, with All Jobs for managers)", (await o.locator('nav.side .side-btn[data-tab="dailylog"]').count()) > 0 && (await o.locator('#v-dailylog [data-dl-all][aria-pressed="true"]').count()) === 1);
  await shot(o, "09-owner-all-jobs", true);
  const op = await login("owner", PHONE);
  await op.goto(H.BASE + `/daily-logs?from=${YDAY}&to=${TODAY}`); await op.waitForSelector("#v-dailylog .ub-dl-li[data-job]", { timeout: 20000 }).catch(() => {}); await sleep(1500);
  check("All Jobs fits a phone", (await op.locator("#v-dailylog .ub-dl-li[data-job]").count()) > 0 && await op.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot(op, "10-owner-all-jobs-phone", true);
  await o.goto("about:blank");   // the next step opens /hub#dailylog afresh (a hash-only change doesn't reload)
  // the assistant drafts the client update; it stays "AI draft" until the owner publishes it
  await openLog(o);
  await o.locator(".ub-dl-seg button", { hasText: "Client updates" }).click(); await sleep(1000);
  await o.getByRole("button", { name: "Write a client update" }).click(); await sleep(500);
  await o.getByRole("button", { name: "Draft it for me" }).click();
  const drafted = await waitFor(async () => (await o.locator('#v-dailylog input[aria-label="Title (the client sees this)"]').inputValue().catch(() => "")) || "", 30000);
  const draftBody = await o.locator("#v-dailylog textarea").first().inputValue().catch(() => "");
  check("Draft it for me: the assistant writes a title and text from the signed-off log", /rehearsal/.test(drafted) && draftBody.includes("second-floor joists"), drafted + " | " + draftBody.slice(0, 120));
  check("…marked 'AI draft'", (await o.locator("#v-dailylog .ub-dl-chip.ai").count()) >= 1);
  const asked = fs.readFileSync((process.env.REHEARSAL_DIR || H.DIR) + "/fake-claude.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((j) => /^You write short progress updates/.test((j.system && j.system[0] && j.system[0].text) || "")).pop();
  const askedText = JSON.stringify(asked || {});
  check("…what reached the model: the work and inspection only, no names, hours or delay notes", !!asked && askedText.includes("second-floor joists") && askedText.includes("Framing inspection") && !/Fiona|Frank|900|\b8 h\b|minutes|could cost/i.test(askedText) && (asked.tools || []).length === 0, askedText.slice(0, 300));
  await shot(o, "11-owner-ai-draft", true);
  await o.locator("#v-dailylog").getByRole("button", { name: "Save draft" }).click();
  const up1 = await waitFor(() => sql(`select id || '|' || ai_draft || '|' || state from client_updates where company_id = '${CO_ID}' order by created_at desc limit 1`), 8000);
  check("Saved as a draft, still marked AI draft", /\|true\|draft$/.test(up1 || ""), up1);
  await waitFor(async () => (await o.getByRole("button", { name: "Publish to the client" }).count()) > 0, 8000);
  await o.getByRole("button", { name: "Publish to the client" }).first().click();
  check("Owner publishes it (no longer an AI draft)", await waitFor(() => sql(`select state || '|' || ai_draft from client_updates where id = '${up1.split("|")[0]}'`) === "published|false"));
  // a second update with a site photo, then a third that gets withdrawn (by the API, the same calls the page makes)
  const mkUp = async (title, from, to, photos) => {
    const r = await apiPost(o, { op: "usave", project: PROJ, id: null, version: 0, data: { title, body: title + " body.", from, to, photos, ai: false } });
    const id = sql(`select id from client_updates where company_id = '${CO_ID}' and title = ${lit(title)}`);
    const v = Number(sql(`select version from client_updates where id = '${id}'`));
    const pr = await apiPost(o, { op: "upublish", project: PROJ, id, version: v });
    return { id, ok: r.status === 200 && pr.status === 200, body: r.body + " " + pr.body };
  };
  const up2 = await mkUp("Walls up on the north side", "2026-12-01", "2026-12-07", [PHOTO]);
  const up3 = await mkUp("Old note to withdraw", "2026-12-01", "2026-12-02", []);
  check("Updates with a site photo publish", up2.ok && up3.ok, up2.body + up3.body);
  const draftOnly = await apiPost(o, { op: "usave", project: PROJ, id: null, version: 0, data: { title: "Unpublished draft DLDRAFT", body: "not yet", from: TODAY, to: TODAY, photos: [], ai: true } });
  check("…and a draft that is never published", draftOnly.status === 200);
  const wd = await apiPost(o, { op: "uwithdraw", project: PROJ, id: up3.id });
  check("Withdraw takes an update back (the record stays)", wd.status === 200 && sql(`select state from client_updates where id = '${up3.id}'`) === "withdrawn");
  const delPub = await apiPost(o, { op: "udelete", project: PROJ, id: up2.id });
  check("A published update can't be deleted", delPub.status >= 400 && sql(`select state from client_updates where id = '${up2.id}'`) === "published", delPub.body);
  // Portals page: the Updates screen
  await o.goto(H.BASE + "/portals"); await sleep(1500);
  check("Portals page offers the client the Journal screen (their updates show there)", /Journal/.test(await text(o, "main")));
  await shot(o, "12-owner-portals", true);
  // field: can't write or publish client updates
  const fw = await apiPost(fl, { op: "usave", project: PROJ, id: null, version: 0, data: { title: "field", body: "x", from: TODAY, to: TODAY, photos: [] } });
  const fp = await apiPost(fl, { op: "upublish", project: PROJ, id: sql(`select id from client_updates where title = 'Unpublished draft DLDRAFT'`), version: 1 });
  check("Field can't write or publish client updates", fw.status >= 400 && fp.status >= 400, fw.status + " " + fp.status);
  const fd = await apiPost(fl, { op: "udraft", project: PROJ, from: TODAY, to: TODAY });
  check("Field can't ask the assistant for a client update", fd.status >= 400, fd.body);

  // ================= 4. the client =================
  const c = await login("client", DESK);
  await go(c, H.BASE + "/hub#updates"); await hubReady(c);
  await c.evaluate(() => { const x = document.querySelector('.side-btn[data-tab="updates"]'); if (x) x.click(); });
  await waitFor(async () => (await c.locator("#v-updates .ub-up-card").count()) > 0, 10000);
  const ct = await text(c, "#v-updates");
  check("Client: Updates shows the published updates", /This week on site \(rehearsal\)/.test(ct) && /Walls up on the north side/.test(ct), ct.slice(0, 300));
  check("…not the draft or the withdrawn one", !/DLDRAFT|Old note to withdraw/.test(ct));
  check("…and no names, hours, 'AI draft' or internal notes", !/Olivia|Oscar|Fiona|Frank|AI draft|could cost|Inspector came back|\b8 h\b/.test(ct), ct.slice(0, 300));
  const ca = await apiGet(c, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`);
  const rows = (ca.json && ca.json.rows) || [];
  check("Client API: only title, text, days, photos and date (no who, state or version)", ca.status === 200 && rows.length === 2 && rows.every((r) => !("writtenBy" in r) && !("publishedBy" in r) && !("state" in r) && !("version" in r) && !("ai" in r)), ca.body);
  check("Client can open the update's photo", (await H.blob(c, PHOTO)) === 302);
  const cl = await apiGet(c, `/api/hub/dailylog?project=${PROJ}&date=${TODAY}`);
  check("Client can't read the daily log itself", cl.status >= 400 || !(cl.json && cl.json.data), cl.body);
  check("Client has no Daily Log tab", (await c.locator('.side-btn[data-tab="dailylog"]').count()) === 0);
  await shot(c, "13-client-updates-desktop", true);
  const cp = await login("client", PHONE);
  await go(cp, H.BASE + "/hub#updates"); await hubReady(cp);
  await cp.evaluate(() => { const x = document.querySelector('.side-btn[data-tab="updates"]'); if (x) x.click(); });
  await waitFor(async () => (await cp.locator("#v-updates .ub-up-card").count()) > 0, 10000);
  const cbox = await darkBox(cp, "#v-updates .ub-up-card");
  check("Client phone: each update is a 95%+ dark card that fits the screen", isDark(cbox) && await cp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), JSON.stringify(cbox));
  await shot(cp, "14-client-updates-phone", true);

  // ================= 5. a sub, another company, server-only functions =================
  const s = await login("sub", DESK);
  const sa = await apiGet(s, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`);
  check("Sub: no client updates", sa.status !== 200 || ((sa.json && sa.json.rows) || []).length === 0, sa.body);
  check("Sub: can't open the update's photo", (await H.blob(s, PHOTO)) === 404);
  const sl = await apiGet(s, `/api/hub/dailylog?project=${PROJ}&date=${TODAY}`);
  check("Sub: can't read the daily log", sl.status >= 400 || !(sl.json && sl.json.data), sl.body);
  const ownTok = await token("owner");
  const subScreen = await rpc(ownTok, "portal_save_screens", { p_portal: portal.sam, p_screens: [{ screen: "overview", fields: [] }, { screen: "updates" }] });
  check("The Updates screen can't be switched on for a sub's portal", !subScreen.ok && !sql(`select 1 from portal_screens where portal_id = '${portal.sam}' and screen = 'updates'`), subScreen.msg);
  const x = await login("outsider", DESK);
  const xl = await apiGet(x, `/api/hub/dailylog?project=${PROJ}&date=${TODAY}`), xu = await apiGet(x, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`);
  check("Other company: no log and no updates", (xl.status >= 400 || !(xl.json && xl.json.data)) && (xu.status !== 200 || ((xu.json && xu.json.rows) || []).length === 0), xl.body + " | " + xu.body);
  const xTok = await token("outsider");
  const xr = await rpc(xTok, "daily_log_get", { p_company: CO_ID, p_ref: PROJ, p_date: TODAY });
  check("Other company: the database refuses the log", !xr.ok, xr.msg);
  const w1 = await rpc(ownTok, "daily_log_weather_todo", { p_day: TODAY }), w2 = await rpc(ownTok, "push_claim_daily_log", {});
  check("The weather job and the 4:30 reminder refuse signed-in people (server only)", !w1.ok && !w2.ok, w1.msg + " | " + w2.msg);
  if (SECRET) {
    // what the job is handed for today's crew (with the stored weather out of the way for a moment)
    const keep = sql(`select summary::text from daily_log_weather where company_id = '${CO_ID}' and project_ref = '${PROJ}' and day = '${TODAY}'`);
    sql(`delete from daily_log_weather where company_id = '${CO_ID}' and project_ref = '${PROJ}' and day = '${TODAY}'`);
    const svc = await fetch(`${API_URL}/rest/v1/rpc/daily_log_weather_todo`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ p_day: TODAY }) });
    const todo = await svc.json().catch(() => null);
    if (keep) sql(`insert into daily_log_weather (company_id, project_ref, day, status, summary) values ('${CO_ID}', '${PROJ}', '${TODAY}', 'ok', ${lit(keep)}::jsonb)`);
    const mine = (Array.isArray(todo) ? todo : []).find((t) => t.project_ref === PROJ);
    check("Weather job: the pin it gets is rounded to 2 decimals", !!mine && Math.abs(Number(mine.lat) - 37.94) < 1e-9 && Math.abs(Number(mine.lng) + 107.81) < 1e-9, JSON.stringify(todo).slice(0, 200));
  }

  check("No page errors", !all.some((p) => p.errs.length), all.map((p) => p.who + ": " + p.errs.join(" | ")).filter((t) => !/: $/.test(t)).join(" ; ").slice(0, 400));
  await b.close();
  cleanup(); cleaned = true;
  done();
})().catch((e) => { console.error(e); process.exit(1); });
