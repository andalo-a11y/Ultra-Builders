// Rehearsal: reordering website lists (src/components/SortableList.tsx, dnd-kit): My settings → Menu and the
// Fields panel of saved views. Owner 2026-12-06: reordering was glitchy; wants a dashed outline where it lands and the
// others moving out of the way before letting go. Checks mouse drag (mid-drag state), keyboard, ↑/↓ (quick clicks
// don't close the Fields panel), touch on a phone, and that the new order is saved.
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
const menuOrder = (p) => p.$$eval(".menu-ed > li", (ls) => ls.map((l) => l.dataset.id));
async function resetMenu(p) {
  await p.goto(BASE + "/settings/me#menu"); await sleep(1200);
  const r = p.locator("#menu").getByRole("button", { name: "Reset", exact: true });
  if (await r.count()) { await r.click(); await sleep(1500); await p.reload(); await sleep(1200); }
}
async function drag(p, from, to, frac = 0.75) {
  const a = await from.boundingBox(), t = await to.boundingBox();
  const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2, y1 = t.y + t.height * frac;
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 16; i++) { await p.mouse.move(x0 + 2, y0 + (y1 - y0) * i / 16); await sleep(25); }
  await sleep(350);
  return { x: x0 + 2, y: y1 };
}

(async () => {
  const b = await chromium.launch();
  const p = await login(b);

  // ---- My settings → Menu ----
  await resetMenu(p);
  const m0 = await menuOrder(p);
  check("Menu list shows a ⋮⋮ handle on every row", m0.length >= 5 && await p.locator(".menu-ed .dnd-handle").count() === m0.length, m0.join(" "));
  const rows = p.locator(".menu-ed > li");
  const ptr = await drag(p, rows.nth(3).locator(".dnd-handle"), rows.nth(1), 0.3);
  const mid = await p.evaluate(() => ({ ph: document.querySelectorAll(".menu-ed li.dnd-ph").length, lifted: document.querySelectorAll(".dnd-lifted-row").length,
    outline: (() => { const x = document.querySelector(".menu-ed li.dnd-ph"); return x ? getComputedStyle(x).outlineStyle : ""; })(),
    order: [...document.querySelectorAll(".menu-ed > li")].map((l) => l.dataset.id) }));
  mid.moved = mid.order.join() !== m0.join();
  await p.screenshot({ path: SH + "reorder-1-menu-mid-drag.png" });
  check("Menu, while dragging: dashed outline where it will land", mid.ph === 1 && mid.outline === "dashed", JSON.stringify(mid));
  const lr = await p.locator(".dnd-lifted-row").boundingBox();
  check("Menu, while dragging: lifted copy is right under the pointer", mid.lifted === 1 && !!lr && ptr.y >= lr.y - 6 && ptr.y <= lr.y + lr.height + 6 && ptr.x >= lr.x - 6 && ptr.x <= lr.x + lr.width + 6, JSON.stringify({ lr, ptr }));
  check("Menu, while dragging: other rows slide out of the way", mid.moved);
  await p.mouse.up(); await sleep(1500);
  const m1 = await menuOrder(p);
  check("Menu: drop puts the page exactly where the outline was", m1.join() === mid.order.join() && m1.indexOf(m0[3]) < 3 && m1.slice().sort().join() === m0.slice().sort().join(), m1.join(" "));
  check("Menu: nothing left behind after the drop", !(await p.locator(".dnd-ph, .dnd-lifted-row").count()));
  await p.reload(); await sleep(1500);
  check("Menu: new order saved (after reload)", (await menuOrder(p)).join() === m1.join(), (await menuOrder(p)).join(" "));
  const side = await p.$$eval(".gside a[href]", (as) => as.map((a) => a.getAttribute("href")));
  const sideOrder = side.filter((h, i) => m1.includes(h) && side.indexOf(h) === i && i > 0);
  check("Side menu follows the new order", m1.filter((h) => sideOrder.includes(h)).join() === sideOrder.join(), sideOrder.join(" "));

  // keyboard: Space picks up, ArrowDown, Space drops
  const k0 = await menuOrder(p);
  await rows.nth(1).locator(".dnd-handle").focus();
  await p.keyboard.press("Space"); await sleep(250); await p.keyboard.press("ArrowDown"); await sleep(400); await p.keyboard.press("Space"); await sleep(1500);
  const k1 = await menuOrder(p);
  check("Menu, keyboard: Space, ↓, Space moves it one place", k1[2] === k0[1] && k1[1] === k0[2], k1.slice(0, 4).join(" "));
  await rows.nth(2).locator(".dnd-handle").focus();
  await p.keyboard.press("Space"); await sleep(250); await p.keyboard.press("ArrowUp"); await sleep(300); await p.keyboard.press("Escape"); await sleep(800);
  check("Menu, keyboard: Escape cancels", (await menuOrder(p)).join() === k1.join());

  // ↑ button: two quick clicks move it two places
  const u0 = await menuOrder(p);
  const up = p.locator(".menu-ed > li").nth(4).getByRole("button", { name: /up$/ });
  await up.click(); await p.locator(`.menu-ed > li[data-id="${u0[4]}"]`).getByRole("button", { name: /up$/ }).click(); await sleep(1800);
  check("Menu: two quick ↑ clicks move it two places", (await menuOrder(p))[2] === u0[4], (await menuOrder(p)).slice(0, 5).join(" "));
  await resetMenu(p);
  check("Menu: Reset restores the default order", (await menuOrder(p)).join() === m0.join());

  // ---- Fields panel (Projects page saved views) ----
  // the saved views show only when some project isn't matched to the Hub: make one here, not count on another suite's leftovers
  const { sql } = require("./hub-helpers.cjs");
  sql("insert into public.projects (company_id, name) select company_id, 'ZZ Reorder test' from public.projects where hub_ref is not null limit 1");
  process.on("exit", () => { try { sql("delete from public.projects where name = 'ZZ Reorder test'"); } catch (e) { console.log("cleanup: " + e.message); } });
  await p.goto(BASE + "/projects"); await sleep(1500);
  await p.getByRole("button", { name: /^Fields/ }).click(); await sleep(300);
  const fOrder = () => p.$$eval(".vb-fields > li", (ls) => ls.map((l) => l.dataset.id));
  const f0 = await fOrder();
  check("Fields panel has handles", f0.length >= 5 && await p.locator(".vb-fields .dnd-handle").count() === f0.length, f0.join(" "));
  const fr = p.locator(".vb-fields > li");
  const fptr = await drag(p, fr.nth(4).locator(".dnd-handle"), fr.nth(2), 0.3);
  const fmid = await p.evaluate(() => ({ ph: document.querySelectorAll(".vb-fields li.dnd-ph").length, lifted: document.querySelectorAll(".dnd-lifted-row").length }));
  const flr = await p.locator(".dnd-lifted-row").boundingBox();
  fmid.under = !!flr && fptr.y >= flr.y - 6 && fptr.y <= flr.y + flr.height + 6;
  await p.screenshot({ path: SH + "reorder-2-fields-mid-drag.png" });
  check("Fields, while dragging: dashed outline, lifted copy under the pointer", fmid.ph === 1 && fmid.lifted === 1 && fmid.under, JSON.stringify(fmid));
  await p.mouse.up(); await sleep(800);
  const f1 = await fOrder();
  check("Fields: drop moves the field", f1[2] === f0[4], f1.join(" "));
  check("Fields: the panel stays open after dragging", await p.locator(".vb-pop").isVisible());
  const q = p.locator(`.vb-fields > li[data-id="${f1[3]}"]`).getByRole("button", { name: /up$/ });
  await q.click(); await p.locator(`.vb-fields > li[data-id="${f1[3]}"]`).getByRole("button", { name: /up$/ }).click(); await sleep(500);
  check("Fields: quick ↑ clicks work and don't close the panel", await p.locator(".vb-pop").isVisible() && (await fOrder())[1] === f1[3], (await fOrder()).join(" "));
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // ---- phone: touch drag on the Menu handle ----
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await resetMenu(ph);
  const t0 = await menuOrder(ph);
  await ph.locator(".menu-ed").scrollIntoViewIfNeeded(); await sleep(300);
  const h = await ph.locator(".menu-ed > li").nth(1).locator(".dnd-handle").boundingBox(), tg = await ph.locator(".menu-ed > li").nth(3).boundingBox();
  const cdp = await ph.context().newCDPSession(ph);
  const x = h.x + h.width / 2, y0 = h.y + h.height / 2, y1 = tg.y + tg.height * 0.7;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] }); await sleep(300);
  for (let i = 1; i <= 16; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (y1 - y0) * i / 16 }] }); await sleep(30); }
  await sleep(300);
  const tph = await ph.evaluate(() => document.querySelectorAll(".menu-ed li.dnd-ph").length);
  await ph.screenshot({ path: SH + "reorder-3-phone.png" });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(1500);
  const t1 = await menuOrder(ph);
  check("Phone: touch drag on the handle shows the outline and moves the page", tph === 1 && t1[3] === t0[1], `${tph} / ${t1.slice(0, 5).join(" ")}`);
  await resetMenu(ph);
  check("No page errors (phone)", !ph.errs.length, ph.errs.join(" | ").slice(0, 300));

  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} REORDER CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
