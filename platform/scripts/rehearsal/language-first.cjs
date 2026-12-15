// Rehearsal: "Choose your language / Elige tu idioma" on the first visit (owner request 2026-12-07).
// Fake people with no saved language (profiles.lang empty) sign in on a computer and on a phone (390x844): they land on
// the picker first (app shell and Project Hub), both languages are shown, the EN | ES switch is pictured with where to
// find it; choosing saves it on the profile and takes them on to where they were going (/home, /hub#tab), in that
// language; the picker never shows again; a person who already chose never sees it; My settings has the switch.
// Fake data only. Screenshots: $REHEARSAL_DIR/shots/language-first/ (or LANG_SHOTS). Leaves everyone on English.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = process.env.LANG_SHOTS || DIR + "/shots/language-first/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const WHO = ["owner", "office", "field", "field2", "sub"];
const inList = (list) => `(select id from auth.users where email in (${list.map((w) => `'${w}@rehearsal.test'`).join(",")}))`;
const langOf = (who) => sql(`select coalesce(lang, '') from profiles where id = (select id from auth.users where email = '${who}@rehearsal.test')`);
const PICKER = /\/welcome\/language/;
fs.mkdirSync(SH, { recursive: true });

async function open(b, phone) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
    : { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  return p;
}
async function login(b, who, phone, next) {
  const p = await open(b, phone);
  await p.goto(BASE + "/login" + (next ? "?next=" + encodeURIComponent(next) : ""));
  await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL((u) => !/\/login/.test(u.pathname) && u.pathname !== "/", { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
  p.who = who;
  return p;
}
const nextOf = (p) => new URL(p.url()).searchParams.get("next");
// The picker as the person sees it: both headings, both buttons, the pictured switch and where to find it.
async function pickerLooks(p, label) {
  const r = await p.evaluate(() => {
    const txt = (s) => document.querySelector(s)?.innerText.replace(/\s+/g, " ").trim() ?? "";
    const pill = document.querySelector(".lp-pill");
    const opts = [...document.querySelectorAll(".lp-opt")].map((b) => ({ t: b.innerText, h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width }));
    const card = document.querySelector(".lp-card")?.getBoundingClientRect();
    return { h1: txt("h1"), hint: txt(".lp-hint"), opts, pill: !!pill && pill.querySelectorAll(".lang-sw button").length === 2,
      inert: !!pill && pill.inert === true && pill.getAttribute("aria-hidden") === "true", brand: txt(".lp-brand"),
      fits: !!card && card.left >= 0 && card.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1,
      nav: !!document.querySelector(".gshell, .gbar") };
  });
  check(`${label}: heading in both languages`, /Choose your language/.test(r.h1) && /Elige tu idioma/.test(r.h1), r.h1);
  check(`${label}: big English and Español buttons`, r.opts.length === 2 && /English/.test(r.opts[0].t) && /Español/.test(r.opts[1].t) && r.opts.every((o) => o.h >= 64 && o.w >= 260),
    JSON.stringify(r.opts.map((o) => [o.t.split("\n")[0], Math.round(o.w), Math.round(o.h)])));
  check(`${label}: "change it later" line in both languages, says Settings and the menus`,
    /change this later/.test(r.hint) && /Settings/.test(r.hint) && /More/.test(r.hint) && /cambiarlo después/.test(r.hint) && /Configuración/.test(r.hint) && /Más/.test(r.hint), r.hint.slice(0, 200));
  check(`${label}: the EN | ES switch is pictured (not pressable)`, r.pill && r.inert);
  check(`${label}: shown before anything else (no app menus), fits the screen`, !r.nav && r.fits);
  check(`${label}: company name shown`, /Ultra Builders/.test(r.brand), r.brand);
}

(async () => {
  sql(`update profiles set lang = null where id in ${inList(WHO)}`);
  const b = await chromium.launch();
  try {
    // ---- owner, computer: lands on the picker, picks Español, goes on to the Project Hub in Spanish ----
    // (owner 2026-12-09: staff land in the Hub after sign-in, not on Home)
    const o = await login(b, "owner", false);
    check("Owner (no language yet) lands on the picker after sign-in (next = the Hub, All Projects)", PICKER.test(o.url()) && /^\/hub(\?go=today)?$/.test(nextOf(o)), o.url());
    await sleep(600); await pickerLooks(o, "Picker, computer");
    await o.screenshot({ path: SH + "picker-desktop.png" });
    await o.locator(".lp-opt[data-lang=es]").hover(); await o.screenshot({ path: SH + "picker-desktop-hover.png" });
    await Promise.all([o.waitForURL(/\/hub/, { timeout: 20000 }).catch(() => {}), o.click(".lp-opt[data-lang=es]")]);
    await o.waitForSelector("#v-overview, #v-company", { timeout: 20000 }).catch(() => {}); await sleep(1200);
    await o.waitForLoadState("networkidle").catch(() => {});
    check("Choosing Español saves it on the profile", langOf("owner") === "es", langOf("owner"));
    check("…and goes on to the Project Hub", new URL(o.url()).pathname === "/hub", o.url());
    check("…with the app in Spanish", await o.evaluate(() => document.documentElement.lang) === "es" && (await o.locator("body").innerText()).includes("Resumen"));
    // /home opens Today in the Hub (one menu, owner 2026-12-11); a website page shows straight away too
    await o.goto(BASE + "/home"); await sleep(800);
    check("Picker never shows again (/home → Today in the Hub)", new URL(o.url()).pathname === "/hub" && !PICKER.test(o.url()), o.url());
    await o.goto(BASE + "/time"); await sleep(400);
    check("Picker never shows again (a website page, /time)", new URL(o.url()).pathname === "/time", o.url());
    await o.goto(BASE + "/welcome/language?next=%2Fprojects"); await sleep(400);
    check("Opening the picker after choosing goes straight on", new URL(o.url()).pathname === "/projects", o.url());
    // My settings has the switch, labeled in both languages; it works
    await o.goto(BASE + "/settings/me"); await o.waitForSelector("#language .lang-sw", { timeout: 15000 }).catch(() => {});
    const sec = o.locator("#language");
    check("My settings has a Language / Idioma section with the EN | ES switch",
      (await sec.locator("h2").innerText().catch(() => "")) === "Language / Idioma" && await sec.locator(".lang-sw button").count() === 2
      && await sec.locator('.lang-sw button[lang="es"]').getAttribute("aria-pressed") === "true");
    await sec.scrollIntoViewIfNeeded().catch(() => {}); await o.screenshot({ path: SH + "settings-language.png" });
    await Promise.all([o.waitForLoadState("load"), sec.locator('.lang-sw button[lang="en"]').click()]);
    for (let i = 0; i < 20 && langOf("owner") !== "en"; i++) await sleep(250);
    await o.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
    check("Switching to EN in My settings saves it and the page is English", langOf("owner") === "en" && await o.evaluate(() => document.documentElement.lang) === "en");
    check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

    // ---- field worker, phone: picker, then straight to a Hub tab; picks Español, lands on /hub#punch in Spanish ----
    const f = await login(b, "field", true);
    check("Field worker on a phone lands on the picker", PICKER.test(f.url()), f.url());
    await sleep(600); await pickerLooks(f, "Picker, phone");
    await f.screenshot({ path: SH + "picker-phone.png" });
    await f.goto(BASE + "/hub#punch"); await sleep(500);
    check("Going to the Project Hub first also shows the picker (next = /hub)", PICKER.test(f.url()) && /^\/hub(\?go=today)?$/.test(nextOf(f)), f.url());
    await Promise.all([f.waitForURL(/\/hub/, { timeout: 20000 }).catch(() => {}), f.locator(".lp-opt[data-lang=es]").tap()]);
    await f.waitForSelector("#v-punch:not([hidden])", { timeout: 20000 }).catch(() => {}); await sleep(1500);
    const fu = new URL(f.url());
    check("Field picks Español → lands on the Hub's punch list", fu.pathname === "/hub" && fu.hash === "#punch", f.url());
    check("…saved on the profile", langOf("field") === "es");
    // field crew's phone bar is Schedule · Punch List · Clock · Messages · More since 2026-12-09 (src/hub/crew.ts), so
    // "Resumen" (Overview) is no longer on screen; the punch list they landed on is (stress test 2026-12-09)
    const fBody = await f.locator("body").innerText();
    check("…and the Hub is in Spanish", await f.evaluate(() => document.documentElement.lang) === "es" && fBody.includes("Lista de pendientes") && !fBody.includes("Punch List"), fBody.slice(0, 200).replace(/\s+/g, " "));
    await f.screenshot({ path: SH + "after-es-hub-phone.png" });
    await f.goto(BASE + "/hub"); await sleep(800);
    check("Picker never shows again (/hub)", new URL(f.url()).pathname === "/hub", f.url());
    check("No page errors (field)", !f.errs.length, f.errs.join(" | ").slice(0, 300));

    // ---- office, computer, signing in straight to the Hub: picker, English, back to /hub ----
    const of = await login(b, "office", false, "/hub");
    check("Office signing in to /hub lands on the picker (next = the Hub, All Projects)", PICKER.test(of.url()) && /^\/hub(\?go=today)?$/.test(nextOf(of)), of.url());
    await Promise.all([of.waitForURL(/\/hub/, { timeout: 20000 }).catch(() => {}), of.click(".lp-opt[data-lang=en]")]);
    await sleep(1500);
    check("Office picks English → back on /hub in English", new URL(of.url()).pathname === "/hub" && langOf("office") === "en"
      && await of.evaluate(() => document.documentElement.lang) === "en", of.url());

    // ---- the sub (a guest), phone: picker too; English → their project list ----
    const s = await login(b, "sub", true);
    check("Sub (guest) on a phone lands on the picker", PICKER.test(s.url()), s.url());
    await Promise.all([s.waitForURL((u) => !PICKER.test(u.pathname), { timeout: 20000 }).catch(() => {}), s.locator(".lp-opt[data-lang=en]").tap()]);
    await s.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
    check("Sub picks English → goes on to their projects, in English", /\/projects$/.test(new URL(s.url()).pathname) && langOf("sub") === "en"
      && await s.evaluate(() => document.documentElement.lang) === "en", s.url());

    // ---- a link to another site in ?next= is ignored ----
    const f2 = await login(b, "field2", false);
    await f2.goto(BASE + "/welcome/language?next=%2F%2Fevil.example%2F"); await sleep(400);
    await Promise.all([f2.waitForURL((u) => !PICKER.test(u.pathname), { timeout: 20000 }).catch(() => {}), f2.click(".lp-opt[data-lang=en]")]);
    await sleep(500);
    check("?next= pointing at another site stays on this site (the Project Hub)", new URL(f2.url()).origin === new URL(BASE).origin && new URL(f2.url()).pathname === "/hub", f2.url());

    // ---- someone who already has a language never sees it ----
    const o2 = await login(b, "owner", true);
    check("Owner (language already chosen) goes straight into the Project Hub on a phone", !PICKER.test(o2.url()) && /\/hub/.test(o2.url()), o2.url());
  } finally {
    sql(`update profiles set lang = 'en' where id in ${inList(WHO)}`);
    await b.close();
  }
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} checks passed`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); try { sql(`update profiles set lang = 'en' where id in ${inList(WHO)}`); } catch (x) {} process.exit(1); });
