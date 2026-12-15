// Rehearsal: clients and subs add photos and files (owner decisions 2026-12-07; plan docs/adr/plan-photos-copy.md; 0020),
// through their Portal (0024). Rewritten 2026-12-08: the old separate shared pages (/projects/<id>/shared/…) were retired
// by Portals on 2026-12-07 and now just open the Hub, so this suite gives the client and Sam (sub) portals and works
// through the Hub's portal view and the upload API it uses.
// The client adds a site photo on Site Photos in the Hub (photos lose their GPS/camera data), a photo for a punch item
// shared with them and a Word file for the office with a note; an HTML file is refused; Sam can't open the client's
// photo; the office sees all three under "From clients & subs", adds the punch photo to the item (now Sam, whose item it
// is, can open it) and the site photo to Site Photos (now the client's Site Photos have it), marks the rest handled;
// staff add photos to Site Photos from the website; field staff see the inbox.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/", FX = DIR + "/fixtures-up/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", SECRET = process.env.REHEARSAL_SECRET;
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => (s == null ? "null" : "'" + String(s).replace(/'/g, "''") + "'");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + String(d).slice(0, 300) : "")); };
const P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge", CO = "11111111-1111-1111-1111-111111111111";
const PUNCH = "Touch up paint";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, REF);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub since 2026-12-09; start from Home so a following "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/home"); await sleep(300); }
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(500);
  // a guest's landing page can still be redirecting to the Hub: go again once if a navigation is cut short
  const go = p.goto.bind(p);
  p.goto = async (url, o) => { try { return await go(url, o); } catch (e) { if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e; await sleep(800); return go(url, o); } };
  return p;
}
const blob = async (p, id) => (await p.request.get(`${BASE}/_blob/${id}?p=${P}`, { maxRedirects: 0 })).status();
const okStatus = (s) => s === 200 || s === 302;
async function hubReady(p) { await p.waitForFunction(() => window.__hubAPI && window.__hubAPI.pid, null, { timeout: 20000 }).catch(() => {}); await sleep(2000); }
// what the portal page does for a file (src/hub/portal.ts): register it, put the bytes, say it's done
const apiUpload = (p, a) => p.evaluate(async (a) => {
  const post = (b) => fetch("/api/guest/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const bytes = Uint8Array.from(atob(a.b64), (c) => c.charCodeAt(0)), body = { project: a.project, page: a.page, item: a.item, note: a.note };
  const r = await post({ ...body, name: a.name, type: a.type, size: bytes.length });
  if (!r.ok) return { status: r.status, body: await r.text() };
  const j = await r.json();
  const put = await fetch(j.url, { method: "PUT", headers: { "content-type": a.type, "x-upsert": "false" }, body: bytes });
  if (!put.ok) return { status: put.status, body: "put failed" };
  const d = await post({ ...body, done: j.id });
  return { status: d.status, id: j.id, body: await d.text() };
}, { ...a, b64: fs.readFileSync(a.file).toString("base64") });
function fixtures() {
  fs.mkdirSync(FX, { recursive: true });
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
for n, c in (("punch.jpg", (200, 80, 40)), ("site.jpg", (40, 120, 200)), ("staff.jpg", (60, 160, 60))):
    im = Image.new("RGB", (1600, 1200), c); ex = Image.Exif(); ex[0x010F] = "TestCam"
    ex[0x8825] = {1: "N", 2: (37.0, 56.0, 0.0), 3: "W", 4: (107.0, 48.0, 0.0)}
    im.save(${JSON.stringify(FX)} + n, exif=ex)
import zipfile; z = zipfile.ZipFile(${JSON.stringify(FX + "invoice.docx")}, "w"); z.writestr("word/document.xml", "<w/>"); z.close()`]);
  fs.writeFileSync(FX + "bad.html", "<script>alert(1)</script>");
  fs.writeFileSync(FX + "fake.jpg", "This is a text file pretending to be a photo.\n".repeat(40));
  fs.writeFileSync(FX + "page.jpg", "<!doctype html><html><body><script>alert(document.cookie)</script></body></html>");
}
const EMAILS = "('client@rehearsal.test','sub@rehearsal.test')";
let oldGuests = "[]";
const clean = () => {
  sql(`delete from contacts where company_id = '${CO}' and email in ${EMAILS}`);   // their portals, screens, people, guest rows and pages go with them
  sql(`delete from hub_item_tags where project_id = '${P}' and page = 'hub-punch' and doc_id = 'p1'`);
  sql(`delete from hub_docs where company_id = '${CO}' and (parent = 'projects/${REF}/guestphotos' or path like 'projects/${REF}/photos/web_%')`);
  sql(`update hub_docs set data = data - 'attachments' where company_id = '${CO}' and path = 'projects/${REF}/punch/p1'`);
};
const restoreGuests = () => { for (const g of JSON.parse(oldGuests || "[]")) sql(`insert into project_guests (project_id, user_id, company_id, role, org_name, invited_by) values ('${g.project_id}', '${g.user_id}', '${g.company_id}', '${g.role}', ${lit(g.org_name)}, ${g.invited_by ? `'${g.invited_by}'` : "null"}) on conflict (project_id, user_id) do update set portal_id = null, role = excluded.role, org_name = excluded.org_name`); };
async function ensureUser(email, name) {
  let id = sql(`select coalesce((select id::text from auth.users where email=${lit(email)}), '')`);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: name } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email, lang) values ('${id}', ${lit(name)}, ${lit(email)}, 'en') on conflict (id) do update set full_name = excluded.full_name`);
  return id;
}
// a portal as the Portals page makes it (0024): contact, project, screens, the person who accepted the link, synced
function portal(owner, user, email, name, org, kind, screens) {
  const c = sql(`insert into contacts (company_id, name, org, kind, email, created_by) values ('${CO}', ${lit(name)}, ${lit(org)}, '${kind}', ${lit(email)}, '${owner}') returning id`).split("\n")[0];
  const po = sql(`insert into portals (company_id, contact_id, created_by, updated_by) values ('${CO}', '${c}', '${owner}', '${owner}') returning id`).split("\n")[0];
  sql(`insert into portal_projects (portal_id, project_id, company_id, added_by) values ('${po}', '${P}', '${CO}', '${owner}')`);
  for (const [screen, mode, fields, pick] of screens)
    sql(`insert into portal_screens (portal_id, company_id, screen, mode, fields, pick) values ('${po}', '${CO}', '${screen}', '${mode}', '{${fields}}', '{${pick || ""}}')`);
  sql(`insert into portal_users (portal_id, user_id, company_id) values ('${po}', '${user}', '${CO}')`);
  sql(`select private.portal_sync('${po}')`);
  return po;
}
const guestDocs = () => JSON.parse(sql(`select coalesce(json_agg(data || jsonb_build_object('id', doc_id) order by data->>'at'), '[]') from hub_docs where company_id = '${CO}' and parent = 'projects/${REF}/guestphotos'`) || "[]");

