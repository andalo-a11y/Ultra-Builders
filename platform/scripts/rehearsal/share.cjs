// Rehearsal: the share builder on Hub projects, part 1 (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §2;
// migration 0018). The office shares the punch list with the client and the RFIs with the client and the sub, previews
// as them and publishes; the client sees exactly that (no crew names, no drafts), asks a question that lands in the
// Hub's RFIs tab as Submitted; the sub sees only what was shared with them; unpublishing removes it right away.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge", CO = "11111111-1111-1111-1111-111111111111";
const CREW = "Bobby Crewmember";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, REF);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const clean = () => {
  sql(`delete from view_shares where project_id = '${P}' and page like 'hub-%'`);
  sql(`delete from hub_docs where path like 'projects/${REF}/rfis/%'`);
};

(async () => {
  const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  clean();
  const punchId = sql(`select doc_id from hub_docs where parent = 'projects/${REF}/punch' order by doc_id limit 1`);
  const punchTitle = sql(`select data->>'title' from hub_docs where parent = 'projects/${REF}/punch' and doc_id = '${punchId}'`);
  sql(`update hub_docs set data = jsonb_set(data, '{assignees}', '["${CREW}"]') where parent = 'projects/${REF}/punch' and doc_id = '${punchId}'`);
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values
    ('${CO}','projects/${REF}/rfis/rfi_t1','projects/${REF}/rfis','rfi_t1','{"number":1,"subject":"Beam pocket size","question":"What size is the beam pocket?","status":"sent","sentTo":"Smith Architects","sentOn":"2026-12-01","needBy":"2026-12-10","createdBy":"${CREW}"}', false),
    ('${CO}','projects/${REF}/rfis/rfi_t2','projects/${REF}/rfis','rfi_t2','{"number":2,"subject":"Our internal draft","question":"not ready","status":"draft"}', false)`);

  const b = await chromium.launch();
  const o = await login(b, "owner");
  // the Hub's Share button opens the builder for that project
  await o.goto(BASE + "/hub#overview"); await sleep(3000);
  const btn = o.locator("a.ub-share");
  check("Hub: Share button on the project", await btn.isVisible().catch(() => false));
  await Promise.all([o.waitForURL(/\/share/, { timeout: 15000 }).catch(() => {}), btn.click()]); await sleep(1000);
  check("…opens the share builder for it", o.url().includes(`/projects/${P}/share`), o.url());
  check("Nothing shared yet", await o.getByText("Nothing shared yet").count() === 1);

  // share 1: punch list, everything, default details, for the client & architect
  await o.getByRole("button", { name: "+ New share" }).click(); await sleep(300);
  await o.locator(".chip-choice", { hasText: "Client & architect" }).click();
  await o.locator(".chip-choice", { hasText: "Punch list" }).click();
  await o.getByRole("button", { name: "Preview as them" }).click(); await sleep(1500);
  const prevText = await o.locator(".share-preview").innerText();
  check("Preview shows the punch items as the client will see them", prevText.includes(punchTitle), punchTitle);
  check("Preview never shows our crew's names", !prevText.includes(CREW));
  await o.screenshot({ path: SH + "share-builder.png", fullPage: true });
  await o.getByRole("button", { name: "Publish" }).click(); await sleep(800);
  check("A share needs a name", await o.locator("[role=status], .toast").filter({ hasText: "name" }).count() >= 1 || await o.getByText(/Give this share a name/).count() >= 1);
  await o.getByPlaceholder(/for the owners/).fill("Punch list for the owners");
  await o.getByRole("button", { name: "Publish" }).click();
  await o.locator(".share-card", { hasText: "Punch list for the owners" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("Published and listed", await o.locator(".share-card", { hasText: "Punch list for the owners" }).count() === 1);

  // share 2: RFIs for chosen people (client + sub)
  await o.getByRole("button", { name: "+ New share" }).click(); await sleep(300);
  await o.locator(".chip-choice", { hasText: "Chosen people" }).click();
  await o.locator("label", { hasText: "Carla Client" }).locator("input").check().catch(() => {});
  const people = o.locator('.share-steps input[type=checkbox]');
  for (let i = 0; i < await people.count(); i++) { const t = await people.nth(i).locator("xpath=..").innerText(); if (/Client|Subcontractor/.test(t)) await people.nth(i).check(); }
  await o.locator(".chip-choice", { hasText: "RFIs" }).click();
  await o.getByRole("button", { name: "Preview as them" }).click(); await sleep(1500);
  const rp = await o.locator(".share-preview").innerText();
  check("RFI preview: the sent RFI, not our draft", rp.includes("RFI-001") && !rp.includes("Our internal draft"));
  await o.getByPlaceholder(/for the owners/).fill("RFIs");
  await o.getByRole("button", { name: "Publish" }).click();
  await o.locator(".share-card", { hasText: "RFIs" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("Two shares listed", await o.locator(".share-card").count() === 2);
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // client: tabs for both, punch without crew names, RFIs without drafts, asks a question
  const c = await login(b, "client");
  await c.goto(BASE + `/projects/${P}`); await sleep(1200);
  check("Client: Punch list and RFIs tabs", await c.locator(".tabs a", { hasText: "Punch list" }).count() === 1 && await c.locator(".tabs a", { hasText: "RFIs" }).count() === 1);
  await c.locator(".tabs a", { hasText: "Punch list" }).click(); await sleep(1500);
  const cp = await c.locator(".page").innerText();
  check("Client: sees the punch items", cp.includes(punchTitle));
  check("Client: no crew names", !cp.includes(CREW));
  await c.locator(".tabs a", { hasText: "RFIs" }).click(); await sleep(1500);
  const cr = await c.locator(".page").innerText();
  check("Client: sees the sent RFI, not our draft", cr.includes("Beam pocket size") && !cr.includes("Our internal draft"));
  await c.getByRole("button", { name: "Ask a question" }).click();
  await c.getByPlaceholder(/Tile direction/).fill("Tile direction in the main bath");
  await c.locator("textarea").fill("Should the floor tile run with the long wall or across it?");
  await c.getByRole("button", { name: "Send to the office" }).click(); await sleep(2000);
  check("Client: the question shows as sent to the office", await c.getByText("Tile direction in the main bath").count() === 1 && await c.getByText("Sent to the office").count() >= 1);
  await c.screenshot({ path: SH + "share-client-rfis.png", fullPage: true });
  check("No page errors (client)", !c.errs.length, c.errs.join(" | ").slice(0, 300));

  // owner: it's in the Hub's RFIs tab as Submitted, asked by the client
  await o.goto(BASE + "/hub#rfis"); await o.waitForSelector("#v-rfis:not([hidden])", { timeout: 15000 }).catch(() => {}); await sleep(2000);
  const row = o.locator('#v-rfis tr[data-rfi-open]', { hasText: "Tile direction" });
  check("Hub RFIs: the client's question arrives as Submitted", await row.count() === 1 && (await row.innerText()).includes("Submitted"));
  check("…showing who asked", (await row.innerText()).includes("Carla Client"));
  await row.click(); await sleep(500);
  check("…and opening it gives it the next number", await o.locator("#rf-no").inputValue() === "3");
  await o.keyboard.press("Escape");

  // sub: RFIs only (punch went to the client), and not the client's question
  const s = await login(b, "sub");
  await s.goto(BASE + `/projects/${P}`); await sleep(1200);
  check("Sub: RFIs tab but no Punch list tab", await s.locator(".tabs a", { hasText: "RFIs" }).count() === 1 && await s.locator(".tabs a", { hasText: "Punch list" }).count() === 0);
  await s.goto(BASE + `/projects/${P}/shared/hub-punch`); await sleep(800);
  check("Sub: the punch page itself is closed to them", await s.getByText(punchTitle).count() === 0);
  await s.goto(BASE + `/projects/${P}/shared/hub-rfis`); await sleep(1200);
  check("Sub: doesn't see the client's question", await s.getByText("Tile direction").count() === 0 && await s.getByText("Beam pocket size").count() === 1);

  // field: no builder, no Share button in the Hub
  const f = await login(b, "field");
  await f.goto(BASE + `/projects/${P}/share`); await sleep(800);
  check("Field: the share builder is closed", await f.getByText("Share with clients & subs").count() === 0);
  await f.goto(BASE + "/hub#overview"); await sleep(2500);
  check("Field: no Share button in the Hub", await f.locator("a.ub-share").count() === 0);

  // unpublish: gone for the client right away
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1000);
  const card = o.locator(".share-card", { hasText: "Punch list for the owners" });
  await card.getByRole("button", { name: "Unpublish" }).click(); await card.getByRole("button", { name: /Press again/ }).click(); await sleep(1500);
  await c.goto(BASE + `/projects/${P}`); await sleep(1000);
  check("Unpublish removes it for the client right away", await c.locator(".tabs a", { hasText: "Punch list" }).count() === 0);

  // phone
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + `/projects/${P}/share`); await sleep(1200);
  await ph.getByRole("button", { name: "+ New share" }).click(); await sleep(400);
  check("Phone: the builder fits the screen", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await ph.screenshot({ path: SH + "share-phone.png", fullPage: true });

  clean();
  sql(`update hub_docs set data = jsonb_set(data, '{assignees}', '[]') where parent = 'projects/${REF}/punch' and doc_id = '${punchId}'`);
  sql(`update projects set hub_ref = ${oldRef ? `'${oldRef}'` : "null"} where id = '${P}'`);
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
