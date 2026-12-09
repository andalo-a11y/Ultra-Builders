// Rehearsal: 3D walkthroughs (owner decisions 2026-12-09; plan docs/plans/walkthrough.md; migration 0035). MADE-UP data only:
// the plan set and spec book are drawn here with pdf-lib (a two-storey box house), never a real client's plans.
//   . <work dir>/env.sh && node scripts/rehearsal/walkthrough.cjs        (WT_SHOTS=<dir> for the screenshot set)
// What it checks:
//   * owner builds from the Walkthroughs page: uploads the plan set + spec book (they become project Documents), pdf.js
//     reads them in the browser, the walkthrough Edge Function asks the (fake) model once per plan sheet and once for the
//     spec book, the Draft is saved with both levels, rooms, a stair and the real token use logged; what reached the
//     model holds no names or emails
//   * a plan set marked EXPENSIVE stops at the $10-per-build limit and says so
//   * office can build too; field crew see only walkthroughs of projects they're assigned to and can't build or change
//     them; subs, another company and signed-out visitors get nothing
//   * Draft -> Reviewed -> shared: the client sees it on their portal's Walkthrough page (Reviewed + shared only, never a
//     draft, no download), and the viewer works on a phone, an iPad and a desktop with the disclaimer on screen
//   * archive hides it (also from the client), restore brings it back, a Draft can be deleted, a Reviewed one can't, and
//     the 90-day clean-up archives an unused Draft
const H = require("./hub-helpers.cjs");
const { chromium, BASE, DIR, sql, lit, sleep, suite, PROJ, CO_ID, WEB_PROJ } = H;
// sign in; a page still settling after sign-in (a guest's landing redirect) can abort the next goto: try it once more
async function login(b, who, opts) {
  const p = await H.login(b, who, opts);
  await p.waitForLoadState("networkidle").catch(() => {});
  const go = p.goto.bind(p);
  // pages are server-rendered: don't wait for the web font (fonts.googleapis.com can be slow from the test machine)
  p.goto = async (url, o) => { o = { waitUntil: "domcontentloaded", ...o }; try { return await go(url, o); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(800); return go(url, o); } };
  return p;
}
const fs = require("fs");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require(path.join(__dirname, "../../node_modules/pdf-lib"));
const { check, done } = suite("walkthrough");
const SH = (process.env.WT_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
try { fs.mkdirSync(SH, { recursive: true }); } catch (e) {}
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET, PASS = "Rehearsal-Pass-2026";
const TAG = "Rehearsal WT";
const LOG = DIR + "/fake-claude.jsonl";
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const IPAD = { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const text = async (p) => (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
const shot = (p, name) => p.screenshot({ path: SH + name + ".png" }).catch(() => {});
const apiGet = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { cache: "no-store" }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 300) }; }, url);
const apiPost = (p, body) => p.evaluate(async (b) => { const r = await fetch("/api/walkthrough", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, json: j, body: t.slice(0, 300) }; }, body);

