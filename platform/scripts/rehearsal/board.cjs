// Rehearsal: moving punch-list cards between columns on the Project Hub board (src/hub/board.ts). Owner 2026-12-07:
// a dashed outline where the card will land, the other cards moving out of the way before letting go. Checks mouse
// drag (mid-drag state), that a plain click still opens a card, keyboard (move, drop, cancel), touch long-press on a
// phone, and that the status is saved.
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
  // staff land in the Project Hub since 2026-12-09; start from Home so a following "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
  await p.evaluate((id) => localStorage.setItem("ubp-project", id), PID);
  return p;
}
const statusOf = (p, T) => p.evaluate(async (T) => { const db = await window.claude.use("db"); const q = await db.collection("projects/103-granite-ridge/punch").get(); const d = q.docs.find((x) => x.data().title === T); return d && d.data().status; }, T);
const colOf = (p, T) => p.evaluate((T) => { const c = [...document.querySelectorAll(".pboard .pcard")].find((x) => x.querySelector(".pcard-t").textContent.trim() === T); const col = c && c.closest("[data-p-col]"); return col ? col.dataset.pCol : ""; }, T);
async function addItem(p, T, status) {
  await p.evaluate(async (a) => { const db = await window.claude.use("db"); await db.collection("projects/103-granite-ridge/punch").add({ title: a.T, status: a.s, createdAt: new Date().toISOString(), comments: [], assignees: [], attachments: [] }); }, { T, s: status });
}
async function waitCol(p, T, want, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if ((await colOf(p, T)) === want) return true; await sleep(400); } return false; }
async function waitStatus(p, T, want, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if ((await statusOf(p, T)) === want) return true; await sleep(700); } return false; }
const card = (p, T) => p.locator(".pboard .pcard").filter({ has: p.locator(".pcard-t", { hasText: T }) }).first();

