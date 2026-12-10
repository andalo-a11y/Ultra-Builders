// The estimator and cost book (0030; src/hub/estimator.ts, /hub/estimate, /hub/costbook, /api/estimator, the import
// scripts). MADE-UP data only (fake-costbook.html, fake-estimate.json). Checks:
//  1. the imports: cost book (prices accepted, owner labor rates, bank text / priceless rows left out, re-run adds
//     nothing), estimate (creates the Hub project, loads the estimate, re-run replaces it);
//  2. money gating: field without the switch, a sub guest, another company and signed-out people see no estimates
//     (pages, API, exports, the database API); the money switch lets field in. The cost book itself is for all staff
//     once 0036 runs (owner 2026-12-09; costbook.cjs covers it): field without the switch reads it, but not settings;
//  3. approvals: only office / admin (owner counts) accept or reject review-queue prices and add prices;
//  4. the estimate screen: totals as the playbook computes them, a new line gets the next Line ID of its package,
//     markups, delivered estimates are locked, hostile text stays text, the Hub's Estimate tab lists the estimates;
//  5. exports: the workbook has the 20 tabs in the §13 order with formulas, the two PDFs open, all are attachments and
//     never cached.
const { chromium, BASE, CO_ID, PROJ, sql, lit, sleep, suite, login, token } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const path = require("path");
const { check, done } = suite("estimator");
const ROOT = path.join(__dirname, "..", "..");
const JSZip = require(path.join(ROOT, "node_modules", "jszip"));
const { PDFDocument } = require(path.join(ROOT, "node_modules", "pdf-lib"));
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const run = (script, ...a) => { try { return { ok: true, out: execFileSync("node", [script, ...a], { cwd: ROOT, env, stdio: "pipe" }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const API = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const rest = async (tok, q) => { const r = await fetch(`${API}/rest/v1/${q}`, { headers: { apikey: ANON, authorization: `Bearer ${tok}` } }); const j = await r.json().catch(() => null); return { status: r.status, rows: Array.isArray(j) ? j : null }; };
const rpcAs = async (tok, fn, args) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(args) }); return { status: r.status, body: (await r.text()).slice(0, 200) }; };
const post = (p, body) => p.evaluate(async (b) => { const r = await fetch("/api/estimator", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => null) }; }, body);
const getJ = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); return { status: r.status, j: await r.json().catch(() => null) }; }, url);
const money = (who, on) => sql(`update company_members set money = ${on} where user_id = (select id from auth.users where email = '${who}@rehearsal.test')`);
const TABS = ["Cover", "Dashboard", "Summary", "Estimate", "Cost Trace", "Quantity Takeoff", "Benchmarks", "REV2 Reconciliation", "Alternates & Risk", "Assumptions & RFIs",
  "Exclusions", "PM Adjustments", "Plan Index", "Chart Data", "DB Rates", "DB Invoice Items", "DB Labor", "DB Vendors", "DB Taxes", "DB Sources"];
const EST_PROJ = "rehearsal-estimate-house-made-up";

