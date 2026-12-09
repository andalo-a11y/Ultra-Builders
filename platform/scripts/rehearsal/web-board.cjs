// Rehearsal: moving items between columns on a project's board on the website (components/ItemBoard.tsx, dnd-kit).
// Owner 2026-12-07: a dashed outline where the card will land, other cards moving out of the way before letting go.
// Checks mouse drag (mid-drag state, nothing saved yet), click still opens, keyboard (move, drop, cancel, Enter opens),
// touch hold-then-drag on a phone (a quick swipe still scrolls), and that the status is saved.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };

async function login(b, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", "owner@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const statusOf = (t) => sql(`select status from items where title = '${t}'`);
const colOf = (p, t) => p.evaluate((t) => { const c = [...document.querySelectorAll(".board .icard:not(.dnd-src)")].find((x) => x.querySelector(".title")?.textContent.trim() === t); return c?.closest("[data-col]")?.dataset.col ?? ""; }, t);
const card = (p, t) => p.locator(".board .icard:not(.dnd-src)").filter({ has: p.locator(".title", { hasText: t }) }).first();
async function waitStatus(t, want, ms = 10000) { const s = Date.now(); while (Date.now() - s < ms) { if (statusOf(t) === want) return true; await sleep(400); } return false; }
async function openBoard(p, P) {
  await p.goto(`${BASE}/projects/${P}`); await sleep(1200);
  await p.getByRole("button", { name: "Board", exact: true }).click(); await sleep(500);
}

(async () => {
  const P = "33333333-3333-3333-3333-333333333333" /* setup.sh's website project, by id: matching it to a Hub project renames it */, C = sql(`select company_id from projects where id = '${P}'`);
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`);
  sql(`delete from items where project_id = '${P}' and title like 'WB %'`);
  for (const [t, st, due] of [["WB Mouse card", "todo", "2026-12-08"], ["WB Key card", "todo", "2026-12-09"], ["WB Phone card", "todo", "2026-12-07"], ["WB Early doing", "doing", "2026-12-01"], ["WB Late doing", "doing", "2026-12-30"]])
    sql(`insert into items (company_id, project_id, title, status, due_date, created_by) values ('${C}', '${P}', '${t}', '${st}', '${due}', '${owner}')`);
  const b = await chromium.launch();
  const p = await login(b);
  await openBoard(p, P);
  check("Board shows the test cards", (await colOf(p, "WB Mouse card")) === "todo" && (await colOf(p, "WB Early doing")) === "doing");

  // a plain click still opens the item
  // the item opens through the address (?item=); on a busy machine that took over the old fixed 900 ms, and the late
  // open then broke the drag steps below (stress test 2026-12-09): wait for it, and for it to close again
  await card(p, "WB Mouse card").click(); await p.waitForURL(/item=/, { timeout: 15000 }).catch(() => {});
  check("A plain click still opens the item", /item=/.test(p.url()), p.url());
  await p.keyboard.press("Escape"); await p.waitForURL((u) => !/item=/.test(u.search), { timeout: 5000 }).catch(() => {});
  if (/item=/.test(p.url())) await openBoard(p, P); else await sleep(300);

  // ---- mouse drag To Do → In Progress (sorted by due: lands between Early and Late) ----
  const a = await card(p, "WB Mouse card").boundingBox(), tgt = await p.locator('.board [data-col="doing"]').boundingBox();
  const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2, x1 = tgt.x + tgt.width / 2, y1 = tgt.y + 70;
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 20; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20); await sleep(25); }
  await sleep(450);
  const mid = await p.evaluate(() => { const ph = document.querySelector(".icard-ph"), l = document.querySelector(".icard-lifted");
    const col = ph?.closest("[data-col]"); const kids = col ? [...col.children].map((k) => k.classList.contains("icard-ph") ? "PH" : k.querySelector?.(".title")?.textContent.trim()).filter(Boolean) : [];
    return { ph: document.querySelectorAll(".icard-ph").length, col: col?.dataset.col, border: ph ? getComputedStyle(ph).borderTopStyle : "", kids, lifted: l?.getBoundingClientRect().toJSON() }; });
  await p.screenshot({ path: SH + "web-board-1-mid-drag.png" });
  check("While dragging: dashed outline in the column under the pointer", mid.ph === 1 && mid.col === "doing" && mid.border === "dashed", JSON.stringify(mid));
  const ei = mid.kids.indexOf("WB Early doing"), pi = mid.kids.indexOf("PH"), li = mid.kids.indexOf("WB Late doing");
  check("While dragging: outline sits where it will land (by due date), others moved", ei >= 0 && ei < pi && pi < li, mid.kids.join(" | "));
  check("While dragging: lifted copy is under the pointer", !!mid.lifted && x1 >= mid.lifted.x - 4 && x1 <= mid.lifted.right + 4 && y1 >= mid.lifted.y - 4 && y1 <= mid.lifted.bottom + 4, JSON.stringify(mid.lifted));
  check("While dragging: nothing saved yet", statusOf("WB Mouse card") === "todo");
  await p.mouse.up(); await sleep(900);
  check("Drop: saved as In Progress", await waitStatus("WB Mouse card", "doing"));
  // the drop animation finishes before the list settles; on a busy machine 900 ms wasn't enough (2026-12-08)
  await p.locator(".icard-ph, .icard-lifted").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  const after = await p.evaluate(() => [...document.querySelectorAll('.board [data-col="doing"] .icard .title')].map((x) => x.textContent.trim()));
  check("Drop: card is where the outline was", after.indexOf("WB Early doing") < after.indexOf("WB Mouse card") && after.indexOf("WB Mouse card") < after.indexOf("WB Late doing"), after.join(" | "));
  check("Drop: no outline or copy left, item not opened", !(await p.locator(".icard-ph, .icard-lifted").count()) && !/item=/.test(p.url()));
  await p.reload(); await sleep(1200); await p.getByRole("button", { name: "Board", exact: true }).click(); await sleep(400);
  check("After reload: still in In Progress", (await colOf(p, "WB Mouse card")) === "doing");

  // ---- keyboard ----
  await card(p, "WB Key card").focus(); await p.keyboard.press("Space"); await sleep(250);
  check("Keyboard: Space picks the card up", await p.locator(".icard.kb-picked").count() === 1);
  await p.keyboard.press("ArrowRight"); await sleep(300); await p.keyboard.press("ArrowRight"); await sleep(300);
  check("Keyboard: arrows move it to Done before dropping (nothing saved yet)", (await colOf(p, "WB Key card")) === "done" && statusOf("WB Key card") === "todo");
  await p.screenshot({ path: SH + "web-board-2-keyboard.png" });
  await p.keyboard.press("Space");
  check("Keyboard: Space drops; saved as Done", await waitStatus("WB Key card", "done"));
  await sleep(500);
  await card(p, "WB Key card").focus(); await p.keyboard.press("Space"); await sleep(200); await p.keyboard.press("ArrowLeft"); await sleep(300); await p.keyboard.press("Escape"); await sleep(500);
  check("Keyboard: Escape cancels", (await colOf(p, "WB Key card")) === "done" && statusOf("WB Key card") === "done" && !(await p.locator(".kb-picked").count()));
  await card(p, "WB Key card").focus(); await p.keyboard.press("Enter"); await p.waitForURL(/item=/, { timeout: 15000 }).catch(() => {});
  check("Keyboard: Enter still opens the item", /item=/.test(p.url()));
  check("No page errors (desktop)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // ---- phone ----
  const ph = await login(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await openBoard(ph, P);
  await card(ph, "WB Phone card").scrollIntoViewIfNeeded(); await sleep(300);
  const cdp = await ph.context().newCDPSession(ph);
  let fb = await card(ph, "WB Phone card").boundingBox(); let fx = fb.x + fb.width / 2, fy = fb.y + fb.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fx, y: fy }] });
  for (let i = 1; i <= 6; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fx - i * 15, y: fy }] }); await sleep(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(500);
  check("Phone: a quick swipe doesn't pick the card up", !(await ph.locator(".icard-lifted").count()) && statusOf("WB Phone card") === "todo");
  await card(ph, "WB Phone card").scrollIntoViewIfNeeded(); await sleep(300);
  fb = await card(ph, "WB Phone card").boundingBox(); fx = fb.x + fb.width / 2; fy = fb.y + fb.height / 2;
  const dz = await ph.locator('.board [data-col="doing"]').boundingBox();
  const tx = Math.min(dz.x + 60, 370), ty = Math.min(Math.max(dz.y + 60, 100), 800);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fx, y: fy }] }); await sleep(400);
  for (let i = 1; i <= 20; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fx + (tx - fx) * i / 20, y: fy + (ty - fy) * i / 20 }] }); await sleep(30); }
  await sleep(500);
  const pm = await ph.evaluate(() => ({ col: document.querySelector(".icard-ph")?.closest("[data-col]")?.dataset.col ?? "", lifted: !!document.querySelector(".icard-lifted") }));
  await ph.screenshot({ path: SH + "web-board-3-phone.png" });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(800);
  check("Phone: hold then drag shows the outline in another column", pm.lifted && !!pm.col && pm.col !== "todo", JSON.stringify(pm));
  check("Phone: drop saves the new status", await waitStatus("WB Phone card", pm.col || "doing"));
  check("No page errors (phone)", !ph.errs.length, ph.errs.join(" | ").slice(0, 300));

  sql(`delete from items where project_id = '${P}' and title like 'WB %'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} WEB BOARD CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
