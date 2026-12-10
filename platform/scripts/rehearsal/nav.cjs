// Rehearsal: one app, one menu (plan docs/plans/navigation.md, approved 2026-12-09; menu from src/lib/menu-def.ts).
// Grows with each build step. Step 2: the Project Hub's side menu is the whole menu.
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
let hubRefWas = null;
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
  if (!hubRefWas && !sql(`select 1 from projects where hub_ref = '${H.PROJ}'`)) sql(`update projects set hub_ref = '${H.PROJ}' where id = '${WEB_PROJ}'`); else hubRefWas = "keep";
}
let was = null, langWas = null;
function cleanup() {
  try {
    if (was) sql(`update company_members set money = ${was === "true"} where user_id = '${F2()}'`);
    if (langWas !== null) sql(`update profiles set lang = ${langWas ? `'${langWas}'` : "null"} where email = 'office@rehearsal.test'`);
    for (const [portal, id] of made.splice(0)) {
      if (portal) sql(`delete from portals where id = '${portal}'`);
      sql(`delete from project_guests where user_id = '${id}'`); sql(`delete from profiles where id = '${id}'`); sql(`delete from auth.users where id = '${id}'`);
    }
    sql(`delete from contacts where company_id = '${CO_ID}' and email in ('client-nav@rehearsal.test', 'sub-nav@rehearsal.test')`);
    if (hubRefWas === "") { sql(`update projects set hub_ref = null where id = '${WEB_PROJ}'`); hubRefWas = null; }
  } catch (e) { console.error("cleanup:", e.message); }
}

async function hub(b, who, size) {
  const p = await H.login(b, who, { stayInHub: true, deviceScaleFactor: 2, ...SIZES[size] });
  await sleep(800);
  // guests land on their own start page first; open the Hub once that has settled (a redirect can abort the first try)
  for (let i = 0; i < 3 && !/\/hub/.test(p.url()); i++) await p.goto(BASE + "/hub").catch(() => sleep(1000));
  await p.waitForSelector("nav.side.ub-nav", { timeout: 20000 }).catch(() => {});
  await sleep(2500);
  return p;
}

// staff roles: [login, label, expected headings, must have, must not have]
const STAFF = [
  ["owner", "owner", ["", "Project", "Clients", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "overview", "guests", "ub-nav-portals", "ub-nav-share", "punch", "ub-nav-time", "invoices", "ub-nav-bills", "ub-nav-projects", "ub-nav-subs", "costbook", "ub-nav-team", "ub-t-search", "ub-t-bell"], ["ub-nav-clock"]],
  ["office", "office", ["", "Project", "Clients", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "guests", "ub-nav-portals", "ub-nav-time", "ub-nav-bills", "costbook", "ub-nav-team", "ub-t-search"], []],
  ["field", "field", ["", "Project", "Field", "Company", "Tools"],
    ["ub-nav-today", "schedule", "punch", "ub-nav-messages", "ub-nav-clock", "photos", "guests", "ub-nav-projects", "ub-nav-subs", "ub-nav-team"],
    ["ub-nav-portals", "ub-nav-share", "ub-nav-bills", "invoices", "ub-t-search"]],
  ["field2", "field + money", ["", "Project", "Field", "Money", "Company", "Tools"],
    ["ub-nav-today", "ub-nav-messages", "guests", "invoices", "ub-nav-bills", "costbook", "ub-t-search"], ["ub-nav-portals", "ub-nav-share"]],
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
    const reserved = await p.locator("#ub-nav-fieldChanges, #ub-nav-dailyLogs, #ub-nav-selections, #ub-nav-leads").count();
    check(`${label} desktop: reserved slots not shown as stray links (Leads not built)`, reserved === 0);
    // built slots: Field › Changes is the Hub's "cofield" tab (src/hub/cofield.ts, 0041)
    check(`${label} desktop: Changes (cofield) under Field`, groupOf(m || [], "cofield") === "Field", m && JSON.stringify(m));
    // Field › Daily Logs is the Hub's "dailylog" tab (src/hub/dailylog.ts, 0042); Plans (0044) right after Plans &
    // Documents. Both only for people on the job: field2 isn't assigned to the project, so neither shows for them.
    const onJob = who !== "field2";
    check(`${label} desktop: Daily Log (dailylog) ${onJob ? "under Field" : "not shown (not on the job)"}`, onJob ? groupOf(m || [], "dailylog") === "Field" : !has(m || [], "dailylog"), m && JSON.stringify(m));
    check(`${label} desktop: Plans ${onJob ? "under Field after Plans & Documents" : "not shown (not on the job)"}`,
      onJob ? groupOf(m || [], "plans") === "Field" && m.find(([h]) => h === "Field")[1].indexOf("plans") === m.find(([h]) => h === "Field")[1].indexOf("documents") + 1 : !has(m || [], "plans"), m && JSON.stringify(m));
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
      errs.push(...g.errs); await g.context().close();
    }
  }

  check("no page errors", !errs.length, errs.slice(0, 3).join(" | "));
  await b.close();
  cleanup(); was = null;
  done();
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });
