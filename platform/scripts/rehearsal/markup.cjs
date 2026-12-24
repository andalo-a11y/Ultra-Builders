// Rehearsal: Plans viewer and markup (migration 0029; plan docs/plans/messaging-and-plan-markup.md §6–§8).
// MADE-UP data only. On the website project, linked to the Hub project 103-granite-ridge for this suite:
//   - the office uploads a made-up 2-page plan set (a Hub document) and prepares its sheets in the browser (pdf.js →
//     pictures, sheet number read from the title block, review, save);
//   - desktop viewer: wheel zoom draws the visible part again from the PDF (sharp lines), arrow keys change sheet;
//   - Sam's Electric (a sub with a Portal that has Plans & Documents) on a 390 px phone: swipe between sheets, pinch to
//     zoom, mark up (cloud, arrow, text), a bank number in the note is refused, save → the marked-up picture is stored;
//     "Ask as RFI" arrives in the Hub as Submitted with an "RFI: …" chat; "Send as message" to Fiona → her chat's link card opens
//     the markup;
//   - Volt Plumbing (a guest with no Portal documents) sees no sheets, can't locate the markup or open its picture;
//     an outsider gets 404.
//   . <work dir>/env.sh && node scripts/rehearsal/markup.cjs        (PLAN_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.PLAN_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge";
const DOC = "mkset_rehearsal";
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);
const TAG = "(rehearsal " + Date.now().toString(36) + ")";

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
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(400); } return false; };
const scale = (p) => p.evaluate(() => { const m = /scale\(([\d.]+)\)/.exec(document.querySelector(".pl-sheet")?.style.transform || ""); return m ? Number(m[1]) : 0; });
const counter = async (p) => ((await p.locator(".pl-bar-title small").innerText().catch(() => "")).trim());

// a made-up 2-page plan set with sheet numbers in the title block (lower right), built here so nothing real is used
function planPdf() {
  const page = (no, title) => `0 0 0 RG 2 w 36 36 1152 720 re S 120 300 400 200 re S 600 300 300 200 re S BT /F1 18 Tf 60 690 Td (${title} - MADE UP) Tj ET BT /F1 28 Tf 1060 60 Td (${no}) Tj ET`;
  const c1 = page("A-101", "First floor plan"), c2 = page("A-201", "Elevations");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1224 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1224 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  return out + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}

// touch gestures through the browser's own touch input (the phone context), so pointer events are real touches
async function touch(p, type, points) { p.cdp = p.cdp || await p.context().newCDPSession(p); await p.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points }); }
async function stageBox(p) { return p.locator(".pl-stage").boundingBox(); }
async function swipe(p, dx) {
  const b = await stageBox(p), y = b.y + b.height / 2, x0 = b.x + b.width / 2 - dx / 2;
  await touch(p, "touchStart", [{ x: x0, y, id: 1 }]);
  for (let i = 1; i <= 6; i++) { await touch(p, "touchMove", [{ x: x0 + (dx * i) / 6, y, id: 1 }]); await sleep(16); }
  await touch(p, "touchEnd", []); await sleep(500);
}
async function pinch(p, grow) {
  const b = await stageBox(p), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await touch(p, "touchStart", [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }]);
  for (let i = 1; i <= 8; i++) { const d = 30 + (grow * i) / 8; await touch(p, "touchMove", [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }]); await sleep(16); }
  await touch(p, "touchEnd", []); await sleep(500);
}
async function drag(p, a, b2) {   // a, b2: share of the sheet (0..1)
  const box = await p.locator(".pl-sheet").boundingBox();
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y];
  const [x0, y0] = at(a), [x1, y1] = at(b2);
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
  await p.mouse.up(); await sleep(150);
}

