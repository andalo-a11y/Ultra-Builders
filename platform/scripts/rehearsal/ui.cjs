// Rehearsal, part 5: personal menu and motion (docs/adr/plan-views-and-motion.md steps 1–2, docs/design/MOTION.md).
// One menu (owner 2026-12-11): the website's own side menu is gone; every page has the Project Hub's menu (#ubm,
// src/hub/sitemenu.ts) and its top bar with ✦ Ask (#ub-ask, panel #ub-ai, src/hub/assistant.ts). The same checks run
// there: the personal menu (My Settings → Menu) hides / reorders entries of the one menu, motion on Ask and its panel.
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
  // staff land in the Project Hub (owner 2026-12-09) and /home opens it too; this suite checks the menu on a website
  // page, so open Projects (a website page with the one menu)
  await p.goto(BASE + "/projects"); await sleep(400);
  return p;
}
// the one menu's entries (its groups, not Tools), as shown on a website page
// My Settings → Menu names each entry with its group ("Field › Time"); the field crew's Time sits in their top group
const TIME_SW = /^Show (Field › )?Time in my menu$/;
const menuLabels = (p) => p.locator("#ubm .ubm-list > .ubm-grp:not(.ubm-tools) .ubm-a .ubm-l").allTextContents();

(async () => {
  sql(`update user_preferences set prefs = prefs - 'menu'`);
  const b = await chromium.launch();
  const p = await login(b, "owner", { recordVideo: { dir: SH + "ui-video", size: { width: 1300, height: 860 } } });
  await p.evaluate(() => { localStorage.setItem("ub-hub-menu", "big"); }); await p.reload(); await sleep(600);
  const before = await menuLabels(p);
  check("Side menu shows the default pages", before.includes("Time") && before.includes("Projects"), before.join(", "));

  // ---- motion: press squeeze and tokens ----
  // the assistant's button is "✦ Ask" in the one menu's top bar (#ub-ask, assistant-bar.cjs) and its card (#ub-ai) slides
  // in with a transition on the drawer curve
  const btn = p.locator("#ub-ask");
  const box = await btn.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await sleep(200);
  const pressed = await btn.evaluate((e) => getComputedStyle(e).transform);
  await p.mouse.up();
  check("Buttons squeeze while pressed", pressed.startsWith("matrix(0.9"), pressed);
  check("Motion tokens are defined once", await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ease-out").includes("cubic-bezier")));
  await p.locator('#ub-ai[data-open="true"] iframe').waitFor(); await sleep(400);   // the press above was a click: the panel opened
  check("Assistant panel slides in on the drawer curve", (await p.locator("#ub-ai").evaluate((e) => getComputedStyle(e).transitionTimingFunction)).includes("0.32, 0.72"));
  await btn.click(); await sleep(400);   // Ask again closes it
  check("…and Ask again closes it", (await p.locator("#ub-ai").getAttribute("data-open")) === "false");

  // ---- personal menu ----
  await p.goto(BASE + "/settings/me"); await sleep(800);
  await p.locator("#menu").scrollIntoViewIfNeeded(); await sleep(400);
  await p.getByRole("switch", { name: TIME_SW }).click(); await sleep(1500);
  check("Hiding Time saves to my preferences", sql(`select prefs->'menu'->'hidden' from user_preferences up join auth.users u on u.id = up.user_id where u.email='owner@rehearsal.test'`).includes("/time"));
  check("Time is gone from my menu", !(await menuLabels(p)).includes("Time"));
  // Home is Today in the one menu (/home opens it): the entry nobody can turn off
  check("Home (Today) can't be turned off", await p.getByRole("switch", { name: "Show Today in my menu" }).isDisabled());
  // The one menu keeps its groups, so a saved order applies inside a group (src/lib/menu-def.ts personalMenu): move
  // Subcontractor Contacts one place up, past Projects (both in the Company group); compare with the order before
  const before2 = await menuLabels(p);
  await p.getByRole("button", { name: "Move Company › Subcontractor Contacts up" }).click(); await sleep(1500);
  const after = await menuLabels(p);
  const SUBS = "Subcontractor Contacts";
  check("Moving an entry up changes my menu order", before2.indexOf(SUBS) === before2.indexOf("Projects") + 1 && after.indexOf(SUBS) === before2.indexOf("Projects") && after.indexOf("Projects") === before2.indexOf(SUBS) && after.length === before2.length, before2.join(", ") + " → " + after.join(", "));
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
  // (in the crew's one menu Time is the "Time Clock" entry on top, which opens the clock when time tracking is on)
  const fm = await menuLabels(field);
  check("Field crew always see Time in the menu", fm.includes("Time") || fm.includes("Time Clock"), fm.join(", "));
  await field.goto(BASE + "/settings/me"); await sleep(800);
  check("Field crew can't switch Time off", await field.getByRole("switch", { name: TIME_SW }).isDisabled());
  sql(`update user_preferences set prefs = prefs - 'menu' where user_id = (select id from auth.users where email='field@rehearsal.test')`);

  // phone bar: the one menu's bar is the Hub's four sections + More (src/hub/sitemenu.ts PHONE_MAIN), not the first four
  // of the saved order any more; what carries over is that it is built from my menu (a hidden page never shows there)
  const phone = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const bar = await phone.evaluate(() => [...document.querySelectorAll("#ubm .ubm-a.ubm-main, #ubm .ubm-more")].filter((e) => e.getClientRects().length).map((e) => (e.querySelector(".ubm-l, span") || e).textContent.trim()));
  check("Phone bar shows my menu's sections (+ More), never a hidden page", !bar.includes("Time") && bar.length >= 2 && bar.length <= 5, bar.join(", "));
  await phone.screenshot({ path: SH + "ui-2-phone.png" });

  // reset
  await p.goto(BASE + "/settings/me"); await sleep(600);
  await p.locator("#menu").scrollIntoViewIfNeeded();
  await p.getByRole("button", { name: "Reset" }).click(); await sleep(1500);
  check("Reset brings the default menu back", JSON.stringify(await menuLabels(p)) === JSON.stringify(before));

  // ---- Reduce Motion ----
  const calm = await login(b, "owner", { reducedMotion: "reduce" });
  await calm.locator("#ub-ask").click(); await calm.locator('#ub-ai[data-open="true"]').waitFor(); await sleep(100);
  const d = await calm.locator("#ub-ai").evaluate((e) => { const cs = getComputedStyle(e); return cs.transform + " / " + cs.transitionProperty; });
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
