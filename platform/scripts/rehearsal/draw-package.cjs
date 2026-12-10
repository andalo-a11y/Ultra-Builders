// Rehearsal: the draw package builder (owner-approved design 2026-12-10; src/hub/drawpackage.ts, 0050). MADE-UP data:
// fake invoices and files drawn here (a 140-page PDF, small PDFs, a picture, a password-protected PDF, a broken one).
// Loan Draws → "Create draw" (owner/admin/office; not on All Projects) → a checklist by block (Overhead, Labor,
// Subcontractors, Materials by supplier with tick-all) → the draft: rates (no default; the last sent draw's rates as a
// hint; a soft warning under $40/h), rows moved between blocks and reordered, optional summary sheets and loose files →
// "Build PDFs": the draw sheet PDF and the Supporting Invoices PDF (+ one combined), uploaded and attached to the DRAFT
// (the ones with LABOR SUPPORT office-only, 0050). Checks page order, dividers, summary sheets, the materials one-line
// roll-up and per-trade crew line, sizes, rebuild replaces (old files forgotten), status never leaves draft; field
// staff with the money switch read the draft but never the LABOR SUPPORT PDF; another project's file is refused; phone
// width; Spanish.
require("./media-guard.cjs");
const fs = require("fs"), path = require("path"), os = require("os");
const { execFileSync } = require("child_process");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sql, lit, sleep, days, row, rows, waitFor, openTab, login } = H;
const { check, done } = H.suite("draw-package");
const D = (id) => `projects/${PROJ}/draws/${id}`, I = (id) => `projects/${PROJ}/invoices/${id}`, P = `projects/${PROJ}`;
const V = "Rehearsal DP ";
const SENT = days(-20);
const panel = (p) => p.locator("#dd-overlay");
const FIELD = () => sql("select id from auth.users where email = 'field@rehearsal.test'");
const NOTE = "Rehearsal DP crew hours";
const PARK = "rehearsal_dp_parked:";
const park = () => sql(`update public.time_entries set project_ref = ${lit(PARK)} || project_ref where company_id = '${CO_ID}' and project_ref = ${lit(PROJ)} and notes is distinct from ${lit(NOTE)}`);
const unpark = () => sql(`update public.time_entries set project_ref = substr(project_ref, ${PARK.length + 1}) where company_id = '${CO_ID}' and project_ref like ${lit(PARK + "%")}`);
const shift = (ago, h) => sql(`insert into public.time_entries(company_id, user_id, project_ref, project_name, clock_in, clock_out, notes, approved_at)
  values ('${CO_ID}', '${FIELD()}', ${lit(PROJ)}, '103 Granite Ridge', now() - interval '${ago} days', now() - interval '${ago} days' + interval '${h} hours', ${lit(NOTE)}, now())`);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dpk-"));
function pdfText(f) { try { return execFileSync("pdftotext", ["-layout", f, "-"]).toString(); } catch (e) { return null; } }
function pdfPages(f) { try { return Number((/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString()) || [])[1]); } catch (e) { return null; } }
async function setField(p, sel, v) { await p.fill(sel, v); await p.press(sel, "Tab"); await sleep(800); }

