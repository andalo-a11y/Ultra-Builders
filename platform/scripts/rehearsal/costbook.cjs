// The Cost Book page (/hub/costbook, src/hub/costbook.ts: the Master Cost Book artifact's layout in the app) on a
// MADE-UP book of production size (fake-costbook-big.mjs: 16,000 lines, 9,000 items, 160 vendors). Checks:
//  1. the import through the sync key (the same script the live import uses), and a second run adds nothing;
//  2. who sees it: owner and office the whole book (all tabs); field staff WITHOUT the money switch the book once 0036
//     runs (owner 2026-12-09: "everyone should be able to see the cost book") but no Labor, Sources & Tax or Defaults,
//     and before 0036 nothing (no menu button, 403); a sub guest, another company and signed-out people nothing;
//  3. it loads fast on the full book (the old page ran past the database's 8 s limit and showed "No items match");
//  4. it works like the artifact: tabs, search, divisions, filters, sorting, pages, an item's price history;
//  5. iPhone (390 px): no sideways scroll, two-line rows, 44 px taps; iPad and computer layouts; Spanish.
// Screenshots go to $REHEARSAL_DIR/shots/costbook-*.png.
const { chromium, BASE, CO_ID, SH, sql, sleep, suite, login, token } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const path = require("path");
const { check, done } = suite("costbook");
const ROOT = path.join(__dirname, "..", "..");
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const run = (script, ...a) => { try { return { ok: true, out: execFileSync("node", [script, ...a], { cwd: ROOT, env, stdio: "pipe", maxBuffer: 64 << 20 }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const API = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const rest = async (tok, q) => { const r = await fetch(`${API}/rest/v1/${q}`, { headers: { apikey: ANON, authorization: `Bearer ${tok}` } }); const j = await r.json().catch(() => null); return { status: r.status, rows: Array.isArray(j) ? j : null }; };
const money = (who, on) => sql(`update company_members set money = ${on} where user_id = (select id from auth.users where email = '${who}@rehearsal.test')`);
const lang = (who, l) => sql(`update profiles set lang = ${l ? `'${l}'` : "null"} where id = (select id from auth.users where email = '${who}@rehearsal.test') returning coalesce(lang, '')`);
// 0036 on / off in this rehearsal database (to check the page before and after the owner runs it)
const POL = ["cost_items", "cost_observations", "cost_unit_aliases"];
const staffRead = (on) => sql(POL.map((t) => `drop policy if exists ${t}_money_read on public.${t}; drop policy if exists ${t}_staff_read on public.${t};
  create policy ${t}_${on ? "staff" : "money"}_read on public.${t} for select to authenticated using (private.${on ? "is_staff" : "can_money"}(company_id));`).join("\n"));
const BIG = path.join(process.env.REHEARSAL_DIR || "/tmp", "fake-costbook-big.html");
const visible = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).length, sel);
const tabsOf = (p) => p.evaluate(() => [...document.querySelectorAll("nav.cb-tabs a")].map((a) => a.dataset.tab || a.dataset.page));
const ready = (p) => p.waitForFunction(() => document.body.dataset.cbTab && document.querySelector("#cb-panel tbody tr"), null, { timeout: 20000 }).catch(() => {});

(async () => {
  // ---- 0. clean start (this company only), 0036 applied, field without the switch
  for (const t of ["takeoffs", "cost_observations", "cost_items", "cost_unit_aliases", "estimator_settings"]) sql(`delete from ${t} where company_id = '${CO_ID}'`);
  staffRead(true); money("field", false);
  const tClear = Date.now();   // the site keeps a computed book a minute (src/lib/estimator/book.ts): the first open below must be a cold one
  const fieldLang = sql(`select coalesce(lang, '') from profiles where id = (select id from auth.users where email = 'field@rehearsal.test')`);

  // ---- 1. import (made-up, production size)
  execFileSync("node", ["scripts/rehearsal/fake-costbook-big.mjs", BIG], { cwd: ROOT, stdio: "pipe" });
  let t0 = Date.now(), r = run("scripts/costbook-import.mjs", BIG);
  check("import: the big made-up book goes in through the sync key (COSTBOOK IMPORT OK)", r.ok && /COSTBOOK IMPORT OK/.test(r.out), r.out.slice(-400));
  console.log(`  (import took ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const nItems = Number(sql(`select count(*) from cost_items where company_id = '${CO_ID}'`)), nObs = Number(sql(`select count(*) from cost_observations where company_id = '${CO_ID}'`));
  check("import: thousands of items and prices stored", nItems > 8000 && nObs > 15000, `${nItems} items, ${nObs} prices`);
  const unk = Number(sql(`select count(*) from cost_observations where company_id = '${CO_ID}' and unit = 'UNK'`));
  check("import: lines without a real unit wait for review (pending), never accepted", sql(`select count(*) from cost_observations where company_id = '${CO_ID}' and unit in ('UNK','PCT') and status = 'accepted'`) === "0", unk);
  r = run("scripts/costbook-import.mjs", BIG);
  check("import: running it again adds nothing", r.ok && /0 new items, 0 new prices/.test(r.out) && Number(sql(`select count(*) from cost_observations where company_id = '${CO_ID}'`)) === nObs, r.out.slice(-200));
  const someItem = sql(`select i.id || '|' || i.name from cost_items i join cost_observations o on o.item_id = i.id and o.status = 'accepted' where i.company_id = '${CO_ID}' and i.unit <> 'UNK' group by i.id, i.name having count(*) >= 3 order by i.name limit 1`).split("|");

  const b = await chromium.launch();
  try {
    // ---- 2/3. owner: the whole book, fast
    await sleep(Math.max(0, 61000 - (Date.now() - tClear)));
    const o = await login(b, "owner");
    o.on("dialog", (d) => { check("no script ran from the book's text", false, d.message()); d.dismiss().catch(() => {}); });
    t0 = Date.now();
    let res = await o.request.get(BASE + "/hub/costbook"); let html = await res.text();
    const cold = Date.now() - t0;
    check("owner: the cost book opens on the full book (not 'No items match')", res.status() === 200 && html.includes('id="cb-data"') && !html.includes('class="panel cb-empty"'), res.status());
    check("owner: first open under 8 s (the database limit the old page ran into)", cold < 8000, cold + " ms");
    t0 = Date.now(); res = await o.request.get(BASE + "/hub/costbook"); await res.text();
    check("owner: next open (cached a minute) under 1.5 s", Date.now() - t0 < 1500, (Date.now() - t0) + " ms");
    check("cost book page: no-store", /no-store/.test(res.headers()["cache-control"] || ""));
    // speed step 1: one page of rows in the page, the rest from /hub/costbook/rows (the whole book was ~4.9 MB)
    check("speed: the page no longer carries the whole book (under 400 KB)", html.length < 400000, html.length + " bytes");
    let rw = await o.request.get(BASE + "/hub/costbook/rows?tab=items&page=3&q=" + encodeURIComponent(someItem[1]));
    let rj = await rw.json().catch(() => ({}));
    check("rows: a page of Line Items for the search, private and no-store", rw.status() === 200 && /no-store/.test(rw.headers()["cache-control"] || "") && rj.tab === "items" && rj.total >= 3 && rj.rows.every((l) => l.i && l.dt) && rj.page === Math.min(3, rj.pages - 1), rw.status() + " " + JSON.stringify(rj).slice(0, 200));
    rj = await (await o.request.get(BASE + "/hub/costbook/rows?tab=rates&page=1")).json();
    check("rows: page 2 of Unit Rates is 60 rows with the division counts", rj.page === 1 && rj.rows.length === 60 && rj.all > 8000 && Object.keys(rj.divs).length > 3, `${rj.page} ${rj.rows && rj.rows.length} ${rj.all}`);
    await o.setViewportSize({ width: 1440, height: 900 });
    await o.goto(BASE + "/hub/costbook"); await ready(o);
    check("owner: all tabs (Unit Rates, Labor, Line Items, Vendors, Sources & Tax, Review, Defaults)", JSON.stringify(await tabsOf(o)) === JSON.stringify(["rates", "labor", "items", "vendors", "sources", "review", "settings"]), (await tabsOf(o)).join(","));
    const strip = await o.locator("#cb-strip > div").count();
    check("owner: the six-number strip", strip === 6, strip);
    const rows60 = await o.locator("#cb-panel tbody tr").count();
    check("unit rates: 60 rows a page", rows60 === 60, rows60);
    check("unit rates: price range bar and trend line drawn", (await o.locator("#cb-panel .rng").count()) > 0 && (await o.locator("#cb-panel .spk, #cb-panel svg").count()) > 0);
    await o.fill("#cbq", someItem[1]); await sleep(500);
    const hit = await o.locator("#cb-panel tbody tr").count();
    check("search finds one item by its name", hit >= 1 && hit <= 3 && (await o.locator("#cb-panel tbody").innerText()).includes(someItem[1]), hit);
    await o.fill("#cbq", ""); await sleep(300);
    const railN = await o.locator("#cb-rail button").count();
    check("division rail lists the CSI divisions", railN > 3, railN);
    check("computer: the rail, not the phone division menu", (await visible(o, "#cb-div")) === 0 && (await visible(o, "#cb-rail button")) > 3);
    await o.locator("#cb-rail button").nth(2).click(); await sleep(300);
    check("a division narrows the list", (await o.locator("#cb-panel tbody tr").count()) > 0 && (await o.locator("#cb-rail button[aria-pressed=true], #cb-rail button.on").count()) >= 1);
    await o.locator("#cb-rail button").first().click(); await sleep(300);
    const firstBefore = await o.locator("#cb-panel tbody tr").first().innerText();
    await o.locator('#cb-panel th[data-sort]').nth(1).click(); await sleep(300);
    check("clicking a column header sorts", (await o.locator("#cb-panel tbody tr").first().innerText()) !== firstBefore || (await o.locator('#cb-panel th[aria-sort]').count()) > 0);
    await o.screenshot({ path: SH + "costbook-desktop-rates.png" });
    for (const t of ["items", "vendors", "labor", "sources"]) {
      await o.locator(`nav.cb-tabs a[data-tab="${t}"]`).click(); await sleep(500);
      const n = await o.locator("#cb-panel tbody tr").count();
      check(`tab ${t}: opens with rows`, (await o.evaluate(() => document.body.dataset.cbTab)) === t && n > 0 && o.url().endsWith("#" + t), `${n} rows, ${o.url()}`);
      if (t === "items" || t === "vendors") await o.screenshot({ path: SH + `costbook-desktop-${t}.png` });
    }
    await o.locator('nav.cb-tabs a[data-tab="rates"]').click(); await sleep(400);
    const sel = await o.locator("#fw").count();
    if (sel) { await o.selectOption("#fw", "up"); await sleep(400); check("filter: only prices that went up", (await o.locator("#cb-panel tbody tr").count()) > 0); await o.selectOption("#fw", "all"); }
    else check("filter: show all / up / down / duplicates / check unit", false, "no #fw");
    await o.goto(BASE + "/hub/costbook?item=" + someItem[0]);
    html = await o.content();
    check("item page: price history with a chart", html.includes(someItem[1].replace(/&/g, "&amp;")) && (await o.locator("svg").count()) > 0 && (await o.locator("table tbody tr").count()) >= 3);
    await o.screenshot({ path: SH + "costbook-desktop-item.png" });
    check("owner: no page errors", o.errs.length === 0, o.errs.join(" | "));

    // office: same book, may decide
    const off = await login(b, "office");
    res = await off.request.get(BASE + "/hub/costbook"); html = await res.text();
    check("office: the cost book opens with Defaults", res.status() === 200 && html.includes('data-page="settings"'), res.status());

    // ---- field WITHOUT the money switch, after 0036
    const f = await login(b, "field");
    f.on("dialog", (d) => d.dismiss().catch(() => {}));
    res = await f.request.get(BASE + "/hub/costbook"); html = await res.text();
    check("field without the switch (0036): the cost book opens", res.status() === 200 && html.includes('id="cb-data"'), res.status());
    check("field without the switch: no labor rates, tax or source tables in the page", !/"labor":\[\{/.test(html) && !/"sources":\[\{/.test(html) && !html.includes('data-page="settings"'));
    for (const u of ["/hub/costbook?tab=settings"]) { const x = await f.request.get(BASE + u); check(`field without the switch: ${u} refused`, x.status() === 403, x.status()); }
    const fx = await f.request.get(BASE + "/hub/costbook?item=" + someItem[0]);
    check("field without the switch: an item's price history opens, no 'add a price' form", fx.status() === 200 && !(await fx.text()).includes('id="addprice"'), fx.status());
    const fr = await f.request.get(BASE + "/hub/costbook?tab=review"), frh = await fr.text();
    check("field without the switch: review list read-only (no Accept)", fr.status() === 200 && !/<button[^>]*data-accept/.test(frh), fr.status());
    await f.goto(BASE + "/hub/costbook#labor"); await ready(f);
    check("field without the switch: tabs are Unit Rates, Line Items, Vendors, Review only (a #labor link falls back)", JSON.stringify(await tabsOf(f)) === JSON.stringify(["rates", "items", "vendors", "review"]) && (await f.evaluate(() => document.body.dataset.cbTab)) === "rates", (await tabsOf(f)).join(","));
    check("field without the switch: four numbers in the strip (no labor / PDFs)", (await f.locator("#cb-strip > div").count()) === 4);
    const ftok = await token("field");
    for (const tb of ["takeoffs", "estimator_settings"]) { const q = await rest(ftok, `${tb}?select=*&limit=3`); check(`field without the switch: database API still returns no ${tb}`, q.rows && q.rows.length === 0, JSON.stringify(q).slice(0, 100)); }
    // a waiting invoice price (what the invoice worker writes)
    const pendId = sql(`insert into cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, observed_on, description, qty, unit, unit_cost, confidence, status)
      values ('${CO_ID}', '${someItem[0]}', 'invoice', 'rehearsal:cb-inv-1', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'), 'Made-up Supply 001', current_date, 'made-up waiting price', 5, 'EA', 9.99, 'medium', 'pending') returning id`).split("\n")[0];
    const fd = await f.evaluate(async (id) => { const r = await fetch("/api/estimator", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "obs_decide", id, accept: true }) }); return r.status; }, pendId);
    check("field without the switch: can't accept a waiting price", !!pendId && fd >= 400 && sql(`select status from cost_observations where id = '${pendId}'`) === "pending", `${fd} ${pendId}`);
    // the Hub menu: a Cost Book button, no other money sections
    await f.goto(BASE + "/hub#overview"); await f.waitForFunction(() => window.__hubAPI, null, { timeout: 15000 }).catch(() => {}); await sleep(2000);
    const fTabs = await f.evaluate(() => [...document.querySelectorAll("nav.side .side-btn[data-tab]")].filter((x) => x.getClientRects().length).map((x) => x.dataset.tab));
    check("field without the switch: Cost Book in the Hub menu, no other money sections", fTabs.includes("costbook") && !fTabs.some((t) => ["invoices", "estimates", "draws", "budget", "jobcost", "changes"].includes(t)), fTabs.join(","));
    await f.locator('nav.side .side-btn[data-tab="costbook"]').click();
    await f.waitForURL(/\/hub\/costbook/, { timeout: 10000 }).catch(() => {});
    check("field: the menu's Cost Book opens the page", /\/hub\/costbook/.test(f.url()), f.url());
    check("field: no page errors", f.errs.length === 0, f.errs.join(" | "));

    // ---- before 0036: field without the switch sees nothing (the live site until the owner runs it)
    staffRead(false);
    const f0 = await login(b, "field");
    res = await f0.request.get(BASE + "/hub/costbook"); html = await res.text();
    check("before 0036: field without the switch gets 'no access'", res.status() === 403 && !html.includes("Made-up item"), res.status());
    rw = await f0.request.get(BASE + "/hub/costbook/rows?tab=rates");
    check("before 0036: their rows request is refused too", rw.status() === 403 && !(await rw.text()).includes("Made-up"), rw.status());
    await f0.goto(BASE + "/hub#overview"); await f0.waitForFunction(() => window.__hubAPI, null, { timeout: 15000 }).catch(() => {}); await sleep(2000);
    check("before 0036: no Cost Book button for them", (await visible(f0, 'nav.side .side-btn[data-tab="costbook"]')) === 0);
    res = await o.request.get(BASE + "/hub/costbook");
    check("before 0036: the owner still sees the book", res.status() === 200 && (await res.text()).includes('id="cb-data"'));
    staffRead(true);

    // ---- sub guest, other company, signed out
    const sub = await login(b, "sub");
    let x = await sub.request.get(BASE + "/hub/costbook"); let tx = await x.text();
    check("sub guest: no cost book", x.status() >= 400 && !tx.includes("Made-up item"), x.status());
    const stok = await token("sub");
    for (const tb of ["cost_items", "cost_observations"]) { const q = await rest(stok, `${tb}?select=id&limit=3`); check(`sub guest: database API returns no ${tb}`, q.rows && q.rows.length === 0); }
    const out = await login(b, "outsider");
    x = await out.request.get(BASE + "/hub/costbook"); tx = await x.text();
    check("other company: none of our book", !tx.includes("Made-up item") && !tx.includes("Made-up Supply"), x.status());
    for (const [who, p] of [["sub guest", sub], ["other company", out]]) {
      for (const t of ["rates", "items", "vendors"]) {
        const y = await p.request.get(BASE + "/hub/costbook/rows?tab=" + t + "&q=made-up"), yt = await y.text();
        check(`${who}: rows request for ${t} returns none of our book`, !yt.includes("Made-up") && !yt.includes(someItem[1]), y.status() + " " + yt.slice(0, 80));
      }
    }
    const otok = await token("outsider");
    const oq = await rest(otok, `cost_observations?select=id&company_id=eq.${CO_ID}&limit=3`);
    check("other company: database API returns none of our prices", oq.rows && oq.rows.length === 0);
    const anon = await b.newContext();
    x = await anon.request.get(BASE + "/hub/costbook", { maxRedirects: 0 });
    check("signed out: sent to sign in", x.status() >= 300 && x.status() < 400, x.status());
    x = await anon.request.get(BASE + "/hub/costbook/rows?tab=rates", { maxRedirects: 0 }); tx = await x.text();
    check("signed out: no rows", (x.status() >= 300 && x.status() < 500 && x.status() !== 200) && !tx.includes("Made-up"), x.status());

    // ---- 5. iPhone 390, iPad, Spanish
    const phone = async (who, w, h, shot) => {
      const p = await login(b, who, { viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: true, deviceScaleFactor: 2 });
      await p.goto(BASE + "/hub/costbook"); await ready(p); await sleep(400);
      const m = await p.evaluate(() => {
        const sw = document.documentElement.scrollWidth, vw = window.innerWidth;
        const rows = [...document.querySelectorAll("#cb-panel tbody tr")].slice(0, 10).map((tr) => { const r = tr.getBoundingClientRect(); const n = tr.querySelector(".c-name"), s = tr.querySelector(".m2"); return { h: r.height, n: n && n.getBoundingClientRect(), s: s && s.getBoundingClientRect() }; });
        const twoLine = rows.length > 0 && rows.every((r) => r.n && r.s && r.s.height > 0 && r.s.top >= r.n.bottom - 1);
        const small = [...document.querySelectorAll("nav.cb-tabs a, .cb-toolbar select, .cb-search, #cb-div, .cb-pager button, #cb-panel tbody tr")].filter((e) => e.getClientRects().length).map((e) => [e.tagName + (e.id ? "#" + e.id : ""), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44);
        return { sw, vw, twoLine, rows: rows.length, small: small.slice(0, 5) };
      });
      if (shot) await p.screenshot({ path: SH + shot });
      return { p, m };
    };
    let { p: ph, m } = await phone("owner", 390, 844, "costbook-phone-390.png");
    check("iPhone 390: no sideways scroll", m.sw <= m.vw, `${m.sw} > ${m.vw}`);
    check("iPhone 390: rows are two lines (name + price, then details)", m.twoLine && m.rows > 0, JSON.stringify(m).slice(0, 200));
    check("iPhone 390: every tab, select, search and row is at least 44 px tall", m.small.length === 0, JSON.stringify(m.small));
    await ph.locator('nav.cb-tabs a[data-tab="vendors"]').click(); await sleep(500);
    await ph.screenshot({ path: SH + "costbook-phone-390-vendors.png" });
    check("iPhone 390: vendors tab, no sideways scroll", await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await ph.locator('nav.cb-tabs a[data-tab="rates"]').click(); await sleep(400);
    await ph.locator("#cb-panel tbody tr .c-name a").first().click();
    await ph.waitForURL(/item=/, { timeout: 10000 }).catch(() => {});
    check("iPhone 390: tapping a row opens the item", /item=/.test(ph.url()), ph.url());
    await ph.screenshot({ path: SH + "costbook-phone-390-item.png", fullPage: false });
    check("iPhone 390: the item page has no sideways scroll", await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    ({ m } = await phone("field", 390, 844, "costbook-phone-390-field.png"));
    check("iPhone 390, field without the switch: two-line rows, no sideways scroll", m.twoLine && m.sw <= m.vw, JSON.stringify(m).slice(0, 160));
    ({ m } = await phone("owner", 820, 1180, "costbook-ipad-820.png"));
    check("iPad 820: no sideways scroll", m.sw <= m.vw, `${m.sw} > ${m.vw}`);

    lang("field", "es");
    const es = await login(b, "field", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await es.goto(BASE + "/hub/costbook"); await ready(es); await sleep(400);
    const esTxt = await es.evaluate(() => document.body.innerText);
    check("Spanish: page in Spanish (tabs, strip, headings)", (await es.evaluate(() => document.documentElement.lang)) === "es" && esTxt.includes("Precios unitarios") && esTxt.includes("Proveedores") && /líneas con precio/i.test(esTxt), esTxt.slice(0, 200));
    check("Spanish: no English cost book words left", !/\b(Unit Rates|Line Items|Vendors|priced line items|Search)\b/.test(esTxt) && !/\bcbx\.|\bcb\.[a-z]/.test(esTxt), (esTxt.match(/\b(Unit Rates|Line Items|Vendors|priced line items|Search)\b/) || [])[0]);
    await es.screenshot({ path: SH + "costbook-phone-390-es.png" });
    const esd = await login(b, "field", { viewport: { width: 1440, height: 900 } });
    await esd.goto(BASE + "/hub/costbook"); await ready(esd);
    await esd.screenshot({ path: SH + "costbook-desktop-es-field.png" });
  } finally {
    lang("field", fieldLang || null);
    staffRead(true);
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); try { staffRead(true); } catch (_) {} process.exit(1); });