// ---------------------------------------------------------------- the made-up drawings
// Tabloid sheets at 1/4" = 1'-0" (18 points per foot); the house is 40 ft x 30 ft, its top left corner at (200, 120) on the sheet.
const PPF = 18, X0 = 200, Y0 = 120, PH = 792;
async function planSet({ expensive = false } = {}) {
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const sheet = () => pdf.addPage([1224, PH]);
  const label = (pg, s, x, z, size = 11, f = bold) => { const w = f.widthOfTextAtSize(s, size); pg.drawText(s, { x: X0 + x * PPF - w / 2, y: PH - (Y0 + z * PPF) - size / 3, size, font: f, color: rgb(0, 0, 0) }); };
  const wall = (pg, x0, z0, x1, z1) => pg.drawRectangle({ x: X0 + x0 * PPF, y: PH - (Y0 + z1 * PPF), width: (x1 - x0) * PPF, height: (z1 - z0) * PPF, color: rgb(0.1, 0.1, 0.1) });
  const shell = (pg) => { wall(pg, 0, 0, 40, 0.5); wall(pg, 0, 29.5, 40, 30); wall(pg, 0, 0, 0.5, 30); wall(pg, 39.5, 0, 40, 30); };
  const block = (pg, title, sheetNo) => {
    label(pg, title, 20, 33.5, 16); pg.drawText(`SCALE: 1/4" = 1'-0"`, { x: X0 + 20 * PPF - 50, y: PH - (Y0 + 35 * PPF), size: 10, font, color: rgb(0, 0, 0) });
    pg.drawText(sheetNo, { x: 1120, y: 40, size: 14, font: bold, color: rgb(0, 0, 0) });
    pg.drawText("REHEARSAL RESIDENCE (MADE UP)", { x: 900, y: 40, size: 9, font, color: rgb(0, 0, 0) });
  };
  // cover: no walls, so it isn't a plan sheet and never goes to the model
  const c = sheet(); c.drawText("REHEARSAL RESIDENCE", { x: 400, y: 450, size: 28, font: bold }); c.drawText("SHEET INDEX: A1.1 FIRST FLOOR PLAN, A1.2 SECOND FLOOR PLAN", { x: 330, y: 400, size: 12, font });
  // first floor: living + dining on the left, kitchen and bath on the right; a stair going up from the living room
  const a = sheet(); shell(a);
  wall(a, 22, 0.5, 22.5, 12); wall(a, 22, 15, 22.5, 29.5);            // the partition, a door at z 12-15
  wall(a, 22.5, 15, 30, 15.5); wall(a, 33, 15, 39.5, 15.5);            // kitchen | bath, a door at x 30-33
  label(a, "LIVING", 11, 20); label(a, "DINING", 11, 6); label(a, "KITCHEN", 31, 7); label(a, "BATH", 31, 23); label(a, "UP", 4, 26, 9, font);
  if (expensive) label(a, "EXPENSIVE", 31, 27, 8, font);
  block(a, "FIRST FLOOR PLAN", "A1.1");
  // second floor: a bedroom and a bath
  const b = sheet(); shell(b);
  wall(b, 22, 0.5, 22.5, 12); wall(b, 22, 15, 22.5, 29.5);
  label(b, "BEDROOM", 11, 8); label(b, "BATH", 31, 8);
  block(b, "SECOND FLOOR PLAN", "A1.2");
  return Buffer.from(await pdf.save());
}
async function specBook() {
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage([612, 792]);
  p.drawText("SECTION 09 30 00 - TILING (MADE UP)", { x: 72, y: 700, size: 12, font });
  p.drawText("KITCHEN FLOOR: PORCELAIN TILE, 12 x 24, MATTE.", { x: 72, y: 670, size: 11, font });
  return Buffer.from(await pdf.save());
}

