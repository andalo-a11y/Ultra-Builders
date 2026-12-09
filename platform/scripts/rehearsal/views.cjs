// Rehearsal, part 6: saved views on a project's items (views plan steps 3–4, lib/views.ts, 0012 saved_views).
// Personal: hide/reorder fields, filter, sort, group, named views, saved per person; bad stored data can't break the page.
// Company: a manager shares a view, field crew use it but can't change it for everyone, guests never see it.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };

async function login(b, who, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const heads = async (p) => (await p.locator("table.t thead th").allTextContents()).map((s) => s.trim());
const rowsShown = (p) => p.locator("table.t tbody tr:not(.vb-grp)").count();
const prefsOf = (who) => sql(`select coalesce(prefs->'views','null') from user_preferences up join auth.users u on u.id = up.user_id where u.email='${who}@rehearsal.test'`);
async function pop(p, name) { await p.locator(".vb-tools > .vb-wrap > button", { hasText: name }).click(); await sleep(250); }
async function closePop(p) { await p.keyboard.press("Escape"); await sleep(200); }

// app dropdowns are src/components/Select.tsx (2026-12-09): open the button, pick the row with this exact label
const choose = async (pg, loc, label) => {
  await loc.click(); await sleep(200);
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await pg.locator(".ubs-pop.on [role=option]").filter({ hasText: new RegExp("^\\s*" + esc + "\\s*$") }).first().click(); await sleep(200);
};
(async () => {
  const P = "33333333-3333-3333-3333-333333333333" /* setup.sh's website project, by id: matching it to a Hub project renames it */, C = sql(`select company_id from projects where id = '${P}'`);
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`);
  sql(`delete from items where project_id = '${P}' and title like 'VW %'`);
  sql(`update user_preferences set prefs = prefs - 'views' - 'defaultView'`);
  sql(`delete from saved_views where company_id = '${C}'`);
  for (const [t, st, loc, due] of [["VW Outlet cover", "todo", "Kitchen", "2026-12-20"], ["VW Paint touch-up", "doing", "Hall", "2026-12-10"],
    ["VW Door stop", "done", "Kitchen", "2026-12-05"], ["VW Grout seal", "todo", null, null], ["VW Light trim", "doing", "Bath", "2026-12-15"]]) {
    sql(`insert into items (company_id, project_id, title, status, location, due_date, created_by) values ('${C}', '${P}', '${t}', '${st}', ${loc ? `'${loc}'` : "null"}, ${due ? `'${due}'` : "null"}, '${owner}')`);
  }
  const total = Number(sql(`select count(*) from items where project_id='${P}' and kind <> 'change_order'`));
  const b = await chromium.launch();
  const p = await login(b, "owner");
  await p.goto(`${BASE}/projects/${P}`); await sleep(800);
  await p.getByRole("button", { name: "List", exact: true }).click(); await sleep(500);
  const h0 = await heads(p);
  check("List shows the default fields", ["Item", "Status", "Location", "Due"].every((x) => h0.includes(x)) && !h0.includes("Last changed"), h0.join(", "));

  // fields: hide Location, show Last changed, move Due first
  await pop(p, "Fields");
  await p.getByRole("switch", { name: "Show Location" }).click(); await sleep(200);
  await p.getByRole("switch", { name: "Show Last changed" }).click(); await sleep(200);
  check("Item can't be hidden", await p.getByRole("switch", { name: "Show Item" }).isDisabled());
  for (let i = 0; i < 5; i++) { const up = p.getByRole("button", { name: "Move Due up" }); if (await up.isDisabled()) break; await up.click(); await sleep(250); }
  await closePop(p);
  const h1 = await heads(p);
  check("Hidden field leaves the table", !h1.includes("Location") && h1.includes("Last changed"), h1.join(", "));
  check("Moved field is first", h1[0] === "Due", h1.join(", "));
  check("Fields button shows how many are hidden", (await p.locator(".vb-tools").innerText()).includes("1 hidden"));

  // filter: status is not Done
  await pop(p, "Filter");
  await p.getByRole("button", { name: "＋ Add filter" }).click(); await sleep(200);
  const f = p.locator(".vb-filter").first();
  await choose(p, f.getByLabel("Field"), "Status"); await choose(p, f.getByLabel("Condition"), "is not"); await choose(p, f.getByLabel("Value"), "Done"); await sleep(300);
  await closePop(p);
  const notDone = Number(sql(`select count(*) from items where project_id='${P}' and kind <> 'change_order' and status <> 'done'`));
  check("Filter keeps only matching rows", (await rowsShown(p)) === notDone, `${await rowsShown(p)} vs ${notDone}`);

  // sort and group
  await pop(p, "Sort"); await choose(p, p.getByLabel("Sort by"), "Item"); await p.getByRole("button", { name: "Z → A" }).click(); await closePop(p);
  const titles = await p.locator("table.t tbody tr:not(.vb-grp) td:nth-child(2)").allInnerTexts();
  check("Sort Z → A", titles.length > 1 && titles.every((t, i) => i === 0 || t.localeCompare(titles[i - 1], undefined, { numeric: true, sensitivity: "base" }) <= 0), titles.slice(0, 4).join(" | "));
  await pop(p, "Group"); await choose(p, p.getByLabel("Group by"), "Status"); await closePop(p);
  const groups = await p.locator("tr.vb-grp").allInnerTexts();
  check("Group by status, in status order", groups.length >= 2 && groups[0].startsWith("To Do"), groups.join(" | "));
  await p.screenshot({ path: SH + "views-1-list.png" });

  // saved to my own preferences, kept after reload
  await sleep(1200);
  check("View saved to my preferences", prefsOf("owner").includes('"group": "status"'));
  await p.reload(); await sleep(900);
  await p.getByRole("button", { name: "List", exact: true }).click(); await sleep(400);
  check("View kept after reload", (await heads(p))[0] === "Due" && (await p.locator("tr.vb-grp").count()) >= 2);

  // a second named view; switching back keeps the first unchanged
  await p.locator(".vb-tabs .vb-wrap > button").click(); await sleep(200);
  await p.getByRole("button", { name: "New view" }).click(); await sleep(300);
  await p.getByLabel("View name").fill("Kitchen walk"); await p.keyboard.press("Enter"); await sleep(300);
  await pop(p, "Filter"); await p.getByRole("button", { name: "＋ Add filter" }).click();
  const f2 = p.locator(".vb-filter").first();
  await choose(p, f2.getByLabel("Field"), "Location"); await choose(p, f2.getByLabel("Condition"), "is"); await f2.getByLabel("Value").fill("kitchen"); await sleep(300); await closePop(p);
  const kitchen = Number(sql(`select count(*) from items where project_id='${P}' and kind <> 'change_order' and lower(location)='kitchen'`));
  check("New view starts fresh and filters", (await rowsShown(p)) === kitchen && (await heads(p)).includes("Location"), `${await rowsShown(p)} vs ${kitchen}`);
  await p.getByRole("tab", { name: "My view" }).click(); await sleep(400);
  check("Switching back: first view unchanged", (await heads(p))[0] === "Due" && (await rowsShown(p)) === notDone);

  // board cards respect hidden fields and filters
  await p.getByRole("button", { name: "Board", exact: true }).click(); await sleep(400);
  const board = await p.locator(".board").innerText();
  check("Board: filtered-out items gone", !board.includes("VW Door stop") && board.includes("VW Outlet cover"));
  check("Board: hidden Location not on cards", !board.includes("📍"));

  // other people aren't affected
  const office = await login(b, "office");
  await office.goto(`${BASE}/projects/${P}`); await sleep(700);
  await office.getByRole("button", { name: "List", exact: true }).click(); await sleep(400);
  check("Another person's list is unchanged", (await heads(office)).includes("Location") && (await rowsShown(office)) === total);

  // bad stored data can't break the page
  sql(`update user_preferences set prefs = jsonb_set(prefs, '{views,items}', '{"active":"x","views":[{"id":"<b>","name":7,"hidden":"all","filters":[{"key":"__proto__","op":"eval"}],"sort":{"key":"title","dir":"sideways"},"group":"constructor"}]}'::jsonb) where user_id = '${owner}'`);
  await p.goto(`${BASE}/projects/${P}`); await sleep(800);
  await p.getByRole("button", { name: "List", exact: true }).click(); await sleep(400);
  check("Garbage in saved views: page still works", (await rowsShown(p)) === total && !p.errs.length, p.errs.join(" | ").slice(0, 200));

  // ===== company views (step 4) =====
  const cv = (col) => sql(`select coalesce((select (${col})::text from saved_views where company_id='${C}' and name='Crew walk'), 'none')`);
  const listOf = async (pg) => { await pg.goto(`${BASE}/projects/${P}`); await sleep(800); await pg.getByRole("button", { name: "List", exact: true }).click(); await sleep(400); };
  const plus = async (pg) => { await pg.locator(".vb-tabs .vb-wrap > button").click(); await sleep(250); };
  const CO = { name: "Crew walk (company view)" };
  // clicking the selected tab renames it, so only click when it isn't selected
  const openCo = async (pg) => { const t = pg.getByRole("tab", CO); if ((await t.getAttribute("aria-selected")) !== "true") { await t.click(); await sleep(400); } };
  await listOf(p);
  await pop(p, "Fields"); await p.getByRole("switch", { name: "Show Location" }).click(); await sleep(200); await closePop(p);
  p.once("dialog", (d) => d.accept("Crew walk"));
  await plus(p); await p.getByRole("button", { name: /^Share .* with the company/ }).click(); await sleep(1500);
  check("Manager shares a view with the company", cv("settings->'hidden' ? 'location'") === "true" && (await p.getByRole("tab", CO).getAttribute("aria-selected")) === "true", cv("settings::text"));

  const field = await login(b, "field");
  await listOf(field);
  await openCo(field);
  check("Field crew can use the company view", !(await heads(field)).includes("Location") && (await heads(field)).includes("Status"), (await heads(field)).join(", "));
  await pop(field, "Fields"); await field.getByRole("switch", { name: "Show Location" }).click(); await sleep(200); await closePop(field);
  const strip = field.locator(".vb-dirty");
  check("Field tweak stays on their screen, no Save for everyone", (await strip.isVisible()) && !(await strip.getByRole("button", { name: "Save for everyone" }).count()) && (await heads(field)).includes("Location"));
  await sleep(900);
  check("Field tweak didn't change the company view", cv("settings->'hidden' ? 'location'") === "true");
  await strip.getByRole("button", { name: "Copy to my views" }).click(); await sleep(1200);
  check("Field copies it to their own views", (await field.getByRole("tab", { name: "Crew walk", exact: true }).getAttribute("aria-selected")) === "true"
    && prefsOf("field").includes("Crew walk") && (await heads(field)).includes("Location"));

  await listOf(office);
  await openCo(office);
  await pop(office, "Group"); await choose(office, office.getByLabel("Group by"), "Status"); await closePop(office);
  await office.locator(".vb-dirty").getByRole("button", { name: "Save for everyone" }).click(); await sleep(1200);
  check("Office saves a change for everyone", cv("settings->>'group'") === "status" && !(await office.locator(".vb-dirty").count()));
  await listOf(field); await openCo(field);
  check("Field sees the saved change", (await field.locator("tr.vb-grp").count()) >= 2);

  const sub = await login(b, "sub");
  await sub.goto(`${BASE}/projects/${P}`); await sleep(900);
  check("Project guest (sub) never sees company views", !(await sub.locator("body").innerText()).includes("Crew walk") && !(await sub.locator(".vb-sep").count()));

  await listOf(p); await openCo(p);
  p.once("dialog", (d) => d.accept());
  await plus(p); await p.getByRole("button", { name: /for everyone$/ }).click(); await sleep(1200);
  check("Manager deletes it for everyone", cv("id") === "none" && !(await p.getByRole("tab", CO).count()));

  // phone: panels open as a bottom sheet
  const phone = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(`${BASE}/projects/${P}`); await sleep(700);
  await phone.locator(".vb-tools > .vb-wrap > button", { hasText: "Fields" }).tap(); await sleep(300);
  const bx = await phone.locator(".vb-pop").boundingBox();
  check("Phone: Fields panel fits the screen", !!bx && bx.x >= 0 && bx.x + bx.width <= 390, JSON.stringify(bx));
  await phone.screenshot({ path: SH + "views-2-phone.png" });

  // ===== Projects list (views plan section 2): same views on the project cards =====
  sql(`delete from projects where name like 'VW %'`);
  sql(`insert into projects (company_id, name, status, client_name, address, created_by) values
    ('${C}', 'VW Lead house', 'lead', 'Pat Client', '9 Lead Ln', '${owner}'), ('${C}', 'VW Closeout cabin', 'closeout', 'Quinn Client', '7 Close Ct', '${owner}')`);
  await p.goto(`${BASE}/projects`); await sleep(900);
  const cards = async () => (await p.locator(".pcard h3").allTextContents()).map((x) => x.trim());
  const c0 = await cards();
  check("Projects: cards show with the view bar", c0.includes("VW Lead house") && c0.includes("VW Closeout cabin") && await p.locator(".vb-tools").count() === 1, c0.join(" | "));
  await pop(p, "Filter");
  await p.getByRole("button", { name: "＋ Add filter" }).click(); await sleep(200);
  const pf = p.locator(".vb-filter").first();
  await choose(p, pf.getByLabel("Field"), "Status"); await choose(p, pf.getByLabel("Condition"), "is"); await choose(p, pf.getByLabel("Value"), "Lead"); await sleep(300);
  await closePop(p);
  const c1 = await cards();
  check("Projects: filter Status is Lead", c1.includes("VW Lead house") && !c1.includes("VW Closeout cabin"), c1.join(" | "));
  await pop(p, "Fields"); await p.getByRole("switch", { name: "Show Client" }).click(); await sleep(200); await closePop(p);
  const leadCard = await p.locator(".pcard", { hasText: "VW Lead house" }).innerText();
  check("Projects: hiding Client takes it off the card", !leadCard.includes("Pat Client") && leadCard.includes("9 Lead Ln"), leadCard.replace(/\n/g, " / "));
  await pop(p, "Filter"); await p.getByRole("button", { name: /Remove filter/ }).first().click(); await sleep(200); await closePop(p);
  await pop(p, "Group"); await choose(p, p.getByLabel("Group by"), "Status"); await closePop(p);
  const secs = (await p.locator(".section-title h2").allTextContents()).map((x) => x.trim());
  check("Projects: group by status, in status order", secs.indexOf("Lead") >= 0 && secs.indexOf("Lead") < secs.indexOf("Closeout"), secs.join(" | "));
  await sleep(900);
  check("Projects: the view is saved to the person", prefsOf("owner").includes('"projects"') || JSON.parse(prefsOf("owner")).projects !== undefined);
  await p.reload(); await sleep(900);
  check("Projects: the view is still there after reload", (await p.locator(".section-title h2").allTextContents()).map((x) => x.trim()).includes("Lead"));
  await p.screenshot({ path: SH + "views-3-projects.png" });
  await field.goto(`${BASE}/projects`); await sleep(800);
  check("Projects: field crew get the view bar on their list", await field.locator(".vb-tools").count() === 1);
  sql(`delete from projects where name like 'VW %'`);

  check("No page errors", ![p, office, phone, field, sub].some((x) => x.errs.length), [p, office, phone, field, sub].flatMap((x) => x.errs).join(" | ").slice(0, 300));
  sql(`delete from items where project_id = '${P}' and title like 'VW %'`);
  sql(`update user_preferences set prefs = prefs - 'views'`);
  sql(`delete from saved_views where company_id = '${C}'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} VIEW CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
