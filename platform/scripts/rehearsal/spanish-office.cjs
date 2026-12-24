// Rehearsal: the app in Spanish, step 2 — office & money screens (plan docs/adr/plan-spanish.md, built 2026-12-08).
// Owner, office and field fake staff set to Spanish (profiles.lang = 'es') open every step-2 screen on a computer and on
// a phone (390x844): Hub Overview, Invoices, Estimates, Budget, Documents, Draws, Change orders, Closeout, Job Cost,
// the Hub's settings and invoice/draw forms; on the website Needs Your Call (assistant suggestions), Team, My settings,
// Assistant settings, Reminder keys, Review time, Client hours, Job pins, Portals and Client & sub views. The field
// worker runs twice: without and with "Can handle money". Each screen fails on: fixed English words left over (any
// phrase of src/lib/i18n/en.ts that is different in Spanish), raw word keys (a missing word), buttons or table headers
// whose words don't fit, broken images, page errors, and a page language other than es. Then one screen in English
// checks nothing changed for English users. What people typed (the project's own records) is never counted as English.
// Fake data only. Screenshots: $REHEARSAL_DIR/shots/spanish-office/.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/spanish-office/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q], { maxBuffer: 256 << 20 }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PROJ = "103-granite-ridge", WHO = ["owner", "office", "field"];
const HUB_TABS = ["overview", "invoices", "estimates", "budget", "documents", "draws", "changes", "closeout"];
const MONEY_TABS = ["invoices", "estimates", "budget", "draws", "jobcost"];
fs.mkdirSync(SH, { recursive: true });

// ---- the word lists (one "key": "value", line each) ----
const read = (f) => { const out = {}; const s = fs.readFileSync(path.join(__dirname, "../../src/lib/i18n", f), "utf8");
  for (const m of s.matchAll(/^\s*"([^"]+)":\s*("(?:[^"\\]|\\.)*"),?\s*$/gm)) out[m[1]] = JSON.parse(m[2]); return out; };
const EN = read("en.ts"), ES = read("es.ts");
const esAll = new Set(Object.values(ES));
const ALLOW = new Set(["RFI", "RFIs", "CSV", "PDF", "Google", "Dropbox", "QuickBooks", "Notion", "Ultra Builders", "OK", "Total", "No", "Plan", "Final", "EN", "ES",
  "English", "Español", "Project Hub", "CO", "CO #", "Sub", "Email", "Admin", "Status", "Personal"]);