// ---------------------------------------------------------------- state put back at the end
const uid = (email) => sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
async function ensureUser(email, name) {
  let id = uid(email);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASS, email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email) values ('${id}', ${lit(name)}, ${lit(email)}) on conflict (id) do update set full_name = excluded.full_name`);
  return id;
}
const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`);
const usage0 = sql(`select coalesce(max(id), 0) from assistant_usage`);
const settings0 = sql(`select coalesce((select model from assistant_settings where company_id = '${CO_ID}'), '')`);
const docs0 = new Set(sql(`select doc_id from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/documents'`).split("\n").filter(Boolean));
let portalId = "", contactId = "";
function clean() {
  sql(`delete from walkthrough_models where company_id = '${CO_ID}' and title like ${lit(TAG + "%")}`);
  // the plan sets uploaded here (Documents rows and their files)
  const now = sql(`select doc_id from hub_docs where company_id = '${CO_ID}' and parent = 'projects/${PROJ}/documents'`).split("\n").filter(Boolean);
  for (const d of now.filter((d) => !docs0.has(d))) {
    const files = sql(`select coalesce(string_agg(a->>'id', ','), '') from hub_docs, jsonb_array_elements(data->'attachments') a where company_id = '${CO_ID}' and path = 'projects/${PROJ}/documents/${d}'`).split(",").filter((f) => /^[0-9a-f]{32}$/.test(f));
    sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'projects/${PROJ}/documents/${d}'`);
    for (const f of files) sql(`delete from hub_files where company_id = '${CO_ID}' and id = '${f}'`);
  }
  if (portalId) sql(`delete from portals where id = '${portalId}'`);
  if (contactId) sql(`delete from contacts where id = '${contactId}'`);
  // this suite's AI spend ($12 of it is the made-up EXPENSIVE build) doesn't count against later suites' monthly budget
  sql(`delete from assistant_usage where id > ${usage0} and company_id = '${CO_ID}'`);
  if (settings0 && settings0 !== "claude-opus-5-5") sql(`update assistant_settings set model = ${lit(settings0)} where company_id = '${CO_ID}'`);
  if (oldRef !== PROJ) sql(`update projects set hub_ref = ${oldRef ? lit(oldRef) : "null"} where id = '${WEB_PROJ}'`);
}

// ---------------------------------------------------------------- driving the build form
async function build(p, { title, plans, spec, fromDoc }) {
  await p.goto(BASE + `/hub/walkthrough?view=build&project=${PROJ}`);
  await p.waitForSelector("#wt-build", { timeout: 15000 });
  await p.waitForFunction(() => document.querySelector("select[name=plans]").options.length > 1, null, { timeout: 15000 });
  if (fromDoc) await p.evaluate((v) => { const s = document.querySelector("select[name=plans]"); s.value = v; }, fromDoc);
  else {
    // pick "Upload a PDF" without the native file dialog, then hand the file to the hidden input
    await p.evaluate(() => { const s = document.querySelector("select[name=plans]"); s.value = "upload"; });
    await p.setInputFiles("input[name=plansFile]", { name: "rehearsal-plans.pdf", mimeType: "application/pdf", buffer: plans });
  }
  if (spec) {
    await p.evaluate(() => { const s = document.querySelector("select[name=spec]"); s.value = "upload"; });
    await p.setInputFiles("input[name=specFile]", { name: "rehearsal-spec.pdf", mimeType: "application/pdf", buffer: spec });
  }
  await p.fill("input[name=title]", title);
  await p.click("#wt-go");
  // the build is over when the button is back (a $10 stop logs a red line first, then still saves the draft)
  await p.waitForFunction(() => !document.getElementById("wt-go").disabled, null, { timeout: 150000 }).catch(() => {});
  return (await p.locator("#wt-log").innerText().catch(() => "")).replace(/\s+/g, " ");
}
const row = (title) => { const r = sql(`select row_to_json(w)::text from walkthrough_models w where company_id = '${CO_ID}' and title = ${lit(title)} order by updated_at desc limit 1`); return r ? JSON.parse(r) : null; };
async function viewerOk(p, name) {
  await p.waitForSelector("body[data-ready='1']", { timeout: 30000 }).catch(() => {});
  const ready = await p.evaluate(() => document.body.dataset.ready === "1");
  const disc = await p.locator("#wt-disc").isVisible().catch(() => false);
  const discText = await p.locator("#wt-disc").innerText().catch(() => "");
  const canvas = await p.evaluate(() => { const c = document.getElementById("c"); return !!c && c.width > 100 && c.height > 100; });
  const down = await p.evaluate(() => document.querySelectorAll("a[download], a[href$='.json'], a[href^='blob:'], a[href^='data:']").length);
  await sleep(600); await shot(p, name);
  return { ready, disc, discText, canvas, down };
}

(async () => {
  const b = await chromium.launch();
  try {
    clean();
    // the Hub project and the website project the field worker is assigned to are the same project here (as portals.cjs)
    sql(`delete from projects where company_id = '${CO_ID}' and hub_ref = '${PROJ}' and id <> '${WEB_PROJ}'`);
    sql(`update projects set hub_ref = '${PROJ}' where id = '${WEB_PROJ}'`);
    // the $10 stop is per build at the model's real price; the rehearsal company uses the default model (Opus)
    if (settings0 && settings0 !== "claude-opus-5-5") sql(`update assistant_settings set model = 'claude-opus-5-5' where company_id = '${CO_ID}'`);
    const logAt = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
    const plans = await planSet(), spec = await specBook(), pricey = await planSet({ expensive: true });

    // ================= owner: build from an upload =================
    const o = await login(b, "owner");
    await o.goto(BASE + "/hub/walkthrough");
    const ot = await text(o);
    check("Owner: Walkthroughs page opens on Build, with the disclaimer", await o.locator("#sw-build[aria-selected=true]").count() === 1 && await o.locator("#wt-disc").isVisible() && /not for dimensions/i.test(ot), ot.slice(0, 200));
    await shot(o, "wt-desktop-build");
    const T1 = TAG + " Granite";
    const log1 = await build(o, { title: T1, plans, spec });
    check("Owner: build finishes and offers Open", await o.locator("#wt-open:not([hidden])").count() === 1, log1);
    const r1 = row(T1);
    check("Draft saved on the project", r1 && r1.status === "draft" && !r1.client_shared && r1.project_id === WEB_PROJ && r1.source === "build" && r1.look === "neutral", r1 && JSON.stringify({ s: r1.status, p: r1.project_id }));
    const m1 = (r1 && r1.model) || { levels: [] };
    const names = m1.levels.map((l) => l.name), labels = m1.levels.flatMap((l) => l.labels.map((x) => x[0]));
    check("Model: two levels named from the plans", names.join("|") === "First Floor|Second Floor", names.join("|"));
    check("Model: rooms from the sheets", ["Living", "Dining", "Kitchen", "Bath", "Bedroom"].every((n) => labels.includes(n)), labels.join(","));
    check("Model: a stair between the floors, with an opening upstairs", m1.stairs.length === 1 && m1.stairs[0].frm === 0 && m1.stairs[0].to === 1 && m1.levels[1].holes.length === 1, JSON.stringify(m1.stairs));
    check("Model: furniture placed (sofa, dining table, bed)", ["sofa", "dining", "bed"].every((t) => m1.levels.some((l) => l.items.some((i) => i[0] === t))), JSON.stringify(m1.levels.map((l) => l.items.map((i) => i[0]))));
    check("Model: the spec book's kitchen tile used", m1.levels[0] && m1.levels[0].floors.length === 1 && labels.length > 0 && r1.meta.finishes.some((f) => f.room === "Kitchen" && f.floor === "tile"), JSON.stringify(r1 && r1.meta.finishes));
    check("Model: neutral site (not the Appel look)", m1.site && m1.site.preset === "neutral");
    check("AI use logged: 3 calls (spec + 2 plan sheets), real tokens", r1 && r1.ai_calls === 3 && Number(r1.ai_in_tokens) === 3000 && Number(r1.ai_out_tokens) === 150 && Number(r1.ai_cost_usd) > 0, r1 && `${r1.ai_calls} calls, ${r1.ai_in_tokens} in, ${r1.ai_out_tokens} out, $${r1.ai_cost_usd}`);
    check("AI use also in the company's monthly usage", Number(sql(`select count(*) from assistant_usage where id > ${usage0} and company_id = '${CO_ID}'`)) === 3);
    check("Build log says what it spent", /\$0\.\d\d/.test(log1) && /3 /.test(log1), log1);
    check("Plan set + spec book became project Documents (Plans / Spec)", sql(`select string_agg(data->>'type', ',' order by data->>'type') from hub_docs where company_id = '${CO_ID}' and path in ('projects/${PROJ}/documents/${r1.doc_id}', 'projects/${PROJ}/documents/${r1.spec_doc_id}')`) === "plans,spec");
    // what reached the model: the sheets and spec text only, never people
    const sent = fs.existsSync(LOG) ? fs.readFileSync(LOG).subarray(logAt).toString("utf8").split("\n").filter((l) => /plan set/.test(l)) : [];
    const people = sql(`select string_agg(full_name || '|' || coalesce(email, ''), '|') from profiles`).split("|").filter((s) => s.length > 3);
    check("Model got 3 requests: 2 sheet pictures + the spec text", sent.length === 3 && sent.filter((l) => /"type":"image"/.test(l)).length === 2, sent.length);
    check("Nothing about people reached the model (names, emails, project name)", sent.length && !people.some((x) => sent.some((l) => l.includes(x))) && !sent.some((l) => /@|Granite Ridge|11111111-1111/.test(l)), people.filter((x) => sent.some((l) => l.includes(x))).join(","));
    // the draft in the viewer
    await o.click("#wt-open");
    const v1 = await viewerOk(o, "wt-desktop-viewer-draft");
    check("Owner: viewer ready, disclaimer on screen, Draft badge", v1.ready && v1.disc && /not for dimensions/i.test(v1.discText) && await o.locator("#draft").isVisible(), JSON.stringify(v1));
    check("Viewer: level buttons for both floors + whole house", await o.locator("#lvbar button").count() === 3);
    check("Viewer: no download of the model", v1.down === 0);
    check("No page errors (owner)", o.errs.length === 0, o.errs.join(" | "));

    // ================= the $10 stop =================
    const T2 = TAG + " Expensive";
    const log2 = await build(o, { title: T2, plans: pricey });
    const r2 = row(T2);
    check("$10 per build: stops and says so", /\$10/.test(log2) && r2 && r2.warnings.some((w) => /\$10 AI limit/.test(w)), log2.slice(-160) + " | " + JSON.stringify(r2 && r2.warnings));
    check("$10 per build: no request after the limit (1 call)", r2 && r2.ai_calls === 1 && Number(r2.ai_cost_usd) >= 10, r2 && `${r2.ai_calls} calls $${r2.ai_cost_usd}`);
    const more = r2 ? await apiPost(o, { action: "ai", id: r2.id, kind: "spec", spec: "KITCHEN FLOOR TILE" }) : { status: 0 };
    check("$10 per build: the function refuses another request", more.json && more.json.ok === false && more.json.stop === "cap", more.body);
    check("$10 build still saved as a Draft from the drawings", r2 && r2.status === "draft" && r2.model.levels.length >= 1);

    // ================= office builds too =================
    const of = await login(b, "office");
    await of.goto(BASE + "/hub/walkthrough");
    check("Office: has the Build switch", await of.locator("#sw-build").count() === 1);
    const T3 = TAG + " Office";
    const log3 = await build(of, { title: T3, fromDoc: `doc:${r1.doc_id}:${r1.source_file_id}` });
    const r3 = row(T3);
    check("Office: builds from the project's Documents", r3 && r3.status === "draft" && r3.doc_id === r1.doc_id && r3.model.levels.length === 2, log3 + " | " + await of.evaluate(() => [...document.querySelectorAll("select[name=plans] option")].map((o) => o.value).join(",")));
    check("No page errors (office)", of.errs.length === 0, of.errs.join(" | "));

    // ================= field crew =================
    const f = await login(b, "field");
    await f.goto(BASE + "/hub/walkthrough");
    const ft = await text(f);
    check("Field (assigned): sees the project's walkthroughs", ft.includes(T1) && ft.includes(T3), ft.slice(0, 300));
    check("Field: no Build switch, no build form, no actions", await f.locator("#sw-build, #wt-build, button[data-act]").count() === 0);
    check("Field: AI spend and build notes not shown", !/AI \$|\$0\.0/.test(ft));
    await f.goto(BASE + `/hub/walkthrough?id=${r1.id}`);
    const fv = await viewerOk(f, "wt-field-viewer");
    check("Field: opens the viewer with the disclaimer", fv.ready && fv.disc);
    const fpost = [await apiPost(f, { action: "status", id: r1.id, value: "reviewed" }), await apiPost(f, { action: "delete", id: r3.id }),
      await apiPost(f, { action: "save", id: null, project: PROJ, title: TAG + " Field", model: m1, meta: {}, warnings: [] }), await apiPost(f, { action: "ai", id: r1.id, kind: "spec", spec: "x" })];
    check("Field: can't change, delete, build or spend AI", fpost.every((x) => x.status >= 400) && row(T1).status === "draft" && !!row(T3) && !row(TAG + " Field"), fpost.map((x) => x.status).join(","));
    const f2 = await login(b, "field2");
    await f2.goto(BASE + "/hub/walkthrough");
    const f2t = await text(f2);
    check("Field (not assigned): sees none of them", !f2t.includes(T1) && !f2t.includes(T3), f2t.slice(0, 200));
    const f2v = await f2.goto(BASE + `/hub/walkthrough?id=${r1.id}`);
    check("Field (not assigned): viewer refused", f2v.status() === 404 && await f2.locator("#c").count() === 0);
    const f2api = await apiGet(f2, `/api/walkthrough?project=${PROJ}`);
    check("Field (not assigned): API lists nothing", !(f2api.json && f2api.json.list && f2api.json.list.length), f2api.body);
    await f.context().close(); await f2.context().close();

    // ================= sub, another company, signed out =================
    for (const who of ["sub", "outsider"]) {
      const s = await login(b, who);
      await s.goto(BASE + "/hub/walkthrough"); const st = await text(s);
      const sv = await s.goto(BASE + `/hub/walkthrough?id=${r1.id}`);
      const sapi = await apiGet(s, `/api/walkthrough?project=${PROJ}`);
      const spost = await apiPost(s, { action: "status", id: r1.id, value: "reviewed" });
      check(`${who}: nothing listed, viewer refused, API refused`, !st.includes(T1) && await s.locator("#c").count() === 0 && (sv.status() >= 300 || !(await text(s)).includes(T1))
        && !(sapi.json && sapi.json.list && sapi.json.list.length) && spost.status >= 400, `${sv.status()} ${sapi.status} ${spost.status}`);
      await s.context().close();
    }
    const anon = await (await b.newContext()).newPage();
    const ar = await anon.request.get(BASE + `/hub/walkthrough?id=${r1.id}`, { maxRedirects: 0 });
    const aapi = await anon.request.post(BASE + "/api/walkthrough", { data: { action: "status", id: r1.id, value: "reviewed" }, maxRedirects: 0 });
    const ajs = await anon.request.get(BASE + "/w3d/viewer-1.js", { maxRedirects: 0 });
    check("Signed out: page sends to sign-in, API refused, viewer code not served", ar.status() >= 300 && ar.status() < 400 && /login/.test(ar.headers().location || "") && aapi.status() >= 300 && ajs.status() !== 200,
      `${ar.status()} ${aapi.status()} ${ajs.status()}`);

    // ================= Reviewed -> shared -> the client's portal =================
    const clientId = await ensureUser("client@rehearsal.test", "Carla Client");
    const owner = uid("owner@rehearsal.test");
    sql(`delete from contacts where company_id = '${CO_ID}' and email = 'client@rehearsal.test'`);
    contactId = sql(`insert into contacts (company_id, name, org, kind, email, created_by) values ('${CO_ID}', 'Carla Client', null, 'client', 'client@rehearsal.test', '${owner}') returning id`).split("\n")[0];
    portalId = sql(`insert into portals (company_id, contact_id, created_by) values ('${CO_ID}', '${contactId}', '${owner}') returning id`).split("\n")[0];
    sql(`insert into portal_users (portal_id, user_id, company_id) values ('${portalId}', '${clientId}', '${CO_ID}')`);
    sql(`insert into portal_projects (portal_id, project_id, company_id, added_by) values ('${portalId}', '${WEB_PROJ}', '${CO_ID}', '${owner}')`);
    sql(`select private.portal_sync('${portalId}')`);
    const cl = await login(b, "client", PHONE);
    await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}`);
    const c0 = await text(cl);
    check("Client: nothing yet (drafts are never shown)", !c0.includes(TAG) && await cl.locator("#wt-disc").isVisible(), c0.slice(0, 200));
    const cdraft = await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}&id=${r1.id}`);
    check("Client: a draft can't be opened by its id", cdraft.status() === 404 && await cl.locator("#c").count() === 0);
    // the owner can't share a draft
    const early = await apiPost(o, { action: "share", id: r1.id, value: true });
    check("Only a Reviewed walkthrough can be shared", early.status === 400 && !row(T1).client_shared, early.body);
    o.on("dialog", (d) => d.accept());
    await o.goto(BASE + `/hub/walkthrough?view=done&project=${PROJ}`);
    const item = (id) => o.locator(`.wt-item[data-id="${id}"]`);
    await item(r1.id).locator("button[data-act=status][data-v=reviewed]").click(); await o.waitForLoadState("load"); await sleep(1500);
    await item(r1.id).locator("button[data-act=share][data-v='1']").click(); await o.waitForLoadState("load"); await sleep(1500);
    const r1b = row(T1);
    check("Owner: marks it Reviewed and shares it (who and when kept)", r1b.status === "reviewed" && r1b.client_shared && r1b.reviewed_by === owner && r1b.shared_by === owner, `${r1b.status} ${r1b.client_shared}`);
    await shot(o, "wt-desktop-list");
    await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}`);
    const c1 = await text(cl);
    check("Client: sees the Reviewed + shared one only", c1.includes(T1) && !c1.includes(T2) && !c1.includes(T3), c1.slice(0, 300));
    check("Client: no AI spend, build notes or status shown", !/\$|Draft|Reviewed|AI /.test(c1.replace(/not for dimensions/i, "")), c1.slice(0, 300));
    await shot(cl, "wt-phone-client-list");
    const cnav = await (async () => { await cl.goto(BASE + "/hub"); await sleep(2500); return cl.locator("a[href*='/hub/walkthrough?guest=']").count(); })();
    check("Client: Walkthrough in their portal's menu", cnav >= 1);
    await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}&id=${r1.id}`);
    const cv = await viewerOk(cl, "wt-phone-client-viewer");
    check("Client phone (390x844): viewer ready, disclaimer, no download", cv.ready && cv.disc && cv.canvas && cv.down === 0, JSON.stringify(cv));
    check("Client phone: joystick shown", await cl.locator("#joy").isVisible().catch(() => false));
    check("Client phone: no Draft badge, no editing", !(await cl.locator("#draft").isVisible().catch(() => false)));
    const capi = await apiPost(cl, { action: "status", id: r1.id, value: "draft" });
    check("Client: can't change it", capi.status >= 400 && row(T1).status === "reviewed", capi.body);
    check("No page errors (client)", cl.errs.length === 0, cl.errs.join(" | "));
    // one 3D view at a time (headless Chrome draws WebGL on the CPU; several at once starve the next page)
    await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}`);
    // iPad and desktop
    const ip = await login(b, "client", IPAD);
    await ip.goto(BASE + `/hub/walkthrough?guest=${CO_ID}&id=${r1.id}`);
    const iv = await viewerOk(ip, "wt-ipad-client-viewer");
    check("Client iPad (820x1180): viewer ready with the disclaimer", iv.ready && iv.disc && iv.canvas, JSON.stringify(iv));
    await ip.context().close();
    const cd = await login(b, "client");
    await cd.goto(BASE + `/hub/walkthrough?guest=${CO_ID}&id=${r1.id}`);
    const dv = await viewerOk(cd, "wt-desktop-client-viewer");
    await cd.click("#bDoll").catch(() => {}); await sleep(900); await shot(cd, "wt-desktop-client-dollhouse");
    check("Client desktop: viewer ready, disclaimer, minimap, walk/dollhouse", dv.ready && dv.disc && await cd.locator("#map").isVisible() && await cd.locator("#bWalk").count() === 1 && await cd.locator("#bDoll").count() === 1, JSON.stringify(dv));
    await cd.context().close();
    // owner's phone: the page and the viewer
    const op = await login(b, "owner", PHONE);
    await op.goto(BASE + `/hub/walkthrough?view=done&project=${PROJ}`);
    check("Owner phone: list with the disclaimer, no sideways scroll", await op.locator("#wt-disc").isVisible() && await op.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await shot(op, "wt-phone-list");
    await op.goto(BASE + `/hub/walkthrough?view=build&project=${PROJ}`); await shot(op, "wt-phone-build");
    await op.goto(BASE + `/hub/walkthrough?id=${r1.id}`);
    const opv = await viewerOk(op, "wt-phone-viewer");
    check("Owner phone: viewer ready", opv.ready && opv.disc);
    await op.context().close();

    // ================= archive / restore / delete / 90 days =================
    await o.goto(BASE + `/hub/walkthrough?view=done&project=${PROJ}`);
    await item(r1.id).locator("button[data-act=archive][data-v='1']").click(); await o.waitForLoadState("load"); await sleep(1500);
    const r1c = row(T1);
    check("Archive: hidden, kept, sharing stopped", r1c.archived_at && !r1c.client_shared && r1c.status === "reviewed" && await item(r1.id).isHidden());
    await cl.goto(BASE + `/hub/walkthrough?guest=${CO_ID}`);
    check("Archive: the client no longer sees it", !(await text(cl)).includes(T1));
    await o.check("#wt-arch"); await sleep(300);
    check("Show archived brings it into the list", await item(r1.id).isVisible());
    await item(r1.id).locator("button[data-act=archive][data-v='0']").click(); await o.waitForLoadState("load"); await sleep(1500);
    check("Restore: back in the list (not shared again by itself)", !row(T1).archived_at && !row(T1).client_shared && await item(r1.id).isVisible());
    const delRev = await apiPost(o, { action: "delete", id: r1.id });
    check("A Reviewed walkthrough can't be deleted (archive it instead)", delRev.status === 400 && !!row(T1), delRev.body);
    await item(r2.id).locator("button[data-act=delete]").click(); await o.waitForLoadState("load"); await sleep(1500);
    check("Delete a Draft", !row(T2));
    sql(`update walkthrough_models set updated_at = now() - interval '91 days' where id = '${r3.id}'`);
    sql(`update walkthrough_models set updated_at = now() - interval '91 days' where id = '${r1.id}'`);
    const ret = sql(`select public.walkthrough_retention()`);
    check("90 days unused: the Draft is archived, not deleted; a Reviewed one stays", row(T3).archived_at && !row(T1).archived_at && /walkthroughs_archived/.test(ret), ret);
    check("No page errors (owner, end)", o.errs.length === 0, o.errs.join(" | "));
  } catch (e) {
    check("suite ran without crashing", false, e && e.stack);
  } finally {
    await b.close().catch(() => {});
    try { clean(); } catch (e) { check("clean up", false, e.message); }
    done();
  }
})();
