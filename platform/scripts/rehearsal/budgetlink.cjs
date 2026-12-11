// Rehearsal: Estimate / Takeoff ↔ Budget vs. Actual (owner-approved plan 2026-12-11; src/hub/budgetlink.ts, 0053).
// The Budget tab's Committed / Pending bids / Remaining columns and "Not on a line yet" (opens with Assign); "Set up
// budget" (takeoff and proposal pick list, preview, Apply → budget_apply, amounts added up in the database); the invoice
// form's automatic line (one accepted proposal from the vendor); the Estimate / Takeoff proposal form's "Budget line"
// (the project's real lines, suggested from the linked takeoff's trade). Field staff are refused. The project record and
// every seeded record are put back. Made-up data only.
// Screenshots (deviceScaleFactor 2, desktop 1300 px and phone 390 px): BL_SHOTS=<dir> (default docs/screenshots/budget-link).
require("./media-guard.cjs");
const path = require("path");
const fs = require("fs");
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, lit, sleep, row, waitFor, openTab, login, BASE } = H;
const { check, done } = H.suite("budgetlink");
const SHOTS = process.env.BL_SHOTS || path.join(__dirname, "../../docs/screenshots/budget-link");
fs.mkdirSync(SHOTS, { recursive: true });
const PR = `projects/${PROJ}`, PHONE = { width: 390, height: 844 };
const TK = "5b100000-0000-4000-8000-000000000001";

