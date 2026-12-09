// Rehearsal: invoices in the Unpaid Bills layout (owner 2026-12-09: "the Invoices page is confusing … make it look and
// list the bills as close as possible to the Unpaid Bills report"; src/hub/invoicelist.ts). MADE-UP data only. Checks:
//  1. All Projects → Invoices: title, stats (Total owed / Overdue / Current / Bills), the Unpaid | Paid | All switch
//     (stats, amounts and TOTAL follow it), By Subcontractor | By Project Address with group totals, the project
//     dropdown (filters in place, shared select style), search, aging ("Nd past" in red), coloured billing status,
//     NEW, pay-online chip, the invoice # opens the bill link or else the invoice file, a tapped row opens that invoice
//     in its project's Invoices tab, Print button;
//  2. a project's Invoices tab: the same list for that project (no project dropdown), "+ Add invoice" adds and a tapped
//     row edits (the page's own form), "Prepare next draw" still there, the full ledger (filters, CSV) one tap away and
//     opened by a budget line's category filter;
//  3. money: field staff without the money switch get no list and no amounts (All Projects, forced, in a project);
//  4. 390 px: no sideways scrolling, each bill on two lines (vendor + amount, then dates · invoice # · aging · status),
//     group bars with totals, stats 2 × 2. Screenshots (deviceScaleFactor 1): INV_SHOTS=<dir> (default <work dir>/shots/).
require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, CO_ID, sql, lit, sleep, days, waitFor } = H;
const { check, done } = H.suite("invoice-list");
const SH = (process.env.INV_SHOTS || H.SH).replace(/\/?$/, "/");
const FOX = "150-fox-farm", PHONE = { width: 390, height: 844 }, DESK = { width: 1300, height: 900 };
const T = "Rehearsal IL", Q = "rehearsal il";
const put = (proj, id, data) => { const path = `projects/${proj}/invoices/${id}`;
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', ${lit(path)}, ${lit(`projects/${proj}/invoices`)}, ${lit(id)}, ${lit(JSON.stringify(data))}::jsonb, private.hub_is_money(${lit(path)}), 0)
       on conflict (company_id, path) do update set data = excluded.data`); };
const money = (who, on) => sql(`update company_members set money = ${on} where user_id = (select id from auth.users where email = '${who}@rehearsal.test')`);
const clean = () => sql(`delete from hub_docs where company_id = '${CO_ID}' and parent like 'projects/%/invoices' and (doc_id like 'il_%' or data->>'vendor' like '${T}%')`);
const st = (p, id) => p.evaluate((i) => (document.getElementById(i) || {}).__state || null, id);
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function toCompany(p) {
  await p.evaluate(() => localStorage.setItem("ubp-project", "__company"));
  await p.goto(BASE + "/hub#overview"); await p.reload();
  await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid === "__company", null, { timeout: 15000 }).catch(() => {});
  await sleep(2500);
  await p.evaluate(() => document.querySelector('nav.side .side-btn[data-tab="invoices"]') && document.querySelector('nav.side .side-btn[data-tab="invoices"]').click());
  await sleep(1500);
}
async function toProject(p, proj) {
  await p.evaluate((x) => localStorage.setItem("ubp-project", x), proj);
  await p.goto(BASE + "/hub#invoices"); await p.reload();
  await p.waitForFunction((x) => window.__hubAPI && window.__hubAPI.pid === x, proj, { timeout: 15000 }).catch(() => {});
  await sleep(2500);
}
const sw = (p, host, key, v) => p.locator(`#${host} [data-ub-${key}] a[data-v="${v}"]`).click().then(() => sleep(300));
const search = (p, host, q) => p.fill(`#${host} input.search`, q).then(() => sleep(300));
const near = (a, b) => Math.abs(a - b) < 0.005;
async function twoLines(p, host) {
  return p.evaluate((h) => [...document.querySelectorAll(`#${h} tbody tr`)].filter((tr) => tr.getClientRects().length).every((tr) => {
    const t = (s) => tr.querySelector(s).getBoundingClientRect();
    const f = t("td.first"), a = t("td.amt"), d = t("td.d"), g = t("td.age"), s = t("td.st"), r = tr.getBoundingClientRect();
    return Math.abs(f.top - a.top) < 4 && a.right > f.right && d.top > f.top + 8 && g.top >= d.top - 1 && s.top >= d.top - 1 && a.right <= r.right + 1;
  }), host);
}

(async () => {
  clean(); money("field", false); process.on("exit", () => { try { clean(); } catch (e) {} });
  const today = days(0);
  put(PROJ, "il_a", { vendor: `${T} Alpha Drywall`, invoiceNo: "A-101", invoiceDate: days(-40), amount: 1000, billStatus: "open", link: "https://example.com/qb/A-101", description: "Level 5 finish, unit 2" });
  put(PROJ, "il_b", { vendor: `${T} Beta Electric`, invoiceNo: "B-7", invoiceDate: today, amount: 2500.5, isNew: true, createdAt: new Date().toISOString(),
    attachments: [{ id: "il-file", kind: "invoice", name: "B-7.pdf", url: "https://example.com/files/B-7.pdf" }] });
  put(FOX, "il_c", { vendor: `${T} Alpha Drywall`, invoiceNo: "A-205", invoiceDate: days(-5), amount: 750.25, billStatus: "paid", payOnline: true, payLink: "https://pay.example.com/A-205" });
  put(FOX, "il_d", { vendor: `${T} Gamma Glass`, invoiceNo: "G-1", invoiceDate: days(-20), amount: 300, paidAmount: 300, paidDate: today });
  const b = await H.chromium.launch();
  try {
    // ---------------- 1. All Projects → Invoices ----------------
    const o = await H.login(b, "owner", { viewport: DESK, deviceScaleFactor: 1 });
    o.on("pageerror", (e) => console.log("PAGEERR", e.message));
    await toCompany(o);
    check("All Projects → Invoices: the Unpaid Bills layout (title, stats, switches, dropdown, search, Print, TOTAL)",
      await o.evaluate(() => { const h = document.getElementById("ub-all-inv"); if (!h || !h.getClientRects().length) return false;
        const vis = (s) => { const e = h.querySelector(s); return !!e && e.getClientRects().length > 0; };
        return /Unpaid Subcontractor Bills/.test(h.querySelector("h1").textContent) && h.querySelectorAll(".stats .stat").length === 4 && vis("[data-ub-mode]") && vis("[data-ub-view]")
          && vis("select[data-ub-proj]") && vis("input.search") && [...h.querySelectorAll("button")].some((x) => x.textContent === "Print") && vis(".total .gt"); }));
    check("…no old card list", (await o.locator("#v-all .ub-all-row").count()) === 0);
    check("…Unpaid is the default", (await st(o, "ub-all-inv")).mode === "unpaid");
    await search(o, "ub-all-inv", Q);
    let s = await st(o, "ub-all-inv");
    check("Unpaid: stats Total owed / Overdue / Current / Bills", near(s.total, 4250.75) && near(s.overdue, 1000) && s.count === 3, JSON.stringify(s));
    const statTxt = await o.locator("#ub-all-inv .stats").innerText();
    check("…shown as money, Overdue in red", /\$4,250\.75/.test(statTxt) && /\$1,000\.00/.test(statTxt) && /\$3,250\.75/.test(statTxt)
      && await o.evaluate(() => { const v = document.querySelector('#ub-all-inv .stat.over .v'); return getComputedStyle(v).color !== getComputedStyle(document.querySelector('#ub-all-inv .stat[data-k="total"] .v')).color; }), statTxt.replace(/\n/g, " "));
    check("…TOTAL line matches", /\$4,250\.75/.test(await o.locator("#ub-all-inv [data-ub-grand]").textContent()));
    await sw(o, "ub-all-inv", "view", "sub");
    s = await st(o, "ub-all-inv");
    check("By Subcontractor: one bar per vendor with its total, largest first", s.groups.length === 2 && /Beta Electric/.test(s.groups[0].name) && near(s.groups[0].total, 2500.5) && /Alpha Drywall/.test(s.groups[1].name) && near(s.groups[1].total, 1750.25) && s.groups[1].n === 2, JSON.stringify(s.groups));
    check("…group bars show their totals", /\$1,750\.25/.test(await o.locator("#ub-all-inv .group", { hasText: "Alpha Drywall" }).locator(".ghead .gt").textContent()));
    check("…first column is the project", /150 Fox Farm/.test(await o.locator('#ub-all-inv tr[data-inv="il_c"] td.first').innerText()));
    await sw(o, "ub-all-inv", "view", "proj");
    s = await st(o, "ub-all-inv");
    check("By Project Address: one bar per project with its total", s.groups.length === 2 && /103 Granite Ridge/.test(s.groups[0].name) && near(s.groups[0].total, 3500.5) && /150 Fox Farm/.test(s.groups[1].name) && near(s.groups[1].total, 750.25), JSON.stringify(s.groups));
    check("…first column is the vendor, with its note underneath", /Alpha Drywall/.test(await o.locator('#ub-all-inv tr[data-inv="il_a"] td.first .nm').textContent()) && /Level 5 finish/.test(await o.locator('#ub-all-inv tr[data-inv="il_a"] td.first .note').textContent()));
    const rowA = o.locator('#ub-all-inv tr[data-inv="il_a"]');
    check("Aging: \"Nd past\" in red for an overdue bill, Current for a new one", /^\d+d past$/.test((await rowA.locator("td.age").textContent()).trim()) && (await rowA.locator("td.age.past").count()) === 1
      && /Current/.test(await o.locator('#ub-all-inv tr[data-inv="il_b"] td.age').textContent()));
    check("Billing status in colour: Billed and not funded / BILLED AND FUNDED / Not set",
      (await rowA.locator("td.st.bs-open").count()) === 1 && /Billed and not funded/i.test(await rowA.locator("td.st").textContent())
      && (await o.locator('#ub-all-inv tr[data-inv="il_c"] td.st.bs-paid').count()) === 1 && (await o.locator('#ub-all-inv tr[data-inv="il_b"] td.st.bs-none').count()) === 1
      && await o.evaluate(() => getComputedStyle(document.querySelector('#ub-all-inv tr[data-inv="il_c"] td.st')).color !== getComputedStyle(document.querySelector('#ub-all-inv tr[data-inv="il_a"] td.st')).color));
    check("NEW tag and the pay-online chip", (await o.locator('#ub-all-inv tr[data-inv="il_b"] .rnew').count()) === 1 && (await o.locator('#ub-all-inv tr[data-inv="il_c"] a.chip[href="https://pay.example.com/A-205"]').count()) === 1);
    check("Invoice # opens the bill link (new tab), or else the invoice file",
      (await rowA.locator('a[data-inv-link][href="https://example.com/qb/A-101"][target="_blank"]').count()) === 1
      && (await o.locator('#ub-all-inv tr[data-inv="il_b"] a[data-inv-link][href="https://example.com/files/B-7.pdf"]').count()) === 1);
    // Paid / All
    await sw(o, "ub-all-inv", "mode", "paid");
    s = await st(o, "ub-all-inv");
    const paidStats = await o.locator("#ub-all-inv .stats").innerText();
    check("Paid: only paid bills, stats Total paid / Bills", s.mode === "paid" && s.count === 1 && near(s.total, 300) && /Total paid/.test(paidStats) && /Paid Bills by Project/.test(await o.locator("#ub-all-inv h1").textContent()), JSON.stringify(s));
    check("…aging says when it was paid", /Paid/.test(await o.locator('#ub-all-inv tr[data-inv="il_d"] td.age').textContent()));
    await sw(o, "ub-all-inv", "mode", "all");
    s = await st(o, "ub-all-inv");
    check("All: every bill, stats Total invoiced / Still owed / Overdue / Bills", s.count === 4 && near(s.total, 4550.75) && near(s.owed, 4250.75) && near(s.overdue, 1000) && /Still owed/.test(await o.locator("#ub-all-inv .stats").innerText()), JSON.stringify(s));
    await sw(o, "ub-all-inv", "mode", "unpaid");
    // project dropdown (filters in place) and search
    check("project dropdown: shared select style", await o.evaluate(() => { const e = document.querySelector("#ub-all-inv select[data-ub-proj]"); return getComputedStyle(e).appearance === "none" && /rgba?\(14, 14, 16/.test(getComputedStyle(e).backgroundColor); }));
    await o.selectOption("#ub-all-inv select[data-ub-proj]", FOX); await sleep(400);
    s = await st(o, "ub-all-inv");
    check("…picking a project filters the list in place (stats follow)", s.project === FOX && s.count === 1 && near(s.total, 750.25) && await o.evaluate(() => window.__hubAPI.pid === "__company"), JSON.stringify(s));
    await o.selectOption("#ub-all-inv select[data-ub-proj]", ""); await sleep(300);
    await search(o, "ub-all-inv", "B-7");
    s = await st(o, "ub-all-inv");
    check("Search finds a bill by invoice #", s.count === 1 && (await o.locator('#ub-all-inv tr[data-inv="il_b"]').count()) === 1, JSON.stringify(s));
    await search(o, "ub-all-inv", "level 5 finish");
    check("…and by its note", (await st(o, "ub-all-inv")).count === 1);
    await search(o, "ub-all-inv", Q);
    await o.evaluate(() => scrollTo(0, 0));
    await o.screenshot({ path: SH + "invoices-allprojects-unpaid-by-project-1300.png", fullPage: true });
    // the search box keeps its text while project lists refresh
    await o.evaluate(() => window.__ubAll && window.__ubAll("invoices")); await sleep(400);
    check("…search text survives a refresh", (await o.inputValue("#ub-all-inv input.search")) === Q);
    // a tapped row opens that invoice in its project
    await o.locator('#ub-all-inv tr[data-inv="il_c"] td.first').click();
    const opened = await waitFor(() => o.evaluate(() => !!document.querySelector("#overlay:not([hidden])") && /Alpha Drywall/.test((document.getElementById("i-vendor") || {}).value || "")), 8000);
    check("tapping a row opens that invoice in its project's Invoices tab", !!opened && await o.evaluate((f) => window.__hubAPI.pid === f && window.__hubAPI.allData().view === "invoices", FOX));
    await o.keyboard.press("Escape"); await sleep(300);

    // ---------------- 2. inside a project ----------------
    await toProject(o, PROJ);
    check("Project Invoices tab: the same list for this project (no project dropdown)",
      await o.evaluate(() => { const h = document.getElementById("ub-inv"); return !!h && h.getClientRects().length > 0 && !h.querySelector("select[data-ub-proj]") && h.querySelectorAll(".stats .stat").length === 4 && !!h.querySelector("[data-ub-mode]") && !!h.querySelector("[data-ub-view]"); }));
    await search(o, "ub-inv", Q);
    s = await st(o, "ub-inv");
    check("…only this project's bills", s.count === 2 && near(s.total, 3500.5) && (await o.locator('#ub-inv tr[data-inv="il_c"]').count()) === 0, JSON.stringify(s));
    check("…the old table is folded under Full ledger", await o.locator("#inv-body").isHidden() && await o.locator("#ub-led-btn").isVisible());
    check("…+ Add invoice and Prepare next draw sit in the list's controls", await o.locator("#ub-inv .controls #btn-add-inv").isVisible() && (await o.locator("#ub-inv .controls #btn-prep-draw").count()) === 1);
    await o.locator("#btn-add-inv").click(); await sleep(400);
    await o.fill("#i-vendor", `${T} Delta Paint`); await o.locator("#i-vendor").dispatchEvent("change");
    await o.fill("#i-no", "D-9"); await o.fill("#i-date", today); await o.fill("#i-amt", "432.10");
    await o.locator("#i-save").click(); await sleep(1200);
    const newId = await waitFor(() => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/invoices' and data->>'vendor' = '${T} Delta Paint' limit 1`));
    await waitFor(() => o.locator(`#ub-inv tr[data-inv="${newId}"]`).count(), 6000);
    check("Add invoice still works and the new bill shows in the list", !!newId && (await o.locator(`#ub-inv tr[data-inv="${newId}"]`).count()) === 1 && near((await st(o, "ub-inv")).total, 3932.6), newId);
    await o.locator(`#ub-inv tr[data-inv="${newId}"] td.first`).click(); await sleep(500);
    check("tapping a row opens the invoice form", await o.locator("#overlay").isVisible() && (await o.inputValue("#i-vendor")) === `${T} Delta Paint`);
    await o.fill("#i-amt", "500"); await o.locator("#i-save").click(); await sleep(1200);
    const edited = await waitFor(() => { const r = H.row(`projects/${PROJ}/invoices/${newId}`); return r && r.amount === 500; });
    await sleep(500);
    check("Edit still works and the list follows", !!edited && near((await st(o, "ub-inv")).total, 4000.5), JSON.stringify(await st(o, "ub-inv")));
    await o.locator("#ub-led-btn").click(); await sleep(400);
    check("Full ledger: the old filters, CSV and table come back", await o.locator("#inv-body").isVisible() && await o.locator("#f-status").isVisible() && await o.locator("#btn-export-inv").isVisible() && (await o.locator(`#inv-body tr[data-open="${newId}"]`).count()) === 1);
    await o.locator("#ub-led-btn").click(); await sleep(300);
    check("…and fold away again", await o.locator("#inv-body").isHidden());
    await o.evaluate(() => { const s = document.getElementById("f-cat"); s.value = s.options[1] ? s.options[1].value : "x"; s.dispatchEvent(new Event("input", { bubbles: true })); }); await sleep(400);
    check("a category filter (budget line) opens the ledger by itself", await o.locator("#f-cat").isVisible() && await o.evaluate(() => document.getElementById("v-invoices").classList.contains("ub-led-on")));
    await o.evaluate(() => { const s = document.getElementById("f-cat"); s.value = ""; s.dispatchEvent(new Event("input", { bubbles: true })); window.__ubInvLedger(false); }); await sleep(300);

    // ---------------- 4. phone, 390 px ----------------
    const ph = await H.login(b, "owner", { viewport: PHONE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await toCompany(ph);
    await search(ph, "ub-all-inv", Q); await sw(ph, "ub-all-inv", "view", "proj");
    let ov = await overflow(ph);
    check("390 px All Projects, Unpaid by project: no sideways scrolling", ov <= 1 && (await st(ph, "ub-all-inv")).view === "proj", ov);
    check("…each bill on two lines (vendor + amount, then dates · invoice # · aging · status)", await twoLines(ph, "ub-all-inv"));
    check("…group bars keep their totals", (await ph.locator("#ub-all-inv .ghead .gt").count()) === 2 && await ph.locator("#ub-all-inv .ghead .gt").first().isVisible());
    check("…stats wrap 2 × 2", await ph.evaluate(() => { const r = [...document.querySelectorAll("#ub-all-inv .stats .stat")].map((x) => x.getBoundingClientRect()); return r.length === 4 && Math.abs(r[0].top - r[1].top) < 2 && r[2].top > r[0].top + 10 && Math.abs(r[0].left - r[2].left) < 2; }));
    await ph.evaluate(() => scrollTo(0, 0)); await ph.screenshot({ path: SH + "invoices-allprojects-unpaid-by-project-390.png", fullPage: true });
    await sw(ph, "ub-all-inv", "view", "sub");
    ov = await overflow(ph);
    check("390 px by subcontractor: no sideways scrolling, two lines per bill", ov <= 1 && await twoLines(ph, "ub-all-inv"), ov);
    await ph.evaluate(() => scrollTo(0, 0)); await ph.screenshot({ path: SH + "invoices-allprojects-unpaid-by-sub-390.png", fullPage: true });
    await toProject(ph, PROJ);
    await search(ph, "ub-inv", Q);
    ov = await overflow(ph);
    check("390 px project Invoices tab: no sideways scrolling, two lines per bill", ov <= 1 && await twoLines(ph, "ub-inv") && await ph.locator("#btn-add-inv").isVisible(), ov);
    await ph.evaluate(() => scrollTo(0, 0)); await ph.screenshot({ path: SH + "invoices-project-390.png", fullPage: true });

    // ---------------- 3. money hidden ----------------
    const f = await H.login(b, "field");
    await f.evaluate(() => localStorage.setItem("ubp-project", "__company"));
    await f.goto(BASE + "/hub#overview"); await f.reload(); await sleep(3000);
    const forced = await f.evaluate(() => { window.__ubAll("invoices"); return { txt: document.getElementById("v-all").innerText, list: !!document.getElementById("ub-all-inv") }; });
    check("field without the switch: All Projects → Invoices shows no list and no amounts", !forced.list && !/\$\s?\d/.test(forced.txt) && !/Rehearsal IL/.test(forced.txt), forced.txt.slice(0, 120));
    await f.evaluate((x) => localStorage.setItem("ubp-project", x), PROJ);
    await f.goto(BASE + "/hub#overview"); await f.reload(); await sleep(3000);
    const inProj = await f.evaluate(() => { try { window.__ubInvTab && window.__ubInvTab(); } catch (e) {} return new Promise((r) => setTimeout(() => r({ list: !!document.getElementById("ub-inv"), txt: document.body.innerText }), 600)); });
    check("…nor inside a project (even forced)", !inProj.list && !/Rehearsal IL/.test(inProj.txt));
  } finally { await b.close(); }
  done();
})().catch((e) => { console.log("FAIL crashed — " + (e && e.stack || e)); process.exit(1); });
