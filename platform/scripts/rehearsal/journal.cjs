// Rehearsal: the project Journal (0059; docs/plans/project-journal.md). MADE-UP data only.
// Days fill themselves in from photos, hours, an inspection and punch items. The office approves one day, a week, leaves
// a photo out, edits the text, says "Don't share", undoes, takes back; a photo that arrives while someone is looking
// stops the approval. The client sees approved days only (desktop, phone, Spanish); field sees the days without
// approving; a sub and another company see nothing. Turning the Journal on for a client turns Site Photos off.
//   . <work dir>/env.sh && node scripts/rehearsal/journal.cjs     (JOURNAL_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const { PROJ, WEB_PROJ, CO_ID, sql, lit, sleep, waitFor } = H;
const { check, done } = H.suite("journal");
const SH = (process.env.JOURNAL_SHOTS || H.SH).replace(/\/?$/, "/");
const TZ = "America/Denver", TODAY = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const D1 = add(TODAY, -1), D2 = add(TODAY, -2), D3 = add(TODAY, -3), OLD = add(TODAY, -65), TAG = "JNREH";
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ };
const DESK = { timezoneId: TZ };
const uid = (e) => sql(`select id from auth.users where email = ${lit(e)}`);
const IDS = [1, 2, 3, 4, 5, 6].map((n) => "beadfeed0000000000000000000000a" + n);   // this suite's own pictures, drawn below
async function pictures(b) {
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const L = (x, y, X, Y, c, w) => `<path d="M${x} ${y}L${X} ${Y}" stroke="${c}" stroke-width="${w}"/>`;
  for (const [n, id] of IDS.entries()) {
    let v = `<rect width="160" height="120" fill="${["#8fb6d9", "#e0b98b", "#a9c3d3", "#7c9dc2", "#c5d3b0", "#d9a9a0"][n]}"/><path d="M0 74L38 38 70 66 108 26 160 72V120H0Z" fill="#6d8294"/><rect y="98" width="160" height="22" fill="#a08c70"/>`;
    for (let x = 24 + n * 3; x < 140; x += 16) v += L(x, 48, x, 98, "#d9ac6c", 5);
    v += L(20, 48, 140, 48, "#e6bd80", 6) + L(20, 98, 140, 98, "#c39455", 6);
    await p.setContent(`<body style="margin:0"><svg width="1200" height="900" viewBox="0 0 160 120">${v}</svg>`);
    const buf = await p.screenshot({ type: "jpeg", quality: 70 });
    sql(`insert into hub_files (company_id, id, name, content_type, size_bytes, money, stored) values ('${CO_ID}', '${id}', 'site-${n + 1}.jpg', 'image/jpeg', ${buf.length}, false, true) on conflict (company_id, id) do nothing`);
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/hub-files/${CO_ID}/${id}`, { method: "POST", headers: { apikey: process.env.REHEARSAL_SECRET, authorization: `Bearer ${process.env.REHEARSAL_SECRET}`, "content-type": "image/jpeg", "x-upsert": "true" }, body: buf });
    if (!r.ok) throw new Error("couldn't store a test picture: " + r.status + " " + (await r.text()).slice(0, 200));
  }
  await p.close();
}
const photos = (id, day, ids) => H.seed("photos", id, { date: day, count: ids.length, thumbs: ids.map((x) => ({ f: "/_blob/" + x, name: "p.jpg", by: "Rehearsal" })) });
const rows = (st) => Number(sql(`select count(*) from project_journal where company_id = '${CO_ID}' and state = '${st}'`));
const shot = (p, n, full = true) => p.screenshot({ path: SH + "jn-" + n + ".png", fullPage: full }).catch(() => {});
const text = async (p, s) => ((await p.locator(s).count()) ? await p.locator(s).first().innerText().catch(() => "") : "").replace(/\s+/g, " ");
const OTHER = "150-fox-farm";
const J = "#v-dailylog .jn", C = "#v-updates .jn";
let saved = {}, portal = {};
const others = `company_id = '${CO_ID}' and project_ref = '${PROJ}'`;
function wipe() {
  sql(`set session_replication_role = replica; delete from project_journal where company_id = '${CO_ID}';`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and doc_id like 'jnreh%'; delete from daily_log_weather where ${others} and day = '${D1}'; delete from time_entries where company_id = '${CO_ID}' and notes like '${TAG}%'`);
}
function setup() {
  saved.ref = sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`);
  saved.lang = sql(`select coalesce(lang, '') from profiles where email = 'client@rehearsal.test'`);
  saved.assigned = sql(`select 1 from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${uid("field@rehearsal.test")}'`);
  saved.guests = sql(`select coalesce(json_agg(g), '[]') from project_guests g where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  wipe();
  // hours other suites left on this job in the last month would add days of their own: moved aside, put back after
  sql(`create table if not exists private.jn_stash (like public.time_entries); insert into private.jn_stash select * from time_entries where ${others}; delete from time_entries where id in (select id from private.jn_stash)`);
  sql(`create table if not exists private.jn_stash_docs (like public.hub_docs); insert into private.jn_stash_docs select * from hub_docs where company_id = '${CO_ID}' and (parent = 'projects/${PROJ}/photos' or (parent in ('projects/${PROJ}/punch','projects/${PROJ}/events') and data->>'status' = 'done')); delete from hub_docs h using private.jn_stash_docs s where h.company_id = s.company_id and h.path = s.path`);
  sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'; update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
  sql(`insert into project_assignments (project_id, user_id, company_id) values ('${WEB_PROJ}', '${uid("field@rehearsal.test")}', '${CO_ID}') on conflict do nothing`);
  photos("jnreh_1", D1, IDS.slice(0, 4)); photos("jnreh_2", D2, IDS.slice(1, 3)); photos("jnreh_old", OLD, IDS.slice(3, 5));
  sql(`insert into time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, work, notes) values
    ('${CO_ID}', '${uid("field@rehearsal.test")}', '${PROJ}', 'Granite Ridge', ('${D1} 07:00'::timestamp at time zone '${TZ}'), ('${D1} 15:30'::timestamp at time zone '${TZ}'), 30, '{framing}', '${TAG} blunt note about a sub'),
    ('${CO_ID}', '${uid("field@rehearsal.test")}', '${PROJ}', 'Granite Ridge', ('${D3} 07:00'::timestamp at time zone '${TZ}'), ('${D3} 12:00'::timestamp at time zone '${TZ}'), 0, '{drywall}', '${TAG}')`);
  H.seed("events", "jnreh_i", { type: "inspection", title: "Framing inspection", date: D1, status: "done" });
  H.seed("punch", "jnreh_p", { title: "Fix the sloppy trim", status: "done", doneAt: D1 });
  sql(`insert into daily_log_weather (company_id, project_ref, day, status, summary) values ('${CO_ID}', '${PROJ}', '${D1}', 'ok', '{"cond":"Sunny","hi":41}') on conflict do nothing`);
  const mk = (email, name, kind, screens) => {
    sql(`delete from contacts where company_id = '${CO_ID}' and email = ${lit(email)}`);
    const c = sql(`insert into contacts (company_id, name, org, kind, trade, email) values ('${CO_ID}', ${lit(name)}, ${kind === "sub" ? "'Sam Electric'" : "null"}, '${kind}', ${kind === "sub" ? "'Electrical'" : "null"}, ${lit(email)}) returning id`).split("\n")[0];
    const id = sql(`insert into portals (company_id, contact_id) values ('${CO_ID}', '${c}') returning id`).split("\n")[0];
    sql(`insert into portal_projects (portal_id, project_id, company_id) values ('${id}', '${WEB_PROJ}', '${CO_ID}')`);
    for (const s of screens) sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${id}', '${CO_ID}', '${s}', 'all', '{}')`);
    sql(`insert into portal_users (portal_id, user_id, company_id) select '${id}', id, '${CO_ID}' from auth.users where email = ${lit(email)}; `); sql(`select private.portal_sync('${id}')`); return id;
  };
  portal.client = mk("client@rehearsal.test", "Carla Client", "client", ["overview", "updates"]);
  portal.sub = mk("sub@rehearsal.test", "Sam Sub", "sub", ["overview"]);
  sql(`update profiles set lang = 'en' where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test','client@rehearsal.test')`);
}
function cleanup() {
  wipe();
  if (sql(`select to_regclass('private.jn_stash')`)) sql(`insert into time_entries select * from private.jn_stash on conflict do nothing; drop table private.jn_stash`);
  if (sql(`select to_regclass('private.jn_stash_docs')`)) sql(`insert into hub_docs select * from private.jn_stash_docs on conflict do nothing; drop table private.jn_stash_docs`);
  sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client@rehearsal.test','sub@rehearsal.test')`);
  sql(`delete from project_guests where company_id = '${CO_ID}' and user_id in (select id from auth.users where email in ('client@rehearsal.test','sub@rehearsal.test'))`);
  for (const g of JSON.parse(saved.guests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict do nothing`);
  sql(`delete from hub_files where company_id = '${CO_ID}' and id in (${IDS.map(lit).join(",")})`);
  sql(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${WEB_PROJ}'`);
  if (!saved.assigned) sql(`delete from project_assignments where project_id = '${WEB_PROJ}' and user_id = '${uid("field@rehearsal.test")}'`);
  sql(`update profiles set lang = ${saved.lang ? lit(saved.lang) : "null"} where email = 'client@rehearsal.test'`);
}
const api = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, b ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) } : { cache: "no-store" }); let j = null; try { j = await r.json(); } catch (e) {} return { status: r.status, j }; }, [url, body]);
async function open(p, tab, sel) {
  await p.goto(H.BASE + "/hub#" + tab); await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {});
  await waitFor(() => p.evaluate((t) => { const b = document.querySelector(`.side-btn[data-tab="${t}"]`); return !!b && !b.classList.contains("ub-dl-off"); }, tab), 10000);
  await p.evaluate((t) => { const b = document.querySelector(`.side-btn[data-tab="${t}"]`); if (b && b.getAttribute("aria-selected") !== "true") b.click(); }, tab);
  await waitFor(async () => (await p.locator(sel + " .jn-card h3").count()) > 0, 12000); await sleep(400);
}
const switchTo = async (p, id) => { await p.evaluate((x) => window.__ubNeedsNav.openProject(x), id); await sleep(1200); await p.evaluate(() => document.querySelector('.side-btn[data-tab="dailylog"]').click()); };
const seg = async (p, root, v) => { await p.locator(root + " .jn-seg button").nth(["day", "week", "month"].indexOf(v)).click(); await sleep(700); };
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const small = (p, root) => p.evaluate((r) => [...document.querySelectorAll(r + " button")].filter((b) => { const x = b.getBoundingClientRect(); return x.width && (x.width < 43.5 || x.height < 43.5); }).map((b) => b.className + Math.round(b.getBoundingClientRect().width) + "x" + Math.round(b.getBoundingClientRect().height)).slice(0, 5), root);
const toDay = async (p, root, d) => { await p.evaluate(([k, d, v]) => sessionStorage.setItem(k, JSON.stringify({ v, d })), ["ub-jn:" + PROJ, d, "day"]); await p.reload(); await open(p, root === J ? "dailylog" : "updates", root); await sleep(500); };
const press = async (p, root, name) => { await p.locator(root).getByRole("button", { name, exact: true }).click(); await sleep(900); };

