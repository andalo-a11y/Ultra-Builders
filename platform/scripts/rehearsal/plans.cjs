// Rehearsal: the Hub "Plans" tab and the AI takeoff queue (migration 0044; DATA-MAP §8ai; runbook
// docs/runbooks/takeoff-worker.md). MADE-UP data only. The website project is linked to Hub project 103-granite-ridge.
//   - Owner (desktop): Plans & Documents › Sheets (the old Plans tab, one menu item since 2026-12-11) empty → "Upload plans" (a made-up 2-page PDF) → the viewer prepares the sheets by itself
//     and comes back → 2 sheets in the grid; a second revision "replaces the current set" → the first moves to "Older
//     revisions" (kept); tap a sheet → the viewer with from=hub, back → Sheets; List / Sheets switch remembered,
//     the chip, the badge, All Projects' "plans" path.
//   - Fiona Field (on the project, phone 390 px): sees the tab, 2 columns, can upload (documents rule); Frank Field (not on
//     the project): no tab, API refused.
//   - Sam's Electric (sub with a Portal sharing Plans & Documents, phone): Plans in the portal menu, only the shared set,
//     title only (no revision, no PDF list); Volt Plumbing (no shared documents): no tab, no sheets; outsider: refused.
//   - Estimate / Takeoff: owner starts an AI takeoff with the plan set picked from ?plan=; the job shows "Waiting" with who
//     and when; field without money can't open the page or start one via the API; the sync-key worker
//     (scripts/takeoff-worker.mjs) claims it, renders the pages, a made-up result that invents a price is refused, a good
//     one finishes → "Done" with "Open estimate"; the estimate shows the AI banner and "Ask subs"; drafts end with the
//     review line.
//   . <work dir>/env.sh && node scripts/rehearsal/plans.cjs        (PLAN_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.PLAN_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, PASS = "Rehearsal-Pass-2026";
const SYNC = process.env.REHEARSAL_SYNC_TOKEN;
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge";
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);
const WORKER = path.join(__dirname, "..", "takeoff-worker.mjs");
fs.mkdirSync(SH, { recursive: true });

async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: who + "@rehearsal.test", password: PASS }) });
  return (await r.json()).access_token;
}
async function rpc(tok, fn, args) {
  const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(args) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { ok: r.ok, status: r.status, json: j, body: t.slice(0, 300) };
}
async function login(b, who, phone = false) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1 });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(300);
  return p;
}
const text = async (p) => (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
const shot = (p, name) => p.screenshot({ path: SH + name + ".png" }).catch(() => {});
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(400); } return false; };
// One menu item (owner 2026-12-11): the old Plans tab is Plans & Documents › "Plans & Drawings" › Sheets; /hub#plans
// (old links, the viewer's back) lands there. #v-plans is the Sheets pane inside #v-documents.
async function hubPlans(p) {
  await p.evaluate((ref) => { try { localStorage.setItem("ubp-project", ref); } catch (e) {} }, REF);
  // open the project the way links do (?project=): sign-in lands on All Projects (owner 2026-12-15) and can overwrite
  // the remembered project if its page is still loading
  await p.goto(BASE + "/hub?project=" + encodeURIComponent(REF) + "#plans"); await p.waitForLoadState("networkidle").catch(() => {});
  await waitFor(async () => p.locator("#v-plans").isVisible(), 15000);
  await waitFor(async () => !(await p.locator("#v-plans").isVisible()) || !/Loading plans/.test(await p.locator("#v-plans").innerText()), 10000);
  await sleep(800);
}
// Sheets shown inside Plans & Documents (chip pressed, switch on Sheets) and no separate Plans entry in the menu
const tabShown = async (p) => (await p.locator('.side-btn[data-tab="plans"], #c-plans').count()) === 0 && await p.locator("#v-documents").isVisible()
  && await p.locator("#v-plans").isVisible() && (await p.locator('#doc-chips .chip[data-doctype="plans"][aria-pressed="true"]').count()) === 1
  && (await p.locator('#ub-pl-mode button[data-mode="sheets"][aria-pressed="true"]').count()) === 1;

// a made-up 2-page plan set with sheet numbers in the title block (lower right)
function planPdf(rev) {
  const page = (no, title) => `0 0 0 RG 2 w 36 36 1152 720 re S 120 300 400 200 re S 600 300 300 200 re S BT /F1 18 Tf 60 690 Td (${title} - MADE UP REV ${rev}) Tj ET BT /F1 28 Tf 1060 60 Td (${no}) Tj ET`;
  const c1 = page("A-101", "First floor plan"), c2 = page("S-101", "Foundation plan");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1224 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1224 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  return Buffer.from(out + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, "latin1");
}
async function upload(p, rev, replace) {
  await p.locator("#v-plans .ub-pl-acts .btn.primary").click();
  await p.waitForSelector(".ub-pl-dlg");
  await p.locator('.ub-pl-dlg input[type="file"]').setInputFiles({ name: `plans-rev-${rev}-made-up.pdf`, mimeType: "application/pdf", buffer: planPdf(rev) });
  await p.locator(".ub-pl-dlg input.input").first().fill(`Permit set (rehearsal ${rev})`);
  await p.locator(".ub-pl-dlg input.input.mono").fill(rev);
  const box = p.locator('.ub-pl-dlg input[type="checkbox"]');
  if (await box.count()) { if (replace) await box.check(); else await box.uncheck(); }
  await shot(p, `plans-upload-dialog-${rev}`);
  await p.locator('.ub-pl-dlg button[type="submit"]').click();
  // the viewer prepares the sheets by itself (progress), then goes back to Sheets (/hub#plans)
  const toViewer = await waitFor(async () => /\/plans\/.+prepare=/.test(p.url()), 60000);
  if (toViewer) { await waitFor(async () => (await p.locator(".pl-autoprep").count()) > 0, 10000); await shot(p, `plans-auto-prepare-${rev}`); }
  const back = await waitFor(async () => /\/hub/.test(p.url()) && (await p.locator("#v-plans .ub-pl-sheet").count()) > 0, 90000);
  await sleep(800);
  return { toViewer, back };
}

