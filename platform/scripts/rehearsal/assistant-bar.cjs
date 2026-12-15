// Rehearsal: the assistant in the TOP BAR (owner approved 2026-12-07). Fake data only; the fake model (fake-claude.mjs)
// and the real function code (assistant-host.mjs) answer, as in assistant.cjs.
// Checks: the owner sees "✦ Ask" in the top bar on the website pages (Time, Projects, Client Portals: one menu, the Hub's
// top bar, owner 2026-12-11) and every Hub tab, on a computer and a phone;
// it opens (computer: side card that narrows the page; phone: bottom sheet), sends a message, closes with Esc, the
// close button, dragging the sheet down and tapping outside; ⌘J/Ctrl+J toggles; the Hub passes the open project and
// tab; nothing is covered while it's closed (Hub "+ New", the item drawer's buttons, bottom bars); field,
// office (not in NEXT_PUBLIC_ASSISTANT_ROLES) and guests don't get it; /assistant/embed needs sign-in, can be framed
// only by this website, and every other page still refuses to be framed.
// Screenshots: $REHEARSAL_DIR/shots/assistant-bar/ (or $AI_BAR_SHOTS).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.AI_BAR_SHOTS || DIR + "/shots/assistant-bar") + "/", LOG = DIR + "/fake-claude.jsonl";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const DESK = { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PROJ = "103-granite-ridge";
fs.mkdirSync(SH, { recursive: true });

async function login(b, who, opts = DESK) {
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((p) => { try { if (!localStorage.getItem("ubp-project")) localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.errs.push(m.text()));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  // sign-in opens All Projects every time (owner 2026-12-15); this suite works in one project: put it back and reopen
  if (/\/hub/.test(p.url())) { await p.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, PROJ); await p.reload(); await p.waitForLoadState("domcontentloaded").catch(() => {}); }
  return p;
}
const visible = (p, sel) => p.locator(sel).first().isVisible().catch(() => false);
// the element really on top at the centre of `sel` is `sel` itself (or inside it): nothing covers it
const onTop = (p, sel) => p.evaluate((s) => { const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); if (!el) return "missing";
  const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return "off screen"; const top = document.elementFromPoint(x, y);
  return top && (el === top || el.contains(top)) ? true : (top ? top.tagName + "#" + top.id + "." + top.className : "nothing"); }, sel);
// nothing of the assistant catches a tap anywhere on screen while it's closed
const nothingCatches = (p) => p.evaluate(() => { const bad = []; for (let x = 5; x < innerWidth; x += 37) for (let y = 5; y < innerHeight; y += 41) {
  const e = document.elementFromPoint(x, y); if (e && e.closest("#ai-dock,.ai-scrim,#ub-ai,#ub-ai-scrim")) bad.push(x + "," + y); } return bad.length ? bad.slice(0, 3).join(" ") : true; });
