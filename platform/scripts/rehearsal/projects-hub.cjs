// Rehearsal: one project list (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §1; migration 0016). The Hub's
// projects are THE projects: the Projects page lists them and opens the Hub; "+ New project" opens the Hub's Add a
// Project; a Hub project's website side (items & client sharing) is made on first use; website projects made before
// are listed until the owner matches them, and matching never deletes anything.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const OLD = "33333333-3333-3333-3333-333333333333";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
async function login(b, who, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}

(async () => {
  // start from "before": the old website project not matched, no website sides made for Hub projects
  const oldName = sql(`select name from projects where id = '${OLD}'`);
  sql(`update projects set hub_ref = null, name = 'Rehearsal website project' where id = '${OLD}'`);
  sql(`delete from projects where hub_ref is not null and id <> '${OLD}'`);
  const b = await chromium.launch();
  const o = await login(b, "owner");

  await o.goto(BASE + "/projects"); await sleep(1500);
  const cards = await o.locator(".h-cards .h-card b").allTextContents();
  check("Projects lists the Hub's projects", cards.includes("103 Granite Ridge") && cards.includes("150 Fox Farm"), cards.join(", "));
  check("The old website project is listed, not lost", await o.getByText("Not matched to a Hub project yet").count() === 1 && await o.getByText("Rehearsal website project").count() >= 1);
  check("No website-only Add form any more", await o.locator('input[name="name"]').count() === 0);
  await o.screenshot({ path: SH + "projects-hub-list.png" });

  // a card opens that project in the Hub
  await Promise.all([o.waitForURL(/\/hub/, { timeout: 10000 }).catch(() => {}), o.locator(".h-card", { hasText: "150 Fox Farm" }).click()]);
  await sleep(2500);
  check("A card opens the Hub on that project", /\/hub/.test(o.url()) && (await o.evaluate(() => localStorage.getItem("ubp-project"))) === "150-fox-farm");

  // + New project opens the Hub's Add a Project
  await o.goto(BASE + "/projects"); await sleep(1000);
  await Promise.all([o.waitForURL(/\/hub/, { timeout: 10000 }).catch(() => {}), o.getByRole("link", { name: "+ New project" }).click()]);
  await o.getByRole("heading", { name: "Add a Project" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("+ New project opens the Hub's Add a Project form", await o.getByRole("heading", { name: "Add a Project" }).isVisible().catch(() => false));
    await o.screenshot({ path: SH + "projects-hub-add.png" });

  // Items & client sharing: the website side is made on first use, once
  await o.goto(BASE + "/projects/hub/150-fox-farm"); await sleep(1500);
  const id1 = (o.url().match(/projects\/([0-9a-f-]{36})/) || [])[1];
  check("Items & client sharing opens the project's website side", !!id1 && await o.locator("h1", { hasText: "150 Fox Farm" }).count() === 1, o.url());
  check("…with a button back to the Hub", await o.getByRole("link", { name: "Open in Project Hub" }).count() === 1);
  await o.goto(BASE + "/projects/hub/150-fox-farm"); await sleep(1000);
  check("Opening it again uses the same one", o.url().includes(id1) && sql("select count(*) from projects where hub_ref = '150-fox-farm'") === "1");
  await o.goto(BASE + "/projects/hub/nope-not-real"); await sleep(800);
  check("A made-up Hub project shows a plain message", await o.getByText("We couldn’t find that project.").count() === 1);
  await o.goto(BASE + "/projects"); await sleep(800);
  check("The new website side doesn't show as unmatched", await o.locator(".pcard", { hasText: "150 Fox Farm" }).count() === 0);

  // Match page: the owner matches the old website project; nothing deleted.
  // Since the one menu, staff land in the Hub after sign-in and the Hub makes a project's website side on first open
  // (api/hub/plans → project_for_hub, owner 2026-12-11 "It needs to just automatically work"), so 103 Granite Ridge
  // already got an (empty) website side above. Back to "before" for the match target: only Fox Farm's side, made on
  // purpose above, stays (it is the "already matched" one).
  sql(`delete from projects where hub_ref is not null and hub_ref <> '150-fox-farm' and id <> '${OLD}'`);
  await o.goto(BASE + "/projects/match"); await sleep(1200);
  check("Match page lists the unmatched project", await o.getByText("Rehearsal website project").count() >= 1);
  // the match dropdown is src/components/Select.tsx (2026-12-09): a button with a list; matched projects are greyed out
  const sel = o.locator('button[id^="m-"]').first();
  await sel.click(); await sleep(250);
  check("A Hub project already matched can't be picked twice",
    (await o.locator(".ubs-pop.on [role=option]", { hasText: "150 Fox Farm" }).first().getAttribute("aria-disabled")) === "true");
  await o.locator(".ubs-pop.on [role=option]", { hasText: "103 Granite Ridge" }).first().click(); await sleep(250); await o.getByRole("button", { name: "Match", exact: true }).click(); await sleep(1500);
  check("Match links it", sql(`select hub_ref from projects where id = '${OLD}'`) === "103-granite-ridge");
  await o.screenshot({ path: SH + "projects-hub-match.png" });
  await o.goto(BASE + "/projects/hub/103-granite-ridge"); await sleep(1200);
  check("The Hub project now opens the matched website project (its items kept)", o.url().includes(OLD), o.url());
  await o.goto(BASE + "/projects/match"); await sleep(1000);
  await o.getByRole("button", { name: "Undo match" }).first().click(); await sleep(1500);
  check("Undo match unlinks without deleting", sql(`select coalesce(hub_ref,'none') || '|' || count(*) over () from projects where id = '${OLD}'`).startsWith("none|"));
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // field: sees the Hub list, no New project / Match; can't set up a website side
  const f = await login(b, "field");
  await f.goto(BASE + "/projects"); await sleep(1500);
  check("Field sees the Hub's projects", await f.locator(".h-cards .h-card").count() >= 1);
  check("Field has no + New project or Match", await f.getByRole("link", { name: "+ New project" }).count() === 0 && await f.getByRole("link", { name: "Match to Hub projects" }).count() === 0);
  // streamed redirect, applied after hydration: wait for it rather than a fixed 800 ms (stress test 2026-12-09)
  await f.goto(BASE + "/projects/match"); await f.waitForURL((u) => !u.pathname.includes("/match"), { timeout: 15000 }).catch(() => {});
  check("Field is sent away from Match", !f.url().includes("/match"), f.url());
  await f.goto(BASE + "/projects/hub/103-granite-ridge"); await sleep(1000);
  check("Field can't set up a project's website side", !/projects\/[0-9a-f-]{36}/.test(f.url()) && await f.locator(".card.empty h3").count() === 1);

  // office: can open (and so set up) a website side, can't match
  const of = await login(b, "office");
  await of.goto(BASE + "/projects"); await sleep(1200);
  check("Office has + New project but not Match", await of.getByRole("link", { name: "+ New project" }).count() === 1 && await of.getByRole("link", { name: "Match to Hub projects" }).count() === 0);

  // phone
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/projects"); await sleep(1500);
  const over = await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("Phone: the list fits the screen", over <= 1, "overflow " + over);
  await ph.screenshot({ path: SH + "projects-hub-phone.png" });

  if (oldName) sql(`update projects set name = 'Rehearsal website project' where id = '${OLD}'`);
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