// ---------- the owner's own path (owner 2026-12-10: "when I press Open, it just takes me to another browser tab. I need
// it to be within the project"): Plans & Documents → a plan document → "View & mark up" → (sheets prepared) → draw a
// cloud → Save → "Ask as RFI" → the RFI exists; → "Send as message" → the message exists; "← Back to <project>" returns to
// Documents; Sheets' set opens its first sheet. No new browser tab anywhere (context "page" events).
// Screenshots (deviceScaleFactor 2): PLAN_MARKUP_SHOTS=<dir>, named step by step.
const MK_SH = process.env.PLAN_MARKUP_SHOTS ? process.env.PLAN_MARKUP_SHOTS.replace(/\/?$/, "/") : null;
if (MK_SH) fs.mkdirSync(MK_SH, { recursive: true });
async function ownerPath(b, phone) {
  const dev = phone ? "phone" : "desktop", tag = phone ? "P" : "D";
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  let pages = 0; c.on("page", () => { pages++; });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  const step = (n, name) => (MK_SH ? p.screenshot({ path: `${MK_SH}${n}-${dev}-${name}.png` }).catch(() => {}) : null);
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", "owner@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|hub/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.evaluate((ref) => { try { localStorage.setItem("ubp-project", ref); localStorage.removeItem("ubp-pl-hint"); } catch (e) {} }, REF);
  await p.goto(BASE + "/hub#documents"); await p.waitForLoadState("networkidle").catch(() => {});
  // a plan set PDF added to Plans & Documents the way the Hub's own forms save one (not prepared yet)
  const title = `Owner path set (rehearsal ${tag})`;
  await waitFor(async () => p.evaluate(() => !!(window.claude && window.claude.use)), 15000);
  const doc = await p.evaluate(async ({ b64, title, ref }) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const [assets, db] = await Promise.all([window.claude.use("assets"), window.claude.use("db")]);
    const a = await assets.upload(new File([bytes], "owner-path-made-up.pdf", { type: "application/pdf" }), { money: false });
    const now = new Date().toISOString();
    const r = await db.collection("projects/" + ref + "/documents").add({ title, type: "plans", discipline: "Architectural", status: "current", date: now.slice(0, 10), rev: "M",
      from: "", coNumber: "", coAmount: 0, category: "", estimateId: "", notes: "", attachments: [{ id: a.id, url: a.url, name: a.name, contentType: a.contentType, sizeBytes: a.sizeBytes }], createdAt: now, updatedAt: now });
    return r.id;
  }, { b64: planPdf("M").toString("base64"), title, ref: REF });
  await waitFor(async () => sql(`select count(*) from hub_docs where company_id = '${CO}' and doc_id = ${lit(doc)}`) === "1", 20000);
  await p.goto(BASE + "/hub#documents"); await p.waitForLoadState("networkidle").catch(() => {});
  const rowBtn = p.locator(`#doc-body [data-ub-pv="${doc}"]`);
  await waitFor(async () => (await rowBtn.count()) === 1 && (await p.locator("#v-documents").isVisible()), 20000);
  check(`${dev}: /hub#documents opens Plans & Documents`, await p.locator("#v-documents").isVisible());
  check(`${dev}: the plan document's row has "View & mark up"`, (await rowBtn.count()) === 1 && /View & mark up/.test(await rowBtn.innerText().catch(() => "")));
  const row = p.locator(`#doc-body tr[data-open-doc="${doc}"]`);
  check(`${dev}: its PDF on the row is "Download" (no new-tab Open)`, (await row.locator("a.ub-pv-dl[download]").count()) === 1 && (await row.locator('a[target="_blank"]').count()) === 0);
  await rowBtn.scrollIntoViewIfNeeded().catch(() => {});
  await step("01", "documents-row-view-and-mark-up");
  // the form: View & mark up at the top; the PDF's Open stays in this tab
  await row.locator("td").first().click(); await p.waitForSelector("#modal .ub-pv-top", { timeout: 8000 }).catch(() => {});
  check(`${dev}: the document form has "View & mark up" at the top`, (await p.locator("#modal .m-body > .ub-pv-top [data-ub-pv]").count()) === 1);
  check(`${dev}: the form's PDF links open in this tab (+ Download)`, (await p.locator('#x-slots a[target="_blank"]').count()) === 0
    && (await p.locator("#x-slots a[data-ub-pv-file]").count()) >= 1 && (await p.locator("#x-slots a.ub-pv-dl[download]").count()) === 1);
  await step("02", "document-form-view-and-mark-up");
  await p.locator("#x-slots a[data-ub-pv-file]").first().click();   // the owner's "Open"
  const toPrep = await waitFor(async () => /\/plans\/.+prepare=.+open=1.+back=documents/.test(p.url()), 20000);
  check(`${dev}: Open on the plan PDF goes to the in-app viewer in this tab (preparing first)`, toPrep && pages === 1, p.url());
  if (await waitFor(async () => (await p.locator(".pl-autoprep").count()) > 0, 15000)) await step("03", "preparing-sheets");
  const inViewer = await waitFor(async () => /\?sheet=[0-9a-f-]{36}&from=hub&back=documents/.test(p.url()) && (await p.locator(".pl-viewer").count()) === 1, 90000);
  check(`${dev}: once prepared, its first sheet opens in the viewer`, inViewer && sql(`select count(*) from plan_sheets where project_id = '${P}' and doc_id = ${lit(doc)}`) === "2", p.url());
  await sleep(900);
  const back = p.locator('.pl-viewer [data-act="back"]');
  check(`${dev}: "← Back to <project>" in the viewer`, (await back.count()) === 1 && /Back to/.test(await back.innerText().catch(() => "")));
  const mu = await p.locator('.pl-viewer [data-act="markup"]').boundingBox();
  check(`${dev}: a big Mark up button on screen, with the one-time hint`, !!mu && mu.height >= 44 && mu.y + mu.height <= (phone ? 844 : 900) && mu.x + mu.width <= (phone ? 390 : 1300)
    && /Draw on the sheet, Save, then Ask as RFI or Send as message/.test(await p.locator(".pl-hint").innerText().catch(() => "")), JSON.stringify(mu));
  await step("04", "viewer-mark-up-button-and-hint");
  await p.click('.pl-viewer [data-act="markup"]'); await sleep(300);
  const tool = await p.locator('.pl-tool[data-tool="cloud"]').boundingBox();
  check(`${dev}: the markup toolbar shows (tools at least ${phone ? 44 : 36} px tall)`, !!tool && tool.height >= (phone ? 44 : 36), JSON.stringify(tool));
  const sb = await p.locator(".pl-sheet").boundingBox();
  const pt = (f) => [sb.x + sb.width * f[0], sb.y + sb.height * f[1]];
  const [x0, y0] = pt([0.25, 0.35]), [x1, y1] = pt([0.5, 0.6]);
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
  await p.mouse.up(); await sleep(300);
  check(`${dev}: a cloud is drawn on the sheet`, (await p.locator(".pl-ink path").count()) >= 1);
  await step("05", "cloud-drawn");
  await p.click('[data-act="done"]');
  await p.fill(".mg-modal textarea", `Beam pocket at grid C? ${title}`);
  await p.click('[data-act="save"]');
  const savedOk = await waitFor(async () => (await p.locator('.pl-saved [data-act="rfi"]').count()) === 1 && (await p.locator('.pl-saved [data-act="send"]').count()) === 1, 20000);
  const MK = sql(`select coalesce((select id::text from plan_markups where project_id = '${P}' and note like ${lit("%" + title)} limit 1), '')`);
  check(`${dev}: after Save the markup shows with "Ask as RFI" and "Send as message"`, savedOk && !!MK
    && /Send as message/.test(await p.locator('.pl-saved [data-act="send"]').innerText().catch(() => "")), MK);
  await step("06", "saved-ask-rfi-or-send-as-message");
  await p.click('.pl-saved [data-act="rfi"]'); await p.click('[data-act="rfi-go"]');
  await waitFor(async () => /Draft RFI created/.test(await text(p)), 15000);
  const rfi = sql(`select coalesce((select doc_id from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/rfis/rfi_m%' and data->'markup'->>'id' = '${MK}' limit 1), '')`);
  check(`${dev}: Ask as RFI → the RFI is in the Hub's RFIs with the markup`, !!rfi, rfi);
  await step("07", "rfi-asked");
  await p.click('.pl-saved [data-act="send"]');
  await waitFor(async () => (await p.locator(".mg-people label").count()) > 0, 10000);
  const fiona = p.locator(".mg-people label", { hasText: "Fiona" });
  await ((await fiona.count()) ? fiona.first() : p.locator(".mg-people label").first()).click();
  check(`${dev}: the send dialog is "Send as message"`, /Send as message/.test(await p.locator(".mg-modal h2").innerText().catch(() => "")));
  await p.click('[data-act="send-go"]');
  await p.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
  const conv = (p.url().match(/[0-9a-f-]{36}$/) || [""])[0];
  check(`${dev}: Send as message → the message exists with the markup`, !!conv && sql(`select count(*) from messages where conversation_id = '${conv}' and link->>'type' = 'markup' and link->>'ref' = '${MK}'`) === "1", p.url());
  await sleep(800); await step("08", "message-sent");
  // the created RFI in the Hub
  await p.goto(BASE + "/hub#rfis"); await p.waitForLoadState("networkidle").catch(() => {});
  await waitFor(async () => p.locator("#v-rfis").isVisible(), 15000); await sleep(800);
  check(`${dev}: /hub#rfis shows the RFI`, (await p.locator("#v-rfis").isVisible()) && (await text(p)).includes("Beam pocket at grid C?"));
  await step("09", "rfi-in-the-hub");
  // prepared now: the row opens the viewer straight away; Back returns to Documents
  await p.goto(BASE + "/hub#documents"); await p.waitForLoadState("networkidle").catch(() => {});
  await waitFor(async () => (await rowBtn.count()) === 1, 15000);
  await rowBtn.click();
  check(`${dev}: a prepared set opens its sheet straight away`, await waitFor(async () => /\?sheet=.+back=documents/.test(p.url()) && (await p.locator(".pl-viewer").count()) === 1, 20000), p.url());
  await sleep(600); await p.click('.pl-viewer [data-act="back"]');
  check(`${dev}: "← Back to <project>" returns to Plans & Documents`, await waitFor(async () => /\/hub#documents$/.test(p.url()) && (await p.locator("#v-documents").isVisible()), 20000), p.url());
  // Sheets (the old Plans tab): the set opens its first sheet
  await p.goto(BASE + "/hub#plans"); await p.waitForLoadState("networkidle").catch(() => {});
  const setBtn = p.locator(`#v-plans [data-ub-pv-set="${doc}"]`);
  await waitFor(async () => (await setBtn.count()) === 1, 20000);
  await step("10", "plans-tab-set-view-and-mark-up");
  await setBtn.click();
  check(`${dev}: Sheets → the set opens its first sheet`, await waitFor(async () => /\?sheet=[0-9a-f-]{36}&from=hub$/.test(p.url()) && (await p.locator(".pl-viewer").count()) === 1, 20000), p.url());
  await sleep(600); await p.click('.pl-viewer [data-act="back"]');
  check(`${dev}: Back returns to Plans & Documents › Sheets`, await waitFor(async () => /\/hub#plans$/.test(p.url()) && (await p.locator("#v-plans").isVisible()), 20000), p.url());
  check(`${dev}: no new browser tab or window anywhere on the path`, pages === 1, pages);
  check(`${dev}: no page errors on the path`, p.errs.length === 0, p.errs.join(" | "));
  await c.close();
}

let saved = null; const madeDocs = [], madeBids = [];
function cleanup() {
  const run = (q) => { try { sql(q); } catch (e) { console.log("cleanup:", e.message.split("\n")[0].slice(0, 200)); } };
  // the drop zone's new-bid projects (and anything left by an earlier interrupted run): Hub project, documents, website
  // project, jobs, uploaded PDFs
  try { madeBids.push(...sql(`select coalesce(string_agg(doc_id, ','), '') from hub_docs where company_id = '${CO}' and parent = 'projects' and data->>'name' = 'Rehearsal Drop Bid (made up)'`).split(",").filter(Boolean)); } catch (e) {}
  for (const ref of [...new Set(madeBids)]) {
    if (!/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(ref)) continue;
    run(`delete from takeoff_jobs where company_id = '${CO}' and project_ref = ${lit(ref)}`);
    run(`delete from takeoffs where company_id = '${CO}' and project_ref = ${lit(ref)}`);
    run(`delete from projects where company_id = '${CO}' and hub_ref = ${lit(ref)}`);
    run(`delete from hub_changes where company_id = '${CO}' and (path = ${lit("projects/" + ref)} or path like ${lit("projects/" + ref + "/%")})`);
    run(`delete from hub_docs where company_id = '${CO}' and (path = ${lit("projects/" + ref)} or path like ${lit("projects/" + ref + "/%")})`);
  }
  madeBids.length = 0;
  run(`delete from storage.objects where bucket_id = 'hub-files' and name in (select '${CO}/' || id from hub_files where company_id = '${CO}' and name = 'Rehearsal_Drop-Bid plans (made up).pdf')`);
  run(`delete from hub_files where company_id = '${CO}' and name = 'Rehearsal_Drop-Bid plans (made up).pdf'`);
  let files = [];
  try {
    files = JSON.parse(sql(`select coalesce(json_agg(distinct f), '[]') from (
      select unnest(array[file_id, thumb_id, preview_id]) f from plan_sheets where project_id = '${P}'
      union all select snapshot_id from plan_markups where project_id = '${P}'
      union all select a->>'id' from hub_docs d, jsonb_array_elements(d.data->'attachments') a where d.company_id = '${CO}' and d.path like 'projects/${REF}/documents/%' and d.data->>'title' like '%(rehearsal %') x where f is not null`));
  } catch (e) {}
  files = [...new Set(files.filter((f) => /^[0-9a-f]{32}$/.test(f)))];
  run(`delete from takeoff_jobs where company_id = '${CO}' and project_ref = '${REF}'`);
  run(`delete from takeoffs where company_id = '${CO}' and project_ref = '${REF}' and source = 'takeoff'`);
  // the owner's path (Ask as RFI / Send as message): its chats, RFIs and markup pictures
  run(`delete from conversations where project_id = '${P}'`);
  run(`delete from message_access_log where project_id = '${P}'`);
  run(`delete from hub_item_tags where company_id = '${CO}' and doc_id like 'rfi_m%'`);
  run(`delete from hub_changes where company_id = '${CO}' and doc_id like 'rfi_m%'`);
  run(`delete from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/rfis/rfi_m%'`);
  run(`delete from plan_markups where project_id = '${P}'`);
  run(`delete from plan_sheets where project_id = '${P}'`);
  run(`delete from hub_changes where company_id = '${CO}' and doc_id in (select doc_id from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/documents/%' and data->>'title' like '%(rehearsal %')`);
  run(`delete from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/documents/%' and data->>'title' like '%(rehearsal %'`);
  if (files.length) {
    run(`delete from storage.objects where bucket_id = 'hub-files' and name in (${files.map((f) => `'${CO}/${f}'`).join(",")})`);
    run(`delete from hub_files where company_id = '${CO}' and id in (${files.map((f) => `'${f}'`).join(",")})`);
  }
  run(`delete from portals where contact_id in (select id from contacts where company_id = '${CO}' and email = 'sub@rehearsal.test')`);
  run(`delete from contacts where company_id = '${CO}' and email = 'sub@rehearsal.test'`);
  if (saved) {
    for (const g of saved.guests) run(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict (project_id, user_id) do update set portal_id = null, org_name = excluded.org_name, role = excluded.role`);
    run(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${P}'`);
    for (const o of saved.others) run(`update projects set hub_ref = ${lit(REF)} where id = '${o}'`);
    // the seeded plan sets: "replaces the current set" marks them superseded; put their status back
    for (const d of saved.docs) run(`update hub_docs set data = jsonb_set(data, '{status}', to_jsonb(${lit(d.status || "current")}::text)) where company_id = '${CO}' and doc_id = ${lit(d.doc_id)}`);
    saved = null;
  }
}

(async () => {
  const b = await chromium.launch();
  try {
    const SAM = uid("sub"), VERA = uid("sub2");
    cleanup();
    saved = {
      ref: sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`),
      others: sql(`select coalesce(string_agg(id::text, ','), '') from projects where hub_ref = '${REF}' and id <> '${P}'`).split(",").filter(Boolean),
      docs: JSON.parse(sql(`select coalesce(json_agg(x), '[]') from (select doc_id, data->>'status' status from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/documents/%' and data->>'type' = 'plans' and data->>'title' not like '%(rehearsal %') x`)),
      guests: JSON.parse(sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where project_id = '${P}' and user_id in ('${SAM}', '${VERA}')) g`)),
    };
    process.on("exit", () => { if (saved) cleanup(); });
    sql(`update projects set hub_ref = null where hub_ref = '${REF}' and id <> '${P}'`);
    sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
    const tOwner = await token("owner"), tSam = await token("sub"), tVera = await token("sub2"), tOut = await token("outsider"), tFrank = await token("field2"), tFiona = await token("field");
    // Sam's Electric: a Portal with Plans & Documents (files) on the project; Volt Plumbing keeps no documents
    sql(`delete from project_guests where project_id = '${P}' and user_id = '${SAM}'`);
    const c = await rpc(tOwner, "contact_save", { p_company: CO, p_id: null, p_name: "Sam Sub", p_org: "Sam's Electric", p_kind: "sub", p_trade: "Electrical", p_email: "sub@rehearsal.test", p_phone: null });
    const pc = await rpc(tOwner, "portal_create", { p_contact: c.json, p_projects: [P] });
    check("Setup: Sam's Electric gets a Portal on the project", pc.ok, pc.body);
    sql(`insert into portal_screens (portal_id, company_id, screen, fields) values ('${pc.json}', '${CO}', 'documents', '{files,date,rev}') on conflict do nothing`);
    sql(`insert into portal_users (portal_id, user_id, company_id) values ('${pc.json}', '${SAM}', '${CO}') on conflict do nothing`);
    sql(`select private.portal_sync('${pc.json}')`);

    // ---------- owner, desktop: empty tab → Upload plans → sheets prepared by themselves ----------
    const owner = await login(b, "owner");
    // owner 2026-12-11: "It needs to just automatically work. I shouldn't have to link anything." A Hub project with no
    // website side gets one the first time its plans are opened (field staff before that: the "ask the office" notice)
    {
      const NR = "rehearsal-plans-nolink";
      sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO}', 'projects/${NR}', 'projects', '${NR}', ${lit(JSON.stringify({ name: "Rehearsal No-Link (made up)" }))}::jsonb, false, 0) on conflict (company_id, path) do nothing`);
      sql(`delete from projects where company_id = '${CO}' and hub_ref = '${NR}'`);
      const fld = await login(b, "field");
      const fj = await fld.evaluate(async (r) => (await fetch("/api/hub/plans?project=" + r)).json(), NR).catch((e) => ({ e: String(e) }));
      check("No-link project, field staff first: no project made, a plain 'ask the office' notice", !fj.project && /office/i.test(fj.notice || "")
        && sql(`select count(*) from projects where company_id = '${CO}' and hub_ref = '${NR}'`) === "0", JSON.stringify(fj).slice(0, 200));
      await fld.context().close();
      const oj = await owner.evaluate(async (r) => (await fetch("/api/hub/plans?project=" + r)).json(), NR).catch((e) => ({ e: String(e) }));
      check("No-link project, owner: plans open with no linking step (website side made automatically)", !!oj.project && !oj.notice
        && sql(`select count(*) from projects where company_id = '${CO}' and hub_ref = '${NR}' and id = '${oj.project}'`) === "1", JSON.stringify(oj).slice(0, 200));
      sql(`delete from projects where company_id = '${CO}' and hub_ref = '${NR}'`);
      sql(`delete from hub_docs where company_id = '${CO}' and path = 'projects/${NR}'`);
    }
    await hubPlans(owner);
    check("Owner: /hub#plans opens Plans & Documents › Plans & Drawings › Sheets; no separate Plans menu item", await tabShown(owner)
      && (await owner.locator('nav.side .side-btn[data-tab="documents"]').count()) === 1, owner.url());
    // before any upload: either the empty state or the seeded (unprepared) plan set with its "Prepare sheets" link
    const seeded = saved.docs.length;
    check("Owner: before upload, " + (seeded ? "the seeded set offers Prepare sheets" : "empty state") + ", with Upload plans and Start takeoff",
      (seeded ? await owner.locator('#v-plans .ub-pl-prep button').count() >= 1 : /No plans yet/.test(await text(owner))) && await owner.locator("#v-plans .ub-pl-acts .btn.primary").count() === 1
      && await owner.locator('#v-plans .ub-pl-acts a[href*="/hub/estimate?view=takeoff"]').count() === 1, (await text(owner)).slice(0, 200));
    await shot(owner, "plans-desktop-empty");
    const u1 = await upload(owner, "A", false);
    check("Owner: upload goes to the viewer, which prepares the sheets and comes back", u1.toViewer && u1.back, owner.url());
    const docA = sql(`select doc_id from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/documents/%' and data->>'title' = 'Permit set (rehearsal A)'`);
    check("Owner: a 'plans' document in Plans & Documents, not a money file", sql(`select data->>'type' || ' ' || money || ' ' || (data->>'status') from hub_docs where company_id = '${CO}' and doc_id = '${docA}'`) === "plans false current");
    check("Owner: 2 sheets saved with pictures, sheet numbers read", sql(`select string_agg(coalesce(sheet_no, '?'), ',' order by page) from plan_sheets where project_id = '${P}' and doc_id = '${docA}' and thumb_id is not null`) === "A-101,S-101");
    check("Owner: the grid shows the 2 sheets", await owner.locator("#v-plans .ub-pl-sheet").count() === 2);
    await shot(owner, "plans-desktop-grid");
    const u2 = await upload(owner, "B", true);
    check("Owner: second revision uploaded and prepared", u2.toViewer && u2.back);
    const docB = sql(`select doc_id from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/documents/%' and data->>'title' = 'Permit set (rehearsal B)'`);
    check("Owner: 'replaces the current set' moved rev A to Superseded (kept, not deleted)", sql(`select data->>'status' from hub_docs where company_id = '${CO}' and doc_id = '${docA}'`) === "superseded"
      && sql(`select count(*) from plan_sheets where project_id = '${P}' and doc_id = '${docA}'`) === "2");
    const firstSet = await owner.locator("#v-plans .ub-pl-list > .ub-pl-set h3").first().innerText().catch(() => "");
    check("Owner: the current set comes first, older revisions folded", /rehearsal B/.test(firstSet) && new RegExp("Older revisions \\(" + (1 + seeded) + "\\)").test(await text(owner)), firstSet);
    await owner.locator("#v-plans details.ub-pl-old > summary").click(); await sleep(300);
    await shot(owner, "plans-desktop-revisions");
    // List / Sheets: one tap, remembered on this device; the address follows (#plans = Sheets)
    await owner.locator('#ub-pl-mode button[data-mode="list"]').click(); await sleep(500);
    check("Owner: List shows the plan documents (chip kept), Sheets steps aside, address #documents",
      await owner.locator("#doc-body tr[data-open-doc]").count() >= 1 && !(await owner.locator("#v-plans").isVisible()) && /#documents$/.test(owner.url())
      && await owner.evaluate(() => localStorage.getItem("ubp-pl-view")) === "list", owner.url());
    await owner.goto(BASE + "/hub#documents"); await owner.waitForLoadState("networkidle").catch(() => {});
    await waitFor(async () => owner.locator('#doc-chips .chip[data-doctype="plans"]').isVisible(), 15000);
    await owner.locator('#doc-chips .chip[data-doctype="plans"]').click(); await sleep(800);
    check("Owner: the chip opens the last choice (List) after a reload", await owner.locator('#ub-pl-mode button[data-mode="list"][aria-pressed="true"]').count() === 1 && !(await owner.locator("#v-plans").isVisible()));
    await owner.locator('#ub-pl-mode button[data-mode="sheets"]').click(); await sleep(800);
    check("Owner: Sheets again: the grid, Upload plans and Start takeoff, no + Add document / document search, address #plans",
      await owner.locator("#v-plans .ub-pl-sheet").count() >= 2 && await owner.locator("#v-plans .ub-pl-acts .btn.primary").isVisible() && !(await owner.locator("#dc-q").isVisible())
      && !(await owner.locator("#v-documents [data-add-doc]").first().isVisible()) && /#plans$/.test(owner.url()) && await owner.evaluate(() => localStorage.getItem("ubp-pl-view")) === "sheets", owner.url());
    await owner.locator('#doc-chips .chip[data-doctype=""]').click(); await sleep(500);
    check("Owner: another chip hides the switch and shows the list", !(await owner.locator("#ub-pl-mode").isVisible()) && !(await owner.locator("#v-plans").isVisible()) && await owner.locator("#dc-q").isVisible());
    check("Owner: the menu badge counts documents only (no second Plans number)", await owner.locator("#c-plans").count() === 0 && /^\d+$/.test((await owner.locator("#c-doc").textContent()) || ""));
    // All Projects rows / old code paths that open a project "on plans" land on Sheets too
    await owner.evaluate((ref) => window.__hubAPI.openAt(ref, "plans", ""), REF); await sleep(1500);
    check("Owner: opening a project on \"plans\" (All Projects) lands on Sheets", await waitFor(async () => tabShown(owner), 10000));
    // tap a sheet → the viewer; back → Sheets (/hub#plans)
    await owner.locator("#v-plans .ub-pl-list > .ub-pl-set .ub-pl-sheet").first().click();
    await owner.waitForSelector(".pl-viewer", { timeout: 20000 }).catch(() => {});
    check("Owner: tapping a sheet opens the viewer (from the Hub)", /\/plans\/[0-9a-f-]{36}\?sheet=/.test(owner.url()) && await owner.locator(".pl-viewer").count() === 1, owner.url());
    await shot(owner, "plans-desktop-viewer");
    await owner.locator('.pl-viewer button[aria-label]').first().click();
    const backOk = await waitFor(async () => /\/hub/.test(owner.url()), 15000);
    check("Owner: the viewer's back returns to Plans & Documents › Sheets", backOk && /#plans/.test(owner.url()) && await waitFor(async () => tabShown(owner), 15000), owner.url());
    // /plans keeps working and links into the Hub
    await owner.goto(BASE + `/plans/${P}`); await owner.waitForLoadState("networkidle").catch(() => {});
    check("/plans still works and links to the Hub's Sheets (/hub#plans)", await owner.locator('a[href="/hub#plans"]').count() >= 1 && await owner.locator(".pl-thumb").count() >= 4);

    // ---------- the owner's path: Documents → View & mark up → draw → Save → Ask as RFI / Send as message ----------
    for (const phone of [false, true]) {
      try { await ownerPath(b, phone); } catch (e) { check(`Owner's markup path (${phone ? "phone" : "desktop"}) ran to the end`, false, e && e.stack); }
    }

    // ---------- field crew: on the project (phone) / not on it ----------
    const fiona = await login(b, "field", true);
    await hubPlans(fiona);
    check("Fiona (field, on the project): Sheets in Plans & Documents with the sheets", await tabShown(fiona) && await fiona.locator("#v-plans .ub-pl-sheet").count() >= 2,
      await fiona.evaluate(async () => [location.href, [...document.querySelectorAll("main > section")].filter((s) => !s.hidden).map((s) => s.id).join(","), (document.querySelector('.side-btn[data-tab="plans"]') || {}).className, ((document.getElementById("v-plans") || {}).innerText || "").slice(0, 300), (await (await fetch("/api/hub/plans?project=" + localStorage.getItem("ubp-project"))).text()).slice(0, 300)].join(" | ")).catch((e) => String(e)));
    const cols = await fiona.locator("#v-plans .ub-pl-list > .ub-pl-set .ub-pl-grid").first().evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length).catch(() => 0);
    check("Fiona (phone): sheets 2 across", cols === 2, cols);
    check("Fiona: may upload plans (documents rule), may not start a takeoff", await fiona.locator("#v-plans .ub-pl-acts .btn.primary").count() === 1
      && await fiona.locator('#v-plans a[href*="/hub/estimate"]').count() === 0);
    await shot(fiona, "plans-phone-field");
    const frank = await rpc(tFrank, "plan_hub", { p_company: CO, p_ref: REF });
    check("Frank (field, not on the project): refused", !frank.ok && frank.status === 403, frank.body);
    const fionaStart = await rpc(tFiona, "takeoff_job_start", { p_company: CO, p_ref: REF, p_doc: docB, p_file: sql(`select file_id from plan_sheets where project_id = '${P}' and doc_id = '${docB}' limit 1`), p_spec_doc: null, p_spec_file: null, p_name: "x" });
    check("Fiona: can't start a takeoff through the API", !fionaStart.ok, fionaStart.body);

    // ---------- guests: Sam (shared) on a phone, Vera (nothing shared), outsider ----------
    const sam = await login(b, "sub", true);
    await hubPlans(sam);
    check("Sam (sub portal): Plans & Documents › Sheets with the shared sheets", await tabShown(sam) && await sam.locator("#v-plans .ub-pl-sheet").count() >= 2, (await text(sam)).slice(0, 200));
    const samApi = await rpc(tSam, "plan_hub", { p_company: CO, p_ref: REF });
    const samSets = (samApi.json && samApi.json.sets) || [];
    check("Sam: sets carry title and current only (no revision, PDFs, notes)", samApi.ok && samSets.length >= 1 && samSets.every((s) => !("rev" in s) && !("pdfs" in s) && !("status" in s)), JSON.stringify(samSets).slice(0, 200));
    check("Sam: no Upload or Start takeoff", await sam.locator("#v-plans .ub-pl-acts").count() === 0);
    await shot(sam, "plans-phone-sub");
    await sam.locator("#v-plans .ub-pl-sheet").first().click();
    await sam.waitForSelector(".pl-viewer", { timeout: 20000 }).catch(() => {});
    check("Sam: a sheet opens in the viewer", await sam.locator(".pl-viewer").count() === 1, sam.url());
    await shot(sam, "plans-phone-sub-viewer");
    const vera = await login(b, "sub2", true);
    await hubPlans(vera);
    check("Vera (sub, no shared documents): no Sheets, no Plans entry", !(await tabShown(vera)) && (await vera.locator('.side-btn[data-tab="plans"], #ub-pl-mode:not([hidden])').count()) === 0);
    const veraApi = await rpc(tVera, "plan_hub", { p_company: CO, p_ref: REF });
    check("Vera: no sheets and no sets", veraApi.ok && veraApi.json.sheets.length === 0 && veraApi.json.sets.length === 0, veraApi.body);
    await shot(vera, "plans-phone-sub-nothing-shared");
    const out = await rpc(tOut, "plan_hub", { p_company: CO, p_ref: REF });
    check("Outsider (another company): refused", !out.ok && out.status === 403, out.body);

    // ---------- AI takeoff: start, status, worker, finish ----------
    await owner.goto(BASE + `/hub/estimate?view=takeoff&project=${REF}&plan=${docB}`); await owner.waitForLoadState("networkidle").catch(() => {});
    await waitFor(async () => (await owner.locator("#ai-form form").count()) === 1, 15000);
    const picked = await owner.locator("#ai-form select").first().inputValue().catch(() => "");
    check("Estimate page: AI takeoff form with the plan set from ?plan= picked", picked.startsWith(docB + "|"), picked);
    await shot(owner, "takeoff-start-form");
    await owner.locator('#ai-form button[type="submit"]').click();
    const queued = await waitFor(async () => (await owner.locator('#ai-jobs .ai-job[data-status="queued"]').count()) === 1, 15000);
    check("Estimate page: the job shows Waiting, who started it and when", queued && /Started by Olivia Owner/.test(await owner.locator("#ai-jobs").innerText()), (await owner.locator("#ai-jobs").innerText().catch(() => "")).slice(0, 200));
    await shot(owner, "takeoff-queued");
    const office = await login(b, "office");
    await office.goto(BASE + `/hub/estimate?view=takeoff&project=${REF}`); await office.waitForLoadState("networkidle").catch(() => {});
    check("Office sees the job", await waitFor(async () => (await office.locator("#ai-jobs .ai-job").count()) === 1, 15000));
    const fionaPage = await fiona.goto(BASE + "/hub/estimate?view=takeoff");
    check("Fiona (field, no money): Estimate / Takeoff refused", fionaPage && fionaPage.status() === 403, fionaPage && fionaPage.status());
    const fionaJobs = await rpc(tFiona, "takeoff_job_cancel", { p_job: sql(`select id from takeoff_jobs where project_ref = '${REF}' limit 1`) });
    check("Fiona: can't cancel a job", !fionaJobs.ok);

    // the worker (sync key) — exactly what the scheduled session runs
    const W = fs.mkdtempSync(path.join(os.tmpdir(), "takeoff-"));
    const env = { ...process.env, SUPABASE_URL: API, SUPABASE_PUBLISHABLE_KEY: ANON, HUB_SYNC_TOKEN: SYNC };
    const worker = (...a) => { try { return { ok: true, out: execFileSync("node", [WORKER, ...a], { env, encoding: "utf8" }) }; } catch (e) { return { ok: false, out: String(e.stdout || "") + String(e.stderr || "") }; } };
    const nx = worker("next", "--out", W);
    const job = fs.existsSync(path.join(W, "job.json")) ? JSON.parse(fs.readFileSync(path.join(W, "job.json"), "utf8")) : null;
    check("Worker: claims the job, downloads and renders the plan set", nx.ok && job && fs.readdirSync(path.join(W, "plan", "pages")).length === 2, nx.out.slice(0, 300));
    check("Worker: the job shows Running with its progress", sql(`select status || '|' || coalesce(progress, '') from takeoff_jobs where id = '${job && job.id}'`) === "running|Reading 2 sheets");
    await owner.reload(); await owner.waitForLoadState("networkidle").catch(() => {});
    await waitFor(async () => (await owner.locator('#ai-jobs .ai-job[data-status="running"]').count()) === 1, 10000);
    await shot(owner, "takeoff-running");
    const book = JSON.parse(fs.readFileSync(path.join(W, "book.json"), "utf8"));
    const priced = book.find((r) => r[7] != null && /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/.test(r[5] || ""));
    const line1 = priced
      ? { line_id: "P05-001", csi: priced[2] && /^\d\d \d\d \d\d$/.test(priced[2]) ? priced[2] : "06 11 00", category: priced[3] || "Framing", description: `${priced[4]} (rehearsal)`, qty: 10, unit: priced[5], rate_cents: Math.round(Number(priced[7]) * 100),
          cost_source: "DB INVOICE", confidence: "high", basis: "material", plan_ref: "A-101 p.1", takeoff_math: "10 counted on A-101", source_note: `Cost book: ${priced[4]} median`, trace: { item_id: priced[0] } }
      : { line_id: "P05-001", csi: "06 11 00", category: "Framing", description: "Framing allowance (rehearsal)", qty: 1, unit: "LS", rate_cents: 100000, cost_source: "ALLOWANCE", confidence: "med", basis: "allowance", plan_ref: "A-101 p.1", takeoff_math: "1 lot", source_note: "ALLOWANCE | rehearsal placeholder" };
    const result = { plan_set_label: "Permit set (rehearsal B)", summary: { sheets: 2, drafts: 1 },
      lines: [line1,
        { line_id: "P03-001", csi: "03 30 00", category: "Concrete", description: "Footings (Needs input: no footing schedule)", unit: "CY", confidence: "low", cost_source: "ALLOWANCE", plan_ref: "S-101 p.2" },
        { line_id: "P11-001", csi: "26 00 00", category: "Electrical", description: "Electrical rough-in", qty: null, unit: "LS", confidence: "low", cost_source: "ALLOWANCE", plan_ref: "A-101", ask_sub: true, ask_sub_trade: "Electrical", ask_sub_question: "Price rough-in per A-101?" }],
      notes: [{ kind: "rfi", pkg: "P03", label: "RFI-1", body: "S-101 refers to a footing schedule that is not in the set.", line_ids: ["P03-001"] }] };
    const invented = structuredClone(result); if (priced) invented.lines[0].rate_cents += 137; else delete invented.lines[0].source_note;
    fs.writeFileSync(path.join(W, "bad.json"), JSON.stringify(invented)); fs.writeFileSync(path.join(W, "result.json"), JSON.stringify(result));
    const badRun = worker("finish", job.id, path.join(W, "bad.json"), "--book", path.join(W, "book.json"));
    check("Worker: a result with an invented / unsourced price is refused before it is written", !badRun.ok && /ERROR/.test(badRun.out), badRun.out.slice(0, 200));
    const direct = await fetch(`${API}/rest/v1/rpc/takeoff_sync_finish`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json", "x-hub-sync-token": SYNC },
      body: JSON.stringify({ p_job: job.id, p: { ...result, lines: [{ ...result.lines[0], source_note: null }, ...result.lines.slice(1)] } }) });
    check("Database: a priced line without a source is refused even past the script", !direct.ok, direct.status);
    const drafts = JSON.parse(worker("drafts", path.join(W, "result.json"), "--job", path.join(W, "job.json")).out);
    check("Worker: one Ask-subs draft per trade, ending with the review line", drafts.length === 1 && drafts[0].body.trimEnd().endsWith("DRAFT — review before sending"), JSON.stringify(drafts).slice(0, 200));
    const dry = worker("finish", job.id, path.join(W, "result.json"), "--book", path.join(W, "book.json"), "--dry-run");
    check("Worker: dry run passes the checks and writes nothing", dry.ok && /dry run/.test(dry.out) && sql(`select status from takeoff_jobs where id = '${job.id}'`) === "running", dry.out.slice(-200));
    const fin = worker("finish", job.id, path.join(W, "result.json"), "--book", path.join(W, "book.json"));
    const tid = sql(`select coalesce(takeoff_id::text, '') from takeoff_jobs where id = '${job.id}' and status = 'done'`);
    check("Worker: finish writes the estimate and marks the job done", fin.ok && /^[0-9a-f-]{36}$/.test(tid), fin.out.slice(-300));
    check("Estimate: PM review, source takeoff, 3 lines, 1 RFI", sql(`select status || ' ' || source || ' ' || (select count(*) from takeoff_lines where takeoff_id = t.id) || ' ' || (select count(*) from takeoff_notes where takeoff_id = t.id and kind = 'rfi') from takeoffs t where id = '${tid}'`) === "pm_review takeoff 3 1");
    await owner.reload(); await owner.waitForLoadState("networkidle").catch(() => {});
    const doneRow = await waitFor(async () => (await owner.locator('#ai-jobs .ai-job[data-status="done"] a[href*="/hub/estimate?id="]').count()) === 1, 10000);
    check("Estimate page: Done with the summary and Open estimate", doneRow && /3 lines/.test(await owner.locator("#ai-jobs").innerText()), (await owner.locator("#ai-jobs").innerText().catch(() => "")).slice(0, 200));
    await shot(owner, "takeoff-done");
    await owner.goto(BASE + `/hub/estimate?id=${tid}`); await owner.waitForLoadState("networkidle").catch(() => {});
    check("Estimate: the AI draft banner and the Ask subs list", await owner.locator("#ai-banner").count() === 1 && /Electrical/.test(await owner.locator("#ask-subs").innerText().catch(() => "")));
    await shot(owner, "takeoff-estimate");
    check("Push: one notice claimed for the starter's job (service role)", sql(`select count(*) from takeoff_jobs where id = '${job.id}' and notified_at is null`) === "1");

    // ---------- "Upload plans (PDF)" drop zone on Estimate / Takeoff (owner OK 2026-12-10): a New bid from a dropped PDF ----------
    await owner.goto(BASE + "/hub/estimate?view=takeoff"); await owner.waitForLoadState("networkidle").catch(() => {});
    check("Drop zone: on Estimate / Takeoff for the owner", await owner.locator("#ai-dz-plan").isVisible().catch(() => false));
    // a real drop (DataTransfer with the file) on the big zone
    const dropped = planPdf("D").toString("base64");
    await owner.evaluate((b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const dt = new DataTransfer(); dt.items.add(new File([u], "Rehearsal_Drop-Bid plans (made up).pdf", { type: "application/pdf" }));
      const z = document.getElementById("ai-dz-plan"); z.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }));
      z.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); }, dropped);
    // with "Upload a completed takeoff" on (0051), a dropped PDF first asks plans or a finished takeoff: plans
    if (await waitFor(async () => (await owner.locator("#imp-as-plans, #ai-card").count()) >= 1, 20000) && await owner.locator("#imp-as-plans").count()) {
      check("Drop zone: a PDF asks \"Plans — do an AI takeoff\" or \"import it\"", (await owner.locator("#imp-as-import").count()) === 1);
      await owner.locator("#imp-as-plans").click();
    }
    const cardUp = await waitFor(async () => (await owner.locator("#ai-card").count()) === 1, 20000);
    check("Drop zone: the dropped PDF shows 2 pages and \"Which job is this for?\" → New bid", cardUp && /2 pages/.test(await owner.locator("#ai-dz-plan").innerText())
      && /New bid: Rehearsal Drop - Bid plans \(made up\)/.test(await owner.locator("#ai-chosen").innerText()), await owner.locator("#ai-drop").innerText().catch(() => ""));
    await owner.locator('#ai-card input[name="bidName"]').fill("Rehearsal Drop Bid (made up)");
    await owner.locator('#ai-card input[name="bidAddress"]').fill("1 Made Up Way");
    await shot(owner, "dropzone-new-bid-card");
    // the job start fails once (as if the network dropped): the step is named, Try again carries on, nothing is made twice
    let failOnce = true;
    await owner.route("**/api/estimator/takeoff", async (route) => {
      const body = route.request().postData() || "";
      if (failOnce && route.request().method() === "POST" && /"action":"start"/.test(body)) { failOnce = false; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Couldn’t save that. Please try again." }) }); }
      return route.continue();
    });
    await owner.locator("#ai-go").click();
    const failedShown = await waitFor(async () => /Starting the takeoff didn't work/.test(await owner.locator("#ai-card .ai-err").innerText().catch(() => "")), 60000);
    check("Drop zone: a failed step says which step failed and offers Try again", failedShown && (await owner.locator("#ai-go").innerText()) === "Try again", await owner.locator("#ai-card").innerText().catch(() => ""));
    await shot(owner, "dropzone-step-failed");
    await owner.unroute("**/api/estimator/takeoff");
    await owner.locator("#ai-go").click();
    const queuedMsg = await waitFor(async () => /Takeoff queued\. You'll get a notification when it's done\./.test(await owner.locator("#ai-msg").innerText().catch(() => "")), 30000);
    check("Drop zone: Try again → \"Takeoff queued. You'll get a notification when it's done.\"", queuedMsg, await owner.locator("#ai-card").innerText().catch(() => ""));
    const bidRef = sql(`select coalesce(string_agg(doc_id, ','), '') from hub_docs where company_id = '${CO}' and parent = 'projects' and data->>'name' = 'Rehearsal Drop Bid (made up)'`);
    madeBids.push(...bidRef.split(",").filter(Boolean));
    check("Drop zone: one Hub project made for the new bid (the page's New project record)", /^[a-z0-9-]+$/.test(bidRef)
      && sql(`select data->>'address' || '|' || jsonb_typeof(data->'categories') from hub_docs where company_id = '${CO}' and path = 'projects/${bidRef}'`) === "1 Made Up Way|array", bidRef);
    check("Drop zone: its website project exists (project_for_hub), a lead (Hub status Bidding, 0052)", sql(`select count(*) || ' ' || min(status) from projects where company_id = '${CO}' and hub_ref = ${lit(bidRef)}`) === "1 lead");
    const bidDoc = JSON.parse(sql(`select coalesce(json_agg(json_build_object('doc', doc_id, 'money', money, 'type', data->>'type', 'status', data->>'status', 'file', data->'attachments'->0->>'id')), '[]') from hub_docs where company_id = '${CO}' and path like ${lit("projects/" + bidRef + "/documents/%")}`));
    check("Drop zone: ONE Plans & Documents record (type plans, current, not money) after the retry", bidDoc.length === 1 && bidDoc[0].type === "plans" && bidDoc[0].status === "current" && bidDoc[0].money === false, JSON.stringify(bidDoc));
    const bidFile = bidDoc[0] && bidDoc[0].file;
    check("Drop zone: the PDF is stored, not a money file, and uploaded once", bidFile && sql(`select money || ' ' || stored || ' ' || content_type from hub_files where company_id = '${CO}' and id = ${lit(bidFile)}`) === "false true application/pdf"
      && sql(`select count(*) from hub_files where company_id = '${CO}' and name = 'Rehearsal_Drop-Bid plans (made up).pdf'`) === "1");
    const bidJob = sql(`select coalesce(string_agg(id::text || ' ' || status || ' ' || plan_doc, ','), '') from takeoff_jobs where company_id = '${CO}' and project_ref = ${lit(bidRef)}`);
    check("Drop zone: one job Waiting on that document", bidDoc[0] && bidJob.split(",").length === 1 && bidJob.endsWith(" queued " + bidDoc[0].doc), bidJob);
    const listed = await waitFor(async () => /Rehearsal Drop Bid \(made up\) AI takeoff/.test(await owner.locator("#ai-jobs").innerText().catch(() => "")) && (await owner.locator('#ai-jobs .ai-job[data-status="queued"]').count()) >= 1, 15000);
    check("Drop zone: the job shows Waiting in the AI takeoffs list", listed, (await owner.locator("#ai-jobs").innerText().catch(() => "")).slice(0, 300));
    check("Drop zone: the new bid joins the page's project dropdown", await owner.locator(`#pf option[value="${bidRef}"]`).count() === 1);
    await shot(owner, "dropzone-queued");
    const W2 = fs.mkdtempSync(path.join(os.tmpdir(), "takeoff-"));
    const nx2 = worker("next", "--out", W2);
    const job2 = fs.existsSync(path.join(W2, "job.json")) ? JSON.parse(fs.readFileSync(path.join(W2, "job.json"), "utf8")) : null;
    check("Worker: claims the drop-zone job and downloads its plan set (2 pages rendered)", nx2.ok && job2 && job2.project_ref === bidRef && fs.readdirSync(path.join(W2, "plan", "pages")).length === 2, nx2.out.slice(0, 300));
    // the Plans tab of the new bid lists the dropped set
    await owner.evaluate((ref) => { try { localStorage.setItem("ubp-project", ref); } catch (e) {} }, bidRef);
    const bidHub = await rpc(tOwner, "plan_hub", { p_company: CO, p_ref: bidRef });
    check("Drop zone: the new bid's Plans tab has the set (a won bid already has its plans)", bidHub.ok && (bidHub.json.sets || []).some((s) => s.doc === bidDoc[0].doc), bidHub.body);

    // Spanish: the Plans tab words
    sql(`update profiles set lang = 'es' where id = '${uid("field")}'`);
    await hubPlans(fiona);
    check("Spanish: the menu item, the switch and its words", /Planos y documentos/.test(await fiona.locator('nav.side .side-btn[data-tab="documents"]').innerText().catch(() => ""))
      && /Lista/.test(await fiona.locator("#ub-pl-mode").innerText().catch(() => "")) && /Hojas/.test(await fiona.locator("#ub-pl-mode").innerText().catch(() => "")) && /Subir planos/.test(await text(fiona)));
    await shot(fiona, "plans-phone-field-es");
    sql(`update profiles set lang = 'en' where id = '${uid("field")}'`);

    for (const p of [owner, fiona, sam, vera, office]) if (p.errs.length) check("No page errors", false, p.errs.join(" | "));
  } catch (e) { check("Suite ran without crashing", false, e && e.stack); }
  finally { cleanup(); await b.close(); }
  const failed = res.filter((x) => !x).length;
  console.log(failed ? `PLANS: ${failed} FAILED of ${res.length}` : `PLANS: all ${res.length} checks passed`);
  process.exit(failed ? 1 : 0);
})();
