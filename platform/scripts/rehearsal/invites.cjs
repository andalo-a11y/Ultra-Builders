// Rehearsal: calendar event invites (owner 2026-12-17, docs/plans/event-invites.md, src/hub/invites.ts, migration 0057,
// supabase/functions/event-notices). The Add event form's "Invite people" picker: one dropdown of our team and the
// Subcontractors page, chips like an iMessage group (pick, the list opens again for the next one, ✕ and Backspace take
// one off), saved on the event as names and ids only. The database queues "you've been added" and the reminders; the
// real function code (assistant-host.mjs event-notices) sends them to a fake mail server on this machine, never to Resend.
// Checks: who goes on the email, what is in it (no notes, no other people, no Hub link for subs, a calendar file),
// nothing is sent twice, a date change tells only the people already told, an opted-out sub gets nothing, field staff
// can invite too, a sub and another company can't read the people list, and the picker fits a phone. Made-up data only.
require("./media-guard.cjs");
const http = require("node:http");
const { spawn } = require("node:child_process");
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, lit, sleep, days, row, waitFor, openTab, login } = H;
const { check, done } = H.suite("invites");
const N = "Rehearsal invite ";
const EV = (id) => `projects/${PROJ}/events/${id}`;
const SUB = "rh_inv_sub", SUB_OFF = "rh_inv_off", NOTE = "PRIVATE-NOTE-7731";
const idOf = (t) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/events' and lower(data->>'title') = lower(${lit(t)}) limit 1`);   // the calendar capitalises titles
//`);
const notices = (id, extra = "true") => JSON.parse(sql(`select coalesce(json_agg(json_build_object('kind', kind, 'who', recipient_kind, 'ref', recipient_ref, 'status', status, 'error', error) order by id), '[]') from event_notices where company_id = '${CO_ID}' and event_path = ${lit(EV(id))} and (${extra})`) || "[]");
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);

// ---- a fake mail server (stands in for Resend) and the real function code ----
const mail = [];
const FAKE = Number(process.env.REHEARSAL_SITE_PORT || 4000) + 1700, FNP = FAKE + 1;
const fake = http.createServer((q, s) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
  try { mail.push({ auth: q.headers.authorization, idem: q.headers["idempotency-key"], body: JSON.parse(b) }); } catch (e) { mail.push({ bad: b }); }
  s.writeHead(200, { "content-type": "application/json" }); s.end(JSON.stringify({ id: "fake-" + mail.length })); }); });
