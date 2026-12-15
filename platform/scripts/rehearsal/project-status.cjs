// Rehearsal: project status (0052, owner OK 2026-12-11; src/hub/status.ts). Made-up projects only, removed at the end.
// Set (header chip menu, Settings, Reopen), hidden (picker, Company View, All Projects), Show closed, opening a closed
// project directly, the Closed banner, roles refused (office allowed; field with and without the money switch read-only
// and refused by the database; a sub's portal never sees a status), and the website side following.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" ? " — " + String(d).slice(0, 300) : "")); };
const CO = "11111111-1111-1111-1111-111111111111";
const CLOSED = "rehearsal-ps-closed", HOLD = "rehearsal-ps-hold", BID = "rehearsal-ps-bid";
const NAMES = { [CLOSED]: "PS Closed Cabin", [HOLD]: "PS Hold House", [BID]: "PS Bid Barn" };
const put = (id, data) => sql(`select private.hub_apply('${CO}', ${lit("projects/" + id)}, 'set', ${lit(JSON.stringify(data))}::jsonb, null, null, 'rehearsal', 'sync')`);
const st = (id) => sql(`select coalesce(data->>'status', '') from hub_docs where company_id = '${CO}' and path = ${lit("projects/" + id)}`);
function cleanup() {
  sql(`delete from hub_changes where company_id = '${CO}' and path like 'projects/rehearsal-ps-%'`);
  sql(`delete from hub_docs where company_id = '${CO}' and path like 'projects/rehearsal-ps-%'`);
  sql(`delete from projects where company_id = '${CO}' and hub_ref like 'rehearsal-ps-%'`);
  sql(`update company_members set money = false where company_id = '${CO}' and user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
}
async function login(b, who, open, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  if (open) await c.addInitScript((p) => { try { if (!sessionStorage.getItem("ps-once")) { sessionStorage.setItem("ps-once", "1"); localStorage.setItem("ubp-project", p); } } catch (e) {} }, open);
  const p = await c.newPage(); p.errs = []; p.openProj = open;
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portal/, { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
  return p;
}
async function hub(p, hash = "overview") {
  // the project picked at sign-in opens by link the first time (sign-in lands on All Projects, owner 2026-12-15)
  const proj = p.openProj; p.openProj = null;
  await p.goto(BASE + "/hub" + (proj ? "?project=" + encodeURIComponent(proj) : "") + "#" + hash);
  await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid && document.documentElement.classList.contains("ub-live"), null, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
}
async function pick(p, id) {   // open a project the way the Hub's own menu does
  await p.evaluate((v) => { const s = document.getElementById("proj-sel"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, id);
  await p.waitForFunction((n) => (document.getElementById("tb-name") || {}).textContent === n, NAMES[id] || id, { timeout: 8000 }).catch(() => {});
  await sleep(800);
}
async function waitSt(id, want, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (st(id) === want) return true; await sleep(250); } return st(id) === want; }
const pickerText = async (p) => { await p.locator("#ubp-btn").click(); await sleep(400); const t = await p.locator("#ubp-pop").innerText(); return t; };

(async () => {
  cleanup();
  put(CLOSED, { name: NAMES[CLOSED], address: "9 Example Way, Telluride, CO 81435", status: "closed" });
  put(HOLD, { name: NAMES[HOLD], address: "8 Example Way, Telluride, CO 81435", status: "on_hold" });
  put(BID, { name: NAMES[BID], address: "7 Example Way, Telluride, CO 81435", status: "bidding" });
  const b = await chromium.launch();
  try {
    // ---------- owner: hidden by default, labels, Show closed ----------
    const o = await login(b, "owner", HOLD);
    // sign-in always lands on All Projects (owner 2026-12-15); within the visit the remembered project opens again
    await o.evaluate((v) => { try { localStorage.setItem("ubp-project", v); } catch (e) {} }, HOLD);
    await hub(o);
    check("Owner: the remembered project opens", (await o.locator("#tb-name").innerText()) === NAMES[HOLD], await o.locator("#tb-name").innerText());
    check("Header chip says On hold and can be tapped", (await o.locator("button#ub-ps-chip").innerText()).trim() === "On hold");
    let pt = await pickerText(o);
    check("Picker: closed project hidden by default", !pt.includes(NAMES[CLOSED]), pt.slice(0, 300));
    check("Picker: On hold and Bidding projects listed with their label", /PS Hold House\s*On hold/.test(pt) && /PS Bid Barn\s*Bidding/.test(pt), pt.slice(0, 300));
    check("Picker: active projects carry no label", !/150 Fox Farm\s*(Active|Closed|On hold|Bidding)/.test(pt));
    check("Picker: Show closed (1)", (await o.locator("#ubp-closed").innerText()).trim() === "Show closed (1)", await o.locator("#ubp-closed").innerText());
    await o.locator("#ubp-closed").click(); await sleep(500);
    pt = await o.locator("#ubp-pop").innerText();
    check("Picker: Show closed brings it back, labeled Closed", /PS Closed Cabin\s*Closed/.test(pt) && (await o.locator("#ubp-closed").innerText()).includes("Hide closed"), pt.slice(0, 300));
    await o.locator(".ubp-o", { hasText: NAMES[CLOSED] }).click(); await sleep(1800);
    check("Picker: a closed project opens", (await o.locator("#tb-name").innerText()) === NAMES[CLOSED]);
    check("Closed project: chip says Closed and the banner shows with Reopen", (await o.locator("#ub-ps-chip").innerText()).trim() === "Closed" && await o.locator("#ub-ps-banner").isVisible() && await o.locator("#ub-ps-reopen").isVisible());
    check("Closed project: its banner says nothing was removed", /records, files and money stay/.test(await o.locator("#ub-ps-banner").innerText()));
    await o.screenshot({ path: SH + "status-closed-banner.png" });
    // hide closed again: the open one stays in the menu while it is open
    await o.locator("#ubp-btn").click(); await sleep(300); await o.locator("#ubp-closed").click(); await sleep(400);
    pt = await o.locator("#ubp-pop").innerText();
    check("Picker: hiding closed keeps the project that is open now", pt.includes(NAMES[CLOSED]) && (await o.locator("#ubp-closed").innerText()).includes("Show closed"), pt.slice(0, 200));
    await o.keyboard.press("Escape"); await sleep(300);

    // ---------- Reopen ----------
    await o.locator("#ub-ps-reopen").click();
    check("Reopen: stored as Active", await waitSt(CLOSED, "active"), st(CLOSED));
    await sleep(1200);
    check("Reopen: banner gone, chip says Active", await o.locator("#ub-ps-banner").isHidden() && (await o.locator("#ub-ps-chip").innerText()).trim() === "Active");

    // ---------- chip menu ----------
    await o.locator("#ub-ps-chip").click(); await sleep(400);
    check("Chip menu: four choices, the current one checked", (await o.locator("#ub-ps-menu .ub-ps-opt").count()) === 4 && (await o.locator('#ub-ps-menu [aria-checked="true"]').getAttribute("data-st")) === "active");
    await o.screenshot({ path: SH + "status-menu.png" });
    await o.locator('#ub-ps-menu .ub-ps-opt[data-st="on_hold"]').click();
    check("Chip menu: On hold stored", await waitSt(CLOSED, "on_hold"), st(CLOSED));
    await sleep(1000);
    check("Chip menu: chip follows", (await o.locator("#ub-ps-chip").innerText()).trim() === "On hold");
    await o.locator("#ub-ps-chip").click(); await sleep(300); await o.keyboard.press("Escape"); await sleep(300);
    check("Chip menu: Esc closes it", await o.locator("#ub-ps-menu").isHidden());

    // ---------- Settings ----------
    for (let i = 0; i < 4 && !(await o.locator("#s-name").count()); i++) { await o.evaluate(() => document.getElementById("btn-settings").click()); await sleep(700); }
    check("Settings: a Status box for the owner", await o.locator("#s-status").count() === 1 && (await o.locator("#s-status").inputValue()) === "on_hold");
    await o.evaluate(() => { const s = document.getElementById("s-status"); s.value = "closed"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await o.locator("#s-save").click();
    check("Settings: Closed stored", await waitSt(CLOSED, "closed"), st(CLOSED));
    check("Settings: the other fields were kept", sql(`select data->>'name' || '|' || (data->>'address') from hub_docs where company_id = '${CO}' and path = 'projects/${CLOSED}'`) === NAMES[CLOSED] + "|9 Example Way, Telluride, CO 81435");
    await sleep(1200);
    check("Settings: banner back", await o.locator("#ub-ps-banner").isVisible());
    const site = sql(`select coalesce(p.status::text, '') from projects p where p.company_id = '${CO}' and p.hub_ref = '${CLOSED}'`);
    check("Website side follows (closed, or not opened on the website yet)", site === "closed" || site === "", site);

    // ---------- Company View and All Projects ----------
    await pick(o, "__company"); await sleep(1500);
    const cbt = await o.locator("#cb-proj").innerText();
    check("Company View: closed project not in Projects", !cbt.includes(NAMES[CLOSED]) && cbt.includes(NAMES[HOLD]) && /PS Hold House\s*On hold/.test(cbt), cbt.slice(0, 300));
    check("Company View: Show closed (1)", (await o.locator("#ub-ps-co-toggle").innerText()).trim() === "Show closed (1)");
    const nActive = Number(sql(`select count(*) from hub_docs where company_id = '${CO}' and parent = 'projects' and coalesce(data->>'status', '') <> 'closed'`));
    check("Company View: header counts projects that aren't closed", (await o.locator("#tb-addr").innerText()).includes(String(nActive)), await o.locator("#tb-addr").innerText());
    await o.locator("#ub-ps-co-toggle").click(); await sleep(800);
    check("Company View: Show closed lists it, labeled", /PS Closed Cabin\s*Closed/.test(await o.locator("#cb-proj").innerText()));
    await o.locator("#ub-ps-co-toggle").click(); await sleep(800);
    check("Company View: Hide closed again", !(await o.locator("#cb-proj").innerText()).includes(NAMES[CLOSED]));
    await o.screenshot({ path: SH + "status-company.png" });
    await o.evaluate(() => { const b2 = document.querySelector('.side-btn[data-tab="budget"]'); if (b2) b2.click(); }); await sleep(1500);
    let at = await o.locator("#v-all").innerText().catch(() => "");
    check("All Projects (one row per project): closed hidden, On hold labeled", at && !at.includes(NAMES[CLOSED]) && /PS Hold House · On hold/.test(at), at.slice(0, 300));
    check("All Projects: Show closed (1) in the header", (await o.locator("#ub-all-closed").innerText().catch(() => "")).trim() === "Show closed (1)");
    await o.locator("#ub-all-closed").click(); await sleep(1000);
    at = await o.locator("#v-all").innerText();
    check("All Projects: Show closed lists it", /PS Closed Cabin · Closed/.test(at), at.slice(0, 300));
    await o.locator("#ub-all-closed").click(); await sleep(600);
    check("No page errors (owner)", !o.errs.length, o.errs.join(" | "));

    // ---------- opening a closed project directly ----------
    const o2 = await login(b, "owner", CLOSED);
    await hub(o2);
    check("Direct open (remembered / link): a closed project still opens with its banner", (await o2.locator("#tb-name").innerText()) === NAMES[CLOSED] && await o2.locator("#ub-ps-banner").isVisible());
    check("Direct open: the picker shows it while it's open", (await o2.evaluate((id) => !!document.querySelector('#proj-sel option[value="' + id + '"]'), CLOSED)));

    // ---------- office: may change ----------
    const of = await login(b, "office", CLOSED);
    await hub(of);
    check("Office: chip is a button and Reopen shows", await of.locator("button#ub-ps-chip").count() === 1 && await of.locator("#ub-ps-reopen").isVisible());
    await of.locator("#ub-ps-chip").click(); await sleep(300); await of.locator('#ub-ps-menu .ub-ps-opt[data-st="bidding"]').click();
    check("Office: sets Bidding", await waitSt(CLOSED, "bidding"), st(CLOSED));

    // ---------- field (no money): read-only ----------
    const f = await login(b, "field", HOLD);
    await hub(f);
    const fchip = f.locator("#ub-ps-chip");
    check("Field: sees the status read-only (no button, no menu)", await f.locator("span#ub-ps-chip").count() === 1 && await f.locator("button#ub-ps-chip").count() === 0, await fchip.innerText().catch(() => "none"));
    const fw = await f.evaluate(async (id) => (await fetch("/api/hub/write", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "projects/" + id, op: "merge", data: { status: "closed" } }) })).status, HOLD);
    check("Field: the database refuses a status change", fw >= 400 && st(HOLD) === "on_hold", `${fw} ${st(HOLD)}`);
    check("No page errors (field)", !f.errs.length, f.errs.join(" | "));

    // ---------- field WITH the money switch: still read-only ----------
    sql(`update company_members set money = true where company_id = '${CO}' and user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    const f2 = await login(b, "field2", HOLD);
    await hub(f2);
    check("Field + money switch: chip read-only", await f2.locator("span#ub-ps-chip").count() === 1 && await f2.locator("button#ub-ps-chip").count() === 0);
    for (let i = 0; i < 4 && !(await f2.locator("#s-name").count()); i++) { await f2.evaluate(() => { const b = document.getElementById("btn-settings"); if (b) b.click(); }); await sleep(700); }
    check("Field + money switch: Settings opens but has no Status box", (await f2.locator("#s-name").count()) === 1 && (await f2.locator("#s-status").count()) === 0);
    await f2.keyboard.press("Escape").catch(() => {});
    const f2w = await f2.evaluate(async (id) => (await fetch("/api/hub/write", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "projects/" + id, op: "merge", data: { status: "closed" } }) })).status, HOLD);
    const f2a = await f2.evaluate(async (id) => (await fetch("/api/hub/write", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: "projects/" + id, op: "merge", data: { address: "8 Example Way, Telluride, CO 81435" } }) })).status, HOLD);
    check("Field + money switch: the database refuses a status change, other fields still save", f2w >= 400 && f2a === 200 && st(HOLD) === "on_hold", `${f2w} ${f2a} ${st(HOLD)}`);
    sql(`update company_members set money = false where company_id = '${CO}' and user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);

    // ---------- a sub's portal: no status anywhere ----------
    const s = await login(b, "sub");
    await s.goto(BASE + "/hub"); await sleep(3000);
    const html = await s.content();
    check("Sub portal: no status chip, menu, banner or status code", await s.locator("#ub-ps-chip, #ub-ps-banner, #ubp-closed:not([hidden])").count() === 0 && !(await s.evaluate(() => !!window.__ubPS)) && !/ub-ps-chip|__ubCanStatus/.test(html));

    // ---------- phone: the menu fits ----------
    const ph = await login(b, "owner", HOLD, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await hub(ph);
    await ph.locator("#ub-ps-chip").tap(); await sleep(400);
    const mb = await ph.locator("#ub-ps-menu").boundingBox();
    check("Phone: the status menu fits the screen", mb && mb.x >= 0 && mb.x + mb.width <= 390 && mb.y + mb.height <= 844, JSON.stringify(mb));
    check("Phone: page fits the screen", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
    await ph.screenshot({ path: SH + "status-phone.png" });
  } finally {
    await b.close();
    cleanup();
  }
  const n = res.filter(Boolean).length; console.log(`\nproject-status: ${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); try { cleanup(); } catch (x) {} process.exit(1); });