let saved = null, contactId = null, pdfId = null;
function cleanup() {
  const run = (q) => { try { sql(q); } catch (e) { console.log("cleanup:", e.message.split("\n")[0].slice(0, 200)); } };
  let files = [];
  try {
    files = JSON.parse(sql(`select coalesce(json_agg(distinct f), '[]') from (
      select unnest(array[file_id, thumb_id, preview_id]) f from plan_sheets where project_id = '${P}' and doc_id = '${DOC}'
      union all select snapshot_id from plan_markups where project_id = '${P}'
      union all select data->'attachments'->0->>'id' from hub_docs where company_id = '${CO}' and path = 'projects/${REF}/documents/${DOC}') x where f is not null`));
  } catch (e) {}
  if (pdfId) files.push(pdfId);
  files = [...new Set(files.filter((f) => /^[0-9a-f]{32}$/.test(f)))];
  run(`delete from conversations where project_id = '${P}'`);
  run(`delete from message_access_log where project_id = '${P}'`);
  run(`delete from plan_markups where project_id = '${P}'`);
  run(`delete from plan_sheets where project_id = '${P}' and doc_id = '${DOC}'`);
  run(`delete from hub_item_tags where company_id = '${CO}' and doc_id like 'rfi_m%'`);
  run(`delete from hub_docs where company_id = '${CO}' and (path like 'projects/${REF}/rfis/rfi_m%' or path = 'projects/${REF}/documents/${DOC}')`);
  run(`delete from hub_changes where company_id = '${CO}' and (doc_id like 'rfi_m%' or doc_id = '${DOC}')`);
  if (files.length) {
    const list = files.map((f) => `'${f}'`).join(",");
    run(`delete from storage.objects where bucket_id = 'hub-files' and name in (${files.map((f) => `'${CO}/${f}'`).join(",")})`);
    run(`delete from hub_files where company_id = '${CO}' and id in (${list})`);
  }
  // Sam's contact and Portal (this suite's own; portals.cjs starts from an empty directory anyway)
  run(`delete from portals where contact_id in (select id from contacts where company_id = '${CO}' and email = 'sub@rehearsal.test')`);
  run(`delete from contacts where company_id = '${CO}' and email = 'sub@rehearsal.test'`);
  void contactId;
  if (saved) {
    for (const g of saved.guests) run(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${g.org_name ? lit(g.org_name) : "null"}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict (project_id, user_id) do update set portal_id = null, org_name = excluded.org_name, role = excluded.role`);
    run(`update projects set hub_ref = ${saved.ref ? lit(saved.ref) : "null"} where id = '${P}'`);
    for (const o of saved.others) run(`update projects set hub_ref = ${lit(REF)} where id = '${o}'`);
    saved = null;
  }
}

(async () => {
  const b = await chromium.launch();
  try {
    const SAM = uid("sub"), VERA = uid("sub2"), FIONA = uid("field");
    // ---------- setup: link the project to the Hub project; Sam's Electric gets a Portal with Plans & Documents ----------
    cleanup();   // leftovers of an earlier run (nothing to restore yet)
    saved = {
      ref: sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`),
      others: sql(`select coalesce(string_agg(id::text, ','), '') from projects where hub_ref = '${REF}' and id <> '${P}'`).split(",").filter(Boolean),
      guests: JSON.parse(sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where project_id = '${P}' and user_id in ('${SAM}', '${VERA}')) g`)),
    };
    process.on("exit", () => { if (saved) cleanup(); });
    sql(`update projects set hub_ref = null where hub_ref = '${REF}' and id <> '${P}'`);
    sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
    const tOwner = await token("owner"), tSam = await token("sub"), tVera = await token("sub2"), tOut = await token("outsider");
    sql(`delete from project_guests where project_id = '${P}' and user_id = '${SAM}'`);
    const c = await rpc(tOwner, "contact_save", { p_company: CO, p_id: null, p_name: "Sam Sub", p_org: "Sam's Electric", p_kind: "sub", p_trade: "Electrical", p_email: "sub@rehearsal.test", p_phone: null });
    contactId = c.json;
    const pc = await rpc(tOwner, "portal_create", { p_contact: contactId, p_projects: [P] });
    check("Setup: Sam's Electric gets a Portal on the project", pc.ok, pc.body);
    sql(`insert into portal_screens (portal_id, company_id, screen, fields) values ('${pc.json}', '${CO}', 'documents', '{files,date,rev}') on conflict do nothing`);
    sql(`insert into portal_users (portal_id, user_id, company_id) values ('${pc.json}', '${SAM}', '${CO}') on conflict do nothing`);
    sql(`select private.portal_sync('${pc.json}')`);

    // ---------- the office uploads a made-up plan set and prepares its sheets ----------
    const office = await login(b, "office");
    await office.goto(BASE + `/plans/${P}`); await office.waitForLoadState("networkidle").catch(() => {});
    pdfId = await office.evaluate(async (body) => {
      const blob = new Blob([body], { type: "application/pdf" });
      const r = await fetch("/api/hub/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "plan-set-b-made-up.pdf", type: "application/pdf", size: blob.size, money: false }) });
      const j = await r.json(); if (!j.id) return null;
      const put = await fetch(j.url, { method: "PUT", headers: { "content-type": "application/pdf", "x-upsert": "false" }, body: blob });
      if (!put.ok) return null;
      const d = await fetch("/api/hub/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: j.id }) });
      return d.ok ? j.id : null;
    }, planPdf());
    check("Setup: the made-up plan set is uploaded", /^[0-9a-f]{32}$/.test(pdfId || ""), pdfId);
    sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values ('${CO}', 'projects/${REF}/documents/${DOC}', 'projects/${REF}/documents', '${DOC}',
      ${lit(JSON.stringify({ title: "Plan set B (made up)", type: "plans", rev: "Rev 1", status: "current", discipline: "Architectural", date: "2026-12-01",
        attachments: [{ id: pdfId, url: "/_blob/" + pdfId, name: "plan-set-b-made-up.pdf", contentType: "application/pdf" }] }))}::jsonb, false)`);
    await office.reload(); await office.waitForLoadState("networkidle").catch(() => {});
    const row = office.locator(".pl-sets li", { hasText: "plan-set-b-made-up.pdf" });
    check("Office: the Prepare panel lists the plan set's PDF", await row.count() === 1);
    await row.locator("button").click();
    const reviewed = await waitFor(async () => (await office.locator(".pl-review-row").count()) === 2, 60000);
    check("Office: both pages are drawn and pictured in the browser", reviewed, (await text(office)).slice(0, 200));
    const guessed = await office.locator(".pl-review-row input").first().inputValue().catch(() => "");
    check("Office: the sheet number is read from the title block", guessed === "A-101", guessed);
    await office.locator(".pl-review-row").nth(0).locator("input").nth(1).fill("First floor plan");
    await office.locator(".pl-review-row").nth(1).locator("input").nth(1).fill("Elevations");
    await shot(office, "plans-desktop-prepare");
    await office.locator(".pl-review .btn.primary").click();
    await waitFor(async () => (await office.locator(".pl-thumb").count()) >= 2);
    check("Office: two sheets saved with pictures", sql(`select count(*) from plan_sheets where project_id = '${P}' and doc_id = '${DOC}' and thumb_id is not null and preview_id is not null`) === "2");
    check("Office: sheet numbers and titles saved", sql(`select string_agg(coalesce(sheet_no, '?') || ' ' || coalesce(title, ''), ' | ' order by page) from plan_sheets where project_id = '${P}' and doc_id = '${DOC}'`).startsWith("A-101 First floor plan | A-201 Elevations"),
      sql(`select string_agg(coalesce(sheet_no, '?') || ' ' || coalesce(title, ''), ' | ' order by page) from plan_sheets where project_id = '${P}' and doc_id = '${DOC}'`));
    const S1 = sql(`select id from plan_sheets where project_id = '${P}' and doc_id = '${DOC}' and page = 1`);
    await shot(office, "plans-desktop-grid");

    // ---------- desktop viewer: wheel zoom → sharp lines from the PDF; arrow keys ----------
    await office.locator(`.pl-thumb[data-sheet="${S1}"]`).click();
    await office.waitForSelector(".pl-viewer"); await sleep(600);
    check("Viewer opens on the sheet", (await counter(office)).startsWith("1/2") && office.url().includes(`sheet=${S1}`), await counter(office));
    const sb = await stageBox(office);
    await office.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    for (let i = 0; i < 2; i++) { await office.mouse.wheel(0, -230); await sleep(80); }
    await sleep(300);
    const z = await scale(office);
    check("Wheel zooms in", z > 2.2, z);
    const hiOk = await waitFor(() => office.evaluate(() => { const c = document.querySelector(".pl-hi"); return !!c && c.style.display !== "none" && c.width > 0; }), 15000);
    check("At high zoom the visible part is drawn again from the PDF", hiOk);
    await shot(office, "plans-desktop-zoom");
    await office.keyboard.press("ArrowRight"); await sleep(500);
    check("Arrow key goes to the next sheet", (await counter(office)).startsWith("2/2"), await counter(office));
    // the on-screen ‹ › buttons (owner 2026-12-17: "the arrows to move to the next page do not work" — the stage took
    // the click with its pointer capture): a real mouse click on each must change the sheet
    await office.locator(".pl-nav.prev").click(); await sleep(500);
    check("The ‹ button goes back a sheet (mouse click)", (await counter(office)).startsWith("1/2"), await counter(office));
    await office.locator(".pl-nav.next").click(); await sleep(500);
    check("The › button goes to the next sheet (mouse click)", (await counter(office)).startsWith("2/2"), await counter(office));
    await office.keyboard.press("Escape"); await sleep(300);
    check("Escape closes the viewer", await office.locator(".pl-viewer").count() === 0);

    // ---------- Sam (sub with a Portal) on a phone ----------
    const sam = await login(b, "sub", true);
    await sam.goto(BASE + "/plans"); await sam.waitForLoadState("networkidle").catch(() => {});
    await waitFor(async () => (await sam.locator(".pl-thumb").count()) >= 2, 15000);
    check("Sam: /plans goes straight to his one project", new URL(sam.url()).pathname === `/plans/${P}`, sam.url());
    check("Sam: sees the shared plan set's sheets", await sam.locator(".pl-thumb").count() >= 2 && (await text(sam)).includes("A-101"));
    await shot(sam, "plans-phone-grid");
    await sam.locator(`.pl-thumb[data-sheet="${S1}"]`).click();
    await sam.waitForSelector(".pl-viewer"); await sleep(700);
    const bar = await sam.locator(".pl-bar").boundingBox(), mu = await sam.locator('[data-act="markup"]').boundingBox();
    check("Sam: the viewer's top bar is one line with Mark up on screen", !!bar && bar.height < 70 && !!mu && mu.x + mu.width <= 390, JSON.stringify([bar && bar.height, mu]));
    await swipe(sam, -220);
    check("Sam: swipe left goes to the next sheet", (await counter(sam)).startsWith("2/2"), await counter(sam));
    await swipe(sam, 220);
    check("Sam: swipe right comes back", (await counter(sam)).startsWith("1/2"), await counter(sam));
    await pinch(sam, 90);
    const zs = await scale(sam);
    check("Sam: pinch zooms in", zs > 1.3, zs);
    await sam.keyboard.press("Escape"); await sleep(300);
    await sam.locator(`.pl-thumb[data-sheet="${S1}"]`).click(); await sam.waitForSelector(".pl-viewer"); await sleep(700);

    // mark up: cloud, arrow, text
    await sam.click('[data-act="markup"]');
    await drag(sam, [0.2, 0.35], [0.45, 0.6]);
    await sam.click('.pl-tool[data-tool="arrow"]');
    await drag(sam, [0.7, 0.2], [0.5, 0.4]);
    await sam.click('.pl-tool[data-tool="text"]');
    const box = await sam.locator(".pl-sheet").boundingBox();
    await sam.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.15);
    await sam.fill(".mg-modal input.input", "Conduit here?"); await sam.click(".mg-modal button[type=submit]"); await sleep(300);
    const inked = await sam.locator(".pl-ink path, .pl-ink text").count();
    check("Sam: cloud, arrow and text are on the sheet", inked >= 3, inked);
    await shot(sam, "plans-phone-markup");
    const db = await sam.locator('[data-act="done"]').boundingBox();
    check("Sam: Done is on the screen without scrolling the toolbar", !!db && db.x >= 0 && db.x + db.width <= 390, JSON.stringify(db));
    await sam.click('[data-act="done"]');
    await sam.fill(".mg-modal textarea", "Pay me: routing 021000021 account 123456789012");
    await sam.click('[data-act="save"]'); await sleep(800);
    check("Sam: a bank number in the note is refused (page)", (await text(sam)).includes("bank") && sql(`select count(*) from plan_markups where project_id = '${P}'`) === "0");
    const c3 = await rpc(tSam, "plan_markup_save", { p_project: P, p_id: null, p_sheet: S1, p_shapes: [{ t: "rect", p: [[0.1, 0.1], [0.2, 0.2]], c: "#e5484d", w: 4 }], p_note: "routing 021000021 acct 99887766554", p_scope: "mine" });
    check("…and by the database", !c3.ok && sql(`select count(*) from plan_markups where project_id = '${P}'`) === "0", c3.body);
    await sam.fill(".mg-modal textarea", `Conduit clashes with the beam ${TAG}`);
    await sam.click('[data-act="save"]');
    await waitFor(async () => sql(`select count(*) from plan_markups where project_id = '${P}' and snapshot_id is not null`) === "1", 20000);
    const MK = sql(`select id from plan_markups where project_id = '${P}' and author_id = '${SAM}'`);
    check("Sam: the markup is saved (only his to start with)", !!MK && sql(`select scope from plan_markups where id = '${MK}'`) === "mine");
    check("Sam: the marked-up picture is stored", sql(`select count(*) from plan_markups m join hub_files f on f.company_id = m.company_id and f.id = m.snapshot_id where m.id = '${MK}' and f.stored and not f.money`) === "1"
      && sql(`select count(*) from storage.objects o join plan_markups m on o.name = m.company_id || '/' || m.snapshot_id where m.id = '${MK}'`) === "1");
    check("Sam: shapes are stored as numbers only", sql(`select jsonb_array_length(shapes) from plan_markups where id = '${MK}'`) === "3");
    // after Save (owner 2026-12-10): the saved markup under the sheet with "Ask as RFI" and "Send as message"
    await waitFor(async () => (await sam.locator(`.pl-saved[data-markup-saved="${MK}"]`).count()) === 1);
    check("Sam: after Save the markup shows with Ask as RFI and Send as message", (await sam.locator(`.pl-saved[data-markup-saved="${MK}"] [data-act="rfi"]`).count()) === 1
      && /Send as message/.test(await sam.locator(`.pl-saved [data-act="send"]`).innerText().catch(() => "")));
    await shot(sam, "plans-phone-saved");

    // Ask as RFI → Submitted in the Hub, "RFI: …" chat
    await sam.click(`.pl-saved [data-act="rfi"]`);
    await sam.click('[data-act="rfi-go"]');
    await waitFor(async () => (await text(sam)).includes("Sent to the office"), 15000);
    const rfi = sql(`select coalesce((select data->>'status' || '|' || (data->'markup'->>'id') from hub_docs where company_id = '${CO}' and path like 'projects/${REF}/rfis/rfi_m%' limit 1), '')`);
    check("Ask as RFI: in the Hub's RFIs as Submitted, with the markup", rfi === `submitted|${MK}`, rfi);
    check("Ask as RFI: the RFI carries the marked-up picture", sql(`select count(*) from hub_docs d join plan_markups m on m.id = '${MK}' where d.path like 'projects/${REF}/rfis/rfi_m%' and d.data->'attachments'->0->>'id' = m.snapshot_id`) === "1");
    check("Ask as RFI: an \"RFI: …\" chat for the answer", sql(`select count(*) from conversations where project_id = '${P}' and title like 'RFI: Conduit clashes%'`) === "1");
    check("Ask as RFI: the page says where the answer comes", (await text(sam)).includes("Messages"));

    // Send as message → Fiona (still on the saved markup's card after the RFI)
    await sam.click(`.pl-saved [data-act="send"]`);
    await sam.locator(".mg-people label", { hasText: "Fiona" }).click();
    await sam.click('[data-act="send-go"]');
    await sam.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
    const conv = (sam.url().match(/[0-9a-f-]{36}$/) || [""])[0];
    check("Send as message: Sam lands in his chat with Fiona", !!conv && sql(`select kind from conversations where id = '${conv}'`) === "direct");
    check("Send as message: the message carries the markup link", sql(`select count(*) from messages where conversation_id = '${conv}' and link->>'type' = 'markup' and link->>'ref' = '${MK}'`) === "1");

    // Fiona opens the link card
    const fiona = await login(b, "field", true);
    await fiona.goto(BASE + `/messages/${conv}`); await fiona.waitForLoadState("networkidle").catch(() => {});
    const ok = fiona.locator(".mg-modal button.btn.primary"); if (await ok.isVisible().catch(() => false)) { await ok.click(); await sleep(300); }
    await waitFor(async () => (await fiona.locator(".mg-linkcard").count()) > 0, 15000);
    await fiona.locator("a.mg-linkcard").first().click();
    await fiona.waitForSelector(".pl-viewer", { timeout: 20000 }).catch(() => {});
    await waitFor(async () => (await fiona.locator(`li[data-markup="${MK}"]`).count()) === 1, 15000);
    check("Fiona: the link card opens the sheet with the markup", (await fiona.locator(`li[data-markup="${MK}"]`).count()) === 1 && fiona.url().includes(`sheet=${S1}`), fiona.url());
    await shot(fiona, "plans-phone-fiona-link");
    const wF = await rpc(await token("field"), "plan_markup_where", { p_markup: MK });
    check("Fiona: the database locates the markup for her", wF.ok && wF.json && wF.json.sheet === S1, wF.body);

    // ---------- Volt (no Portal documents) and an outsider ----------
    const snap = sql(`select snapshot_id from plan_markups where id = '${MK}'`);
    const vs = await rpc(tVera, "plan_sheets", { p_project: P, p_doc: null });
    check("Volt: no sheets (plans not shared with them)", vs.ok ? JSON.stringify(vs.json) === "[]" : true, vs.body);
    const vw = await rpc(tVera, "plan_markup_where", { p_markup: MK });
    check("Volt: can't locate Sam's markup", !vw.ok || vw.json === null, vw.body);
    const vera = await login(b, "sub2", true);
    const vb = await vera.context().request.get(BASE + `/_blob/${snap}?p=${P}`, { maxRedirects: 0 });
    check("Volt: the marked-up picture is not served", vb.status() === 404, vb.status());
    const vb2 = await vera.context().request.get(BASE + `/_blob/${sql(`select preview_id from plan_sheets where id = '${S1}'`)}?p=${P}`, { maxRedirects: 0 });
    check("Volt: the sheet picture is not served", vb2.status() === 404, vb2.status());
    await vera.goto(BASE + `/plans/${P}?markup=${MK}`); await vera.waitForLoadState("networkidle").catch(() => {}); await sleep(800);
    check("Volt: the page shows no sheets and no viewer", (await vera.locator(".pl-thumb").count()) === 0 && (await vera.locator(".pl-viewer").count()) === 0);
    check("Volt: can't send or ask an RFI from the markup", !(await rpc(tVera, "plan_markup_send", { p_markup: MK, p_people: [FIONA], p_text: null })).ok
      && !(await rpc(tVera, "plan_markup_to_rfi", { p_markup: MK, p_subject: "x", p_question: "y" })).ok);
    const out = await login(b, "outsider");
    // (the app shell streams first, so a page's "not found" can arrive with status 200: check what is shown)
    const ro = await out.context().request.get(BASE + `/plans/${P}`, { maxRedirects: 0 });
    const roBody = await ro.text();
    await out.goto(BASE + `/plans/${P}?markup=${MK}`); await out.waitForLoadState("networkidle").catch(() => {});
    check("Outsider: the plans page is \"Page not found\", nothing of the project", (ro.status() === 404 || roBody.includes("noindex")) && !roBody.includes("Rehearsal website project")
      && (await text(out)).includes("Page not found") && (await out.locator(".pl-page").count()) === 0, ro.status());
    const ob = await out.context().request.get(BASE + `/_blob/${snap}?p=${P}`, { maxRedirects: 0 });
    check("Outsider: the marked-up picture is not served", ob.status() === 404, ob.status());
    const os = await rpc(tOut, "plan_sheets", { p_project: P, p_doc: null });
    check("Outsider: the database lists no sheets", !os.ok || JSON.stringify(os.json) === "[]", os.body);
    const r0 = await fetch(BASE + `/plans/${P}`, { redirect: "manual" });
    check("Signed out: /plans sends you to sign in", [302, 303, 307, 308].includes(r0.status), r0.status);

    for (const p of [office, sam, fiona, vera, out]) check(`No page errors (${new URL(p.url()).pathname})`, p.errs.length === 0, p.errs.join(" | "));
  } catch (e) {
    check("suite ran to the end", false, e.stack);
  } finally {
    await b.close();
    cleanup();
  }
  const failed = res.filter((x) => !x).length;
  console.log(failed ? `${failed} of ${res.length} checks FAILED` : `ALL ${res.length} MARKUP CHECKS PASSED`);
  process.exit(failed ? 1 : 0);
})();
