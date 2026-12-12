// Rehearsal: speed step 2, the copy on the device and saves with weak signal (owner OK 2026-12-11;
// docs/plans/offline-and-local-copy.md; DATA-MAP §8ao). MADE-UP data only. Playwright's own offline mode
// (context.setOffline) and refused requests stand in for a job site with no signal.
//  - lists show from the device copy when the server can't be reached;
//  - the clock with no signal (0054, owner OK 2026-12-12): a clock-in and a clock-out tapped offline wait on the phone
//    ("Saved on this phone — will send when you have signal", the clock shows the pending state) and land with the
//    tapped time and the "offline" mark; the office review and the person's week show "Recorded offline"; a tap the
//    database refuses (more than 12 hours old) is dropped and the reason is shown;
//  - the Hub speed timer (0054): one report per page load, no names or ids; owner sees /settings/speed, field doesn't;
//  - a daily log kept offline is saved when signal returns;
//  - a punch change made offline lands, in order, through the normal save with its version;
//  - "This changed while you were offline": Keep mine / Take theirs, never a silent overwrite;
//  - a photo taken offline uploads later and the record gets its real id;
//  - a money edit offline is refused with "You're offline: money changes need a connection" (nothing kept);
//  - signing out asks first when changes are waiting, and wipes the device store;
//  - a field user without the money switch has no money fields in IndexedDB;
//  - a guest (portal) gets no store at all.
//   . <work dir>/env.sh && node scripts/rehearsal/offline.cjs
const guard = require("./media-guard.cjs");   // broken pictures / file links fail the suite (offline contexts excepted below)
const H = require("./hub-helpers.cjs");
const { PROJ, WEB_PROJ, CO_ID, sql, lit, sleep, waitFor, hubCall } = H;
const { check, done } = H.suite("offline");
const TZ = "America/Denver", TODAY = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ };
const P = (id) => `projects/${PROJ}/punch/${id}`;
const uid = (email) => sql(`select id from auth.users where email = ${lit(email)}`);
const MONEY_LISTS = /\/(invoices|estimates|draws|changeOrders|jobcost|review)$|^(review|runs|ops)$/;
const PROJECT_FIELD_KEYS = ["name", "address", "team", "contacts", "facts", "status", "createdAt", "updatedAt"];   // hub_view for staff without money (0052)

async function hubReady(p) { await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid && window.__ubOffline, null, { timeout: 20000 }).catch(() => {}); await sleep(1500); }
async function openHub(p, tab) { await p.goto(H.BASE + "/hub#" + tab); await hubReady(p); }
const pending = (p) => p.evaluate(() => (window.__ubOffline ? window.__ubOffline.count() : -1));
const net = (p) => p.evaluate(() => { const e = document.getElementById("ub-net"); return e && !e.hidden ? { state: e.getAttribute("data-state"), text: e.textContent } : null; });
// what IndexedDB "ub-hub" holds (only when it exists: opening it would create it)
const idb = (p) => p.evaluate(async () => {
  const names = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [];
  if (!names.includes("ub-hub")) return null;
  return new Promise((ok) => {
    const r = indexedDB.open("ub-hub");
    r.onsuccess = () => {
      const d = r.result, out = {}, stores = [...d.objectStoreNames]; let left = stores.length;
      if (!left) { d.close(); return ok(out); }
      stores.forEach((n) => {
        const tx = d.transaction(n), s = tx.objectStore(n), keys = s.getAllKeys(), vals = s.getAll();
        tx.oncomplete = () => {
          out[n] = keys.result.map((k, i) => { const v = vals.result[i] || {}; return { key: String(k), p: v.p, m: v.m, path: v.path, op: v.op, data: v.data, want: v.want, file: !!v.file }; });
          if (--left === 0) { d.close(); ok(out); }
        };
      });
    };
    r.onerror = () => ok({ error: true });
  });
});
const kept = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /^ubh-|^ub-msg-outbox$/.test(k)));
const ldb = (path) => H.row(path);