// ---- made-up files ----
async function fakePdf(title, pages) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let k = 1; k <= pages; k++) { const p = doc.addPage([612, 792]); p.drawText(`${title} page ${k} of ${pages} (made up)`, { x: 60, y: 700, size: 16, font }); }
  return Buffer.from(await doc.save());
}
// a PDF whose trailer names an /Encrypt dictionary (password-protected): pdf-lib reports isEncrypted
function encryptedPdf() {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
    "<< /Filter /Standard /V 1 /R 2 /O (0123456789abcdef0123456789abcdef) /U (0123456789abcdef0123456789abcdef) /P -4 >>"];
  let out = "%PDF-1.4\n", offs = [];
  objs.forEach((o, k) => { offs.push(out.length); out += `${k + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [<00112233445566778899aabbccddeeff> <00112233445566778899aabbccddeeff>] >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
const broken = () => Buffer.from("%PDF-1.4\nthis is not really a PDF (made up)\n%%EOF\n");
const png = () => fs.readFileSync(path.join(__dirname, "photo.png"));
// upload as the signed-in person, through the page's own uploader (money files, like an invoice's)
const upload = (p, name, type, buf) => p.evaluate(async ([name, type, b64]) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const a = await window.claude.use("assets"); const r = await a.upload(new File([bytes], name, { type }), { money: true });
  return { id: r.id, url: "/_blob/" + r.id, kind: "invoice", name, contentType: type };
}, [name, type, buf.toString("base64")]);
const blobGet = async (p, id) => { const r = await p.request.get(H.BASE + "/_blob/" + id, { maxRedirects: 5 }); return { status: r.status(), buf: r.ok() ? await r.body() : null }; };

(async () => {
  const keepDraws = H.snapshot("draws"), keepInv = H.snapshot("invoices"), keepProj = sql(`select data::text from hub_docs where company_id = '${CO_ID}' and path = ${lit(P)}`);
  H.wipe("draws"); H.wipe("invoices");
  // budget categories (made up) for the summary sheets; no billing rates saved (no default: Needs input)
  const cats = [{ id: "dpc-elec", name: "Electrical", budget: 20000 }, { id: "dpc-plumb", name: "Plumbing", budget: 0 }, { id: "dpc-mat", name: "Materials", budget: 10000 }, { id: "dpc-site", name: "Site Work", budget: 5000 }];
  sql(`update hub_docs set data = (data - 'drawSettings') || jsonb_build_object('categories', ${lit(JSON.stringify(cats))}::jsonb) where company_id = '${CO_ID}' and path = ${lit(P)}`);
  sql(`delete from public.time_entries where notes = ${lit(NOTE)}`);
  unpark(); park();
  H.seed("draws", "dp_d1", { number: 1, status: "submitted", requestedDate: SENT, requestedAmount: 1200, laborRatesUsed: { carpentry: 75, general: 50, cleaning: 50 }, createdAt: new Date().toISOString() });
  H.seed("invoices", "dp_old", { vendor: V + "Electric", invoiceNo: "E-0", invoiceDate: days(-25), amount: 1000, category: "dpc-elec", drawId: "dp_d1", paidAmount: 1000, attachments: [] });
  shift(5, 8);
  const b = await H.chromium.launch();
  const made = [];
  try {
    const o = await login(b, "owner");
    await openTab(o, "draws");
    await o.waitForFunction(() => window.claude && window.__hubAPI && window.__hubAPI.pid, null, { timeout: 60000 });
    // ---- the files (made up), uploaded by the owner ----
    const F = {};
    F.big = await upload(o, "electric-140.pdf", "application/pdf", await fakePdf("Rehearsal DP Electric invoice", 140));
    F.bruin = await upload(o, "bruin.pdf", "application/pdf", await fakePdf("Bruin Waste invoice", 1));
    F.eas = await upload(o, "eas.pdf", "application/pdf", await fakePdf("EAS Framing invoice", 1));
    F.ace = await upload(o, "ace.pdf", "application/pdf", await fakePdf("Ace Hardware invoice", 2));
    F.bfs = await upload(o, "bfs.png", "image/png", png());
    F.mont = await upload(o, "montrose.pdf", "application/pdf", await fakePdf("Montrose Millwork invoice", 1));
    F.enc = await upload(o, "locked.pdf", "application/pdf", encryptedPdf());
    F.bad = await upload(o, "broken.pdf", "application/pdf", broken());
    F.paint = await upload(o, "paint.pdf", "application/pdf", await fakePdf("Rehearsal DP Paint invoice", 1));
    check("Made-up files uploaded (140-page PDF, PDFs, a picture, a password-protected and a broken PDF)", Object.values(F).every((f) => /^[0-9a-f]{32}$/.test(f.id)), JSON.stringify(Object.keys(F)));
    const INV = [
      ["dp_bruin", { vendor: "Bruin Waste", invoiceNo: "BW-1", invoiceDate: days(-10), amount: 350, attachments: [F.bruin], link: "https://qbo.intuit.com/app/bill?txnId=91" }],
      ["dp_eas", { vendor: "EAS Framing", invoiceNo: "W50", invoiceDate: days(-9), amount: 4000, attachments: [F.eas] }],
      ["dp_elec", { vendor: V + "Electric", invoiceNo: "E-1", invoiceDate: days(-8), amount: 2500, category: "dpc-elec", attachments: [F.big] }],
      ["dp_plumb", { vendor: V + "Plumbing", invoiceNo: "P-1", invoiceDate: days(-7), amount: 800, category: "dpc-plumb", attachments: [F.enc], notInQb: true }],
      ["dp_paint", { vendor: V + "Paint", invoiceNo: "PT-1", invoiceDate: days(-7), amount: 120, category: "dpc-site", attachments: [F.paint] }],
      ["dp_drywall", { vendor: V + "Drywall", invoiceNo: "DW-1", invoiceDate: days(-6), amount: 640, category: "dpc-site", attachments: [F.bad] }],
      ["dp_nofile", { vendor: V + "Insulation", invoiceNo: "IN-1", invoiceDate: days(-6), amount: 90, category: "dpc-site", attachments: [] }],
      ["dp_bfs", { vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "9100001", invoiceDate: days(-5), amount: 1500.5, category: "dpc-mat", attachments: [F.bfs], supplierSource: { kind: "quickbooks", billId: "77" } }],
      ["dp_mont", { vendor: "Montrose Millwork", supplierGroup: "Montrose Millwork", invoiceNo: "MM-4", invoiceDate: days(-4), amount: 499.5, category: "dpc-mat", attachments: [F.mont] }],
      ["dp_ace", { vendor: "Ace Hardware", supplierGroup: "Ace Hardware", invoiceNo: "A-12", invoiceDate: days(-3), amount: 60, category: "dpc-mat", attachments: [F.ace] }],
      ["dp_hold", { vendor: V + "Glass", invoiceNo: "G-1", invoiceDate: days(-3), amount: 75, billStatus: "hold", category: "dpc-site", attachments: [F.paint] }],
    ];
    for (const [id, d] of INV) H.seed("invoices", id, { ...d, createdAt: new Date().toISOString() });
    await o.reload(); await o.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {}); await sleep(1500);
    await H.tab(o, "draws"); await sleep(800);

    // ---- Loan Draws: "Create draw" (not on All Projects) ----
    const cb = o.locator("#btn-create-draw");
    check("Owner: 'Create draw' is on the Loan Draws tab", await waitFor(() => cb.isVisible(), 8000));
    await o.evaluate(() => window.__ubDrawDraft("__all", "draws")); await sleep(300);
    check("…hidden on All Projects", (await o.locator("#btn-create-draw").count()) === 0);
    await o.evaluate((p) => window.__ubDrawDraft(p, "draws"), PROJ); await sleep(500);
    await cb.click(); await sleep(900);
    let pv = await panel(o).innerText();
    const heads = await panel(o).locator("tr.pk-bh td").allInnerTexts();
    check("Checklist in blocks: Overhead, Labor, Subcontractors, Materials", heads.map((h) => h.split(/\s/)[0]).join(",") === "Overhead,Labor,Subcontractors,Materials", heads.join(" | "));
    const blockOf = (id) => panel(o).locator(`tr.pk-r[data-pk-id="${id}"]`).getAttribute("data-pk-b");
    check("Bruin in Overhead; EAS Framing in Labor (our crew, never a sub); Electric in Subcontractors",
      (await blockOf("dp_bruin")) === "overhead" && (await blockOf("dp_eas")) === "labor" && (await blockOf("dp_elec")) === "subs");
    check("Materials grouped by supplier: Montrose Millwork under Builders FirstSource (2 invoices), Ace Hardware",
      (await panel(o).locator('tr.pk-r[data-pk-s="Builders FirstSource"]').count()) === 2 && (await panel(o).locator('tr.pk-r[data-pk-s="Ace Hardware"]').count()) === 1 && /Builders FirstSource\s+2 · \$2,000\.00/.test(pv), pv.slice(0, 500));
    check("Row warnings: no file, not in QuickBooks, QuickBooks not checked", /No file/.test(await panel(o).locator('tr[data-pk-id="dp_nofile"]').innerText()) && /Not in QuickBooks/.test(await panel(o).locator('tr[data-pk-id="dp_plumb"]').innerText()) && /QuickBooks not checked/.test(await panel(o).locator('tr[data-pk-id="dp_paint"]').innerText()) && !/QuickBooks/.test(await panel(o).locator('tr[data-pk-id="dp_bfs"]').innerText()));
    check("Each row: vendor, #, date, amount and the file to open", /PT-1/.test(await panel(o).locator('tr[data-pk-id="dp_paint"]').innerText()) && (await panel(o).locator('tr[data-pk-id="dp_paint"] a.pk-open').getAttribute("href")) === F.paint.url);
    // supplier tick-all off and on; one row off
    await panel(o).locator('input[data-pk-sup="Ace Hardware"]').uncheck(); await sleep(300);
    check("Supplier tick-all: Ace Hardware's invoices come off", !(await panel(o).locator('input[data-pk-pick="dp_ace"]').isChecked()));
    await panel(o).locator('input[data-pk-sup="Ace Hardware"]').check(); await sleep(300);
    check("…and back on", await panel(o).locator('input[data-pk-pick="dp_ace"]').isChecked());
    await panel(o).locator('input[data-pk-pick="dp_nofile"]').uncheck(); await sleep(300);
    // "Left off" with Add anyway
    await panel(o).locator("details.dd-skip > summary").click(); await sleep(200);
    check("Left off: the held bill, with Add anyway", /Glass[\s\S]*hold/i.test(await panel(o).locator("details.dd-skip").innerText()));
    await panel(o).locator('[data-pk-addany="dp_hold"]').click(); await sleep(400);
    check("Add anyway puts it on the checklist (Subcontractors)", (await blockOf("dp_hold")) === "subs");
    check("Nothing written by the checklist", rows("draws", "data ? 'prepared'").length === 0);
    await panel(o).locator("[data-dd-create]").click();
    const mk = await waitFor(() => rows("draws", "data ? 'prepared'")[0], 10000);
    const id = mk && mk.id;
    const onIds = mk ? mk.data.lines.map((l) => l.invoiceId).sort() : [];
    check("Create: a DRAFT with the ticked rows only (the unticked one recorded as removed, the added one on)", !!mk && mk.data.status === "draft" && !onIds.includes("dp_nofile") && onIds.includes("dp_hold") && onIds.includes("dp_ace") && (mk.data.removed || []).includes("dp_nofile"), JSON.stringify(onIds));
    await waitFor(() => (row(D(id)) || {}).laborState === "loaded", 15000);
    await sleep(1500);

    // ---- billing rates: no default; last sent draw's rates as a hint; soft warning under $40 ----
    let ed = await panel(o).innerText();
    check("No default billing rate: the boxes are blank", (await panel(o).locator('[id^="dd-rate-"]').evaluateAll((els) => els.map((e) => e.value))).every((v) => v === ""));
    check("Hint from the last sent draw (Draw 1: Carpentry $75, General $50, Cleaning $50)", /Last sent draw \(Draw 1\) billed: Carpentry \$75, General \$50, Cleaning \$50/.test(ed), ed.slice(0, 600));
    await panel(o).locator("select[data-dd-trade]").selectOption("carpentry"); await sleep(1200);
    ed = await panel(o).innerText();
    check("Trade picked, rate blank: Needs input and Build PDFs is blocked", /Billing rate for Carpentry/.test(ed) && (await panel(o).locator("[data-pk-build]").isDisabled()));
    await panel(o).locator("[data-pk-userates]").click();
    check("'Use these' fills the project's rates from the last sent draw", await waitFor(() => (((row(P) || {}).drawSettings || {}).laborRates || {}).carpentry === 75));
    check("Crew: 8 h × $75 = $600.00 (the draft keeps only the total)", await waitFor(() => { const r = row(D(id)) || {}; return r.laborTotal === 600 && !Array.isArray(r.labor); }, 10000));
    await setField(o, "#dd-rate-cleaning", "30");
    check("A billing rate under $40/h: soft warning, not blocked", /Cleaning \$30\/h is below crew pay/.test(await panel(o).innerText()) && !(await panel(o).locator("[data-pk-build]").isDisabled()));
    await setField(o, "#dd-rate-cleaning", "50");

    // ---- move a row to another block; reorder within a block ----
    await panel(o).locator('select[data-pk-block="dp_paint"]').selectOption("overhead");
    check("Paint moved to Overhead", await waitFor(() => ((row(D(id)).lines || []).find((l) => l.invoiceId === "dp_paint") || {}).block === "overhead"));
    await sleep(800);
    const ovIds = async () => panel(o).locator('tbody[data-pk-block-body="overhead"] tr.pk-r').evaluateAll((t) => t.map((x) => x.dataset.pkId));
    const before = await ovIds();
    await panel(o).locator(`[data-pk-up="${before[1]}"]`).click();
    check("Reorder within a block (↑): saved on the draft", await waitFor(() => JSON.stringify(((row(D(id)) || {}).pkgOrder || {}).overhead) === JSON.stringify([before[1], before[0]])), JSON.stringify(before));
    await sleep(800);

    // ---- package options ----
    await setField(o, "#pk-matlbl", "Framing Materials — Draw Two");
    await panel(o).locator("#pk-sum").check(); await sleep(700);
    await panel(o).locator("#pk-bva").check(); await sleep(700);
    await panel(o).locator("#pk-comb").check(); await sleep(700);
    await panel(o).locator("#pk-loose-in").setInputFiles(path.join(__dirname, "photo.png"));
    check("A loose supporting file (picture) is added to the draft", await waitFor(() => ((row(D(id)) || {}).pkgLoose || []).length === 1, 15000));
    await sleep(800);
    await panel(o).locator('select[data-pk-at="0"]').selectOption("labor");
    await waitFor(() => (((row(D(id)) || {}).pkgLoose || [])[0] || {}).at === "labor");
    await sleep(800);
    const opts = (row(D(id)) || {}).pkg || {};
    check("Options saved on the draft (summary, budget vs actual, combined; materials label)", opts.summary && opts.bva && opts.combined && (row(D(id)) || {}).materialsLabel === "Framing Materials — Draw Two");

    // ---- build ----
    let sawProgress = false;
    const t0 = Date.now();
    await panel(o).locator("[data-pk-build]").click();
    const built = await waitFor(async () => { if (!sawProgress) sawProgress = /Adding \d+ of \d+/.test(await o.locator("#pk-prog").innerText().catch(() => "")); const r = row(D(id)) || {}; return (r.packages || []).length === 3 && r; }, 120000, 150);
    check("Build PDFs: progress 'Adding k of n' shown", sawProgress);
    check("…three files attached to the draft: draw sheet, Supporting Invoices, combined", built && JSON.stringify(built.packages.map((p) => p.kind)) === '["sheet","package","combined"]', JSON.stringify(built && built.packages).slice(0, 300));
    check("…the draw is still a DRAFT (never Submitted or Funded)", built && built.status === "draft");
    const pk = (k) => built.packages.find((p) => p.kind === k);
    made.push(...built.packages.map((p) => p.fileId));
    check("…the supporting-invoices and combined PDFs are office-only, the sheet is not (0050)",
      sql(`select string_agg(id || ':' || office_only, ',' order by id) from hub_files where id in (${built.packages.map((p) => lit(p.fileId)).join(",")})`).split(",").every((x) => { const [fid, off] = x.split(":"); return (pk("sheet").fileId === fid) === (off === "false"); }));
    check("…each records pages, bytes, built by, built at, invoice ids", built.packages.every((p) => p.pages > 0 && p.bytes > 0 && p.builtBy && p.builtAt && Array.isArray(p.items)) && pk("package").items.includes("dp_elec"));
    console.log("  built in " + Math.round((Date.now() - t0) / 1000) + " s");
    // the Supporting Invoices PDF
    const g = await blobGet(o, pk("package").fileId);
    const pf = path.join(TMP, "package.pdf"); if (g.buf) fs.writeFileSync(pf, g.buf);
    const pages = g.buf ? pdfPages(pf) : 0, txt = g.buf ? pdfText(pf) : "";
    check("Owner opens the Supporting Invoices PDF", g.status === 200 && g.buf && g.buf.slice(0, 5).toString() === "%PDF-", g.status);
    check("…all 140 pages of the big invoice plus the rest (" + pages + " pages; recorded " + pk("package").pages + ")", pages >= 150 && pages === pk("package").pages && g.buf.length === pk("package").bytes);
    const order = ["RE: SUPPORTING INVOICES", "BILLED TO DATE", "BUDGET VS ACTUAL", "Rehearsal DP Paint invoice page 1", "Bruin Waste invoice page 1", "FRAMING / GC LABOR", "LABOR SUPPORT", "LABOR - EAS FRAMING", "EAS Framing invoice page 1", "Rehearsal DP Electric invoice page 1 of 140", "Rehearsal DP Electric invoice page 140 of 140", "Password-protected PDF, not added", "MATERIALS", "Ace Hardware invoice page 1"];
    let at = -1, miss = "";
    if (txt !== null) for (const w of order) { const k = txt.indexOf(w, at + 1); if (k < 0) { miss = w; break; } at = k; }
    check("Page order: cover → summary sheets → overhead (Paint moved up, then Bruin) → FRAMING / GC LABOR → LABOR SUPPORT → EAS → subs → MATERIALS", txt === null || !miss, miss || "pdftotext missing");
    check("LABOR SUPPORT: one line per trade at the billing rate, then the person's dated hours", txt === null || /Carpentry Labor: 8\.00 h x \$75\.00\/h = \$600\.00/.test(txt));
    check("Password-protected and broken files: a labeled page each, never a crash", txt === null || (/Password-protected PDF, not added:[\s\S]*Plumbing/.test(txt) && /Couldn't add this file:[\s\S]*Drywall/.test(txt)));
    check("Billed-to-date sheet: Electrical budget $20,000.00, previous $1,000.00, this draw $2,500.00, 17.5%; Plumbing budget Needs input", txt === null || (/Electrical\s+\$20,000\.00\s+\$1,000\.00\s+\$2,500\.00\s+\$3,500\.00\s+17\.5%/.test(txt) && /Plumbing\s+Needs input/.test(txt)), (txt || "").slice((txt || "").indexOf("BILLED TO DATE"), (txt || "").indexOf("BILLED TO DATE") + 700));
    check("Budget vs Actual sheet: Materials budget $10,000.00, invoiced $2,060.00", txt === null || /Materials\s+\$10,000\.00\s+\$2,060\.00/.test(txt));
    check("The panel warns about the password-protected and broken files", /password-protected PDF, not added/.test(await panel(o).innerText()) && /couldn't be read/.test(await panel(o).innerText()));
    // the draw sheet PDF
    const sg = await blobGet(o, pk("sheet").fileId), sf = path.join(TMP, "sheet.pdf"); if (sg.buf) fs.writeFileSync(sf, sg.buf);
    const st = sg.buf ? pdfText(sf) : null;
    check("Draw sheet PDF: materials are ONE line ('Framing Materials - Draw Two' $2,060.00), no supplier invoice lines", st === null || (/Framing Materials - Draw Two\s+\$2,060\.00/.test(st) && !/Builders FirstSource|Ace Hardware|Montrose/.test(st)), (st || "").slice(0, 900));
    check("…crew one line per trade ('Carpentry Labor - 8.00 h x $75.00/h' $600.00); EAS under Framing / GC Labor; overhead and subs one line per invoice", st === null || (/Carpentry Labor - 8\.00 h x \$75\.00\/h\s+\$600\.00/.test(st) && /Framing \/ GC Labor[\s\S]*EAS Framing/.test(st) && /Bruin Waste/.test(st) && /Rehearsal DP Electric/.test(st)));
    // combined = sheet + package
    check("Combined PDF = sheet pages + supporting pages", pk("combined").pages === pk("sheet").pages + pk("package").pages);
    const sizeOk = built.packages.every((p) => p.bytes < 20 * 1048576);
    check("Sizes recorded (all under the 20 MB Gmail warning here)", sizeOk, built.packages.map((p) => p.kind + " " + p.bytes).join(", "));

    // ---- rebuild replaces; old files forgotten ----
    const oldIds = built.packages.map((p) => p.fileId);
    await sleep(800);
    await panel(o).locator("#pk-comb").uncheck(); await sleep(800);
    await panel(o).locator("[data-pk-build]").click();
    const re = await waitFor(() => { const r = row(D(id)) || {}; return (r.packages || []).length === 2 && !r.packages.some((p) => oldIds.includes(p.fileId)) && r; }, 120000, 300);
    made.push(...((re && re.packages) || []).map((p) => p.fileId));
    check("Build again: two new files replace the three (combined unticked)", !!re && JSON.stringify(re.packages.map((p) => p.kind)) === '["sheet","package"]');
    check("…the old files are forgotten", await waitFor(() => sql(`select count(*) from hub_files where id in (${oldIds.map(lit).join(",")})`) === "0", 10000));
    check("…still a draft", (row(D(id)) || {}).status === "draft");
    const newPkg = re.packages.find((p) => p.kind === "package"), newSheet = re.packages.find((p) => p.kind === "sheet");

    // ---- another project's file can't be attached (0050) ----
    sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', 'projects/rehearsal-dp-other/invoices/x', 'projects/rehearsal-dp-other/invoices', 'x', ${lit(JSON.stringify({ vendor: "Other", amount: 1, attachments: [F.paint] }))}::jsonb, true, 0) on conflict (company_id, path) do update set data = excluded.data`);
    const wr = await H.apiWrite(o, D(id), "merge", { packages: [...re.packages, { kind: "sheet", fileId: F.paint.id, url: F.paint.url, name: "x.pdf", pages: 1, bytes: 1, items: [] }] });
    check("Attaching another project's file to the draw is refused", wr.status >= 400 && /another project/.test(wr.body) && (row(D(id)).packages || []).length === 2, wr.status + " " + wr.body);
    sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'projects/rehearsal-dp-other/invoices/x'`);

    // ---- field staff with the money switch ----
    sql(`update company_members set money = true where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    try {
      const f2 = await login(b, "field2"); await openTab(f2, "draws");
      check("Field + money switch: no 'Create draw' button", (await f2.locator("#btn-create-draw").count()) === 0);
      const fr = await H.apiRead(f2, `projects/${PROJ}/draws`);
      check("Field + money switch: reads the draft and its totals", fr.status === 200 && (fr.rows || []).some((r) => JSON.stringify(r).includes(id)));
      check("…opens the draw sheet PDF", (await blobGet(f2, newSheet.fileId)).status === 200);
      check("…but never the Supporting Invoices PDF (LABOR SUPPORT, office only)", (await blobGet(f2, newPkg.fileId)).status !== 200);
      await H.tab(f2, "invoices"); await sleep(800); await f2.locator("#btn-prep-draw").click(); await sleep(1500);
      const fp = await panel(f2).innerText();
      check("…the panel: no Build button, the package listed without a link", (await panel(f2).locator("[data-pk-build]").count()) === 0 && /Only owner, admin or office can build/.test(fp) && (await panel(f2).locator(`a[href="${newPkg.url}"]`).count()) === 0, fp.slice(-500));
      const up = await f2.evaluate(async () => { try { const a = await window.claude.use("assets"); await a.upload(new File(["%PDF-1.4\n%%EOF\n"], "x.pdf", { type: "application/pdf" }), { money: true, office: true }); return "accepted"; } catch (e) { return String(e.code || e.message); } });
      check("…can't store an office-only file (refused)", up !== "accepted", up);
      await f2.close();
    } finally {
      sql(`update company_members set money = false where user_id = (select id from auth.users where email = 'field2@rehearsal.test')`);
    }
    const f = await login(b, "field"); await openTab(f, "draws");
    check("Field without the money switch: no button, no files", (await f.locator("#btn-create-draw").count()) === 0 && (await blobGet(f, newSheet.fileId)).status !== 200 && (await blobGet(f, newPkg.fileId)).status !== 200);
    const s = await login(b, "sub");
    check("Sub: neither PDF", (await blobGet(s, newSheet.fileId)).status !== 200 && (await blobGet(s, newPkg.fileId)).status !== 200);

    // ---- phone width ----
    await o.setViewportSize({ width: 390, height: 844 }); await sleep(800);
    const wide = await o.evaluate(() => { const b = document.querySelector("#dd-overlay .dd-box"); if (!b) return {over: 999, what: []};
      const lim = b.getBoundingClientRect().right + 2, what = [];
      b.querySelectorAll("*").forEach((e) => { const r = e.getBoundingClientRect(); if (r.right > lim && e.children.length < 3) what.push(e.tagName + "." + e.className + " " + Math.round(r.width)); });
      const t = [...b.querySelectorAll("table.dd-t")].find((x) => x.getBoundingClientRect().width > 400); if (t) { let e = t; while (e && e !== b) { what.unshift(e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().width) + " " + getComputedStyle(e).display); e = e.parentElement; } what.unshift("vw " + innerWidth); }
      return {over: b.scrollWidth - b.clientWidth, what: what.slice(0, 8)}; });
    check("Phone (390 px): the panel fits (no sideways scroll of the box)", wide.over <= 2, JSON.stringify(wide));
    await o.screenshot({ path: H.SH + "draw-package-phone.png", fullPage: false });
    await o.setViewportSize({ width: 1300, height: 900 });

    // ---- Spanish ----
    sql(`update profiles set lang = 'es' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
    try {
      const of = await login(b, "office"); await openTab(of, "draws");
      check("Spanish: the button reads 'Abrir borrador del cobro'", await waitFor(async () => /Abrir borrador del cobro/.test(await of.locator("#btn-create-draw").innerText().catch(() => "")), 8000));
      await of.locator("#btn-create-draw").click(); await sleep(1500);
      const es = await panel(of).innerText();
      check("…the package section is in Spanish", /Paquete del cobro/.test(es) && /Tarifas de cobro de este proyecto/.test(es) && /Gastos generales|Mano de obra|Subcontratistas|Materiales/.test(es), es.slice(-600));
      await of.close();
    } finally {
      sql(`update profiles set lang = 'en' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
    }
    check("No draw was ever set to submitted or funded by the app", rows("draws").filter((r) => r.id !== "dp_d1" && r.data.status !== "draft").length === 0 && row(D("dp_d1")).status === "submitted");
    await o.screenshot({ path: H.SH + "draw-package.png" });
    check("No page errors", !o.errs.length, o.errs.join(" | ").slice(0, 300));
  } finally {
    H.wipe("draws"); H.wipe("invoices");
    for (const r of keepDraws) H.seed("draws", r.id, r.data);
    for (const r of keepInv) H.seed("invoices", r.id, r.data);
    if (keepProj) sql(`update hub_docs set data = ${lit(keepProj)}::jsonb where company_id = '${CO_ID}' and path = ${lit(P)}`);
    sql(`delete from public.time_entries where notes = ${lit(NOTE)}`);
    unpark();
    await b.close();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
