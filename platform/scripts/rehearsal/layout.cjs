// Rehearsal: moving and hiding Hub boxes (src/hub/layout.ts, SortableJS). Owner 2026-12-06: reordering was glitchy;
// wants a dashed outline where the box will land and the other boxes moving out of the way before letting go, plus
// show/hide per page. Checks mouse drag (mid-drag state), touch drag on a phone, keyboard (move, drop, cancel),
// Customize layout → Hide / Show / Done, kept after reload, and Reset to default.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PID = "103-granite-ridge";

async function login(b, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", "owner@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
async function openOverview(p) {
  await p.goto(BASE + "/hub"); await sleep(2500);
  await p.evaluate((v) => { const s = document.getElementById("proj-sel"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, PID); await sleep(1200);   // the Hub's own menu sits behind the project picker
  await p.locator('[data-tab="overview"]').first().click().catch(() => {}); await sleep(800);
}
const keys = (p) => p.$$eval("#v-overview .boxes > .box", (bs) => bs.filter((b) => getComputedStyle(b).display !== "none").map((b) => b.dataset.key));

(async () => {
  const b = await chromium.launch();
  const p = await login(b);
  await openOverview(p);
  await p.evaluate(() => Object.keys(localStorage).filter((k) => /^ubp-(order|hide)-/.test(k)).forEach((k) => localStorage.removeItem(k)));
  await openOverview(p);
  check("SortableJS loads on the Hub (no security-policy block)", await p.evaluate(() => typeof Sortable === "function" && !!window.hubLayout));
  const k0 = await keys(p);
  check("Overview has boxes to arrange", k0.length >= 4, k0.join(", "));
  check("Customize layout button is there", await p.locator("#v-overview .lay-edit").isVisible());
  // the quieter top bar (owner 2026-12-09, src/hub/topbar.ts): project picker, clock and Ask; the rest in the side menu
  check("Top bar holds only the project picker, the clock and Ask; nothing covers Customize", await p.evaluate(() => {
    const on = [...document.querySelectorAll("header.topbar :is(button,a,label)")].filter((e) => !e.closest(".ub-moved") && e.getClientRects().length && getComputedStyle(e).display !== "none").map((e) => e.id);
    const c = document.querySelector("#v-overview .lay-edit").getBoundingClientRect(), hit = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
    return on.sort().join() === "ub-ask,ub-clock,ubp-btn" && !!hit && !!hit.closest(".lay-edit"); }));

  // ---- mouse drag: mid-drag shows the dashed outline and a lifted copy, others already moved ----
  // the Today boxes above (hub-today, owner 2026-12-09) push the third box below a 900 px window: bring the boxes up
  // first, or the mouse is "moved" to a point off the screen and the drop never lands (stress test 2026-12-09)
  await p.evaluate(() => { const b = document.querySelector("#v-overview .boxes > .box"); scrollBy({ top: b.getBoundingClientRect().top - 90, behavior: "instant" }); /* the page glides otherwise, and the handle is measured before it stops */ }); await sleep(300);
  const g = p.locator("#v-overview .boxes > .box").first().locator(".grip");
  const gb = await g.boundingBox(), target = await p.locator("#v-overview .boxes > .box").nth(2).boundingBox();
  await p.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await p.mouse.down();
  const tx = target.x + target.width / 2, ty = target.y + target.height * 0.7;
  for (let i = 1; i <= 20; i++) { await p.mouse.move(gb.x + (tx - gb.x) * i / 20, gb.y + (ty - gb.y) * i / 20); await sleep(25); }
  await sleep(400);
  const mid = await p.evaluate(() => ({ ph: document.querySelectorAll("#v-overview .box.dnd-ph").length, lifted: document.querySelectorAll(".box.dnd-lifted").length,
    border: (() => { const x = document.querySelector("#v-overview .box.dnd-ph"); return x ? getComputedStyle(x).borderTopStyle : ""; })(),
    firstNow: document.querySelector("#v-overview .boxes > .box").dataset.key }));
  await p.screenshot({ path: SH + "layout-1-mid-drag.png" });
  check("While dragging: a dashed outline marks where it will land", mid.ph === 1 && mid.border === "dashed", JSON.stringify(mid));
  check("While dragging: a lifted copy follows the mouse", mid.lifted === 1);
  check("While dragging: the other boxes already moved (preview before letting go)", mid.firstNow !== k0[0], mid.firstNow);
  await p.mouse.up(); await sleep(600);
  const k1 = await keys(p);
  check("Drop: the box lands where the outline was; nothing else lost", k1.indexOf(k0[0]) >= 1 && k1.slice().sort().join() === k0.slice().sort().join(), k1.join(", "));
  check("Drop: no outline or copy left behind", !(await p.locator(".dnd-ph, .dnd-lifted").count()));
  const saved = await p.evaluate((id) => localStorage.getItem("ubp-order-" + id), PID);
  check("Drop: new order saved", !!saved && JSON.parse(saved)[k1.indexOf(k0[0])] === k0[0]);

  // ---- keyboard: Enter picks up, ArrowDown moves, Enter drops; Escape cancels ----
  const first = (await keys(p))[0];
  await p.locator("#v-overview .boxes > .box").first().locator(".grip").focus();
  await p.keyboard.press("Enter"); await sleep(150);
  check("Keyboard: Enter picks the box up (dashed outline)", await p.locator("#v-overview .box.kb-picked").count() === 1);
  await p.keyboard.press("ArrowDown"); await sleep(350); await p.keyboard.press("ArrowDown"); await sleep(350);
  await p.keyboard.press("Enter"); await sleep(300);
  const k2 = await keys(p);
  check("Keyboard: two arrows down then Enter moves it two places", k2[2] === first, k2.slice(0, 4).join(", "));
  check("Keyboard: focus stays on the moved box's handle", await p.evaluate(() => document.activeElement?.classList.contains("grip") && document.activeElement.closest(".box").dataset.key), first);
  await p.keyboard.press("Enter"); await p.keyboard.press("ArrowUp"); await sleep(300); await p.keyboard.press("Escape"); await sleep(400);
  check("Keyboard: Escape puts it back", (await keys(p)).join() === k2.join());

  // ---- Customize layout: Hide, Done, reload, Show, Reset ----
  await p.locator("#v-overview .lay-edit").click(); await sleep(300);
  const victim = (await keys(p))[1];
  const vbox = p.locator(`#v-overview .boxes > .box[data-key="${victim}"]`);
  check("Customize: every box gets a Hide button", await p.locator("#v-overview .box .lay-eye:visible").count() === (await keys(p)).length);
  await vbox.locator(".lay-eye").click(); await sleep(300);
  check("Customize: a hidden box stays visible but dimmed while customizing", await vbox.isVisible() && (await vbox.evaluate((e) => +getComputedStyle(e).opacity)) < 0.6);
  await p.screenshot({ path: SH + "layout-2-customize.png" });
  await p.locator("#v-overview .lay-done").click(); await sleep(400);
  check("Done: the hidden box is gone from the page", !(await vbox.isVisible()));
  await openOverview(p);
  check("Hidden box stays hidden after reload", !(await keys(p)).includes(victim) && await p.locator(`#v-overview .boxes > .box[data-key="${victim}"]`).count() === 1);
  await p.locator("#v-overview .lay-edit").click(); await sleep(300);
  await p.locator(`#v-overview .boxes > .box[data-key="${victim}"] .lay-eye`).click(); await p.locator("#v-overview .lay-done").click(); await sleep(400);
  check("Show brings it back", (await keys(p)).includes(victim));
  await p.locator("#v-overview .lay-edit").click(); await sleep(200);
  await p.locator("#v-overview .lay-reset").click(); await sleep(1200);
  check("Reset to default restores the original order", (await keys(p)).join() === k0.join(), (await keys(p)).slice(0, 4).join(", "));
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // ---- phone: touch drag with the handle ----
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await openOverview(ph);
  await ph.evaluate(() => Object.keys(localStorage).filter((k) => /^ubp-(order|hide)-/.test(k)).forEach((k) => localStorage.removeItem(k)));
  await openOverview(ph);
  const pk0 = await keys(ph);
  check("Phone: the top bar holds 3 controls on one row; bottom bar at most 5 items", await ph.evaluate(() => {
    const on = [...document.querySelectorAll("header.topbar :is(button,a,label)")].filter((e) => !e.closest(".ub-moved") && e.getClientRects().length && getComputedStyle(e).display !== "none");
    const tops = new Set(on.map((e) => Math.round(e.getBoundingClientRect().top / 8)));
    const bar = [...document.querySelectorAll("nav.side.ub-nav > *")].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== "none");
    return on.length === 3 && tops.size === 1 && bar.length <= 5; }));
  await ph.screenshot({ path: SH + "layout-0-phone-topbar.png" });
  const cdp = await ph.context().newCDPSession(ph);
  await ph.evaluate(() => { const w = document.querySelector("#v-overview .boxes"); window.scrollBy({ top: w.getBoundingClientRect().top - 60, behavior: "instant" }); }); await sleep(400);
  const hb = await ph.locator("#v-overview .boxes > .box").first().locator(".grip").boundingBox();
  const sb = await ph.locator("#v-overview .boxes > .box").nth(1).boundingBox();
  const x = hb.x + hb.width / 2, y0 = hb.y + hb.height / 2, y1 = sb.y + sb.height * 0.75;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 20; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (y1 - y0) * i / 20 }] }); await sleep(30); }
  await sleep(300);
  const tmid = await ph.evaluate(() => document.querySelectorAll("#v-overview .box.dnd-ph").length);
  await ph.screenshot({ path: SH + "layout-3-phone-drag.png" });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(600);
  const pk1 = await keys(ph);
  check("Phone: touch drag on the handle shows the outline and moves the box", tmid === 1 && pk1[1] === pk0[0], `${tmid} / ${pk1.slice(0, 3).join(", ")}`);
  check("No page errors (phone)", !ph.errs.length, ph.errs.join(" | ").slice(0, 300));
  await ph.evaluate(() => Object.keys(localStorage).filter((k) => /^ubp-(order|hide)-/.test(k)).forEach((k) => localStorage.removeItem(k)));

  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} LAYOUT CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
