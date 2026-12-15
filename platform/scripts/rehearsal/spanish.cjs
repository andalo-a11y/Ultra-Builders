// Rehearsal: the app in Spanish, step 1 (plan docs/adr/plan-spanish.md, approved 2026-12-07).
// Owner, office and field fake staff set to Spanish (profiles.lang = 'es') open every step-1 screen on a computer and
// on a phone (390x844). Each screen fails on: fixed English words left over (any phrase of src/lib/i18n/en.ts that is
// different in Spanish, shown as a whole text or label), raw word keys (a missing word), page errors, and buttons whose
// words don't fit. Then the owner switches back to English from the account menu and the app is English again.
// Fake data only. Screenshots: $REHEARSAL_DIR/shots/spanish/.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/spanish/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PROJ = "103-granite-ridge", WHO = ["owner", "office", "field"], RFI_SUBJ = "Prueba ES: tamaño del bolsillo de viga";
fs.mkdirSync(SH, { recursive: true });

// ---- the word lists (one "key": "value", line each) ----
const read = (f) => { const out = {}; const s = fs.readFileSync(path.join(__dirname, "../../src/lib/i18n", f), "utf8");
  for (const m of s.matchAll(/^\s*"([^"]+)":\s*("(?:[^"\\]|\\.)*"),?\s*$/gm)) out[m[1]] = JSON.parse(m[2]); return out; };
const EN = read("en.ts"), ES = read("es.ts");
const esAll = new Set(Object.values(ES));
// Words that are the same in both languages or are names: never a "leftover".
const ALLOW = new Set(["RFI", "RFIs", "CSV", "PDF", "Google", "Dropbox", "QuickBooks", "Notion", "Ultra Builders", "OK", "Total", "No", "Plan", "Final", "EN", "ES", "English", "Español"]);
// English phrases to look for: different in Spanish, no HTML, at least 3 letters. {n}-style blanks match anything.
const LEFT = [];
for (const [k, en] of Object.entries(EN)) {
  if (ES[k] === en || esAll.has(en) || ALLOW.has(en) || /<|^\W*$/.test(en) || en.replace(/\{\w+\}/g, "").replace(/[^A-Za-z]/g, "").length < 3) continue;
  const rx = "^" + en.trim().split(/(\{\w+\})/).map((p) => p === "{n}" ? "\\d[\\d,]*" : /^\{\w+\}$/.test(p) ? ".+?" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$";
  LEFT.push({ k, en, rx });
}
const KEY_RX = "\\b(?:hub|nav|qs|login|invite|onb|nf|err|hello|home|cal|onclock|flag|work|kind|status|pri|tp|time|crew|remind|lang)\\.[a-z][A-Za-z]*(?:\\.[A-Za-z]+)*\\b";

// What the person sees: whole texts and labels, with fake people/project data left out (user data is never translated).
async function scan(p, label, extraAllow = []) {
  const r = await p.evaluate(({ LEFT, KEY_RX, extraAllow }) => {
    const vis = (el) => { if (!el || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity !== 0; };
    const texts = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const t = n.nodeValue.replace(/\s+/g, " ").trim(); const el = n.parentElement;
      if (t && el && !el.closest("script,style,noscript,input,textarea,select,[contenteditable]") && vis(el)) texts.push(t); }
    document.querySelectorAll("[aria-label],[placeholder],[title],[data-tip]").forEach((el) => { if (!vis(el) && !el.closest("nav,header,.side")) return;
      ["aria-label", "placeholder", "title", "data-tip"].forEach((a) => { const v = el.getAttribute(a); if (v) texts.push(v.trim()); }); });
    // also the visible text of whole small elements (buttons, headings) whose words come in pieces
    document.querySelectorAll("button,h1,h2,h3,th,label,.chip,.pill,.btn").forEach((el) => { if (vis(el)) { const t = el.innerText.replace(/\s+/g, " ").trim(); if (t && t.length < 120) texts.push(t); } });
    const rx = LEFT.map((x) => [x, new RegExp(x.rx)]), krx = new RegExp(KEY_RX);
    const left = new Set(), keys = new Set();
    for (const t of texts) {
      if (extraAllow.some((a) => t.includes(a))) continue;
      for (const [x, r] of rx) if (r.test(t)) left.add(x.en + " [" + x.k + "]");
      const m = t.match(krx); if (m) keys.add(m[0]);
    }
    // buttons whose words don't fit: wider inside than out (scrollWidth > clientWidth), and it is the words that stick
    // out (a count badge placed over the corner on purpose doesn't count)
    const over = [];
    document.querySelectorAll("button,a.btn,.chip,.lang-sw button,.side-btn,.gs-a,.gnav a,.gnav button,.ubm-a,.tz-opt").forEach((b) => {
      if (!vis(b) || b.scrollWidth <= b.clientWidth + 1 || !b.innerText.trim()) return;
      const cs = getComputedStyle(b); if (cs.overflowX === "auto" || cs.overflowX === "scroll") return;
      const box = b.getBoundingClientRect(), tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let out = false;
      for (let n; (n = tw.nextNode());) {
        const el = n.parentElement;
        if (!n.nodeValue.trim() || !vis(el) || el.closest("[class*=badge],.side-n") || /absolute|fixed/.test(getComputedStyle(el).position)) continue;
        const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect();
        if (q.width && (q.right > box.right + 1 || q.left < box.left - 1)) out = true;
      }
      if (out) over.push(b.innerText.replace(/\s+/g, " ").trim().slice(0, 40) + " (" + b.scrollWidth + ">" + b.clientWidth + ")");
    });
    return { left: [...left], keys: [...keys], over, lang: document.documentElement.lang };
  }, { LEFT, KEY_RX, extraAllow });
  check(`${label}: no English left`, !r.left.length, r.left.slice(0, 8).join(" | "));
  check(`${label}: no missing words (raw keys)`, !r.keys.length, r.keys.slice(0, 8).join(" | "));
  check(`${label}: buttons fit their words`, !r.over.length, r.over.slice(0, 6).join(" | "));
  check(`${label}: page language is es`, r.lang === "es", r.lang);
  check(`${label}: no page errors`, !p.errs.length, p.errs.join(" | ").slice(0, 300));
  p.errs.length = 0;
  return r;
}
const shot = (p, name) => p.screenshot({ path: SH + name + ".png" });

async function login(b, who, phone) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1300, height: 900 } });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|time/), p.click("form button.btn.primary")]);
  p.who = who;
  return p;
}
// Spanish on the person's profile before every screen (when run by hand next to the time suite, that one clears it)
const setEs = (who) => who && sql(`update profiles set lang = 'es' where id = (select id from auth.users where email = '${who}@rehearsal.test')`);
async function go(p, url) { setEs(p.who); await p.goto(BASE + url); }
async function hub(p, tab) {
  if (p.url().includes("/hub")) await p.goto("about:blank");   // a new hash on the same page wouldn't reload it
  setEs(p.who); await p.goto(BASE + "/hub#" + tab); await p.waitForSelector(`#v-${tab}:not([hidden])`, { timeout: 20000 }).catch(() => {}); await sleep(1800);
}

