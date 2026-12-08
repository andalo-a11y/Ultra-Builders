// Rehearsal, part 5: personal menu and motion (docs/adr/plan-views-and-motion.md steps 1–2, docs/design/MOTION.md).
// Records a short video of the interactions to $REHEARSAL_DIR/shots/ui-*.webm for the owner to review.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };

async function login(b, who, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 860 }, ...opts });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub now (owner 2026-12-09); this suite is about the website's own menu, so open Home
  await p.goto(BASE + "/home"); await sleep(400);
  return p;
}
const menuLabels = (p) => p.locator(".gside .gs-a .gs-l").allInnerTexts();

(async () => {
  sql(`update user_preferences set prefs = prefs - 'menu'`);
  const b = await chromium.launch();
  const p = await login(b, "owner", { recordVideo: { dir: SH + "ui-video", size: { width: 1300, height: 860 } } });
  await p.evaluate(() => { localStorage.setItem("ub-hub-menu", "big"); }); await p.reload(); await sleep(600);
  const before = await menuLabels(p);
  check("Side menu shows the default pages", before.includes("Time") && before.includes("Projects"), before.join(", "));

  // ---- motion: press squeeze and tokens ----
  // the assistant's button is "✦ Ask" in the top bar since it moved there (assistant-bar.cjs; the floating .ai-fab is
  // gone) and its card (.ai-dock) slides in with a transition on the drawer curve
  const btn = p.locator(".gbar .gask");
  const box = await btn.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await sleep(200);
  const pressed = await btn.evaluate((e) => getComputedStyle(e).transform);
  await p.mouse.up();
  check("Buttons squeeze while pressed", pressed.startsWith("matrix(0.9"), pressed);
  check("Motion tokens are defined once", await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ease-out").includes("cubic-bezier")));
  await p.locator('.ai-dock[data-open="true"] .ai-panel').waitFor(); await sleep(400);   // the press above was a click: the panel opened
  check("Assistant panel slides in on the drawer curve", (await p.locator(".ai-dock").evaluate((e) => getComputedStyle(e).transitionTimingFunction)).includes("0.32, 0.72"));
  await p.locator(".ai-top button[aria-label=Close]").click(); await sleep(300);

  // ---- personal menu ----
  await p.goto(BASE + "/settings/me"); await sleep(800);
  await p.locator("#menu").scrollIntoViewIfNeeded(); await sleep(400);
  await p.getByRole("switch", { name: "Show Time in my menu" }).click(); await sleep(1500);
  check("Hiding Time saves to my preferences", sql(`select prefs->'menu'->'hidden' from user_preferences up join auth.users u on u.id = up.user_id where u.email='owner@rehearsal.test'`).includes("/time"));
  check("Time is gone from my menu", !(await menuLabels(p)).includes("Time"));
  check("Home can't be turned off", await p.getByRole("switch", { name: "Show Home in my menu" }).isDisabled());
  // two places up (the menu gained the Assistant page in 2026-12; compare with the order before, not a fixed neighbour)
  const before2 = await menuLabels(p);
  await p.getByRole("button", { name: "Move Projects up" }).click(); await sleep(1200);
  await p.getByRole("button", { name: "Move Projects up" }).click(); await sleep(1200);
  const after = await menuLabels(p);
  check("Moving Projects up changes my menu order", after.indexOf("Projects") === before2.indexOf("Projects") - 2 && after.length === before2.length, before2.join(", ") + " → " + after.join(", "));
  await p.screenshot({ path: SH + "ui-1-menu-editor.png" });

  await p.goto(BASE + "/time"); await sleep(600);
  check("A hidden page still opens", p.url().endsWith("/time") && !(await p.locator("body").innerText()).includes("404"));
  await p.keyboard.press("Control+k"); await sleep(300);
  await p.keyboard.type("Time"); await sleep(300);
  check("A hidden page is still found by search", (await p.locator(".qs").innerText()).includes("Time"));
  await p.keyboard.press("Escape");

  // other people aren't affected
  const office = await login(b, "office");
  await office.evaluate(() => { localStorage.setItem("ub-hub-menu", "big"); }); await office.reload(); await sleep(600);
  check("Someone else's menu is unchanged", (await menuLabels(office)).includes("Time"));

  // field crew: Time always shows (owner decision 2026-12-06), even if their saved settings say hidden
  sql(`insert into user_preferences (user_id, prefs) select id, '{"menu":{"hidden":["/time"]}}'::jsonb from auth.users where email='field@rehearsal.test'
       on conflict (user_id) do update set prefs = user_preferences.prefs || '{"menu":{"hidden":["/time"]}}'::jsonb`);
  const field = await login(b, "field");
  await field.evaluate(() => { localStorage.setItem("ub-hub-menu", "big"); }); await field.reload(); await sleep(600);
  check("Field crew always see Time in the menu", (await menuLabels(field)).includes("Time"));
  await field.goto(BASE + "/settings/me"); await sleep(800);
  check("Field crew can't switch Time off", await field.getByRole("switch", { name: "Show Time in my menu" }).isDisabled());
  sql(`update user_preferences set prefs = prefs - 'menu' where user_id = (select id from auth.users where email='field@rehearsal.test')`);

  // phone bar follows my order
  const phone = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const bar = await phone.locator(".gnav a span").allInnerTexts();
  check("Phone bar shows my first pages in my order", !bar.includes("Time") && bar.length > 0, bar.join(", "));
  await phone.screenshot({ path: SH + "ui-2-phone.png" });

  // reset
  await p.goto(BASE + "/settings/me"); await sleep(600);
  await p.locator("#menu").scrollIntoViewIfNeeded();
  await p.getByRole("button", { name: "Reset" }).click(); await sleep(1500);
  check("Reset brings the default menu back", JSON.stringify(await menuLabels(p)) === JSON.stringify(before));

  // ---- Reduce Motion ----
  const calm = await login(b, "owner", { reducedMotion: "reduce" });
  await calm.locator(".gbar .gask").click(); await calm.locator('.ai-dock[data-open="true"]').waitFor(); await sleep(100);
  const d = await calm.locator(".ai-dock").evaluate((e) => { const cs = getComputedStyle(e); return cs.transform + " / " + cs.transitionProperty; });
  check("Reduce Motion: panel appears without sliding", d.startsWith("none / ") && !/transform/.test(d), d);

  check("No page errors", !p.errs.length && !office.errs.length && !phone.errs.length && !field.errs.length, [...p.errs, ...office.errs, ...phone.errs, ...field.errs].join(" | ").slice(0, 300));
  const video = await p.video().path();
  await p.context().close();
  fs.copyFileSync(video, SH + "ui-menu-and-motion.webm");
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} UI CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
