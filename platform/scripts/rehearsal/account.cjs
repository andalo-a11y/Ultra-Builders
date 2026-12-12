// Rehearsal: your account menu (owner 2026-12-07: "the settings and sign out button in the bottom left corner of the
// side menu is not working"; the Hub's top-right circle should take you to settings). The menu used to open inside the
// side menu, which cut it off, so nothing seemed to happen. Checks it is really visible (on top at its own spot) with
// the side menu full and icons-only, that both choices work, the Hub circle, and the phone top-bar circle.
// Since the one menu (2026-12-11): the same rules for My Settings in the menu (Tools › More Tools) and Sign Out on My Settings.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
async function login(b, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", "owner@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
// One menu (owner 2026-12-11): the website's account circle is gone; My Settings is in the menu's Tools › More Tools
// (as in the Hub) and Sign Out is on My Settings. Is My Settings really on top at its own spot (not cut off or covered)?
const meShows = (p) => p.evaluate(() => { const it = document.getElementById("ubm-t-me"); if (!it) return "missing";
  it.scrollIntoView({ block: "nearest" }); const r = it.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (r.width < 40 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || !(e && it.contains(e))) return "hidden under " + (e && e.className); return "ok"; });
const moreOpen = (p) => p.evaluate(() => !document.getElementById("ubm-mt").hidden);

(async () => {
  const b = await chromium.launch();
  const p = await login(b);
  await p.goto(BASE + "/projects"); await sleep(1200);
  check("No account circle any more (one menu): My Settings is in the menu", (await p.locator(".gs-me, .gs-memenu, .gme").count()) === 0 && (await p.locator("#ubm-t-me").count()) === 1);
  for (const big of [true, false]) {
    const isBig = await p.evaluate(() => document.documentElement.classList.contains("ub-big"));
    if (isBig !== big) { await p.locator(big ? ".ubm-grow" : ".ubm-shrink").first().click(); await sleep(500); }
    const label = big ? "full side menu" : "icons-only side menu";
    // icons only: the one Tools button opens the menu with words first (as in the Hub)
    if (!big) { await p.locator(".ubm-mini").click(); await sleep(500); check(`${label}: the Tools button opens the menu with words`, await p.evaluate(() => document.documentElement.classList.contains("ub-big"))); }
    if (!(await moreOpen(p))) { await p.locator(".ubm-moretools").click(); await sleep(400); }
    const shown = await meShows(p);
    await p.screenshot({ path: SH + `account-menu-${big ? "full" : "icons"}.png` });
    check(`${label}: More Tools shows My Settings, on top and not cut off`, shown === "ok", shown);
    await p.locator(".ubm-moretools").click(); await sleep(300);
    check(`${label}: pressing More Tools again folds it away`, !(await moreOpen(p)) && !(await p.locator("#ubm-t-me").isVisible()));
    if (!big) { await p.locator(".ubm-shrink").click(); await sleep(300); }
  }
  if (!(await p.evaluate(() => document.documentElement.classList.contains("ub-big")))) { await p.locator(".ubm-grow").click(); await sleep(400); }
  await p.locator(".ubm-moretools").click(); await sleep(300);
  await Promise.all([p.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), p.locator("#ubm-t-me").click()]);
  check("My settings opens your settings", /\/settings\/me/.test(p.url()), p.url());
  check("…and Sign out and the language switch are there", (await p.getByRole("button", { name: "Sign out" }).count()) === 1 && (await p.locator(".lang-sw").count()) === 1);

  // Hub: "My settings" (the top-right circle until 2026-12-09; now under Tools in the side menu, src/hub/topbar.ts)
  await p.goto(BASE + "/hub"); await sleep(2500);
  // icon-only menu: its one Tools button opens the menu with words first
  if (!(await p.evaluate(() => document.body.classList.contains("ub-big")))) { await p.locator("#ub-t-tools").click(); await sleep(500); }
  await p.locator("#ub-t-moretools").click(); await sleep(400);   // owner 2026-12-08: under More Tools
  const me = p.locator("#ub-t-me");
  check("Hub: My settings is in the side menu", await me.count() === 1 && await me.isVisible());
  await Promise.all([p.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), me.click()]);
  check("Hub: pressing it opens your settings", /\/settings\/me/.test(p.url()), p.url());

  // Sign out (on My Settings)
  await p.goto(BASE + "/settings/me"); await sleep(1000);
  await Promise.all([p.waitForURL(/login/, { timeout: 10000 }).catch(() => {}), p.getByRole("button", { name: "Sign out" }).click()]);
  check("Sign out signs you out", /\/login/.test(p.url()), p.url());
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // phone: More → Tools › More Tools › My Settings opens settings (sign out is there)
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/projects"); await sleep(1200);
  await ph.locator(".ubm-more").tap(); await sleep(500);
  if (!(await moreOpen(ph))) { await ph.locator(".ubm-moretools").tap(); await sleep(400); }
  check("Phone: More shows My Settings, on top and not cut off", (await meShows(ph)) === "ok", await meShows(ph));
  await Promise.all([ph.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), ph.locator("#ubm-t-me").tap()]); await sleep(1200);
  check("Phone: My Settings opens settings, with Sign out there", /\/settings\/me/.test(ph.url()) && await ph.getByRole("button", { name: "Sign out" }).count() > 0, ph.url());
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} ACCOUNT CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
