// Rehearsal: owner request 2026-12-09 ("That Pick a Project screen … needs to go away on every single page"; "This
// needs to be one page where I can just select the project … clear buttons for estimate and takeoff … create a new
// project in the estimate/takeoff"; "on the iPhone … it's hard to find the cost book"). MADE-UP data only. Checks:
//  1. All Projects: tapping every side-menu section opens it for ALL projects (#v-all), never a modal picker;
//     combined lists show rows from more than one project, each with its project chip; the project dropdown and a row
//     open that project on that section (a row at its item); 390 px: no sideways scrolling;
//  2. money: field staff without the money switch see no money sections and no amounts in any combined list;
//  3. /hub/estimate is one page: project dropdown (All Projects + every project), New project (creates the same Hub
//     project record as Add a Project and selects it), Cost Book button, two big switch buttons (Takeoff, Estimates &
//     Proposals), the proposals list from every project, add a proposal with a file, link one to a takeoff (the
//     takeoff shows it, the Hub's own form keeps the link), "Add a proposal for this takeoff", "Price a line from the
//     cost book"; field without the switch gets 403;
//  4. Cost Book in the phone menu (Money, right after Estimate / Takeoff), one tap away.
// Screenshots (390 px, deviceScaleFactor 1): ALLP_SHOTS=<dir> (default <work dir>/shots/).
require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, CO_ID, sql, lit, sleep } = H;
const { check, done } = H.suite("allprojects");
const SH = (process.env.ALLP_SHOTS || H.SH).replace(/\/?$/, "/");
const FOX = "150-fox-farm", PHONE = { width: 390, height: 844 };
const TAG = "Rehearsal AllP";
const put = (proj, coll, id, data) => { const path = `projects/${proj}/${coll}/${id}`;
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', ${lit(path)}, ${lit(`projects/${proj}/${coll}`)}, ${lit(id)}, ${lit(JSON.stringify(data))}::jsonb, private.hub_is_money(${lit(path)}), 0)
       on conflict (company_id, path) do update set data = excluded.data`); return path; };
const doc = (path) => { const t = sql(`select data from hub_docs where company_id = '${CO_ID}' and path = ${lit(path)}`); return t ? JSON.parse(t) : null; };
const money = (who, on) => sql(`update company_members set money = ${on} where user_id = (select id from auth.users where email = '${who}@rehearsal.test')`);
function clean() {
  sql(`delete from hub_docs where company_id = '${CO_ID}' and (path like 'projects/%/%/allp_%' or (parent = 'projects' and data->>'name' like '${TAG}%') or path like 'projects/rehearsal-allp-%')`);
  sql(`delete from takeoffs where company_id = '${CO_ID}' and name like '${TAG}%'`);
}
async function toCompany(p) {
  await p.evaluate(() => localStorage.setItem("ubp-project", "__company"));
  await p.goto(BASE + "/hub#overview"); await p.reload();   // a same-page hash change would not switch the project
  await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid === "__company", null, { timeout: 15000 }).catch(() => {});
  await sleep(2500);
}
const noModal = (p) => p.evaluate(() => !document.querySelector("#overlay:not([hidden])") && ![...document.querySelectorAll(".modal")].some((m) => m.getClientRects().length && /Pick a Project|Elige un proyecto/.test(m.textContent)));
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

(async () => {
  clean(); money("field", false); process.on("exit", () => { try { clean(); } catch (e) {} });
  const today = new Date().toISOString().slice(0, 10);
  // made-up records in TWO projects, so the combined lists have to mix them
  put(PROJ, "invoices", "allp_inv1", { vendor: `${TAG} Lumber`, invoiceNo: "AP-1", invoiceDate: today, amount: 1234.56, category: "" });
  put(FOX, "invoices", "allp_inv2", { vendor: `${TAG} Concrete`, invoiceNo: "AP-2", invoiceDate: today, amount: 987.65, category: "" });
  put(FOX, "changeOrders", "allp_co1", { number: "7", description: `${TAG} extra footing`, identified: today, status: "identified", amount: 4321 });
  put(PROJ, "changeOrders", "allp_co2", { number: "8", description: `${TAG} window swap`, identified: today, status: "submitted", amount: 2100 });
  put(FOX, "documents", "allp_doc1", { title: `${TAG} plan set`, type: "plans", date: today, status: "current", coAmount: 7777, attachments: [] });
  put(FOX, "punch", "allp_p1", { title: `${TAG} touch-up paint`, status: "todo", createdAt: today });
  put(PROJ, "estimates", "allp_est1", { vendor: `${TAG} Roofing`, type: "Proposal", date: today, amount: 15500, status: "open", attachments: [] });
  // signed change orders for Field › Changes in All Projects (0041 read, never a price)
  put(FOX, "changeOrders", "allp_co3", { number: "9", description: `${TAG} signed porch rail`, status: "approved", approvedOn: today, amount: 6543 });
  put(PROJ, "changeOrders", "allp_co4", { number: "10", description: `${TAG} signed attic hatch`, status: "approved", approvedOn: today, amount: 432 });
  put(FOX, "estimates", "allp_est2", { vendor: `${TAG} Drywall`, type: "Bid", date: today, amount: 8800, status: "open", attachments: [] });
  // inspections (0046): one failed with an open correction here, one scheduled in two days at Fox Farm
  const in2 = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  put(PROJ, "events", "allp_insp1", { type: "inspection", title: `${TAG} framing inspection`, date: today, status: "failed", stage: "failed", resultDate: today, corrections: [{ t: "Add hold-down", done: false }] });
  put(FOX, "events", "allp_insp2", { type: "inspection", title: `${TAG} footing inspection`, date: in2, status: "scheduled", stage: "scheduled", agency: "Example County" });
  const b = await H.chromium.launch();
  try {
    // ---------------- 1. All Projects, every section, no picker ----------------
    const o = await H.login(b, "owner");
    o.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); }); o.on("pageerror", (e) => console.log("PAGEERR", e.message));
    await toCompany(o);
    check("All Projects opens (Company View)", await o.evaluate(() => window.__hubAPI.pid === "__company"));
    check("the old Pick a Project function is gone from the page", await o.evaluate(() => typeof window.pickProjectFor === "undefined" && !document.documentElement.outerHTML.includes("pickProjectFor")));
    const tabs = await o.evaluate(() => [...document.querySelectorAll("nav.side .side-btn[data-tab]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.tab));
    const links = ["estimates", "costbook", "estimator"];   // these open their own pages
    for (const t of tabs.filter((x) => x !== "overview" && x !== "calendar" && !links.includes(x))) {
      await o.locator(`nav.side .side-btn[data-tab="${t}"]`).click(); await sleep(700);
      // (Invoices: the Unpaid Bills layout, its own title and project dropdown)
      const st = await o.evaluate(() => ({ all: !document.getElementById("v-all").hidden, co: !document.getElementById("v-company").hidden, h: (document.querySelector("#v-all #ub-all-inv h1, #v-all h2") || {}).textContent || "", sel: !!document.querySelector("#v-all #ub-all-proj, #v-all select[data-ub-proj]") }));
      check(`All Projects → ${t}: a page for all projects (no picker modal)`, (await noModal(o)) && st.all && !st.co && st.h && st.sel, JSON.stringify(st));
    }
    await o.locator('nav.side .side-btn[data-tab="estimates"]').click();
    await o.waitForURL(/\/hub\/estimate/, { timeout: 10000 }).catch(() => {});
    check("All Projects → Estimate / Takeoff: straight to the one Estimate / Takeoff page", /\/hub\/estimate\?/.test(o.url()), o.url());
    await toCompany(o);
    await o.locator('nav.side .side-btn[data-tab="invoices"]').click(); await sleep(1200);
    // Invoices is the Unpaid Bills layout since 2026-12-09 (src/hub/invoicelist.ts; its own suite: invoice-list.cjs)
    await o.locator('#ub-all-inv [data-ub-mode] a[data-v="all"]').click(); await sleep(300);
    const invRows = await o.evaluate(() => [...document.querySelectorAll("#ub-all-inv tr[data-inv]")].map((r) => ({ p: r.getAttribute("data-inv-p"), t: r.textContent })));
    const invTxt = await o.locator("#ub-all-inv").innerText();
    check("Invoices: the combined list has rows from more than one project", new Set(invRows.map((r) => r.p)).size >= 2 && /Rehearsal AllP Lumber/.test(invTxt) && /Rehearsal AllP Concrete/.test(invTxt), JSON.stringify(invRows.map((r) => r.p)));
    await o.locator('#ub-all-inv [data-ub-view] a[data-v="sub"]').click(); await sleep(300);
    const conc = await o.evaluate(() => { const r = [...document.querySelectorAll("#ub-all-inv tr[data-inv]")].find((x) => /Fox Farm/.test(x.textContent) && /987\.65/.test(x.textContent)); return r ? r.textContent : ""; });
    check("…each row carries its project's name and the amount", /150 Fox Farm/.test(conc) && /\$987\.65/.test(conc), conc);
    const opts = await o.locator("#ub-all-inv select[data-ub-proj] option").evaluateAll((xs) => xs.map((x) => x.value));
    check("Invoices project dropdown: All projects + each project with invoices", opts[0] === "" && opts.includes(PROJ) && opts.includes(FOX), JSON.stringify(opts));
    await o.locator('nav.side .side-btn[data-tab="changes"]').click(); await sleep(1200);
    const copts = await o.locator("#ub-all-proj option").evaluateAll((xs) => xs.map((x) => x.value));
    check("project dropdown: All Projects + each project", copts[0] === "" && copts.includes(PROJ) && copts.includes(FOX), JSON.stringify(copts));
    await o.selectOption("#ub-all-proj", FOX); await sleep(1500);
    check("picking a project in the dropdown opens it on the same section", await o.evaluate((f) => window.__hubAPI.pid === f && !document.getElementById("v-changes").hidden, FOX));
    await toCompany(o);
    await o.locator('nav.side .side-btn[data-tab="changes"]').click(); await sleep(1200);
    const coRows = await o.evaluate(() => [...document.querySelectorAll("#v-all .ub-all-row")].map((r) => r.getAttribute("data-all-p") + ":" + r.textContent));
    check("Change Orders: rows from more than one project", new Set(coRows.map((x) => x.split(":")[0])).size >= 2, JSON.stringify(coRows));
    await o.locator("#v-all .ub-all-row", { hasText: "extra footing" }).click();
    const opened = await H.waitFor(() => o.evaluate(() => !!document.querySelector("#overlay:not([hidden])") && [...document.querySelectorAll("#overlay input, #overlay textarea")].some((i) => /extra footing/.test(i.value))), 8000);
    check("tapping a row opens that project on that section, at that item", !!opened && await o.evaluate((f) => window.__hubAPI.pid === f, FOX));
    await o.keyboard.press("Escape"); await sleep(300);
    // Inspections (0046): one list across jobs with its own filters; a row opens that inspection
    await toCompany(o);
    await o.locator('nav.side .side-btn[data-tab="inspections"]').click(); await sleep(1200);
    const inRows = await o.evaluate(() => [...document.querySelectorAll("#v-all .ub-all-row[data-insp-row]")].map((r) => r.getAttribute("data-all-p") + ":" + r.textContent));
    check("Inspections: one list with rows from more than one project, each with its job", inRows.some((x) => x.startsWith("103-granite-ridge:") && /framing inspection/.test(x)) && inRows.some((x) => x.startsWith(FOX + ":") && /footing inspection/.test(x) && /Fox Farm/.test(x)), JSON.stringify(inRows).slice(0, 300));
    const fRows = async (f) => { await o.locator(`#v-all [data-insp-f="${f}"]`).click(); await sleep(400); return o.evaluate(() => [...document.querySelectorAll("#v-all .ub-all-row[data-insp-row]")].map((r) => r.textContent).join(" | ")); };
    const fFail = await fRows("failed"), fWeek = await fRows("week");
    check("…filter Failed with open corrections: the failed one only", /framing inspection/.test(fFail) && !/footing inspection/.test(fFail), fFail.slice(0, 200));
    check("…filter This week: the scheduled one only", /footing inspection/.test(fWeek) && !/framing inspection/.test(fWeek), fWeek.slice(0, 200));
    await o.locator("#v-all .ub-all-row", { hasText: "footing inspection" }).click();
    const inOpen = await H.waitFor(() => o.evaluate(() => { const h = document.querySelector("#ub-in-sheet h2"); return h ? h.textContent : ""; }), 8000);
    check("…tapping a row opens that job's Inspections tab at that inspection", /footing inspection/.test(inOpen || "") && await o.evaluate((f) => window.__hubAPI.pid === f && !document.getElementById("v-inspections").hidden, FOX), inOpen);
    await o.keyboard.press("Escape"); await sleep(400);
    // ---- 390 px (iPhone): readable rows, no sideways scrolling; screenshots
    const ph = await H.login(b, "owner", { viewport: PHONE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await toCompany(ph);
    for (const [t, name] of [["invoices", "allprojects-invoices-390"], ["changes", "allprojects-change-orders-390"]]) {
      await ph.evaluate((x) => document.querySelector(`nav.side .side-btn[data-tab="${x}"]`).click(), t); await sleep(1500);
      const st = await ph.evaluate(() => ({ all: !document.getElementById("v-all").hidden, rows: document.querySelectorAll("#v-all .ub-all-row, #ub-all-inv tr[data-inv]").length }));
      const ov = await overflow(ph);
      check(`phone (390 px) All Projects → ${t}: list shows, no sideways scrolling`, st.all && st.rows >= 2 && ov <= 1 && await noModal(ph), JSON.stringify({ ...st, ov }));
      await ph.evaluate(() => scrollTo(0, 0)); await ph.screenshot({ path: SH + name + ".png" });
    }
    // ---- Cost Book in the phone menu
    await ph.locator(".ub-more").click(); await sleep(600);
    const order = await ph.evaluate(() => [...document.querySelectorAll("nav.side.ub-open .side-btn")].filter((x) => x.getClientRects().length).map((x) => x.dataset.tab));
    // navigation redesign (owner 2026-12-09): Cost Book lives in the Company group, after the money tabs
    check("phone menu: Cost Book is in the Company group, after the money tabs", order.includes("costbook") && order.indexOf("costbook") > order.indexOf("draws"), order.join(","));
    await ph.evaluate(() => document.querySelector(`nav.side.ub-open .side-btn[data-tab="costbook"]`).scrollIntoView({ block: "center" })); await sleep(300);
    await ph.screenshot({ path: SH + "phone-menu-costbook-390.png" });
    await ph.locator('nav.side .side-btn[data-tab="costbook"]').click();
    await ph.waitForURL(/\/hub\/costbook/, { timeout: 10000 }).catch(() => {});
    check("…one tap opens the Cost Book", /\/hub\/costbook/.test(ph.url()), ph.url());

    // ---------------- 2. money hidden ----------------
    const f = await H.login(b, "field");
    await toCompany(f);
    const fTabs = await f.evaluate(() => [...document.querySelectorAll("nav.side .side-btn[data-tab]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.tab));
    check("field without the switch: no money sections in the menu", !fTabs.some((t) => ["invoices", "estimates", "changes", "draws", "budget", "jobcost"].includes(t)), fTabs.join(","));
    // the Cost Book is for all staff once 0036 runs (owner 2026-12-09): the button shows exactly when the database lets
    // them read a cost book (scripts/rehearsal/costbook.cjs checks both sides)
    const bookReadable = sql(`select count(*) from pg_policies where policyname = 'cost_items_staff_read'`) === "1" && Number(sql(`select count(*) from cost_items where company_id = '${CO_ID}'`)) > 0;
    check(`field without the switch: Cost Book in the menu ${bookReadable ? "(the book is readable)" : "absent (no readable book)"}`, fTabs.includes("costbook") === bookReadable, fTabs.join(","));
    let leaked = [];
    for (const t of fTabs.filter((x) => x !== "overview" && x !== "calendar" && x !== "costbook")) {   // Cost Book opens its own page
      await f.locator(`nav.side .side-btn[data-tab="${t}"]`).click(); await sleep(900);
      const txt = await f.locator("#v-all").innerText().catch(() => "");
      if (/\$\s?\d/.test(txt) || !(await noModal(f))) leaked.push(t);
    }
    const docTxt = await (async () => { await f.locator('nav.side .side-btn[data-tab="documents"]').click(); await sleep(900); return f.locator("#v-all").innerText(); })();
    check("field: combined lists show records (documents from Fox Farm) but no amounts anywhere", leaked.length === 0 && /Rehearsal AllP plan set/.test(docTxt) && !/7,?777/.test(docTxt), leaked.join(","));
    const forced = await f.evaluate(() => { window.__ubAll("invoices"); return document.getElementById("v-all").innerText; });
    check("field: even a forced money section shows no amounts", !/\$\s?\d/.test(forced) && !/Rehearsal AllP Lumber/.test(forced), forced.slice(0, 120));
    // Project facts (0047): one-line project rows (facts line or the street, ≤ 70, no fee % for field)
    const oneLines = async (p) => { const out = []; for (const t of ["budget", "jobcost", "dailylog", "selections", "plans"]) { await p.evaluate((x) => { try { window.__ubAll(x); } catch (e) {} }, t); await sleep(500); out.push(...await p.locator("#v-all [data-ub-line]").evaluateAll((els) => els.map((e) => e.textContent || ""))); } return out; };
    const fl = await oneLines(f);
    check("field: project rows are one short line (≤ 70), never the old paragraph or the fee %", fl.length >= 2 && fl.every((t) => t.length <= 70) && fl.some((t) => /Owner: Robin Example/.test(t)) && !fl.some((t) => /Pat Example|%/.test(t)), fl.slice(0, 6).join(" / "));
    await toCompany(o); const ol = await oneLines(o);
    check("office: the same rows add the fee % (from Project facts)", ol.some((t) => /T&M \+ 18%/.test(t)) && ol.every((t) => t.length <= 70), ol.slice(0, 6).join(" / "));
    // Field › Changes in All Projects: one combined list of signed change orders, no prices
    await toCompany(f);
    const cofBtn = await H.waitFor(() => f.locator(`nav.side .side-btn[data-tab="cofield"]`).isVisible().catch(() => false), 8000);
    check("field: Changes is in the menu in All Projects too", !!cofBtn);
    if (cofBtn) await f.locator(`nav.side .side-btn[data-tab="cofield"]`).click(); else await f.evaluate(() => window.__ubAll("cofield"));
    const cofTxt = await H.waitFor(async () => { const t = await f.locator("#v-all").innerText(); return /signed porch rail/.test(t) && /signed attic hatch/.test(t) ? t : ""; }, 10000);
    const cofOff = /aren't switched on/.test(await f.locator("#v-all").innerText());
    check(`field: Changes in All Projects lists signed change orders from every project, no prices${cofOff ? " (0041 not run: says so)" : ""}`, cofOff || (!!cofTxt && !/\$|6,?543|432\b/.test(cofTxt) && !/extra footing|window swap/.test(cofTxt)), String(cofTxt || "").slice(0, 200));
    const fe = await f.request.get(BASE + "/hub/estimate");
    check("field without the switch: /hub/estimate refused (403)", fe.status() === 403, fe.status());

    // ---------------- 3. /hub/estimate: one page ----------------
    let r = await o.evaluate(async (p) => { const x = await fetch("/api/estimator", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "takeoff_create", project: p, name: "Rehearsal AllP takeoff" }) }); return { s: x.status, j: await x.json() }; }, PROJ);
    const TK = r.j && r.j.id;
    check("a takeoff to link to", r.s === 200 && !!TK, JSON.stringify(r));
    await o.goto(BASE + "/hub/estimate?view=takeoff"); await sleep(800);
    check("one page: project dropdown, New project, Cost Book, and both big switch buttons",
      (await o.locator("#pf").count()) === 1 && (await o.locator("#np-btn").isVisible()) && (await o.locator('#cb-btn[href="/hub/costbook"]').isVisible())
      && (await o.locator("#sw-takeoff").isVisible()) && (await o.locator("#sw-proposals").isVisible()));
    const pfo = await o.locator("#pf option").evaluateAll((xs) => xs.map((x) => x.value));
    check("project dropdown: All Projects + every project", pfo[0] === "" && pfo.includes(PROJ) && pfo.includes(FOX), JSON.stringify(pfo));
    check("Takeoff is on: the takeoffs list shows", (await o.locator("#sw-takeoff").getAttribute("aria-selected")) === "true" && (await o.locator("#p-takeoff").isVisible()) && (await o.locator(".est-item", { hasText: "Rehearsal AllP takeoff" }).count()) === 1);
    await o.locator("#sw-proposals").click(); await sleep(300);
    const prTxt = await o.locator("#p-proposals").innerText();
    check("Estimates & Proposals: the proposals of every project, on this page", (await o.locator("#p-takeoff").isHidden()) && /Rehearsal AllP Roofing/.test(prTxt) && /Rehearsal AllP Drywall/.test(prTxt) && /150 Fox Farm/.test(prTxt));
    await o.selectOption("#pf", FOX); await sleep(300);
    const vis = await o.locator(".pr-item:not([hidden])").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-project")));
    // owner 2026-12-16 (screenshot "Line: {line}"): no word is left unfilled on a proposal card
    const prText = await o.locator("#p-proposals").innerText().catch(() => "");
    check("proposal cards show no unfilled {word}", !/\{[a-zA-Z]+\}/.test(prText), (prText.match(/.{0,40}\{[a-zA-Z]+\}.{0,20}/) || [""])[0]);
    check("the dropdown filters the proposals to that project", vis.length >= 1 && vis.every((x) => x === FOX) && /view=proposals/.test(o.url()) && /project=150-fox-farm/.test(o.url()), JSON.stringify(vis));
    await o.selectOption("#pf", ""); await sleep(200);
    // link a proposal to a takeoff
    await o.locator(`[data-pr-edit="allp_est1"]`).click(); await sleep(300);
    const tkOpts = await o.locator('#prf select[name="takeoffId"] option').evaluateAll((xs) => xs.map((x) => x.value));
    check("edit: the takeoff list offers only that project's takeoffs (and Not linked)", tkOpts[0] === "" && tkOpts.includes(TK), JSON.stringify(tkOpts));
    await o.selectOption('#prf select[name="takeoffId"]', TK);
    await o.locator("#pr-save").click(); await o.waitForLoadState("load"); await sleep(1200);
    const linked = doc(`projects/${PROJ}/estimates/allp_est1`);
    check("linking saves takeoffId on the Hub's own proposal record (other fields kept)", linked && linked.takeoffId === TK && linked.vendor === `${TAG} Roofing` && linked.amount === 15500, JSON.stringify(linked));
    check("the takeoff row shows its linked proposal", /1 proposal linked/.test(await o.locator(".est-item", { hasText: "Rehearsal AllP takeoff" }).innerText().catch(() => "")) || (await o.locator("#sw-takeoff").click().then(() => o.locator(".est-item", { hasText: "Rehearsal AllP takeoff" }).innerText())).includes("1 proposals linked"));
    await o.goto(BASE + "/hub/estimate?id=" + TK); await sleep(600);
    check("the takeoff page lists its linked proposals", /Rehearsal AllP Roofing/.test(await o.locator("#linked").evaluate((h) => h.parentElement.innerText)));
    check("takeoff page: a clear 'Price a line from the cost book' button opens the cost-book search", await o.locator("#pricecb").isVisible() && await (async () => { await o.locator("#pricecb").click(); await sleep(300); return o.evaluate(() => document.getElementById("ed").open && document.activeElement && document.activeElement.id === "cbq"); })());
    await o.keyboard.press("Escape"); await sleep(200);
    // the Hub's own proposal form keeps the link when it saves
    await o.evaluate((p) => localStorage.setItem("ubp-project", p), PROJ);
    await H.openTab(o, "estimates");
    await o.locator('[data-open-est="allp_est1"]').click(); await sleep(500);
    await o.locator("#e-notes").fill("edited in the Hub"); await o.locator("#e-save").click(); await sleep(1800);
    const kept = doc(`projects/${PROJ}/estimates/allp_est1`);
    check("the Hub's own Estimates & Proposals form keeps the takeoff link", kept && kept.takeoffId === TK && kept.notes === "edited in the Hub", JSON.stringify(kept));
    // add a proposal for the takeoff, with a file
    await o.goto(BASE + `/hub/estimate?view=proposals&takeoff=${TK}&add=1`); await sleep(800);
    check("'Add a proposal for this takeoff' opens the form with the project and takeoff filled in",
      await o.evaluate(() => document.getElementById("prd").open) && (await o.locator('#prf select[name="project"]').inputValue()) === PROJ && (await o.locator('#prf select[name="takeoffId"]').inputValue()) === TK);
    await o.fill('#prf input[name="vendor"]', `${TAG} Electric`); await o.fill('#prf input[name="amount"]', "4,250.50");
    await o.locator('#prf input[name="file"]').setInputFiles(H.screenshotFile("allp-proposal.png"));
    await H.waitFor(async () => /allp-proposal/.test(await o.locator("#pr-files").textContent()), 15000);
    await o.locator("#pr-save").click(); await o.waitForLoadState("load"); await sleep(1200);
    const added = JSON.parse(sql(`select coalesce(json_agg(data), '[]') from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/estimates' and data->>'vendor' = '${TAG} Electric'`));
    check("new proposal saved through the Hub write path: amount, takeoff link, file", added.length === 1 && added[0].amount === 4250.5 && added[0].takeoffId === TK && (added[0].attachments || []).length === 1 && /^[0-9a-f]{32}$/.test(added[0].attachments[0].id), JSON.stringify(added));
    if (added[0]) sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/estimates' and data->>'vendor' = '${TAG} Electric'`);
    check("a proposal without project/vendor/amount is refused on the page", await (async () => { await o.locator("#pr-add").click(); await sleep(200); await o.locator("#pr-save").click(); await sleep(200); return o.locator("#pr-err").isVisible(); })());
    await o.keyboard.press("Escape");
    // New project
    await o.locator("#np-btn").click(); await sleep(200);
    await o.fill('#npf input[name="name"]', `${TAG} 9 Bid Lane`);
    await o.selectOption('#npf select[name="type"]', "Residential new build");
    await o.locator("#np-save").click();
    await o.waitForURL(/project=/, { timeout: 10000 }).catch(() => {}); await sleep(800);
    const pid = new URL(o.url()).searchParams.get("project");
    const np = pid ? doc("projects/" + pid) : null;
    check("New project: a real Hub project, same record as Add a Project", np && np.name === `${TAG} 9 Bid Lane` && np.address === np.name && np.type === "Residential new build" && Array.isArray(np.categories) && np.categories.length === 20 && np.loanAmount === 0, JSON.stringify(np).slice(0, 200));
    check("…and it is selected on the page (dropdown and the new takeoff form)", (await o.locator("#pf").inputValue()) === pid && (await o.locator('#new select[name="project"]').inputValue()) === pid, pid);
    // phone screenshots of both switch states
    const pe = await H.login(b, "owner", { viewport: PHONE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await pe.goto(BASE + "/hub/estimate?view=takeoff"); await sleep(800);
    check("phone (390 px) /hub/estimate Takeoff: no sideways scrolling", (await overflow(pe)) <= 1, await overflow(pe));
    const spill = await pe.evaluate(() => { const f = document.getElementById("new").getBoundingClientRect(); return [...document.querySelectorAll("#new input, #new select")].filter((x) => x.getClientRects().length && x.getBoundingClientRect().right > f.right + 1).length; });
    check("…the new-estimate form fields fit inside their box", spill === 0, String(spill));
    await pe.screenshot({ path: SH + "estimate-takeoff-390.png" });
    await pe.locator("#sw-proposals").click(); await sleep(300);
    check("phone (390 px) /hub/estimate Estimates & Proposals: no sideways scrolling", (await overflow(pe)) <= 1, await overflow(pe));
    await pe.screenshot({ path: SH + "estimate-proposals-390.png" });
    check("no page errors (owner)", !o.errs.length && !ph.errs.length && !pe.errs.length && !f.errs.length, [...o.errs, ...ph.errs, ...pe.errs, ...f.errs].join(" | "));
  } finally {
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