(async () => {
  fixtures();
  const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`), oldName = sql(`select name from projects where id = '${P}'`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  const owner = sql(`select id from auth.users where email = 'owner@rehearsal.test'`);
  const client = await ensureUser("client@rehearsal.test", "Carla Client"), sam = await ensureUser("sub@rehearsal.test", "Sam Sub");
  // Sam's one-off guest row from setup.sh (other suites use it) is put back however this suite ends
  oldGuests = sql(`select coalesce(json_agg(g), '[]') from (select project_id, user_id, company_id, role, org_name, invited_by from project_guests where project_id = '${P}' and portal_id is null and user_id in ('${client}', '${sam}')) g`);
  let finished = false;
  process.on("exit", () => { if (!finished) { try { clean(); restoreGuests(); } catch (e) {} } });
  clean();
  sql(`delete from project_guests where project_id = '${P}' and user_id in ('${client}', '${sam}')`);
  // the client: Site Photos and the one punch item picked for them; Sam: his company's punch items (p1 is linked to him)
  portal(owner, client, "client@rehearsal.test", "Carla Client", null, "client", [["overview", "all", "", ""], ["photos", "all", "photos,building", ""], ["punch", "pick", "status,photos", "p1"]]);
  portal(owner, sam, "sub@rehearsal.test", "Sam Sub", "Sam's Electric", "sub", [["overview", "all", "", ""], ["punch", "mine", "status,photos", ""]]);
  sql(`insert into hub_item_tags (company_id, project_id, page, doc_id, shared_with, sub_org) values ('${CO}', '${P}', 'hub-punch', 'p1', 'subs', 'Sam''s Electric')
       on conflict (project_id, page, doc_id) do update set shared_with = 'subs', sub_org = 'Sam''s Electric'`);

  const b = await chromium.launch();
  const c = await login(b, "client");

  // ---- client: Site Photos in the Hub ----
  await c.goto(BASE + "/hub#photos"); await hubReady(c);
  await c.locator('.side-btn[data-tab="photos"]').click().catch(() => {}); await sleep(800);
  const add = c.locator('#v-photos [data-ubg-act="photos"]');
  check("Site Photos has “Add photos” for the client", await add.count() === 1);
  const chooser = c.waitForEvent("filechooser", { timeout: 10000 });
  await add.click().catch(() => {});
  await (await chooser).setFiles([FX + "site.jpg"]); await sleep(4000);
  let g = guestDocs();
  const gs = g.find((x) => x.section === "hub-photos");
  check("…the photo goes to the office: a new Site Photos record from the client", !!gs && gs.status === "new" && gs.role === "client", JSON.stringify(g).slice(0, 200));
  const siteFile = gs && gs.file.id;
  check("…the file is not a money file and is stored", !!siteFile && sql(`select (not money and stored)::text from hub_files where id = '${siteFile}'`) === "true");
  const raw = siteFile ? await c.request.get(`${BASE}/_blob/${siteFile}?p=${P}`) : null;
  const body = raw ? await raw.body() : Buffer.alloc(0);
  check("The stored photo has no GPS/camera data", !!raw && raw.ok() && body.length > 1000 && !body.includes(Buffer.from("TestCam")) && !body.includes(Buffer.from("GPS")), `${raw && raw.status()} ${body.length}`);
  await c.screenshot({ path: SH + "up-client-photos.png" });

  // ---- client: a photo for the punch item shared with them, a file for the office, a refused HTML file ----
  const up = await apiUpload(c, { project: P, page: "hub-punch", item: "p1", file: FX + "punch.jpg", name: "punch.jpg", type: "image/jpeg" });
  check("A photo for the shared punch item is accepted", up.status === 200, JSON.stringify(up));
  const notMine = await apiUpload(c, { project: P, page: "hub-punch", item: "p2", file: FX + "punch.jpg", name: "punch.jpg", type: "image/jpeg" });
  check("…but not for a punch item that isn't shared with them", notMine.status === 403, JSON.stringify(notMine));
  const html = await apiUpload(c, { project: P, page: "office", item: null, file: FX + "bad.html", name: "bad.html", type: "text/html" });
  check("An HTML file is refused", html.status === 400 && /can.t be added/.test(html.body), JSON.stringify(html));
  // 0034: the page's own check skipped — a text file and an HTML page renamed .jpg and sent as image/jpeg straight to the
  // API: the server reads the stored bytes back and refuses them; nothing reaches the office
  const before0034 = guestDocs().length;
  for (const [f, label] of [["fake.jpg", "a text file renamed .jpg"], ["page.jpg", "an HTML page renamed .jpg"]]) {
    const fk = await apiUpload(c, { project: P, page: "office", item: null, file: FX + f, name: f, type: "image/jpeg" });
    check(`Server-side: ${label} sent as a photo is refused (400, contents don't match)`, fk.status === 400 && /content_mismatch/.test(fk.body), JSON.stringify(fk).slice(0, 240));
    if (fk.id) check("…and the file never counts as stored (no one can open it)", sql(`select coalesce((select stored::text from hub_files where id = '${fk.id}'), 'gone')`) !== "true");
  }
  check("…and nothing was sent to the office (the real photo sent the same way above was accepted)", guestDocs().length === before0034, String(guestDocs().length - before0034));
  await c.goto(BASE + `/projects/${P}/send`); await sleep(1200);
  await c.locator(".guest-up input[type=file]").setInputFiles([FX + "invoice.docx"]); await sleep(300);
  await c.locator(".guest-up textarea").fill("Invoice for the December tile work");
  await c.getByRole("button", { name: "Send to the office" }).click();
  await c.locator(".guest-up-list .ok").first().waitFor({ timeout: 20000 }).catch(() => {});
  await sleep(1200); await c.reload(); await sleep(1000);
  check("“Send files to us”: listed under “What you’ve sent” with the note", await c.getByText("Invoice for the December tile work").count() === 1 && await c.getByText("invoice.docx").count() >= 1);
  await c.screenshot({ path: SH + "up-client-send.png", fullPage: true });
  check("No page errors (client)", c.errs.length === 0, c.errs.join(" | "));

  g = guestDocs();
  const gp = g.find((x) => x.section === "hub-punch"), go = g.find((x) => x.section === "office");
  check("The office gets a record: punch item p1, new, from the client", !!gp && gp.item === "p1" && gp.status === "new" && gp.role === "client", JSON.stringify(gp || {}).slice(0, 200));
  const punchFile = gp && gp.file.id;

  // ---- Sam doesn't see it (yet) ----
  const s = await login(b, "sub");
  check("Sam can't open the client's photo", punchFile && await blob(s, punchFile) === 404);

  // ---- office: From clients & subs ----
  const o = await login(b, "owner");
  await o.goto(BASE + "/hub?project=" + REF + "#guests"); await sleep(2500);
  check("The Hub has a “From clients & subs” tab with 3 new", (await o.locator("#c-gst").textContent().catch(() => "")) === "3", await o.locator("#c-gst").textContent().catch(() => "none"));
  await o.locator('.side-btn[data-tab="guests"]').click(); await sleep(1000);
  check("…listing all three", await o.locator("#v-guests article.gst").count() === 3);
  check("…with the client's note", await o.locator("#v-guests .gst-note", { hasText: "December tile work" }).count() === 1);
  await o.screenshot({ path: SH + "up-office-inbox.png" });
  await o.locator(`#v-guests [data-gst-item="${gp.id}"]`).click(); await sleep(2500);
  const att = JSON.parse(sql(`select coalesce(data->'attachments', '[]') from hub_docs where path = 'projects/${REF}/punch/p1'`) || "[]");
  check("“Add to this punch item” puts the photo on the item", att.some((a) => a.id === punchFile));
  check("…and marks it handled", guestDocs().find((x) => x.id === gp.id).status === "done");
  check("Now Sam (the item is his company's) can open it", okStatus(await blob(s, punchFile)));

  await o.locator(`#v-guests [data-gst-photos="${gs.id}"]`).click(); await sleep(2500);
  const day = "web_" + gs.at.slice(0, 10).replace(/-/g, "");
  const th = JSON.parse(sql(`select coalesce(data->'thumbs', '[]') from hub_docs where path = 'projects/${REF}/photos/${day}'`) || "[]");
  check("“Add to Site Photos” makes a photo day with it", th.some((t) => t.f === "/_blob/" + siteFile), day);
  const cRead = await c.evaluate(async (u) => (await fetch(u, { cache: "no-store" })).text(), `/api/portal/read?c=${CO}&parents=projects/${REF}/photos`);
  check("…which the client's Site Photos now have", cRead.includes(siteFile), cRead.slice(0, 200));

  await o.locator(`#v-guests [data-gst-done="${go.id}"]`).click(); await sleep(1500);
  check("“Mark handled” on the office file", guestDocs().find((x) => x.id === go.id).status === "done");
  check("No new ones left", (await o.locator("#c-gst").textContent()) === "0");
  const docx = await o.request.get(`${BASE}/_blob/${go.file.id}`, { maxRedirects: 0 });
  check("The office opens the Word file (downloads with its name)", docx.status() === 302 && /download=invoice\.docx/.test(docx.headers().location || ""), docx.headers().location);

  // ---- staff: Add photos on Site Photos ----
  await o.locator('.side-btn[data-tab="photos"]').click(); await sleep(1200);
  check("Site Photos has “+ Add photos” for staff", await o.locator("#v-photos [data-ph-webadd]").count() === 1);
  const today = sql(`select to_char(now(), 'YYYYMMDD')`);
  const ch2 = o.waitForEvent("filechooser");
  await o.locator("#v-photos [data-ph-webadd]").click();
  await (await ch2).setFiles([FX + "staff.jpg"]); await sleep(4000);
  const wd = JSON.parse(sql(`select coalesce(data, '{}') from hub_docs where path = 'projects/${REF}/photos/web_${today}'`) || "{}");
  check("…the photo lands in today's photo day (source web)", wd.source === "web" && (wd.thumbs || []).length >= 1, JSON.stringify(wd).slice(0, 200));
  check("…and shows on the Site Photos tab", await o.locator("#v-photos .pht img").count() >= 1);
  const stf = (wd.thumbs || []).map((t) => t.f.slice(7)).find((id) => id !== siteFile);
  check("…as an ordinary (non-money) file", !!stf && sql(`select (not money)::text from hub_files where id = '${stf}'`) === "true");
  check("No page errors (owner)", o.errs.length === 0, o.errs.join(" | "));

  // ---- field staff see the inbox and can open the files ----
  const f = await login(b, "field");
  await f.goto(BASE + "/hub?project=" + REF + "#guests"); await sleep(2500);
  await f.locator('.side-btn[data-tab="guests"]').click().catch(() => {}); await sleep(800);
  check("Field staff see “From clients & subs” (all handled: “All Caught Up”)", await f.locator("#v-guests h3", { hasText: "All Caught Up" }).count() === 1);
  await f.locator('#v-guests [data-gst-show="all"]').click(); await sleep(300);
  check("…and the three under “All”", await f.locator("#v-guests article.gst").count() === 3);
  check("…and can open the client's photo", okStatus((await f.request.get(`${BASE}/_blob/${siteFile}`, { maxRedirects: 0 })).status()));

  // ---- "Upload plans (PDF)" drop zone on Estimate / Takeoff (owner OK 2026-12-10): bad files refused before any upload ----
  {
    const { PDFDocument } = require(require("path").join(__dirname, "..", "..", "node_modules", "pdf-lib"));
    const nFiles = () => sql(`select count(*) from hub_files where company_id = '${CO}'`), nProj = () => sql(`select count(*) from hub_docs where company_id = '${CO}' and parent = 'projects'`);
    const before = [nFiles(), nProj()];
    await o.goto(BASE + "/hub/estimate?view=takeoff"); await o.waitForLoadState("networkidle").catch(() => {}); await sleep(600);
    const tryFile = async (f) => {
      await o.locator("#ai-dz-plan input[type=file]").setInputFiles(f);
      let m = ""; for (let i = 0; i < 40 && !m; i++) { await sleep(250); m = await o.locator("#ai-drop .ai-err:not([hidden])").innerText().catch(() => ""); }
      return { m, card: await o.locator("#ai-card").count() };
    };
    let r = await tryFile({ name: "plans.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is a text file renamed .pdf\n") });
    check("Drop zone: a text file renamed .pdf is refused (not a PDF), no job card", /isn't a PDF/.test(r.m) && r.card === 0, r.m);
    r = await tryFile({ name: "corrupt.pdf", mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(4000, 0x41)]) });
    check("Drop zone: a corrupt PDF is refused with a plain message", /couldn't be opened/.test(r.m) && r.card === 0, r.m);
    r = await tryFile({ name: "notes.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("PK\u0003\u0004x") });
    check("Drop zone: a Word file is refused", /isn't a PDF|can't be imported/.test(r.m), r.m);  // the import card may show this message; "nothing was uploaded" below checks no file or project was made  // with 0051 the same zone also takes finished takeoffs, so the message names the allowed types
    const big = await PDFDocument.create(); for (let i = 0; i < 121; i++) big.addPage([612, 792]);
    r = await tryFile({ name: "whole-set.pdf", mimeType: "application/pdf", buffer: Buffer.from(await big.save()) });
    // with 0051 a dropped PDF first asks "plans or a finished takeoff?" (owner/office): choosing plans gives the page limit
    if (!r.m && await o.locator("#imp-as-plans").count()) {
      await o.locator("#imp-as-plans").click();
      for (let i = 0; i < 20 && !r.m; i++) { await sleep(250); r.m = await o.locator("#ai-drop .ai-err:not([hidden])").innerText().catch(() => ""); }
      r.card = await o.locator("#ai-card").count();
    }
    check("Drop zone: a 121-page plan set is refused (\"up to 120 pages\")", /121 pages/.test(r.m) && /120/.test(r.m) && r.card === 0, r.m);
    // over 500 MB: checked from the file's size before anything is read (a dropped file that says it is 600 MB)
    await o.evaluate(() => { const f = new File(["%PDF-1.4"], "huge-set.pdf", { type: "application/pdf" }); Object.defineProperty(f, "size", { value: 600 * 1024 * 1024 });
      const e = new Event("drop", { bubbles: true, cancelable: true }); Object.defineProperty(e, "dataTransfer", { value: { files: [f] } });
      document.getElementById("ai-dz-plan").dispatchEvent(e); });
    await sleep(500);
    const bigMsg = await o.locator("#ai-drop .ai-err:not([hidden])").innerText().catch(() => "");
    check("Drop zone: an oversize (600 MB) file is refused before upload", /larger than 500 MB/.test(bigMsg) && await o.locator("#ai-card").count() === 0, bigMsg);
    await o.locator("#ai-drop").screenshot({ path: SH + "up-dropzone-refused.png" }).catch(() => {});
    check("Drop zone: nothing was uploaded or created for refused files", nFiles() === before[0] && nProj() === before[1], JSON.stringify([before, nFiles(), nProj()]));
    // the server's own check still stands behind the page: a renamed file registered through the API directly is removed
    const reg = await o.evaluate(async () => { const r = await fetch("/api/hub/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "renamed.pdf", type: "application/pdf", size: 20, money: false }) }); return r.json(); });
    const put = await fetch(reg.url, { method: "PUT", headers: { "content-type": "application/pdf", "x-upsert": "false" }, body: "<html>not a pdf</html>" }).then((x) => x.status).catch(() => 0);
    const doneR = await o.evaluate(async (id) => { const r = await fetch("/api/hub/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: id }) }); return { s: r.status, j: await r.json() }; }, reg.id);
    check("Drop zone path: a renamed file that skips the page is refused by the server's content check and forgotten", put < 300 && doneR.s === 400 && doneR.j.code === "content_mismatch"
      && sql(`select count(*) from hub_files where id = ${lit(reg.id)}`) === "0", JSON.stringify(doneR));
    check("No page errors (owner, drop zone)", o.errs.length === 0, o.errs.join(" | "));
  }

  // ---- phone ----
  const ph = await login(b, "client", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.goto(BASE + `/projects/${P}/send`); await sleep(1200);
  check("Phone: the send page fits the screen", await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ph.screenshot({ path: SH + "up-phone-send.png" });

  clean(); restoreGuests(); finished = true;
  if (oldRef !== REF) sql(`update projects set hub_ref = ${oldRef ? `'${oldRef}'` : "null"} where id = '${P}'`);
  sql(`update projects set name = ${lit(oldName)} where id = '${P}'`);  // linking to the Hub renames it
  await b.close();
  const bad = res.filter((x) => !x).length;
  console.log(bad ? `${bad} of ${res.length} FAILED` : `ALL ${res.length} UPLOAD CHECKS PASSED`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