const LEFT = [];
for (const [k, en] of Object.entries(EN)) {
  if (ES[k] === en || esAll.has(en) || ALLOW.has(en) || /<|^\W*$/.test(en) || en.replace(/\{\w+\}/g, "").replace(/[^A-Za-z]/g, "").length < 3) continue;
  const rx = "^" + en.trim().split(/(\{\w+\})/).map((p) => p === "{n}" ? "\\d[\\d,]*" : /^\{\w+\}$/.test(p) ? ".+?" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$";
  LEFT.push({ k, en, rx });
}
const KEY_RX = "\\b(?:hub|nav|qs|login|invite|onb|nf|err|hello|home|cal|onclock|flag|work|kind|status|pri|tp|time|crew|remind|lang|portals|off)\\.[a-z][A-Za-z]*(?:\\.[A-Za-z0-9_]+)*\\b";

// The project's own records (what people typed) are data, never "English left over". Stored choice words that the page
// shows through a word list (payment method, funding source, discipline, estimate type, project type) stay counted.
const SHOWN_CODES = new Set(Object.entries(EN).filter(([k]) => /^hub\.m\.(pm|src|disc|et|pt)\./.test(k)).map(([, v]) => v));
function dataTexts() {
  const out = new Set();
  const walk = (v) => { if (typeof v === "string") { const t = v.replace(/\s+/g, " ").trim(); if (t && t.length < 200 && !SHOWN_CODES.has(t)) out.add(t); } else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  for (const line of sql(`select data from hub_docs where path = 'projects/${PROJ}' or path like 'projects/${PROJ}/%' or path like 'company/%'`).split("\n")) { try { walk(JSON.parse(line)); } catch (e) {} }
  for (const n of sql(`select coalesce(full_name,'') || '|' || coalesce(email,'') from profiles`).split("\n")) n.split("|").forEach((x) => x && out.add(x));
  for (const n of sql(`select name from companies union select name from projects`).split("\n")) if (n) out.add(n);
  // the assistant's suggestions (cards on /assistant): summary, reason and source are written by the assistant (the
  // model), not by the app, so they are data too (e.g. "Set billStatus to open" left by the assistant suite earlier)
  for (const line of sql(`select json_build_array(summary, reason, source) from assistant_proposals`).split("\n")) { try { walk(JSON.parse(line)); } catch (e) {} }
  return [...out];
}
const DATA = dataTexts();

async function scan(p, label, extraAllow = []) {
  const r = await p.evaluate(({ LEFT, KEY_RX, extraAllow, DATA }) => {
    const data = new Set(DATA);
    const vis = (el) => { if (!el || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity !== 0; };
    const texts = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const t = n.nodeValue.replace(/\s+/g, " ").trim(); const el = n.parentElement;
      if (t && el && !el.closest("script,style,noscript,input,textarea,[contenteditable]") && vis(el.closest("select") || el)) texts.push(t); }
    document.querySelectorAll("[aria-label],[placeholder],[title],[data-tip]").forEach((el) => { if (!vis(el) && !el.closest("nav,header,.side")) return;
      ["aria-label", "placeholder", "title", "data-tip"].forEach((a) => { const v = el.getAttribute(a); if (v) texts.push(v.trim()); }); });
    document.querySelectorAll("button,h1,h2,h3,th,label,.chip,.pill,.btn,option").forEach((el) => { if (vis(el.closest("select") || el)) { const t = (el.innerText || el.textContent).replace(/\s+/g, " ").trim(); if (t && t.length < 120) texts.push(t); } });
    const rx = LEFT.map((x) => [x, new RegExp(x.rx)]), krx = new RegExp(KEY_RX);
    const left = new Set(), keys = new Set();
    for (const t of texts) {
      if (data.has(t) || extraAllow.some((a) => t.includes(a))) continue;
      for (const [x, r] of rx) if (r.test(t)) left.add(x.en + " [" + x.k + "]");
      const m = t.match(krx); if (m) keys.add(m[0]);
    }
    // buttons and table headers whose words don't fit (the words themselves stick out of the box)
    const over = [];
    document.querySelectorAll("button,a.btn,.chip,.side-btn,.gs-a,.gnav a,.gnav button,th,.seg > *").forEach((b) => {
      if (!vis(b) || b.scrollWidth <= b.clientWidth + 1 || !b.innerText.trim()) return;
      const cs = getComputedStyle(b); if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.textOverflow === "ellipsis") return;
      const box = b.getBoundingClientRect(), tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let out = false;
      for (let n; (n = tw.nextNode());) {
        const el = n.parentElement;
        if (!n.nodeValue.trim() || !vis(el) || el.closest("[class*=badge],.side-n") || /absolute|fixed/.test(getComputedStyle(el).position)) continue;
        const rr = document.createRange(); rr.selectNodeContents(n); const q = rr.getBoundingClientRect();
        if (q.width && (q.right > box.right + 1 || q.left < box.left - 1)) out = true;
      }
      if (out) over.push(b.innerText.replace(/\s+/g, " ").trim().slice(0, 40) + " (" + b.scrollWidth + ">" + b.clientWidth + ")");
    });
    const broken = [...document.images].filter((i) => vis(i) && i.complete && i.getAttribute("src") && i.naturalWidth === 0).map((i) => i.getAttribute("src").slice(0, 60));
    return { left: [...left], keys: [...keys], over, broken, lang: document.documentElement.lang };
  }, { LEFT, KEY_RX, extraAllow, DATA });
  check(`${label}: no English left`, !r.left.length, r.left.slice(0, 8).join(" | "));
  check(`${label}: no missing words (raw keys)`, !r.keys.length, r.keys.slice(0, 8).join(" | "));
  check(`${label}: buttons and headers fit their words`, !r.over.length, r.over.slice(0, 6).join(" | "));
  check(`${label}: no broken images`, !r.broken.length, r.broken.join(" | "));
  check(`${label}: page language is es`, r.lang === "es", r.lang);
  check(`${label}: no page errors`, !p.errs.length, p.errs.join(" | ").slice(0, 300));
  p.errs.length = 0;
  return r;
}
const shot = (p, name) => p.screenshot({ path: SH + name + ".png" }).catch(() => {});

async function login(b, who, phone) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1300, height: 900 } });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = require("./steady.cjs")(await c.newPage()); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("dialog", (d) => d.dismiss().catch(() => {}));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|time/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub since 2026-12-09; start from Home so a following "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/home"); await sleep(300); }
  p.who = who;
  return p;
}
const setLang = (who, l = "es") => who && sql(`update profiles set lang = '${l}' where id = (select id from auth.users where email = '${who}@rehearsal.test')`);
async function go(p, url) { setLang(p.who); await p.goto(BASE + url); await sleep(1300); }
async function hub(p, tab) {
  if (p.url().includes("/hub")) await p.goto("about:blank");
  setLang(p.who); await p.goto(BASE + "/hub#" + tab); await p.waitForSelector(`#v-${tab}:not([hidden])`, { timeout: 20000 }).catch(() => {}); await sleep(1800);
}
const tabShown = (p, tab) => p.evaluate((t) => { const b = document.querySelector(`.side-btn[data-tab="${t}"]`); return !!b && !!b.getClientRects().length && getComputedStyle(b).display !== "none"; }, tab);
async function modal(p, sel, label, name) {
  const b = p.locator(sel).first(); if (!(await b.count()) || !(await b.isVisible())) { check(`${label}: button is there`, false, sel); return; }
  await b.click(); await sleep(700);
  await scan(p, label); await shot(p, name);
  await p.keyboard.press("Escape"); await sleep(400);
}