let fn = null;
async function startFn() {
  await new Promise((r) => fake.listen(FAKE, "127.0.0.1", r));
  fn = spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", __dirname + "/assistant-host.mjs", String(FNP), "event-notices"], {
    env: { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.REHEARSAL_SECRET,
      RESEND_API_KEY: "rehearsal-fake", RESEND_API_URL: `http://127.0.0.1:${FAKE}/emails`, SITE_URL: "https://hub.example.test" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; fn.stdout.on("data", (d) => (log += d)); fn.stderr.on("data", (d) => (log += d)); fn.log = () => log;
  return waitFor(() => /function on/.test(log), 15000);
}
const runFn = async () => { const r = await fetch(`http://127.0.0.1:${FNP}/`, { method: "POST" }); return r.json().catch(() => ({ status: r.status })); };
const due = (id) => sql(`update event_notices set send_at = now() - interval '1 second' where event_path = ${lit(EV(id))} and status = 'queued' and kind in ('added', 'changed', 'cancelled', 'removed')`);

async function openPicker(p) {
  await p.locator("[data-cal-add]").first().click(); await sleep(400);
  return p.locator("#ev-inv [data-inv-q]");
}
async function pickName(p, text) {
  const q = p.locator("#ev-inv [data-inv-q]"); await q.click(); await q.fill(text); await sleep(250);
  const o = p.locator("#ev-inv [data-inv-opt]").first();
  if (!(await o.count())) return false; await o.click(); await sleep(200); return true;
}
const chips = (p) => p.locator("#ev-inv [data-inv-chip]").evaluateAll((a) => a.map((c) => c.getAttribute("data-inv-chip")));

(async () => {
  H.wipe("events", `data->>'title' ilike '${N}%'`);
  sql(`delete from event_notices where company_id = '${CO_ID}'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('subs/${SUB}', 'subs/${SUB_OFF}')`);
  for (const [id, name, mailTo, off] of [[SUB, "Rehearsal Pipe & Drain", "pipe@sub.example.test", false], [SUB_OFF, "Rehearsal Quiet Masonry", "quiet@sub.example.test", true]])
    sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', 'subs/${id}', 'subs', '${id}', ${lit(JSON.stringify({ name, group: "sub", emails: [{ address: mailTo }], ...(off ? { noEventEmails: true } : {}) }))}::jsonb, false, 0)`);
  const FIONA = uid("field"), OSCAR = uid("office");
  check("Fake mail server and the event-notices function start", await startFn(), fn && fn.log().slice(0, 200));

  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "calendar");

  // ---- the picker ----
  await openPicker(o);
  check("The Add event form has an Invite people box", (await o.locator("#ev-inv [data-inv-q]").count()) === 1);
  await o.locator("#ev-inv [data-inv-q]").click(); await sleep(600);
  const groups = await o.locator("#ev-inv .inv-h").allTextContents();   // shown in capitals by CSS
  check("Tapping it opens one list: Our team and Subcontractors", groups.includes("Our team") && groups.includes("Subcontractors"), groups.join(","));
  check("…our team includes Fiona Field and Oscar Office", (await o.locator(`#ev-inv [data-inv-opt="staff:${FIONA}"]`).count()) === 1 && (await o.locator(`#ev-inv [data-inv-opt="staff:${OSCAR}"]`).count()) === 1);
  check("…and the subs from the Subcontractors page", (await o.locator(`#ev-inv [data-inv-opt="sub:${SUB}"]`).count()) === 1);
  const listText = await o.locator("#ev-inv .inv-list").innerText();
  check("No email address is shown in the list", !/@/.test(listText), listText.slice(0, 160));
  await pickName(o, "fiona");
  check("Picking a person makes a chip and the list opens again for the next one", J(await chips(o)) === J([`staff:${FIONA}`]) && !(await o.locator("#ev-inv .inv-list").evaluate((e) => e.hidden)));
  check("…a person already picked isn't offered twice", (await o.locator(`#ev-inv [data-inv-opt="staff:${FIONA}"]`).count()) === 0);
  await pickName(o, "pipe");
  await o.locator("#ev-inv [data-inv-q]").fill("oscar"); await sleep(200); await o.keyboard.press("Enter"); await sleep(200);
  check("Typing filters; Enter adds the first match", J(await chips(o)) === J([`staff:${FIONA}`, `sub:${SUB}`, `staff:${OSCAR}`]));
  await o.keyboard.press("Backspace"); await sleep(200);
  check("Backspace in the empty box takes the last person off", J(await chips(o)) === J([`staff:${FIONA}`, `sub:${SUB}`]));
  await pickName(o, "quiet");
  await o.locator(`#ev-inv [data-inv-chip="sub:${SUB_OFF}"] button`).click(); await sleep(200);
  check("✕ on a chip takes that person off", J(await chips(o)) === J([`staff:${FIONA}`, `sub:${SUB}`]));
  await pickName(o, "quiet");   // back on: they opted out of event emails, so nothing is sent to them

  await o.fill("#ev-title", N + "walkthrough"); await o.fill("#ev-date", days(6)); await o.fill("#ev-time", "10:00");
  await o.fill("#ev-loc", "Front gate"); await o.fill("#ev-notes", NOTE);
  await o.locator("#ev-save").click(); await sleep(900);
  const id = await waitFor(() => idOf(N + "walkthrough"));
  const ev = id && row(EV(id));
  check("Saved on the event: names and ids only", !!ev && J((ev.attendees || []).map((a) => a.kind + ":" + a.ref)) === J([`staff:${FIONA}`, `sub:${SUB}`, `sub:${SUB_OFF}`]) && !/@/.test(J(ev.attendees)), J((ev || {}).attendees).slice(0, 200));

  // ---- the queue ----
  const q1 = await waitFor(() => { const n = notices(id); return n.length ? n : null; });
  const kinds = (ref) => (q1 || []).filter((n) => n.ref === ref).map((n) => n.kind).sort().join(",");
  check("Queued for each person: added, the day before at 5 pm, and 1 hour before (a timed event)", kinds(FIONA) === "added,day_before,hour_before" && kinds(SUB) === "added,day_before,hour_before", J(q1).slice(0, 300));
  check("Nothing is sent straight away (added waits a minute)", (await runFn()).due === 0 && mail.length === 0);

  // ---- sending ----
  due(id);
  const r1 = await runFn();
  check("The function sends the due emails", r1.sent === 2 && mail.length === 2, J(r1) + " " + (fn && fn.log().slice(-200)));
  const to = (a) => mail.find((m) => m.body && J(m.body.to).includes(a));
  const mf = to("field@rehearsal.test"), ms = to("pipe@sub.example.test");
  check("Fiona and the sub each get one", !!mf && !!ms, mail.map((m) => J(m.body && m.body.to)).join(" "));
  check("…from Ultra Builders, replies to admin@", mail.every((m) => /^Ultra Builders <admin@mail\.ultrabuildersllc\.com>$/.test(m.body.from) && /admin@ultrabuildersllc\.com/.test(J(m.body.reply_to))), mail[0] && J({ f: mail[0].body.from, r: mail[0].body.reply_to }));
  check("…the subject names the event", mail.every((m) => /walkthrough/i.test(m.body.subject)), mail.map((m) => m.body.subject).join(" | "));
  check("…with an Add to calendar file", mail.every((m) => (m.body.attachments || []).some((a) => /\.ics$/.test(a.filename))));
  const all = J(mail);
  check("The event notes are never in an email", !all.includes(NOTE));
  check("…nor the other people on the event", !J(ms.body).includes("Fiona") && !J(mf.body).includes("pipe@sub"));
  check("Staff get a link to the Hub calendar; the sub doesn't", J(mf.body.html).includes("hub.example.test") && !J(ms.body).includes("hub.example.test"));
  check("The opted-out sub gets nothing (skipped)", !to("quiet@sub.example.test") && notices(id, `recipient_ref = '${SUB_OFF}'`).some((n) => n.status === "skipped"));
  check("Each email has its own key: the notice and a fingerprint of the email (R7-05)", mail.every((m) => /^event-notice-\d+-[0-9a-f]{32}$/.test(m.idem || "")) && new Set(mail.map((m) => m.idem)).size === mail.length, mail.map((m) => m.idem).join(" "));
  check("A repeat run sends nothing twice", (await runFn()).due === 0 && mail.length === 2);

  // ---- a change tells only the people already told ----
  await o.evaluate((id) => { const b = document.querySelector(`[data-cal-open^="event|${id}|"]`); if (b) b.click(); }, id); await sleep(500);
  await pickName(o, "oscar");   // newly added: gets "added", not "changed"
  await o.fill("#ev-date", days(8)); await o.locator("#ev-save").click(); await sleep(900);
  await waitFor(() => (row(EV(id)) || {}).date === days(8));
  const q2 = notices(id, "kind in ('changed', 'added') and status = 'queued'");
  check("Moving the date queues 'changed' for the people already told, 'added' for the new one", J(q2.map((n) => n.kind + ":" + n.ref).sort()) === J([`added:${OSCAR}`, `changed:${FIONA}`, `changed:${SUB}`].sort()), J(q2));
  due(id); mail.length = 0; await runFn();
  check("…and the change email goes out with the new day", mail.length === 3 && mail.filter((m) => /^Updated: /.test(m.body.subject)).length === 2, mail.map((m) => m.body.subject).join(" | "));

  // ---- field staff can invite too (owner: everyone) ----
  const f = await login(b, "field");
  await openTab(f, "calendar");
  await openPicker(f); await pickName(f, "pipe");
  await f.fill("#ev-title", N + "delivery"); await f.fill("#ev-date", days(4)); await f.locator("#ev-save").click(); await sleep(900);
  const fid = await waitFor(() => idOf(N + "delivery"));
  check("Field staff can invite people too", !!fid && J(((row(EV(fid)) || {}).attendees || []).map((a) => a.ref)) === J([SUB]));

  // ---- who can read the people list ----
  const sp = await login(b, "sub");
  const sr = await sp.request.get(H.BASE + "/api/hub/people");
  check("A sub can't read the people list", sr.status() >= 400 || !/Fiona|Pipe/.test(await sr.text()), sr.status());
  const xp = await login(b, "outsider");
  const xr = await xp.request.get(H.BASE + "/api/hub/people");
  check("Another company can't read ours", xr.status() >= 400 || !/Fiona|Pipe/.test(await xr.text()), xr.status());
  const or = await o.request.get(H.BASE + "/api/hub/people");
  check("The people list holds no email addresses", or.ok() && !/@/.test(await or.text()));

  // ---- phone ----
  const ph = await login(b, "owner", { ...require("playwright").devices["iPhone 13"] });
  await openTab(ph, "calendar");
  await openPicker(ph); await pickName(ph, "fiona"); await pickName(ph, "pipe");
  const fit = await ph.evaluate(() => { const w = document.querySelector("#ev-inv").getBoundingClientRect(), l = document.querySelector("#ev-inv .inv-list").getBoundingClientRect(); return w.right <= innerWidth + 1 && w.left >= -1 && l.right <= innerWidth + 1; });
  check("On a phone the picker and its list fit the screen", fit);

  check("No page errors", ![o, f, ph].some((p) => p.errs.length), [o, f, ph].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  await b.close();
  H.wipe("events", `data->>'title' ilike '${N}%'`);
  sql(`delete from event_notices where company_id = '${CO_ID}'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('subs/${SUB}', 'subs/${SUB_OFF}')`);
  if (fn) fn.kill(); fake.close();
  done();
})().catch((e) => { console.log("FAIL crashed — " + (e && e.stack || e)); try { cleanup(); } catch (x) {} if (fn) fn.kill(); process.exit(1); });
function cleanup() {
  H.wipe("events", `data->>'title' ilike '${N}%'`);
  sql(`delete from event_notices where company_id = '${CO_ID}'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('subs/${SUB}', 'subs/${SUB_OFF}')`);
}
function J(x) { return JSON.stringify(x); }