(async () => {
  sql(`update profiles set lang = 'es' where id in (select id from auth.users where email in (${WHO.map((w) => `'${w}@rehearsal.test'`).join(",")}))`);
  sql(`delete from hub_docs where path like 'projects/${PROJ}/rfis/%' and data->>'subject' = '${RFI_SUBJ}'`);
  const b = await chromium.launch();
  try {
    // ---- sign-in page, before signing in: this device's language (Accept-Language) ----
    for (const phone of [false, true]) {
      const c = await b.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true } : { viewport: { width: 1300, height: 900 } }), locale: "es-US" });
      const p = await c.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
      await p.goto(BASE + "/login"); await sleep(600);
      await scan(p, `Sign-in (${phone ? "phone" : "computer"})`); await shot(p, `login-${phone ? "phone" : "desktop"}`);
      if (!phone) {
        await p.fill("input[type=email]", "nobody@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "wrong-password-1");
        await p.click("form button.btn.primary"); await sleep(1500);
        await scan(p, "Sign-in, wrong password message");
      }
      await c.close();
    }

    for (const phone of [false, true]) {
      const dev = phone ? "phone" : "desktop";
      // ---- owner: every step-1 screen ----
      const o = await login(b, "owner", phone);
      // one menu (owner 2026-12-11): /home and /my-work open Today in the Hub (My Work is a box there)
      await go(o, "/home"); await o.waitForSelector("#ub-mywork", { timeout: 20000 }).catch(() => {}); await sleep(1500);
      await scan(o, `Today with My Work (owner, ${dev})`); await shot(o, `home-${dev}`);
      check(`/home opens Today with My Work in Spanish (${dev})`, /\/hub/.test(o.url()) && /Mi trabajo/i.test(await o.locator("#ub-mywork").innerText().catch(() => "")));
      await go(o, "/messages"); await sleep(1200);
      await scan(o, `Messages with the one menu (owner, ${dev})`); await shot(o, `my-work-${dev}`);
      await go(o, "/time"); await sleep(1500);
      await scan(o, `Time clock (owner, ${dev})`); await shot(o, `time-${dev}`);
      // Leads (/hub/leads, managers only; owner OK 2026-12-14): list, board and contacts in Spanish
      await go(o, "/hub/leads"); await sleep(1500);
      await scan(o, `Leads (owner, ${dev})`); await shot(o, `leads-es-${dev}`);
      await go(o, "/hub/leads?view=board"); await sleep(1200);
      await scan(o, `Leads board (owner, ${dev})`);
      await go(o, "/no-such-page-xyz"); await sleep(800);
      await scan(o, `Not found (${dev})`); await shot(o, `not-found-${dev}`);
      await go(o, "/invite/rehearsal-fake-token"); await sleep(1000);
      await scan(o, `Invite (${dev})`, ["@rehearsal.test"]);
      await go(o, "/onboarding?new=1"); await sleep(1000);
      await scan(o, `New company (${dev})`, ["@rehearsal.test"]);

      // the language switch is on My Settings (one menu: Tools › More Tools › My Settings); the phone's More sheet
      await go(o, "/settings/me"); await sleep(1200);
      const sw = o.locator(".lang-sw");
      check(`Language switch on My Settings, ES pressed (${dev})`, await sw.count() === 1 && await sw.locator('button[lang="es"]').getAttribute("aria-pressed") === "true");
      if (phone) { await o.locator(".ubm-more").click(); await sleep(500); }
      await scan(o, `Menu open (${dev})`); await shot(o, `menu-${dev}`);
      await o.keyboard.press("Escape");

      // Project Hub: top bar, tabs, punch list, schedule, photos, RFIs
      await hub(o, "punch");
      await scan(o, `Hub punch list (owner, ${dev})`); await shot(o, `hub-punch-${dev}`);
      const tabs = await o.evaluate(() => [...document.querySelectorAll(".side-btn[data-tab]")].map((b) => b.getAttribute("aria-label")));
      check(`Hub tab names are Spanish (${dev})`, tabs.includes("Lista de pendientes") && tabs.includes("Cronograma") && tabs.includes("Fotos de obra"), tabs.join(", "));
      if (!phone) {
        // a punch item drawer: labels Spanish, the item's own title untouched
        const card = o.locator("#v-punch [data-p-open]").first();
        if (await card.count()) {
          const title = sql(`select data->>'title' from hub_docs where path like 'projects/${PROJ}/punch/%' and data->>'title' <> '' order by path limit 1`);
          await card.click(); await sleep(700);
          await scan(o, "Hub punch item (owner)"); await shot(o, "hub-punch-item-desktop");
          check("Punch item title is left as typed", !title || (await o.locator("body").innerText()).includes(title), title);
          await o.keyboard.press("Escape"); await sleep(300);
        }
      }
      await hub(o, "schedule");
      await scan(o, `Hub schedule (owner, ${dev})`); await shot(o, `hub-schedule-${dev}`);
      await hub(o, "photos");
      await scan(o, `Hub photos (owner, ${dev})`); await shot(o, `hub-photos-${dev}`);
      // Inspections (0046): the tab, and a new inspection's sheet (stage buttons, fields, file boxes)
      await hub(o, "inspections");
      check(`Hub Inspections tab is "Inspecciones" (${dev})`, tabs.includes("Inspecciones"), tabs.join(", "));
      await scan(o, `Hub inspections (owner, ${dev})`); await shot(o, `hub-inspections-${dev}`);
      await o.evaluate(() => { const b = [...document.querySelectorAll("#v-inspections .ub-in-add-top, #v-inspections .ub-in-add-sticky .btn")].find((x) => x.getClientRects().length); if (b) b.click(); }); await sleep(700);
      const inSheet = await o.locator("#ub-in-sheet").innerText().catch(() => "");
      check(`New inspection sheet is Spanish (${dev})`, /Solicitada/.test(inSheet) && inSheet.includes("N.º de permiso"), inSheet.slice(0, 160));
      await scan(o, `Hub new inspection (owner, ${dev})`); await shot(o, `hub-inspection-new-${dev}`);
      await o.keyboard.press("Escape"); await sleep(400);
      await hub(o, "rfis");
      if (!phone) {
        await o.locator("[data-rfi-add]").first().click(); await sleep(400);
        await o.locator("#rf-save").click(); await sleep(300);
        const err = await o.locator("#rf-err").textContent();
        check("RFI form asks in Spanish", /asunto/i.test(err) && /pregunta/i.test(err), err);
        await scan(o, "Hub new RFI form (owner)"); await shot(o, "hub-rfi-form-desktop");
        await o.fill("#rf-subj", RFI_SUBJ); await o.fill("#rf-q", "El detalle 4/A5.1 no muestra el bolsillo. ¿Qué tamaño?");
        await o.locator("#rf-save").click(); await sleep(1500);
        check("RFI saved with the stored status 'draft', shown as Borrador",
          sql(`select data->>'status' from hub_docs where path like 'projects/${PROJ}/rfis/%' and data->>'subject' = '${RFI_SUBJ}'`) === "draft"
          && await o.locator("#v-rfis .pill", { hasText: "Borrador" }).count() >= 1);
      }
      await scan(o, `Hub RFIs (owner, ${dev})`, [RFI_SUBJ]); await shot(o, `hub-rfis-${dev}`);
      await o.context().close();

      // ---- office and field ----
      const of = await login(b, "office", phone);
      await go(of, "/home"); await sleep(2500); await scan(of, `Today (office, ${dev})`);
      await hub(of, "punch"); await scan(of, `Hub punch list (office, ${dev})`);
      await of.context().close();
      const f = await login(b, "field", phone);
      await go(f, "/time"); await sleep(1500); await scan(f, `Time clock (field, ${dev})`); await shot(f, `time-field-${dev}`);
      await go(f, "/home"); await sleep(2500); await scan(f, `Today (field, ${dev})`);
      await hub(f, "punch"); await scan(f, `Hub punch list (field, ${dev})`); await shot(f, `hub-punch-field-${dev}`);
      await hub(f, "rfis"); await scan(f, `Hub RFIs (field, ${dev})`, [RFI_SUBJ]);
      await hub(f, "inspections"); await scan(f, `Hub inspections (field, ${dev})`);
      await f.context().close();
    }

    // ---- back to English from My Settings ----
    const o = await login(b, "owner", false);
    await go(o, "/settings/me"); await sleep(1200);
    o.who = null;   // from here on the profile keeps what the switch saved
    await o.locator('.lang-sw button[lang="en"]').click();
    await o.waitForFunction(() => document.documentElement.lang === "en" && /Messages/.test((document.getElementById("ubm") || document.body).innerText), null, { timeout: 20000 }).catch(() => {});
    await sleep(800);
    check("Switching to EN saves it on the profile", sql(`select lang from profiles where id = (select id from auth.users where email = 'owner@rehearsal.test')`) === "en");
    const txt = await o.locator("#ubm").innerText().catch(() => "");
    check("…and the app is English again (the menu)", /Today/.test(txt) && /Messages/.test(txt) && !/Mensajes/.test(txt), txt.slice(0, 160).replace(/\s+/g, " "));
    await hub(o, "punch");
    const tabs = await o.evaluate(() => [...document.querySelectorAll(".side-btn[data-tab]")].map((b) => b.getAttribute("aria-label")));
    check("…and the Project Hub is English again", tabs.includes("Punch List") && (await o.locator("#v-punch").innerText()).length > 0 && await o.evaluate(() => document.documentElement.lang) === "en", tabs.join(", "));
    await go(o, "/time"); await sleep(1200);
    check("…and the Time clock follows the same switch", await o.evaluate(() => document.documentElement.lang) === "en" && /\bTime\b/.test(await o.locator("body").innerText()) && !/Horas/.test(await o.locator("body").innerText()));
    check("No page errors after switching back", !o.errs.length, o.errs.join(" | ").slice(0, 300));
    await shot(o, "english-again-desktop");
  } finally {
    sql(`delete from hub_docs where path like 'projects/${PROJ}/rfis/%' and data->>'subject' = '${RFI_SUBJ}'`);
    sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in (${WHO.map((w) => `'${w}@rehearsal.test'`).join(",")}))`);
    await b.close();
  }
  const pass = res.filter(Boolean).length;
  console.log(`\n${pass}/${res.length} passed`); process.exit(pass === res.length ? 0 : 1);
})().catch((e) => { console.error(e); try { sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in ('owner@rehearsal.test','office@rehearsal.test','field@rehearsal.test'))`); } catch (x) {} process.exit(1); });