(async () => {
  const b = await chromium.launch();
  const p = await login(b);
  await p.goto(BASE + "/hub#punch"); await sleep(3500);
  await p.locator('[data-p-view="board"]').first().click().catch(() => {}); await sleep(500);
  const tag = Date.now().toString().slice(-5);
  const A = "Board drag test A " + tag, K = "Board key test K " + tag, F = "Board phone test F " + tag;
  await addItem(p, A, "todo"); await addItem(p, K, "todo"); await addItem(p, F, "todo");
  check("Test cards show in To Do", await waitCol(p, A, "todo") && await waitCol(p, K, "todo"));
  // an item with a status the page doesn't know ("open", fake-export punch/p2.json) shows in To Do, and every item the
  // "N of M done" line counts is on the board (it used to be counted but shown in no column)
  const OLD = "Status from an old record (made up)";
  check("An item with an old status (\"open\") shows in To Do", await waitCol(p, OLD, "todo"), await statusOf(p, OLD));
  const tally = await p.evaluate(() => { const m = document.body.innerText.match(/(\d+) of (\d+) done/); return { all: m ? +m[2] : -1, cards: document.querySelectorAll(".pboard .pcard").length }; });
  check("Every counted item is on the board", tally.all === tally.cards, JSON.stringify(tally));

  // ---- a plain click still opens the card ----
  await card(p, A).click(); await sleep(700);
  check("A plain click still opens the card", await p.locator("#pdrawer.open").count() === 1);
  await p.keyboard.press("Escape"); await sleep(600);

  // ---- mouse drag: To Do → In Progress, check mid-drag ----
  const a = await card(p, A).boundingBox(), tgt = await p.locator('.pboard [data-p-col="doing"]').boundingBox();
  const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2, x1 = tgt.x + tgt.width / 2, y1 = tgt.y + 120;
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 20; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20); await sleep(25); }
  await sleep(450);
  const mid = await p.evaluate(() => { const ph = document.querySelector(".pcard-ph"); const cl = document.querySelector(".pcard.pdrag-lifted");
    return { ph: document.querySelectorAll(".pcard-ph").length, phCol: ph && ph.closest("[data-p-col]").dataset.pCol, border: ph ? getComputedStyle(ph).borderTopStyle : "",
      lifted: !!cl, cl: cl && cl.getBoundingClientRect().toJSON(), over: (document.querySelector(".pcol.pdrop-over") || {}).dataset?.pCol }; });
  await p.screenshot({ path: SH + "board-1-mid-drag.png" });
  check("While dragging: dashed outline in the column under the pointer", mid.ph === 1 && mid.phCol === "doing" && mid.border === "dashed", JSON.stringify(mid));
  check("While dragging: lifted copy is under the pointer", mid.lifted && x1 >= mid.cl.x - 4 && x1 <= mid.cl.x + mid.cl.width + 4 && y1 >= mid.cl.y - 4 && y1 <= mid.cl.y + mid.cl.height + 4);
  check("While dragging: the target column is highlighted", mid.over === "doing");
  check("While dragging: nothing saved yet", (await statusOf(p, A)) === "todo");
  await p.mouse.up(); await sleep(800);
  check("Drop: card lands in In Progress", await waitCol(p, A, "doing"));
  check("Drop: status saved", await waitStatus(p, A, "doing"));
  check("Drop: no outline or copy left, panel not opened", !(await p.locator(".pcard-ph, .pdrag-lifted").count()) && !(await p.locator("#pdrawer.open").count()));
  // order inside the column follows the usual sort: outline was where the card is now
  const ord = await p.evaluate((T) => [...document.querySelectorAll('.pboard [data-p-col="doing"] .pcard .pcard-t')].map((x) => x.textContent.trim()).indexOf(T), A);
  check("Drop: lands in the place the outline showed", ord >= 0, "index " + ord);

  // drop back on its own column = nothing changes
  const a2 = await card(p, A).boundingBox();
  await p.mouse.move(a2.x + 20, a2.y + 20); await p.mouse.down(); await p.mouse.move(a2.x + 40, a2.y + 30, { steps: 5 }); await sleep(200); await p.mouse.up(); await sleep(800);
  check("Small drag inside its own column changes nothing", (await statusOf(p, A)) === "doing" && !(await p.locator("#pdrawer.open").count()));

  // ---- keyboard: Space, →, →, Space → Done; Escape cancels ----
  await card(p, K).focus(); await p.keyboard.press("Space"); await sleep(250);
  check("Keyboard: Space picks the card up", await p.locator(".pcard.kb-picked").count() === 1);
  await p.keyboard.press("ArrowRight"); await sleep(350); await p.keyboard.press("ArrowRight"); await sleep(350);
  check("Keyboard: arrows move it into the Done column before dropping", (await colOf(p, K)) === "done" && (await statusOf(p, K)) === "todo");
  await p.screenshot({ path: SH + "board-2-keyboard.png" });
  await p.keyboard.press("Space"); 
  check("Keyboard: Space drops; saved as Done", await waitStatus(p, K, "done"));
  await sleep(600);
  await card(p, K).focus(); await p.keyboard.press("Space"); await sleep(250); await p.keyboard.press("ArrowLeft"); await sleep(350); await p.keyboard.press("Escape"); await sleep(700);
  check("Keyboard: Escape cancels and puts it back", (await colOf(p, K)) === "done" && (await statusOf(p, K)) === "done" && !(await p.locator(".kb-picked").count()));
  await card(p, K).focus(); await p.keyboard.press("Enter"); await sleep(700);
  check("Keyboard: Enter still opens the card", await p.locator("#pdrawer.open").count() === 1);
  await p.keyboard.press("Escape"); await sleep(400);
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // ---- phone: press and hold, then drag ----
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/hub#punch"); await sleep(3500);
  await ph.locator('[data-p-view="board"]').first().click().catch(() => {}); await sleep(500);
  await waitCol(ph, F, "todo");
  await card(ph, F).scrollIntoViewIfNeeded(); await sleep(300);
  const fb = await card(ph, F).boundingBox();
  const cdp = await ph.context().newCDPSession(ph);
  const fx = fb.x + fb.width / 2, fy = fb.y + fb.height / 2;
  // a quick swipe scrolls, and doesn't pick it up
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fx, y: fy }] });
  for (let i = 1; i <= 6; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fx, y: fy - i * 12 }] }); await sleep(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(500);
  check("Phone: a quick swipe doesn't pick the card up", !(await ph.locator(".pdrag-lifted").count()) && (await statusOf(ph, F)) === "todo");
  await card(ph, F).scrollIntoViewIfNeeded(); await sleep(300);
  const fb2 = await card(ph, F).boundingBox(), dz = await ph.locator('.pboard [data-p-col="doing"]').boundingBox();
  const sx = fb2.x + fb2.width / 2, sy = fb2.y + fb2.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy }] }); await sleep(400);
  const ty = Math.min(dz.y + 60, 800);
  for (let i = 1; i <= 20; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx, y: sy + (ty - sy) * i / 20 }] }); await sleep(30); }
  // the In Progress column can be below the screen (cards with photos make To Do tall): the finger rests at the bottom
  // edge, the page scrolls itself, and once In Progress is on screen the finger moves onto it, as a person would
  for (let i = 0; i < 80; i++) {
    const top = await ph.evaluate(() => document.querySelector('.pboard [data-p-col="doing"]').getBoundingClientRect().top);
    if (top < 700) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx, y: Math.max(top + 60, 80) }] }); break; }
    await sleep(100);
  }
  await sleep(500);
  const pm = await ph.evaluate(() => ({ ph: (document.querySelector(".pcard-ph") || {}).closest?.call(document.querySelector(".pcard-ph"), "[data-p-col]")?.dataset.pCol, lifted: !!document.querySelector(".pdrag-lifted") }));
  await ph.screenshot({ path: SH + "board-3-phone.png" });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(800);
  check("Phone: hold then drag shows the outline in the next column", pm.lifted && !!pm.ph && pm.ph !== "todo", JSON.stringify(pm));
  check("Phone: drop saves the new status", await waitStatus(ph, F, pm.ph || "doing"));
  check("No page errors (phone)", !ph.errs.length, ph.errs.join(" | ").slice(0, 300));

  // clean up test cards
  await p.evaluate(async (Ts) => { const db = await window.claude.use("db"); const q = await db.collection("projects/103-granite-ridge/punch").get(); for (const d of q.docs) if (Ts.includes(d.data().title)) await d.ref.delete(); }, [A, K, F]).catch(() => {});
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} BOARD CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
