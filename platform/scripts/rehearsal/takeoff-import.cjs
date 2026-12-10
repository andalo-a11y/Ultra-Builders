// Rehearsal: "Upload a completed takeoff" on Estimate / Takeoff (migration 0051; DATA-MAP §8al; owner OK 2026-12-10).
// MADE-UP files only (a made-up lumber-yard CSV, our own exported workbook, a made-up quote PDF). Hub project 103-granite-ridge.
//   - Owner, desktop: the "Upload a completed takeoff" button → the CSV → "Read the file" → the column check (first rows,
//     every column, remember) → Import → "Open the new estimate": source upload, PM review, every line traced to its row,
//     supplier prices pending in the cost book's Review; the estimate shows the flagged-lines banner.
//   - The same CSV again: the columns are remembered for that source.
//   - Our own workbook (exported from that estimate) comes back with no column step and the same lines.
//   - A dropped PDF offers both choices (plans → AI takeoff, or import); "import" keeps it as a reference.
//   - Roles: office can; field (with or without money), sub, outsider can't (API 403, no button). Spanish words.
//   - iPhone 390 / iPad 810 / desktop 1300: the column check fits the screen.
//   . <work dir>/env.sh && node scripts/rehearsal/takeoff-import.cjs        (PLAN_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.PLAN_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge";
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);
const TAG = "(made up rehearsal import)";
fs.mkdirSync(SH, { recursive: true });

const CSV = Buffer.from([
  "Made-Up Lumber Co. " + TAG, "Quote #,Q-77001", "Quote Date:,11/02/2026", "Valid until,2027-12-31", "",
  "Item #,Description,Qty,UOM,Price,Per,Extended",
  "FRAMING", "2416SPF,2x4x16 SPF #2 stud,120,EA,9.50,EA,1140.00", "2610DF,2x6x10 DF #2,80,EA,912.00,MBF,730.08",
  "OSB716,OSB 7/16 4x8 sheathing,60,EA,18.25,EA,1200.00", "HU26,Simpson HU26 hanger,40,EA,,EA,",
  ",Subtotal,,,,,4070.08", ",Sales tax,,,,,300.00", ",Total,,,,,4370.08", ""].join("\r\n"));
function quotePdf() {
  const c = "BT /F1 14 Tf 60 700 Td (Made-Up Window Co. - Quotation 88120 - MADE UP) Tj ET BT /F1 12 Tf 60 660 Td (W1 Casement window 30x48  6 EA  840.00  5040.00) Tj ET";
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${c.length} >>\nstream\n${c}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out);
}
function cleanup() {
  const tk = sql(`select coalesce(string_agg(id::text, ','), '') from takeoffs where company_id = '${CO}' and source = 'upload'`).split(",").filter(Boolean);
  if (tk.length) sql(`delete from takeoffs where id in (${tk.map((x) => `'${x}'`).join(",")})`);
  sql(`delete from takeoff_jobs where company_id = '${CO}' and (name like '%rehearsal import%' or name like 'Made-up window quote%')`);
  sql(`delete from cost_observations where company_id = '${CO}' and source_ref like 'upload:%'`);
  sql(`delete from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/%' and data->>'notes' = 'Uploaded on Estimate / Takeoff (read with AI)'`);
  sql(`delete from takeoff_import_maps where company_id = '${CO}'`);
  sql(`delete from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/%' and (data->>'notes' = 'Uploaded on Estimate / Takeoff' or data->>'notes' = 'Quantity takeoff uploaded on Estimate / Takeoff')`);
  // the uploaded files themselves (all made up; named only by this suite)
  const files = `select id from hub_files where company_id = '${CO}' and (name = 'Made-up lumber quote Q-77001.csv' or name like '%(rehearsal import)%')`;
  sql(`delete from storage.objects where bucket_id = 'hub-files' and name in (select '${CO}/' || id from (${files}) f)`);
  sql(`delete from hub_files where id in (${files})`);
}
async function login(b, who, view = { width: 1300, height: 900 }) {
  const phone = view.width < 500;
  const c = await b.newContext(phone ? { viewport: view, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: view, deviceScaleFactor: 1, hasTouch: view.width < 1000 });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(300);
  return p;
}
const text = async (p) => (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
const shot = (p, name) => p.screenshot({ path: SH + name + ".png", fullPage: false }).catch(() => {});
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(400); } return false; };
const post = (p, body) => p.evaluate((b) => fetch("/api/estimator/import", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })
  .then((r) => r.json().then((j) => ({ status: r.status, j }))), body);