(async () => {
  const FIELD_ID = sql(`select id from auth.users where email = 'field@rehearsal.test'`);
  const CO_ID = sql(`select company_id from company_members where user_id = '${FIELD_ID}' limit 1`);
  const moneyBefore = sql(`select money from company_members where user_id = '${FIELD_ID}' and company_id = '${CO_ID}'`);
  const WEB_PROJ = sql(`select id from projects where company_id = '${CO_ID}' order by (hub_ref is null), created_at limit 1`);
  sql(`update profiles set lang = 'es' where id in (select id from auth.users where email in (${WHO.map((w) => `'${w}@rehearsal.test'`).join(",")}))`);
  const b = await chromium.launch();
  try {
    for (const phone of [false, true]) {
      const dev = phone ? "phone" : "desktop";
      // ---- owner: every step-2 screen ----
      const o = await login(b, "owner", phone);
      for (const tab of [...HUB_TABS, "jobcost"]) {
        await hub(o, tab);
        await scan(o, `Hub ${tab} (owner, ${dev})`); await shot(o, `hub-${tab}-${dev}`);
      }
      // the shown words are Spanish; a stored code stays English (only the label changes)
      await hub(o, "invoices");
      const th = await o.evaluate(() => [...document.querySelectorAll("#v-invoices th")].map((x) => x.textContent.trim()).join(", "));
      check(`Hub invoice table headers are Spanish (${dev})`, /Proveedor/.test(th) && /Estado/.test(th), th.slice(0, 160));
      if (!phone) {
        await modal(o, "#btn-add-inv", "Hub new invoice form (owner)", "hub-invoice-form-desktop");
        await hub(o, "draws"); await modal(o, "#btn-add-draw", "Hub new draw form (owner)", "hub-draw-form-desktop");
        await hub(o, "overview"); await modal(o, "#ub-projset", "Hub project settings (owner)", "hub-settings-desktop");
      }
      const web = ["/assistant", "/time/reminders", "/settings/company", "/settings/me", "/settings/assistant", "/settings/push-keys", "/time/review", "/time/report", "/time/sites", "/portals"];
      if (WEB_PROJ) web.push(`/projects/${WEB_PROJ}/client-view`);
      for (const u of web) {
        await go(o, u);
        if (new URL(o.url()).pathname !== u) { console.log(`note: ${u} sent the owner to ${new URL(o.url()).pathname} (screen turned off here)`); continue; }
        await scan(o, `${u} (owner, ${dev})`, ["@rehearsal.test"]); await shot(o, u.replace(/\W+/g, "-").replace(/^-/, "") + "-" + dev);
      }
      if (!phone) {
        await go(o, "/time/report?p=" + encodeURIComponent(PROJ) + "&all=1");
        await scan(o, "/time/report with a job (owner)", ["@rehearsal.test"]); await shot(o, "time-report-job-desktop");
        if (WEB_PROJ) {
          await go(o, `/projects/${WEB_PROJ}/client-view`);
          const add = o.locator("button", { hasText: "Compartir una vista" }).first();
          if (await add.count()) { await add.click(); await sleep(500); await scan(o, "Share a view form (owner)"); await shot(o, "client-view-form-desktop"); }
        }
      }
      await o.context().close();

      // ---- office ----
      const of = await login(b, "office", phone);
      for (const tab of ["overview", "invoices", "draws", "changes", "jobcost"]) { await hub(of, tab); await scan(of, `Hub ${tab} (office, ${dev})`); }
      for (const u of ["/settings/company", "/settings/me", "/time/review", "/portals"]) { await go(of, u); await scan(of, `${u} (office, ${dev})`, ["@rehearsal.test"]); }
      await of.context().close();

      // ---- field, without and with "Can handle money" ----
      for (const money of [false, true]) {
        sql(`update company_members set money = ${money} where user_id = '${FIELD_ID}' and company_id = '${CO_ID}'`);
        const f = await login(b, "field", phone), tag = `field${money ? ", money on" : ""}, ${dev}`;
        await hub(f, "overview"); await scan(f, `Hub overview (${tag})`); await shot(f, `hub-overview-field${money ? "-money" : ""}-${dev}`);
        await hub(f, "changes"); await scan(f, `Hub change orders (${tag})`);
        await hub(f, "closeout"); await scan(f, `Hub closeout (${tag})`);
        await hub(f, "documents"); await scan(f, `Hub documents (${tag})`);
        if (money) { await hub(f, "invoices"); await scan(f, `Hub invoices (${tag})`); await hub(f, "draws"); await scan(f, `Hub draws (${tag})`); }
        else {
          await hub(f, "overview");
          const shown = []; for (const t of MONEY_TABS) if (await tabShown(f, t)) shown.push(t);
          check(`Field without money sees no money tabs (${dev})`, !shown.length, shown.join(", "));
        }
        await go(f, "/settings/me"); await scan(f, `/settings/me (${tag})`, ["@rehearsal.test"]);
        await go(f, "/settings/company"); await scan(f, `/settings/company (${tag})`, ["@rehearsal.test"]);
        await f.context().close();
      }
    }

    // ---- nothing changes for English users ----
    setLang("owner", "en");
    const e = await login(b, "owner", false); e.who = null;
    await e.goto(BASE + "/hub#invoices"); await e.waitForSelector("#v-invoices:not([hidden])", { timeout: 20000 }).catch(() => {}); await sleep(1800);
    const enTh = await e.evaluate(() => [...document.querySelectorAll("#v-invoices th")].map((x) => x.textContent.trim()).join(", "));
    check("English owner: Hub invoices read as before", /Vendor \/ description/.test(enTh) && /Status/.test(enTh) && await e.evaluate(() => document.documentElement.lang) === "en", enTh.slice(0, 160));
    await e.goto(BASE + "/settings/company"); await sleep(1200);
    const enTxt = await e.locator("body").innerText();
    check("English owner: Team page reads as before", /What each role can do/.test(enTxt) && !/Qué puede hacer/.test(enTxt));
    await e.goto(BASE + "/time/review"); await sleep(1200);
    check("English owner: Review time reads as before", /Review time/.test(await e.locator("body").innerText()));
    check("English owner: no page errors", !e.errs.length, e.errs.join(" | ").slice(0, 300));
    await shot(e, "english-review-desktop");
  } finally {
    sql(`update company_members set money = ${moneyBefore === "t" ? "true" : "false"} where user_id = '${FIELD_ID}' and company_id = '${CO_ID}'`);
    sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in (${WHO.map((w) => `'${w}@rehearsal.test'`).join(",")}))`);
    await b.close();
  }
  const pass = res.filter(Boolean).length;
  console.log(`\n${pass}/${res.length} passed`); process.exit(pass === res.length ? 0 : 1);
})().catch((e) => { console.error(e); try { sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test'))`); } catch (x) {} process.exit(1); });