const isOpen = (p, sel) => p.evaluate((s) => { const d = document.querySelector(s); return !!d && d.getAttribute("data-open") === "true"; }, sel);
const waitClosed = async (p, sel) => { await p.waitForFunction((s) => { const d = document.querySelector(s); return !d || (d.getAttribute("data-open") !== "true" && getComputedStyle(d).visibility === "hidden"); }, sel, { timeout: 3000 }).catch(() => {}); return !(await isOpen(p, sel)); };
async function askIn(scope, q) {
  const n = await scope.locator(".ai-msg.assistant").count();
  await scope.locator(".ai-compose textarea").fill(q); await scope.locator(".ai-compose textarea").press("Enter");
  await scope.locator(".ai-msg.assistant").nth(n).waitFor({ timeout: 15000 });
  await scope.locator(".ai-send:not(.stop)").waitFor({ timeout: 30000 });
  return scope.locator(".ai-msg.assistant").nth(n).innerText();
}
async function dragDown(p, handleSel, dy = 260) {
  const h = await p.locator(handleSel).boundingBox(); const x = h.x + h.width / 2, y = h.y + h.height / 2;
  await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 8; i++) { await p.mouse.move(x, y + (dy * i) / 8); await sleep(16); }
  await p.mouse.up();
}
const hubFrame = (p) => p.frameLocator("#ub-ai iframe");
// the Hub's top bar is on one line: left, middle and right groups don't overlap and nothing runs off screen
// (buttons moved to the menu, src/hub/topbar.ts, stay in the bar visually hidden: .ub-moved, not counted)
const hubBarFits = (p) => p.evaluate(() => { const vis = (e) => e.getClientRects().length && !e.classList.contains("ub-moved"); const box = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => e.getBoundingClientRect());
  const L = box(".topbar .tb-l > *"), C = box(".topbar .tb-c > *"), R = box(".topbar .tb-r > *"), W = document.documentElement.clientWidth;
  const all = [...L, ...C, ...R]; if (all.some((r) => r.left < -1 || r.right > W + 1)) return "off screen";
  const tb = document.querySelector(".topbar").getBoundingClientRect().right; if (all.some((r) => r.right > tb + 1)) return "past the top bar";
  const dock = document.querySelector("#ub-ai[data-open=\"true\"], html.ub-ai-open #ub-ai");
  if (dock) { const d = dock.getBoundingClientRect(); if (d.width && all.some((r) => r.right > d.left + 1 && r.bottom > d.top && r.top < d.bottom)) return "under the panel"; }
  const hit = (a, b) => a.some((x) => b.some((y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom && y.top < x.bottom));
  return hit(C, R) || hit(L, C) ? "overlap" : true; });
const WIDE = { width: 1700, height: 950 };

