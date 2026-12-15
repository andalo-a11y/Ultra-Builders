// Rehearsal: one app, one menu (plan docs/plans/navigation.md, approved 2026-12-09; menu from src/lib/menu-def.ts).
// Grows with each build step. Step 2: the Project Hub's side menu is the whole menu. Step 3 (owner 2026-12-11): the
// website's Main menu is gone; /home, /my-work → Today (My Work box), /plans → Plans & Documents, /daily-logs → the
// Daily Log's All Jobs view; website pages and /hub/bills, /subs, /costbook, /estimate carry the one menu (one clock, one Ask).
// For owner, office, field (no money switch), field with the money switch, a client (portal made for the run) and a sub
// guest (Portals), on a computer, an iPad and a phone:
//  - the groups in order (Today / Messages on top, Project, Clients, Field, Money, Company, Tools), each role's entries
//    (Clients group owner / admin / office only; Money, Unpaid Bills, Cost Book and Search Invoices only with money);
//  - no "Back to Website", no Home pill, no Old Home page link; every link in the menu opens (no 4xx / 5xx);
//  - Today opens Company View and is the selected entry; Share With Client only with a project picked;
//  - built slots in their group (Field › Changes = cofield tab, Field › Daily Logs = dailylog tab, Clients › Selections, crew: end of Field); reserved slots not built yet (Leads) not shown;
//  - phone bar at most 5 items, More lists the whole menu; the menu box is dark (≥ 90 % opaque);
//  - guests: no Today, Clients, Company or Tools (never the staff menu);
//  - Spanish: the new words ("Hoy", "Clientes", "Portales de clientes").
// Screenshots: NAV_SHOTS=<dir> (deviceScaleFactor 2), else <workdir>/shots/. Made-up data only; puts back the money switch,
// language and the client portal it changes / makes.
require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const { BASE, sql, sleep, SH, CO_ID, WEB_PROJ } = H;
const { check, done } = H.suite("nav");
const fs = require("fs");
const SHOTS = (process.env.NAV_SHOTS || SH).replace(/\/?$/, "/");
try { fs.mkdirSync(SHOTS, { recursive: true }); } catch (e) {}
const SIZES = {
  desktop: { viewport: { width: 1440, height: 960 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const uidOf = (email) => sql(`select id from auth.users where email = '${email}'`);
const F2 = () => uidOf("field2@rehearsal.test");

// the menu as [heading, [entry ids]] in page order (visible entries only; "" = the top, no heading)
const readMenu = (p) => p.evaluate(() => {
  const nav = document.querySelector("nav.side.ub-nav"); if (!nav) return null;
  const out = [["", []]];
  for (const e of nav.children) {
    if (!e.getClientRects().length) continue;
    if (e.classList.contains("ub-grp")) { if (!e.classList.contains("ub-empty")) out.push([e.textContent.trim(), []]); continue; }
    if (e.classList.contains("side-btn") || (e.classList.contains("ub-tool") && !e.classList.contains("ub-tools-mini"))) out[out.length - 1][1].push(e.dataset.tab || e.id);
  }
  return out.filter(([h, l]) => h || l.length);
});
const heads = (m) => m.map(([h]) => h);
const has = (m, id) => m.some(([, l]) => l.includes(id));
const groupOf = (m, id) => (m.find(([, l]) => l.includes(id)) || [null])[0];

// guests with a portal (same way as devices.cjs): a client and a sub, made for the run
const GUESTS = [["client-nav", "client", "Nora Nav"], ["sub-nav", "sub", "Sid Nav"]];
const made = [];   // [portal, user id]
let hubRefWas = null, movedFrom = null;   // movedFrom: a project another suite auto-created for the Hub project (plans auto-link, 2026-12-11)
async function makeGuest([login, kind, name]) {
  const API = process.env.NEXT_PUBLIC_SUPABASE_URL, SECRET = process.env.REHEARSAL_SECRET, email = `${login}@rehearsal.test`;
  let id = sql(`select coalesce((select id::text from auth.users where email = '${email}'), '')`);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: `${name} (${kind})` } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email, lang) values ('${id}', '${name} (${kind})', '${email}', 'en') on conflict (id) do update set lang = 'en'`);
  const owner = uidOf("owner@rehearsal.test");
  sql(`delete from contacts where company_id = '${CO_ID}' and email = '${email}'`);
  // a sub contact needs a company name (0024: kind <> 'sub' or org is not null)
  const org = kind === "sub" ? "'Nav Test Electric'" : "null";
  const contact = sql(`insert into contacts (company_id, name, org, kind, email, created_by) values ('${CO_ID}', '${name}', ${org}, '${kind}', '${email}', '${owner}') returning id`).split("\n")[0];
  linkProject();
  const pr = await H.rpc(await H.token("owner"), "portal_create", { p_contact: contact, p_projects: [WEB_PROJ] });
  if (!pr.ok) { console.log("portal_create:", pr.status, pr.msg); made.push(["", id]); return false; }
  sql(`insert into portal_users (portal_id, user_id, company_id) values ('${pr.data}', '${id}', '${CO_ID}') on conflict do nothing; select private.portal_sync('${pr.data}')`);
  made.push([pr.data, id]);
  return true;
}
// The Hub project linked to the website project (put back in cleanup): portals need it, and so do the per-project tabs
// that ask the database whether this person is on the job (Daily Log 0042, Selections 0043, Plans 0044).
function linkProject() {
  if (hubRefWas !== null) return;
  hubRefWas = sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`);
  if (!hubRefWas) {
    // an earlier suite may have opened Plans on this Hub project, which now makes a website project for it on its own;
    // borrow the link for this run (put back in cleanup) so the portal and "on the job" checks use the seeded project
    movedFrom = sql(`select coalesce((select id::text from projects where hub_ref = '${H.PROJ}' and id <> '${WEB_PROJ}' limit 1), '')`) || null;
    if (movedFrom) sql(`update projects set hub_ref = null where id = '${movedFrom}'`);
    sql(`update projects set hub_ref = '${H.PROJ}' where id = '${WEB_PROJ}'`);
  } else hubRefWas = "keep";
}
let was = null, langWas = null;
function cleanup() {
  try {
    sql(`delete from time_entries where company_id = '${CO_ID}' and notes = 'nav-one-menu rehearsal'`);
    sql(`delete from items where company_id = '${CO_ID}' and title like 'Rehearsal one-menu:%'`);
    if (was) sql(`update company_members set money = ${was === "true"} where user_id = '${F2()}'`);
    if (langWas !== null) sql(`update profiles set lang = ${langWas ? `'${langWas}'` : "null"} where email = 'office@rehearsal.test'`);
    for (const [portal, id] of made.splice(0)) {
      if (portal) sql(`delete from portals where id = '${portal}'`);
      sql(`delete from project_guests where user_id = '${id}'`); sql(`delete from profiles where id = '${id}'`); sql(`delete from auth.users where id = '${id}'`);
    }
    sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client-nav@rehearsal.test', 'sub-nav@rehearsal.test')`);
    if (hubRefWas === "") { sql(`update projects set hub_ref = null where id = '${WEB_PROJ}'`); hubRefWas = null; }
    if (movedFrom) { sql(`update projects set hub_ref = '${H.PROJ}' where id = '${movedFrom}'`); movedFrom = null; }
  } catch (e) { console.error("cleanup:", e.message); }
}