async function openTakeoff(p) {
  await p.goto(BASE + `/hub/estimate?view=takeoff&project=${REF}`); await p.waitForLoadState("networkidle").catch(() => {});
  return waitFor(async () => (await p.locator("#imp-upload").count()) === 1, 15000);
}
async function pick(p, name, buf, type) { await p.locator("#imp-upload input[type=file]").setInputFiles({ name, mimeType: type, buffer: buf }); }
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const b = await chromium.launch();
  let saved = null;
  try {
    cleanup();
    // the AI read needs a website project for the Hub project (another suite may already have opened one)
    if (sql(`select count(*) from projects where company_id = '${CO}' and hub_ref = '${REF}'`) === "0") {
      saved = { ref: sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`) };
      sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
    }
    const owner = await login(b, "owner");
    // ---------- the button, the CSV, the column check, Import ----------
    check("Owner: \"Upload a completed takeoff\" is on Estimate / Takeoff", await openTakeoff(owner), (await text(owner)).slice(0, 200));
    await pick(owner, "Made-up lumber quote Q-77001.csv", CSV, "text/csv");
    check("Owner: the import card asks which job (this project picked)", await waitFor(async () => /Granite|103/i.test(await owner.locator("#ai-chosen").innerText()), 8000), await owner.locator("#ai-drop").innerText().catch(() => ""));
    await owner.locator("#imp-go").click();
    const mapUp = await waitFor(async () => (await owner.locator("#imp-map").count()) === 1, 40000);
    check("Owner: \"Read the file\" shows the column check with the first rows", mapUp && (await owner.locator("#imp-map tbody tr").count()) >= 5, await owner.locator("#ai-drop").innerText().catch(() => ""));
    check("Owner: columns guessed (description = B, quantity = C, price per = F) and the quote facts shown",
      (await owner.locator('#imp-map select[name="col-description"]').inputValue()) === "2" && (await owner.locator('#imp-map select[name="col-qty"]').inputValue()) === "3"
      && (await owner.locator('#imp-map select[name="col-price_uom"]').inputValue()) === "6" && /Q-77001/.test(await owner.locator("#imp-map").innerText()));
    check("Owner: the CSI division guessed as 06 (framing) and \"Remember these columns\" on",
      (await owner.locator('#imp-map input[name="default_div"]').inputValue()) === "06" && await owner.locator('#imp-map input[name="remember"]').isChecked());
    await owner.locator('#imp-map input[name="vendor"]').fill("Made-Up Lumber Co.");
    await owner.locator('#imp-map input[name="label"]').fill("Made-Up Lumber quotes");
    await shot(owner, "import-map-desktop");
    check("Desktop: the column check fits the screen", await fits(owner));
    await owner.locator("#imp-go").click();
    const done = await waitFor(async () => (await owner.locator("#imp-open").count()) === 1, 40000);
    check("Owner: Import → \"Open the new estimate\" with the counts", done && /Imported: 4 lines, 3 flagged, 1 need input/.test(await owner.locator("#ai-drop").innerText()), await owner.locator("#ai-drop").innerText().catch(() => ""));
    const tid = (await owner.locator("#imp-open").getAttribute("href") || "").split("id=")[1];
    const t = JSON.parse(sql(`select row_to_json(x) from (select source, status, name, facts->'import'->>'quote_no' q, (select count(*) from takeoff_lines l where l.takeoff_id = t.id) n,
      (select count(*) from takeoff_lines l where l.takeoff_id = t.id and l.trace->'src'->>'row' is not null) traced from takeoffs t where id = '${tid}') x`) || "{}");
    check("DB: a NEW estimate, source upload, PM review, 4 lines each traced to its row, quote no. kept", t.source === "upload" && t.status === "pm_review" && t.n === 4 && t.traced === 4 && t.q === "Q-77001", JSON.stringify(t));
    check("DB: supplier prices are pending quotes in the cost book's Review (never accepted)", sql(`select count(*) || ':' || bool_and(status = 'pending' and source_kind = 'quote') from cost_observations where company_id = '${CO}' and source_ref like 'upload:%'`) === "3:true");
    check("DB: the CSV is on a new Estimates & Proposals record (money) that links the estimate",
      sql(`select count(*) from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/estimates/est_%' and money and data->>'takeoffId' = '${tid}'`) === "1");
    check("DB: the columns are remembered", sql(`select count(*) from takeoff_import_maps where company_id = '${CO}' and label = 'Made-Up Lumber quotes'`) === "1");
    await owner.locator("#imp-open").click(); await owner.waitForLoadState("networkidle").catch(() => {});
    check("Estimate: the banner names the file and the flagged lines", /Uploaded from Made-up lumber quote Q-77001\.csv\. 3 of 4 lines are flagged/.test(await text(owner)), (await text(owner)).slice(0, 300));
    await shot(owner, "import-estimate-banner");

    // ---------- the same CSV again: the columns are remembered ----------
    await openTakeoff(owner);
    await pick(owner, "Made-up lumber quote Q-77001.csv", CSV, "text/csv");
    await owner.locator("#imp-go").click();
    await waitFor(async () => (await owner.locator("#imp-map").count()) === 1, 40000);
    check("Second upload: \"Columns remembered from Made-Up Lumber quotes\" and the vendor filled", /Columns remembered from "Made-Up Lumber quotes"/.test(await owner.locator("#imp-map").innerText())
      && (await owner.locator('#imp-map input[name="vendor"]').inputValue()) === "Made-Up Lumber Co.");

    // ---------- our own workbook: export → upload → same lines, no column step ----------
    const x = await owner.request.get(BASE + `/api/estimator/export?id=${tid}&kind=xlsx`);
    const wb = Buffer.from(await x.body());
    check("Own workbook: exported", x.ok() && wb.slice(0, 2).toString() === "PK", x.status());
    await openTakeoff(owner);
    await pick(owner, "Made-up estimate (rehearsal import).xlsx", wb, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await owner.locator("#imp-go").click();
    const own = await waitFor(async () => (await owner.locator("#imp-open").count()) === 1, 60000);
    check("Own workbook: imported straight away (no column step)", own && (await owner.locator("#imp-map").count()) === 0, await owner.locator("#ai-drop").innerText().catch(() => ""));
    const tid2 = (await owner.locator("#imp-open").getAttribute("href") || "").split("id=")[1];
    const same = sql(`select count(*) from (select line_id, csi, description, qty, unit, rate_cents, basis, cost_source, confidence from takeoff_lines where takeoff_id = '${tid}'
      except select line_id, csi, description, qty, unit, rate_cents, basis, cost_source, confidence from takeoff_lines where takeoff_id = '${tid2}') d`);
    check("Own workbook: the same lines come back (round trip)", own && same === "0" && sql(`select count(*) from takeoff_lines where takeoff_id = '${tid2}'`) === "4", same);

    // ---------- a dropped PDF: both choices; "import" keeps it as a reference ----------
    await openTakeoff(owner);
    await owner.evaluate((b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const dt = new DataTransfer(); dt.items.add(new File([u], "Made-up window quote 88120 (rehearsal import).pdf", { type: "application/pdf" }));
      const z = document.getElementById("ai-dz-plan"); z.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }));
      z.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); }, quotePdf().toString("base64"));
    const choice = await waitFor(async () => (await owner.locator("#imp-as-plans").count()) === 1 && (await owner.locator("#imp-as-import").count()) === 1, 20000);
    check("Shared drop zone: a PDF asks \"Plans — do an AI takeoff\" or \"A finished takeoff or quote — import it\"", choice, await owner.locator("#ai-drop").innerText().catch(() => ""));
    await shot(owner, "import-pdf-choice");
    await owner.locator("#imp-as-import").click();
    await waitFor(async () => (await owner.locator('input[name="imp-how"][value="reference"]').count()) === 1, 8000);
    await owner.locator("#imp-go").click();
    const ref = await waitFor(async () => (await owner.locator("#imp-open").count()) === 1, 40000);
    const tid3 = ref ? (await owner.locator("#imp-open").getAttribute("href") || "").split("id=")[1] : "";
    check("PDF: kept as a reference (a new estimate, no lines, the PDF linked)", ref && sql(`select (select count(*) from takeoff_lines where takeoff_id = t.id) || ':' || cardinality(plan_file_ids) || ':' || (facts->'import'->>'reference') from takeoffs t where id = '${tid3}'`) === "0:1:true");

    // ---------- Phase B: "Read it with AI" — the PDF goes to the scheduled takeoff session (a fake worker run here) ----------
    const others = sql(`select count(*) from takeoff_jobs where company_id = '${CO}' and status in ('queued', 'running')`);
    await openTakeoff(owner);
    await pick(owner, "Made-up window quote 88120 (rehearsal import).pdf", quotePdf(), "application/pdf");
    const aiOpt = await waitFor(async () => (await owner.locator('input[name="imp-how"][value="ai"]').count()) === 1, 10000);
    check("PDF: \"Read it with AI\" is offered once 0051 section 4 is in", aiOpt, await owner.locator("#ai-drop").innerText().catch(() => ""));
    await owner.locator('input[name="imp-how"][value="ai"]').check().catch(() => {});
    await owner.locator("#imp-go").click();
    const queued = await waitFor(async () => /queued|cola/i.test(await owner.locator("#ai-drop").innerText()), 40000);
    const xj = JSON.parse(sql(`select coalesce(row_to_json(x)::text, '{}') from (select id, kind, status, plan_doc, plan_file from takeoff_jobs where company_id = '${CO}' and project_ref = '${REF}' and kind = 'extract' order by created_at desc limit 1) x`) || "{}");
    check("PDF read with AI: queued as an AI job (kind extract) on a new Estimates & Proposals record", queued && xj.kind === "extract" && xj.status === "queued" && /^est_/.test(xj.plan_doc || ""), JSON.stringify(xj));
    await shot(owner, "import-ai-queued");
    if (xj.id && others === "0") {
      const path = require("path"), W = fs.mkdtempSync(path.join(DIR, "extract-"));
      const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
      const WORKER = path.join(__dirname, "..", "takeoff-worker.mjs");
      const worker = (...a) => { try { return { ok: true, out: execFileSync("node", [WORKER, ...a], { env, encoding: "utf8" }) }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
      const nx = worker("next", "--out", W);
      const job = fs.existsSync(path.join(W, "job.json")) ? JSON.parse(fs.readFileSync(path.join(W, "job.json"), "utf8")) : {};
      check("Worker: claims the AI read, downloads the PDF and its page text", nx.ok && job.id === xj.id && job.kind === "extract" && job.extract && job.extract.text_pages.includes(1), nx.out.slice(0, 300));
      const line = (o = {}) => ({ line_id: "P07-001", csi: "08 50 00", category: "Windows", description: "W1 Casement window 30x48 (made up)", qty: 6, unit: "EA", rate_cents: 84000,
        basis: "material", cost_source: "MARKET", confidence: "med", source_note: "MARKET | Made-Up Window Co. | Quotation 88120 | p.1", plan_ref: "Quotation 88120 p.1",
        trace: { src: { file: xj.plan_file, page: 1, text: "W1 Casement window 30x48  6 EA  840.00  5040.00", checked: "text" } }, ...o });
      fs.writeFileSync(path.join(W, "bad.json"), JSON.stringify({ lines: [line({ qty: 8 })] }));
      fs.writeFileSync(path.join(W, "good.json"), JSON.stringify({ lines: [line()], notes: [], observations: [{ source_ref: `upload:${xj.plan_file} p.1`, line_no: 1, line_hash: "a1".repeat(32),
        vendor: "Made-Up Window Co.", observed_on: "2026-12-01", description: "W1 Casement window 30x48 (made up)", qty: 6, unit_raw: "EA", unit: "EA", unit_cost: 840, line_total: 5040, confidence: "medium" }] }));
      const bad = worker("finish-extract", xj.id, path.join(W, "bad.json"), "--dir", W);
      check("Worker: a quantity that isn't on the page is refused before anything is written", !bad.ok && /quantity 8 isn't on page 1/.test(bad.out), bad.out.slice(0, 300));
      const fin = worker("finish-extract", xj.id, path.join(W, "good.json"), "--dir", W);
      const tk = JSON.parse(sql(`select coalesce(row_to_json(x)::text, '{}') from (select t.id, t.source, t.status, (t.facts->'import'->>'ai') ai, l.trace->'src'->>'page' page, l.qty, l.rate_cents
        from takeoff_jobs j join takeoffs t on t.id = j.takeoff_id join takeoff_lines l on l.takeoff_id = t.id where j.id = '${xj.id}' and j.status = 'done') x`) || "{}");
      check("Worker: the read becomes a NEW estimate (upload, PM review), each line on its page", fin.ok && tk.source === "upload" && tk.status === "pm_review" && tk.ai === "true" && tk.page === "1" && Number(tk.qty) === 6 && Number(tk.rate_cents) === 84000, fin.out.slice(0, 300) + JSON.stringify(tk));
      check("Worker: the supplier's price is pending in the cost book Review; the record links the estimate",
        sql(`select count(*) from cost_observations where company_id = '${CO}' and line_hash = '${"a1".repeat(32)}' and status = 'pending'`) === "1"
        && sql(`select data->>'takeoffId' from hub_docs where company_id = '${CO}' and path = 'projects/${REF}/estimates/${xj.plan_doc}'`) === tk.id);
      fs.rmSync(W, { recursive: true, force: true });
    } else if (xj.id) check("Worker: no other takeoff was waiting (the fake worker would claim it)", false, others);

    // ---------- roles ----------
    const office = await login(b, "office");
    check("Office: has the button", await openTakeoff(office));
    for (const who of ["field", "field2", "sub"]) {
      const p = await login(b, who);
      await p.goto(BASE + "/hub/estimate?view=takeoff").catch(() => {}); await p.waitForLoadState("networkidle").catch(() => {});
      const r = await post(p, { action: "read", file: "0".repeat(32) });
      check(`${who}: no button and the import API refuses`, (await p.locator("#imp-upload").count()) === 0 && r.status >= 400 && r.status < 500, JSON.stringify(r));
      await p.context().close();
    }
    // another company's owner: has the button for his own company, but can't read or import Ultra's file
    const csvFile = sql(`select facts->'import'->>'file' from takeoffs where id = '${tid}'`);
    { const p = await login(b, "outsider");
      await p.goto(BASE + "/hub/estimate?view=takeoff").catch(() => {}); await p.waitForLoadState("networkidle").catch(() => {});
      const r1 = await post(p, { action: "read", file: csvFile }), r2 = await post(p, { action: "import", project: REF, file: csvFile, name: "x", mapping: {} });
      check("Another company's owner can't read or import our uploaded file", /^[0-9a-f-]{32,36}$/.test(csvFile) && r1.status >= 400 && r2.status >= 400 && !JSON.stringify(r1.j).includes("Lumber"), JSON.stringify([r1, r2]));
      check("…and nothing was created for him", sql(`select count(*) from takeoffs where source = 'upload' and company_id <> '${CO}'`) === "0");
      await p.context().close(); }
    // ---------- Spanish ----------
    sql(`update profiles set lang = 'es' where id = '${uid("office")}'`);
    await openTakeoff(office);
    check("Spanish: the button and its hint", /Subir una cuantificación terminada/.test(await office.locator("#imp-upload").innerText()));
    sql(`update profiles set lang = 'en' where id = '${uid("office")}'`);
    // ---------- iPhone / iPad: the column check fits ----------
    for (const [label, view] of [["iPhone", { width: 390, height: 844 }], ["iPad", { width: 810, height: 1080 }]]) {
      const p = await login(b, "owner", view);
      await openTakeoff(p);
      await pick(p, "Made-up lumber quote Q-77001.csv", CSV, "text/csv");
      await p.locator("#imp-go").click();
      const up = await waitFor(async () => (await p.locator("#imp-map").count()) === 1, 40000);
      await p.locator("#imp-map").scrollIntoViewIfNeeded().catch(() => {});
      await shot(p, `import-map-${label.toLowerCase()}`);
      check(`${label}: the column check shows and fits the screen`, up && await fits(p));
      if (p.errs.length) check(`${label}: no page errors`, false, p.errs.join(" | "));
      await p.context().close();
    }
    for (const p of [owner, office]) if (p.errs.length) check("No page errors", false, p.errs.join(" | "));
  } catch (e) { check("Suite ran without crashing", false, e && e.stack); }
  finally {
    cleanup();
    if (saved) sql(`update projects set hub_ref = ${saved.ref ? `'${saved.ref}'` : "null"} where id = '${P}'`);
    sql(`update profiles set lang = 'en' where id = '${uid("office")}'`);
    await b.close();
  }
  const failed = res.filter((x) => !x).length;
  console.log(failed ? `TAKEOFF-IMPORT: ${failed} FAILED of ${res.length}` : `TAKEOFF-IMPORT: all ${res.length} checks passed`);
  process.exit(failed ? 1 : 0);
})();