(async () => {
  const b = await H.chromium.launch(), all = [];
  await pictures(b); setup();
  const login = async (w, o) => { const p = await H.login(b, w, o); all.push(p); return p; };
  try {
    const [o, c] = await Promise.all([login("office", DESK), login("client", DESK)]);
    // ---- 1. the office: days are there on their own
    await open(o, "dailylog", J);
    check("Office opens on the Journal, by month", (await o.locator(J + ' .jn-seg button[aria-pressed="true"]').innerText()) === "Month");
    check("3 days wait for approval", /3 days waiting for approval/.test(await text(o, J)), (await text(o, J)).slice(0, 120));
    await o.waitForFunction((s) => { const l = [...document.querySelectorAll(s + " .jn-d img")]; return l.length && l.every((i) => i.complete && i.naturalWidth > 1); }, J, { timeout: 15000 }).catch(() => {});
    check("Month: every photo loads", await o.evaluate((s) => { const l = [...document.querySelectorAll(s + " .jn-d img")]; return l.length > 0 && l.every((i) => i.naturalWidth > 1); }, J));
    await shot(o, "1-office-month");
    await press(o, J, "Review");
    check("Review opens the oldest waiting day", /Drywall work\./.test(await text(o, J)));
    await press(o, J, "Next one waiting"); await press(o, J, "Next one waiting");
    const t1 = await text(o, J);
    check("The day writes itself", /Framing work\. Framing inspection passed\. 1 punch item finished\./.test(t1) && /Sunny, high 41°/.test(t1), t1.slice(0, 200));
    await waitFor(async () => /Fiona Field/.test(await text(o, J + " .jn-team")), 8000);
    const tm = await text(o, J + " .jn-team");
    check("Only-your-team box: name, hours, note, punch title", /Fiona Field: framing, 8 h/i.test(tm) && /blunt note/.test(tm) && /sloppy trim/.test(tm), tm.slice(0, 220));
    check("4 photos to pick from, all in", (await o.locator(J + ' .jn-ph .k[aria-pressed="true"]').count()) === 4);
    await shot(o, "2-office-day");
    const cl0 = await api(c, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`);
    check("Client before approval: no days", cl0.status === 200 && Array.isArray(cl0.j.days) && cl0.j.days.length === 0 && (await H.blob(c, IDS[0])) !== 302, JSON.stringify(cl0.j));
    // ---- 2. check a photo large, leave it out, edit, approve
    await o.locator(J + " .jn-phs .jn-ph .o").nth(3).click(); await sleep(500);
    check("A photo opens large", (await o.locator(".jn-view[open] .im img").count()) === 1);
    await o.getByRole("button", { name: "Leave this photo out" }).click(); await o.keyboard.press("Escape"); await sleep(300);
    check("Left out from the large view", (await o.locator(J + ' .jn-ph .k[aria-pressed="true"]').count()) === 3 && (await o.locator(".jn-view").count()) === 0);
    await press(o, J, "Edit text"); await o.locator(J + " textarea").fill("Framed the north wall."); await sleep(200);
    await o.evaluate(() => window.__hubAPI.render()); await sleep(400);
    check("Typing survives the Hub redrawing", (await o.locator(J + " textarea").inputValue()) === "Framed the north wall." && await o.evaluate(() => document.activeElement.tagName === "TEXTAREA"));
    await press(o, J, "Approve");
    check("One tap shares it", rows("shared") === 1 && /Shared with client/.test(await text(o, J)), await text(o, J + " .jn-err"));
    check("The toast offers Undo", (await o.locator("#ubnd-toast.on button").count()) === 1);
    await o.locator("#ubnd-toast.on button").click(); await sleep(1200);
    check("Undo hides it again", rows("shared") === 0 && /Approve/.test(await text(o, J)));
    // after Undo the day is back to its own words; edit + approve again
    await press(o, J, "Edit text"); await o.locator(J + " textarea").fill("Framed the north wall."); await o.locator(J + " .jn-ph .k").nth(3).click(); await press(o, J, "Approve");
    const cl1 = await api(c, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`), d1 = cl1.j.days[0] || {};
    check("Client gets exactly that: day, text, 3 photos, weather", cl1.j.days.length === 1 && d1.text === "Framed the north wall." && d1.photos.length === 3 && Object.keys(d1).sort().join() === "day,photos,text,weather", JSON.stringify(cl1.j.days));
    check("Client opens a shared photo, not the one left out", (await H.blob(c, d1.photos[0])) === 302 && (await H.blob(c, IDS.slice(0, 4).find((x) => !d1.photos.includes(x)))) !== 302);
    // ---- 3. a late photo
    photos("jnreh_late", D1, [IDS[5]]); await toDay(o, J, D1);
    check("A late photo is announced, not shared", /1 new photo since you approved/.test(await text(o, J)) && (await H.blob(c, IDS[5])) !== 302);
    await press(o, J, "Look and share again");
    check("Look again: all 5 photos, the late one not ticked", (await o.locator(J + " .jn-ph .k").count()) === 5 && (await o.locator(J + ' .jn-ph .k[aria-pressed="true"]').count()) === 3);
    await press(o, J, "Cancel");
    // ---- 4. don't share, undo; a photo that lands while looking
    await toDay(o, J, D3); await press(o, J, "Don't share");
    check("Don't share: held, stops asking", rows("held") === 1 && /1 day waiting/.test(await text(o, J)), await text(o, J));
    await o.locator("#ubnd-toast.on button").click(); await sleep(1000);
    check("…and Undo", rows("held") === 0 && /2 days waiting/.test(await text(o, J)));
    await toDay(o, J, D2); photos("jnreh_l2", D2, [IDS[5]]); await press(o, J, "Approve");
    check("A photo arrived while looking: nothing shared, told to look again", rows("shared") === 1 && /changed since you opened it/.test(await text(o, J)), await text(o, J + " .jn-err"));
    check("…and the new photo is now on the screen", (await o.locator(J + " .jn-ph .k").count()) === 3);
    // ---- 5. the week
    await seg(o, J, "week"); await shot(o, "3-office-week");
    const wk = o.locator(J).getByRole("button", { name: /^Approve week/ });
    const inWeek = (await wk.count()) ? Number(((await wk.innerText()).match(/\d+/) || [0])[0]) : 0;
    check("Week: a button that says how many days", inWeek >= 1, String(inWeek));
    await wk.click(); await sleep(1200);
    check("Approve week shares those days", rows("shared") === 1 + inWeek, String(rows("shared")));
    // ---- 6. take back and undo; older months
    await toDay(o, J, D1); await press(o, J, "Take back");
    check("Take back hides it at once", !(await api(c, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`)).j.days.some((x) => x.day === D1) && (await H.blob(c, d1.photos[0])) !== 302);
    await o.locator("#ubnd-toast.on button").click(); await sleep(1200);
    check("…and Undo shares the same text and photos", (await api(c, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`)).j.days.some((x) => x.day === D1 && x.text === "Framed the north wall." && x.photos.length === 3), await text(o, J + " .jn-err"));
    await seg(o, J, "month"); let hops = 0; while (hops < 4 && !(await o.locator(J + ' button[aria-label="Earlier"]').isDisabled())) { await o.locator(J + ' button[aria-label="Earlier"]').click(); await sleep(700); hops++; }
    check("Earlier skips empty months", hops <= 2 && (await o.locator(J + " button.jn-d").count()) >= 1, String(hops));
    await seg(o, J, "day"); await press(o, J, "Full daily log"); await waitFor(async () => (await o.locator("#v-dailylog input[type=date]").count()) > 0, 5000);
    check("Full daily log opens that day's log", (await o.locator("#v-dailylog input[type=date]").inputValue()) === OLD);
    // ---- 6b. found by an independent review (2026-12-23)
    await toDay(o, J, D1); await press(o, J, "Change"); await o.locator(J + " textarea").fill("Never shared words"); await seg(o, J, "week"); const wt = await text(o, J);
    await seg(o, J, "day"); check("Changes that were never shared don't show as shared", !/Never shared words/.test(wt + (await text(o, J))) && /Framed the north wall\./.test(await text(o, J)));
    await switchTo(o, OTHER); await sleep(1800);
    const ot = await text(o, J);
    check("Switching projects switches the Journal", (await o.evaluate(() => window.__hubAPI.pid)) === OTHER && !/Framed the north wall|Drywall work/.test(ot) && /Month/.test(ot), ot.slice(0, 200));
    await switchTo(o, PROJ); await sleep(1500);
    // ---- 7. the client, computer and phone
    await open(c, "updates", C); const ct = await text(c, C); await shot(c, "4-client-month");
    check("Client: the Journal, no approving, no waiting", !/waiting|Approve|Only your team|Yellow/.test(ct), ct.slice(0, 160));
    const cp = await login("client", PHONE); await toDay(cp, C, D1); const cd = await text(cp, "#v-updates");
    check("Client phone: the day, in plain words", /Framed the north wall\./.test(cd) && !/Fiona|8 h|blunt|sloppy|Approve|Take back/.test(cd), cd.slice(0, 200));
    check("Client phone fits, buttons are 44 px", (await fits(cp)) && !(await small(cp, C)).length, JSON.stringify(await small(cp, C)));
    await shot(cp, "5-client-phone-day"); await seg(cp, C, "week"); await shot(cp, "6-client-phone-week"); await seg(cp, C, "month"); await shot(cp, "7-client-phone-month");
    check("Client phone: month fits", await fits(cp));
    sql(`update profiles set lang = 'es' where email = 'client@rehearsal.test'`); await cp.context().clearCookies({ name: "ub-lang" }).catch(() => {}); 
    const ce = await login("client", PHONE); await open(ce, "updates", C); const es = await text(ce, C);
    check("Client in Spanish", /Día/.test(es) && /Semana/.test(es) && (await fits(ce)), es.slice(0, 120)); await shot(ce, "8-client-phone-spanish");
    // ---- 8. office phone, field, sub, another company
    const op = await login("office", PHONE); await toDay(op, J, D1); await press(op, J, "Change");
    check("Office phone fits, buttons are 44 px", (await fits(op)) && !(await small(op, J)).length, JSON.stringify(await small(op, J))); await shot(op, "9-office-phone-day");
    const f = await login("field", PHONE); await f.goto(H.BASE + "/hub#dailylog"); await waitFor(async () => (await f.locator("#v-dailylog .ub-dl-seg button").count()) > 0, 12000); await sleep(800);
    check("Field opens on today's log to fill in", (await f.locator('#v-dailylog .ub-dl-seg button[aria-pressed="true"]').innerText()) === "Daily log");
    await f.locator("#v-dailylog .ub-dl-seg button", { hasText: "Journal" }).click(); await toDay(f, J, D1).catch(() => {}); 
    const fa = await api(f, `/api/hub/journal?project=${PROJ}&from=${D1}&to=${D1}`), fs = await api(f, "/api/hub/journal", { op: "share", project: PROJ, days: [{ day: D3, body: "x", photos: [], count: 0, replaces: null }] });
    check("Field reads the days but can't approve", fa.status === 200 && fa.j.data.days.length === 1 && fa.j.data.share === false && fs.status === 403, JSON.stringify(fs));
    for (const w of ["sub", "outsider"]) { const p = await login(w, DESK), r = await api(p, `/api/hub/journal?project=${PROJ}&from=${D1}&to=${D1}`), u = await api(p, `/api/portal/updates?c=${CO_ID}&project=${PROJ}`);
      check(w + ": nothing", !(r.j && r.j.data && r.j.data.days && r.j.data.days.length) && !((u.j && u.j.days) || []).length && (await H.blob(p, d1.photos[0])) !== 302, JSON.stringify([r, u]).slice(0, 200)); }
    // ---- 9. Portals: Journal on = Site Photos off
    sql(`delete from portal_screens where portal_id = '${portal.client}' and screen = 'updates'`); sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields) values ('${portal.client}', '${CO_ID}', 'photos', 'all', '{}') on conflict do nothing`);
    await o.goto(H.BASE + "/portals?portal=" + portal.client); await sleep(1200);
    await o.getByRole("switch", { name: /Journal/ }).first().click(); await sleep(1800);
    check("Turning the Journal on turns Site Photos off, and says so", sql(`select string_agg(screen, ',' order by screen) from portal_screens where portal_id = '${portal.client}'`) === "overview,updates" && /Site Photos was turned off/.test(await text(o, "body")), sql(`select string_agg(screen, ',') from portal_screens where portal_id = '${portal.client}'`));
    const errs = all.flatMap((p) => p.errs.map((e) => p.who + ": " + e)); check("No page errors", !errs.length, errs.join(" | "));
  } catch (e) { check("the run finished", false, e.stack); for (const [i, p] of all.entries()) await shot(p, "fail-" + i); }
  await b.close(); cleanup(); done();
})().catch((e) => { console.error(e); try { cleanup(); } catch (x) {} process.exit(1); });
