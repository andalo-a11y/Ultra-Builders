// Rehearsal: supplier materials (owner request 2026-12-09, docs/plans/supplier-materials.md). MADE-UP data only: a fake
// supplier statement in the `pdftotext -layout` shape, fake page pictures made here, a fake QuickBooks export and a fake
// job table. Checks:
//  1. scripts/supplier-import.mjs: a dry run writes nothing; --apply makes one invoice record per supplier invoice on
//     its project with its page pictures stored, and ops/supplierbills; a second run changes nothing; a record a person
//     edited is left alone;
//  2. All Projects → Invoices and the project's Invoices tab: ONE row per job per supplier with the open balance and
//     "N invoices"; tapping it shows each invoice (date, #, amount, Open); Open shows the picture in the page; the
//     invoice # opens the invoice record;
//  3. Unpaid Bills (/hub/bills): the supplier's one-line "monthly statement" row is replaced by per-job rows that
//     open the same way; totals add up;
//  4. (last) "Prepare next draw" lists each supplier invoice as its own line and the supporting-invoices PDF holds every page;
//  5. money: field staff without the money switch get no list, no amounts and no ops/supplierbills;
//  6. 390 px (iPhone): nothing wider than the screen, collapsed and expanded. Screenshots (also desktop; deviceScaleFactor 1):
//     SUPPLIER_SHOTS=<dir> (default <work dir>/shots/).
require("./media-guard.cjs");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { execFileSync } = require("child_process");
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, CO_ID, sql, lit, sleep, days, row, waitFor, login, openTab, apiRead } = H;
const { check, done } = H.suite("supplier-materials");
const SH = (process.env.SUPPLIER_SHOTS || H.SH).replace(/\/?$/, "/");
const ROOT = path.join(__dirname, "..", "..");
const FOX = "150-fox-farm", PHONE = { width: 390, height: 844 }, DESK = { width: 1300, height: 900 };
const WORK = path.join(H.DIR, "supplier-materials"); fs.mkdirSync(WORK, { recursive: true });
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const near = (a, b) => Math.abs(a - b) < 0.005;
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// ---- made-up inputs ----
// a small grey PNG "page" with a dark band (a real picture the browser can draw)
function png(w, h, band) {
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = y > band && y < band + 20 ? 40 : 230; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const pad = (s, n) => s + " ".repeat(Math.max(2, n - s.length));
const txn = (d, type, desc, due, amt) => " " + pad(d, 16) + pad(type, 27) + pad(desc, 52) + pad(due || "", 23) + pad(amt, 30) + amt;
const STATEMENT = [
  "Customer Account Statement",
  "                         This is a statement of your open items as of 11/25/2026.",
  "Job                                                                         Remaining Balance",
  " REHEARSAL GRANITE-1: 1 Test Way                                                        1,575.75",
  " REHEARSAL FOX-2: 2 Test Way                                                              200.00",
  "Statement Totals:                                                                       1,775.75",
  "11/30/2026 11:03:48AM                                                                   Page 1 of 3",
  "Job Reference: REHEARSAL GRANITE-1: 1 Test Way",
  txn("11/05/26", "Invoice", "INV# 8800001, SO# 9900001", "12/10/26", "1,200.50"),
  txn("11/18/26", "Invoice", "INV# 8800002, SO# 9900002", "12/10/26", "375.25"),
  "Total Owing for Job Reference: REHEARSAL GRANITE-1: 1 Test Way                              1,575.75",
  "Customer Statement Images   Customer: 1 - Rehearsal   Statement:1",
  "Job Reference: REHEARSAL FOX-2: 2 Test Way",
  txn("11/20/26", "Invoice", "INV# 8800003, SO# 9900003", "12/10/26", "200.00"),
  "Total Owing for Job Reference: REHEARSAL FOX-2: 2 Test Way                                   200.00",
].join("\n");
const JOBS = {
  suppliers: [{ name: "Builders FirstSource", match: "builders?\\s*first\\s*source" }, { name: "Ace Hardware", match: "\\bace\\s*hardware\\b" }],
  statementJobs: [{ match: "^REHEARSAL GRANITE", project: "103 Granite Ridge" }, { match: "^REHEARSAL FOX", project: "150 Fox Farm" }],
  qboJobs: [{ match: "^103 Granite Ridge$", project: "103 Granite Ridge" }], noJob: "Shop / no job",
};
const QBO = [{ billId: "r1", vendor: "Ace Hardware", ref: "RH-1/6", date: "2026-11-21", due: "2026-12-21", total: 42.1, open: 42.1, memo: "", job: "103 Granite Ridge" }];
const IMAGES = { "i-002-001": "8800001", "i-002-002": "8800001", "i-003-003": "8800002", "i-004-004": "8800003" };
const PROJECTS = [{ id: PROJ, name: "103 Granite Ridge" }, { id: FOX, name: "150 Fox Farm" }];
const W = (f, d) => { fs.writeFileSync(path.join(WORK, f), typeof d === "string" || Buffer.isBuffer(d) ? d : JSON.stringify(d)); return path.join(WORK, f); };
const IMGDIR = path.join(WORK, "imgs"); fs.mkdirSync(IMGDIR, { recursive: true });
Object.keys(IMAGES).forEach((stem, k) => fs.writeFileSync(path.join(IMGDIR, stem + ".png"), png(320, 414, 40 + k * 60)));
const ACE = W("ace-rh-1.png", png(320, 414, 300));
const ARGS = ["--jobs", W("jobs.json", JOBS), "--statement", W("statement.txt", STATEMENT), "--images", W("images.json", IMAGES), "--imgdir", IMGDIR,
  "--qbo", W("qbo.json", QBO), "--qbo-as-of", new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), "--files", W("files.json", { "Ace Hardware|RH-1/6": ACE }), "--projects", W("projects.json", PROJECTS)];