(async () => {
  const orig = sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = '${PR}'`);
  const cleanup = () => {
    H.wipe("estimates", `data->>'vendor' like 'Rehearsal BL%'`); H.wipe("invoices", `data->>'vendor' like 'Rehearsal BL%'`);
    H.wipe("review", `doc_id like 'bl_%'`);
    sql(`delete from takeoffs where id = '${TK}'`);
    sql(`update hub_docs set data = ${lit(orig)}::jsonb where company_id = '${CO_ID}' and path = '${PR}'`);
  };
  cleanup();
  process.on("exit", () => { try { cleanup(); } catch (e) {} });
  // a project with the Hub's lines and no budget yet; two lines to work with
  // no budget saved yet on the made-up project: start from the Hub's default lines (as the Hub shows them)
  sql(`update hub_docs set data = data || jsonb_build_object('categories', coalesce(data->'categories', private.budget_default_lines())) where company_id = '${CO_ID}' and path = '${PR}'`);
  const cats = (row(PR).categories || []).filter((c) => c && c.id);
  const elec = cats.find((c) => /electric/i.test(c.name)) || cats[0], plumb = cats.find((c) => /plumb/i.test(c.name)) || cats[1];
  sql(`update hub_docs set data = jsonb_set(data, '{categories}', coalesce((select jsonb_agg(jsonb_set(c, '{budget}', '0'::jsonb)) from jsonb_array_elements(data->'categories') c), '[]'::jsonb)) where company_id = '${CO_ID}' and path = '${PR}'`);
  H.seed("estimates", "blsparks", { vendor: "Rehearsal BL Sparks", type: "Proposal", status: "accepted", amount: 30000, category: elec.id, date: H.days(-10) });
  H.seed("estimates", "blvolt", { vendor: "Rehearsal BL Volt", type: "Bid", status: "open", amount: 52000, category: elec.id, date: H.days(-9) });
  H.seed("estimates", "blamp", { vendor: "Rehearsal BL Amp", type: "Bid", status: "open", amount: 41000, category: elec.id, date: H.days(-8) });
  H.seed("estimates", "bldrip", { vendor: "Rehearsal BL Drip", type: "Proposal", status: "accepted", amount: 18000, category: "", date: H.days(-7) });
  H.seed("invoices", "blinv1", { vendor: "Rehearsal BL Sparks", invoiceNo: "BL-1", amount: 12000, category: elec.id, lineAuto: true, invoiceDate: H.days(-3) });
  sql(`insert into takeoffs (id, company_id, project_ref, name, status, tax_rate, contingency_pct, fee_pct) values ('${TK}', '${CO_ID}', '${PROJ}', 'Rehearsal BL takeoff', 'pm_review', 0.08, 5, 10)`);
  sql(`insert into takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis) values
    ('${CO_ID}', '${TK}', 'P26-001', '26 05 00', 'Electrical', 'Rehearsal wiring', 1, 'LS', 2600000, 'material'),
    ('${CO_ID}', '${TK}', 'P22-001', '22 11 00', 'Plumbing', 'Rehearsal plumbing', 1, 'LS', 1900000, 'sub'),
    ('${CO_ID}', '${TK}', 'P01-001', '01 41 00', 'Permits/Fees', 'Rehearsal permit', 1, 'LS', 350000, 'sub')`);

  const b = await H.chromium.launch();
  const o = await login(b, "owner", { deviceScaleFactor: 2 });
  await openTab(o, "budget");
  const head = await o.locator("#v-budget thead").innerText().catch(() => "");
  check("Budget tab has Committed, Pending bids and Remaining columns", /Committed/i.test(head) && /Pending bids/i.test(head) && /Remaining/i.test(head), head.replace(/\s+/g, " "));
  const er = await o.locator(`#v-budget tr[data-blline="${elec.id}"]`).innerText().catch(() => "");
  check("Committed = the accepted proposal ($30,000); open bids as a range, not added up", er.includes("$30,000") && /2 bids/.test(er) && er.includes("$41,000") && er.includes("$52,000") && !er.includes("$93,000"), er.replace(/\s+/g, " "));
  check("The automatic bill shows the auto tag", /auto/.test(er), er.replace(/\s+/g, " "));
  const orphan = o.locator("#v-budget tr.ub-bl-orphan");
  check("\"Not on a line yet\" row lists the proposal with no line", (await orphan.count()) === 1 && /Not on a line yet/.test(await orphan.innerText()), await orphan.innerText().catch(() => ""));
  await o.screenshot({ path: path.join(SHOTS, "budget-table-desktop.png"), fullPage: false });
  await orphan.click(); await sleep(500);
  const drip = o.locator('#modal [data-bl-est="bldrip"]');
  check("…it opens with a line picker and Assign", (await drip.locator("[data-bl-assign]").count()) === 1);
  await drip.locator("select[data-bl-to]").selectOption(plumb.id); await drip.locator("[data-bl-assign]").click();
  check("Assign puts the proposal on the line (saved)", !!(await waitFor(() => (row(`${PR}/estimates/bldrip`) || {}).category === plumb.id)));
  await H.sleep(300); if (await o.locator("#ub-bl-close").count()) await o.locator("#ub-bl-close").click();
  // a row opens its proposals and bills
  await o.locator(`#v-budget tr[data-blline="${elec.id}"]`).click(); await sleep(400);
  const lineModal = await o.locator("#modal").innerText();
  check("A line opens its proposals and bills", /Rehearsal BL Sparks/.test(lineModal) && /Rehearsal BL Volt/.test(lineModal) && /BL-1/.test(lineModal), lineModal.replace(/\s+/g, " ").slice(0, 200));
  await o.locator("#ub-bl-close").click(); await sleep(200);
  // the invoice form's rule: one accepted proposal → that line; none → nothing
  const auto = await o.evaluate(() => window.__ubBillLine({ id: "x", vendor: "Rehearsal BL Sparks" }));
  const none = await o.evaluate(() => window.__ubBillLine({ id: "x", vendor: "Rehearsal BL Volt" }));
  check("Invoice form: a vendor with one accepted proposal gets its line automatically", auto && auto.set && auto.set.category === elec.id && auto.set.lineAuto === true, JSON.stringify(auto));
  check("Invoice form: an open bid never assigns a bill", !none.set && !none.ask, JSON.stringify(none));

  // ---- Set up budget ----
  await openTab(o, "budget");
  await o.locator("#ub-bl-setup").click();
  await o.waitForSelector(`#modal [data-bl-tk="${TK}"]`, { timeout: 8000 }).catch(() => {});
  check("Set up budget lists the project's takeoff", (await o.locator(`#modal [data-bl-tk="${TK}"]`).count()) === 1);
  await o.locator(`#modal [data-bl-tk="${TK}"]`).check(); await sleep(400);
  const pv = await o.locator("#ub-bl-pv").innerText();
  check("Preview shows the lines at our cost and the permit as Not placed", pv.includes("$26,000") && pv.includes("$19,000") && /Not placed/i.test(pv) && /GC Fee|new line/i.test(pv), pv.replace(/\s+/g, " ").slice(0, 300));
  await o.screenshot({ path: path.join(SHOTS, "setup-budget-picker-desktop.png") });
  const v0 = Number(sql(`select version from hub_docs where company_id = '${CO_ID}' and path = '${PR}'`));
  await o.locator("#ub-bl-apply").click();
  const applied = await waitFor(() => { const d = row(PR); return d && d.budgetFrom && d.budgetFrom.basis === "cost" ? d : null; }, 10000);
  const bud = (id) => Number(((applied && applied.categories) || []).find((c) => c.id === id)?.budget);
  check("Apply: the database adds the takeoff up at our cost, line by line", applied && bud(elec.id) === 26000 && bud(plumb.id) === 19000 && bud("fee") > 0,
    applied ? JSON.stringify(applied.categories.filter((c) => Number(c.budget)).map((c) => [c.id, c.budget])) : "not applied");
  check("…as a versioned Hub change (history kept)", Number(sql(`select version from hub_docs where company_id = '${CO_ID}' and path = '${PR}'`)) > v0
    && Number(sql(`select count(*) from hub_changes where company_id = '${CO_ID}' and path = '${PR}' and source = 'web' and after ? 'budgetFrom'`)) >= 1);
  const after = await waitFor(async () => { const t = await o.locator(`#v-budget tr[data-blline="${elec.id}"]`).innerText().catch(() => ""); return t.includes("$26,000") ? t : ""; }, 15000)
    || await o.locator(`#v-budget tr[data-blline="${elec.id}"]`).innerText().catch(() => "");
  check("Remaining = budget − the larger of committed and invoiced", after.includes("$26,000") && after.includes("$30,000") && /Over \$4,000|\$4,000/.test(after), after.replace(/\s+/g, " "));
  await o.screenshot({ path: path.join(SHOTS, "budget-table-after-setup-desktop.png") });

  // ---- phone ----
  const ph = await login(b, "owner", { viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await openTab(ph, "budget");
  await ph.screenshot({ path: path.join(SHOTS, "budget-table-phone.png") });
  await ph.locator("#ub-bl-setup").click();
  await ph.waitForSelector(`#modal [data-bl-tk="${TK}"]`, { timeout: 8000 }).catch(() => {});
  await ph.locator(`#modal [data-bl-tk="${TK}"]`).check().catch(() => {}); await sleep(400);
  await ph.screenshot({ path: path.join(SHOTS, "setup-budget-picker-phone.png") });
  const pw = await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check("Phone: the picker fits the screen (no sideways scroll)", pw);

  // ---- Estimate / Takeoff proposal form ----
  for (const [p, name] of [[o, "desktop"], [ph, "phone"]]) {
    await p.goto(BASE + "/hub/estimate?view=proposals&project=" + encodeURIComponent(PROJ)); await sleep(1200);
    await p.locator("#pr-add").click(); await sleep(400);
    const opts = await p.locator("#prf select[name=category] option").allInnerTexts();
    if (name === "desktop") check("Proposal form: Budget line lists the project's lines (with the new GC Fee line)", opts.some((t) => /GC Fee/.test(t)) && opts.some((t) => t.includes(elec.name)), opts.slice(0, 6).join(" | "));
    const tkSel = p.locator("#prf select[name=takeoffId]");
    if (await tkSel.count()) { await tkSel.selectOption(TK).catch(() => {}); await sleep(300); }
    const lbl = await p.locator("#prd").innerText();
    if (name === "desktop") check("…and labels the takeoff as a reference", /Takeoff \(reference\)/.test(lbl), lbl.replace(/\s+/g, " ").slice(0, 200));
    await p.screenshot({ path: path.join(SHOTS, `proposal-form-${name}.png`) });
  }

  // ---- field staff are refused ----
  const f = await login(b, "field");
  const fr = await f.evaluate(async (pj) => { const r = await fetch("/api/hub/budget?project=" + encodeURIComponent(pj)); return r.status; }, PROJ);
  check("Field staff can't load Set up budget (403)", fr === 403, fr);
  const fp = await f.evaluate(async (pj) => { const r = await fetch("/api/hub/budget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: pj, version: 1, takeoffs: [] }) }); return r.status; }, PROJ);
  check("Field staff can't apply a budget", fp === 403 || fp === 400, fp);

  check("No page errors", !o.errs.length && !ph.errs.length, o.errs.concat(ph.errs).join(" | ").slice(0, 300));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
