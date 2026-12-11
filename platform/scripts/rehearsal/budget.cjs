// Rehearsal: the Project Hub's Budget vs. Actual tab and Project Settings, every action (owner request 2026-12-07).
// Edit budget: change a line, add a line, remove an unused line (a line with invoices can't be removed), the running
// total; invoiced vs. budget and "Over" in red; CSV export; Project Settings (lender, loan number, loan amount) shown in
// the top bar. Field staff never see the budget or loan details and can't change them (refused, database unchanged);
// a sub and another company can't either. The project record is put back as it was. Made-up data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { PROJ, sql, sleep, row, waitFor, openTab, login } = H;
const { check, done } = H.suite("budget");
const PR = `projects/${PROJ}`, I = (id) => `projects/${PROJ}/invoices/${id}`;
const LINE = "Rehearsal Landscaping";

(async () => {
  // drop budget lines a crashed earlier run may have left, then remember the record as it is
  sql(`update hub_docs set data = jsonb_set(data, '{categories}', (select coalesce(jsonb_agg(c), '[]'::jsonb) from jsonb_array_elements(data->'categories') c where c->>'name' not like 'Rehearsal%')) where path = '${PR}' and data ? 'categories'`);
  const orig = sql(`select data::text from hub_docs where path = '${PR}'`);
  H.wipe("invoices", `data->>'vendor' like 'Rehearsal Budget%'`);
  // put the project record back even if a step crashes
  process.on("exit", () => { try { sql(`update hub_docs set data = ${H.lit(orig)}::jsonb where path = '${PR}'`); } catch (e) {} });
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "budget");
  const cats0 = (row(PR).categories) || null;
  const shown = await o.locator("#v-budget tbody tr:not(.grp)").count();
  if (cats0 && cats0.length) check("Budget tab lists the job's budget lines", shown >= cats0.length, `${shown} rows`);
  else {
    // no budget saved yet (design clean-up 2026-12-09): one sentence and a "Set up budget" button instead of ~20 empty $0 lines;
    // only lines that already have invoices or quotes are listed under it
    const setup = await o.locator("#v-budget #bud-setup").isVisible().catch(() => false);
    check("No budget yet: the Budget tab says so and offers Set up budget", setup, `${shown} rows with spending`);
  }

  // ---- edit budget ----
  await o.locator("#btn-edit-bud").click(); await sleep(400);
  const n = await o.locator("#bud-rows .bud-row").count();
  await o.locator("#bud-add").click(); await sleep(200);
  await o.fill(`[data-k="${n}"][data-f="code"]`, "32"); await o.fill(`[data-k="${n}"][data-f="name"]`, LINE); await o.fill(`[data-k="${n}"][data-f="budget"]`, "7,500");
  await o.fill(`[data-k="0"][data-f="budget"]`, "61000"); await sleep(200);
  const changed = await o.locator(`[data-k="0"][data-f="name"]`).inputValue();
  const tot = await o.locator("#bud-total").textContent();
  check("Adding a line updates the running total", /Total \$/.test(tot), tot);
  // remove an unused line, if there is one besides ours; a line with invoices can't be removed
  const usedDisabled = await o.evaluate(() => [...document.querySelectorAll("[data-rmcat]")].filter((b) => b.disabled).length);
  const usedCats = Number(sql(`select count(distinct data->>'category') from hub_docs where parent = 'projects/${PROJ}/invoices' and coalesce(data->>'category','') <> ''`));
  check("Lines with invoices can't be removed (× is disabled)", usedDisabled >= Math.min(usedCats, 1), `${usedDisabled} disabled, ${usedCats} used`);
  const removable = await o.evaluate((n) => { const b = [...document.querySelectorAll("[data-rmcat]")].find((b) => !b.disabled && +b.dataset.rmcat > 0 && +b.dataset.rmcat < n); return b ? { k: +b.dataset.rmcat, name: document.querySelector(`[data-k="${b.dataset.rmcat}"][data-f="name"]`).value } : null; }, n);
  if (removable) { await o.locator(`[data-rmcat="${removable.k}"]`).click(); await sleep(200); }
  await o.locator("#b-save").click(); await sleep(1500);
  const cats = await waitFor(() => { const c = (row(PR) || {}).categories || []; return c.some((x) => x.name === LINE) && c; });
  const line = (cats || []).find((x) => x.name === LINE);
  check("Save budget: the new line is stored with its code and amount", !!line && line.code === "32" && line.budget === 7500, JSON.stringify(line));
  const ch = (cats || []).find((x) => x.name === changed);
  check("…the changed line is stored", !!ch && ch.budget === 61000, JSON.stringify(ch));
  if (removable) check("…and the removed line is gone", !!cats && !cats.some((x) => x.name === removable.name), removable.name);
  await sleep(500);
  const total = (cats || []).reduce((s, c) => s + (+c.budget || 0), 0);
  check("The footer total matches the lines", (await o.locator("#v-budget tfoot").innerText()).includes("$" + total.toLocaleString("en-US")), `${total}`);

  // ---- invoiced vs budget: over in red ----
  await H.tab(o, "invoices"); await o.locator("#btn-add-inv").click(); await sleep(300);
  await o.fill("#i-vendor", "Rehearsal Budget Landscaper"); await o.fill("#i-no", "L-1"); await o.fill("#i-amt", "8000"); await o.selectOption("#i-cat", line.id);
  await o.locator("#i-save").click(); await sleep(1200);
  await H.tab(o, "budget"); await sleep(600);
  const lr = o.locator("#v-budget tbody tr", { hasText: LINE });
  const lt = await lr.innerText();
  check("An invoice over its line shows 'Over $500' in red", /Over \$500/.test(lt) && (await lr.locator("td[style*='--bad']").count()) >= 1 && (await lr.locator(".meter.over").count()) === 1, lt.replace(/\s+/g, " "));
  // budget link (2026-12-11): a line opens its proposals and bills; "Show invoices" opens the Invoices tab filtered to it
  await lr.click(); await sleep(500);
  check("Clicking a line lists its bills", /Rehearsal Budget Landscaper/.test(await o.locator("#modal").innerText()));
  await o.locator("#ub-bl-showinv").click(); await sleep(500);
  check("…and Show invoices opens its invoices", (await o.locator("#f-cat").inputValue()) === line.id && (await o.locator("#inv-body tr[data-open]").count()) === 1);
  await H.tab(o, "budget");
  const csv = await H.csvOf(o, "#btn-export-bud");
  check("Export gives the budget-vs-actual CSV", /Division,Code,Line Item/.test(csv.text) && new RegExp(`32,${LINE},,7500\\.00,0\\.00,0,,,8000\\.00`).test(csv.text) && /budget-vs-actual/.test(csv.name), csv.text.split("\n").find((l) => l.includes(LINE)));

  // ---- project settings ----
  await o.locator("#ub-projset").click(); await sleep(300);   // Project Settings: button at the top of the project (2026-12-08)
  await o.fill("#s-lender", "Example Mountain Bank"); await o.fill("#s-loanno", "RH-0042"); await o.fill("#s-loan", "850,000"); await o.locator("#s-save").click();
  check("Project Settings: lender, loan # and amount saved", await waitFor(() => { const r = row(PR) || {}; return r.lender === "Example Mountain Bank" && r.loanNumber === "RH-0042" && r.loanAmount === 850000; }));
  await sleep(500);
  check("…and shown in the top bar", (await o.locator("#tb-lender").textContent()) === "Example Mountain Bank" && /850,000/.test(await o.locator("#tb-loan").textContent()));
  check("…the budget lines survived the settings save", ((row(PR) || {}).categories || []).some((x) => x.name === LINE));

  // ---- office ----
  const of = await login(b, "office"); await openTab(of, "budget");
  await of.locator("#btn-edit-bud").click(); await sleep(300);
  const k = await of.evaluate((n) => [...document.querySelectorAll('#bud-rows [data-f="name"]')].findIndex((i) => i.value === n), LINE);
  await of.fill(`[data-k="${k}"][data-f="budget"]`, "9000"); await of.locator("#b-save").click();
  check("Office changes a budget line", await waitFor(() => (((row(PR) || {}).categories || []).find((x) => x.name === LINE) || {}).budget === 9000));

  // ---- field staff ----
  const f = await login(b, "field");
  await f.goto(H.BASE + "/hub#budget"); await sleep(2500);
  check("Field: no Budget tab; #budget sends them to Overview", !(await f.locator('.tab[data-tab="budget"]').isVisible()) && /#overview/.test(f.url()), f.url());
  const fp = await H.hubCall(f, async (db, P) => (await db.doc(P).get()).data(), PR);
  check("Field: their copy of the project has no budget lines or loan details", fp.ok && fp.v && !("categories" in fp.v) && !("loanNumber" in fp.v) && !("lender" in fp.v), fp.ok ? Object.keys(fp.v || {}).join(",") : fp.err);
  check("Field: the top bar shows no lender or loan", (await f.locator("#tb-lender").textContent()) === "—" && (await f.locator("#tb-loan").textContent()) === "—");
  const before = sql(`select data::text from hub_docs where path = '${PR}'`);
  await H.hubCall(f, async (db, a) => db.doc(a.P).update({ categories: [{ id: "x", name: "Field budget", budget: 1 }], lender: "Field Bank" }), { P: PR }); await sleep(1800);
  check("Field: changing the budget / settings is refused with a clear message, database unchanged", /permission/i.test(await H.toastText(f)) && sql(`select data::text from hub_docs where path = '${PR}'`) === before);
  const fp2 = await H.hubCall(f, async (db, P) => (await db.doc(P).get()).data(), PR);
  check("…and rolled back on their screen", fp2.ok && !("lender" in (fp2.v || {})) && !("categories" in (fp2.v || {})), JSON.stringify(fp2.v || {}).slice(0, 120));

  // ---- sub and another company ----
  const s = await login(b, "sub");
  const sr = await H.apiRead(s, "projects");
  check("Sub: reads no project budget", H.noRows(sr) || sr.rows.every((r) => !r.data.categories), sr.body);
  const sw = await H.refusedViaApi(s, PR, "merge", { loanAmount: 1 });
  check("Sub: can't change the budget or loan", sw.refused && sw.unchanged, sw.status);
  const x = await login(b, "outsider");
  const xr = await H.apiRead(x, "projects");
  check("Other company: sees none of our projects", H.noRows(xr) || !xr.rows.some((r) => r.id === PROJ), xr.body);
  const xw = await H.refusedViaApi(x, PR, "merge", { categories: [] });
  check("Other company: can't change our budget", xw.refused && xw.unchanged, xw.status);
  await o.screenshot({ path: H.SH + "budget.png", fullPage: true });
  check("No page errors", ![o, of, f].some((p) => p.errs.length), [o, of, f].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));

  H.wipe("invoices", `data->>'vendor' like 'Rehearsal Budget%'`);
  sql(`update hub_docs set data = ${H.lit(orig)}::jsonb where path = '${PR}'`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