let saved = {};
function cleanup() {
  sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/punch' and doc_id like 'offreh%'`);
  const logs = `(select id from daily_logs where company_id = '${CO_ID}' and project_ref = '${PROJ}' and log_date = '${TODAY}')`;
  sql(`set session_replication_role = replica; delete from daily_log_notes where log_id in ${logs}; delete from daily_log_crew where log_id in ${logs};
       delete from daily_logs where company_id = '${CO_ID}' and project_ref = '${PROJ}' and log_date = '${TODAY}';`);
  sql(`delete from contacts where company_id = '${CO_ID}' and email = 'client@rehearsal.test'`);
  sql(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${WEB_PROJ}'`);
  if (saved.field && !saved.assigned) sql(`delete from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${saved.field}'`);
  if (saved.field) sql(`delete from time_entry_changes where entry_user = '${saved.field}' and entry_id in (select id from time_entries where user_id = '${saved.field}' and (in_flag = 'offline' or out_flag = 'offline'));
       delete from time_entries where user_id = '${saved.field}' and (in_flag = 'offline' or out_flag = 'offline')`);
  if (saved.field && saved.consentAdded) sql(`delete from time_consents where company_id = '${CO_ID}' and user_id = '${saved.field}'`);
  if (saved.field) sql(`update company_members set foreman = ${saved.foreman === "t"}, money = ${saved.money === "t"} where company_id = '${CO_ID}' and user_id = '${saved.field}'`);
}
async function ensureUser(email, name) {
  let id = sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
  if (!id) {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: { apikey: process.env.REHEARSAL_SECRET, authorization: `Bearer ${process.env.REHEARSAL_SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email, lang) values ('${id}', ${lit(name)}, ${lit(email)}, 'en') on conflict (id) do update set lang = 'en'`);
  return id;
}
// a client portal as the Portals page makes it (0024), on this project, Overview only
function clientPortal(owner, user) {
  const c = sql(`insert into contacts (company_id, name, org, kind, email, created_by) values ('${CO_ID}', 'Carla Client', null, 'client', 'client@rehearsal.test', '${owner}') returning id`).split("\n")[0];
  const po = sql(`insert into portals (company_id, contact_id, created_by, updated_by) values ('${CO_ID}', '${c}', '${owner}', '${owner}') returning id`).split("\n")[0];
  sql(`insert into portal_projects (portal_id, project_id, company_id, added_by) values ('${po}', '${WEB_PROJ}', '${CO_ID}', '${owner}')`);
  sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields, pick) values ('${po}', '${CO_ID}', 'overview', 'all', '{}', '{}')`);
  sql(`insert into portal_users (portal_id, user_id, company_id) values ('${po}', '${user}', '${CO_ID}')`);
  sql(`select private.portal_sync('${po}')`);
}
async function openLog(p) {
  await openHub(p, "dailylog");
  await waitFor(async () => p.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="dailylog"]'); return !!b && !b.classList.contains("ub-dl-off"); }), 10000);
  await p.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="dailylog"]'); if (b) b.click(); });
  await waitFor(async () => (await p.locator("#v-dailylog textarea").count()) > 0, 10000); await sleep(500);
}

(async () => {
  const field = uid("field@rehearsal.test"), owner = uid("owner@rehearsal.test");
  saved = { field, ref: sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`),
    assigned: !!sql(`select 1 from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${field}'`),
    foreman: sql(`select foreman from company_members where company_id = '${CO_ID}' and user_id = '${field}'`),
    money: sql(`select money from company_members where company_id = '${CO_ID}' and user_id = '${field}'`) };
  let finished = false; process.on("exit", () => { if (!finished) try { cleanup(); } catch (e) {} });
  cleanup();
  sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'`);
  sql(`update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
  sql(`insert into project_assignments (project_id, user_id, company_id) values ('${WEB_PROJ}', '${field}', '${CO_ID}') on conflict do nothing`);
  sql(`update company_members set foreman = true, money = false where company_id = '${CO_ID}' and user_id = '${field}'`);
  for (const [id, title] of [["offreh1", "Offline rehearsal: hinge"], ["offreh2", "Offline rehearsal: trim"], ["offreh3", "Offline rehearsal: outlet cover"], ["offreh4", "Offline rehearsal: photo"]])
    H.seed("punch", id, { title, status: "todo", note: "" });
  // the clock (3a): no open shift, the location notice accepted (made-up data)
  sql(`delete from time_entries where company_id = '${CO_ID}' and user_id = '${field}' and clock_out is null`);
  saved.consentAdded = !sql(`select 1 from time_consents where company_id = '${CO_ID}' and user_id = '${field}'`);
  sql(`insert into time_consents (company_id, user_id, notice) values ('${CO_ID}', '${field}', 'Rehearsal notice') on conflict do nothing`);
  const speedBefore = Number(sql(`select count(*) from hub_speed where company_id = '${CO_ID}'`) || 0);
  const b = await H.chromium.launch();

  // ================= 1. lists from the device copy (owner, desktop) =================
  const o = await H.login(b, "owner");
  await openHub(o, "punch");
  // 1b. the Hub speed timer: one report for this page load, without names, ids or addresses
  const sp = await waitFor(() => { const r = sql(`select row_to_json(s) from hub_speed s where company_id = '${CO_ID}' order by id desc limit 1`); return Number(sql(`select count(*) from hub_speed where company_id = '${CO_ID}'`)) > speedBefore && r ? JSON.parse(r) : null; }, 25000);
  check("Speed timer: the Hub page reported its load once (desktop, times and size)", !!sp && sp.form === "desktop" && ["project", "today"].includes(sp.view) && sp.usable_ms >= 0 && sp.first_ms >= 0 && sp.kb >= 0 && /^[0-9a-f]{24}$/.test(sp.device), JSON.stringify(sp));
  check("…the row holds no person, project or address", !!sp && Object.keys(sp).sort().join(",") === "at,company_id,copy,device,first_ms,id,kb,load_ms,net,usable_ms,view,form".split(",").sort().join(","), JSON.stringify(sp && Object.keys(sp)));
  await o.goto(H.BASE + "/settings/speed"); await sleep(800);
  const spText = await o.locator("main").innerText().catch(() => "");
  check("…the owner sees the speed page (by day, by connection)", /Hub speed on real phones/.test(spText) && /By day/.test(spText) && /By connection/.test(spText) && /Computer/.test(spText), spText.slice(0, 300));
  await openHub(o, "punch");
  const onScreen = async (p, t) => (await p.locator("#v-punch").innerText().catch(() => "")).includes(t);
  check("Online: the punch list shows (and is copied to the device)", await waitFor(() => onScreen(o, "Offline rehearsal: hinge"), 8000));
  await sleep(1200);
  const oStore = await idb(o);
  check("…the device copy has the lists, keyed by person + company + role + money switch", !!oStore && (oStore.cols || []).some((x) => x.key.startsWith(`${owner}:${CO_ID}:owner:m|projects/${PROJ}/punch`)), JSON.stringify((oStore && oStore.cols || []).map((x) => x.key)).slice(0, 300));
  // weak signal: the page itself arrives, every list request fails
  guard.expect(o, /\/_blob\/|\/storage\/v1\//);
  await o.route("**/api/hub/read**", (r) => r.abort("internetdisconnected"));
  await o.reload(); await hubReady(o);
  check("No answer from the server: the punch list shows from the device copy", await waitFor(() => onScreen(o, "Offline rehearsal: hinge"), 8000), (await o.locator("#v-punch").innerText().catch(() => "")).slice(0, 200));
  const line = await net(o);
  check("…and the page says it is showing what this device kept", !!line && line.state === "offline" && /showing what this device kept/.test(line.text), JSON.stringify(line));
  await o.unroute("**/api/hub/read**");
  await o.reload(); await hubReady(o);

  // ================= 2. money is never saved offline (owner) =================
  const inv = sql(`select doc_id from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/invoices' order by doc_id limit 1`);
  await H.tab(o, "invoices"); await sleep(800);
  await o.context().setOffline(true);
  const invBefore = sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = 'projects/${PROJ}/invoices/${inv}'`);
  await hubCall(o, async (db, a) => { await db.doc(a).update({ amount: 999999 }); return true; }, `projects/${PROJ}/invoices/${inv}`);
  await sleep(700);
  const toast = await H.toastText(o), moneyLine = await net(o);
  const localInv = await hubCall(o, async (db, a) => (await db.doc(a).get()).data().amount, `projects/${PROJ}/invoices/${inv}`);
  check("Money edit offline: refused with 'You're offline: money changes need a connection'", /money changes need a connection/.test(toast), toast);
  check("…the screen goes back (nothing changed on the device), nothing waits to be sent", localInv.ok && localInv.v !== 999999 && (await pending(o)) === 0, JSON.stringify(localInv));
  check("…on a money tab the offline line says money needs a connection", !!moneyLine && moneyLine.state === "money", JSON.stringify(moneyLine));
  const up = await hubCall(o, async () => { const a = await window.claude.use("assets"); try { await a.upload(new File([new Uint8Array([37, 80, 68, 70, 45, 49])], "bill.pdf", { type: "application/pdf" }), { money: true }); return "uploaded"; } catch (e) { return e.message; } });
  check("…a money file offline is refused too", up.ok && /money changes need a connection/.test(up.v), JSON.stringify(up));
  await o.context().setOffline(false); await sleep(1500);
  check("…and the database never got it", sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = 'projects/${PROJ}/invoices/${inv}'`) === invBefore);
  const oOut = (await idb(o)).outbox || [];
  check("…nothing money in the device's waiting saves", oOut.every((x) => x.file || !MONEY_LISTS.test(x.path.slice(0, x.path.lastIndexOf("/")))), JSON.stringify(oOut).slice(0, 200));

  // ================= 3. the field crew on a phone, no money switch =================
  const f = await H.login(b, "field", PHONE);
  guard.expect(f, /\/_blob\/|\/storage\/v1\//);   // pictures can't load while this phone is offline
  await openHub(f, "punch");
  check("Field: punch list online", await waitFor(() => onScreen(f, "Offline rehearsal: hinge"), 8000));
  // 3a. the clock with no signal (0054): the tap waits on the phone with its time, then lands marked "offline"
  const fieldSpeed = await waitFor(() => sql(`select form from hub_speed where company_id = '${CO_ID}' and form = 'phone' limit 1`), 20000);
  check("Speed timer: the crew's phone reported too (form phone)", fieldSpeed === "phone");
  const offRows = () => { const t = sql(`select coalesce(json_agg(row_to_json(e) order by clock_in), '[]') from (select id, clock_in, clock_out, in_flag, out_flag, in_sent_at, out_sent_at, in_lat, break_min from time_entries where user_id = '${field}' and (in_flag = 'offline' or out_flag = 'offline')) e`); return JSON.parse(t || "[]"); };
  const clockBtn = f.locator("#ub-clock");
  check("Clock: the button is there", (await clockBtn.count()) === 1);
  await f.context().setOffline(true);
  await clockBtn.click();
  const panelUp = await waitFor(async () => (await f.locator("#ub-ck-off:not([hidden])").count()) > 0, 5000);
  const panelText = panelUp ? await f.locator("#ub-ck-off").innerText() : "";
  check("Clock offline: the panel says no signal and offers Clock in at the open project (no blank frame)", /No signal/.test(panelText) && /Clock in at .+ now/.test(panelText) && /saved on this phone/i.test(panelText), panelText.slice(0, 200));
  await f.locator("#ub-ck-off .ub-ck-go").first().click();
  await sleep(600);
  const tapIn = (await f.evaluate(() => window.__ubOffline.waiting())).find((x) => x.clock === "in");
  const toast1 = await H.toastText(f);
  const btnState = await clockBtn.evaluate((x) => ({ on: x.getAttribute("data-on"), pending: x.getAttribute("data-pending"), title: x.title }));
  check("…tapped: 'Saved on this phone — will send when you have signal'", /Saved on this phone — will send when you have signal/.test(toast1), toast1);
  check("…the clock shows on the clock, waiting to send", btnState.on === "true" && btnState.pending === "true" && /will send when you have signal/.test(btnState.title), JSON.stringify(btnState));
  check("…kept on the phone, nothing in the database yet", !!tapIn && offRows().length === 0, JSON.stringify(tapIn));
  await sleep(2500);   // the "sent" time is later than the tap
  await f.context().setOffline(false);
  const inRow = await waitFor(() => offRows()[0] || null, 20000);
  const tapSec = tapIn ? new Date(Math.floor(Date.parse(tapIn.at) / 1000) * 1000).getTime() : 0;
  check("Signal back: the clock-in lands with the TAPPED time, marked offline, sent later, no location read", !!inRow && Date.parse(inRow.clock_in) === tapSec && inRow.in_flag === "offline"
    && Date.parse(inRow.in_sent_at) - Date.parse(inRow.clock_in) >= 2000 && inRow.in_lat === null && !inRow.clock_out, JSON.stringify(inRow) + " tap " + JSON.stringify(tapIn));
  check("…history note 'Recorded offline: tapped …, sent …'", !!inRow && /^Recorded offline: tapped \d+:\d\d [AP]M, sent \d+:\d\d [AP]M$/.test(sql(`select reason from time_entry_changes where entry_id = '${inRow && inRow.id}' and action = 'clock_in'`)));
  const btnAfter = await waitFor(async () => { const v = await clockBtn.evaluate((x) => ({ on: x.getAttribute("data-on"), pending: x.getAttribute("data-pending") })); return v.pending === "false" ? v : null; }, 8000);
  check("…the clock button no longer shows waiting, and stays on the clock", !!btnAfter && btnAfter.on === "true" && (await pending(f)) === 0, JSON.stringify(btnAfter));
  // clock out offline: the lunch answer first
  await f.context().setOffline(true);
  if ((await f.locator('#ub-ck[data-open="true"]').count()) === 0) await clockBtn.click();
  await waitFor(async () => (await f.locator("#ub-ck-off:not([hidden])").count()) > 0, 5000);
  const outBtn = f.locator("#ub-ck-off .ub-ck-go.out");
  check("Clock out offline: asks about lunch first (button off until answered)", (await outBtn.count()) === 1 && (await outBtn.isDisabled()), await f.locator("#ub-ck-off").innerText().catch(() => ""));
  await f.locator("#ub-ck-off .ub-ck-chips button").first().click();
  await outBtn.click(); await sleep(600);
  check("…tapped: waits on the phone, the clock shows off the clock (pending)", (await clockBtn.getAttribute("data-on")) === "false" && (await clockBtn.getAttribute("data-pending")) === "true" && (await pending(f)) === 1);
  await sleep(1200);
  await f.context().setOffline(false);
  const outRow = await waitFor(() => { const r = offRows()[0]; return r && r.clock_out ? r : null; }, 20000);
  check("Signal back: the clock-out lands with its tapped time, marked offline", !!outRow && outRow.out_flag === "offline" && Date.parse(outRow.out_sent_at) - Date.parse(outRow.clock_out) >= 1000, JSON.stringify(outRow));
  await waitFor(async () => (await pending(f)) === 0, 8000);
  // a tap the database refuses (more than 12 hours old): dropped, the reason shown, nothing recorded
  await f.context().setOffline(true);
  await f.evaluate((p) => window.__ubOffline.clock({ action: "in", at: new Date(Date.now() - 13 * 3600e3).toISOString(), project: p, name: "Old tap" }), PROJ);
  await f.context().setOffline(false);
  const refused = await waitFor(async () => { const t = await H.toastText(f); return /more than 12 hours old/.test(t) ? t : null; }, 20000);
  check("Refused offline tap (13 h old): the reason is shown", !!refused, await H.toastText(f));
  check("…nothing kept on the phone, nothing recorded, the clock shows the server's state", (await pending(f)) === 0 && offRows().length === 1 && (await clockBtn.getAttribute("data-on")) === "false");
  // a phone whose clock is set wrong (owner 2026-12-12): the server corrects the tapped time by how far off the phone
  // was when it sent the tap; a phone more than a day off is refused
  const post = (body) => f.evaluate(async (b) => { const r = await fetch("/api/time/offline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, body);
  await sleep(1500);
  const realIn = Date.now(), back = 3 * 3600e3;   // tapped just now (after the clock-out above), on a phone set 3 hours behind
  const sk = await post({ action: "in", at: new Date(realIn - back).toISOString(), now: new Date(Date.now() - back).toISOString(), project: PROJ });
  const skRow = offRows().find((r) => r.clock_out === null);
  check("Phone clock set 3 h behind: the tap is recorded at the real time (corrected by the server)", sk.status === 200 && !!skRow && Math.abs(Date.parse(skRow.clock_in) - realIn) < 90e3, JSON.stringify({ sk, skRow }));
  await sleep(2500);
  const sk2 = await post({ action: "out", at: new Date(Date.now() - back).toISOString(), now: new Date(Date.now() - back).toISOString() });
  check("…and its clock-out too (recorded now, not 3 hours ago)", sk2.status === 200 && offRows().every((r) => r.clock_out !== null), JSON.stringify(sk2));
  const far = await post({ action: "in", at: new Date(Date.now() - 3 * 86400e3).toISOString(), now: new Date(Date.now() - 3 * 86400e3).toISOString(), project: PROJ });
  check("A phone clock more than a day off: refused with 'Your phone's clock is wrong', nothing recorded", far.status === 400 && /phone's clock is wrong/.test(far.j.error || "") && offRows().length === 2, JSON.stringify(far));
  // the office sees the mark; so does the person
  await o.goto(H.BASE + "/time/review"); await sleep(1000);
  const rv = await o.locator("main").innerText().catch(() => "");
  check("Office review: 'Recorded offline: tapped …, sent …' needs a look", /Recorded offline: tapped \d+:\d\d [AP]M, sent \d+:\d\d [AP]M/.test(rv), rv.slice(0, 400));
  const fw = await b.newPage({ storageState: await f.context().storageState(), viewport: PHONE.viewport });
  await fw.goto(H.BASE + "/time"); await sleep(1000);
  const fwText = await fw.locator("main").innerText().catch(() => "");
  check("The person's own week shows 'Recorded offline · tapped …, sent …'", /Recorded offline/.test(fwText) && /tapped \d+:\d\d [AP]M, sent/.test(fwText), fwText.slice(0, 400));
  await fw.goto(H.BASE + "/settings/speed"); await sleep(800);
  check("Speed page: field staff can't open it", !/\/settings\/speed/.test(new URL(fw.url()).pathname), fw.url());
  await fw.close();
  await openHub(o, "punch");
  await f.context().setOffline(true);
  // 3b. a punch change offline waits on the phone, then lands with its version
  const r1 = await hubCall(f, async (db, a) => { await db.doc(a).update({ status: "done", note: "Fixed with no signal" }); return true; }, P("offreh1"));
  await sleep(500);
  const line2 = await net(f);
  check("Punch change offline: kept on the phone (1 waiting), shown on screen, not in the database yet", r1.ok && (await pending(f)) === 1 && ldb(P("offreh1")).status === "todo"
    && !!line2 && /1 change waiting/.test(line2.text), JSON.stringify(line2));
  const fOut = (await idb(f)).outbox || [];
  check("…the waiting save is in IndexedDB under this person's scope", fOut.length === 1 && fOut[0].key.startsWith(`${field}:${CO_ID}:field:n|`) && fOut[0].path === P("offreh1"), JSON.stringify(fOut).slice(0, 200));
  // 3c. a photo taken offline
  const photo = await hubCall(f, async (db, a) => {
    const c = document.createElement("canvas"); c.width = 320; c.height = 240; const x = c.getContext("2d"); x.fillStyle = "#5a7"; x.fillRect(0, 0, 320, 240); x.fillStyle = "#fff"; x.fillText("offline", 20, 40);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    const assets = await window.claude.use("assets");
    const u = await assets.upload(new File([blob], "offline-site.jpg", { type: "image/jpeg" }), { money: false });
    await db.doc(a).update({ attachments: [{ id: u.id, url: u.url, name: u.name, contentType: u.contentType }] });
    return { id: u.id, shown: window.ubT(u.url) };
  }, P("offreh4"));
  check("Photo offline: kept on the phone with a local id and shown from the phone", photo.ok && /^[0-9a-f]{32}$/.test(photo.v.id) && /^blob:/.test(photo.v.shown) && (await pending(f)) === 3, JSON.stringify(photo).slice(0, 200));
  // 3d. a daily log kept offline (the log was open before the signal went)
  await f.context().setOffline(false);
  // (signal back for a moment: the two waiting saves and the photo go first)
  const landed = await waitFor(async () => (await pending(f)) === 0 && ldb(P("offreh1")).status === "done" ? true : null, 20000);
  const r1row = ldb(P("offreh1")), r4row = ldb(P("offreh4")) || {}, att = (r4row.attachments || [])[0] || {};
  check("Signal back: the punch change lands as made", !!landed && r1row.status === "done" && r1row.note === "Fixed with no signal", JSON.stringify(r1row));
  check("…saved through the normal write (history row by this person)", Number(sql(`select count(*) from hub_changes where company_id = '${CO_ID}' and path = ${lit(P("offreh1"))} and actor = '${field}'`)) >= 1);
  check("Signal back: the photo uploaded and the record has its real id", /^[0-9a-f]{32}$/.test(att.id || "") && att.id !== photo.v.id && att.url === "/_blob/" + att.id
    && Number(sql(`select count(*) from hub_files where company_id = '${CO_ID}' and id = ${lit(att.id || "x")} and stored and not money`)) === 1, JSON.stringify(r4row).slice(0, 300));
  const blobStatus = att.id ? (await f.request.get(`${H.BASE}/_blob/${att.id}`, { maxRedirects: 0 })).status() : 0;
  check("…and opens for the crew", blobStatus === 200 || blobStatus === 302, String(blobStatus));

  // 3e. daily log offline → lands
  await openLog(f);
  const WORK = "Offline rehearsal: hung the back door with no signal.";
  await f.context().setOffline(true);
  await f.locator("#v-dailylog textarea").first().fill(WORK);
  await f.locator("#ub-dl-sendbar").getByRole("button", { name: "Save draft" }).click(); await sleep(800);
  const logNow = () => { const t = sql(`select row_to_json(l) from daily_logs l where company_id = '${CO_ID}' and project_ref = '${PROJ}' and log_date = '${TODAY}'`); return t ? JSON.parse(t) : null; };
  const dlText = (await f.locator("#v-dailylog").innerText()).replace(/\s+/g, " ");
  check("Daily log offline: kept on the phone, not sent", /Not sent yet/.test(dlText) && !(logNow() && logNow().work_text === WORK), dlText.slice(0, 240) + " | db: " + JSON.stringify(logNow() || {}).slice(0, 120));
  await f.context().setOffline(false);
  const dl = await waitFor(() => { const r = logNow(); return r && r.work_text === WORK ? r : null; }, 15000);
  check("Signal back: the daily log note lands (saved as a draft)", !!dl && dl.state === "draft", JSON.stringify(logNow() || {}).slice(0, 200));

  // 3f. conflicts: someone else changes the same field while this phone is offline
  await openHub(f, "punch");
  const office = await H.login(b, "office");
  await f.context().setOffline(true);
  await hubCall(f, async (db, a) => { await db.doc(a.p2).update({ status: "done" }); await db.doc(a.p3).update({ status: "done" }); return true; }, { p2: P("offreh2"), p3: P("offreh3") });
  await sleep(300);
  // the office (online) changes the same field on both
  const w2 = await H.apiWrite(office, P("offreh2"), "merge", { status: "blocked" }), w3 = await H.apiWrite(office, P("offreh3"), "merge", { status: "blocked" });
  check("(the office changes the same two items meanwhile)", w2.status === 200 && w3.status === 200, w2.body + " " + w3.body);
  await f.context().setOffline(false);
  const box = await waitFor(async () => (await f.locator("#ub-conflict[data-offline=true]").count()) > 0, 15000);
  const boxText = box ? await f.locator("#ub-conflict").innerText() : "";
  check("Signal back, same field changed: 'This changed while you were offline', with both values", !!box && /This changed while you were offline/.test(boxText) && /blocked/.test(boxText) && /done/.test(boxText), boxText.slice(0, 200));
  check("…nothing overwritten before the person chooses", ldb(P("offreh2")).status === "blocked" && ldb(P("offreh3")).status === "blocked");
  await f.keyboard.press("Escape"); await sleep(300);
  check("…Escape doesn't drop the change (a choice is needed)", (await f.locator("#ub-conflict").count()) === 1 && (await pending(f)) >= 1);
  await f.locator("#ub-conflict-mine").click();   // Keep mine
  const kept2 = await waitFor(() => ldb(P("offreh2")).status === "done", 10000);
  check("Keep mine: this person's change is saved on top, on purpose", !!kept2, JSON.stringify(ldb(P("offreh2"))));
  const box3 = await waitFor(async () => (await f.locator("#ub-conflict[data-offline=true]").count()) > 0, 15000);
  check("…then the second item asks too", !!box3);
  await f.locator("#ub-conflict-theirs").click();   // Take theirs
  await waitFor(async () => (await pending(f)) === 0, 10000); await sleep(800);
  check("Take theirs: the other person's version stays, nothing waits", ldb(P("offreh3")).status === "blocked" && (await pending(f)) === 0
    && (await hubCall(f, async (db, a) => (await db.doc(a).get()).data().status, P("offreh3"))).v === "blocked");

  // ================= 4. field without the money switch: no money on the device =================
  await H.tab(f, "overview"); await sleep(1000);
  const fStore = await idb(f) || {};
  const cols = fStore.cols || [];
  const moneyLists = cols.filter((x) => MONEY_LISTS.test(x.p || "") && Object.keys(x.m || {}).length);   // the server answers these lists empty for them
  const projOk = cols.filter((x) => x.p === "projects").every((x) => Object.values(x.m || {}).every((d) => Object.keys(d || {}).every((k) => PROJECT_FIELD_KEYS.includes(k))));
  const coAmt = cols.some((x) => /\/documents$/.test(x.p || "") && Object.values(x.m || {}).some((d) => d && d.coAmount !== undefined));
  const anyAmount = cols.filter((x) => x.p === "projects").flatMap((x) => Object.values(x.m || {}).flatMap((d) => Object.keys(d || {}))).find((k) => /contract|budget|loan|amount|categories/i.test(k));
  check("Field without the money switch: no money records in IndexedDB (money lists are kept empty, as the server answered them)", cols.length > 0 && moneyLists.length === 0, JSON.stringify(moneyLists.map((x) => x.p)).slice(0, 300));
  check("…project records hold only name, address, team, contacts, facts, status and dates (no contract, budget or loan fields)", projOk && !anyAmount, anyAmount || "");
  check("…no change-order amounts on documents", !coAmt);
  check("…every key is this person's own scope", cols.every((x) => x.key.startsWith(`${field}:${CO_ID}:field:n|`)));

  // ================= 5. sign-out asks first, then wipes =================
  await f.context().setOffline(true);
  await hubCall(f, async (db, a) => { await db.doc(a).update({ note: "waiting at sign-out" }); return true; }, P("offreh1"));
  await sleep(300);
  let asked = "";
  f.once("dialog", (d) => { asked = d.message(); d.dismiss(); });
  await f.evaluate(() => { const x = document.createElement("form"); x.method = "post"; x.action = "/auth/signout"; document.body.appendChild(x); x.requestSubmit(); });
  await sleep(600);
  check("Sign-out with a change waiting: asks first (and staying keeps it)", /haven.t been sent yet/.test(asked) && (await pending(f)) === 1 && /\/hub/.test(f.url()), asked);
  await f.context().setOffline(false);
  await waitFor(async () => (await pending(f)) === 0, 15000);
  await Promise.all([f.waitForURL(/\/login/, { timeout: 15000 }).catch(() => {}),
    f.evaluate(() => { const x = document.createElement("form"); x.method = "post"; x.action = "/auth/signout"; document.body.appendChild(x); x.submit(); })]);
  await sleep(1500);
  const after = await f.evaluate(async () => ({ dbs: indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : null, keys: Object.keys(localStorage).filter((k) => /^ubh-|^ub-msg-outbox$|^ub-speed-dev$/.test(k)) }));
  check("Sign-out wipes the device store (IndexedDB ub-hub, the ubh-* keys and the speed timer's device id)", /\/login/.test(f.url()) && after.dbs && !after.dbs.includes("ub-hub") && after.keys.length === 0, JSON.stringify(after));

  // ================= 6. a guest (client portal) gets no store =================
  const client = await ensureUser("client@rehearsal.test", "Carla Client");
  clientPortal(owner, client);
  const g = await H.login(b, "client");
  await g.waitForLoadState("networkidle").catch(() => {}); await sleep(800);
  await g.goto(H.BASE + "/hub").catch(async () => { await sleep(1500); await g.goto(H.BASE + "/hub"); });   // a guest's landing can still be redirecting
  await g.waitForLoadState("networkidle").catch(() => {}); await sleep(2500);
  const gs = await g.evaluate(async () => ({ hub: !!window.claude, off: typeof window.__ubOffline, dbs: indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : null, keys: Object.keys(localStorage).filter((k) => /^ubh-/.test(k)) }));
  check("Guest (portal): the Hub opens with no device store at all", gs.hub && gs.off === "undefined" && gs.dbs && !gs.dbs.includes("ub-hub") && gs.keys.length === 0, JSON.stringify(gs));
  await g.context().setOffline(true); await sleep(300);
  check("…and no offline line or queue for guests", (await net(g)) === null);
  await g.context().setOffline(false);

  for (const p of [o, f, office, g]) check(`No page errors (${p.who})`, !p.errs.length, p.errs.join(" | ").slice(0, 200));
  await b.close();
  cleanup(); finished = true;
  done();
})().catch((e) => { console.error(e); process.exit(1); });