(async () => {
  try { fs.unlinkSync(LOG); } catch {}
  sql("delete from assistant_settings where monthly_cap_usd = 0");
  const b = await chromium.launch();

  // ================= owner, computer: website pages =================
  // one menu (owner 2026-12-11): website pages have the Hub's top bar, with the same ✦ Ask as the Hub (#ub-ask, panel
  // #ub-ai with the assistant in its frame); /home and /my-work now open Today in the Hub
  const o = await login(b, "owner");
  const SITE = ["/time", "/projects", "/portals"];   // (not Messages: the rehearsal stack runs without realtime)
  for (const path of SITE) {
    await o.goto(BASE + path); await o.waitForSelector("#ubm");
    check(`Computer ${path}: ✦ Ask in the top bar (one menu)`, await visible(o, "header.topbar #ub-ask") && (await o.locator("#ub-ask").innerText()).includes("Ask") && (await o.locator("#ub-ask").count()) === 1);
    check(`Computer ${path}: no floating assistant button, no second Ask`, (await o.locator(".ai-fab, .gask, #ai-dock").count()) === 0);
  }
  await o.goto(BASE + "/time"); await o.waitForSelector("#ub-ask"); await sleep(600);
  await o.screenshot({ path: SH + "site-desktop-closed.png" });
  check("Website page closed: nothing of the assistant catches clicks", (await nothingCatches(o)) === true);
  const padBefore = await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight));
  await o.click("#ub-ask"); await o.waitForSelector('#ub-ai[data-open="true"]');
  const sf = hubFrame(o); await sf.locator(".ai-compose textarea").waitFor({ timeout: 15000 }); await sleep(450);
  check("Click opens the side panel", await isOpen(o, "#ub-ai"));
  check("1300 px computer: the panel slides over the page, below the top bar; ✦ and the clock stay usable",
    (await o.locator("#ub-ai").boundingBox()).y >= (await o.locator("#ub-ask").boundingBox()).y + 44 && (await onTop(o, "#ub-ask")) === true && (await onTop(o, "#ub-clock")) === true);
  check("✦ Ask still visible and shows it's open", await visible(o, "#ub-ask") && (await o.getAttribute("#ub-ask", "aria-expanded")) === "true");
  const hello = await askIn(sf, "hello");
  check("Sends a message and the answer streams in", hello.includes("Hello from the rehearsal model."), hello.slice(0, 80));
  await o.screenshot({ path: SH + "site-desktop-open.png" });
  await sf.locator(".ai-compose textarea").click(); await o.keyboard.press("Escape");
  check("Esc closes", await waitClosed(o, "#ub-ai"));
  check("Closed: page width back", (await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight))) === padBefore);
  check("Closed: nothing of the assistant catches clicks", (await nothingCatches(o)) === true);
  await o.keyboard.press("Control+j"); await sleep(500);
  check("Ctrl+J opens", await isOpen(o, "#ub-ai"));
  check("The chat is kept while closed", (await sf.locator(".ai-msg").count()) >= 2);
  await sf.locator(".ai-compose textarea").click(); await o.keyboard.press("Control+j");
  check("Ctrl+J closes", await waitClosed(o, "#ub-ai"));
  await o.keyboard.press("Meta+j"); await sleep(500);
  check("⌘J opens", await isOpen(o, "#ub-ai"));
  await sf.locator('button.ai-ibtn[aria-label="Close"]').click();
  check("Close button closes", await waitClosed(o, "#ub-ai"));
  // wide computer: the page narrows to make room instead of being covered
  await o.setViewportSize(WIDE); await o.click("#ub-ask"); await sleep(600);
  const padOpen = await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight));
  check("Wide computer: the page narrows to make room (not covered)", padOpen >= padBefore + 400, `${padBefore} → ${padOpen}`);
  const dockBox = await o.locator("#ub-ai").boundingBox(), mainBox = await o.locator(".gmain").boundingBox();
  check("Wide computer: panel and page don't overlap", mainBox.x + mainBox.width <= dockBox.x + 1, `main ends ${Math.round(mainBox.x + mainBox.width)}, panel starts ${Math.round(dockBox.x)}`);
  await o.screenshot({ path: SH + "site-wide-open.png" });
  await o.keyboard.press("Escape"); await waitClosed(o, "#ub-ai"); await o.setViewportSize(DESK.viewport);
  // narrower computer: slides over the page instead
  await o.setViewportSize({ width: 1000, height: 800 }); await o.click("#ub-ask"); await sleep(600);
  check("Narrow computer: panel opens over the page (page width unchanged)", await isOpen(o, "#ub-ai") && (await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight))) === padBefore);
  await o.keyboard.press("Escape"); await waitClosed(o, "#ub-ai"); await o.setViewportSize(DESK.viewport);
  // the menu's Tools › Assistant opens the same panel on a website page (not a second one)
  await o.click("#ubm-t-assistant"); await sleep(600);
  check("Menu Tools › Assistant opens the same ✦ panel", await isOpen(o, "#ub-ai") && (await o.locator("#ub-ai").count()) === 1 && /\/time/.test(o.url()), o.url());
  await o.keyboard.press("Escape"); await waitClosed(o, "#ub-ai");

  // ================= owner, computer: Project Hub =================
  await o.goto(BASE + "/hub"); await o.waitForSelector("#ub-ask"); await o.waitForFunction(() => { const s = document.getElementById("proj-sel"); return s && s.options.length > 1; });
  // owner 2026-12-09: the top bar keeps only the project picker, the clock and ✦ Ask (the bell is in the side menu)
  check("Hub: ✦ Ask is in the top bar, next to the clock", await o.evaluate(() => { const a = document.getElementById("ub-ask"); return !!a && a.parentElement.matches(".topbar .tb-r") && a.previousElementSibling?.id === "ub-clock"; }));
  check("Hub: no floating assistant button", (await o.locator(".ai-fab").count()) === 0);
  await sleep(300); check("Hub: the top bar still fits on one line", (await hubBarFits(o)) === true, String(await hubBarFits(o)));
  if ((await o.inputValue("#proj-sel")) !== PROJ) { await o.selectOption("#proj-sel", PROJ); await sleep(800); }
  // Estimates, Cost Book and Takeoff are links to their own pages (/hub/estimate, /hub/costbook; owner 2026-12-09), not Hub tabs
  const tabs = await o.evaluate(() => [...document.querySelectorAll(".side-btn[data-tab]")].filter((b) => b.getClientRects().length && !["estimates", "costbook", "estimator"].includes(b.dataset.tab)).map((b) => b.dataset.tab));
  const missing = [];
  // Estimate / Takeoff and Cost Book are menu entries that open their own pages (/hub/estimate, /hub/costbook; owner
  // 2026-12-09), not Hub tabs: note them and come back to the Hub so the next entry is still there (stress test 2026-12-09)
  const LEAVE = ["estimator", "estimates", "costbook"], leaves = [];   // src/hub/estimator.ts sends these to a page
  for (const tab of tabs) {
    if (LEAVE.includes(tab)) {
      await Promise.all([o.waitForURL((u) => u.pathname !== "/hub", { timeout: 15000 }).catch(() => {}), o.click(`.side-btn[data-tab="${tab}"]`)]);
      if (new URL(o.url()).pathname === "/hub") missing.push(tab + " (did not open its page)"); else leaves.push(tab);
      await o.goto(BASE + "/hub"); await o.waitForSelector("#ub-ask"); await sleep(300);
      if ((await o.inputValue("#proj-sel")) !== PROJ) { await o.selectOption("#proj-sel", PROJ); await sleep(800); }
      continue;
    }
    await o.click(`.side-btn[data-tab="${tab}"]`); await sleep(150);
    if (new URL(o.url()).pathname !== "/hub") { missing.push(tab + " (left the Hub)"); await o.goto(BASE + "/hub"); await o.waitForSelector("#ub-ask"); continue; }
    if (!(await visible(o, "#ub-ask")) || (await onTop(o, "#ub-ask")) !== true) missing.push(tab);
  }
  check(`Hub: ✦ Ask visible and clickable on every tab (${tabs.length - leaves.length}; ${leaves.join(", ") || "none"} open their own page)`, tabs.length - leaves.length >= 10 && !missing.length, missing.join(", "));
  await o.click('.side-btn[data-tab="punch"]'); await sleep(500);
  await o.screenshot({ path: SH + "hub-desktop-closed.png" });
  check("Hub closed: nothing of the assistant catches clicks", (await nothingCatches(o)) === true);
  const newBtn = '#v-punch .btn-primary[data-p-new]';
  check("Hub closed: \"+ New\" is clickable", (await onTop(o, newBtn)) === true, String(await onTop(o, newBtn)));
  check("Hub closed: Home pill clickable (when shown)", !(await visible(o, "#ub-home")) || (await onTop(o, "#ub-home")) === true);
  const bodyPad = await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight));
  await o.click("#ub-ask"); await o.waitForSelector('#ub-ai[data-open="true"]');
  const fr = hubFrame(o); await fr.locator(".ai-compose textarea").waitFor({ timeout: 15000 }); await sleep(500);
  check("Hub: the panel opens in its frame", await isOpen(o, "#ub-ai"));
  check("Hub 1300 px: the panel slides over the page below the top bar; the clock and ✦ stay usable",
    (await o.locator("#ub-ai").boundingBox()).y >= (await o.locator("#ub-ask").boundingBox()).y + 44 && (await onTop(o, "#ub-ask")) === true && (await onTop(o, "#ub-clock")) === true && (await hubBarFits(o)) === true);
  const about = await fr.locator(".ai-about").innerText().catch(() => "");
  check("Hub: the panel shows the open project and tab", /Granite Ridge/i.test(about) && /punch/i.test(about), about);
  const hubAns = await askIn(fr, "what's still open?");
  check("Hub: sends a message and gets an answer", hubAns.length > 0, hubAns.slice(0, 80));
  const sent = fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8") : "";
  check("Hub: the project and tab reach the assistant", sent.includes(`project id \\"${PROJ}\\", \\"punch\\" tab`), sent.slice(-200));
  await o.screenshot({ path: SH + "hub-desktop-open.png" });
  // the item drawer opens above the panel; its buttons stay usable
  const card = o.locator("#v-punch [data-p-open]").first();
  if (await card.count()) {
    await card.click(); await o.waitForSelector("#pdrawer.open"); await sleep(400);
    const btns = await o.evaluate(() => [...document.querySelectorAll("#pdrawer button")].filter((x) => x.getClientRects().length).length);
    const blocked = await o.evaluate(() => [...document.querySelectorAll("#pdrawer button")].filter((x) => { const r = x.getBoundingClientRect(); if (!r.width || r.top > innerHeight || r.bottom < 0) return false;
      const t = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); return t && t.closest("#ub-ai"); }).length);
    check("Hub: item drawer buttons not covered by the panel", btns > 0 && blocked === 0, `${blocked} of ${btns}`);
    await o.keyboard.press("Escape"); await sleep(400);
    check("Hub: Esc closes the drawer first, the panel stays", !(await o.locator("#pdrawer.open").count()) && await isOpen(o, "#ub-ai"));
  } else check("Hub: a punch card to open", false);
  // switching project/tab updates "About"
  await o.click('.side-btn[data-tab="photos"]'); await sleep(400);
  check("Hub: changing tab updates the panel", /photo|foto/i.test(await fr.locator(".ai-about").innerText().catch(() => "")));
  await fr.locator(".ai-compose textarea").click(); await o.keyboard.press("Escape");
  check("Hub: Esc inside the panel closes it", await waitClosed(o, "#ub-ai"));
  // wide computer: the Hub narrows, "+ New" and the top bar stay usable with the panel open
  await o.setViewportSize(WIDE); await o.click('.side-btn[data-tab="punch"]'); await o.click("#ub-ask"); await sleep(600);
  check("Hub wide computer: the page narrows (not covered)", (await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight))) >= bodyPad + 400);
  check("Hub wide computer: \"+ New\" and the top bar usable with the panel open", (await onTop(o, newBtn)) === true && (await hubBarFits(o)) === true && (await onTop(o, "#ub-ask")) === true, `${await onTop(o, newBtn)} / ${await hubBarFits(o)}`);
  await o.screenshot({ path: SH + "hub-wide-open.png" });
  await o.keyboard.press("Escape"); await waitClosed(o, "#ub-ai");
  check("Hub: page width back", (await o.evaluate(() => parseFloat(getComputedStyle(document.body).paddingRight))) === bodyPad);
  await o.setViewportSize(DESK.viewport); await sleep(300);
  await o.keyboard.press("Control+j"); await sleep(500);
  check("Hub: Ctrl+J opens", await isOpen(o, "#ub-ai"));
  await fr.locator(".ai-compose textarea").click(); await o.keyboard.press("Control+j");
  check("Hub: Ctrl+J inside the panel closes it", await waitClosed(o, "#ub-ai"));
  await o.keyboard.press("Meta+j"); await sleep(400);
  await fr.locator('button.ai-ibtn[aria-label="Close"]').click();
  check("Hub: ⌘J opens, the close button closes", await waitClosed(o, "#ub-ai"));
  check("Hub closed again: nothing of the assistant catches clicks", (await nothingCatches(o)) === true);

  // ================= embed route: sign-in and framing =================
  const r1 = await fetch(BASE + "/assistant/embed", { redirect: "manual" });
  check("/assistant/embed without sign-in → sent to sign in", r1.status === 307 && /\/login/.test(r1.headers.get("location") || ""), String(r1.status));
  const r2 = await o.request.get(BASE + "/assistant/embed");
  const csp2 = r2.headers()["content-security-policy"] || "";
  check("/assistant/embed: framed only by this website", r2.status() === 200 && r2.headers()["x-frame-options"] === "SAMEORIGIN" && /frame-ancestors 'self'/.test(csp2) && !/frame-ancestors 'none'/.test(csp2), `${r2.headers()["x-frame-options"]} / ${(csp2.match(/frame-ancestors[^;]*/) || [])[0]}`);
  for (const path of ["/hub", "/messages", "/time", "/login", "/assistant/embedded", "/assistant", "/"]) {
    const r = await o.request.get(BASE + path, { maxRedirects: 0 }).catch(() => null);
    const h = r ? r.headers() : {};
    check(`${path}: still refuses every frame`, h["x-frame-options"] === "DENY" && /frame-ancestors 'none'/.test(h["content-security-policy"] || ""), `${h["x-frame-options"]}`);
  }
  // another website tries to show it in a frame
  const evil = http.createServer((q, s) => { s.writeHead(200, { "content-type": "text/html" }); s.end(`<iframe id="f" src="${BASE}/assistant/embed" width="400" height="600"></iframe>`); });
  await new Promise((r) => evil.listen(54497, "127.0.0.1", r));
  const ep = await o.context().newPage(); await ep.goto("http://127.0.0.1:54497/"); await sleep(2500);
  const shown = await Promise.all(ep.frames().filter((f) => f !== ep.mainFrame()).map((f) => f.locator(".ai-panel").count().catch(() => 0)));
  check("Another website can't frame the assistant", shown.every((n) => n === 0), JSON.stringify(shown));
  await ep.close(); evil.close();

  // ================= owner, phone =================
  const ph = await login(b, "owner", PHONE);
  for (const path of SITE) {
    await ph.goto(BASE + path); await ph.waitForSelector("#ubm");
    check(`Phone ${path}: ✦ in the top bar`, await visible(ph, "#ub-ask") && (await onTop(ph, "#ub-ask")) === true);
  }
  await ph.goto(BASE + "/time"); await ph.waitForSelector("#ub-ask"); await sleep(600);
  check("Phone: ✦ sits next to the clock", await ph.evaluate(() => { const a = document.getElementById("ub-ask"); return a.previousElementSibling?.id === "ub-clock"; }));
  check("Phone closed: bottom bar clickable", (await onTop(ph, "#ubm .ubm-more")) === true, String(await onTop(ph, "#ubm .ubm-more")));
  check("Phone closed: nothing of the assistant catches taps", (await nothingCatches(ph)) === true);
  await ph.screenshot({ path: SH + "site-phone-closed.png" });
  await ph.tap("#ub-ask"); const spf = hubFrame(ph); await spf.locator(".ai-compose textarea").waitFor({ timeout: 15000 }); await sleep(500);
  const sheet = await ph.locator("#ub-ai").boundingBox();
  check("Phone: opens as a bottom sheet (most of the screen)", await isOpen(ph, "#ub-ai") && Math.abs(sheet.y + sheet.height - 844) < 2 && sheet.height > 844 * 0.8 && sheet.width >= 389, JSON.stringify(sheet));
  const phAns = await askIn(spf, "hello");
  check("Phone: sends a message", phAns.includes("Hello from the rehearsal model."));
  await ph.screenshot({ path: SH + "site-phone-open.png" });
  await dragDown(ph, "#ub-ai .ub-ai-grab");
  check("Phone: dragging the sheet down closes it", await waitClosed(ph, "#ub-ai"));
  await ph.tap("#ub-ask"); await sleep(500);
  await dragDown(ph, "#ub-ai .ub-ai-grab", 40);
  check("Phone: a short drag springs back (stays open)", await isOpen(ph, "#ub-ai"));
  await ph.mouse.click(195, 30);
  check("Phone: tapping the dimmed page closes it", await waitClosed(ph, "#ub-ai"));
  check("Phone closed: bottom bar clickable again", (await onTop(ph, "#ubm .ubm-more")) === true);

  await ph.goto(BASE + "/hub"); await ph.waitForSelector("#ub-ask"); await sleep(1200);
  check("Phone Hub: ✦ in the top bar next to the clock", await visible(ph, "#ub-ask") && (await onTop(ph, "#ub-ask")) === true && (await onTop(ph, "#ub-clock")) === true);
  check("Phone Hub: the top bar fits (nothing overlaps)", (await hubBarFits(ph)) === true && (await onTop(ph, "#ubp-btn")) === true, String(await hubBarFits(ph)));
  const phTabs = await ph.evaluate(() => [...document.querySelectorAll(".side-btn.ub-main[data-tab]")].map((b) => b.dataset.tab));
  const phMiss = [];
  for (const tab of phTabs) { await ph.tap(`.side-btn[data-tab="${tab}"]`); await sleep(200); if ((await onTop(ph, "#ub-ask")) !== true) phMiss.push(tab); }
  check("Phone Hub: ✦ on every main tab", phTabs.length >= 3 && !phMiss.length, phMiss.join(","));
  await ph.tap('.side-btn[data-tab="punch"]'); await sleep(500);
  check("Phone Hub closed: bottom bar and \"+ New\" clickable", (await onTop(ph, ".side.ub-nav .side-btn.ub-main")) === true && (await onTop(ph, newBtn)) === true, `${await onTop(ph, newBtn)}`);
  check("Phone Hub closed: nothing of the assistant catches taps", (await nothingCatches(ph)) === true);
  await ph.screenshot({ path: SH + "hub-phone-closed.png" });
  await ph.tap("#ub-ask"); const pf = hubFrame(ph); await pf.locator(".ai-compose textarea").waitFor({ timeout: 15000 }); await sleep(500);
  const hs = await ph.locator("#ub-ai").boundingBox();
  check("Phone Hub: bottom sheet", await isOpen(ph, "#ub-ai") && Math.abs(hs.y + hs.height - 844) < 2 && hs.height > 844 * 0.8, JSON.stringify(hs));
  const pa = await askIn(pf, "hello");
  check("Phone Hub: sends a message", pa.includes("Hello from the rehearsal model."));
  await ph.screenshot({ path: SH + "hub-phone-open.png" });
  await dragDown(ph, "#ub-ai .ub-ai-grab");
  check("Phone Hub: drag down closes", await waitClosed(ph, "#ub-ai"));
  await ph.tap("#ub-ask"); await sleep(500); await ph.mouse.click(195, 30);
  check("Phone Hub: tap outside closes", await waitClosed(ph, "#ub-ai"));
  await ph.tap("#ub-ask"); await sleep(500); await ph.tap("#ub-ai .ub-ai-grab");
  check("Phone Hub: tapping the handle closes", await waitClosed(ph, "#ub-ai"));
  check("Phone Hub closed again: bottom bar clickable", (await onTop(ph, ".side.ub-nav .side-btn.ub-main")) === true);

  // ================= who doesn't get it =================
  for (const who of ["field", "office"]) {
    const p = await login(b, who);
    await p.goto(BASE + "/time"); await p.waitForSelector("#ubm");
    const site = await p.locator(".gask, .ai-fab, #ai-dock, #ub-ask, #ub-ai").count();
    await p.goto(BASE + "/hub"); await sleep(1500);
    const hub = await p.locator("#ub-ask, #ub-ai").count();
    const emb = await p.request.get(BASE + "/assistant/embed");
    check(`${who} (not in the roles): no assistant on the website or the Hub, embed page refused`, site === 0 && hub === 0 && emb.status() === 404, `${site}/${hub}/${emb.status()}`);
    await p.context().close();
  }
  const g = await login(b, "sub");
  await g.goto(BASE + "/my-work"); await sleep(800);
  const gEmb = await g.request.get(BASE + "/assistant/embed");
  check("Guest (sub): no assistant, embed page refused", (await g.locator(".gask, .ai-fab, #ai-dock, #ub-ask, #ub-ai").count()) === 0 && gEmb.status() === 404, String(gEmb.status()));

  check("No page errors", !o.errs.length && !ph.errs.length && !g.errs.length, [...o.errs, ...ph.errs, ...g.errs].join(" | ").slice(0, 300));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} ASSISTANT BAR CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
