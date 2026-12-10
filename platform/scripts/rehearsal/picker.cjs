// Rehearsal: the Hub's project picker (owner request 2026-12-07). Our menu replaces the browser's gray one; the
// Hub's real <select> keeps doing the work. Search by name or address, keyboard, Company View, Add a project,
// recent projects, phone sheet, and the field crew gets it too.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const CO = "11111111-1111-1111-1111-111111111111";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const cur = (p) => p.locator("#ubp-btn .ubp-cur").innerText();
const selVal = (p) => p.evaluate(() => document.getElementById("proj-sel").value);

(async () => {
  const projects = sql(`select doc_id || '|' || coalesce(data->>'name', doc_id) || '|' || coalesce(data->>'address', '') from hub_docs where company_id = '${CO}' and parent = 'projects' order by doc_id`).split("\n").map((l) => { const [id, name, address] = l.split("|"); return { id, name, address }; });
  const [A, B] = projects;
  const b = await chromium.launch();
  const o = await login(b, "owner");
  await o.goto(BASE + "/hub"); await o.waitForSelector("#ubp-btn", { timeout: 15000 }).catch(() => {}); await sleep(2500);
  check("Our picker button is there; the browser's menu is hidden", await o.locator("#ubp-btn").isVisible() && !(await o.locator("#top-proj").isVisible()));
  check("Button shows the project that's open", (await cur(o)) === (await o.evaluate(() => { const s = document.getElementById("proj-sel"); return s.selectedOptions[0].textContent; })), await cur(o));

  await o.locator("#ubp-btn").click(); await sleep(300);
  check("Opens with the search box ready to type", await o.locator("#ubp-pop.on").isVisible() && await o.evaluate(() => document.activeElement && document.activeElement.id === "ubp-q"));
  // the lines under the names come from one read of the project records, made when the menu first opens
  for (let i = 0; i < 40 && (await o.locator("#ubp-list .ubp-o small").count()) < 3; i++) await sleep(150);
  const listText = await o.locator("#ubp-list").innerText();
  check("Lists every project and Company View, with Add a project at the bottom", projects.every((p) => listText.includes(p.name)) && listText.includes("All Projects") && await o.locator(".ubp-add").isVisible(), listText.slice(0, 200));
  // Project facts (0047): one short line per project: the facts line, or the street only (never the old paragraph)
  const street = (a) => String(a || "").split(/ · | — |; | \(|\n/)[0].trim();
  const lines = () => o.locator("#ubp-list .ubp-o small").evaluateAll((els) => els.map((e) => e.textContent || ""));
  if (A.address) check("Shows each project's street under its name (not the old paragraph)", listText.includes(street(A.address)) && !/Pat Example|EX-26-001/.test(listText), street(A.address));
  check("A project with Project facts shows its facts line (owner · contract + fee for the office)", (await lines()).some((t) => /^Owner: Robin Example · T&M \+ 18%/.test(t)), (await lines()).join(" / "));
  check("Every line under a name is at most 70 characters", (await lines()).every((t) => t.length <= 70), (await lines()).join(" / "));
  await o.screenshot({ path: SH + "picker-open.png" });

  // search by part of the name → Enter opens it
  const term = B.name.replace(/^[0-9]+\s*/, "").split(/\s+/)[0].slice(0, 4).toLowerCase();
  await o.keyboard.type(term); await sleep(200);
  const shown = await o.locator("#ubp-list .ubp-o").allInnerTexts();
  check("Search narrows the list", shown.length >= 1 && shown.length < projects.length + 1 && shown.some((t) => t.includes(B.name)), `${term}: ${shown.join(" / ").slice(0, 160)}`);
  // move to B with the arrows if it's not first
  const idx = shown.findIndex((t) => t.includes(B.name));
  for (let i = 0; i < idx; i++) await o.keyboard.press("ArrowDown");
  await o.keyboard.press("Enter"); await sleep(1500);
  check("Enter opens the project", (await selVal(o)) === B.id && (await cur(o)) === B.name, await selVal(o));
  check("The menu closes and focus goes back to the button", await o.locator("#ubp-pop").isHidden() && await o.evaluate(() => document.activeElement && document.activeElement.id === "ubp-btn"));
  check("The Hub really switched project", (await o.locator("#tb-name").innerText()).includes(B.name), await o.locator("#tb-name").innerText());

  // search by address
  if (A.address && A.address.length > 4) {
    await o.locator("#ubp-btn").click(); await sleep(200);
    await o.keyboard.type(A.address.slice(0, 6)); await sleep(200);
    check("Search finds a project by its address", (await o.locator("#ubp-list .ubp-o").allInnerTexts()).some((t) => t.includes(A.name)));
    await o.keyboard.press("Escape"); await sleep(250);
  }
  check("Esc closes it", await o.locator("#ubp-pop").isHidden());
  await o.locator("#ubp-btn").click(); await sleep(200);
  await o.keyboard.type("zzzz-nothing"); await sleep(150);
  check("No match says so", (await o.locator(".ubp-none").innerText()).includes("No project matches"));
  await o.mouse.click(1200, 800); await sleep(250);
  check("Clicking outside closes it", await o.locator("#ubp-pop").isHidden());

  // Company View by click
  await o.locator("#ubp-btn").click(); await sleep(200);
  await o.locator(".ubp-o", { hasText: "All Projects" }).click(); await sleep(1500);
  check("Company View opens", await o.evaluate(() => document.body.classList.contains("is-company")) && (await cur(o)).includes("All Projects"));

  // recent projects come first once there are more than 6 (rehearsal has few, so check the order is remembered)
  check("Recent projects are remembered in this browser", (await o.evaluate(() => localStorage.getItem("ub-recent-projects") || "")).includes(B.id));

  // Add a project opens the Hub's own form; the button keeps showing a real project
  await o.locator("#ubp-btn").click(); await sleep(200);
  await o.locator(".ubp-add").click(); await sleep(800);
  check("+ Add a project opens the Add a Project form", await o.locator(".modal, [role=dialog], dialog").filter({ hasText: /Add a Project|New Project|project/i }).first().isVisible().catch(() => false));
  check("…and the button doesn't say '+ Add'", !(await cur(o)).startsWith("+"), await cur(o));
  await o.keyboard.press("Escape"); await sleep(300);
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // field crew: same picker
  const f = await login(b, "field");
  await f.goto(BASE + "/hub"); await f.waitForSelector("#ubp-btn", { timeout: 15000 }).catch(() => {}); await sleep(2000);
  await f.locator("#ubp-btn").click(); await sleep(250);
  check("Field: picker works", await f.locator("#ubp-pop.on").isVisible() && (await f.locator("#ubp-list .ubp-o").count()) >= 1);
  for (let i = 0; i < 40 && (await f.locator("#ubp-list .ubp-o small").count()) < 3; i++) await sleep(150);
  const flines = await f.locator("#ubp-list .ubp-o small").evaluateAll((els) => els.map((e) => e.textContent || ""));
  check("Field: the facts line without the fee %", flines.some((t) => /^Owner: Robin Example · T&M/.test(t)) && !flines.some((t) => /%/.test(t)), flines.join(" / "));
  check("No page errors (field)", !f.errs.length, f.errs.join(" | ").slice(0, 300));

  // phone: opens as a sheet from the bottom, fits the screen, keyboard doesn't pop
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/hub"); await ph.waitForSelector("#ubp-btn", { timeout: 15000 }).catch(() => {}); await sleep(2500);
  await ph.locator("#ubp-btn").tap(); await sleep(400);
  const box = await ph.locator("#ubp-pop").boundingBox();
  check("Phone: opens as a sheet along the bottom", box && Math.abs(box.y + box.height - 844) <= 2 && box.width >= 388, JSON.stringify(box));
  check("Phone: the keyboard doesn't pop up by itself", await ph.evaluate(() => !document.activeElement || document.activeElement.id !== "ubp-q"));
  await ph.screenshot({ path: SH + "picker-phone.png" });
  await ph.locator(".ubp-o", { hasText: A.name }).first().tap(); await sleep(1500);
  check("Phone: tapping a project opens it", (await selVal(ph)) === A.id);
  check("Phone: page fits the screen", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);

  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