(async () => {
  // ---- 0. clean start (this company only)
  for (const t of ["takeoffs", "cost_observations", "cost_items", "estimator_settings"]) sql(`delete from ${t} where company_id = '${CO_ID}'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'projects/${EST_PROJ}'`);
  money("field", false); money("field2", false);

  // ---- 1. imports
  let r = run("scripts/costbook-import.mjs", "scripts/rehearsal/fake-costbook.html");
  check("cost book import runs (COSTBOOK IMPORT OK)", r.ok && /COSTBOOK IMPORT OK/.test(r.out), r.out.slice(-400));
  check("cost book import: priceless and bank-text rows left out", /1 without a price/.test(r.out) && /1 with bank\/card\/tax-ID-shaped text/.test(r.out), r.out.slice(0, 300));
  const nObs = () => Number(sql(`select count(*) from cost_observations where company_id = '${CO_ID}'`));
  const first = nObs();
  check("cost book import: 7 priced lines + 3 owner labor rates stored, all accepted", first === 10 && sql(`select count(*) from cost_observations where company_id = '${CO_ID}' and status <> 'accepted'`) === "0", first);
  check("cost book import: one item per name + unit (2x6 has 3 dated prices + 1 credit)", sql(`select count(*) from cost_observations o join cost_items i on i.id = o.item_id where i.company_id = '${CO_ID}' and i.name = '2x6 SPF #2 16ft'`) === "3");
  check("cost book import: the owner's labor rates (Framing 40, General 50, Trim 60 /HR)", sql(`select string_agg(unit_cost::numeric(8,0)::text, ',' order by unit_cost) from cost_observations where company_id = '${CO_ID}' and source_ref = 'owner:labor-rates-2026-12-09'`) === "40,50,60");
  check("cost book import: EAS Framing is marked as our own crew", sql(`select bool_and(own_crew) from cost_observations where company_id = '${CO_ID}' and vendor = 'EAS Framing'`) === "t");
  check("cost book import: legacy line kept as undated (2000-01-01) legacy", sql(`select source_kind || ' ' || observed_on from cost_observations where company_id = '${CO_ID}' and description like 'Construction fence%'`) === "legacy 2000-01-01");
  check("cost book import: labor, tax and source tables stored", sql(`select jsonb_array_length(labor_rates) || ' ' || jsonb_array_length(tax_rates) || ' ' || jsonb_array_length(sources) from estimator_settings where company_id = '${CO_ID}'`) === "4 1 1");
  r = run("scripts/costbook-import.mjs", "scripts/rehearsal/fake-costbook.html");
  check("cost book import: running it again adds nothing", r.ok && nObs() === first && /0 new prices/.test(r.out), r.out.slice(-200));
  check("cost book import: refused without a valid sync key", !(() => { try { execFileSync("node", ["scripts/costbook-import.mjs", "scripts/rehearsal/fake-costbook.html"], { cwd: ROOT, env: { ...env, HUB_SYNC_TOKEN: "wrong-" + "x".repeat(40) }, stdio: "pipe" }); return true; } catch (e) { return false; } })());
  r = run("scripts/estimate-import.mjs", "scripts/rehearsal/fake-estimate.json");
  check("estimate import runs (ESTIMATE IMPORT OK) and creates the Hub project", r.ok && /ESTIMATE IMPORT OK/.test(r.out) && /created projects\//.test(r.out), r.out.slice(-400));
  check("estimate import: project record in the Hub", sql(`select data->>'name' from hub_docs where company_id = '${CO_ID}' and path = 'projects/${EST_PROJ}'`) === "Rehearsal Estimate House (made up)");
  const estId = sql(`select id from takeoffs where company_id = '${CO_ID}' and project_ref = '${EST_PROJ}'`);
  check("estimate import: 6 lines (1 removed by PM), 10 notes, source import, delivered", sql(`select count(*) from takeoff_lines where takeoff_id = '${estId}'`) === "6"
    && sql(`select count(*) from takeoff_notes where takeoff_id = '${estId}'`) === "10" && sql(`select source || ' ' || status from takeoffs where id = '${estId}'`) === "import delivered");
  check("estimate import: direct cost computed by the database = $175,150.00", sql(`select sum(total_cents) from takeoff_lines where takeoff_id = '${estId}' and removed_reason is null`) === "17515000");
  r = run("scripts/estimate-import.mjs", "scripts/rehearsal/fake-estimate.json");
  const estId2 = sql(`select string_agg(id::text, ',') from takeoffs where company_id = '${CO_ID}' and project_ref = '${EST_PROJ}'`);
  check("estimate import: running it again replaces the same estimate (still one)", r.ok && /already in the Hub/.test(r.out) && estId2.split(",").length === 1, estId2);
  const EID = estId2;
  // a pending invoice price for the review queue (what the invoice worker will write)
  const item = sql(`select id from cost_items where company_id = '${CO_ID}' and name = '2x6 SPF #2 16ft'`);
  const pend = () => sql(`insert into cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, observed_on, description, qty, unit, unit_cost, confidence, status)
    values ('${CO_ID}', '${item}', 'invoice', 'rehearsal:inv-9', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'), 'Lumber Yard (made up)', '2026-12-01', '2x6x16 (made up)', 50, 'EA', 10.1, 'medium', 'pending') returning id`).split("\n")[0];
  const pendA = pend(), pendB = pend(), pendC = pend();

  const b = await chromium.launch();
  try {
    // ---- 2. money gating
    const o = await login(b, "owner");
    o.on("dialog", (d) => { check("no script ran from hostile text", false, d.message()); d.dismiss().catch(() => {}); });
    let res = await o.request.get(BASE + "/hub/estimate?id=" + EID);
    let html = await res.text();
    check("owner: estimate page opens", res.status() === 200 && html.includes("Rehearsal Estimate House"), res.status());
    check("estimate page: no-store", /no-store/.test(res.headers()["cache-control"] || ""));
    check("estimate page: totals as the playbook computes them ($175,150 direct, $219,321 total)", html.includes("$175,150") && html.includes("$219,321"), (html.match(/\$219,[0-9]{3}/) || [])[0]);
    check("estimate page: hostile line text is shown as text", html.includes("Framing labor &lt;img src=x onerror=alert(1)&gt;") && !html.includes("<img src=x"));
    check("estimate page: delivered estimate is locked (no edit buttons)", !html.includes("data-edit>") && /delivered/i.test(html));
    // the site keeps a computed book a minute (src/lib/estimator/book.ts); an import through the sync key shows after that
    for (let i = 0; i < 15; i++) { res = await o.request.get(BASE + "/hub/costbook"); html = await res.text(); if (html.includes("2x6 SPF #2 16ft")) break; await sleep(5000); }
    check("owner: cost book opens with the trend column", res.status() === 200 && html.includes("2x6 SPF #2 16ft") && /Trend|Tendencia/.test(html), res.status());
    const ap = await getJ(o, "/api/estimator?project=" + EST_PROJ);
    check("owner: the Hub tab's list (API) has the estimate and its total", ap.status === 200 && ap.j.estimates.length === 1 && ap.j.estimates[0].total_cents === 21932141, JSON.stringify(ap.j).slice(0, 200));

    const f = await login(b, "field");
    for (const u of ["/hub/estimate?id=" + EID, "/hub/estimate?project=" + EST_PROJ, "/hub/costbook?tab=settings"]) {
      const x = await f.request.get(BASE + u), t = await x.text();
      check(`field without the money switch: ${u.replace(/\?id=.*|\?project=.*/, "")} refused`, x.status() === 403 && !t.includes("Rehearsal Estimate House") && !t.includes("2x6 SPF"), x.status());
    }
    for (const u of ["/hub/costbook", "/hub/costbook?tab=review"]) {
      const x = await f.request.get(BASE + u), t = await x.text();
      check(`field without the money switch: ${u} opens (all staff, 0036) without the estimate defaults`, x.status() === 200 && !t.includes("Rehearsal Estimate House") && !t.includes('id="settings"'), x.status());
    }
    const fl = await getJ(f, "/api/estimator?project=" + EST_PROJ);
    check("field without the switch: the API lists nothing", fl.status === 200 && fl.j.estimates.length === 0, JSON.stringify(fl.j));
    let x = await f.request.get(BASE + `/api/estimator/export?id=${EID}&kind=xlsx`);
    check("field without the switch: no export", x.status() === 404 && !/spreadsheet/.test(x.headers()["content-type"] || ""), x.status());
    const ftok = await token("field");
    for (const tb of ["takeoffs", "takeoff_lines", "takeoff_notes", "estimator_settings"]) {
      const q = await rest(ftok, `${tb}?select=*&limit=5`);
      check(`field without the switch: database API returns no ${tb}`, q.rows && q.rows.length === 0, JSON.stringify(q).slice(0, 120));
    }
    for (const tb of ["cost_items", "cost_observations", "cost_item_rates"]) {
      const q = await rest(ftok, `${tb}?select=*&limit=5`);
      check(`field without the switch: database API reads the cost book's ${tb} (0036)`, q.rows && q.rows.length > 0, JSON.stringify(q).slice(0, 120));
    }
    const fs = await post(f, { action: "costbook_search", q: "2x6" });
    check("field without the switch: the estimate screen's cost book search refuses", fs.status === 403, fs.status);
    const fw = await post(f, { action: "line_save", takeoff_id: EID, csi: "06 11 00", description: "sneaky", qty: 1, rate: 1 });
    check("field without the switch: can't add a line", fw.status >= 400, fw.status);

    const sub = await login(b, "sub");
    for (const u of ["/hub/estimate?id=" + EID, "/hub/costbook"]) {
      const y = await sub.request.get(BASE + u), t = await y.text();
      check(`sub guest: ${u.split("?")[0]} shows nothing`, y.status() >= 400 && !t.includes("Rehearsal Estimate House") && !t.includes("2x6 SPF"), y.status());
    }
    const sl = await getJ(sub, "/api/estimator?project=" + EST_PROJ);
    check("sub guest: the API refuses", sl.status === 403, sl.status);
    x = await sub.request.get(BASE + `/api/estimator/export?id=${EID}&kind=client`);
    check("sub guest: no export", x.status() >= 400 && !/pdf/.test(x.headers()["content-type"] || ""), x.status());
    const stok = await token("sub");
    for (const tb of ["takeoffs", "takeoff_lines", "cost_observations", "cost_item_rates"]) {
      const q = await rest(stok, `${tb}?select=*&limit=5`);
      check(`sub guest: database API returns no ${tb}`, q.rows && q.rows.length === 0, JSON.stringify(q).slice(0, 120));
    }
    const out = await login(b, "outsider");
    x = await out.request.get(BASE + "/hub/estimate?id=" + EID);
    check("other company: our estimate is not found", x.status() === 404 && !(await x.text()).includes("Rehearsal Estimate House"), x.status());
    x = await out.request.get(BASE + `/api/estimator/export?id=${EID}&kind=xlsx`);
    check("other company: no export of our estimate", x.status() === 404, x.status());
    const otok = await token("outsider");
    const oq = await rest(otok, "cost_observations?select=id&limit=5");
    check("other company: database API returns none of our prices", oq.rows && oq.rows.length === 0);
    const anon = await b.newContext();
    x = await anon.request.get(BASE + `/api/estimator/export?id=${EID}&kind=xlsx`, { maxRedirects: 0 });
    check("signed out: no export", x.status() >= 300 && !/spreadsheet/.test(x.headers()["content-type"] || ""), x.status());
    x = await anon.request.get(BASE + "/hub/costbook", { maxRedirects: 0 });
    check("signed out: cost book sends you to sign in", x.status() >= 300 && x.status() < 400, x.status());
    await anon.close();

    // the money switch lets field in (read and work on estimates), but not approve prices
    money("field2", true);
    const f2 = await login(b, "field2");
    x = await f2.request.get(BASE + "/hub/estimate?id=" + EID);
    check("field with the money switch: estimate page opens", x.status() === 200, x.status());

    // ---- 3. approvals: office / admin only
    let d = await post(f2, { action: "obs_decide", id: pendA, accept: true });
    check("field with money: can't accept a price (office/admin only)", d.status === 403 && sql(`select status from cost_observations where id = '${pendA}'`) === "pending", d.status);
    const f2tok = await token("field2");
    let rr = await rpcAs(f2tok, "cost_observation_decide", { p_id: pendA, p_accept: true, p_item: null, p_unit: null, p_note: null });
    check("field with money: database refuses the approval too", rr.status >= 400 && sql(`select status from cost_observations where id = '${pendA}'`) === "pending", rr.body);
    rr = await rpcAs(f2tok, "cost_price_add", { p_company: CO_ID, p_item: item, p_on: "2026-12-01", p_vendor: "x", p_unit_cost: 1, p_qty: null, p_note: null, p_own_crew: false });
    check("field with money: can't add a price", rr.status >= 400, rr.body);
    const off = await login(b, "office");
    res = await off.request.get(BASE + "/hub/costbook?tab=review"); html = await res.text();
    check("office: review queue lists the 3 waiting prices with Accept", res.status() === 200 && (html.match(/data-obs=/g) || []).length === 3 && html.includes("data-accept"), res.status());
    d = await post(off, { action: "obs_decide", id: pendA, accept: true });
    check("office: accepts a price", d.status === 200 && sql(`select status || ' ' || (decided_by is not null) from cost_observations where id = '${pendA}'`) === "accepted true", JSON.stringify(d));
    d = await post(off, { action: "obs_decide", id: pendB, accept: false });
    check("office: rejects a price", d.status === 200 && sql(`select status from cost_observations where id = '${pendB}'`) === "rejected");
    d = await post(o, { action: "obs_decide", id: pendC, accept: true });
    check("owner: may approve too (owner counts as admin)", d.status === 200 && sql(`select status from cost_observations where id = '${pendC}'`) === "accepted");
    d = await post(off, { action: "price_add", item, on: "2026-12-05", vendor: "Phone quote (made up)", unit_cost: "9.9", qty: "", note: "made up" });
    check("office: adds a price (straight in, accepted, stamped)", d.status === 200 && sql(`select status from cost_observations where company_id = '${CO_ID}' and vendor = 'Phone quote (made up)'`) === "accepted", JSON.stringify(d));
    res = await off.request.get(BASE + "/hub/costbook?item=" + item); html = await res.text();
    check("item page: price history with a chart", res.status() === 200 && html.includes("<svg class=\"spark\"") && html.includes("Phone quote (made up)"));
    res = await f2.request.get(BASE + "/hub/costbook?tab=review"); html = await res.text();
    check("field with money: review queue has no Accept buttons", res.status() === 200 && !/<button[^>]*data-accept/.test(html));
    d = await post(f2, { action: "settings_save", fee_pct: 20 });
    check("field with money: can't change the estimate defaults", d.status === 403 && sql(`select fee_pct from estimator_settings where company_id = '${CO_ID}'`) !== "20.00", d.status);
    d = await post(off, { action: "settings_save", fee_pct: 15, contingency_pct: 12, escalation_pct: 4, benchmark_names: "anonymous" });
    check("office: saves the defaults (15% fee, 12% contingency)", d.status === 200 && sql(`select fee_pct || ' ' || contingency_pct from estimator_settings where company_id = '${CO_ID}'`) === "15.00 12.00");

    // ---- 4. working on an estimate
    d = await post(o, { action: "takeoff_create", project: PROJ, name: "Rehearsal bid (made up)", plan_set_label: "Set A (made up)" });
    const NID = d.j && d.j.id;
    check("owner: starts an estimate on a project with the company defaults", d.status === 200 && sql(`select fee_pct || ' ' || contingency_pct || ' ' || status || ' ' || source from takeoffs where id = '${NID}'`) === "15.00 12.00 intake app", JSON.stringify(d));
    d = await post(o, { action: "line_save", takeoff_id: NID, csi: "06 11 00", description: "2x6 studs (made up)", qty: "100", unit: "ea", rate: "9.75", basis: "material", source_note: "Lumber Yard | Test House B | 2x6 | $9.75/EA (2026-06)" });
    check("new line: next Line ID of its package (CSI 06 → P05-001), cost source from the source text", d.status === 200 && d.j.line_id === "P05-001" && sql(`select cost_source || ' ' || unit || ' ' || total_cents from takeoff_lines where id = '${d.j.id}'`) === "DB INVOICE EA 97500", JSON.stringify(d));
    d = await post(o, { action: "line_save", takeoff_id: NID, csi: "06 11 00", description: "=HYPERLINK(\"http://x\")", takeoff_math: "=1+1", qty: "1", rate: "1" });
    check("new line: second one is P05-002; takeoff math never starts with =", d.status === 200 && d.j.line_id === "P05-002" && sql(`select takeoff_math from takeoff_lines where id = '${d.j.id}'`) === "1+1", JSON.stringify(d));
    const cb = await post(o, { action: "costbook_search", q: "2x6" });
    check("cost book search from the line editor finds the item with its median and source", cb.status === 200 && cb.j.items.length >= 1 && cb.j.items[0].unit === "EA" && /Lumber Yard|Phone quote/.test(cb.j.items[0].source), JSON.stringify(cb.j).slice(0, 200));
    d = await post(o, { action: "takeoff_update", id: NID, tax_pct: "3.15", contingency_pct: "10", fee_pct: "15", livable_sf: "1000" });
    check("markups saved (tax 3.15% stored as 0.0315)", d.status === 200 && sql(`select tax_rate || ' ' || contingency_pct from takeoffs where id = '${NID}'`) === "0.0315 10.00");
    await o.goto(BASE + "/hub/estimate?id=" + NID);
    check("estimate page: grid shows both lines and an Add line button", (await o.locator("#grid tr[data-line]").count()) === 2 && (await o.locator("#addline").count()) === 1);
    await o.locator("#find").fill("studs"); await sleep(200);
    check("grid filter: find a line", (await o.locator("#grid tr[data-line]:not([hidden])").count()) === 1);
    d = await post(o, { action: "takeoff_update", id: NID, status: "delivered" });
    d = await post(o, { action: "line_save", takeoff_id: NID, csi: "06 11 00", description: "after delivery", qty: "1", rate: "1" });
    check("delivered estimate: lines are locked", d.status === 403, JSON.stringify(d));
    await o.goto(BASE + "/hub#estimator");
    await o.evaluate((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, EST_PROJ);
    await o.goto(BASE + "/hub#estimator"); await sleep(2500);
    const tabTxt = await o.locator("#v-estimator").textContent().catch(() => "");
    check("Hub: Estimate tab lists the project's estimate with a link", /Rehearsal Estimate House/.test(tabTxt) && (await o.locator('#v-estimator a[href*="/hub/estimate?id="]').count()) === 1, tabTxt.slice(0, 200));
    // owner 2026-12-08 (later): one menu entry "Estimate / Takeoff" (the Estimates & Proposals tab) with a switch
    const sideBtn = o.locator('.side-btn[data-tab="estimates"]');
    check("Hub menu: one entry \"Estimate / Takeoff\", the separate Takeoff entry hidden", /Estimate \/ Takeoff/.test((await sideBtn.textContent().catch(() => "")) || "") && !(await o.locator('.side-btn[data-tab="estimator"]').isVisible()));
    // owner 2026-12-09: no picker; one Estimate / Takeoff page (/hub/estimate) with big Takeoff / Estimates & Proposals switches
    await sideBtn.click().catch(() => {}); await o.waitForURL(/\/hub\/estimate/, { timeout: 8000 }).catch(() => {});
    check("…it opens the one Estimate / Takeoff page, on this project", /\/hub\/estimate\?/.test(o.url()) && o.url().includes("project=" + EST_PROJ), o.url());
    check("…with the Takeoff and Estimates & Proposals switches", (await o.locator("#sw-takeoff").isVisible()) && /Estimates & Proposals/.test((await o.locator("#sw-proposals").textContent().catch(() => "")) || ""));
    await o.locator("#sw-proposals").click(); await sleep(300);
    check("switch shows the proposals on the same page", (await o.locator("#p-proposals").isVisible()) && !(await o.locator("#p-takeoff").isVisible()) && /\/hub\/estimate/.test(o.url()));
    await o.locator("#sw-takeoff").click(); await sleep(300);
    check("switch back shows the takeoffs", await o.locator("#p-takeoff").isVisible());
    await o.goto(BASE + "/hub/estimate?view=takeoff"); await sleep(800);
    const allN = await o.locator(".est-item").count();
    const opts = await o.locator("#pf option").evaluateAll((xs) => xs.map((x) => x.value));
    check("general page lists every estimate; the dropdown offers All projects + every project", allN >= 2 && opts[0] === "" && opts.includes(EST_PROJ) && opts.length === new Set(opts).size, JSON.stringify({ allN, opts }));
    const newOpts = await o.locator('#new select[name="project"] option').count();
    check("New estimate: project dropdown lists the Hub projects", newOpts >= 2, String(newOpts));
    await o.selectOption("#pf", EST_PROJ); await sleep(200);
    const shown = await o.locator(".est-item:not([hidden])").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-project")));
    check("filter shows only that project's estimates", shown.length >= 1 && shown.every((x) => x === EST_PROJ), JSON.stringify(shown));
    check("filter preselects that project for a new estimate", (await o.locator('#new select[name="project"]').inputValue()) === EST_PROJ);
    await f.goto(BASE + "/hub"); await sleep(1500);
    check("Hub: field without the switch has no Estimate tab", !(await f.locator('.side-btn[data-tab="estimator"]').isVisible().catch(() => false)));

    // ---- 4b. "Upload plans (PDF)" drop zone (owner OK 2026-12-10): owner / admin / office only, phone / iPad / desktop
    const SHOTS = (process.env.EST_SHOTS || require("./hub-helpers.cjs").SH || "/tmp/").replace(/\/?$/, "/");
    require("fs").mkdirSync(SHOTS, { recursive: true });
    const dz = async (p) => { await p.goto(BASE + "/hub/estimate?view=takeoff"); await p.waitForLoadState("networkidle").catch(() => {}); await sleep(600);
      return { zone: await p.locator("#ai-drop #ai-dz-plan").isVisible().catch(() => false), text: (await p.locator("#ai-drop").innerText().catch(() => "")).replace(/\s+/g, " ") }; };
    let z = await dz(o);
    check("drop zone: owner sees \"Drop the plan set PDF here, or tap to choose\" with the spec book slot", z.zone && /Drop the plan set PDF here, or tap to choose/.test(z.text) && /Spec book PDF \(optional\)/.test(z.text), z.text.slice(0, 200));
    z = await dz(off);
    check("drop zone: office sees it", z.zone, z.text.slice(0, 120));
    z = await dz(f2);
    check("drop zone: field with the money switch does not (jobs list only)", !z.zone && await f2.locator("#ai-drop").count() === 1 && await f2.locator("#ai-jobs").count() === 1);
    const fz = await f.goto(BASE + "/hub/estimate?view=takeoff");
    check("drop zone: field without the money switch gets no page at all", fz.status() === 403 && !(await f.content()).includes("ai-drop"), fz.status());
    const tiny = await PDFDocument.create(); tiny.addPage([612, 792]); tiny.addPage([612, 792]);
    const tinyPdf = Buffer.from(await tiny.save());
    for (const [label, vp] of [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
                               ["ipad", { viewport: { width: 810, height: 1080 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
                               ["desktop", { viewport: { width: 1300, height: 900 } }]]) {
      const pg = await login(b, "owner", vp);
      await pg.goto(BASE + "/hub/estimate?view=takeoff"); await pg.waitForLoadState("networkidle").catch(() => {}); await sleep(600);
      await pg.locator("#ai-drop").screenshot({ path: SHOTS + `takeoff-dropzone-${label}.png` }).catch(() => {});
      await pg.locator("#ai-dz-plan input[type=file]").setInputFiles({ name: "Granite_Ridge-Permit_Set (made up).pdf", mimeType: "application/pdf", buffer: tinyPdf });
      // "Upload a completed takeoff" (0051): a PDF first asks plans or a finished takeoff; plans
      if (await pg.waitForSelector("#imp-as-plans, #ai-card", { timeout: 20000 }).then(() => true).catch(() => false) && await pg.locator("#imp-as-plans").count()) await pg.locator("#imp-as-plans").click();
      const card = await pg.waitForSelector("#ai-card", { timeout: 20000 }).then(() => true).catch(() => false);
      const chosen = await pg.locator("#ai-chosen").innerText().catch(() => "");
      check(`drop zone (${label}): a PDF shows its page count and "Which job is this for?" with New bid named from the file`, card && /2 pages/.test(await pg.locator("#ai-dz-plan").innerText())
        && /New bid: Granite Ridge - Permit Set \(made up\)/.test(chosen) && await pg.locator('#ai-card input[name="bidAddress"]').inputValue() === "Granite Ridge - Permit Set (made up)", chosen);
      const wide = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`drop zone (${label}): no sideways scrolling`, wide <= 1, wide);
      if (label !== "desktop") { const h = await pg.locator("#ai-go").boundingBox(); check(`drop zone (${label}): Start takeoff is at least 44 px tall on touch`, h && h.height >= 44, h && h.height); }
      await pg.screenshot({ path: SHOTS + `takeoff-dropzone-card-${label}.png`, fullPage: false }).catch(() => {});
      await pg.locator("#ai-card").screenshot({ path: SHOTS + `takeoff-dropzone-card-${label}-box.png` }).catch(() => {});
      check(`drop zone (${label}): no page errors`, !pg.errs.length, pg.errs.join(" | "));
      await pg.context().close();
    }
    // a project picked in the page's dropdown is the default job; "Make it a new bid instead" switches back
    await o.goto(BASE + `/hub/estimate?view=takeoff&project=${EST_PROJ}`); await o.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
    await o.locator("#ai-dz-plan input[type=file]").setInputFiles({ name: "plans.pdf", mimeType: "application/pdf", buffer: tinyPdf });
    if (await o.waitForSelector("#imp-as-plans, #ai-card", { timeout: 20000 }).then(() => true).catch(() => false) && await o.locator("#imp-as-plans").count()) await o.locator("#imp-as-plans").click();
    await o.waitForSelector("#ai-card", { timeout: 20000 }).catch(() => {});
    check("drop zone: with a project picked, that project is the default job", (await o.locator("#ai-chosen").innerText().catch(() => "")).includes("Rehearsal Estimate House (made up)")
      && await o.locator('#ai-card select[name="project"]').inputValue() === EST_PROJ);
    await o.locator("#ai-use-new").click(); await sleep(200);
    check("drop zone: \"Make it a new bid instead\" → New bid", /New bid: plans/.test(await o.locator("#ai-chosen").innerText()));
    await o.locator("#ai-pick-existing").click(); await sleep(200);
    check("drop zone: \"Pick an existing project\" → the project list", await o.locator('#ai-card select[name="project"]').count() === 1);

    // ---- 5. exports
    const dl = async (kind) => { const y = await o.request.get(BASE + `/api/estimator/export?id=${EID}&kind=${kind}`); return { y, buf: await y.body() }; };
    let e = await dl("xlsx");
    check("export: workbook is a download, never cached", e.y.status() === 200 && /attachment; filename=".*\.xlsx"/.test(e.y.headers()["content-disposition"] || "") && /no-store/.test(e.y.headers()["cache-control"] || ""), e.y.status());
    const zip = await JSZip.loadAsync(e.buf);
    const wbx = await zip.file("xl/workbook.xml").async("string");
    const names = [...wbx.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    check("export: the 20 tabs in the playbook §13 order", JSON.stringify(names) === JSON.stringify(TABS), JSON.stringify(names));
    const ss = await zip.file("xl/sharedStrings.xml").async("string");
    const est = await zip.file("xl/worksheets/sheet4.xml").async("string");
    check("export: Estimate tab headers and quantity × unit cost formulas", ["Line ID", "CSI Code", "Description of Work", "Cost Source", "Div Key"].every((h) => ss.includes(h)) && /<f>E7\*G7<\/f>/.test(est));
    check("export: removed PM line is not in the Estimate tab", !ss.includes("Duplicate paint line (made up)") || !est.includes("Duplicate paint"));
    const sumx = await zip.file("xl/worksheets/sheet3.xml").async("string");
    check("export: Summary carries the total as a live formula with its value (219321.4…)", /<v>219321\.4/.test(sumx));
    check("export: hostile text is plain text in the workbook", ss.includes("Framing labor &lt;img src=x onerror=alert(1)&gt;"));
    e = await dl("xlsx-lite");
    check("export: workbook without the cost-database rows also opens", e.y.status() === 200 && (await JSZip.loadAsync(e.buf)).file("xl/workbook.xml") !== null);
    for (const kind of ["detail", "client"]) {
      e = await dl(kind);
      const pdf = e.y.status() === 200 ? await PDFDocument.load(e.buf).catch(() => null) : null;
      check(`export: ${kind === "detail" ? "Line Item Detail" : "Client Summary"} PDF opens (${pdf ? pdf.getPageCount() : 0} pages), is an attachment`,
        pdf && pdf.getPageCount() >= 1 && /application\/pdf/.test(e.y.headers()["content-type"] || "") && /attachment/.test(e.y.headers()["content-disposition"] || ""), e.y.status());
    }
    const f2x = await f2.request.get(BASE + `/api/estimator/export?id=${EID}&kind=client`);
    check("field with the money switch: may export", f2x.status() === 200);
    check("no page errors for the owner", !o.errs.length, o.errs.join(" | "));
  } finally {
    money("field2", false);
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
