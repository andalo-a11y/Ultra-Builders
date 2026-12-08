// Rehearsal: your account menu (owner 2026-12-07: "the settings and sign out button in the bottom left corner of the
// side menu is not working"; the Hub's top-right circle should take you to settings). The menu used to open inside the
// side menu, which cut it off, so nothing seemed to happen. Checks it is really visible (on top at its own spot) with
// the side menu full and icons-only, that both choices work, the Hub circle, and the phone top-bar circle.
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
// is every item of the open menu really on top (not cut off or covered)?
const menuShows = (p) => p.evaluate(() => { const items = [...document.querySelectorAll(".gs-memenu .gs-mi")]; if (items.length !== 2) return "items " + items.length;
  for (const it of items) { const r = it.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r.width < 40 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || !(e && it.contains(e))) return "hidden: " + it.textContent + " under " + (e && e.className); } return "ok"; });

(async () => {
  const b = await chromium.launch();
  const p = await login(b);
  await p.goto(BASE + "/projects"); await sleep(1200);
  for (const big of [true, false]) {
    const isBig = await p.evaluate(() => document.documentElement.classList.contains("ub-big"));
    if (isBig !== big) { await p.locator(".gs-tog, .gs-grow").first().click(); await sleep(500); }
    const label = big ? "full side menu" : "icons-only side menu";
    await p.locator(".gs-me").click(); await sleep(400);
    const shown = await menuShows(p);
    await p.screenshot({ path: SH + `account-menu-${big ? "full" : "icons"}.png` });
    check(`${label}: pressing your circle shows My settings and Sign out`, shown === "ok", shown);
    await p.keyboard.press("Escape"); await sleep(250);
    check(`${label}: Escape closes it`, !(await p.locator(".gs-memenu").count()));
  }
  await p.locator(".gs-me").click(); await sleep(300);
  await p.mouse.click(700, 450); await sleep(250);
  check("Clicking elsewhere closes it", !(await p.locator(".gs-memenu").count()));
  await p.locator(".gs-me").click(); await sleep(300);
  await Promise.all([p.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), p.locator(".gs-memenu").getByRole("menuitem", { name: "My settings" }).click()]);
  check("My settings opens your settings", /\/settings\/me/.test(p.url()), p.url());

  // Hub: "My settings" (the top-right circle until 2026-12-09; now under Tools in the side menu, src/hub/topbar.ts)
  await p.goto(BASE + "/hub"); await sleep(2500);
  // icon-only menu: its one Tools button opens the menu with words first
  if (!(await p.evaluate(() => document.body.classList.contains("ub-big")))) { await p.locator("#ub-t-tools").click(); await sleep(500); }
  await p.locator("#ub-t-moretools").click(); await sleep(400);   // owner 2026-12-08: under More Tools
  const me = p.locator("#ub-t-me");
  check("Hub: My settings is in the side menu", await me.count() === 1 && await me.isVisible());
  await Promise.all([p.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), me.click()]);
  check("Hub: pressing it opens your settings", /\/settings\/me/.test(p.url()), p.url());

  // Sign out from the menu
  await p.goto(BASE + "/projects"); await sleep(1000);
  await p.locator(".gs-me").click(); await sleep(300);
  await Promise.all([p.waitForURL(/login/, { timeout: 10000 }).catch(() => {}), p.locator(".gs-memenu").getByRole("menuitem", { name: "Sign out" }).click()]);
  check("Sign out signs you out", /\/login/.test(p.url()), p.url());
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // phone: the circle in the top bar opens settings (sign out is there)
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/projects"); await sleep(1200);
  await Promise.all([ph.waitForURL(/settings\/me/, { timeout: 8000 }).catch(() => {}), ph.locator(".gme").tap()]); await sleep(1200);
  check("Phone: the top-bar circle opens settings, with Sign out there", /\/settings\/me/.test(ph.url()) && await ph.getByRole("button", { name: "Sign out" }).count() > 0, ph.url());
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} ACCOUNT CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
