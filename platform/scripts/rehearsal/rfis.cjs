// Rehearsal: the Project Hub's RFIs tab (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §3; migration 0017).
// Writes an RFI, checks the required parts, sending, overdue, the CSV log, that field staff can use it too, and that
// the top bar's hover labels sit above the project title box (owner 2026-12-07 screenshot).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PROJ = "103-granite-ridge";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub since 2026-12-09; leave it (/projects: /home now opens the Hub too) so a following
  // "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
  return p;
}
const days = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };

(async () => {
  sql(`delete from hub_docs where path like 'projects/${PROJ}/rfis/%'`);
  const b = await chromium.launch();
  const o = await login(b, "owner");
  await o.goto(BASE + "/hub#rfis"); await o.waitForSelector("#v-rfis:not([hidden])", { timeout: 15000 }).catch(() => {}); await sleep(1500);
  const tab = o.locator('.side-btn[data-tab="rfis"]');
  check("RFIs is in the side menu", await tab.count() === 1 && await tab.isVisible());
  check("…in the Field group, after Plans & Documents (and the Plans sheets tab, when built)", await o.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="rfis"]'), d = document.querySelector('.side-btn[data-tab="documents"]'); if (!(b && d && d.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) return false; let p = b.previousElementSibling; if (p && p.getAttribute("data-tab") === "plans") p = p.previousElementSibling; return p === d; }));
  check("Empty project explains what an RFI is", await o.getByText("No RFIs Yet").count() === 1);

  // required parts
  await o.locator("[data-rfi-add]").first().click(); await sleep(400);
  await o.locator("#rf-save").click(); await sleep(300);
  const err = await o.locator("#rf-err").textContent();
  check("Saving empty asks for a subject and the question", /subject/.test(err) && /question/.test(err), err);
  check("New RFI gets the next number", await o.locator("#rf-no").inputValue() === "1");
  await o.fill("#rf-subj", "Beam pocket size at grid C"); await o.fill("#rf-q", "Detail 4/A5.1 doesn't show the beam pocket. What size?");
  await o.fill("#rf-ref", "Detail 4/A5.1");
  await o.locator("#rf-save").click(); await sleep(1500);
  check("The RFI is saved and listed as RFI-001, Draft", await o.locator('#v-rfis tr[data-rfi-open]', { hasText: "RFI-001" }).count() === 1 && await o.locator("#v-rfis .pill", { hasText: "Draft" }).count() === 1);
  check("Saved in the database under the project's RFIs", sql(`select data->>'subject' from hub_docs where path like 'projects/${PROJ}/rfis/%'`) === "Beam pocket size at grid C");
  check("The side menu counts open RFIs", (await o.locator("#c-rfi").textContent()) === "1");

  // send it: who it went to is required; date sent fills in; overdue shows in red
  await o.locator('#v-rfis tr[data-rfi-open]').first().click(); await sleep(400);
  await o.selectOption("#rf-status", "sent"); await sleep(100);
  check("Marking it Sent fills in today's date", (await o.locator("#rf-sent").inputValue()).length === 10);
  await o.locator("#rf-save").click(); await sleep(300);
  check("Sending asks who it was sent to", /sent to/.test(await o.locator("#rf-err").textContent()));
  await o.fill("#rf-to", "Smith Architects"); await o.fill("#rf-sent", days(-10)); await o.fill("#rf-need", days(-3));
  await o.locator("#rf-save").click(); await sleep(1500);
  check("Past its answer-needed date it shows Overdue", await o.locator("#v-rfis .pill.overdue", { hasText: "Overdue" }).count() === 1);
  check("Ball in court is who it was sent to", await o.locator('#v-rfis tr[data-rfi-open] td', { hasText: "Smith Architects" }).count() >= 2);
  await o.screenshot({ path: SH + "rfis-list.png" });

  // answered without an answer is refused
  await o.locator('#v-rfis tr[data-rfi-open]').first().click(); await sleep(400);
  await o.selectOption("#rf-status", "answered"); await o.locator("#rf-save").click(); await sleep(300);
  check("Answered needs the answer", /answer/i.test(await o.locator("#rf-err").textContent()));
  check("Sent RFIs can't be deleted (only drafts)", await o.locator("#rf-del").count() === 0);
  check("History shows who did what", await o.locator(".rfi-act", { hasText: "Marked it Sent" }).count() === 1);
  await o.screenshot({ path: SH + "rfis-edit.png" });
  await o.keyboard.press("Escape"); await sleep(300);

  // CSV log
  const [dl] = await Promise.all([o.waitForEvent("download", { timeout: 8000 }), o.locator("[data-rfi-csv]").click()]);
  const text = fs.readFileSync(await dl.path(), "utf8");
  check("Export gives an RFI log CSV", /^﻿?RFI #,Subject,Question/.test(text) && /RFI-001,Beam pocket size at grid C/.test(text) && /Sent \(overdue\)/.test(text), dl.suggestedFilename());
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // top bar hover labels sit above the project title box
  await o.locator("#ub-clock").hover(); await sleep(400);
  const z = await o.evaluate(() => { const t = document.querySelector("header.topbar"), cs = getComputedStyle(t); return cs.position + " " + cs.zIndex; });
  check("The top bar stays above the project title box", z === "relative 40", z);
  await o.screenshot({ path: SH + "rfis-tooltip.png", clip: { x: 0, y: 0, width: 1300, height: 200 } });

  // field staff: sees and writes RFIs, still no money tabs
  const f = await login(b, "field");
  await f.goto(BASE + "/hub#rfis"); await f.waitForSelector("#v-rfis:not([hidden])", { timeout: 15000 }).catch(() => {}); await sleep(1500);
  check("Field sees the RFIs", await f.locator('#v-rfis tr[data-rfi-open]').count() === 1);
  await f.locator("[data-rfi-add]").first().click(); await sleep(400);
  check("…and the next number is RFI-002", await f.locator("#rf-no").inputValue() === "2");
  await f.fill("#rf-subj", "Window head height"); await f.fill("#rf-q", "A2.1 and A6.3 show different head heights. Which is right?");
  await f.locator("#rf-save").click(); await sleep(1500);
  check("Field can write an RFI", sql(`select count(*) from hub_docs where path like 'projects/${PROJ}/rfis/%'`) === "2");
  check("Field still has no money tabs", !(await f.locator('.tab[data-tab="invoices"]').isVisible()));
  // the draft can be deleted (two presses)
  await f.locator('#v-rfis tr[data-rfi-open]', { hasText: "RFI-002" }).click(); await sleep(400);
  await f.locator("#rf-del").click(); await f.locator("#rf-del").click(); await sleep(1500);
  check("A draft can be deleted", sql(`select count(*) from hub_docs where path like 'projects/${PROJ}/rfis/%'`) === "1");
  check("No page errors (field)", !f.errs.length, f.errs.join(" | ").slice(0, 300));

  // phone
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/hub#rfis"); await ph.waitForSelector("#v-rfis:not([hidden])", { timeout: 15000 }).catch(() => {}); await sleep(1500);
  check("Phone: RFIs open from More", await ph.locator('#v-rfis tr[data-rfi-open]').count() === 1);
  check("Phone: the page doesn't scroll sideways", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await ph.screenshot({ path: SH + "rfis-phone.png" });

  sql(`delete from hub_docs where path like 'projects/${PROJ}/rfis/%'`);
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
