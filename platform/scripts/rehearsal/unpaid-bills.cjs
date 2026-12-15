// Unpaid Bills inside the app (owner request 2026-12-09; src/hub/bills.ts, route /hub/bills, scripts/ap-import.mjs).
// MADE-UP data only (scripts/rehearsal/fake-ap-sheet.html). Checks: the import (validation, unsafe links dropped, no-op
// when unchanged, written as "sync" so the two-way sync leaves it alone); the Hub's Unpaid Bills and Overdue tiles open
// the in-app page, never Claude; the sheet's rules (totals, aging from the sheet's date, retainage, group and row order,
// draw tag, group note, NEW, pay-online chip, status colours, footer); search; the per-project filter; hostile text stays
// text; money-gating (field without the switch, sub guest, other company, signed out see nothing; switch on → allowed).
const { chromium, BASE, SH, CO_ID, sql, lit, sleep, suite, login, apiRead } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const path = require("path");
const { check, done } = suite("unpaid-bills");
const ROOT = path.join(__dirname, "..", "..");
const SHEET = path.join(__dirname, "fake-ap-sheet.html");
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const imp = (...a) => { try { return { ok: true, out: execFileSync("node", ["scripts/ap-import.mjs", ...a], { cwd: ROOT, env }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const TILE = { asOf: "2026-10-16", sheetUrl: "https://claude.ai/artifact/VMeh5h9nuMeq6pdD48jhYB", syncedAt: "2026-12-08T01:17:00Z", total: 9885.31, overdue: 3084.8, n: 8,
  byProject: { "103-granite-ridge": { total: 1100, overdue: 1099.99, n: 3 } }, other: { total: 8785.31, overdue: 1984.81, n: 5, projects: { "225 Test Ave": 7735.06 } } };
const setTile = (d) => sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', 'ops/apsheet', 'ops', 'apsheet', ${lit(JSON.stringify(d))}::jsonb, true, 0)
  on conflict (company_id, path) do update set data = excluded.data`);
const money = (s) => Number(String(s).replace(/[$,]/g, ""));

(async () => {
  // ---- 0. clean start
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('ops/apbills', 'ops/apsheet')`);
  // ---- 1. the import
  let r = imp(SHEET, "rehearsal-v1");
  check("import: writes ops/apbills from the sheet", r.ok && /written: ops\/apbills/.test(r.out) && /AP IMPORT OK/.test(r.out), r.out.slice(-300));
  check("import: totals of the sheet (8 bills, $9,885.31, overdue $3,084.80)", /8 bills, total \$9885\.31, overdue \$3084\.80/.test(r.out), r.out);
  check("import: javascript: links are dropped with a warning", /f006.*link dropped/.test(r.out));
  const stored = JSON.parse(sql(`select data from hub_docs where company_id = '${CO_ID}' and path = 'ops/apbills'`) || "null");
  check("import: stored as a money record, unsafe links not stored", sql(`select money from hub_docs where company_id = '${CO_ID}' and path = 'ops/apbills'`) === "t"
    && stored && !JSON.stringify(stored).includes("javascript:") && stored.bills.length === 8);
  check("import: written by the sync (the two-way sync with the Projects app skips it)", sql(`select string_agg(distinct source, ',') from hub_changes where company_id = '${CO_ID}' and path = 'ops/apbills'`) === "sync");
  r = imp(SHEET, "rehearsal-v1");
  check("import: unchanged sheet → nothing written", r.ok && /unchanged: nothing written/.test(r.out), r.out.slice(-200));
  check("import: refuses without a valid sync key", !execOk(() => execFileSync("node", ["scripts/ap-import.mjs", SHEET], { cwd: ROOT, env: { ...env, HUB_SYNC_TOKEN: "wrong-" + "x".repeat(40) }, stdio: "pipe" })));
  setTile(TILE);

  const b = await chromium.launch();
  const dialogs = [];
  try {
    // ---- 2. the Hub tiles open the in-app page, never Claude
    const o = await login(b, "owner");
    o.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    const popups = []; o.context().on("page", (p) => popups.push(p.url()));
    const claudeReq = []; o.context().on("request", (q) => { if (/claude\.ai/.test(q.url())) claudeReq.push(q.url()); });
    await o.evaluate(() => localStorage.setItem("ubp-project", "__company"));
    await o.goto(BASE + "/hub"); await o.waitForSelector("[data-open-ap]", { timeout: 20000 }).catch(() => {});
    const tiles = await o.locator(".kpi[data-open-ap]").count();
    check("Hub Company View shows the Unpaid Bills and Overdue tiles", tiles === 2, tiles);
    await o.locator(".kpi[data-open-ap]").first().click();
    await o.waitForURL(/\/hub\/bills/, { timeout: 10000 }).catch(() => {});
    check("Unpaid Bills tile opens /hub/bills in the app", new URL(o.url()).pathname === "/hub/bills", o.url());
    await o.goto(BASE + "/hub"); await o.waitForSelector("[data-open-ap]", { timeout: 20000 }).catch(() => {});
    await o.locator(".kpi[data-open-ap]").nth(1).click();
    await o.waitForURL(/\/hub\/bills/, { timeout: 10000 }).catch(() => {});
    check("Overdue tile opens /hub/bills in the app", new URL(o.url()).pathname === "/hub/bills", o.url());
    check("no new tab and nothing sent to claude.ai", popups.length === 0 && claudeReq.length === 0, JSON.stringify({ popups, claudeReq }));
    const hubSrc = await (await o.request.get(BASE + "/hub")).text();
    check("the Hub page no longer opens the sheet's address", !hubSrc.includes("window.open(apsheet.sheetUrl"));

    // ---- 3. the report: same rules as the sheet
    await o.goto(BASE + "/hub/bills"); await o.waitForFunction(() => window.__AP, null, { timeout: 10000 }).catch(() => {});
    const ap = await o.evaluate(() => window.__AP);
    check("totals: 8 bills, $9,885.31 owed, $3,084.80 overdue", ap && ap.count === 8 && ap.total === 9885.31 && ap.overdue === 3084.8, JSON.stringify(ap));
    check("subtitle counts: 6 subcontractors, 2 projects (catch-all buckets not counted)", ap && ap.vendors === 6 && ap.projects === 2);
    const stats = await o.locator("#stats .stat .v").allTextContents();
    check("stats strip: Total owed · Overdue · Current · Bills", JSON.stringify(stats) === JSON.stringify(["$9,885.31", "$3,084.80", "$6,800.51", "8"]), JSON.stringify(stats));
    check("TOTAL line", (await o.locator("#grand").textContent()) === "$9,885.31");
    check("title and subtitle (By Subcontractor)", (await o.locator("#title").textContent()) === "Accounts Payable — Unpaid Subcontractor Bills"
      && (await o.locator("#subtitle").textContent()) === "Rehearsal Builders, LLC · Snapshot as of 2026-10-16 · 6 subcontractors · 8 bills");
    const vGroups = await o.locator("#view-sub .ghead h2").allTextContents();
    check("vendor groups by total, largest first", JSON.stringify(vGroups) === JSON.stringify(["Beta Electric", "Alpha Drywall", "Echo Plumbing", "Gamma Glass", "Hostile <img src=x onerror=alert(1)> Co", "Delta Paint"]), JSON.stringify(vGroups));
    const gt = await o.locator("#view-sub .ghead .gt").allTextContents();
    check("group totals recomputed from their rows", JSON.stringify(gt) === JSON.stringify(["$4,750.25", "$3,500.50", "$1,234.56", "$300.00", "$99.99", "$0.01"]), JSON.stringify(gt));
    const age = async (id) => o.locator(`#view-sub tr[data-id="${id}"] td.age`).evaluate((e) => [e.textContent, e.classList.contains("past")]);
    check("aging from the sheet's date, not today: 15d past (red)", JSON.stringify(await age("f001")) === '["15d past",true]');
    check("aging: Current", JSON.stringify(await age("f002")) === '["Current",false]');
    check("aging: retainage has no due date and is never overdue", JSON.stringify(await age("f003")) === '["Retainage",false]'
      && (await o.locator('#view-sub tr[data-id="f003"] td.d').nth(1).textContent()) === "—");
    check("dates MM/DD/YYYY", (await o.locator('#view-sub tr[data-id="f001"] td.d').allTextContents()).join("|") === "09/01/2026|10/01/2026");
    const st = await o.locator('#view-sub tr[data-id="f002"] td.st').evaluate((e) => [e.textContent, e.className]);
    check("billing status label and colour class", st[0] === "BILLED AND FUNDED" && /bs-paid/.test(st[1]), JSON.stringify(st));
    check("NEW badge on new rows, NEW tag on a new vendor group", (await o.locator('#view-sub tr[data-id="f002"] .rnew').count()) === 1 && (await o.locator('#view-sub tr[data-id="f001"] .rnew').count()) === 0
      && (await o.locator("#view-sub .group", { hasText: "Gamma Glass" }).locator(".tag.new").count()) === 1);
    const chip = await o.locator('#view-sub tr[data-id="f002"] a.chip').getAttribute("href").catch(() => null);
    check("Pay online chip uses the pay link", chip === "https://pay.example.test/inv/A-102", chip);
    const refA = await o.locator('#view-sub tr[data-id="f001"] td.ref a').getAttribute("href").catch(() => null);
    check("invoice # links to the document", refA === "https://app.qbo.intuit.com/app/bill?txnId=9001");
    // rows by status rank then the sheet's order
    await o.goto(BASE + "/hub/bills#by-project"); await sleep(500);
    const pGroups = await o.locator("#view-proj .ghead h2").allTextContents();
    check("project groups by total, the two catch-all buckets last", JSON.stringify(pGroups) === JSON.stringify(["225 Test Ave", "103 Granite Ridge", "— multiple projects (monthly statement)", "— project not assigned"]), JSON.stringify(pGroups));
    const order = await o.locator('#view-proj .group:has(h2:text-is("225 Test Ave")) tbody tr').evaluateAll((t) => t.map((x) => x.dataset.id));
    check("rows by billing status (funded, personal, holding)", JSON.stringify(order) === '["f002","f008","f003"]', JSON.stringify(order));
    check("title (By Project)", (await o.locator("#title").textContent()) === "Accounts Payable — Unpaid Bills by Project"
      && /· 2 projects · 8 bills$/.test(await o.locator("#subtitle").textContent()));
    check("draw tag on the project", (await o.locator('#view-proj .group:has(h2:text-is("225 Test Ave")) .tag.draw').textContent().catch(() => "")) === "DRAW 3 SENT 10/01/26");
    check("group note: first sentence bold when it starts with Draw", (await o.locator('#view-proj .group:has(h2:text-is("225 Test Ave")) .gnote b').textContent().catch(() => "")) === "Draw 3 sent 10/01.");
    check("group note text stays text", (await o.locator('#view-proj .group:has(h2:text-is("103 Granite Ridge")) .gnote').textContent()) === "Phase 2 notes <i>not html</i>"
      && (await o.locator("#view-proj .gnote i").count()) === 0);
    const meth = await o.locator("#method").textContent();
    check("footer: reconciliation", meth.includes("Both views carry the same 8 bills and tie to $9,885.31: $3,084.80 overdue, $6,800.51 current."));
    check("footer: status mix", meth.includes("1 billed and funded $2,500.50 · 1 billed and not funded $1,000.00 · 1 draw for review $750.25 · 1 unbilled $300.00 · 1 personal $1,234.56 · 1 holding $4,000.00 · 1 paid by other sub $99.99 · 1 paid $0.01."), meth.slice(0, 400));
    check("footer: invoice links and every unlinked row named", meth.includes("6 of 8 invoice numbers") && meth.includes("The 2 unlinked rows are: Pay App #3 — Beta Electric, $4,000.00 · <script>alert(2)</script> — Hostile"), meth);
    check("footer: payable online (counted like the sheet: every bill marked pay-online)", meth.includes("2 invoices totalling $2,600.49 carry a pay-online option"), meth.slice(meth.indexOf("Payable")));
    check("hostile text shown as text: no injected elements, no javascript: links, no dialogs", (await o.locator("img").count()) === 0
      && (await o.locator('a[href^="javascript"]').count()) === 0 && (await o.locator("tr[data-id=f006] a").count()) === 0 && dialogs.length === 0);
    await o.screenshot({ path: SH + "unpaid-bills-by-project.png", fullPage: true });
    await o.goto(BASE + "/hub/bills"); await sleep(400);
    await o.screenshot({ path: SH + "unpaid-bills-by-sub.png", fullPage: true });

    // ---- 4. search and the per-project filter
    await o.fill("#q", "zebra"); await sleep(300);
    const vis = await o.locator("#view-sub tbody tr:not([hidden])").evaluateAll((t) => t.map((x) => x.dataset.id));
    check("search finds the long note too; empty groups hide", JSON.stringify(vis) === '["f005"]' && (await o.locator("#view-sub .group:not([hidden])").count()) === 1, JSON.stringify(vis));
    await o.fill("#q", ""); await sleep(200);
    await o.selectOption("#proj", "103 Granite Ridge"); await sleep(300);
    let a2 = await o.evaluate(() => window.__AP);
    check("project filter: totals for that project only", a2.total === 1100 && a2.overdue === 1099.99 && a2.count === 3 && a2.project === "103 Granite Ridge", JSON.stringify(a2));
    check("project filter: in the address, Total and stats follow", /project=103/.test(o.url()) && (await o.locator("#grand").textContent()) === "$1,100.00");
    await o.goto(BASE + "/hub/bills?project=" + encodeURIComponent("225 Test Ave")); await sleep(400);
    a2 = await o.evaluate(() => window.__AP);
    check("project filter from a link (?project=)", a2.total === 7735.06 && a2.count === 3 && (await o.locator("#proj").inputValue()) === "225 Test Ave", JSON.stringify(a2));
    await o.selectOption("#proj", ""); await sleep(300);
    check("All projects again", (await o.evaluate(() => window.__AP)).total === 9885.31);
    // the back pill gave way to the one menu (owner 2026-12-11, src/hub/sitemenu.ts withSiteMenu): no pill, the menu is on
    check("the one menu replaces the back pill", (await o.locator("#ub-hub").count()) === 0 && await o.evaluate(() => document.documentElement.classList.contains("ubm-on")));
    check("tile matches the list: no catch-up note", await o.locator("#ap-tile").isHidden());
    setTile({ ...TILE, total: 9000 });
    await o.reload(); await sleep(400);
    check("tile synced at another time: a note says so", (await o.locator("#ap-tile").isVisible()) && /\$9,000\.00/.test(await o.locator("#ap-tile").textContent()));
    setTile(TILE);
    check("no page errors (owner)", o.errs.length === 0, o.errs.join(" | "));

    // ---- 4b. on an iPhone (pass B 2026-12-09: the 640 px table made the page scroll sideways) ----
    const ph = await login(b, "owner", require("playwright").devices["iPhone 13"]);
    for (const v of ["", "#by-project"]) {
      await ph.goto(BASE + "/hub/bills" + v); await sleep(800);
      const lay = await ph.evaluate(() => {
        const W = document.documentElement.clientWidth, rows = [...document.querySelectorAll(".group:not([hidden]) tbody tr:not([hidden]):not(.roll-x)")].filter((r) => r.offsetParent);
        // the amount on the name's line, the dates below it
        const bad = rows.filter((r) => { const f = r.querySelector("td.first"), a = r.querySelector("td.amt"), d = r.querySelector("td.d");
          return !f || !a || !d || Math.abs(a.getBoundingClientRect().top - f.getBoundingClientRect().top) > 4 || d.getBoundingClientRect().top < f.getBoundingClientRect().bottom - 2; }).length;
        return { sw: document.documentElement.scrollWidth, W, wide: [...document.querySelectorAll(".tw, table")].filter((e) => e.offsetParent && e.getBoundingClientRect().right > W + 1).length, rows: rows.length, bad };
      });
      check(`iPhone ${v || "#by-subcontractor"}: no sideways scrolling (page and every table fit 390 px)`, lay.sw <= lay.W + 1 && lay.wide === 0, JSON.stringify(lay));
      check(`iPhone ${v || "#by-subcontractor"}: each bill is a card (name and amount on top, dates · ref · aging · status below)`, lay.rows > 0 && lay.bad === 0, JSON.stringify(lay));
    }
    check("no page errors (iPhone)", ph.errs.length === 0, ph.errs.join(" | "));
    await ph.context().close();

    // ---- 5. money-gating
    const off = await login(b, "office");
    let res = await off.request.get(BASE + "/hub/bills");
    check("office sees it", res.status() === 200 && (await res.text()).includes("ap-data"));
    sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field@rehearsal.test')`);
    const f = await login(b, "field");
    res = await f.request.get(BASE + "/hub/bills"); let body = await res.text();
    check("field without the money switch: refused, no amounts or vendors", res.status() === 403 && !/Alpha Drywall|9,885|ap-data/.test(body), res.status());
    const fr = await apiRead(f, "ops");
    check("field without the switch: the database gives no ops records", fr.status === 200 && Array.isArray(fr.rows) && fr.rows.length === 0, fr.body);
    await f.evaluate(() => localStorage.setItem("ubp-project", "__company")); await f.goto(BASE + "/hub"); await sleep(3000);
    check("field without the switch: no Unpaid Bills tiles", (await f.locator("[data-open-ap]").count()) === 0);
    sql(`update company_members set money = true where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    const f2 = await login(b, "field2");
    res = await f2.request.get(BASE + "/hub/bills");
    check("field WITH the money switch: allowed", res.status() === 200 && (await res.text()).includes("Alpha Drywall"));
    sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    res = await f2.request.get(BASE + "/hub/bills");
    check("switch turned off again: refused at once", res.status() === 403);
    const s = await login(b, "sub");
    res = await s.request.get(BASE + "/hub/bills"); body = await res.text();
    check("sub guest: nothing", res.status() >= 400 && !/Alpha Drywall|9,885|ap-data/.test(body), res.status());
    const sr = await apiRead(s, "ops");
    check("sub guest: no ops records from the API", !sr.rows || sr.rows.length === 0, sr.body);
    const x = await login(b, "outsider");
    res = await x.request.get(BASE + "/hub/bills"); body = await res.text();
    check("other company: never this company's bills", !/Alpha Drywall|9,885|ap-data/.test(body), res.status());
    const anon = await b.newContext(); const ap0 = await anon.newPage();
    await ap0.goto(BASE + "/hub/bills");
    check("signed out: sent to sign in", /\/login/.test(ap0.url()) && !/Alpha Drywall/.test(await ap0.content()), ap0.url());
    // empty state (before the first import) says nothing about bills
    sql(`update hub_docs set path = 'ops/apbills-hold', doc_id = 'apbills-hold' where company_id = '${CO_ID}' and path = 'ops/apbills'`);
    res = await o.request.get(BASE + "/hub/bills");
    check("not imported yet: a plain message", res.status() === 200 && (await res.text()).includes("hasn’t been brought into the app yet"));
    sql(`update hub_docs set path = 'ops/apbills', doc_id = 'apbills' where company_id = '${CO_ID}' and path = 'ops/apbills-hold'`);
  } catch (e) {
    check("suite ran to the end", false, e.stack);
  } finally {
    await b.close();
    sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('ops/apbills', 'ops/apbills-hold', 'ops/apsheet')`);
  }
  done();
})();
function execOk(fn) { try { fn(); return true; } catch (e) { return false; } }