async function hub(b, who, size) {
  const p = await H.login(b, who, { stayInHub: true, deviceScaleFactor: 2, ...SIZES[size] });
  await sleep(800);
  // guests land on their own start page first; open the Hub once that has settled (a redirect can abort the first try)
  for (let i = 0; i < 3 && !/\/hub/.test(p.url()); i++) await p.goto(BASE + "/hub").catch(() => sleep(1000));
  // sign-in opens All Projects (owner 2026-12-15); the menu checks below are with a project picked, so pick PROJ again
  // (inside the visit the Hub keeps it: landing.cjs)
  await p.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, H.PROJ).catch(() => {});
  await p.reload().catch(() => {});
  await p.waitForSelector("nav.side.ub-nav", { timeout: 20000 }).catch(() => {});
  await sleep(2500);
  return p;
}

// staff roles: [login, label, expected headings, must have, must not have]
const STAFF = [
  ["owner", "owner", ["", "Project", "Clients", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "overview", "guests", "ub-nav-portals", "ub-nav-share", "punch", "ub-nav-time", "invoices", "ub-nav-bills", "ub-nav-projects", "ub-nav-subs", "ub-nav-leads", "costbook", "ub-nav-team", "ub-t-search", "ub-t-bell"], ["ub-nav-clock"]],
  ["office", "office", ["", "Project", "Clients", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "guests", "ub-nav-portals", "ub-nav-time", "ub-nav-bills", "ub-nav-leads", "costbook", "ub-nav-team", "ub-t-search"], []],
  ["field", "field", ["", "Project", "Field", "Company", "Tools"],
    ["ub-nav-today", "schedule", "punch", "ub-nav-messages", "ub-nav-clock", "photos", "guests", "ub-nav-projects", "ub-nav-subs", "ub-nav-team"],
    ["ub-nav-portals", "ub-nav-share", "ub-nav-bills", "invoices", "ub-t-search", "ub-nav-leads"]],
  ["field2", "field + money", ["", "Project", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "guests", "invoices", "ub-nav-bills", "costbook", "ub-t-search"], ["ub-nav-portals", "ub-nav-share", "ub-nav-leads"]],
];
const TEAM_WORD = { owner: "Team & Settings", office: "Company", field: "Company", field2: "Company" };