const imp = (...a) => { try { return { ok: true, out: execFileSync("node", ["scripts/supplier-import.mjs", ...ARGS, ...a], { cwd: ROOT, env }).toString() }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
const SUP = (proj) => `select count(*) from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${proj}/invoices' and doc_id like 'sup-%'`;
const I = (proj, id) => `projects/${proj}/invoices/${id}`;
const AP = { meta: { company: "Rehearsal Builders, LLC", snapshot: days(0), newGroups: { vendors: [], projects: [] }, projectTags: {}, projectNotes: {}, howToRead: "Made-up rehearsal sheet." },
  bills: [{ id: "r1", vendor: "Builders FirstSource", project: "— multiple projects (monthly statement)", invoiced: "2026-11-25", due: "2026-12-10", ref: "Stmt 11/30", amount: 1775.75, status: "unbilled", sOrder: 1, pOrder: 1 },
    { id: "r2", vendor: "Rehearsal SM Tile", project: "103 Granite Ridge", invoiced: "2026-11-01", due: "2026-12-01", ref: "T-1", amount: 100, status: "open", sOrder: 1, pOrder: 1 }],
  totals: { total: 1875.75, overdue: 0, n: 2 }, source: { updated: "made up" }, importedAt: new Date().toISOString() };
const opsPut = (id, d) => sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', 'ops/${id}', 'ops', '${id}', ${lit(JSON.stringify(d))}::jsonb, true, 0) on conflict (company_id, path) do update set data = excluded.data`);
const opsGet = (id) => sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = 'ops/${id}'`);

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
const st = (p, id) => p.evaluate((i) => (document.getElementById(i) || {}).__state || null, id);
const roll = (s, proj, sup) => (s && s.rollups || []).find((r) => r.project === proj && r.supplier === sup);
const imgOk = (p, sel) => p.waitForFunction((s) => { const i = document.querySelector(s); return !!i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 8000 }).then(() => true).catch(() => false);

(async () => {
  // this suite owns these projects' invoices and draws while it runs; all put back afterwards
  const keep = {}; for (const pr of [PROJ, FOX]) for (const c of ["invoices", "draws"]) keep[pr + c] = JSON.parse(sql(`select coalesce(json_agg(json_build_object('p', path, 'parent', parent, 'id', doc_id, 'd', data)), '[]') from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${pr}/${c}'`) || "[]");
  const keepAp = opsGet("apbills"), keepSup = opsGet("supplierbills");
  const wipeAll = () => { for (const pr of [PROJ, FOX]) for (const c of ["invoices", "draws"]) sql(`delete from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${pr}/${c}'`); };
  const restore = () => {
    wipeAll(); sql(`delete from hub_docs where company_id = '${CO_ID}' and path in ('ops/supplierbills', 'ops/apbills')`);
    for (const k of Object.keys(keep)) for (const r of keep[k]) sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', ${lit(r.p)}, ${lit(r.parent)}, ${lit(r.id)}, ${lit(JSON.stringify(r.d))}::jsonb, private.hub_is_money(${lit(r.p)}), 0) on conflict (company_id, path) do update set data = excluded.data`);
    if (keepAp) opsPut("apbills", JSON.parse(keepAp)); if (keepSup) opsPut("supplierbills", JSON.parse(keepSup));
  };
  wipeAll(); sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'ops/supplierbills'`);
  sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field@rehearsal.test')`);
  // a draw that went out 40 days ago, so the next draft takes every bill after it
  H.seed("draws", "sm_d1", { number: 1, status: "submitted", requestedDate: days(-40), requestedAmount: 100, createdAt: new Date().toISOString() });
  opsPut("apbills", AP);
  const b = await H.chromium.launch();
  try {
    // ---------------- 1. the import ----------------
    let r = imp("--report", path.join(WORK, "report.md"));
    check("import: dry run by default, nothing written", r.ok && /dry run: nothing written/.test(r.out) && Number(sql(SUP(PROJ))) === 0 && !opsGet("supplierbills"), r.out.slice(-300));
    check("import: reconciles the statement (page 1 per job and the total)", /ok\s+Statement Totals/.test(r.out) && !/DIFF/.test(r.out), r.out.slice(0, 400));
    check("import: the report lists totals per job and supplier", /\| 103 Granite Ridge \| yes \(103-granite-ridge\) \| Builders FirstSource \| \$1,575\.75 \| 2 \| 2 \|/.test(fs.readFileSync(path.join(WORK, "report.md"), "utf8")));
    const prod = (() => { try { execFileSync("node", ["scripts/supplier-import.mjs", ...ARGS, "--apply"], { cwd: ROOT, env: { ...env, SUPABASE_URL: "https://owxqtppmlwajfxphromd.supabase.co" }, stdio: "pipe" }); return "ran"; } catch (e) { return String(e.stderr || ""); } })();
    check("import: refuses the production project without the owner's OK", /production project/.test(prod), prod.slice(0, 200));
    r = imp("--apply");
    check("import --apply: one record per invoice on its project", r.ok && Number(sql(SUP(PROJ))) === 3 && Number(sql(SUP(FOX))) === 1, r.out.slice(-400));
    const r1 = row(I(PROJ, "sup-builders-firstsource-8800001"));
    check("…with the supplier group, amount, what is owed and the statement due date", r1 && r1.supplierGroup === "Builders FirstSource" && r1.rollup === true && r1.amount === 1200.5 && r1.apOn && r1.apAmount === 1200.5 && r1.apDue === "2026-12-10" && r1.invoiceNo === "8800001", JSON.stringify(r1).slice(0, 300));
    const files = (r1 && r1.attachments || []).filter((a) => a.kind === "invoice");
    check("…both page pictures of a two-page invoice stored and linked", files.length === 2 && files.every((a) => /^\/_blob\/[0-9a-f]{32}$/.test(a.url) && Number(sql(`select count(*) from storage.objects where bucket_id = 'hub-files' and name = '${CO_ID}/${a.id}'`)) === 1), JSON.stringify(files));
    check("…the QuickBooks bill too, with its downloaded file", (row(I(PROJ, "sup-ace-hardware-rh-1-6")) || {}).attachments?.length === 1);
    const sb = JSON.parse(opsGet("supplierbills") || "null");
    check("…ops/supplierbills: per job per supplier, a money record", sb && sb.rows.length === 3 && near(sb.rows.find((x) => x.projectId === PROJ && x.supplier === "Builders FirstSource").owed, 1575.75)
      && sql(`select money from hub_docs where company_id = '${CO_ID}' and path = 'ops/supplierbills'`) === "t", JSON.stringify(sb && sb.rows).slice(0, 300));
    r = imp("--apply");
    check("import: a second run changes nothing", r.ok && /0 record\(s\) written, 4 unchanged/.test(r.out) && /0 file\(s\) uploaded/.test(r.out), r.out.slice(-300));
    // a person marks one paid in the Hub: the import leaves that record alone
    const p3 = I(FOX, "sup-builders-firstsource-8800003"), was = row(p3);
    sql(`update hub_docs set data = data || '{"billStatus":"hold"}'::jsonb where company_id = '${CO_ID}' and path = ${lit(p3)}`);
    r = imp("--apply");
    check("import: a record a person changed is left alone", r.ok && /1 left alone/.test(r.out) && (row(p3) || {}).billStatus === "hold", r.out.slice(-300));
    sql(`update hub_docs set data = ${lit(JSON.stringify(was))}::jsonb where company_id = '${CO_ID}' and path = ${lit(p3)}`);

    // ---------------- 2. the Invoices lists ----------------
    const o = await login(b, "owner", { viewport: DESK, deviceScaleFactor: 1 });
    await toCompany(o);
    await o.selectOption("#ub-all-inv select[data-ub-proj]", PROJ).catch(() => {}); await sleep(400);
    let s = await st(o, "ub-all-inv");
    const g = roll(s, PROJ, "Builders FirstSource");
    await o.locator("#ub-all-inv").scrollIntoViewIfNeeded().catch(() => {}); await o.screenshot({ path: SH + "supplier-rollup-desktop-collapsed.png" });
    check("All Projects → Invoices: one row for Builders FirstSource on 103 Granite Ridge, $1,575.75, 2 invoices", g && near(g.total, 1575.75) && g.n === 2, JSON.stringify(s && s.rollups));
    check("…and one for Ace Hardware ($42.10, 1 invoice)", (() => { const a = roll(s, PROJ, "Ace Hardware"); return a && near(a.total, 42.1) && a.n === 1; })());
    check("…the invoices are not listed one by one (the row stands for them), totals unchanged", (await o.locator('#ub-all-inv tbody > tr[data-inv^="sup-"]').count()) === 0 && near(s.total, 1617.85) && s.count === 3, JSON.stringify({ t: s.total, c: s.count }));
    const rowSel = `#ub-all-inv tr.roll[data-roll="${PROJ}|builders firstsource"]`;
    check("…the row says \"2 invoices\" and shows the open balance", /2 invoices/.test(await o.locator(rowSel).innerText()) && /\$1,575\.75/.test(await o.locator(rowSel + " td.amt").innerText()));
    await o.locator(rowSel).click(); await sleep(400);
    const items = o.locator(`#ub-all-inv tr.roll-x .ri`);
    check("Tapping it shows each invoice: date, number, amount, Open", (await items.count()) === 2 && /11\/18\/2026[\s\S]*#8800002[\s\S]*\$375\.25[\s\S]*Open/.test(await items.nth(0).innerText()) && /#8800001[\s\S]*\$1,200\.50/.test(await items.nth(1).innerText()), await items.allInnerTexts().then((x) => x.join(" | ")));
    check("…aria-expanded follows", (await o.locator(rowSel).getAttribute("aria-expanded")) === "true");
    await items.nth(1).locator("button[data-roll-open]").click();
    check("Open shows the invoice picture in the page", await imgOk(o, "#ub-all-inv tr.roll-x .ri .rv img"));
    await o.locator(rowSel).scrollIntoViewIfNeeded(); await o.screenshot({ path: SH + "supplier-rollup-desktop-expanded.png" });
    await items.nth(1).locator(".rn button").click(); await sleep(1500);
    check("The invoice # opens the invoice record (its project, its form)", await o.evaluate(() => window.__hubAPI.pid) === PROJ && await H.modalOpen(o));
    await o.keyboard.press("Escape"); await sleep(400);

    // "ignore anything past 60 days" (owner 2026-12-09): an old, paid supplier invoice (made up) is hidden and never
    // drawn (an old one that still owes money stays: scripts/drawdraft.test.mjs and supplier-import.test.mjs)
    H.seed("invoices", "sup-builders-firstsource-8700001", { id: "sup-builders-firstsource-8700001", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", rollup: true,
      invoiceNo: "8700001", invoiceDate: days(-90), amount: 55, paidAmount: 55, paidDate: days(-60), description: "made up, old and paid" });
    await toProject(o, PROJ);
    s = await st(o, "ub-inv");
    check("Project Invoices tab: the same roll-up rows", roll(s, PROJ, "Builders FirstSource") && near(roll(s, PROJ, "Builders FirstSource").total, 1575.75) && roll(s, PROJ, "Ace Hardware"), JSON.stringify(s && s.rollups));
    await o.locator('#ub-inv [data-ub-mode] a[data-v="all"]').click(); await sleep(300);
    s = await st(o, "ub-inv");
    check("…All mode: the roll-up shows the invoiced amount", near(roll(s, PROJ, "Builders FirstSource").total, 1575.75));
    check("…an old paid supplier invoice (over 60 days) is hidden: not listed, not counted", roll(s, PROJ, "Builders FirstSource").n === 2 && roll(s, PROJ, "Builders FirstSource").hidden === 1 && s.hiddenOld === 1, JSON.stringify(roll(s, PROJ, "Builders FirstSource")));
    const bfsAll = o.locator(`#ub-inv tr.roll[data-roll="${PROJ}|builders firstsource"]`);
    if ((await bfsAll.getAttribute("aria-expanded")) !== "true") { await bfsAll.click(); await sleep(300); }
    const hidNote = await o.locator("#ub-inv tr.roll-x [data-roll-hidden]").innerText().catch(() => "");
    check("…the open supplier line says so: \"1 older invoice hidden (over 60 days)\"", /1 older invoice hidden \(over 60 days\)/.test(hidNote) && !/8700001/.test(await o.locator("#ub-inv").innerText()), hidNote);
    await bfsAll.click(); await sleep(200);
    await o.locator('#ub-inv [data-ub-mode] a[data-v="unpaid"]').click(); await sleep(300);

    // ---------------- 3. Unpaid Bills ----------------
    await o.goto(BASE + "/hub/bills"); await sleep(800);
    const ap = await o.evaluate(() => window.__AP);
    check("Unpaid Bills: the one-line monthly statement row is gone", (await o.locator("tbody tr", { hasText: "multiple projects (monthly statement)" }).count()) === 0);
    check("…replaced by per-job Builders FirstSource rows (103 Granite Ridge $1,575.75 · 2 invoices, 150 Fox Farm $200.00 · 1 invoice)",
      ap && ap.rollups.some((x) => x.supplier === "Builders FirstSource" && x.project === "103 Granite Ridge" && near(x.total, 1575.75) && x.n === 2) && ap.rollups.some((x) => x.project === "150 Fox Farm" && near(x.total, 200) && x.n === 1), JSON.stringify(ap));
    check("…total = the sheet's other bills + every supplier row", ap && near(ap.total, 100 + 1575.75 + 200 + 42.1), ap && ap.total);
    const br = o.locator('#view-sub tr.roll', { hasText: "103 Granite Ridge" }).filter({ hasText: "2 invoices" }).first();
    await br.click(); await sleep(300);
    const bx = o.locator("#view-sub tr.roll-x:not([hidden]) .ri");
    check("…tapping a row shows its invoices", (await bx.count()) === 2 && /#8800002/.test(await bx.nth(0).innerText()));
    await bx.nth(0).locator("button[data-roll-open]").click();
    check("…Open shows the picture in the page", await imgOk(o, "#view-sub tr.roll-x .ri .rv img"));
    await o.fill("#q", "8800003"); await sleep(300);
    check("…search finds a row by one of its invoice numbers", (await o.locator("#view-sub tr.roll:not([hidden])").count()) === 1);
    await o.fill("#q", ""); await sleep(200);
    await o.screenshot({ path: SH + "supplier-bills-desktop-expanded.png" });   // desktop, a row open with its picture

    // ---------------- 5. money ----------------
    const f = await login(b, "field", { viewport: DESK, deviceScaleFactor: 1 });
    await toCompany(f);
    check("Field without the money switch: no invoice list, no amounts", (await f.locator("#ub-all-inv, #ub-inv").count()) === 0 && !/\$1,575\.75|\$1,200\.50/.test(await f.locator("body").innerText()));
    const fr = await apiRead(f, "ops");
    check("…ops/supplierbills is not served to them", !(fr.rows || []).some((x) => /supplierbills/.test(JSON.stringify(x))), fr.body);
    const fi = await apiRead(f, `projects/${PROJ}/invoices`);
    check("…nor the supplier invoices", !(fi.rows || []).some((x) => /sup-builders/.test(JSON.stringify(x))));
    const fb = await f.request.get(BASE + "/hub/bills");
    check("…and Unpaid Bills says no", fb.status() === 403 && !/1,575\.75/.test(await fb.text()));

    // ---------------- 6. 390 px ----------------
    const m = await login(b, "owner", { viewport: PHONE, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await toProject(m, PROJ);
    await m.locator("#ub-inv").scrollIntoViewIfNeeded().catch(() => {});
    const mrow = m.locator(`#ub-inv tr.roll[data-roll="${PROJ}|builders firstsource"]`);
    check("390 px: the roll-up row fits (no sideways scrolling)", (await overflow(m)) <= 0 && (await mrow.boundingBox()).width <= 390);
    await mrow.scrollIntoViewIfNeeded(); await m.screenshot({ path: SH + "supplier-rollup-390-collapsed.png" });
    await mrow.click(); await sleep(400);
    await m.locator("#ub-inv tr.roll-x .ri").nth(1).locator("button[data-roll-open]").click();
    await imgOk(m, "#ub-inv tr.roll-x .ri .rv img");
    const wide = await m.evaluate(() => [...document.querySelectorAll("#ub-inv tr.roll-x, #ub-inv tr.roll-x *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 5));
    check("390 px: expanded list and the picture fit the screen", (await overflow(m)) <= 0 && wide.length === 0, JSON.stringify(wide));
    await mrow.scrollIntoViewIfNeeded(); await m.screenshot({ path: SH + "supplier-rollup-390-expanded.png" });
    await m.goto(BASE + "/hub/bills"); await sleep(600);
    await m.locator('#view-sub tr.roll', { hasText: "103 Granite Ridge" }).first().click(); await sleep(300);
    check("390 px: Unpaid Bills with a row open fits", (await overflow(m)) <= 0);
    await m.screenshot({ path: SH + "supplier-bills-390-expanded.png" });
    // ---------------- 4. the draw draft ----------------
    await openTab(o, "invoices");
    await o.locator("#btn-prep-draw").click(); await sleep(900);
    const pv = await o.locator("#dd-overlay").innerText();
    check("Prepare next draw: each supplier invoice is its own line", /8800001/.test(pv) && /8800002/.test(pv) && /RH-1\/6/.test(pv), pv.slice(0, 400));
    await o.locator("#dd-overlay details.dd-skip > summary").click().catch(() => {}); await sleep(200);
    const sk = await o.locator("#dd-overlay details.dd-skip").innerText().catch(() => "");
    check("…none is left off as \"billed by monthly statement\"", !/statement/i.test(sk), sk.slice(0, 200));
    check("…the old paid supplier invoice is left off (over 60 days, nothing owed)", /8700001[\s\S]*60 days|60 days[\s\S]*8700001/.test(sk), sk.slice(0, 300));
    await o.locator("#dd-overlay [data-dd-create]").click();
    const draft = await waitFor(() => H.rows("draws", "data ? 'prepared'")[0], 10000);
    check("…the draft lists the three invoices", draft && ["sup-ace-hardware-rh-1-6", "sup-builders-firstsource-8800001", "sup-builders-firstsource-8800002"].every((i) => draft.data.lines.some((l) => l.invoiceId === i)), JSON.stringify(draft && draft.data.lines.map((l) => l.invoiceId)));
    await sleep(800);
    const [dl] = await Promise.all([o.waitForEvent("download", { timeout: 30000 }), o.locator("[data-dd-backup]").click()]);
    const pdf = await dl.path();
    let pages = 0; try { pages = Number((/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [pdf]).toString()) || [])[1]); } catch (e) { pages = -1; }
    let text = ""; try { text = execFileSync("pdftotext", ["-layout", pdf, "-"]).toString(); } catch (e) {}
    check("…the supporting-invoices PDF holds every page (2 + 1 + 1 pictures), none missing", (pages === -1 || pages >= 4) && !/No invoice file|Couldn't add/.test(text), `pages ${pages}`);
    await o.locator("#dd-overlay [data-dd-close]").first().click().catch(() => {});

    check("No page errors", ![o, f, m].some((p) => p.errs.length), [o, f, m].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  } finally {
    restore();
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
