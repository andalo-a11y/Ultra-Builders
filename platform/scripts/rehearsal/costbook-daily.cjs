// The nightly invoices → cost book job (scripts/costbook-daily.mjs, runbook docs/runbooks/costbook-daily.md) on a
// rehearsal stack with MADE-UP invoices only (the small made-up book fake-costbook.html + invented invoice lines).
//  1. hub-today finds a Hub invoice added today (made up) and saves its file, read-only;
//  2. before 0037 (functions dropped here): degraded mode writes ONLY clear matches as accepted; unsure lines listed;
//  3. with 0037: dry run writes nothing; the real run adds the unsure lines as pending (Review), repeats skipped
//     (including the lines the degraded run already wrote); a second run adds nothing;
//  4. the Cost Book page: the new prices in the item's numbers and graph data, Line Items, the item history, the
//     Review tab with the reasons. Screenshots: $REHEARSAL_DIR/shots/costbook-daily-*.png.
// Run on its own stack, e.g. REHEARSAL_STACK=21 (see README.md).
const { chromium, BASE, CO_ID, PROJ, SH, sql, sleep, suite, login } = require("./hub-helpers.cjs");
const { execFileSync } = require("child_process");
const { randomBytes } = require("crypto");
const fs = require("fs");
const path = require("path");
const { check, done } = suite("costbook-daily");
const ROOT = path.join(__dirname, "..", "..");
const API = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, TOKEN = process.env.REHEARSAL_SYNC_TOKEN;
const env = { ...process.env, SUPABASE_URL: API, SUPABASE_PUBLISHABLE_KEY: ANON, HUB_SYNC_TOKEN: TOKEN };
const W = path.join(process.env.REHEARSAL_DIR || "/tmp", "costbook-daily"); fs.rmSync(W, { recursive: true, force: true }); fs.mkdirSync(W, { recursive: true });
const run = (...a) => { try { return { ok: true, out: execFileSync("node", ["scripts/costbook-daily.mjs", ...a], { cwd: ROOT, env, stdio: "pipe" }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const last = (out) => out.trim().split("\n").pop();
const n = (q) => Number(sql(q));
const obs = (extra = "") => n(`select count(*) from cost_observations where company_id = '${CO_ID}' ${extra}`);
const rpc = async (name, body) => { const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json", "x-hub-sync-token": TOKEN }, body: JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(`${name} ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const BOOK = path.join(__dirname, "fake-costbook.html");
const V = "Lumber Yard (made up)";
const L = (o) => ({ vendor: V, invoice_no: "INV-5001", date: DAY, project: "Test House C (made up)", project_ref: "", doc_type: "invoice", qty: 10, unit: "EA",
  tax: 0.0315, source: "gmail:fake-msg-1", confidence: "high", ...o });

(async () => {
  // ---- 0. clean book (this company only), the made-up book imported, 0037 present
  for (const t of ["cost_observations", "cost_items", "cost_unit_aliases"]) sql(`delete from ${t} where company_id = '${CO_ID}'`);
  let r = { ok: true, out: execFileSync("node", ["scripts/costbook-import.mjs", BOOK], { cwd: ROOT, env, stdio: "pipe" }).toString() };
  check("made-up book imported", /COSTBOOK IMPORT OK/.test(r.out), last(r.out));
  const base = obs();

  // ---- 1. a Hub invoice added today, with its file (made up), and hub-today
  const cid = await rpc("hub_sync_whoami", {}), fid = randomBytes(16).toString("hex"), pdf = Buffer.from("%PDF-1.4\n% made-up invoice INV-5001\n%%EOF\n");
  await rpc("hub_sync_files", { p_files: [{ id: fid, name: "lumber-yard-5001.pdf", contentType: "application/pdf", size: pdf.length }] });
  const up = await fetch(`${API}/storage/v1/object/hub-files/${cid}/${fid}`, { method: "POST", headers: { apikey: ANON, "x-hub-sync-token": TOKEN, "content-type": "application/pdf", "x-upsert": "false" }, body: pdf });
  await rpc("hub_mark_stored", { p_ids: [fid] });
  const hubPath = `projects/${PROJ}/invoices/cbd-${fid.slice(0, 8)}`;
  await rpc("hub_sync_write", { p_path: hubPath, p_op: "set", p_base: -1, p_data: { vendor: V, invoiceNo: "INV-5001", invoiceDate: DAY, amount: "102.50",
    attachments: [{ id: fid, url: `/_blob/${fid}`, name: "lumber-yard-5001.pdf", contentType: "application/pdf", size: pdf.length, kind: "invoice" }] } });
  await rpc("hub_sync_write", { p_path: `projects/${PROJ}/invoices/cbd-eas-${fid.slice(0, 6)}`, p_op: "set", p_base: -1, p_data: { vendor: "EAS Framing", invoiceNo: "E-9", invoiceDate: DAY, amount: "1600" } });
  r = run("hub-today", "--day", DAY, "--days", "2", "--out", path.join(W, "hub"));
  const ht = r.ok ? JSON.parse(fs.readFileSync(path.join(W, "hub", "hub-invoices.json"), "utf8")) : { invoices: [] };
  const mine = ht.invoices.find((x) => x.path === hubPath), eas = ht.invoices.find((x) => /EAS/.test(x.vendor));
  check("hub-today: finds the Hub invoice added today, with project and file", up.ok && mine && mine.project_ref === PROJ && mine.files[0]?.local && fs.readFileSync(mine.files[0].local).equals(pdf), last(r.out));
  check("hub-today: EAS Framing marked skip (own crew)", eas && /own crew/.test(eas.skip || ""), JSON.stringify(eas || {}).slice(0, 120));
  check("hub-today: read-only (no cost book or Hub change from it)", obs() === base);

  // ---- the made-up lines the session would extract
  const lines = [
    L({ line_no: 1, item: "2x6 SPF #2 16ft", unit_cost: 10.25, line_total: 102.5 }),                    // clear (+11 % vs median 9.25)
    L({ line_no: 2, item: "SPF 2x6 #2 16ft", unit_cost: 9.6, line_total: 96 }),                          // clear (same words)
    L({ line_no: 3, item: "2x6 SPF #2 16ft", unit_cost: 13.5, line_total: 135 }),                        // review: +46 %
    L({ line_no: 4, item: "Mystery joist hanger (made up)", unit_cost: 3.2, line_total: 32 }),            // review: no match
    L({ line_no: 5, item: "Drip edge (made up)", unit: "per 10' stick", unit_cost: 12, line_total: 120 }),  // review: odd unit
    L({ invoice_no: "CM-5002", doc_type: "credit", line_no: 1, item: "2x6 SPF #2 16ft", qty: -2, unit_cost: 9.75, line_total: -19.5 }),  // review: credit
    L({ vendor: "Drywall Sub (made up)", invoice_no: "D-77", line_no: 1, item: "Hang and finish drywall L4", qty: 1000, unit: "SF", unit_cost: 2.5, line_total: 2500, tax: null }), // clear
    L({ vendor: "EAS Framing", invoice_no: "E-9", line_no: 1, item: "Framing labor", unit: "HR", unit_cost: 40, line_total: 1600, qty: 40 }),  // skip own crew
    L({ invoice_no: "STMT-11", doc_type: "statement", line_no: 1, item: "Balance forward", qty: null, unit: "", unit_cost: 5000, line_total: 5000 }),  // skip summary
    L({ line_no: 6, item: "Sales tax", qty: 1, unit: "", unit_cost: 7.3, line_total: 7.3 }),             // skip summary
    L({ line_no: 7, item: "Wire to acct 123456789012", unit_cost: 1, line_total: 10 }),                  // skip C3
    L({ line_no: 8, item: "Nails (no price)", unit_cost: null, line_total: null }),                       // skip no price
    L({ line_no: 1, item: "2x6 SPF #2 16ft", unit_cost: 10.25, line_total: 102.5, source: `hub:${hubPath}`, project_ref: PROJ }),   // skip repeat (same invoice from the Hub)
  ];
  const LF = path.join(W, "lines.json"); fs.writeFileSync(LF, JSON.stringify({ lines }, null, 2));

  // ---- 2. before 0037: degraded
  sql("drop function if exists public.estimator_sync_invoice_lines(jsonb, boolean); drop function if exists public.estimator_sync_book_index(); notify pgrst, 'reload schema';");
  await sleep(1500);
  r = run("run", LF, "--day", DAY, "--dry-run", "--book", BOOK, "--summary", path.join(W, "deg-dry.json"));
  check("before 0037: dry run says degraded and writes nothing", r.ok && /mode degraded/.test(r.out) && obs() === base, last(r.out));
  r = run("run", LF, "--day", DAY, "--book", BOOK, "--summary", path.join(W, "deg.json"));
  const deg = r.ok ? JSON.parse(fs.readFileSync(path.join(W, "deg.json"), "utf8")) : null;
  console.log("  degraded: " + last(r.out));
  check("before 0037: only the 3 clear matches written, as accepted", r.ok && obs() === base + 3 && obs(`and created_at > now() - interval '5 minutes' and status <> 'accepted'`) === 0, `${obs() - base} new`);
  check("before 0037: unsure lines listed in the summary, not written", deg && deg.review.length === 4 && deg.review.every((x) => !x.written), deg && deg.line);
  check("before 0037: EAS / statement / tax / C3 / no price / repeat skipped", deg && /skipped \(repeat 1 \/ no price 1 \/ C3 1 \/ own crew 1 \/ statement\/summary 2\)/.test(deg.line), deg && deg.line);

  // ---- 3. with 0037
  execFileSync("psql", [process.env.REHEARSAL_DB, "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(ROOT, "supabase/migrations/0037_costbook_daily.sql")]);
  sql("notify pgrst, 'reload schema'"); await sleep(1500);
  const before = obs();
  r = run("run", LF, "--day", DAY, "--dry-run", "--summary", path.join(W, "dry.json"));
  console.log("  dry run: " + last(r.out));
  check("0037: dry run in full mode writes nothing", r.ok && /mode full/.test(r.out) && /^\[dry run\] added 0 prices from 2 invoices, 4 need review, 9 skipped/.test(last(r.out)) && obs() === before, last(r.out));
  r = run("run", LF, "--day", DAY, "--summary", path.join(W, "real.json"));
  const real = r.ok ? JSON.parse(fs.readFileSync(path.join(W, "real.json"), "utf8")) : null;
  console.log("  real run: " + last(r.out));
  check("0037: unsure lines now go to Review as pending (4), clear ones already in are repeats", r.ok && last(r.out) === "added 0 prices from 2 invoices, 4 need review, 9 skipped (repeat 4 / no price 1 / C3 1 / own crew 1 / statement/summary 2)" && obs() === before + 4 && obs("and status = 'pending' and source_ref like 'Invoice %'") === 4, last(r.out));
  check("0037: review rows carry their reasons and source", n(`select count(*) from cost_observations where company_id = '${CO_ID}' and status = 'pending' and match_note like 'Needs review:%' and source_ref like '%gmail:fake-msg-1'`) === 4);
  check("0037: the credit is stored as a credit (negative qty), pending", sql(`select source_kind || '|' || qty || '|' || status from cost_observations where company_id = '${CO_ID}' and source_ref like 'Invoice CM-5002%'`) === "credit|-2.0000|pending");
  r = run("run", LF, "--day", DAY, "--summary", path.join(W, "again.json"));
  check("0037: running again adds nothing", r.ok && /^added 0 prices from 0 invoices, 0 need review/.test(last(r.out)) && obs() === before + 4, last(r.out));
  // a fresh clear line on a new invoice goes straight in accepted through 0037
  fs.writeFileSync(path.join(W, "lines2.json"), JSON.stringify({ lines: [L({ invoice_no: "INV-5003", line_no: 1, item: "2x6 SPF #2 16ft", unit_cost: 9.9, line_total: 99 })] }));
  r = run("run", path.join(W, "lines2.json"), "--day", DAY, "--summary", path.join(W, "real2.json"));
  check("0037: a clear match on a new invoice is accepted", r.ok && last(r.out).startsWith("added 1 prices from 1 invoices, 0 need review") && obs("and status = 'accepted' and source_ref like 'Invoice INV-5003%' and decided_by is null") === 1, last(r.out));

  // ---- 4. the Cost Book page (the site keeps a computed book a minute)
  const item = sql(`select id from cost_items where company_id = '${CO_ID}' and name = '2x6 SPF #2 16ft' and unit = 'EA'`);
  await sleep(61000);
  const b = await chromium.launch();
  try {
    const o = await login(b, "owner");
    o.on("dialog", (d) => { check("no script ran from invoice text", false, d.message()); d.dismiss().catch(() => {}); });
    await o.setViewportSize({ width: 1440, height: 900 });
    await o.goto(BASE + "/hub/costbook"); await o.waitForSelector("#cb-data", { state: "attached", timeout: 20000 }).catch(() => {});
    // the page gets its rows a page at a time from /hub/costbook/rows (speed step 1): ask it the way the page's search does
    const rowsOf = async (qs) => (await (await o.request.get(BASE + "/hub/costbook/rows?" + qs)).json()).rows || [];
    const data = { rates: await rowsOf("tab=rates&q=" + encodeURIComponent("2x6 spf #2 16ft")),
      lines: (await rowsOf("tab=items&q=" + encodeURIComponent("spf 2x6 #2 16ft"))).map((l) => [l.dt, l.i]) };
    const rate = data.rates.find((x) => x.id === item), y = Object.fromEntries(rate?.y ?? []);
    check("page: the item counts the new accepted prices (3 old + 3 new)", rate && rate.n === 6, rate && rate.n);
    check("page: the item's graph data moved (this year's median includes the new prices)", rate && y[Number(DAY.slice(0, 4))] === 9.825 && rate.dt === DAY, JSON.stringify(rate && rate.y));
    check("page: the pending prices are not in the numbers", rate && rate.hi < 13.5);
    check("page: Line Items list the invoice lines", data.lines.some((l) => l[1] === "SPF 2x6 #2 16ft" && l[0] === DAY));
    await o.locator('nav.cb-tabs a[data-tab="rates"]').click().catch(() => {}); await sleep(400);
    await o.fill("#cbq", "2x6 SPF").catch(() => {}); await sleep(500);
    await o.screenshot({ path: SH + "costbook-daily-rates.png", fullPage: false });
    await o.goto(BASE + "/hub/costbook?item=" + item); await sleep(800);
    const hist = await o.locator("body").innerText();
    check("page: the item history shows the new invoice prices", /INV-5001/.test(hist) && /INV-5003/.test(hist) && /gmail:fake-msg-1/.test(hist));
    await o.screenshot({ path: SH + "costbook-daily-item.png", fullPage: true });
    await o.goto(BASE + "/hub/costbook?tab=review"); await sleep(800);
    const rv = await o.locator("body").innerText();
    check("page: Review lists the 4 unsure invoice lines with their reasons", ["Mystery joist hanger (made up)", "Drip edge (made up)"].every((t) => rv.includes(t)) && /CM-5002/.test(rv) && (await o.locator("tr[data-obs]").count()) >= 4);
    check("page: each review line shows why it waits", /price \+41% from the item's median/.test(rv) && /no confident item match/.test(rv) && /odd or unknown unit/.test(rv) && /a credit or return/.test(rv));
    check("page: office/owner can accept the price-jump line (it names its item)", (await o.locator("tr[data-obs]", { hasText: "INV-5001" }).locator("[data-accept]:not([disabled])").count()) >= 1);
    await o.screenshot({ path: SH + "costbook-daily-review.png", fullPage: true });
    const f = await login(b, "field");
    const fr = await f.request.get(BASE + "/hub/costbook?tab=review"), frh = await fr.text();
    check("field: no Accept buttons on Review", !/<button[^>]*data-accept/.test(frh), fr.status());
  } finally { await b.close(); }
  // tidy: this suite's Hub records
  for (const p of [hubPath, `projects/${PROJ}/invoices/cbd-eas-${fid.slice(0, 6)}`]) {
    const [cur] = await rpc("hub_sync_get", { p_paths: [p] }); if (cur && cur.version !== -1) await rpc("hub_sync_write", { p_path: p, p_op: "delete", p_data: null, p_base: Number(cur.version) });
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