(async () => {
  const b = await H.chromium.launch();
  process.on("exit", cleanup);
  was = sql(`select money::text from company_members where user_id = '${F2()}' limit 1`);
  sql(`update company_members set money = true where user_id = '${F2()}'`);
  sql(`update company_members set money = false where user_id = '${uidOf("field@rehearsal.test")}'`);
  const errs = [];
  linkProject();

  for (const [who, label, want, must, mustNot] of STAFF) {
    // ---- computer: the whole menu with words ----
    const p = await hub(b, who, "desktop");
    const m = await readMenu(p);
    check(`${label} desktop: menu groups ${want.filter(Boolean).join(", ")} in order`, m && JSON.stringify(heads(m)) === JSON.stringify(want), m && heads(m).join(" | "));
    const missing = must.filter((id) => !has(m || [], id)), extra = mustNot.filter((id) => has(m || [], id));
    check(`${label} desktop: has every entry of the role`, !missing.length, missing.join(" "));
    check(`${label} desktop: none of the entries the role shouldn't have`, !extra.length, extra.join(" "));
    if (who !== "field" && who !== "field2") check(`${label} desktop: Today and Messages on top, From Clients & Subs under Clients`, m && m[0][0] === "" && m[0][1].join() === "ub-nav-today,ub-nav-messages" && groupOf(m, "guests") === "Clients", m && m[0][1].join(" "));
    else check(`${label} desktop: crew preset on top (Today, Schedule, Punch List, Messages, Time Clock, Site Photos), From Clients & Subs under Project`,
      m && m[0][1].join() === "ub-nav-today,schedule,punch,ub-nav-messages,ub-nav-clock,photos" && groupOf(m, "guests") === "Project", m && m[0][1].join(" "));
    const reserved = await p.locator("#ub-nav-fieldChanges, #ub-nav-dailyLogs, #ub-nav-selections").count();
    check(`${label} desktop: built slots that are tabs never show as stray links`, reserved === 0);
    // Company › Leads (/hub/leads, 0055): owner, admin and office only, next to Subcontractor Contacts
    if (who === "owner" || who === "office") check(`${label} desktop: Leads under Company, after Subcontractor Contacts`, groupOf(m || [], "ub-nav-leads") === "Company"
      && (() => { const l = (m.find(([h]) => h === "Company") || [null, []])[1]; return l.indexOf("ub-nav-leads") > l.indexOf("ub-nav-subs") && l.indexOf("ub-nav-subs") >= 0; })()
      && (await p.locator("#ub-nav-leads").getAttribute("href")) === "/hub/leads", m && JSON.stringify(m.filter(([h, l]) => h === "Company" || l.includes("ub-nav-leads"))));
    else check(`${label} desktop: no Leads link (managers only)`, (await p.locator("#ub-nav-leads").count()) === 0);
    // built slots: Field › Changes is the Hub's "cofield" tab (src/hub/cofield.ts, 0041)
    check(`${label} desktop: Changes (cofield) under Field`, groupOf(m || [], "cofield") === "Field", m && JSON.stringify(m));
    // Field › Daily Logs is the Hub's "dailylog" tab (src/hub/dailylog.ts, 0042), only for people on the job: field2 isn't
    // assigned to the project. Plans (0044) has no menu entry of its own (owner 2026-12-11: one item, Plans & Documents).
    const onJob = who !== "field2";
    check(`${label} desktop: Daily Log (dailylog) ${onJob ? "under Field" : "not shown (not on the job)"}`, onJob ? groupOf(m || [], "dailylog") === "Field" : !has(m || [], "dailylog"), m && JSON.stringify(m));
    check(`${label} desktop: one plans item: Plans & Documents under Field, no separate Plans entry`,
      groupOf(m || [], "documents") === "Field" && !has(m || [], "plans") && (await p.locator('.side-btn[data-tab="plans"], #c-plans').count()) === 0, m && JSON.stringify(m));
    // Selections (0043): Clients for owner / admin / office; the crew's no-price tab at the end of Field
    const selWant = who === "field" || who === "field2" ? "Field" : "Clients";
    if (onJob) check(`${label} desktop: Selections under ${selWant}`, groupOf(m || [], "selections") === selWant, m && JSON.stringify(m));
    else check(`${label} desktop: Selections, if shown, under Field`, !has(m || [], "selections") || groupOf(m, "selections") === "Field", m && JSON.stringify(m));
    const team = (await p.locator("#ub-nav-team .side-lbl").textContent().catch(() => "")).trim();
    check(`${label} desktop: Team entry says "${TEAM_WORD[who]}"`, team === TEAM_WORD[who], team);
    const back = await p.evaluate(() => ({ text: document.body.innerText.includes("Back to Website"), pill: !!document.getElementById("ub-home"), old: !!document.querySelector('#ub-today a[href="/home"]') }));
    check(`${label} desktop: no Back to Website, Home pill or Old Home page link`, !back.text && !back.pill && !back.old, JSON.stringify(back));
    const box = await p.evaluate(() => { const c = getComputedStyle(document.querySelector("nav.side.ub-nav")).backgroundColor.match(/[\d.]+/g) || []; return c.length > 3 ? +c[3] : c.length ? 1 : 0; });
    check(`${label} desktop: the menu is a dark box (≥ 90 % opaque)`, box >= 0.9, String(box));
    // every link in the menu answers (same session)
    const links = await p.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav a.side-btn")].map((a) => a.getAttribute("href")));
    const bad = [];
    for (const h of [...new Set(links)]) { const r = await p.request.get(BASE + h, { maxRedirects: 5 }).catch(() => null); if (!r || r.status() >= 400) bad.push(`${h} ${r ? r.status() : "x"}`); }
    check(`${label} desktop: every menu link opens (${links.length})`, links.length > 3 && !bad.length, bad.join(" "));
    if (who === "owner") {
      // Share With Client follows the picked project; Today = Company View, selected
      check("owner desktop: Share With Client shown with a project picked", await p.locator("#ub-nav-share").isVisible());
      await p.locator("#ub-nav-today").click(); await sleep(1200);
      const t = await p.evaluate(() => ({ co: document.getElementById("top-home").classList.contains("on"), cur: document.getElementById("ub-nav-today").getAttribute("aria-current"), hash: location.hash,
        ov: getComputedStyle(document.querySelector('.side-btn[data-tab="overview"]')).backgroundColor, today: !!document.querySelector("#ub-today") && getComputedStyle(document.querySelector("#ub-today")).display !== "none" }));
      check("owner desktop: Today opens Company View with the Today boxes, Today selected (not Overview)", t.co && t.cur === "page" && t.today && !/244, 241, 236/.test(t.ov), JSON.stringify(t));
      check("owner desktop: Share With Client hidden in Company View", !(await p.locator("#ub-nav-share").isVisible()));
      await p.screenshot({ path: SHOTS + "nav-owner-desktop-today.png" });
      await p.locator('.side-btn[data-tab="punch"]').click(); await sleep(800);
      check("owner desktop: another entry takes the selection from Today", (await p.locator("#ub-nav-today").getAttribute("aria-current")) !== "page");
      // a page from the menu: Messages opens in place of the Hub
      await Promise.all([p.waitForURL(/\/messages/, { timeout: 15000 }).catch(() => {}), p.locator("#ub-nav-messages").click()]);
      check("owner desktop: Messages opens from the Hub menu", /\/messages/.test(p.url()), p.url());
    }
    await p.goto(BASE + "/hub"); await sleep(2500);
    await p.screenshot({ path: SHOTS + `nav-${who}-desktop.png` });
    errs.push(...p.errs); await p.context().close();

    // ---- iPad: icon menu, the new entries are there ----
    const ip = await hub(b, who, "ipad");
    const im = await ip.evaluate(() => ["ub-nav-today", "ub-nav-messages", "ub-nav-team"].map((id) => { const e = document.getElementById(id); if (!e) return id + ":missing"; const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 ? "" : id + ":off"; }).filter(Boolean));
    check(`${label} ipad: Today, Messages and Team are in the icon menu`, !im.length, im.join(" "));
    errs.push(...ip.errs); await ip.context().close();

    // ---- phone: at most 5 in the bar, More lists everything ----
    const ph = await hub(b, who, "phone");
    const bar = await ph.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav > *")].filter((e) => e.getClientRects().length).map((e) => e.dataset.tab || e.id || e.className));
    check(`${label} phone: bottom bar has at most 5 items`, bar.length <= 5 && bar.length >= 3, bar.join(" "));
    await ph.screenshot({ path: SHOTS + `nav-${who}-phone.png` });
    await ph.locator(".ub-more").tap(); await sleep(700);
    const sheet = await readMenu(ph);
    const sh = (sheet || []).flatMap(([, l]) => l);
    const want2 = must.filter((id) => !id.startsWith("ub-t-") && (id !== "ub-nav-share" || who === "owner"));
    check(`${label} phone: More lists the whole menu`, want2.every((id) => sh.includes(id)), want2.filter((id) => !sh.includes(id)).join(" "));
    const wide = await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${label} phone: no sideways scrolling with More open`, wide <= 1, wide + "px");
    await ph.screenshot({ path: SHOTS + `nav-${who}-phone-more.png` });
    errs.push(...ph.errs); await ph.context().close();
  }

  // ---- Spanish: the new words ----
  langWas = sql(`select coalesce(lang, '') from profiles where email = 'office@rehearsal.test'`);
  sql(`update profiles set lang = 'es' where email = 'office@rehearsal.test'`);
  const es = await hub(b, "office", "desktop");
  const em = await readMenu(es);
  const words = await es.evaluate(() => ["ub-nav-today", "ub-nav-portals", "ub-nav-share"].map((id) => (document.querySelector("#" + id + " .side-lbl") || {}).textContent));
  check("Spanish office: headings Proyecto, Clientes, Campo …", em && heads(em).includes("Clientes") && !heads(em).includes("Clients"), em && heads(em).join(" | "));
  check("Spanish office: Hoy, Portales de clientes, Compartir con el cliente", words.join("|") === "Hoy|Portales de clientes|Compartir con el cliente", words.join("|"));
  const of = await es.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav .ub-x .side-lbl")].filter((e) => e.getClientRects().length && getComputedStyle(e).position === "static" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  check("Spanish office: every new menu word fits", !of.length, of.join(" | "));
  errs.push(...es.errs); await es.context().close();
  sql(`update profiles set lang = ${langWas ? `'${langWas}'` : "null"} where email = 'office@rehearsal.test'`); langWas = null;

  // ---- guests (Portals): never the staff menu ----
  for (const g of GUESTS) {
    if (!check(`${g[1]} portal made for the run`, await makeGuest(g))) continue;
    const who = g[0];
    for (const size of ["desktop", "phone"]) {
      const g = await hub(b, who, size);
      const gm = (await readMenu(g)) || [];
      const all = gm.flatMap(([, l]) => l);
      const staffOnly = ["ub-nav-today", "ub-nav-portals", "ub-nav-share", "ub-nav-team", "ub-nav-bills", "ub-nav-subs"].filter((id) => all.includes(id));
      check(`${who} ${size}: guest menu, no Today / Clients / Company / Tools`, /\/hub/.test(g.url()) && !staffOnly.length && !heads(gm).some((h) => /Clients|Company|Tools/.test(h)), heads(gm).join(" | ") + " " + staffOnly.join(" "));
      if (size === "phone") { const bar = await g.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav > *")].filter((e) => e.getClientRects().length).length); check(`${who} phone: bottom bar has at most 5 items`, bar <= 5, String(bar)); }
      await g.screenshot({ path: SHOTS + `nav-${who}-${size}.png` });
      if (size === "desktop") {
        await g.goto(BASE + "/messages"); await sleep(1200);
        check(`${who}: website pages keep the guest menu (never the staff one menu)`, (await g.locator("#ubm").count()) === 0 && (await g.locator(".gside").count()) === 1);
      }
      errs.push(...g.errs); await g.context().close();
    }
  }

  // ---- step 3 (owner 2026-12-11): one menu. The website's Main menu is gone; its old addresses open places in the Hub ----
  const ONE = (process.env.ONE_MENU_SHOTS || SHOTS + "one-menu/").replace(/\/?$/, "/");
  try { fs.mkdirSync(ONE, { recursive: true }); } catch (e) {}
  const onPage = (p) => p.evaluate(() => ({
    one: !!document.getElementById("ubm") && document.getElementById("ubm").getClientRects().length > 0,
    old: document.querySelectorAll(".gside,.gnav,.gs-me,#ub-hub").length,
    main: [...document.querySelectorAll("#ubm .ubm-h, .gside h2, .gside .gs-h")].some((h) => /^\s*Main\s*$/i.test(h.textContent)),
    clocks: document.querySelectorAll("#ub-clock").length, asks: document.querySelectorAll("#ub-ask").length,
    home: document.querySelectorAll('#ubm a[href="/home"], #ubm a[href="/my-work"], #ubm a[href="/plans"], #ubm a[href="/daily-logs"]').length }));
  // a crew day yesterday on the job, so All Jobs has a row (taken out again below)
  const NAV_TAG = "nav-one-menu rehearsal";
  const dropEntry = () => sql(`delete from time_entries where company_id = '${CO_ID}' and notes = '${NAV_TAG}'`);
  dropEntry();
  // two made-up items for the owner (one overdue), so My Work in Today has rows; taken out below
  const OWNER = uidOf("owner@rehearsal.test");
  const dropItems = () => sql(`delete from items where company_id = '${CO_ID}' and title like 'Rehearsal one-menu:%'`);
  dropItems();
  sql(`insert into items (company_id, project_id, title, status, due_date, assignee_ids) values
    ('${CO_ID}', '${WEB_PROJ}', 'Rehearsal one-menu: confirm window order', 'todo', (now() at time zone 'America/Denver')::date - 2, array['${OWNER}']::uuid[]),
    ('${CO_ID}', '${WEB_PROJ}', 'Rehearsal one-menu: send framing photos', 'todo', (now() at time zone 'America/Denver')::date + 3, array['${OWNER}']::uuid[])`);
  sql(`insert into time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, notes) values
    ('${CO_ID}', '${F2()}', '${H.PROJ}', 'Granite Ridge', (((now() at time zone 'America/Denver')::date - 1) + time '08:00') at time zone 'America/Denver',
     (((now() at time zone 'America/Denver')::date - 1) + time '12:00') at time zone 'America/Denver', 0, '${NAV_TAG}')`);
  for (const size of ["desktop", "phone"]) {
    const o = await hub(b, "owner", size);
    await o.evaluate((pr) => localStorage.setItem("ubp-project", pr), H.PROJ);
    await o.goto(BASE + "/hub#overview"); await o.waitForSelector("nav.side.ub-nav", { timeout: 20000 }).catch(() => {}); await sleep(2500);
    if (size === "phone") { await o.locator(".ub-more").tap().catch(() => {}); await sleep(600); }
    await o.screenshot({ path: ONE + `hub-menu-${size}.png` });
    // old addresses
    for (const old of ["/home", "/my-work"]) {
      await o.goto(BASE + old); await o.waitForSelector("#ub-mywork", { timeout: 20000 }).catch(() => {}); await sleep(1500);
      const r = await o.evaluate(() => ({ path: location.pathname + location.search, today: (document.getElementById("ub-nav-today") || {}).ariaCurrent || (document.getElementById("ub-nav-today") && document.getElementById("ub-nav-today").getAttribute("aria-current")), work: !!document.querySelector("#ub-mywork [data-work]") || !!document.querySelector("#ub-mywork"), co: localStorage.getItem("ubp-project") }));
      check(`owner ${size}: ${old} opens Today in the Hub with My Work`, r.path === "/hub" && r.today === "page" && r.work && r.co === "__company", JSON.stringify(r));
      const secs = await o.evaluate(() => [...document.querySelectorAll("#ub-mywork [data-work]")].map((e) => e.dataset.work + ":" + e.querySelectorAll("a").length));
      check(`owner ${size}: My Work shows the person's items (overdue, assigned to me)`, secs.some((x) => /^overdue:[1-9]/.test(x)) && secs.some((x) => /^mine:[1-9]/.test(x)), secs.join(" "));
      if (old === "/home") await o.screenshot({ path: ONE + `today-my-work-${size}.png` });
    }
    await o.goto(BASE + "/plans?ref=" + encodeURIComponent(H.PROJ)); await o.waitForSelector("#v-documents:not([hidden])", { timeout: 20000 }).catch(() => {}); await sleep(1500);
    const pl = await o.evaluate(() => ({ url: location.pathname + location.search + location.hash, shown: !!document.querySelector("#v-documents") && !document.querySelector("#v-documents").hidden, pr: localStorage.getItem("ubp-project") }));
    check(`owner ${size}: an old /plans?ref= link opens Plans & Documents for that project`, pl.url === "/hub#documents" && pl.shown && pl.pr === H.PROJ, JSON.stringify(pl));
    await o.screenshot({ path: ONE + `plans-link-${size}.png` });
    await o.goto("about:blank"); await o.goto(BASE + "/plans"); await o.waitForSelector("#v-documents:not([hidden])", { timeout: 20000 }).catch(() => {}); await sleep(1200);
    check(`owner ${size}: /plans opens Plans & Documents`, /\/hub#documents$/.test(o.url()) && (await o.locator("#v-documents").isVisible()), o.url());
    await o.goto("about:blank"); await o.goto(BASE + "/daily-logs"); await o.waitForSelector("#v-dailylog [data-dl-all]", { timeout: 20000 }).catch(() => {}); await sleep(2500);
    const dl = await o.evaluate(() => ({ url: location.pathname + location.search + location.hash, all: (document.querySelector("#v-dailylog [data-dl-all]") || { getAttribute: () => "" }).getAttribute("aria-pressed"), rows: document.querySelectorAll("#v-dailylog .ub-dl-li[data-job]").length }));
    check(`owner ${size}: /daily-logs opens the Daily Log's All Jobs view (every job)`, dl.url === "/hub#dailylog" && dl.all === "true" && dl.rows > 0, JSON.stringify(dl));
    await o.screenshot({ path: ONE + `daily-log-all-jobs-${size}.png` });
    if (size === "desktop") {
      // a row opens that job's day in the Daily Log
      await o.locator("#v-dailylog .ub-dl-li[data-job]").first().click().catch(() => {}); await sleep(2500);
      check("owner desktop: an All Jobs row opens that job's Daily Log", /#dailylog/.test(o.url()) && (await o.locator("#v-dailylog [data-dl-all]").getAttribute("aria-pressed").catch(() => "")) === "false", o.url());
    }
    // website pages and stand-alone Hub pages: the one menu, no website menu, one clock and one Ask
    for (const path of ["/messages", "/time", "/projects", "/portals", "/assistant", "/settings/me", "/settings/company", "/hub/bills", "/hub/subs", "/hub/leads", "/hub/costbook", "/hub/estimate"]) {
      await o.goto(BASE + path); await sleep(path.startsWith("/hub/") ? 2500 : 1500);
      const r = await onPage(o);
      check(`owner ${size}: ${path} has the one menu (no website menu, no Main, no back pill), one clock, one Ask`, r.one && !r.old && !r.main && !r.home && r.clocks === 1 && r.asks === (path === "/assistant" ? r.asks : 1), JSON.stringify(r));
      if (path === "/hub/bills") await o.screenshot({ path: ONE + `unpaid-bills-${size}.png` });
    }
    if (size === "desktop") {
      // Tools on a website page open the tool in the Hub
      await o.goto(BASE + "/messages"); await sleep(1200);
      const t = await o.locator("#ubm-t-search").getAttribute("href");
      check("owner desktop: Search Invoices on a website page opens it in the Hub", t === "/hub?tool=search", String(t));
      // Today on a website page goes to Company View
      check("owner desktop: Today on a website page links to Today", (await o.locator("#ubm-today").getAttribute("href")) === "/hub?go=today");
      check("owner desktop: Messages is the selected entry on /messages", (await o.locator("#ubm-messages").getAttribute("aria-current")) === "page");
    } else {
      await o.goto(BASE + "/time"); await sleep(1200);   // (Messages opens its "Before you start" note the first time)
      const bar = await o.evaluate(() => [...document.querySelectorAll("#ubm .ubm-a.ubm-main, #ubm .ubm-more")].filter((e) => e.getClientRects().length).length);
      check("owner phone: website page bottom bar has at most 5 items", bar >= 3 && bar <= 5, String(bar));
      await o.locator(".ubm-more").tap(); await sleep(600);
      check("owner phone: More opens the whole menu", await o.locator("#ubm-team").isVisible());
      const wide = await o.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check("owner phone: no sideways scrolling with More open", wide <= 1, wide + "px");
    }
    errs.push(...o.errs); await o.context().close();
  }
  dropEntry(); dropItems();
  // field crew: /daily-logs is not theirs; their phone bar keeps its preset (Schedule, Punch, Time, Messages)
  {
    const f = await hub(b, "field", "phone");
    const r = await f.request.get(BASE + "/daily-logs", { maxRedirects: 0 });
    // not found (the page is drawn inside the streamed site shell, so the status can be 200): never sent on to All Jobs
    check("field: /daily-logs → not found (managers only), never sent on to All Jobs", r.status() !== 307 && r.status() !== 308 && !/dl=all/.test(r.headers()["location"] || "") && !/\/hub\?dl=all/.test(await r.text()), String(r.status()));
    await f.goto(BASE + "/messages"); await sleep(1500);
    const main = await f.evaluate(() => [...document.querySelectorAll("#ubm .ubm-a.ubm-main")].filter((e) => e.getClientRects().length).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((e) => e.id));
    check("field phone: crew preset on website pages too (Schedule, Punch List, Clock, Messages, left to right as in the Hub)", main.join() === "ubm-schedule,ubm-punch,ubm-clock,ubm-messages", main.join());
    const money = await f.evaluate(() => document.querySelectorAll("#ubm-bills,#ubm-invoices,#ubm-draws,#ubm-t-search").length);
    check("field phone: nothing that needs money access", money === 0, String(money));
    errs.push(...f.errs); await f.context().close();
  }
  // personal menus keep working: an old saved choice (hide Plans) hides Plans & Documents in the one menu
  {
    const uid = uidOf("office@rehearsal.test");
    const before = sql(`select coalesce((select prefs::text from user_preferences where user_id = '${uid}'), '')`);
    sql(`insert into user_preferences (user_id, prefs) values ('${uid}', '{"menu":{"hidden":["/plans"],"order":[]}}') on conflict (user_id) do update set prefs = coalesce(user_preferences.prefs, '{}'::jsonb) || '{"menu":{"hidden":["/plans"],"order":[]}}'::jsonb`);
    try {
      const of = await hub(b, "office", "desktop");
      const m = (await readMenu(of)) || [];
      check("office: an old saved 'hide Plans' hides Plans & Documents in the Hub menu", !has(m, "documents"), JSON.stringify(m));
      await of.goto(BASE + "/messages"); await sleep(1200);
      check("…and in the menu on website pages", (await of.locator("#ubm-documents").count()) === 0 && (await of.locator("#ubm-messages").count()) === 1);
      errs.push(...of.errs); await of.context().close();
    } finally {
      if (before) sql(`update user_preferences set prefs = '${before.replace(/'/g, "''")}'::jsonb where user_id = '${uid}'`);
      else sql(`delete from user_preferences where user_id = '${uid}'`);
    }
  }

  check("no page errors", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  cleanup(); was = null;
  done();
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });
